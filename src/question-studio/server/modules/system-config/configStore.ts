import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type ConfigKey =
  | 'VITE_APP_BASE_PATH'
  | 'VITE_API_BASE_URL'
  | 'AUTH_PROVIDER'
  | 'AUTH_SECRET'
  | 'DB_PROVIDER'
  | 'DB_FILE_PATH'
  | 'SMS_PROVIDER'
  | 'EMAIL_PROVIDER';

export type ConfigCategory = 'application' | 'authentication' | 'database' | 'communication';

export type ConfigStatus =
  | 'Configured'
  | 'Not Configured'
  | 'Disabled'
  | 'Configuration Required'
  | 'Connection Failed';

export interface ConfigEntryMetadata {
  key: ConfigKey;
  category: ConfigCategory;
  label: string;
  descriptionBn: string;
  isSensitive: boolean;
  isBuildTime: boolean;
  supportsConnectionTest: boolean;
  requiresBackupBeforeSave: boolean;
  inputType: 'text' | 'password' | 'select';
  options?: { value: string; label: string }[];
  placeholder: string;
  defaultFallbackHint: string;
}

export interface StoredConfigOverride {
  value?: string;
  encryptedValue?: {
    iv: string;
    tag: string;
    cipherText: string;
  };
  updatedAt: string;
  updatedBy: {
    id: string;
    name: string;
    role: string;
  };
  lastTestStatus?: 'passed' | 'failed';
  lastTestedAt?: string;
  lastTestMessage?: string;
}

export interface ConfigAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: 'UPDATE' | 'CLEAR' | 'TEST_CONNECTION' | 'RELOAD_SERVICES' | 'DB_BACKUP';
  key?: ConfigKey;
  summary: string;
}

export interface DbBackupRecord {
  id: string;
  filename: string;
  filePath: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  sizeBytes: number;
}

interface PersistedSystemConfigFile {
  version: number;
  overrides: Partial<Record<ConfigKey, StoredConfigOverride>>;
  auditLogs: ConfigAuditEntry[];
  dbBackups: DbBackupRecord[];
  lastReloadAt?: string;
  lastReloadBy?: string;
}

