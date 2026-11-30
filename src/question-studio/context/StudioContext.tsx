import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { STUDIO_CONFIG } from '../config/studio.config';
import { apiRequest, getAuthToken, setAuthToken } from '../services/apiClient';
import { AppNotification, Language, User } from '../shared/types';
import { UserProfile } from '../../types';

export type StudioRoute =
  | 'home'
  | 'dashboard'
  | 'generator'
  | 'editor'
  | 'question-bank'
  | 'syllabus'
  | 'published-papers'
  | 'online-exams'
  | 'offline-exams'
  | 'results'
  | 'institutions'
  | 'pricing'
  | 'support'
  | 'auth'
  | 'admin';

const VALID_STUDIO_ROUTES = new Set<StudioRoute>([
  'home',
  'dashboard',
  'generator',
  'editor',
  'question-bank',
  'syllabus',
  'published-papers',
  'online-exams',
  'offline-exams',
  'results',
  'institutions',
  'pricing',
  'support',
  'auth',
  'admin',
]);

export function parseStudioSubRouteFromLocation(): StudioRoute {
  if (typeof window === 'undefined') return 'generator';
  const clean = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const parts = clean.split('/');
  if (parts[0] === 'question-studio' && parts[1] && VALID_STUDIO_ROUTES.has(parts[1] as StudioRoute)) {
    return parts[1] as StudioRoute;
  }
  return 'generator';
}

