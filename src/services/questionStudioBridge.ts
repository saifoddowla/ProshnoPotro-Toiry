import {
  ClassGrade,
  ExamCategory,
  MarkDistributionSlot,
  QuestionDifficulty,
  QuestionItem,
  QuestionPaper as MainQuestionPaper,
  QuestionSetItem,
  QuestionType as MainQuestionType,
} from '../types';
import {
  ExamType as QsExamType,
  QuestionBlock as QsQuestionBlock,
  QuestionPaper as QsQuestionPaper,
  QuestionType as QsQuestionType,
} from '../question-studio/shared/types';

export const MAIN_SITE_CLASSES: ClassGrade[] = [
  'Class Three',
  'Class Four',
  'Class Five',
  'Class Six',
  'Class Seven',
  'Class Eight',
  'Class Nine',
  'Class Ten',
];

const QS_CLASS_TO_MAIN_GRADE: Array<{ match: RegExp; grade: ClassGrade }> = [
  { match: /(?:৩য়|3য়|class\s*3|class\s*three)/i, grade: 'Class Three' },
  { match: /(?:৪র্থ|4র্থ|class\s*4|class\s*four)/i, grade: 'Class Four' },
  { match: /(?:৫ম|5ম|class\s*5|class\s*five)/i, grade: 'Class Five' },
  { match: /(?:৬ষ্ঠ|6ষ্ঠ|class\s*6|class\s*six)/i, grade: 'Class Six' },
  { match: /(?:৭ম|7ম|class\s*7|class\s*seven)/i, grade: 'Class Seven' },
  { match: /(?:৮ম|8ম|class\s*8|class\s*eight)/i, grade: 'Class Eight' },
  { match: /(?:৯ম|9ম|class\s*9|class\s*nine)/i, grade: 'Class Nine' },
  { match: /(?:১০ম|10ম|class\s*10|class\s*ten)/i, grade: 'Class Ten' },
];

export function mapQsClassToMainSiteGrade(qsClassName?: string): ClassGrade | null {
  const raw = (qsClassName || '').trim();
  if (!raw) return null;
  if (MAIN_SITE_CLASSES.includes(raw as ClassGrade)) {
    return raw as ClassGrade;
  }
  for (const rule of QS_CLASS_TO_MAIN_GRADE) {
    if (rule.match.test(raw)) {
      return rule.grade;
    }
  }
  return null;
}

export function mapQsExamTypeToMainSiteCategory(examType?: QsExamType | string): ExamCategory {
  switch (examType) {
    case 'annual':
    case 'third_terminal':
      return 'বার্ষিক পরীক্ষা';
    case 'half_yearly':
    case 'second_terminal':
      return 'অর্ধ-বার্ষিক পরীক্ষা';
    case 'monthly':
      return 'মাসিক মূল্যায়ন';
    case 'class_test':
    case 'first_terminal':
      return 'সাপ্তাহিক টেস্ট';
    case 'model_test':
    case 'pre_test':
    case 'test_exam':
    case 'selection':
    case 'admission':
    case 'scholarship':
    default:
      return 'মডেল টেস্ট';
  }
}

export function mapQsQuestionTypeToMainSite(qsType: QsQuestionType): MainQuestionType {
  switch (qsType) {
    case 'mcq':
    case 'multiple_select':
      return 'mcq';
    case 'fill_in_blanks':
      return 'fill_in_the_blanks';
    case 'true_false':
      return 'true_false';
    case 'very_short':
      return 'very_short';
    case 'short_question':
    case 'grammar':
    case 'translation':
      return 'short_answer';
    case 'broad_question':
      return 'broad_question';
    case 'creative_cq':
      return 'creative';
    case 'mathematical':
      return 'math_problem';
    case 'geometry':
      return 'geometry_draw';
    case 'essay':
      return 'paragraph';
    case 'descriptive':
    case 'practical':
    case 'custom':
    default:
      return 'descriptive';
  }
}

function mapDifficulty(diff?: QsQuestionBlock['difficulty']): QuestionDifficulty {
  if (diff === 'easy') return 'Easy';
  if (diff === 'difficult') return 'Hard';
  return 'Medium';
}

