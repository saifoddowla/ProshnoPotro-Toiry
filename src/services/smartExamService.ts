import {
  ClassGrade,
  QuestionItem,
  QuestionType,
  QuestionExamFormat,
  AnnualSyllabus,
  SyllabusChapter,
  SyllabusLesson,
  SyllabusTopic,
  ClassSubjectScheduleConfig,
  ScheduledJob,
  QuestionPaper,
  QuestionSetItem,
  StudentExamAttempt,
  EaselArtwork,
  EaselArtHomework,
  EaselArtSubmission,
  ExamArchiveItem,
  UserProfile,
  ExamCategory,
  MarkDistributionSlot,
  ChapterMarkBreakdown,
  ZilaVmSchoolName,
  ZilaVmScheduleConfig,
  ZilaVmSessionSlot,
} from '../types';
import { db } from './db';
import { EASEL_GALLERY_FALLBACKS, isExternalFragileHost, resolveEaselArtworkUrl } from '../utils/mediaAssets';
import {
  buildDefaultChaptersForSubject,
  getDefaultMarkDistribution,
  normalizeMarkDistribution,
  synthesizeChapterQuestion,
  toBnNumber,
} from './syllabusBlueprintEngine';
import {
  BOGURA_VM_STARTER_SYLLABUSES_2026,
  BOGURA_ZILA_SYLLABUSES_2026,
  ZILA_VM_SCHOOL_NAMES,
} from '../data/boguraZilaSyllabus2026';
import {
  CLASS6_ANNUAL_MATH_CREATIVE,
  CLASS6_ANNUAL_MATH_MCQS,
  CLASS6_ANNUAL_MATH_SHORT,
} from '../data/classSixAnnualMathModel2026';
import { CLASS3_BANGLA_70_ENTRIES } from '../data/classThreeBanglaModel2026';
import {
  CLASS3_ENGLISH_70_META,
  CLASS3_ENGLISH_70_ONLINE_ENTRIES,
  CLASS3_ENGLISH_70_VERBATIM_TEXT,
  CLASS3_ENGLISH_ONLINE_70_META,
} from '../data/classThreeEnglishAnnual2026';
import {
  ALL_ANNUAL_MODEL_TESTS_2026,
  ANNUAL_MODEL_TESTS_2026_IDS,
} from '../data/annualModelTests2026Pack';
import {
  buildNctbMasterAnnualSyllabuses,
  getNctbSubjectsByClassGrade,
  MASTER_SYLLABUS_REVISION,
} from '../data/nctbMasterSyllabus2026';
import type { QuestionPaper as QsQuestionPaper } from '../question-studio/shared/types';
import {
  convertQsPaperToMainSitePapers,
  ConvertQsToMainSiteOptions,
  getDeterministicSyncedPaperIds,
  mapQsClassToMainSiteGrade,
} from './questionStudioBridge';

export function evaluateStudentAnswer(
  q: QuestionItem,
  rawAnswer: string
): { isCorrect: boolean; awardedMarks: number; evaluationNote?: string } {
  const trimmed = (rawAnswer || '').trim();
  if (!trimmed) {
    return { isCorrect: false, awardedMarks: 0 };
  }

  const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const stripEndPunct = (s: string) => normalize(s).replace(/[.?!]+$/, '');

  const studentNorm = normalize(trimmed);
  const variants = (q.correctAnswer || '')
    .split('|')
    .map(normalize)
    .filter(Boolean);

  if (variants.includes(studentNorm)) {
    return { isCorrect: true, awardedMarks: q.marks };
  }

  const isPunctuationTask = (q.topicTitle || '').toLowerCase().includes('punctuation');
  if (!isPunctuationTask) {
    const studentNoPunct = stripEndPunct(trimmed);
    if (variants.some((v) => stripEndPunct(v) === studentNoPunct)) {
      return { isCorrect: true, awardedMarks: q.marks };
    }
  }

  // Comprehension 1.C key-phrase auto-evaluation
  if (q.id === 'qc3-eng70-1c-01' && studentNorm.includes('bogura')) {
    return { isCorrect: true, awardedMarks: q.marks };
  }
  if (
    q.id === 'qc3-eng70-1c-02' &&
    (studentNorm.includes('morning') ||
      studentNorm.includes('teeth') ||
      studentNorm.includes('prayer') ||
      studentNorm.includes('breakfast'))
  ) {
    return { isCorrect: true, awardedMarks: q.marks };
  }
  if (
    q.id === 'qc3-eng70-1c-03' &&
    (studentNorm.includes('breakfast') ||
      studentNorm.includes('morning') ||
      studentNorm.includes('school'))
  ) {
    return { isCorrect: true, awardedMarks: q.marks };
  }
  if (
    q.id === 'qc3-eng70-1c-04' &&
    (studentNorm.includes('teacher') || studentNorm.includes('friend'))
  ) {
    return { isCorrect: true, awardedMarks: q.marks };
  }
  if (q.id === 'qc3-eng70-1c-05' && studentNorm.includes('doctor')) {
    return { isCorrect: true, awardedMarks: q.marks };
  }

  // Composition / Paragraph open-ended auto-scoring
  if (q.questionType === 'paragraph') {
    const wordCount = studentNorm.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 45) {
      return { isCorrect: true, awardedMarks: q.marks, evaluationNote: 'পূর্ণাঙ্গ রচনা মূল্যায়িত' };
    }
    if (wordCount >= 25) {
      return {
        isCorrect: true,
        awardedMarks: Math.max(1, Math.round(q.marks * 0.7)),
        evaluationNote: 'সংক্ষিপ্ত রচনা মূল্যায়িত',
      };
    }
    if (wordCount >= 10) {
      return {
        isCorrect: true,
        awardedMarks: Math.max(1, Math.round(q.marks * 0.5)),
        evaluationNote: 'আংশিক রচনা মূল্যায়িত',
      };
    }
    if (wordCount >= 4) {
      return {
        isCorrect: false,
        awardedMarks: Math.max(1, Math.round(q.marks * 0.2)),
        evaluationNote: 'অতি সংক্ষিপ্ত উত্তর',
      };
    }
  }

  return { isCorrect: false, awardedMarks: 0 };
}

// ============================================================================
// CURRICULUM SUBJECTS DEFINITION AS PER USER MASTER SPEC
// ============================================================================

export const PRIMARY_CLASSES: ClassGrade[] = ['Class Three', 'Class Four', 'Class Five'];
export const SECONDARY_CLASSES: ClassGrade[] = ['Class Six', 'Class Seven', 'Class Eight', 'Class Nine', 'Class Ten'];

export const PRIMARY_SUBJECTS = [
  'প্রাথমিক বাংলা',
  'প্রাথমিক ইংরেজি',
  'প্রাথমিক গণিত',
  'প্রাথমিক বাংলাদেশ ও বিশ্বপরিচয়',
  'প্রাথমিক বিজ্ঞান',
  'প্রাথমিক ইসলাম শিক্ষা',
];

export const SECONDARY_SUBJECTS = [
  'বাংলা সাহিত্য',
  'ইংরেজি (English for Today)',
  'গণিত',
  'উচ্চতর গণিত',
  'পদার্থ বিজ্ঞান',
  'রসায়ন',
  'বায়োলজি',
  'বিজ্ঞান',
  'বাংলাদেশ ও বিশ্বপরিচয়',
  'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)',
  'কৃষিশিক্ষা',
  'ইসলাম শিক্ষা',
];

export function normalizeSubjectAlias(subject: string, classGrade: ClassGrade): string {
  const s = (subject || '')
    .normalize('NFC')
    .replace(/\u09DF/g, '\u09AF\u09BC')
    .trim();
  if (!s) return s;

  const isPrimary = PRIMARY_CLASSES.includes(classGrade);
  if (isPrimary) {
    if (s === 'বাংলা' || s === 'আমার বাংলা বই' || s === 'বাংলা প্রথম পত্র' || s === 'প্রাথমিক বাংলা') {
      return 'প্রাথমিক বাংলা';
    }
    if (
      s === 'ইংরেজি' ||
      s === 'English' ||
      s === 'English For Today' ||
      s === 'English for Today' ||
      s === 'English 1st Paper' ||
      s === 'প্রাথমিক ইংরেজি'
    ) {
      return 'প্রাথমিক ইংরেজি';
    }
    if (
      s === 'গণিত' ||
      s === 'জ্যামিতি' ||
      s === 'গণিত ও জ্যামিতি' ||
      s === 'গণিত (Mathematics)' ||
      s === 'প্রাথমিক গণিত' ||
      s === 'প্রাথমিক গণিত (বৃত্তি ও পিইসিই)'
    ) {
      return 'প্রাথমিক গণিত';
    }
    if (
      s === 'বাংলাদেশ ও বিশ্বপরিচয়' ||
      s === 'বাংলাদেশ ও বিশ্ব পরিচয়' ||
      s === 'প্রাথমিক বাংলাদেশ ও বিশ্বপরিচয়' ||
      s === 'প্রাথমিক বাংলাদেশ ও বিশ্ব পরিচয়'
    ) {
      return 'প্রাথমিক বাংলাদেশ ও বিশ্বপরিচয়';
    }
    if (s === 'বিজ্ঞান' || s === 'সাধারণ বিজ্ঞান' || s === 'প্রাথমিক বিজ্ঞান') {
      return 'প্রাথমিক বিজ্ঞান';
    }
    if (s === 'ইসলাম শিক্ষা' || s === 'ইসলাম ও নৈতিক শিক্ষা' || s === 'প্রাথমিক ইসলাম শিক্ষা') {
      return 'প্রাথমিক ইসলাম শিক্ষা';
    }
    return s.startsWith('প্রাথমিক ') ? s : `প্রাথমিক ${s}`;
  }

  // Class 6-10 canonical NCTB normalization
  if (classGrade === 'Class Six') {
    if (s === 'বাংলা' || s === 'চারুপাঠ' || s === 'বাংলা প্রথম পত্র (চারুপাঠ)') {
      return 'বাংলা প্রথম পত্র (চারুপাঠ)';
    }
    if (s === 'আনন্দ পাঠ' || s === 'বাংলা সহপাঠ' || s === 'বাংলা সহপাঠ (আনন্দ পাঠ)') {
      return 'বাংলা সহপাঠ (আনন্দ পাঠ)';
    }
    if (s === 'ইংরেজি' || s === 'English' || s === 'English For Today' || s === 'English for Today' || s === 'ইংরেজি (English)') {
      return 'ইংরেজি (English)';
    }
    if (s === 'গণিত' || s === 'গণিত (বীজগণিত ও পাটিগণিত)' || s === 'গণিত (Mathematics)') return 'গণিত';
    if (s === 'বিজ্ঞান' || s === 'বিজ্ঞান অনুসন্ধান' || s === 'সাধারণ বিজ্ঞান') return 'বিজ্ঞান';
  } else if (classGrade === 'Class Seven') {
    if (s === 'বাংলা' || s === 'সপ্তবর্ণা' || s === 'বাংলা প্রথম পত্র (সপ্তবর্ণা)') {
      return 'বাংলা প্রথম পত্র (সপ্তবর্ণা)';
    }
    if (s === 'আনন্দ পাঠ' || s === 'বাংলা সহপাঠ' || s === 'বাংলা সহপাঠ (আনন্দ পাঠ)') {
      return 'বাংলা সহপাঠ (আনন্দ পাঠ)';
    }
    if (s === 'ইংরেজি' || s === 'English' || s === 'English For Today' || s === 'English for Today' || s === 'ইংরেজি (English For Today)') {
      return 'ইংরেজি (English For Today)';
    }
    if (s === 'গণিত' || s === 'গণিত (বীজগণিতীয় সূত্রাবলি)' || s === 'গণিত (Mathematics)') return 'গণিত';
    if (s === 'বিজ্ঞান' || s === 'সাধারণ বিজ্ঞান') return 'বিজ্ঞান';
  } else if (classGrade === 'Class Eight') {
    if (s === 'বাংলা' || s === 'সাহিত্য-কণিকা' || s === 'বাংলা প্রথম পত্র (সাহিত্য-কণিকা)') {
      return 'বাংলা প্রথম পত্র (সাহিত্য-কণিকা)';
    }
    if (s === 'আনন্দপাঠ' || s === 'আনন্দ পাঠ' || s === 'বাংলা সহপাঠ' || s === 'বাংলা সহপাঠ (আনন্দপাঠ)') {
      return 'বাংলা সহপাঠ (আনন্দপাঠ)';
    }
    if (s === 'ইংরেজি' || s === 'English' || s === 'English For Today' || s === 'English for Today' || s === 'ইংরেজি (English for Today)') {
      return 'ইংরেজি (English for Today)';
    }
    if (s === 'গণিত' || s === 'গণিত (জুনিয়র বৃত্তি প্রস্তুতি)' || s === 'গণিত (Mathematics)') return 'গণিত';
    if (s === 'বিজ্ঞান' || s === 'সাধারণ বিজ্ঞান') return 'বিজ্ঞান';
  } else {
    // Class Nine & Class Ten (SSC)
    if (s === 'বাংলা' || s === 'বাংলা সাহিত্য') return 'বাংলা সাহিত্য';
    if (s === 'ইংরেজি' || s === 'English' || s === 'English For Today' || s === 'English for Today' || s === 'ইংরেজি (English for Today)') {
      return 'ইংরেজি (English for Today)';
    }
    if (s === 'গণিত' || s === 'সাধারণ গণিত (এসএসসি স্পেশাল)' || s === 'গণিত (Mathematics)') return 'গণিত';
    if (s === 'উচ্চতর গণিত' || s === 'উচ্চতর গণিত (এসএসসি স্পেশাল)' || s === 'উচ্চতর গণিত (Higher Math)') {
      return 'উচ্চতর গণিত';
    }
    if (
      s === 'পদার্থ বিজ্ঞান' ||
      s === 'পদার্থবিজ্ঞান' ||
      s === 'পদার্থবিজ্ঞান (Physics)' ||
      s === 'পদার্থবিজ্ঞান (এসএসসি স্পেশাল)'
    ) {
      return 'পদার্থ বিজ্ঞান';
    }
    if (s === 'রসায়ন' || s === 'রসায়ন (Chemistry)' || s === 'রসায়ন (এসএসসি স্পেশাল)') {
      return 'রসায়ন';
    }
    if (
      s === 'বায়োলজি' ||
      s === 'জীববিজ্ঞান' ||
      s === 'জীববিজ্ঞান (Biology)' ||
      s === 'জীববিজ্ঞান (এসএসসি স্পেশাল)'
    ) {
      return 'বায়োলজি';
    }
    if (s === 'বিজ্ঞান' || s === 'সাধারণ বিজ্ঞান' || s === 'সাধারণ বিজ্ঞান (General Science)') return 'বিজ্ঞান';
  }

  // Shared Class 6-10 aliases
  if (s === 'বাংলাদেশ ও বিশ্ব পরিচয়' || s === 'বাংলাদেশ ও বিশ্বপরিচয়') {
    return 'বাংলাদেশ ও বিশ্বপরিচয়';
  }
  if (
    s === 'তথ্য ও যোগাযোগ প্রযুক্তি' ||
    s === 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)' ||
    s === 'আইসিটি' ||
    s.toUpperCase() === 'ICT'
  ) {
    return 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)';
  }
  if (s === 'কৃষিশিক্ষা (Agriculture Studies)' || s === 'কৃষিশিক্ষা') return 'কৃষিশিক্ষা';
  if (s === 'ইসলাম শিক্ষা' || s === 'ইসলাম ও নৈতিক শিক্ষা') return 'ইসলাম শিক্ষা';
  return s;
}

export function getSubjectsForClass(classGrade: ClassGrade): string[] {
  const nctb = getNctbSubjectsByClassGrade(classGrade);
  const base =
    nctb.length > 0
      ? [...nctb]
      : PRIMARY_CLASSES.includes(classGrade)
        ? [...PRIMARY_SUBJECTS]
        : [...SECONDARY_SUBJECTS];
  try {
    const dynamic = db.getSubjects(classGrade).map((sub) => normalizeSubjectAlias(sub.bnName || sub.name, classGrade));
    dynamic.forEach((d) => {
      if (d && !base.includes(d)) {
        base.push(d);
      }
    });
  } catch {
    // ignore circular init fallback
  }
  return base;
}

const STORAGE_PREFIX = 'JOG_BIYOG_EXAM_SYSTEM_';
const MEMORY_CACHE = new Map<string, unknown>();
let STORAGE_BATCH_DEPTH = 0;
const DIRTY_STORAGE_KEYS = new Set<string>();
let DEFERRED_EXAM_UPSERTS: Map<
  string,
  {
    id: string;
    title: string;
    category: ExamCategory;
    classGrade: ClassGrade;
    subject: string;
    academicYear?: string;
    examStartDate?: string;
    examEndDate?: string;
    publishDate?: string;
    totalMarks: number;
  }
> | null = null;

function queueOrUpsertPublishedExam(paper: {
  id: string;
  title: string;
  category: ExamCategory;
  classGrade: ClassGrade;
  subject: string;
  academicYear?: string;
  examStartDate?: string;
  examEndDate?: string;
  publishDate?: string;
  totalMarks: number;
}): void {
  if (DEFERRED_EXAM_UPSERTS) {
    DEFERRED_EXAM_UPSERTS.set(paper.id, paper);
  } else {
    db.upsertPublishedExamForPaper(paper);
  }
}

function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalHHmm(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function normalizeHHmm(timeStr: string | undefined, fallback = '08:00'): string {
  if (!timeStr) return fallback;
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function reorderWithinSections(
  questions: QuestionItem[],
  mode: 'reverse' | 'sort',
  salt: string
): QuestionItem[] {
  const hasSections = questions.some((q) => !!q.sectionTitle);
  if (!hasSections) {
    return mode === 'reverse'
      ? [...questions].slice().reverse()
      : [...questions].slice().sort((a, b) => (a.id + salt).localeCompare(b.id + salt));
  }
  const buckets: QuestionItem[][] = [];
  let currentSec: string | undefined;
  questions.forEach((q) => {
    const sec = q.sectionTitle || '';
    if (buckets.length === 0 || sec !== currentSec) {
      buckets.push([q]);
      currentSec = sec;
    } else {
      buckets[buckets.length - 1].push(q);
    }
  });
  return buckets.flatMap((bucket) =>
    mode === 'reverse'
      ? [...bucket].slice().reverse()
      : [...bucket].slice().sort((a, b) => (a.id + salt).localeCompare(b.id + salt))
  );
}

function buildPaperSetsFromQuestions(questions: QuestionItem[]): Record<string, QuestionSetItem> {
  const sets: Record<string, QuestionSetItem> = {};
  const setNames: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
  setNames.forEach((setName, sIdx) => {
    const setQuestions =
      sIdx === 0
        ? [...questions]
        : sIdx === 1
        ? reorderWithinSections(questions, 'reverse', setName)
        : sIdx === 2
        ? [...questions]
        : reorderWithinSections(questions, 'sort', setName);
    const answerKey: Record<string, string> = {};
    setQuestions.forEach((q) => {
      answerKey[q.id] = q.correctAnswer;
    });
    sets[setName] = {
      setId: setName,
      questions: setQuestions,
      answerKey,
      answerKeys: answerKey,
    };
  });
  return sets;
}

function readRawListForSnapshot(key: 'zila_vm_syllabuses' | 'syllabuses'): AnnualSyllabus[] {
  const cached = MEMORY_CACHE.get(key) as AnnualSyllabus[] | undefined;
  if (cached) return cached;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnnualSyllabus[]) : [];
  } catch {
    return [];
  }
}

function findSyllabusSnapshotForPaper(p: QuestionPaper): AnnualSyllabus | undefined {
  const candidates = [
    ...readRawListForSnapshot('zila_vm_syllabuses'),
    ...readRawListForSnapshot('syllabuses'),
    ...BOGURA_ZILA_SYLLABUSES_2026,
    ...BOGURA_VM_STARTER_SYLLABUSES_2026,
  ];
  if (p.syllabusVersionId) {
    const byId = candidates.find((s) => s.id === p.syllabusVersionId);
    if (byId) return byId;
  }
  return candidates.find(
    (s) =>
      s.classGrade === p.classGrade &&
      (s.subject === p.subject || normalizeSubjectAlias(s.subject, p.classGrade) === normalizeSubjectAlias(p.subject, p.classGrade)) &&
      (!p.schoolName || s.schoolName === p.schoolName)
  );
}

function isSameAsDefaultDistribution(
  slots: MarkDistributionSlot[] | undefined,
  examType: 'Online' | 'Offline',
  totalMarks: number,
  subject: string,
  classGrade: ClassGrade
): boolean {
  if (!slots || slots.length === 0) return true;
  const def = getDefaultMarkDistribution(examType, totalMarks, subject, classGrade);
  return (
    slots.length === def.length &&
    slots.every(
      (s, i) =>
        s.questionType === def[i]?.questionType &&
        s.questionCount === def[i]?.questionCount &&
        s.marksPerQuestion === def[i]?.marksPerQuestion
    )
  );
}

function compactSyllabusesForStorage(list: AnnualSyllabus[]): AnnualSyllabus[] {
  return list.map((syl) => {
    const onDefault = isSameAsDefaultDistribution(
      syl.onlineMarkDistribution,
      'Online',
      50,
      syl.subject,
      syl.classGrade
    );
    const offDefault = isSameAsDefaultDistribution(
      syl.offlineMarkDistribution,
      'Offline',
      50,
      syl.subject,
      syl.classGrade
    );
    if (!onDefault && !offDefault) return syl;
    const copy: AnnualSyllabus = { ...syl };
    if (onDefault) delete copy.onlineMarkDistribution;
    if (offDefault) delete copy.offlineMarkDistribution;
    return copy;
  });
}

function hydratePaperFromStorage(p: QuestionPaper): QuestionPaper {
  const baseRaw = p.sets?.['A']?.questions || p.sets?.['B']?.questions || [];
  const chapMap = new Map<number, string>();
  (p.chapterBreakdown || []).forEach((c) => chapMap.set(c.chapterNo, c.chapterTitle));
  const needsSynHydration = baseRaw.some((q) => !q.questionText);
  const matchedSyllabus = needsSynHydration ? findSyllabusSnapshotForPaper(p) : undefined;

  const hydratedQuestions: QuestionItem[] = baseRaw.map((q, sIdx) => {
    if (!q.questionText) {
      const sylChap = matchedSyllabus?.chapters.find((c) => c.chapterNo === q.chapterNo);
      const chapTitle = q.chapterTitle || chapMap.get(q.chapterNo) || sylChap?.title || `${p.subject} — অধ্যায় ${toBnNumber(q.chapterNo)}`;
      const sylLes =
        sylChap?.lessons?.find((l) => l.lessonNo === (q.lessonNo || 1)) || sylChap?.lessons?.[0];
      const secTitle = q.sectionTitle || q.lessonTitle || sylLes?.title || `পরিচ্ছেদ ${toBnNumber(q.lessonNo || 1)}`;
      const sylTop =
        sylLes?.topics?.find((t) => t.title === q.topicTitle) || sylLes?.topics?.[0];
      const topicTitle = q.topicTitle || sylTop?.title || secTitle;
      const chapObj: SyllabusChapter = sylChap || {
        id: `chap-${q.chapterNo}`,
        chapterNo: q.chapterNo,
        title: chapTitle,
        testedCount: 0,
        lessons: [],
      };
      const lesObj: SyllabusLesson = sylLes || {
        id: `les-${q.chapterNo}-${q.lessonNo || 1}`,
        lessonNo: q.lessonNo || 1,
        title: secTitle,
        topics: [],
      };
      const synth = synthesizeChapterQuestion({
        classGrade: p.classGrade,
        subject: p.subject,
        chapter: chapObj,
        lesson: lesObj,
        topicTitle,
        questionType: q.questionType,
        examFormat: p.examType,
        marks: q.marks,
        slotIndex: sIdx,
        definitions: sylTop?.definitions,
        formulas: sylTop?.formulas,
        learningOutcome: sylTop?.learningOutcomes?.[0],
      });
      return {
        ...synth,
        id: q.id,
        isDemo: q.isDemo ?? synth.isDemo,
      };
    }

    const secTitle = q.sectionTitle || q.lessonTitle || '';
    const topicTitle = q.topicTitle || secTitle || q.chapterTitle || p.subject;
    const chapTitle = q.chapterTitle || chapMap.get(q.chapterNo) || p.subject;
    return {
      ...q,
      academicYear: q.academicYear || p.academicYear || '2026',
      classGrade: q.classGrade || p.classGrade,
      subject: q.subject || p.subject,
      examFormat: q.examFormat || p.examType,
      topicTitle,
      difficulty: q.difficulty || (q.marks >= 5 ? 'Hard' : q.marks >= 2 ? 'Medium' : 'Easy'),
      chapterTitle: chapTitle,
      lessonTitle: q.lessonTitle || secTitle,
      explanation:
        q.explanation ||
        `${secTitle || chapTitle} পরিচ্ছেদের "${topicTitle}" বিষয়ভিত্তিক সঠিক উত্তর: ${q.correctAnswer}`,
      approvalStatus: q.approvalStatus || 'Approved',
      usageCount: q.usageCount ?? 0,
      usageHistory: q.usageHistory || [],
    };
  });

  // Reconstruct chapterBreakdown & markDistribution cleanly if compacted away on auto papers
  let chapterBreakdown: ChapterMarkBreakdown[] = (p.chapterBreakdown || []).map((cb) => ({
    ...cb,
    sectionTitles: cb.sectionTitles ? [...cb.sectionTitles] : [],
  }));

  if (chapterBreakdown.length === 0 && hydratedQuestions.length > 0) {
    const bdMap = new Map<number, ChapterMarkBreakdown>();
    hydratedQuestions.forEach((q) => {
      const item = bdMap.get(q.chapterNo) || {
        chapterNo: q.chapterNo,
        chapterTitle: q.chapterTitle || `অধ্যায় ${toBnNumber(q.chapterNo)}`,
        sectionTitles: [],
        questionCount: 0,
        totalMarks: 0,
      };
      item.questionCount += 1;
      item.totalMarks += q.marks;
      const sec = q.sectionTitle || q.lessonTitle || q.topicTitle;
      if (sec && !item.sectionTitles.includes(sec)) {
        item.sectionTitles.push(sec);
      }
      bdMap.set(q.chapterNo, item);
    });
    chapterBreakdown = Array.from(bdMap.values()).sort((a, b) => a.chapterNo - b.chapterNo);
  } else {
    chapterBreakdown.forEach((cb) => {
      if (!cb.sectionTitles || cb.sectionTitles.length === 0) {
        const secs = new Set<string>();
        hydratedQuestions.forEach((q) => {
          if (q.chapterNo === cb.chapterNo) {
            const sec = q.sectionTitle || q.lessonTitle || q.topicTitle;
            if (sec) secs.add(sec);
          }
        });
        cb.sectionTitles = Array.from(secs);
      }
    });
  }

  const markDistribution =
    p.markDistribution && p.markDistribution.length > 0
      ? p.markDistribution
      : getDefaultMarkDistribution(p.examType, p.totalMarks || 50, p.subject, p.classGrade);

  const hasAllSets =
    p.sets?.['A'] &&
    p.sets?.['B'] &&
    p.sets?.['C'] &&
    p.sets?.['D'] &&
    Object.keys(p.sets['A'].answerKey || {}).length === hydratedQuestions.length;

  const sets = hasAllSets ? p.sets : buildPaperSetsFromQuestions(hydratedQuestions);
  const chapterCoverage =
    p.chapterCoverage && p.chapterCoverage.length > 0
      ? p.chapterCoverage
      : chapterBreakdown.map(
          (b) => `অধ্যায় ${toBnNumber(b.chapterNo)}: ${b.chapterTitle.replace(/^.*?—\s*/, '')}`
        );
  const sectionCoverage =
    p.sectionCoverage && p.sectionCoverage.length > 0
      ? p.sectionCoverage
      : Array.from(new Set(chapterBreakdown.flatMap((b) => b.sectionTitles || [])));
  const topicIds =
    p.topicIds && p.topicIds.length > 0
      ? p.topicIds
      : Array.from(new Set(hydratedQuestions.map((q) => q.topicTitle).filter(Boolean)));
  const marksBn = toBnNumber(p.totalMarks || 50);
  const instruction =
    p.instruction ||
    (p.examType === 'Online'
      ? `সিলেবাসের ${toBnNumber(chapterBreakdown.length)}টি অধ্যায়, ${toBnNumber(sectionCoverage.length)}টি পরিচ্ছেদ ও মানবণ্টন অনুযায়ী মোট ${marksBn} নম্বরের পূর্ণাঙ্গ অনলাইন পরীক্ষা। সময় শেষ হওয়ার আগেই সাবমিট করুন।`
      : `সিলেবাসের ${toBnNumber(chapterBreakdown.length)}টি অধ্যায়, ${toBnNumber(sectionCoverage.length)}টি পরিচ্ছেদ ও মানবণ্টন অনুযায়ী মোট ${marksBn} নম্বরের পূর্ণাঙ্গ অফলাইন প্রশ্নপত্র। সমাধানকৃত উত্তরপত্র পরদিন সংশ্লিষ্ট শিক্ষকের নিকট জমা দিতে হবে।`);

  return {
    ...p,
    markDistribution,
    chapterBreakdown,
    instruction,
    approvedBy: p.approvedBy || (p.status === 'Published' ? 'অটোমেটেড মানবণ্টন ও পাবলিশ ইঞ্জিন' : undefined),
    chapterCoverage,
    sectionCoverage,
    topicIds,
    sets,
  };
}

function compactPapersForStorage(
  papers: QuestionPaper[],
  maxAutoPerSubjectFormat = 1,
  stripExplanations = false,
  groupBySchoolAndSlot = false
): QuestionPaper[] {
  const autoSeen = new Map<string, number>();
  const kept: QuestionPaper[] = [];

  papers.forEach((p) => {
    const isProtected =
      !!p.isDemo ||
      !!p.isPastArchive ||
      p.generationMode === 'Manual Generation' ||
      p.id.startsWith('qp-2026-c3-ann-') ||
      p.id.startsWith('qp-2026-c3-ban-') ||
      p.id.startsWith('qp-2026-c6-ann-') ||
      !!p.attachmentDataUrl;
    if (isProtected && !groupBySchoolAndSlot) {
      kept.push(p);
      return;
    }
    const key = groupBySchoolAndSlot
      ? `${p.schoolName || ''}__${p.classGrade}__${p.subject}__${p.examType}__${p.sessionSlot || 'morning_06'}`
      : `${p.classGrade}__${p.subject}__${p.examType}`;
    const count = autoSeen.get(key) || 0;
    if (count < maxAutoPerSubjectFormat) {
      autoSeen.set(key, count + 1);
      kept.push(p);
    }
  });

  return kept.map((p) => {
    const baseQuestions = p.sets?.['A']?.questions || p.sets?.['B']?.questions || [];
    const chapMap = new Map<number, string>();
    (p.chapterBreakdown || []).forEach((c) => chapMap.set(c.chapterNo, c.chapterTitle));
    const isManualPaper = p.generationMode === 'Manual Generation';
    const matchedSyl = !isManualPaper ? findSyllabusSnapshotForPaper(p) : undefined;
    const omitBreakdown = !isManualPaper && !!matchedSyl;

    const compactQuestions = baseQuestions.map((q) => {
      const canStubSyn = !isManualPaper && typeof q.id === 'string' && q.id.startsWith('q-syn-');
      if (canStubSyn) {
        const sylChap = matchedSyl?.chapters.find((c) => c.chapterNo === q.chapterNo);
        const sylLes =
          sylChap?.lessons?.find((l) => l.lessonNo === (q.lessonNo || 1)) || sylChap?.lessons?.[0];
        const defaultTopic = sylLes?.topics?.[0]?.title || sylLes?.title;

        const stub: Record<string, unknown> = {
          id: q.id,
          chapterNo: q.chapterNo,
          questionType: q.questionType,
          marks: q.marks,
        };
        if (q.lessonNo && q.lessonNo !== 1) stub.lessonNo = q.lessonNo;
        if (q.sectionTitle && q.sectionTitle !== sylLes?.title) {
          stub.sectionTitle = q.sectionTitle;
        }
        if (q.topicTitle && q.topicTitle !== q.sectionTitle && q.topicTitle !== defaultTopic) {
          stub.topicTitle = q.topicTitle;
        }
        const expectedChapTitle = omitBreakdown
          ? sylChap?.title
          : chapMap.get(q.chapterNo) || sylChap?.title;
        if (q.chapterTitle && q.chapterTitle !== expectedChapTitle && q.chapterTitle !== sylChap?.title) {
          stub.chapterTitle = q.chapterTitle;
        }
        return stub as unknown as QuestionItem;
      }

      const compactQ: Partial<QuestionItem> &
        Pick<
          QuestionItem,
          'id' | 'chapterNo' | 'questionType' | 'questionText' | 'marks' | 'correctAnswer'
        > = {
        id: q.id,
        chapterNo: q.chapterNo,
        questionType: q.questionType,
        questionText: q.questionText,
        marks: q.marks,
        correctAnswer: q.correctAnswer,
      };
      if (q.topicTitle && q.topicTitle !== q.sectionTitle) compactQ.topicTitle = q.topicTitle;
      if (q.uniqueCode && !q.uniqueCode.startsWith('Q-SYN-')) compactQ.uniqueCode = q.uniqueCode;
      if (q.options && q.options.length > 0) compactQ.options = q.options;
      if (q.matchingPairs) compactQ.matchingPairs = q.matchingPairs;
      if (q.lessonNo) compactQ.lessonNo = q.lessonNo;
      if (q.sectionTitle) compactQ.sectionTitle = q.sectionTitle;
      if (q.lessonTitle && q.lessonTitle !== q.sectionTitle) compactQ.lessonTitle = q.lessonTitle;
      if (q.chapterTitle && q.chapterTitle !== chapMap.get(q.chapterNo)) compactQ.chapterTitle = q.chapterTitle;
      if (!stripExplanations && isManualPaper && !q.id.startsWith('q-syn-') && q.explanation) {
        compactQ.explanation = q.explanation;
      }
      if (q.isDemo) compactQ.isDemo = q.isDemo;
      return compactQ as QuestionItem;
    });

    const defaultDist = getDefaultMarkDistribution(p.examType, p.totalMarks || 50, p.subject, p.classGrade);
    const sameAsDefaultDist =
      !isManualPaper &&
      !!p.markDistribution &&
      p.markDistribution.length === defaultDist.length &&
      p.markDistribution.every(
        (slot, idx) =>
          slot.questionType === defaultDist[idx]?.questionType &&
          slot.questionCount === defaultDist[idx]?.questionCount &&
          slot.marksPerQuestion === defaultDist[idx]?.marksPerQuestion
      );

    const hasBreakdown = !!(p.chapterBreakdown && p.chapterBreakdown.length > 0);
    // Strip reconstructible chapterBreakdown & sectionTitles on non-manual papers with matched syllabus
    const compactBreakdown = omitBreakdown
      ? undefined
      : hasBreakdown
      ? p.chapterBreakdown!.map((cb) => ({
          chapterNo: cb.chapterNo,
          chapterTitle: cb.chapterTitle,
          sectionTitles: [],
          questionCount: cb.questionCount,
          totalMarks: cb.totalMarks,
        }))
      : undefined;

    const compactPaper: QuestionPaper = {
      ...p,
      markDistribution: sameAsDefaultDist ? undefined : p.markDistribution,
      chapterBreakdown: compactBreakdown,
      chapterCoverage: hasBreakdown ? [] : p.chapterCoverage,
      sectionCoverage: hasBreakdown ? [] : p.sectionCoverage,
      instruction: isManualPaper || !hasBreakdown ? p.instruction : '',
      approvedBy: isManualPaper ? p.approvedBy : undefined,
      topicIds: [],
      sets: {
        A: {
          setId: 'A',
          questions: compactQuestions,
          answerKey: {},
          answerKeys: {},
        },
      },
    };
    return compactPaper;
  });
}

function load<T>(key: string, fallback: T): T {
  if (MEMORY_CACHE.has(key)) {
    return MEMORY_CACHE.get(key) as T;
  }
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const hydrated =
      (key === 'question_papers' || key === 'zila_vm_papers') && Array.isArray(parsed)
        ? (parsed as QuestionPaper[]).map(hydratePaperFromStorage)
        : parsed;
    MEMORY_CACHE.set(key, hydrated);
    return hydrated as T;
  } catch {
    return fallback;
  }
}

