export interface StudioRuntimeConfig {
  appName: string;
  taglineBn: string;
  taglineEn: string;
  siteDisplayUrl: string;
  supportPhone: string;
  basePath: string;
  apiBaseUrl: string;
  buildTimeBasePath: string;
  buildTimeApiBaseUrl: string;
  authMode: 'standalone-jwt' | 'external-sso';
  smsEnabled: boolean;
  emailEnabled: boolean;
  defaultLanguage: 'bn' | 'en';
  currencySymbol: string;
  currencyCode: string;
  logoText: string;
  customLogoUrl?: string;
}

const getEnv = (key: string, fallback: string): string => {
  if (
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env
  ) {
    const val = (import.meta as unknown as { env: Record<string, string> }).env[key];
    return val && val.trim() ? val.trim() : fallback;
  }
  if (typeof process !== 'undefined' && process.env) {
    const val = process.env[key];
    return val && val.trim() ? val.trim() : fallback;
  }
  return fallback;
};

const getRawBuildTimeEnv = (key: string): string => {
  if (
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env
  ) {
    return (import.meta as unknown as { env: Record<string, string> }).env[key] || '';
  }
  return '';
};

const initialBasePath = getEnv('VITE_APP_BASE_PATH', '/question-studio/');
const initialApiBaseUrl = getEnv('VITE_API_BASE_URL', '/question-studio/api');

export const STUDIO_CONFIG: StudioRuntimeConfig = {
  appName: getEnv('VITE_BRAND_NAME', 'যোগ বিয়োগ প্রশ্নপত্র স্টুডিও'),
  taglineBn: 'প্রশ্ন তৈরি করুন, পরীক্ষা নিন, মূল্যায়ন করুন — সবকিছু এক প্ল্যাটফর্মে।',
  taglineEn:
    'Create question papers, conduct examinations, and evaluate results — all in one platform.',
  siteDisplayUrl: getEnv('VITE_BRAND_SITE', ''),
  supportPhone: getEnv('VITE_BRAND_PHONE', '০১৭৭২ ০৫৫ ১৩১, ০১৭১২ ৪৩৮ ১০৫'),
  basePath: initialBasePath,
  apiBaseUrl: initialApiBaseUrl,
  buildTimeBasePath: getRawBuildTimeEnv('VITE_APP_BASE_PATH'),
  buildTimeApiBaseUrl: getRawBuildTimeEnv('VITE_API_BASE_URL'),
  authMode: 'external-sso',
  smsEnabled: false,
  emailEnabled: false,
  defaultLanguage: 'bn',
  currencySymbol: '৳',
  currencyCode: 'BDT',
  logoText: 'JOGBIOG',
  customLogoUrl: '/assets/aistudio/Logo_Site_ccfa0212.png',
};

let runtimeHydrated = false;
let runtimePromise: Promise<void> | null = null;

export async function hydrateRuntimeStudioConfig(force = false): Promise<StudioRuntimeConfig> {
  if (typeof window === 'undefined') return STUDIO_CONFIG;
  if (runtimeHydrated && !force) return STUDIO_CONFIG;
  if (runtimePromise && !force) {
    await runtimePromise;
    return STUDIO_CONFIG;
  }

  runtimePromise = (async () => {
    try {
      const res = await fetch('/api/system-config/runtime', {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        appBasePath?: string;
        apiBaseUrl?: string;
        authProvider?: 'standalone-jwt' | 'external-sso';
        smsEnabled?: boolean;
        emailEnabled?: boolean;
      };
      if (data.appBasePath) STUDIO_CONFIG.basePath = data.appBasePath;
      if (data.apiBaseUrl) STUDIO_CONFIG.apiBaseUrl = data.apiBaseUrl;
      if (data.authProvider === 'standalone-jwt' || data.authProvider === 'external-sso') {
        STUDIO_CONFIG.authMode = data.authProvider;
      }
      if (typeof data.smsEnabled === 'boolean') STUDIO_CONFIG.smsEnabled = data.smsEnabled;
      if (typeof data.emailEnabled === 'boolean') STUDIO_CONFIG.emailEnabled = data.emailEnabled;
      runtimeHydrated = true;
    } catch {
      // Safe silent fallback when offline or static preview
    } finally {
      runtimePromise = null;
    }
  })();

  await runtimePromise;
  return STUDIO_CONFIG;
}
