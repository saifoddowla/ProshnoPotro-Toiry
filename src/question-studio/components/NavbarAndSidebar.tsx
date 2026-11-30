import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  CreditCard,
  FileCheck2,
  FileText,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Printer,
  School,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { StudioRoute, useStudio } from '../context/StudioContext';
import { NAV_LABELS } from '../shared/i18n';
import { BrandLogo } from './BrandLogo';
import { LOCAL_DEFAULT_LOGO, resolveSiteLogoUrl } from '../../utils/mediaAssets';

export interface StudioHostBarProps {
  onOpenFullMenu: () => void;
  onOpenNewItemsPopup?: () => void;
  onNavigateHostPage?: (page: string) => void;
  onOpenInbox?: () => void;
  unreadMessagesCount?: number;
  urgentNoticesCount?: number;
  officialLogoUrl?: string;
}

export const WorkspaceSubBar: React.FC<StudioHostBarProps> = ({
  onOpenFullMenu,
  onOpenNewItemsPopup,
  onNavigateHostPage,
  onOpenInbox,
  unreadMessagesCount = 0,
  urgentNoticesCount = 0,
  officialLogoUrl,
}) => {
  const { lang, user, route, navigate, unreadCount, logout, requestHostLogin, exitToHost } =
    useStudio();
  const [openDropdown, setOpenDropdown] = useState<
    'guide' | 'authoring' | 'exams' | 'more' | null
  >(null);
  const headerRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenDropdown(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const isAdminUser = Boolean(user && (user.role === 'super_admin' || user.role === 'admin'));

  const authoringItems: Array<{ id: StudioRoute; label: string; icon: React.ReactNode }> = [
    { id: 'generator', label: NAV_LABELS.generator[lang], icon: <Sparkles className="w-3.5 h-3.5 text-orange-600 shrink-0" /> },
    { id: 'editor', label: NAV_LABELS.editor[lang], icon: <FileText className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
    { id: 'question-bank', label: NAV_LABELS.questionBank[lang], icon: <BookOpen className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
    { id: 'syllabus', label: NAV_LABELS.syllabus[lang], icon: <FileCheck2 className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
  ];

  const examItems: Array<{ id: StudioRoute; label: string; icon: React.ReactNode }> = [
    { id: 'published-papers', label: NAV_LABELS.publishedPapers[lang], icon: <Award className="w-3.5 h-3.5 text-orange-600 shrink-0" /> },
    { id: 'online-exams', label: NAV_LABELS.onlineExams[lang], icon: <Award className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
    { id: 'offline-exams', label: NAV_LABELS.offlineExams[lang], icon: <Printer className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
    { id: 'results', label: NAV_LABELS.results[lang], icon: <Award className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
  ];

  const moreItems: Array<{ id: StudioRoute; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: NAV_LABELS.dashboard[lang], icon: <LayoutDashboard className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
    { id: 'institutions', label: NAV_LABELS.institutions[lang], icon: <Building2 className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
    { id: 'pricing', label: NAV_LABELS.pricing[lang], icon: <CreditCard className="w-3.5 h-3.5 text-orange-600 shrink-0" /> },
    { id: 'support', label: NAV_LABELS.support[lang], icon: <HelpCircle className="w-3.5 h-3.5 text-blue-700 shrink-0" /> },
  ];

  if (isAdminUser) {
    moreItems.push({
      id: 'admin',
      label: NAV_LABELS.admin[lang],
      icon: <ShieldCheck className="w-3.5 h-3.5 text-orange-600 shrink-0" />,
    });
  }

  const isAuthoringActive = authoringItems.some((item) => item.id === route);
  const isExamsActive = examItems.some((item) => item.id === route);
  const isMoreActive = moreItems.some((item) => item.id === route);

  const toggleMenu = (key: 'guide' | 'authoring' | 'exams' | 'more') => {
    setOpenDropdown((prev) => (prev === key ? null : key));
  };

  return (
    <header
      ref={headerRef}
      className="no-print sticky top-0 z-40 bg-blue-950 text-white border-b-4 border-orange-500 shadow-md max-w-full"
    >
      <div className="max-w-7xl mx-auto px-1.5 sm:px-4 py-1.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-1 lg:gap-1.5">
        {/* 1. Left: Back to Main Site & Brand */}
        <div className="order-1 flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={exitToHost}
            className="nav-fit-text inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-blue-900 hover:bg-orange-600 text-white border border-blue-700 text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors"
            title="মূল যোগ বিয়োগ পোর্টালে ফিরে যান"
          >
            <img
              src={resolveSiteLogoUrl(officialLogoUrl)}
              alt="যোগ বিয়োগ লোগো"
              referrerPolicy="no-referrer"
              onError={(e) => {
                (e.target as HTMLImageElement).src = LOCAL_DEFAULT_LOGO;
              }}
              className="w-4 h-4 rounded-full bg-white p-0.5 object-contain shrink-0"
            />
            <ArrowLeft className="w-3 h-3 shrink-0" />
            <span>মূল সাইট</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpenDropdown(null);
              navigate('home');
            }}
            className="nav-fit-text text-[11px] sm:text-xs font-black tracking-tight text-orange-400 hover:text-orange-300 whitespace-nowrap cursor-pointer"
          >
            <span className="sm:hidden">স্টুডিও</span>
            <span className="hidden sm:inline">প্রশ্নপত্র স্টুডিও</span>
          </button>
        </div>

        {/* 2. Center on PC (Line 2 on Mobile): Strictly Single-Line & Always Inside Screen */}
        <nav
          aria-label="প্রশ্নপত্র স্টুডিও মেনু"
          className="order-3 lg:order-2 relative w-full lg:w-auto pt-1 lg:pt-0 border-t border-blue-800/80 lg:border-t-0 flex flex-nowrap items-center justify-between lg:justify-center gap-0.5 sm:gap-1 min-w-0"
        >
          {/* Direct Home */}
          <button
            type="button"
            onClick={() => {
              setOpenDropdown(null);
              navigate('home');
            }}
            className={`nav-fit-text inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
              route === 'home'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-blue-900/90 text-blue-100 hover:bg-blue-800 hover:text-white border border-blue-800'
            }`}
          >
            <Sparkles className="w-3 h-3 hidden xl:inline shrink-0" />
            <span>{NAV_LABELS.home[lang]}</span>
          </button>

          {/* Dropdown 1: প্রশ্ন তৈরি */}
          <div className="sm:relative">
            <button
              type="button"
              onClick={() => toggleMenu('authoring')}
              className={`nav-fit-text inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer border ${
                isAuthoringActive
                  ? 'bg-orange-600 text-white border-orange-400 shadow-xs'
                  : 'bg-blue-900 hover:bg-blue-800 text-orange-200 border-blue-700'
              }`}
            >
              <FileText className="w-3 h-3 hidden xl:inline shrink-0" />
              {lang === 'bn' ? (
                <>
                  <span className="sm:hidden">প্রশ্ন</span>
                  <span className="hidden sm:inline">প্রশ্ন তৈরি</span>
                </>
              ) : (
                <span>Authoring</span>
              )}
              <ChevronDown className="w-3 h-3 shrink-0 opacity-85" />
            </button>
            {openDropdown === 'authoring' && (
              <div className="absolute left-0 right-0 sm:right-auto top-full mt-1.5 w-full sm:w-56 max-w-[calc(100vw-1rem)] bg-white text-slate-800 border-2 border-blue-700 rounded-xl shadow-2xl p-1.5 z-50 space-y-1 text-xs max-h-[75vh] overflow-y-auto">
                {authoringItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpenDropdown(null);
                      navigate(item.id);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                      route === item.id
                        ? 'bg-orange-600 text-white'
                        : 'text-blue-950 hover:bg-blue-50'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Dropdown 2: পরীক্ষা ও ফলাফল */}
          <div className="sm:relative">
            <button
              type="button"
              onClick={() => toggleMenu('exams')}
              className={`nav-fit-text inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer border ${
                isExamsActive
                  ? 'bg-orange-600 text-white border-orange-400 shadow-xs'
                  : 'bg-blue-900 hover:bg-blue-800 text-blue-100 border-blue-700'
              }`}
            >
              <Award className="w-3 h-3 hidden xl:inline text-orange-300 shrink-0" />
              {lang === 'bn' ? (
                <>
                  <span className="xl:hidden">পরীক্ষা</span>
                  <span className="hidden xl:inline">পরীক্ষা ও ফলাফল</span>
                </>
              ) : (
                <span>Exams</span>
              )}
              <ChevronDown className="w-3 h-3 shrink-0 opacity-85" />
            </button>
            {openDropdown === 'exams' && (
              <div className="absolute left-0 right-0 sm:right-auto top-full mt-1.5 w-full sm:w-56 max-w-[calc(100vw-1rem)] bg-white text-slate-800 border-2 border-blue-700 rounded-xl shadow-2xl p-1.5 z-50 space-y-1 text-xs max-h-[75vh] overflow-y-auto">
                {examItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpenDropdown(null);
                      navigate(item.id);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                      route === item.id
                        ? 'bg-orange-600 text-white'
                        : 'text-blue-950 hover:bg-blue-50'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
                {onOpenNewItemsPopup && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDropdown(null);
                      onOpenNewItemsPopup();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg font-black bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 flex items-center gap-2 cursor-pointer mt-1"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                    <span>নতুন প্রশ্ন (পপআপ)</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Dropdown 3: ড্যাশবোর্ড, ভর্তি গাইড ও অন্যান্য (আরও) */}
          <div className="sm:relative">
            <button
              type="button"
              onClick={() => toggleMenu('more')}
              className={`nav-fit-text inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer border ${
                isMoreActive
                  ? 'bg-orange-600 text-white border-orange-400 shadow-xs'
                  : 'bg-blue-900 hover:bg-blue-800 text-blue-100 border-blue-700'
              }`}
            >
              <LayoutDashboard className="w-3 h-3 hidden xl:inline text-orange-300 shrink-0" />
              <span>{lang === 'bn' ? 'আরও' : 'More'}</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-85" />
            </button>
            {openDropdown === 'more' && (
              <div className="absolute left-0 right-0 sm:left-auto sm:right-0 lg:left-0 lg:right-auto top-full mt-1.5 w-full sm:w-60 max-w-[calc(100vw-1rem)] bg-white text-slate-800 border-2 border-blue-700 rounded-xl shadow-2xl p-1.5 z-50 space-y-1 text-xs max-h-[75vh] overflow-y-auto">
                {moreItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpenDropdown(null);
                      navigate(item.id);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                      route === item.id
                        ? 'bg-orange-600 text-white'
                        : 'text-blue-950 hover:bg-blue-50'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
                {onNavigateHostPage && (
                  <div className="pt-1 mt-1 border-t border-slate-100 space-y-1">
                    <div className="px-2.5 pt-1 text-[10px] font-black text-blue-800 uppercase tracking-wide">
                      ভর্তি গাইড
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenDropdown(null);
                        onNavigateHostPage('govt-admission');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 font-bold text-blue-950 flex items-center gap-2 cursor-pointer"
                    >
                      <School className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                      <span>সরকারি ভর্তি গাইড</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenDropdown(null);
                        onNavigateHostPage('zila-vm-corner');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-blue-50 font-bold text-blue-950 flex items-center gap-2 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                      <span>জিলা-ভিএম কর্ণার</span>
                    </button>
                  </div>
                )}
                <div className="pt-1 mt-1 border-t border-slate-100 space-y-1">
                  <a
                    href="tel:01772055131"
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-950 font-bold"
                  >
                    <span>হটলাইন:</span>
                    <span className="font-mono text-orange-600">০১৭৭২ ০৫৫ ১৩১</span>
                  </a>
                  <a
                    href="tel:01712438105"
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-orange-50 text-blue-950 font-bold"
                  >
                    <span>ফোন ও বিকাশ:</span>
                    <span className="font-mono text-orange-700">০১৭১২ ৪৩৮ ১০৫</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Direct Highlighted TutorConnect Button on Question Studio Single-Line Bar */}
          {onNavigateHostPage && (
            <button
              type="button"
              onClick={() => {
                setOpenDropdown(null);
                onNavigateHostPage('tutorconnect');
              }}
              className="nav-fit-text inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-gradient-to-r from-blue-800 to-blue-700 hover:from-blue-900 hover:to-blue-800 border border-blue-400 text-[10px] sm:text-[11px] font-extrabold text-white whitespace-nowrap shadow-xs cursor-pointer"
              title="টিউটর কানেক্ট পোর্টালে যান"
            >
              <GraduationCap className="w-3 h-3 hidden sm:inline text-orange-300 shrink-0" />
              <span>টিউটর কানেক্ট</span>
            </button>
          )}
        </nav>

        {/* 3. Right: Compact Actions (Stays on Line 1 with Brand on both Mobile & PC) */}
        <div className="order-2 lg:order-3 flex items-center gap-1 shrink-0">
          {onNavigateHostPage && (
            <button
              type="button"
              onClick={() => {
                setOpenDropdown(null);
                onNavigateHostPage('urgent-notices');
              }}
              className="nav-fit-text px-1.5 sm:px-2 py-1 rounded-full font-black text-[10px] sm:text-[11px] flex items-center gap-1 cursor-pointer transition-all bg-orange-600 hover:bg-orange-500 text-white ring-1 ring-orange-300 whitespace-nowrap"
              title="জরুরি নোটিশ"
            >
              <Megaphone className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline lg:hidden xl:inline">জরুরি</span>
              {urgentNoticesCount > 0 && (
                <span className="px-1 rounded-full bg-blue-950 text-orange-300 text-[9px] sm:text-[10px] font-mono">
                  {urgentNoticesCount}
                </span>
              )}
            </button>
          )}

          {onOpenInbox && (
            <button
              type="button"
              onClick={() => {
                setOpenDropdown(null);
                onOpenInbox();
              }}
              className="nav-fit-text inline-flex items-center gap-1 p-1 sm:px-2 sm:py-1 rounded-lg bg-blue-900 hover:bg-blue-800 border border-blue-700 text-[11px] font-bold text-white whitespace-nowrap cursor-pointer"
              title="অভ্যন্তরীণ ইনবক্স ও বার্তা"
            >
              <MessageSquare className="w-3 h-3 text-orange-400" />
              <span className="hidden xl:inline">ইনবক্স</span>
              {unreadMessagesCount > 0 && (
                <span className="px-1 rounded-full bg-orange-600 text-white text-[9px] sm:text-[10px] font-mono">
                  {unreadMessagesCount}
                </span>
              )}
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setOpenDropdown(null);
                  navigate('dashboard');
                }}
                title="স্টুডিও নোটিফিকেশন"
                className="nav-fit-text inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-blue-900 border border-blue-700 text-[10px] sm:text-[11px] font-bold text-blue-100 hover:bg-blue-800 whitespace-nowrap cursor-pointer"
              >
                <Bell className="w-3 h-3 text-orange-400" />
                <span className="font-mono-num">{unreadCount}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenDropdown(null);
                  navigate('dashboard');
                }}
                className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-900 border border-blue-700 text-[11px] font-semibold text-white hover:bg-blue-800 max-w-[115px] cursor-pointer"
              >
                <UserIcon className="w-3 h-3 text-orange-400 shrink-0" />
                <span className="truncate">{user.fullName}</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-orange-600 text-white font-bold">
                  {user.tier === 'premium' ? 'PRO' : 'FREE'}
                </span>
              </button>
              <button
                type="button"
                onClick={logout}
                title="লগআউট"
                className="p-1 sm:p-1.5 rounded-lg bg-blue-900 border border-blue-700 text-blue-200 hover:bg-orange-600 hover:text-white hover:border-orange-500 cursor-pointer transition-colors"
              >
                <LogOut className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOpenDropdown(null);
                requestHostLogin();
              }}
              className="nav-fit-text inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer"
            >
              <LogIn className="w-3 h-3" />
              <span className="hidden xl:inline">লগইন করুন</span>
              <span className="xl:hidden">লগইন</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setOpenDropdown(null);
              onOpenFullMenu();
            }}
            aria-label="স্টুডিও মেনু"
            title="স্টুডিও মেনু"
            className="p-1.5 rounded-lg border border-blue-700 bg-blue-900 text-white hover:bg-orange-600 cursor-pointer"
          >
            <Menu className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};

export const MobileMenuDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  onNavigateHostPage?: (page: string) => void;
}> = ({ open, onClose, onNavigateHostPage }) => {
  const { lang, user, route, navigate, logout, requestHostLogin, exitToHost } = useStudio();
  if (!open) return null;

  const isAdminUser = Boolean(user && (user.role === 'super_admin' || user.role === 'admin'));

  const items: Array<{ id: StudioRoute; label: string }> = [
    { id: 'home', label: NAV_LABELS.home[lang] },
    { id: 'dashboard', label: NAV_LABELS.dashboard[lang] },
    { id: 'generator', label: NAV_LABELS.generator[lang] },
    { id: 'editor', label: NAV_LABELS.editor[lang] },
    { id: 'question-bank', label: NAV_LABELS.questionBank[lang] },
    { id: 'syllabus', label: NAV_LABELS.syllabus[lang] },
    { id: 'published-papers', label: NAV_LABELS.publishedPapers[lang] },
    { id: 'online-exams', label: NAV_LABELS.onlineExams[lang] },
    { id: 'offline-exams', label: NAV_LABELS.offlineExams[lang] },
    { id: 'results', label: NAV_LABELS.results[lang] },
    { id: 'institutions', label: NAV_LABELS.institutions[lang] },
    { id: 'pricing', label: NAV_LABELS.pricing[lang] },
    { id: 'support', label: NAV_LABELS.support[lang] },
  ];

  if (isAdminUser) {
    items.push({ id: 'admin', label: NAV_LABELS.admin[lang] });
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-blue-950/35 flex items-start justify-end pt-20 pr-2 sm:pr-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-60 max-w-[calc(100vw-1rem)] bg-white border-2 border-orange-500 rounded-xl shadow-2xl p-2 flex flex-col max-h-[75vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-blue-100">
          <BrandLogo compact />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-blue-800 hover:bg-orange-50 hover:text-orange-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-1.5 space-y-0.5">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                navigate(item.id);
                onClose();
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                route === item.id
                  ? 'bg-orange-600 text-white'
                  : 'text-blue-950 hover:bg-blue-50 hover:text-blue-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {onNavigateHostPage && (
          <div className="pt-2 mt-2 border-t border-blue-100 space-y-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateHostPage('tutorconnect');
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-xs font-bold bg-blue-900 hover:bg-blue-950 text-white flex items-center gap-1.5 cursor-pointer"
            >
              <GraduationCap className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span>টিউটর কানেক্ট</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateHostPage('govt-admission');
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-xs font-semibold text-blue-950 hover:bg-blue-50 cursor-pointer"
            >
              সরকারি ভর্তি গাইড
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateHostPage('zila-vm-corner');
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-xs font-semibold text-blue-950 hover:bg-blue-50 cursor-pointer"
            >
              জিলা-ভিএম কর্ণার
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                exitToHost();
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              মূল সাইটে ফিরুন
            </button>
          </div>
        )}

        <div className="pt-2 mt-2 border-t border-blue-100">
          {user ? (
            <button
              type="button"
              onClick={() => {
                logout();
                onClose();
              }}
              className="w-full py-1.5 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer"
            >
              লগআউট
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                requestHostLogin();
                onClose();
              }}
              className="w-full py-1.5 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
            >
              লগইন করুন
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
