import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  pushNotification,
  recordAuditLog,
  requireAuth,
  requireRole,
  sanitizeUser,
} from '../../middleware/auth';

export const adminRouter = Router();
export const supportRouter = Router();

supportRouter.post('/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
  const { subject, message } = req.body || {};
  if (!subject || !message) {
    res.status(400).json({ error: 'বিষয় এবং বিস্তারিত বিবরণ লিখুন।' });
    return;
  }
  const ticket = {
    id: `tkt_${crypto.randomBytes(5).toString('hex')}`,
    userId: req.user!.id,
    userName: req.user!.fullName,
    subject: String(subject).trim(),
    message: String(message).trim(),
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };
  db.write((draft) => {
    draft.complaints.unshift(ticket);
  });
  res.status(201).json({ ticket });
});

supportRouter.get('/complaints/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const tickets = state.complaints.filter((c) => c.userId === req.user!.id);
  res.json({ tickets });
});

adminRouter.use(requireAuth, requireRole('super_admin', 'admin'));

adminRouter.get('/overview', (_req, res) => {
  const state = db.read();
  const storage = db.getStorageStats();
  const approvedPayments = state.payments.filter((p) => p.status === 'approved');
  const pendingPayments = state.payments.filter((p) => p.status === 'pending');
  const totalRevenueBdt = approvedPayments.reduce((sum, p) => sum + p.amount, 0);

  res.json({
    metrics: {
      totalUsers: state.users.length,
      premiumUsers: state.users.filter((u) => u.tier === 'premium').length,
      totalInstitutions: state.institutions.length,
      totalPapers: state.papers.length,
      publishedExams: state.papers.filter((p) => p.status === 'published').length,
      totalAttempts: state.attempts.length,
      pendingPaymentsCount: pendingPayments.length,
      approvedPaymentsCount: approvedPayments.length,
      totalRevenueBdt,
      pendingQuestionBankCount: state.questionBank.filter((q) => q.scope === 'public_pending').length,
      openComplaintsCount: state.complaints.filter((c) => c.status !== 'resolved').length,
    },
    storage,
    settings: state.settings,
  });
});

adminRouter.get('/users', (_req, res) => {
  const state = db.read();
  res.json({ users: state.users.map(sanitizeUser) });
});

adminRouter.patch('/users/:id', (req: AuthenticatedRequest, res) => {
  const { role, tier, status } = req.body || {};
  const state = db.read();
  const target = state.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'ব্যবহারকারী পাওয়া যায়নি।' });
    return;
  }

  let updated;
  db.write((draft) => {
    const u = draft.users.find((x) => x.id === req.params.id);
    if (!u) return;
    if (role && req.user!.role === 'super_admin') u.role = role;
    if (tier === 'free' || tier === 'premium') {
      u.tier = tier;
      if (tier === 'premium' && !u.subscriptionExpiresAt) {
        u.subscriptionExpiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
      }
    }
    if (status === 'active' || status === 'suspended') u.status = status;
    updated = sanitizeUser(u);
  });

  recordAuditLog(
    req.user!,
    'ADMIN_UPDATED_USER',
    'user',
    `Updated ${target.fullName}: role=${role || target.role}, tier=${tier || target.tier}, status=${status || target.status}`,
    target.id
  );
  res.json({ user: updated });
});

adminRouter.get('/payments', (_req, res) => {
  const state = db.read();
  res.json({ payments: state.payments });
});

adminRouter.post('/payments/:id/review', (req: AuthenticatedRequest, res) => {
  const { decision, adminNote } = req.body || {};
  if (!['approved', 'rejected', 'refunded'].includes(decision)) {
    res.status(400).json({ error: 'সঠিক সিদ্ধান্ত দিন (approved / rejected / refunded)।' });
    return;
  }

  const state = db.read();
  const payment = state.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি।' });
    return;
  }

  const now = new Date().toISOString();
  let updatedPayment = payment;

  db.write((draft) => {
    const targetPay = draft.payments.find((p) => p.id === req.params.id);
    if (!targetPay) return;
    targetPay.status = decision;
    targetPay.reviewedBy = req.user!.fullName;
    targetPay.reviewedAt = now;
    targetPay.adminNote = adminNote ? String(adminNote).trim() : undefined;
    updatedPayment = targetPay;

    if (decision === 'approved') {
      const payer = draft.users.find((u) => u.id === targetPay.userId);
      if (payer && (targetPay.purpose === 'subscription_monthly' || targetPay.purpose === 'subscription_yearly')) {
        const days = targetPay.purpose === 'subscription_yearly' ? 365 : 30;
        payer.tier = 'premium';
        payer.subscriptionExpiresAt = new Date(Date.now() + days * 86400000).toISOString();
      }
    }
  });

  if (decision === 'approved') {
    pushNotification(
      payment.userId,
      'payment_approved',
      'বিকাশ পেমেন্ট অনুমোদিত হয়েছে',
      `আপনার TrxID: ${payment.transactionId} (৳${payment.amount}) অনুমোদিত হয়েছে এবং অ্যাক্সেস সক্রিয় করা হয়েছে।`
    );
  } else if (decision === 'rejected') {
    pushNotification(
      payment.userId,
      'payment_rejected',
      'বিকাশ পেমেন্ট প্রত্যাখ্যাত হয়েছে',
      `TrxID: ${payment.transactionId} যাচাই করা যায়নি। কারণ: ${adminNote || 'তথ্য অসামঞ্জস্যপূর্ণ'}।`
    );
  }

  recordAuditLog(
    req.user!,
    `PAYMENT_${decision.toUpperCase()}`,
    'payment',
    `TrxID ${payment.transactionId} (${payment.userName}) -> ${decision}`,
    payment.id
  );

  res.json({ payment: updatedPayment });
});

