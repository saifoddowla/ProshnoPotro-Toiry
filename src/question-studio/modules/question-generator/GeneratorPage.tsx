import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileEdit,
  FileUp,
  Globe,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { ApiClientError, apiRequest } from '../../services/apiClient';
import {
  BD_BOARDS,
  BD_CLASSES,
  CURRICULUM_LABELS,
  EXAM_TYPE_LABELS,
  formatDuration,
  formatNumberByLang,
  getSubjectsForQsClass,
  GROUP_LABELS,
  normalizeYearDigits,
  QUESTION_TYPE_LABELS,
  toBnDigits,
} from '../../shared/i18n';
import {
  AcademicGroup,
  CurriculumSystem,
  DifficultyLevel,
  ExamType,
  Language,
  PageRange,
  QuestionBankItem,
  QuestionBlock,
  QuestionDistributionRule,
  QuestionPaper,
  QuestionType,
  SetDefinition,
  SyllabusDocument,
  ValidationReport,
} from '../../shared/types';
import { normalizeSubjectAlias, smartExamService } from '../../../services/smartExamService';
import { AiQuestionGeneratorTab } from '../../../components/dashboard/exam/AiQuestionGeneratorTab';
import {
  mapQsClassToMainSiteGrade,
  mapQsExamTypeToMainSiteCategory,
} from '../../../services/questionStudioBridge';

