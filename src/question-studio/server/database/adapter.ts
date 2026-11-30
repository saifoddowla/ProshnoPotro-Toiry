import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AppNotification,
  AuditLogEntry,
  ComplaintTicket,
  ExamAttempt,
  Institution,
  PaymentRecord,
  PlatformSettings,
  QuestionBankItem,
  QuestionPaper,
  SyllabusDocument,
  User,
} from '../../shared/types';
import { isEmailServiceEnabled, isSmsServiceEnabled, SERVER_ENV } from '../config/env';

export interface StoredUser extends User {
  passwordHash: string;
  otpCode?: string;
  otpExpiresAt?: string;
  deletionRequestedAt?: string;
}

export interface DatabaseState {
  schemaVersion: number;
  users: StoredUser[];
  institutions: Institution[];
  papers: QuestionPaper[];
  questionBank: QuestionBankItem[];
  syllabi: SyllabusDocument[];
  payments: PaymentRecord[];
  attempts: ExamAttempt[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  complaints: ComplaintTicket[];
  settings: PlatformSettings;
}

export interface IDatabaseAdapter {
  read(): DatabaseState;
  write(updater: (state: DatabaseState) => DatabaseState | void): DatabaseState;
  exportSnapshot(): DatabaseState;
  getStorageStats(): { fileSizeBytes: number; collections: Record<string, number> };
}

function buildDefaultSettings(): PlatformSettings {
  return {
    bkashPersonalNumber: '০১৭১২ ৪৩৮ ১০৫',
    bkashAccountHolderName: 'JOGBIOG QUESTION STUDIO (Personal)',
    bkashInstructionsBn:
      'আপনার বিকাশ অ্যাপ থেকে "Send Money" অপশনে গিয়ে ০১৭১২ ৪৩৮ ১০৫ (পার্সোনাল বিকাশ) নম্বরে নির্ধারিত টাকা পাঠান। টাকা পাঠানোর পর ট্রানজেকশন আইডি (TrxID) ও প্রেরকের মোবাইল নম্বর নিচের ফর্মে জমা দিন। অ্যাডমিন যাচাইয়ের পর আপনার অ্যাক্সেস সক্রিয় হবে। (হটলাইন: ০১৭৭২ ০৫৫ ১৩১)',
    bkashInstructionsEn:
      'Open your bKash app, select "Send Money", and transfer the exact amount to 01712 438 105 (Personal bKash). Submit your sender mobile number and Transaction ID (TrxID) below. Access activates after admin verification.',
    freePlanLimits: {
      maxPapersPerMonth: 10,
      maxStorageMb: 25,
      maxSetsPerPaper: 2,
      mandatoryWatermarkText: 'JOGBIOG',
      mandatoryWatermarkSite: '',
      mandatoryWatermarkPhone: '০১৭৭২ ০৫৫ ১৩১ • ০১৭১২ ৪৩৮ ১০৫',
    },
    pricing: {
      premiumMonthlyBdt: 299,
      premiumYearlyBdt: 2499,
    },
    aiSettings: {
      defaultModel: 'gemini-4-hydrogen',
      allowSupplementaryQuestions: true,
      requireValidationReport: true,
    },
    siteSettings: {
      brandName: 'JOGBIOG QUESTION STUDIO',
      announcementBannerBn:
        'বাংলাদেশের সকল স্কুল, কলেজ, মাদ্রাসা ও কোচিং সেন্টারের জন্য পূর্ণাঙ্গ প্রশ্নপত্র ও পরীক্ষা স্টুডিও।',
      announcementBannerEn:
        'Complete question paper & examination studio for schools, colleges, madrasahs, and coaching centres in Bangladesh.',
      smsProviderStatus: isSmsServiceEnabled() ? 'configured' : 'disabled',
      emailProviderStatus: isEmailServiceEnabled() ? 'configured' : 'disabled',
    },
  };
}

export function createEmptyDatabaseState(): DatabaseState {
  return {
    schemaVersion: 1,
    users: [],
    institutions: [],
    papers: [],
    questionBank: [],
    syllabi: [],
    payments: [],
    attempts: [],
    notifications: [],
    auditLogs: [],
    complaints: [],
    settings: buildDefaultSettings(),
  };
}

class LocalJsonDatabaseAdapter implements IDatabaseAdapter {
  public readonly filePath: string;
  private cache: DatabaseState | null = null;

