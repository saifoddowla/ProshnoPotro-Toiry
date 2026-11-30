import { Router } from 'express';
import { computeGradeFromPercent, DEFAULT_BD_GRADING_RULES } from '../../../shared/i18n';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  pushNotification,
  recordAuditLog,
  requireAuth,
} from '../../middleware/auth';

export const resultsRouter = Router();

resultsRouter.get('/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const attempts = state.attempts
    .filter((a) => a.studentId === req.user!.id && a.submittedAt)
    .map((a) => {
      const paper = state.papers.find((p) => p.id === a.paperId);
      const publishAt = paper?.publishConfig.resultPublishAt
        ? Date.parse(paper.publishConfig.resultPublishAt)
        : null;
      const isPublished = !publishAt || Date.now() >= publishAt;
      if (!isPublished) {
        return {
          ...a,
          objectiveScore: 0,
          subjectiveScore: 0,
          totalScore: 0,
          percentage: 0,
          grade: 'অপেক্ষমাণ',
          resultHiddenUntil: paper?.publishConfig.resultPublishAt,
        };
      }
      return {
        ...a,
        showAnswerKey: Boolean(paper?.publishConfig.showAnswerKey),
      };
    });
  res.json({ results: attempts });
});

resultsRouter.get('/paper/:paperId', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const paper = state.papers.find((p) => p.id === req.params.paperId);
  if (!paper) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }
  const user = req.user!;
  const isAuthorized =
    paper.ownerId === user.id ||
    user.role === 'super_admin' ||
    user.role === 'admin' ||
    (paper.institutionId && user.institutionIds.includes(paper.institutionId));

  if (!isAuthorized) {
    res.status(403).json({ error: 'অন্য শিক্ষার্থীর গোপন ফলাফল দেখার অনুমতি নেই।' });
    return;
  }

  const attempts = state.attempts
    .filter((a) => a.paperId === paper.id && a.submittedAt)
    .sort((a, b) => b.totalScore - a.totalScore)
    .map((a, index) => ({ ...a, rank: index + 1 }));

  res.json({
    paper: {
      id: paper.id,
      title: paper.metadata.title,
      totalMarks: paper.metadata.totalMarks,
      questions: paper.questions,
    },
    attempts,
  });
});

resultsRouter.post('/attempt/:attemptId/grade', requireAuth, (req: AuthenticatedRequest, res) => {
  const { manualScores } = req.body || {};
  if (!manualScores || typeof manualScores !== 'object') {
    res.status(400).json({ error: 'মূল্যায়নের নম্বর প্রদান করুন।' });
    return;
  }

  const state = db.read();
  const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
  if (!attempt) {
    res.status(404).json({ error: 'উত্তরপত্র পাওয়া যায়নি।' });
    return;
  }

  const paper = state.papers.find((p) => p.id === attempt.paperId);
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
    res.status(403).json({ error: 'খাতা মূল্যায়নের অনুমতি নেই।' });
    return;
  }

  let updatedAttempt = attempt;
  db.write((draft) => {
    const target = draft.attempts.find((a) => a.id === req.params.attemptId);
    if (!target) return;
    target.manualScores = manualScores;
    const subSum = Object.values(
      manualScores as Record<string, { score: number; feedback?: string }>
    ).reduce((acc, item) => acc + (Number(item.score) || 0), 0);
    target.subjectiveScore = subSum;
    target.totalScore = target.objectiveScore + subSum;
    target.percentage =
      target.maxScore > 0
        ? Number(((target.totalScore / target.maxScore) * 100).toFixed(2))
        : 0;

    const inst = paper.institutionId
      ? draft.institutions.find((i) => i.id === paper.institutionId)
      : undefined;
    const { letter, gpa } = computeGradeFromPercent(
      target.percentage,
      inst?.gradingRules || DEFAULT_BD_GRADING_RULES
    );
    target.grade = letter;
    target.gpa = gpa;
    target.evaluationStatus = 'evaluated';
    updatedAttempt = target;
  });

  pushNotification(
    attempt.studentId,
    'result_published',
    'ফলাফল প্রকাশিত হয়েছে',
    `"${paper.metadata.title}" পরীক্ষায় আপনার প্রাপ্ত নম্বর: ${updatedAttempt.totalScore}/${updatedAttempt.maxScore} (${updatedAttempt.grade})।`
  );
  recordAuditLog(
    user,
    'ATTEMPT_GRADED',
    'attempt',
    `${attempt.studentName}: ${updatedAttempt.totalScore}/${updatedAttempt.maxScore}`,
    attempt.id
  );

  res.json({ attempt: updatedAttempt });
});

resultsRouter.get('/paper/:paperId/export-csv', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const paper = state.papers.find((p) => p.id === req.params.paperId);
  if (!paper) {
    res.status(404).json({ error: 'প্রশ্নপত্র পাওয়া যায়নি।' });
    return;
  }
  if (
    paper.ownerId !== req.user!.id &&
    req.user!.role !== 'super_admin' &&
    req.user!.role !== 'admin'
  ) {
    res.status(403).json({ error: 'এক্সপোর্ট করার অনুমতি নেই।' });
    return;
  }

  const attempts = state.attempts
    .filter((a) => a.paperId === paper.id && a.submittedAt)
    .sort((a, b) => b.totalScore - a.totalScore);

  const header = 'Rank,Student Name,Mobile,Set,Objective,Subjective,Total,Max,Percentage,Grade,GPA,Status';
  const rows = attempts.map((a, idx) =>
    [
      idx + 1,
      `"${a.studentName.replace(/"/g, '""')}"`,
      a.studentMobile,
      a.setId,
      a.objectiveScore,
      a.subjectiveScore,
      a.totalScore,
      a.maxScore,
      `${a.percentage}%`,
      a.grade,
      a.gpa,
      a.evaluationStatus,
    ].join(',')
  );

  // Add UTF-8 BOM so Microsoft Excel opens Bengali characters properly
  const csvContent = `\uFEFF${[header, ...rows].join('\n')}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="merit-list-${paper.id}.csv"`);
  res.send(csvContent);
});
