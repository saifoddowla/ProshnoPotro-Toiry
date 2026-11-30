import { Router } from 'express';
import { db } from '../../database/adapter';

export const offlineExamRouter = Router();

offlineExamRouter.get('/library', (req, res) => {
  const state = db.read();
  const { className, subject, accessType, q } = req.query;

  let papers = state.papers.filter(
    (p) =>
      p.status === 'published' &&
      p.publishConfig.visibility === 'public' &&
      (p.publishConfig.target === 'offline' || p.publishConfig.target === 'both')
  );

  if (className && typeof className === 'string' && className !== 'all') {
    papers = papers.filter((p) => p.metadata.className === className);
  }
  if (subject && typeof subject === 'string' && subject !== 'all') {
    papers = papers.filter((p) => p.metadata.subject === subject);
  }
  if (accessType === 'free' || accessType === 'paid') {
    papers = papers.filter((p) => p.publishConfig.accessType === accessType);
  }
  if (q && typeof q === 'string' && q.trim()) {
    const term = q.trim().toLowerCase();
    papers = papers.filter(
      (p) =>
        p.metadata.title.toLowerCase().includes(term) ||
        p.metadata.institutionName.toLowerCase().includes(term) ||
        p.metadata.subject.toLowerCase().includes(term)
    );
  }

  res.json({
    papers: papers.map((p) => ({
      id: p.id,
      title: p.metadata.title,
      institutionName: p.metadata.institutionName,
      ownerName: p.ownerName,
      className: p.metadata.className,
      subject: p.metadata.subject,
      totalMarks: p.metadata.totalMarks,
      durationHours: p.metadata.durationHours,
      durationMinutes: p.metadata.durationMinutes,
      sets: p.sets,
      design: p.design,
      publishConfig: {
        accessType: p.publishConfig.accessType,
        feeAmount: p.publishConfig.feeAmount,
        showAnswerKey: p.publishConfig.showAnswerKey,
      },
      downloadsCount: p.downloadsCount,
      updatedAt: p.updatedAt,
    })),
  });
});