function persistToStorage<T>(key: string, val: T): void {
  try {
    let payload: unknown = val;
    if (key === 'question_papers' && Array.isArray(val)) {
      payload = compactPapersForStorage(val as QuestionPaper[], 1, false, false);
    } else if (key === 'zila_vm_papers' && Array.isArray(val)) {
      payload = compactPapersForStorage(val as QuestionPaper[], 1, false, true);
    } else if ((key === 'syllabuses' || key === 'zila_vm_syllabuses') && Array.isArray(val)) {
      payload = compactSyllabusesForStorage(val as AnnualSyllabus[]);
    } else if (key === 'question_bank' && Array.isArray(val)) {
      payload = (val as QuestionItem[]).slice(0, 100);
    } else if (key === 'scheduled_jobs' && Array.isArray(val)) {
      payload = val.slice(0, 20);
    }
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(payload));
  } catch (err) {
    // Quota fallback: prune non-essential cache keys & compact aggressively before giving up cleanly
    try {
      if ((key === 'question_papers' || key === 'zila_vm_papers') && Array.isArray(val)) {
        try {
          const bankRaw = localStorage.getItem(STORAGE_PREFIX + 'question_bank');
          if (bankRaw && bankRaw.length > 40000) {
            const bank = JSON.parse(bankRaw) as QuestionItem[];
            localStorage.setItem(
              STORAGE_PREFIX + 'question_bank',
              JSON.stringify(bank.filter((q) => !q.id.startsWith('q-syn-')).slice(0, 60))
            );
          }
        } catch {
          // ignore
        }
        const ultraCompact = compactPapersForStorage(
          val as QuestionPaper[],
          1,
          true,
          key === 'zila_vm_papers'
        );
        try {
          localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(ultraCompact));
          return;
        } catch {
          const minimal = ultraCompact.filter(
            (p, idx) =>
              p.isDemo ||
              p.id.startsWith('qp-2026-c3-ann-') ||
              p.generationMode === 'Manual Generation' ||
              idx < (key === 'zila_vm_papers' ? 28 : 10)
          );
          localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(minimal));
          return;
        }
      }
      console.warn('LocalStorage quota warning for key:', key, err);
    } catch {
      // Safe no-crash fallback: live state remains active in MEMORY_CACHE
    }
  }
}

function save<T>(key: string, val: T): void {
  MEMORY_CACHE.set(key, val);
  if (STORAGE_BATCH_DEPTH > 0) {
    DIRTY_STORAGE_KEYS.add(key);
    return;
  }
  persistToStorage(key, val);
}

function flushDeferredStorage(): void {
  const keys = Array.from(DIRTY_STORAGE_KEYS);
  DIRTY_STORAGE_KEYS.clear();
  keys.forEach((key) => {
    if (MEMORY_CACHE.has(key)) {
      persistToStorage(key, MEMORY_CACHE.get(key));
    }
  });
}

// ============================================================================
// INITIAL SEED DATA FOR SMART QUESTION BANK & SYLLABUSES
// ============================================================================

const SEED_QUESTIONS: QuestionItem[] = [
  // --- Class Three: গণিত ---
  {
    id: 'q-c03-mth-01',
    uniqueCode: 'Q-C03-MAT-001',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 1,
    chapterTitle: 'অধ্যায় ১: সংখ্যা ও গণনা',
    topicTitle: '৪ অঙ্কের স্থানীয় মান ও গণনা',
    questionType: 'mcq',
    examFormat: 'Both',
    questionText: '৪৫৭২ সংখ্যাটিতে ৫-এর স্থানীয় মান কত?',
    marks: 1,
    difficulty: 'Easy',
    options: ['৫০', '৫০০', '৫০০০', '৫'],
    correctAnswer: '৫০০',
    explanation: '৫ শতকের ঘরে অবস্থিত, তাই এর স্থানীয় মান ৫ × ১০০ = ৫০০।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 14,
    usageHistory: [],
  },
  {
    id: 'q-c03-mth-02',
    uniqueCode: 'Q-C03-MAT-002',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত',
    chapterNo: 2,
    chapterTitle: 'অধ্যায় ২: যোগ ও বিয়োগ',
    topicTitle: 'হাতে রেখে যোগ',
    questionType: 'fill_in_blank',
    examFormat: 'Both',
    questionText: '৩৮৫ + ৪২৮ = _____',
    marks: 1,
    difficulty: 'Medium',
    correctAnswer: '৮১৩',
    explanation: '৩৮৫ এবং ৪২৮ যোগ করলে যোগফল হয় ৮১৩।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 11,
    usageHistory: [],
  },
  {
    id: 'q-c03-mth-03',
    uniqueCode: 'Q-C03-MAT-003',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 3,
    chapterTitle: 'অধ্যায় ৩: গুণ ও নামতা',
    topicTitle: '১২ থেকে ২০ পর্যন্ত নামতা',
    questionType: 'true_false',
    examFormat: 'Online',
    questionText: '১৫ × ৭ = ১০৫ — উক্তিটি সত্য না মিথ্যা?',
    marks: 1,
    difficulty: 'Easy',
    correctAnswer: 'সত্য',
    explanation: '১৫ এর ৭ গুণ সমান ১০৫।',
    approvalStatus: 'Approved',
    usageCount: 8,
    usageHistory: [],
  },
  {
    id: 'q-c03-mth-04',
    uniqueCode: 'Q-C03-MAT-004',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 4,
    chapterTitle: 'অধ্যায় ৪: ভাগ প্রক্রিয়া',
    topicTitle: 'নিঃশেষে বিভাজ্য ও ভাগশেষ',
    questionType: 'mcq',
    examFormat: 'Both',
    questionText: '৭৫ কে ৮ দিয়ে ভাগ করলে ভাগশেষ কত থাকে?',
    marks: 1,
    difficulty: 'Medium',
    options: ['১', '২', '৩', '৪'],
    correctAnswer: '৩',
    explanation: '৮ × ৯ = ৭২; ৭৫ - ৭২ = ৩ অবশিষ্ট থাকে।',
    approvalStatus: 'Approved',
    usageCount: 6,
    usageHistory: [],
  },
  {
    id: 'q-c03-geo-01',
    uniqueCode: 'Q-C03-GEO-001',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 5,
    chapterTitle: 'অধ্যায় ১: রেখা ও কোণ',
    topicTitle: 'সমকোণ ও সরলরেখা',
    questionType: 'mcq',
    examFormat: 'Both',
    questionText: 'একটি সমকোণের পরিমাপ কত ডিগ্রি?',
    marks: 1,
    difficulty: 'Easy',
    options: ['৪৫°', '৬০°', '৯০°', '১৮০°'],
    correctAnswer: '৯০°',
    explanation: 'পরস্পর লম্বভাবে ছেদকারী দুটি রেখার মধ্যবর্তী কোণ ৯০° যা সমকোণ।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 15,
    usageHistory: [],
  },
  {
    id: 'q-c03-geo-02',
    uniqueCode: 'Q-C03-GEO-002',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 6,
    chapterTitle: 'অধ্যায় ২: জ্যামিতিক চিত্র',
    topicTitle: 'ত্রিভুজ ও চতুর্ভুজ অঙ্কন',
    questionType: 'geometry_drawing',
    examFormat: 'Offline',
    questionText: 'রুলার ও পেন্সিল ব্যবহার করে একটি ৪ সেমি বাহুবিশিষ্ট বর্গক্ষেত্র আঁক এবং বাহুগুলো চিহ্নিত কর।',
    marks: 5,
    difficulty: 'Medium',
    correctAnswer: '৪ সেমি বাহু এবং প্রতিটি কোণ ৯০° বিশিষ্ট চতুর্ভুজ',
    explanation: 'বর্গের চারটি বাহুই সমান এবং চারটি কোণই সমকোণ।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 7,
    usageHistory: [],
  },

  // --- Class Three: বাংলা ---
  {
    id: 'q-c03-bng-01',
    uniqueCode: 'Q-C03-BNG-001',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'বাংলা',
    chapterNo: 1,
    chapterTitle: 'অধ্যায় ১: আমাদের এই বাংলাদেশ',
    topicTitle: 'শব্দার্থ ও মূলভাব',
    questionType: 'word_meaning',
    examFormat: 'Both',
    questionText: '\'শ্যামল\' শব্দটির সঠিক অর্থ কী?',
    marks: 1,
    difficulty: 'Easy',
    options: ['গাঢ় লাল', 'সবুজ বর্ণযুক্ত', 'সোনালি রং', 'নীল আকাশ'],
    correctAnswer: 'সবুজ বর্ণযুক্ত',
    explanation: 'শ্যামল অর্থ সবুজ বা শ্যামাভ বর্ণ।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 12,
    usageHistory: [],
  },
  {
    id: 'q-c03-bng-02',
    uniqueCode: 'Q-C03-BNG-002',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'বাংলা',
    chapterNo: 2,
    chapterTitle: 'অধ্যায় ২: রাজা ও তার তিন কন্যা',
    topicTitle: 'বাক্য মিলকরণ ও চরিত্র',
    questionType: 'matching',
    examFormat: 'Both',
    questionText: 'বামপাশের চরিত্রের সঙ্গে ডানপাশের উক্তি মিল কর:',
    marks: 3,
    difficulty: 'Medium',
    correctAnswer: 'শিমুল->মিষ্টির মতো; বকুল->চিনির মতো; পারুল->লবণের মতো',
    matchingPairs: [
      { left: 'বড় কন্যা শিমুল', right: 'মিষ্টির মতো ভালোবাসি' },
      { left: 'মেঝ কন্যা বকুল', right: 'চিনির মতো ভালোবাসি' },
      { left: 'ছোট কন্যা পারুল', right: 'লবণের মতো ভালোবাসি' },
    ],
    explanation: 'রাজার তিন কন্যা ভালোবাসার তুলনা করেছিল।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 9,
    usageHistory: [],
  },

  // --- Class Four & Five ---
  {
    id: 'q-c05-mth-01',
    uniqueCode: 'Q-C05-MAT-001',
    academicYear: '2026',
    classGrade: 'Class Five',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 3,
    chapterTitle: 'অধ্যায় ৩: চার প্রক্রিয়া সম্পর্কিত সমস্যাবলি',
    topicTitle: 'ঐকিক নিয়ম ও সমস্যা সমাধান',
    questionType: 'mcq',
    examFormat: 'Both',
    questionText: '৮টি ডিমের দাম ৭২ টাকা হলে, ১৫টি ডিমের দাম কত টাকা হবে?',
    marks: 1,
    difficulty: 'Medium',
    options: ['১২০ টাকা', '১৩৫ টাকা', '১৩০ টাকা', '১৪০ টাকা'],
    correctAnswer: '১৩৫ টাকা',
    explanation: '১টি ডিমের দাম = ৭২ ÷ ৮ = ৯ টাকা; ১৫টি ডিমের দাম = ১৫ × ৯ = ১৩৫ টাকা।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 22,
    usageHistory: [],
  },
  {
    id: 'q-c05-mth-02',
    uniqueCode: 'Q-C05-MAT-002',
    academicYear: '2026',
    classGrade: 'Class Five',
    subject: 'গণিত ও জ্যামিতি',
    chapterNo: 5,
    chapterTitle: 'অধ্যায় ৫: গুণনীয়ক এবং গুণিতক',
    topicTitle: 'গ.সা.গু ও ল.সা.গু',
    questionType: 'fill_in_blank',
    examFormat: 'Both',
    questionText: '১২, ১৮ ও ২৪ এর ল.সা.গু হল _____।',
    marks: 1,
    difficulty: 'Medium',
    correctAnswer: '৭২',
    explanation: '১২, ১৮, ২৪ এর মৌলিক উৎপাদক নিলে ল.সা.গু পাওয়া যায় ৭২।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 18,
    usageHistory: [],
  },

  // --- Class Six to Ten: বিজ্ঞান ও গণিত ---
  {
    id: 'q-c06-mth-01',
    uniqueCode: 'Q-C06-MAT-001',
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    chapterNo: 1,
    chapterTitle: 'অধ্যায় ১: সংখ্যার গল্প ও স্বাভাবিক সংখ্যা',
    topicTitle: 'রোমান সংখ্যা ও মৌলিক সংখ্যা',
    questionType: 'mcq',
    examFormat: 'Online',
    questionText: '৫০ এর চেয়ে বড় এবং ৬০ এর চেয়ে ছোট মৌলিক সংখ্যা কয়টি?',
    marks: 1,
    difficulty: 'Medium',
    options: ['১টি', '২টি', '৩টি', '৪টি'],
    correctAnswer: '২টি',
    explanation: 'সংখ্যা দুটি হলো ৫৩ এবং ৫৯।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 19,
    usageHistory: [],
  },
  {
    id: 'q-c06-mth-02',
    uniqueCode: 'Q-C06-MAT-002',
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    chapterNo: 2,
    chapterTitle: 'অধ্যায় ২: দ্বিমাত্রিক বস্তুর গল্প',
    topicTitle: 'ক্ষেত্রফল ও পরিসীমা',
    questionType: 'mcq',
    examFormat: 'Both',
    questionText: 'একটি আয়তাকার বাগানের দৈর্ঘ্য ২০ মিটার ও প্রস্থ ১৫ মিটার হলে এর পরিসীমা কত মিটার?',
    marks: 1,
    difficulty: 'Easy',
    options: ['৩৫ মিটার', '৭০ মিটার', '৩০০ মিটার', '১৪০ মিটার'],
    correctAnswer: '৭০ মিটার',
    explanation: 'পরিসীমা = ২ × (দৈর্ঘ্য + প্রস্থ) = ২ × (২০ + ১৫) = ৭০ মিটার।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 16,
    usageHistory: [],
  },
  {
    id: 'q-c09-phy-01',
    uniqueCode: 'Q-C09-PHY-001',
    academicYear: '2026',
    classGrade: 'Class Nine',
    subject: 'পদার্থ বিজ্ঞান',
    chapterNo: 2,
    chapterTitle: 'অধ্যায় ২: গতি (Motion)',
    topicTitle: 'গতির সমীকরণ ও ত্বরণ',
    questionType: 'mcq',
    examFormat: 'Online',
    questionText: 'একটি বস্তু স্থির অবস্থান থেকে ২ m/s² সুষম ত্বরণে চললে ৫ সেকেন্ড পর এর বেগ কত হবে?',
    marks: 1,
    difficulty: 'Medium',
    options: ['৫ m/s', '১০ m/s', '১৫ m/s', '২৫ m/s'],
    correctAnswer: '১০ m/s',
    explanation: 'v = u + at = 0 + (2 × 5) = 10 m/s।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 25,
    usageHistory: [],
  },
  {
    id: 'q-c09-phy-02',
    uniqueCode: 'Q-C09-PHY-002',
    academicYear: '2026',
    classGrade: 'Class Nine',
    subject: 'পদার্থ বিজ্ঞান',
    chapterNo: 3,
    chapterTitle: 'অধ্যায় ৩: বল (Force)',
    topicTitle: 'নিউটনের দ্বিতীয় সূত্র ও ভরবেগ',
    questionType: 'mcq',
    examFormat: 'Online',
    questionText: '১০ কেজি ভরের একটি বস্তুর ওপর ৫০ নিউটন বল প্রয়োগ করলে ত্বরণ কত হবে?',
    marks: 1,
    difficulty: 'Easy',
    options: ['০.২ m/s²', '৫ m/s²', '৫০ m/s²', '৫০০ m/s²'],
    correctAnswer: '৫ m/s²',
    explanation: 'F = ma ⇒ a = F / m = 50 / 10 = 5 m/s²।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 21,
    usageHistory: [],
  },
  {
    id: 'q-c10-chm-01',
    uniqueCode: 'Q-C10-CHM-001',
    academicYear: '2026',
    classGrade: 'Class Ten',
    subject: 'রসায়ন',
    chapterNo: 3,
    chapterTitle: 'অধ্যায় ৩: পদার্থের গঠন',
    topicTitle: 'আইসোটোপ ও ইলেকট্রন বিন্যাস',
    questionType: 'mcq',
    examFormat: 'Online',
    questionText: 'কোন মৌলটির ইলেকট্রন বিন্যাস ২, ৮, ৮, ১?',
    marks: 1,
    difficulty: 'Easy',
    options: ['সোডিয়াম (Na)', 'পটাসিয়াম (K)', 'ক্যালসিয়াম (Ca)', 'ক্লোরিন (Cl)'],
    correctAnswer: 'পটাসিয়াম (K)',
    explanation: 'পারমাণবিক সংখ্যা ১৯ বিশিষ্ট মৌল হলো পটাসিয়াম (K)।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 17,
    usageHistory: [],
  },
  {
    id: 'q-c10-chm-02',
    uniqueCode: 'Q-C10-CHM-002',
    academicYear: '2026',
    classGrade: 'Class Ten',
    subject: 'রসায়ন',
    chapterNo: 4,
    chapterTitle: 'অধ্যায় ৪: পর্যায় সারণি',
    topicTitle: 'পর্যায়বৃত্ত ধর্ম ও তড়িৎ ঋণাত্মকতা',
    questionType: 'mcq',
    examFormat: 'Online',
    questionText: 'পর্যায় সারণির একই পর্যায়ের বাম থেকে ডানে গেলে পরমাণুর আকার—',
    marks: 1,
    difficulty: 'Medium',
    options: ['বৃদ্ধি পায়', 'হ্রাস পায়', 'অপরিবর্তিত থাকে', 'প্রথমে কমে পরে বাড়ে'],
    correctAnswer: 'হ্রাস পায়',
    explanation: 'পরমাণুর প্রোটন সংখ্যা বৃদ্ধির কারণে নিউক্লিয়াসের আকর্ষণ বাড়ে ও আকার হ্রাস পায়।',
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 14,
    usageHistory: [],
  },
];

// ============================================================================
// INITIAL SEED ANNUAL SYLLABUS
// ============================================================================

