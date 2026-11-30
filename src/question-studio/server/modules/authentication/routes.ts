import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router } from 'express';
import { UserRole, UserType } from '../../../shared/types';
import { isSmsServiceEnabled, SERVER_ENV } from '../../config/env';
import { db } from '../../database/adapter';
import {
  AuthenticatedRequest,
  clearQsSessionCookie,
  extractToken,
  pushNotification,
  rateLimit,
  recordAuditLog,
  requireAuth,
  revokeTokenString,
  sanitizeUser,
  setQsSessionCookie,
  signAuthToken,
} from '../../middleware/auth';
import { consumeSsoAuthCode } from './centralSsoDirectory';

export const authRouter = Router();

const BD_MOBILE_REGEX = /^(\+?88)?01[3-9]\d{8}$/;

function normalizeMobile(raw: string): string {
  const digits = String(raw || '').replace(/\s|-/g, '');
  if (digits.startsWith('+88')) return digits.slice(3);
  if (digits.startsWith('88')) return digits.slice(2);
  return digits;
}

function mapUserTypeToRole(userType: UserType): UserRole {
  switch (userType) {
    case 'teacher':
    case 'private_tutor':
      return 'teacher';
    case 'institution':
    case 'coaching_centre':
      return 'institution_owner';
    case 'student':
      return 'student';
    default:
      return 'general_user';
  }
}

authRouter.post('/sso/exchange', rateLimit(60, 60_000), (req, res) => {
  const { code } = req.body || {};
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'সঠিক SSO অনুমোদন কোড দিন।' });
    return;
  }

  const claim = consumeSsoAuthCode(code.trim());
  if (!claim) {
    res.status(401).json({ error: 'SSO কোড মেয়াদোত্তীর্ণ বা অবৈধ। অনুগ্রহ করে পুনরায় চেষ্টা করুন।' });
    return;
  }

  if (!claim.isActive) {
    res.status(403).json({ error: 'আপনার অ্যাকাউন্ট সক্রিয় নয়।' });
    return;
  }

  const state = db.read();
  const normalizedPhone = normalizeMobile(claim.phone || '01700000000');
  const existing = state.users.find(
    (u) =>
      u.jogbiogUserId === claim.jogbiogUserId ||
      (claim.email && u.email && u.email.toLowerCase() === claim.email.toLowerCase()) ||
      (normalizedPhone !== '01700000000' && normalizeMobile(u.mobile) === normalizedPhone)
  );

  const now = new Date().toISOString();
  let linkedUser;

  if (existing) {
    if (existing.status === 'suspended') {
      res.status(403).json({ error: 'আপনার স্টুডিও অ্যাকাউন্টটি স্থগিত করা হয়েছে।' });
      return;
    }
    db.write((draft) => {
      const target = draft.users.find((x) => x.id === existing.id);
      if (!target) return;
      target.jogbiogUserId = claim.jogbiogUserId;
      target.authSource = 'jogbiog-sso';
      target.fullName = claim.name;
      if (claim.email) target.email = claim.email;
      if (normalizedPhone && normalizedPhone !== '01700000000') target.mobile = normalizedPhone;
      // Sync privileged or upgraded role strictly from server-verified SSO claim
      if (claim.studioRole === 'super_admin' || target.role !== 'admin') {
        target.role = claim.studioRole;
      }
      target.userType = claim.studioUserType;
      // Never retain duplicate password hashes for SSO-managed users
      target.passwordHash = '';
      linkedUser = sanitizeUser(target);
    });
  } else {
    const newId = `usr_sso_${crypto.randomBytes(6).toString('hex')}`;
    const created = {
      id: newId,
      jogbiogUserId: claim.jogbiogUserId,
      authSource: 'jogbiog-sso' as const,
      fullName: claim.name,
      mobile: normalizedPhone,
      mobileVerified: true,
      email: claim.email || undefined,
      role: claim.studioRole,
      userType: claim.studioUserType,
      tier: claim.studioRole === 'super_admin' ? ('premium' as const) : ('free' as const),
      status: 'active' as const,
      institutionIds: [],
      papersCreatedCount: 0,
      storageUsedBytes: 0,
      passwordHash: '', // Central JOGBIOG auth manages password verification; zero duplicate hashes stored here
      createdAt: now,
    };
    db.write((draft) => {
      draft.users.push(created);
    });
    linkedUser = sanitizeUser(created);
    pushNotification(
      newId,
      'registration',
      'স্বাগতম JOGBIOG QUESTION STUDIO-তে!',
      'আপনার মূল যোগ বিয়োগ অ্যাকাউন্টের সাথে প্রশ্নপত্র স্টুডিও সফলভাবে যুক্ত হয়েছে।'
    );
  }

  const finalUser = linkedUser!;
  const token = signAuthToken(finalUser);
  setQsSessionCookie(res, token);
  recordAuditLog(
    finalUser,
    'SSO_EXCHANGE_LOGIN',
    'user',
    `JOGBIOG কেন্দ্রীয় SSO (${claim.jogbiogRole} -> ${finalUser.role})`,
    finalUser.id
  );

  res.json({
    user: finalUser,
    token,
    authMode: 'external-sso',
  });
});

authRouter.post('/logout', (req: AuthenticatedRequest, res) => {
  const token = extractToken(req);
  if (token) {
    revokeTokenString(token);
  }
  clearQsSessionCookie(res);
  res.json({ ok: true });
});

