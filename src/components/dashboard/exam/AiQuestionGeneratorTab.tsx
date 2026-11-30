import React, { useState, useEffect } from 'react';
import {
  Award,
  Sparkles,
  RefreshCw,
  Printer,
  CheckCircle,
  Check,
  BookOpen,
  Sliders,
  Building2,
  Search,
} from 'lucide-react';
import {
  ClassGrade,
  QuestionPaper,
  ExamCategory,
  UserProfile,
  MarkDistributionSlot,
  QuestionType,
} from '../../../types';
import {
  smartExamService,
  PRIMARY_CLASSES,
  SECONDARY_CLASSES,
} from '../../../services/smartExamService';
import { ZILA_VM_SCHOOL_NAMES } from '../../../data/boguraZilaSyllabus2026';
import { normalizeMarkDistribution, toBnNumber } from '../../../services/syllabusBlueprintEngine';
import { OfflineExamPaperModal } from '../../common/OfflineExamPaperModal';
import { DocumentWatermark } from '../../common/DocumentWatermark';

interface AiQuestionGeneratorTabProps {
  currentUser?: UserProfile | null;
  onRequireLogin?: (reason?: string) => void;
  embeddedInStudio?: boolean;
}

const ALL_CLASSES: ClassGrade[] = [...PRIMARY_CLASSES, ...SECONDARY_CLASSES];

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'বহুনির্বাচনি (MCQ)',
  true_false: 'সত্য / মিথ্যা নির্ণয়',
  fill_in_blank: 'শূন্যস্থান পূরণ',
  fill_in_the_blanks: 'শূন্যস্থান পূরণ',
  very_short: 'অতি সংক্ষিপ্ত প্রশ্ন',
  short_answer: 'সংক্ষিপ্ত প্রশ্ন',
  descriptive: 'বর্ণনামূলক প্রশ্ন',
  broad_question: 'বড় প্রশ্ন (দীর্ঘ উত্তর)',
  creative: 'সৃজনশীল / রচনামূলক',
  creative_stem: 'সৃজনশীল উদ্দীপক',
  math_problem: 'গাণিতিক সমস্যা সমাধান',
  geometry_drawing: 'জ্যামিতি অঙ্কন ও প্রমাণ',
  geometry_draw: 'জ্যামিতি অঙ্কন ও প্রমাণ',
  matching: 'মিলকরণ (Matching)',
  word_meaning: 'শব্দার্থ ও বাক্যগঠন',
  paragraph: 'অনুচ্ছেদ / Paragraph',
  poem: 'কবিতা ও ভাবসম্প্রসারণ',
  explanatory: 'ব্যাখ্যামূলক প্রশ্ন',
  physics_math: 'পদার্থবিজ্ঞান গাণিতিক সমস্যা',
  chemistry_reaction: 'রাসায়নিক বিক্রিয়া ও সমীকরণ',
  diagram_labeling: 'চিত্র অঙ্কন ও চিহ্নিতকরণ',
};

