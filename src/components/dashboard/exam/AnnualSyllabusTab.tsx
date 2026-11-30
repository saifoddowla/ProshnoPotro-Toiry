import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  BookOpen,
  CheckCircle,
  Check,
  Plus,
  Sliders,
  X,
  Edit,
  Trash2,
  Upload,
  FolderPlus,
  Save,
  Building2,
  Calendar,
} from 'lucide-react';
import {
  ClassGrade,
  AnnualSyllabus,
  SyllabusChapter,
  SyllabusLesson,
  SyllabusTopic,
  UserProfile,
  MarkDistributionSlot,
} from '../../../types';
import {
  smartExamService,
  PRIMARY_CLASSES,
  SECONDARY_CLASSES,
} from '../../../services/smartExamService';
import { ZILA_VM_SCHOOL_NAMES } from '../../../data/boguraZilaSyllabus2026';
import { normalizeMarkDistribution, toBnNumber } from '../../../services/syllabusBlueprintEngine';

interface AnnualSyllabusTabProps {
  currentUser: UserProfile;
}

const ALL_CLASSES: ClassGrade[] = [...PRIMARY_CLASSES, ...SECONDARY_CLASSES];

export const AnnualSyllabusTab: React.FC<AnnualSyllabusTabProps> = ({ currentUser }) => {
  const [schoolFilter, setSchoolFilter] = useState<string>('সাধারণ একাডেমি');
  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [cloneYearInput, setCloneYearInput] = useState<string>('2027');
  const [showCloneYearBox, setShowCloneYearBox] = useState(false);
  const [selectedClass, setSelectedClass] = useState<ClassGrade>('Class Three');
  const [, setRefreshTick] = useState(0);
  const [syllabusNotice, setSyllabusNotice] = useState<string | null>(null);

  useEffect(() => {
    return smartExamService.subscribe(() => setRefreshTick((t) => t + 1));
  }, []);

  const activeSchoolParam = schoolFilter === 'সাধারণ একাডেমি' ? undefined : schoolFilter;
  const availableSubjects = smartExamService.getSubjectsCatalogForClass(selectedClass, activeSchoolParam);
  const availableYears = Array.from(
    new Set(['2026', '2027', ...smartExamService.getSyllabuses().map((s) => s.academicYear).filter(Boolean)])
  );

  const [selectedSubject, setSelectedSubject] = useState<string>(availableSubjects[0] || 'প্রাথমিক গণিত');

  useEffect(() => {
    const subs = smartExamService.getSubjectsCatalogForClass(selectedClass, activeSchoolParam);
    if (subs.length > 0 && !subs.includes(selectedSubject)) {
      setSelectedSubject(subs[0]);
    }
  }, [selectedClass, schoolFilter]);

  const syllabus = smartExamService.getOrEnsureSyllabus(
    selectedClass,
    selectedSubject,
    activeSchoolParam,
    selectedYear
  );

  // Custom subject creator
  const [showNewSubjectBox, setShowNewSubjectBox] = useState(false);
  const [customSubjectInput, setCustomSubjectInput] = useState('');

  // Mark distribution state
  const [onlineSlots, setOnlineSlots] = useState<MarkDistributionSlot[]>(() =>
    smartExamService.getMarkDistributionForSubject(selectedClass, selectedSubject, 'Online', 50, activeSchoolParam)
  );
  const [offlineSlots, setOfflineSlots] = useState<MarkDistributionSlot[]>(() =>
    smartExamService.getMarkDistributionForSubject(selectedClass, selectedSubject, 'Offline', 50, activeSchoolParam)
  );

  // Add new chapter form
  const [newChapterNo, setNewChapterNo] = useState<string>('');
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterPageRange, setNewChapterPageRange] = useState('');
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newTopicTitle, setNewTopicTitle] = useState('');

  // Inline Edit states
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editChapNo, setEditChapNo] = useState<number>(1);
  const [editChapTitle, setEditChapTitle] = useState('');
  const [editChapPage, setEditChapPage] = useState('');

  const [addingLessonChapterId, setAddingLessonChapterId] = useState<string | null>(null);
  const [addLessonTitle, setAddLessonTitle] = useState('');
  const [addLessonPage, setAddLessonPage] = useState('');
  const [addLessonTopic, setAddLessonTopic] = useState('');

  const [editingLessonKey, setEditingLessonKey] = useState<string | null>(null); // `${chapId}::${lesId}`
  const [editLessonTitle, setEditLessonTitle] = useState('');
  const [editLessonPage, setEditLessonPage] = useState('');

  const [addingTopicKey, setAddingTopicKey] = useState<string | null>(null); // `${chapId}::${lesId}`
  const [addTopicTitle, setAddTopicTitle] = useState('');

  const [editingTopicKey, setEditingTopicKey] = useState<string | null>(null); // `${chapId}::${lesId}::${topId}`
  const [editTopicTitle, setEditTopicTitle] = useState('');

  // Confirm delete state
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // AI / File Extraction State
  const [isExtracting, setIsExtracting] = useState(false);
  const [inputText, setInputText] = useState('');
  const [showAiPreview, setShowAiPreview] = useState(false);
  const [extractedSyllabus, setExtractedSyllabus] = useState<AnnualSyllabus | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Quick AI Generate from current edited syllabus
  const [isGeneratingFromSyl, setIsGeneratingFromSyl] = useState(false);

  useEffect(() => {
    setOnlineSlots(
      smartExamService.getMarkDistributionForSubject(selectedClass, selectedSubject, 'Online', 50, activeSchoolParam)
    );
    setOfflineSlots(
      smartExamService.getMarkDistributionForSubject(selectedClass, selectedSubject, 'Offline', 50, activeSchoolParam)
    );
  }, [selectedClass, selectedSubject, schoolFilter]);

  const handleClassChange = (grade: ClassGrade) => {
    setSelectedClass(grade);
    const subs = smartExamService.getSubjectsCatalogForClass(grade, activeSchoolParam);
    if (subs.length > 0) setSelectedSubject(subs[0]);
  };

  const handleCreateCustomSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customSubjectInput.trim();
    if (!cleaned) return;
    smartExamService.createOrUpdateCustomSyllabus(
      {
        academicYear: selectedYear,
        classGrade: selectedClass,
        subject: cleaned,
        schoolName: activeSchoolParam,
        targetStore: activeSchoolParam && ZILA_VM_SCHOOL_NAMES.includes(activeSchoolParam as any) ? 'zila-vm' : 'general',
      },
      currentUser
    );
    setSelectedSubject(cleaned);
    setCustomSubjectInput('');
    setShowNewSubjectBox(false);
    setSyllabusNotice(`${selectedClass} শ্রেণির (${toBnNumber(selectedYear)}) নতুন বিষয় "${cleaned}" ম্যানুয়াল সিলেবাস হিসেবে যুক্ত ও সংরক্ষিত হয়েছে!`);
  };

  const handleCloneSyllabusForYear = (cloneAll: boolean) => {
    const cleanTarget = cloneYearInput.trim();
    if (!cleanTarget) return;
    if (cloneAll) {
      const count = smartExamService.cloneAllSyllabusesToYear(selectedYear, cleanTarget, currentUser);
      setSelectedYear(cleanTarget);
      setShowCloneYearBox(false);
      setSyllabusNotice(`${toBnNumber(cleanTarget)} শিক্ষাবর্ষের জন্য ${toBnNumber(count)}টি নতুন সিলেবাস তৈরি হয়েছে। এখন অধ্যায় পরিবর্তন করতে পারবেন।`);
    } else {
      const cloned = smartExamService.cloneSyllabusToYear(syllabus.id, cleanTarget, currentUser);
      if (cloned) {
        setSelectedYear(cleanTarget);
        setShowCloneYearBox(false);
        setSyllabusNotice(`${selectedClass} - ${selectedSubject} এর ${toBnNumber(cleanTarget)} শিক্ষাবর্ষের সিলেবাস প্রস্তুত হয়েছে।`);
      }
    }
  };

  const handleSlotChange = (
    fmt: 'Online' | 'Offline',
    slotId: string,
    field: 'questionCount' | 'marksPerQuestion',
    val: number
  ) => {
    const updater = (prev: MarkDistributionSlot[]) =>
      prev.map((s) => {
        if (s.id !== slotId) return s;
        const c = field === 'questionCount' ? Math.max(0, Math.round(val)) : s.questionCount;
        const m = field === 'marksPerQuestion' ? Math.max(1, Math.round(val)) : s.marksPerQuestion;
        return { ...s, questionCount: c, marksPerQuestion: m, totalMarks: c * m };
      });
    if (fmt === 'Online') setOnlineSlots(updater);
    else setOfflineSlots(updater);
  };

  const handleSaveMarkDistribution = () => {
    const normOnline = normalizeMarkDistribution(onlineSlots, 50, 'Online', selectedSubject, selectedClass);
    const normOffline = normalizeMarkDistribution(offlineSlots, 50, 'Offline', selectedSubject, selectedClass);
    smartExamService.saveSubjectMarkDistribution(
      selectedClass,
      selectedSubject,
      'Online',
      normOnline,
      currentUser,
      activeSchoolParam
    );
    smartExamService.saveSubjectMarkDistribution(
      selectedClass,
      selectedSubject,
      'Offline',
      normOffline,
      currentUser,
      activeSchoolParam
    );
    setOnlineSlots(normOnline);
    setOfflineSlots(normOffline);
    setSyllabusNotice(
      `${selectedClass} · ${selectedSubject} (${schoolFilter}) এর ৫০ নম্বরের অনলাইন ও অফলাইন মানবণ্টন সংরক্ষিত হয়েছে!`
    );
  };

  const handleAddChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterTitle.trim()) return;
    smartExamService.addChapterToSyllabus(
      selectedClass,
      selectedSubject,
      newChapterTitle.trim(),
      newSectionTitle.trim() || 'পরিচ্ছেদ ১: মূল পাঠ',
      newTopicTitle.trim() || newChapterTitle.trim(),
      currentUser,
      {
        syllabusId: syllabus.id,
        chapterNo: newChapterNo ? Number(newChapterNo) : undefined,
        pageRange: newChapterPageRange.trim() || undefined,
        schoolName: activeSchoolParam,
      }
    );
    setNewChapterNo('');
    setNewChapterTitle('');
    setNewChapterPageRange('');
    setNewSectionTitle('');
    setNewTopicTitle('');
    setSyllabusNotice('নতুন অধ্যায়, পৃষ্ঠা ও পরিচ্ছেদ সফলভাবে সিলেবাসে সংরক্ষিত হয়েছে!');
  };

  const handleSaveChapterEdit = (chapId: string) => {
    if (!editChapTitle.trim()) return;
    smartExamService.updateSyllabusChapter(
      syllabus.id,
      chapId,
      {
        chapterNo: editChapNo,
        title: editChapTitle,
        pageRange: editChapPage,
      },
      currentUser
    );
    setEditingChapterId(null);
    setSyllabusNotice('অধ্যায়ের তথ্য সফলভাবে কারেকশন ও সেভ করা হয়েছে।');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text.trim()) {
        setInputText(text.trim());
        setSyllabusNotice(`"${file.name}" ফাইল লোড হয়েছে। এখন নিচের বাটনে ক্লিক করে সিলেবাস প্রিভিউ ও সেভ করুন।`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRunAiExtraction = () => {
    setIsExtracting(true);
    setTimeout(() => {
      const parsed = smartExamService.extractSyllabusViaAi(
        inputText || `${selectedSubject} - অধ্যায় ১: মূল পাঠ ও অনুশীলনী`,
        selectedClass,
        selectedSubject,
        activeSchoolParam || 'যোগ বিয়োগ আদর্শ একাডেমি'
      );
      setExtractedSyllabus(parsed);
      setShowAiPreview(true);
      setIsExtracting(false);
    }, 300);
  };

  const handleApproveSyllabus = () => {
    if (!extractedSyllabus) return;
    smartExamService.createOrUpdateCustomSyllabus(
      {
        classGrade: selectedClass,
        subject: selectedSubject,
        schoolName: activeSchoolParam,
        chapters: extractedSyllabus.chapters,
        onlineMarkDistribution: onlineSlots,
        offlineMarkDistribution: offlineSlots,
        targetStore:
          activeSchoolParam && ZILA_VM_SCHOOL_NAMES.includes(activeSchoolParam as any) ? 'zila-vm' : 'general',
      },
      currentUser
    );
    setShowAiPreview(false);
    setInputText('');
    setSyllabusNotice(
      'সিলেবাস চূড়ান্তভাবে অনুমোদিত ও সেভ হয়েছে! AI প্রশ্ন জেনারেটর এখন এই আপডেটেড সিলেবাস অনুযায়ী প্রশ্নপত্র তৈরি করবে।'
    );
  };

  const handleQuickGeneratePapersFromSyllabus = () => {
    setIsGeneratingFromSyl(true);
    setTimeout(() => {
      const isZvm = !!activeSchoolParam && ZILA_VM_SCHOOL_NAMES.includes(activeSchoolParam as any);
      (['Online', 'Offline'] as const).forEach((fmt) => {
        smartExamService.generateQuestionPaper(
          {
            classGrade: selectedClass,
            subject: selectedSubject,
            examCategory: 'মডেল টেস্ট',
            examType: fmt,
            totalMarks: 50,
            durationMinutes: fmt === 'Online' ? 45 : 60,
            generationMode: 'Fully Automatic',
            publishMode: 'MODE A – FULL AUTO',
            autoPublish: true,
            enforceAllChapters: true,
            syllabusId: syllabus.id,
            schoolName: activeSchoolParam,
            cornerTag: isZvm ? 'zila-vm' : 'general',
            sessionSlot: isZvm ? 'morning_06' : undefined,
            silentNotifications: true,
          },
          currentUser
        );
      });
      setIsGeneratingFromSyl(false);
      setSyllabusNotice(
        `এডিটকৃত "${selectedSubject}" সিলেবাস অনুযায়ী অনলাইন ও অফলাইন ৫০ নম্বরের ২টি প্রশ্নপত্র স্বয়ংক্রিয়ভাবে তৈরি ও পাবলিশ হয়েছে!`
      );
    }, 250);
  };

  const totalChapters = syllabus.chapters.length;
  const totalSections = syllabus.chapters.reduce((s, ch) => s + (ch.lessons?.length || 1), 0);
  const testedChapters = syllabus.chapters.filter((c: SyllabusChapter) => c.testedCount > 0).length;
  const progressPercent = totalChapters > 0 ? Math.round((testedChapters / totalChapters) * 100) : 0;

  return (
    <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-8 text-left">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-slate-100 gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-red-600">
            সিলেবাস এডিটর ও মানবণ্টন ইঞ্জিন
          </span>
          <h3 className="text-xl font-black text-slate-900 mt-0.5">
            সকল শ্রেণি ও বিষয়ের ম্যানুয়াল সিলেবাস তৈরি, এডিট ও কারেকশন
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            আগের সিলেবাসের অধ্যায়, পরিচ্ছেদ, পৃষ্ঠা নম্বর ও টপিক সরাসরি এডিট বা কারেকশন করুন অথবা যেকোনো নতুন বিষয় যোগ করুন — AI প্রশ্নপত্র এখান থেকেই তৈরি হবে।
          </p>
        </div>

        <button
          type="button"
          onClick={handleQuickGeneratePapersFromSyllabus}
          disabled={isGeneratingFromSyl}
          className="px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-2 cursor-pointer shrink-0 self-start"
        >
          <Sparkles className="w-4 h-4" />
          <span>
            {isGeneratingFromSyl
              ? 'প্রশ্নপত্র তৈরি হচ্ছে...'
              : 'এই সিলেবাস থেকে AI প্রশ্ন তৈরি ও পাবলিশ'}
          </span>
        </button>
      </div>

      {syllabusNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-bold text-emerald-900 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{syllabusNotice}</span>
          </span>
          <button type="button" onClick={() => setSyllabusNotice(null)} className="text-emerald-700 hover:text-emerald-950 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* School / Year / Class & Subject Filter */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-red-600" />
              শিক্ষাবর্ষ:
            </span>
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {toBnNumber(yr)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCloneYearBox((v) => !v)}
              className="px-3 py-1 rounded-xl text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 cursor-pointer"
            >
              + নতুন বছরে হালনাগাদ
            </button>
          </div>
        </div>

        {showCloneYearBox && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-blue-950">নতুন শিক্ষাবর্ষ লিখুন:</span>
            <input
              type="text"
              value={cloneYearInput}
              onChange={(e) => setCloneYearInput(e.target.value)}
              placeholder="যেমন: 2027"
              className="w-28 px-3 py-1.5 bg-white border border-blue-300 rounded-xl font-bold"
            />
            <button
              type="button"
              onClick={() => handleCloneSyllabusForYear(false)}
              className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-xl cursor-pointer"
            >
              শুধু এই বিষয় কপি
            </button>
            <button
              type="button"
              onClick={() => handleCloneSyllabusForYear(true)}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer"
            >
              সকল বিষয় কপি
            </button>
            <button
              type="button"
              onClick={() => setShowCloneYearBox(false)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 text-slate-700 font-bold rounded-xl cursor-pointer"
            >
              বাতিল
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
            <Building2 className="w-3.5 h-3.5 text-red-600" />
            প্রতিষ্ঠান / সিলেবাস প্রোফাইল:
          </span>
          {['সাধারণ একাডেমি', ...ZILA_VM_SCHOOL_NAMES].map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setSchoolFilter(sc)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                schoolFilter === sc
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {sc}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl">
          {ALL_CLASSES.map((grade) => (
            <button
              key={grade}
              onClick={() => handleClassChange(grade)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                selectedClass === grade
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {grade}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-bold text-slate-500">বিষয় নির্বাচন:</span>
          {availableSubjects.map((subj) => (
            <button
              key={subj}
              onClick={() => setSelectedSubject(subj)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                selectedSubject === subj
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {subj}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowNewSubjectBox((v) => !v)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>+ নতুন বিষয় যোগ</span>
          </button>
        </div>

        {showNewSubjectBox && (
          <form
            onSubmit={handleCreateCustomSubject}
            className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex flex-wrap items-center gap-2 text-xs"
          >
            <input
              type="text"
              required
              value={customSubjectInput}
              onChange={(e) => setCustomSubjectInput(e.target.value)}
              placeholder={`${selectedClass}-এ নতুন বিষয়ের নাম লিখুন (যেমন: ইংরেজি প্রথম পত্র, কৃষিশিক্ষা, হিন্দুধর্ম শিক্ষা)...`}
              className="flex-1 min-w-[240px] px-3 py-2 bg-white border border-emerald-300 rounded-xl outline-hidden focus:border-emerald-600 font-semibold"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl cursor-pointer"
            >
              নতুন বিষয় তৈরি ও সেভ
            </button>
            <button
              type="button"
              onClick={() => setShowNewSubjectBox(false)}
              className="px-3 py-2 bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
            >
              বাতিল
            </button>
          </form>
        )}
      </div>

      {/* Syllabus Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
          <span className="text-xs text-slate-500">সিলেবাস কাভারেজ অগ্রগতি</span>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-red-600 font-mono tabular-nums">{progressPercent}%</span>
            <span className="text-xs text-slate-500">সম্পন্ন</span>
          </div>
          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-2">
            <div
              className="bg-red-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
          <span className="text-xs text-slate-500">মোট অধ্যায় ও পরিচ্ছেদ</span>
          <div className="text-2xl font-black text-slate-900 font-mono tabular-nums">
            {toBnNumber(totalChapters)} অধ্যায় · {toBnNumber(totalSections)} পরিচ্ছেদ
          </div>
          <p className="text-[11px] text-slate-500">{syllabus.schoolName || schoolFilter}</p>
        </div>

        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
          <span className="text-xs text-slate-500">পরীক্ষায় যাচাইকৃত অধ্যায়</span>
          <div className="text-3xl font-black text-emerald-600 font-mono tabular-nums">{toBnNumber(testedChapters)} টি</div>
          <p className="text-[11px] text-slate-500">সর্বশেষ আপডেট: {syllabus.updatedAt || syllabus.uploadedAt}</p>
        </div>

        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
          <span className="text-xs text-slate-500">নির্ধারিত পরীক্ষার পূর্ণমান</span>
          <div className="text-3xl font-black text-amber-600 font-mono tabular-nums">৫০ নম্বর</div>
          <p className="text-[11px] text-slate-500">অনলাইন ও অফলাইন উভয়</p>
        </div>
      </div>

      {/* 50-Mark মানবণ্টন (Online & Offline) Editor */}
      <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200 space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-red-600" />
            <h4 className="text-sm font-bold text-slate-900">
              {selectedClass} ({selectedSubject}) — ৫০ নম্বরের অনলাইন ও অফলাইন মানবণ্টন
            </h4>
          </div>
          <button
            type="button"
            onClick={handleSaveMarkDistribution}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer self-start"
          >
            মানবণ্টন সংরক্ষণ করুন
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {([
            { key: 'Online' as const, title: 'অনলাইন ৫০ নম্বরের মানবণ্টন', slots: onlineSlots },
            { key: 'Offline' as const, title: 'অফলাইন ৫০ নম্বরের মানবণ্টন', slots: offlineSlots },
          ]).map((grp) => {
            const sum = grp.slots.reduce((s, item) => s + item.questionCount * item.marksPerQuestion, 0);
            return (
              <div key={grp.key} className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-900 pb-1 border-b border-slate-100">
                  <span>{grp.title}</span>
                  <span className={`font-mono tabular-nums ${sum === 50 ? 'text-emerald-700' : 'text-red-600'}`}>
                    মোট: {toBnNumber(sum)} নম্বর
                  </span>
                </div>
                {grp.slots.map((slot) => (
                  <div key={slot.id} className="grid grid-cols-12 gap-2 items-center">
                    <span className="col-span-6 font-semibold text-slate-700 truncate">
                      {slot.labelBn || slot.questionType}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={slot.questionCount}
                      onChange={(e) => handleSlotChange(grp.key, slot.id, 'questionCount', Number(e.target.value))}
                      className="col-span-2 px-1.5 py-1 bg-slate-50 border border-slate-200 rounded text-center font-mono font-bold tabular-nums"
                    />
                    <span className="col-span-1 text-center text-slate-400">×</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={slot.marksPerQuestion}
                      onChange={(e) => handleSlotChange(grp.key, slot.id, 'marksPerQuestion', Number(e.target.value))}
                      className="col-span-2 px-1.5 py-1 bg-slate-50 border border-slate-200 rounded text-center font-mono font-bold tabular-nums"
                    />
                    <span className="col-span-1 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {slot.questionCount * slot.marksPerQuestion}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add New Chapter & Section Quick Form */}
      <form onSubmit={handleAddChapter} className="p-5 bg-slate-50 rounded-3xl border border-slate-200 space-y-3 text-xs">
        <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Plus className="w-4 h-4 text-red-600" />
          <span>সিলেবাসে নতুন অধ্যায়, পৃষ্ঠা ও পরিচ্ছেদ যোগ করুন</span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="number"
            min={1}
            placeholder="অধ্যায় নং"
            value={newChapterNo}
            onChange={(e) => setNewChapterNo(e.target.value)}
            className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-mono"
          />
          <input
            type="text"
            required
            placeholder="নতুন অধ্যায়ের শিরোনাম (যেমন: অধ্যায় ৬: ভগ্নাংশ)..."
            value={newChapterTitle}
            onChange={(e) => setNewChapterTitle(e.target.value)}
            className="sm:col-span-4 px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500"
          />
          <input
            type="text"
            placeholder="পৃষ্ঠা (যেমন: ৩৯–৪৮)"
            value={newChapterPageRange}
            onChange={(e) => setNewChapterPageRange(e.target.value)}
            className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500"
          />
          <input
            type="text"
            placeholder="পরিচ্ছেদ নাম..."
            value={newSectionTitle}
            onChange={(e) => setNewSectionTitle(e.target.value)}
            className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500"
          />
          <div className="sm:col-span-2 flex gap-2">
            <input
              type="text"
              placeholder="টপিক..."
              value={newTopicTitle}
              onChange={(e) => setNewTopicTitle(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500"
            />
            <button
              type="submit"
              className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl cursor-pointer shrink-0"
            >
              যোগ
            </button>
          </div>
        </div>
      </form>

      {/* Manual Paste & File Upload + AI Parsing */}
      <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-red-600" />
            <h4 className="text-base font-bold text-slate-900">
              {selectedClass} ({selectedSubject}) — বাল্ক টেক্সট পেস্ট বা ফাইল আপলোড
            </h4>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.md"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-red-600" />
              <span>সিলেবাস ফাইল (.txt/.csv)</span>
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          অধ্যায় ও বিষয়বস্তু পেস্ট করুন (যেমন: <code>অধ্যায় ৫ | ধর্মীয় উপাখ্যান | পৃষ্ঠা ৩৯-৪৮</code> অথবা লাইন বাই লাইন অধ্যায় ও টপিক)। এআই এক্সট্রাক্টর তা স্বয়ংক্রিয়ভাবে কাঠামোবদ্ধ করবে।
        </p>

        <textarea
          rows={3}
          placeholder="সিলেবাস টেক্সট পেস্ট করুন..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          className="w-full p-3 bg-white border border-slate-200 rounded-xl text-xs outline-hidden focus:border-red-500"
        />

        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            * সেভ করার সাথে সাথেই AI প্রশ্নপত্র জেনারেটর এই সিলেবাস ব্যবহার করতে পারবে
          </span>
          <button
            onClick={handleRunAiExtraction}
            disabled={isExtracting}
            className="px-5 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-2 shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isExtracting ? 'প্রসেস হচ্ছে...' : 'প্রিভিউ ও সিলেবাস প্রতিস্থাপন'}</span>
          </button>
        </div>
      </div>

      {/* AI Extraction Preview Panel */}
      {showAiPreview && extractedSyllabus && (
        <div className="p-6 bg-emerald-50/80 rounded-3xl border-2 border-emerald-300 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              <h4 className="font-bold text-slate-900 text-sm">
                এক্সট্রাক্টেড সিলেবাস প্রিভিউ ({extractedSyllabus.chapters.length} টি অধ্যায়)
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setShowAiPreview(false)}
              className="text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto">
            {extractedSyllabus.chapters.map((ch: SyllabusChapter) => {
              const topicsList = ch.topics || ch.lessons?.flatMap((l: SyllabusLesson) => l.topics) || [];
              return (
                <div key={ch.id} className="p-3 bg-white rounded-xl border border-emerald-200 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>অধ্যায় {ch.chapterNo}: {ch.title}</span>
                    {ch.pageRange && (
                      <span className="text-emerald-700 font-mono text-[11px]">পৃষ্ঠা {ch.pageRange}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {topicsList.map((t: SyllabusTopic) => (
                      <span key={t.id} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px]">
                        {t.title}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              onClick={() => setShowAiPreview(false)}
              className="px-4 py-2 bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
            >
              বাতিল
            </button>
            <button
              onClick={handleApproveSyllabus}
              className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>চূড়ান্ত অনুমোদন ও সেভ করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* Editable Current Chapters, Lessons & Topics Tree */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-red-600" />
            <span>
              সিলেবাসের অধ্যায়, পরিচ্ছেদ ও টপিক এডিটর ({selectedClass} · {selectedSubject})
            </span>
          </h4>
          <span className="text-xs text-emerald-700 font-bold">
            মোট {toBnNumber(syllabus.chapters.length)}টি অধ্যায় সংরক্ষিত
          </span>
        </div>

        <div className="space-y-3">
          {syllabus.chapters.map((ch: SyllabusChapter) => {
            const lessons = ch.lessons || [];
            const isEditingChap = editingChapterId === ch.id;
            const chapDeleteKey = `ch::${ch.id}`;

            return (
              <div
                key={ch.id}
                className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3"
              >
                {/* Chapter Header or Inline Edit Form */}
                {isEditingChap ? (
                  <div className="p-3 bg-white rounded-xl border border-red-300 space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="number"
                        min={1}
                        value={editChapNo}
                        onChange={(e) => setEditChapNo(Number(e.target.value) || 1)}
                        className="sm:col-span-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold"
                        title="অধ্যায় নং"
                      />
                      <input
                        type="text"
                        value={editChapTitle}
                        onChange={(e) => setEditChapTitle(e.target.value)}
                        className="sm:col-span-7 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-bold"
                        placeholder="অধ্যায়ের শিরোনাম..."
                      />
                      <input
                        type="text"
                        value={editChapPage}
                        onChange={(e) => setEditChapPage(e.target.value)}
                        className="sm:col-span-3 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                        placeholder="পৃষ্ঠা (যেমন: ৩৯-৪৮)"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingChapterId(null)}
                        className="px-3 py-1 bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
                      >
                        বাতিল
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveChapterEdit(ch.id)}
                        className="px-4 py-1 bg-emerald-600 text-white font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>সেভ করুন</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-xl bg-red-600 text-white font-bold flex items-center justify-center font-mono text-xs shrink-0 tabular-nums">
                        {ch.chapterNo}
                      </span>
                      <div>
                        <h5 className="font-bold text-slate-900 text-sm">{ch.title}</h5>
                        <p className="text-[11px] text-slate-500 font-mono">
                          পরিচ্ছেদ: {toBnNumber(lessons.length || 1)} টি
                          {ch.pageRange ? ` · বইয়ের পৃষ্ঠা: ${ch.pageRange}` : ''} · পরীক্ষায় অংশগ্রহণ: {toBnNumber(ch.testedCount)} বার
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setAddingLessonChapterId(addingLessonChapterId === ch.id ? null : ch.id);
                          setAddLessonTitle('');
                          setAddLessonPage('');
                          setAddLessonTopic('');
                        }}
                        className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3 text-red-600" />
                        <span>পরিচ্ছেদ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingChapterId(ch.id);
                          setEditChapNo(ch.chapterNo);
                          setEditChapTitle(ch.title);
                          setEditChapPage(ch.pageRange || '');
                        }}
                        className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Edit className="w-3 h-3" />
                        <span>এডিট</span>
                      </button>
                      {confirmDeleteKey === chapDeleteKey ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              smartExamService.deleteSyllabusChapter(syllabus.id, ch.id, currentUser);
                              setConfirmDeleteKey(null);
                              setSyllabusNotice('অধ্যায়টি সিলেবাস থেকে মুছে ফেলা হয়েছে।');
                            }}
                            className="px-2 py-1 bg-red-600 text-white rounded text-[11px] font-bold cursor-pointer"
                          >
                            নিশ্চিত মুছুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1 bg-slate-200 text-slate-700 rounded text-[11px] font-bold cursor-pointer"
                          >
                            না
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(chapDeleteKey)}
                          className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg cursor-pointer"
                          title="অধ্যায় মুছুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Add Lesson / Section Form inside Chapter */}
                {addingLessonChapterId === ch.id && (
                  <div className="p-3 bg-white rounded-xl border border-emerald-300 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                    <input
                      type="text"
                      value={addLessonTitle}
                      onChange={(e) => setAddLessonTitle(e.target.value)}
                      placeholder="নতুন পরিচ্ছেদের নাম..."
                      className="sm:col-span-5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                    />
                    <input
                      type="text"
                      value={addLessonPage}
                      onChange={(e) => setAddLessonPage(e.target.value)}
                      placeholder="পৃষ্ঠা (ঐচ্ছিক)"
                      className="sm:col-span-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={addLessonTopic}
                      onChange={(e) => setAddLessonTopic(e.target.value)}
                      placeholder="প্রথম টপিক..."
                      className="sm:col-span-3 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <div className="sm:col-span-2 flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (!addLessonTitle.trim()) return;
                          smartExamService.addLessonToChapter(
                            syllabus.id,
                            ch.id,
                            { title: addLessonTitle, pageRange: addLessonPage, topicTitle: addLessonTopic },
                            currentUser
                          );
                          setAddingLessonChapterId(null);
                          setSyllabusNotice('নতুন পরিচ্ছেদ যোগ হয়েছে।');
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-emerald-600 text-white font-bold rounded-lg cursor-pointer"
                      >
                        যোগ
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingLessonChapterId(null)}
                        className="px-2 py-1.5 bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )}

                {/* Lessons Grid inside Chapter */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {lessons.map((les) => {
                    const lesKey = `${ch.id}::${les.id}`;
                    const isEditingLes = editingLessonKey === lesKey;
                    const isAddingTopic = addingTopicKey === lesKey;

                    return (
                      <div key={les.id} className="p-3.5 bg-white rounded-xl border border-slate-200/90 space-y-2.5">
                        {isEditingLes ? (
                          <div className="space-y-2 text-xs">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={editLessonTitle}
                                onChange={(e) => setEditLessonTitle(e.target.value)}
                                className="flex-1 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg font-bold"
                              />
                              <input
                                type="text"
                                value={editLessonPage}
                                onChange={(e) => setEditLessonPage(e.target.value)}
                                placeholder="পৃষ্ঠা"
                                className="w-20 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingLessonKey(null)}
                                className="px-2.5 py-1 bg-slate-200 rounded text-[11px] font-bold cursor-pointer"
                              >
                                বাতিল
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!editLessonTitle.trim()) return;
                                  smartExamService.updateSyllabusLesson(
                                    syllabus.id,
                                    ch.id,
                                    les.id,
                                    { title: editLessonTitle, pageRange: editLessonPage },
                                    currentUser
                                  );
                                  setEditingLessonKey(null);
                                  setSyllabusNotice('পরিচ্ছেদ আপডেট হয়েছে।');
                                }}
                                className="px-3 py-1 bg-emerald-600 text-white rounded text-[11px] font-bold cursor-pointer"
                              >
                                সেভ
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-bold text-slate-800 block">
                                {les.title}
                              </span>
                              {les.pageRange && (
                                <span className="text-[10px] font-mono text-slate-500">পৃষ্ঠা: {les.pageRange}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingTopicKey(isAddingTopic ? null : lesKey);
                                  setAddTopicTitle('');
                                }}
                                className="px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold cursor-pointer"
                                title="নতুন টপিক যোগ"
                              >
                                + টপিক
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLessonKey(lesKey);
                                  setEditLessonTitle(les.title);
                                  setEditLessonPage(les.pageRange || '');
                                }}
                                className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                title="পরিচ্ছেদ এডিট"
                              >
                                <Edit className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  smartExamService.deleteSyllabusLesson(syllabus.id, ch.id, les.id, currentUser);
                                  setSyllabusNotice('পরিচ্ছেদ মুছে ফেলা হয়েছে।');
                                }}
                                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                title="পরিচ্ছেদ মুছুন"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}

                        {isAddingTopic && (
                          <div className="flex gap-1.5 text-xs">
                            <input
                              type="text"
                              value={addTopicTitle}
                              onChange={(e) => setAddTopicTitle(e.target.value)}
                              placeholder="নতুন টপিকের নাম লিখুন..."
                              className="flex-1 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!addTopicTitle.trim()) return;
                                smartExamService.addTopicToLesson(
                                  syllabus.id,
                                  ch.id,
                                  les.id,
                                  { title: addTopicTitle },
                                  currentUser
                                );
                                setAddingTopicKey(null);
                                setSyllabusNotice('নতুন টপিক যোগ হয়েছে।');
                              }}
                              className="px-2.5 py-1 bg-emerald-600 text-white font-bold rounded-lg cursor-pointer"
                            >
                              যোগ
                            </button>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          {(les.topics || []).map((top: SyllabusTopic) => {
                            const topKey = `${lesKey}::${top.id}`;
                            const isEditingTop = editingTopicKey === topKey;
                            if (isEditingTop) {
                              return (
                                <div key={top.id} className="flex items-center gap-1.5 text-xs">
                                  <input
                                    type="text"
                                    value={editTopicTitle}
                                    onChange={(e) => setEditTopicTitle(e.target.value)}
                                    className="flex-1 px-2 py-1 bg-slate-50 border border-blue-300 rounded-lg"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!editTopicTitle.trim()) return;
                                      smartExamService.updateSyllabusTopic(
                                        syllabus.id,
                                        ch.id,
                                        les.id,
                                        top.id,
                                        { title: editTopicTitle },
                                        currentUser
                                      );
                                      setEditingTopicKey(null);
                                      setSyllabusNotice('টপিক আপডেট হয়েছে।');
                                    }}
                                    className="px-2 py-1 bg-emerald-600 text-white font-bold rounded cursor-pointer"
                                  >
                                    সেভ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingTopicKey(null)}
                                    className="px-2 py-1 bg-slate-200 text-slate-700 rounded cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={top.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-700"
                              >
                                <span className="font-medium leading-snug">{top.title}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTopicKey(topKey);
                                      setEditTopicTitle(top.title);
                                    }}
                                    className="p-0.5 text-blue-600 hover:bg-blue-100 rounded cursor-pointer"
                                    title="টপিক এডিট"
                                  >
                                    <Edit className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      smartExamService.deleteSyllabusTopic(
                                        syllabus.id,
                                        ch.id,
                                        les.id,
                                        top.id,
                                        currentUser
                                      );
                                      setSyllabusNotice('টপিক মুছে ফেলা হয়েছে।');
                                    }}
                                    className="p-0.5 text-red-600 hover:bg-red-100 rounded cursor-pointer"
                                    title="টপিক মুছুন"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