export const CONFIG_DEFINITIONS: ConfigEntryMetadata[] = [
  {
    key: 'VITE_APP_BASE_PATH',
    category: 'application',
    label: 'Application Base Path',
    descriptionBn:
      'সাবডিরেক্টরি বা প্রশ্নপত্র স্টুডিওর ফ্রন্টএন্ড রুট পাথ (যেমন: /question-studio/)। এটি Vite Build-Time ভ্যারিয়েবল।',
    isSensitive: false,
    isBuildTime: true,
    supportsConnectionTest: false,
    requiresBackupBeforeSave: false,
    inputType: 'text',
    placeholder: '/question-studio/',
    defaultFallbackHint: '/question-studio/ (অভ্যন্তরীণ ফলব্যাক)',
  },
  {
    key: 'VITE_API_BASE_URL',
    category: 'application',
    label: 'API Base URL',
    descriptionBn:
      'ফ্রন্টএন্ড থেকে প্রশ্নপত্র স্টুডিও ব্যাকএন্ড API-তে রিকোয়েস্ট পাঠানোর বেস URL (যেমন: /question-studio/api অথবা https://api.domain.com)।',
    isSensitive: false,
    isBuildTime: true,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: false,
    inputType: 'text',
    placeholder: '/question-studio/api',
    defaultFallbackHint: '/question-studio/api (অভ্যন্তরীণ ফলব্যাক)',
  },
  {
    key: 'AUTH_PROVIDER',
    category: 'authentication',
    label: 'Authentication Provider',
    descriptionBn:
      'ব্যবহারকারী যাচাইকরণ মোড নির্ধারণ করে (কেন্দ্রীয় SSO ইন্টিগ্রেশন অথবা স্বতন্ত্র JWT প্রমাণীকরণ)।',
    isSensitive: false,
    isBuildTime: false,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: false,
    inputType: 'select',
    options: [
      { value: 'external-sso', label: 'external-sso (JOGBIOG কেন্দ্রীয় SSO)' },
      { value: 'standalone-jwt', label: 'standalone-jwt (স্বতন্ত্র JWT মোড)' },
    ],
    placeholder: 'external-sso',
    defaultFallbackHint: 'external-sso (স্বয়ংক্রিয় নিরাপদ মোড)',
  },
  {
    key: 'AUTH_SECRET',
    category: 'authentication',
    label: 'Authentication Signing Secret',
    descriptionBn:
      'JWT সেশন টোকেন ও কুকি সাইনিংয়ের জন্য গোপন কী (কমপক্ষে ৩২ অক্ষর সুপারিশকৃত)। এটির মান কখনোই ফ্রন্টএন্ড বা API রেসপন্সে প্রদর্শিত হবে না।',
    isSensitive: true,
    isBuildTime: false,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: false,
    inputType: 'password',
    placeholder: 'নতুন গোপন কী লিখুন (কমপক্ষে ১৬–৩২ অক্ষর)...',
    defaultFallbackHint: 'অভ্যন্তরীণ অটো-জেনারেটেড কী সক্রিয় (উৎপাদন পরিবেশের জন্য কাস্টম কী সেট করুন)',
  },
  {
    key: 'DB_PROVIDER',
    category: 'database',
    label: 'Database Provider',
    descriptionBn:
      'ডেটাবেজ ইঞ্জিন প্রোভাইডার। পরিবর্তনের আগে সামঞ্জস্যতা যাচাই, কানেকশন টেস্ট ও স্বয়ংক্রিয় ব্যাকআপ বাধ্যতামূলক।',
    isSensitive: false,
    isBuildTime: false,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: true,
    inputType: 'select',
    options: [
      { value: 'local-json', label: 'local-json (সক্রিয় JSON ফাইল অ্যাডাপ্টার)' },
      { value: 'sqlite', label: 'sqlite (ড্রাইভার সংযোগ সাপেক্ষে)' },
      { value: 'postgresql', label: 'postgresql (বাহ্যিক SQL সংযোগ সাপেক্ষে)' },
    ],
    placeholder: 'local-json',
    defaultFallbackHint: 'local-json (স্বয়ংক্রিয় ডিফল্ট অ্যাডাপ্টার)',
  },
  {
    key: 'DB_FILE_PATH',
    category: 'database',
    label: 'Database File Path',
    descriptionBn:
      'লোকাল ফাইল ডেটাবেজের নিরাপদ আপেক্ষিক পাথ (যেমন: ./data/question-studio/jogbiog-studio.db.json)। পরিবর্তনের আগে বর্তমান ডেটার ব্যাকআপ নেওয়া হয়।',
    isSensitive: false,
    isBuildTime: false,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: true,
    inputType: 'text',
    placeholder: './data/question-studio/jogbiog-studio.db.json',
    defaultFallbackHint: './data/question-studio/jogbiog-studio.db.json (সক্রিয় পাথ)',
  },
  {
    key: 'SMS_PROVIDER',
    category: 'communication',
    label: 'SMS Gateway Provider',
    descriptionBn:
      'OTP ও নোটিফিকেশন SMS প্রোভাইডার। কনফিগার না করা থাকলে সিস্টেম ক্র্যাশ না হয়ে স্বয়ংক্রিয়ভাবে Disabled অবস্থায় থাকে।',
    isSensitive: false,
    isBuildTime: false,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: false,
    inputType: 'select',
    options: [
      { value: 'disabled', label: 'disabled (নিষ্ক্রিয় — নিরাপদ বুট)' },
      { value: 'bulksms_bd', label: 'bulksms_bd (BulkSMS BD)' },
      { value: 'greenweb', label: 'greenweb (Greenweb SMS)' },
      { value: 'reve_sms', label: 'reve_sms (Reve Systems)' },
      { value: 'sslwireless', label: 'sslwireless (SSLWireless)' },
      { value: 'twilio', label: 'twilio (Twilio)' },
      { value: 'custom_http', label: 'custom_http (Custom Webhook)' },
    ],
    placeholder: 'disabled',
    defaultFallbackHint: 'disabled (কোনো ক্র্যাশ ছাড়া নিষ্ক্রিয়)',
  },
  {
    key: 'EMAIL_PROVIDER',
    category: 'communication',
    label: 'Email Service Provider',
    descriptionBn:
      'ইমেইল বিজ্ঞপ্তি ও রিপোর্ট পাঠানোর প্রোভাইডার। কনফিগার না করা থাকলে নিরাপদভাবে Disabled অবস্থায় থাকে।',
    isSensitive: false,
    isBuildTime: false,
    supportsConnectionTest: true,
    requiresBackupBeforeSave: false,
    inputType: 'select',
    options: [
      { value: 'disabled', label: 'disabled (নিষ্ক্রিয় — নিরাপদ বুট)' },
      { value: 'smtp', label: 'smtp (Standard SMTP Relay)' },
      { value: 'resend', label: 'resend (Resend API)' },
      { value: 'sendgrid', label: 'sendgrid (SendGrid API)' },
      { value: 'mailgun', label: 'mailgun (Mailgun API)' },
      { value: 'custom_http', label: 'custom_http (Custom Webhook)' },
    ],
    placeholder: 'disabled',
    defaultFallbackHint: 'disabled (কোনো ক্র্যাশ ছাড়া নিষ্ক্রিয়)',
  },
];

