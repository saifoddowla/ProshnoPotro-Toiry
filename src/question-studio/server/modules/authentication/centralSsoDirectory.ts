import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { SERVER_ENV, verifyJwtWithFallback } from '../../config/env';
import { db } from '../../database/adapter';
import { UserRole as StudioUserRole, UserType as StudioUserType } from '../../../shared/types';
import {
  clearQsSessionCookie,
  extractToken,
  isJtiRevoked,
  parseCookieHeader,
  rateLimit,
  recordAuditLog,
  revokeJti,
  revokeTokenString,
} from '../../middleware/auth';
import {
  isFreeAccessPromoActive,
  isValidBdMobile,
  normalizeBdMobileInput,
} from '../../../../utils/freeAccessPromo';

export const CENTRAL_SESSION_COOKIE = 'jb_central_session';
const CENTRAL_ACCOUNTS_FILE = path.resolve(
  process.cwd(),
  './data/question-studio/central-sso-accounts.json'
);

export type JogbiogRole =
  | 'student'
  | 'teacher'
  | 'tutor'
  | 'guardian'
  | 'accountant'
  | 'affiliate'
  | 'section_admin_tutor'
  | 'section_admin_studio'
  | 'super_admin'
  | 'master_super_admin';

export interface CentralAccountRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  aliases?: string[];
  role: JogbiogRole;
  isActive: boolean;
  passwordHash: string;
  createdAt: string;
}

export interface CentralSessionPayload {
  uid: string;
  role: JogbiogRole;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  jti: string;
  impersonatedBy?: string;
  iat?: number;
  exp?: number;
}

export interface PendingSsoAuthCode {
  code: string;
  jogbiogUserId: string;
  name: string;
  email: string;
  phone: string;
  jogbiogRole: JogbiogRole;
  studioRole: StudioUserRole;
  studioUserType: StudioUserType;
  isActive: boolean;
  expiresAt: number;
}

const pendingSsoCodes = new Map<string, PendingSsoAuthCode>();

function normalizeMobile(raw: string): string {
  return normalizeBdMobileInput(raw);
}

const PRIVILEGED_ROLES = new Set<JogbiogRole>([
  'master_super_admin',
  'super_admin',
  'section_admin_tutor',
  'section_admin_studio',
]);

export function mapJogbiogRoleToStudio(role: JogbiogRole): {
  studioRole: StudioUserRole;
  studioUserType: StudioUserType;
} {
  switch (role) {
    case 'master_super_admin':
    case 'super_admin':
    case 'section_admin_studio':
      return { studioRole: 'super_admin', studioUserType: 'institution' };
    case 'teacher':
      return { studioRole: 'teacher', studioUserType: 'teacher' };
    case 'tutor':
    case 'section_admin_tutor':
      return { studioRole: 'teacher', studioUserType: 'private_tutor' };
    case 'student':
      return { studioRole: 'student', studioUserType: 'student' };
    case 'guardian':
    case 'accountant':
    case 'affiliate':
    default:
      return { studioRole: 'general_user', studioUserType: 'other' };
  }
}