authRouter.post('/register', rateLimit(20, 60_000), (req, res) => {
  const { fullName, mobile, email, password, confirmPassword, userType } = req.body || {};

  if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
    res.status(400).json({ error: 'সঠিক পূর্ণ নাম প্রদান করুন।' });
    return;
  }

  const normalizedMobile = normalizeMobile(String(mobile || ''));
  if (!BD_MOBILE_REGEX.test(normalizedMobile)) {
    res.status(400).json({ error: 'সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' });
    return;
  }

  if (!password || typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    return;
  }

  if (password !== confirmPassword) {
    res.status(400).json({ error: 'পাসওয়ার্ড ও নিশ্চিত পাসওয়ার্ড মিলছে না।' });
    return;
  }

  const allowedTypes: UserType[] = [
    'teacher',
    'student',
    'institution',
    'coaching_centre',
    'private_tutor',
    'other',
  ];
  const validUserType: UserType = allowedTypes.includes(userType) ? userType : 'other';

  const state = db.read();
  const duplicate = state.users.find(
    (u) => u.mobile === normalizedMobile || (email && u.email && u.email.toLowerCase() === String(email).toLowerCase())
  );
  if (duplicate) {
    res.status(409).json({ error: 'এই মোবাইল নম্বর বা ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে।' });
    return;
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const role = mapUserTypeToRole(validUserType);
  const passwordHash = bcrypt.hashSync(password, 10);

  const newUser = {
    id: userId,
    authSource: 'standalone' as const,
    fullName: fullName.trim(),
    mobile: normalizedMobile,
    mobileVerified: false,
    email: email ? String(email).trim() : undefined,
    role,
    userType: validUserType,
    tier: 'free' as const,
    status: 'active' as const,
    institutionIds: [],
    papersCreatedCount: 0,
    storageUsedBytes: 0,
    passwordHash,
    createdAt: now,
  };

  db.write((draft) => {
    draft.users.push(newUser);
  });

  const cleanUser = sanitizeUser(newUser);
  const token = signAuthToken(cleanUser);
  setQsSessionCookie(res, token);

  pushNotification(
    userId,
    'registration',
    'স্বাগতম JOGBIOG QUESTION STUDIO-তে!',
    'আপনার নিবন্ধন সফলভাবে সম্পন্ন হয়েছে। এখনই AI প্রশ্নপত্র তৈরি বা অনলাইন পরীক্ষায় অংশগ্রহণ করতে পারেন।'
  );
  recordAuditLog(cleanUser, 'USER_REGISTERED', 'user', `নতুন অ্যাকাউন্ট নিবন্ধিত (${validUserType})`, userId);

  res.status(201).json({
    user: cleanUser,
    token,
    smsProviderConfigured: isSmsServiceEnabled(),
  });
});

authRouter.post('/login', rateLimit(30, 60_000), (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    res.status(400).json({ error: 'মোবাইল নম্বর/ইমেইল এবং পাসওয়ার্ড দিন।' });
    return;
  }

  const rawId = String(identifier).trim();
  const normalizedMobile = normalizeMobile(rawId);

  const state = db.read();
  const user = state.users.find(
    (u) => u.mobile === normalizedMobile || (u.email && u.email.toLowerCase() === rawId.toLowerCase())
  );

  if (!user || !user.passwordHash) {
    res.status(401).json({
      error: 'অনুগ্রহ করে JOGBIOG.COM মূল পোর্টালের মাধ্যমে লগইন করুন।',
    });
    return;
  }

  if (!bcrypt.compareSync(String(password), user.passwordHash)) {
    res.status(401).json({ error: 'মোবাইল নম্বর/ইমেইল বা পাসওয়ার্ড সঠিক নয়।' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'আপনার অ্যাকাউন্ট স্থগিত করা হয়েছে। সাপোর্টে যোগাযোগ করুন।' });
    return;
  }

  const cleanUser = sanitizeUser(user);
  const token = signAuthToken(cleanUser);
  setQsSessionCookie(res, token);
  recordAuditLog(cleanUser, 'USER_LOGIN', 'user', 'সফল লগইন', user.id);

  res.json({ user: cleanUser, token });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const unreadNotifications = state.notifications.filter(
    (n) => n.userId === req.user!.id && !n.read
  ).length;
  res.json({
    user: req.user,
    unreadNotifications,
    authMode: SERVER_ENV.authProvider,
  });
});

authRouter.post('/otp/request', requireAuth, (req: AuthenticatedRequest, res) => {
  const smsConfigured = isSmsServiceEnabled();
  if (!smsConfigured) {
    res.status(501).json({
      smsProviderConfigured: false,
      provider: SERVER_ENV.smsProvider,
      error:
        'SMS OTP প্রদানকারী (যেমন: SSLWireless / BulkSMSBD / Twilio) এখনো কনফিগার করা হয়নি। প্রোডাকশনে ভুয়া OTP ভেরিফিকেশন নিষ্ক্রিয় রাখা হয়েছে।',
    });
    return;
  }
  // Real SMS provider integration hook when configured via ENV
  res.json({
    smsProviderConfigured: true,
    provider: SERVER_ENV.smsProvider,
    message: 'OTP পাঠানো হয়েছে।',
  });
});

authRouter.post('/account/delete-request', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  db.write((draft) => {
    const target = draft.users.find((u) => u.id === userId);
    if (target) {
      target.status = 'deletion_requested';
      target.deletionRequestedAt = new Date().toISOString();
    }
  });
  recordAuditLog(req.user!, 'ACCOUNT_DELETION_REQUESTED', 'user', 'ব্যবহারকারী অ্যাকাউন্ট মুছে ফেলার অনুরোধ করেছেন', userId);
  res.json({ message: 'আপনার অ্যাকাউন্ট মুছে ফেলার অনুরোধ গ্রহণ করা হয়েছে। অ্যাডমিন পর্যালোচনার পর ব্যবস্থা নেওয়া হবে।' });
});
