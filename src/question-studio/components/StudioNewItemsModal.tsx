import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  FileText,
  Play,
  Printer,
  Sparkles,
  BookOpen,
  Clock,
  Award,
  Eye,
  CheckCircle2,
  ArrowRight,
  Users,
  MapPin,
} from 'lucide-react';
import { DraggableModalBox } from '../../components/common/DraggableModalFrame';
import { StudioRoute, useOptionalStudio } from '../context/StudioContext';
import { apiRequest } from '../services/apiClient';
import { QuestionPaper as StudioPaper } from '../shared/types';
import { formatBDT, formatDuration, formatNumberByLang } from '../shared/i18n';
import { smartExamService } from '../../services/smartExamService';
import { db } from '../../services/db';
import { QuestionPaper, Student } from '../../types';
import { getPersonAvatarDataUri, resolvePersonAvatarUrl } from '../../utils/mediaAssets';

export interface MarketplaceExamSummary {
  id: string;
  title: string;
  institutionName: string;
  ownerName?: string;
  className: string;
  subject: string;
  totalMarks: number;
  durationHours: number;
  durationMinutes: number;
  examDate?: string;
  participantsCount: number;
  publishConfig: {
    target: 'online' | 'offline' | 'both';
    accessType: 'free' | 'paid';
    feeAmount: number;
    requiresCode?: boolean;
  };
}

export interface StudioPopupFocusItem {
  kind: 'paper' | 'exam' | 'portal' | 'member';
  id: string;
}

interface StudioNewItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'papers' | 'exams' | 'offline' | 'members';
  focusedItem?: StudioPopupFocusItem | null;
  onNavigateStudioRoute?: (route: StudioRoute, paperId?: string) => void;
  onOpenAdmission?: () => void;
}

