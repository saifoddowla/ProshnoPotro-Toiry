import crypto from 'crypto';
import { Router } from 'express';
import { computeGradeFromPercent, DEFAULT_BD_GRADING_RULES } from '../../../shared/i18n';
import { ExamAttempt, QuestionBlock, QuestionPaper } from '../../../shared/types';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  pushNotification,
  recordAuditLog,
  requireAuth,
} from '../../middleware/auth';
import { isFreeAccessPromoActive } from '../../../../utils/freeAccessPromo';

export const onlineExamRouter = Router();

function sanitizeQuestionsForExaminee(questions: QuestionBlock[]): Omit<QuestionBlock, 'correctAnswer' | 'correctOptionIndices' | 'markingScheme'>[] {
  return questions.map((q) => ({
    ...q,
    correctAnswer: undefined,
    correctOptionIndices: undefined,
    markingScheme: undefined,
    subQuestions: q.subQuestions?.map((sq) => ({
      ...sq,
      correctAnswer: undefined,
    })),
  }));
}

function evaluateAttempt(paper: QuestionPaper, attempt: ExamAttempt): ExamAttempt {
  const setQuestions = paper.questions.filter((q) => q.setId === attempt.setId);
  let objectiveScore = 0;
  let hasSubjective = false;
  let subjectiveScore = 0;

  for (const q of setQuestions) {
    const ans = attempt.answers[q.id];
    if (q.type === 'mcq' || q.type === 'true_false') {
      if (
        ans &&
        typeof ans.selectedOptionIndex === 'number' &&
        q.correctOptionIndices?.includes(ans.selectedOptionIndex)
      ) {
        objectiveScore += q.marks;
      }
    } else if (q.type === 'multiple_select') {
      if (
        ans &&
        Array.isArray(ans.selectedOptionIndices) &&
        Array.isArray(q.correctOptionIndices)
      ) {
        const expected = [...q.correctOptionIndices].sort().join(',');
        const given = [...ans.selectedOptionIndices].sort().join(',');
        if (expected && expected === given) {
          objectiveScore += q.marks;
        }
      }
    } else if (q.type === 'fill_in_blanks' && q.correctAnswer) {
      if (
        ans?.textAnswer &&
        ans.textAnswer.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase()
      ) {
        objectiveScore += q.marks;
      }
    } else {
      hasSubjective = true;
      const manual = attempt.manualScores[q.id];
      if (manual) {
        subjectiveScore += Number(manual.score) || 0;
      }
    }
  }

  const totalScore = objectiveScore + subjectiveScore;
  const maxScore = paper.metadata.totalMarks || setQuestions.reduce((sum, q) => sum + q.marks, 0);
  const percentage = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(2)) : 0;

  const state = db.read();
  const inst = paper.institutionId
    ? state.institutions.find((i) => i.id === paper.institutionId)
    : undefined;
  const gradingRules = inst?.gradingRules || DEFAULT_BD_GRADING_RULES;
  const { letter, gpa } = computeGradeFromPercent(percentage, gradingRules);

  const allManualGraded = setQuestions
    .filter(
      (q) =>
        q.type !== 'mcq' &&
        q.type !== 'true_false' &&
        q.type !== 'multiple_select' &&
        !(q.type === 'fill_in_blanks' && q.correctAnswer)
    )
    .every((q) => Boolean(attempt.manualScores[q.id]));

  return {
    ...attempt,
    objectiveScore,
    subjectiveScore,
    totalScore,
    maxScore,
    percentage,
    grade: letter,
    gpa,
    evaluationStatus:
      !hasSubjective || allManualGraded ? 'evaluated' : 'pending_subjective',
  };
}

