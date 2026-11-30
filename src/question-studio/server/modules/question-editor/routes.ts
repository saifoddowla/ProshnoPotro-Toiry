import crypto from 'crypto';
import { Router } from 'express';
import { QuestionPaper } from '../../../shared/types';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  optionalAuth,
  pushNotification,
  recordAuditLog,
  requireAuth,
} from '../../middleware/auth';
import { validateDistributionAndDuration } from '../question-generator/geminiService';
import { isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';

export const editorRouter = Router();

function stripAnswerKeysIfUnauthorized(paper: QuestionPaper, viewerId?: string, viewerRole?: string): QuestionPaper {
  const isPrivileged =
    viewerId === paper.ownerId || viewerRole === 'super_admin' || viewerRole === 'admin';
  if (isPrivileged || paper.publishConfig.showAnswerKey) {
    return paper;
  }
  return {
    ...paper,
    questions: paper.questions.map((q) => ({
      ...q,
      correctAnswer: undefined,
      correctOptionIndices: undefined,
      markingScheme: undefined,
      subQuestions: q.subQuestions?.map((sq) => ({ ...sq, correctAnswer: undefined })),
    })),
  };
}

editorRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const user = req.user!;
  const isAdmin = user.role === 'super_admin' || user.role === 'admin';
  const papers = isAdmin
    ? state.papers
    : state.papers.filter(
        (p) =>
          p.ownerId === user.id ||
          (p.institutionId && user.institutionIds.includes(p.institutionId))
      );
  res.json({ papers });
});

editorRouter.get('/:id', optionalAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const paper = state.papers.find(
    (p) => p.id === req.params.id || p.shareToken === req.params.id
  );
  if (!paper) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }

  const viewer = req.user;
  const isOwnerOrAdmin =
    viewer &&
    (viewer.id === paper.ownerId ||
      viewer.role === 'super_admin' ||
      viewer.role === 'admin' ||
      (paper.institutionId && viewer.institutionIds.includes(paper.institutionId)));

  const isPublishedPublicOrLink =
    paper.status === 'published' || paper.status === 'link_only';

  if (!isOwnerOrAdmin && !isPublishedPublicOrLink) {
    res.status(403).json({ error: 'অপ্রকাশিত প্রশ্নপত্রে আপনার প্রবেশাধিকার নেই।' });
    return;
  }

  res.json({ paper: stripAnswerKeysIfUnauthorized(paper, viewer?.id, viewer?.role) });
});

editorRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const user = state.users.find((u) => u.id === req.user!.id);
  if (!user) {
    res.status(401).json({ error: 'User not found' });
    return;
  }

  const { metadata, syllabus, distribution, difficulty, sets, questions, design, institutionId } = req.body || {};
  if (!metadata || !metadata.title) {
    res.status(400).json({ error: 'প্রশ্নপত্রের শিরোনাম দিন।' });
    return;
  }

  const now = new Date().toISOString();
  const paperId = `paper_${crypto.randomBytes(6).toString('hex')}`;
  const isFree = !isFreeAccessPromoActive() && user.tier === 'free';
  const limits = state.settings.freePlanLimits;

  const newPaper: QuestionPaper = {
    id: paperId,
    ownerId: user.id,
    ownerName: user.fullName,
    institutionId: institutionId || undefined,
    metadata,
    syllabus: syllabus || { pageRanges: [], chapters: [], topics: [], manualText: '', uploadedFileIds: [] },
    distribution: distribution || [],
    difficulty: difficulty || { mode: 'mixed', easyPercent: 30, moderatePercent: 50, difficultPercent: 20 },
    sets: sets || [{ id: 'set_a', name: 'সেট ক', label: 'ক' }],
    questions: questions || [],
    design: design || {
      templateStyle: 'private_school',
      orientation: 'portrait',
      marginTopMm: 14,
      marginRightMm: 14,
      marginBottomMm: 14,
      marginLeftMm: 14,
      headerText: metadata.institutionName || metadata.title,
      footerText: 'JOGBIOG QUESTION STUDIO',
      showPageNumbers: true,
      institutionName: metadata.institutionName || 'প্রতিষ্ঠানের নাম',
      watermark: {
        enabled: true,
        text: isFree ? limits.mandatoryWatermarkText : metadata.institutionName || limits.mandatoryWatermarkText,
        position: 'diagonal',
        size: 36,
        color: '#0f294a',
        opacity: 0.1,
        rotation: -32,
        font: 'Hind Siliguri',
        showContactLine: isFree,
      },
    },
    status: 'draft',
    publishConfig: {
      target: 'both',
      visibility: 'private',
      accessType: 'free',
      feeAmount: 0,
      allowedAttempts: 1,
      showAnswerKey: false,
      allowedSetIds: (sets || [{ id: 'set_a' }]).map((s: { id: string }) => s.id),
      categoryTags: [metadata.className || '', metadata.subject || ''].filter(Boolean),
    },
    shareToken: crypto.randomBytes(6).toString('hex'),
    participantsCount: 0,
    downloadsCount: 0,
    versions: [
      {
        versionId: 'v1',
        savedAt: now,
        savedBy: user.fullName,
        note: 'ম্যানুয়ালি তৈরি খসড়া',
        questionsCount: (questions || []).length,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  db.write((draft) => {
    draft.papers.unshift(newPaper);
  });

  res.status(201).json({ paper: newPaper });
});

editorRouter.put('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const paper = state.papers.find((p) => p.id === req.params.id);
  if (!paper) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }
  const user = req.user!;
  if (
    paper.ownerId !== user.id &&
    user.role !== 'super_admin' &&
    user.role !== 'admin'
  ) {
    res.status(403).json({ error: 'এই প্রশ্নপত্র সম্পাদনা করার অনুমতি নেই।' });
    return;
  }

  const { metadata, syllabus, distribution, sets, questions, design, status, publishConfig, versionNote } = req.body || {};
  if (metadata && distribution && distribution.length > 0) {
    const check = validateDistributionAndDuration(metadata, distribution);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }
  }

  const now = new Date().toISOString();
  let updatedPaper: QuestionPaper | undefined;

  db.write((draft) => {
    const target = draft.papers.find((p) => p.id === req.params.id);
    if (!target) return;
    if (metadata) target.metadata = metadata;
    if (syllabus) target.syllabus = syllabus;
    if (distribution) target.distribution = distribution;
    if (sets) target.sets = sets;
    if (questions) target.questions = questions;
    if (publishConfig && typeof publishConfig === 'object') {
      target.publishConfig = {
        ...target.publishConfig,
        ...publishConfig,
      };
    }
    if (design) {
      // Enforce mandatory centered JOGBIOG watermark for free users; paid users can freely toggle/customize
      if (!isFreeAccessPromoActive() && user.tier === 'free') {
        design.watermark = {
          ...(design.watermark || target.design.watermark),
          enabled: true,
          position: 'center',
          text: draft.settings.freePlanLimits.mandatoryWatermarkText,
          showContactLine: true,
        };
      } else {
        design.watermark = {
          ...(design.watermark || target.design.watermark),
          showContactLine: false,
        };
      }
      target.design = design;
    }
    if (status) target.status = status;
    target.updatedAt = now;
    target.versions.unshift({
      versionId: `v${target.versions.length + 1}`,
      savedAt: now,
      savedBy: user.fullName,
      note: versionNote || 'সম্পাদিত ও সংরক্ষিত',
      questionsCount: target.questions.length,
    });
    if (target.versions.length > 20) {
      target.versions = target.versions.slice(0, 20);
    }
    updatedPaper = target;
  });

  res.json({ paper: updatedPaper });
});