export const StudioNewItemsModal: React.FC<StudioNewItemsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'papers',
  focusedItem,
  onNavigateStudioRoute,
  onOpenAdmission,
}) => {
  const studio = useOptionalStudio();
  const lang = studio?.lang ?? 'bn';
  const user = studio?.user ?? null;
  const navigate = (nextRoute: StudioRoute, paperId?: string) => {
    if (studio?.navigate) {
      studio.navigate(nextRoute, paperId);
    } else if (onNavigateStudioRoute) {
      onNavigateStudioRoute(nextRoute, paperId);
    }
  };
  const [activeTab, setActiveTab] = useState<'papers' | 'exams' | 'offline' | 'members'>(initialTab);
  const [studioPapers, setStudioPapers] = useState<StudioPaper[]>([]);
  const [marketExams, setMarketExams] = useState<MarketplaceExamSummary[]>([]);
  const [portalPapers, setPortalPapers] = useState<QuestionPaper[]>([]);
  const [recentMembers, setRecentMembers] = useState<Student[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (focusedItem) {
      setExpandedId(focusedItem.id);
      if (focusedItem.kind === 'exam') setActiveTab('exams');
      else if (focusedItem.kind === 'portal') setActiveTab('offline');
      else if (focusedItem.kind === 'member') setActiveTab('members');
      else setActiveTab('papers');
    }
  }, [focusedItem]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    try {
      setRecentMembers(db.getRecentRegistrations(12));
    } catch {
      setRecentMembers([]);
    }
    Promise.all([
      apiRequest<{ examinations: MarketplaceExamSummary[] }>('/examinations/marketplace').catch(
        () => ({ examinations: [] })
      ),
      user
        ? apiRequest<{ papers: StudioPaper[] }>('/papers').catch(() => ({ papers: [] }))
        : Promise.resolve({ papers: [] as StudioPaper[] }),
    ]).then(([marketRes, papersRes]) => {
      if (!active) return;
      setMarketExams(marketRes.examinations || []);
      setStudioPapers(papersRes.papers || []);
      try {
        setPortalPapers(smartExamService.getQuestionPapers({ status: 'Published' }));
      } catch {
        setPortalPapers([]);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isOpen, user]);

  const offlinePortalPapers = useMemo(
    () => portalPapers.filter((p) => p.examType !== 'Online'),
    [portalPapers]
  );

  const onlinePortalPapers = useMemo(
    () => portalPapers.filter((p) => p.examType !== 'Offline'),
    [portalPapers]
  );

  if (!isOpen) return null;

  const openStudioPaperInEditor = (paper: StudioPaper) => {
    onClose();
    navigate('editor', paper.id);
  };

  return (
    <DraggableModalBox
      onBackdropClick={onClose}
      backdropClassName="no-print fixed inset-0 z-[75] flex items-center justify-center p-2.5 sm:p-4 bg-blue-950/80 backdrop-blur-xs overflow-y-auto"
      className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border-2 border-blue-700 overflow-hidden flex flex-col max-h-[90vh]"
      dragLabel={
        lang === 'bn'
          ? 'পপআপটি ধরে যেকোনো দিকে সরান • নতুন প্রশ্ন ও পরীক্ষা'
          : 'Drag popup anywhere • New Questions & Exams'
      }
      storageKey="JOG_BIYOG_STUDIO_MODAL_POS"
    >
      {/* Solid Blue Header */}
      <div className="bg-blue-800 text-white px-5 py-4 flex items-center justify-between gap-3 border-b-4 border-orange-500 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0 border border-orange-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black leading-tight truncate">
              {lang === 'bn'
                ? 'নতুন প্রশ্নপত্র, অনলাইন ও অফলাইন পরীক্ষা কেন্দ্র'
                : 'New Question Papers, Online & Offline Exams'}
            </h3>
            <p className="text-xs text-blue-100 truncate">
              {lang === 'bn'
                ? 'স্টুডিও এবং মূল পোর্টালের সর্বশেষ প্রশ্ন ও পরীক্ষার লাইভ পপআপ'
                : 'Live popup showcase for Studio & Portal questions and examinations'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl bg-blue-700 hover:bg-orange-600 text-white transition-colors cursor-pointer shrink-0"
          aria-label="বন্ধ করুন"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Category Tabs */}
      <div className="bg-blue-50 border-b border-blue-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('papers')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'papers'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-white text-blue-800 border border-blue-200 hover:bg-blue-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>নতুন প্রশ্নপত্র ({studioPapers.length + portalPapers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('exams')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'exams'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'bg-white text-orange-700 border border-orange-200 hover:bg-orange-50'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>অনলাইন পরীক্ষা ({marketExams.length + onlinePortalPapers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('offline')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'offline'
                ? 'bg-blue-900 text-white shadow-xs'
                : 'bg-white text-blue-900 border border-blue-200 hover:bg-blue-100'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>অফলাইন ও মডেল টেস্ট ({offlinePortalPapers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'members'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-white text-blue-800 border border-blue-200 hover:bg-blue-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>নতুন মেম্বার ({recentMembers.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            navigate('generator');
          }}
          className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>নতুন AI প্রশ্ন তৈরি করুন</span>
        </button>
      </div>

      {/* Scrollable Popup Content */}
      <div className="p-5 overflow-y-auto space-y-4 flex-1 bg-slate-50">
        {loading && (
          <div className="p-6 text-center text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-2xl">
            নতুন প্রশ্ন ও পরীক্ষার তথ্য লোড হচ্ছে...
          </div>
        )}

        {/* TAB 1: NEW QUESTION PAPERS */}
        {activeTab === 'papers' && (
          <div className="space-y-3">
            {studioPapers.map((p) => {
              const isExpanded = expandedId === p.id;
              return (
                <div
                  key={p.id}
                  className={`bg-white rounded-2xl border-2 p-4 space-y-3 transition-all ${
                    isExpanded ? 'border-orange-500 shadow-md' : 'border-blue-200 hover:border-blue-500'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-blue-700 text-white text-[11px] font-bold">
                          স্টুডিও প্রশ্নপত্র
                        </span>
                        <span className="px-2.5 py-0.5 rounded-lg bg-orange-100 text-orange-800 border border-orange-200 text-[11px] font-bold">
                          {p.metadata.className} • {p.metadata.subject}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-blue-700">
                          {formatNumberByLang(p.metadata.totalMarks, lang)} নম্বর •{' '}
                          {formatDuration(p.metadata.durationHours, p.metadata.durationMinutes, lang)}
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-black text-blue-950">
                        {p.metadata.title}
                      </h4>
                      <p className="text-xs text-slate-600">
                        {p.metadata.institutionName} • প্রশ্ন সংখ্যা: {p.questions.length}টি
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : p.id)}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isExpanded ? 'প্রিভিউ বন্ধ' : 'প্রশ্ন দেখুন'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openStudioPaperInEditor(p)}
                        className="px-3.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>A4 এডিটর / প্রিন্ট</span>
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-blue-100 space-y-2 bg-blue-50/50 rounded-xl p-3">
                      <div className="text-xs font-bold text-blue-900">
                        নমুনা প্রশ্ন প্রিভিউ (প্রথম {Math.min(5, p.questions.length)}টি):
                      </div>
                      {p.questions.slice(0, 5).map((q, idx) => (
                        <div
                          key={q.id || idx}
                          className="p-2.5 bg-white rounded-xl border border-blue-100 text-xs text-slate-800"
                        >
                          <div className="font-bold text-blue-950">
                            {q.numberLabel || `${idx + 1}.`} {q.text}{' '}
                            <span className="text-orange-600 font-mono">[{q.marks}]</span>
                          </div>
                          {q.options && q.options.length > 0 && (
                            <div className="grid sm:grid-cols-2 gap-1 mt-1.5 text-[11px] text-slate-600">
                              {q.options.map((opt, oi) => (
                                <span key={oi} className="px-2 py-0.5 bg-slate-50 rounded border border-slate-200">
                                  {opt}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {portalPapers.map((qp) => {
              const isExpanded = expandedId === qp.id;
              const qs = qp.sets?.A?.questions || [];
              return (
                <div
                  key={qp.id}
                  className={`bg-white rounded-2xl border-2 p-4 space-y-3 transition-all ${
                    isExpanded ? 'border-orange-500 shadow-md' : 'border-blue-200 hover:border-blue-500'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-orange-600 text-white text-[11px] font-bold">
                          পোর্টাল মডেল টেস্ট
                        </span>
                        <span className="px-2.5 py-0.5 rounded-lg bg-blue-100 text-blue-900 text-[11px] font-bold">
                          {qp.classGrade} • {qp.subject}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-orange-700">
                          পূর্ণমান {qp.totalMarks} • {qp.durationMinutes} মি.
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-black text-blue-950">
                        {qp.title}
                      </h4>
                      {qp.instruction && (
                        <p className="text-xs text-slate-600 line-clamp-2">{qp.instruction}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : qp.id)}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isExpanded ? 'বন্ধ করুন' : 'প্রশ্ন দেখুন'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate('online-exams');
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>অনলাইন পরীক্ষা</span>
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-blue-100 space-y-2 bg-orange-50/40 rounded-xl p-3">
                      {qp.verbatimRawText ? (
                        <>
                          <div className="text-xs font-bold text-orange-800">
                            হুবহু পূর্ণাঙ্গ প্রশ্নপত্র প্রিভিউ:
                          </div>
                          <pre className="p-3 bg-white rounded-xl border border-orange-200 text-xs text-slate-800 font-sans whitespace-pre-wrap max-h-72 overflow-y-auto leading-relaxed">
                            {qp.verbatimRawText}
                          </pre>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-bold text-orange-800">
                            নমুনা প্রশ্ন প্রিভিউ ({qs.length}টি প্রশ্নের মধ্যে প্রথম ৫টি):
                          </div>
                          {qs.slice(0, 5).map((q, idx) => (
                            <div
                              key={q.id || idx}
                              className="p-2.5 bg-white rounded-xl border border-orange-200 text-xs text-slate-800"
                            >
                              <div className="font-bold text-blue-950 whitespace-pre-line">
                                {idx + 1}. {q.questionText}{' '}
                                <span className="text-orange-600 font-mono">[{q.marks}]</span>
                              </div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: PUBLISHED ONLINE EXAMS */}
        {activeTab === 'exams' && (
          <div className="grid sm:grid-cols-2 gap-3.5">
            {marketExams.map((ex) => (
              <div
                key={ex.id}
                className={`bg-white rounded-2xl border-2 p-4 flex flex-col justify-between gap-3 ${
                  expandedId === ex.id ? 'border-orange-500 ring-2 ring-orange-200' : 'border-blue-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-blue-700 text-white text-[11px] font-bold">
                      {ex.className} • {ex.subject}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-orange-600 text-white text-[11px] font-black font-mono">
                      {ex.publishConfig?.accessType === 'free'
                        ? 'ফ্রি'
                        : formatBDT(ex.publishConfig?.feeAmount || 0, lang)}
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-blue-950 leading-snug">{ex.title}</h4>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-blue-700" />
                      {formatDuration(ex.durationHours, ex.durationMinutes, lang)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Award className="w-3.5 h-3.5 text-orange-600" />
                      {formatNumberByLang(ex.totalMarks, lang)} নম্বর
                    </span>
                    <span className="inline-flex items-center gap-1 text-blue-700 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {ex.institutionName}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('online-exams', ex.id);
                  }}
                  className="w-full py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>অনলাইন পরীক্ষায় অংশগ্রহণ করুন</span>
                </button>
              </div>
            ))}

            {onlinePortalPapers.map((qp) => (
              <div
                key={qp.id}
                className="bg-white rounded-2xl border-2 border-orange-200 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-orange-600 text-white text-[11px] font-bold">
                      {qp.classGrade} • {qp.subject}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold">
                      স্মার্ট অটো-পরীক্ষা
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-blue-950">{qp.title}</h4>
                  <div className="flex items-center gap-3 text-xs text-slate-600 font-mono">
                    <span>{qp.durationMinutes} মিনিট</span>
                    <span>•</span>
                    <span>পূর্ণমান {qp.totalMarks}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('online-exams');
                  }}
                  className="w-full py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>অনলাইন পরীক্ষা কেন্দ্র খুলুন</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: OFFLINE QUESTION PAPERS */}
        {activeTab === 'offline' && (
          <div className="grid sm:grid-cols-2 gap-3.5">
            {offlinePortalPapers.map((qp) => (
              <div
                key={qp.id}
                className={`bg-white rounded-2xl border-2 p-4 flex flex-col justify-between gap-3 ${
                  expandedId === qp.id ? 'border-orange-500 ring-2 ring-orange-200' : 'border-blue-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-blue-900 text-white text-[11px] font-bold">
                      অফলাইন প্রিন্ট প্রশ্ন
                    </span>
                    <span className="text-xs font-mono font-bold text-orange-700">
                      {qp.totalMarks} নম্বর
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-blue-950">{qp.title}</h4>
                  <p className="text-xs text-slate-600">
                    {qp.classGrade} • {qp.subject} • সময় {qp.durationMinutes} মিনিট
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('offline-exams');
                  }}
                  className="w-full py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>অফলাইন প্রশ্ন ও প্রিন্ট দেখুন</span>
                </button>
              </div>
            ))}

            {offlinePortalPapers.length === 0 && (
              <div className="sm:col-span-2 p-8 text-center bg-white rounded-2xl border border-blue-200 space-y-2">
                <BookOpen className="w-8 h-8 text-blue-700 mx-auto" />
                <p className="text-sm font-bold text-blue-950">অফলাইন পরীক্ষা পেজে সকল প্রশ্নপত্র দেখুন</p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('offline-exams');
                  }}
                  className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold cursor-pointer"
                >
                  অফলাইন পরীক্ষা পেজে যান
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: RECENT MEMBERS / REGISTERED STUDENTS */}
        {activeTab === 'members' && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3.5">
              {recentMembers.map((student, idx) => {
                const displayAddress =
                  student.address && !student.address.includes('ঢাকা')
                    ? student.address
                    : 'জলেশ্বরীতলা, বগুড়া';
                const isFocused = expandedId === student.id;
                return (
                  <div
                    key={student.id}
                    className={`bg-white rounded-2xl border-2 p-4 flex items-center gap-3 transition-all ${
                      isFocused ? 'border-orange-500 ring-2 ring-orange-200 shadow-md' : 'border-blue-200'
                    }`}
                  >
                    <img
                      src={resolvePersonAvatarUrl(
                        student.photoUrl,
                        student.bnName || student.name,
                        'student',
                        idx
                      )}
                      alt={student.bnName || student.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover ring-2 ring-blue-700 shrink-0"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = getPersonAvatarDataUri(
                          student.bnName || student.name,
                          'student',
                          idx
                        );
                      }}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-orange-600 text-white text-[10px] font-bold">
                          নতুন মেম্বার
                        </span>
                        <span className="text-[11px] font-bold text-blue-700">
                          {student.classGrade}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-blue-950 truncate">
                        {student.bnName || student.name}
                      </h4>
                      <div className="flex items-center gap-1 text-xs text-slate-600 truncate">
                        <MapPin className="w-3 h-3 text-orange-600 shrink-0" />
                        <span className="truncate">{displayAddress}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {onOpenAdmission && (
              <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold text-blue-950">
                  ৩য়–১০ম শ্রেণি ও স্পেশাল ব্যাচে নতুন শিক্ষার্থী ভর্তি ও মেম্বারশিপ আবেদন করুন।
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdmission();
                  }}
                  className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black cursor-pointer"
                >
                  ভর্তি / মেম্বার রেজিস্ট্রেশন
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </DraggableModalBox>
  );
};
