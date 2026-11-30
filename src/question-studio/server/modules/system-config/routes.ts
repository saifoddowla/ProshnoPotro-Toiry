import crypto from 'crypto';
import { NextFunction, Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import {
  getEmailServiceState,
  getSmsServiceState,
  isEmailServiceEnabled,
  isSmsServiceEnabled,
  SERVER_ENV,
} from '../../config/env';
import {
  createDatabaseBackupSnapshot,
  DatabaseState,
  db as studioDb,
  getActiveDbFilePath,
  refreshDatabaseRuntimeFlags,
  replaceStudioDatabaseSnapshot,
  switchDatabaseAdapter,
  testDatabaseConnection,
} from '../../database/adapter';
import { ensureDatabaseSeeded } from '../../database/seed';
import { rateLimit } from '../../middleware/auth';
import {
  CENTRAL_SESSION_COOKIE,
  CentralSessionPayload,
  getCentralAccountsMetadataSnapshot,
  isActiveMasterSuperAdmin,
  verifyCentralSessionCookie,
} from '../authentication/centralSsoDirectory';
import {
  readTutorDb,
  replaceTutorDbSnapshot,
  TutorConnectDbState,
} from '../../../../tutor-connect/server/store';
import { listVaultStorageStats } from '../../../../tutor-connect/server/docVault';
import {
  clearConfigOverrideValue,
  CONFIG_DEFINITIONS,
  ConfigEntryMetadata,
  ConfigKey,
  ConfigStatus,
  getResolvedOverrideValue,
  readSystemConfigStore,
  recordConfigDbBackup,
  recordConfigReloadEvent,
  recordConfigTestResult,
  setConfigOverrideValue,
} from './configStore';

export interface MasterAdminRequest extends Request {
  masterAdmin?: CentralSessionPayload;
}

const VALID_CONFIG_KEYS = new Set<ConfigKey>(CONFIG_DEFINITIONS.map((d) => d.key));
const ALLOWED_AUTH_PROVIDERS = new Set(['external-sso', 'standalone-jwt']);
const ALLOWED_DB_PROVIDERS = new Set(['local-json', 'sqlite', 'postgresql']);
const ALLOWED_SMS_PROVIDERS = new Set([
  'disabled',
  'bulksms_bd',
  'greenweb',
  'reve_sms',
  'sslwireless',
  'twilio',
  'custom_http',
]);
const ALLOWED_EMAIL_PROVIDERS = new Set([
  'disabled',
  'smtp',
  'resend',
  'sendgrid',
  'mailgun',
  'custom_http',
]);

function isValidConfigKey(raw: string): raw is ConfigKey {
  return VALID_CONFIG_KEYS.has(raw as ConfigKey);
}

export function requireMasterSuperAdmin(
  req: MasterAdminRequest,
  res: Response,
  next: NextFunction
): void {
  const session = verifyCentralSessionCookie(req.headers.cookie, req.headers.authorization);
  if (!session) {
    res.status(401).json({
      code: 'MASTER_SESSION_REQUIRED',
      error: 'মাস্টার সুপার অ্যাডমিন কেন্দ্রীয় সেশন সক্রিয় নেই। অনুগ্রহ করে রুট পাসওয়ার্ড দিয়ে যাচাই করুন।',
    });
    return;
  }
  if (
    session.role !== 'master_super_admin' ||
    Boolean(session.impersonatedBy) ||
    !isActiveMasterSuperAdmin(session.uid)
  ) {
    res.status(403).json({
      code: 'MASTER_ROLE_REQUIRED',
      error:
        'প্রবেশাধিকার সংরক্ষিত: শুধুমাত্র মাস্টার সুপার অ্যাডমিন এই সিস্টেম কনফিগারেশন পরিবর্তন বা দেখতে পারবেন।',
    });
    return;
  }
  req.masterAdmin = session;
  next();
}

function validateConfigCandidate(
  key: ConfigKey,
  rawValue: string
): { valid: boolean; normalized: string; error?: string } {
  const value = String(rawValue ?? '').trim();

  switch (key) {
    case 'VITE_APP_BASE_PATH': {
      if (!value) {
        return { valid: false, normalized: value, error: 'VITE_APP_BASE_PATH খালি রাখা যাবে না।' };
      }
      if (!value.startsWith('/') || !value.endsWith('/')) {
        return {
          valid: false,
          normalized: value,
          error: 'VITE_APP_BASE_PATH অবশ্যই "/" দিয়ে শুরু এবং "/" দিয়ে শেষ হতে হবে (যেমন: /question-studio/)।',
        };
      }
      if (/\s|[?#<>]/.test(value)) {
        return { valid: false, normalized: value, error: 'পাথে ফাঁকা স্থান বা অবৈধ অক্ষর থাকা যাবে না।' };
      }
      return { valid: true, normalized: value };
    }

    case 'VITE_API_BASE_URL': {
      if (!value) {
        return { valid: false, normalized: value, error: 'VITE_API_BASE_URL খালি রাখা যাবে না।' };
      }
      if (value.startsWith('/')) {
        if (/\s|[?#<>]/.test(value)) {
          return { valid: false, normalized: value, error: 'রিলেটিভ API পাথে অবৈধ অক্ষর রয়েছে।' };
        }
        return { valid: true, normalized: value.replace(/\/+$/, '') || '/' };
      }
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return {
            valid: false,
            normalized: value,
            error: 'API URL অবশ্যই http://, https:// অথবা "/" দিয়ে শুরু রিলেটিভ পাথ হতে হবে।',
          };
        }
        const host = parsed.hostname.toLowerCase();
        if (host === '169.254.169.254' || host === 'metadata.google.internal') {
          return { valid: false, normalized: value, error: 'নিরাপত্তার কারণে এই হোস্ট অনুমোদিত নয়।' };
        }
        return { valid: true, normalized: value.replace(/\/+$/, '') };
      } catch {
        return { valid: false, normalized: value, error: 'সঠিক URL অথবা রিলেটিভ পাথ দিন।' };
      }
    }

    case 'AUTH_PROVIDER': {
      if (!ALLOWED_AUTH_PROVIDERS.has(value)) {
        return {
          valid: false,
          normalized: value,
          error: 'AUTH_PROVIDER অবশ্যই "external-sso" অথবা "standalone-jwt" হতে হবে।',
        };
      }
      return { valid: true, normalized: value };
    }

    case 'AUTH_SECRET': {
      if (value.length < 16) {
        return {
          valid: false,
          normalized: value,
          error: 'নিরাপত্তার জন্য AUTH_SECRET কমপক্ষে ১৬ অক্ষরের হতে হবে (৩২+ অক্ষর উত্তম)।',
        };
      }
      if (
        value === 'MY_SESSION_SIGNING_SECRET' ||
        value === 'jogbiog-question-studio-dev-secret-key-2026' ||
        /^(1234|admin|secret|password)/i.test(value)
      ) {
        return {
          valid: false,
          normalized: value,
          error: 'অনুগ্রহ করে অনুমানযোগ্য বা প্লেসহোল্ডার সিক্রেট বাদ দিয়ে শক্তিশালী কী ব্যবহার করুন।',
        };
      }
      return { valid: true, normalized: value };
    }

    case 'DB_PROVIDER': {
      if (!ALLOWED_DB_PROVIDERS.has(value.toLowerCase())) {
        return {
          valid: false,
          normalized: value,
          error: 'অনুমোদিত DB_PROVIDER নির্বাচন করুন (local-json / sqlite / postgresql)।',
        };
      }
      return { valid: true, normalized: value.toLowerCase() };
    }

    case 'DB_FILE_PATH': {
      if (!value) {
        return { valid: false, normalized: value, error: 'DB_FILE_PATH প্রদান করুন।' };
      }
      return { valid: true, normalized: value };
    }

    case 'SMS_PROVIDER': {
      const lower = value.toLowerCase();
      if (!ALLOWED_SMS_PROVIDERS.has(lower)) {
        return { valid: false, normalized: value, error: 'সঠিক SMS_PROVIDER নির্বাচন করুন।' };
      }
      return { valid: true, normalized: lower };
    }

    case 'EMAIL_PROVIDER': {
      const lower = value.toLowerCase();
      if (!ALLOWED_EMAIL_PROVIDERS.has(lower)) {
        return { valid: false, normalized: value, error: 'সঠিক EMAIL_PROVIDER নির্বাচন করুন।' };
      }
      return { valid: true, normalized: lower };
    }
  }
}

function computeConfigStatus(def: ConfigEntryMetadata): {
  status: ConfigStatus;
  source: 'dashboard' | 'env' | 'unset';
  displayValue: string;
  hasSecret: boolean;
  secretLengthHint?: number;
  effectiveValueHint: string;
  requiresBuildRebuild?: boolean;
} {
  const resolved = getResolvedOverrideValue(def.key);
  const override = resolved.override;

  if (def.isSensitive) {
    const hasSecret = resolved.source !== 'unset' && Boolean(resolved.value);
    let status: ConfigStatus = hasSecret ? 'Configured' : 'Not Configured';
    if (override?.lastTestStatus === 'failed') {
      status = 'Connection Failed';
    }
    return {
      status,
      source: resolved.source,
      displayValue: hasSecret ? '••••••••••••' : '',
      hasSecret,
      secretLengthHint: hasSecret && resolved.value ? resolved.value.length : undefined,
      effectiveValueHint: hasSecret
        ? `সক্রিয় (${resolved.source === 'dashboard' ? 'ড্যাশবোর্ড এনক্রিপ্টেড' : 'সার্ভার ENV'})`
        : 'অভ্যন্তরীণ স্বয়ংক্রিয় কী দিয়ে নিরাপদভাবে সচল (কনফিগার প্রয়োজন)',
    };
  }

  const val = resolved.value || '';

  if (def.key === 'SMS_PROVIDER') {
    const smsState = getSmsServiceState();
    let status: ConfigStatus = 'Disabled';
    if (override?.lastTestStatus === 'failed') {
      status = 'Connection Failed';
    } else if (smsState.status === 'configured') {
      status = 'Configured';
    } else if (smsState.status === 'configuration_required') {
      status = 'Configuration Required';
    } else {
      status = 'Disabled';
    }
    return {
      status,
      source: resolved.source,
      displayValue: val,
      hasSecret: false,
      effectiveValueHint: smsState.enabled
        ? `সক্রিয় (${smsState.provider})`
        : smsState.status === 'configuration_required'
          ? `${smsState.provider} নির্বাচিত, তবে সার্ভার ENV-তে SMS_API_KEY অনুপস্থিত`
          : 'নিষ্ক্রিয় (Disabled)',
    };
  }

  if (def.key === 'EMAIL_PROVIDER') {
    const emailState = getEmailServiceState();
    let status: ConfigStatus = 'Disabled';
    if (override?.lastTestStatus === 'failed') {
      status = 'Connection Failed';
    } else if (emailState.status === 'configured') {
      status = 'Configured';
    } else if (emailState.status === 'configuration_required') {
      status = 'Configuration Required';
    } else {
      status = 'Disabled';
    }
    return {
      status,
      source: resolved.source,
      displayValue: val,
      hasSecret: false,
      effectiveValueHint: emailState.enabled
        ? `সক্রিয় (${emailState.provider})`
        : emailState.status === 'configuration_required'
          ? `${emailState.provider} নির্বাচিত, তবে সার্ভার ENV-তে EMAIL_API_KEY অনুপস্থিত`
          : 'নিষ্ক্রিয় (Disabled)',
    };
  }

  let status: ConfigStatus = resolved.source === 'unset' ? 'Not Configured' : 'Configured';
  if (override?.lastTestStatus === 'failed') {
    status = 'Connection Failed';
  } else if (def.key === 'DB_PROVIDER' && val && val !== 'local-json') {
    status = 'Configuration Required';
  }

  const effectiveFallback =
    def.key === 'VITE_APP_BASE_PATH'
      ? SERVER_ENV.basePath
      : def.key === 'VITE_API_BASE_URL'
        ? SERVER_ENV.apiBaseUrl
        : def.key === 'AUTH_PROVIDER'
          ? SERVER_ENV.authProvider
          : def.key === 'DB_PROVIDER'
            ? SERVER_ENV.dbProvider
            : getActiveDbFilePath();

  return {
    status,
    source: resolved.source,
    displayValue: val,
    hasSecret: false,
    effectiveValueHint: effectiveFallback,
    requiresBuildRebuild: def.isBuildTime && resolved.source === 'dashboard',
  };
}

function buildSafeEnvSnippet(): string {
  const getVal = (key: ConfigKey): string => {
    if (key === 'AUTH_SECRET') {
      return getResolvedOverrideValue(key).source !== 'unset'
        ? '<REPLACE_WITH_YOUR_SECURE_SECRET>'
        : '';
    }
    return getResolvedOverrideValue(key).value || '';
  };

  return [
    '# JOGBIOG Dynamic Environment Snapshot (Secrets Masked)',
    `VITE_APP_BASE_PATH="${getVal('VITE_APP_BASE_PATH')}"`,
    `VITE_API_BASE_URL="${getVal('VITE_API_BASE_URL')}"`,
    `AUTH_PROVIDER="${getVal('AUTH_PROVIDER')}"`,
    `AUTH_SECRET="${getVal('AUTH_SECRET')}"`,
    `DB_PROVIDER="${getVal('DB_PROVIDER')}"`,
    `DB_FILE_PATH="${getVal('DB_FILE_PATH')}"`,
    `SMS_PROVIDER="${getVal('SMS_PROVIDER')}"`,
    `EMAIL_PROVIDER="${getVal('EMAIL_PROVIDER')}"`,
  ].join('\n');
}

function buildAdminSnapshotResponse() {
  const store = readSystemConfigStore();
  const entries = CONFIG_DEFINITIONS.map((def) => {
    const computed = computeConfigStatus(def);
    const override = store.overrides[def.key];
    return {
      ...def,
      ...computed,
      lastUpdatedAt: override?.updatedAt || null,
      lastUpdatedBy: override?.updatedBy || null,
      lastTestStatus: override?.lastTestStatus || null,
      lastTestedAt: override?.lastTestedAt || null,
      lastTestMessage: override?.lastTestMessage || null,
    };
  });

  const configuredCount = entries.filter((e) => e.status === 'Configured').length;
  const pendingCount = entries.filter(
    (e) => e.status === 'Not Configured' || e.status === 'Configuration Required'
  ).length;
  const failedCount = entries.filter((e) => e.status === 'Connection Failed').length;
  const disabledCount = entries.filter((e) => e.status === 'Disabled').length;

  return {
    entries,
    summary: {
      total: entries.length,
      configuredCount,
      pendingCount,
      failedCount,
      disabledCount,
    },
    runtimeHealth: {
      activeDbProvider: SERVER_ENV.dbProvider,
      activeDbFilePath: getActiveDbFilePath(),
      activeAuthProvider: SERVER_ENV.authProvider,
      authSecretConfigured: SERVER_ENV.hasExplicitAuthSecret,
      smsState: getSmsServiceState(),
      emailState: getEmailServiceState(),
      appBasePath: SERVER_ENV.basePath,
      apiBaseUrl: SERVER_ENV.apiBaseUrl,
      lastReloadAt: store.lastReloadAt || null,
      lastReloadBy: store.lastReloadBy || null,
    },
    auditLogs: store.auditLogs,
    dbBackups: store.dbBackups,
    safeEnvSnippet: buildSafeEnvSnippet(),
  };
}

export const systemConfigRouter = Router();

// Public non-sensitive runtime discovery endpoint (never leaks secrets or file paths)
systemConfigRouter.get('/runtime', rateLimit(120, 60_000), (_req, res) => {
  res.json({
    appBasePath: SERVER_ENV.basePath,
    apiBaseUrl: SERVER_ENV.apiBaseUrl,
    authProvider: SERVER_ENV.authProvider,
    smsEnabled: isSmsServiceEnabled(),
    emailEnabled: isEmailServiceEnabled(),
    smsStatus: getSmsServiceState().status,
    emailStatus: getEmailServiceState().status,
    sources: {
      appBasePath: getResolvedOverrideValue('VITE_APP_BASE_PATH').source,
      apiBaseUrl: getResolvedOverrideValue('VITE_API_BASE_URL').source,
      authProvider: getResolvedOverrideValue('AUTH_PROVIDER').source,
    },
  });
});

// Strict Master Super Admin routes below
systemConfigRouter.use(requireMasterSuperAdmin);

systemConfigRouter.get('/', (_req: MasterAdminRequest, res) => {
  res.json(buildAdminSnapshotResponse());
});

systemConfigRouter.post('/:key/test', (req: MasterAdminRequest, res) => {
  const rawKey = String(req.params.key || '');
  if (!isValidConfigKey(rawKey)) {
    res.status(400).json({ error: 'অজানা কনফিগারেশন ভ্যারিয়েবল।' });
    return;
  }

  const actor = {
    id: req.masterAdmin!.uid,
    name: req.masterAdmin!.name,
    role: req.masterAdmin!.role,
  };
  const body = (req.body || {}) as { candidateValue?: string; dbFilePathCandidate?: string; dbProviderCandidate?: string };
  const candidate =
    typeof body.candidateValue === 'string' && body.candidateValue.trim()
      ? body.candidateValue.trim()
      : getResolvedOverrideValue(rawKey).value || '';

  let passed = false;
  let compatible = true;
  let message = '';

  if (rawKey === 'DB_PROVIDER' || rawKey === 'DB_FILE_PATH') {
    const testProvider =
      rawKey === 'DB_PROVIDER'
        ? candidate || SERVER_ENV.dbProvider
        : body.dbProviderCandidate || SERVER_ENV.dbProvider;
    const testPath =
      rawKey === 'DB_FILE_PATH'
        ? candidate || SERVER_ENV.dbFilePath
        : body.dbFilePathCandidate || SERVER_ENV.dbFilePath;
    const result = testDatabaseConnection(testProvider, testPath);
    passed = result.ok;
    compatible = result.compatible;
    message = result.message;
  } else if (rawKey === 'AUTH_SECRET') {
    const secretToTest = candidate || SERVER_ENV.authSecret;
    const validation = validateConfigCandidate('AUTH_SECRET', secretToTest);
    if (!validation.valid && candidate) {
      passed = false;
      compatible = false;
      message = validation.error || 'অবৈধ AUTH_SECRET।';
    } else {
      try {
        const probeToken = jwt.sign(
          { probe: true, jti: crypto.randomBytes(6).toString('hex') },
          secretToTest,
          { expiresIn: '1m' }
        );
        jwt.verify(probeToken, secretToTest);
        passed = true;
        message = candidate
          ? `নতুন AUTH_SECRET দিয়ে JWT সাইনিং ও ভেরিফিকেশন পরীক্ষা সফল (${secretToTest.length} অক্ষর)।`
          : 'বর্তমান সক্রিয় JWT সাইনিং ও ভেরিফিকেশন মেকানিজম সচল রয়েছে।';
      } catch (err) {
        passed = false;
        compatible = false;
        message = `ক্রিপ্টোগ্রাফিক সাইনিং পরীক্ষা ব্যর্থ: ${err instanceof Error ? err.message : 'Error'}`;
      }
    }
  } else if (rawKey === 'AUTH_PROVIDER') {
    const target = candidate || SERVER_ENV.authProvider;
    const v = validateConfigCandidate('AUTH_PROVIDER', target);
    passed = v.valid;
    compatible = v.valid;
    message = v.valid
      ? `Auth Provider "${v.normalized}" সক্রিয় মোডের সাথে সামঞ্জস্যপূর্ণ।`
      : v.error || 'অবৈধ AUTH_PROVIDER';
  } else if (rawKey === 'VITE_API_BASE_URL') {
    const target = candidate || SERVER_ENV.apiBaseUrl;
    const v = validateConfigCandidate('VITE_API_BASE_URL', target);
    passed = v.valid;
    compatible = v.valid;
    message = v.valid
      ? `API Base URL "${v.normalized}" বৈধ ফরম্যাটে রয়েছে।`
      : v.error || 'অবৈধ URL।';
  } else if (rawKey === 'VITE_APP_BASE_PATH') {
    const target = candidate || SERVER_ENV.basePath;
    const v = validateConfigCandidate('VITE_APP_BASE_PATH', target);
    passed = v.valid;
    compatible = v.valid;
    message = v.valid
      ? `Base Path "${v.normalized}" বৈধ ফরম্যাটে রয়েছে (পূর্ণাঙ্গ প্রয়োগে Rebuild প্রযোজ্য)।`
      : v.error || 'অবৈধ Base Path।';
  } else if (rawKey === 'SMS_PROVIDER') {
    const target = (candidate || SERVER_ENV.smsProvider).toLowerCase();
    const v = validateConfigCandidate('SMS_PROVIDER', target);
    if (!v.valid) {
      passed = false;
      compatible = false;
      message = v.error || 'অবৈধ SMS_PROVIDER';
    } else if (target === 'disabled') {
      passed = true;
      message = 'SMS সার্ভিস নিরাপদভাবে Disabled অবস্থায় রয়েছে।';
    } else if (!SERVER_ENV.smsApiKey) {
      passed = false;
      compatible = true;
      message = `প্রোভাইডার "${target}" বৈধ, তবে সার্ভার ENV-তে SMS_API_KEY যুক্ত না থাকায় এখনো কনফিগারেশন অসম্পূর্ণ।`;
    } else {
      passed = true;
      message = `SMS প্রোভাইডার "${target}" এবং ক্রেডেনশিয়াল প্রস্তুত রয়েছে।`;
    }
  } else if (rawKey === 'EMAIL_PROVIDER') {
    const target = (candidate || SERVER_ENV.emailProvider).toLowerCase();
    const v = validateConfigCandidate('EMAIL_PROVIDER', target);
    if (!v.valid) {
      passed = false;
      compatible = false;
      message = v.error || 'অবৈধ EMAIL_PROVIDER';
    } else if (target === 'disabled') {
      passed = true;
      message = 'Email সার্ভিস নিরাপদভাবে Disabled অবস্থায় রয়েছে।';
    } else if (!SERVER_ENV.emailApiKey) {
      passed = false;
      compatible = true;
      message = `প্রোভাইডার "${target}" বৈধ, তবে সার্ভার ENV-তে EMAIL_API_KEY যুক্ত না থাকায় এখনো কনফিগারেশন অসম্পূর্ণ।`;
    } else {
      passed = true;
      message = `Email প্রোভাইডার "${target}" এবং ক্রেডেনশিয়াল প্রস্তুত রয়েছে।`;
    }
  }

  recordConfigTestResult(rawKey, passed, message, actor);
  res.json({
    ok: passed,
    compatible,
    message,
    snapshot: buildAdminSnapshotResponse(),
  });
});

systemConfigRouter.put('/:key', (req: MasterAdminRequest, res) => {
  const rawKey = String(req.params.key || '');
  if (!isValidConfigKey(rawKey)) {
    res.status(400).json({ error: 'অজানা কনফিগারেশন ভ্যারিয়েবল।' });
    return;
  }

  const body = (req.body || {}) as { value?: string; confirmSafeDbMigration?: boolean };
  const validation = validateConfigCandidate(rawKey, body.value ?? '');
  if (!validation.valid) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const actor = {
    id: req.masterAdmin!.uid,
    name: req.masterAdmin!.name,
    role: req.masterAdmin!.role,
  };

  // Safe Database Guard: compatibility check + pre-switch automatic backup
  if (rawKey === 'DB_PROVIDER' || rawKey === 'DB_FILE_PATH') {
    if (!body.confirmSafeDbMigration) {
      res.status(400).json({
        error:
          'নিরাপত্তা নীতি: ডেটাবেজ কনফিগারেশন পরিবর্তনের আগে কানেকশন যাচাই ও স্বয়ংক্রিয় ব্যাকআপ নিশ্চিতকরণ (confirmSafeDbMigration) আবশ্যক।',
      });
      return;
    }

    const nextProvider =
      rawKey === 'DB_PROVIDER' ? validation.normalized : SERVER_ENV.dbProvider;
    const nextPath =
      rawKey === 'DB_FILE_PATH' ? validation.normalized : SERVER_ENV.dbFilePath;

    const test = testDatabaseConnection(nextProvider, nextPath);
    if (!test.ok || !test.compatible) {
      recordConfigTestResult(rawKey, false, test.message, actor);
      res.status(400).json({
        error: `ডেটাবেজ পরিবর্তন বাতিল করা হয়েছে: ${test.message}`,
      });
      return;
    }

    const backup = createDatabaseBackupSnapshot(`${rawKey} পরিবর্তনের পূর্ববর্তী স্বয়ংক্রিয় ব্যাকআপ`, actor.name);
    recordConfigDbBackup(backup, actor);

    setConfigOverrideValue(rawKey, validation.normalized, actor, {
      passed: true,
      message: test.message,
    });

    const switchRes = switchDatabaseAdapter(nextProvider, nextPath);
    if (!switchRes.ok) {
      res.status(500).json({ error: switchRes.message });
      return;
    }
    ensureDatabaseSeeded();
    refreshDatabaseRuntimeFlags();

    res.json({
      ok: true,
      backupCreated: backup,
      message: `${rawKey} নিরাপদে সংরক্ষিত ও যাচাইকৃত হয়েছে। ${switchRes.message}`,
      snapshot: buildAdminSnapshotResponse(),
    });
    return;
  }

  // Non-DB configuration updates
  let testSummary = `${rawKey} যাচাইকৃত ও সংরক্ষিত।`;
  if (rawKey === 'AUTH_SECRET') {
    setConfigOverrideValue(rawKey, validation.normalized, actor, {
      passed: true,
      message: `গোপন কী AES-256-GCM এনক্রিপশনে সংরক্ষিত (${validation.normalized.length} অক্ষর)।`,
    });
    // Re-issue fresh central session cookie signed by the newly active AUTH_SECRET so Master Admin session stays unbroken
    const refreshedToken = jwt.sign(
      {
        uid: req.masterAdmin!.uid,
        role: req.masterAdmin!.role,
        name: req.masterAdmin!.name,
        email: req.masterAdmin!.email,
        phone: req.masterAdmin!.phone,
        isActive: req.masterAdmin!.isActive,
        jti: `cs_${crypto.randomBytes(12).toString('hex')}`,
      },
      SERVER_ENV.authSecret,
      { expiresIn: '7d' }
    );
    res.cookie(CENTRAL_SESSION_COOKIE, refreshedToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: SERVER_ENV.nodeEnv === 'production' && process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    testSummary = 'AUTH_SECRET এনক্রিপ্টেড অবস্থায় সংরক্ষিত হয়েছে ও সেশন কী আপডেট করা হয়েছে।';
  } else {
    setConfigOverrideValue(rawKey, validation.normalized, actor, {
      passed: true,
      message: testSummary,
    });
    refreshDatabaseRuntimeFlags();
  }

  res.json({
    ok: true,
    message: testSummary,
    snapshot: buildAdminSnapshotResponse(),
  });
});

systemConfigRouter.post('/clear/:key', (req: MasterAdminRequest, res) => {
  const rawKey = String(req.params.key || '');
  if (!isValidConfigKey(rawKey)) {
    res.status(400).json({ error: 'অজানা কনফিগারেশন ভ্যারিয়েবল।' });
    return;
  }

  const actor = {
    id: req.masterAdmin!.uid,
    name: req.masterAdmin!.name,
    role: req.masterAdmin!.role,
  };

  if (rawKey === 'DB_PROVIDER' || rawKey === 'DB_FILE_PATH') {
    const backup = createDatabaseBackupSnapshot(`${rawKey} রিসেট করার পূর্ববর্তী ব্যাকআপ`, actor.name);
    recordConfigDbBackup(backup, actor);
    clearConfigOverrideValue(rawKey, actor);
    switchDatabaseAdapter(SERVER_ENV.dbProvider, SERVER_ENV.dbFilePath);
    ensureDatabaseSeeded();
  } else {
    clearConfigOverrideValue(rawKey, actor);
  }
  refreshDatabaseRuntimeFlags();

  res.json({
    ok: true,
    message: `${rawKey} ড্যাশবোর্ড ওভাররাইড নিরাপদে রিসেট করা হয়েছে।`,
    snapshot: buildAdminSnapshotResponse(),
  });
});

systemConfigRouter.post('/backup', (req: MasterAdminRequest, res) => {
  const actor = {
    id: req.masterAdmin!.uid,
    name: req.masterAdmin!.name,
    role: req.masterAdmin!.role,
  };
  const backup = createDatabaseBackupSnapshot('মাস্টার সুপার অ্যাডমিন ম্যানুয়াল স্ন্যাপশট', actor.name);
  recordConfigDbBackup(backup, actor);
  res.json({
    ok: true,
    backup,
    message: `নিরাপদ ডেটাবেজ ব্যাকআপ তৈরি হয়েছে: ${backup.filename}`,
    snapshot: buildAdminSnapshotResponse(),
  });
});

systemConfigRouter.post('/reload', (req: MasterAdminRequest, res) => {
  const actor = {
    id: req.masterAdmin!.uid,
    name: req.masterAdmin!.name,
    role: req.masterAdmin!.role,
  };

  const dbCheck = testDatabaseConnection(SERVER_ENV.dbProvider, SERVER_ENV.dbFilePath);
  if (dbCheck.ok) {
    switchDatabaseAdapter(SERVER_ENV.dbProvider, SERVER_ENV.dbFilePath);
    ensureDatabaseSeeded();
  }
  refreshDatabaseRuntimeFlags();

  const viteBaseOverridden = getResolvedOverrideValue('VITE_APP_BASE_PATH').source === 'dashboard';
  const viteApiOverridden = getResolvedOverrideValue('VITE_API_BASE_URL').source === 'dashboard';

  const summary =
    'রানটাইম কনফিগারেশন, Auth/SSO রিজলভার, DB অ্যাডাপ্টার এবং SMS/Email স্ট্যাটাস সফলভাবে রিলোড হয়েছে।';
  recordConfigReloadEvent(actor, summary);

  res.json({
    ok: true,
    message: summary,
    requiresFrontendRebuild: viteBaseOverridden || viteApiOverridden,
    rebuildNoticeBn:
      viteBaseOverridden || viteApiOverridden
        ? 'VITE_APP_BASE_PATH / VITE_API_BASE_URL পরিবর্তনগুলো স্থায়ীভাবে Vite স্ট্যাটিক বান্ডেলে অন্তর্ভুক্ত করতে .env আপডেট করে `npm run build` চালান।'
        : null,
    snapshot: buildAdminSnapshotResponse(),
  });
});

// Unified Multi-Platform Central Server Backup (Master Super Admin Exclusive)
systemConfigRouter.get('/unified-backup', (req: MasterAdminRequest, res) => {
  const questionStudioDb = studioDb.exportSnapshot();
  const tutorConnectDb = structuredClone(readTutorDb());
  const centralSsoAccountsMetadata = getCentralAccountsMetadataSnapshot();
  const privateVaultStats = listVaultStorageStats();

  const dataBundle = {
    questionStudioDb,
    tutorConnectDb,
    centralSsoAccountsMetadata,
  };
  const checksumSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(dataBundle))
    .digest('hex');

  const payload = {
    manifest: {
      platform: 'jogbiog.com',
      backupVersion: '2.0',
      createdAt: new Date().toISOString(),
      createdBy: {
        uid: req.masterAdmin!.uid,
        name: req.masterAdmin!.name,
      },
      checksumSha256,
      privateVaultStats,
      collectionsSummary: {
        studioUsers: questionStudioDb.users.length,
        studioPapers: questionStudioDb.papers.length,
        tutorProfiles: tutorConnectDb.tutors.length,
        tuitionPosts: tutorConnectDb.posts.length,
        guardianConsents: tutorConnectDb.guardianConsents.length,
        ssoAccounts: centralSsoAccountsMetadata.length,
      },
    },
    ...dataBundle,
  };

  recordConfigReloadEvent(
    { id: req.masterAdmin!.uid, name: req.masterAdmin!.name, role: req.masterAdmin!.role },
    `সমন্বিত সার্ভার ব্যাকআপ ডাউনলোড (SHA-256: ${checksumSha256.slice(0, 12)})`
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="jogbiog-unified-server-backup.json"'
  );
  res.send(JSON.stringify(payload, null, 2));
});

// Validation-Gated Multi-Platform Restore with Mandatory Pre-Restore Safety Snapshot
systemConfigRouter.post('/unified-restore', (req: MasterAdminRequest, res) => {
  const actor = {
    id: req.masterAdmin!.uid,
    name: req.masterAdmin!.name,
    role: req.masterAdmin!.role,
  };
  const body = (req.body || {}) as {
    manifest?: { checksumSha256?: string };
    questionStudioDb?: DatabaseState;
    tutorConnectDb?: TutorConnectDbState;
    centralSsoAccountsMetadata?: unknown[];
  };

  // Step 1: Dry-Run Structural & Integrity Checksum Validation
  if (
    !body ||
    !body.manifest?.checksumSha256 ||
    !body.questionStudioDb ||
    !body.tutorConnectDb ||
    !Array.isArray(body.centralSsoAccountsMetadata)
  ) {
    res.status(400).json({
      error:
        'রিস্টোর ব্যর্থ (Dry-Run Validation Failed): সমন্বিত ব্যাকআপ মেনিফেস্ট বা আবশ্যিক ডেটাবেজ সেকশন অনুপস্থিত।',
    });
    return;
  }

  const computedHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        questionStudioDb: body.questionStudioDb,
        tutorConnectDb: body.tutorConnectDb,
        centralSsoAccountsMetadata: body.centralSsoAccountsMetadata,
      })
    )
    .digest('hex');

  if (computedHash !== body.manifest.checksumSha256) {
    res.status(400).json({
      error:
        'নিরাপত্তা ও অখণ্ডতা ত্রুটি (Checksum Mismatch): ব্যাকআপ ফাইলটি পরিবর্তিত বা ক্ষতিগ্রস্ত হওয়ায় রিস্টোর বাতিল করা হয়েছে।',
    });
    return;
  }

  if (
    !Array.isArray(body.questionStudioDb.users) ||
    !Array.isArray(body.questionStudioDb.papers) ||
    !body.questionStudioDb.settings ||
    !Array.isArray(body.tutorConnectDb.tutors) ||
    !Array.isArray(body.tutorConnectDb.posts) ||
    !body.tutorConnectDb.paymentConfig
  ) {
    res.status(400).json({
      error: 'স্কিমা যাচাই ব্যর্থ: স্টুডিও অথবা টিউটর কানেক্ট স্কিমা গঠন সঠিক নয়।',
    });
    return;
  }

  // Step 2: Mandatory Pre-Restore Safety Snapshot
  const preBackup = createDatabaseBackupSnapshot(
    'সমন্বিত রিস্টোরের পূর্ববর্তী স্বয়ংক্রিয় নিরাপত্তা স্ন্যাপশট',
    actor.name
  );
  recordConfigDbBackup(preBackup, actor);

  // Step 3: Atomic Swap + Audit Trail
  try {
    replaceStudioDatabaseSnapshot(body.questionStudioDb);
    replaceTutorDbSnapshot(body.tutorConnectDb);
    refreshDatabaseRuntimeFlags();
  } catch (err) {
    res.status(500).json({
      error: `রিস্টোর চলাকালে ত্রুটি ঘটেছে (নিরাপত্তা ব্যাকআপ: ${preBackup.filename}): ${
        err instanceof Error ? err.message : 'Unknown error'
      }`,
    });
    return;
  }

  recordConfigReloadEvent(
    actor,
    `সমন্বিত রিস্টোর সফল (SHA-256: ${computedHash.slice(0, 12)}, প্রি-রিস্টোর স্ন্যাপশট: ${preBackup.filename})`
  );

  res.json({
    ok: true,
    preRestoreBackup: preBackup,
    checksumVerified: computedHash,
    message:
      'সমন্বিত সার্ভার ডেটাবেজ রিস্টোর (প্রশ্নপত্র স্টুডিও ও টিউটর কানেক্ট) যাচাইকরণ ও প্রি-রিস্টোর ব্যাকআপসহ সম্পন্ন হয়েছে।',
    snapshot: buildAdminSnapshotResponse(),
  });
});
