import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BarChart2,
  Bold,
  Copy,
  Download,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Italic,
  Plus,
  Printer,
  Redo2,
  Save,
  Sigma,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { A4PaperRenderer } from '../../components/A4PaperRenderer';
import { DraggableModalBox } from '../../../components/common/DraggableModalFrame';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, buildExportDownloadUrl } from '../../services/apiClient';
import { QUESTION_TYPE_LABELS, TEMPLATE_STYLE_LABELS } from '../../shared/i18n';
import { isFreeAccessPromoActive } from '../../../utils/freeAccessPromo';
import {
  PaperPublishConfig,
  PaperStatus,
  QuestionBlock,
  QuestionPaper,
  QuestionType,
  TemplateStyle,
  WatermarkPosition,
} from '../../shared/types';
import { ClassGrade } from '../../../types';
import { normalizeSubjectAlias, smartExamService } from '../../../services/smartExamService';
import {
  MAIN_SITE_CLASSES,
  mapQsClassToMainSiteGrade,
  mapQsExamTypeToMainSiteCategory,
} from '../../../services/questionStudioBridge';

export const EditorPage: React.FC = () => {
  const { lang, user, activePaperId, setActivePaperId, navigate, notify, requestHostLogin } = useStudio();
  const [papersList, setPapersList] = useState<QuestionPaper[]>([]);
  const [paper, setPaper] = useState<QuestionPaper | null>(null);
  const [history, setHistory] = useState<QuestionPaper[]>([]);
  const [future, setFuture] = useState<QuestionPaper[]>([]);
  const [activeSetId, setActiveSetId] = useState<string>('set_a');
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(false);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'questions' | 'design' | 'versions'>('questions');

  // Publish modal state
  const [pubStatus, setPubStatus] = useState<PaperStatus>('published');
  const [pubConfig, setPubConfig] = useState<PaperPublishConfig>({
    target: 'both',
    visibility: 'public',
    accessType: 'free',
    feeAmount: 0,
    allowedAttempts: 1,
    showAnswerKey: false,
    allowedSetIds: [],
    categoryTags: [],
  });
  const [syncToMainSite, setSyncToMainSite] = useState(true);
  const [mainSiteClassGrade, setMainSiteClassGrade] = useState<ClassGrade>('Class Six');
  const [mainSiteSubject, setMainSiteSubject] = useState<string>('গণিত');
  const [mainSiteIsDemo, setMainSiteIsDemo] = useState(false);

  // Load user's papers list
  useEffect(() => {
    if (!user) return;
    apiRequest<{ papers: QuestionPaper[] }>('/papers')
      .then((res) => {
        const list = res.papers || [];
        setPapersList(list);
        if (!activePaperId && list.length > 0) {
          setActivePaperId(list[0].id);
        }
      })
      .catch(() => undefined);
  }, [user, activePaperId, setActivePaperId]);

  // Load active paper
  useEffect(() => {
    if (!activePaperId) return;
    apiRequest<{ paper: QuestionPaper }>(`/papers/${activePaperId}`)
      .then((res) => {
        setPaper(res.paper);
        setActiveSetId(res.paper.sets[0]?.id || 'set_a');
        setPubConfig(res.paper.publishConfig);
        setPubStatus(res.paper.status === 'archived' || res.paper.status === 'private' ? res.paper.status : 'published');
        const persistedSync = res.paper.publishConfig?.mainSiteSync;
        const mappedGrade =
          mapQsClassToMainSiteGrade(persistedSync?.classGrade) ||
          mapQsClassToMainSiteGrade(res.paper.metadata.className) ||
          'Class Six';
        const mappedSubject = normalizeSubjectAlias(
          persistedSync?.subject || res.paper.metadata.subject || 'গণিত',
          mappedGrade
        );
        setMainSiteClassGrade(mappedGrade);
        setMainSiteSubject(mappedSubject);
        setMainSiteIsDemo(Boolean(persistedSync?.isDemo));
        setSyncToMainSite(persistedSync ? persistedSync.enabled : true);
        setHistory([]);
        setFuture([]);
        setHasUnsaved(false);
      })
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Failed to load paper'));
  }, [activePaperId, notify]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsaved) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsaved]);

  const commitChange = useCallback(
    (updater: (prev: QuestionPaper) => QuestionPaper) => {
      setPaper((prev) => {
        if (!prev) return prev;
        setHistory((h) => [...h.slice(-19), prev]);
        setFuture([]);
        setHasUnsaved(true);
        return updater(prev);
      });
    },
    []
  );

  const handleUndo = () => {
    if (history.length === 0 || !paper) return;
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [paper, ...f]);
    setPaper(previous);
    setHasUnsaved(true);
  };

  const handleRedo = () => {
    if (future.length === 0 || !paper) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, paper]);
    setPaper(next);
    setHasUnsaved(true);
  };

  const handleSave = useCallback(
    async (silent = false) => {
      if (!paper) return;
      setSaving(true);
      try {
        const res = await apiRequest<{ paper: QuestionPaper }>(`/papers/${paper.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            metadata: paper.metadata,
            questions: paper.questions,
            design: paper.design,
            publishConfig: paper.publishConfig,
            versionNote: silent ? 'অটো-সেভ' : 'ম্যানুয়াল সেভ',
          }),
        });
        setPaper(res.paper);
        setHasUnsaved(false);
        if (res.paper.status === 'published' || res.paper.publishConfig?.mainSiteSync?.enabled) {
          smartExamService.upsertFromQuestionStudio(res.paper);
        }
        if (!silent) {
          notify(
            'success',
            res.paper.publishConfig?.mainSiteSync?.enabled
              ? 'প্রশ্নপত্র সংরক্ষিত ও মূল সাইটে আপডেট হয়েছে।'
              : lang === 'bn'
                ? 'প্রশ্নপত্র সংরক্ষিত হয়েছে।'
                : 'Paper saved.'
          );
        }
      } catch (err) {
        if (!silent) {
          notify('error', err instanceof Error ? err.message : 'Save failed');
        }
      } finally {
        setSaving(false);
      }
    },
    [paper, lang, notify]
  );

  // Auto-save every 15 seconds if unsaved
  useEffect(() => {
    if (!hasUnsaved || !paper) return;
    const timer = setTimeout(() => {
      handleSave(true);
    }, 15000);
    return () => clearTimeout(timer);
  }, [hasUnsaved, paper, handleSave]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-8">
          <h2 className="text-lg font-bold text-blue-950">
            {lang === 'bn' ? 'প্রশ্নপত্র এডিটর ব্যবহার করতে লগইন করুন' : 'Sign in to use the A4 Editor'}
          </h2>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="mt-4 px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'লগইন করুন' : 'Login'}
          </button>
        </div>
      </div>
    );
  }

  if (!paper) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-8 space-y-3">
          <h2 className="text-lg font-bold text-blue-950">
            {lang === 'bn' ? 'কোনো প্রশ্নপত্র নির্বাচিত নেই' : 'No Question Paper Selected'}
          </h2>
          <p className="text-sm text-slate-600">
            {lang === 'bn'
              ? 'প্রশ্নপত্র জেনারেটর থেকে নতুন প্রশ্নপত্র তৈরি করুন অথবা ড্যাশবোর্ড থেকে একটি খুলুন।'
              : 'Generate a new paper or open one from your dashboard.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('generator')}
            className="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'প্রশ্নপত্র তৈরি করুন' : 'Go to Generator'}
          </button>
        </div>
      </div>
    );
  }

  const setQuestions = paper.questions.filter((q) => q.setId === activeSetId);

  const updateQuestion = (qId: string, patch: Partial<QuestionBlock>) => {
    commitChange((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q)),
    }));
  };

  const makeDefaultSubQuestions = (total = 10): NonNullable<QuestionBlock['subQuestions']> => {
    const isEn = paper?.metadata.language === 'en';
    const labels = isEn ? ['a', 'b', 'c', 'd'] : ['ক', 'খ', 'গ', 'ঘ'];
    const split =
      total === 5
        ? [1, 1, 1, 2]
        : total === 8
          ? [1, 2, 2, 3]
          : [1, 2, 3, 4];
    const prompts = isEn
      ? [
          'Knowledge-based question...',
          'Comprehension question...',
          'Application question based on the stem...',
          'Higher-order analytical question based on the stem...',
        ]
      : [
          'জ্ঞানমূলক প্রশ্ন (১ নম্বর)...',
          'অনুধাবনমূলক প্রশ্ন (২ নম্বর)...',
          'উদ্দীপকের আলোকে প্রয়োগমূলক প্রশ্ন (৩ নম্বর)...',
          'উদ্দীপকের আলোকে উচ্চতর দক্ষতামূলক প্রশ্ন (৪ নম্বর)...',
        ];
    return labels.map((label, idx) => ({
      id: `sq_${Date.now()}_${idx}`,
      label,
      text: prompts[idx],
      marks: split[idx] ?? 1,
    }));
  };

  const addNewQuestion = (type: QuestionType = 'short_question') => {
    const isCq = type === 'creative_cq';
    const isGeometry = type === 'geometry';
    const isBroad = type === 'broad_question';
    const isDescriptive = type === 'descriptive';
    const isOneMark =
      type === 'mcq' || type === 'true_false' || type === 'fill_in_blanks' || type === 'very_short';

    const newQ: QuestionBlock = {
      id: `q_${Date.now()}`,
      setId: activeSetId,
      type,
      numberLabel: String(setQuestions.length + 1),
      text: isCq
        ? lang === 'bn'
          ? 'উদ্দীপক: এখানে মূল অনুচ্ছেদ, ঘটনা বা গাণিতিক প্রেক্ষাপট লিখুন...'
          : 'Stimulus: Write the creative stem scenario here...'
        : isGeometry
          ? lang === 'bn'
            ? 'জ্যামিতি (উপপাদ্য / সম্পাদ্য): প্রদত্ত শর্তানুযায়ী চিত্র অঙ্কন ও প্রমাণ লেখ...'
            : 'Geometry (Theorem / Construction): Draw the figure and prove...'
          : isBroad
            ? lang === 'bn'
              ? 'বড় প্রশ্ন: বিস্তারিত বিশ্লেষণ বা পূর্ণাঙ্গ প্রমাণ লিখুন...'
              : 'Broad Question: Write detailed analysis or full proof...'
            : isDescriptive
              ? lang === 'bn'
                ? 'বর্ণনামূলক প্রশ্ন: বিষয়বস্তু উদাহরণসহ ব্যাখ্যা করো...'
                : 'Descriptive Question: Explain with examples...'
              : lang === 'bn'
                ? 'নতুন প্রশ্ন এখানে লিখুন...'
                : 'Enter new question text...',
      options:
        type === 'mcq'
          ? ['বিকল্প ক', 'বিকল্প খ', 'বিকল্প গ', 'বিকল্প ঘ']
          : type === 'true_false'
            ? ['সত্য', 'মিথ্যা']
            : undefined,
      correctOptionIndices: type === 'mcq' || type === 'true_false' ? [0] : undefined,
      subQuestions: isCq ? makeDefaultSubQuestions(10) : undefined,
      marks: isCq ? 10 : isBroad ? 5 : isGeometry || isDescriptive ? 4 : isOneMark ? 1 : 2,
      difficulty: 'moderate',
      sourceType: 'manual',
      isApproved: true,
    };
    commitChange((prev) => ({
      ...prev,
      questions: [...prev.questions, newQ],
    }));
    setEditingQId(newQ.id);
  };

  const duplicateQuestion = (q: QuestionBlock) => {
    const copy: QuestionBlock = {
      ...structuredClone(q),
      id: `q_${Date.now()}`,
      numberLabel: `${q.numberLabel}*`,
    };
    commitChange((prev) => {
      const idx = prev.questions.findIndex((x) => x.id === q.id);
      const next = [...prev.questions];
      next.splice(idx + 1, 0, copy);
      return { ...prev, questions: next };
    });
  };

  const deleteQuestion = (qId: string) => {
    commitChange((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== qId),
    }));
  };

  const handleDropReorder = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    commitChange((prev) => {
      const items = [...prev.questions];
      const fromIdx = items.findIndex((q) => q.id === draggedId);
      const toIdx = items.findIndex((q) => q.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = items.splice(fromIdx, 1);
      items.splice(toIdx, 0, moved);
      return { ...prev, questions: items };
    });
    setDraggedId(null);
  };

  const handleInsertImage = (qId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateQuestion(qId, { imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePublishSubmit = async () => {
    if (!paper) return;
    try {
      await handleSave(true);
      const normalizedMainSubject = normalizeSubjectAlias(
        mainSiteSubject || paper.metadata.subject || 'সাধারণ',
        mainSiteClassGrade
      );
      const shouldSyncActive =
        syncToMainSite &&
        (pubStatus === 'published' ||
          pubStatus === 'draft' ||
          pubStatus === 'final' ||
          pubStatus === 'scheduled');
      const nextMainSiteSync = {
        enabled: shouldSyncActive,
        classGrade: mainSiteClassGrade,
        subject: normalizedMainSubject,
        examCategory: mapQsExamTypeToMainSiteCategory(paper.metadata.examType),
        isDemo: mainSiteIsDemo,
        syncedAt: new Date().toISOString(),
      };
      const nextPublishConfig: PaperPublishConfig = {
        ...pubConfig,
        visibility:
          shouldSyncActive && pubStatus === 'published' ? 'public' : pubConfig.visibility,
        allowedSetIds:
          pubConfig.allowedSetIds.length > 0
            ? pubConfig.allowedSetIds
            : paper.sets.map((s) => s.id),
        mainSiteSync: nextMainSiteSync,
      };
      const res = await apiRequest<{ paper: QuestionPaper }>(`/papers/${paper.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          status: pubStatus,
          publishConfig: nextPublishConfig,
        }),
      });
      setPaper(res.paper);
      setPubConfig(res.paper.publishConfig);

      if (shouldSyncActive) {
        const syncedPapers = smartExamService.upsertFromQuestionStudio(res.paper, {
          targetClassGrade: mainSiteClassGrade,
          targetSubject: normalizedMainSubject,
          mainSiteStatus: pubStatus === 'published' ? 'Published' : 'Draft',
          examCategory: mapQsExamTypeToMainSiteCategory(res.paper.metadata.examType),
          isDemo: mainSiteIsDemo,
        });
        setShowPublishModal(false);
        if (syncedPapers.length > 0) {
          notify(
            'success',
            pubStatus === 'published'
              ? `প্রশ্নপত্র সফলভাবে মূল সাইটের ${mainSiteClassGrade} (${normalizedMainSubject}) পাতায় পাবলিশ ও সংরক্ষিত হয়েছে!`
              : `প্রশ্নপত্র খসড়া হিসেবে মূল সাইটের ${mainSiteClassGrade} (${normalizedMainSubject}) পাতায় সংরক্ষিত হয়েছে।`
          );
        } else {
          notify('success', lang === 'bn' ? 'প্রকাশনা সেটিংস সংরক্ষিত হয়েছে!' : 'Publish settings updated!');
        }
      } else {
        smartExamService.removeFromQuestionStudio(res.paper.id);
        setShowPublishModal(false);
        notify('success', lang === 'bn' ? 'প্রকাশনা সেটিংস সংরক্ষিত হয়েছে!' : 'Publish settings updated!');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Publish failed');
    }
  };

  const isFreeUser = !isFreeAccessPromoActive() && user.tier === 'free';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-4">
      {/* Editor Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={paper.id}
            onChange={(e) => setActivePaperId(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 max-w-[240px]"
          >
            {papersList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.metadata.title}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
            {paper.sets.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSetId(s.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  activeSetId === s.id
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-blue-900 hover:text-blue-950'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            title="Undo"
            className="p-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo"
            className="p-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-2">
            <input
              type="checkbox"
              checked={includeAnswerKey}
              onChange={(e) => setIncludeAnswerKey(e.target.checked)}
            />
            <span>{lang === 'bn' ? 'উত্তরপত্রসহ' : 'Answer Key'}</span>
          </label>

          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saving
                ? lang === 'bn'
                  ? 'সংরক্ষণ...'
                  : 'Saving...'
                : hasUnsaved
                  ? lang === 'bn'
                    ? 'সেভ করুন *'
                    : 'Save *'
                  : lang === 'bn'
                    ? 'সংরক্ষিত'
                    : 'Saved'}
            </span>
          </button>

          <a
            href={buildExportDownloadUrl(
              `/export/${paper.id}/docx?setId=all&includeAnswerKey=${includeAnswerKey}`
            )}
            onClick={(e) => {
              if (!user) {
                e.preventDefault();
                const msg = 'লগইন করুন';
                notify('info', msg);
                requestHostLogin(msg);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-900"
          >
            <Download className="w-3.5 h-3.5" />
            <span>DOCX (সব সেট)</span>
          </a>

          <button
            type="button"
            onClick={() => {
              if (!user) {
                const msg = 'লগইন করুন';
                notify('info', msg);
                requestHostLogin(msg);
                return;
              }
              window.print();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-900 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF / Print</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPublishModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'সংরক্ষণ ও প্রকাশ' : 'Publish'}</span>
          </button>
        </div>
      </div>

      {/* Workspace Split: Left Controls & Block Editor | Right Live A4 Preview */}
      <div className="grid xl:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="no-print xl:col-span-5 bg-white border-2 border-blue-200 rounded-xl overflow-hidden">
          <div className="flex border-b border-blue-200 bg-blue-50">
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`flex-1 py-2.5 text-xs font-semibold cursor-pointer ${
                activeTab === 'questions' ? 'bg-white text-blue-950 border-b-2 border-orange-600' : 'text-blue-800'
              }`}
            >
              {lang === 'bn' ? 'প্রশ্ন ব্লক এডিটর' : 'Question Blocks'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('design')}
              className={`flex-1 py-2.5 text-xs font-semibold cursor-pointer ${
                activeTab === 'design' ? 'bg-white text-blue-950 border-b-2 border-orange-600' : 'text-blue-800'
              }`}
            >
              {lang === 'bn' ? 'ডিজাইন ও ওয়াটারমার্ক' : 'Design & Watermark'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('versions')}
              className={`flex-1 py-2.5 text-xs font-semibold cursor-pointer ${
                activeTab === 'versions' ? 'bg-white text-blue-950 border-b-2 border-orange-600' : 'text-blue-800'
              }`}
            >
              {lang === 'bn' ? 'ভার্সন ইতিহাস' : 'Versions'}
            </button>
          </div>

          {activeTab === 'questions' && (
            <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  {lang === 'bn'
                    ? 'প্রশ্ন টেনে (Drag & Drop) ক্রম পরিবর্তন করুন'
                    : 'Drag blocks to reorder questions'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => addNewQuestion('creative_cq')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'সৃজনশীল (CQ)' : 'Add CQ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addNewQuestion('short_question')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'প্রশ্ন যোগ' : 'Add Question'}</span>
                  </button>
                </div>
              </div>

              {setQuestions.map((q) => {
                const isEditing = editingQId === q.id;
                return (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={() => setDraggedId(q.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropReorder(q.id)}
                    className={`border rounded-lg p-3 transition-colors ${
                      isEditing ? 'border-blue-500 bg-blue-50/20' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GripVertical className="w-4 h-4 text-slate-400 cursor-grab shrink-0" />
                        <span className="font-mono-num text-xs font-bold text-[#0F294A]">
                          #{q.numberLabel}
                        </span>
                        <span className="text-xs text-slate-500 font-mono-num">[{q.marks}]</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingQId(isEditing ? null : q.id)}
                          className="px-2 py-1 text-[11px] font-semibold rounded bg-slate-100 hover:bg-slate-200"
                        >
                          {isEditing ? 'বন্ধ' : 'সম্পাদনা'}
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateQuestion(q)}
                          className="p-1 text-slate-500 hover:text-slate-900"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteQuestion(q.id)}
                          className="p-1 text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {!isEditing ? (
                      q.text && q.text.trim() ? (
                        <p className="text-xs text-slate-700 mt-1.5 line-clamp-2">{q.text}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingQId(q.id)}
                          className="text-xs italic text-orange-700 hover:underline mt-1.5 text-left cursor-pointer"
                        >
                          (প্রশ্নের লেখা খালি আছে — লিখতে এখানে বা "সম্পাদনা" বাটনে ক্লিক করুন)
                        </button>
                      )
                    ) : (
                      <div className="mt-3 space-y-2.5 pt-2 border-t border-slate-200">
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-500">নম্বর লেবেল</label>
                            <input
                              type="text"
                              value={q.numberLabel}
                              onChange={(e) => updateQuestion(q.id, { numberLabel: e.target.value })}
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">পূর্ণমান</label>
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              value={q.marks}
                              onChange={(e) => updateQuestion(q.id, { marks: Number(e.target.value) })}
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono-num"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">ফন্ট সাইজ</label>
                            <input
                              type="number"
                              min={10}
                              max={22}
                              value={q.formatting?.fontSize || 13}
                              onChange={(e) =>
                                updateQuestion(q.id, {
                                  formatting: { ...q.formatting, fontSize: Number(e.target.value) },
                                })
                              }
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono-num"
                            />
                          </div>
                        </div>

                        {/* Text Formatting Bar */}
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, {
                                formatting: { ...q.formatting, bold: !q.formatting?.bold },
                              })
                            }
                            className={`p-1.5 rounded border text-xs ${
                              q.formatting?.bold ? 'bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-200'
                            }`}
                          >
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, {
                                formatting: { ...q.formatting, italic: !q.formatting?.italic },
                              })
                            }
                            className={`p-1.5 rounded border text-xs ${
                              q.formatting?.italic ? 'bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-200'
                            }`}
                          >
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, {
                                formatting: { ...q.formatting, underline: !q.formatting?.underline },
                              })
                            }
                            className={`p-1.5 rounded border text-xs ${
                              q.formatting?.underline ? 'bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-200'
                            }`}
                          >
                            <Underline className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, { formatting: { ...q.formatting, align: 'left' } })
                            }
                            className="p-1.5 rounded border bg-white border-slate-200"
                          >
                            <AlignLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, { formatting: { ...q.formatting, align: 'center' } })
                            }
                            className="p-1.5 rounded border bg-white border-slate-200"
                          >
                            <AlignCenter className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, { formatting: { ...q.formatting, align: 'right' } })
                            }
                            className="p-1.5 rounded border bg-white border-slate-200"
                          >
                            <AlignRight className="w-3.5 h-3.5" />
                          </button>

                          {/* Rich Inserts */}
                          <button
                            type="button"
                            title="Insert Table"
                            onClick={() =>
                              updateQuestion(q.id, {
                                tableData: q.tableData || [
                                  ['কলাম ১', 'কলাম ২'],
                                  ['মান ১', 'মান ২'],
                                ],
                              })
                            }
                            className="p-1.5 rounded border bg-white border-slate-200 text-slate-700"
                          >
                            <TableIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Insert Formula"
                            onClick={() =>
                              updateQuestion(q.id, {
                                formulaLatex: q.formulaLatex ?? 'E = mc²',
                              })
                            }
                            className="p-1.5 rounded border bg-white border-slate-200 text-slate-700"
                          >
                            <Sigma className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Insert Chart"
                            onClick={() =>
                              updateQuestion(q.id, {
                                chartSpec: q.chartSpec || {
                                  title: 'তথ্যচিত্র',
                                  labels: ['ক', 'খ', 'গ'],
                                  values: [40, 75, 55],
                                },
                              })
                            }
                            className="p-1.5 rounded border bg-white border-slate-200 text-slate-700"
                          >
                            <BarChart2 className="w-3.5 h-3.5" />
                          </button>
                          <label
                            title="Insert Image"
                            className="p-1.5 rounded border bg-white border-slate-200 text-slate-700 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleInsertImage(q.id, f);
                              }}
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-500">প্রশ্নের ধরন</label>
                            <select
                              value={q.type}
                              onChange={(e) => {
                                const nextType = e.target.value as QuestionType;
                                if (nextType === 'creative_cq') {
                                  const subs =
                                    q.subQuestions && q.subQuestions.length > 0
                                      ? q.subQuestions
                                      : makeDefaultSubQuestions(10);
                                  const sum = subs.reduce((acc, s) => acc + (Number(s.marks) || 0), 0);
                                  updateQuestion(q.id, {
                                    type: nextType,
                                    subQuestions: subs,
                                    marks: sum > 0 ? sum : 10,
                                  });
                                } else if (nextType === 'broad_question') {
                                  updateQuestion(q.id, {
                                    type: nextType,
                                    marks: q.marks < 4 ? 5 : q.marks,
                                  });
                                } else if (nextType === 'geometry' || nextType === 'descriptive') {
                                  updateQuestion(q.id, {
                                    type: nextType,
                                    marks: q.marks < 3 ? 4 : q.marks,
                                  });
                                } else if (nextType === 'true_false') {
                                  updateQuestion(q.id, {
                                    type: nextType,
                                    marks: 1,
                                    options: q.options && q.options.length === 2 ? q.options : ['সত্য', 'মিথ্যা'],
                                  });
                                } else if (nextType === 'very_short' || nextType === 'fill_in_blanks') {
                                  updateQuestion(q.id, {
                                    type: nextType,
                                    marks: 1,
                                  });
                                } else {
                                  updateQuestion(q.id, { type: nextType });
                                }
                              }}
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((qt) => (
                                <option key={qt} value={qt}>
                                  {QUESTION_TYPE_LABELS[qt][lang]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500">বিভাগ শিরোনাম (ঐচ্ছিক)</label>
                            <input
                              type="text"
                              value={q.sectionTitle || ''}
                              onChange={(e) =>
                                updateQuestion(q.id, { sectionTitle: e.target.value || undefined })
                              }
                              placeholder="যেমন: ক-বিভাগ / সৃজনশীল অংশ"
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                            {q.type === 'creative_cq' ? 'উদ্দীপক (Stem / Stimulus)' : 'প্রশ্নের বিবরণ'}
                          </label>
                          <textarea
                            rows={3}
                            value={q.text}
                            onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                          />
                        </div>

                        {q.diagramSvg && (
                          <div className="p-2 bg-slate-50 border border-slate-200 rounded">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-semibold text-slate-600">জ্যামিতিক চিত্র (SVG)</span>
                              <button
                                type="button"
                                onClick={() => updateQuestion(q.id, { diagramSvg: undefined })}
                                className="text-[10px] text-red-600 hover:underline cursor-pointer"
                              >
                                চিত্র সরান
                              </button>
                            </div>
                            <div
                              className="inline-block bg-white p-1.5 rounded border border-slate-200 max-w-[240px]"
                              dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
                            />
                          </div>
                        )}

                        {q.formulaLatex !== undefined && (
                          <input
                            type="text"
                            value={q.formulaLatex}
                            onChange={(e) => updateQuestion(q.id, { formulaLatex: e.target.value })}
                            placeholder="Formula (e.g. a² + b² = c²)"
                            className="w-full px-2.5 py-1 text-xs font-mono border border-slate-300 rounded"
                          />
                        )}

                        {q.options && (
                          <div className="space-y-1">
                            <div className="text-[10px] font-semibold text-slate-600">বিকল্পসমূহ:</div>
                            {q.options.map((opt, oIdx) => (
                              <input
                                key={oIdx}
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const nextOpts = [...(q.options || [])];
                                  nextOpts[oIdx] = e.target.value;
                                  updateQuestion(q.id, { options: nextOpts });
                                }}
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                              />
                            ))}
                          </div>
                        )}

                        {(q.type === 'creative_cq' || (q.subQuestions && q.subQuestions.length > 0)) && (
                          <div className="space-y-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-[#0F294A]">
                                সৃজনশীল উপ-প্রশ্ন (ক, খ, গ, ঘ)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const existing = q.subQuestions || [];
                                  const labels = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'];
                                  const nextLabel = labels[existing.length] || String(existing.length + 1);
                                  const nextSubs = [
                                    ...existing,
                                    {
                                      id: `sq_${Date.now()}_${existing.length}`,
                                      label: nextLabel,
                                      text: '',
                                      marks: 1,
                                    },
                                  ];
                                  updateQuestion(q.id, {
                                    subQuestions: nextSubs,
                                    marks: nextSubs.reduce((acc, s) => acc + (Number(s.marks) || 0), 0),
                                  });
                                }}
                                className="px-2 py-0.5 text-[10px] font-semibold bg-blue-700 text-white rounded cursor-pointer"
                              >
                                + অংশ যোগ
                              </button>
                            </div>
                            {(q.subQuestions || []).map((sq, sIdx) => (
                              <div key={sq.id} className="p-2 bg-white border border-slate-200 rounded space-y-1.5">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={sq.label}
                                    onChange={(e) => {
                                      const next = [...(q.subQuestions || [])];
                                      next[sIdx] = { ...next[sIdx], label: e.target.value };
                                      updateQuestion(q.id, { subQuestions: next });
                                    }}
                                    className="w-10 px-1.5 py-1 text-xs font-bold text-center border border-slate-300 rounded"
                                    title="লেবেল"
                                  />
                                  <input
                                    type="text"
                                    value={sq.text}
                                    onChange={(e) => {
                                      const next = [...(q.subQuestions || [])];
                                      next[sIdx] = { ...next[sIdx], text: e.target.value };
                                      updateQuestion(q.id, { subQuestions: next });
                                    }}
                                    placeholder={`${sq.label}) প্রশ্ন লিখুন...`}
                                    className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded"
                                  />
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={sq.marks}
                                    onChange={(e) => {
                                      const next = [...(q.subQuestions || [])];
                                      next[sIdx] = { ...next[sIdx], marks: Number(e.target.value) || 0 };
                                      updateQuestion(q.id, {
                                        subQuestions: next,
                                        marks: next.reduce((acc, item) => acc + (Number(item.marks) || 0), 0),
                                      });
                                    }}
                                    className="w-14 px-1.5 py-1 text-xs font-mono-num text-center border border-slate-300 rounded"
                                    title="নম্বর"
                                  />
                                  {(q.subQuestions?.length || 0) > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = (q.subQuestions || []).filter((_, i) => i !== sIdx);
                                        updateQuestion(q.id, {
                                          subQuestions: next,
                                          marks: next.reduce((acc, item) => acc + (Number(item.marks) || 0), 0),
                                        });
                                      }}
                                      className="p-1 text-red-500 hover:text-red-700"
                                      title="অংশ মুছুন"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  value={sq.correctAnswer || ''}
                                  onChange={(e) => {
                                    const next = [...(q.subQuestions || [])];
                                    next[sIdx] = { ...next[sIdx], correctAnswer: e.target.value };
                                    updateQuestion(q.id, { subQuestions: next });
                                  }}
                                  placeholder={`${sq.label}) উত্তর / মার্কিং সংকেত (ঐচ্ছিক)`}
                                  className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50"
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={q.correctAnswer || ''}
                            onChange={(e) => updateQuestion(q.id, { correctAnswer: e.target.value })}
                            placeholder="সঠিক উত্তর"
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              checked={Boolean(q.pageBreakBefore)}
                              onChange={(e) =>
                                updateQuestion(q.id, { pageBreakBefore: e.target.checked })
                              }
                            />
                            <span>আগে পেজ ব্রেক</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'design' && (
            <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">টেমপ্লেট স্টাইল</label>
                  <select
                    value={paper.design.templateStyle}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, templateStyle: e.target.value as TemplateStyle },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {(Object.keys(TEMPLATE_STYLE_LABELS) as TemplateStyle[]).map((t) => (
                      <option key={t} value={t}>
                        {TEMPLATE_STYLE_LABELS[t][lang]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">পেজ ওরিয়েন্টেশন</label>
                  <select
                    value={paper.design.orientation}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: {
                          ...p.design,
                          orientation: e.target.value as 'portrait' | 'landscape',
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="portrait">Portrait (লম্বা)</option>
                    <option value="landscape">Landscape (আড়াআড়ি)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-600">Top (mm)</label>
                  <input
                    type="number"
                    value={paper.design.marginTopMm}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, marginTopMm: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-600">Bottom</label>
                  <input
                    type="number"
                    value={paper.design.marginBottomMm}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, marginBottomMm: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-600">Left</label>
                  <input
                    type="number"
                    value={paper.design.marginLeftMm}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, marginLeftMm: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-600">Right</label>
                  <input
                    type="number"
                    value={paper.design.marginRightMm}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, marginRightMm: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="font-bold text-[#0F294A]">প্রতিষ্ঠানের ব্র্যান্ডিং ও হেডার/ফুটার</div>
                <input
                  type="text"
                  value={paper.design.institutionName}
                  onChange={(e) =>
                    commitChange((p) => ({
                      ...p,
                      design: { ...p.design, institutionName: e.target.value },
                    }))
                  }
                  placeholder="প্রতিষ্ঠানের নাম"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={paper.design.teacherName || ''}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, teacherName: e.target.value },
                      }))
                    }
                    placeholder="নিজের / শিক্ষকের নাম"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    value={paper.design.contactMobile || ''}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: { ...p.design, contactMobile: e.target.value },
                      }))
                    }
                    placeholder="মোবাইল নম্বর"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <input
                  type="text"
                  value={paper.design.institutionAddress || ''}
                  onChange={(e) =>
                    commitChange((p) => ({
                      ...p,
                      design: { ...p.design, institutionAddress: e.target.value },
                    }))
                  }
                  placeholder="ঠিকানা (ঐচ্ছিক)"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
                <input
                  type="text"
                  value={paper.design.footerText}
                  onChange={(e) =>
                    commitChange((p) => ({
                      ...p,
                      design: { ...p.design, footerText: e.target.value },
                    }))
                  }
                  placeholder="ফুটার টেক্সট"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>

              {/* Watermark Settings */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0F294A]">ওয়াটারমার্ক কনফিগারেশন</span>
                  {isFreeUser ? (
                    <span className="text-[11px] text-red-700 font-semibold">
                      ফ্রি প্ল্যানে মাঝখানে JOGBIOG লোগো ওয়াটারমার্ক বাধ্যতামূলক
                    </span>
                  ) : (
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={paper.design.watermark.enabled}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            design: {
                              ...p.design,
                              watermark: {
                                ...p.design.watermark,
                                enabled: e.target.checked,
                                showContactLine: false,
                              },
                            },
                          }))
                        }
                      />
                      <span>কাস্টম ওয়াটারমার্ক চালু</span>
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isFreeUser}
                    value={paper.design.watermark.text}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: {
                          ...p.design,
                          watermark: { ...p.design.watermark, text: e.target.value },
                        },
                      }))
                    }
                    placeholder="প্রতিষ্ঠান / নিজের নাম / মোবাইল"
                    className="px-2.5 py-1.5 border border-slate-300 rounded disabled:bg-slate-100"
                  />
                  <select
                    disabled={isFreeUser}
                    value={paper.design.watermark.position}
                    onChange={(e) =>
                      commitChange((p) => ({
                        ...p,
                        design: {
                          ...p.design,
                          watermark: {
                            ...p.design.watermark,
                            position: e.target.value as WatermarkPosition,
                          },
                        },
                      }))
                    }
                    className="px-2.5 py-1.5 border border-slate-300 rounded bg-white disabled:bg-slate-100"
                  >
                    <option value="center">মাঝখানে (Center)</option>
                    <option value="diagonal">মাঝে কর্ণ বরাবর (Diagonal)</option>
                    <option value="top_center">উপরে মাঝে (Top Center)</option>
                    <option value="top_left">উপরে বামে (Top Left)</option>
                    <option value="top_right">উপরে ডানে (Top Right)</option>
                    <option value="bottom_center">নিচে মাঝে (Bottom Center)</option>
                    <option value="bottom_left">নিচে বামে (Bottom Left)</option>
                    <option value="bottom_right">নিচে ডানে (Bottom Right)</option>
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-600">স্বচ্ছতা (Opacity)</label>
                    <input
                      type="number"
                      min={0.05}
                      max={0.45}
                      step={0.05}
                      value={paper.design.watermark.opacity}
                      onChange={(e) =>
                        commitChange((p) => ({
                          ...p,
                          design: {
                            ...p.design,
                            watermark: { ...p.design.watermark, opacity: Number(e.target.value) },
                          },
                        }))
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600">সাইজ (px)</label>
                    <input
                      type="number"
                      min={14}
                      max={64}
                      value={paper.design.watermark.size}
                      onChange={(e) =>
                        commitChange((p) => ({
                          ...p,
                          design: {
                            ...p.design,
                            watermark: { ...p.design.watermark, size: Number(e.target.value) },
                          },
                        }))
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600">রঙ (Color)</label>
                    <input
                      type="color"
                      value={paper.design.watermark.color}
                      onChange={(e) =>
                        commitChange((p) => ({
                          ...p,
                          design: {
                            ...p.design,
                            watermark: { ...p.design.watermark, color: e.target.value },
                          },
                        }))
                      }
                      className="w-full h-7 border border-slate-300 rounded"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'versions' && (
            <div className="p-4 space-y-2 max-h-[75vh] overflow-y-auto">
              {paper.versions.map((v) => (
                <div key={v.versionId} className="p-3 border border-slate-200 rounded-lg text-xs">
                  <div className="flex justify-between font-bold text-[#0F294A]">
                    <span>{v.versionId}</span>
                    <span className="font-mono-num">{v.questionsCount} প্রশ্ন</span>
                  </div>
                  <div className="text-slate-700 mt-0.5">{v.note}</div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {v.savedBy} • {new Date(v.savedAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Live A4 Preview & Print Area */}
        <div className="xl:col-span-7 overflow-x-auto bg-slate-200/70 border border-slate-300 rounded-xl p-4 sm:p-6 flex justify-center">
          <div className="print-only-area">
            <A4PaperRenderer
              paper={paper}
              setId={activeSetId}
              includeAnswerKey={includeAnswerKey}
              forceMandatoryWatermark={isFreeUser}
            />
          </div>
        </div>
      </div>

      {/* Save & Publish Modal */}
      {showPublishModal && (
        <DraggableModalBox
          onBackdropClick={() => setShowPublishModal(false)}
          backdropClassName="no-print fixed inset-0 z-50 bg-blue-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          className="bg-white border-2 border-blue-700 rounded-2xl max-w-lg w-full overflow-hidden max-h-[90vh] flex flex-col shadow-2xl"
          dragLabel={lang === 'bn' ? 'পপআপটি ধরে সরান • প্রকাশনা সেটিংস' : 'Drag popup • Publish Settings'}
          storageKey="JOG_BIYOG_QS_PUBLISH_MODAL_POS"
        >
          <div className="p-6 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-blue-100">
              <h3 className="text-base font-black text-blue-950">
                {lang === 'bn' ? 'সংরক্ষণ ও প্রকাশনা সেটিংস' : 'Save & Publish Settings'}
              </h3>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="text-xs font-bold text-blue-700 hover:text-orange-600 cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">স্ট্যাটাস</label>
                <select
                  value={pubStatus}
                  onChange={(e) => setPubStatus(e.target.value as PaperStatus)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="draft">Save Draft (খসড়া)</option>
                  <option value="final">Save Final (চূড়ান্ত)</option>
                  <option value="published">Publish Publicly (প্রকাশ)</option>
                  <option value="private">Publish Privately (গোপন)</option>
                  <option value="link_only">Publish by Link (শুধু লিংকে)</option>
                  <option value="scheduled">Schedule Publication</option>
                  <option value="archived">Archive</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">প্রকাশের মাধ্যম</label>
                <select
                  value={pubConfig.target}
                  onChange={(e) =>
                    setPubConfig((c) => ({
                      ...c,
                      target: e.target.value as PaperPublishConfig['target'],
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="both">অনলাইন ও অফলাইন উভয়</option>
                  <option value="online">শুধুমাত্র অনলাইন পরীক্ষা</option>
                  <option value="offline">শুধুমাত্র অফলাইন ডাউনলোড</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">প্রবেশ ফি ধরন</label>
                <select
                  value={pubConfig.accessType}
                  onChange={(e) =>
                    setPubConfig((c) => ({
                      ...c,
                      accessType: e.target.value as 'free' | 'paid',
                      feeAmount: e.target.value === 'free' ? 0 : Math.max(20, c.feeAmount),
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="free">ফ্রি (Free)</option>
                  <option value="paid">পেইড (Paid Entry)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">ফি (৳ BDT)</label>
                <input
                  type="number"
                  min={0}
                  disabled={pubConfig.accessType === 'free'}
                  value={pubConfig.feeAmount}
                  onChange={(e) =>
                    setPubConfig((c) => ({ ...c, feeAmount: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">অ্যাক্সেস কোড (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={pubConfig.accessCode || ''}
                  onChange={(e) => setPubConfig((c) => ({ ...c, accessCode: e.target.value }))}
                  placeholder="যেমন: SSC2026"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">সর্বোচ্চ চেষ্টা (Attempts)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={pubConfig.allowedAttempts}
                  onChange={(e) =>
                    setPubConfig((c) => ({ ...c, allowedAttempts: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={pubConfig.showAnswerKey}
                onChange={(e) =>
                  setPubConfig((c) => ({ ...c, showAnswerKey: e.target.checked }))
                }
              />
              <span>পরীক্ষা শেষে উত্তরপত্র (Answer Key) দেখানোর অনুমতি দিন</span>
            </label>

            {/* Main Site Sync Controls */}
            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl space-y-3 text-xs">
              <label className="flex items-center gap-2 font-bold text-blue-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToMainSite}
                  onChange={(e) => setSyncToMainSite(e.target.checked)}
                />
                <span>মূল সাইটের শ্রেণি ও বিষয় পাতায় পাবলিশ / সংরক্ষণ করুন</span>
              </label>

              {syncToMainSite && (
                <div className="space-y-2.5 pl-5 border-l-2 border-blue-300">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-blue-900 mb-1">
                        মূল সাইটের শ্রেণি (Class)
                      </label>
                      <select
                        value={mainSiteClassGrade}
                        onChange={(e) => {
                          const nextGrade = e.target.value as ClassGrade;
                          setMainSiteClassGrade(nextGrade);
                          setMainSiteSubject(
                            normalizeSubjectAlias(paper.metadata.subject || mainSiteSubject, nextGrade)
                          );
                        }}
                        className="w-full px-2.5 py-1.5 border border-blue-200 rounded-lg bg-white font-semibold"
                      >
                        {MAIN_SITE_CLASSES.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-blue-900 mb-1">
                        মূল সাইটের বিষয় (Subject)
                      </label>
                      <select
                        value={mainSiteSubject}
                        onChange={(e) => setMainSiteSubject(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-blue-200 rounded-lg bg-white font-semibold"
                      >
                        {Array.from(
                          new Set([
                            mainSiteSubject,
                            normalizeSubjectAlias(paper.metadata.subject, mainSiteClassGrade),
                            ...smartExamService.getSubjectsCatalogForClass(mainSiteClassGrade),
                          ].filter(Boolean))
                        ).map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mainSiteIsDemo}
                      onChange={(e) => setMainSiteIsDemo(e.target.checked)}
                    />
                    <span>অতিথি / ফ্রি ডেমো প্রশ্নপত্র হিসেবে প্রদর্শন করুন</span>
                  </label>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blue-100">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="px-4 py-2 rounded-lg border border-blue-200 text-blue-900 hover:bg-blue-50 text-xs font-bold cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handlePublishSubmit}
                className="px-5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer"
              >
                সংরক্ষণ ও প্রকাশ করুন
              </button>
            </div>
          </div>
        </DraggableModalBox>
      )}
    </div>
  );
};