editorRouter.post('/:id/publish', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const paper = state.papers.find((p) => p.id === req.params.id);
  if (!paper) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }
  if (
    paper.ownerId !== req.user!.id &&
    req.user!.role !== 'super_admin' &&
    req.user!.role !== 'admin'
  ) {
    res.status(403).json({ error: 'প্রকাশ করার অনুমতি নেই।' });
    return;
  }

  const { status, publishConfig } = req.body || {};
  const allowedStatuses = ['draft', 'final', 'published', 'private', 'link_only', 'scheduled', 'archived'];
  const nextStatus = allowedStatuses.includes(status) ? status : 'published';
  const now = new Date().toISOString();
  let updated: QuestionPaper | undefined;

  db.write((draft) => {
    const target = draft.papers.find((p) => p.id === req.params.id);
    if (!target) return;
    target.status = nextStatus;
    if (publishConfig) {
      target.publishConfig = {
        ...target.publishConfig,
        ...publishConfig,
      };
    }
    target.updatedAt = now;
    updated = target;
  });

  if (nextStatus === 'published') {
    pushNotification(
      req.user!.id,
      'exam_published',
      'প্রশ্নপত্র প্রকাশিত হয়েছে',
      `"${paper.metadata.title}" সফলভাবে প্রকাশিত হয়েছে (${updated?.publishConfig.target === 'both' ? 'অনলাইন ও অফলাইন' : updated?.publishConfig.target})।`
    );
    recordAuditLog(req.user!, 'PAPER_PUBLISHED', 'paper', paper.metadata.title, paper.id);
  }

  res.json({ paper: updated });
});

editorRouter.post('/:id/duplicate', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const source = state.papers.find((p) => p.id === req.params.id);
  if (!source) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }
  if (source.ownerId !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'ডুপ্লিকেট করার অনুমতি নেই।' });
    return;
  }

  const now = new Date().toISOString();
  const copy: QuestionPaper = {
    ...structuredClone(source),
    id: `paper_${crypto.randomBytes(6).toString('hex')}`,
    ownerId: req.user!.id,
    ownerName: req.user!.fullName,
    status: 'draft',
    shareToken: crypto.randomBytes(6).toString('hex'),
    participantsCount: 0,
    downloadsCount: 0,
    createdAt: now,
    updatedAt: now,
    metadata: {
      ...source.metadata,
      title: `${source.metadata.title} (কপি)`,
    },
  };

  db.write((draft) => {
    draft.papers.unshift(copy);
  });

  res.status(201).json({ paper: copy });
});

editorRouter.delete('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const target = state.papers.find((p) => p.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }
  if (
    target.ownerId !== req.user!.id &&
    req.user!.role !== 'super_admin' &&
    req.user!.role !== 'admin'
  ) {
    res.status(403).json({ error: 'মুছে ফেলার অনুমতি নেই।' });
    return;
  }
  const hasAttempts = state.attempts.some((a) => a.paperId === target.id);
  if (hasAttempts && req.user!.role !== 'super_admin') {
    res.status(400).json({
      error: 'এই পরীক্ষায় শিক্ষার্থীরা অংশগ্রহণ করেছে। রেকর্ড সুরক্ষার জন্য সরাসরি মুছে ফেলার বদলে আর্কাইভ করুন।',
    });
    return;
  }

  db.write((draft) => {
    draft.papers = draft.papers.filter((p) => p.id !== req.params.id);
  });
  recordAuditLog(req.user!, 'PAPER_DELETED', 'paper', target.metadata.title, target.id);
  res.json({ ok: true });
});