export const GeneratorPage: React.FC = () => {
  const { lang, user, hostUser, navigate, notify, setActivePaperId, requestHostLogin } = useStudio();
  const [workspaceMode, setWorkspaceMode] = useState<'studio' | 'auto_50'>('studio');
  const [publishingMainSite, setPublishingMainSite] = useState(false);

  // A. Examination Info
  const [examType, setExamType] = useState<ExamType>('model_test');
  const [title, setTitle] = useState('অর্ধ-বার্ষিক পরীক্ষা — ২০২৬');
  const [institutionName, setInstitutionName] = useState('ঢাকা মডেল একাডেমি অ্যান্ড কলেজ');
  const [teacherName, setTeacherName] = useState(user?.fullName || '');
  const [contactMobile, setContactMobile] = useState(user?.mobile || '');
  const [academicYear, setAcademicYear] = useState('২০২৬');
  const [className, setClassName] = useState(BD_CLASSES[8]);
  const [group, setGroup] = useState<AcademicGroup>('science');
  const classSubjects = useMemo(() => getSubjectsForQsClass(className), [className]);
  const [subject, setSubject] = useState('গণিত');
  const [subjectCode, setSubjectCode] = useState('109');
  const [board, setBoard] = useState(BD_BOARDS[0]);
  const [curriculum, setCurriculum] = useState<CurriculumSystem>('nctb');
  const [textbookEdition, setTextbookEdition] = useState('২০২৬ সংস্করণ');
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [paperLang, setPaperLang] = useState<Language>('bn');
  const [instructions, setInstructions] = useState(
    'সকল প্রশ্নের উত্তর দেওয়া আবশ্যক। প্রশ্নের ডানপাশে পূর্ণমান উল্লেখ রয়েছে।'
  );

  useEffect(() => {
    if (user) {
      setTeacherName((prev) => prev || user.fullName);
      setContactMobile((prev) => prev || user.mobile);
    }
  }, [user]);

  // B. Duration (Separate numeric fields)
  const [durationHours, setDurationHours] = useState<number>(1);
  const [durationMinutes, setDurationMinutes] = useState<number>(30);

  // C. Total Marks
  const [totalMarks, setTotalMarks] = useState<number>(30);

  // D. Syllabus Input
  const [pageRanges, setPageRanges] = useState<PageRange[]>([
    { id: 'pr_init_1', startPage: 15, endPage: 35 },
  ]);
  const [chaptersInput, setChaptersInput] = useState('অধ্যায় ৩: বীজগাণিতিক রাশি');
  const [topicsInput, setTopicsInput] = useState('বর্গ ও ঘনের সূত্র, উৎপাদকে বিশ্লেষণ');
  const [manualText, setManualText] = useState('');
  const [savedSyllabi, setSavedSyllabi] = useState<SyllabusDocument[]>([]);
  const [selectedSyllabusId, setSelectedSyllabusId] = useState<string>('');
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [selectedLessonKeys, setSelectedLessonKeys] = useState<string[]>([]);
  const [expandedChapterIds, setExpandedChapterIds] = useState<Record<string, boolean>>({});
  const [chapterSearch, setChapterSearch] = useState('');
  const [uploadedFileIds, setUploadedFileIds] = useState<string[]>([]);
  const [uploadedFileNames, setUploadedFileNames] = useState<string[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [creatingManual, setCreatingManual] = useState(false);

  // E. Question Distribution
  const [distribution, setDistribution] = useState<QuestionDistributionRule[]>([
    {
      id: 'rule_mcq',
      type: 'mcq',
      totalQuestions: 10,
      answerCount: 10,
      marksPerQuestion: 1,
      totalMarks: 10,
      isRequired: true,
      instruction: 'সঠিক উত্তরটি নির্বাচন করো।',
    },
    {
      id: 'rule_cq',
      type: 'creative_cq',
      totalQuestions: 3,
      answerCount: 2,
      marksPerQuestion: 10,
      totalMarks: 20,
      isRequired: false,
      instruction: 'যেকোনো ২টি সৃজনশীল প্রশ্নের উত্তর দাও।',
    },
  ]);

  // F. Difficulty
  const [difficultyMode, setDifficultyMode] = useState<DifficultyLevel>('mixed');
  const [easyPercent, setEasyPercent] = useState(30);
  const [moderatePercent, setModeratePercent] = useState(50);
  const [difficultPercent, setDifficultPercent] = useState(20);

  // G. Sets
  const [setCount, setSetCount] = useState(2);
  const [sets, setSets] = useState<SetDefinition[]>([
    { id: 'set_a', name: 'সেট ক', label: 'ক' },
    { id: 'set_b', name: 'সেট খ', label: 'খ' },
  ]);

  // Generation & Validation state
  const [generating, setGenerating] = useState(false);
  const [generatedPaper, setGeneratedPaper] = useState<QuestionPaper | null>(null);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [showReviewAnswers, setShowReviewAnswers] = useState(true);
  const [aiErrorBanner, setAiErrorBanner] = useState<{ message: string; isQuota?: boolean } | null>(null);

  const applyPaperStructurePreset = (
    preset: 'board_100' | 'model_50' | 'written_50' | 'weekly_30'
  ) => {
    if (preset === 'board_100') {
      setExamType('model_test');
      setTotalMarks(100);
      setDurationHours(3);
      setDurationMinutes(0);
      setDistribution([
        {
          id: `rule_mcq_${Date.now()}`,
          type: 'mcq',
          totalQuestions: 30,
          answerCount: 30,
          marksPerQuestion: 1,
          totalMarks: 30,
          isRequired: true,
          instruction: 'সকল বহুনির্বাচনি প্রশ্নের উত্তর দাও।',
        },
        {
          id: `rule_cq_${Date.now() + 1}`,
          type: 'creative_cq',
          totalQuestions: 11,
          answerCount: 7,
          marksPerQuestion: 10,
          totalMarks: 70,
          isRequired: false,
          instruction: 'উদ্দীপক পড়ে ১১টি থেকে যেকোনো ৭টি সৃজনশীল প্রশ্নের উত্তর দাও।',
        },
      ]);
      notify('success', '১০০ নম্বরের বোর্ড স্ট্যান্ডার্ড কাঠামো (৩০ MCQ + ৭ সৃজনশীল) সেট হয়েছে!');
    } else if (preset === 'model_50') {
      setExamType('model_test');
      setTotalMarks(50);
      setDurationHours(1);
      setDurationMinutes(30);
      setDistribution([
        {
          id: `rule_mcq_${Date.now()}`,
          type: 'mcq',
          totalQuestions: 20,
          answerCount: 20,
          marksPerQuestion: 1,
          totalMarks: 20,
          isRequired: true,
          instruction: 'সকল বহুনির্বাচনি প্রশ্নের উত্তর দাও।',
        },
        {
          id: `rule_cq_${Date.now() + 1}`,
          type: 'creative_cq',
          totalQuestions: 5,
          answerCount: 3,
          marksPerQuestion: 10,
          totalMarks: 30,
          isRequired: false,
          instruction: '৫টি থেকে যেকোনো ৩টি সৃজনশীল প্রশ্নের উত্তর দাও।',
        },
      ]);
      notify('success', '৫০ নম্বরের মডেল টেস্ট (২০ MCQ + ৩ সৃজনশীল) সেট হয়েছে!');
    } else if (preset === 'written_50') {
      setExamType('half_yearly');
      setTotalMarks(50);
      setDurationHours(1);
      setDurationMinutes(30);
      setDistribution([
        {
          id: `rule_broad_${Date.now()}`,
          type: 'broad_question',
          totalQuestions: 4,
          answerCount: 2,
          marksPerQuestion: 10,
          totalMarks: 20,
          isRequired: false,
          instruction: 'যেকোনো ২টি বড় প্রশ্নের পূর্ণাঙ্গ ও উদাহরণসহ উত্তর লেখ।',
        },
        {
          id: `rule_short_${Date.now() + 1}`,
          type: 'short_question',
          totalQuestions: 7,
          answerCount: 5,
          marksPerQuestion: 4,
          totalMarks: 20,
          isRequired: false,
          instruction: 'যেকোনো ৫টি সংক্ষিপ্ত প্রশ্নের উত্তর লেখ।',
        },
        {
          id: `rule_vshort_${Date.now() + 2}`,
          type: 'very_short',
          totalQuestions: 10,
          answerCount: 10,
          marksPerQuestion: 1,
          totalMarks: 10,
          isRequired: true,
          instruction: 'এক কথায় বা এক বাক্যে সকল প্রশ্নের উত্তর দাও।',
        },
      ]);
      notify('success', '৫০ নম্বরের লিখিত ও বড় প্রশ্ন কাঠামো (২ বড় + ৫ সংক্ষিপ্ত + ১০ অতি সংক্ষিপ্ত) সেট হয়েছে!');
    } else {
      setExamType('class_test');
      setTotalMarks(30);
      setDurationHours(1);
      setDurationMinutes(0);
      setDistribution([
        {
          id: `rule_mcq_${Date.now()}`,
          type: 'mcq',
          totalQuestions: 10,
          answerCount: 10,
          marksPerQuestion: 1,
          totalMarks: 10,
          isRequired: true,
          instruction: 'সঠিক উত্তরটি নির্বাচন করো।',
        },
        {
          id: `rule_cq_${Date.now() + 1}`,
          type: 'creative_cq',
          totalQuestions: 3,
          answerCount: 2,
          marksPerQuestion: 10,
          totalMarks: 20,
          isRequired: false,
          instruction: 'যেকোনো ২টি সৃজনশীল প্রশ্নের উত্তর দাও।',
        },
      ]);
      notify('success', '৩০ নম্বরের সাপ্তাহিক টেস্ট (১০ MCQ + ২ সৃজনশীল) সেট হয়েছে!');
    }
  };

  const applySyllabusDocument = (found: SyllabusDocument, selectAllChapters = true) => {
    setSelectedSyllabusId(found.id);
    if (found.structuredChapters && found.structuredChapters.length > 0) {
      const chIds = selectAllChapters ? found.structuredChapters.map((c) => c.id) : [];
      const lessonKeys: string[] = [];
      if (selectAllChapters) {
        found.structuredChapters.forEach((c) => {
          (c.lessons || []).forEach((l, lIdx) => {
            lessonKeys.push(`${c.id}::${lIdx}::${l}`);
          });
        });
      }
      setSelectedChapterIds(chIds);
      setSelectedLessonKeys(lessonKeys);
      syncFromCheckedChapters(found, chIds, lessonKeys);
    } else {
      setSelectedChapterIds([]);
      setSelectedLessonKeys([]);
      setChaptersInput(found.chapter);
      setTopicsInput(found.topics.join(', '));
      if (found.pageRanges.length > 0) setPageRanges(found.pageRanges);
      if (found.contentExcerpt) setManualText(found.contentExcerpt);
    }
  };

  const parsePageTuple = (raw?: string): PageRange | null => {
    if (!raw) return null;
    const nums = normalizeYearDigits(raw).match(/\d+/g);
    if (!nums || nums.length === 0) return null;
    const startPage = Math.max(1, Number(nums[0]) || 1);
    const endPage = nums.length > 1 ? Math.max(startPage, Number(nums[1]) || startPage) : startPage;
    return { id: `pr_${startPage}_${endPage}`, startPage, endPage };
  };

  const syncFromCheckedChapters = (
    doc: SyllabusDocument,
    chapterIds: string[],
    lessonKeys: string[]
  ) => {
    const chaps = doc.structuredChapters || [];
    if (chaps.length === 0) return;
    const picked = chaps.filter((c) => chapterIds.includes(c.id));
    if (picked.length === 0) {
      setChaptersInput('');
      setTopicsInput('');
      return;
    }

    setChaptersInput(
      picked.map((c) => `${toBnDigits(c.chapterNo)}. ${c.title}`).join(', ')
    );

    const chosenTopics: string[] = [];
    picked.forEach((c) => {
      if (c.lessons && c.lessons.length > 0) {
        const pickedLessons = c.lessons.filter((l, lIdx) =>
          lessonKeys.includes(`${c.id}::${lIdx}::${l}`)
        );
        chosenTopics.push(...(pickedLessons.length > 0 ? pickedLessons : c.lessons));
      } else {
        chosenTopics.push(c.title);
      }
    });
    setTopicsInput(chosenTopics.slice(0, 40).join(', '));

    const ranges = picked
      .map((c) => parsePageTuple(c.pageRange))
      .filter((x): x is PageRange => Boolean(x));
    if (ranges.length > 0) {
      setPageRanges(ranges);
    } else if (doc.pageRanges.length > 0) {
      setPageRanges(doc.pageRanges);
    }

    setManualText(
      picked
        .map(
          (c) =>
            `${toBnDigits(c.chapterNo)}. ${c.title}${c.pageRange ? ` (পৃষ্ঠা ${c.pageRange})` : ''}${
              c.lessons && c.lessons.length > 0 ? ` — ${c.lessons.join(', ')}` : ''
            }`
        )
        .join('\n')
    );
  };

  useEffect(() => {
    apiRequest<{ syllabi: SyllabusDocument[] }>('/syllabus')
      .then((res) => {
        const list = res.syllabi || [];
        setSavedSyllabi(list);
        try {
          const preselectId = sessionStorage.getItem('qs_preselect_syllabus_id');
          if (preselectId) {
            sessionStorage.removeItem('qs_preselect_syllabus_id');
            const found = list.find((s) => s.id === preselectId);
            if (found) {
              setClassName(found.className);
              setSubject(found.subject);
              const subjMeta = getSubjectsForQsClass(found.className).find((item) => item.name === found.subject);
              if (subjMeta) setSubjectCode(subjMeta.code);
              setAcademicYear(found.academicYear);
              setCurriculum(found.curriculum);
              applySyllabusDocument(found, true);
            }
          }
        } catch {
          // ignore
        }
      })
      .catch(() => setSavedSyllabi([]));
  }, []);

  // Auto-match syllabus when class / subject / academicYear matches a saved NCTB syllabus
  useEffect(() => {
    if (savedSyllabi.length === 0) return;
    const normYear = normalizeYearDigits(academicYear);
    const exactMatch =
      savedSyllabi.find(
        (s) =>
          s.className === className &&
          s.subject === subject &&
          normalizeYearDigits(s.academicYear) === normYear
      ) ||
      savedSyllabi.find((s) => s.className === className && s.subject === subject);

    if (exactMatch && exactMatch.id !== selectedSyllabusId) {
      applySyllabusDocument(exactMatch, true);
    }
  }, [className, subject, academicYear, savedSyllabi]);

  const activeSyllabusDoc = useMemo(
    () => savedSyllabi.find((s) => s.id === selectedSyllabusId) || null,
    [savedSyllabi, selectedSyllabusId]
  );

  const computedMarksSum = useMemo(
    () =>
      distribution.reduce(
        (sum, r) => sum + (Number(r.answerCount) || 0) * (Number(r.marksPerQuestion) || 0),
        0
      ),
    [distribution]
  );

  const marksMatched = Math.abs(computedMarksSum - Number(totalMarks)) < 0.01;
  const durationValid = (Number(durationHours) || 0) * 60 + (Number(durationMinutes) || 0) > 0;
  const difficultySum = easyPercent + moderatePercent + difficultPercent;

  const handleSetCountChange = (count: number) => {
    const safeCount = Math.max(1, Math.min(6, count));
    setSetCount(safeCount);
    const labelsBn = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'];
    const labelsEn = ['A', 'B', 'C', 'D', 'E', 'F'];
    const nextSets: SetDefinition[] = [];
    for (let i = 0; i < safeCount; i++) {
      const existing = sets[i];
      nextSets.push(
        existing || {
          id: `set_${labelsEn[i].toLowerCase()}`,
          name: paperLang === 'bn' ? `সেট ${labelsBn[i]}` : `Set ${labelsEn[i]}`,
          label: paperLang === 'bn' ? labelsBn[i] : labelsEn[i],
        }
      );
    }
    setSets(nextSets);
  };

  const addPageRange = () => {
    setPageRanges((prev) => [
      ...prev,
      { id: `pr_${Date.now()}`, startPage: 1, endPage: 10 },
    ]);
  };

  const addDistributionRule = (presetType: QuestionType = 'short_question') => {
    const isGeometry = presetType === 'geometry';
    const isCq = presetType === 'creative_cq';
    const isBroad = presetType === 'broad_question';
    const isDescriptive = presetType === 'descriptive';
    const isOneMark =
      presetType === 'mcq' ||
      presetType === 'true_false' ||
      presetType === 'fill_in_blanks' ||
      presetType === 'very_short';

    const marksPerQ = isCq ? 10 : isBroad ? 5 : isGeometry || isDescriptive ? 4 : isOneMark ? 1 : 2;
    const totalQ = isGeometry ? 2 : isCq || isBroad || isDescriptive ? 3 : 5;
    const answerQ = isGeometry ? 1 : isCq || isBroad || isDescriptive ? 2 : 5;
    const defaultInstruction = isGeometry
      ? 'জ্যামিতি: যেকোনো ১টি প্রশ্নের চিত্র অঙ্কন ও প্রমাণ/বর্ণনা লেখ।'
      : isBroad
        ? 'যেকোনো ২টি বড় প্রশ্নের বিস্তারিত উত্তর দাও।'
        : isDescriptive
          ? 'যেকোনো ২টি বর্ণনামূলক প্রশ্নের উত্তর দাও।'
          : presetType === 'fill_in_blanks'
            ? 'সঠিক শব্দ দিয়ে শূন্যস্থান পূরণ করো।'
            : presetType === 'true_false'
              ? 'উক্তিটি সত্য না মিথ্যা তা নির্ণয় করো।'
              : presetType === 'very_short'
                ? 'অতি সংক্ষেপে (এক কথায় বা এক বাক্যে) উত্তর দাও।'
                : '';

    setDistribution((prev) => [
      ...prev,
      {
        id: `rule_${Date.now()}`,
        type: presetType,
        totalQuestions: totalQ,
        answerCount: answerQ,
        marksPerQuestion: marksPerQ,
        totalMarks: answerQ * marksPerQ,
        isRequired: !isGeometry && !isCq && !isBroad && !isDescriptive,
        instruction: defaultInstruction,
      },
    ]);
  };

  const handleUploadSyllabusFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) {
      notify('error', lang === 'bn' ? 'ফাইল আপলোড করতে লগইন করুন।' : 'Please login to upload files.');
      return;
    }
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest<{ fileName: string; fileUrl: string }>('/syllabus/upload', {
        method: 'POST',
        body: formData,
      });
      setUploadedFileIds((prev) => [...prev, res.fileUrl]);
      setUploadedFileNames((prev) => [...prev, res.fileName]);
      notify('success', `${res.fileName} আপলোড হয়েছে।`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleGenerate = async () => {
    if (!user) {
      notify('info', lang === 'bn' ? 'প্রশ্নপত্র তৈরি করতে প্রথমে লগইন করুন।' : 'Please login first.');
      navigate('auth');
      return;
    }
    if (!durationValid) {
      notify('error', lang === 'bn' ? 'পরীক্ষার সময়কাল (ঘণ্টা ও মিনিট) সঠিকভাবে দিন।' : 'Invalid duration.');
      return;
    }
    if (!marksMatched) {
      notify(
        'error',
        lang === 'bn'
          ? `নম্বর বণ্টনের যোগফল (${computedMarksSum}) এবং মোট নম্বর (${totalMarks}) সমান হতে হবে।`
          : 'Distribution sum must equal total marks.'
      );
      return;
    }
    if (difficultyMode === 'mixed' && difficultySum !== 100) {
      notify('error', lang === 'bn' ? 'কঠিন্যের শতকরা হারের যোগফল ১০০% হতে হবে।' : 'Difficulty % must sum to 100%.');
      return;
    }

    setGenerating(true);
    setAiErrorBanner(null);
    try {
      const payload = {
        metadata: {
          examType,
          title,
          institutionName,
          academicYear,
          className,
          group,
          subject,
          subjectCode,
          board,
          curriculum,
          textbookEdition,
          examDate,
          durationHours: Number(durationHours),
          durationMinutes: Number(durationMinutes),
          totalMarks: Number(totalMarks),
          language: paperLang,
          instructions,
        },
        syllabus: {
          pageRanges,
          chapters: chaptersInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          topics: topicsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          manualText,
          uploadedFileIds,
          savedSyllabusId: selectedSyllabusId || undefined,
        },
        distribution: distribution.map((r) => ({
          ...r,
          totalMarks: r.answerCount * r.marksPerQuestion,
        })),
        difficulty: {
          mode: difficultyMode,
          easyPercent,
          moderatePercent,
          difficultPercent,
        },
        sets,
        teacherName: teacherName.trim() || undefined,
        contactMobile: contactMobile.trim() || undefined,
      };

      const res = await apiRequest<{ paper: QuestionPaper; validationReport: ValidationReport }>(
        '/generator/generate',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      const validGenerated = (res.paper?.questions || []).filter(
        (q) => typeof q.text === 'string' && q.text.trim().length > 0
      );
      if (validGenerated.length === 0) {
        const emptyMsg =
          lang === 'bn'
            ? 'AI থেকে প্রশ্নপত্রের কোনো পূর্ণাঙ্গ প্রশ্ন পাওয়া যায়নি। আবার চেষ্টা করুন অথবা ম্যানুয়াল/প্রশ্নব্যাংক অপশন ব্যবহার করুন।'
            : 'No valid questions returned by AI. Please retry or create manually.';
        setAiErrorBanner({ message: emptyMsg, isQuota: true });
        notify('error', emptyMsg);
        return;
      }
      setGeneratedPaper(res.paper);
      setValidationReport(res.validationReport);
      setActivePaperId(res.paper.id);
      notify(
        'success',
        lang === 'bn'
          ? 'AI প্রশ্নপত্র ও ভ্যালিডেশন রিপোর্ট সফলভাবে তৈরি হয়েছে!'
          : 'Question paper & validation report generated!'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed';
      const canFallback =
        err instanceof ApiClientError
          ? Boolean(err.isQuotaError) || err.status >= 400
          : true;
      setAiErrorBanner({ message: msg, isQuota: canFallback });
      notify('error', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateManualPaper = async () => {
    if (!user) {
      notify('info', lang === 'bn' ? 'প্রশ্নপত্র তৈরি করতে প্রথমে লগইন করুন।' : 'Please login first.');
      navigate('auth');
      return;
    }
    if (!durationValid) {
      notify('error', lang === 'bn' ? 'পরীক্ষার সময়কাল (ঘণ্টা ও মিনিট) সঠিকভাবে দিন।' : 'Invalid duration.');
      return;
    }
    if (!marksMatched) {
      notify(
        'error',
        lang === 'bn'
          ? `নম্বর বণ্টনের যোগফল (${computedMarksSum}) এবং মোট নম্বর (${totalMarks}) সমান হতে হবে।`
          : 'Distribution sum must equal total marks.'
      );
      return;
    }

    setCreatingManual(true);
    setAiErrorBanner(null);
    try {
      const chaptersList = chaptersInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const topicsList = topicsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      // Pull any matching real questions from Question Bank for this class & subject first
      let bankPool: QuestionBankItem[] = [];
      try {
        const qParams = new URLSearchParams();
        if (className) qParams.set('className', className);
        if (subject) qParams.set('subject', subject);
        const bankRes = await apiRequest<{ items: QuestionBankItem[] }>(
          `/question-bank?${qParams.toString()}`
        );
        bankPool = (bankRes.items || []).filter((item) => item.text && item.text.trim().length > 0);
      } catch {
        bankPool = [];
      }

      const starterQuestions: QuestionBlock[] = [];
      sets.forEach((setItem, setIdx) => {
        let qNum = 1;
        const usedBankIds = new Set<string>();
        distribution.forEach((rule) => {
          const sectionTitle =
            QUESTION_TYPE_LABELS[rule.type]?.[paperLang] || rule.customLabel || rule.type;
          const matchingBank = bankPool.filter(
            (b) => b.type === rule.type && !usedBankIds.has(b.id)
          );
          for (let i = 0; i < rule.totalQuestions; i++) {
            const chapterTag =
              chaptersList.length > 0
                ? chaptersList[(qNum - 1) % chaptersList.length]
                : subject;
            const topicTag =
              topicsList.length > 0 ? topicsList[(qNum - 1) % topicsList.length] : '';
            const bankHit = matchingBank[(i + setIdx) % Math.max(1, matchingBank.length)];
            const canUseBank = bankHit && !usedBankIds.has(bankHit.id);
            if (canUseBank) {
              usedBankIds.add(bankHit.id);
              starterQuestions.push({
                id: `q_man_${setItem.id}_${qNum}_${Date.now()}_${i}`,
                setId: setItem.id,
                sectionTitle,
                type: rule.type,
                numberLabel: paperLang === 'bn' ? toBnDigits(qNum) : String(qNum),
                text: bankHit.text,
                options: bankHit.options,
                correctAnswer: bankHit.correctAnswer,
                subQuestions: bankHit.subQuestions?.map((sq, sIdx) => ({
                  ...sq,
                  id: `sq_man_${setItem.id}_${qNum}_${sIdx}_${Date.now()}`,
                })),
                marks: rule.marksPerQuestion,
                difficulty: bankHit.difficulty,
                sourceType: 'verified_syllabus',
                sourceNote: bankHit.chapter || chapterTag,
                isApproved: true,
              });
              qNum += 1;
              continue;
            }

            const isCq = rule.type === 'creative_cq';
            const isGeometry = rule.type === 'geometry';
            const isEn = paperLang === 'en';
            const splitCqMarks = (total: number): [number, number, number, number] => {
              const m = Math.max(4, Math.round(total));
              if (m === 10) return [1, 2, 3, 4];
              if (m === 8) return [1, 2, 2, 3];
              if (m === 6) return [1, 1, 2, 2];
              if (m === 5) return [1, 1, 1, 2];
              if (m === 4) return [1, 1, 1, 1];
              const k = 1;
              const kh = Math.max(1, Math.round(m * 0.2));
              const g = Math.max(1, Math.round(m * 0.3));
              return [k, kh, g, Math.max(1, m - k - kh - g)];
            };
            const cqSplit = isCq ? splitCqMarks(rule.marksPerQuestion) : undefined;
            const cqLabels = isEn ? ['a', 'b', 'c', 'd'] : ['ক', 'খ', 'গ', 'ঘ'];
            const starterText = isCq
              ? isEn
                ? `Stimulus (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): Present a 3–5 sentence real-life scenario or data passage here (avoid including questions inside the stimulus).`
                : `উদ্দীপক (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): এখানে পাঠ্যবইয়ের সংশ্লিষ্ট ধারণা ঘিরে ৩–৫ বাক্যের একটি বাস্তব ঘটনা বা পরিস্থিতি লিখুন (উদ্দীপকে সরাসরি প্রশ্ন রাখবেন না)।`
              : isGeometry
                ? isEn
                  ? `Geometry (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): Draw a clean labeled diagram and prove/construct...`
                  : `জ্যামিতি (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): চিহ্নিত চিত্র অঙ্কন করে বৈশিষ্ট্য/উপপাদ্য/সম্পাদ্য প্রমাণ করো...`
                : rule.type === 'broad_question'
                  ? isEn
                    ? `Broad Question (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): Discuss the core concept, key principles/steps, real-world examples, and conclusion in detail.`
                    : `বড় প্রশ্ন (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): মূল সংজ্ঞা, প্রধান কারণ/ধাপসমূহ (৪টি পয়েন্ট), বাস্তব উদাহরণ ও উপসংহারসহ বিস্তারিত আলোচনা কর।`
                  : rule.type === 'descriptive'
                    ? isEn
                      ? `Descriptive Question (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): Define and explain the key features with suitable examples.`
                      : `বর্ণনামূলক প্রশ্ন (${chapterTag}${topicTag ? ` — ${topicTag}` : ''}): মূল বিষয়বস্তু পয়েন্ট আকারে ব্যাখ্যা কর এবং প্রাসঙ্গিক উদাহরণ দাও।`
                    : rule.type === 'fill_in_blanks'
                      ? isEn
                        ? `Fill in the blank (${chapterTag}): _____ is an essential concept of ${topicTag || chapterTag}.`
                        : `শূন্যস্থান পূরণ (${chapterTag}): ${topicTag || chapterTag}-এর মূল অংশ হলো _____।`
                      : rule.type === 'true_false'
                        ? isEn
                          ? `True/False (${chapterTag}): Write the statement to verify here...`
                          : `সত্য/মিথ্যা (${chapterTag}): যাচাইযোগ্য উক্তিটি এখানে লিখুন...`
                        : rule.type === 'very_short'
                          ? isEn
                            ? `Very Short Question (${chapterTag}): Answer in one word or one sentence...`
                            : `অতি সংক্ষিপ্ত প্রশ্ন (${chapterTag}): এক কথায় বা এক বাক্যে উত্তর দেওয়ার উপযোগী প্রশ্ন লিখুন...`
                          : `${chapterTag}${topicTag ? ` — ${topicTag}` : ''} সম্পর্কিত প্রশ্ন লিখুন...`;
            starterQuestions.push({
              id: `q_man_${setItem.id}_${qNum}_${Date.now()}_${i}`,
              setId: setItem.id,
              sectionTitle,
              type: rule.type,
              numberLabel: paperLang === 'bn' ? toBnDigits(qNum) : String(qNum),
              text: starterText,
              options:
                rule.type === 'mcq' || rule.type === 'multiple_select'
                  ? ['বিকল্প ১', 'বিকল্প ২', 'বিকল্প ৩', 'বিকল্প ৪']
                  : rule.type === 'true_false'
                    ? isEn
                      ? ['True', 'False']
                      : ['সত্য', 'মিথ্যা']
                    : undefined,
              subQuestions:
                isCq && cqSplit
                  ? cqLabels.map((lbl, sIdx) => ({
                      id: `sq_man_${setItem.id}_${qNum}_${sIdx}_${Date.now()}`,
                      label: lbl,
                      text: isEn
                        ? [
                            `What is meant by "${topicTag || chapterTag}"? (Knowledge)`,
                            `Explain why "${topicTag || chapterTag}" is important. (Comprehension)`,
                            `Apply "${chapterTag}" principles to solve the situation in the stimulus. (Application)`,
                            `Analyze and evaluate the outcome described in the stimulus with reasoning. (Higher-Order)`,
                          ][sIdx]
                        : [
                            `"${topicTag || chapterTag}" কাকে বলে বা এর মূল তথ্য কী? (জ্ঞানমূলক)`,
                            `"${topicTag || chapterTag}" বলতে কী বোঝায় তা সংক্ষেপে ব্যাখ্যা কর। (অনুধাবন)`,
                            `উদ্দীপকের ঘটনার আলোকে "${chapterTag}"-এর সংশ্লিষ্ট নিয়ম/সূত্র প্রয়োগ করে ব্যাখ্যা কর। (প্রয়োগ)`,
                            `উদ্দীপকের পরিস্থিতির যথার্থতা ও ফলাফল পাঠ্যবইয়ের আলোকে বিশ্লেষণপূর্বক মতামত দাও। (উচ্চতর দক্ষতা)`,
                          ][sIdx],
                      marks: cqSplit[sIdx],
                      correctAnswer: isEn
                        ? [
                            `Direct textbook definition of ${topicTag || chapterTag}.`,
                            `2-sentence conceptual explanation.`,
                            `Step-by-step application connecting stem clues to theory.`,
                            `Critical analysis and reasoned conclusion.`,
                          ][sIdx]
                        : [
                            `পাঠ্যবই অনুযায়ী এক-বাক্যের সঠিক সংজ্ঞা।`,
                            `মূল ধারণা (১) ও কারণসহ ব্যাখ্যা (১)।`,
                            `উদ্দীপকের তথ্য চিহ্নিতকরণ (১) ও সূত্র/নিয়ম প্রয়োগে সমাধান (২)।`,
                            `তথ্য বিশ্লেষণ (২) ও যুক্তিসঙ্গত মূল্যায়ন/সিদ্ধান্ত (২)।`,
                          ][sIdx],
                    }))
                  : undefined,
              markingScheme: isCq && cqSplit
                ? isEn
                  ? `a (${cqSplit[0]}): Knowledge | b (${cqSplit[1]}): Comprehension | c (${cqSplit[2]}): Application | d (${cqSplit[3]}): Higher-Order`
                  : `ক (${toBnDigits(cqSplit[0])}): জ্ঞান | খ (${toBnDigits(cqSplit[1])}): অনুধাবন | গ (${toBnDigits(cqSplit[2])}): প্রয়োগ | ঘ (${toBnDigits(cqSplit[3])}): উচ্চতর দক্ষতা`
                : rule.type === 'broad_question'
                  ? isEn
                    ? `Intro/Definition (1) + Core Points & Examples (${Math.max(1, rule.marksPerQuestion - 2)}) + Conclusion (1)`
                    : `ভূমিকা ও সংজ্ঞা (১) + মূল পয়েন্ট ও উদাহরণ (${toBnDigits(Math.max(1, rule.marksPerQuestion - 2))}) + উপসংহার (১)`
                  : undefined,
              marks: rule.marksPerQuestion,
              difficulty: 'moderate',
              sourceType: 'manual',
              sourceNote: chapterTag,
              isApproved: true,
            });
            qNum += 1;
          }
        });
      });

      const res = await apiRequest<{ paper: QuestionPaper }>('/papers', {
        method: 'POST',
        body: JSON.stringify({
          metadata: {
            examType,
            title,
            institutionName,
            academicYear,
            className,
            group,
            subject,
            subjectCode,
            board,
            curriculum,
            textbookEdition,
            examDate,
            durationHours: Number(durationHours),
            durationMinutes: Number(durationMinutes),
            totalMarks: Number(totalMarks),
            language: paperLang,
            instructions,
          },
          syllabus: {
            pageRanges,
            chapters: chaptersList,
            topics: topicsList,
            manualText,
            uploadedFileIds,
            savedSyllabusId: selectedSyllabusId || undefined,
          },
          distribution: distribution.map((r) => ({
            ...r,
            totalMarks: r.answerCount * r.marksPerQuestion,
          })),
          difficulty: {
            mode: difficultyMode,
            easyPercent,
            moderatePercent,
            difficultPercent,
          },
          sets,
          questions: starterQuestions,
        }),
      });

      setActivePaperId(res.paper.id);
      notify(
        'success',
        lang === 'bn'
          ? 'নির্বাচিত সিলেবাসসহ ম্যানুয়াল প্রশ্নপত্র তৈরি হয়েছে! A4 এডিটরে সম্পাদনা করুন।'
          : 'Manual paper created with selected syllabus!'
      );
      navigate('editor', res.paper.id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Manual paper creation failed');
    } finally {
      setCreatingManual(false);
    }
  };

  const handleRegenerateQuestion = async (q: QuestionBlock) => {
    if (!generatedPaper) return;
    setRegeneratingId(q.id);
    try {
      const res = await apiRequest<{ question: QuestionBlock }>('/generator/regenerate-question', {
        method: 'POST',
        body: JSON.stringify({
          metadata: generatedPaper.metadata,
          syllabus: generatedPaper.syllabus,
          existingQuestion: q,
        }),
      });
      const updatedQuestions = generatedPaper.questions.map((item) =>
        item.id === q.id ? res.question : item
      );
      const updatedPaper = { ...generatedPaper, questions: updatedQuestions };
      await apiRequest(`/papers/${generatedPaper.id}`, {
        method: 'PUT',
        body: JSON.stringify({ questions: updatedQuestions, versionNote: 'প্রশ্ন পুনর্গঠিত' }),
      });
      setGeneratedPaper(updatedPaper);
      notify('success', lang === 'bn' ? 'প্রশ্নটি নতুন করে তৈরি ও সংরক্ষণ হয়েছে।' : 'Question regenerated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Regeneration failed');
    } finally {
      setRegeneratingId(null);
    }
  };

  const toggleApproveQuestion = async (qId: string) => {
    if (!generatedPaper) return;
    const updatedQuestions = generatedPaper.questions.map((q) =>
      q.id === qId ? { ...q, isApproved: !q.isApproved } : q
    );
    setGeneratedPaper({ ...generatedPaper, questions: updatedQuestions });
    await apiRequest(`/papers/${generatedPaper.id}`, {
      method: 'PUT',
      body: JSON.stringify({ questions: updatedQuestions }),
    }).catch(() => undefined);
  };

  const handlePublishToMainSite = async () => {
    if (!generatedPaper) return;
    const mappedClass = mapQsClassToMainSiteGrade(generatedPaper.metadata.className);
    if (!mappedClass) {
      notify(
        'info',
        'মূল সাইটে প্রকাশের জন্য A4 এডিটরের "সংরক্ষণ ও প্রকাশ" থেকে ৩য়–১০ম শ্রেণি নির্বাচন করুন।'
      );
      navigate('editor', generatedPaper.id);
      return;
    }
    const normSubject = normalizeSubjectAlias(generatedPaper.metadata.subject, mappedClass);
    setPublishingMainSite(true);
    try {
      const nextPublishConfig = {
        ...generatedPaper.publishConfig,
        target: generatedPaper.publishConfig?.target || 'both',
        visibility: 'public' as const,
        allowedSetIds:
          generatedPaper.publishConfig?.allowedSetIds?.length > 0
            ? generatedPaper.publishConfig.allowedSetIds
            : generatedPaper.sets.map((s) => s.id),
        mainSiteSync: {
          enabled: true,
          classGrade: mappedClass,
          subject: normSubject,
          examCategory: mapQsExamTypeToMainSiteCategory(generatedPaper.metadata.examType),
          syncedAt: new Date().toISOString(),
        },
      };
      const res = await apiRequest<{ paper: QuestionPaper }>(`/papers/${generatedPaper.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'published',
          publishConfig: nextPublishConfig,
        }),
      });
      setGeneratedPaper(res.paper);
      smartExamService.upsertFromQuestionStudio(res.paper, {
        targetClassGrade: mappedClass,
        targetSubject: normSubject,
        mainSiteStatus: 'Published',
        examCategory: mapQsExamTypeToMainSiteCategory(res.paper.metadata.examType),
      });
      notify(
        'success',
        `প্রশ্নপত্র সফলভাবে মূল সাইটের ${mappedClass} (${normSubject}) পাতায় পাবলিশ ও সংরক্ষিত হয়েছে!`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Main site publish failed');
    } finally {
      setPublishingMainSite(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Unified Header Banner & Quick Workflow Guide */}
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-orange-300 mb-1">
              সমন্বিত প্রশ্নপত্র প্রণয়ন ও পরীক্ষা কেন্দ্র (NCTB সৃজনশীল, বড় প্রশ্ন ও ১-ক্লিক অটো)
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              {lang === 'bn' ? 'প্রশ্নপত্র তৈরি করুন' : 'Create Question Paper'}
            </h1>
            <p className="text-sm text-blue-100 mt-1 max-w-2xl">
              {lang === 'bn'
                ? 'খুব সহজে ৩ ধাপে যেকোনো শ্রেণির বোর্ড-স্ট্যান্ডার্ড সৃজনশীল, বড় প্রশ্ন, জ্যামিতি ও MCQ প্রশ্নপত্র তৈরি, সম্পাদনা এবং প্রিন্ট/পাবলিশ করুন।'
                : 'Create NCTB Creative (CQ), Broad, Geometry & MCQ papers with one-click presets or syllabus auto-generation.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {generatedPaper && (
              <button
                type="button"
                onClick={() => navigate('editor', generatedPaper.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
              >
                <span>{lang === 'bn' ? 'A4 এডিটরে খুলুন' : 'Open in A4 Editor'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Simple 3-Step Guide Strip (Easy for Everyone) */}
        <div className="grid sm:grid-cols-3 gap-3 pt-3 border-t border-blue-800/80 text-xs">
          <div className="bg-blue-900/70 rounded-xl px-4 py-3">
            <div className="font-bold text-orange-300">০১. কাজের ধরন ও শ্রেণি বেছে নিন</div>
            <div className="text-blue-100 mt-0.5">নিচের ট্যাব থেকে AI স্টুডিও অথবা ১-ক্লিক সিলেবাস অটো মোড নির্বাচন করুন।</div>
          </div>
          <div className="bg-blue-900/70 rounded-xl px-4 py-3">
            <div className="font-bold text-orange-300">০২. রেডিমেড প্রিসেট বা সিলেবাস দিন</div>
            <div className="text-blue-100 mt-0.5">এক ক্লিকে ১০০/৫০/৩০ নম্বরের বোর্ড কাঠামো বাছাই করে অধ্যায় নির্বাচন করুন।</div>
          </div>
          <div className="bg-blue-900/70 rounded-xl px-4 py-3">
            <div className="font-bold text-orange-300">০৩. মানসম্মত প্রশ্ন, প্রিন্ট ও পাবলিশ</div>
            <div className="text-blue-100 mt-0.5">উদ্দীপক ও ক-ঘ সহ সৃজনশীল, বড় প্রশ্ন, উত্তর-কী ও A4 প্রিন্ট/DOCX পান।</div>
          </div>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setWorkspaceMode('studio')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer inline-flex items-center gap-2 ${
              workspaceMode === 'studio'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-blue-900 text-blue-100 hover:bg-blue-800'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>AI ও বোর্ড-স্ট্যান্ডার্ড স্টুডিও (সৃজনশীল, বড় প্রশ্ন ও A4 এডিটর)</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('auto_50')}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer inline-flex items-center gap-2 ${
              workspaceMode === 'auto_50'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-blue-900 text-blue-100 hover:bg-blue-800'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>১-ক্লিক সিলেবাস ও ৫০-নম্বর অটো জেনারেটর (অনলাইন ও অফলাইন)</span>
          </button>
        </div>
      </div>

      {workspaceMode === 'auto_50' ? (
        <AiQuestionGeneratorTab
          currentUser={hostUser}
          onRequireLogin={(reason) => requestHostLogin(reason)}
          embeddedInStudio={true}
        />
      ) : (
        <>
          {/* Quick Presets Strip for Effortless Marks Setup */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-700 font-semibold">
              সহজ স্ট্যান্ডার্ড প্রিসেট (১ ক্লিকে সময় ও মানবণ্টন সেট করুন):
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyPaperStructurePreset('board_100')}
                className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-900 cursor-pointer"
              >
                ১০০ নম্বর বোর্ড (৭ সৃজনশীল + ৩০ MCQ)
              </button>
              <button
                type="button"
                onClick={() => applyPaperStructurePreset('model_50')}
                className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-bold text-orange-900 cursor-pointer"
              >
                ৫০ নম্বর মডেল (৩ সৃজনশীল + ২০ MCQ)
              </button>
              <button
                type="button"
                onClick={() => applyPaperStructurePreset('written_50')}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                ৫০ নম্বর লিখিত (২ বড় প্রশ্ন + ৫ সংক্ষিপ্ত + ১০ অতি সংক্ষিপ্ত)
              </button>
              <button
                type="button"
                onClick={() => applyPaperStructurePreset('weekly_30')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-800 cursor-pointer"
              >
                ৩০ নম্বর সাপ্তাহিক (২ সৃজনশীল + ১০ MCQ)
              </button>
            </div>
          </div>

          {/* Main Form Grid */}
          <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* A. Examination Information */}
          <section className="bg-white border-2 border-blue-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-blue-950 pb-2 border-b border-blue-100">
              {lang === 'bn' ? '১. পরীক্ষার সাধারণ তথ্য' : '1. Examination Information'}
            </h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'পরীক্ষার ধরন' : 'Examination Type'}
                </label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as ExamType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(EXAM_TYPE_LABELS) as ExamType[]).map((k) => (
                    <option key={k} value={k}>
                      {EXAM_TYPE_LABELS[k][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'পরীক্ষার শিরোনাম *' : 'Examination Title *'}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'প্রতিষ্ঠানের নাম' : 'Institution Name'}
                </label>
                <input
                  type="text"
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'প্রস্তুতকারকের / শিক্ষকের নাম' : 'Teacher / Author Name'}
                  </label>
                  <input
                    type="text"
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: মো: তানভীর আহমেদ' : 'Author name'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'মোবাইল নম্বর' : 'Contact Mobile'}
                  </label>
                  <input
                    type="text"
                    value={contactMobile}
                    onChange={(e) => setContactMobile(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'শিক্ষাবর্ষ' : 'Academic Year'}
                  </label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'তারিখ' : 'Exam Date'}
                  </label>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'শ্রেণি' : 'Class'}
                </label>
                <select
                  value={className}
                  onChange={(e) => {
                    const nextClass = e.target.value;
                    setClassName(nextClass);
                    const nextList = getSubjectsForQsClass(nextClass);
                    if (nextList.length > 0 && !nextList.some((s) => s.name === subject)) {
                      setSubject(nextList[0].name);
                      setSubjectCode(nextList[0].code);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {BD_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'বিভাগ / গ্রুপ' : 'Group'}
                </label>
                <select
                  value={group}
                  onChange={(e) => setGroup(e.target.value as AcademicGroup)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(GROUP_LABELS) as AcademicGroup[]).map((g) => (
                    <option key={g} value={g}>
                      {GROUP_LABELS[g][lang]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'বিষয়' : 'Subject'}
                </label>
                <select
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    const found = classSubjects.find((s) => s.name === e.target.value);
                    if (found) setSubjectCode(found.code);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {classSubjects.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'বিষয় কোড' : 'Subject Code'}
                  </label>
                  <input
                    type="text"
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'প্রশ্নপত্রের ভাষা' : 'Paper Language'}
                  </label>
                  <select
                    value={paperLang}
                    onChange={(e) => setPaperLang(e.target.value as Language)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="bn">বাংলা (Bangla)</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'শিক্ষা বোর্ড' : 'Educational Board'}
                </label>
                <select
                  value={board}
                  onChange={(e) => setBoard(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {BD_BOARDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'শিক্ষাক্রম ও সংস্করণ' : 'Curriculum & Edition'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={curriculum}
                    onChange={(e) => setCurriculum(e.target.value as CurriculumSystem)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(CURRICULUM_LABELS) as CurriculumSystem[]).map((c) => (
                      <option key={c} value={c}>
                        {CURRICULUM_LABELS[c][lang]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={textbookEdition}
                    onChange={(e) => setTextbookEdition(e.target.value)}
                    placeholder="সংস্করণ"
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* B. Duration (2 separate numeric fields) + C. Total Marks */}
            <div className="pt-3 border-t border-slate-100 grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'সময়: ঘণ্টা (Hours) *' : 'Duration: Hours *'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={durationHours}
                  onChange={(e) => setDurationHours(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'সময়: মিনিট (Minutes) *' : 'Duration: Minutes *'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={durationMinutes}
                  onChange={(e) =>
                    setDurationMinutes(Math.max(0, Math.min(59, Number(e.target.value))))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'মোট নম্বর (পূর্ণমান) *' : 'Total Marks *'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={totalMarks}
                  onChange={(e) => setTotalMarks(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num font-bold"
                />
              </div>
            </div>
            <div className="text-xs text-slate-600">
              {lang === 'bn' ? 'প্রদর্শিত সময়কাল:' : 'Formatted Duration:'}{' '}
              <strong className={durationValid ? 'text-[#0F294A]' : 'text-red-600'}>
                {durationValid
                  ? formatDuration(durationHours, durationMinutes, paperLang)
                  : lang === 'bn'
                    ? 'অবৈধ সময়'
                    : 'Invalid'}
              </strong>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'পরীক্ষার্থীর জন্য নির্দেশনা' : 'Exam Instructions'}
              </label>
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </section>

          {/* D. Syllabus Input */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-[#0F294A] pb-2 border-b border-slate-100">
              {lang === 'bn' ? '২. সিলেবাস ও পৃষ্ঠা রেঞ্জ (Syllabus)' : '2. Syllabus & Page Ranges'}
            </h2>

            {/* Saved syllabus selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn'
                  ? 'সংরক্ষিত ও শিক্ষাবর্ষভিত্তিক সিলেবাস নির্বাচন'
                  : 'Select Saved Syllabus'}
              </label>
              <select
                value={selectedSyllabusId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedSyllabusId(id);
                  const found = savedSyllabi.find((s) => s.id === id);
                  if (found) {
                    setClassName(found.className);
                    setSubject(found.subject);
                    const subjMeta = getSubjectsForQsClass(found.className).find((item) => item.name === found.subject);
                    if (subjMeta) setSubjectCode(subjMeta.code);
                    setAcademicYear(found.academicYear);
                    setCurriculum(found.curriculum);
                    applySyllabusDocument(found, true);
                  } else {
                    setSelectedChapterIds([]);
                    setSelectedLessonKeys([]);
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">
                  {lang === 'bn' ? '— সংরক্ষিত সিলেবাস থেকে বেছে নিন —' : '— Choose from Syllabus Library —'}
                </option>
                {[...savedSyllabi]
                  .sort((a, b) => (a.className === className ? -1 : b.className === className ? 1 : 0))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.academicYear}] {s.className} • {s.subject} • {s.chapter}
                    </option>
                  ))}
              </select>
            </div>

            {/* Interactive Chapter & Lesson Checkbox Selector */}
            {activeSyllabusDoc?.structuredChapters && activeSyllabusDoc.structuredChapters.length > 0 && (
              <div className="p-4 bg-blue-50/70 border-2 border-blue-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                    <BookOpen className="w-4 h-4 text-orange-600" />
                    <span>
                      অধ্যায় ও পাঠ্যসূচি টিকচিহ্ন দিয়ে নির্বাচন ({toBnDigits(selectedChapterIds.length)} /{' '}
                      {toBnDigits(activeSyllabusDoc.structuredChapters.length)}টি অধ্যায়)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => applySyllabusDocument(activeSyllabusDoc, true)}
                      className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
                    >
                      সব নির্বাচন
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChapterIds([]);
                        setSelectedLessonKeys([]);
                        setChaptersInput('');
                        setTopicsInput('');
                        setManualText('');
                      }}
                      className="px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                    >
                      সব বাতিল
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={chapterSearch}
                    onChange={(e) => setChapterSearch(e.target.value)}
                    placeholder="অধ্যায় বা পাঠের নাম দিয়ে খুঁজুন..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {activeSyllabusDoc.structuredChapters
                    .filter((ch) => {
                      const q = chapterSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        ch.title.toLowerCase().includes(q) ||
                        (ch.lessons || []).some((l) => l.toLowerCase().includes(q))
                      );
                    })
                    .map((ch) => {
                      const isChecked = selectedChapterIds.includes(ch.id);
                      const hasLessons = Boolean(ch.lessons && ch.lessons.length > 0);
                      const isExpanded = !!expandedChapterIds[ch.id];

                      return (
                        <div
                          key={ch.id}
                          className={`rounded-lg border px-3 py-2 text-xs transition-colors ${
                            isChecked
                              ? 'bg-white border-blue-400 shadow-2xs'
                              : 'bg-slate-50 border-slate-200 opacity-85'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 font-semibold text-slate-900 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  const nextChapIds = checked
                                    ? Array.from(new Set([...selectedChapterIds, ch.id]))
                                    : selectedChapterIds.filter((id) => id !== ch.id);
                                  let nextLessonKeys = [...selectedLessonKeys];
                                  if (ch.lessons && ch.lessons.length > 0) {
                                    if (checked) {
                                      ch.lessons.forEach((l, idx) => {
                                        const k = `${ch.id}::${idx}::${l}`;
                                        if (!nextLessonKeys.includes(k)) nextLessonKeys.push(k);
                                      });
                                    } else {
                                      nextLessonKeys = nextLessonKeys.filter(
                                        (k) => !k.startsWith(`${ch.id}::`)
                                      );
                                    }
                                  }
                                  setSelectedChapterIds(nextChapIds);
                                  setSelectedLessonKeys(nextLessonKeys);
                                  syncFromCheckedChapters(
                                    activeSyllabusDoc,
                                    nextChapIds,
                                    nextLessonKeys
                                  );
                                }}
                                className="w-4 h-4 accent-orange-600 shrink-0"
                              />
                              <span className="truncate">
                                {toBnDigits(ch.chapterNo)}. {ch.title}
                              </span>
                            </label>

                            <div className="flex items-center gap-2 shrink-0">
                              {ch.pageRange && (
                                <span className="text-[11px] font-mono-num text-blue-700 font-semibold">
                                  পৃষ্ঠা {ch.pageRange}
                                </span>
                              )}
                              {hasLessons && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedChapterIds((prev) => ({
                                      ...prev,
                                      [ch.id]: !prev[ch.id],
                                    }))
                                  }
                                  className="text-slate-600 hover:text-blue-700 p-0.5 cursor-pointer"
                                  title="উপ-পাঠ দেখুন"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {hasLessons && isExpanded && (
                            <div className="mt-2 pl-6 pt-1.5 border-t border-slate-100 grid sm:grid-cols-2 gap-1.5">
                              {ch.lessons!.map((les, lIdx) => {
                                const lKey = `${ch.id}::${lIdx}::${les}`;
                                const lChecked = selectedLessonKeys.includes(lKey);
                                return (
                                  <label
                                    key={lKey}
                                    className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={lChecked}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        const nextLessonKeys = checked
                                          ? Array.from(new Set([...selectedLessonKeys, lKey]))
                                          : selectedLessonKeys.filter((k) => k !== lKey);
                                        let nextChapIds = [...selectedChapterIds];
                                        if (checked && !nextChapIds.includes(ch.id)) {
                                          nextChapIds.push(ch.id);
                                        }
                                        setSelectedChapterIds(nextChapIds);
                                        setSelectedLessonKeys(nextLessonKeys);
                                        syncFromCheckedChapters(
                                          activeSyllabusDoc,
                                          nextChapIds,
                                          nextLessonKeys
                                        );
                                      }}
                                      className="w-3.5 h-3.5 accent-blue-700 shrink-0"
                                    />
                                    <span className="truncate">{les}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Multiple Page Ranges */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'পৃষ্ঠা থেকে পৃষ্ঠা (একাধিক রেঞ্জ যোগ করা যাবে)' : 'Page Ranges (Multiple Supported)'}
                </label>
                <button
                  type="button"
                  onClick={addPageRange}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'রেঞ্জ যোগ' : 'Add Range'}</span>
                </button>
              </div>
              <div className="space-y-2">
                {pageRanges.map((pr, idx) => (
                  <div key={pr.id} className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 w-16">
                      {lang === 'bn' ? 'পৃষ্ঠা:' : 'Pages:'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={pr.startPage}
                      onChange={(e) =>
                        setPageRanges((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, startPage: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                    <span className="text-slate-400">–</span>
                    <input
                      type="number"
                      min={1}
                      value={pr.endPage}
                      onChange={(e) =>
                        setPageRanges((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, endPage: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
                    />
                    {pageRanges.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPageRanges((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'অধ্যায়সমূহ (কমা দিয়ে লিখুন)' : 'Chapters (comma separated)'}
                </label>
                <input
                  type="text"
                  value={chaptersInput}
                  onChange={(e) => setChaptersInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'টপিক / আলোচ্য বিষয়সমূহ' : 'Topics'}
                </label>
                <input
                  type="text"
                  value={topicsInput}
                  onChange={(e) => setTopicsInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'ম্যানুয়াল সিলেবাস / পাঠ্যবইয়ের মূল তথ্য' : 'Manual Syllabus / Textbook Excerpt'}
              </label>
              <textarea
                rows={3}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'পাঠ্যবইয়ের নির্দিষ্ট অধ্যায়ের মূল সূত্র বা তথ্য এখানে লিখুন যাতে AI সেগুলোকে প্রাথমিক উৎস হিসেবে ব্যবহার করে...'
                    : 'Paste textbook excerpts or syllabus notes...'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                <FileUp className="w-4 h-4 text-[#1D4ED8]" />
                <span>
                  {uploadingFile
                    ? lang === 'bn'
                      ? 'আপলোড হচ্ছে...'
                      : 'Uploading...'
                    : lang === 'bn'
                      ? 'সিলেবাস আপলোড (PDF / DOCX / Image)'
                      : 'Upload Syllabus (PDF / DOCX / Image)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,image/*"
                  onChange={handleUploadSyllabusFile}
                  className="hidden"
                />
              </label>
              {uploadedFileNames.length > 0 && (
                <span className="text-xs text-emerald-700 font-medium">
                  আপলোডকৃত: {uploadedFileNames.join(', ')}
                </span>
              )}
            </div>
          </section>

          {/* E. Marks & Question Distribution */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#0F294A]">
                {lang === 'bn' ? '৩. প্রশ্নের ধরন ও নম্বর বণ্টন' : '3. Question & Marks Distribution'}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => addDistributionRule('broad_question')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-semibold text-orange-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-orange-600" />
                  <span>{lang === 'bn' ? 'বড় প্রশ্ন যোগ' : 'Add Broad Q'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => addDistributionRule('geometry')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-orange-600" />
                  <span>{lang === 'bn' ? 'জ্যামিতি যোগ' : 'Add Geometry'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => addDistributionRule('short_question')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'নতুন বিভাগ যোগ' : 'Add Section'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {distribution.map((rule, idx) => (
                <div
                  key={rule.id}
                  className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3"
                >
                  <div className="grid sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {lang === 'bn' ? 'প্রশ্নের ধরন' : 'Question Type'}
                      </label>
                      <select
                        value={rule.type}
                        onChange={(e) => {
                          const nextType = e.target.value as QuestionType;
                          setDistribution((prev) =>
                            prev.map((r, i) => {
                              if (i !== idx) return r;
                              let nextMarks = r.marksPerQuestion;
                              if (nextType === 'creative_cq') {
                                nextMarks = r.marksPerQuestion < 4 ? 10 : r.marksPerQuestion;
                              } else if (nextType === 'broad_question') {
                                nextMarks = r.marksPerQuestion < 4 ? 5 : r.marksPerQuestion;
                              } else if (nextType === 'descriptive' || nextType === 'geometry') {
                                nextMarks = r.marksPerQuestion < 3 ? 4 : r.marksPerQuestion;
                              } else if (
                                nextType === 'mcq' ||
                                nextType === 'true_false' ||
                                nextType === 'fill_in_blanks' ||
                                nextType === 'very_short'
                              ) {
                                nextMarks = 1;
                              } else if (nextType === 'short_question' && r.marksPerQuestion > 4) {
                                nextMarks = 2;
                              }
                              return {
                                ...r,
                                type: nextType,
                                marksPerQuestion: nextMarks,
                                totalMarks: r.answerCount * nextMarks,
                              };
                            })
                          );
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((qt) => (
                          <option key={qt} value={qt}>
                            {QUESTION_TYPE_LABELS[qt][lang]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {lang === 'bn' ? 'মোট প্রশ্ন' : 'Total Qs'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={rule.totalQuestions}
                        onChange={(e) => {
                          const total = Math.max(1, Number(e.target.value));
                          setDistribution((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    totalQuestions: total,
                                    answerCount: Math.min(r.answerCount, total),
                                  }
                                : r
                            )
                          );
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono-num bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {lang === 'bn' ? 'উত্তর দিতে হবে' : 'Answer Count'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={rule.totalQuestions}
                        value={rule.answerCount}
                        onChange={(e) =>
                          setDistribution((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    answerCount: Math.max(
                                      1,
                                      Math.min(r.totalQuestions, Number(e.target.value))
                                    ),
                                  }
                                : r
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono-num bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {lang === 'bn' ? 'প্রতি প্রশ্নে নম্বর' : 'Marks Each'}
                      </label>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={rule.marksPerQuestion}
                        onChange={(e) =>
                          setDistribution((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, marksPerQuestion: Math.max(0.5, Number(e.target.value)) } : r
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono-num bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] text-slate-500">
                          {lang === 'bn' ? 'বিভাগ নম্বর' : 'Subtotal'}
                        </div>
                        <div className="text-sm font-bold text-[#0F294A] font-mono-num">
                          {formatNumberByLang(rule.answerCount * rule.marksPerQuestion, lang)}
                        </div>
                      </div>
                      {distribution.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDistribution((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={rule.instruction || ''}
                      onChange={(e) =>
                        setDistribution((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, instruction: e.target.value } : r
                          )
                        )
                      }
                      placeholder={
                        lang === 'bn'
                          ? 'নির্দেশনা (যেমন: ৭টি থেকে যেকোনো ৫টি প্রশ্নের উত্তর দাও)'
                          : 'Instruction (e.g. Answer any 5 out of 7 questions)'
                      }
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={rule.isRequired}
                        onChange={(e) =>
                          setDistribution((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, isRequired: e.target.checked } : r
                            )
                          )
                        }
                      />
                      <span>{lang === 'bn' ? 'বাধ্যতামূলক' : 'Required'}</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Sticky Summary & Sets/Difficulty Column */}
        <div className="lg:col-span-4 space-y-6">
          {/* F. Difficulty */}
          <section className="bg-white border-2 border-blue-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-blue-950">
              {lang === 'bn' ? '৪. প্রশ্নের কঠিন্য স্তর' : '4. Question Difficulty'}
            </h2>
            <select
              value={difficultyMode}
              onChange={(e) => setDifficultyMode(e.target.value as DifficultyLevel)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="easy">{lang === 'bn' ? 'সহজ (Easy)' : 'Easy'}</option>
              <option value="moderate">{lang === 'bn' ? 'মধ্যম (Moderate)' : 'Moderate'}</option>
              <option value="difficult">{lang === 'bn' ? 'কঠিন (Difficult)' : 'Difficult'}</option>
              <option value="mixed">{lang === 'bn' ? 'মিশ্র (Custom %)' : 'Mixed (Custom %)'}</option>
            </select>

            {difficultyMode === 'mixed' && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-600">সহজ %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={easyPercent}
                    onChange={(e) => setEasyPercent(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600">মধ্যম %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={moderatePercent}
                    onChange={(e) => setModeratePercent(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600">কঠিন %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={difficultPercent}
                    onChange={(e) => setDifficultPercent(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono-num"
                  />
                </div>
              </div>
            )}
          </section>

          {/* G. Question Paper Sets */}
          <section className="bg-white border-2 border-blue-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-blue-950 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-orange-600" />
                <span>{lang === 'bn' ? '৫. প্রশ্নপত্র সেট (Sets)' : '5. Question Sets'}</span>
              </h2>
              <input
                type="number"
                min={1}
                max={6}
                value={setCount}
                onChange={(e) => handleSetCountChange(Number(e.target.value))}
                className="w-16 px-2 py-1 text-xs border border-slate-300 rounded font-mono-num text-center"
              />
            </div>

            <div className="space-y-2">
              {sets.map((s, idx) => (
                <div key={s.id} className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={s.name}
                    onChange={(e) =>
                      setSets((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                    placeholder="সেট নাম"
                    className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    value={s.label}
                    onChange={(e) =>
                      setSets((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                      )
                    }
                    placeholder="লেবেল"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded text-center font-bold"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Validation Summary & Generate CTA */}
          <section className="bg-blue-50 border-2 border-orange-500 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-blue-950">
              {lang === 'bn' ? 'স্বয়ংক্রিয় যাচাই ও জেনারেশন' : 'Validation & Generation'}
            </h2>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  {lang === 'bn' ? 'ঘোষিত পূর্ণমান:' : 'Declared Total Marks:'}
                </span>
                <span className="font-mono-num font-bold">{totalMarks}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  {lang === 'bn' ? 'বণ্টন অনুযায়ী যোগফল:' : 'Distribution Sum:'}
                </span>
                <span
                  className={`font-mono-num font-bold ${
                    marksMatched ? 'text-blue-700' : 'text-red-600'
                  }`}
                >
                  {computedMarksSum}
                </span>
              </div>
              <div className="pt-2 border-t border-blue-200 flex items-center gap-2">
                {marksMatched && durationValid ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="text-blue-800 font-semibold">
                      {lang === 'bn'
                        ? 'নম্বর ও সময়কাল যাচাই সফল'
                        : 'Marks and duration verified'}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="text-red-600 font-semibold">
                      {!marksMatched
                        ? lang === 'bn'
                          ? 'মোট নম্বর মিলছে না!'
                          : 'Marks mismatch!'
                        : lang === 'bn'
                          ? 'সময়কাল সঠিক নয়!'
                          : 'Invalid duration!'}
                    </span>
                  </>
                )}
              </div>
            </div>

            {aiErrorBanner && (
              <div className="p-3 rounded-lg bg-orange-50 border border-orange-300 text-xs text-orange-950 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{aiErrorBanner.message}</span>
                </div>
                {aiErrorBanner.isQuota && marksMatched && durationValid && (
                  <button
                    type="button"
                    onClick={handleCreateManualPaper}
                    disabled={creatingManual}
                    className="w-full py-1.5 px-3 rounded bg-orange-600 hover:bg-orange-700 text-white font-semibold text-[11px] cursor-pointer"
                  >
                    {lang === 'bn'
                      ? 'AI ছাড়াই ম্যানুয়াল প্রশ্নপত্র তৈরি করে A4 এডিটরে যান →'
                      : 'Continue Without AI in Manual A4 Editor →'}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={generating || creatingManual || !marksMatched || !durationValid}
              onClick={handleGenerate}
              className="w-full py-3 px-4 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {generating
                  ? lang === 'bn'
                    ? 'AI প্রশ্নপত্র তৈরি হচ্ছে...'
                    : 'Generating Paper with AI...'
                  : lang === 'bn'
                    ? 'AI দিয়ে স্বয়ংক্রিয় প্রশ্নপত্র তৈরি করুন'
                    : 'Generate Paper with AI'}
              </span>
            </button>

            <button
              type="button"
              disabled={generating || creatingManual || !marksMatched || !durationValid}
              onClick={handleCreateManualPaper}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <FileEdit className="w-4 h-4 text-orange-400" />
              <span>
                {creatingManual
                  ? lang === 'bn'
                    ? 'ম্যানুয়াল প্রশ্নপত্র খোলা হচ্ছে...'
                    : 'Opening Manual Editor...'
                  : lang === 'bn'
                    ? 'নির্বাচিত অধ্যায়ে ম্যানুয়াল প্রশ্নপত্র তৈরি (A4 এডিটর)'
                    : 'Create Manual Paper in A4 Editor'}
              </span>
            </button>
          </section>
        </div>
      </div>

      {/* Validation Report & Editorial Review Section */}
      {generatedPaper && validationReport && (
        <section className="bg-white border-2 border-blue-300 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-blue-200">
            <div>
              <h2 className="text-lg font-bold text-blue-950">
                {lang === 'bn'
                  ? 'AI ভ্যালিডেশন রিপোর্ট ও শিক্ষক পর্যালোচনা'
                  : 'AI Validation Report & Teacher Editorial Review'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {validationReport.syllabusCoverageSummary}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={publishingMainSite}
                onClick={handlePublishToMainSite}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-60 cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>
                  {publishingMainSite
                    ? 'মূল সাইটে পাবলিশ হচ্ছে...'
                    : 'মূল সাইটে পাবলিশ করুন'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => navigate('editor', generatedPaper.id)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
              >
                <span>{lang === 'bn' ? 'সম্পূর্ণ A4 এডিটর ও ডাউনলোডে যান' : 'Proceed to A4 Editor & Export'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-800 mb-1">
                {lang === 'bn' ? 'সেট অনুযায়ী নম্বর যাচাই' : 'Per-Set Marks Check'}
              </div>
              {Object.entries(validationReport.computedTotalMarksPerSet).map(([sid, val]) => (
                <div key={sid} className="flex justify-between font-mono-num">
                  <span>{sets.find((s) => s.id === sid)?.name || sid}:</span>
                  <strong>
                    {val} / {validationReport.declaredTotalMarks}
                  </strong>
                </div>
              ))}
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-800 mb-1">
                {lang === 'bn' ? 'বানান, স্পষ্টতা ও গাণিতিক যাচাই' : 'Clarity & Math Notes'}
              </div>
              <ul className="space-y-1 text-slate-600">
                {[
                  ...validationReport.spellingAndGrammarNotes,
                  ...validationReport.mathVerificationNotes,
                  ...validationReport.clarityWarnings,
                ]
                  .slice(0, 4)
                  .map((note, idx) => (
                    <li key={idx}>• {note}</li>
                  ))}
                {validationReport.spellingAndGrammarNotes.length === 0 &&
                  validationReport.mathVerificationNotes.length === 0 && (
                    <li>• কোনো ত্রুটি পাওয়া যায়নি।</li>
                  )}
              </ul>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-800 mb-1">
                {lang === 'bn' ? 'পুনরাবৃত্তি ও স্বচ্ছতা' : 'Repetition & Source Integrity'}
              </div>
              <div className="text-slate-600">
                {validationReport.repetitionCheckPassed
                  ? '✓ প্রশ্ন পুনরাবৃত্তি যাচাই সফল'
                  : '⚠ কিছু প্রশ্নে পুনরাবৃত্তি থাকতে পারে'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                পাঠ্যবই-ভিত্তিক এবং AI-সহায়ক প্রশ্ন আলাদাভাবে চিহ্নিত আছে। চূড়ান্ত অনুমোদন শিক্ষকের।
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              {lang === 'bn'
                ? 'তৈরিকৃত প্রশ্নসমূহ পর্যালোচনা ও অনুমোদন করুন (সৃজনশীল উদ্দীপক ও ক-ঘ সহ):'
                : 'Review generated questions:'}
            </span>
            <button
              type="button"
              onClick={() => setShowReviewAnswers((prev) => !prev)}
              className="px-3 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {showReviewAnswers
                ? lang === 'bn'
                  ? 'উত্তর ও মানবণ্টন লুকান'
                  : 'Hide Answer Key'
                : lang === 'bn'
                  ? 'উত্তর ও মানবণ্টন দেখুন'
                  : 'Show Answer Key'}
            </button>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {generatedPaper.questions.map((q) => (
              <div key={q.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0F294A]">
                      {sets.find((s) => s.id === q.setId)?.name || q.setId}
                    </span>
                    <span>•</span>
                    <span>{QUESTION_TYPE_LABELS[q.type]?.[lang] || q.type}</span>
                    <span>•</span>
                    <span className="font-mono-num">{q.marks} নম্বর</span>
                    <span>•</span>
                    <span
                      className={
                        q.sourceType === 'verified_syllabus'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {q.sourceType === 'verified_syllabus'
                        ? lang === 'bn'
                          ? 'সিলেবাস-ভিত্তিক'
                          : 'Verified Syllabus'
                        : lang === 'bn'
                          ? 'AI সহায়ক প্রশ্ন'
                          : 'AI Supplementary'}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 whitespace-pre-line">
                    {q.numberLabel}।{' '}
                    {q.type === 'creative_cq' && !/^(উদ্দীপক|stimulus)/i.test(q.text.trim()) && (
                      <strong className="text-[#0F294A] mr-1">
                        {lang === 'bn' ? 'উদ্দীপক:' : 'Stimulus:'}
                      </strong>
                    )}
                    {q.text}
                  </div>
                  {q.diagramSvg && (
                    <div
                      className="my-2 inline-block p-2 border border-slate-200 rounded bg-white max-w-[260px]"
                      dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
                    />
                  )}
                  {q.options && q.options.length > 0 && (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 pl-4 text-xs text-slate-700 pt-1">
                      {q.options.map((opt, oIdx) => (
                        <div key={oIdx}>({['ক', 'খ', 'গ', 'ঘ'][oIdx] || oIdx + 1}) {opt}</div>
                      ))}
                    </div>
                  )}
                  {q.subQuestions && q.subQuestions.length > 0 && (
                    <div className="pl-4 pt-1.5 space-y-1 text-xs text-slate-800">
                      {q.subQuestions.map((sq) => (
                        <div key={sq.id} className="flex items-start justify-between gap-3">
                          <span>
                            <strong className="mr-1">{sq.label})</strong>
                            {sq.text}
                          </span>
                          <span className="font-mono-num text-slate-500 shrink-0">[{sq.marks}]</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {showReviewAnswers &&
                    (q.correctAnswer ||
                      q.markingScheme ||
                      q.subQuestions?.some((sq) => Boolean(sq.correctAnswer))) && (
                      <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                        {q.subQuestions && q.subQuestions.some((sq) => sq.correctAnswer) ? (
                          <div className="space-y-0.5">
                            <strong className="block text-emerald-900">উত্তর নির্দেশিকা:</strong>
                            {q.subQuestions.map(
                              (sq) =>
                                sq.correctAnswer && (
                                  <div key={sq.id} className="whitespace-pre-line pl-1">
                                    <strong>{sq.label})</strong> {sq.correctAnswer}
                                  </div>
                                )
                            )}
                          </div>
                        ) : (
                          <div className="whitespace-pre-line">
                            <strong>উত্তর ও মূল পয়েন্ট: </strong>
                            {q.correctAnswer}
                          </div>
                        )}
                        {q.markingScheme && (
                          <div className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200">
                            <strong>মানবণ্টন রুব্রিক: </strong>
                            {q.markingScheme}
                          </div>
                        )}
                      </div>
                    )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleApproveQuestion(q.id)}
                    className={`px-3 py-1.5 rounded text-xs font-semibold border cursor-pointer ${
                      q.isApproved
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {q.isApproved ? 'অনুমোদিত' : 'অননুমোদিত'}
                  </button>
                  <button
                    type="button"
                    disabled={regeneratingId === q.id}
                    onClick={() => handleRegenerateQuestion(q)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regeneratingId === q.id ? 'animate-spin' : ''}`} />
                    <span>{lang === 'bn' ? 'পুনরায় তৈরি' : 'Regenerate'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}
    </div>
  );
};
