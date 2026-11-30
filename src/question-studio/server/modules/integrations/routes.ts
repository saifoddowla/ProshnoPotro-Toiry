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
  buildFullSiteSourceBundle,
  buildFullSiteSourceZip,
  buildModuleSourceBundle,
  buildModuleSourceZip,
  CopyableModuleId,
} from './moduleSourceBundles';

export const integrationsRouter = Router();

function requireStudioOrCentralAdmin(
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
      // fall through to central session check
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
    res.status(403).json({ error: 'অ্যাডমিন অনুমতি প্রয়োজন (Super Admin / Master Admin)।' });
    return;
  }

  res.status(401).json({ error: 'Authentication required. অনুগ্রহ করে অ্যাডমিন অ্যাকাউন্টে লগইন করুন।' });
}

integrationsRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'JOGBIOG QUESTION STUDIO',
    mountBase: '/question-studio/',
    timestamp: new Date().toISOString(),
  });
});

integrationsRouter.get('/module-source/:moduleId', requireStudioOrCentralAdmin, (req, res) => {
  const raw = String(req.params.moduleId || '').trim() as CopyableModuleId;
  if (raw !== 'question_studio' && raw !== 'tutor_connect' && raw !== 'class_routine') {
    res.status(400).json({ error: 'Invalid module identifier.' });
    return;
  }
  const bundle = buildModuleSourceBundle(raw);
  res.json(bundle);
});

integrationsRouter.get('/module-source/:moduleId/zip', requireStudioOrCentralAdmin, async (req, res) => {
  const raw = String(req.params.moduleId || '').trim() as CopyableModuleId;
  if (raw !== 'question_studio' && raw !== 'tutor_connect' && raw !== 'class_routine') {
    res.status(400).json({ error: 'Invalid module identifier.' });
    return;
  }
  try {
    const { buffer, filename } = await buildModuleSourceZip(raw);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('[integrations/module-source/zip]', err);
    res.status(500).json({ error: 'মডিউল ZIP ফাইল তৈরি করা যায়নি।' });
  }
});

integrationsRouter.get('/full-site-source', requireStudioOrCentralAdmin, (_req, res) => {
  const bundle = buildFullSiteSourceBundle();
  res.json(bundle);
});

integrationsRouter.get('/full-site-source/zip', requireStudioOrCentralAdmin, async (_req, res) => {
  try {
    const { buffer, filename } = await buildFullSiteSourceZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('[integrations/full-site-source/zip]', err);
    res.status(500).json({ error: 'পূর্ণ সাইটের ZIP ফাইল তৈরি করা যায়নি।' });
  }
});

integrationsRouter.get('/export-db', requireStudioOrCentralAdmin, (_req, res) => {
  const snapshot = db.exportSnapshot();
  const safeSnapshot = {
    ...snapshot,
    users: snapshot.users.map(({ passwordHash: _p, ...u }) => u),
  };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="jogbiog-db-export.json"');
  res.send(JSON.stringify(safeSnapshot, null, 2));
});

integrationsRouter.get('/api-docs', (_req, res) => {
  res.json({
    basePath: '/api',
    mountExample: "app.use('/question-studio/api', createQuestionStudioApiRouter())",
    endpoints: [
      { group: 'Auth', method: 'POST', path: '/api/auth/register', desc: 'Register new user' },
      { group: 'Auth', method: 'POST', path: '/api/auth/login', desc: 'Login & obtain JWT' },
      { group: 'Auth', method: 'GET', path: '/api/auth/me', desc: 'Get authenticated profile' },
      { group: 'Generator', method: 'POST', path: '/api/generator/generate', desc: 'AI multi-set question paper generator' },
      { group: 'Generator', method: 'POST', path: '/api/generator/regenerate-question', desc: 'Regenerate single question block' },
      { group: 'Papers', method: 'GET/POST/PUT/DELETE', path: '/api/papers', desc: 'Question paper editor CRUD & versions' },
      { group: 'Papers', method: 'POST', path: '/api/papers/:id/publish', desc: 'Publish online/offline/free/paid' },
      { group: 'Export', method: 'GET', path: '/api/export/:paperId/docx', desc: 'Editable Microsoft Word (.docx) download' },
      { group: 'Payments', method: 'GET/POST', path: '/api/payments/config | /submit', desc: 'Personal bKash manual payment verification' },
      { group: 'Online Exam', method: 'POST/PUT', path: '/api/online-exam/:paperId/start', desc: 'Timed exam session, auto-save, auto-submit' },
      { group: 'Results', method: 'GET/POST', path: '/api/results/paper/:paperId', desc: 'Merit list, manual grading, CSV export' },
    ],
  });
});
