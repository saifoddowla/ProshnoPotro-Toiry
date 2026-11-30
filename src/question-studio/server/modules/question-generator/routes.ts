import crypto from 'crypto';
import { Router } from 'express';
import { QuestionPaper } from '../../../shared/types';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, recordAuditLog, requireAuth } from '../../middleware/auth';
import { isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';
import {
  generateQuestionPaperWithAI,
  parseGeminiError,
  regenerateSingleQuestionWithAI,
  validateDistributionAndDuration,
} from './geminiService';

export const generatorRouter = Router();

generatorRouter.post('/generate', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { metadata, syllabus, distribution, difficulty, sets, design, institutionId } = req.body || {};
    if (!metadata || !syllabus || !distribution || !sets) {
      res.status(400).json({ error: 'প্রশ্নপত্র তৈরির সম্পূর্ণ তথ্য প্রদান করুন।' });
      return;
    }

    const state = db.read();
    const user = state.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return;
    }

    const isPromoFree = isFreeAccessPromoActive();
    if (!isPromoFree && user.tier === 'free') {
      if (user.papersCreatedCount >= state.settings.freePlanLimits.maxPapersPerMonth) {
        res.status(403).json({
          error: `ফ্রি অ্যাকাউন্টে সর্বোচ্চ ${state.settings.freePlanLimits.maxPapersPerMonth}টি প্রশ্নপত্র তৈরি করা যায়। প্রিমিয়ামে আপগ্রেড করুন।`,
        });
        return;
      }
      if (Array.isArray(sets) && sets.length > state.settings.freePlanLimits.maxSetsPerPaper) {
        res.status(403).json({
          error: `ফ্রি অ্যাকাউন্টে সর্বোচ্চ ${state.settings.freePlanLimits.maxSetsPerPaper}টি সেট তৈরি করা যায়। প্রিমিয়াম অ্যাকাউন্টে আনলিমিটেড সেট তৈরি করা যাবে।`,
        });
        return;
      }
    }

    const check = validateDistributionAndDuration(metadata, distribution);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    let syllabusReferenceText = '';
    if (syllabus.savedSyllabusId) {
      const saved = state.syllabi.find((s) => s.id === syllabus.savedSyllabusId);
      if (saved) {
        syllabusReferenceText = `${saved.chapter}\n${saved.learningOutcomes}\n${saved.contentExcerpt}`;
      }
    }

    const result = await generateQuestionPaperWithAI({
      metadata,
      syllabus,
      distribution,
      difficulty: difficulty || { mode: 'mixed', easyPercent: 30, moderatePercent: 50, difficultPercent: 20 },
      sets,
      syllabusReferenceText,
    });

    if (!result.questions || result.questions.length === 0) {
      res.status(502).json({
        error: 'AI মডেল থেকে কোনো পূর্ণাঙ্গ প্রশ্ন তৈরি হয়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন অথবা ম্যানুয়াল প্রশ্নপত্র অপশন ব্যবহার করুন।',
        code: 'AI_GENERATION_FAILED',
      });
      return;
    }

    const now = new Date().toISOString();
    const paperId = `paper_${crypto.randomBytes(6).toString('hex')}`;
    const isFree = !isPromoFree && user.tier === 'free';
    const limits = state.settings.freePlanLimits;

    const newPaper: QuestionPaper = {
      id: paperId,
      ownerId: user.id,
      ownerName: req.body?.teacherName || user.fullName,
      institutionId: institutionId || undefined,
      metadata,
      syllabus,
      distribution,
      difficulty: difficulty || { mode: 'mixed', easyPercent: 30, moderatePercent: 50, difficultPercent: 20 },
      sets,
      questions: result.questions,
      validationReport: result.validationReport,
      design: design || {
        templateStyle: 'private_school',
        orientation: 'portrait',
        marginTopMm: 14,
        marginRightMm: 14,
        marginBottomMm: 14,
        marginLeftMm: 14,
        headerText: metadata.institutionName || metadata.title,
        footerText: `${metadata.subject} • পূর্ণমান: ${metadata.totalMarks}`,
        showPageNumbers: true,
        institutionName: metadata.institutionName || 'শিক্ষা প্রতিষ্ঠান',
        teacherName: req.body?.teacherName || user.fullName,
        contactMobile: req.body?.contactMobile || user.mobile,
        watermark: {
          enabled: true,
          text: isFree ? limits.mandatoryWatermarkText : metadata.institutionName || user.fullName,
          position: isFree ? 'center' : (req.body?.watermarkPosition || 'center'),
          size: 32,
          color: '#0f294a',
          opacity: 0.12,
          rotation: isFree ? 0 : -28,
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
        allowedSetIds: sets.map((s: { id: string }) => s.id),
        categoryTags: [metadata.className, metadata.subject],
      },
      shareToken: crypto.randomBytes(6).toString('hex'),
      participantsCount: 0,
      downloadsCount: 0,
      versions: [
        {
          versionId: 'v1',
          savedAt: now,
          savedBy: user.fullName,
          note: 'AI দ্বারা তৈরি খসড়া',
          questionsCount: result.questions.length,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const estimatedBytes = Buffer.byteLength(JSON.stringify(newPaper), 'utf-8');
    db.write((draft) => {
      draft.papers.unshift(newPaper);
      const u = draft.users.find((x) => x.id === user.id);
      if (u) {
        u.papersCreatedCount += 1;
        u.storageUsedBytes += estimatedBytes;
      }
    });

    recordAuditLog(user, 'AI_PAPER_GENERATED', 'paper', newPaper.metadata.title, paperId);

    res.status(201).json({
      paper: newPaper,
      validationReport: result.validationReport,
    });
  } catch (err) {
    const geminiErr = parseGeminiError(err);
    res.status(geminiErr.statusCode).json({
      error: geminiErr.userMessage,
      code: geminiErr.code,
      retryDelay: geminiErr.retryDelay,
      isQuotaError: geminiErr.statusCode === 429,
    });
  }
});

generatorRouter.post('/regenerate-question', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { metadata, syllabus, existingQuestion, reason } = req.body || {};
    if (!metadata || !syllabus || !existingQuestion) {
      res.status(400).json({ error: 'প্রশ্ন পুনর্গঠনের তথ্য অসম্পূর্ণ।' });
      return;
    }
    const updated = await regenerateSingleQuestionWithAI({
      metadata,
      syllabus,
      existingQuestion,
      reason,
    });
    res.json({ question: updated });
  } catch (err) {
    const geminiErr = parseGeminiError(err);
    res.status(geminiErr.statusCode).json({
      error: geminiErr.userMessage,
      code: geminiErr.code,
      retryDelay: geminiErr.retryDelay,
      isQuotaError: geminiErr.statusCode === 429,
    });
  }
});