const SYSTEM_DATA_DIR = path.resolve(process.cwd(), './data/system');
const CONFIG_STORE_PATH = path.join(SYSTEM_DATA_DIR, 'system-config.enc.json');
const MASTER_KEY_PATH = path.join(SYSTEM_DATA_DIR, '.master.key');
const FALLBACK_AUTH_KEY_PATH = path.join(SYSTEM_DATA_DIR, '.runtime-fallback.key');

const PLACEHOLDER_STRINGS = new Set([
  '',
  'MY_SESSION_SIGNING_SECRET',
  'MY_GEMINI_API_KEY',
  'MY_APP_URL',
  'REPLACE_ME',
  'CHANGEME',
]);

function ensureSystemDir(): void {
  if (!fs.existsSync(SYSTEM_DATA_DIR)) {
    fs.mkdirSync(SYSTEM_DATA_DIR, { recursive: true });
  }
}

function getMasterEncryptionKey(): Buffer {
  const envMaster = process.env.CONFIG_MASTER_KEY;
  if (envMaster && envMaster.trim().length >= 16) {
    return crypto.createHash('sha256').update(envMaster.trim()).digest();
  }
  ensureSystemDir();
  if (fs.existsSync(MASTER_KEY_PATH)) {
    try {
      const hex = fs.readFileSync(MASTER_KEY_PATH, 'utf-8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    } catch {
      // regenerate below
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_PATH, generated.toString('hex'), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  return generated;
}

export function getOrCreateRuntimeFallbackSecret(): string {
  ensureSystemDir();
  if (fs.existsSync(FALLBACK_AUTH_KEY_PATH)) {
    try {
      const existing = fs.readFileSync(FALLBACK_AUTH_KEY_PATH, 'utf-8').trim();
      if (existing.length >= 32) {
        return existing;
      }
    } catch {
      // regenerate below
    }
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(FALLBACK_AUTH_KEY_PATH, generated, {
    encoding: 'utf-8',
    mode: 0o600,
  });
  return generated;
}

function encryptSecretValue(plainText: string): { iv: string; tag: string; cipherText: string } {
  const key = getMasterEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    cipherText: encrypted.toString('hex'),
  };
}

function decryptSecretValue(payload?: { iv: string; tag: string; cipherText: string }): string | null {
  if (!payload || !payload.iv || !payload.tag || !payload.cipherText) return null;
  try {
    const key = getMasterEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(payload.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(payload.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(payload.cipherText, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  } catch {
    return null;
  }
}

export function isMeaningfulEnvValue(raw: string | undefined): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_STRINGS.has(trimmed);
}

function createEmptyStore(): PersistedSystemConfigFile {
  return {
    version: 1,
    overrides: {},
    auditLogs: [],
    dbBackups: [],
  };
}

let cachedStore: PersistedSystemConfigFile | null = null;
// Holds recently rotated auth secrets in memory so active admin cookies stay valid during grace period
const previousAuthSecrets: string[] = [];

export function readSystemConfigStore(): PersistedSystemConfigFile {
  if (cachedStore) return cachedStore;
  ensureSystemDir();
  if (!fs.existsSync(CONFIG_STORE_PATH)) {
    const fresh = createEmptyStore();
    writeSystemConfigStore(fresh);
    return fresh;
  }
  try {
    const raw = fs.readFileSync(CONFIG_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedSystemConfigFile>;
    const normalized: PersistedSystemConfigFile = {
      version: parsed.version || 1,
      overrides: parsed.overrides || {},
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      dbBackups: Array.isArray(parsed.dbBackups) ? parsed.dbBackups : [],
      lastReloadAt: parsed.lastReloadAt,
      lastReloadBy: parsed.lastReloadBy,
    };
    cachedStore = normalized;
    return normalized;
  } catch {
    const fresh = createEmptyStore();
    writeSystemConfigStore(fresh);
    return fresh;
  }
}

export function writeSystemConfigStore(next: PersistedSystemConfigFile): void {
  ensureSystemDir();
  const tmp = `${CONFIG_STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  fs.renameSync(tmp, CONFIG_STORE_PATH);
  cachedStore = next;
}

export function recordPreviousAuthSecret(oldSecret: string): void {
  if (!oldSecret) return;
  if (!previousAuthSecrets.includes(oldSecret)) {
    previousAuthSecrets.unshift(oldSecret);
    if (previousAuthSecrets.length > 3) {
      previousAuthSecrets.length = 3;
    }
  }
}

export function getVerificationAuthSecrets(primarySecret: string): string[] {
  const list = [primarySecret];
  for (const prev of previousAuthSecrets) {
    if (prev && !list.includes(prev)) list.push(prev);
  }
  return list;
}

export function getResolvedOverrideValue(key: ConfigKey): {
  value: string | null;
  source: 'dashboard' | 'env' | 'unset';
  override?: StoredConfigOverride;
} {
  const store = readSystemConfigStore();
  const override = store.overrides[key];
  if (override) {
    if (key === 'AUTH_SECRET') {
      const dec = decryptSecretValue(override.encryptedValue);
      if (isMeaningfulEnvValue(dec || undefined)) {
        return { value: dec, source: 'dashboard', override };
      }
    } else if (isMeaningfulEnvValue(override.value)) {
      return { value: override.value.trim(), source: 'dashboard', override };
    }
  }

  const envVal = process.env[key];
  if (isMeaningfulEnvValue(envVal)) {
    return { value: envVal.trim(), source: 'env', override };
  }

  return { value: null, source: 'unset', override };
}

export function setConfigOverrideValue(
  key: ConfigKey,
  rawValue: string,
  actor: { id: string; name: string; role: string },
  testResult?: { passed: boolean; message: string }
): void {
  const store = readSystemConfigStore();
  const now = new Date().toISOString();
  const trimmed = rawValue.trim();

  if (key === 'AUTH_SECRET') {
    const existing = getResolvedOverrideValue('AUTH_SECRET');
    if (existing.value && existing.value !== trimmed) {
      recordPreviousAuthSecret(existing.value);
    } else if (existing.source === 'unset') {
      recordPreviousAuthSecret(getOrCreateRuntimeFallbackSecret());
    }
  }

  const entry: StoredConfigOverride = {
    ...(key === 'AUTH_SECRET'
      ? { encryptedValue: encryptSecretValue(trimmed) }
      : { value: trimmed }),
    updatedAt: now,
    updatedBy: actor,
    ...(testResult
      ? {
          lastTestStatus: testResult.passed ? 'passed' : 'failed',
          lastTestedAt: now,
          lastTestMessage: testResult.message,
        }
      : {}),
  };

  const nextStore: PersistedSystemConfigFile = {
    ...store,
    overrides: {
      ...store.overrides,
      [key]: entry,
    },
    auditLogs: [
      {
        id: `cfg_${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'UPDATE' as const,
        key,
        summary:
          key === 'AUTH_SECRET'
            ? `AUTH_SECRET এনক্রিপ্টেড অবস্থায় আপডেট করা হয়েছে (${trimmed.length} অক্ষর)`
            : `${key} এর মান "${trimmed}" হিসেবে আপডেট করা হয়েছে`,
      },
      ...store.auditLogs,
    ].slice(0, 200),
  };
  writeSystemConfigStore(nextStore);
}

export function clearConfigOverrideValue(
  key: ConfigKey,
  actor: { id: string; name: string; role: string }
): void {
  const store = readSystemConfigStore();
  if (key === 'AUTH_SECRET') {
    const current = getResolvedOverrideValue('AUTH_SECRET');
    if (current.value) {
      recordPreviousAuthSecret(current.value);
    }
  }
  const nextOverrides = { ...store.overrides };
  delete nextOverrides[key];
  const now = new Date().toISOString();
  writeSystemConfigStore({
    ...store,
    overrides: nextOverrides,
    auditLogs: [
      {
        id: `cfg_${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CLEAR' as const,
        key,
        summary: `${key} ড্যাশবোর্ড ওভাররাইড মুছে ডিফল্ট/এনভায়রনমেন্ট অবস্থায় ফেরানো হয়েছে`,
      },
      ...store.auditLogs,
    ].slice(0, 200),
  });
}

export function recordConfigTestResult(
  key: ConfigKey,
  passed: boolean,
  message: string,
  actor: { id: string; name: string; role: string }
): void {
  const store = readSystemConfigStore();
  const existing = store.overrides[key];
  const now = new Date().toISOString();

  const updatedOverrides: Partial<Record<ConfigKey, StoredConfigOverride>> = existing
    ? {
        ...store.overrides,
        [key]: {
          ...existing,
          lastTestStatus: passed ? 'passed' : 'failed',
          lastTestedAt: now,
          lastTestMessage: message,
        },
      }
    : store.overrides;

  writeSystemConfigStore({
    ...store,
    overrides: updatedOverrides,
    auditLogs: [
      {
        id: `cfg_${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'TEST_CONNECTION' as const,
        key,
        summary: `${key} কানেকশন/স্বাস্থ্য যাচাই ${passed ? 'সফল' : 'ব্যর্থ'}: ${message}`,
      },
      ...store.auditLogs,
    ].slice(0, 200),
  });
}

export function recordConfigDbBackup(backup: DbBackupRecord, actor: { id: string; name: string; role: string }): void {
  const store = readSystemConfigStore();
  const now = new Date().toISOString();
  writeSystemConfigStore({
    ...store,
    dbBackups: [backup, ...store.dbBackups].slice(0, 30),
    auditLogs: [
      {
        id: `cfg_${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'DB_BACKUP' as const,
        key: 'DB_FILE_PATH' as const,
        summary: `স্বয়ংক্রিয় ডেটাবেজ ব্যাকআপ তৈরি: ${backup.filename} (${backup.reason})`,
      },
      ...store.auditLogs,
    ].slice(0, 200),
  });
}

export function recordConfigReloadEvent(
  actor: { id: string; name: string; role: string },
  summary: string
): void {
  const store = readSystemConfigStore();
  const now = new Date().toISOString();
  writeSystemConfigStore({
    ...store,
    lastReloadAt: now,
    lastReloadBy: actor.name,
    auditLogs: [
      {
        id: `cfg_${crypto.randomBytes(5).toString('hex')}`,
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'RELOAD_SERVICES' as const,
        summary,
      },
      ...store.auditLogs,
    ].slice(0, 200),
  });
}