function getQsQuestionTypeLabelBn(qsType: QsQuestionType, customLabel?: string): string {
  if (customLabel?.trim()) return customLabel.trim();
  const map: Record<QsQuestionType, string> = {
    mcq: 'বহুনির্বাচনি (MCQ)',
    multiple_select: 'বহুনির্বাচনি (একাধিক)',
    fill_in_blanks: 'শূন্যস্থান পূরণ',
    true_false: 'সত্য/মিথ্যা নির্ণয়',
    short_question: 'সংক্ষিপ্ত প্রশ্ন',
    very_short: 'অতি সংক্ষিপ্ত প্রশ্ন',
    descriptive: 'বর্ণনামূলক প্রশ্ন',
    broad_question: 'বড় প্রশ্ন / রচনামূলক',
    creative_cq: 'সৃজনশীল প্রশ্ন (CQ)',
    mathematical: 'গাণিতিক সমস্যা',
    geometry: 'জ্যামিতি',
    grammar: 'ব্যাকরণ / Grammar',
    translation: 'অনুবাদ',
    essay: 'রচনা / Essay',
    practical: 'ব্যবহারিক',
    custom: 'অন্যান্য প্রশ্ন',
  };
  return map[qsType] || 'প্রশ্ন';
}

function normalizeAcademicYearAscii(year?: string): string {
  const bnToEn: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9',
  };
  const clean = (year || '2026').replace(/[০-৯]/g, (c) => bnToEn[c] || c).trim();
  return clean || '2026';
}

function normalizeIsoDateString(rawDate?: string): string {
  const today = new Date().toISOString().split('T')[0];
  if (!rawDate) return today;
  const trimmed = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return today;
}

function resolveCorrectAnswer(q: QsQuestionBlock): string {
  if (q.correctAnswer && q.correctAnswer.trim()) {
    return q.correctAnswer.trim();
  }
  if (
    (q.type === 'mcq' || q.type === 'multiple_select') &&
    q.options &&
    q.options.length > 0 &&
    q.correctOptionIndices &&
    q.correctOptionIndices.length > 0
  ) {
    const matched = q.correctOptionIndices
      .map((idx) => q.options?.[idx])
      .filter((v): v is string => Boolean(v && v.trim()));
    if (matched.length > 0) {
      return matched.join(', ');
    }
  }
  if (q.subQuestions && q.subQuestions.length > 0) {
    const subAnswers = q.subQuestions
      .filter((sq) => sq.correctAnswer && sq.correctAnswer.trim())
      .map((sq) => `${sq.label}) ${sq.correctAnswer!.trim()}`);
    if (subAnswers.length > 0) {
      return subAnswers.join('\n');
    }
  }
  return '';
}

function convertQuestionBlock(
  q: QsQuestionBlock,
  idx: number,
  classGrade: ClassGrade,
  subject: string,
  academicYear: string,
  examFormat: 'Online' | 'Offline',
  chapterTitleFallback: string
): QuestionItem {
  const mainType = mapQsQuestionTypeToMainSite(q.type);

  let text = (q.text || '').trim();
  if (q.formulaLatex && q.formulaLatex.trim() && !text.includes(q.formulaLatex.trim())) {
    text = text ? `${text}\n${q.formulaLatex.trim()}` : q.formulaLatex.trim();
  }
  if (q.tableData && q.tableData.length > 0) {
    const tableLines = q.tableData.map((row) => row.join(' | ')).join('\n');
    text = text ? `${text}\n\n${tableLines}` : tableLines;
  }

  let options: string[] | undefined;
  if (mainType === 'mcq') {
    const cleaned = (q.options || []).map((o) => o.trim()).filter(Boolean);
    options = cleaned.length > 0 ? cleaned : undefined;
  } else if (mainType === 'true_false') {
    const cleaned = (q.options || []).map((o) => o.trim()).filter(Boolean);
    options = cleaned.length >= 2 ? cleaned : ['সত্য', 'মিথ্যা'];
  }

  let diagramUrl: string | undefined;
  if (q.diagramSvg && q.diagramSvg.trim().startsWith('<svg')) {
    diagramUrl = `data:image/svg+xml;utf8,${encodeURIComponent(q.diagramSvg.trim())}`;
  } else if (q.imageDataUrl) {
    diagramUrl = q.imageDataUrl;
  }

  const marks = Math.max(1, Number(q.marks) || 1);

  return {
    id: q.id || `qs-q-${idx}-${Date.now()}`,
    uniqueCode: q.numberLabel ? `QS-${q.numberLabel}` : undefined,
    academicYear,
    classGrade,
    subject,
    chapterNo: 1,
    chapterTitle: chapterTitleFallback,
    sectionTitle: q.sectionTitle?.trim() || undefined,
    topicTitle: q.sourceNote?.trim() || q.sectionTitle?.trim() || 'প্রশ্নপত্র স্টুডিও প্রশ্ন',
    questionType: mainType,
    examFormat,
    questionText: text || `প্রশ্ন ${q.numberLabel || idx + 1}`,
    marks,
    difficulty: mapDifficulty(q.difficulty),
    options,
    subQuestions:
      q.subQuestions && q.subQuestions.length > 0
        ? q.subQuestions.map((sq) => ({
            id: sq.id,
            label: sq.label,
            text: sq.text,
            marks: Math.max(1, Number(sq.marks) || 1),
            correctAnswer: sq.correctAnswer,
          }))
        : undefined,
    correctAnswer: resolveCorrectAnswer(q),
    explanation: q.markingScheme?.trim() || undefined,
    diagramUrl,
    source: q.sourceType === 'verified_syllabus' ? 'প্রশ্নপত্র স্টুডিও (সিলেবাস)' : 'প্রশ্নপত্র স্টুডিও',
    approvalStatus: 'Approved',
    usageCount: 0,
    usageHistory: [],
  };
}