function buildDefaultCentralAccounts(): CentralAccountRecord[] {
  const mkHash = (plain: string) => bcrypt.hashSync(plain, 10);
  return [
    {
      id: 'user-root-001',
      name: 'মুহাম্মদ কেফায়েত উল্লাহ',
      email: 'kefayet.ranju@gmail.com',
      phone: '01711000000',
      aliases: ['jogbiog.academia@gmail.com', 'admin@jogbiog.com'],
      role: 'master_super_admin',
      isActive: true,
      passwordHash: mkHash('admin123'),
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'user-admin-002',
      name: 'মাহমুদুল হাসান',
      email: 'superadmin@jogbiog.com',
      phone: '01811223344',
      role: 'super_admin',
      isActive: true,
      passwordHash: mkHash('admin123'),
      createdAt: '2026-01-05T00:00:00.000Z',
    },
    {
      id: 'user-teacher-001',
      name: 'তানভীর আহমেদ',
      email: 'tanvir@jogbiog.com',
      phone: '01911334455',
      role: 'teacher',
      isActive: true,
      passwordHash: mkHash('teacher123'),
      createdAt: '2026-01-10T00:00:00.000Z',
    },
    {
      id: 'user-student-001',
      name: 'আরিয়ান রহমান',
      email: 'aryan@jogbiog.com',
      phone: '01755112233',
      role: 'student',
      isActive: true,
      passwordHash: mkHash('student123'),
      createdAt: '2026-01-12T00:00:00.000Z',
    },
    {
      id: 'user-guardian-001',
      name: 'সালমান রহমান (আরিয়ানের অভিভাবক)',
      email: 'salman.parent@gmail.com',
      phone: '01712998877',
      role: 'guardian',
      isActive: true,
      passwordHash: mkHash('guardian123'),
      createdAt: '2026-01-12T00:00:00.000Z',
    },
    {
      id: 'user-accountant-001',
      name: 'কামাল হোসেন চৌধুরী',
      email: 'accounts@jogbiog.com',
      phone: '01611778899',
      role: 'accountant',
      isActive: true,
      passwordHash: mkHash('account123'),
      createdAt: '2026-01-08T00:00:00.000Z',
    },
    {
      id: 'user-affiliate-001',
      name: 'শুভ আহমেদ',
      email: 'shuvo.partner@gmail.com',
      phone: '01511223344',
      role: 'affiliate',
      isActive: true,
      passwordHash: mkHash('affiliate123'),
      createdAt: '2026-01-15T00:00:00.000Z',
    },
    {
      id: 'user-tutor-001',
      name: 'নাফিসা তাসনিম',
      email: 'tutor@jogbiog.com',
      phone: '01733445566',
      role: 'tutor',
      isActive: true,
      passwordHash: mkHash('tutor123'),
      createdAt: '2026-01-18T00:00:00.000Z',
    },
  ];
}

let cachedAccounts: CentralAccountRecord[] | null = null;

function readCentralAccounts(): CentralAccountRecord[] {
  if (cachedAccounts) return cachedAccounts;
  const dir = path.dirname(CENTRAL_ACCOUNTS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(CENTRAL_ACCOUNTS_FILE)) {
    const seeded = buildDefaultCentralAccounts();
    fs.writeFileSync(CENTRAL_ACCOUNTS_FILE, JSON.stringify(seeded, null, 2), 'utf-8');
    cachedAccounts = seeded;
    return seeded;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CENTRAL_ACCOUNTS_FILE, 'utf-8')) as CentralAccountRecord[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const defaults = buildDefaultCentralAccounts();
      const existingIds = new Set(parsed.map((a) => a.id));
      const existingEmails = new Set(parsed.map((a) => a.email.toLowerCase()));
      const missing = defaults.filter(
        (d) => !existingIds.has(d.id) && !existingEmails.has(d.email.toLowerCase())
      );
      if (missing.length > 0) {
        const merged = [...parsed, ...missing];
        fs.writeFileSync(CENTRAL_ACCOUNTS_FILE, JSON.stringify(merged, null, 2), 'utf-8');
        cachedAccounts = merged;
        return merged;
      }
      cachedAccounts = parsed;
      return parsed;
    }
  } catch {
    // rebuild below
  }
  const seeded = buildDefaultCentralAccounts();
  fs.writeFileSync(CENTRAL_ACCOUNTS_FILE, JSON.stringify(seeded, null, 2), 'utf-8');
  cachedAccounts = seeded;
  return seeded;
}

