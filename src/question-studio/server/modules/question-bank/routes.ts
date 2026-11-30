import crypto from 'crypto';
import { Router } from 'express';
import { QuestionBankItem } from '../../../shared/types';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, optionalAuth, requireAuth } from '../../middleware/auth';

export const questionBankRouter = Router();

questionBankRouter.get('/', optionalAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const viewer = req.user;
  const { scope, className, subject, type, difficulty, q } = req.query;

  let items = state.questionBank.filter((item) => {
    if (item.scope === 'public_approved') return true;
    if (!viewer) return false;
    if (viewer.role === 'super_admin' || viewer.role === 'admin') return true;
    if (item.ownerId === viewer.id) return true;
    if (item.scope === 'institutional' && item.institutionId && viewer.institutionIds.includes(item.institutionId)) {
      return true;
    }
    return false;
  });

  if (scope && typeof scope === 'string' && scope !== 'all') {
    items = items.filter((i) => i.scope === scope);
  }
  if (className && typeof className === 'string' && className !== 'all') {
    items = items.filter((i) => i.className === className);
  }
  if (subject && typeof subject === 'string' && subject !== 'all') {
    items = items.filter((i) => i.subject === subject);
  }
  if (type && typeof type === 'string' && type !== 'all') {
    items = items.filter((i) => i.type === type);
  }
  if (difficulty && typeof difficulty === 'string' && difficulty !== 'all') {
    items = items.filter((i) => i.difficulty === difficulty);
  }
  if (q && typeof q === 'string' && q.trim()) {
    const term = q.trim().toLowerCase();
    items = items.filter(
      (i) =>
        i.text.toLowerCase().includes(term) ||
        i.chapter.toLowerCase().includes(term) ||
        i.topic.toLowerCase().includes(term) ||
        i.tags.some((t) => t.toLowerCase().includes(term))
    );
  }

  res.json({ items });
});

questionBankRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body || {};
  if (!body.text || !body.subject || !body.className) {
    res.status(400).json({ error: 'প্রশ্ন, শ্রেণি এবং বিষয় উল্লেখ করা আবশ্যক।' });
    return;
  }

  let scope: QuestionBankItem['scope'] = 'personal';
  if (body.scope === 'institutional' && body.institutionId) {
    scope = 'institutional';
  } else if (body.scope === 'public_pending' || body.scope === 'public_approved') {
    scope =
      req.user!.role === 'super_admin' || req.user!.role === 'admin'
        ? 'public_approved'
        : 'public_pending';
  }

  const item: QuestionBankItem = {
    id: `qb_${crypto.randomBytes(6).toString('hex')}`,
    ownerId: req.user!.id,
    institutionId: body.institutionId || undefined,
    scope,
    educationLevel: body.educationLevel || 'মাধ্যমিক',
    className: body.className,
    subject: body.subject,
    chapter: body.chapter || '',
    topic: body.topic || '',
    board: body.board || 'ঢাকা বোর্ড (Dhaka Board)',
    academicYear: body.academicYear || '২০২৬',
    type: body.type || 'short_question',
    difficulty: body.difficulty || 'moderate',
    marks: Number(body.marks) || 1,
    text: String(body.text).trim(),
    options: Array.isArray(body.options) ? body.options : undefined,
    correctAnswer: body.correctAnswer || undefined,
    subQuestions: Array.isArray(body.subQuestions) ? body.subQuestions : undefined,
    markingScheme: body.markingScheme || undefined,
    tags: Array.isArray(body.tags) ? body.tags : [],
    createdAt: new Date().toISOString(),
  };

  db.write((draft) => {
    draft.questionBank.unshift(item);
  });

  res.status(201).json({ item });
});

questionBankRouter.put('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const target = state.questionBank.find((i) => i.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'প্রশ্ন পাওয়া যায়নি।' });
    return;
  }
  if (target.ownerId !== req.user!.id && req.user!.role !== 'super_admin' && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'সম্পাদনা করার অনুমতি নেই।' });
    return;
  }

  let updated: QuestionBankItem | undefined;
  db.write((draft) => {
    const item = draft.questionBank.find((i) => i.id === req.params.id);
    if (!item) return;
    Object.assign(item, {
      ...req.body,
      id: item.id,
      ownerId: item.ownerId,
      createdAt: item.createdAt,
    });
    updated = item;
  });
  res.json({ item: updated });
});

questionBankRouter.delete('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const target = state.questionBank.find((i) => i.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'প্রশ্ন পাওয়া যায়নি।' });
    return;
  }
  if (target.ownerId !== req.user!.id && req.user!.role !== 'super_admin' && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'মুছে ফেলার অনুমতি নেই।' });
    return;
  }
  db.write((draft) => {
    draft.questionBank = draft.questionBank.filter((i) => i.id !== req.params.id);
  });
  res.json({ ok: true });
});
