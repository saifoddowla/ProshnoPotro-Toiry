import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppNotification, User, UserRole } from '../../shared/types';
import { SERVER_ENV, verifyJwtWithFallback } from '../config/env';
import { db } from '../database/adapter';
import { isFreeAccessPromoActive } from '../../../utils/freeAccessPromo';

export const QS_SESSION_COOKIE = 'jb_qs_session';

export interface AuthenticatedRequest extends Request {
  user?: User;
  tokenJti?: string;
}

export interface JwtPayload {
  sub: string;
  role: UserRole;
  jti?: string;
  iat?: number;
  exp?: number;
}

// Server-side JTI revocation store (cleared tokens on logout cannot be reused before expiry)
const revokedJtis = new Map<string, number>();

export function revokeJti(jti?: string, expSeconds?: number): void {
  if (!jti) return;
  const expiresAtMs = expSeconds ? expSeconds * 1000 : Date.now() + 7 * 24 * 60 * 60 * 1000;
  revokedJtis.set(jti, expiresAtMs);
  // Prune expired entries opportunistically
  const now = Date.now();
  if (revokedJtis.size > 1000) {
    for (const [k, exp] of revokedJtis.entries()) {
      if (exp <= now) revokedJtis.delete(k);
    }
  }
}

export function isJtiRevoked(jti?: string): boolean {
  if (!jti) return false;
  const exp = revokedJtis.get(jti);
  if (!exp) return false;
  if (exp <= Date.now()) {
    revokedJtis.delete(jti);
    return false;
  }
  return true;
}

export function revokeTokenString(token: string | null): void {
  if (!token) return;
  try {
    const decoded = verifyJwtWithFallback<JwtPayload>(token);
    if (decoded?.jti) {
      revokeJti(decoded.jti, decoded.exp);
    }
  } catch {
    // ignore already invalid token
  }
}

export function signAuthToken(user: User): string {
  const payload: JwtPayload = {
    sub: user.id,
    role: user.role,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  return jwt.sign(payload, SERVER_ENV.authSecret, { expiresIn: '7d' });
}

export function setQsSessionCookie(res: Response, token: string): void {
  res.cookie(QS_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: SERVER_ENV.nodeEnv === 'production' && process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearQsSessionCookie(res: Response): void {
  res.clearCookie(QS_SESSION_COOKIE, { path: '/' });
}

export function parseCookieHeader(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function sanitizeUser(u: User & { passwordHash?: string; otpCode?: string }): User {
  const { passwordHash: _p, otpCode: _o, ...rest } = u;
  void _p;
  void _o;
  if (isFreeAccessPromoActive()) {
    return { ...rest, tier: 'premium' };
  }
  return rest;
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = parseCookieHeader(req.headers.cookie, QS_SESSION_COOKIE);
  if (cookieToken && cookieToken.length > 10) {
    return cookieToken;
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.length > 10) {
    return queryToken;
  }
  return null;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = verifyJwtWithFallback<JwtPayload>(token);
    if (isJtiRevoked(decoded.jti)) {
      next();
      return;
    }
    const state = db.read();
    const user = state.users.find((u) => u.id === decoded.sub);
    if (user && user.status === 'active') {
      req.user = sanitizeUser(user);
      req.tokenJti = decoded.jti;
    }
  } catch {
    // Invalid or expired token treated as anonymous
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. অনুগ্রহ করে লগইন করুন।' });
    return;
  }
  try {
    const decoded = verifyJwtWithFallback<JwtPayload>(token);
    if (isJtiRevoked(decoded.jti)) {
      res.status(401).json({ error: 'সেশনটি লগআউট হয়েছে। অনুগ্রহ করে পুনরায় লগইন করুন।' });
      return;
    }
    const state = db.read();
    const user = state.users.find((u) => u.id === decoded.sub);
    if (!user) {
      res.status(401).json({ error: 'User account not found.' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা হয়েছে।' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'আপনার অ্যাকাউন্টটি সক্রিয় নয়।' });
      return;
    }
    req.user = sanitizeUser(user);
    req.tokenJti = decoded.jti;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'এই কাজটি করার অনুমতি আপনার নেই (Insufficient role permissions)।' });
      return;
    }
    next();
  };
}

export function recordAuditLog(
  actor: { id: string; fullName: string; role: UserRole },
  action: string,
  targetType: string,
  details: string,
  targetId?: string
): void {
  db.write((draft) => {
    draft.auditLogs.unshift({
      id: `log_${crypto.randomBytes(6).toString('hex')}`,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action,
      targetType,
      targetId,
      details,
      createdAt: new Date().toISOString(),
    });
    if (draft.auditLogs.length > 500) {
      draft.auditLogs = draft.auditLogs.slice(0, 500);
    }
  });
}

export function pushNotification(
  userId: string,
  type: AppNotification['type'],
  title: string,
  message: string
): void {
  db.write((draft) => {
    draft.notifications.unshift({
      id: `notif_${crypto.randomBytes(6).toString('hex')}`,
      userId,
      type,
      title,
      message,
      read: false,
      createdAt: new Date().toISOString(),
    });
  });
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.baseUrl}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'অতিরিক্ত অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      return;
    }
    bucket.count += 1;
    next();
  };
}