onlineExamRouter.post('/:paperId/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const { accessCode, requestedSetId } = req.body || {};
  const state = db.read();
  const paper = state.papers.find(
    (p) => p.id === req.params.paperId || p.shareToken === req.params.paperId
  );

  if (!paper) {
    res.status(404).json({ error: 'পরীক্ষা পাওয়া যায়নি।' });
    return;
  }

  const user = req.user!;
  const isOwnerOrAdmin =
    user.id === paper.ownerId || user.role === 'super_admin' || user.role === 'admin';

  if (
    !isOwnerOrAdmin &&
    paper.status !== 'published' &&
    paper.status !== 'link_only'
  ) {
    res.status(403).json({ error: 'এই পরীক্ষাটি এখনো প্রকাশিত হয়নি।' });
    return;
  }

  if (paper.publishConfig.target === 'offline') {
    res.status(400).json({ error: 'এটি শুধুমাত্র অফলাইন ডাউনলোডের জন্য প্রকাশিত।' });
    return;
  }

  if (!isOwnerOrAdmin && paper.publishConfig.accessCode) {
    if (String(accessCode || '').trim() !== paper.publishConfig.accessCode.trim()) {
      res.status(403).json({ error: 'সঠিক পরীক্ষার অ্যাক্সেস কোড (Access Code) দিন।' });
      return;
    }
  }

  if (!isOwnerOrAdmin && !isFreeAccessPromoActive() && paper.publishConfig.accessType === 'paid') {
    const paidApproved = state.payments.some(
      (pay) =>
        pay.userId === user.id &&
        pay.targetId === paper.id &&
        pay.status === 'approved'
    );
    if (!paidApproved) {
      res.status(402).json({
        error: 'এটি একটি পেইড পরীক্ষা। অংশগ্রহণের জন্য বিকাশ পেমেন্ট জমা ও অ্যাডমিন অনুমোদন প্রয়োজন।',
      });
      return;
    }
  }

  // Resume existing in-progress attempt if valid
  const existingInProgress = state.attempts.find(
    (a) =>
      a.paperId === paper.id &&
      a.studentId === user.id &&
      !a.submittedAt &&
      Date.parse(a.expiresAt) > Date.now()
  );

  if (existingInProgress) {
    const questions = sanitizeQuestionsForExaminee(
      paper.questions.filter((q) => q.setId === existingInProgress.setId)
    );
    res.json({
      attempt: existingInProgress,
      paper: {
        id: paper.id,
        title: paper.metadata.title,
        institutionName: paper.metadata.institutionName,
        className: paper.metadata.className,
        subject: paper.metadata.subject,
        totalMarks: paper.metadata.totalMarks,
        durationHours: paper.metadata.durationHours,
        durationMinutes: paper.metadata.durationMinutes,
        instructions: paper.metadata.instructions,
      },
      questions,
    });
    return;
  }

  const attemptsCount = state.attempts.filter(
    (a) => a.paperId === paper.id && a.studentId === user.id
  ).length;

  if (!isOwnerOrAdmin && attemptsCount >= (paper.publishConfig.allowedAttempts || 1)) {
    res.status(403).json({ error: 'আপনার অনুমোদিত অংশগ্রহণের সংখ্যা শেষ হয়ে গেছে।' });
    return;
  }

  const allowedSets = paper.publishConfig.allowedSetIds?.length
    ? paper.sets.filter((s) => paper.publishConfig.allowedSetIds.includes(s.id))
    : paper.sets;

  const chosenSet =
    allowedSets.find((s) => s.id === requestedSetId) ||
    allowedSets[attemptsCount % Math.max(1, allowedSets.length)] ||
    paper.sets[0];

  const durationMs =
    ((paper.metadata.durationHours || 0) * 60 + (paper.metadata.durationMinutes || 30)) *
    60 *
    1000;
  const nowMs = Date.now();

  const newAttempt: ExamAttempt = {
    id: `att_${crypto.randomBytes(6).toString('hex')}`,
    paperId: paper.id,
    paperTitle: paper.metadata.title,
    setId: chosenSet.id,
    studentId: user.id,
    studentName: user.fullName,
    studentMobile: user.mobile,
    startedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + durationMs).toISOString(),
    autoSubmitted: false,
    answers: {},
    manualScores: {},
    objectiveScore: 0,
    subjectiveScore: 0,
    totalScore: 0,
    maxScore: paper.metadata.totalMarks,
    percentage: 0,
    grade: 'N/A',
    gpa: 0,
    evaluationStatus: 'in_progress',
  };

  db.write((draft) => {
    draft.attempts.unshift(newAttempt);
    const p = draft.papers.find((x) => x.id === paper.id);
    if (p) p.participantsCount += 1;
  });

  const questions = sanitizeQuestionsForExaminee(
    paper.questions.filter((q) => q.setId === chosenSet.id)
  );

  res.status(201).json({
    attempt: newAttempt,
    paper: {
      id: paper.id,
      title: paper.metadata.title,
      institutionName: paper.metadata.institutionName,
      className: paper.metadata.className,
      subject: paper.metadata.subject,
      totalMarks: paper.metadata.totalMarks,
      durationHours: paper.metadata.durationHours,
      durationMinutes: paper.metadata.durationMinutes,
      instructions: paper.metadata.instructions,
      setName: chosenSet.name,
    },
    questions,
  });
});