function writeCentralAccounts(accounts: CentralAccountRecord[]): void {
  const dir = path.dirname(CENTRAL_ACCOUNTS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${CENTRAL_ACCOUNTS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(accounts, null, 2), 'utf-8');
  fs.renameSync(tmp, CENTRAL_ACCOUNTS_FILE);
  cachedAccounts = accounts;
}

function signCentralSession(payload: Omit<CentralSessionPayload, 'jti' | 'iat' | 'exp'>): string {
  return jwt.sign(
    {
      ...payload,
      jti: `cs_${crypto.randomBytes(12).toString('hex')}`,
    },
    SERVER_ENV.authSecret,
    { expiresIn: '7d' }
  );
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const trimmed = authHeader.trim();
  if (trimmed.toLowerCase().startsWith('bearer ')) {
    return trimmed.slice(7).trim() || null;
  }
  return null;
}

export function verifyCentralSessionCookie(
  cookieHeader: string | undefined,
  authHeader?: string | undefined
): CentralSessionPayload | null {
  const candidates = [
    extractBearerToken(authHeader),
    parseCookieHeader(cookieHeader, CENTRAL_SESSION_COOKIE),
  ].filter((t): t is string => Boolean(t));

  if (candidates.length === 0) return null;
  const accounts = readCentralAccounts();
  for (const raw of candidates) {
    try {
      const decoded = verifyJwtWithFallback<CentralSessionPayload>(raw);
      if (!decoded || !decoded.uid || isJtiRevoked(decoded.jti)) continue;
      const record = accounts.find((a) => a.id === decoded.uid);
      if (record && !record.isActive) continue;
      return decoded;
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function isActiveMasterSuperAdmin(uid: string): boolean {
  const accounts = readCentralAccounts();
  const record = accounts.find((a) => a.id === uid);
  return Boolean(record && record.isActive && record.role === 'master_super_admin');
}

function setCentralCookie(res: Parameters<typeof clearQsSessionCookie>[0], token: string): void {
  res.cookie(CENTRAL_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: SERVER_ENV.nodeEnv === 'production' && process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function consumeSsoAuthCode(code: string): PendingSsoAuthCode | null {
  const entry = pendingSsoCodes.get(code);
  if (!entry) return null;
  pendingSsoCodes.delete(code); // strictly single-use
  if (entry.expiresAt < Date.now()) {
    return null;
  }
  return entry;
}

export function findCentralAccountById(uid: string): CentralAccountRecord | undefined {
  return readCentralAccounts().find((a) => a.id === uid);
}

export function getCentralAccountsMetadataSnapshot() {
  return readCentralAccounts().map((a) => ({
    id: a.id,
    name: a.name,
    email: a.email,
    phone: a.phone,
    role: a.role,
    isActive: a.isActive,
    createdAt: a.createdAt,
  }));
}

const SAFE_PUBLIC_ROLES = new Set<JogbiogRole>([
  'student',
  'teacher',
  'tutor',
  'guardian',
  'accountant',
  'affiliate',
]);

export function verifyCentralSessionFromRequest(
  cookieHeader: string | undefined
): CentralSessionPayload | null {
  return verifyCentralSessionCookie(cookieHeader);
}

export const ssoRouter = Router();

ssoRouter.post('/central-login', rateLimit(40, 60_000), (req, res) => {
  const { identifier, password, fallbackNonPrivilegedProfile } = req.body || {};
  if (!identifier || !password) {
    res.status(400).json({ error: 'ইমেইল/ফোন এবং পাসওয়ার্ড দিন।' });
    return;
  }

  const rawId = String(identifier).trim().toLowerCase();
  const normMobile = normalizeMobile(String(identifier));
  const accounts = readCentralAccounts();

  let found = accounts.find(
    (a) =>
      a.email.toLowerCase() === rawId ||
      normalizeMobile(a.phone) === normMobile ||
      (a.aliases && a.aliases.some((al) => al.toLowerCase() === rawId))
  );

  if (found) {
    if (!found.isActive) {
      res.status(403).json({ error: 'অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে।' });
      return;
    }
    if (!bcrypt.compareSync(String(password), found.passwordHash)) {
      res.status(401).json({ error: 'সঠিক পাসওয়ার্ড দিন।' });
      return;
    }
  } else if (
    fallbackNonPrivilegedProfile &&
    typeof fallbackNonPrivilegedProfile.id === 'string' &&
    SAFE_PUBLIC_ROLES.has(fallbackNonPrivilegedProfile.role) &&
    String(password).length >= 4
  ) {
    // Non-privileged account created on host local store; enroll once into central directory with hashed secret
    const newRecord: CentralAccountRecord = {
      id: String(fallbackNonPrivilegedProfile.id).slice(0, 80),
      name: String(fallbackNonPrivilegedProfile.name || 'ব্যবহারকারী').trim().slice(0, 120),
      email: String(fallbackNonPrivilegedProfile.email || `${normMobile || 'user'}@user.jogbiog.com`).trim(),
      phone: normalizeMobile(String(fallbackNonPrivilegedProfile.phone || normMobile || '01700000000')),
      role: fallbackNonPrivilegedProfile.role,
      isActive: fallbackNonPrivilegedProfile.isActive !== false,
      passwordHash: bcrypt.hashSync(String(password), 10),
      createdAt: new Date().toISOString(),
    };
    writeCentralAccounts([...accounts, newRecord]);
    found = newRecord;
  } else {
    res.status(401).json({ error: 'অ্যাকাউন্ট যাচাই করা যায়নি।' });
    return;
  }

  const sessionToken = signCentralSession({
    uid: found.id,
    role: found.role,
    name: found.name,
    email: found.email,
    phone: found.phone,
    isActive: found.isActive,
  });
  setCentralCookie(res, sessionToken);
  res.json({
    authenticated: true,
    uid: found.id,
    role: found.role,
    token: sessionToken,
  });
});

ssoRouter.post('/mobile-quick-auth', rateLimit(40, 60_000), (req, res) => {
  if (!isFreeAccessPromoActive()) {
    res.status(403).json({
      promoExpired: true,
      error: 'ফ্রি প্রোমো সময়সীমা (১৫ ডিসেম্বর, ২০২৬) শেষ হয়েছে। অনুগ্রহ করে পাসওয়ার্ড দিয়ে লগইন করুন।',
    });
    return;
  }

  const { mobile, name, role, autoCreate } = req.body || {};
  const normPhone = normalizeMobile(String(mobile || ''));
  if (!isValidBdMobile(normPhone)) {
    res.status(400).json({
      error: 'সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
    });
    return;
  }

  const accounts = readCentralAccounts();
  let found = accounts.find((a) => normalizeMobile(a.phone) === normPhone);

  if (found) {
    if (PRIVILEGED_ROLES.has(found.role)) {
      res.status(403).json({
        requiresPassword: true,
        error: 'অ্যাডমিন অ্যাকাউন্টের নিরাপত্তার জন্য পাসওয়ার্ড দিয়ে লগইন করুন।',
      });
      return;
    }
    if (!found.isActive) {
      res.status(403).json({ error: 'অ্যাকাউন্টটি নিষ্ক্রিয় রয়েছে।' });
      return;
    }
  } else {
    if (autoCreate === false) {
      res.status(404).json({
        accountFound: false,
        error: 'এই মোবাইল নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।',
      });
      return;
    }
    if (role && PRIVILEGED_ROLES.has(role)) {
      res.status(403).json({
        error: 'অ্যাডমিন বা মাস্টার সুপার অ্যাডমিন হিসেবে উন্মুক্ত নিবন্ধন নিষিদ্ধ।',
      });
      return;
    }
    const safeRole: JogbiogRole = SAFE_PUBLIC_ROLES.has(role) ? role : 'student';
    const trimmedName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    const displayName = trimmedName.length >= 2 ? trimmedName : `সদস্য (${normPhone.slice(-4)})`;

    const created: CentralAccountRecord = {
      id: `usr_mob_${crypto.randomBytes(5).toString('hex')}`,
      name: displayName,
      email: `${normPhone}@user.jogbiog.com`,
      phone: normPhone,
      role: safeRole,
      isActive: true,
      passwordHash: bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10),
      createdAt: new Date().toISOString(),
    };
    writeCentralAccounts([...accounts, created]);
    found = created;
  }

  const sessionToken = signCentralSession({
    uid: found.id,
    role: found.role,
    name: found.name,
    email: found.email,
    phone: found.phone,
    isActive: found.isActive,
  });
  setCentralCookie(res, sessionToken);
  res.status(200).json({
    authenticated: true,
    uid: found.id,
    role: found.role,
    account: {
      id: found.id,
      name: found.name,
      email: found.email,
      phone: found.phone,
      role: found.role,
      isActive: found.isActive,
    },
  });
});

ssoRouter.post('/central-register', rateLimit(20, 60_000), (req, res) => {
  const { id, name, email, phone, role, password } = req.body || {};
  const isPromo = isFreeAccessPromoActive();
  const hasPassword = typeof password === 'string' && password.length >= 6;
  if (!name || (!hasPassword && !isPromo)) {
    res.status(400).json({ error: 'নাম এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড প্রয়োজন।' });
    return;
  }
  if (
    role === 'super_admin' ||
    role === 'master_super_admin' ||
    role === 'section_admin_tutor' ||
    role === 'section_admin_studio'
  ) {
    res.status(403).json({ error: 'অ্যাডমিন বা মাস্টার সুপার অ্যাডমিন হিসেবে উন্মুক্ত নিবন্ধন নিষিদ্ধ।' });
    return;
  }
  const safeRole: JogbiogRole = SAFE_PUBLIC_ROLES.has(role) ? role : 'student';
  const normPhone = normalizeMobile(String(phone || '01700000000'));
  const cleanEmail = String(email || `${normPhone}@user.jogbiog.com`).trim();
  const accounts = readCentralAccounts();

  const existing = accounts.find(
    (a) =>
      (id && a.id === id) ||
      a.email.toLowerCase() === cleanEmail.toLowerCase() ||
      (normPhone !== '01700000000' && normalizeMobile(a.phone) === normPhone)
  );
  if (existing) {
    res.status(409).json({ error: 'এই অ্যাকাউন্টটি ইতোমধ্যে নিবন্ধিত।' });
    return;
  }

  const secretToHash = hasPassword ? String(password) : crypto.randomBytes(24).toString('hex');
  const created: CentralAccountRecord = {
    id: typeof id === 'string' && id.trim() ? id.trim() : `usr_jb_${crypto.randomBytes(5).toString('hex')}`,
    name: String(name).trim().slice(0, 120),
    email: cleanEmail,
    phone: normPhone,
    role: safeRole,
    isActive: true,
    passwordHash: bcrypt.hashSync(secretToHash, 10),
    createdAt: new Date().toISOString(),
  };
  writeCentralAccounts([...accounts, created]);

  const sessionToken = signCentralSession({
    uid: created.id,
    role: created.role,
    name: created.name,
    email: created.email,
    phone: created.phone,
    isActive: true,
  });
  setCentralCookie(res, sessionToken);
  res.status(201).json({
    authenticated: true,
    uid: created.id,
    role: created.role,
  });
});

ssoRouter.post('/change-password', (req, res) => {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'কেন্দ্রীয় সেশন সক্রিয় নেই।' });
    return;
  }
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || String(newPassword).length < 6) {
    res.status(400).json({ error: 'সঠিক বর্তমান ও কমপক্ষে ৬ অক্ষরের নতুন পাসওয়ার্ড দিন।' });
    return;
  }
  const accounts = readCentralAccounts();
  const target = accounts.find((a) => a.id === session.uid);
  if (!target || !bcrypt.compareSync(String(currentPassword), target.passwordHash)) {
    res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড সঠিক নয়।' });
    return;
  }
  const nextAccounts = accounts.map((a) =>
    a.id === target.id ? { ...a, passwordHash: bcrypt.hashSync(String(newPassword), 10) } : a
  );
  writeCentralAccounts(nextAccounts);
  res.json({ ok: true });
});

ssoRouter.post('/admin-preview-switch', (req, res) => {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (!session || (session.role !== 'master_super_admin' && session.impersonatedBy !== 'master_super_admin')) {
    res.status(403).json({ error: 'শুধুমাত্র মাস্টার সুপার অ্যাডমিন রোল প্রিভিউ পরিবর্তন করতে পারবেন।' });
    return;
  }
  const { targetUser } = req.body || {};
  if (!targetUser || !targetUser.id) {
    res.status(400).json({ error: 'টার্গেট ইউজার তথ্য দিন।' });
    return;
  }
  const accounts = readCentralAccounts();
  const serverTarget = accounts.find((a) => a.id === targetUser.id);
  const safeRole: JogbiogRole = serverTarget
    ? serverTarget.role
    : SAFE_PUBLIC_ROLES.has(targetUser.role)
      ? targetUser.role
      : 'student';

  const switchedToken = signCentralSession({
    uid: serverTarget?.id || String(targetUser.id),
    role: safeRole,
    name: serverTarget?.name || String(targetUser.name || 'Preview User'),
    email: serverTarget?.email || String(targetUser.email || ''),
    phone: normalizeMobile(serverTarget?.phone || String(targetUser.phone || '01700000000')),
    isActive: serverTarget ? serverTarget.isActive : targetUser.isActive !== false,
    impersonatedBy: 'master_super_admin',
  });
  setCentralCookie(res, switchedToken);
  res.json({ ok: true, uid: serverTarget?.id || targetUser.id, role: safeRole });
});

ssoRouter.get('/session', (req, res) => {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (!session) {
    res.json({ authenticated: false });
    return;
  }
  res.json({
    authenticated: true,
    uid: session.uid,
    role: session.role,
    name: session.name,
    email: session.email,
    phone: session.phone,
  });
});

ssoRouter.post('/authorize-studio', rateLimit(60, 60_000), (req, res) => {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'JOGBIOG.COM কেন্দ্রীয় সেশন সক্রিয় নয়। অনুগ্রহ করে লগইন করুন।' });
    return;
  }
  if (!session.isActive) {
    res.status(403).json({ error: 'আপনার অ্যাকাউন্টটি সক্রিয় নয়।' });
    return;
  }

  // Prune expired codes
  const now = Date.now();
  for (const [k, v] of pendingSsoCodes.entries()) {
    if (v.expiresAt < now) pendingSsoCodes.delete(k);
  }

  const mapped = mapJogbiogRoleToStudio(session.role);
  const code = `sso_${crypto.randomBytes(24).toString('hex')}`;
  pendingSsoCodes.set(code, {
    code,
    jogbiogUserId: session.uid,
    name: session.name,
    email: session.email,
    phone: session.phone,
    jogbiogRole: session.role,
    studioRole: mapped.studioRole,
    studioUserType: mapped.studioUserType,
    isActive: session.isActive,
    expiresAt: now + 60_000, // 60 seconds single-use TTL
  });

  res.json({ code, expiresInSeconds: 60 });
});

