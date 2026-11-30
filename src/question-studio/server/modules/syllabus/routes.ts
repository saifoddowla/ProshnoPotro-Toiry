import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { SERVER_ENV } from '../../config/env';
import { normalizeYearDigits } from '../../../shared/i18n';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, optionalAuth, requireAuth } from '../../middleware/auth';

export const syllabusRouter = Router();

const syllabusUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, SERVER_ENV.uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `syllabus_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('শুধুমাত্র PDF, DOCX, TXT অথবা ছবি (PNG/JPG/WEBP) আপলোড করা যাবে।'));
    }
  },
});

syllabusRouter.get('/', optionalAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const viewerId = req.user?.id;
  const items = state.syllabi.filter(
    (s) => s.isPublic || (viewerId && s.ownerId === viewerId)
  );
  res.json({ syllabi: items });
});

syllabusRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const {
    curriculum,
    academicYear,
    curriculumVersion,
    className,
    subject,
    chapter,
    pageRanges,
    topics,
    learningOutcomes,
    contentExcerpt,
    structuredChapters,
    isPublic,
    uploadedFileName,
    uploadedFileUrl,
    uploadedFileMime,
  } = req.body || {};

  if (!className || !subject || !chapter) {
    res.status(400).json({ error: 'শ্রেণি, বিষয় এবং অধ্যায়ের নাম আবশ্যক।' });
    return;
  }

  const item = {
    id: `syl_${crypto.randomBytes(6).toString('hex')}`,
    ownerId: req.user!.id,
    isPublic: Boolean(isPublic && (req.user!.role === 'super_admin' || req.user!.role === 'admin')),
    curriculum: curriculum || 'nctb',
    academicYear: academicYear || '২০২৬',
    curriculumVersion: curriculumVersion || 'Custom-2026',
    className,
    subject,
    chapter,
    pageRanges: Array.isArray(pageRanges) ? pageRanges : [],
    topics: Array.isArray(topics) ? topics : [],
    learningOutcomes: learningOutcomes || '',
    contentExcerpt: contentExcerpt || '',
    structuredChapters: Array.isArray(structuredChapters) ? structuredChapters : undefined,
    uploadedFileName,
    uploadedFileUrl,
    uploadedFileMime,
    createdAt: new Date().toISOString(),
  };

  db.write((draft) => {
    draft.syllabi.unshift(item);
  });

  res.status(201).json({ syllabus: item });
});

syllabusRouter.put('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const target = state.syllabi.find((s) => s.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'সিলেবাস পাওয়া যায়নি।' });
    return;
  }
  const canEdit =
    target.ownerId === req.user!.id ||
    req.user!.role === 'super_admin' ||
    req.user!.role === 'admin';
  if (!canEdit) {
    res.status(403).json({ error: 'সিলেবাস সম্পাদনা করার অনুমতি নেই।' });
    return;
  }

  const body = req.body || {};
  let updatedItem = target;
  db.write((draft) => {
    const idx = draft.syllabi.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return;
    const prev = draft.syllabi[idx];
    const next = {
      ...prev,
      curriculum: body.curriculum ?? prev.curriculum,
      academicYear: body.academicYear ?? prev.academicYear,
      curriculumVersion: body.curriculumVersion ?? prev.curriculumVersion,
      className: body.className ?? prev.className,
      subject: body.subject ?? prev.subject,
      chapter: body.chapter ?? prev.chapter,
      pageRanges: Array.isArray(body.pageRanges) ? body.pageRanges : prev.pageRanges,
      topics: Array.isArray(body.topics) ? body.topics : prev.topics,
      learningOutcomes:
        body.learningOutcomes !== undefined ? body.learningOutcomes : prev.learningOutcomes,
      contentExcerpt:
        body.contentExcerpt !== undefined ? body.contentExcerpt : prev.contentExcerpt,
      structuredChapters: Array.isArray(body.structuredChapters)
        ? body.structuredChapters
        : prev.structuredChapters,
      isPublic:
        body.isPublic !== undefined &&
        (req.user!.role === 'super_admin' || req.user!.role === 'admin')
          ? Boolean(body.isPublic)
          : prev.isPublic,
    };
    draft.syllabi[idx] = next;
    updatedItem = next;
  });

  res.json({ syllabus: updatedItem });
});

syllabusRouter.post('/clone-year', requireAuth, (req: AuthenticatedRequest, res) => {
  const { sourceYear, targetYear, syllabusId } = req.body || {};
  const cleanTarget = String(targetYear || '').trim();
  const cleanSource = String(sourceYear || '').trim();

  if (!cleanTarget) {
    res.status(400).json({ error: 'নতুন শিক্ষাবর্ষ (Target Year) উল্লেখ করুন।' });
    return;
  }

  const state = db.read();
  const viewerId = req.user!.id;
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin';

  const sourceList = state.syllabi.filter((s) => {
    const accessible = s.isPublic || s.ownerId === viewerId || isAdmin;
    if (!accessible) return false;
    if (syllabusId) return s.id === syllabusId;
    if (!cleanSource) return true;
    return normalizeYearDigits(s.academicYear) === normalizeYearDigits(cleanSource);
  });

  if (sourceList.length === 0) {
    res.status(404).json({ error: 'কপি করার মতো কোনো সিলেবাস পাওয়া যায়নি।' });
    return;
  }

  const normTarget = normalizeYearDigits(cleanTarget);
  const created: typeof state.syllabi = [];

  db.write((draft) => {
    for (const src of sourceList) {
      const existsForTarget = draft.syllabi.some(
        (existing) =>
          normalizeYearDigits(existing.academicYear) === normTarget &&
          existing.className === src.className &&
          existing.subject === src.subject &&
          (existing.ownerId === viewerId || existing.isPublic)
      );
      if (existsForTarget) continue;

      const newId = `syl_yr_${crypto.randomBytes(5).toString('hex')}`;
      const cloned = {
        ...src,
        id: newId,
        ownerId: viewerId,
        isPublic: isAdmin ? src.isPublic : false,
        academicYear: cleanTarget,
        curriculumVersion: src.curriculumVersion
          ? src.curriculumVersion.replace(
              new RegExp(`${cleanSource || '2026|২০২৬'}`, 'g'),
              cleanTarget
            )
          : `NCTB-${cleanTarget}`,
        structuredChapters: src.structuredChapters?.map((ch) => ({
          ...ch,
          id: `${newId}_ch_${ch.chapterNo}`,
          lessons: ch.lessons ? [...ch.lessons] : undefined,
        })),
        createdAt: new Date().toISOString(),
      };
      draft.syllabi.unshift(cloned);
      created.push(cloned);
    }
  });

  res.status(201).json({ clonedCount: created.length, syllabi: created });
});

syllabusRouter.post('/upload', requireAuth, syllabusUpload.single('file'), (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'ফাইল নির্বাচন করুন।' });
    return;
  }
  res.json({
    fileName: req.file.originalname,
    fileUrl: `/uploads/${req.file.filename}`,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
  });
});

syllabusRouter.delete('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const target = state.syllabi.find((s) => s.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'সিলেবাস পাওয়া যায়নি।' });
    return;
  }
  if (target.ownerId !== req.user!.id && req.user!.role !== 'super_admin' && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'মুছে ফেলার অনুমতি নেই।' });
    return;
  }
  db.write((draft) => {
    draft.syllabi = draft.syllabi.filter((s) => s.id !== req.params.id);
  });
  res.json({ ok: true });
});