onlineExamRouter.put('/attempt/:attemptId/answer', requireAuth, (req: AuthenticatedRequest, res) => {
  const { questionId, selectedOptionIndex, selectedOptionIndices, textAnswer } = req.body || {};
  if (!questionId) {
    res.status(400).json({ error: 'questionId missing' });
    return;
  }

  const state = db.read();
  const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
  if (!attempt || attempt.studentId !== req.user!.id) {
    res.status(404).json({ error: 'পরীক্ষার সেশন পাওয়া যায়নি।' });
    return;
  }
  if (attempt.submittedAt) {
    res.status(400).json({ error: 'পরীক্ষা ইতিমধ্যে জমা দেওয়া হয়েছে।' });
    return;
  }

  db.write((draft) => {
    const target = draft.attempts.find((a) => a.id === req.params.attemptId);
    if (!target) return;
    target.answers[questionId] = {
      selectedOptionIndex,
      selectedOptionIndices,
      textAnswer,
      updatedAt: new Date().toISOString(),
    };
  });

  res.json({ saved: true, savedAt: new Date().toISOString() });
});

onlineExamRouter.post('/attempt/:attemptId/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const { autoSubmitted, answers } = req.body || {};
  const state = db.read();
  const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
  if (!attempt || attempt.studentId !== req.user!.id) {
    res.status(404).json({ error: 'পরীক্ষার সেশন পাওয়া যায়নি।' });
    return;
  }
  if (attempt.submittedAt) {
    res.json({ attempt });
    return;
  }

  const paper = state.papers.find((p) => p.id === attempt.paperId);
  if (!paper) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }

  let finalized: ExamAttempt | undefined;
  db.write((draft) => {
    const target = draft.attempts.find((a) => a.id === req.params.attemptId);
    if (!target) return;
    if (answers && typeof answers === 'object') {
      target.answers = { ...target.answers, ...answers };
    }
    target.submittedAt = new Date().toISOString();
    target.autoSubmitted = Boolean(autoSubmitted);
    const evaluated = evaluateAttempt(paper, target);
    Object.assign(target, evaluated);
    finalized = target;
  });

  pushNotification(
    req.user!.id,
    'exam_completed',
    'পরীক্ষা সফলভাবে জমা হয়েছে',
    `"${paper.metadata.title}" পরীক্ষা জমা দেওয়া হয়েছে। ${finalized?.evaluationStatus === 'evaluated' ? 'আপনার অবজেক্টিভ ফলাফল প্রস্তুত।' : 'লিখিত প্রশ্নের মূল্যায়ন শেষে চূড়ান্ত ফলাফল প্রকাশিত হবে।'}`
  );
  recordAuditLog(
    req.user!,
    autoSubmitted ? 'EXAM_AUTO_SUBMITTED' : 'EXAM_SUBMITTED',
    'attempt',
    paper.metadata.title,
    attempt.id
  );

  res.json({ attempt: finalized });
});
