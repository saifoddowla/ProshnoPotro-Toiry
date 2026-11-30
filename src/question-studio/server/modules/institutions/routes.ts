import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { DEFAULT_BD_GRADING_RULES } from '../../../shared/i18n';
import { SERVER_ENV } from '../../config/env';
import { db } from '../../database/adapter';
import { AuthenticatedRequest, pushNotification, recordAuditLog, requireAuth } from '../../middleware/auth';

export const institutionsRouter = Router();

const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, SERVER_ENV.uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `logo_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('শুধুমাত্র PNG, JPG, WEBP বা SVG লোগো আপলোড করা যাবে।'));
    }
  },
});

institutionsRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const userId = req.user!.id;
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin';
  const items = isAdmin
    ? state.institutions
    : state.institutions.filter(
        (inst) => inst.ownerId === userId || inst.members.some((m) => m.userId === userId)
      );
  res.json({ institutions: items });
});

institutionsRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, type, address, phone, email, eiinOrCode } = req.body || {};
  if (!name || String(name).trim().length < 3) {
    res.status(400).json({ error: 'প্রতিষ্ঠানের নাম দিন।' });
    return;
  }

  const now = new Date().toISOString();
  const instId = `inst_${crypto.randomBytes(6).toString('hex')}`;
  const institution = {
    id: instId,
    name: String(name).trim(),
    type: type || 'school',
    ownerId: req.user!.id,
    address: String(address || '').trim(),
    phone: String(phone || req.user!.mobile).trim(),
    email: email ? String(email).trim() : undefined,
    eiinOrCode: eiinOrCode ? String(eiinOrCode).trim() : undefined,
    members: [
      {
        userId: req.user!.id,
        name: req.user!.fullName,
        mobile: req.user!.mobile,
        role: 'owner' as const,
        joinedAt: now,
      },
    ],
    gradingRules: DEFAULT_BD_GRADING_RULES,
    createdAt: now,
  };

  db.write((draft) => {
    draft.institutions.push(institution);
    const u = draft.users.find((x) => x.id === req.user!.id);
    if (u) {
      if (!u.institutionIds.includes(instId)) {
        u.institutionIds.push(instId);
      }
      if (u.role === 'general_user') {
        u.role = 'institution_owner';
      }
    }
  });

  recordAuditLog(req.user!, 'INSTITUTION_CREATED', 'institution', institution.name, instId);
  res.status(201).json({ institution });
});

institutionsRouter.post('/:id/logo', requireAuth, logoUpload.single('logo'), (req: AuthenticatedRequest, res) => {
  const instId = req.params.id;
  if (!req.file) {
    res.status(400).json({ error: 'লোগো ফাইল নির্বাচন করুন।' });
    return;
  }
  const state = db.read();
  const inst = state.institutions.find((i) => i.id === instId);
  if (!inst) {
    res.status(404).json({ error: 'প্রতিষ্ঠান পাওয়া যায়নি।' });
    return;
  }
  if (inst.ownerId !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'শুধুমাত্র প্রতিষ্ঠান প্রধান লোগো পরিবর্তন করতে পারবেন।' });
    return;
  }

  const logoUrl = `/uploads/${req.file.filename}`;
  db.write((draft) => {
    const target = draft.institutions.find((i) => i.id === instId);
    if (target) {
      target.logoUrl = logoUrl;
    }
  });

  res.json({ logoUrl });
});

institutionsRouter.post('/:id/invite', requireAuth, (req: AuthenticatedRequest, res) => {
  const instId = req.params.id;
  const { mobile, role } = req.body || {};
  const cleanMobile = String(mobile || '').replace(/\s|-/g, '');
  if (!cleanMobile) {
    res.status(400).json({ error: 'সদস্যের মোবাইল নম্বর দিন।' });
    return;
  }

  const state = db.read();
  const inst = state.institutions.find((i) => i.id === instId);
  if (!inst) {
    res.status(404).json({ error: 'প্রতিষ্ঠান পাওয়া যায়নি।' });
    return;
  }
  if (inst.ownerId !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'সদস্য আমন্ত্রণের অনুমতি নেই।' });
    return;
  }

  const targetUser = state.users.find((u) => u.mobile === cleanMobile);
  if (!targetUser) {
    res.status(404).json({ error: 'এই মোবাইল নম্বরে নিবন্ধিত কোনো ব্যবহারকারী পাওয়া যায়নি। প্রথমে নিবন্ধন করতে বলুন।' });
    return;
  }

  const memberRole: 'teacher' | 'student' = role === 'student' ? 'student' : 'teacher';
  db.write((draft) => {
    const targetInst = draft.institutions.find((i) => i.id === instId);
    if (targetInst && !targetInst.members.some((m) => m.userId === targetUser.id)) {
      targetInst.members.push({
        userId: targetUser.id,
        name: targetUser.fullName,
        mobile: targetUser.mobile,
        role: memberRole,
        joinedAt: new Date().toISOString(),
      });
    }
    const u = draft.users.find((x) => x.id === targetUser.id);
    if (u && !u.institutionIds.includes(instId)) {
      u.institutionIds.push(instId);
    }
  });

  pushNotification(
    targetUser.id,
    'admin_announcement',
    `${inst.name}-এ যুক্ত করা হয়েছে`,
    `আপনাকে ${memberRole === 'teacher' ? 'শিক্ষক' : 'শিক্ষার্থী'} হিসেবে ${inst.name} প্রতিষ্ঠানে যুক্ত করা হয়েছে।`
  );

  res.json({ message: 'সদস্য সফলভাবে যুক্ত হয়েছে।' });
});

institutionsRouter.patch('/:id/grading-rules', requireAuth, (req: AuthenticatedRequest, res) => {
  const instId = req.params.id;
  const { gradingRules } = req.body || {};
  if (!Array.isArray(gradingRules) || gradingRules.length === 0) {
    res.status(400).json({ error: 'সঠিক গ্রেডিং নিয়মাবলি প্রদান করুন।' });
    return;
  }
  const state = db.read();
  const inst = state.institutions.find((i) => i.id === instId);
  if (!inst) {
    res.status(404).json({ error: 'প্রতিষ্ঠান পাওয়া যায়নি।' });
    return;
  }
  if (inst.ownerId !== req.user!.id && req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'গ্রেডিং নীতিমালা পরিবর্তনের অনুমতি নেই।' });
    return;
  }
  db.write((draft) => {
    const target = draft.institutions.find((i) => i.id === instId);
    if (target) {
      target.gradingRules = gradingRules;
    }
  });
  res.json({ gradingRules });
});