function parseStudioQueryParam(key: string): string | null {
  if (typeof window === 'undefined') return null;
  const val = new URLSearchParams(window.location.search).get(key);
  return val && val.trim() ? val.trim() : null;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface StudioContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  user: User | null;
  hostUser: UserProfile | null;
  authLoading: boolean;
  route: StudioRoute;
  navigate: (nextRoute: StudioRoute, paperId?: string) => void;
  activePaperId: string | null;
  setActivePaperId: (id: string | null) => void;
  activeExamPaperId: string | null;
  setActiveExamPaperId: (id: string | null) => void;
  notifications: AppNotification[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  refreshUser: () => Promise<void>;
  loginWithSession: (user: User, token: string) => void;
  requestHostLogin: (reason?: string) => void;
  exitToHost: () => void;
  logout: () => void;
  notify: (type: ToastMessage['type'], text: string) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
}

const StudioContext = createContext<StudioContextValue | undefined>(undefined);

export interface StudioProviderProps {
  children: React.ReactNode;
  hostUser?: UserProfile | null;
  onRequestHostLogin?: (reason?: string) => void;
  onHostLogout?: () => void;
  onExitToHost?: () => void;
}

export const StudioProvider: React.FC<StudioProviderProps> = ({
  children,
  hostUser = null,
  onRequestHostLogin,
  onHostLogout,
  onExitToHost,
}) => {
  const [lang, setLang] = useState<Language>(STUDIO_CONFIG.defaultLanguage);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [route, setRoute] = useState<StudioRoute>(() => parseStudioSubRouteFromLocation());
  const [activePaperId, setActivePaperId] = useState<string | null>(() => parseStudioQueryParam('paper'));
  const [activeExamPaperId, setActiveExamPaperId] = useState<string | null>(() => parseStudioQueryParam('exam'));
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const ssoExchangeInFlight = useRef<string | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], text: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, text }]);
      const durationMs = type === 'error' ? 12000 : 9500;
      setTimeout(() => dismissToast(id), durationMs);
    },
    [dismissToast]
  );

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiRequest<{ notifications: AppNotification[] }>('/notifications');
      setNotifications(data.notifications || []);
    } catch {
      setNotifications([]);
    }
  }, []);

  const loginWithSession = useCallback(
    (loggedUser: User, token: string) => {
      setAuthToken(token);
      setUser(loggedUser);
      refreshNotifications();
    },
    [refreshNotifications]
  );

  const performSsoHandshake = useCallback(async (): Promise<boolean> => {
    try {
      const centralToken =
        typeof sessionStorage !== 'undefined'
          ? sessionStorage.getItem('jb_central_token')
          : null;
      const authzRes = await fetch('/api/sso/authorize-studio', {
        method: 'POST',
        credentials: 'include',
        headers: centralToken ? { Authorization: `Bearer ${centralToken}` } : {},
      });
      if (!authzRes.ok) return false;
      const { code } = (await authzRes.json()) as { code?: string };
      if (!code) return false;
      const exchangeRes = await apiRequest<{ user: User; token: string }>('/auth/sso/exchange', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      if (exchangeRes?.user && exchangeRes?.token) {
        loginWithSession(exchangeRes.user, exchangeRes.token);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [loginWithSession]);

  const refreshUser = useCallback(async () => {
    setAuthLoading(true);
    try {
      const data = await apiRequest<{ user: User }>('/auth/me');
      if (hostUser && data.user.jogbiogUserId && data.user.jogbiogUserId !== hostUser.id) {
        // Host user changed -> re-sync SSO
        await performSsoHandshake();
      } else {
        setUser(data.user);
        await refreshNotifications();
      }
    } catch {
      if (hostUser) {
        const synced = await performSsoHandshake();
        if (!synced) {
          setAuthToken(null);
          setUser(null);
        }
      } else {
        setAuthToken(null);
        setUser(null);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [hostUser, performSsoHandshake, refreshNotifications]);

  // Initial load & hostUser synchronization (Single Sign-On & Centralized Logout)
  useEffect(() => {
    if (!hostUser) {
      // Host logged out -> clear Question Studio session immediately if SSO mode
      if (getAuthToken() || user) {
        setAuthToken(null);
        setUser(null);
        setNotifications([]);
      }
      setAuthLoading(false);
      return;
    }

    if (user && user.jogbiogUserId === hostUser.id) {
      setAuthLoading(false);
      return;
    }

    if (ssoExchangeInFlight.current === hostUser.id) return;
    ssoExchangeInFlight.current = hostUser.id;
    refreshUser().finally(() => {
      ssoExchangeInFlight.current = null;
    });
  }, [hostUser?.id]);

  // Sync browser back/forward & programmatic route changes on /question-studio/*
  useEffect(() => {
    const syncSubRoute = () => {
      setRoute(parseStudioSubRouteFromLocation());
      const paperParam = parseStudioQueryParam('paper');
      const examParam = parseStudioQueryParam('exam');
      if (paperParam) setActivePaperId(paperParam);
      if (examParam) setActiveExamPaperId(examParam);
    };
    window.addEventListener('popstate', syncSubRoute);
    window.addEventListener('jogbiog:routechange', syncSubRoute);
    return () => {
      window.removeEventListener('popstate', syncSubRoute);
      window.removeEventListener('jogbiog:routechange', syncSubRoute);
    };
  }, []);

  const requestHostLogin = useCallback(
    (reason?: string) => {
      if (onRequestHostLogin) {
        onRequestHostLogin(reason);
      } else {
        setRoute('auth');
      }
    },
    [onRequestHostLogin]
  );

  const exitToHost = useCallback(() => {
    if (onExitToHost) {
      onExitToHost();
    }
  }, [onExitToHost]);

  const logout = useCallback(async () => {
    try {
      await fetch(`${STUDIO_CONFIG.apiBaseUrl.replace(/\/$/, '')}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : undefined,
      });
      await fetch('/api/sso/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore network failure on logout
    }
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
    setRoute('home');
    notify('info', lang === 'bn' ? 'সফলভাবে লগআউট হয়েছে।' : 'Logged out successfully.');
    onHostLogout?.();
  }, [lang, notify, onHostLogout]);

  const navigate = useCallback(
    (nextRoute: StudioRoute, paperId?: string) => {
      if (nextRoute === 'auth' && onRequestHostLogin) {
        onRequestHostLogin();
        return;
      }
      if (paperId) {
        if (nextRoute === 'editor') setActivePaperId(paperId);
        if (nextRoute === 'online-exams') setActiveExamPaperId(paperId);
      }
      setRoute(nextRoute);
      if (typeof window !== 'undefined') {
        const basePath =
          nextRoute === 'generator' ? '/question-studio' : `/question-studio/${nextRoute}`;
        const qs = new URLSearchParams();
        if (paperId) {
          if (nextRoute === 'editor') qs.set('paper', paperId);
          if (nextRoute === 'online-exams') qs.set('exam', paperId);
        }
        const targetUrl = qs.toString() ? `${basePath}?${qs.toString()}` : basePath;
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (currentUrl !== targetUrl) {
          window.history.pushState({ page: 'question-studio', studioRoute: nextRoute }, '', targetUrl);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [onRequestHostLogin]
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <StudioContext.Provider
      value={{
        lang,
        setLang,
        user,
        hostUser,
        authLoading,
        route,
        navigate,
        activePaperId,
        setActivePaperId,
        activeExamPaperId,
        setActiveExamPaperId,
        notifications,
        unreadCount,
        refreshNotifications,
        refreshUser,
        loginWithSession,
        requestHostLogin,
        exitToHost,
        logout,
        notify,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used within StudioProvider');
  return ctx;
}

export function useOptionalStudio(): StudioContextValue | null {
  return useContext(StudioContext) ?? null;
}