  constructor(filePath: string) {
    this.filePath = filePath;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(SERVER_ENV.uploadsDir)) {
      fs.mkdirSync(SERVER_ENV.uploadsDir, { recursive: true });
    }
  }

  private loadFromDisk(): DatabaseState {
    if (!fs.existsSync(this.filePath)) {
      const initial = createEmptyDatabaseState();
      this.persistToDisk(initial);
      return initial;
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const base = createEmptyDatabaseState();
      const rawBkash = parsed.settings?.bkashPersonalNumber;
      const normalizedBkash =
        !rawBkash ||
        rawBkash.replace(/\s+/g, '') === '01711353363' ||
        rawBkash.replace(/\s+/g, '') === '01712438105'
          ? base.settings.bkashPersonalNumber
          : rawBkash;
      const rawInstructionsBn = parsed.settings?.bkashInstructionsBn;
      const normalizedInstructionsBn = rawInstructionsBn
        ? rawInstructionsBn.replace(/01712\s*438\s*105/g, '০১৭১২ ৪৩৮ ১০৫')
        : base.settings.bkashInstructionsBn;
      const rawWmSite = parsed.settings?.freePlanLimits?.mandatoryWatermarkSite;
      const normalizedWmSite =
        !rawWmSite || rawWmSite.toLowerCase().includes('jogbiog.com')
          ? ''
          : rawWmSite;
      const rawWmPhone = parsed.settings?.freePlanLimits?.mandatoryWatermarkPhone;
      const normalizedWmPhone =
        !rawWmPhone ||
        rawWmPhone.replace(/\s+/g, '') === '01711353363' ||
        rawWmPhone.includes('01712 438 105')
          ? base.settings.freePlanLimits.mandatoryWatermarkPhone
          : rawWmPhone;
      return {
        ...base,
        ...parsed,
        settings: {
          ...base.settings,
          ...(parsed.settings || {}),
          bkashPersonalNumber: normalizedBkash,
          bkashInstructionsBn: normalizedInstructionsBn,
          freePlanLimits: {
            ...base.settings.freePlanLimits,
            ...(parsed.settings?.freePlanLimits || {}),
            mandatoryWatermarkSite: normalizedWmSite,
            mandatoryWatermarkPhone: normalizedWmPhone,
          },
          pricing: {
            ...base.settings.pricing,
            ...(parsed.settings?.pricing || {}),
          },
          aiSettings: {
            ...base.settings.aiSettings,
            ...(parsed.settings?.aiSettings || {}),
          },
          siteSettings: {
            ...base.settings.siteSettings,
            ...(parsed.settings?.siteSettings || {}),
            smsProviderStatus: isSmsServiceEnabled() ? 'configured' : 'disabled',
            emailProviderStatus: isEmailServiceEnabled() ? 'configured' : 'disabled',
          },
        },
      };
    } catch {
      const backup = createEmptyDatabaseState();
      this.persistToDisk(backup);
      return backup;
    }
  }

  private persistToDisk(state: DatabaseState): void {
    if (
      !state ||
      typeof state !== 'object' ||
      !Array.isArray(state.users) ||
      !Array.isArray(state.papers) ||
      !state.settings
    ) {
      throw new Error('Invalid Question Studio database state structure.');
    }
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(this.filePath)) {
      try {
        fs.copyFileSync(this.filePath, `${this.filePath}.bak`);
      } catch {
        // ignore backup copy failure
      }
    }
    const tmpPath = `${this.filePath}.tmp`;
    const serialized = JSON.stringify(state, null, 2);
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeSync(fd, serialized, 0, 'utf-8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, this.filePath);
  }

  public refreshSettingsStatus(): void {
    if (this.cache) {
      this.cache.settings.siteSettings.smsProviderStatus = isSmsServiceEnabled()
        ? 'configured'
        : 'disabled';
      this.cache.settings.siteSettings.emailProviderStatus = isEmailServiceEnabled()
        ? 'configured'
        : 'disabled';
    }
  }

  read(): DatabaseState {
    if (!this.cache) {
      this.cache = this.loadFromDisk();
    }
    this.refreshSettingsStatus();
    return this.cache;
  }

