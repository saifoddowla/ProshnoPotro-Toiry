import { Router } from 'express';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, optionalAuth } from '../../middleware/auth';
import { isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';

export const examinationsRouter = Router();

examinationsRouter.get('/marketplace', optionalAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const { accessType, target, className, subject, examType, q, sort } = req.query;

  let papers = state.papers.filter(
    (p) => p.status === 'published' && p.publishConfig.visibility === 'public'
  );

  if (accessType === 'free' || accessType === 'paid') {
    papers = papers.filter((p) => p.publishConfig.accessType === accessType);
  }
  if (target === 'online' || target === 'offline') {
    papers = papers.filter(
      (p) => p.publishConfig.target === target || p.publishConfig.target === 'both'
    );
  }
  if (className && typeof className === 'string' && className !== 'all') {
    papers = papers.filter((p) => p.metadata.className === className);
  }
  if (subject && typeof subject === 'string' && subject !== 'all') {
    papers = papers.filter((p) => p.metadata.subject === subject);
  }
  if (examType && typeof examType === 'string' && examType !== 'all') {
    papers = papers.filter((p) => p.metadata.examType === examType);
  }
  if (q && typeof q === 'string' && q.trim()) {
    const term = q.trim().toLowerCase();
    papers = papers.filter(
      (p) =>
        p.metadata.title.toLowerCase().includes(term) ||
        p.metadata.institutionName.toLowerCase().includes(term) ||
        p.metadata.subject.toLowerCase().includes(term) ||
        p.ownerName.toLowerCase().includes(term)
    );
  }

  if (sort === 'participants') {
    papers = [...papers].sort((a, b) => b.participantsCount - a.participantsCount);
  } else if (sort === 'fee_low') {
    papers = [...papers].sort((a, b) => a.publishConfig.feeAmount - b.publishConfig.feeAmount);
  } else {
    papers = [...papers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  const summaries = papers.map((p) => ({
    id: p.id,
    shareToken: p.shareToken,
    title: p.metadata.title,
    examType: p.metadata.examType,
    institutionName: p.metadata.institutionName,
    ownerName: p.ownerName,
    className: p.metadata.className,
    subject: p.metadata.subject,
    subjectCode: p.metadata.subjectCode,
    totalMarks: p.metadata.totalMarks,
    durationHours: p.metadata.durationHours,
    durationMinutes: p.metadata.durationMinutes,
    examDate: p.metadata.examDate,
    language: p.metadata.language,
    sets: p.sets,
    publishConfig: {
      ...p.publishConfig,
      accessCode: undefined,
      requiresCode: Boolean(p.publishConfig.accessCode),
    },
    participantsCount: p.participantsCount,
    downloadsCount: p.downloadsCount,
    updatedAt: p.updatedAt,
  }));

  res.json({ examinations: summaries });
});

examinationsRouter.get('/main-site-papers', optionalAuth, (_req: AuthenticatedRequest, res) => {
  const state = db.read();
  const eligible = state.papers
    .filter(
      (p) =>
        p.status === 'published' &&
        (p.publishConfig.visibility === 'public' || Boolean(p.publishConfig.mainSiteSync?.enabled))
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((p) => ({
      ...p,
      ownerId: '',
      publishConfig: {
        ...p.publishConfig,
        accessCode: undefined,
      },
    }));

  res.json({ papers: eligible });
});

examinationsRouter.get('/:id/access-status', optionalAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const paper = state.papers.find(
    (p) => p.id === req.params.id || p.shareToken === req.params.id
  );
  if (!paper) {
    res.status(404).json({ error: 'পরীক্ষা পাওয়া যায়নি।' });
    return;
  }

  const viewer = req.user;
  const isOwnerOrAdmin =
    viewer &&
    (viewer.id === paper.ownerId || viewer.role === 'super_admin' || viewer.role === 'admin');

  const now = Date.now();
  const startAt = paper.publishConfig.startAt ? Date.parse(paper.publishConfig.startAt) : null;
  const endAt = paper.publishConfig.endAt ? Date.parse(paper.publishConfig.endAt) : null;

  const withinSchedule =
    (!startAt || now >= startAt) && (!endAt || now <= endAt);

  const userPayments = viewer
    ? state.payments.filter((pay) => pay.userId === viewer.id && pay.targetId === paper.id)
    : [];
  const paymentApproved = userPayments.some((p) => p.status === 'approved');
  const paymentPending = userPayments.some((p) => p.status === 'pending');

  const userAttemptsCount = viewer
    ? state.attempts.filter((a) => a.paperId === paper.id && a.studentId === viewer.id).length
    : 0;

  const isFree = paper.publishConfig.accessType === 'free' || isFreeAccessPromoActive();
  const canStart =
    Boolean(viewer) &&
    (isOwnerOrAdmin ||
      ((paper.status === 'published' || paper.status === 'link_only') &&
        withinSchedule &&
        (isFree || paymentApproved) &&
        userAttemptsCount < (paper.publishConfig.allowedAttempts || 1)));

  res.json({
    paperId: paper.id,
    title: paper.metadata.title,
    instructions: paper.metadata.instructions,
    className: paper.metadata.className,
    subject: paper.metadata.subject,
    totalMarks: paper.metadata.totalMarks,
    durationHours: paper.metadata.durationHours,
    durationMinutes: paper.metadata.durationMinutes,
    sets: paper.sets,
    publishConfig: {
      target: paper.publishConfig.target,
      accessType: paper.publishConfig.accessType,
      feeAmount: paper.publishConfig.feeAmount,
      requiresCode: Boolean(paper.publishConfig.accessCode),
      allowedAttempts: paper.publishConfig.allowedAttempts,
      startAt: paper.publishConfig.startAt,
      endAt: paper.publishConfig.endAt,
    },
    viewerStatus: {
      authenticated: Boolean(viewer),
      withinSchedule,
      paymentApproved: isFree || paymentApproved || Boolean(isOwnerOrAdmin),
      paymentPending,
      attemptsUsed: userAttemptsCount,
      canStart,
    },
  });
});