adminRouter.put('/settings', (req: AuthenticatedRequest, res) => {
  const payload = req.body || {};
  let nextSettings;
  db.write((draft) => {
    draft.settings = {
      ...draft.settings,
      bkashPersonalNumber: payload.bkashPersonalNumber ?? draft.settings.bkashPersonalNumber,
      bkashAccountHolderName: payload.bkashAccountHolderName ?? draft.settings.bkashAccountHolderName,
      bkashInstructionsBn: payload.bkashInstructionsBn ?? draft.settings.bkashInstructionsBn,
      bkashInstructionsEn: payload.bkashInstructionsEn ?? draft.settings.bkashInstructionsEn,
      freePlanLimits: {
        ...draft.settings.freePlanLimits,
        ...(payload.freePlanLimits || {}),
      },
      pricing: {
        ...draft.settings.pricing,
        ...(payload.pricing || {}),
      },
      aiSettings: {
        ...draft.settings.aiSettings,
        ...(payload.aiSettings || {}),
      },
      siteSettings: {
        ...draft.settings.siteSettings,
        ...(payload.siteSettings || {}),
      },
    };
    nextSettings = draft.settings;
  });

  recordAuditLog(req.user!, 'SETTINGS_UPDATED', 'settings', 'প্ল্যাটফর্ম সেটিংস ও বিকাশ কনফিগারেশন হালনাগাদ');
  res.json({ settings: nextSettings });
});

adminRouter.get('/moderation', (_req, res) => {
  const state = db.read();
  res.json({
    pendingQuestions: state.questionBank.filter((q) => q.scope === 'public_pending'),
    publishedPapers: state.papers.filter((p) => p.status === 'published'),
    complaints: state.complaints,
  });
});

adminRouter.post('/moderation/question/:id', (req: AuthenticatedRequest, res) => {
  const { approve } = req.body || {};
  db.write((draft) => {
    const q = draft.questionBank.find((x) => x.id === req.params.id);
    if (q) {
      q.scope = approve ? 'public_approved' : 'personal';
    }
  });
  recordAuditLog(
    req.user!,
    approve ? 'QB_APPROVED' : 'QB_REJECTED',
    'question_bank',
    `Question ${req.params.id}`,
    req.params.id
  );
  res.json({ ok: true });
});

adminRouter.post('/moderation/paper/:id/unpublish', (req: AuthenticatedRequest, res) => {
  db.write((draft) => {
    const p = draft.papers.find((x) => x.id === req.params.id);
    if (p) p.status = 'archived';
  });
  recordAuditLog(req.user!, 'PAPER_UNPUBLISHED_BY_ADMIN', 'paper', req.params.id, req.params.id);
  res.json({ ok: true });
});

adminRouter.post('/complaints/:id/resolve', (req: AuthenticatedRequest, res) => {
  const { adminReply, status } = req.body || {};
  db.write((draft) => {
    const t = draft.complaints.find((c) => c.id === req.params.id);
    if (t) {
      t.status = status || 'resolved';
      t.adminReply = adminReply || 'সমাধান করা হয়েছে।';
    }
  });
  res.json({ ok: true });
});

adminRouter.post('/announce', (req: AuthenticatedRequest, res) => {
  const { title, message } = req.body || {};
  if (!title || !message) {
    res.status(400).json({ error: 'ঘোষণার শিরোনাম ও বার্তা দিন।' });
    return;
  }
  const state = db.read();
  state.users.forEach((u) => {
    pushNotification(u.id, 'admin_announcement', String(title), String(message));
  });
  recordAuditLog(req.user!, 'ADMIN_BROADCAST', 'notification', String(title));
  res.json({ sentCount: state.users.length });
});

adminRouter.get('/logs', (_req, res) => {
  const state = db.read();
  res.json({ logs: state.auditLogs });
});