  write(updater: (state: DatabaseState) => DatabaseState | void): DatabaseState {
    const current = this.read();
    const cloned = structuredClone(current);
    const result = updater(cloned);
    const nextState = result || cloned;
    this.persistToDisk(nextState);
    this.cache = nextState;
    return nextState;
  }

  exportSnapshot(): DatabaseState {
    return structuredClone(this.read());
  }

  replaceSnapshot(snapshot: DatabaseState): DatabaseState {
    const cloned = structuredClone(snapshot);
    this.persistToDisk(cloned);
    this.cache = cloned;
    this.refreshSettingsStatus();
    return cloned;
  }

  getStorageStats(): { fileSizeBytes: number; collections: Record<string, number> } {
    const state = this.read();
    const stat = fs.existsSync(this.filePath) ? fs.statSync(this.filePath) : { size: 0 };
    return {
      fileSizeBytes: stat.size,
      collections: {
        users: state.users.length,
        institutions: state.institutions.length,
        papers: state.papers.length,
        questionBank: state.questionBank.length,
        syllabi: state.syllabi.length,
        payments: state.payments.length,
        attempts: state.attempts.length,
        notifications: state.notifications.length,
        auditLogs: state.auditLogs.length,
        complaints: state.complaints.length,
      },
    };
  }
}

let activeAdapter = new LocalJsonDatabaseAdapter(SERVER_ENV.dbFilePath);

export const db: IDatabaseAdapter = {
  read: () => activeAdapter.read(),
  write: (updater) => activeAdapter.write(updater),
  exportSnapshot: () => activeAdapter.exportSnapshot(),
  getStorageStats: () => activeAdapter.getStorageStats(),
};

export function getActiveDbFilePath(): string {
  return activeAdapter.filePath;
}

export function replaceStudioDatabaseSnapshot(snapshot: DatabaseState): DatabaseState {
  return activeAdapter.replaceSnapshot(snapshot);
}

export interface DbConnectionTestResult {
  ok: boolean;
  compatible: boolean;
  resolvedPath?: string;
  message: string;
}

const RESERVED_SYSTEM_FILENAMES = new Set([
  'system-config.enc.json',
  'central-sso-accounts.json',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'metadata.json',
]);

export function validateAndResolveSafeDbFilePath(rawFilePath: string): {
  valid: boolean;
  resolvedPath?: string;
  error?: string;
} {
  const trimmed = String(rawFilePath || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'DB_FILE_PATH খালি রাখা যাবে না।' };
  }
  const workspaceRoot = path.resolve(process.cwd());
  const resolved = path.resolve(workspaceRoot, trimmed);
  const rel = path.relative(workspaceRoot, resolved);

  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return {
      valid: false,
      error: 'নিরাপত্তা নীতি: DB_FILE_PATH প্রজেক্ট ওয়ার্কস্পেস ডিরেক্টরির ভেতরে থাকতে হবে।',
    };
  }
  if (!resolved.toLowerCase().endsWith('.json')) {
    return {
      valid: false,
      error: 'local-json প্রোভাইডারের জন্য DB_FILE_PATH অবশ্যই .json এক্সটেনশনযুক্ত হতে হবে।',
    };
  }
  const baseName = path.basename(resolved);
  if (RESERVED_SYSTEM_FILENAMES.has(baseName)) {
    return {
      valid: false,
      error: `${baseName} একটি সংরক্ষিত সিস্টেম ফাইল; এটি ডেটাবেজ হিসেবে ব্যবহার করা যাবে না।`,
    };
  }
  return { valid: true, resolvedPath: resolved };
}