const SEED_SYLLABUSES: AnnualSyllabus[] = [
  {
    id: 'syl-2026-c03-mth',
    academicYear: '2026',
    classGrade: 'Class Three',
    subject: 'গণিত ও জ্যামিতি',
    version: '1.0',
    status: 'Active',
    schoolName: 'যোগ বিয়োগ আদর্শ একাডেমি',
    totalChapters: 6,
    totalLessons: 18,
    testedChaptersCount: 3,
    remainingChaptersCount: 3,
    testedTopicsCount: 8,
    remainingTopicsCount: 10,
    progressPercentage: 50,
    lastExamDate: '2026-02-05',
    nextExamDate: '2026-02-12',
    approvedAt: '2026-01-05',
    approvedBy: 'মাস্টার সুপার অ্যাডমিন',
    uploadedAt: '2026-01-02',
    chapters: [
      {
        id: 'chap-3m-1',
        chapterNo: 1,
        title: 'সংখ্যা ও গণনা (১-১০,০০০)',
        testedCount: 3,
        lessons: [
          {
            id: 'les-3m-1-1',
            lessonNo: 1,
            title: 'স্থানীয় মান নির্ণয় ও তুলনা',
            topics: [
              {
                id: 'top-3m-1-1-1',
                title: 'একক, দশক, শতক, হাজার স্থানীয় মান',
                subtopics: ['৪ অঙ্কের সংখ্যা গঠন', 'ছোট থেকে বড় ক্রম'],
                definitions: ['স্থানীয় মান', 'প্রকৃত মান'],
                formulas: ['১ শতক = ১০ দশক'],
                learningOutcomes: ['৪ অঙ্কের সংখ্যা নির্ভুলভাবে পড়তে ও লিখতে পারবে'],
                examSuitability: 'High',
                testedCount: 3,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-3m-2',
        chapterNo: 2,
        title: 'যোগ ও বিয়োগের প্রয়োগ',
        testedCount: 2,
        lessons: [
          {
            id: 'les-3m-2-1',
            lessonNo: 1,
            title: 'হাতে রেখে যোগ ও ধার নিয়ে বিয়োগ',
            topics: [
              {
                id: 'top-3m-2-1-1',
                title: 'বাস্তব জীবনের সমস্যাভিত্তিক সমাধান',
                subtopics: ['টাকা-পয়সার হিসেব', 'বয়সের অংক'],
                definitions: ['যোগফল', 'বিয়োজ্য', 'বিয়োজক'],
                formulas: ['বিয়োজ্য - বিয়োজক = বিয়োগফল'],
                learningOutcomes: ['দৈনন্দিন হিসাবের যোগ-বিয়োগ সমাধান করতে পারবে'],
                examSuitability: 'High',
                testedCount: 2,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-3m-3',
        chapterNo: 3,
        title: 'গুণ ও নামতার জাদু',
        testedCount: 1,
        lessons: [
          {
            id: 'les-3m-3-1',
            lessonNo: 1,
            title: '১ থেকে ২০ এর নামতা ও সহজ গুণ',
            topics: [
              {
                id: 'top-3m-3-1-1',
                title: 'গুণ্য ও গুণক বিশ্লেষণ',
                subtopics: ['শূন্য দ্বারা গুণ', '১০ ও ১০০ দ্বারা গুণ'],
                definitions: ['গুণফল', 'গুণক'],
                formulas: ['গুণ্য × গুণক = গুণফল'],
                learningOutcomes: ['দ্রুত নামতা স্মরণে এনে গুণ করতে পারবে'],
                examSuitability: 'High',
                testedCount: 1,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-3m-4',
        chapterNo: 4,
        title: 'ভাগ প্রক্রিয়া ও ভগ্নাংশ পরিচিতি',
        testedCount: 0,
        lessons: [
          {
            id: 'les-3m-4-1',
            lessonNo: 1,
            title: 'ভাগশেষসহ ও ভাগশেষহীন ভাগ',
            topics: [
              {
                id: 'top-3m-4-1-1',
                title: 'ভাজ্য, ভাজক, ভাগফল সম্পর্ক',
                subtopics: ['ভাগ যাচাই সূত্র', 'অর্ধেক ও এক-চতুর্থাংশ'],
                definitions: ['ভাজ্য', 'ভাজক', 'ভাগশেষ'],
                formulas: ['ভাজ্য = ভাজক × ভাগফল + ভাগশেষ'],
                learningOutcomes: ['ভাগ সমস্যা ও ভগ্নাংশ চিহ্নিত করতে পারবে'],
                examSuitability: 'High',
                testedCount: 0,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-3m-5',
        chapterNo: 5,
        title: 'পরিমাপ ও সময় গণনা',
        testedCount: 0,
        lessons: [
          {
            id: 'les-3m-5-1',
            lessonNo: 1,
            title: 'দৈর্ঘ্য, ওজন ও ঘড়ির কাঁটা দেখা',
            topics: [
              {
                id: 'top-3m-5-1-1',
                title: 'মিটার, সেন্টিমিটার, কিলোগ্রাম ও মিনিট-সেকেন্ড',
                subtopics: ['ক্যালেন্ডার ও দিন গণনা', 'ঘড়ির সঠিক সময়'],
                definitions: ['পরিমাপের একক'],
                formulas: ['১ মিটার = ১০০ সেমি', '১ কিগ্রা = ১০০০ গ্রাম'],
                learningOutcomes: ['বাস্তব বস্তুর ওজন ও দৈর্ঘ্য মাপতে পারবে'],
                examSuitability: 'Medium',
                testedCount: 0,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-3m-6',
        chapterNo: 6,
        title: 'জ্যামিতিক আকৃতি ও প্যাটার্ন',
        testedCount: 0,
        lessons: [
          {
            id: 'les-3m-6-1',
            lessonNo: 1,
            title: 'বিন্দু, রেখা, কোণ ও তল',
            topics: [
              {
                id: 'top-3m-6-1-1',
                title: 'ত্রিভুজ, চতুর্ভুজ ও বৃত্তের বৈশিষ্ট্য',
                subtopics: ['সমকোণ শনাক্তকরণ', 'রঙিন প্যাটার্ন'],
                definitions: ['সমকোণ', 'বর্গ', 'বৃত্ত'],
                formulas: ['বর্গের ৪ বাহু সমান'],
                learningOutcomes: ['জ্যামিতিক আকৃতি শনাক্ত ও আঁকতে পারবে'],
                examSuitability: 'High',
                testedCount: 0,
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'syl-2026-c09-phy',
    academicYear: '2026',
    classGrade: 'Class Nine',
    subject: 'পদার্থ বিজ্ঞান',
    version: '1.0',
    status: 'Active',
    schoolName: 'যোগ বিয়োগ বিজ্ঞান একাডেমি',
    totalChapters: 5,
    totalLessons: 15,
    testedChaptersCount: 2,
    remainingChaptersCount: 3,
    testedTopicsCount: 6,
    remainingTopicsCount: 9,
    progressPercentage: 40,
    lastExamDate: '2026-02-06',
    nextExamDate: '2026-02-13',
    approvedAt: '2026-01-05',
    approvedBy: 'মাস্টার সুপার অ্যাডমিন',
    uploadedAt: '2026-01-03',
    chapters: [
      {
        id: 'chap-9p-1',
        chapterNo: 1,
        title: 'ভৌত রাশি ও পরিমাপ',
        testedCount: 2,
        lessons: [
          {
            id: 'les-9p-1-1',
            lessonNo: 1,
            title: 'পরিমাপের যন্ত্রপাতি ও ত্রুটি',
            topics: [
              {
                id: 'top-9p-1-1-1',
                title: 'ভার্নিয়ার স্কেল ও স্ক্রু গজ',
                subtopics: ['ভার্নিয়ার ধ্রুবক', 'পিচ ও লঘিষ্ঠ গণন'],
                definitions: ['মৌলিক রাশি', 'লব্ধ রাশি'],
                formulas: ['LC = s / n'],
                learningOutcomes: ['সূক্ষ্ম পরিমাপ নির্ভুলভাবে সম্পাদন করতে পারবে'],
                examSuitability: 'High',
                testedCount: 2,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-9p-2',
        chapterNo: 2,
        title: 'গতি (Motion)',
        testedCount: 3,
        lessons: [
          {
            id: 'les-9p-2-1',
            lessonNo: 1,
            title: 'গতির সমীকরণ ও লেখচিত্র',
            topics: [
              {
                id: 'top-9p-2-1-1',
                title: 'সুষম ত্বরণ ও মুক্তভাবে পড়ন্ত বস্তু',
                subtopics: ['বেগ-সময় লেখচিত্র', 'দূরত্ব নির্ণয়'],
                definitions: ['ত্বরণ', 'মন্দন', 'পরম গতি'],
                formulas: ['v = u + at', 's = ut + 0.5at²', 'v² = u² + 2as'],
                learningOutcomes: ['গতির গাণিতিক সমস্যা সমাধান করতে পারবে'],
                examSuitability: 'High',
                testedCount: 3,
              },
            ],
          },
        ],
      },
      {
        id: 'chap-9p-3',
        chapterNo: 3,
        title: 'বল (Force)',
        testedCount: 0,
        lessons: [
          {
            id: 'les-9p-3-1',
            lessonNo: 1,
            title: 'নিউটনের গতিসূত্র ও মহাকর্ষ',
            topics: [
              {
                id: 'top-9p-3-1-1',
                title: 'ভরবেগ সংরক্ষণ সূত্র ও ঘর্ষণ',
                subtopics: ['স্থিতি ঘর্ষণ', 'গতীয় ঘর্ষণ', 'নিরাপদ ভ্রমণ'],
                definitions: ['জড়তা', 'বল', 'ঘর্ষণ বল'],
                formulas: ['F = ma', 'm1u1 + m2u2 = m1v1 + m2v2'],
                learningOutcomes: ['বলের প্রভাব ও ভরবেগের নিত্যতা বিশ্লেষণ করতে পারবে'],
                examSuitability: 'High',
                testedCount: 0,
              },
            ],
          },
        ],
      },
    ],
  },
];

// ============================================================================
// INITIAL SEED SCHEDULE CONFIGURATIONS
// ============================================================================

const makeDefaultSchedule = (
  id: string,
  classGrade: ClassGrade,
  subject: string,
  intervalDays = 1,
  genTime = '08:00',
  pubTime = '08:00'
): ClassSubjectScheduleConfig => ({
  id,
  classGrade,
  subject,
  academicYear: '2026',
  autoGenerateEnabled: true,
  generationScheduleType:
    intervalDays === 1 ? 'daily' : intervalDays === 7 ? 'weekly_day' : intervalDays === 2 ? 'every_2_days' : 'every_3_days',
  generationTime: genTime,
  generationIntervalDays: intervalDays,
  generationStartDate: '2026-02-01',
  generationIsIndefinite: true,
  generationMode: 'Fully Automatic',
  autoPublishEnabled: true,
  publishScheduleType:
    intervalDays === 1 ? 'daily' : intervalDays === 7 ? 'weekly_day' : intervalDays === 2 ? 'every_2_days' : 'every_3_days',
  publishTime: pubTime,
  publishIntervalDays: intervalDays,
  publishSelectedDates: [],
  publishMode: 'MODE A – FULL AUTO',
  examStartTime: '20:00',
  examDurationMinutes: 45,
  targetTotalMarks: 50,
  examFormatMode: 'Both',
  enforceAllChapters: true,
  nextGenerationAt:
    intervalDays === 1
      ? `প্রতিদিন ${genTime} (নির্ধারিত সময়)`
      : `প্রতি ${toBnNumber(intervalDays)} দিন পরপর ${genTime}`,
  nextPublishAt:
    intervalDays === 1
      ? `প্রতিদিন অটো পাবলিশ ${pubTime}`
      : `স্বয়ংক্রিয় পাবলিশ ${pubTime}`,
  isPaused: false,
});

function buildDefaultSchedulesForAllSubjects(): ClassSubjectScheduleConfig[] {
  const allGrades: ClassGrade[] = [...PRIMARY_CLASSES, ...SECONDARY_CLASSES];
  const schedules: ClassSubjectScheduleConfig[] = [];
  allGrades.forEach((grade) => {
    const subs = getNctbSubjectsByClassGrade(grade);
    const list = subs.length > 0 ? subs : PRIMARY_CLASSES.includes(grade) ? PRIMARY_SUBJECTS : SECONDARY_SUBJECTS;
    list.forEach((subj, idx) => {
      const code = grade.replace(/\s+/g, '').slice(0, 4).toLowerCase();
      schedules.push(makeDefaultSchedule(`sch-${code}-${idx + 1}`, grade, subj, 1, '08:00', '08:00'));
    });
  });
  return schedules;
}

const SEED_SCHEDULES: ClassSubjectScheduleConfig[] = buildDefaultSchedulesForAllSubjects();

function buildSeedPaper(
  id: string,
  paperCode: string,
  classGrade: ClassGrade,
  subject: string,
  title: string,
  examType: 'Online' | 'Offline',
  questions: QuestionItem[],
  opts?: {
    isDemo?: boolean;
    isPastArchive?: boolean;
    publishDate?: string;
    examCategory?: ExamCategory;
    durationMinutes?: number;
  }
): QuestionPaper {
  const canonicalSubject = normalizeSubjectAlias(subject, classGrade);
  const normalizedQuestions = questions.map((q) => ({
    ...q,
    subject: normalizeSubjectAlias(q.subject || canonicalSubject, classGrade),
  }));
  const answerKey: Record<string, string> = {};
  normalizedQuestions.forEach((q) => {
    answerKey[q.id] = q.correctAnswer;
  });
  const totalMarks = normalizedQuestions.reduce((sum, q) => sum + q.marks, 0) || (examType === 'Online' ? 5 : 20);
  const pubDate = opts?.publishDate || new Date().toISOString().split('T')[0];
  return {
    id,
    paperCode,
    academicYear: '2026',
    classGrade,
    subject: canonicalSubject,
    title,
    instruction:
      examType === 'Online'
        ? 'প্রতিটি প্রশ্নের সঠিক উত্তর নির্বাচন করুন এবং সময় শেষ হওয়ার আগেই সাবমিট করুন।'
        : 'অফলাইনে সমাধানকৃত উত্তরপত্র পরদিন সংশ্লিষ্ট শিক্ষকের নিকট জমা দিতে হবে।',
    examType,
    examCategory: opts?.examCategory || (opts?.isPastArchive ? 'মডেল টেস্ট' : 'সাপ্তাহিক টেস্ট'),
    durationMinutes: opts?.durationMinutes || (examType === 'Online' ? 20 : 45),
    totalMarks,
    passMarks: Math.max(1, Math.round(totalMarks * 0.4)),
    status: 'Published',
    approvalStatus: 'Approved',
    generationMode: 'Fully Automatic',
    publishMode: 'MODE A – FULL AUTO',
    generatedDate: pubDate,
    publishDate: pubDate,
    targetDate: pubDate,
    examStartDate: pubDate,
    examEndDate: pubDate,
    chapterIds: ['1', '2'],
    topicIds: ['মৌলিক অধ্যায়'],
    sets: {
      A: { setId: 'A', questions: normalizedQuestions, answerKey, answerKeys: answerKey },
      B: { setId: 'B', questions: [...normalizedQuestions].reverse(), answerKey, answerKeys: answerKey },
      C: { setId: 'C', questions: normalizedQuestions, answerKey, answerKeys: answerKey },
      D: { setId: 'D', questions: [...normalizedQuestions].reverse(), answerKey, answerKeys: answerKey },
    },
    retakeAllowed: true,
    maxRetakeAttempts: 5,
    isDemo: opts?.isDemo ?? false,
    isPastArchive: opts?.isPastArchive ?? false,
  };
}

function makeQuickQ(
  id: string,
  classGrade: ClassGrade,
  subject: string,
  questionText: string,
  options: string[],
  correctAnswer: string,
  examFormat: QuestionExamFormat = 'Online',
  questionType: QuestionType = 'mcq',
  marks = 1
): QuestionItem {
  return {
    id,
    academicYear: '2026',
    classGrade,
    subject,
    chapterNo: 1,
    chapterTitle: `${subject} - অধ্যায় ১`,
    topicTitle: 'মূল পাঠ অনুশীলনী',
    questionType,
    examFormat,
    questionText,
    marks,
    difficulty: 'Medium',
    options: questionType === 'mcq' ? options : undefined,
    correctAnswer,
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 1,
    usageHistory: [],
  };
}

const SEED_QUESTION_PAPERS: QuestionPaper[] = [
  // Class Three (2 Demo Papers: 1 Online + 1 Offline)
  buildSeedPaper('qp-demo-c3-1', 'QP-2026-C3-DEMO1', 'Class Three', 'গণিত ও জ্যামিতি', '৩য় শ্রেণি ডেমো অনলাইন পরীক্ষা: সংখ্যা ও জ্যামিতি', 'Online', [
    SEED_QUESTIONS[0],
    SEED_QUESTIONS[4],
    SEED_QUESTIONS[2],
    makeQuickQ('qd-c3-1', 'Class Three', 'গণিত ও জ্যামিতি', 'একটি ত্রিভুজের কয়টি বাহু থাকে?', ['২টি', '৩টি', '৪টি', '৫টি'], '৩টি'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c3-2', 'QP-2026-C3-DEMO2', 'Class Three', 'বাংলা', '৩য় শ্রেণি ডেমো অফলাইন ওয়ার্কশিট: আমাদের বাংলাদেশ', 'Offline', [
    SEED_QUESTIONS[6],
    makeQuickQ('qd-c3-2', 'Class Three', 'বাংলা', 'একটি সুন্দর অনুচ্ছেদ লিখ: আমার প্রিয় ঋতু।', [], 'বসন্ত ঋতু বাংলাদেশের সবচেয়ে সুন্দর ঋতু।', 'Offline', 'descriptive', 5),
  ], { isDemo: true }),

  // Class Four (2 Demo Papers)
  buildSeedPaper('qp-demo-c4-1', 'QP-2026-C4-DEMO1', 'Class Four', 'গণিত ও জ্যামিতি', '৪র্থ শ্রেণি ডেমো অনলাইন পরীক্ষা: গুণ ও ভাগ', 'Online', [
    makeQuickQ('qd-c4-1', 'Class Four', 'গণিত ও জ্যামিতি', '১২৫ × ৮ = কত?', ['৯০০', '১০০০', '১১০০', '১২০০'], '১০০০'),
    makeQuickQ('qd-c4-2', 'Class Four', 'গণিত ও জ্যামিতি', '৯৯৯ এর পরবর্তী সংখ্যা কোনটি?', ['৯৯৮', '১০০০', '১০০১', '৯৯০'], '১০০০'),
    makeQuickQ('qd-c4-3', 'Class Four', 'গণিত ও জ্যামিতি', '১ ঘন্টায় কত মিনিট?', ['৩০ মিনিট', '৬০ মিনিট', '৯০ মিনিট', '১২০ মিনিট'], '৬০ মিনিট'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c4-2', 'QP-2026-C4-DEMO2', 'Class Four', 'প্রাথমিক বিজ্ঞান', '৪র্থ শ্রেণি ডেমো অফলাইন প্রশ্ন: জীব ও পরিবেশ', 'Offline', [
    makeQuickQ('qd-c4-4', 'Class Four', 'প্রাথমিক বিজ্ঞান', 'উদ্ভিদ কীভাবে খাদ্য তৈরি করে তা ৩ বাক্যে লিখ।', [], 'সালোকসংশ্লেষণ প্রক্রিয়ায় সূর্যালোকের উপস্থিতিতে উদ্ভিদ খাদ্য তৈরি করে।', 'Offline', 'descriptive', 5),
  ], { isDemo: true }),

  // Class Five (2 Demo Papers + 1 Past Archive)
  buildSeedPaper('qp-demo-c5-1', 'QP-2026-C5-DEMO1', 'Class Five', 'গণিত ও জ্যামিতি', '৫ম শ্রেণি বৃত্তি ডেমো অনলাইন পরীক্ষা: ঐকিক নিয়ম ও ল.সা.গু', 'Online', [
    SEED_QUESTIONS[8],
    makeQuickQ('qd-c5-1', 'Class Five', 'গণিত ও জ্যামিতি', '১২ ও ১৮ এর গ.সা.গু কত?', ['৩', '৬', '৯', '৩৬'], '৬'),
    makeQuickQ('qd-c5-2', 'Class Five', 'গণিত ও জ্যামিতি', 'একটি বৃত্তের বৃহত্তম জ্যা-কে কী বলে?', ['ব্যাসার্ধ', 'ব্যাস', 'পরিধি', 'চাপ'], 'ব্যাস'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c5-2', 'QP-2026-C5-DEMO2', 'Class Five', 'ইংরেজি', '৫ম শ্রেণি ডেমো অফলাইন মডেল প্রশ্ন: English Grammar', 'Offline', [
    makeQuickQ('qd-c5-3', 'Class Five', 'ইংরেজি', 'Write a short paragraph on "Your Aim in Life" (5 sentences).', [], 'My aim in life is to become an honest teacher.', 'Offline', 'paragraph', 5),
  ], { isDemo: true, isPastArchive: true, publishDate: '2026-01-25' }),

  // Class Six (2 Demo Papers)
  buildSeedPaper('qp-demo-c6-1', 'QP-2026-C6-DEMO1', 'Class Six', 'গণিত', '৬ষ্ঠ শ্রেণি ডেমো অনলাইন পরীক্ষা: স্বাভাবিক সংখ্যা ও পরিসীমা', 'Online', [
    SEED_QUESTIONS[10],
    SEED_QUESTIONS[11],
    makeQuickQ('qd-c6-1', 'Class Six', 'গণিত', 'সবচেয়ে ছোট মৌলিক সংখ্যা কোনটি?', ['১', '২', '৩', '৫'], '২'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c6-2', 'QP-2026-C6-DEMO2', 'Class Six', 'ইংরেজি', '৬ষ্ঠ শ্রেণি ডেমো অফলাইন প্রশ্ন: Parts of Speech & Reading', 'Offline', [
    makeQuickQ('qd-c6-2', 'Class Six', 'ইংরেজি', 'Identify the Noun, Verb and Adjective in: "The brave boy runs fast."', [], 'Noun: boy, Verb: runs, Adjective: brave', 'Offline', 'short_answer', 5),
  ], { isDemo: true }),

  // Class Seven (2 Demo Papers)
  buildSeedPaper('qp-demo-c7-1', 'QP-2026-C7-DEMO1', 'Class Seven', 'গণিত', '৭ম শ্রেণি ডেমো অনলাইন পরীক্ষা: বীজগণিতীয় সূত্রাবলি', 'Online', [
    makeQuickQ('qd-c7-1', 'Class Seven', 'গণিত', '(a + b)² এর বিস্তৃত রূপ কোনটি?', ['a² + b²', 'a² + 2ab + b²', 'a² - 2ab + b²', '2a + 2b'], 'a² + 2ab + b²'),
    makeQuickQ('qd-c7-2', 'Class Seven', 'গণিত', 'x + 5 = 12 হলে x এর মান কত?', ['5', '6', '7', '17'], '7'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c7-2', 'QP-2026-C7-DEMO2', 'Class Seven', 'ইংরেজি', '৭ম শ্রেণি ডেমো অফলাইন প্রশ্ন: Tense & Sentence Transformation', 'Offline', [
    makeQuickQ('qd-c7-3', 'Class Seven', 'ইংরেজি', 'Change into Present Continuous: "She reads a book."', [], 'She is reading a book.', 'Offline', 'short_answer', 5),
  ], { isDemo: true }),

  // Class Eight (2 Demo Papers)
  buildSeedPaper('qp-demo-c8-1', 'QP-2026-C8-DEMO1', 'Class Eight', 'গণিত', '৮ম শ্রেণি জুনিয়র বৃত্তি ডেমো অনলাইন পরীক্ষা: প্যাটার্ন ও মুনাফা', 'Online', [
    makeQuickQ('qd-c8-1', 'Class Eight', 'গণিত', '১, ৪, ৯, ১৬, ... তালিকার পরবর্তী সংখ্যাটি কত?', ['২০', '২৪', '২৫', '৩৬'], '২৫'),
    makeQuickQ('qd-c8-2', 'Class Eight', 'গণিত', 'সরল মুনাফা I = ?', ['Prn', 'P + r + n', 'P/rn', 'P(1+r)^n'], 'Prn'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c8-2', 'QP-2026-C8-DEMO2', 'Class Eight', 'উচ্চতর গণিত', '৮ম শ্রেণি ডেমো অফলাইন প্রশ্ন: সেট ও জ্যামিতি', 'Offline', [
    makeQuickQ('qd-c8-3', 'Class Eight', 'উচ্চতর গণিত', 'A = {1, 2, 3} ও B = {3, 4} হলে A ∪ B ও A ∩ B নির্ণয় কর।', [], 'A ∪ B = {1,2,3,4}, A ∩ B = {3}', 'Offline', 'math_problem', 5),
  ], { isDemo: true }),

  // Class Nine (2 Demo Papers)
  buildSeedPaper('qp-demo-c9-1', 'QP-2026-C9-DEMO1', 'Class Nine', 'পদার্থ বিজ্ঞান', '৯ম শ্রেণি ডেমো অনলাইন পরীক্ষা: গতি ও বল', 'Online', [
    SEED_QUESTIONS[12],
    SEED_QUESTIONS[13],
    makeQuickQ('qd-c9-1', 'Class Nine', 'পদার্থ বিজ্ঞান', 'বলের এসআই (SI) একক কী?', ['জুল', 'নিউটন', 'ওয়াট', 'প্যাসকেল'], 'নিউটন'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c9-2', 'QP-2026-C9-DEMO2', 'Class Nine', 'বায়োলজি', '৯ম শ্রেণি ডেমো অফলাইন সৃজনশীল প্রশ্ন: জীবকোষ ও টিস্যু', 'Offline', [
    makeQuickQ('qd-c9-2', 'Class Nine', 'বায়োলজি', 'মাইটোকন্ড্রিয়াকে কোষের পাওয়ার হাউস বলা হয় কেন? ব্যাখ্যা কর।', [], 'ক্রেবস চক্রের মাধ্যমে ATP শক্তি উৎপাদনের কারণে।', 'Offline', 'creative', 5),
  ], { isDemo: true }),

  // Class Ten (2 Demo Papers + 1 Past Archive)
  buildSeedPaper('qp-demo-c10-1', 'QP-2026-C10-DEMO1', 'Class Ten', 'রসায়ন', '১০ম শ্রেণি এসএসসি ডেমো অনলাইন পরীক্ষা: পরমাণুর গঠন ও পর্যায় সারণি', 'Online', [
    SEED_QUESTIONS[14],
    SEED_QUESTIONS[15],
    makeQuickQ('qd-c10-1', 'Class Ten', 'রসায়ন', 'পানির অণুর আণবিক ভর কত?', ['১৬', '১৭', '১৮', '২০'], '১৮'),
  ], { isDemo: true }),
  buildSeedPaper('qp-demo-c10-2', 'QP-2026-C10-DEMO2', 'Class Ten', 'উচ্চতর গণিত', '১০ম শ্রেণি এসএসসি ডেমো অফলাইন সৃজনশীল: ত্রিকোণমিতি ও অসীম ধারা', 'Offline', [
    makeQuickQ('qd-c10-2', 'Class Ten', 'উচ্চতর গণিত', '1 + 1/2 + 1/4 + ... অসীম গুণোত্তর ধারাটির অসীমতক সমষ্টি নির্ণয় কর।', [], 'S∞ = a / (1 - r) = 1 / (1 - 0.5) = 2', 'Offline', 'math_problem', 5),
  ], { isDemo: true, isPastArchive: true, publishDate: '2026-01-28' }),
];

const makeAutoBankItem = (
  id: string,
  uniqueCode: string,
  classGrade: ClassGrade,
  subject: string,
  chapterTitle: string,
  questionText: string,
  options: string[],
  correctAnswer: string,
  explanation: string,
  questionType: QuestionType = 'mcq'
): QuestionItem => ({
  id,
  uniqueCode,
  academicYear: '2026',
  classGrade,
  subject,
  chapterNo: 1,
  chapterTitle,
  topicTitle: 'বার্ষিক পরীক্ষা প্রস্তুতি',
  questionType,
  examFormat: 'Online',
  questionText,
  marks: 1,
  difficulty: 'Medium',
  options: questionType === 'mcq' ? options : undefined,
  correctAnswer,
  explanation,
  approvalStatus: 'Approved',
  isDemo: false,
  usageCount: 1,
  usageHistory: [],
});

const C3_ANNUAL_MATH_Q1: QuestionItem[] = [
  makeAutoBankItem('qc3-am1-01', 'Q-C3-ANN-M01', 'Class Three', 'প্রাথমিক গণিত', 'সংখ্যা ও স্থানীয় মান', '৪৫৭২ সংখ্যাটিতে ৫-এর স্থানীয় মান কত?', ['৫০', '৫০০', '৫০০০', '৫'], '৫০০', '৫ শতকের ঘরে থাকায় স্থানীয় মান ৫ × ১০০ = ৫০০।'),
  makeAutoBankItem('qc3-am1-02', 'Q-C3-ANN-M02', 'Class Three', 'প্রাথমিক গণিত', 'সংখ্যা গঠন', 'চার অঙ্কের বৃহত্তম সংখ্যা কোনটি?', ['১০০০', '৯০০০', '৯৯৯০', '৯৯৯৯'], '৯৯৯৯', 'চারটি ৯ পরপর বসালে চার অঙ্কের বৃহত্তম সংখ্যা ৯৯৯৯ পাওয়া যায়।'),
  makeAutoBankItem('qc3-am1-03', 'Q-C3-ANN-M03', 'Class Three', 'প্রাথমিক গণিত', 'যোগ ও বিয়োগ', '৩৮৫ + ৪২৮ = কত?', ['৭১৩', '৮০৩', '৮১৩', '৮২৩'], '৮১৩', '৩৮৫ ও ৪২৮ যোগ করলে ৮১৩ হয়।'),
  makeAutoBankItem('qc3-am1-04', 'Q-C3-ANN-M04', 'Class Three', 'প্রাথমিক গণিত', 'বিয়োগ সমস্যা', '১০০০ থেকে ৩৫০ বিয়োগ করলে কত থাকে?', ['৫৫০', '৬৫০', '৭৫০', '৬০০'], '৬৫০', '১০০০ - ৩৫০ = ৬৫০।'),
  makeAutoBankItem('qc3-am1-05', 'Q-C3-ANN-M05', 'Class Three', 'প্রাথমিক গণিত', 'গুণ ও নামতা', '১৫ × ৭ = ১০৫ — উক্তিটি সত্য না মিথ্যা?', [], 'সত্য', '১৫ কে ৭ দিয়ে গুণ করলে গুণফল ১০৫ হয়।', 'true_false'),
  makeAutoBankItem('qc3-am1-06', 'Q-C3-ANN-M06', 'Class Three', 'প্রাথমিক গণিত', 'ভাগ প্রক্রিয়া', '৭৫ কে ৮ দিয়ে ভাগ করলে ভাগশেষ কত থাকে?', ['১', '২', '৩', '৪'], '৩', '৮ × ৯ = ৭২; ৭৫ - ৭২ = ৩ অবশিষ্ট থাকে।'),
  makeAutoBankItem('qc3-am1-07', 'Q-C3-ANN-M07', 'Class Three', 'প্রাথমিক গণিত', 'ঐকিক ও বাস্তব অংক', '১২টি কলমের দাম ৯৬ টাকা হলে, ১টি কলমের দাম কত টাকা?', ['৬ টাকা', '৭ টাকা', '৮ টাকা', '৯ টাকা'], '৮ টাকা', '৯৬ ÷ ১২ = ৮ টাকা।'),
  makeAutoBankItem('qc3-am1-08', 'Q-C3-ANN-M08', 'Class Three', 'প্রাথমিক গণিত', 'জোড়-বিজোড় সংখ্যা', '১ থেকে ৯ পর্যন্ত সবচেয়ে বড় বিজোড় সংখ্যা কোনটি?', ['৭', '৮', '৯', '১১'], '৯', 'এক অঙ্কের সবচেয়ে বড় বিজোড় সংখ্যা হলো ৯।'),
  makeAutoBankItem('qc3-am1-09', 'Q-C3-ANN-M09', 'Class Three', 'প্রাথমিক গণিত', 'ভাজ্য-ভাজক সম্পর্ক', '৮৪ ÷ ৬ = কত?', ['১২', '১৩', '১৪', '১৫'], '১৪', '৬ × ১৪ = ৮৪, তাই ভাগফল ১৪।'),
  makeAutoBankItem('qc3-am1-10', 'Q-C3-ANN-M10', 'Class Three', 'প্রাথমিক গণিত', 'সংখ্যা ধারণা', '৫টি দশক ও ৮টি একক মিলে কত হয়?', ['৮৫', '৫৮', '৫০৮', '৫৮০'], '৫৮', '৫ × ১০ + ৮ × ১ = ৫০ + ৮ = ৫৮।'),
];

const C3_ANNUAL_MATH_Q2: QuestionItem[] = [
  makeAutoBankItem('qc3-am2-01', 'Q-C3-ANN-M11', 'Class Three', 'প্রাথমিক গণিত', 'রেখা ও কোণ', 'একটি সমকোণের পরিমাপ কত ডিগ্রি?', ['৪৫°', '৬০°', '৯০°', '১৮০°'], '৯০°', 'সমকোণের মান সর্বদা ৯০°।'),
  makeAutoBankItem('qc3-am2-02', 'Q-C3-ANN-M12', 'Class Three', 'প্রাথমিক গণিত', 'ত্রিভুজ পরিচিতি', 'একটি ত্রিভুজের কয়টি বাহু থাকে?', ['২টি', '৩টি', '৪টি', '৫টি'], '৩টি', 'তিনটি রেখাংশ দ্বারা আবদ্ধ চিত্রই ত্রিভুজ।'),
  makeAutoBankItem('qc3-am2-03', 'Q-C3-ANN-M13', 'Class Three', 'প্রাথমিক গণিত', 'দৈর্ঘ্য পরিমাপ', '১ মিটার সমান কত সেন্টিমিটার?', ['১০ সেমি', '১০০ সেমি', '১০০০ সেমি', '৫০ সেমি'], '১০০ সেমি', '১ মিটার = ১০০ সেন্টিমিটার।'),
  makeAutoBankItem('qc3-am2-04', 'Q-C3-ANN-M14', 'Class Three', 'প্রাথমিক গণিত', 'ওজন পরিমাপ', '১ কিলোগ্রাম সমান কত গ্রাম?', ['১০০ গ্রাম', '৫০০ গ্রাম', '১০০০ গ্রাম', '২০০০ গ্রাম'], '১০০০ গ্রাম', '১ কেজি = ১০০০ গ্রাম।'),
  makeAutoBankItem('qc3-am2-05', 'Q-C3-ANN-M15', 'Class Three', 'প্রাথমিক গণিত', 'সময় গণনা', '১ ঘণ্টা সমান কত মিনিট?', ['৩০ মিনিট', '৪৫ মিনিট', '৬০ মিনিট', '৯০ মিনিট'], '৬০ মিনিট', '৬০ মিনিটে ১ ঘণ্টা হয়।'),
  makeAutoBankItem('qc3-am2-06', 'Q-C3-ANN-M16', 'Class Three', 'প্রাথমিক গণিত', 'সময় ও দিন', '১ দিন সমান কত ঘণ্টা?', ['১২ ঘণ্টা', '২৪ ঘণ্টা', '৩৬ ঘণ্টা', '৪৮ ঘণ্টা'], '২৪ ঘণ্টা', 'দিন ও রাত মিলিয়ে ২৪ ঘণ্টায় ১ দিন।'),
  makeAutoBankItem('qc3-am2-07', 'Q-C3-ANN-M17', 'Class Three', 'প্রাথমিক গণিত', 'ভগ্নাংশের যোগ', '১/২ অংশ এবং ১/২ অংশ যোগ করলে মোট কত হয়?', ['১/৪', '১/২', '১', '২'], '১', 'দুটি অর্ধেক অংশ যোগ করলে ১টি সম্পূর্ণ অংশ পাওয়া যায়।'),
  makeAutoBankItem('qc3-am2-08', 'Q-C3-ANN-M18', 'Class Three', 'প্রাথমিক গণিত', 'বর্গক্ষেত্র', 'একটি বর্গক্ষেত্রের ৪টি বাহুই সমান — উক্তিটি সত্য না মিথ্যা?', [], 'সত্য', 'বর্গের চারটি বাহুর দৈর্ঘ্য পরস্পর সমান এবং প্রতিটি কোণ সমকোণ।', 'true_false'),
  makeAutoBankItem('qc3-am2-09', 'Q-C3-ANN-M19', 'Class Three', 'প্রাথমিক গণিত', 'বাংলাদেশি মুদ্রা', '৫০০ টাকার একটি নোটে ১০০ টাকার কয়টি নোট পাওয়া যাবে?', ['৩টি', '৪টি', '৫টি', '১০টি'], '৫টি', '৫০০ ÷ ১০০ = ৫টি নোট।'),
  makeAutoBankItem('qc3-am2-10', 'Q-C3-ANN-M20', 'Class Three', 'প্রাথমিক গণিত', 'চতুর্ভুজ', 'একটি চতুর্ভুজের কয়টি কোণ থাকে?', ['২টি', '৩টি', '৪টি', '৬টি'], '৪টি', 'চতুর্ভুজের ৪টি বাহু ও ৪টি কোণ থাকে।'),
];

const C3_ANNUAL_ENG_Q1: QuestionItem[] = [
  makeAutoBankItem('qc3-ae1-01', 'Q-C3-ANN-E01', 'Class Three', 'প্রাথমিক ইংরেজি', 'Correct Spelling', 'Choose the correct spelling:', ['Schoole', 'School', 'Schol', 'Skool'], 'School', 'Correct spelling is S-C-H-O-O-L (বিদ্যালয়)।'),
  makeAutoBankItem('qc3-ae1-02', 'Q-C3-ANN-E02', 'Class Three', 'প্রাথমিক ইংরেজি', 'Singular & Plural', 'What is the plural form of "Book"?', ['Bookes', 'Books', 'Booking', 'Book'], 'Books', '"Book" এর বহুবচন হলো "Books".'),
  makeAutoBankItem('qc3-ae1-03', 'Q-C3-ANN-E03', 'Class Three', 'প্রাথমিক ইংরেজি', 'Opposite Word', 'What is the opposite word of "Happy"?', ['Glad', 'Sad', 'Kind', 'Good'], 'Sad', 'Happy (খুশি) এর বিপরীত শব্দ Sad (দুঃখিত)।'),
  makeAutoBankItem('qc3-ae1-04', 'Q-C3-ANN-E04', 'Class Three', 'প্রাথমিক ইংরেজি', 'Be Verb Use', 'Complete the sentence: "Rina ___ a good student."', ['am', 'is', 'are', 'were'], 'is', 'Third person singular subject "Rina" এর সাথে "is" বসে।'),
  makeAutoBankItem('qc3-ae1-05', 'Q-C3-ANN-E05', 'Class Three', 'প্রাথমিক ইংরেজি', 'Word Meaning', '"Teacher" শব্দের সঠিক বাংলা অর্থ কী?', ['ছাত্র', 'শিক্ষক', 'চিকিৎসক', 'কৃষক'], 'শিক্ষক', 'Teacher অর্থ শিক্ষক।'),
  makeAutoBankItem('qc3-ae1-06', 'Q-C3-ANN-E06', 'Class Three', 'প্রাথমিক ইংরেজি', 'Parts of Speech', 'Find the Noun in the sentence: "The bird flies high."', ['The', 'bird', 'flies', 'high'], 'bird', 'এখানে "bird" (পাখি) হলো একটি নামবাচক শব্দ বা Noun।'),
  makeAutoBankItem('qc3-ae1-07', 'Q-C3-ANN-E07', 'Class Three', 'প্রাথমিক ইংরেজি', 'Days of Week', 'How many days are there in a week?', ['5', '6', '7', '8'], '7', 'এক সপ্তাহে ৭ দিন (7 days) থাকে।'),
  makeAutoBankItem('qc3-ae1-08', 'Q-C3-ANN-E08', 'Class Three', 'প্রাথমিক ইংরেজি', 'Identifying Verb', '"I go to school every day." — এখানে "go" কোন Parts of Speech?', ['Noun', 'Pronoun', 'Verb', 'Adjective'], 'Verb', '"go" (যাওয়া) দ্বারা কাজ বোঝানো হয়েছে, তাই এটি Verb।'),
  makeAutoBankItem('qc3-ae1-09', 'Q-C3-ANN-E09', 'Class Three', 'প্রাথমিক ইংরেজি', 'General Sentence', '"The sun rises in the east." — উক্তিটি সত্য না মিথ্যা?', [], 'সত্য', 'সূর্য পূর্ব দিকে উদিত হয়, তাই উক্তিটি সত্য।', 'true_false'),
  makeAutoBankItem('qc3-ae1-10', 'Q-C3-ANN-E10', 'Class Three', 'প্রাথমিক ইংরেজি', 'Calendar Order', 'Which day comes right after Friday?', ['Thursday', 'Saturday', 'Sunday', 'Monday'], 'Saturday', 'শুক্রবারের (Friday) ঠিক পরের দিন শনিবার (Saturday)।'),
];

const C3_ANNUAL_ENG_Q2: QuestionItem[] = [
  makeAutoBankItem('qc3-ae2-01', 'Q-C3-ANN-E11', 'Class Three', 'প্রাথমিক ইংরেজি', 'Use of Articles', 'Choose the right article: "This is ___ apple."', ['a', 'an', 'the', 'no article'], 'an', '"apple" vowel (a) দিয়ে শুরু হওয়ায় পূর্বে "an" বসে।'),
  makeAutoBankItem('qc3-ae2-02', 'Q-C3-ANN-E12', 'Class Three', 'প্রাথমিক ইংরেজি', 'Use of Articles', 'Choose the right article: "I have ___ pen."', ['a', 'an', 'some', 'many'], 'a', '"pen" consonant (p) দিয়ে শুরু হওয়ায় পূর্বে "a" বসে।'),
  makeAutoBankItem('qc3-ae2-03', 'Q-C3-ANN-E13', 'Class Three', 'প্রাথমিক ইংরেজি', 'Gender Change', 'What is the feminine gender of "Boy"?', ['Man', 'Girl', 'King', 'Uncle'], 'Girl', 'Boy (বালক) এর স্ত্রীলিঙ্গ Girl (বালিকা)।'),
  makeAutoBankItem('qc3-ae2-04', 'Q-C3-ANN-E14', 'Class Three', 'প্রাথমিক ইংরেজি', 'Number (Plural)', 'What is the plural form of "Box"?', ['Boxs', 'Boxes', 'Boxen', 'Box'], 'Boxes', 'শেষে x থাকলে বহুবচন করতে -es যোগ হয়ে "Boxes" হয়।'),
  makeAutoBankItem('qc3-ae2-05', 'Q-C3-ANN-E15', 'Class Three', 'প্রাথমিক ইংরেজি', 'Present Continuous', 'Complete the sentence: "They ___ playing football now."', ['is', 'am', 'are', 'was'], 'are', 'Plural subject "They" এর সাথে Present Continuous এ "are" বসে।'),
  makeAutoBankItem('qc3-ae2-06', 'Q-C3-ANN-E16', 'Class Three', 'প্রাথমিক ইংরেজি', 'Vocabulary', '"Honesty is the best policy." — এখানে "Honesty" অর্থ কী?', ['দয়া', 'সততা', 'সাহস', 'ধৈর্য'], 'সততা', 'Honesty অর্থ সততা।'),
  makeAutoBankItem('qc3-ae2-07', 'Q-C3-ANN-E17', 'Class Three', 'প্রাথমিক ইংরেজি', 'Vowels & Consonants', 'Which one of the following is a Vowel?', ['B', 'C', 'E', 'K'], 'E', 'ইংরেজি বর্ণমালায় ৫টি Vowel আছে: A, E, I, O, U।'),
  makeAutoBankItem('qc3-ae2-08', 'Q-C3-ANN-E18', 'Class Three', 'প্রাথমিক ইংরেজি', 'Past Tense', 'Fill in the blank: "Yesterday, Karim ___ to Bogura."', ['go', 'goes', 'went', 'going'], 'went', 'অতীতকাল (Yesterday) বোঝাতে "go" এর Past form "went" বসে।'),
  makeAutoBankItem('qc3-ae2-09', 'Q-C3-ANN-E19', 'Class Three', 'প্রাথমিক ইংরেজি', 'English Alphabet', 'There are 26 letters in the English alphabet. — উক্তিটি সত্য না মিথ্যা?', [], 'সত্য', 'ইংরেজি বর্ণমালায় মোট ২৬টি বর্ণ আছে।', 'true_false'),
  makeAutoBankItem('qc3-ae2-10', 'Q-C3-ANN-E20', 'Class Three', 'প্রাথমিক ইংরেজি', 'Word Meaning', 'Choose the correct Bengali meaning of "Morning":', ['রাত', 'দুপুর', 'সকাল', 'সন্ধ্যা'], 'সকাল', 'Morning অর্থ সকাল।'),
];

const SEED_CLASS_THREE_ANNUAL_QUESTIONS: QuestionItem[] = [
  ...C3_ANNUAL_MATH_Q1,
  ...C3_ANNUAL_MATH_Q2,
  ...C3_ANNUAL_ENG_Q1,
  ...C3_ANNUAL_ENG_Q2,
];

const SEED_CLASS_THREE_ANNUAL_PAPERS: QuestionPaper[] = [
  buildSeedPaper(
    'qp-2026-c3-ann-math-1',
    'QP-2026-C3-ANN-MAT1',
    'Class Three',
    'প্রাথমিক গণিত',
    '৩য় শ্রেণি বার্ষিক পরীক্ষা (অটো প্রশ্ন ১): সংখ্যা, যোগ-বিয়োগ ও গুণ-ভাগ',
    'Online',
    C3_ANNUAL_MATH_Q1,
    { examCategory: 'বার্ষিক পরীক্ষা', durationMinutes: 20, publishDate: '2026-11-15' }
  ),
  buildSeedPaper(
    'qp-2026-c3-ann-math-2',
    'QP-2026-C3-ANN-MAT2',
    'Class Three',
    'প্রাথমিক গণিত',
    '৩য় শ্রেণি বার্ষিক পরীক্ষা (অটো প্রশ্ন ২): ভগ্নাংশ, সময়, পরিমাপ ও জ্যামিতি',
    'Online',
    C3_ANNUAL_MATH_Q2,
    { examCategory: 'বার্ষিক পরীক্ষা', durationMinutes: 20, publishDate: '2026-11-15' }
  ),
  buildSeedPaper(
    'qp-2026-c3-ann-eng-1',
    'QP-2026-C3-ANN-ENG1',
    'Class Three',
    'প্রাথমিক ইংরেজি',
    '৩য় শ্রেণি বার্ষিক পরীক্ষা (অটো প্রশ্ন ১): Grammar, Spelling & Vocabulary',
    'Online',
    C3_ANNUAL_ENG_Q1,
    { examCategory: 'বার্ষিক পরীক্ষা', durationMinutes: 20, publishDate: '2026-11-15' }
  ),
  buildSeedPaper(
    'qp-2026-c3-ann-eng-2',
    'QP-2026-C3-ANN-ENG2',
    'Class Three',
    'প্রাথমিক ইংরেজি',
    '৩য় শ্রেণি বার্ষিক পরীক্ষা (অটো প্রশ্ন ২): Articles, Tense, Number & Gender',
    'Online',
    C3_ANNUAL_ENG_Q2,
    { examCategory: 'বার্ষিক পরীক্ষা', durationMinutes: 20, publishDate: '2026-11-15' }
  ),
];

const resolveC6MathChapter = (topic: string): { chapterNo: number; chapterTitle: string } => {
  if (topic.includes('অনুপাত') || topic.includes('শতকরা') || topic.includes('পাটিগণিত')) {
    return { chapterNo: 2, chapterTitle: 'অনুপাত ও শতকরা' };
  }
  if (topic.includes('বীজগণিত')) {
    return { chapterNo: 4, chapterTitle: 'বীজগণিতীয় রাশি' };
  }
  if (topic.includes('সমীকরণ')) {
    return { chapterNo: 5, chapterTitle: 'সরল সমীকরণ' };
  }
  if (topic.includes('জ্যামিতি') || topic.includes('সম্পাদ্য') || topic.includes('ত্রিভুজ')) {
    return { chapterNo: 6, chapterTitle: 'জ্যামিতি' };
  }
  return { chapterNo: 8, chapterTitle: 'তথ্য ও উপাত্ত' };
};

const C6_ANN_MATH_MCQ_ITEMS: QuestionItem[] = CLASS6_ANNUAL_MATH_MCQS.map((q) => {
  const ch = resolveC6MathChapter(q.topic);
  return {
    id: `qc6-ann-m-${String(q.no).padStart(2, '0')}`,
    uniqueCode: `Q-C6-ANN-M${String(q.no).padStart(2, '0')}`,
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    chapterNo: ch.chapterNo,
    chapterTitle: ch.chapterTitle,
    sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন (১ × ৩০ = ৩০)',
    topicTitle: q.topic,
    questionType: 'mcq',
    examFormat: 'Online',
    questionText: q.questionText,
    marks: 1,
    difficulty: 'Medium',
    options: [...q.options],
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 1,
    usageHistory: [],
  };
});

const C6_ANN_MATH_SHORT_ITEMS: QuestionItem[] = CLASS6_ANNUAL_MATH_SHORT.map((q) => {
  const ch = resolveC6MathChapter(q.topic);
  return {
    id: `qc6-ann-s-${String(q.no).padStart(2, '0')}`,
    uniqueCode: `Q-C6-ANN-S${String(q.no).padStart(2, '0')}`,
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    chapterNo: ch.chapterNo,
    chapterTitle: ch.chapterTitle,
    sectionTitle: 'খ বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন — নিচের ১৫টি থেকে যেকোনো ১০টির উত্তর দাও (২ × ১০ = ২০)',
    topicTitle: q.topic,
    questionType: 'short_answer',
    examFormat: 'Offline',
    questionText: q.questionText,
    marks: 2,
    difficulty: 'Medium',
    correctAnswer: q.sampleAnswer,
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 1,
    usageHistory: [],
  };
});

const C6_ANN_MATH_CREATIVE_ITEMS: QuestionItem[] = CLASS6_ANNUAL_MATH_CREATIVE.map((q) => {
  const ch = resolveC6MathChapter(q.topic);
  return {
    id: `qc6-ann-c-${String(q.no).padStart(2, '0')}`,
    uniqueCode: `Q-C6-ANN-C${String(q.no).padStart(2, '0')}`,
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    chapterNo: ch.chapterNo,
    chapterTitle: ch.chapterTitle,
    sectionTitle:
      'গ বিভাগ: সৃজনশীল ও রচনামূলক প্রশ্ন — প্রতিটি বিভাগ থেকে কমপক্ষে ১টি করে মোট ৫টির উত্তর দাও (১০ × ৫ = ৫০)',
    topicTitle: q.topic,
    questionType: 'creative',
    examFormat: 'Offline',
    questionText: `[${q.topic}]\n${q.questionText}`,
    marks: 10,
    difficulty: 'Medium',
    correctAnswer: q.sampleAnswer,
    approvalStatus: 'Approved',
    isDemo: true,
    usageCount: 1,
    usageHistory: [],
  };
});

const C6_ANN_MATH_FULL_QUESTIONS: QuestionItem[] = [
  ...C6_ANN_MATH_MCQ_ITEMS,
  ...C6_ANN_MATH_SHORT_ITEMS,
  ...C6_ANN_MATH_CREATIVE_ITEMS,
];

const SEED_CLASS_SIX_ANNUAL_PAPERS: QuestionPaper[] = [
  {
    id: 'qp-2026-c6-ann-math-full-100',
    paperCode: 'QP-2026-C6-ANN-MATH-100',
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    title: '৬ষ্ঠ শ্রেণি বার্ষিক পরীক্ষা: গণিত পূর্ণাঙ্গ মডেল টেস্ট (পূর্ণমান ১০০)',
    instruction:
      'সময়: ৩ ঘণ্টা | পূর্ণমান: ১০০।\n১। ক বিভাগ (১×৩০=৩০): প্রতিটি বহুনির্বাচনি প্রশ্নের সঠিক উত্তর উত্তরপত্রে লেখো।\n২। খ বিভাগ (২×১০=২০): ১৫টি সংক্ষিপ্ত প্রশ্ন থেকে যেকোনো ১০টির উত্তর দাও।\n৩। গ বিভাগ (১০×৫=৫০): প্রতিটি অংশ (পাটিগণিত, বীজগণিত, জ্যামিতি, তথ্য ও উপাত্ত) থেকে কমপক্ষে ১টি করে মোট ৮টি থেকে ৫টির উত্তর দাও।',
    examType: 'Offline',
    examCategory: 'বার্ষিক পরীক্ষা',
    durationMinutes: 180,
    totalMarks: 100,
    passMarks: 33,
    status: 'Published',
    approvalStatus: 'Approved',
    approvedBy: 'মাস্টার একাডেমিক এডিটর',
    publishMode: 'MODE C – MANUAL PUBLISH',
    generationMode: 'Manual Generation',
    generatedDate: '2026-11-16',
    publishDate: '2026-11-16',
    targetDate: '2026-11-16',
    examStartDate: '2026-11-16',
    examEndDate: '2026-12-31',
    chapterIds: ['2', '4', '5', '6', '8'],
    topicIds: ['অনুপাত ও শতকরা', 'বীজগণিতীয় রাশি', 'সরল সমীকরণ', 'জ্যামিতি', 'তথ্য ও উপাত্ত'],
    markDistribution: [
      {
        id: 'slot-c6-ann-mcq-30',
        questionType: 'mcq',
        labelBn: 'ক বিভাগ: বহুনির্বাচনি (১×৩০)',
        questionCount: 30,
        marksPerQuestion: 1,
        totalMarks: 30,
      },
      {
        id: 'slot-c6-ann-short-20',
        questionType: 'short_answer',
        labelBn: 'খ বিভাগ: সংক্ষিপ্ত উত্তর (১৫টি থেকে ১০টি, ২×১০)',
        questionCount: 10,
        marksPerQuestion: 2,
        totalMarks: 20,
      },
      {
        id: 'slot-c6-ann-creative-50',
        questionType: 'creative',
        labelBn: 'গ বিভাগ: সৃজনশীল (৮টি থেকে ৫টি, ১০×৫)',
        questionCount: 5,
        marksPerQuestion: 10,
        totalMarks: 50,
      },
    ],
    chapterBreakdown: [
      { chapterNo: 2, chapterTitle: 'অনুপাত ও শতকরা', sectionTitles: ['ক বিভাগ', 'খ বিভাগ', 'গ বিভাগ (পাটিগণিত)'], questionCount: 15, totalMarks: 37 },
      { chapterNo: 4, chapterTitle: 'বীজগণিতীয় রাশি', sectionTitles: ['ক বিভাগ', 'খ বিভাগ', 'গ বিভাগ (বীজগণিত)'], questionCount: 14, totalMarks: 27 },
      { chapterNo: 5, chapterTitle: 'সরল সমীকরণ', sectionTitles: ['ক বিভাগ', 'খ বিভাগ', 'গ বিভাগ (বীজগণিত)'], questionCount: 8, totalMarks: 20 },
      { chapterNo: 6, chapterTitle: 'জ্যামিতি', sectionTitles: ['ক বিভাগ', 'খ বিভাগ', 'গ বিভাগ (জ্যামিতি)'], questionCount: 10, totalMarks: 30 },
      { chapterNo: 8, chapterTitle: 'তথ্য ও উপাত্ত', sectionTitles: ['ক বিভাগ', 'খ বিভাগ', 'গ বিভাগ (পরিসংখ্যান)'], questionCount: 6, totalMarks: 26 },
    ],
    sets: buildPaperSetsFromQuestions(C6_ANN_MATH_FULL_QUESTIONS),
    retakeAllowed: true,
    maxRetakeAttempts: 5,
    isDemo: true,
    isPastArchive: false,
  },
  {
    id: 'qp-2026-c6-ann-math-mcq-30',
    paperCode: 'QP-2026-C6-ANN-MATH-MCQ30',
    academicYear: '2026',
    classGrade: 'Class Six',
    subject: 'গণিত',
    title: '৬ষ্ঠ শ্রেণি বার্ষিক পরীক্ষা (অনলাইন MCQ): গণিত ৩০ নম্বর পূর্ণাঙ্গ টেস্ট',
    instruction:
      'অনলাইন বহুনির্বাচনি পরীক্ষা: অনুপাত ও শতকরা, বীজগণিতীয় রাশি, সরল সমীকরণ, জ্যামিতি এবং তথ্য ও উপাত্ত থেকে ৩০টি প্রশ্ন। প্রতিটি প্রশ্নের মান ১ নম্বর।',
    examType: 'Online',
    examCategory: 'বার্ষিক পরীক্ষা',
    durationMinutes: 30,
    totalMarks: 30,
    passMarks: 10,
    status: 'Published',
    approvalStatus: 'Approved',
    approvedBy: 'মাস্টার একাডেমিক এডিটর',
    publishMode: 'MODE C – MANUAL PUBLISH',
    generationMode: 'Manual Generation',
    generatedDate: '2026-11-16',
    publishDate: '2026-11-16',
    targetDate: '2026-11-16',
    examStartDate: '2026-11-16',
    examEndDate: '2026-12-31',
    chapterIds: ['2', '4', '5', '6', '8'],
    topicIds: ['অনুপাত ও শতকরা', 'বীজগণিতীয় রাশি', 'সরল সমীকরণ', 'জ্যামিতি', 'তথ্য ও উপাত্ত'],
    markDistribution: [
      {
        id: 'slot-c6-ann-online-mcq-30',
        questionType: 'mcq',
        labelBn: 'বহুনির্বাচনি প্রশ্ন (১×৩০)',
        questionCount: 30,
        marksPerQuestion: 1,
        totalMarks: 30,
      },
    ],
    chapterBreakdown: [
      { chapterNo: 2, chapterTitle: 'অনুপাত ও শতকরা', sectionTitles: ['প্রশ্ন ১–৯'], questionCount: 9, totalMarks: 9 },
      { chapterNo: 4, chapterTitle: 'বীজগণিতীয় রাশি', sectionTitles: ['প্রশ্ন ১০–১৮'], questionCount: 9, totalMarks: 9 },
      { chapterNo: 5, chapterTitle: 'সরল সমীকরণ', sectionTitles: ['প্রশ্ন ১৯–২২'], questionCount: 4, totalMarks: 4 },
      { chapterNo: 6, chapterTitle: 'জ্যামিতি', sectionTitles: ['প্রশ্ন ২৩–২৮'], questionCount: 6, totalMarks: 6 },
      { chapterNo: 8, chapterTitle: 'তথ্য ও উপাত্ত', sectionTitles: ['প্রশ্ন ২৯–৩০'], questionCount: 2, totalMarks: 2 },
    ],
    sets: buildPaperSetsFromQuestions(C6_ANN_MATH_MCQ_ITEMS),
    retakeAllowed: true,
    maxRetakeAttempts: 5,
    isDemo: true,
    isPastArchive: false,
  },
];

const C3_BANGLA_70_QUESTIONS: QuestionItem[] = CLASS3_BANGLA_70_ENTRIES.map((e) => ({
  id: `qc3-ban70-${String(e.no).padStart(2, '0')}`,
  uniqueCode: `Q-C3-BAN70-${String(e.no).padStart(2, '0')}`,
  academicYear: '2026',
  classGrade: 'Class Three',
  subject: 'বাংলা',
  chapterNo: e.no <= 3 ? 1 : e.no <= 8 ? 2 : 3,
  chapterTitle:
    e.no <= 3
      ? 'কবিতা ও পাঠ্যবইভিত্তিক প্রশ্নোত্তর'
      : e.no <= 8
      ? 'ব্যাকরণ ও ভাষাজ্ঞান'
      : 'নির্মিতি: ফরম পূরণ ও অনুচ্ছেদ',
  sectionTitle: e.sectionTitle,
  topicTitle: e.topic,
  questionType: e.questionType,
  examFormat: 'Offline',
  questionText: e.questionText,
  marks: e.marks,
  difficulty: 'Medium',
  correctAnswer: e.sampleAnswer,
  approvalStatus: 'Approved',
  isDemo: true,
  usageCount: 1,
  usageHistory: [],
}));

const SEED_CLASS_THREE_BANGLA_70_PAPER: QuestionPaper = {
  id: 'qp-2026-c3-ban-70-full',
  paperCode: 'QP-2026-C3-BAN-70',
  academicYear: '2026',
  classGrade: 'Class Three',
  subject: 'বাংলা',
  title: '৩য় শ্রেণি পূর্ণাঙ্গ বাংলা মডেল প্রশ্নপত্র (সময়: ২ ঘণ্টা ৩০ মিনিট | পূর্ণমান: ৭০)',
  instruction:
    'সময়: ২ ঘণ্টা ৩০ মিনিট | পূর্ণমান: ৭০।\nসকল প্রশ্নের উত্তর নির্দেশনা অনুযায়ী লিখতে হবে।\n• প্রশ্ন ১: কবি ও কবিতার নামসহ যেকোনো ১টি কবিতা (৫ নম্বর)\n• প্রশ্ন ২: সংক্ষিপ্ত প্রশ্ন ৭টির মধ্যে ৫টি (৩×৫=১৫)\n• প্রশ্ন ৩: রচনামূলক প্রশ্ন ৩টির মধ্যে ২টি (৫×২=১০)\n• প্রশ্ন ৪–৮: ব্যাকরণ ও ভাষাজ্ঞান প্রতিটি ৫ নম্বর করে মোট ২৫ নম্বর\n• প্রশ্ন ৯–১০: ফরম পূরণ (৫) ও অনুচ্ছেদ লিখন (১০)।',
  examType: 'Offline',
  examCategory: 'মডেল টেস্ট',
  durationMinutes: 150,
  totalMarks: 70,
  passMarks: 23,
  status: 'Published',
  approvalStatus: 'Approved',
  approvedBy: 'মাস্টার একাডেমিক এডিটর',
  publishMode: 'MODE C – MANUAL PUBLISH',
  generationMode: 'Manual Generation',
  generatedDate: '2026-11-17',
  publishDate: '2026-11-17',
  targetDate: '2026-11-17',
  examStartDate: '2026-11-17',
  examEndDate: '2026-12-31',
  chapterIds: ['1', '2', '3'],
  topicIds: [
    'কবিতা লিখন',
    'সংক্ষিপ্ত ও রচনামূলক প্রশ্নোত্তর',
    'শূন্যস্থান, বাক্য তৈরি ও মিলকরণ',
    'যুক্তবর্ণ ও শব্দার্থ',
    'বিরামচিহ্ন ও লিঙ্গ পরিবর্তন',
    'এক কথায় প্রকাশ, বিপরীত ও সমার্থক শব্দ',
    'ফরম পূরণ ও অনুচ্ছেদ লিখন',
  ],
  markDistribution: [
    {
      id: 'slot-c3-ban-poem-5',
      questionType: 'poem',
      labelBn: 'কবিতা ও কবির নাম (১×৫)',
      questionCount: 1,
      marksPerQuestion: 5,
      totalMarks: 5,
    },
    {
      id: 'slot-c3-ban-short-35',
      questionType: 'short_answer',
      labelBn: 'সংক্ষিপ্ত ও ব্যাকরণ প্রশ্ন (প্রশ্ন ২, ৪–৮)',
      questionCount: 6,
      marksPerQuestion: 6,
      totalMarks: 40,
    },
    {
      id: 'slot-c3-ban-desc-15',
      questionType: 'descriptive',
      labelBn: 'রচনামূলক (১০) ও ফরম পূরণ (৫)',
      questionCount: 2,
      marksPerQuestion: 8,
      totalMarks: 15,
    },
    {
      id: 'slot-c3-ban-para-10',
      questionType: 'paragraph',
      labelBn: 'অনুচ্ছেদ লিখন (১০)',
      questionCount: 1,
      marksPerQuestion: 10,
      totalMarks: 10,
    },
  ],
  chapterBreakdown: [
    {
      chapterNo: 1,
      chapterTitle: 'কবিতা ও পাঠ্যবইভিত্তিক প্রশ্নোত্তর',
      sectionTitles: ['প্রশ্ন ১: কবিতা (৫)', 'প্রশ্ন ২: সংক্ষিপ্ত (১৫)', 'প্রশ্ন ৩: রচনামূলক (১০)'],
      questionCount: 3,
      totalMarks: 30,
    },
    {
      chapterNo: 2,
      chapterTitle: 'ব্যাকরণ ও ভাষাজ্ঞান',
      sectionTitles: ['প্রশ্ন ৪–৮ (প্রতিটি ৫ নম্বর)'],
      questionCount: 5,
      totalMarks: 25,
    },
    {
      chapterNo: 3,
      chapterTitle: 'নির্মিতি: ফরম পূরণ ও অনুচ্ছেদ',
      sectionTitles: ['প্রশ্ন ৯: ফরম পূরণ (৫)', 'প্রশ্ন ১০: অনুচ্ছেদ (১০)'],
      questionCount: 2,
      totalMarks: 15,
    },
  ],
  sets: buildPaperSetsFromQuestions(C3_BANGLA_70_QUESTIONS),
  retakeAllowed: true,
  maxRetakeAttempts: 5,
  isDemo: true,
  isPastArchive: false,
};

const C3_ENG_EXACT_FALLBACK_ITEM: QuestionItem = {
  id: 'c3-eng-exact-70-full',
  academicYear: '2026',
  classGrade: 'Class Three',
  subject: 'ইংরেজি',
  chapterNo: 1,
  chapterTitle: 'Model Test — ANNUAL EXAMINATION – 2026',
  topicTitle: 'Full Question Paper (70 Marks)',
  questionType: 'descriptive',
  examFormat: 'Offline',
  questionText: CLASS3_ENGLISH_70_VERBATIM_TEXT,
  marks: 70,
  difficulty: 'Medium',
  correctAnswer: '',
  approvalStatus: 'Approved',
  isDemo: false,
  usageCount: 1,
  usageHistory: [],
};

const SEED_CLASS_THREE_ENGLISH_EXACT_PAPER: QuestionPaper = {
  id: CLASS3_ENGLISH_70_META.id,
  paperCode: 'QP-2026-C3-ENG-70',
  academicYear: '2026',
  classGrade: 'Class Three',
  subject: 'ইংরেজি',
  title: CLASS3_ENGLISH_70_META.title,
  instruction: '',
  examType: 'Offline',
  examCategory: 'বার্ষিক পরীক্ষা',
  durationMinutes: 150,
  totalMarks: 70,
  passMarks: 23,
  status: 'Published',
  approvalStatus: 'Approved',
  approvedBy: 'মাস্টার একাডেমিক এডিটর',
  publishMode: 'MODE C – MANUAL PUBLISH',
  generationMode: 'Manual Generation',
  generatedDate: '2026-11-18',
  publishDate: '2026-11-18',
  targetDate: '2026-11-18',
  examStartDate: '2026-11-18',
  examEndDate: '2026-12-31',
  chapterIds: [],
  topicIds: [],
  sets: {
    A: { setId: 'A', questions: [C3_ENG_EXACT_FALLBACK_ITEM], answerKey: {}, answerKeys: {} },
    B: { setId: 'B', questions: [C3_ENG_EXACT_FALLBACK_ITEM], answerKey: {}, answerKeys: {} },
    C: { setId: 'C', questions: [C3_ENG_EXACT_FALLBACK_ITEM], answerKey: {}, answerKeys: {} },
    D: { setId: 'D', questions: [C3_ENG_EXACT_FALLBACK_ITEM], answerKey: {}, answerKeys: {} },
  },
  isExactCustomUpload: true,
  verbatimRawText: CLASS3_ENGLISH_70_VERBATIM_TEXT,
  retakeAllowed: true,
  maxRetakeAttempts: 5,
  isDemo: false,
  isPastArchive: false,
};

const C3_ENG_70_ONLINE_QUESTIONS: QuestionItem[] = CLASS3_ENGLISH_70_ONLINE_ENTRIES.map((e, idx) => ({
  id: e.id,
  uniqueCode: `Q-C3-ENG70-${String(idx + 1).padStart(2, '0')}`,
  academicYear: '2026',
  classGrade: 'Class Three',
  subject: 'ইংরেজি',
  chapterNo: e.chapterNo,
  chapterTitle: e.chapterTitle,
  sectionTitle: e.sectionTitle,
  topicTitle: e.topic,
  questionType: e.questionType,
  examFormat: 'Online',
  questionText: e.questionText,
  options: e.options,
  marks: e.marks,
  difficulty: 'Medium',
  correctAnswer: e.correctAnswer,
  explanation: e.explanation,
  approvalStatus: 'Approved',
  isDemo: false,
  usageCount: 1,
  usageHistory: [],
}));

const SEED_CLASS_THREE_ENGLISH_ONLINE_70_PAPER: QuestionPaper = {
  id: CLASS3_ENGLISH_ONLINE_70_META.id,
  paperCode: 'QP-2026-C3-ENG-ONL-70',
  academicYear: '2026',
  classGrade: 'Class Three',
  subject: 'ইংরেজি',
  title: CLASS3_ENGLISH_ONLINE_70_META.title,
  instruction:
    'Time: 2 Hours 30 Minutes | Full Marks: 70 — Answer all the questions (1. Passage MCQ/True-False/Short Answer, 2. Fill in the blanks, 3. Matching, 4. Numbers & Ordinals, 5. Rearrange, 6-7. Do as directed, 8. Composition "My School").',
  examType: 'Online',
  examCategory: 'বার্ষিক পরীক্ষা',
  durationMinutes: 150,
  totalMarks: 70,
  passMarks: 23,
  status: 'Published',
  approvalStatus: 'Approved',
  approvedBy: 'মাস্টার একাডেমিক এডিটর',
  publishMode: 'MODE C – MANUAL PUBLISH',
  generationMode: 'Manual Generation',
  generatedDate: '2026-11-18',
  publishDate: '2026-11-18',
  targetDate: '2026-11-18',
  examStartDate: '2026-11-18',
  examEndDate: '2026-12-31',
  chapterIds: ['1', '2', '3', '4', '5'],
  topicIds: [
    'Reading Comprehension (Rina Passage)',
    'Fill in the blanks & Column Matching',
    'Numbers in Words & Ordinal Numbers',
    'Rearrange, Punctuation, Plural & Grammar',
    'Composition: My School',
  ],
  markDistribution: [
    {
      id: 'slot-c3-eng-mcq-10',
      questionType: 'mcq',
      labelBn: '1.A MCQ (5) & 3. Matching (10)',
      questionCount: 10,
      marksPerQuestion: 2,
      totalMarks: 15,
    },
    {
      id: 'slot-c3-eng-tf-5',
      questionType: 'true_false',
      labelBn: '1.B True / False (1×5)',
      questionCount: 5,
      marksPerQuestion: 1,
      totalMarks: 5,
    },
    {
      id: 'slot-c3-eng-fill-5',
      questionType: 'fill_in_the_blanks',
      labelBn: '2. Fill in the blanks (1×5)',
      questionCount: 5,
      marksPerQuestion: 1,
      totalMarks: 5,
    },
    {
      id: 'slot-c3-eng-short-35',
      questionType: 'short_answer',
      labelBn: '1.C, 4.A-B, 5, 6, 7 Written Questions',
      questionCount: 25,
      marksPerQuestion: 1,
      totalMarks: 35,
    },
    {
      id: 'slot-c3-eng-comp-10',
      questionType: 'paragraph',
      labelBn: '8. Composition: My School (10)',
      questionCount: 1,
      marksPerQuestion: 10,
      totalMarks: 10,
    },
  ],
  chapterBreakdown: [
    {
      chapterNo: 1,
      chapterTitle: '1. Reading Comprehension (Passage)',
      sectionTitles: ['1.A MCQ (5)', '1.B True/False (5)', '1.C Short Questions (10)'],
      questionCount: 15,
      totalMarks: 20,
    },
    {
      chapterNo: 2,
      chapterTitle: '2–3. Fill in the blanks & Matching',
      sectionTitles: ['2. Fill in the blanks (5)', '3. Column Matching (10)'],
      questionCount: 10,
      totalMarks: 15,
    },
    {
      chapterNo: 3,
      chapterTitle: '4. Numbers & Ordinal Numbers',
      sectionTitles: ['4.A Numbers in words (5)', '4.B Ordinal numbers (5)'],
      questionCount: 10,
      totalMarks: 10,
    },
    {
      chapterNo: 4,
      chapterTitle: '5–7. Rearrange & Do as directed',
      sectionTitles: ['5. Rearrange (10)', '6. Punctuation & Plural (5)', '7. Grammar & Negative (5)'],
      questionCount: 15,
      totalMarks: 20,
    },
    {
      chapterNo: 5,
      chapterTitle: '8. Short Composition (My School)',
      sectionTitles: ['8. My School (10 Sentences)'],
      questionCount: 1,
      totalMarks: 10,
    },
  ],
  sets: buildPaperSetsFromQuestions(C3_ENG_70_ONLINE_QUESTIONS),
  retakeAllowed: true,
  maxRetakeAttempts: 5,
  isDemo: false,
  isPastArchive: false,
};

const INITIAL_ALL_QUESTION_PAPERS: QuestionPaper[] = [
  ...ALL_ANNUAL_MODEL_TESTS_2026,
  SEED_CLASS_THREE_ENGLISH_ONLINE_70_PAPER,
  SEED_CLASS_THREE_ENGLISH_EXACT_PAPER,
  SEED_CLASS_THREE_BANGLA_70_PAPER,
  ...SEED_CLASS_SIX_ANNUAL_PAPERS,
  ...SEED_CLASS_THREE_ANNUAL_PAPERS,
  ...SEED_QUESTION_PAPERS,
];

// ============================================================================
// INITIAL SEED EASEL ARTWORK & HOMEWORK DATA
// ============================================================================

const SEED_EASEL_ARTWORKS: EaselArtwork[] = [
  {
    id: 'art-1',
    title: 'গ্রামের শান্ত নদী ও পালতোলা নৌকা',
    studentName: 'আনিকা মেহজাবিন',
    studentAgeOrClass: '৪র্থ শ্রেণি (বয়স ৯)',
    imageUrl: EASEL_GALLERY_FALLBACKS[0],
    description: 'জলরং দিয়ে আঁকা আমাদের অপরূপ বাংলার নদীর তীরে কাশফুল ও সূর্যাস্তের মনোরম দৃশ্য।',
    category: 'জলরং',
    uploadedAt: '২০২৬-০২-০৪',
    likesCount: 38,
    isFeatured: true,
  },
  {
    id: 'art-2',
    title: 'শহীদ মিনার ও লাল সূর্যের প্রভাত',
    studentName: 'সায়ান ইসলাম',
    studentAgeOrClass: '৩য় শ্রেণি (বয়স ৮)',
    imageUrl: EASEL_GALLERY_FALLBACKS[1],
    description: 'প্যাস্টেল রঙে শহীদ মিনারের শ্রদ্ধার্ঘ্য ও শিশুদের হাতে জাতীয় পতাকা।',
    category: 'জাতীয় স্মৃতিস্তম্ভ',
    uploadedAt: '২০২৬-০২-০৬',
    likesCount: 52,
    isFeatured: true,
  },
  {
    id: 'art-3',
    title: 'প্রকৃতির বন্ধু দোয়েল পাখি',
    studentName: 'রাইসা জান্নাত',
    studentAgeOrClass: '৫ম শ্রেণি (বয়স ১০)',
    imageUrl: EASEL_GALLERY_FALLBACKS[2],
    description: 'পেন্সিল শেডিং ও হালকা প্যাস্টেল দিয়ে গাছের ডালে বসে থাকা জাতীয় পাখি দোয়েলের চিত্র।',
    category: 'কার্টুন ও পশু-পাখি',
    uploadedAt: '২০২৬-০২-০৭',
    likesCount: 29,
    isFeatured: false,
  },
];

const SEED_EASEL_HOMEWORKS: EaselArtHomework[] = [
  {
    id: 'art-hw-1',
    title: 'একুশে ফেব্রুয়ারির প্রভাতফেরি চিত্রাঙ্কন',
    description: 'প্যাস্টেল বা মোম রং ব্যবহার করে ফুল হাতে প্রভাতফেরির দৃশ্য আঁকবে। ড্রয়িং পেপারের সাইজ হবে আর্ট পেপার সাইজ।',
    referenceImageUrl: EASEL_GALLERY_FALLBACKS[1],
    assignedDate: '২০২৬-০২-০৫',
    dueDate: '২০২৬-০২-১২',
    classGroup: '৩য়-৫ম শ্রেণি',
    mediumRequired: 'প্যাস্টেল রং / মোম রং',
    submissionsCount: 6,
  },
  {
    id: 'art-hw-2',
    title: 'আম গাছের তলায় গ্রামীণ মেলা',
    description: 'জলরং দিয়ে শিশুদের নাগরদোলা ও মিষ্টির দোকানের সহজ স্কেচ ও রঙ পূরণ করতে হবে।',
    assignedDate: '২০২৬-০২-০৭',
    dueDate: '২০২৬-০২-১৪',
    classGroup: 'সকল শিশু',
    mediumRequired: 'জলরং বা পোস্টার কালার',
    submissionsCount: 4,
  },
];

const SEED_SCHEDULED_JOBS: ScheduledJob[] = [
  {
    id: 'job-1',
    classGrade: 'Class Three',
    subject: 'গণিত',
    jobType: 'Question_Generation',
    status: 'Active',
    scheduledExecutionTime: 'প্রতি ২ দিন অন্তর বিকেল ৫:০০',
    lastRunTime: '২০২৬-০২-০৮ ১৭:০০',
    nextRunTime: '২০২৬-০২-১০ ১৭:০০',
    details: 'স্বয়ংক্রিয় এআই প্রশ্নপত্র জেনারেশন (সেট ক, খ, গ, ঘ)',
  },
  {
    id: 'job-2',
    classGrade: 'Class Three',
    subject: 'গণিত',
    jobType: 'Question_Publish',
    status: 'Active',
    scheduledExecutionTime: 'প্রতি ২ দিন অন্তর সন্ধ্যা ৭:০০',
    lastRunTime: '২০২৬-০২-০৮ ১৯:০০',
    nextRunTime: '২০২৬-০২-১০ ১৯:০০',
    details: 'স্বয়ংক্রিয় শিক্ষার্থী পোর্টালে প্রশ্ন প্রকাশ',
  },
  {
    id: 'job-3',
    classGrade: 'Class Five',
    subject: 'প্রাথমিক বিজ্ঞান',
    jobType: 'Question_Generation',
    status: 'Active',
    scheduledExecutionTime: 'প্রতি ৩ দিন অন্তর সকাল ১০:০০',
    lastRunTime: '২০২৬-০২-০৭ ১০:০০',
    nextRunTime: '২০২৬-০২-১০ ১০:০০',
    details: 'বার্ষিক সিলেবাসভিত্তিক প্রশ্নপত্র জেনারেশন',
  },
  {
    id: 'job-4',
    classGrade: 'Class Eight',
    subject: 'গণিত',
    jobType: 'Question_Publish',
    status: 'Paused',
    scheduledExecutionTime: 'সাপ্তাহিক প্রতি শুক্রবার সন্ধ্যা ৭:০০',
    lastRunTime: '২০২৬-০২-০২ ১৯:০০',
    nextRunTime: '২০২৬-০২-০৯ ১৯:০০',
    details: 'অধ্যায়ভিত্তিক সাপ্তাহিক মডেল টেস্ট প্রকাশ',
  },
];

// ============================================================================
// SMART EXAMINATION & AUTOMATION SERVICE CLASS
// ============================================================================

class SmartExamService {
  private listeners: Set<() => void> = new Set();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  // --- 1. ANNUAL SYLLABUS MANAGEMENT & FULL MANUAL CRUD ---

  private recomputeSyllabusMetrics(syl: AnnualSyllabus): AnnualSyllabus {
    const chapters = [...(syl.chapters || [])].map((ch, idx) => {
      const lessons = (ch.lessons && ch.lessons.length > 0
        ? ch.lessons
        : [
            {
              id: `${ch.id}-les-1`,
              lessonNo: 1,
              title: 'পরিচ্ছেদ ১: মূল পাঠ',
              topics: ch.topics || [],
            },
          ]
      ).map((les, lIdx) => ({
        ...les,
        lessonNo: les.lessonNo || lIdx + 1,
        topics: (les.topics || []).map((t) => ({
          ...t,
          subtopics: t.subtopics && t.subtopics.length > 0 ? t.subtopics : [t.title],
          definitions: t.definitions && t.definitions.length > 0 ? t.definitions : [t.title],
          formulas: t.formulas || [],
          learningOutcomes:
            t.learningOutcomes && t.learningOutcomes.length > 0
              ? t.learningOutcomes
              : [`${t.title} সম্পর্কে স্পষ্ট ধারণা লাভ`],
        })),
      }));

      return {
        ...ch,
        chapterNo: ch.chapterNo > 0 ? ch.chapterNo : idx + 1,
        lessons,
      };
    });

    const totalChapters = chapters.length;
    const totalLessons = chapters.reduce((s, c) => s + (c.lessons?.length || 0), 0);
    const totalTopics = chapters.reduce(
      (s, c) => s + (c.lessons || []).reduce((ls, l) => ls + (l.topics?.length || 0), 0),
      0
    );
    const testedChapters = chapters.filter((c) => (c.testedCount || 0) > 0).length;

    return {
      ...syl,
      chapters,
      totalChapters,
      totalLessons,
      testedChaptersCount: testedChapters,
      remainingChaptersCount: Math.max(0, totalChapters - testedChapters),
      remainingTopicsCount: Math.max(0, totalTopics - (syl.testedTopicsCount || 0)),
      progressPercentage: totalChapters > 0 ? Math.round((testedChapters / totalChapters) * 100) : 0,
      updatedAt: getLocalDateString(),
    };
  }

  private findAndMutateSyllabusById(
    syllabusId: string,
    mutator: (syl: AnnualSyllabus) => AnnualSyllabus,
    actor?: UserProfile
  ): AnnualSyllabus | null {
    // 1. Check general syllabuses
    const allGeneral = this.getSyllabuses();
    const gIdx = allGeneral.findIndex((s) => s.id === syllabusId);
    let updatedSyl: AnnualSyllabus | null = null;
    if (gIdx !== -1) {
      updatedSyl = this.recomputeSyllabusMetrics(mutator({ ...allGeneral[gIdx] }));
      allGeneral[gIdx] = updatedSyl;
      save('syllabuses', allGeneral);
    }

    // 2. Check / sync Zila-VM syllabuses
    const allZvm = this.getZilaVmSyllabuses();
    const zIdx = allZvm.findIndex((s) => s.id === syllabusId);
    if (zIdx !== -1) {
      updatedSyl = this.recomputeSyllabusMetrics(mutator({ ...allZvm[zIdx] }));
      allZvm[zIdx] = updatedSyl;
      save('zila_vm_syllabuses', allZvm);
    }

    if (!updatedSyl) return null;

    if (actor) {
      db.logAudit(
        actor,
        'SYLLABUS_EDITED',
        'Smart Syllabus Engine',
        `${updatedSyl.classGrade} - ${updatedSyl.subject}${updatedSyl.schoolName ? ` (${updatedSyl.schoolName})` : ''} সিলেবাস ম্যানুয়ালি আপডেট করা হয়েছে`
      );
    }
    this.notify();
    return updatedSyl;
  }

  public getSyllabuses(filter?: {
    academicYear?: string;
    classGrade?: ClassGrade;
    subject?: string;
    schoolName?: string;
  }): AnnualSyllabus[] {
    let list = load<AnnualSyllabus[]>('syllabuses', SEED_SYLLABUSES);
    try {
      const migratedZilaFlag = localStorage.getItem('JOG_BIYOG_BOGURA_ZILA_SYL_2026_V1');
      if (!migratedZilaFlag) {
        const existingIds = new Set(list.map((s) => s.id));
        const toMerge = BOGURA_ZILA_SYLLABUSES_2026.filter((s) => !existingIds.has(s.id));
        if (toMerge.length > 0) {
          list = [...list, ...toMerge];
          save('syllabuses', list);
        }
        localStorage.setItem('JOG_BIYOG_BOGURA_ZILA_SYL_2026_V1', '1');
      }

      const migratedNctbFlag = localStorage.getItem('JOG_BIYOG_NCTB_MASTER_SYL_2026_V3');
      if (!migratedNctbFlag) {
        const masterNctb = buildNctbMasterAnnualSyllabuses('2026');
        const masterById = new Map(masterNctb.map((m) => [m.id, m]));
        let changed = false;

        // Remove superseded legacy Class 3 & Class 9 demo stub syllabi when not manually customized
        const filtered = list.filter((s) => {
          if ((s.id === 'syl-2026-c03-mth' || s.id === 'syl-2026-c09-phy') && !s.isManualCustom) {
            changed = true;
            return false;
          }
          return true;
        });
        list = filtered;

        // Normalize existing syllabus subjects (ensuring all Class 3-5 start with 'প্রাথমিক ') and upgrade V3 master entries
        list = list.map((s) => {
          const masterMatch = masterById.get(s.id);
          if (masterMatch && !s.isManualCustom) {
            if (
              s.version !== masterMatch.version ||
              s.subject !== masterMatch.subject ||
              s.chapters.length !== masterMatch.chapters.length
            ) {
              changed = true;
              return masterMatch;
            }
            return s;
          }
          const normSubj = normalizeSubjectAlias(s.subject, s.classGrade);
          if (normSubj !== s.subject) {
            changed = true;
            return { ...s, subject: normSubj };
          }
          return s;
        });

        // Insert missing V3 master syllabi
        const existingIds = new Set(list.map((s) => s.id));
        masterNctb.forEach((m) => {
          if (!existingIds.has(m.id)) {
            list.push(m);
            existingIds.add(m.id);
            changed = true;
          }
        });

        // Deduplicate by (academicYear, classGrade, normalizedSubject, schoolBucket), prioritizing V3 master items
        const deduped: AnnualSyllabus[] = [];
        const seenKeys = new Set<string>();
        const ordered = [...list].sort((a, b) => {
          const aMaster = masterById.has(a.id) ? 0 : 1;
          const bMaster = masterById.has(b.id) ? 0 : 1;
          return aMaster - bMaster;
        });
        ordered.forEach((s) => {
          const isZvm = ZILA_VM_SCHOOL_NAMES.includes(s.schoolName as ZilaVmSchoolName);
          const normSubj = normalizeSubjectAlias(s.subject, s.classGrade);
          const bucket = isZvm ? (s.schoolName || '__zvm__') : '__general__';
          const key = `${s.academicYear}::${s.classGrade}::${normSubj}::${bucket}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            deduped.push(s);
          } else {
            changed = true;
          }
        });
        list = deduped;

        if (changed) {
          save('syllabuses', list);
        }
        localStorage.setItem('JOG_BIYOG_NCTB_MASTER_SYL_2026_V2', '1');
        localStorage.setItem('JOG_BIYOG_NCTB_MASTER_SYL_2026_V3', '1');
      }
    } catch {
      // ignore storage errors
    }

    if (filter) {
      if (filter.academicYear) list = list.filter((s) => s.academicYear === filter.academicYear);
      if (filter.classGrade) list = list.filter((s) => s.classGrade === filter.classGrade);
      if (filter.subject) {
        list = list.filter(
          (s) => normalizeSubjectAlias(s.subject, s.classGrade) === normalizeSubjectAlias(filter.subject!, s.classGrade)
        );
      }
      if (filter.schoolName) list = list.filter((s) => s.schoolName === filter.schoolName);
    }
    return list;
  }

  public getSubjectsCatalogForClass(classGrade: ClassGrade, schoolName?: string): string[] {
    const isZilaSchool = Boolean(schoolName && ZILA_VM_SCHOOL_NAMES.includes(schoolName as ZilaVmSchoolName));
    const base = isZilaSchool ? [] : getSubjectsForClass(classGrade);
    const seen = new Set<string>(base);

    const pool = isZilaSchool
      ? this.getZilaVmSyllabuses({ schoolName: schoolName as ZilaVmSchoolName, classGrade })
      : this.getSyllabuses({ classGrade }).filter(
          (s) => !ZILA_VM_SCHOOL_NAMES.includes(s.schoolName as ZilaVmSchoolName)
        );

    pool.forEach((s) => {
      const normalized = PRIMARY_CLASSES.includes(classGrade)
        ? normalizeSubjectAlias(s.subject, classGrade)
        : isZilaSchool
          ? s.subject.trim()
          : normalizeSubjectAlias(s.subject, classGrade);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
      }
    });

    if (seen.size === 0) {
      return getSubjectsForClass(classGrade);
    }
    return Array.from(seen);
  }

  public getSyllabusById(id: string): AnnualSyllabus | undefined {
    const inGeneral = this.getSyllabuses().find((s) => s.id === id);
    if (inGeneral) return inGeneral;
    return this.getZilaVmSyllabuses().find((s) => s.id === id);
  }

  public getSyllabus(
    classGrade: ClassGrade,
    subject: string,
    schoolName?: string,
    academicYear?: string
  ): AnnualSyllabus | undefined {
    const normalized = normalizeSubjectAlias(subject, classGrade);
    const pool =
      schoolName && ZILA_VM_SCHOOL_NAMES.includes(schoolName as ZilaVmSchoolName)
        ? this.getZilaVmSyllabuses({ schoolName: schoolName as ZilaVmSchoolName })
        : this.getSyllabuses();

    const matchesSubject = (s: AnnualSyllabus) =>
      s.classGrade === classGrade &&
      (!academicYear || s.academicYear === academicYear) &&
      (s.subject.trim() === subject.trim() || normalizeSubjectAlias(s.subject, classGrade) === normalized);

    if (schoolName) {
      return pool.find((s) => s.schoolName === schoolName && matchesSubject(s));
    }

    // Prefer general / non-Zila-VM syllabus first so Bogura Zilla specific syllabuses don't override standard academy ones unexpectedly
    const generalFirst = pool.find(
      (s) => !ZILA_VM_SCHOOL_NAMES.includes(s.schoolName as ZilaVmSchoolName) && matchesSubject(s)
    );
    return generalFirst || pool.find(matchesSubject);
  }

  public getOrEnsureSyllabus(
    classGrade: ClassGrade,
    subject: string,
    schoolName?: string,
    academicYear?: string
  ): AnnualSyllabus {
    const trimmedSubj = (subject || '').trim();
    const isZilaVm = !!schoolName && ZILA_VM_SCHOOL_NAMES.includes(schoolName as ZilaVmSchoolName);
    const normalized = isZilaVm ? trimmedSubj : normalizeSubjectAlias(trimmedSubj, classGrade);
    let dbItems: ReturnType<typeof db.getSyllabus> = [];
    if (!isZilaVm) {
      try {
        dbItems = db.getSyllabus(classGrade);
      } catch {
        dbItems = [];
      }
    }

    const matchingDbItems = dbItems.filter((item) => {
      if (item.classGrade !== classGrade) return false;
      const normDb = item.subjectName.toLowerCase();
      const normTarget = normalized.toLowerCase();
      return normDb.includes(normTarget) || normTarget.includes(normDb.split('(')[0].trim());
    });

    const existing = this.getSyllabus(classGrade, trimmedSubj, schoolName, academicYear);
    if (existing && existing.chapters && existing.chapters.length > 0) {
      let modified = false;
      if (!existing.onlineMarkDistribution || !existing.offlineMarkDistribution) {
        existing.onlineMarkDistribution =
          existing.onlineMarkDistribution || getDefaultMarkDistribution('Online', 50, normalized, classGrade);
        existing.offlineMarkDistribution =
          existing.offlineMarkDistribution || getDefaultMarkDistribution('Offline', 50, normalized, classGrade);
        modified = true;
      }

      if (!isZilaVm) {
        matchingDbItems.forEach((dbItem, mIdx) => {
          if (!dbItem.chapter) return;
          const already = existing.chapters.some(
            (c) =>
              c.title.toLowerCase().includes(dbItem.chapter.toLowerCase()) ||
              dbItem.chapter.toLowerCase().includes(c.title.toLowerCase())
          );
          if (!already) {
            const nextNo = existing.chapters.length + 1;
            const chapId = `chap-db-${dbItem.id}-${mIdx}`;
            const topicTitles = dbItem.topics && dbItem.topics.length > 0 ? dbItem.topics : [dbItem.chapter];
            existing.chapters.push({
              id: chapId,
              chapterNo: nextNo,
              title: dbItem.chapter,
              estimatedPeriods: 5,
              testedCount: 0,
              lessons: [
                {
                  id: `${chapId}-les-1`,
                  lessonNo: 1,
                  title: `পরিচ্ছেদ ১: ${dbItem.term || 'বার্ষিক'} নির্ধারিত পাঠ`,
                  topics: topicTitles.map((t, tIdx) => ({
                    id: `${chapId}-top-${tIdx + 1}`,
                    title: t,
                    subtopics: [t],
                    definitions: [t],
                    formulas: [],
                    learningOutcomes: [`${t} বিষয়ে দক্ষতা অর্জন`],
                    examSuitability: 'High',
                    testedCount: 0,
                  })),
                },
              ],
            });
            modified = true;
          }
        });
      }

      if (modified) {
        const recomputed = this.recomputeSyllabusMetrics(existing);
        if (isZilaVm) {
          this.saveZilaVmSyllabus(recomputed);
        } else {
          const allSyls = this.getSyllabuses();
          const sIdx = allSyls.findIndex((s) => s.id === recomputed.id);
          if (sIdx !== -1) {
            allSyls[sIdx] = recomputed;
            save('syllabuses', allSyls);
          }
        }
        return recomputed;
      }

      return existing;
    }

    const targetYear = academicYear || '2026';
    const fallbackBase = academicYear ? this.getSyllabus(classGrade, trimmedSubj, schoolName) : undefined;
    const chapters =
      fallbackBase && fallbackBase.chapters.length > 0
        ? fallbackBase.chapters.map((c) => ({
            ...c,
            id: `${c.id}-${targetYear}`,
            testedCount: 0,
            lessons: c.lessons?.map((l) => ({ ...l })),
          }))
        : buildDefaultChaptersForSubject(classGrade, normalized, dbItems);
    const newSyl = this.recomputeSyllabusMetrics({
      id: `${isZilaVm ? 'syl-zvm' : 'syl'}-${targetYear}-${classGrade.replace(/\s+/g, '').toLowerCase()}-${Date.now().toString().slice(-4)}`,
      academicYear: targetYear,
      classGrade,
      subject: normalized,
      version: '1.0',
      status: 'Active',
      schoolName: schoolName || 'যোগ বিয়োগ আদর্শ একাডেমি',
      totalChapters: chapters.length,
      totalLessons: 0,
      testedChaptersCount: 0,
      remainingChaptersCount: chapters.length,
      testedTopicsCount: 0,
      remainingTopicsCount: 0,
      progressPercentage: 0,
      approvedAt: getLocalDateString(),
      approvedBy: 'স্বয়ংক্রিয় কারিকুলাম ইঞ্জিন',
      chapters,
      onlineMarkDistribution:
        fallbackBase?.onlineMarkDistribution ||
        getDefaultMarkDistribution('Online', 50, normalized, classGrade),
      offlineMarkDistribution:
        fallbackBase?.offlineMarkDistribution ||
        getDefaultMarkDistribution('Offline', 50, normalized, classGrade),
      uploadedAt: getLocalDateString(),
    });

    if (isZilaVm) {
      const zAll = this.getZilaVmSyllabuses();
      zAll.push(newSyl);
      save('zila_vm_syllabuses', zAll);
    } else {
      const all = this.getSyllabuses();
      all.push(newSyl);
      save('syllabuses', all);
    }
    return newSyl;
  }

  public cloneSyllabusToYear(
    syllabusId: string,
    targetYear: string,
    actor?: UserProfile
  ): AnnualSyllabus | null {
    const cleanTarget = (targetYear || '').trim();
    if (!cleanTarget) return null;
    const src = this.getSyllabusById(syllabusId);
    if (!src) return null;

    const isZilaVm = ZILA_VM_SCHOOL_NAMES.includes(src.schoolName as ZilaVmSchoolName);
    const existingForYear = this.getSyllabus(
      src.classGrade,
      src.subject,
      isZilaVm ? src.schoolName : undefined,
      cleanTarget
    );
    if (existingForYear) return existingForYear;

    const cloned = this.recomputeSyllabusMetrics({
      ...src,
      id: `${isZilaVm ? 'syl-zvm' : 'syl'}-${cleanTarget}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      academicYear: cleanTarget,
      isManualCustom: true,
      approvedAt: getLocalDateString(),
      approvedBy: actor?.name || src.approvedBy,
      uploadedAt: getLocalDateString(),
      chapters: src.chapters.map((ch) => ({
        ...ch,
        id: `${ch.id}-yr-${cleanTarget}`,
        testedCount: 0,
        lastTestedDate: undefined,
        lessons: ch.lessons?.map((les) => ({
          ...les,
          id: `${les.id}-yr-${cleanTarget}`,
          topics: les.topics?.map((top) => ({ ...top, testedCount: 0 })),
        })),
      })),
    });

    if (isZilaVm) {
      this.saveZilaVmSyllabus(cloned, actor);
    } else {
      this.saveSyllabus(cloned, actor);
    }
    return cloned;
  }

  public cloneAllSyllabusesToYear(
    sourceYear: string,
    targetYear: string,
    actor?: UserProfile
  ): number {
    const cleanSource = (sourceYear || '').trim();
    const cleanTarget = (targetYear || '').trim();
    if (!cleanTarget) return 0;
    const all = this.getSyllabuses().filter((s) => !cleanSource || s.academicYear === cleanSource);
    let count = 0;
    all.forEach((s) => {
      const before = this.getSyllabus(s.classGrade, s.subject, undefined, cleanTarget);
      if (!before) {
        const res = this.cloneSyllabusToYear(s.id, cleanTarget, actor);
        if (res) count += 1;
      }
    });
    return count;
  }

  public getMarkDistributionForSubject(
    classGrade: ClassGrade,
    subject: string,
    examType: 'Online' | 'Offline',
    targetMarks = 50,
    schoolName?: string
  ): MarkDistributionSlot[] {
    const isZilaVm = !!schoolName && ZILA_VM_SCHOOL_NAMES.includes(schoolName as ZilaVmSchoolName);
    const syl = this.getOrEnsureSyllabus(classGrade, subject, schoolName);
    const sch = !isZilaVm ? this.getScheduleConfig(classGrade, subject) : undefined;
    const customSlots =
      examType === 'Online'
        ? (isZilaVm ? syl.onlineMarkDistribution : sch?.onlineMarkDistribution || syl.onlineMarkDistribution)
        : (isZilaVm ? syl.offlineMarkDistribution : sch?.offlineMarkDistribution || syl.offlineMarkDistribution);
    return normalizeMarkDistribution(customSlots, targetMarks, examType, subject, classGrade);
  }

  public saveSubjectMarkDistribution(
    classGrade: ClassGrade,
    subject: string,
    examType: 'Online' | 'Offline',
    slots: MarkDistributionSlot[],
    actor?: UserProfile,
    schoolName?: string
  ): void {
    const isZilaVm = !!schoolName && ZILA_VM_SCHOOL_NAMES.includes(schoolName as ZilaVmSchoolName);
    if (isZilaVm && schoolName) {
      this.saveZilaVmMarkDistribution(schoolName as ZilaVmSchoolName, classGrade, subject, examType, slots, actor);
      return;
    }

    const normalized = normalizeSubjectAlias(subject, classGrade);
    const targetSum = slots.reduce((s, item) => s + item.questionCount * item.marksPerQuestion, 0) || 50;
    const cleaned = normalizeMarkDistribution(slots, targetSum, examType, normalized, classGrade);

    const syl = this.getOrEnsureSyllabus(classGrade, normalized, schoolName);
    if (examType === 'Online') {
      syl.onlineMarkDistribution = cleaned;
    } else {
      syl.offlineMarkDistribution = cleaned;
    }
    this.saveSyllabus(syl, actor);

    const sch = this.getScheduleConfig(classGrade, normalized);
    if (examType === 'Online') {
      sch.onlineMarkDistribution = cleaned;
    } else {
      sch.offlineMarkDistribution = cleaned;
    }
    sch.targetTotalMarks = targetSum;
    const resolvedActor = actor || db.getUsers('master_super_admin')[0];
    if (resolvedActor) {
      this.saveScheduleConfig(sch, resolvedActor);
    }
    this.upgradeAllExistingPapersTo50Marks(actor, {
      classGrade,
      subject: normalized,
      forceResyncAuto: true,
      silentSms: true,
    });
  }

  public createOrUpdateCustomSyllabus(
    params: {
      academicYear?: string;
      classGrade: ClassGrade;
      subject: string;
      schoolName?: string;
      chapters?: SyllabusChapter[];
      onlineMarkDistribution?: MarkDistributionSlot[];
      offlineMarkDistribution?: MarkDistributionSlot[];
      targetStore?: 'general' | 'zila-vm';
    },
    actor?: UserProfile
  ): AnnualSyllabus {
    const subjectName = params.subject.trim();
    const school = params.schoolName?.trim() || 'যোগ বিয়োগ আদর্শ একাডেমি';
    const isZilaTarget =
      params.targetStore === 'zila-vm' || ZILA_VM_SCHOOL_NAMES.includes(school as ZilaVmSchoolName);

    const existing = this.getSyllabus(params.classGrade, subjectName, isZilaTarget ? school : params.schoolName);

    const initialChapters: SyllabusChapter[] =
      params.chapters && params.chapters.length > 0
        ? params.chapters
        : existing?.chapters && existing.chapters.length > 0
        ? existing.chapters
        : [
            {
              id: `chap-man-${Date.now()}`,
              chapterNo: 1,
              title: `${subjectName} — অধ্যায় ১`,
              pageRange: '১–২০',
              estimatedPeriods: 4,
              testedCount: 0,
              lessons: [
                {
                  id: `les-man-${Date.now()}-1`,
                  lessonNo: 1,
                  title: 'পরিচ্ছেদ ১: মূল পাঠ ও অনুশীলনী',
                  topics: [
                    {
                      id: `top-man-${Date.now()}-1`,
                      title: `${subjectName} মূল বিষয়বস্তু`,
                      subtopics: ['সংজ্ঞা ও ধারণা', 'অনুশীলনী'],
                      definitions: [`${subjectName} মূল ধারণা`],
                      formulas: [],
                      learningOutcomes: [`${subjectName} বিষয়টি আয়ত্ত করা`],
                      examSuitability: 'High',
                      testedCount: 0,
                    },
                  ],
                },
              ],
            },
          ];

    const syl = this.recomputeSyllabusMetrics({
      id:
        existing?.id ||
        `syl-custom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      academicYear: params.academicYear || existing?.academicYear || '2026',
      classGrade: params.classGrade,
      subject: subjectName,
      version: existing?.version || '1.0',
      status: 'Active',
      schoolName: school,
      isManualCustom: true,
      totalChapters: initialChapters.length,
      totalLessons: 0,
      testedChaptersCount: 0,
      remainingChaptersCount: initialChapters.length,
      testedTopicsCount: 0,
      remainingTopicsCount: 0,
      progressPercentage: 0,
      approvedAt: existing?.approvedAt || getLocalDateString(),
      approvedBy: actor?.name || existing?.approvedBy || 'মাস্টার সুপার অ্যাডমিন',
      chapters: initialChapters,
      onlineMarkDistribution:
        params.onlineMarkDistribution ||
        existing?.onlineMarkDistribution ||
        getDefaultMarkDistribution('Online', 50, subjectName, params.classGrade),
      offlineMarkDistribution:
        params.offlineMarkDistribution ||
        existing?.offlineMarkDistribution ||
        getDefaultMarkDistribution('Offline', 50, subjectName, params.classGrade),
      uploadedAt: existing?.uploadedAt || getLocalDateString(),
    });

    if (isZilaTarget) {
      this.saveZilaVmSyllabus(syl, actor);
    } else {
      this.saveSyllabus(syl, actor);
      // Ensure schedule exists for any custom subject
      const configs = this.getScheduleConfigs();
      const existsInSch = configs.some(
        (s) => s.classGrade === params.classGrade && s.subject === subjectName
      );
      if (!existsInSch) {
        configs.push(
          makeDefaultSchedule(
            `sch-custom-${Date.now()}`,
            params.classGrade,
            subjectName,
            1,
            '08:00',
            '08:00'
          )
        );
        save('schedule_configs', configs);
      }
    }

    return syl;
  }

  public addChapterToSyllabus(
    classGrade: ClassGrade,
    subject: string,
    chapterTitle: string,
    sectionTitle: string,
    topicTitle: string,
    actor?: UserProfile,
    opts?: { syllabusId?: string; chapterNo?: number; pageRange?: string; schoolName?: string }
  ): AnnualSyllabus {
    const targetSyl = opts?.syllabusId
      ? this.getSyllabusById(opts.syllabusId) || this.getOrEnsureSyllabus(classGrade, subject, opts?.schoolName)
      : this.getOrEnsureSyllabus(classGrade, subject, opts?.schoolName);

    const maxNo = targetSyl.chapters.reduce((m, c) => Math.max(m, c.chapterNo || 0), 0);
    const nextNo = opts?.chapterNo && opts.chapterNo > 0 ? opts.chapterNo : maxNo + 1;
    const chapId = `chap-custom-${Date.now()}`;
    const newChapter: SyllabusChapter = {
      id: chapId,
      chapterNo: nextNo,
      title: chapterTitle.trim(),
      pageRange: opts?.pageRange?.trim() || undefined,
      estimatedPeriods: 4,
      testedCount: 0,
      lessons: [
        {
          id: `${chapId}-les-1`,
          lessonNo: 1,
          title: sectionTitle.trim() || 'পরিচ্ছেদ ১: মূল পাঠ',
          pageRange: opts?.pageRange?.trim() || undefined,
          topics: [
            {
              id: `${chapId}-top-1`,
              title: topicTitle.trim() || chapterTitle.trim(),
              subtopics: [sectionTitle.trim() || chapterTitle.trim()],
              definitions: [topicTitle.trim() || chapterTitle.trim()],
              formulas: [],
              learningOutcomes: [`${topicTitle.trim() || chapterTitle.trim()} সম্পর্কে পূর্ণ ধারণা লাভ`],
              examSuitability: 'High',
              testedCount: 0,
            },
          ],
        },
      ],
    };

    const updated = this.findAndMutateSyllabusById(
      targetSyl.id,
      (s) => ({
        ...s,
        isManualCustom: true,
        chapters: [...s.chapters, newChapter].sort((a, b) => a.chapterNo - b.chapterNo),
      }),
      actor
    );

    if (!opts?.schoolName && !ZILA_VM_SCHOOL_NAMES.includes(targetSyl.schoolName as ZilaVmSchoolName)) {
      this.upgradeAllExistingPapersTo50Marks(actor, {
        classGrade,
        subject: targetSyl.subject,
        forceResyncAuto: true,
        silentSms: true,
      });
    }
    return updated || targetSyl;
  }

  public updateSyllabusChapter(
    syllabusId: string,
    chapterId: string,
    updates: { chapterNo?: number; title?: string; pageRange?: string; estimatedPeriods?: number },
    actor?: UserProfile
  ): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters
          .map((ch) =>
            ch.id !== chapterId
              ? ch
              : {
                  ...ch,
                  chapterNo: updates.chapterNo !== undefined ? Math.max(1, updates.chapterNo) : ch.chapterNo,
                  title: updates.title !== undefined ? updates.title.trim() : ch.title,
                  pageRange: updates.pageRange !== undefined ? updates.pageRange.trim() : ch.pageRange,
                  estimatedPeriods:
                    updates.estimatedPeriods !== undefined ? Math.max(1, updates.estimatedPeriods) : ch.estimatedPeriods,
                }
          )
          .sort((a, b) => a.chapterNo - b.chapterNo),
      }),
      actor
    );
  }

  public deleteSyllabusChapter(syllabusId: string, chapterId: string, actor?: UserProfile): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.filter((c) => c.id !== chapterId),
      }),
      actor
    );
  }

  public addLessonToChapter(
    syllabusId: string,
    chapterId: string,
    data: { title: string; pageRange?: string; topicTitle?: string },
    actor?: UserProfile
  ): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.map((ch) => {
          if (ch.id !== chapterId) return ch;
          const nextLNo = (ch.lessons?.length || 0) + 1;
          const lesId = `${ch.id}-les-${Date.now()}`;
          const tTitle = (data.topicTitle || data.title).trim();
          const newLes: SyllabusLesson = {
            id: lesId,
            lessonNo: nextLNo,
            title: data.title.trim(),
            pageRange: data.pageRange?.trim() || undefined,
            topics: [
              {
                id: `${lesId}-top-1`,
                title: tTitle,
                subtopics: [tTitle],
                definitions: [tTitle],
                formulas: [],
                learningOutcomes: [`${tTitle} বিষয়ে দক্ষতা অর্জন`],
                examSuitability: 'High',
                testedCount: 0,
              },
            ],
          };
          return { ...ch, lessons: [...(ch.lessons || []), newLes] };
        }),
      }),
      actor
    );
  }

  public updateSyllabusLesson(
    syllabusId: string,
    chapterId: string,
    lessonId: string,
    updates: { title?: string; pageRange?: string },
    actor?: UserProfile
  ): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.map((ch) =>
          ch.id !== chapterId
            ? ch
            : {
                ...ch,
                lessons: (ch.lessons || []).map((les) =>
                  les.id !== lessonId
                    ? les
                    : {
                        ...les,
                        title: updates.title !== undefined ? updates.title.trim() : les.title,
                        pageRange: updates.pageRange !== undefined ? updates.pageRange.trim() : les.pageRange,
                      }
                ),
              }
        ),
      }),
      actor
    );
  }

  public deleteSyllabusLesson(
    syllabusId: string,
    chapterId: string,
    lessonId: string,
    actor?: UserProfile
  ): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.map((ch) =>
          ch.id !== chapterId
            ? ch
            : {
                ...ch,
                lessons: (ch.lessons || []).filter((l) => l.id !== lessonId),
              }
        ),
      }),
      actor
    );
  }

  public addTopicToLesson(
    syllabusId: string,
    chapterId: string,
    lessonId: string,
    data: { title: string; subtopics?: string[] },
    actor?: UserProfile
  ): AnnualSyllabus | null {
    const cleanTitle = data.title.trim();
    if (!cleanTitle) return null;
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.map((ch) =>
          ch.id !== chapterId
            ? ch
            : {
                ...ch,
                lessons: (ch.lessons || []).map((les) =>
                  les.id !== lessonId
                    ? les
                    : {
                        ...les,
                        topics: [
                          ...(les.topics || []),
                          {
                            id: `${les.id}-top-${Date.now().toString().slice(-4)}`,
                            title: cleanTitle,
                            subtopics: data.subtopics && data.subtopics.length > 0 ? data.subtopics : [cleanTitle],
                            definitions: [cleanTitle],
                            formulas: [],
                            learningOutcomes: [`${cleanTitle} অনুশীলন ও প্রশ্ন সমাধান`],
                            examSuitability: 'High',
                            testedCount: 0,
                          },
                        ],
                      }
                ),
              }
        ),
      }),
      actor
    );
  }

  public updateSyllabusTopic(
    syllabusId: string,
    chapterId: string,
    lessonId: string,
    topicId: string,
    updates: { title?: string; subtopics?: string[] },
    actor?: UserProfile
  ): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.map((ch) =>
          ch.id !== chapterId
            ? ch
            : {
                ...ch,
                lessons: (ch.lessons || []).map((les) =>
                  les.id !== lessonId
                    ? les
                    : {
                        ...les,
                        topics: (les.topics || []).map((t) =>
                          t.id !== topicId
                            ? t
                            : {
                                ...t,
                                title: updates.title !== undefined ? updates.title.trim() : t.title,
                                subtopics:
                                  updates.subtopics !== undefined
                                    ? updates.subtopics
                                    : updates.title !== undefined
                                    ? [updates.title.trim()]
                                    : t.subtopics,
                              }
                        ),
                      }
                ),
              }
        ),
      }),
      actor
    );
  }

  public deleteSyllabusTopic(
    syllabusId: string,
    chapterId: string,
    lessonId: string,
    topicId: string,
    actor?: UserProfile
  ): AnnualSyllabus | null {
    return this.findAndMutateSyllabusById(
      syllabusId,
      (syl) => ({
        ...syl,
        isManualCustom: true,
        chapters: syl.chapters.map((ch) =>
          ch.id !== chapterId
            ? ch
            : {
                ...ch,
                lessons: (ch.lessons || []).map((les) =>
                  les.id !== lessonId
                    ? les
                    : {
                        ...les,
                        topics: (les.topics || []).filter((t) => t.id !== topicId),
                      }
                ),
              }
        ),
      }),
      actor
    );
  }

  public deleteSyllabus(syllabusId: string, actor?: UserProfile): boolean {
    const beforeGen = this.getSyllabuses();
    const afterGen = beforeGen.filter((s) => s.id !== syllabusId);
    let removed = afterGen.length < beforeGen.length;
    if (removed) save('syllabuses', afterGen);

    const beforeZvm = this.getZilaVmSyllabuses();
    const afterZvm = beforeZvm.filter((s) => s.id !== syllabusId);
    if (afterZvm.length < beforeZvm.length) {
      save('zila_vm_syllabuses', afterZvm);
      removed = true;
    }

    if (removed) {
      if (actor) {
        db.logAudit(actor, 'SYLLABUS_DELETED', 'Smart Syllabus Engine', `সিলেবাস (${syllabusId}) ডিলিট করা হয়েছে`);
      }
      this.notify();
    }
    return removed;
  }

  public extractSyllabusViaAi(
    rawText: string,
    classGrade: ClassGrade,
    subject: string,
    schoolName?: string
  ): AnnualSyllabus {
    return this.parseRawSyllabusText(rawText, {
      academicYear: '2026',
      classGrade,
      subject,
      schoolName: schoolName || 'যোগ বিয়োগ আদর্শ একাডেমি',
    });
  }

  public saveSyllabus(syllabus: AnnualSyllabus, actor?: UserProfile): void {
    const computed = this.recomputeSyllabusMetrics(syllabus);
    const all = this.getSyllabuses();
    const idx = all.findIndex((s) => s.id === computed.id);
    if (idx !== -1) {
      all[idx] = computed;
    } else {
      all.push(computed);
    }
    save('syllabuses', all);
    if (actor) {
      db.logAudit(
        actor,
        'SYLLABUS_SAVED',
        'Smart Syllabus Engine',
        `${computed.classGrade} - ${computed.subject} এর বার্ষিক সিলেবাস সংরক্ষিত`
      );
    }
    this.notify();
  }

  public approveSyllabus(id: string, actor: UserProfile): boolean {
    const all = this.getSyllabuses();
    const target = all.find((s) => s.id === id);
    if (!target) return false;

    target.status = 'Active';
    target.approvedAt = new Date().toISOString().split('T')[0];
    target.approvedBy = actor.name;
    save('syllabuses', all);
    db.logAudit(actor, 'SYLLABUS_APPROVED', 'Smart Syllabus Engine', `${target.classGrade} - ${target.subject} সিলেবাস অনুমোদন সম্পন্ন`);
    this.notify();
    return true;
  }

  // AI-Assisted Document / Text Parsing into Structured Syllabus (handles chapters, tables, units, pages, grammar, paragraphs, letters)
  public parseRawSyllabusText(
    text: string,
    meta: { academicYear: string; classGrade: ClassGrade; subject: string; schoolName?: string }
  ): AnnualSyllabus {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const chapters: SyllabusChapter[] = [];
    let currentChapter: SyllabusChapter | null = null;
    let currentLesson: SyllabusLesson | null = null;
    let chapCounter = 1;

    const sectionHeaderRegex =
      /^(অধ্যায়|অধ্যায়|chapter|unit|lesson|গদ্য|পদ্য|আনন্দ\s*পাঠ|ব্যাকরণ|নির্মিতি|অনুবাদ|paragraphs?|grammar|letter|e-?mail|short\s*composition)/i;

    for (const rawLine of lines) {
      // Detect pipe/tab table rows like "অধ্যায় ৫ | ধর্মীয় উপাখ্যান | পৃষ্ঠা ৩৯-৪৮"
      const cols = rawLine.includes('|')
        ? rawLine.split('|').map((c) => c.trim()).filter(Boolean)
        : rawLine.includes('\t')
        ? rawLine.split('\t').map((c) => c.trim()).filter(Boolean)
        : null;

      if (cols && cols.length >= 2) {
        if (/^(অধ্যায়|ক্রম|serial|sl)/i.test(cols[0]) && cols[1].includes('বিষয়')) {
          continue; // skip table header row
        }
        const pageCol = cols[2] ? cols[2].replace(/পৃষ্ঠা\s*[:ঃ]?\s*/i, '').trim() : undefined;
        const cNoMatch = cols[0].match(/\d+/);
        const cNo = cNoMatch ? Number(cNoMatch[0]) : chapCounter++;
        const chId = `chap-${Date.now()}-${cNo}-${chapCounter}`;
        chapters.push({
          id: chId,
          chapterNo: cNo,
          title: `${cols[0]}: ${cols[1]}`,
          pageRange: pageCol,
          testedCount: 0,
          lessons: [
            {
              id: `${chId}-les-1`,
              lessonNo: 1,
              title: pageCol ? `${cols[1]} (পৃষ্ঠা ${pageCol})` : cols[1],
              pageRange: pageCol,
              topics: [
                {
                  id: `${chId}-top-1`,
                  title: cols[1],
                  subtopics: [cols[1]],
                  definitions: [cols[1]],
                  formulas: [],
                  learningOutcomes: [`${cols[1]} বিষয়ে প্রশ্ন সমাধান`],
                  examSuitability: 'High',
                  testedCount: 0,
                },
              ],
            },
          ],
        });
        chapCounter = Math.max(chapCounter, cNo + 1);
        continue;
      }

      const pageMatch = rawLine.match(/(?:পৃষ্ঠা|page|pages)\s*[:ঃ-]?\s*([০-৯0-9]+(?:\s*[-–]\s*[০-৯0-9]+)?)/i);
      const extractedPage = pageMatch ? pageMatch[1].trim() : undefined;

      if (sectionHeaderRegex.test(rawLine) || rawLine.match(/^[০-৯0-9]+[\.\:\)]\s/)) {
        if (currentChapter) {
          if (currentLesson) currentChapter.lessons.push(currentLesson);
          chapters.push(currentChapter);
        }
        const numMatch = rawLine.match(/\d+/);
        const cNo = numMatch ? Number(numMatch[0]) : chapCounter;
        chapCounter++;
        currentChapter = {
          id: `chap-${Date.now()}-${chapCounter}`,
          chapterNo: cNo > 0 && cNo < 50 ? cNo : chapCounter - 1,
          title: rawLine.replace(/^[০-৯0-9]+[\.\:\)]\s*/, ''),
          pageRange: extractedPage,
          testedCount: 0,
          lessons: [],
        };
        currentLesson = {
          id: `les-${Date.now()}-${chapCounter}-1`,
          lessonNo: 1,
          title: extractedPage ? `পাঠ ও বিষয়বস্তু (পৃষ্ঠা ${extractedPage})` : 'পাঠ ও বিষয়বস্তু',
          pageRange: extractedPage,
          topics: [],
        };
      } else if (currentChapter) {
        if (!currentLesson) {
          currentLesson = {
            id: `les-${Date.now()}-1`,
            lessonNo: 1,
            title: 'সাধারণ পাঠ',
            topics: [],
          };
        }
        if (extractedPage && !currentChapter.pageRange) {
          currentChapter.pageRange = extractedPage;
          currentLesson.pageRange = extractedPage;
        }
        currentLesson.topics.push({
          id: `top-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          title: rawLine,
          subtopics: [rawLine, 'অনুশীলনী ও নমুনা প্রশ্ন'],
          definitions: [rawLine],
          formulas: [],
          learningOutcomes: [`${rawLine} সম্পর্কে সুস্পষ্ট ধারণা লাভ করবে`],
          examSuitability: 'High',
          testedCount: 0,
        });
      } else {
        // First line didn't start with অধ্যায়: create chapter 1 from it
        currentChapter = {
          id: `chap-${Date.now()}-1`,
          chapterNo: chapCounter++,
          title: rawLine,
          pageRange: extractedPage,
          testedCount: 0,
          lessons: [],
        };
        currentLesson = {
          id: `les-${Date.now()}-1`,
          lessonNo: 1,
          title: extractedPage ? `মূল পাঠ (পৃষ্ঠা ${extractedPage})` : 'মূল পাঠ ও অনুশীলনী',
          pageRange: extractedPage,
          topics: [
            {
              id: `top-${Date.now()}-0`,
              title: rawLine,
              subtopics: [rawLine],
              definitions: [rawLine],
              formulas: [],
              learningOutcomes: [`${rawLine} সম্পর্কে স্পষ্ট ধারণা লাভ করবে`],
              examSuitability: 'High',
              testedCount: 0,
            },
          ],
        };
      }
    }

    if (currentChapter) {
      if (currentLesson) {
        if (currentLesson.topics.length === 0) {
          currentLesson.topics.push({
            id: `top-fb-${Date.now()}`,
            title: currentChapter.title,
            subtopics: [currentChapter.title],
            definitions: [currentChapter.title],
            formulas: [],
            learningOutcomes: [`${currentChapter.title} অনুশীলন`],
            examSuitability: 'High',
            testedCount: 0,
          });
        }
        currentChapter.lessons.push(currentLesson);
      }
      chapters.push(currentChapter);
    }

    if (chapters.length === 0) {
      chapters.push({
        id: `chap-${Date.now()}-1`,
        chapterNo: 1,
        title: `${meta.subject} - প্রারম্ভিক ধারণা ও পাঠ ১`,
        testedCount: 0,
        lessons: [
          {
            id: `les-${Date.now()}-1`,
            lessonNo: 1,
            title: 'মৌলিক তত্ত্ব ও উদাহরণ',
            topics: [
              {
                id: `top-${Date.now()}-1`,
                title: `${meta.subject} এর প্রধান বিষয়বস্তু`,
                subtopics: ['সংজ্ঞা', 'ব্যবহারিক প্রয়োগ'],
                definitions: [`${meta.subject} বিষয়ক প্রমিত সংজ্ঞা`],
                formulas: [],
                learningOutcomes: ['মৌলিক নিয়ম ও সূত্রাবলী ব্যাখ্যা করতে পারবে'],
                examSuitability: 'High',
                testedCount: 0,
              },
            ],
          },
        ],
      });
    }

    return this.recomputeSyllabusMetrics({
      id: `syl-${meta.academicYear}-${meta.classGrade.replace(/\s+/g, '').toLowerCase()}-${Date.now().toString().slice(-4)}`,
      academicYear: meta.academicYear,
      classGrade: meta.classGrade,
      subject: meta.subject,
      version: '1.0',
      status: 'Active',
      schoolName: meta.schoolName || 'যোগ বিয়োগ একাডেমি',
      isManualCustom: true,
      totalChapters: chapters.length,
      totalLessons: 0,
      testedChaptersCount: 0,
      remainingChaptersCount: chapters.length,
      testedTopicsCount: 0,
      remainingTopicsCount: 0,
      progressPercentage: 0,
      chapters,
      onlineMarkDistribution: getDefaultMarkDistribution('Online', 50, meta.subject, meta.classGrade),
      offlineMarkDistribution: getDefaultMarkDistribution('Offline', 50, meta.subject, meta.classGrade),
      uploadedAt: getLocalDateString(),
    });
  }

  // --- 2. QUESTION BANK MANAGEMENT ---

  public getQuestions(filter?: {
    classGrade?: ClassGrade;
    subject?: string;
    questionType?: QuestionType;
    examFormat?: QuestionExamFormat;
    approvalStatus?: QuestionItem['approvalStatus'];
    isDemo?: boolean;
    search?: string;
  }): QuestionItem[] {
    let list = load<QuestionItem[]>('question_bank', [...SEED_CLASS_THREE_ANNUAL_QUESTIONS, ...SEED_QUESTIONS]);
    try {
      const migratedQFlag = localStorage.getItem('JOG_BIYOG_C3_ANNUAL_QBANK_V1');
      if (!migratedQFlag) {
        const existingIds = new Set(list.map((q) => q.id));
        const toAdd = SEED_CLASS_THREE_ANNUAL_QUESTIONS.filter((q) => !existingIds.has(q.id));
        if (toAdd.length > 0) {
          list = [...toAdd, ...list];
          save('question_bank', list);
        }
        localStorage.setItem('JOG_BIYOG_C3_ANNUAL_QBANK_V1', '1');
      }
      const primaryPrefixQFlag = localStorage.getItem('JOG_BIYOG_PRIMARY_PREFIX_QBANK_V3');
      if (!primaryPrefixQFlag) {
        let qChanged = false;
        list = list.map((q) => {
          const normSubj = normalizeSubjectAlias(q.subject, q.classGrade);
          if (normSubj !== q.subject) {
            qChanged = true;
            return { ...q, subject: normSubj };
          }
          return q;
        });
        if (qChanged) {
          save('question_bank', list);
        }
        localStorage.setItem('JOG_BIYOG_PRIMARY_PREFIX_QBANK_V3', '1');
      }
    } catch {
      // ignore storage errors
    }
    if (filter) {
      if (filter.classGrade) list = list.filter((q) => q.classGrade === filter.classGrade);
      if (filter.subject) {
        list = list.filter(
          (q) => normalizeSubjectAlias(q.subject, q.classGrade) === normalizeSubjectAlias(filter.subject!, q.classGrade)
        );
      }
      if (filter.questionType) list = list.filter((q) => q.questionType === filter.questionType);
      if (filter.examFormat && filter.examFormat !== 'Both') {
        list = list.filter((q) => q.examFormat === filter.examFormat || q.examFormat === 'Both');
      }
      if (filter.approvalStatus) list = list.filter((q) => q.approvalStatus === filter.approvalStatus);
      if (filter.isDemo !== undefined) list = list.filter((q) => !!q.isDemo === filter.isDemo);
      if (filter.search) {
        const qStr = filter.search.toLowerCase();
        list = list.filter(
          (q) =>
            q.questionText.toLowerCase().includes(qStr) ||
            (q.uniqueCode ? q.uniqueCode.toLowerCase().includes(qStr) : false) ||
            q.topicTitle.toLowerCase().includes(qStr)
        );
      }
    }
    return list;
  }

  public getDemoQuestions(classGrade: ClassGrade, subject?: string): QuestionItem[] {
    const all = this.getQuestions({ classGrade, isDemo: true });
    if (!subject) return all.slice(0, 4);
    const norm = normalizeSubjectAlias(subject, classGrade);
    return all.filter((q) => normalizeSubjectAlias(q.subject, classGrade) === norm);
  }

  public toggleQuestionDemo(id: string): void {
    const all = load<QuestionItem[]>('question_bank', SEED_QUESTIONS);
    const target = all.find((q) => q.id === id);
    if (target) {
      target.isDemo = !target.isDemo;
      save('question_bank', all);
      this.notify();
    }
  }

  public addQuestion(question: Omit<QuestionItem, 'id' | 'uniqueCode' | 'usageCount' | 'usageHistory'>, actor?: UserProfile): QuestionItem {
    const all = load<QuestionItem[]>('question_bank', SEED_QUESTIONS);
    const count = all.length + 1;
    const gradeCode = question.classGrade.replace('Class ', 'C');
    const subCode = question.subject.slice(0, 3).toUpperCase();
    const uniqueCode = `Q-${gradeCode}-${subCode}-${String(count).padStart(3, '0')}`;

    const newQ: QuestionItem = {
      ...question,
      id: 'q-' + Date.now() + Math.random().toString(36).substring(2, 6),
      uniqueCode,
      usageCount: 0,
      usageHistory: [],
    };

    all.unshift(newQ);
    save('question_bank', all);

    if (actor) {
      db.logAudit(actor, 'QUESTION_ADDED', 'Question Bank', `${newQ.uniqueCode} (${newQ.subject}) প্রশ্ন যুক্ত হয়েছে`);
    }
    this.notify();
    return newQ;
  }

  public updateQuestion(id: string, updates: Partial<QuestionItem>, actor?: UserProfile): boolean {
    if (actor && actor.role !== 'master_super_admin') return false;
    const all = this.getQuestions();
    const idx = all.findIndex((q) => q.id === id);
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates };
      save('question_bank', all);
      if (actor) {
        db.logAudit(actor, 'QUESTION_UPDATED', 'Question Bank', `${all[idx].uniqueCode || all[idx].id} প্রশ্ন তথ্য আপডেট`);
      }
      this.notify();
      return true;
    }
    return false;
  }

  public deleteQuestion(id: string, actor?: UserProfile): void {
    let all = load<QuestionItem[]>('question_bank', SEED_QUESTIONS);
    const target = all.find((q) => q.id === id);
    all = all.filter((q) => q.id !== id);
    save('question_bank', all);
    if (actor && target) {
      db.logAudit(actor, 'QUESTION_DELETED', 'Question Bank', `${target.uniqueCode} প্রশ্ন ডিলিট করা হয়েছে`);
    }
    this.notify();
  }

  public approveQuestion(id: string, actor: UserProfile): void {
    this.updateQuestion(id, {
      approvalStatus: 'Approved',
      approvedBy: actor.name,
      approvedAt: new Date().toISOString().split('T')[0],
    }, actor);
  }

  // --- 3. SCHEDULE CONFIGURATIONS ---

  public getScheduleConfigs(): ClassSubjectScheduleConfig[] {
    let list = load<ClassSubjectScheduleConfig[]>('schedule_configs', SEED_SCHEDULES);
    try {
      const migratedDailyFlag = localStorage.getItem('JOG_BIYOG_DAILY_TIME_SCHED_V4');
      if (!migratedDailyFlag) {
        const byKey = new Map<string, ClassSubjectScheduleConfig>();
        list.forEach((item) => {
          const normSubj = normalizeSubjectAlias(item.subject, item.classGrade);
          const upgraded: ClassSubjectScheduleConfig = {
            ...item,
            subject: normSubj,
            autoGenerateEnabled: true,
            autoPublishEnabled: true,
            generationMode: 'Fully Automatic',
            publishMode: 'MODE A – FULL AUTO',
            generationScheduleType: 'daily',
            publishScheduleType: 'daily',
            generationIntervalDays: 1,
            publishIntervalDays: 1,
            generationTime: normalizeHHmm(item.generationTime, '08:00'),
            publishTime: normalizeHHmm(item.publishTime, '08:00'),
            targetTotalMarks: 50,
            examFormatMode: item.examFormatMode || 'Both',
            enforceAllChapters: true,
            examDurationMinutes: item.examDurationMinutes && item.examDurationMinutes >= 40 ? item.examDurationMinutes : 45,
          };
          byKey.set(`${upgraded.classGrade}__${normSubj}`, upgraded);
        });
        // Ensure EVERY subject of EVERY class (Class Three..Ten) is included in Daily 50-mark schedules
        const allGrades: ClassGrade[] = [...PRIMARY_CLASSES, ...SECONDARY_CLASSES];
        allGrades.forEach((grade) => {
          getSubjectsForClass(grade).forEach((subj, idx) => {
            const normSubj = normalizeSubjectAlias(subj, grade);
            const key = `${grade}__${normSubj}`;
            if (!byKey.has(key)) {
              const code = grade.replace(/\s+/g, '').slice(0, 4).toLowerCase();
              byKey.set(key, makeDefaultSchedule(`sch-${code}-${idx + 1}`, grade, normSubj, 1, '08:00', '08:00'));
            }
          });
        });
        list = Array.from(byKey.values());
        save('schedule_configs', list);
        localStorage.setItem('JOG_BIYOG_AUTO_50MARKS_V1', '1');
        localStorage.setItem('JOG_BIYOG_DAILY_TIME_SCHED_V3', '1');
        localStorage.setItem('JOG_BIYOG_DAILY_TIME_SCHED_V4', '1');
      }
    } catch {
      // ignore storage errors
    }
    return list;
  }

  public getScheduleConfig(classGrade: ClassGrade, subject: string): ClassSubjectScheduleConfig {
    const normalized = normalizeSubjectAlias(subject, classGrade);
    const all = this.getScheduleConfigs();
    const found = all.find(
      (s) =>
        s.classGrade === classGrade &&
        (s.subject === subject || normalizeSubjectAlias(s.subject, classGrade) === normalized)
    );
    if (found) {
      if (found.targetTotalMarks === undefined) found.targetTotalMarks = 50;
      if (!found.examFormatMode) found.examFormatMode = 'Both';
      if (found.enforceAllChapters === undefined) found.enforceAllChapters = true;
      if (!found.generationScheduler) {
        found.generationScheduler = {
          isEnabled: found.autoGenerateEnabled,
          scheduleType: found.generationScheduleType,
          intervalDays: found.generationIntervalDays || 1,
          generationTime: found.generationTime || '08:00',
          mode: found.generationMode || 'Fully Automatic',
        };
      }
      if (!found.publishScheduler) {
        found.publishScheduler = {
          isEnabled: found.autoPublishEnabled,
          scheduleType: found.publishScheduleType,
          publishDate: found.publishSelectedDates?.[0] || getLocalDateString(),
          publishTime: found.publishTime || '08:00',
          frequency:
            found.publishIntervalDays === 7
              ? 'Weekly'
              : found.publishIntervalDays === 1
              ? 'Daily'
              : 'Daily',
          mode: found.publishMode || 'MODE A – FULL AUTO',
        };
      }
      return found;
    }

    // Default guaranteed 50-mark Daily Full-Auto Online & Offline config
    const todayStr = getLocalDateString();
    return {
      ...makeDefaultSchedule(`sch-${classGrade}-${normalized}`, classGrade, normalized, 1, '08:00', '08:00'),
      publishSelectedDates: [todayStr],
      generationScheduler: {
        isEnabled: true,
        scheduleType: 'Daily',
        intervalDays: 1,
        generationTime: '08:00',
        mode: 'Fully Automatic',
      },
      publishScheduler: {
        isEnabled: true,
        scheduleType: 'Daily',
        publishDate: todayStr,
        publishTime: '08:00',
        frequency: 'Daily',
        mode: 'MODE A – FULL AUTO',
      },
    };
  }

  public updateScheduleConfig(classGrade: ClassGrade, subject: string, updates: any): void {
    const config = this.getScheduleConfig(classGrade, subject);
    if (updates.generationScheduler) {
      config.autoGenerateEnabled = updates.generationScheduler.isEnabled;
      config.generationTime = normalizeHHmm(updates.generationScheduler.generationTime, '08:00');
      config.generationIntervalDays = Math.max(1, Number(updates.generationScheduler.intervalDays) || 1);
      config.generationScheduler = updates.generationScheduler;
    }
    if (updates.publishScheduler) {
      config.autoPublishEnabled = updates.publishScheduler.isEnabled;
      config.publishTime = normalizeHHmm(updates.publishScheduler.publishTime, '08:00');
      config.publishSelectedDates = [updates.publishScheduler.publishDate || getLocalDateString()];
      config.publishScheduler = updates.publishScheduler;
    }
    if (updates.targetTotalMarks !== undefined) {
      config.targetTotalMarks = Number(updates.targetTotalMarks) || 50;
    }
    if (updates.examFormatMode !== undefined) {
      config.examFormatMode = updates.examFormatMode;
    }
    if (updates.enforceAllChapters !== undefined) {
      config.enforceAllChapters = Boolean(updates.enforceAllChapters);
    }
    if (updates.generationMode !== undefined) {
      config.generationMode = updates.generationMode;
    }
    if (updates.publishMode !== undefined) {
      config.publishMode = updates.publishMode;
    }
    if (updates.examDurationMinutes !== undefined) {
      config.examDurationMinutes = Number(updates.examDurationMinutes) || 45;
    }
    if (updates.onlineMarkDistribution !== undefined) {
      config.onlineMarkDistribution = updates.onlineMarkDistribution;
    }
    if (updates.offlineMarkDistribution !== undefined) {
      config.offlineMarkDistribution = updates.offlineMarkDistribution;
    }
    const adminUser = db.getUsers('master_super_admin')[0];
    this.saveScheduleConfig(config, adminUser);
  }

  /**
   * Applies daily (or N-day) auto-generation & auto-publish schedule + exact clock times
   * across EVERY class (Class Three..Ten) and EVERY subject in one click.
   */
  public applyDailyScheduleToAll(
    params: {
      generationTime: string;
      publishTime: string;
      intervalDays?: number;
      targetTotalMarks?: number;
      examFormatMode?: 'Both' | 'Online' | 'Offline';
    },
    actor?: UserProfile
  ): number {
    const genTime = normalizeHHmm(params.generationTime, '08:00');
    const pubTime = normalizeHHmm(params.publishTime, genTime);
    const interval = Math.max(1, Number(params.intervalDays) || 1);
    const marks = Math.max(10, Number(params.targetTotalMarks) || 50);
    const fmt = params.examFormatMode || 'Both';
    const todayStr = getLocalDateString();

    const configs = this.getScheduleConfigs();
    const updated = configs.map((c) => ({
      ...c,
      autoGenerateEnabled: true,
      autoPublishEnabled: true,
      isPaused: false,
      generationScheduleType: interval === 1 ? 'daily' : c.generationScheduleType,
      publishScheduleType: interval === 1 ? 'daily' : c.publishScheduleType,
      generationIntervalDays: interval,
      publishIntervalDays: interval,
      generationTime: genTime,
      publishTime: pubTime,
      generationMode: 'Fully Automatic' as const,
      publishMode: 'MODE A – FULL AUTO' as const,
      targetTotalMarks: marks,
      examFormatMode: fmt,
      enforceAllChapters: true,
      nextGenerationAt:
        interval === 1 ? `প্রতিদিন ${genTime} (নির্ধারিত সময়)` : `প্রতি ${toBnNumber(interval)} দিন পরপর ${genTime}`,
      nextPublishAt: `প্রতিদিন অটো পাবলিশ ${pubTime}`,
      generationScheduler: {
        isEnabled: true,
        scheduleType: interval === 1 ? 'Daily' : 'Every_N_Days',
        intervalDays: interval,
        generationTime: genTime,
        mode: 'Fully Automatic',
      },
      publishScheduler: {
        isEnabled: true,
        scheduleType: 'Daily',
        publishDate: todayStr,
        publishTime: pubTime,
        frequency: interval === 1 ? 'Daily' : 'Weekly',
        mode: 'MODE A – FULL AUTO',
      },
    }));

    save('schedule_configs', updated);
    if (actor) {
      db.logAudit(
        actor,
        'DAILY_SCHEDULE_APPLIED_ALL',
        'Automation & Scheduler Engine',
        `সকল শ্রেণি ও বিষয়ের (${updated.length}টি) দৈনিক ৫০-নম্বর প্রশ্ন তৈরি (${genTime}) ও অটো-পাবলিশ (${pubTime}) সময় নির্ধারিত হয়েছে`
      );
    }
    this.notify();
    return updated.length;
  }

  public getScheduledJobs(): ScheduledJob[] {
    return load<ScheduledJob[]>('scheduled_jobs', SEED_SCHEDULED_JOBS);
  }

  public toggleJobStatus(jobId: string): void {
    const jobs = this.getScheduledJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (job) {
      job.status = job.status === 'Active' ? 'Paused' : 'Active';
      save('scheduled_jobs', jobs);
      this.notify();
    }
  }

  public saveScheduleConfig(config: ClassSubjectScheduleConfig, actor: UserProfile): void {
    const all = this.getScheduleConfigs();
    const idx = all.findIndex((s) => s.classGrade === config.classGrade && s.subject === config.subject);
    if (idx !== -1) {
      all[idx] = config;
    } else {
      all.push(config);
    }
    save('schedule_configs', all);
    db.logAudit(
      actor,
      'SCHEDULE_CONFIG_SAVED',
      'Automation & Scheduler Engine',
      `${config.classGrade} - ${config.subject} এর অটোমেশন শিডিউল কনফিগারেশন সংরক্ষিত`
    );
    this.notify();
  }

  public toggleAutoGeneration(classGrade: ClassGrade, subject: string, enabled: boolean, actor: UserProfile): void {
    const config = this.getScheduleConfig(classGrade, subject);
    if (config) {
      config.autoGenerateEnabled = enabled;
      this.saveScheduleConfig(config, actor);
    }
  }

  public toggleAutoPublish(classGrade: ClassGrade, subject: string, enabled: boolean, actor: UserProfile): void {
    const config = this.getScheduleConfig(classGrade, subject);
    if (config) {
      config.autoPublishEnabled = enabled;
      this.saveScheduleConfig(config, actor);
    }
  }

  // --- 4. QUESTION PAPER GENERATION ENGINE & MULTI-SETS ---

  private loadRawQuestionPapers(): QuestionPaper[] {
    let list = load<QuestionPaper[]>('question_papers', INITIAL_ALL_QUESTION_PAPERS);
    if (list.length === 0) {
      list = [...INITIAL_ALL_QUESTION_PAPERS];
      save('question_papers', list);
    }
    try {
      const compactFlag = localStorage.getItem('JOG_BIYOG_COMPACT_PAPERS_V1');
      if (!compactFlag) {
        list = list.map(hydratePaperFromStorage);
        save('question_papers', list);
        localStorage.setItem('JOG_BIYOG_COMPACT_PAPERS_V1', '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      const migratedPapersFlag = localStorage.getItem('JOG_BIYOG_C3_ANNUAL_AUTO_V1');
      if (!migratedPapersFlag) {
        const existingIds = new Set(list.map((p) => p.id));
        const toPrepend = SEED_CLASS_THREE_ANNUAL_PAPERS.filter((p) => !existingIds.has(p.id));
        if (toPrepend.length > 0) {
          list = [...toPrepend, ...list];
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_C3_ANNUAL_AUTO_V1', '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      const c6MigratedFlag = localStorage.getItem('JOG_BIYOG_C6_ANN_MATH_2026_V1');
      if (!c6MigratedFlag) {
        const existingIds = new Set(list.map((p) => p.id));
        const toPrepend = SEED_CLASS_SIX_ANNUAL_PAPERS.filter((p) => !existingIds.has(p.id));
        if (toPrepend.length > 0) {
          list = [...toPrepend, ...list];
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_C6_ANN_MATH_2026_V1', '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      const c3Ban70Flag = localStorage.getItem('JOG_BIYOG_C3_BANGLA_70_2026_V1');
      if (!c3Ban70Flag) {
        const hasBan70 = list.some((p) => p.id === SEED_CLASS_THREE_BANGLA_70_PAPER.id);
        if (!hasBan70) {
          list = [SEED_CLASS_THREE_BANGLA_70_PAPER, ...list];
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_C3_BANGLA_70_2026_V1', '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      const c3EngExactFlag = localStorage.getItem('JOG_BIYOG_C3_ENG_EXACT_70_2026_V1');
      if (!c3EngExactFlag) {
        const hasEngExact = list.some((p) => p.id === SEED_CLASS_THREE_ENGLISH_EXACT_PAPER.id);
        if (!hasEngExact) {
          list = [SEED_CLASS_THREE_ENGLISH_EXACT_PAPER, ...list];
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_C3_ENG_EXACT_70_2026_V1', '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      const c3EngOnlineAuthFlag = localStorage.getItem('JOG_BIYOG_C3_ENG_70_ONLINE_OFFLINE_AUTH_V2');
      if (!c3EngOnlineAuthFlag) {
        let changed = false;
        list = list.map((p) => {
          if (p.id === SEED_CLASS_THREE_ENGLISH_EXACT_PAPER.id && p.isDemo) {
            changed = true;
            return { ...p, isDemo: false };
          }
          return p;
        });
        const hasEngOnline = list.some((p) => p.id === SEED_CLASS_THREE_ENGLISH_ONLINE_70_PAPER.id);
        if (!hasEngOnline) {
          list = [SEED_CLASS_THREE_ENGLISH_ONLINE_70_PAPER, ...list];
          changed = true;
        }
        if (changed) {
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_C3_ENG_70_ONLINE_OFFLINE_AUTH_V2', '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      const annual2026PackFlag = localStorage.getItem('JOG_BIYOG_ANNUAL_MODEL_TESTS_2026_9PACK_V1');
      if (!annual2026PackFlag) {
        const existingIds = new Set(list.map((p) => p.id));
        const toPrepend = ALL_ANNUAL_MODEL_TESTS_2026.filter((p) => !existingIds.has(p.id));
        if (toPrepend.length > 0) {
          list = [...toPrepend, ...list];
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_ANNUAL_MODEL_TESTS_2026_9PACK_V1', '1');
      }
      const primaryPaperPrefixFlag = localStorage.getItem('JOG_BIYOG_PRIMARY_PREFIX_PAPERS_V3');
      if (!primaryPaperPrefixFlag) {
        let pChanged = false;
        list = list.map((p) => {
          const normSubj = normalizeSubjectAlias(p.subject, p.classGrade);
          if (normSubj !== p.subject) {
            pChanged = true;
            return { ...p, subject: normSubj };
          }
          return p;
        });
        if (pChanged) {
          save('question_papers', list);
        }
        localStorage.setItem('JOG_BIYOG_PRIMARY_PREFIX_PAPERS_V3', '1');
      }
    } catch {
      // ignore storage errors
    }
    return list;
  }

  public getQuestionPapers(
    filter?:
      | ClassGrade
      | {
          classGrade?: ClassGrade;
          subject?: string;
          examType?: 'Online' | 'Offline';
          status?: QuestionPaper['status'];
        }
  ): QuestionPaper[] {
    try {
      const upgradedFlag = localStorage.getItem('JOG_BIYOG_PAPERS_UPGRADED_50M_ALL_CHAP_V2');
      if (!upgradedFlag) {
        this.upgradeAllExistingPapersTo50Marks(undefined, { silentSms: true });
        localStorage.setItem('JOG_BIYOG_PAPERS_UPGRADED_50M_ALL_CHAP_V2', '1');
      }
    } catch {
      // ignore storage errors
    }

    let list = this.loadRawQuestionPapers();
    if (typeof filter === 'string') {
      return list.filter((p) => p.classGrade === filter);
    }
    if (filter) {
      if (filter.classGrade) list = list.filter((p) => p.classGrade === filter.classGrade);
      if (filter.subject) {
        list = list.filter(
          (p) => normalizeSubjectAlias(p.subject, p.classGrade) === normalizeSubjectAlias(filter.subject!, p.classGrade)
        );
      }
      if (filter.examType) list = list.filter((p) => p.examType === filter.examType);
      if (filter.status) list = list.filter((p) => p.status === filter.status);
    }
    return list;
  }

  public getQuestionPaperById(id: string): QuestionPaper | undefined {
    const all = this.getQuestionPapers();
    const found = all.find((p) => p.id === id);
    if (found) return found;
    return this.getZilaVmPapers().find((p) => p.id === id);
  }

  public createCustomQuestionPaper(
    params: {
      classGrade: ClassGrade;
      subject: string;
      title: string;
      academicYear?: string;
      examType: 'Online' | 'Offline';
      examCategory?: ExamCategory;
      durationMinutes?: number;
      totalMarks?: number;
      isDemo?: boolean;
      isPastArchive?: boolean;
      targetDate?: string;
      instruction?: string;
      attachmentDataUrl?: string;
      attachmentFileName?: string;
      isExactCustomUpload?: boolean;
      verbatimRawText?: string;
      chapterIds?: string[];
      selectedChapterIds?: string[];
      chapterCoverage?: string[];
      questions?: Array<{
        questionText: string;
        questionType?: QuestionType;
        options?: string[];
        subQuestions?: QuestionItem['subQuestions'];
        correctAnswer?: string;
        marks?: number;
      }>;
    },
    actor: UserProfile
  ): QuestionPaper | null {
    if (actor.role !== 'master_super_admin') return null;

    const dateStr = params.targetDate || new Date().toISOString().split('T')[0];
    const isExact = Boolean(params.isExactCustomUpload || (params.verbatimRawText && params.verbatimRawText.trim()));
    const items: QuestionItem[] =
      params.questions && params.questions.length > 0
        ? params.questions.map((q, idx) => ({
            id: `qc-${Date.now()}-${idx}`,
            academicYear: '2026',
            classGrade: params.classGrade,
            subject: params.subject,
            chapterNo: 1,
            chapterTitle: `${params.subject} মূল্যায়ন`,
            topicTitle: 'নির্ধারিত পাঠ',
            questionType: q.questionType || (q.options && q.options.length > 0 ? 'mcq' : q.subQuestions && q.subQuestions.length > 0 ? 'creative' : 'descriptive'),
            examFormat: params.examType,
            questionText: q.questionText,
            marks: q.marks || (q.subQuestions && q.subQuestions.length > 0 ? q.subQuestions.reduce((s, sq) => s + (Number(sq.marks) || 0), 0) : 5),
            difficulty: 'Medium',
            options: q.options,
            subQuestions: q.subQuestions,
            correctAnswer: q.correctAnswer || 'সংশ্লিষ্ট শিক্ষক মূল্যায়িত উত্তর',
            approvalStatus: 'Approved',
            isDemo: params.isDemo,
            usageCount: 0,
            usageHistory: [],
          }))
        : isExact
        ? [
            {
              id: `qc-exact-${Date.now()}`,
              academicYear: '2026',
              classGrade: params.classGrade,
              subject: params.subject,
              chapterNo: 1,
              chapterTitle: params.title,
              topicTitle: 'হুবহু অফলাইন প্রশ্নপত্র',
              questionType: 'descriptive',
              examFormat: params.examType,
              questionText: params.verbatimRawText || params.title,
              marks: params.totalMarks || 70,
              difficulty: 'Medium',
              correctAnswer: '',
              approvalStatus: 'Approved',
              isDemo: params.isDemo,
              usageCount: 0,
              usageHistory: [],
            },
          ]
        : [
            makeQuickQ(
              `qc-file-${Date.now()}`,
              params.classGrade,
              params.subject,
              params.attachmentFileName
                ? `সংযুক্ত প্রশ্নপত্র ফাইল (${params.attachmentFileName}) অনুসারে সকল প্রশ্নের উত্তর প্রদান কর।`
                : `${params.title} — নির্ধারিত প্রশ্নপত্র অনুশীলন।`,
              [],
              'উত্তরপত্র শিক্ষকের নিকট মূল্যায়নযোগ্য',
              params.examType,
              'descriptive',
              params.totalMarks || 25
            ),
          ];

    const answerKey: Record<string, string> = {};
    items.forEach((it) => {
      answerKey[it.id] = it.correctAnswer;
    });
    const sumMarks = params.totalMarks || items.reduce((s, q) => s + q.marks, 0) || 25;

    const newPaper: QuestionPaper = {
      id: 'qp-custom-' + Date.now(),
      paperCode: `QP-${params.academicYear || '2026'}-${params.classGrade.replace(/\s+/g, '').slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
      academicYear: params.academicYear || '2026',
      classGrade: params.classGrade,
      subject: params.subject,
      title: params.title,
      chapterCoverage: params.chapterCoverage,
      instruction: isExact
        ? params.instruction || ''
        : params.instruction ||
          (params.examType === 'Offline'
            ? 'অফলাইনে সমাধানকৃত উত্তরপত্র পরদিন সংশ্লিষ্ট শিক্ষকের নিকট জমা দিতে হবে।'
            : 'সময় শেষ হওয়ার আগেই সকল প্রশ্নের উত্তর সাবমিট করুন।'),
      examType: params.examType,
      examCategory: params.examCategory || (isExact ? 'মডেল টেস্ট' : 'সাপ্তাহিক টেস্ট'),
      durationMinutes: params.durationMinutes || (params.examType === 'Online' ? 25 : 60),
      totalMarks: sumMarks,
      passMarks: Math.max(1, Math.round(sumMarks * 0.4)),
      status: 'Published',
      approvalStatus: 'Approved',
      generationMode: 'Manual Generation',
      publishMode: 'MODE C – MANUAL PUBLISH',
      generatedDate: dateStr,
      publishDate: dateStr,
      targetDate: dateStr,
      examStartDate: dateStr,
      examEndDate: dateStr,
      chapterIds: params.chapterIds && params.chapterIds.length > 0 ? params.chapterIds : isExact ? [] : ['1'],
      selectedChapterIds: params.selectedChapterIds && params.selectedChapterIds.length > 0 ? params.selectedChapterIds : undefined,
      topicIds: isExact ? [] : params.chapterCoverage && params.chapterCoverage.length > 0 ? params.chapterCoverage : ['কাস্টম প্রশ্ন'],
      sets: {
        A: { setId: 'A', questions: items, answerKey, answerKeys: answerKey },
        B: { setId: 'B', questions: isExact ? items : [...items].reverse(), answerKey, answerKeys: answerKey },
        C: { setId: 'C', questions: items, answerKey, answerKeys: answerKey },
        D: { setId: 'D', questions: isExact ? items : [...items].reverse(), answerKey, answerKeys: answerKey },
      },
      retakeAllowed: true,
      maxRetakeAttempts: 5,
      isDemo: !!params.isDemo,
      isPastArchive: !!params.isPastArchive,
      attachmentDataUrl: params.attachmentDataUrl,
      attachmentFileName: params.attachmentFileName,
      isExactCustomUpload: isExact || undefined,
      verbatimRawText: params.verbatimRawText !== undefined ? params.verbatimRawText : undefined,
    };

    const papers = this.getQuestionPapers();
    papers.unshift(newPaper);
    save('question_papers', papers);
    db.logAudit(actor, 'CUSTOM_PAPER_UPLOADED', 'Question Papers', `${newPaper.title} আপলোড ও প্রকাশিত`);
    this.notify();
    return newPaper;
  }

  public togglePaperDemo(paperId: string, actor?: UserProfile): boolean {
    if (actor && actor.role !== 'master_super_admin') return false;
    const papers = this.getQuestionPapers();
    const target = papers.find((p) => p.id === paperId);
    if (!target) return false;
    target.isDemo = !target.isDemo;
    save('question_papers', papers);
    if (actor) {
      db.logAudit(actor, 'PAPER_DEMO_TOGGLED', 'Question Papers', `${target.title} ডেমো স্ট্যাটাস: ${target.isDemo}`);
    }
    this.notify();
    return true;
  }

  public updateQuestionPaper(
    paperId: string,
    updates: {
      title?: string;
      classGrade?: ClassGrade;
      subject?: string;
      examCategory?: ExamCategory;
      examType?: 'Online' | 'Offline';
      durationMinutes?: number;
      totalMarks?: number;
      passMarks?: number;
      targetDate?: string;
      publishDate?: string;
      instruction?: string;
      status?: QuestionPaper['status'];
      isDemo?: boolean;
      isPastArchive?: boolean;
      retakeAllowed?: boolean;
      isExactCustomUpload?: boolean;
      verbatimRawText?: string;
      attachmentDataUrl?: string;
      attachmentFileName?: string;
      questions?: QuestionItem[];
    },
    actor: UserProfile
  ): QuestionPaper | null {
    if (actor.role !== 'master_super_admin') return null;

    const papers = this.getQuestionPapers();
    const idx = papers.findIndex((p) => p.id === paperId);
    if (idx === -1) return null;

    const existing = papers[idx];
    const nextClass = updates.classGrade ?? existing.classGrade;
    const nextSubject = updates.subject ?? existing.subject;
    const nextExamType = updates.examType ?? existing.examType;

    let nextSets = existing.sets;
    let nextTotalMarks =
      updates.totalMarks !== undefined ? Math.max(1, Number(updates.totalMarks)) : existing.totalMarks;

    if (updates.questions && !(updates.isExactCustomUpload || existing.isExactCustomUpload)) {
      const cleanedQuestions: QuestionItem[] = updates.questions.map((q, qIdx) => ({
        ...q,
        id: q.id || `qe-${Date.now()}-${qIdx}`,
        classGrade: nextClass,
        subject: nextSubject,
        examFormat: nextExamType,
        marks: Math.max(1, Number(q.marks) || 1),
        options:
          q.questionType === 'mcq'
            ? (q.options || []).map((o) => o.trim()).filter(Boolean)
            : undefined,
      }));

      const answerKey: Record<string, string> = {};
      cleanedQuestions.forEach((q) => {
        answerKey[q.id] = q.correctAnswer;
      });

      const computedMarks = cleanedQuestions.reduce((sum, q) => sum + q.marks, 0);
      if (updates.totalMarks === undefined && computedMarks > 0) {
        nextTotalMarks = computedMarks;
      }

      nextSets = {
        A: { setId: 'A', questions: cleanedQuestions, answerKey, answerKeys: answerKey },
        B: { setId: 'B', questions: [...cleanedQuestions].reverse(), answerKey, answerKeys: answerKey },
        C: { setId: 'C', questions: cleanedQuestions, answerKey, answerKeys: answerKey },
        D: { setId: 'D', questions: [...cleanedQuestions].reverse(), answerKey, answerKeys: answerKey },
      };
    }

    const nextPassMarks =
      updates.passMarks !== undefined
        ? Math.min(nextTotalMarks, Math.max(1, Number(updates.passMarks)))
        : Math.max(1, Math.round(nextTotalMarks * 0.4));

    const updatedPaper: QuestionPaper = {
      ...existing,
      title: updates.title !== undefined ? updates.title : existing.title,
      classGrade: nextClass,
      subject: nextSubject,
      examCategory: updates.examCategory ?? existing.examCategory,
      examType: nextExamType,
      durationMinutes:
        updates.durationMinutes !== undefined
          ? Math.max(5, Number(updates.durationMinutes))
          : existing.durationMinutes,
      totalMarks: nextTotalMarks,
      passMarks: nextPassMarks,
      targetDate: updates.targetDate ?? existing.targetDate,
      publishDate: updates.publishDate ?? existing.publishDate,
      examStartDate: updates.publishDate ?? existing.examStartDate,
      examEndDate: updates.publishDate ?? existing.examEndDate,
      instruction: updates.instruction !== undefined ? updates.instruction : existing.instruction,
      generationMode:
        updates.questions || updates.instruction !== undefined || updates.title !== undefined || updates.verbatimRawText !== undefined
          ? 'Manual Generation'
          : existing.generationMode,
      status: updates.status ?? existing.status,
      isDemo: updates.isDemo !== undefined ? updates.isDemo : existing.isDemo,
      isPastArchive: updates.isPastArchive !== undefined ? updates.isPastArchive : existing.isPastArchive,
      retakeAllowed: updates.retakeAllowed !== undefined ? updates.retakeAllowed : existing.retakeAllowed,
      isExactCustomUpload:
        updates.isExactCustomUpload !== undefined ? updates.isExactCustomUpload : existing.isExactCustomUpload,
      verbatimRawText:
        updates.verbatimRawText !== undefined ? updates.verbatimRawText : existing.verbatimRawText,
      attachmentDataUrl:
        updates.attachmentDataUrl !== undefined ? updates.attachmentDataUrl : existing.attachmentDataUrl,
      attachmentFileName:
        updates.attachmentFileName !== undefined ? updates.attachmentFileName : existing.attachmentFileName,
      sets: nextSets,
    };

    papers[idx] = updatedPaper;
    save('question_papers', papers);
    db.logAudit(
      actor,
      'QUESTION_PAPER_EDITED',
      'Question Papers',
      `${updatedPaper.title} মাস্টার সুপার এডমিন দ্বারা এডিট ও সংরক্ষিত হয়েছে (পূর্ণমান: ${updatedPaper.totalMarks})`
    );
    this.notify();
    return updatedPaper;
  }

  public deleteQuestionPaper(paperId: string, actor?: UserProfile): boolean {
    if (actor && actor.role !== 'master_super_admin') return false;
    let papers = this.getQuestionPapers();
    const target = papers.find((p) => p.id === paperId);
    papers = papers.filter((p) => p.id !== paperId);
    save('question_papers', papers);
    if (actor && target) {
      db.logAudit(actor, 'PAPER_DELETED', 'Question Papers', `${target.title} প্রশ্নপত্র ডিলিট করা হয়েছে`);
    }
    this.notify();
    return true;
  }

  private lastQsSyncAt = 0;
  private inFlightQsSync: Promise<number> | null = null;

  public upsertFromQuestionStudio(
    studioPaper: QsQuestionPaper,
    opts?: Omit<ConvertQsToMainSiteOptions, 'normalizedSubject'>
  ): QuestionPaper[] {
    const persistedSync = studioPaper.publishConfig?.mainSiteSync;
    const targetClassGrade =
      opts?.targetClassGrade ||
      mapQsClassToMainSiteGrade(persistedSync?.classGrade) ||
      mapQsClassToMainSiteGrade(studioPaper.metadata?.className);

    if (!targetClassGrade) {
      return [];
    }

    const rawSubject =
      opts?.targetSubject ||
      persistedSync?.subject ||
      studioPaper.metadata?.subject ||
      'সাধারণ';
    const normalizedSubject = normalizeSubjectAlias(rawSubject, targetClassGrade);

    const emitted = convertQsPaperToMainSitePapers(studioPaper, {
      ...opts,
      targetClassGrade,
      targetSubject: normalizedSubject,
      normalizedSubject,
    });

    if (emitted.length === 0) {
      return [];
    }

    const { onlineId, offlineId } = getDeterministicSyncedPaperIds(studioPaper.id);
    const emittedIds = new Set(emitted.map((p) => p.id));

    let papers = this.loadRawQuestionPapers();
    // Preserve demo flag if user manually toggled it on Main Site unless caller explicitly specifies isDemo
    const prevMap = new Map(papers.map((p) => [p.id, p]));
    const finalEmitted = emitted.map((nextPaper) => {
      const prev = prevMap.get(nextPaper.id);
      if (prev && opts?.isDemo === undefined && studioPaper.publishConfig?.mainSiteSync?.isDemo === undefined) {
        return { ...nextPaper, isDemo: prev.isDemo };
      }
      return nextPaper;
    });

    // Remove previous versions of these deterministic IDs (and any stale opposite format when target changes)
    papers = papers.filter((p) => p.id !== onlineId && p.id !== offlineId);
    papers = [...finalEmitted, ...papers];
    save('question_papers', papers);

    finalEmitted.forEach((p) => {
      if (p.status === 'Published') {
        queueOrUpsertPublishedExam({
          id: p.id,
          title: p.title,
          category: p.examCategory,
          classGrade: p.classGrade,
          subject: p.subject,
          academicYear: p.academicYear,
          examStartDate: p.examStartDate,
          examEndDate: p.examEndDate,
          publishDate: p.publishDate,
          totalMarks: p.totalMarks,
        });
      }
    });

    // Clean up stale opposite format IDs from emittedIds not emitted
    void emittedIds;
    this.notify();
    return finalEmitted;
  }

  public removeFromQuestionStudio(studioPaperId: string): boolean {
    if (!studioPaperId) return false;
    const { onlineId, offlineId } = getDeterministicSyncedPaperIds(studioPaperId);
    const papers = this.loadRawQuestionPapers();
    const filtered = papers.filter((p) => p.id !== onlineId && p.id !== offlineId);
    if (filtered.length === papers.length) return false;
    save('question_papers', filtered);
    this.notify();
    return true;
  }

  public async syncPublishedFromQuestionStudioServer(force = false): Promise<number> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return 0;
    const now = Date.now();
    if (!force && this.inFlightQsSync) {
      return this.inFlightQsSync;
    }
    if (!force && now - this.lastQsSyncAt < 8000) {
      return 0;
    }

    const runner = (async () => {
      try {
        const res = await fetch('/question-studio/api/examinations/main-site-papers', {
          credentials: 'include',
        });
        if (!res.ok) return 0;
        const data = (await res.json()) as { papers?: QsQuestionPaper[] };
        const serverPapers = Array.isArray(data.papers) ? data.papers : [];

        let syncedCount = 0;
        const existing = this.loadRawQuestionPapers();
        const existingMap = new Map(existing.map((p) => [p.id, p]));
        const upsertedIds = new Set<string>();
        const toPrepend: QuestionPaper[] = [];

        serverPapers.forEach((sp) => {
          const persistedSync = sp.publishConfig?.mainSiteSync;
          const targetClass =
            mapQsClassToMainSiteGrade(persistedSync?.classGrade) ||
            mapQsClassToMainSiteGrade(sp.metadata?.className);
          if (!targetClass) return;

          const normSubj = normalizeSubjectAlias(
            persistedSync?.subject || sp.metadata?.subject || 'সাধারণ',
            targetClass
          );
          const converted = convertQsPaperToMainSitePapers(sp, {
            targetClassGrade: targetClass,
            targetSubject: normSubj,
            normalizedSubject: normSubj,
            mainSiteStatus: 'Published',
          });
          converted.forEach((cp) => {
            upsertedIds.add(cp.id);
            const prev = existingMap.get(cp.id);
            toPrepend.push(
              prev && persistedSync?.isDemo === undefined
                ? { ...cp, isDemo: prev.isDemo }
                : cp
            );
            syncedCount++;
          });
        });

        // Keep all native papers + any local qs-sync Drafts; drop stale server-removed Published qs-sync papers
        const merged = [
          ...toPrepend,
          ...existing.filter(
            (p) => !upsertedIds.has(p.id) && !(p.id.startsWith('qs-sync-') && p.status === 'Published')
          ),
        ];

        const changed =
          merged.length !== existing.length ||
          toPrepend.some((np) => {
            const old = existingMap.get(np.id);
            return (
              !old ||
              old.title !== np.title ||
              old.status !== np.status ||
              old.classGrade !== np.classGrade ||
              old.subject !== np.subject ||
              old.totalMarks !== np.totalMarks ||
              (old.sets?.A?.questions?.length || 0) !== (np.sets?.A?.questions?.length || 0)
            );
          });

        if (changed) {
          save('question_papers', merged);
          toPrepend.forEach((p) => {
            if (p.status === 'Published') {
              queueOrUpsertPublishedExam({
                id: p.id,
                title: p.title,
                category: p.examCategory,
                classGrade: p.classGrade,
                subject: p.subject,
                academicYear: p.academicYear,
                examStartDate: p.examStartDate,
                examEndDate: p.examEndDate,
                publishDate: p.publishDate,
                totalMarks: p.totalMarks,
              });
            }
          });
          this.notify();
        }
        this.lastQsSyncAt = Date.now();
        return syncedCount;
      } catch {
        return 0;
      } finally {
        this.inFlightQsSync = null;
      }
    })();

    this.inFlightQsSync = runner;
    return runner;
  }

  private isQuestionTypeCompatible(qType: QuestionType, targetType: QuestionType): boolean {
    if (qType === targetType) return true;
    if (
      (targetType === 'fill_in_blank' && qType === 'fill_in_the_blanks') ||
      (targetType === 'fill_in_the_blanks' && qType === 'fill_in_blank')
    ) {
      return true;
    }
    if (
      (targetType === 'geometry_draw' && qType === 'geometry_drawing') ||
      (targetType === 'geometry_drawing' && qType === 'geometry_draw')
    ) {
      return true;
    }
    if (
      (targetType === 'creative' && qType === 'creative_stem') ||
      (targetType === 'creative_stem' && qType === 'creative')
    ) {
      return true;
    }
    const shortFamily: QuestionType[] = ['very_short', 'short_answer', 'word_meaning'];
    if (shortFamily.includes(targetType) && shortFamily.includes(qType)) {
      return true;
    }
    const descriptiveFamily: QuestionType[] = [
      'descriptive',
      'broad_question',
      'explanatory',
      'paragraph',
    ];
    if (descriptiveFamily.includes(targetType) && descriptiveFamily.includes(qType)) {
      return true;
    }
    const stemMathFamily: QuestionType[] = [
      'creative',
      'creative_stem',
      'math_problem',
      'physics_math',
      'chemistry_reaction',
    ];
    if (stemMathFamily.includes(targetType) && stemMathFamily.includes(qType)) {
      return true;
    }
    if (targetType === 'mcq' && qType === 'word_meaning') {
      return true;
    }
    return false;
  }

  /**
   * Flattens all (chapter, lesson/section, topic) units in breadth-first order across chapters
   * so EVERY chapter, EVERY section (পরিচ্ছেদ), and EVERY topic in the syllabus is visited
   * before any unit is repeated.
   */
  private collectSyllabusUnitsBreadthFirst(syllabus: AnnualSyllabus): Array<{
    chapter: SyllabusChapter;
    lesson: SyllabusLesson;
    topic: SyllabusTopic;
  }> {
    const sortedChapters = [...syllabus.chapters].sort((a, b) => a.chapterNo - b.chapterNo);
    const perChapterQueues: Array<
      Array<{ chapter: SyllabusChapter; lesson: SyllabusLesson; topic: SyllabusTopic }>
    > = sortedChapters.map((chap) => {
      const units: Array<{ chapter: SyllabusChapter; lesson: SyllabusLesson; topic: SyllabusTopic }> = [];
      const lessons =
        chap.lessons && chap.lessons.length > 0
          ? chap.lessons
          : [
              {
                id: `les-fb-${chap.chapterNo}`,
                lessonNo: 1,
                title: 'পরিচ্ছেদ ১: মূল পাঠ',
                topics: chap.topics || [],
              },
            ];
      lessons.forEach((les) => {
        const topics =
          les.topics && les.topics.length > 0
            ? les.topics
            : [
                {
                  id: `${les.id}-top-fb`,
                  title: les.title || chap.title,
                  subtopics: [les.title],
                  definitions: [les.title],
                  formulas: [],
                  learningOutcomes: [`${les.title} সম্পর্কে স্পষ্ট ধারণা অর্জন`],
                  examSuitability: 'High' as const,
                  testedCount: 0,
                },
              ];
        topics.forEach((top) => {
          units.push({ chapter: chap, lesson: les, topic: top });
        });
      });
      return units;
    });

    const maxLen = perChapterQueues.reduce((m, q) => Math.max(m, q.length), 0);
    const ordered: Array<{ chapter: SyllabusChapter; lesson: SyllabusLesson; topic: SyllabusTopic }> = [];
    for (let i = 0; i < maxLen; i++) {
      perChapterQueues.forEach((queue) => {
        if (queue[i]) ordered.push(queue[i]);
      });
    }
    return ordered;
  }

  private assemble50MarkSyllabusPaperContent(params: {
    classGrade: ClassGrade;
    normalizedSubject: string;
    examType: 'Online' | 'Offline';
    syllabus: AnnualSyllabus;
    markDistribution: MarkDistributionSlot[];
    seedQuestionsToPreserve?: QuestionItem[];
    persistNewBankQuestions?: boolean;
    selectedChapterIds?: string[];
  }): {
    selectedQuestions: QuestionItem[];
    sets: Record<string, QuestionSetItem>;
    actualTotalMarks: number;
    chapterBreakdown: ChapterMarkBreakdown[];
    chapterCoverage: string[];
    sectionCoverage: string[];
    chapterIds: string[];
    topicIds: string[];
  } {
    const {
      classGrade,
      normalizedSubject,
      examType,
      syllabus,
      markDistribution,
      seedQuestionsToPreserve = [],
      persistNewBankQuestions = true,
      selectedChapterIds,
    } = params;

    const checkedChapters =
      selectedChapterIds && selectedChapterIds.length > 0
        ? syllabus.chapters.filter((ch) => selectedChapterIds.includes(ch.id))
        : syllabus.chapters;
    const effectiveChapters = checkedChapters.length > 0 ? checkedChapters : syllabus.chapters;
    const scopedSyllabus: AnnualSyllabus = { ...syllabus, chapters: effectiveChapters };

    const sortedChapters = [...effectiveChapters].sort((a, b) => a.chapterNo - b.chapterNo);
    const curriculumUnits = this.collectSyllabusUnitsBreadthFirst(scopedSyllabus);

    // Load approved question bank pool matching class, subject, and format
    const bankPool = this.getQuestions({
      classGrade,
      examFormat: examType,
      approvalStatus: 'Approved',
    }).filter(
      (q) =>
        q.subject === normalizedSubject ||
        normalizeSubjectAlias(q.subject, classGrade) === normalizedSubject
    );

    const expandedSlots: Array<{
      slotIdx: number;
      questionType: QuestionType;
      marks: number;
    }> = [];
    markDistribution.forEach((distSlot) => {
      for (let i = 0; i < distSlot.questionCount; i++) {
        expandedSlots.push({
          slotIdx: expandedSlots.length,
          questionType: distSlot.questionType,
          marks: distSlot.marksPerQuestion,
        });
      }
    });

    // Reserve preserved questions from legacy/seed papers into matching মানবণ্টন slots
    // while ALWAYS guaranteeing enough open slots for every uncovered curriculum unit (chapter + section + topic).
    const reservedBySlot = new Map<number, QuestionItem>();
    const usedSeedIds = new Set<string>();
    const usedSeedTexts = new Set<string>();
    const unitVisitCounts = new Array<number>(Math.max(1, curriculumUnits.length)).fill(0);

    const findMatchingSlotIndex = (origQ: QuestionItem): number => {
      let matchIdx = expandedSlots.findIndex(
        (sl, sIdx) =>
          !reservedBySlot.has(sIdx) &&
          sl.questionType === origQ.questionType &&
          sl.marks === origQ.marks
      );
      if (matchIdx === -1) {
        matchIdx = expandedSlots.findIndex(
          (sl, sIdx) =>
            !reservedBySlot.has(sIdx) &&
            this.isQuestionTypeCompatible(origQ.questionType, sl.questionType)
        );
      }
      return matchIdx;
    };

    const findExactUnitIdx = (q: QuestionItem): number =>
      curriculumUnits.findIndex(
        (u) =>
          u.chapter.chapterNo === q.chapterNo &&
          (u.lesson.title === (q.sectionTitle || q.lessonTitle)) &&
          u.topic.title === q.topicTitle
      );

    // Pass A: First preserve seed questions that already literally match an unvisited curriculum unit
    const nonExactSeeds: QuestionItem[] = [];
    seedQuestionsToPreserve.forEach((origQ) => {
      const normText = origQ.questionText.trim().toLowerCase();
      if (!normText || usedSeedTexts.has(normText)) return;
      const exactIdx = findExactUnitIdx(origQ);
      if (exactIdx !== -1 && unitVisitCounts[exactIdx] === 0) {
        const matchIdx = findMatchingSlotIndex(origQ);
        if (matchIdx !== -1) {
          const targetSlot = expandedSlots[matchIdx];
          const unit = curriculumUnits[exactIdx];
          reservedBySlot.set(matchIdx, {
            ...origQ,
            examFormat: examType,
            marks: targetSlot.marks,
            chapterNo: unit.chapter.chapterNo,
            chapterTitle: unit.chapter.title,
            lessonNo: origQ.lessonNo || unit.lesson.lessonNo,
            lessonTitle: unit.lesson.title,
            sectionTitle: unit.lesson.title,
            topicTitle: unit.topic.title,
            approvalStatus: 'Approved',
          });
          unitVisitCounts[exactIdx] += 1;
          usedSeedIds.add(origQ.id);
          usedSeedTexts.add(normText);
          return;
        }
      }
      nonExactSeeds.push(origQ);
    });

    // Pass B: Preserve remaining seed questions ONLY while enough open slots remain for every uncovered unit
    nonExactSeeds.forEach((origQ) => {
      const normText = origQ.questionText.trim().toLowerCase();
      if (!normText || usedSeedTexts.has(normText)) return;
      const openSlotsLeft = expandedSlots.length - reservedBySlot.size;
      const uncoveredUnitsLeft = unitVisitCounts.filter((cnt) => cnt === 0).length;
      if (openSlotsLeft <= uncoveredUnitsLeft) return;

      const matchIdx = findMatchingSlotIndex(origQ);
      if (matchIdx !== -1) {
        const targetSlot = expandedSlots[matchIdx];
        const unit = curriculumUnits[matchIdx % Math.max(1, curriculumUnits.length)];
        const matchedChap =
          sortedChapters.find((c) => c.chapterNo === origQ.chapterNo) || unit?.chapter || sortedChapters[0];
        const matchedLesson = matchedChap?.lessons?.[0] || unit?.lesson;
        reservedBySlot.set(matchIdx, {
          ...origQ,
          examFormat: examType,
          marks: targetSlot.marks,
          chapterNo: matchedChap?.chapterNo || origQ.chapterNo || 1,
          chapterTitle: matchedChap?.title || origQ.chapterTitle,
          lessonNo: origQ.lessonNo || matchedLesson?.lessonNo || 1,
          lessonTitle: origQ.lessonTitle || matchedLesson?.title,
          sectionTitle: origQ.sectionTitle || origQ.lessonTitle || matchedLesson?.title || origQ.topicTitle,
          topicTitle: origQ.topicTitle || unit?.topic.title || matchedChap?.title || normalizedSubject,
          approvalStatus: 'Approved',
        });
        usedSeedIds.add(origQ.id);
        usedSeedTexts.add(normText);
      }
    });

    const usedBankIds = new Set<string>(Array.from(usedSeedIds));
    const selectedQuestions: QuestionItem[] = new Array(expandedSlots.length);
    const newBankAdditions: QuestionItem[] = [];

    // Pre-fill preserved questions in their slots
    reservedBySlot.forEach((q, slotIdx) => {
      selectedQuestions[slotIdx] = q;
      usedSeedTexts.add(q.questionText.trim().toLowerCase());
    });

    // Fill all open slots prioritizing 0-visit units so EVERY chapter, section & topic is included
    let fallbackCursor = 0;
    expandedSlots.forEach((slot, sIdx) => {
      if (selectedQuestions[sIdx]) return;

      let chosenUnitIdx = unitVisitCounts.findIndex((cnt) => cnt === 0);
      if (chosenUnitIdx === -1) {
        // Least-visited unit next so coverage stays balanced across the entire syllabus
        let minVisits = Number.MAX_SAFE_INTEGER;
        for (let i = 0; i < curriculumUnits.length; i++) {
          const probeIdx = (fallbackCursor + i) % Math.max(1, curriculumUnits.length);
          if (unitVisitCounts[probeIdx] < minVisits) {
            minVisits = unitVisitCounts[probeIdx];
            chosenUnitIdx = probeIdx;
          }
        }
        fallbackCursor = (chosenUnitIdx + 1) % Math.max(1, curriculumUnits.length);
      }
      unitVisitCounts[chosenUnitIdx] = (unitVisitCounts[chosenUnitIdx] || 0) + 1;

      const unit = curriculumUnits[chosenUnitIdx] || curriculumUnits[0];
      const chap = unit.chapter;
      const lesson = unit.lesson;
      const topic = unit.topic;
      const topicTitle = topic?.title || lesson.title || chap.title;

      // Try finding matching approved unused question from bank for this chapter & type
      const exactMatches = bankPool
        .filter(
          (q) =>
            !usedBankIds.has(q.id) &&
            !usedSeedTexts.has(q.questionText.trim().toLowerCase()) &&
            q.chapterNo === chap.chapterNo &&
            q.questionType === slot.questionType &&
            q.marks === slot.marks
        )
        .sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));

      let picked: QuestionItem | undefined = exactMatches[0];

      if (!picked) {
        const compatibleMatches = bankPool
          .filter(
            (q) =>
              !usedBankIds.has(q.id) &&
              !usedSeedTexts.has(q.questionText.trim().toLowerCase()) &&
              q.chapterNo === chap.chapterNo &&
              this.isQuestionTypeCompatible(q.questionType, slot.questionType) &&
              q.marks === slot.marks
          )
          .sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
        picked = compatibleMatches[0];
      }

      if (picked) {
        usedBankIds.add(picked.id);
        usedSeedTexts.add(picked.questionText.trim().toLowerCase());
        selectedQuestions[sIdx] = {
          ...picked,
          chapterTitle: picked.chapterTitle || chap.title,
          lessonNo: picked.lessonNo || lesson.lessonNo,
          lessonTitle: picked.lessonTitle || lesson.title,
          sectionTitle: picked.sectionTitle || lesson.title,
          topicTitle: picked.topicTitle || topicTitle,
        };
      } else {
        const synthesized = synthesizeChapterQuestion({
          classGrade,
          subject: normalizedSubject,
          chapter: chap,
          lesson,
          topicTitle,
          questionType: slot.questionType,
          examFormat: examType,
          marks: slot.marks,
          slotIndex: sIdx,
          definitions: topic?.definitions,
          formulas: topic?.formulas,
          learningOutcome: topic?.learningOutcomes?.[0],
        });
        selectedQuestions[sIdx] = synthesized;
        usedSeedTexts.add(synthesized.questionText.trim().toLowerCase());
        if (persistNewBankQuestions && newBankAdditions.length < 12) {
          newBankAdditions.push(synthesized);
        }
      }
    });

    const finalQuestions = selectedQuestions.filter(Boolean);
    const actualTotalMarks = finalQuestions.reduce((sum, q) => sum + q.marks, 0);

    const breakdownMap = new Map<number, ChapterMarkBreakdown>();
    sortedChapters.forEach((ch) => {
      breakdownMap.set(ch.chapterNo, {
        chapterNo: ch.chapterNo,
        chapterTitle: ch.title,
        sectionTitles: [],
        questionCount: 0,
        totalMarks: 0,
      });
    });

    finalQuestions.forEach((q) => {
      const existing = breakdownMap.get(q.chapterNo) || {
        chapterNo: q.chapterNo,
        chapterTitle: q.chapterTitle,
        sectionTitles: [],
        questionCount: 0,
        totalMarks: 0,
      };
      existing.questionCount += 1;
      existing.totalMarks += q.marks;
      const sec = q.sectionTitle || q.lessonTitle || q.topicTitle;
      if (sec && !existing.sectionTitles.includes(sec)) {
        existing.sectionTitles.push(sec);
      }
      breakdownMap.set(q.chapterNo, existing);
    });

    const chapterBreakdown = Array.from(breakdownMap.values()).filter((b) => b.questionCount > 0);
    const chapterCoverage = chapterBreakdown.map(
      (b) => `অধ্যায় ${toBnNumber(b.chapterNo)}: ${b.chapterTitle.replace(/^.*?—\s*/, '')}`
    );
    const sectionCoverage = Array.from(new Set(chapterBreakdown.flatMap((b) => b.sectionTitles)));
    const allTopicTitles = Array.from(
      new Set([
        ...finalQuestions.map((q) => q.topicTitle).filter(Boolean),
        ...curriculumUnits.map((u) => u.topic.title).filter(Boolean),
      ])
    );

    if (persistNewBankQuestions && newBankAdditions.length > 0) {
      const currentBank = load<QuestionItem[]>('question_bank', SEED_QUESTIONS);
      if (currentBank.length < 100) {
        const mergedBank = [...newBankAdditions.slice(0, 6), ...currentBank].slice(0, 100);
        save('question_bank', mergedBank);
      }
    }

    const sets = buildPaperSetsFromQuestions(finalQuestions);

    return {
      selectedQuestions: finalQuestions,
      sets,
      actualTotalMarks,
      chapterBreakdown,
      chapterCoverage,
      sectionCoverage,
      chapterIds: chapterBreakdown.map((b) => String(b.chapterNo)),
      topicIds: allTopicTitles,
    };
  }

  /**
   * 50-Mark Syllabus & Mark Distribution (মানবণ্টন) Question Paper Engine:
   * Reads every chapter, section & topic (অধ্যায়, পরিচ্ছেদ ও বিষয়) from the subject syllabus,
   * distributes marks per মানবণ্টন across all syllabus units to reach exact totalMarks (default 50),
   * creates Sets A, B, C, D with answer keys, and auto-publishes when configured.
   */
  public generateQuestionPaper(
    params: {
      classGrade: ClassGrade;
      subject: string;
      academicYear?: string;
      examCategory?: ExamCategory;
      category?: ExamCategory;
      examType?: 'Online' | 'Offline';
      durationMinutes?: number;
      totalMarks?: number;
      passMarks?: number;
      generationMode?: 'Fully Automatic' | 'Draft Generation' | 'Manual Generation';
      publishMode?: 'MODE A – FULL AUTO' | 'MODE B – TEACHER APPROVAL' | 'MODE C – MANUAL PUBLISH';
      autoPublish?: boolean;
      enforceAllChapters?: boolean;
      markDistribution?: MarkDistributionSlot[];
      silentNotifications?: boolean;
      title?: string;
      generatedBy?: string;
      syllabusId?: string;
      selectedChapterIds?: string[];
      schoolName?: string;
      cornerTag?: 'general' | 'zila-vm';
      sessionSlot?: ZilaVmSessionSlot;
      persistNewBankQuestions?: boolean;
    },
    actor?: UserProfile
  ): QuestionPaper {
    const year = params.academicYear || '2026';
    const isZilaVm =
      params.cornerTag === 'zila-vm' ||
      (!!params.schoolName && ZILA_VM_SCHOOL_NAMES.includes(params.schoolName as ZilaVmSchoolName));
    const normalizedSubject = isZilaVm
      ? (params.subject || '').trim()
      : normalizeSubjectAlias(params.subject, params.classGrade);
    const category = params.examCategory || params.category || 'সাপ্তাহিক টেস্ট';
    const examType = params.examType || 'Online';
    const targetMarks = Math.max(5, Math.round(params.totalMarks ?? 50));
    const duration = params.durationMinutes || (examType === 'Online' ? 45 : 60);
    const genMode = params.generationMode || 'Fully Automatic';
    const pubMode = params.publishMode || 'MODE A – FULL AUTO';
    const shouldAutoPublish =
      params.autoPublish === true ||
      (params.autoPublish !== false && genMode !== 'Draft Generation' && pubMode === 'MODE A – FULL AUTO');

    // 1. Resolve exact requested syllabus (manual/custom/school/year) or fallback to default for class & subject
    const syllabus =
      (params.syllabusId ? this.getSyllabusById(params.syllabusId) : undefined) ||
      this.getOrEnsureSyllabus(params.classGrade, normalizedSubject, params.schoolName, params.academicYear);

    // 2. Resolve 50-Mark (or custom target) মানবণ্টন Blueprint
    const rawSlots =
      params.markDistribution ||
      (isZilaVm
        ? examType === 'Online'
          ? syllabus.onlineMarkDistribution
          : syllabus.offlineMarkDistribution
        : undefined) ||
      this.getMarkDistributionForSubject(
        params.classGrade,
        normalizedSubject,
        examType,
        targetMarks,
        params.schoolName
      );
    const markDistribution = normalizeMarkDistribution(
      rawSlots,
      targetMarks,
      examType,
      normalizedSubject,
      params.classGrade
    );

    // 3. Assemble complete paper covering selected chapters (or full syllabus when none filtered)
    const assembled = this.assemble50MarkSyllabusPaperContent({
      classGrade: params.classGrade,
      normalizedSubject: syllabus.subject || normalizedSubject,
      examType,
      syllabus,
      markDistribution,
      persistNewBankQuestions: params.persistNewBankQuestions ?? !isZilaVm,
      selectedChapterIds: params.selectedChapterIds,
    });

    // Update syllabus progress metrics (skip redundant writes inside batch Zila-VM runs if unchanged)
    syllabus.chapters = syllabus.chapters.map((ch) => {
      const hit = assembled.chapterBreakdown.find((b) => b.chapterNo === ch.chapterNo);
      if (!hit) return ch;
      return {
        ...ch,
        testedCount: (ch.testedCount || 0) + 1,
        lastTestedDate: getLocalDateString(),
      };
    });
    const computedSyl = this.recomputeSyllabusMetrics(syllabus);
    if (isZilaVm) {
      this.saveZilaVmSyllabus(computedSyl);
    } else {
      this.saveSyllabus(computedSyl);
    }

    const now = new Date();
    const dateStr = getLocalDateString(now);
    const randSuffix = Math.random().toString(36).substring(2, 5).toUpperCase();
    const paperCode = `${isZilaVm ? 'ZVM' : 'QP'}-${year}-${params.classGrade.replace(/\s+/g, '').slice(0, 3).toUpperCase()}-${examType === 'Online' ? 'ON' : 'OF'}-${Date.now().toString().slice(-3)}${randSuffix}`;

    const slotLabel =
      params.sessionSlot === 'morning_06'
        ? 'সকাল ৬:০০ সেশন'
        : params.sessionSlot === 'evening_18'
        ? 'সন্ধ্যা ৬:০০ সেশন'
        : '';

    const newPaper: QuestionPaper = {
      id: `${isZilaVm ? 'zvm' : 'qp'}-${examType.toLowerCase()}-${Date.now()}-${randSuffix}`,
      paperCode,
      uniqueExamCode: paperCode,
      academicYear: year,
      syllabusVersionId: computedSyl.id,
      classGrade: params.classGrade,
      subject: computedSyl.subject || normalizedSubject,
      schoolName: params.schoolName || (isZilaVm ? computedSyl.schoolName : undefined),
      cornerTag: isZilaVm ? 'zila-vm' : 'general',
      sessionSlot: params.sessionSlot,
      title:
        params.title ||
        (isZilaVm
          ? `${params.schoolName || computedSyl.schoolName} · ${params.classGrade}: ${computedSyl.subject} (${examType === 'Online' ? 'অনলাইন' : 'অফলাইন'}${slotLabel ? ` · ${slotLabel}` : ''} · পূর্ণমান ${toBnNumber(assembled.actualTotalMarks)})`
          : `${params.classGrade}: ${computedSyl.subject} — ${category} (${examType === 'Online' ? 'অনলাইন' : 'অফলাইন'} · পূর্ণমান ${toBnNumber(assembled.actualTotalMarks)})`),
      instruction:
        examType === 'Online'
          ? `সিলেবাসের ${toBnNumber(assembled.chapterBreakdown.length)}টি অধ্যায়, ${toBnNumber(assembled.sectionCoverage.length)}টি পরিচ্ছেদ ও মানবণ্টন অনুযায়ী মোট ${toBnNumber(assembled.actualTotalMarks)} নম্বরের স্বয়ংক্রিয় অনলাইন পরীক্ষা। সময় শেষ হওয়ার আগেই সাবমিট করুন।`
          : `সিলেবাসের ${toBnNumber(assembled.chapterBreakdown.length)}টি অধ্যায়, ${toBnNumber(assembled.sectionCoverage.length)}টি পরিচ্ছেদ ও মানবণ্টন অনুযায়ী মোট ${toBnNumber(assembled.actualTotalMarks)} নম্বরের অফলাইন প্রশ্নপত্র। সমাধানকৃত উত্তরপত্র পরদিন সংশ্লিষ্ট শিক্ষকের নিকট জমা দিতে হবে।`,
      chapterCoverage: assembled.chapterCoverage,
      sectionCoverage: assembled.sectionCoverage,
      markDistribution,
      chapterBreakdown: assembled.chapterBreakdown,
      examType,
      examCategory: category,
      durationMinutes: duration,
      totalMarks: assembled.actualTotalMarks,
      passMarks: Math.max(1, Math.round(assembled.actualTotalMarks * 0.33)),
      status: shouldAutoPublish ? 'Published' : genMode === 'Draft Generation' ? 'Draft' : 'Ready to Publish',
      approvalStatus: 'Approved',
      approvedBy: shouldAutoPublish
        ? isZilaVm
          ? 'জিলা-ভিএম স্বয়ংক্রিয় প্রশ্ন ও পাবলিশ ইঞ্জিন'
          : 'অটোমেটেড মানবণ্টন ও পাবলিশ ইঞ্জিন'
        : undefined,
      approvedAt: shouldAutoPublish ? dateStr : undefined,
      generationMode: genMode,
      publishMode: pubMode,
      generatedDate: dateStr,
      publishDate: dateStr,
      targetDate: dateStr,
      examStartDate: dateStr,
      examEndDate: dateStr,
      chapterIds: assembled.chapterIds,
      selectedChapterIds:
        params.selectedChapterIds && params.selectedChapterIds.length > 0
          ? params.selectedChapterIds
          : undefined,
      topicIds: assembled.topicIds,
      sets: assembled.sets,
      retakeAllowed: true,
      maxRetakeAttempts: 5,
    };

    if (isZilaVm) {
      const zvmPapers = this.getZilaVmPapers();
      // Keep max 1 latest auto paper per school+class+subject+examType+sessionSlot so storage stays tiny
      const deduped = zvmPapers.filter(
        (existing) =>
          !(
            existing.generationMode !== 'Manual Generation' &&
            existing.schoolName === newPaper.schoolName &&
            existing.classGrade === newPaper.classGrade &&
            existing.subject === newPaper.subject &&
            existing.examType === newPaper.examType &&
            existing.sessionSlot === newPaper.sessionSlot
          )
      );
      deduped.unshift(newPaper);
      save('zila_vm_papers', deduped);

      if (shouldAutoPublish) {
        queueOrUpsertPublishedExam({
          id: newPaper.id,
          title: newPaper.title,
          category: newPaper.examCategory,
          classGrade: newPaper.classGrade,
          subject: newPaper.subject,
          academicYear: newPaper.academicYear,
          examStartDate: newPaper.examStartDate,
          examEndDate: newPaper.examEndDate,
          publishDate: newPaper.publishDate,
          totalMarks: newPaper.totalMarks,
        });
      }
      if (actor) {
        db.logAudit(
          actor,
          'ZILA_VM_PAPER_GENERATED',
          'Zila-VM Corner',
          `${newPaper.title} তৈরি ও ${shouldAutoPublish ? 'পাবলিশ' : 'সংরক্ষণ'} হয়েছে`
        );
      }
      this.notify();
      return newPaper;
    }

    const papers = this.loadRawQuestionPapers();
    papers.unshift(newPaper);
    save('question_papers', papers);

    if (actor) {
      db.logAudit(
        actor,
        'QUESTION_PAPER_GENERATED',
        'Question Generator Engine',
        `${newPaper.title} (${newPaper.paperCode}) তৈরি হয়েছে। অধ্যায় কভারেজ: ${assembled.chapterBreakdown.length}টি, পূর্ণমান: ${newPaper.totalMarks}`
      );
    }

    if (shouldAutoPublish) {
      this.publishQuestionPaper(newPaper.id, actor, { silentSms: params.silentNotifications });
    } else {
      this.notify();
    }

    return this.getQuestionPaperById(newPaper.id) || newPaper;
  }

  /**
   * Upgrades ALL previously created, seeded, and legacy question papers to full 50-mark papers
   * covering 100% of active syllabus chapters, sections & topics per মানবণ্টন, and auto-publishes them.
   */
  public upgradeAllExistingPapersTo50Marks(
    actor?: UserProfile,
    opts?: {
      classGrade?: ClassGrade;
      subject?: string;
      forceResyncAuto?: boolean;
      silentSms?: boolean;
      preserveScheduledReadyStatus?: boolean;
      onlyDemo?: boolean;
    }
  ): { upgradedCount: number; publishedCount: number; totalChecked: number } {
    const papers = this.loadRawQuestionPapers();
    const todayStr = getLocalDateString();
    let upgradedCount = 0;
    let publishedCount = 0;
    let totalChecked = 0;

    const updatedList = papers.map((paper) => {
      if (
        paper.id.startsWith('qp-2026-c6-ann-') ||
        paper.id.startsWith('qp-2026-c3-ban-') ||
        paper.id.startsWith('qs-sync-') ||
        paper.paperCode?.startsWith('QS-') ||
        paper.id === CLASS3_ENGLISH_70_META.id ||
        paper.id === CLASS3_ENGLISH_ONLINE_70_META.id ||
        ANNUAL_MODEL_TESTS_2026_IDS.has(paper.id) ||
        paper.isExactCustomUpload ||
        Boolean(paper.verbatimRawText) ||
        (paper.selectedChapterIds && paper.selectedChapterIds.length > 0)
      ) {
        return paper;
      }
      const normSubj = normalizeSubjectAlias(paper.subject, paper.classGrade);
      if (opts?.onlyDemo && !paper.isDemo) return paper;
      if (opts?.classGrade && paper.classGrade !== opts.classGrade) return paper;
      if (opts?.subject && normSubj !== normalizeSubjectAlias(opts.subject, paper.classGrade)) return paper;

      totalChecked++;
      const syllabus = this.getOrEnsureSyllabus(paper.classGrade, normSubj);
      const sch = this.getScheduleConfig(paper.classGrade, normSubj);
      const targetMarks = Math.max(5, Math.round(sch.targetTotalMarks || 50));
      const markDistribution = this.getMarkDistributionForSubject(
        paper.classGrade,
        normSubj,
        paper.examType,
        targetMarks
      );

      const totalSyllabusSections = syllabus.chapters.reduce(
        (s, ch) => s + Math.max(1, ch.lessons?.length || 1),
        0
      );
      const distSum = (paper.markDistribution || []).reduce(
        (s, d) => s + d.questionCount * d.marksPerQuestion,
        0
      );

      const isIncompleteMarks = paper.totalMarks !== targetMarks || distSum !== targetMarks;
      const isIncompleteChapters =
        !paper.chapterBreakdown || paper.chapterBreakdown.length < syllabus.chapters.length;
      const isIncompleteSections =
        !paper.sectionCoverage || paper.sectionCoverage.length < totalSyllabusSections;
      const isMissingTopics = !paper.topicIds || paper.topicIds.length === 0;
      const shouldKeepWaitingPublish =
        !paper.isDemo && paper.status === 'Ready to Publish' && !!opts?.preserveScheduledReadyStatus;
      const isUnpublished = paper.status !== 'Published' && !shouldKeepWaitingPublish;
      const shouldRebuildQuestions =
        isIncompleteMarks ||
        isIncompleteChapters ||
        isIncompleteSections ||
        isMissingTopics ||
        (!!opts?.forceResyncAuto && paper.generationMode !== 'Manual Generation');

      if (!shouldRebuildQuestions && !isUnpublished) {
        return paper;
      }

      if (!shouldRebuildQuestions && isUnpublished) {
        publishedCount++;
        const publishedOnly: QuestionPaper = {
          ...paper,
          status: 'Published',
          approvalStatus: 'Approved',
          approvedBy: paper.approvedBy || 'অটোমেটেড মানবণ্টন ও পাবলিশ ইঞ্জিন',
          approvedAt: paper.approvedAt || todayStr,
          publishDate: paper.publishDate || todayStr,
        };
        db.upsertPublishedExamForPaper({
          id: publishedOnly.id,
          title: publishedOnly.title,
          category: publishedOnly.examCategory,
          classGrade: publishedOnly.classGrade,
          subject: publishedOnly.subject,
          academicYear: publishedOnly.academicYear,
          examStartDate: publishedOnly.examStartDate,
          examEndDate: publishedOnly.examEndDate,
          publishDate: publishedOnly.publishDate,
          totalMarks: publishedOnly.totalMarks,
        });
        return publishedOnly;
      }

      // Preserve existing valid questions while completing to full 50 marks & 100% syllabus coverage
      const existingQuestions = paper.sets?.['A']?.questions || [];
      const assembled = this.assemble50MarkSyllabusPaperContent({
        classGrade: paper.classGrade,
        normalizedSubject: normSubj,
        examType: paper.examType,
        syllabus,
        markDistribution,
        seedQuestionsToPreserve: existingQuestions,
        persistNewBankQuestions: false,
      });

      const marksBn = toBnNumber(assembled.actualTotalMarks);
      const cleanTitleBase = paper.title.replace(/\s*[·(]?\s*পূর্ণমান\s*[০-৯0-9]+\s*\)?/g, '').trim();
      const nextTitle = cleanTitleBase.includes('পূর্ণমান')
        ? cleanTitleBase
        : `${cleanTitleBase} · পূর্ণমান ${marksBn}`;

      const nextDuration =
        paper.examType === 'Online'
          ? Math.max(45, paper.durationMinutes || 45)
          : Math.max(60, paper.durationMinutes || 60);

      const nextStatus: QuestionPaper['status'] = shouldKeepWaitingPublish ? 'Ready to Publish' : 'Published';
      upgradedCount++;
      if (paper.status !== 'Published' && nextStatus === 'Published') publishedCount++;

      const upgradedPaper: QuestionPaper = {
        ...paper,
        subject: normSubj,
        syllabusVersionId: syllabus.id,
        title: nextTitle,
        instruction:
          paper.examType === 'Online'
            ? `সিলেবাসের ${toBnNumber(assembled.chapterBreakdown.length)}টি অধ্যায়, ${toBnNumber(assembled.sectionCoverage.length)}টি পরিচ্ছেদ ও মানবণ্টন অনুযায়ী মোট ${marksBn} নম্বরের পূর্ণাঙ্গ অনলাইন পরীক্ষা। সময় শেষ হওয়ার আগেই সাবমিট করুন।`
            : `সিলেবাসের ${toBnNumber(assembled.chapterBreakdown.length)}টি অধ্যায়, ${toBnNumber(assembled.sectionCoverage.length)}টি পরিচ্ছেদ ও মানবণ্টন অনুযায়ী মোট ${marksBn} নম্বরের পূর্ণাঙ্গ অফলাইন প্রশ্নপত্র। সমাধানকৃত উত্তরপত্র পরদিন সংশ্লিষ্ট শিক্ষকের নিকট জমা দিতে হবে।`,
        chapterCoverage: assembled.chapterCoverage,
        sectionCoverage: assembled.sectionCoverage,
        markDistribution,
        chapterBreakdown: assembled.chapterBreakdown,
        durationMinutes: nextDuration,
        totalMarks: assembled.actualTotalMarks,
        passMarks: Math.max(1, Math.round(assembled.actualTotalMarks * 0.33)),
        status: nextStatus,
        approvalStatus: 'Approved',
        approvedBy: paper.approvedBy || 'অটোমেটেড মানবণ্টন ও পাবলিশ ইঞ্জিন',
        approvedAt: paper.approvedAt || todayStr,
        publishDate: paper.publishDate || todayStr,
        examStartDate: paper.examStartDate || paper.publishDate || todayStr,
        examEndDate: paper.examEndDate || paper.publishDate || todayStr,
        chapterIds: assembled.chapterIds,
        topicIds: assembled.topicIds,
        sets: assembled.sets,
      };

      if (nextStatus === 'Published') {
        queueOrUpsertPublishedExam({
          id: upgradedPaper.id,
          title: upgradedPaper.title,
          category: upgradedPaper.examCategory,
          classGrade: upgradedPaper.classGrade,
          subject: upgradedPaper.subject,
          academicYear: upgradedPaper.academicYear,
          examStartDate: upgradedPaper.examStartDate,
          examEndDate: upgradedPaper.examEndDate,
          publishDate: upgradedPaper.publishDate,
          totalMarks: upgradedPaper.totalMarks,
        });
      }

      return upgradedPaper;
    });

    if (upgradedCount > 0 || publishedCount > 0) {
      save('question_papers', updatedList);
      try {
        localStorage.setItem('JOG_BIYOG_PAPERS_UPGRADED_50M_ALL_CHAP_V2', '1');
      } catch {
        // ignore storage errors
      }
      if (actor) {
        db.logAudit(
          actor,
          'PAPERS_UPGRADED_50_MARKS',
          'Question Generator Engine',
          `পূর্বের ${upgradedCount}টি প্রশ্নপত্র সিলেবাস ও মানবণ্টন অনুযায়ী ৫০ নম্বরে আপগ্রেড এবং ${publishedCount}টি পাবলিশ সম্পন্ন হয়েছে।`
        );
      }
      this.notify();
    }

    return { upgradedCount, publishedCount, totalChecked };
  }

  public publishQuestionPaper(
    paperId: string,
    actor?: UserProfile,
    opts?: { silentSms?: boolean }
  ): boolean {
    const papers = this.getQuestionPapers();
    let target = papers.find((p) => p.id === paperId);
    let isZilaStore = false;
    let zilaPapers: QuestionPaper[] = [];
    if (!target) {
      zilaPapers = this.getZilaVmPapers();
      target = zilaPapers.find((p) => p.id === paperId);
      if (!target) return false;
      isZilaStore = true;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    target.status = 'Published';
    target.approvalStatus = 'Approved';
    target.publishDate = target.publishDate || todayStr;
    if (isZilaStore) {
      save('zila_vm_papers', zilaPapers);
    } else {
      save('question_papers', papers);
    }

    // Sync published exam into primary db cleanly without duplicates
    queueOrUpsertPublishedExam({
      id: target.id,
      title: target.title,
      category: target.examCategory,
      classGrade: target.classGrade,
      subject: target.subject,
      academicYear: target.academicYear,
      examStartDate: target.examStartDate,
      examEndDate: target.examEndDate,
      publishDate: target.publishDate,
      totalMarks: target.totalMarks,
    });

    if (!opts?.silentSms) {
      // Notify registered students of this class via SMS and Internal Message
      const targetStudents = db.getStudents({ classGrade: target.classGrade });
      targetStudents.forEach((st) => {
        if (st.guardianPhone) {
          db.sendSms(
            st.guardianPhone,
            st.guardianName,
            `দৃষ্টি আকর্ষণ: ${st.bnName}-এর ${target.title} (${target.examType}) প্রকাশিত হয়েছে। পূর্ণমান ${target.totalMarks}। যোগ বিয়োগ।`,
            'পরীক্ষা প্রকাশ বিজ্ঞপ্তি'
          );
        }
        db.sendMessage({
          senderId: actor?.id || 'system-auto-publish',
          senderName: actor?.name || 'অটো পরীক্ষা ও পাবলিশ সিস্টেম',
          senderRole: 'master_super_admin',
          recipientId: st.id,
          recipientName: st.bnName,
          recipientRole: 'student',
          conversationId: `exam-pub-${paperId}-${st.id}`,
          subject: `[অটো প্রকাশিত প্রশ্ন] ${target.title}`,
          body: `প্রিয় ${st.bnName}, তোমার ${target.subject} বিষয়ের ${target.examType === 'Online' ? 'অনলাইন' : 'অফলাইন'} প্রশ্নপত্র সিলেবাসের প্রতিটি অধ্যায় ও মানবণ্টন অনুযায়ী (পূর্ণমান: ${target.totalMarks}) প্রকাশিত হয়েছে। সময়: ${target.durationMinutes} মিনিট।`,
          priority: 'High',
        });
      });
    }

    if (actor) {
      db.logAudit(
        actor,
        'QUESTION_PAPER_PUBLISHED',
        'Scheduler & Publish Engine',
        `${target.title} (পূর্ণমান ${target.totalMarks}) অটো পাবলিশ সম্পন্ন হয়েছে`
      );
    }

    this.notify();
    return true;
  }

  // --- 5. ONLINE EXAMINATION ATTEMPT ENGINE & RETAKES ---

  public getAttempts(studentId?: string, examId?: string): StudentExamAttempt[] {
    let list = load<StudentExamAttempt[]>('exam_attempts', []);
    if (studentId) list = list.filter((a) => a.studentId === studentId);
    if (examId) list = list.filter((a) => a.examId === examId);
    return list;
  }

  public getStudentAttempts(studentId?: string): StudentExamAttempt[] {
    return this.getAttempts(studentId);
  }

  public getAttemptById(attemptId: string): StudentExamAttempt | undefined {
    const all = this.getAttempts();
    return all.find((a) => a.id === attemptId || a.attemptId === attemptId);
  }

  /**
   * Returns a deterministic permutation of questions and MCQ options per attemptId
   * so every retake gets a fresh question/option order while keeping grading consistent by q.id.
   */
  public getAttemptQuestions(paper: QuestionPaper, attempt: StudentExamAttempt): QuestionItem[] {
    const setObj = paper.sets[attempt.assignedSetId] || paper.sets['A'];
    if (!setObj) return [];

    // Simple seeded hash for deterministic fresh permutation per attemptNumber
    let seed = attempt.attemptNumber * 31 + attempt.attemptId.length * 17;
    const nextRand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    const cloned = setObj.questions.map((q) => {
      if (q.questionType === 'mcq' && q.options && q.options.length > 1) {
        const opts = [...q.options];
        for (let i = opts.length - 1; i > 0; i--) {
          const j = Math.floor(nextRand() * (i + 1));
          [opts[i], opts[j]] = [opts[j], opts[i]];
        }
        return { ...q, options: opts };
      }
      return { ...q };
    });

    // Keep sectioned model test papers cleanly ordered by section; shuffle MCQ options on retakes
    const hasSections = cloned.some((q) => Boolean(q.sectionTitle));
    if (hasSections) {
      if (attempt.attemptNumber > 1) {
        return reorderWithinSections(cloned, 'sort', attempt.assignedSetId);
      }
      return cloned;
    }

    for (let i = cloned.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      [cloned[i], cloned[j]] = [cloned[j], cloned[i]];
    }
    return cloned;
  }

  public startExamAttempt(
    paper: QuestionPaper,
    student: { studentId: string; bnName: string; rollNo: number; classGrade: ClassGrade }
  ): StudentExamAttempt {
    const existingAttempts = this.getAttempts(student.studentId, paper.id);
    const attemptNum = existingAttempts.length + 1;

    // Pick Set: Rotate through A, B, C, D on retakes
    const setList: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
    const chosenSetId = setList[(attemptNum - 1) % setList.length];

    const now = new Date();
    const expiresAt = new Date(now.getTime() + paper.durationMinutes * 60 * 1000).toISOString();

    const newAttempt: StudentExamAttempt = {
      id: 'att-' + Date.now() + Math.random().toString(36).substring(2, 6),
      attemptId: `ATT-${paper.academicYear}-${student.rollNo}-${attemptNum}-${Date.now().toString().slice(-4)}`,
      examId: paper.id,
      examTitle: paper.title,
      questionPaperId: paper.id,
      studentId: student.studentId,
      studentName: student.bnName,
      rollNo: student.rollNo,
      classGrade: student.classGrade,
      subject: paper.subject,
      assignedSetId: chosenSetId,
      assignedSet: chosenSetId,
      attemptNumber: attemptNum,
      startedAt: now.toISOString(),
      expiresAt,
      remainingSeconds: paper.durationMinutes * 60,
      status: 'In Progress',
      answers: {},
      autoEvaluatedScore: 0,
      manualEvaluatedScore: 0,
      totalObtainedMarks: 0,
      obtainedMarks: 0,
      fullMarks: paper.totalMarks,
      totalMarks: paper.totalMarks,
      percentage: 0,
      grade: 'F',
      gradePoint: 0.0,
      isPassed: false,
      correctAnswersCount: 0,
      wrongAnswersCount: 0,
      unattemptedCount: paper.sets[chosenSetId]?.questions.length || 0,
    };

    const all = this.getAttempts();
    all.push(newAttempt);
    save('exam_attempts', all);
    this.notify();
    return newAttempt;
  }

  public saveAnswer(attemptId: string, questionId: string, answer: string): void {
    const all = this.getAttempts();
    const attempt = all.find((a) => a.id === attemptId);
    if (!attempt || attempt.status === 'Submitted' || attempt.status === 'Graded') return;

    attempt.answers[questionId] = answer;
    save('exam_attempts', all);
    this.notify();
  }

  public submitExamAttempt(attemptId: string, actor?: UserProfile): StudentExamAttempt | null {
    const all = this.getAttempts();
    const attempt = all.find((a) => a.id === attemptId);
    if (!attempt) return null;

    const paper = this.getQuestionPaperById(attempt.questionPaperId);
    if (!paper) return null;

    const setObj = paper.sets[attempt.assignedSetId] || paper.sets['A'];
    let correctCount = 0;
    let wrongCount = 0;
    let unattempted = 0;
    let obtainedScore = 0;

    setObj.questions.forEach((q) => {
      const rawAns = attempt.answers[q.id] || '';
      if (!rawAns.trim()) {
        unattempted++;
      } else {
        const res = evaluateStudentAnswer(q, rawAns);
        if (res.isCorrect) {
          correctCount++;
          obtainedScore += res.awardedMarks;
        } else {
          wrongCount++;
          obtainedScore += res.awardedMarks;
        }
      }
    });

    const pct = attempt.fullMarks > 0 ? Math.round((obtainedScore / attempt.fullMarks) * 100) : 0;
    let grade = 'F';
    let gpa = 0.0;
    if (pct >= 80) { grade = 'A+'; gpa = 5.0; }
    else if (pct >= 70) { grade = 'A'; gpa = 4.0; }
    else if (pct >= 60) { grade = 'A-'; gpa = 3.5; }
    else if (pct >= 50) { grade = 'B'; gpa = 3.0; }
    else if (pct >= 40) { grade = 'C'; gpa = 2.0; }
    else if (pct >= 33) { grade = 'D'; gpa = 1.0; }

    attempt.status = 'Graded';
    attempt.submittedAt = new Date().toISOString();
    attempt.autoEvaluatedScore = obtainedScore;
    attempt.totalObtainedMarks = obtainedScore;
    attempt.obtainedMarks = obtainedScore;
    attempt.percentage = pct;
    attempt.grade = grade;
    attempt.gradePoint = gpa;
    attempt.isPassed = pct >= 33;
    attempt.correctAnswersCount = correctCount;
    attempt.wrongAnswersCount = wrongCount;
    attempt.unattemptedCount = unattempted;
    attempt.meritPosition = 1;

    save('exam_attempts', all);

    // Ensure published Examination record exists so ResultsPage & AdminDashboard Merit List show online results immediately
    db.upsertPublishedExamForPaper({
      id: paper.id,
      title: paper.title,
      category: paper.examCategory,
      classGrade: paper.classGrade,
      subject: paper.subject,
      academicYear: paper.academicYear,
      examStartDate: paper.examStartDate,
      examEndDate: paper.examEndDate,
      publishDate: paper.publishDate,
      totalMarks: paper.totalMarks,
    });

    // Save into ExamMarks for centralized merit sheet using system auto-eval privilege
    db.saveExamMarks(
      [
        {
          examId: paper.id,
          studentId: attempt.studentId,
          studentName: attempt.studentName,
          rollNo: attempt.rollNo,
          classGrade: attempt.classGrade,
          subject: attempt.subject,
          examDate: paper.publishDate,
          fullMarks: attempt.fullMarks,
          obtainedMarks: obtainedScore,
        },
      ],
      {
        id: 'system-auto-eval',
        name: 'Smart Evaluation Engine',
        email: 'system@jogbiog.com',
        phone: '',
        role: 'master_super_admin',
        createdAt: '',
        isActive: true,
      }
    );

    // Send Inbox notification with instant score & grade
    db.sendMessage({
      senderId: 'system-auto-eval',
      senderName: 'স্মার্ট পরীক্ষা মূল্যায়ন',
      senderRole: 'master_super_admin',
      recipientId: actor?.id || attempt.studentId,
      recipientName: attempt.studentName,
      recipientRole: 'student',
      conversationId: `online-result-${attempt.id}`,
      subject: `[অনলাইন পরীক্ষার ফলাফল] ${paper.title}`,
      body: `অভিনন্দন ${attempt.studentName}! তোমার ${paper.subject} (${paper.title}) পরীক্ষার ফলাফল প্রকাশিত হয়েছে। প্রাপ্ত নম্বর: ${obtainedScore}/${attempt.fullMarks} (${pct}%), গ্রেড: ${grade} (GPA ${gpa})।`,
      priority: 'High',
    });

    this.notify();
    return attempt;
  }

  // --- 6. BACKGROUND SCHEDULER CYCLE RUNNER (50-MARK AUTO-GEN + AUTO-PUBLISH) ---

  public runSchedulerCycle(
    force = false,
    actor?: UserProfile
  ): { jobsExecuted: number; papersPublished: number; generatedPapers: QuestionPaper[]; errors: string[] } {
    const nowDate = new Date();
    const today = getLocalDateString(nowDate);
    const nowHHmm = getLocalHHmm(nowDate);
    const schedules = this.getScheduleConfigs();
    let jobsExecuted = 0;
    let papersPublished = 0;
    const generatedPapers: QuestionPaper[] = [];
    const errors: string[] = [];

    // Batch all storage & db.examinations writes during the scheduler cycle so startup stays fast (<400ms)
    const isOutermostBatch = STORAGE_BATCH_DEPTH === 0;
    STORAGE_BATCH_DEPTH++;
    if (isOutermostBatch) {
      DEFERRED_EXAM_UPSERTS = new Map();
    }

    try {
      // 1. Upgrade & auto-publish ALL previously generated, seeded, and demo papers (< 50 marks or partial syllabus)
      const upgradeSummary = this.upgradeAllExistingPapersTo50Marks(actor, {
        forceResyncAuto: force,
        silentSms: !force,
        preserveScheduledReadyStatus: !force,
      });
      papersPublished += upgradeSummary.publishedCount;

      // 2. Auto-publish any scheduled 'Ready to Publish' papers whose scheduled publishTime has arrived
      let existingPapers = this.getQuestionPapers();
      const scheduleMap = new Map<string, ClassSubjectScheduleConfig>();
      schedules.forEach((s) => {
        scheduleMap.set(`${s.classGrade}__${normalizeSubjectAlias(s.subject, s.classGrade)}`, s);
      });

      existingPapers.forEach((p) => {
        if (p.status === 'Ready to Publish') {
          const key = `${p.classGrade}__${normalizeSubjectAlias(p.subject, p.classGrade)}`;
          const sch = scheduleMap.get(key);
          const pubTime = normalizeHHmm(sch?.publishTime, '08:00');
          const targetDay = p.publishDate || p.targetDate || today;
          const canPublishNow =
            force ||
            (sch?.autoPublishEnabled !== false &&
              (targetDay < today || (targetDay === today && nowHHmm >= pubTime)));
          if (canPublishNow) {
            if (this.publishQuestionPaper(p.id, actor, { silentSms: !force })) {
              papersPublished++;
            }
          }
        }
      });

      existingPapers = this.getQuestionPapers();
      let schedulesDirty = false;
      const generatedKeysForDemoRefresh = new Set<string>();

      // 3. Evaluate EVERY schedule by its daily/interval date AND configured generationTime / publishTime
      schedules.forEach((sch) => {
        if (!sch.autoGenerateEnabled || sch.isPaused) return;

        const intervalDays = Math.max(1, Number(sch.generationIntervalDays || 1));
        const genTime = normalizeHHmm(sch.generationTime, '08:00');
        const pubTime = normalizeHHmm(sch.publishTime, genTime);
        const lastDateMatch = (sch.lastGeneratedAt || '').match(/(\d{4}-\d{2}-\d{2})/);
        const lastIsoDate = lastDateMatch ? lastDateMatch[1] : null;

        let daysSinceLast = 999;
        if (lastIsoDate) {
          const diffMs = new Date(today).getTime() - new Date(lastIsoDate).getTime();
          daysSinceLast = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        }

        const normSubj = normalizeSubjectAlias(sch.subject, sch.classGrade);
        const hasPublished50Online = existingPapers.some(
          (p) =>
            !p.isDemo &&
            p.classGrade === sch.classGrade &&
            normalizeSubjectAlias(p.subject, sch.classGrade) === normSubj &&
            p.examType === 'Online' &&
            p.totalMarks === (sch.targetTotalMarks || 50) &&
            p.status === 'Published'
        );
        const hasPublished50Offline = existingPapers.some(
          (p) =>
            !p.isDemo &&
            p.classGrade === sch.classGrade &&
            normalizeSubjectAlias(p.subject, sch.classGrade) === normSubj &&
            p.examType === 'Offline' &&
            p.totalMarks === (sch.targetTotalMarks || 50) &&
            p.status === 'Published'
        );

        const formatMode = sch.examFormatMode || 'Both';
        const needsInitialCatchup =
          (formatMode !== 'Offline' && !hasPublished50Online) ||
          (formatMode !== 'Online' && !hasPublished50Offline);

        const scheduledTimeReachedToday =
          daysSinceLast > intervalDays ||
          (daysSinceLast >= intervalDays && nowHHmm >= genTime);

        const isDue = force || needsInitialCatchup || scheduledTimeReachedToday;
        if (!isDue) return;

        const formatsToGenerate: ('Online' | 'Offline')[] =
          formatMode === 'Online'
            ? ['Online']
            : formatMode === 'Offline'
            ? ['Offline']
            : ['Online', 'Offline'];

        const targetMarks = sch.targetTotalMarks || 50;
        const shouldPublishImmediately =
          sch.autoPublishEnabled !== false &&
          (force ||
            needsInitialCatchup ||
            (sch.publishMode === 'MODE A – FULL AUTO' && (nowHHmm >= pubTime || pubTime <= genTime)));

        formatsToGenerate.forEach((fmt) => {
          try {
            const generatedPaper = this.generateQuestionPaper(
              {
                classGrade: sch.classGrade,
                subject: sch.subject,
                academicYear: sch.academicYear,
                examType: fmt,
                examCategory: 'সাপ্তাহিক টেস্ট',
                totalMarks: targetMarks,
                durationMinutes: fmt === 'Online' ? sch.examDurationMinutes || 45 : Math.max(45, sch.examDurationMinutes || 60),
                generationMode: 'Fully Automatic',
                publishMode: sch.autoPublishEnabled !== false ? 'MODE A – FULL AUTO' : sch.publishMode,
                autoPublish: shouldPublishImmediately,
                enforceAllChapters: sch.enforceAllChapters !== false,
                markDistribution:
                  fmt === 'Online' ? sch.onlineMarkDistribution : sch.offlineMarkDistribution,
                silentNotifications: !force,
              },
              actor
            );

            generatedPapers.push(generatedPaper);
            generatedKeysForDemoRefresh.add(`${sch.classGrade}__${normSubj}`);
            jobsExecuted++;
            if (generatedPaper.status === 'Published') {
              papersPublished++;
            }
          } catch (err: any) {
            errors.push(`${sch.classGrade} ${sch.subject} (${fmt}) তৈরি ত্রুটি: ${err.message}`);
          }
        });

        sch.lastGeneratedAt = `${today} ${nowHHmm}`;
        if (shouldPublishImmediately) {
          sch.lastPublishedAt = `${today} ${nowHHmm}`;
        }
        schedulesDirty = true;
      });

      // 4. Keep regular Demo papers (isDemo: true) synchronized daily with syllabus, মানবণ্টন & 50 marks
      if (generatedKeysForDemoRefresh.size > 0 || force) {
        const demoRes = this.upgradeAllExistingPapersTo50Marks(actor, {
          onlyDemo: true,
          forceResyncAuto: true,
          silentSms: true,
        });
        papersPublished += demoRes.publishedCount;
      }

      if (jobsExecuted > 0 || schedulesDirty) {
        save('schedule_configs', schedules);

        // Update live scheduled jobs log entries
        const jobs = this.getScheduledJobs();
        generatedPapers.slice(0, 8).forEach((gp, idx) => {
          const jobId = `job-auto-${Date.now()}-${idx}`;
          jobs.unshift({
            id: jobId,
            classGrade: gp.classGrade,
            subject: gp.subject,
            jobType: gp.status === 'Published' ? 'Question_Publish' : 'Question_Generation',
            status: 'Completed',
            scheduledExecutionTime: `${today} ${nowHHmm} (${gp.examType})`,
            lastRunTime: `${today} ${nowHHmm}`,
            nextRunTime: 'আগামীকাল নির্ধারিত সময়ে',
            questionPaperId: gp.id,
            details: `${gp.chapterBreakdown?.length || 0} অধ্যায় ও মানবণ্টন অনুযায়ী ${gp.totalMarks} নম্বরের ${gp.examType === 'Online' ? 'অনলাইন' : 'অফলাইন'} প্রশ্ন ${gp.status === 'Published' ? 'অটো পাবলিশ সম্পন্ন' : 'পাবলিশের অপেক্ষায়'}`,
          });
        });
        save('scheduled_jobs', jobs.slice(0, 20));

        try {
          localStorage.setItem('JOG_BIYOG_SCHEDULER_LAST_DAY', today);
        } catch {
          // ignore
        }
      }

      // 5. Run জিলা-ভিএম কর্ণার twice-daily (06:00 & 18:00) auto-generator & auto-publisher strictly for Bogura Zilla School & Bogura Govt Girls High School
      try {
        const zvmRes = this.runZilaVmSchedulerCycle({ forceRun: false, actor });
        generatedPapers.push(...zvmRes.generatedPapers);
        papersPublished += zvmRes.papersPublished;
        jobsExecuted += zvmRes.jobsExecuted;
      } catch (zErr: any) {
        errors.push(`জিলা-ভিএম শিডিউলার ত্রুটি: ${zErr?.message || 'অজানা ত্রুটি'}`);
      }
    } finally {
      STORAGE_BATCH_DEPTH = Math.max(0, STORAGE_BATCH_DEPTH - 1);
      if (STORAGE_BATCH_DEPTH === 0) {
        flushDeferredStorage();
        if (DEFERRED_EXAM_UPSERTS && DEFERRED_EXAM_UPSERTS.size > 0) {
          db.upsertPublishedExamsBatch(Array.from(DEFERRED_EXAM_UPSERTS.values()));
        }
        DEFERRED_EXAM_UPSERTS = null;
      }
    }

    if (jobsExecuted > 0 || papersPublished > 0 || generatedPapers.length > 0) {
      this.notify();
    }

    return { jobsExecuted, papersPublished, generatedPapers, errors };
  }

  // --- 6B. জিলা-ভিএম কর্ণার (DEDICATED ZILA & GOVT GIRLS HIGH SCHOOL ENGINE: 06:00 & 18:00) ---

  public getZilaVmScheduleConfig(): ZilaVmScheduleConfig {
    return load<ZilaVmScheduleConfig>('zila_vm_schedule', {
      id: 'zvm-sched-2026',
      isEnabled: true,
      morningTime: '06:00',
      eveningTime: '18:00',
      schools: {
        'বগুড়া জিলা স্কুল': true,
        'বগুড়া সরকারি বালিকা উচ্চ বিদ্যালয়': true,
      },
      autoPublish: true,
      targetTotalMarks: 50,
    });
  }

  public updateZilaVmScheduleConfig(
    updates: Partial<ZilaVmScheduleConfig>,
    actor?: UserProfile
  ): ZilaVmScheduleConfig {
    const current = this.getZilaVmScheduleConfig();
    const next: ZilaVmScheduleConfig = {
      ...current,
      ...updates,
      morningTime: normalizeHHmm(updates.morningTime ?? current.morningTime, '06:00'),
      eveningTime: normalizeHHmm(updates.eveningTime ?? current.eveningTime, '18:00'),
      schools: {
        ...current.schools,
        ...(updates.schools || {}),
      },
    };
    save('zila_vm_schedule', next);
    if (actor) {
      db.logAudit(
        actor,
        'ZILA_VM_SCHEDULE_UPDATED',
        'Zila-VM Corner',
        `জিলা-ভিএম কর্ণার শিডিউল আপডেট: সকাল ${next.morningTime} ও সন্ধ্যা ${next.eveningTime}`
      );
    }
    this.notify();
    return next;
  }

  public getZilaVmSyllabuses(filter?: {
    schoolName?: ZilaVmSchoolName;
    classGrade?: ClassGrade;
    subject?: string;
  }): AnnualSyllabus[] {
    let list = load<AnnualSyllabus[]>('zila_vm_syllabuses', [
      ...BOGURA_ZILA_SYLLABUSES_2026,
      ...BOGURA_VM_STARTER_SYLLABUSES_2026,
    ]);
    try {
      const seededFlag = localStorage.getItem('JOG_BIYOG_ZVM_SYLLABUSES_V2');
      if (!seededFlag) {
        const seedAll = [...BOGURA_ZILA_SYLLABUSES_2026, ...BOGURA_VM_STARTER_SYLLABUSES_2026];
        const seedById = new Map(seedAll.map((s) => [s.id, s]));
        let zChanged = false;
        list = list.map((s) => {
          const updatedSeed = seedById.get(s.id);
          if (updatedSeed && !s.isManualCustom && updatedSeed.subject !== s.subject) {
            zChanged = true;
            return { ...s, subject: updatedSeed.subject };
          }
          if (PRIMARY_CLASSES.includes(s.classGrade) && !s.subject.startsWith('প্রাথমিক ')) {
            zChanged = true;
            return { ...s, subject: normalizeSubjectAlias(s.subject, s.classGrade) };
          }
          return s;
        });
        const existingIds = new Set(list.map((s) => s.id));
        const missing = seedAll.filter((s) => !existingIds.has(s.id));
        if (missing.length > 0) {
          list = [...list, ...missing];
          zChanged = true;
        }
        if (zChanged) {
          save('zila_vm_syllabuses', list);
        }
        localStorage.setItem('JOG_BIYOG_ZVM_SYLLABUSES_V1', '1');
        localStorage.setItem('JOG_BIYOG_ZVM_SYLLABUSES_V2', '1');
      }
    } catch {
      // ignore storage errors
    }
    if (filter) {
      if (filter.schoolName) list = list.filter((s) => s.schoolName === filter.schoolName);
      if (filter.classGrade) list = list.filter((s) => s.classGrade === filter.classGrade);
      if (filter.subject) {
        list = list.filter(
          (s) => normalizeSubjectAlias(s.subject, s.classGrade) === normalizeSubjectAlias(filter.subject!, s.classGrade)
        );
      }
    }
    return list;
  }

  public saveZilaVmSyllabus(syllabus: AnnualSyllabus, actor?: UserProfile): AnnualSyllabus {
    const school = (
      ZILA_VM_SCHOOL_NAMES.includes(syllabus.schoolName as ZilaVmSchoolName)
        ? syllabus.schoolName
        : 'বগুড়া জিলা স্কুল'
    ) as ZilaVmSchoolName;
    const normalizedComputedSubject = normalizeSubjectAlias(syllabus.subject, syllabus.classGrade);
    const computed = this.recomputeSyllabusMetrics({
      ...syllabus,
      subject: normalizedComputedSubject,
      schoolName: school,
      status: 'Active',
    });

    const list = this.getZilaVmSyllabuses();
    const idx = list.findIndex(
      (s) =>
        s.id === computed.id ||
        (s.schoolName === school &&
          s.classGrade === computed.classGrade &&
          normalizeSubjectAlias(s.subject, s.classGrade) === normalizedComputedSubject)
    );
    if (idx !== -1) {
      list[idx] = computed;
    } else {
      list.push(computed);
    }
    save('zila_vm_syllabuses', list);

    // Mirror Bogura Zilla 2026 edits into main syllabuses view if matching ID exists
    const genAll = this.getSyllabuses();
    const gIdx = genAll.findIndex((s) => s.id === computed.id);
    if (gIdx !== -1) {
      genAll[gIdx] = computed;
      save('syllabuses', genAll);
    }

    if (actor) {
      db.logAudit(
        actor,
        'ZILA_VM_SYLLABUS_SAVED',
        'Zila-VM Corner',
        `${school} (${computed.classGrade} - ${computed.subject}) পাঠ্যসূচি সংরক্ষিত হয়েছে`
      );
    }
    this.notify();
    return computed;
  }

  public deleteZilaVmSyllabus(syllabusId: string, actor?: UserProfile): boolean {
    const all = this.getZilaVmSyllabuses();
    const next = all.filter((s) => s.id !== syllabusId);
    if (next.length === all.length) return false;
    save('zila_vm_syllabuses', next);
    if (actor) {
      db.logAudit(actor, 'ZILA_VM_SYLLABUS_DELETED', 'Zila-VM Corner', `জিলা-ভিএম সিলেবাস (${syllabusId}) ডিলিট হয়েছে`);
    }
    this.notify();
    return true;
  }

  public saveZilaVmMarkDistribution(
    schoolName: ZilaVmSchoolName,
    classGrade: ClassGrade,
    subject: string,
    examType: 'Online' | 'Offline',
    slots: MarkDistributionSlot[],
    actor?: UserProfile
  ): void {
    const syl = this.getOrEnsureSyllabus(classGrade, subject, schoolName);
    const targetSum = slots.reduce((s, x) => s + x.questionCount * x.marksPerQuestion, 0) || 50;
    const cleaned = normalizeMarkDistribution(slots, targetSum, examType, subject, classGrade);
    if (examType === 'Online') {
      syl.onlineMarkDistribution = cleaned;
    } else {
      syl.offlineMarkDistribution = cleaned;
    }
    this.saveZilaVmSyllabus(syl, actor);
  }

  public getZilaVmPapers(filter?: {
    schoolName?: ZilaVmSchoolName;
    classGrade?: ClassGrade;
    subject?: string;
    examType?: 'Online' | 'Offline';
    sessionSlot?: ZilaVmSessionSlot;
    status?: QuestionPaper['status'];
  }): QuestionPaper[] {
    let list = load<QuestionPaper[]>('zila_vm_papers', []).filter(
      (p) => ZILA_VM_SCHOOL_NAMES.includes(p.schoolName as ZilaVmSchoolName) || p.cornerTag === 'zila-vm'
    );
    if (filter) {
      if (filter.schoolName) list = list.filter((p) => p.schoolName === filter.schoolName);
      if (filter.classGrade) list = list.filter((p) => p.classGrade === filter.classGrade);
      if (filter.subject) {
        list = list.filter((p) => {
          const grade = filter.classGrade || p.classGrade;
          return (
            normalizeSubjectAlias(p.subject, grade) ===
            normalizeSubjectAlias(filter.subject!, grade)
          );
        });
      }
      if (filter.examType) list = list.filter((p) => p.examType === filter.examType);
      if (filter.sessionSlot) list = list.filter((p) => p.sessionSlot === filter.sessionSlot);
      if (filter.status) list = list.filter((p) => p.status === filter.status);
    }
    return list;
  }

  public updateZilaVmPaper(
    paperId: string,
    updates: {
      title?: string;
      durationMinutes?: number;
      instruction?: string;
      status?: QuestionPaper['status'];
      questions?: QuestionItem[];
    },
    actor: UserProfile
  ): QuestionPaper | null {
    if (actor.role !== 'master_super_admin') return null;
    const papers = this.getZilaVmPapers();
    const idx = papers.findIndex((p) => p.id === paperId);
    if (idx === -1) return null;
    const existing = papers[idx];

    let nextSets = existing.sets;
    let nextTotalMarks = existing.totalMarks;
    if (updates.questions) {
      const cleanedQuestions: QuestionItem[] = updates.questions.map((q, qIdx) => ({
        ...q,
        id: q.id || `zvmq-${Date.now()}-${qIdx}`,
        classGrade: existing.classGrade,
        subject: existing.subject,
        examFormat: existing.examType,
        marks: Math.max(1, Number(q.marks) || 1),
      }));
      nextTotalMarks = cleanedQuestions.reduce((s, q) => s + q.marks, 0) || existing.totalMarks;
      nextSets = buildPaperSetsFromQuestions(cleanedQuestions);
    }

    const updated: QuestionPaper = {
      ...existing,
      title: updates.title ?? existing.title,
      durationMinutes: updates.durationMinutes ?? existing.durationMinutes,
      instruction: updates.instruction ?? existing.instruction,
      generationMode:
        updates.questions || updates.instruction !== undefined || updates.title !== undefined
          ? 'Manual Generation'
          : existing.generationMode,
      status: updates.status ?? existing.status,
      totalMarks: nextTotalMarks,
      sets: nextSets,
    };
    papers[idx] = updated;
    save('zila_vm_papers', papers);
    db.logAudit(actor, 'ZILA_VM_PAPER_EDITED', 'Zila-VM Corner', `${updated.title} এডিট করা হয়েছে`);
    this.notify();
    return updated;
  }

  public deleteZilaVmPaper(paperId: string, actor?: UserProfile): boolean {
    if (actor && actor.role !== 'master_super_admin') return false;
    const before = this.getZilaVmPapers();
    const next = before.filter((p) => p.id !== paperId);
    if (next.length === before.length) return false;
    save('zila_vm_papers', next);
    if (actor) {
      db.logAudit(actor, 'ZILA_VM_PAPER_DELETED', 'Zila-VM Corner', `জিলা-ভিএম প্রশ্নপত্র (${paperId}) ডিলিট`);
    }
    this.notify();
    return true;
  }

  public runZilaVmSchedulerCycle(opts?: {
    forceSlot?: ZilaVmSessionSlot | 'both';
    forceRun?: boolean;
    actor?: UserProfile;
  }): { jobsExecuted: number; papersPublished: number; generatedPapers: QuestionPaper[] } {
    const config = this.getZilaVmScheduleConfig();
    if (!config.isEnabled && !opts?.forceRun && !opts?.forceSlot) {
      return { jobsExecuted: 0, papersPublished: 0, generatedPapers: [] };
    }

    const nowDate = new Date();
    const today = getLocalDateString(nowDate);
    const nowHHmm = getLocalHHmm(nowDate);
    const morningTime = normalizeHHmm(config.morningTime, '06:00');
    const eveningTime = normalizeHHmm(config.eveningTime, '18:00');
    const existingPapers = this.getZilaVmPapers();

    const slotsToRun: ZilaVmSessionSlot[] = [];
    if (opts?.forceSlot === 'both') {
      slotsToRun.push('morning_06', 'evening_18');
    } else if (opts?.forceSlot === 'morning_06' || opts?.forceSlot === 'evening_18') {
      slotsToRun.push(opts.forceSlot);
    } else {
      const morningDue =
        (nowHHmm >= morningTime && config.lastMorningDate !== today) ||
        !existingPapers.some((p) => p.sessionSlot === 'morning_06');
      const eveningDue = nowHHmm >= eveningTime && config.lastEveningDate !== today;

      if (morningDue || opts?.forceRun) slotsToRun.push('morning_06');
      if (eveningDue) slotsToRun.push('evening_18');
    }

    if (slotsToRun.length === 0) {
      return { jobsExecuted: 0, papersPublished: 0, generatedPapers: [] };
    }

    const isOutermostBatch = STORAGE_BATCH_DEPTH === 0;
    STORAGE_BATCH_DEPTH++;
    if (isOutermostBatch) {
      DEFERRED_EXAM_UPSERTS = new Map();
    }

    const generatedPapers: QuestionPaper[] = [];
    let jobsExecuted = 0;
    let papersPublished = 0;

    try {
      const activeSyllabuses = this.getZilaVmSyllabuses().filter(
        (syl) => syl.status !== 'Archived' && syl.schoolName && config.schools[syl.schoolName as ZilaVmSchoolName] !== false
      );

      slotsToRun.forEach((slot) => {
        activeSyllabuses.forEach((syl) => {
          (['Online', 'Offline'] as const).forEach((fmt) => {
            const dist =
              fmt === 'Online' ? syl.onlineMarkDistribution : syl.offlineMarkDistribution;
            const slotSum = (dist || []).reduce((s, x) => s + x.questionCount * x.marksPerQuestion, 0);
            const targetMarks = slotSum > 0 ? slotSum : config.targetTotalMarks || 50;

            const paper = this.generateQuestionPaper(
              {
                classGrade: syl.classGrade,
                subject: syl.subject,
                academicYear: syl.academicYear || '2026',
                examCategory: 'মডেল টেস্ট',
                examType: fmt,
                totalMarks: targetMarks,
                durationMinutes: fmt === 'Online' ? 45 : 60,
                generationMode: 'Fully Automatic',
                publishMode: config.autoPublish ? 'MODE A – FULL AUTO' : 'MODE B – TEACHER APPROVAL',
                autoPublish: config.autoPublish,
                enforceAllChapters: true,
                markDistribution: dist,
                silentNotifications: true,
                syllabusId: syl.id,
                schoolName: syl.schoolName,
                cornerTag: 'zila-vm',
                sessionSlot: slot,
                persistNewBankQuestions: false,
              },
              opts?.actor
            );

            generatedPapers.push(paper);
            jobsExecuted++;
            if (paper.status === 'Published') papersPublished++;
          });
        });

        if (slot === 'morning_06') {
          config.lastMorningDate = today;
          config.lastMorningRunAt = `${today} ${nowHHmm}`;
        } else {
          config.lastEveningDate = today;
          config.lastEveningRunAt = `${today} ${nowHHmm}`;
        }
      });

      save('zila_vm_schedule', config);
    } finally {
      STORAGE_BATCH_DEPTH = Math.max(0, STORAGE_BATCH_DEPTH - 1);
      if (STORAGE_BATCH_DEPTH === 0) {
        flushDeferredStorage();
        if (DEFERRED_EXAM_UPSERTS && DEFERRED_EXAM_UPSERTS.size > 0) {
          db.upsertPublishedExamsBatch(Array.from(DEFERRED_EXAM_UPSERTS.values()));
        }
        DEFERRED_EXAM_UPSERTS = null;
      }
    }

    if (jobsExecuted > 0) {
      this.notify();
    }
    return { jobsExecuted, papersPublished, generatedPapers };
  }

  // --- 7. EASEL ART SCHOOL SERVICE METHODS ---

  public getArtworks(grade?: ClassGrade | string): EaselArtwork[] {
    let all = load<EaselArtwork[]>('easel_artworks', SEED_EASEL_ARTWORKS);
    let dirty = false;
    all = all.map((a, idx) => {
      if (isExternalFragileHost(a.imageUrl)) {
        dirty = true;
        return { ...a, imageUrl: resolveEaselArtworkUrl(a.imageUrl, idx) };
      }
      return a;
    });
    if (dirty) {
      save('easel_artworks', all);
    }
    if (!grade) return all;
    return all.filter((a) => !a.classGrade || a.classGrade === grade);
  }

  public addArtwork(artwork: Omit<EaselArtwork, 'id' | 'likesCount' | 'uploadedAt'>): EaselArtwork {
    const all = this.getArtworks();
    const newArt: EaselArtwork = {
      ...artwork,
      id: 'art-' + Date.now(),
      likesCount: 0,
      uploadedAt: new Date().toISOString().split('T')[0],
    };
    all.unshift(newArt);
    save('easel_artworks', all);
    this.notify();
    return newArt;
  }

  public deleteArtwork(id: string, actor?: UserProfile): void {
    if (actor && actor.role !== 'master_super_admin') return;
    const all = this.getArtworks().filter((a) => a.id !== id);
    save('easel_artworks', all);
    this.notify();
  }

  public likeArtwork(id: string): void {
    const all = this.getArtworks();
    const item = all.find((a) => a.id === id);
    if (item) {
      item.likesCount++;
      save('easel_artworks', all);
      this.notify();
    }
  }

  public getArtHomeworks(grade?: ClassGrade | string): EaselArtHomework[] {
    let all = load<EaselArtHomework[]>('easel_homeworks', SEED_EASEL_HOMEWORKS);
    let dirty = false;
    all = all.map((h, idx) => {
      if (h.referenceImageUrl && isExternalFragileHost(h.referenceImageUrl)) {
        dirty = true;
        return { ...h, referenceImageUrl: resolveEaselArtworkUrl(h.referenceImageUrl, idx + 1) };
      }
      return h;
    });
    if (dirty) {
      save('easel_homeworks', all);
    }
    if (!grade) return all;
    return all.filter((h) => !h.classGrade || h.classGrade === grade);
  }

  public addArtHomework(hw: Omit<EaselArtHomework, 'id' | 'submissionsCount'>): EaselArtHomework {
    const all = this.getArtHomeworks();
    const newHw: EaselArtHomework = {
      ...hw,
      id: 'art-hw-' + Date.now(),
      submissionsCount: 0,
    };
    all.unshift(newHw);
    save('easel_homeworks', all);
    this.notify();
    return newHw;
  }

  public updateArtHomework(id: string, updates: Partial<EaselArtHomework>, actor?: UserProfile): void {
    if (actor && actor.role !== 'master_super_admin') return;
    const all = this.getArtHomeworks();
    const idx = all.findIndex((h) => h.id === id);
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates };
      save('easel_homeworks', all);
      this.notify();
    }
  }

  public deleteArtHomework(id: string, actor?: UserProfile): void {
    if (actor && actor.role !== 'master_super_admin') return;
    const all = this.getArtHomeworks().filter((h) => h.id !== id);
    save('easel_homeworks', all);
    this.notify();
  }

  public submitArtHomework(submission: Omit<EaselArtSubmission, 'id' | 'submissionDate'>): EaselArtSubmission {
    const all = load<EaselArtSubmission[]>('easel_submissions', []);
    const newSub: EaselArtSubmission = {
      ...submission,
      id: 'art-sub-' + Date.now(),
      submissionDate: new Date().toISOString().split('T')[0],
    };
    all.unshift(newSub);
    save('easel_submissions', all);

    // increment count
    const hws = this.getArtHomeworks();
    const target = hws.find((h) => h.id === submission.homeworkId);
    if (target) {
      target.submissionsCount++;
      save('easel_homeworks', hws);
    }

    this.notify();
    return newSub;
  }

  public getArtSubmissions(homeworkId?: string): EaselArtSubmission[] {
    let all = load<EaselArtSubmission[]>('easel_submissions', []);
    let dirty = false;
    all = all.map((sub, idx) => {
      const next = { ...sub };
      if (sub.artworkUrl && isExternalFragileHost(sub.artworkUrl)) {
        next.artworkUrl = resolveEaselArtworkUrl(sub.artworkUrl, idx);
        dirty = true;
      }
      if (sub.artworkImageUrl && isExternalFragileHost(sub.artworkImageUrl)) {
        next.artworkImageUrl = resolveEaselArtworkUrl(sub.artworkImageUrl, idx);
        dirty = true;
      }
      return next;
    });
    if (dirty) {
      save('easel_submissions', all);
    }
    return homeworkId ? all.filter((s) => s.homeworkId === homeworkId) : all;
  }
}

export const smartExamService = new SmartExamService();
