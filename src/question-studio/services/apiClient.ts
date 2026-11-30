import { hydrateRuntimeStudioConfig, STUDIO_CONFIG } from '../config/studio.config';

const TOKEN_STORAGE_KEY = 'jogbiog_studio_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  isQuotaError?: boolean;
  retryDelay?: string;

  constructor(
    message: string,
    status: number,
    meta?: { code?: string; isQuotaError?: boolean; retryDelay?: string }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = meta?.code;
    this.isQuotaError = meta?.isQuotaError;
    this.retryDelay = meta?.retryDelay;
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  await hydrateRuntimeStudioConfig();
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const baseUrl = STUDIO_CONFIG.apiBaseUrl.replace(/\/$/, '');
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    let errorMsg = `HTTP ${response.status}`;
    let meta: { code?: string; isQuotaError?: boolean; retryDelay?: string } | undefined;
    try {
      const errData = (await response.json()) as {
        error?: string;
        message?: string;
        code?: string;
        isQuotaError?: boolean;
        retryDelay?: string;
      };
      errorMsg = errData.error || errData.message || errorMsg;
      meta = {
        code: errData.code,
        isQuotaError: errData.isQuotaError || response.status === 429,
        retryDelay: errData.retryDelay,
      };
    } catch {
      // non-json error
    }
    throw new ApiClientError(errorMsg, response.status, meta);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return (await response.text()) as unknown as T;
}

export function buildExportDownloadUrl(path: string): string {
  const baseUrl = STUDIO_CONFIG.apiBaseUrl.replace(/\/$/, '');
  const token = getAuthToken();
  const separator = path.includes('?') ? '&' : '?';
  return `${baseUrl}${path}${token ? `${separator}token=${encodeURIComponent(token)}` : ''}`;
}