export function testDatabaseConnection(
  providerInput?: string,
  filePathInput?: string
): DbConnectionTestResult {
  const provider = (providerInput || SERVER_ENV.dbProvider || 'local-json').trim().toLowerCase();
  if (provider !== 'local-json') {
    return {
      ok: false,
      compatible: false,
      message: `প্রোভাইডার "${provider}"-এর জন্য প্রয়োজনীয় ড্রাইভার/সংযোগ স্ট্রিং (DATABASE_URL) এই রানটাইমে কনফিগার করা নেই। বর্তমানে "local-json" প্রোভাইডার পূর্ণাঙ্গভাবে সামঞ্জস্যপূর্ণ।`,
    };
  }

  const targetPath = filePathInput?.trim() || SERVER_ENV.dbFilePath;
  const check = validateAndResolveSafeDbFilePath(targetPath);
  if (!check.valid || !check.resolvedPath) {
    return {
      ok: false,
      compatible: false,
      message: check.error || 'অবৈধ DB_FILE_PATH।',
    };
  }

  try {
    const dir = path.dirname(check.resolvedPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const probe = path.join(dir, `.db-write-probe-${Date.now()}.tmp`);
    fs.writeFileSync(probe, 'ok', 'utf-8');
    fs.unlinkSync(probe);

    if (fs.existsSync(check.resolvedPath)) {
      const raw = fs.readFileSync(check.resolvedPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !Array.isArray(parsed.users) ||
        !Array.isArray(parsed.papers)
      ) {
        return {
          ok: false,
          compatible: false,
          resolvedPath: check.resolvedPath,
          message:
            'টার্গেট JSON ফাইলটি JOGBIOG স্কিমার সাথে সামঞ্জস্যপূর্ণ নয় (users/papers অ্যারে অনুপস্থিত)।',
        };
      }
      return {
        ok: true,
        compatible: true,
        resolvedPath: check.resolvedPath,
        message: `বিদ্যমান ডেটাবেজ ফাইল যাচাইকৃত ও সংযোগ সফল (${parsed.users.length} ইউজার, ${parsed.papers.length} প্রশ্নপত্র)।`,
      };
    }

    return {
      ok: true,
      compatible: true,
      resolvedPath: check.resolvedPath,
      message:
        'টার্গেট ডিরেক্টরি লেখার উপযোগী ও সামঞ্জস্যপূর্ণ। সংরক্ষণের সময় বর্তমান ডেটার ব্যাকআপ রেখে নিরাপদে স্থানান্তর করা যাবে।',
    };
  } catch (err) {
    return {
      ok: false,
      compatible: false,
      resolvedPath: check.resolvedPath,
      message: `ফাইল সিস্টেম পরীক্ষা ব্যর্থ: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}

export function createDatabaseBackupSnapshot(reason: string, createdBy: string): {
  id: string;
  filename: string;
  filePath: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  sizeBytes: number;
} {
  const backupsDir = path.resolve(process.cwd(), './data/backups');
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }
  const snapshot = activeAdapter.exportSnapshot();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const id = `bkp_${crypto.randomBytes(4).toString('hex')}`;
  const filename = `db-backup-${stamp}-${id}.json`;
  const targetPath = path.join(backupsDir, filename);
  const content = JSON.stringify(snapshot, null, 2);
  fs.writeFileSync(targetPath, content, 'utf-8');
  return {
    id,
    filename,
    filePath: `./data/backups/${filename}`,
    createdAt: new Date().toISOString(),
    createdBy,
    reason,
    sizeBytes: Buffer.byteLength(content, 'utf-8'),
  };
}

export function switchDatabaseAdapter(
  provider: string,
  targetFilePath: string
): {
  ok: boolean;
  migratedExistingData: boolean;
  resolvedPath: string;
  message: string;
} {
  const test = testDatabaseConnection(provider, targetFilePath);
  if (!test.ok || !test.compatible || !test.resolvedPath) {
    return {
      ok: false,
      migratedExistingData: false,
      resolvedPath: targetFilePath,
      message: test.message,
    };
  }

  let migratedExistingData = false;
  if (test.resolvedPath !== activeAdapter.filePath && !fs.existsSync(test.resolvedPath)) {
    const currentSnapshot = activeAdapter.exportSnapshot();
    const tmp = `${test.resolvedPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(currentSnapshot, null, 2), 'utf-8');
    fs.renameSync(tmp, test.resolvedPath);
    migratedExistingData = true;
  }

  activeAdapter = new LocalJsonDatabaseAdapter(test.resolvedPath);
  activeAdapter.read();
  return {
    ok: true,
    migratedExistingData,
    resolvedPath: test.resolvedPath,
    message: migratedExistingData
      ? 'বর্তমান ডেটাবেজ স্ন্যাপশট নতুন পাথে নিরাপদে স্থানান্তর ও সক্রিয় করা হয়েছে।'
      : 'ডেটাবেজ অ্যাডাপ্টার নিরাপদে পুনঃসংযুক্ত ও রিলোড হয়েছে।',
  };
}

export function refreshDatabaseRuntimeFlags(): void {
  activeAdapter.refreshSettingsStatus();
}