ssoRouter.post('/logout', (req, res) => {
  const centralRaw = parseCookieHeader(req.headers.cookie, CENTRAL_SESSION_COOKIE);
  if (centralRaw) {
    try {
      const dec = verifyJwtWithFallback<CentralSessionPayload>(centralRaw);
      revokeJti(dec.jti, dec.exp);
    } catch {
      // ignore invalid
    }
  }
  const qsToken = extractToken(req);
  if (qsToken) {
    revokeTokenString(qsToken);
  }
  res.clearCookie(CENTRAL_SESSION_COOKIE, { path: '/' });
  clearQsSessionCookie(res);

  // Sync audit log if QS user existed
  const state = db.read();
  if (state.users.length > 0 && qsToken) {
    try {
      const decoded = verifyJwtWithFallback<{ sub?: string }>(qsToken);
      const u = state.users.find((x) => x.id === decoded.sub);
      if (u) {
        recordAuditLog(
          { id: u.id, fullName: u.fullName, role: u.role },
          'SSO_LOGOUT',
          'user',
          'মূল পোর্টাল ও প্রশ্নপত্র স্টুডিও সেশন একযোগে লগআউট সম্পন্ন',
          u.id
        );
      }
    } catch {
      // ignore
    }
  }

  res.json({ ok: true });
});

