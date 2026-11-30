import { NextFunction, Response, Router } from 'express';
import { verifyJwtWithFallback } from '../../config/env';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  extractToken,
  isJtiRevoked,
  JwtPayload,
  sanitizeUser,
} from '../../middleware/auth';
import {
  findCentralAccountById,
  verifyCentralSessionCookie,
} from '../authentication/centralSsoDirectory';
import {
  deleteSyncedEduNewsItem,
  EduNewsSyncError,
  hasConfiguredGeminiKey,
  readEduNewsStore,
  syncAllEducationSectors,
  syncEduNewsForSector,
  updateEduNewsConfig,
} from './eduNewsService';

export const eduNewsRouter = Router();

function requireEduNewsAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractToken(req);
  if (token) {
    try {
      const decoded = verifyJwtWithFallback<JwtPayload>(token);
      if (!isJtiRevoked(decoded.jti)) {
        const state = db.read();
        const user = state.users.find((u) => u.id === decoded.sub);
        if (user && user.status === 'active') {
          if (user.role === 'super_admin' || user.role === 'admin') {
            req.user = sanitizeUser(user);
            req.tokenJti = decoded.jti;
            next();
            return;
          }
        }
      }
    } catch {
      // fall through to central SSO check
    }
  }

  const central = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (central) {
    const account = findCentralAccountById(central.uid);
    const active = account ? account.isActive : central.isActive;
    if (
      active &&
      (central.role === 'master_super_admin' ||
        central.role === 'super_admin' ||
        central.role === 'section_admin_studio')
    ) {
      next();
      return;
    }
    res.status(403).json({ error: 'অ্যাডমিন অনুমতি প্রয়োজন (Master Super Admin / Super Admin)।' });
    return;
  }

  res.status(401).json({
    error: 'Authentication required. অনুগ্রহ করে মাস্টার সুপার অ্যাডমিন / অ্যাডমিন অ্যাকাউন্টে লগইন করুন।',
  });
}

eduNewsRouter.get('/feed', (_req, res) => {
  const store = readEduNewsStore();
  res.json({
    ...store,
    hasGeminiKey: hasConfiguredGeminiKey(),
  });
});

eduNewsRouter.post('/sync', requireEduNewsAdmin, async (req, res) => {
  try {
    const rawSector = typeof req.body?.sector === 'string' ? req.body.sector.trim() : 'ALL';
    if (!rawSector || rawSector.toUpperCase() === 'ALL') {
      const result = await syncAllEducationSectors();
      res.json({
        ok: true,
        mode: 'ALL',
        addedCount: result.totalAdded,
        results: result.results,
        feed: {
          ...result.store,
          hasGeminiKey: hasConfiguredGeminiKey(),
        },
      });
      return;
    }

    const result = await syncEduNewsForSector(rawSector);
    res.json({
      ok: true,
      mode: 'SINGLE',
      sector: result.sector,
      addedCount: result.addedCount,
      totalFetched: result.totalFetched,
      feed: {
        ...result.store,
        hasGeminiKey: hasConfiguredGeminiKey(),
      },
    });
  } catch (err) {
    if (err instanceof EduNewsSyncError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    const msg = err instanceof Error ? err.message : 'অটো সার্চ ব্যর্থ হয়েছে।';
    res.status(500).json({ error: msg });
  }
});

eduNewsRouter.post('/config', requireEduNewsAdmin, (req, res) => {
  const autoSyncEnabled =
    typeof req.body?.autoSyncEnabled === 'boolean' ? req.body.autoSyncEnabled : undefined;
  const syncIntervalHours =
    typeof req.body?.syncIntervalHours === 'number' ? req.body.syncIntervalHours : undefined;
  const store = updateEduNewsConfig({ autoSyncEnabled, syncIntervalHours });
  res.json({
    ok: true,
    feed: {
      ...store,
      hasGeminiKey: hasConfiguredGeminiKey(),
    },
  });
});

eduNewsRouter.delete('/items/:id', requireEduNewsAdmin, (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id) {
    res.status(400).json({ error: 'Item ID required' });
    return;
  }
  const store = deleteSyncedEduNewsItem(id);
  res.json({
    ok: true,
    feed: {
      ...store,
      hasGeminiKey: hasConfiguredGeminiKey(),
    },
  });
});