export const AiQuestionGeneratorTab: React.FC<AiQuestionGeneratorTabProps> = ({
  currentUser = null,
  onRequireLogin,
  embeddedInStudio = false,
}) => {
  const canPublishLive = Boolean(
    currentUser &&
      (currentUser.role === 'master_super_admin' ||
        currentUser.role === 'super_admin' ||
        currentUser.role === 'teacher' ||
        currentUser.role === 'section_admin_studio')
  );
  const effectiveActor: UserProfile = currentUser || {
    id: 'guest-teacher-preview',
    name: 'শিক্ষক প্রিভিউ',
    email: '',
    phone: '',
    role: 'teacher',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const [schoolProfile, setSchoolProfile] = useState<string>('সাধারণ একাডেমি');
  const [academicYear, setAcademicYear] = useState<string>('2026');
  const [selectedClass, setSelectedClass] = useState<ClassGrade>('Class Three');
  const [, setSyncTick] = useState(0);

  useEffect(() => {
    return smartExamService.subscribe(() => setSyncTick((t) => t + 1));
  }, []);

  const activeSchoolParam = schoolProfile === 'সাধারণ একাডেমি' ? undefined : schoolProfile;
  const availableSubjects = smartExamService.getSubjectsCatalogForClass(selectedClass, activeSchoolParam);
  const [selectedSubject, setSelectedSubject] = useState<string>(availableSubjects[0] || 'প্রাথমিক গণিত');
  const [examCategory, setExamCategory] = useState<ExamCategory>('বার্ষিক পরীক্ষা');
  const [examFormat, setExamFormat] = useState<'Both' | 'Online' | 'Offline'>('Both');
  const [totalMarks, setTotalMarks] = useState<number>(50);
  const [durationMins, setDurationMins] = useState<number>(45);
  const [autoPublish, setAutoPublish] = useState<boolean>(canPublishLive);
  const [customTitle, setCustomTitle] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [chapterSearch, setChapterSearch] = useState('');

  const availableYears = Array.from(
    new Set(['2026', '2027', ...smartExamService.getSyllabuses().map((s) => s.academicYear).filter(Boolean)])
  );

  useEffect(() => {
    const subs = smartExamService.getSubjectsCatalogForClass(selectedClass, activeSchoolParam);
    if (subs.length > 0 && !subs.includes(selectedSubject)) {
      setSelectedSubject(subs[0]);
    }
  }, [selectedClass, schoolProfile, availableSubjects.length]);

  // Syllabus & Mark Distribution state
  const [onlineSlots, setOnlineSlots] = useState<MarkDistributionSlot[]>(() =>
    smartExamService.getMarkDistributionForSubject('Class Three', availableSubjects[0] || 'প্রাথমিক গণিত', 'Online', 50)
  );
  const [offlineSlots, setOfflineSlots] = useState<MarkDistributionSlot[]>(() =>
    smartExamService.getMarkDistributionForSubject('Class Three', availableSubjects[0] || 'প্রাথমিক গণিত', 'Offline', 50)
  );
  const [showBlueprintEditor, setShowBlueprintEditor] = useState(false);

  // Generation status & generated papers
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedPapers, setGeneratedPapers] = useState<QuestionPaper[]>([]);
  const [activePaperIndex, setActivePaperIndex] = useState<number>(0);
  const [activeSetTab, setActiveSetTab] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [showAnswerKey, setShowAnswerKey] = useState(true);

  // Print Modal
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  const activeSyllabus = smartExamService.getOrEnsureSyllabus(
    selectedClass,
    selectedSubject,
    activeSchoolParam,
    academicYear
  );
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>(() =>
    activeSyllabus.chapters.map((c) => c.id)
  );

  useEffect(() => {
    setSelectedChapterIds(activeSyllabus.chapters.map((c) => c.id));
    setChapterSearch('');
  }, [activeSyllabus.id]);

  const totalSectionsCount = activeSyllabus.chapters.reduce((sum, ch) => sum + (ch.lessons?.length || 1), 0);

  useEffect(() => {
    setOnlineSlots(
      smartExamService.getMarkDistributionForSubject(selectedClass, selectedSubject, 'Online', totalMarks, activeSchoolParam)
    );
    setOfflineSlots(
      smartExamService.getMarkDistributionForSubject(selectedClass, selectedSubject, 'Offline', totalMarks, activeSchoolParam)
    );
  }, [selectedClass, selectedSubject, totalMarks, schoolProfile]);

  const handleClassChange = (grade: ClassGrade) => {
    setSelectedClass(grade);
    const subs = smartExamService.getSubjectsCatalogForClass(grade, activeSchoolParam);
    if (subs.length > 0) setSelectedSubject(subs[0]);
  };

  const handleSlotChange = (
    fmt: 'Online' | 'Offline',
    slotId: string,
    field: 'questionCount' | 'marksPerQuestion' | 'questionType',
    val: number | QuestionType
  ) => {
    const updater = (prev: MarkDistributionSlot[]) =>
      prev.map((s) => {
        if (s.id !== slotId) return s;
        if (field === 'questionType') {
          const qt = val as QuestionType;
          const nextMarks =
            qt === 'creative' || qt === 'creative_stem'
              ? s.marksPerQuestion < 4
                ? 10
                : s.marksPerQuestion
              : qt === 'broad_question'
                ? s.marksPerQuestion < 4
                  ? 5
                  : s.marksPerQuestion
                : qt === 'geometry_draw' || qt === 'geometry_drawing' || qt === 'descriptive'
                  ? s.marksPerQuestion < 3
                    ? 4
                    : s.marksPerQuestion
                  : qt === 'mcq' || qt === 'true_false' || qt === 'fill_in_blank' || qt === 'fill_in_the_blanks' || qt === 'very_short'
                    ? 1
                    : s.marksPerQuestion;
          return {
            ...s,
            questionType: qt,
            labelBn: QUESTION_TYPE_LABELS[qt] || qt,
            marksPerQuestion: nextMarks,
            totalMarks: s.questionCount * nextMarks,
          };
        }
        const nextCount = field === 'questionCount' ? Math.max(0, Math.round(Number(val))) : s.questionCount;
        const nextMarks = field === 'marksPerQuestion' ? Math.max(1, Math.round(Number(val))) : s.marksPerQuestion;
        return {
          ...s,
          questionCount: nextCount,
          marksPerQuestion: nextMarks,
          totalMarks: nextCount * nextMarks,
        };
      });

    if (fmt === 'Online') setOnlineSlots(updater);
    else setOfflineSlots(updater);
  };

  const handleAddBlueprintSlot = (fmt: 'Online' | 'Offline', presetType: QuestionType) => {
    const mpq =
      presetType === 'creative' || presetType === 'creative_stem'
        ? 10
        : presetType === 'broad_question'
          ? 5
          : presetType === 'geometry_draw' || presetType === 'descriptive'
            ? 4
            : presetType === 'short_answer'
              ? 2
              : 1;
    const count =
      presetType === 'creative' || presetType === 'broad_question' || presetType === 'geometry_draw'
        ? 2
        : 5;
    const newSlot: MarkDistributionSlot = {
      id: `slot-${fmt.toLowerCase()}-${presetType}-${Date.now()}`,
      questionType: presetType,
      labelBn: QUESTION_TYPE_LABELS[presetType] || presetType,
      questionCount: count,
      marksPerQuestion: mpq,
      totalMarks: count * mpq,
    };
    if (fmt === 'Online') setOnlineSlots((prev) => [...prev, newSlot]);
    else setOfflineSlots((prev) => [...prev, newSlot]);
  };

  const handleRemoveBlueprintSlot = (fmt: 'Online' | 'Offline', slotId: string) => {
    if (fmt === 'Online') setOnlineSlots((prev) => prev.filter((s) => s.id !== slotId));
    else setOfflineSlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const handleApplyQuickPreset = (
    preset: 'board_100_cq' | 'model_50_cq' | 'written_50_broad'
  ) => {
    const onlineStandard50: MarkDistributionSlot[] = [
      { id: 'pre-on-mcq', questionType: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', questionCount: 25, marksPerQuestion: 1, totalMarks: 25 },
      { id: 'pre-on-short', questionType: 'short_answer', labelBn: 'সংক্ষিপ্ত প্রশ্ন', questionCount: 5, marksPerQuestion: 3, totalMarks: 15 },
      { id: 'pre-on-cq', questionType: 'creative', labelBn: 'সৃজনশীল / রচনামূলক', questionCount: 1, marksPerQuestion: 10, totalMarks: 10 },
    ];
    if (preset === 'board_100_cq') {
      setTotalMarks(100);
      setDurationMins(180);
      setOnlineSlots([
        { id: 'pre-on-100-mcq', questionType: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', questionCount: 30, marksPerQuestion: 1, totalMarks: 30 },
        { id: 'pre-on-100-cq', questionType: 'creative', labelBn: 'সৃজনশীল / রচনামূলক', questionCount: 7, marksPerQuestion: 10, totalMarks: 70 },
      ]);
      setOfflineSlots([
        { id: 'pre-of-100-mcq', questionType: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', questionCount: 30, marksPerQuestion: 1, totalMarks: 30 },
        { id: 'pre-of-100-cq', questionType: 'creative', labelBn: 'সৃজনশীল / রচনামূলক', questionCount: 7, marksPerQuestion: 10, totalMarks: 70 },
      ]);
      setShowBlueprintEditor(true);
      setStatusMessage('১০০ নম্বরের বোর্ড স্ট্যান্ডার্ড মানবণ্টন (৭টি সৃজনশীল + ৩০টি MCQ) সেট করা হয়েছে।');
    } else if (preset === 'model_50_cq') {
      setTotalMarks(50);
      setDurationMins(60);
      setOnlineSlots(onlineStandard50);
      setOfflineSlots([
        { id: 'pre-of-50-mcq', questionType: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', questionCount: 20, marksPerQuestion: 1, totalMarks: 20 },
        { id: 'pre-of-50-cq', questionType: 'creative', labelBn: 'সৃজনশীল / রচনামূলক', questionCount: 3, marksPerQuestion: 10, totalMarks: 30 },
      ]);
      setShowBlueprintEditor(true);
      setStatusMessage('৫০ নম্বরের মডেল টেস্ট মানবণ্টন (অফলাইন: ৩টি সৃজনশীল + ২০ MCQ) সেট করা হয়েছে।');
    } else {
      setTotalMarks(50);
      setDurationMins(60);
      setOnlineSlots([
        { id: 'pre-on-wr-mcq', questionType: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', questionCount: 20, marksPerQuestion: 1, totalMarks: 20 },
        { id: 'pre-on-wr-fill', questionType: 'fill_in_the_blanks', labelBn: 'শূন্যস্থান পূরণ', questionCount: 10, marksPerQuestion: 1, totalMarks: 10 },
        { id: 'pre-on-wr-broad', questionType: 'broad_question', labelBn: 'বড় প্রশ্ন (দীর্ঘ উত্তর)', questionCount: 4, marksPerQuestion: 5, totalMarks: 20 },
      ]);
      setOfflineSlots([
        { id: 'pre-of-wr-broad', questionType: 'broad_question', labelBn: 'বড় প্রশ্ন (দীর্ঘ উত্তর)', questionCount: 4, marksPerQuestion: 5, totalMarks: 20 },
        { id: 'pre-of-wr-desc', questionType: 'descriptive', labelBn: 'বর্ণনামূলক প্রশ্ন', questionCount: 3, marksPerQuestion: 4, totalMarks: 12 },
        { id: 'pre-of-wr-short', questionType: 'short_answer', labelBn: 'সংক্ষিপ্ত প্রশ্ন', questionCount: 4, marksPerQuestion: 2, totalMarks: 8 },
        { id: 'pre-of-wr-vshort', questionType: 'very_short', labelBn: 'অতি সংক্ষিপ্ত প্রশ্ন', questionCount: 10, marksPerQuestion: 1, totalMarks: 10 },
      ]);
      setShowBlueprintEditor(true);
      setStatusMessage('৫০ নম্বরের লিখিত মানবণ্টন (বড় প্রশ্ন, বর্ণনামূলক, সংক্ষিপ্ত ও অতি সংক্ষিপ্ত) সেট করা হয়েছে।');
    }
  };

  const handleSaveBlueprint = () => {
    if (!canPublishLive) {
      if (onRequireLogin) {
        onRequireLogin('সিলেবাসের মানবণ্টন স্থায়ীভাবে সংরক্ষণ করতে অনুগ্রহ করে লগইন করুন।');
      } else {
        setStatusMessage('স্থায়ীভাবে সংরক্ষণ করতে শিক্ষক বা অ্যাডমিন অ্যাকাউন্টে লগইন করুন।');
      }
      return;
    }
    smartExamService.saveSubjectMarkDistribution(selectedClass, selectedSubject, 'Online', onlineSlots, effectiveActor, activeSchoolParam);
    smartExamService.saveSubjectMarkDistribution(selectedClass, selectedSubject, 'Offline', offlineSlots, effectiveActor, activeSchoolParam);
    setStatusMessage(`${selectedClass} - ${selectedSubject} (${schoolProfile}) এর অনলাইন ও অফলাইন মানবণ্টন সিলেবাসে স্থায়ীভাবে সংরক্ষিত হয়েছে!`);
  };

  // 1-Click Generate Question Paper(s)
  const handleGenerate = () => {
    if (selectedChapterIds.length === 0) {
      setStatusMessage('অনুগ্রহ করে কমপক্ষে ১টি অধ্যায়ে টিকচিহ্ন দিয়ে প্রশ্ন তৈরি করুন।');
      return;
    }
    const shouldAutoPublishNow = autoPublish && canPublishLive;
    setIsGenerating(true);
    setTimeout(() => {
      const formats: ('Online' | 'Offline')[] =
        examFormat === 'Both' ? ['Online', 'Offline'] : [examFormat];
      const isZilaTarget =
        !!activeSchoolParam && ZILA_VM_SCHOOL_NAMES.includes(activeSchoolParam as any);

      const results = formats.map((fmt) => {
        const rawSlots = fmt === 'Online' ? onlineSlots : offlineSlots;
        const slotSum = rawSlots.reduce((s, item) => s + item.questionCount * item.marksPerQuestion, 0);
        const normalizedSlots = normalizeMarkDistribution(
          rawSlots,
          slotSum > 0 ? slotSum : Number(totalMarks),
          fmt,
          selectedSubject,
          selectedClass
        );

        return smartExamService.generateQuestionPaper(
          {
            classGrade: selectedClass,
            subject: selectedSubject,
            academicYear,
            category: examCategory,
            examType: fmt,
            totalMarks: slotSum > 0 ? slotSum : Number(totalMarks),
            durationMinutes: fmt === 'Online' ? Number(durationMins) : Math.max(45, Number(durationMins)),
            title: customTitle.trim()
              ? `${customTitle.trim()} (${fmt === 'Online' ? 'অনলাইন' : 'অফলাইন'})`
              : undefined,
            generationMode: shouldAutoPublishNow ? 'Fully Automatic' : 'Draft Generation',
            publishMode: shouldAutoPublishNow ? 'MODE A – FULL AUTO' : 'MODE B – TEACHER APPROVAL',
            autoPublish: shouldAutoPublishNow,
            enforceAllChapters: selectedChapterIds.length === activeSyllabus.chapters.length,
            markDistribution: normalizedSlots,
            generatedBy: effectiveActor.name,
            syllabusId: activeSyllabus.id,
            selectedChapterIds,
            schoolName: activeSchoolParam || activeSyllabus.schoolName,
            cornerTag: isZilaTarget ? 'zila-vm' : 'general',
            persistNewBankQuestions: canPublishLive && !isZilaTarget,
          },
          effectiveActor
        );
      });

      setGeneratedPapers(results);
      setActivePaperIndex(0);
      setActiveSetTab('A');
      setIsGenerating(false);
      setStatusMessage(
        `${selectedClass}-এর ${selectedSubject} (${examCategory}) বিষয়ের নির্বাচিত ${toBnNumber(
          selectedChapterIds.length
        )}টি অধ্যায় থেকে ${toBnNumber(results[0]?.totalMarks || totalMarks)} নম্বরের ${
          results.length === 2 ? 'অনলাইন ও অফলাইন উভয়' : results[0]?.examType === 'Online' ? 'অনলাইন' : 'অফলাইন'
        } প্রশ্নপত্র তৈরি ${shouldAutoPublishNow ? 'ও স্বয়ংক্রিয়ভাবে পাবলিশ' : '(ড্রাফট প্রিভিউ ও প্রিন্ট প্রস্তুত)'} সম্পন্ন হয়েছে!`
      );
    }, 350);
  };

  const generatedPaper = generatedPapers[activePaperIndex] || null;

  const handleSaveAndPublish = () => {
    if (!generatedPaper) return;
    if (!canPublishLive) {
      if (onRequireLogin) {
        onRequireLogin('প্রশ্নপত্রটি মূল সাইটে লাইভ পাবলিশ করতে লগইন করুন।');
      } else {
        setStatusMessage('মূল সাইটে লাইভ পাবলিশ করতে লগইন করুন।');
      }
      return;
    }
    smartExamService.publishQuestionPaper(generatedPaper.id, effectiveActor);
    const refreshed = smartExamService.getQuestionPaperById(generatedPaper.id);
    if (refreshed) {
      setGeneratedPapers((prev) => prev.map((p) => (p.id === refreshed.id ? refreshed : p)));
    }
    setStatusMessage(
      `প্রশ্নপত্র #${generatedPaper.paperCode || generatedPaper.id.slice(-6)} সফলভাবে পাবলিশ হয়েছে! শিক্ষার্থীরা এখন পরীক্ষা দিতে পারবে।`
    );
  };

  const currentSet = generatedPaper?.sets[activeSetTab];
  const onlineSum = onlineSlots.reduce((s, x) => s + x.questionCount * x.marksPerQuestion, 0);
  const offlineSum = offlineSlots.reduce((s, x) => s + x.questionCount * x.marksPerQuestion, 0);

  return (
    <div className={`${embeddedInStudio ? 'bg-white p-5 sm:p-7 rounded-2xl border-2 border-blue-200' : 'bg-white p-6 sm:p-8 rounded-3xl border border-slate-200'} shadow-xs space-y-6 text-left`}>
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-slate-100 gap-4">
        <div>
          <p className="text-xs font-bold text-red-700 mb-1">
            ১-ক্লিক সিলেবাস ও মানবণ্টন অটো জেনারেটর (অনলাইন ও অফলাইন)
          </p>
          <h3 className="text-xl font-black text-slate-900">
            সিলেবাস থেকে দ্রুত ৪ সেট (A, B, C, D) প্রশ্নপত্র তৈরি করুন
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            প্রতিটি অধ্যায়-পরিচ্ছেদ থেকে আনুপাতিক হারে সৃজনশীল (উদ্দীপক + ক, খ, গ, ঘ), বড় প্রশ্ন ও MCQ তৈরি ও প্রিন্ট করুন
          </p>
        </div>

        {/* One-Click Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleApplyQuickPreset('model_50_cq')}
            className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-900 cursor-pointer"
          >
            প্রিসেট: ৫০ নম্বর (সৃজনশীল + MCQ)
          </button>
          <button
            type="button"
            onClick={() => handleApplyQuickPreset('written_50_broad')}
            className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-bold text-orange-900 cursor-pointer"
          >
            প্রিসেট: ৫০ নম্বর লিখিত (বড় প্রশ্ন)
          </button>
          <button
            type="button"
            onClick={() => handleApplyQuickPreset('board_100_cq')}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-800 cursor-pointer"
          >
            প্রিসেট: ১০০ নম্বর বোর্ড (৭ CQ + ৩০ MCQ)
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-bold text-emerald-800 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </span>
          <button type="button" onClick={() => setStatusMessage(null)} className="text-emerald-700 hover:text-emerald-950 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Generator Configuration Form */}
      <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200 space-y-5">
        <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
          <Award className="w-4 h-4 text-red-600" />
          <span>ধাপ ১: শ্রেণি, বিষয়, মাধ্যম ও পরীক্ষার সময় নির্ধারণ করুন</span>
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">শিক্ষাবর্ষ</label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-bold text-slate-900"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {toBnNumber(yr)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-red-600" />
              <span>প্রতিষ্ঠান / সিলেবাস প্রোফাইল</span>
            </label>
            <select
              value={schoolProfile}
              onChange={(e) => setSchoolProfile(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-bold text-slate-900"
            >
              <option value="সাধারণ একাডেমি">সাধারণ একাডেমি</option>
              {ZILA_VM_SCHOOL_NAMES.map((sch) => (
                <option key={sch} value={sch}>
                  {sch}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">শ্রেণি (৩য়-১০ম)</label>
            <select
              value={selectedClass}
              onChange={(e) => handleClassChange(e.target.value as ClassGrade)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-bold"
            >
              {ALL_CLASSES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">পাঠ্য বিষয় (কাস্টমসহ)</label>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-bold text-red-700"
            >
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">পরীক্ষার ক্যাটাগরি</label>
            <select
              value={examCategory}
              onChange={(e) => setExamCategory(e.target.value as ExamCategory)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-medium"
            >
              <option value="সাপ্তাহিক টেস্ট">সাপ্তাহিক টেস্ট (Weekly Test)</option>
              <option value="মাসিক মূল্যায়ন">মাসিক মূল্যায়ন (Monthly)</option>
              <option value="মডেল টেস্ট">মডেল টেস্ট (Model Test)</option>
              <option value="অর্ধ-বার্ষিক পরীক্ষা">অর্ধ-বার্ষিক পরীক্ষা (Half-Yearly)</option>
              <option value="বার্ষিক পরীক্ষা">বার্ষিক পরীক্ষা (Annual Exam)</option>
              <option value="Cadet_Admission_Test">ক্যাডেট কলেজ ভর্তি মডেল টেস্ট</option>
              <option value="SSC_Model_Test">এসএসসি বিশেষ মডেল টেস্ট (SSC Special)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">পরীক্ষার মাধ্যম</label>
            <select
              value={examFormat}
              onChange={(e) => setExamFormat(e.target.value as 'Both' | 'Online' | 'Offline')}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-bold text-emerald-700"
            >
              <option value="Both">অনলাইন ও অফলাইন উভয়</option>
              <option value="Online">শুধু অনলাইন (অটো গ্রেডিং)</option>
              <option value="Offline">শুধু অফলাইন (সৃজনশীল ও প্রিন্ট)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">পূর্ণমান (ডিফল্ট ৫০) ও সময়</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="10"
                max="100"
                value={totalMarks}
                onChange={(e) => setTotalMarks(Number(e.target.value))}
                className="w-full px-2 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-mono text-center font-bold"
                placeholder="মার্কস"
              />
              <input
                type="number"
                min="10"
                max="180"
                value={durationMins}
                onChange={(e) => setDurationMins(Number(e.target.value))}
                className="w-full px-2 py-2 bg-white border border-slate-200 rounded-xl outline-hidden focus:border-red-500 font-mono text-center"
                placeholder="মিনিট"
              />
            </div>
          </div>
        </div>

        {/* Active Syllabus Coverage & মানবণ্টন Summary Strip */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                <BookOpen className="w-4 h-4 text-red-600" />
                <span>সিলেবাস কভারেজ: {toBnNumber(activeSyllabus.chapters.length)}টি অধ্যায় · {toBnNumber(totalSectionsCount)}টি পরিচ্ছেদ</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[11px]">
                অনলাইন মানবণ্টন: {toBnNumber(onlineSum)} নম্বর
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-bold text-[11px]">
                অফলাইন মানবণ্টন: {toBnNumber(offlineSum)} নম্বর
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedChapterIds(activeSyllabus.chapters.map((c) => c.id))}
                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold rounded-lg cursor-pointer"
              >
                সব অধ্যায় নির্বাচন
              </button>
              <button
                type="button"
                onClick={() => setSelectedChapterIds([])}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
              >
                সব বাতিল
              </button>
              <button
                type="button"
                onClick={() => setShowBlueprintEditor(!showBlueprintEditor)}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer self-start"
              >
                <Sliders className="w-3.5 h-3.5 text-red-600" />
                <span>{showBlueprintEditor ? 'মানবণ্টন এডিটর বন্ধ করুন' : 'মানবণ্টন দেখুন ও কাস্টমাইজ করুন'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-bold text-slate-700">
              টিকচিহ্ন দিয়ে অধ্যায় নির্বাচন করুন ({toBnNumber(selectedChapterIds.length)} / {toBnNumber(activeSyllabus.chapters.length)}টি নির্বাচিত):
            </span>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={chapterSearch}
                onChange={(e) => setChapterSearch(e.target.value)}
                placeholder="অধ্যায় বা পাঠ খুঁজুন..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
            {activeSyllabus.chapters
              .filter((ch) => {
                const q = chapterSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  ch.title.toLowerCase().includes(q) ||
                  (ch.lessons || []).some((l) => l.title.toLowerCase().includes(q))
                );
              })
              .map((ch) => {
                const isChecked = selectedChapterIds.includes(ch.id);
                return (
                  <label
                    key={ch.id}
                    className={`p-2.5 rounded-xl border text-[11px] space-y-1 cursor-pointer transition-colors ${
                      isChecked
                        ? 'bg-red-50/40 border-red-300 shadow-2xs'
                        : 'bg-slate-50 border-slate-200 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 font-bold text-slate-800">
                      <span className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectedChapterIds((prev) =>
                              checked
                                ? Array.from(new Set([...prev, ch.id]))
                                : prev.filter((id) => id !== ch.id)
                            );
                          }}
                          className="w-3.5 h-3.5 mt-0.5 accent-red-600 shrink-0"
                        />
                        <span className="leading-snug">
                          অধ্যায় {toBnNumber(ch.chapterNo)}: {ch.title}
                        </span>
                      </span>
                      {ch.pageRange && (
                        <span className="font-mono text-[10px] text-red-700 shrink-0">পৃষ্ঠা {ch.pageRange}</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 truncate pl-5">
                      {ch.lessons?.map((l) => l.topics?.map((t) => t.title).join(', ') || l.title).filter(Boolean).join(' · ') || `${toBnNumber(ch.lessons?.length || 1)} পরিচ্ছেদ`}
                    </p>
                  </label>
                );
              })}
          </div>

          {showBlueprintEditor && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
              {([
                { key: 'Online' as const, title: 'অনলাইন ৫০ নম্বরের মানবণ্টন', slots: onlineSlots, sum: onlineSum },
                { key: 'Offline' as const, title: 'অফলাইন ৫০ নম্বরের মানবণ্টন', slots: offlineSlots, sum: offlineSum },
              ]).map((group) => (
                <div key={group.key} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span>{group.title}</span>
                    <span className={`font-mono ${group.sum === totalMarks ? 'text-emerald-700' : 'text-red-600'}`}>
                      মোট: {toBnNumber(group.sum)} নম্বর
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {group.slots.map((slot) => (
                      <div key={slot.id} className="grid grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-slate-200">
                        <select
                          value={slot.questionType}
                          onChange={(e) =>
                            handleSlotChange(group.key, slot.id, 'questionType', e.target.value as QuestionType)
                          }
                          className="col-span-5 px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px] font-semibold text-slate-800"
                        >
                          {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((qt) => (
                            <option key={qt} value={qt}>
                              {QUESTION_TYPE_LABELS[qt]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={slot.questionCount}
                          onChange={(e) => handleSlotChange(group.key, slot.id, 'questionCount', Number(e.target.value))}
                          className="col-span-2 px-1 py-1 bg-slate-50 border border-slate-200 rounded text-center font-mono font-bold"
                          title="প্রশ্ন সংখ্যা"
                        />
                        <span className="col-span-1 text-center text-slate-400">×</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={slot.marksPerQuestion}
                          onChange={(e) => handleSlotChange(group.key, slot.id, 'marksPerQuestion', Number(e.target.value))}
                          className="col-span-2 px-1 py-1 bg-slate-50 border border-slate-200 rounded text-center font-mono font-bold"
                          title="প্রতি প্রশ্নের মান"
                        />
                        <span className="col-span-1 text-right font-mono font-bold text-slate-800">
                          {slot.questionCount * slot.marksPerQuestion}
                        </span>
                        {group.slots.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveBlueprintSlot(group.key, slot.id)}
                            className="col-span-1 text-center text-red-500 hover:text-red-700 font-bold cursor-pointer"
                            title="সারি মুছুন"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(
                      [
                        { type: 'fill_in_the_blanks', label: '+ শূন্যস্থান' },
                        { type: 'true_false', label: '+ সত্য/মিথ্যা' },
                        { type: 'very_short', label: '+ অতি সংক্ষিপ্ত' },
                        { type: 'short_answer', label: '+ সংক্ষিপ্ত' },
                        { type: 'descriptive', label: '+ বর্ণনামূলক' },
                        { type: 'broad_question', label: '+ বড় প্রশ্ন' },
                        { type: 'geometry_draw', label: '+ জ্যামিতি' },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.type}
                        type="button"
                        onClick={() => handleAddBlueprintSlot(group.key, btn.type)}
                        className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-red-300 hover:bg-red-50 text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <div className="md:col-span-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveBlueprint}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  কাস্টম মানবণ্টন সিলেবাসে সেভ করুন
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <label className="font-semibold text-slate-700 block mb-1 text-xs">
              কাস্টম প্রশ্নপত্র শিরোনাম (ঐচ্ছিক)
            </label>
            <input
              type="text"
              placeholder="ফাঁকা রাখলে স্বয়ংক্রিয়ভাবে শ্রেণি, বিষয় ও পূর্ণমানের শিরোনাম তৈরি হবে..."
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-hidden focus:border-red-500"
            />
          </div>

          <label className="flex items-center gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-900 cursor-pointer md:mt-5">
            <input
              type="checkbox"
              checked={autoPublish && canPublishLive}
              onChange={(e) => {
                if (!canPublishLive && e.target.checked) {
                  if (onRequireLogin) {
                    onRequireLogin('মূল সাইটে স্বয়ংক্রিয় পাবলিশ চালু করতে অনুগ্রহ করে লগইন করুন।');
                  }
                  return;
                }
                setAutoPublish(e.target.checked);
              }}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>
              {canPublishLive
                ? 'তৈরি হওয়ার সাথে সাথেই স্বয়ংক্রিয়ভাবে সরাসরি পাবলিশ করুন (অটো-পাবলিশ)'
                : 'অটো-পাবলিশ (প্রিভিউ ও প্রিন্টের পাশাপাশি মূল সাইটে পাবলিশ করতে লগইন প্রয়োজন)'}
            </span>
          </label>
        </div>

        {/* 1-Click Generate Button */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>সিলেবাসের প্রতিটি অধ্যায়-পরিচ্ছেদ বণ্টন, সৃজনশীল উদ্দীপক ও র‍্যান্ডম ৪-সেট বিন্যাস সক্রিয়</span>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="w-full sm:w-auto px-8 py-3.5 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-black text-sm rounded-2xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2.5"
          >
            <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
            <span>
              {isGenerating
                ? 'প্রশ্নপত্র তৈরি হচ্ছে...'
                : canPublishLive && autoPublish
                  ? `১-ক্লিকে ${toBnNumber(totalMarks)} নম্বরের প্রশ্নপত্র তৈরি ও পাবলিশ করুন`
                  : `১-ক্লিকে ${toBnNumber(totalMarks)} নম্বরের প্রশ্নপত্র তৈরি ও প্রিভিউ করুন`}
            </span>
          </button>
        </div>
      </div>

      {/* Format Switcher when Both Online & Offline were generated */}
      {generatedPapers.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700">জেনারেটেড প্রশ্নপত্র প্রিভিউ:</span>
          {generatedPapers.map((gp, idx) => (
            <button
              key={gp.id}
              type="button"
              onClick={() => {
                setActivePaperIndex(idx);
                setActiveSetTab('A');
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                activePaperIndex === idx
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {gp.examType === 'Online' ? 'অনলাইন পরীক্ষা' : 'অফলাইন প্রিন্ট প্রশ্ন'} ({toBnNumber(gp.totalMarks)} নম্বর · {gp.status === 'Published' ? 'পাবলিশড' : 'ড্রাফট'})
            </button>
          ))}
        </div>
      )}

      {/* Generated Paper Preview with Sets A, B, C, D */}
      {generatedPaper && (
        <div className="relative overflow-hidden p-6 bg-slate-50 rounded-3xl border-2 border-red-300 space-y-6 animate-fadeIn">
          <DocumentWatermark />
          {/* Paper Meta Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                <span className="font-mono font-bold text-red-600 px-2 py-0.5 rounded bg-red-100">
                  {generatedPaper.uniqueExamCode}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold">
                  {generatedPaper.examType === 'Online' ? 'অনলাইন CBT' : 'অফলাইন প্রিন্ট'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    generatedPaper.status === 'Published'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {generatedPaper.status === 'Published' ? '✓ অটো-পাবলিশড' : 'ড্রাফট'}
                </span>
                <span className="font-bold text-slate-700">{generatedPaper.classGrade} · {generatedPaper.subject}</span>
                <span className="text-slate-600 font-mono">পূর্ণমান: {generatedPaper.totalMarks} · সময়: {generatedPaper.durationMinutes} মিনিট</span>
              </div>
              <h4 className="text-lg font-black text-slate-900">{generatedPaper.title}</h4>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsPrintModalOpen(true)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5 text-amber-300" />
                <span>প্রিন্ট প্রিভিউ / PDF</span>
              </button>

              {generatedPaper.status !== 'Published' && (
                <button
                  onClick={handleSaveAndPublish}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>পাবলিশ নিশ্চিত করুন</span>
                </button>
              )}
            </div>
          </div>

          {/* Chapter & Section Breakdown Summary */}
          {generatedPaper.chapterBreakdown && generatedPaper.chapterBreakdown.length > 0 && (
            <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  অধ্যায় ও পরিচ্ছেদ অনুযায়ী ৫০ নম্বরের বণ্টন ({toBnNumber(generatedPaper.chapterBreakdown.length)}টি অধ্যায় কভারড):
                </span>
                <span className="font-mono font-bold text-emerald-700">
                  মোট {toBnNumber(generatedPaper.totalMarks)} নম্বর
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {generatedPaper.chapterBreakdown.map((cb) => (
                  <div key={cb.chapterNo} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between font-bold text-slate-800">
                      <span className="truncate">অধ্যায় {toBnNumber(cb.chapterNo)}: {cb.chapterTitle}</span>
                      <span className="font-mono text-red-700 shrink-0 ml-2">{toBnNumber(cb.totalMarks)} নম্বর</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {toBnNumber(cb.questionCount)}টি প্রশ্ন · পরিচ্ছেদ: {cb.sectionTitles.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
              {generatedPaper.topicIds && generatedPaper.topicIds.length > 0 && (
                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                  <strong>সিলেবাসের অন্তর্ভুক্ত সকল বিষয় ({toBnNumber(generatedPaper.topicIds.length)}টি):</strong>{' '}
                  {generatedPaper.topicIds.join(' · ')}
                </div>
              )}
            </div>
          )}

          {/* Sets Tabs (A, B, C, D) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700">উপলব্ধ সেট প্রিভিউ:</span>
              {(['A', 'B', 'C', 'D'] as const).map((setName) => (
                <button
                  key={setName}
                  onClick={() => setActiveSetTab(setName)}
                  className={`px-4 py-1.5 rounded-xl font-mono font-bold text-xs transition-all cursor-pointer ${
                    activeSetTab === setName
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  সেট {setName}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAnswerKey(!showAnswerKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  showAnswerKey
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {showAnswerKey ? '✓ শিক্ষক উত্তরমালা লুকান' : 'শিক্ষক উত্তরমালা দেখুন'}
              </button>
            </div>
          </div>

          {/* Current Set Questions Display */}
          {currentSet && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>সেট {activeSetTab} এ মোট <strong>{currentSet.questions.length} টি প্রশ্ন</strong> অন্তর্ভুক্ত (মোট {generatedPaper.totalMarks} নম্বর)</span>
                <span className="font-mono">র‍্যান্ডম বিন্যাস: সেট {activeSetTab}-২০২৬</span>
              </div>

              <div className="space-y-3">
                {currentSet.questions.map((q, qidx) => (
                  <div
                    key={q.id}
                    className="p-4 bg-white rounded-2xl border border-slate-200 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                            অধ্যায় {toBnNumber(q.chapterNo)}: {q.chapterTitle}
                          </span>
                          {q.sectionTitle && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-bold">
                              {q.sectionTitle}
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-slate-900 text-sm block whitespace-pre-line">
                          প্রশ্ন {qidx + 1}. {q.questionText}
                        </span>
                      </div>
                      <span className="font-mono text-slate-500 font-bold shrink-0">[{q.marks} মার্ক]</span>
                    </div>

                    {q.diagramUrl && (
                      <div className="py-1">
                        <img
                          src={q.diagramUrl}
                          alt="জ্যামিতিক চিত্র"
                          className="max-h-36 object-contain border border-slate-200 rounded-lg bg-white p-1"
                        />
                      </div>
                    )}

                    {q.subQuestions && q.subQuestions.length > 0 && (
                      <div className="pl-4 pt-1 space-y-1.5 border-l-2 border-red-200">
                        {q.subQuestions.map((sq, sidx) => (
                          <div key={sq.id || sidx} className="flex items-start justify-between gap-3 text-xs text-slate-800">
                            <span className="leading-relaxed">
                              <strong className="text-slate-900 mr-1">{sq.label})</strong>
                              {sq.text}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-500 shrink-0">
                              [{toBnNumber(sq.marks)}]
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {q.options && q.options.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        {q.options.map((opt, oidx) => (
                          <div
                            key={oidx}
                            className={`p-2 rounded-lg border text-xs ${
                              showAnswerKey && opt === (currentSet.answerKeys || currentSet.answerKey)?.[q.id]
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <span className="font-mono font-bold mr-1">
                              ({String.fromCharCode(65 + oidx)})
                            </span>
                            <span>{opt}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {showAnswerKey && (
                      <div className="p-2.5 bg-emerald-50/80 rounded-xl border border-emerald-200 text-xs text-emerald-900 space-y-1">
                        {q.subQuestions && q.subQuestions.some((sq) => sq.correctAnswer) ? (
                          <div className="space-y-0.5">
                            <strong className="block">শিক্ষক উত্তরমালা:</strong>
                            {q.subQuestions.map((sq, sidx) =>
                              sq.correctAnswer ? (
                                <div key={sq.id || sidx} className="text-[11px]">
                                  <strong>{sq.label})</strong> {sq.correctAnswer}
                                </div>
                              ) : null
                            )}
                          </div>
                        ) : (
                          <div className="whitespace-pre-line">
                            <strong>শিক্ষক উত্তরমালা:</strong> {(currentSet.answerKeys || currentSet.answerKey)?.[q.id]}
                          </div>
                        )}
                        {q.explanation && (
                          <span className="block text-[11px] text-slate-600 mt-0.5 italic">
                            💡 {q.explanation}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Printable Question Paper Modal */}
      {isPrintModalOpen && generatedPaper && (
        <OfflineExamPaperModal
          isOpen={isPrintModalOpen}
          onClose={() => setIsPrintModalOpen(false)}
          paper={generatedPaper}
          currentUser={currentUser || effectiveActor}
        />
      )}
    </div>
  );
};