ssoRouter.get('/central-users', (req, res) => {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (!session || (session.role !== 'master_super_admin' && session.role !== 'super_admin')) {
    res.status(403).json({ error: 'অ্যাডমিন বা মাস্টার সুপার অ্যাডমিন অনুমোদন প্রয়োজন।' });
    return;
  }
  const isRoot = session.role === 'master_super_admin' && !session.impersonatedBy;
  const accounts = readCentralAccounts()
    .filter((a) => isRoot || a.role !== 'master_super_admin')
    .map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone,
      role: a.role,
      isActive: a.isActive,
      createdAt: a.createdAt,
    }));
  res.json({ users: accounts });
});

ssoRouter.patch('/central-users/:id', (req, res) => {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (
    !session ||
    session.role !== 'master_super_admin' ||
    Boolean(session.impersonatedBy) ||
    !isActiveMasterSuperAdmin(session.uid)
  ) {
    res.status(403).json({ error: 'শুধুমাত্র মাস্টার সুপার অ্যাডমিন কেন্দ্রীয় অ্যাকাউন্ট পরিবর্তন করতে পারবেন।' });
    return;
  }

  const targetId = String(req.params.id || '');
  const accounts = readCentralAccounts();
  const target = accounts.find((a) => a.id === targetId);
  if (!target) {
    res.status(404).json({ error: 'কেন্দ্রীয় অ্যাকাউন্ট খুঁজে পাওয়া যায়নি।' });
    return;
  }
  if (target.role === 'master_super_admin' && req.body?.isActive === false) {
    res.status(400).json({ error: 'মাস্টার সুপার অ্যাডমিন রুট অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না।' });
    return;
  }

  const allowedRoleSet = new Set<JogbiogRole>([
    'student',
    'teacher',
    'tutor',
    'guardian',
    'accountant',
    'affiliate',
    'section_admin_tutor',
    'section_admin_studio',
    'super_admin',
  ]);
  const nextRole =
    typeof req.body?.role === 'string' &&
    target.role !== 'master_super_admin' &&
    allowedRoleSet.has(req.body.role as JogbiogRole)
      ? (req.body.role as JogbiogRole)
      : target.role;
  const nextActive =
    typeof req.body?.isActive === 'boolean' && target.role !== 'master_super_admin'
      ? req.body.isActive
      : target.isActive;

  const updated = accounts.map((a) =>
    a.id === targetId ? { ...a, role: nextRole, isActive: nextActive } : a
  );
  writeCentralAccounts(updated);

  // Propagate linked role / suspension into Question Studio user store if linked
  db.write((draft) => {
    const qsUser = draft.users.find((u) => u.jogbiogUserId === targetId);
    if (qsUser) {
      const mapped = mapJogbiogRoleToStudio(nextRole);
      qsUser.role = mapped.studioRole;
      qsUser.userType = mapped.studioUserType;
      qsUser.status = nextActive ? 'active' : 'suspended';
    }
  });

  const result = updated.find((a) => a.id === targetId)!;
  res.json({
    user: {
      id: result.id,
      name: result.name,
      email: result.email,
      phone: result.phone,
      role: result.role,
      isActive: result.isActive,
      createdAt: result.createdAt,
    },
  });
});