export interface ConvertQsToMainSiteOptions {
  targetClassGrade?: ClassGrade;
  targetSubject?: string;
  normalizedSubject?: string;
  mainSiteStatus?: MainQuestionPaper['status'];
  targetExamFormat?: 'Online' | 'Offline' | 'Both';
  examCategory?: ExamCategory;
  isDemo?: boolean;
}

export function getDeterministicSyncedPaperIds(studioPaperId: string): {
  onlineId: string;
  offlineId: string;
} {
  return {
    onlineId: `qs-sync-${studioPaperId}-online`,
    offlineId: `qs-sync-${studioPaperId}-offline`,
  };
}

export function convertQsPaperToMainSitePapers(
  studioPaper: QsQuestionPaper,
  options?: ConvertQsToMainSiteOptions
): MainQuestionPaper[] {
  const persistedSync = studioPaper.publishConfig?.mainSiteSync;
  const inferredClass =
    options?.targetClassGrade ||
    mapQsClassToMainSiteGrade(persistedSync?.classGrade) ||
    mapQsClassToMainSiteGrade(studioPaper.metadata?.className);

  if (!inferredClass) {
    return [];
  }

  const subject =
    options?.normalizedSubject ||
    options?.targetSubject ||
    persistedSync?.subject ||
    studioPaper.metadata?.subject ||
    'সাধারণ';

  const academicYear = normalizeAcademicYearAscii(studioPaper.metadata?.academicYear);
  const publishDate = normalizeIsoDateString(studioPaper.metadata?.examDate || studioPaper.updatedAt);

  const durationMinutes = Math.max(
    5,
    (Number(studioPaper.metadata?.durationHours) || 0) * 60 +
      (Number(studioPaper.metadata?.durationMinutes) || 0)
  );

  const status: MainQuestionPaper['status'] =
    options?.mainSiteStatus ||
    (studioPaper.status === 'published'
      ? 'Published'
      : studioPaper.status === 'archived'
        ? 'Archived'
        : 'Draft');

  const desiredFormat: 'Online' | 'Offline' | 'Both' =
    options?.targetExamFormat ||
    (studioPaper.publishConfig?.target === 'online'
      ? 'Online'
      : studioPaper.publishConfig?.target === 'offline'
        ? 'Offline'
        : 'Both');

  const formatsToEmit: Array<'Online' | 'Offline'> =
    desiredFormat === 'Both' ? ['Online', 'Offline'] : [desiredFormat];

  const examCategory: ExamCategory =
    options?.examCategory ||
    (persistedSync?.examCategory as ExamCategory | undefined) ||
    mapQsExamTypeToMainSiteCategory(studioPaper.metadata?.examType);

  const chapterList = (studioPaper.syllabus?.chapters || []).filter(Boolean);
  const topicList = (studioPaper.syllabus?.topics || []).filter(Boolean);
  const chapterFallback = chapterList[0] || `${subject} মূল্যায়ন`;

  const markDistribution: MarkDistributionSlot[] = (studioPaper.distribution || []).map((d) => ({
    id: d.id,
    questionType: mapQsQuestionTypeToMainSite(d.type),
    labelBn: getQsQuestionTypeLabelBn(d.type, d.customLabel),
    questionCount: d.totalQuestions,
    marksPerQuestion: d.marksPerQuestion,
    totalMarks: d.totalMarks || d.answerCount * d.marksPerQuestion,
  }));

  const studioSets = studioPaper.sets && studioPaper.sets.length > 0
    ? studioPaper.sets
    : [{ id: 'set_a', name: 'সেট ক', label: 'ক' }];

  const firstSetQuestions = studioPaper.questions.filter((q) => q.setId === studioSets[0].id);
  const fallbackQuestions = firstSetQuestions.length > 0 ? firstSetQuestions : studioPaper.questions;

  const isDemo = Boolean(options?.isDemo ?? persistedSync?.isDemo ?? false);
  const maxRetakeAttempts = Math.max(1, Number(studioPaper.publishConfig?.allowedAttempts) || 3);
  const { onlineId, offlineId } = getDeterministicSyncedPaperIds(studioPaper.id);

  return formatsToEmit.map((examType): MainQuestionPaper => {
    const sets: Record<string, QuestionSetItem> = {};
    const mainSetIds: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

    mainSetIds.forEach((setKey, idx) => {
      const matchedStudioSet = studioSets[idx] || studioSets[0];
      const rawSetQuestions = studioPaper.questions.filter((q) => q.setId === matchedStudioSet.id);
      const sourceQuestions = rawSetQuestions.length > 0 ? rawSetQuestions : fallbackQuestions;
      const converted = sourceQuestions.map((q, qIdx) =>
        convertQuestionBlock(
          q,
          qIdx,
          inferredClass,
          subject,
          academicYear,
          examType,
          chapterFallback
        )
      );
      const answerKey: Record<string, string> = {};
      converted.forEach((cq) => {
        answerKey[cq.id] = cq.correctAnswer;
      });
      sets[setKey] = {
        setId: setKey,
        questions: converted,
        answerKey,
        answerKeys: answerKey,
      };
    });

    const primarySetQuestions = sets.A?.questions || [];
    const computedSetMarks = primarySetQuestions.reduce((sum, q) => sum + q.marks, 0);
    const totalMarks = Math.max(
      1,
      Number(studioPaper.metadata?.totalMarks) || computedSetMarks || 50
    );
    const passMarks = Math.max(1, Math.round(totalMarks * 0.33));
    const codeSuffix = studioPaper.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'STUDIO';

    return {
      id: examType === 'Online' ? onlineId : offlineId,
      paperCode: `QS-${codeSuffix}-${examType === 'Online' ? 'ON' : 'OFF'}`,
      uniqueExamCode: studioPaper.shareToken,
      academicYear,
      classGrade: inferredClass,
      subject,
      title: studioPaper.metadata?.title || `${subject} প্রশ্নপত্র`,
      instruction: studioPaper.metadata?.instructions || '',
      chapterCoverage: chapterList,
      examType,
      examCategory,
      durationMinutes,
      totalMarks,
      passMarks,
      status,
      approvalStatus: 'Approved',
      approvedBy: studioPaper.ownerName || 'প্রশ্নপত্র স্টুডিও',
      approvedAt: publishDate,
      generationMode: 'Manual Generation',
      publishMode: 'MODE C – MANUAL PUBLISH',
      generatedDate: normalizeIsoDateString(studioPaper.createdAt),
      publishDate,
      examStartDate: studioPaper.publishConfig?.startAt
        ? normalizeIsoDateString(studioPaper.publishConfig.startAt)
        : publishDate,
      examEndDate: studioPaper.publishConfig?.endAt
        ? normalizeIsoDateString(studioPaper.publishConfig.endAt)
        : publishDate,
      chapterIds: chapterList.map((_, i) => `qs-ch-${i + 1}`),
      selectedChapterIds: chapterList.length > 0 ? chapterList.map((_, i) => `qs-ch-${i + 1}`) : undefined,
      topicIds: topicList.length > 0 ? topicList : chapterList,
      markDistribution: markDistribution.length > 0 ? markDistribution : undefined,
      sets,
      retakeAllowed: maxRetakeAttempts > 1,
      maxRetakeAttempts,
      isDemo,
      targetDate: publishDate,
      isPastArchive: false,
      schoolName: studioPaper.metadata?.institutionName || undefined,
      cornerTag: 'general',
    };
  });
}
