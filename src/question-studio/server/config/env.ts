import jwt from 'jsonwebtoken';
import path from 'path';
import {
  getOrCreateRuntimeFallbackSecret,
  getResolvedOverrideValue,
  getVerificationAuthSecrets,
  isMeaningfulEnvValue,
} from '../modules/system-config/configStore';

const DEFAULT_DB_FILE_REL = './data/question-studio/jogbiog-studio.db.json';

function resolveSafeDbPath(rawPath: string | null): string {
  const candidate = rawPath && rawPath.trim() ? rawPath.trim() : DEFAULT_DB_FILE_REL;
  return path.resolve(process.cwd(), candidate);
}

export const SERVER_ENV = {
  get port(): number {
    return Number(process.env.PORT || 3000);
  },
  get nodeEnv(): string {
    return process.env.NODE_ENV || 'development';
  },
  get authSecret(): string {
    const resolved = getResolvedOverrideValue('AUTH_SECRET');
    if (resolved.value) return resolved.value;
    return getOrCreateRuntimeFallbackSecret();
  },
  get hasExplicitAuthSecret(): boolean {
    return getResolvedOverrideValue('AUTH_SECRET').source !== 'unset';
  },
  get geminiApiKey(): string {
    return isMeaningfulEnvValue(process.env.GEMINI_API_KEY)
      ? process.env.GEMINI_API_KEY.trim()
      : '';
  },
  get dbProvider(): string {
    return getResolvedOverrideValue('DB_PROVIDER').value || 'local-json';
  },
  get dbFilePath(): string {
    return resolveSafeDbPath(getResolvedOverrideValue('DB_FILE_PATH').value);
  },
  get uploadsDir(): string {
    return path.resolve(process.cwd(), './data/question-studio/uploads');
  },
  get authProvider(): 'standalone-jwt' | 'external-sso' {
    const val = getResolvedOverrideValue('AUTH_PROVIDER').value;
    return val === 'standalone-jwt' ? 'standalone-jwt' : 'external-sso';
  },
  get smsProvider(): string {
    return getResolvedOverrideValue('SMS_PROVIDER').value || 'disabled';
  },
  get smsApiKey(): string {
    return isMeaningfulEnvValue(process.env.SMS_API_KEY) ? process.env.SMS_API_KEY.trim() : '';
  },
  get emailProvider(): string {
    return getResolvedOverrideValue('EMAIL_PROVIDER').value || 'disabled';
  },
  get emailApiKey(): string {
    return isMeaningfulEnvValue(process.env.EMAIL_API_KEY)
      ? process.env.EMAIL_API_KEY.trim()
      : '';
  },
  get basePath(): string {
    return getResolvedOverrideValue('VITE_APP_BASE_PATH').value || '/question-studio/';
  },
  get apiBaseUrl(): string {
    return getResolvedOverrideValue('VITE_API_BASE_URL').value || '/question-studio/api';
  },
};

export function isSmsServiceEnabled(): boolean {
  const provider = SERVER_ENV.smsProvider.toLowerCase();
  return provider !== 'disabled' && provider !== 'unset' && Boolean(SERVER_ENV.smsApiKey);
}

export function isEmailServiceEnabled(): boolean {
  const provider = SERVER_ENV.emailProvider.toLowerCase();
  return provider !== 'disabled' && provider !== 'unset' && Boolean(SERVER_ENV.emailApiKey);
}

export function getSmsServiceState(): {
  provider: string;
  enabled: boolean;
  status: 'configured' | 'disabled' | 'configuration_required';
} {
  const provider = SERVER_ENV.smsProvider;
  if (!provider || provider === 'disabled') {
    return { provider: 'disabled', enabled: false, status: 'disabled' };
  }
  if (!SERVER_ENV.smsApiKey) {
    return { provider, enabled: false, status: 'configuration_required' };
  }
  return { provider, enabled: true, status: 'configured' };
}

export function getEmailServiceState(): {
  provider: string;
  enabled: boolean;
  status: 'configured' | 'disabled' | 'configuration_required';
} {
  const provider = SERVER_ENV.emailProvider;
  if (!provider || provider === 'disabled') {
    return { provider: 'disabled', enabled: false, status: 'disabled' };
  }
  if (!SERVER_ENV.emailApiKey) {
    return { provider, enabled: false, status: 'configuration_required' };
  }
  return { provider, enabled: true, status: 'configured' };
}

export function verifyJwtWithFallback<T>(token: string): T {
  const candidates = getVerificationAuthSecrets(SERVER_ENV.authSecret);
  let lastError: unknown;
  for (const secret of candidates) {
    try {
      return jwt.verify(token, secret) as T;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Invalid or expired token');
}
