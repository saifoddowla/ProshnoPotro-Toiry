import { CheckCircle2, Info, X, XCircle, Sparkles } from 'lucide-react';
import React, { useState, useEffect } from 'react';
import { UserProfile } from '../types';
import {
  MobileMenuDrawer,
  WorkspaceSubBar,
} from './components/NavbarAndSidebar';
import { StudioDynamicExamPopup } from './components/StudioDynamicExamPopup';
import { StudioNewItemsModal, StudioPopupFocusItem } from './components/StudioNewItemsModal';
import { STUDIO_CONFIG } from './config/studio.config';
import { StudioProvider, useStudio } from './context/StudioContext';
import { AdminPanelPage } from './modules/admin/AdminPanelPage';
import { AuthPage } from './modules/auth/AuthPage';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { MarketplacePage } from './modules/examinations/MarketplacePage';
import { InstitutionsPage } from './modules/institutions/InstitutionsPage';
import { HomePage } from './modules/landing/HomePage';
import { OfflineExamsPage } from './modules/offline-exam/OfflineExamsPage';
import { OnlineExamPage } from './modules/online-exam/OnlineExamPage';
import { PricingAndPaymentPage } from './modules/pricing/PricingAndPaymentPage';
import { QuestionBankPage } from './modules/question-bank/QuestionBankPage';
import { EditorPage } from './modules/question-editor/EditorPage';
import { GeneratorPage } from './modules/question-generator/GeneratorPage';
import { ResultsPage } from './modules/results/ResultsPage';
import { HelpSupportPage } from './modules/support/HelpSupportPage';
import { SyllabusLibraryPage } from './modules/syllabus/SyllabusLibraryPage';

interface StudioShellHostProps {
  onNavigateHostPage?: (page: string) => void;
  onOpenInbox?: () => void;
  unreadMessagesCount?: number;
  urgentNoticesCount?: number;
  officialLogoUrl?: string;
}

const StudioShell: React.FC<StudioShellHostProps> = ({
  onNavigateHostPage,
  onOpenInbox,
  unreadMessagesCount,
  urgentNoticesCount,
  officialLogoUrl,
}) => {
  const { lang, route, navigate, toasts, dismissToast } = useStudio();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupFocusItem, setPopupFocusItem] = useState<StudioPopupFocusItem | null>(null);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<StudioPopupFocusItem | undefined>).detail;
      setPopupFocusItem(detail || null);
      setPopupOpen(true);
    };
    window.addEventListener('jogbiog:studio-open-popup', handler);
    return () => window.removeEventListener('jogbiog:studio-open-popup', handler);
  }, []);

  const renderPage = () => {
    switch (route) {
      case 'home':
        return <HomePage />;
      case 'dashboard':
        return <DashboardPage />;
      case 'generator':
        return <GeneratorPage />;
      case 'editor':
        return <EditorPage />;
      case 'question-bank':
        return <QuestionBankPage />;
      case 'syllabus':
        return <SyllabusLibraryPage />;
      case 'published-papers':
        return <MarketplacePage />;
      case 'online-exams':
        return <OnlineExamPage />;
      case 'offline-exams':
        return <OfflineExamsPage />;
      case 'results':
        return <ResultsPage />;
      case 'institutions':
        return <InstitutionsPage />;
      case 'pricing':
        return <PricingAndPaymentPage />;
      case 'support':
        return <HelpSupportPage />;
      case 'auth':
        return <AuthPage />;
      case 'admin':
        return <AdminPanelPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="flex flex-col bg-slate-50 text-slate-900 min-h-[75vh]">
      <WorkspaceSubBar
        onOpenFullMenu={() => setMobileMenuOpen(true)}
        onOpenNewItemsPopup={() => {
          setPopupFocusItem(null);
          setPopupOpen(true);
        }}
        onNavigateHostPage={onNavigateHostPage}
        onOpenInbox={onOpenInbox}
        unreadMessagesCount={unreadMessagesCount}
        urgentNoticesCount={urgentNoticesCount}
        officialLogoUrl={officialLogoUrl}
      />
      <MobileMenuDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        onNavigateHostPage={onNavigateHostPage}
      />

      {/* Toast Notifications */}
      <div className="no-print fixed bottom-4 right-4 z-50 space-y-2.5 max-w-md w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start justify-between gap-3 p-4 rounded-xl border-2 shadow-lg text-xs font-medium ${
              t.type === 'success'
                ? 'bg-blue-50 border-blue-400 text-blue-950'
                : t.type === 'error'
                  ? 'bg-orange-50 border-orange-400 text-orange-950'
                  : 'bg-white border-blue-300 text-blue-900'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {t.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              ) : t.type === 'error' ? (
                <XCircle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
              )}
              <span className="break-words leading-relaxed">{t.text}</span>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-slate-500 hover:text-blue-700 p-0.5 rounded hover:bg-black/5 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex-1">{renderPage()}</div>

      <div className="no-print bg-blue-950 border-t-4 border-orange-500 py-5 text-blue-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div>
            <strong className="text-white">{STUDIO_CONFIG.appName}</strong> •{' '}
            {STUDIO_CONFIG.supportPhone}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setPopupFocusItem(null);
                setPopupOpen(true);
              }}
              className="px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নতুন প্রশ্ন ও পরীক্ষা (পপআপ)' : 'New Questions & Exams'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('published-papers')}
              className="hover:text-orange-400 cursor-pointer font-medium"
            >
              {lang === 'bn' ? 'প্রকাশিত পরীক্ষা' : 'Examinations'}
            </button>
            <button
              type="button"
              onClick={() => navigate('pricing')}
              className="hover:text-orange-400 cursor-pointer font-medium"
            >
              {lang === 'bn' ? 'প্রাইসিং ও বিকাশ' : 'Pricing'}
            </button>
            <button
              type="button"
              onClick={() => navigate('support')}
              className="hover:text-orange-400 cursor-pointer font-medium"
            >
              {lang === 'bn' ? 'সহায়তা' : 'Support'}
            </button>
          </div>
        </div>
      </div>

      {/* Single Unified Blinking Draggable Dynamic Popup (Questions, Exams & Members) */}
      <StudioDynamicExamPopup
        onOpenPopupModal={(item) => {
          setPopupFocusItem(item || null);
          setPopupOpen(true);
        }}
      />

      {/* Unified Questions, Exams & Members Draggable Popup Modal */}
      <StudioNewItemsModal
        isOpen={popupOpen}
        onClose={() => setPopupOpen(false)}
        focusedItem={popupFocusItem}
        onOpenAdmission={onNavigateHostPage ? () => onNavigateHostPage('admission') : undefined}
      />
    </div>
  );
};

export interface QuestionStudioModuleProps {
  hostUser: UserProfile | null;
  onRequestHostLogin: (reason?: string) => void;
  onHostLogout: () => void;
  onExitToHost: () => void;
  onNavigateHostPage?: (page: string) => void;
  onOpenInbox?: () => void;
  unreadMessagesCount?: number;
  urgentNoticesCount?: number;
  officialLogoUrl?: string;
}

export const QuestionStudioModule: React.FC<QuestionStudioModuleProps> = ({
  hostUser,
  onRequestHostLogin,
  onHostLogout,
  onExitToHost,
  onNavigateHostPage,
  onOpenInbox,
  unreadMessagesCount,
  urgentNoticesCount,
  officialLogoUrl,
}) => {
  return (
    <StudioProvider
      hostUser={hostUser}
      onRequestHostLogin={onRequestHostLogin}
      onHostLogout={onHostLogout}
      onExitToHost={onExitToHost}
    >
      <StudioShell
        onNavigateHostPage={onNavigateHostPage}
        onOpenInbox={onOpenInbox}
        unreadMessagesCount={unreadMessagesCount}
        urgentNoticesCount={urgentNoticesCount}
        officialLogoUrl={officialLogoUrl}
      />
    </StudioProvider>
  );
};

export default QuestionStudioModule;
