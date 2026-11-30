import {
  ClassGrade,
  MarkDistributionSlot,
  QuestionExamFormat,
  QuestionItem,
  QuestionType,
  SyllabusChapter,
  SyllabusItem,
  SyllabusLesson,
} from '../types';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnNumber(num: number | string): string {
  return String(num).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

/**
 * Generates default 50-mark distribution (মানবণ্টন) tailored for Online (auto-gradable)
 * or Offline (printable written + objective) question papers.
 */
export function getDefaultMarkDistribution(
  examType: 'Online' | 'Offline',
  targetMarks = 50,
  subject = '',
  _classGrade?: ClassGrade
): MarkDistributionSlot[] {
  const safeTarget = Math.max(5, Math.round(targetMarks || 50));

  if (examType === 'Online') {
    if (safeTarget === 50) {
      return [
        {
          id: 'dist-on-mcq',
          questionType: 'mcq',
          labelBn: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন (MCQ)',
          questionCount: 30,
          marksPerQuestion: 1,
          totalMarks: 30,
        },
        {
          id: 'dist-on-tf',
          questionType: 'true_false',
          labelBn: 'খ-বিভাগ: সত্য / মিথ্যা যাচাই',
          questionCount: 10,
          marksPerQuestion: 1,
          totalMarks: 10,
        },
        {
          id: 'dist-on-fill',
          questionType: 'fill_in_blank',
          labelBn: 'গ-বিভাগ: শূন্যস্থান পূরণ / সংক্ষিপ্ত ধারণা',
          questionCount: 10,
          marksPerQuestion: 1,
          totalMarks: 10,
        },
      ];
    }

    // Proportional scaling if admin specifies custom marks != 50
    const mcqCount = Math.max(1, Math.round(safeTarget * 0.6));
    const tfCount = Math.max(0, Math.round(safeTarget * 0.2));
    const fillCount = Math.max(0, safeTarget - mcqCount - tfCount);
    const slots: MarkDistributionSlot[] = [
      {
        id: 'dist-on-mcq',
        questionType: 'mcq',
        labelBn: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন (MCQ)',
        questionCount: mcqCount,
        marksPerQuestion: 1,
        totalMarks: mcqCount,
      },
    ];
    if (tfCount > 0) {
      slots.push({
        id: 'dist-on-tf',
        questionType: 'true_false',
        labelBn: 'খ-বিভাগ: সত্য / মিথ্যা যাচাই',
        questionCount: tfCount,
        marksPerQuestion: 1,
        totalMarks: tfCount,
      });
    }
    if (fillCount > 0) {
      slots.push({
        id: 'dist-on-fill',
        questionType: 'fill_in_blank',
        labelBn: 'গ-বিভাগ: শূন্যস্থান পূরণ / সংক্ষিপ্ত ধারণা',
        questionCount: fillCount,
        marksPerQuestion: 1,
        totalMarks: fillCount,
      });
    }
    return slots;
  }

  // Offline 50-Mark Distribution (সব অধ্যায় ও পরিচ্ছেদ সমন্বিত মুদ্রণযোগ্য মানবণ্টন)
  const lowerSubj = subject.toLowerCase();
  const isMathSubj =
    lowerSubj.includes('গণিত') || lowerSubj.includes('math') || lowerSubj.includes('জ্যামিতি');
  const broadType: QuestionType = isMathSubj ? 'math_problem' : 'creative';
  const broadLabel = isMathSubj
    ? 'ঘ-বিভাগ: কাঠামোবদ্ধ গাণিতিক ও জ্যামিতিক সমস্যা'
    : 'ঘ-বিভাগ: সৃজনশীল ও রচনামূলক প্রশ্ন';

  if (safeTarget === 50) {
    return [
      {
        id: 'dist-off-mcq',
        questionType: 'mcq',
        labelBn: 'ক-বিভাগ: বহুনির্বাচনি ও নৈর্ব্যক্তিক প্রশ্ন',
        questionCount: 10,
        marksPerQuestion: 1,
        totalMarks: 10,
      },
      {
        id: 'dist-off-fill',
        questionType: 'fill_in_blank',
        labelBn: 'খ-বিভাগ: শূন্যস্থান পূরণ / এককথায় উত্তর',
        questionCount: 5,
        marksPerQuestion: 2,
        totalMarks: 10,
      },
      {
        id: 'dist-off-short',
        questionType: 'short_answer',
        labelBn: 'গ-বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন',
        questionCount: 5,
        marksPerQuestion: 2,
        totalMarks: 10,
      },
      {
        id: 'dist-off-broad',
        questionType: broadType,
        labelBn: broadLabel,
        questionCount: 4,
        marksPerQuestion: 5,
        totalMarks: 20,
      },
    ];
  }

  // Scaled fallback for custom offline marks
  const broadMarksTarget = Math.floor(safeTarget * 0.4);
  const broadCount = Math.floor(broadMarksTarget / 5);
  const broadMarks = broadCount * 5;
  const remaining = safeTarget - broadMarks;
  const shortCount = Math.floor(remaining * 0.5 / 2);
  const shortMarks = shortCount * 2;
  const mcqCount = Math.max(0, remaining - shortMarks);

  const offlineSlots: MarkDistributionSlot[] = [];
  if (mcqCount > 0) {
    offlineSlots.push({
      id: 'dist-off-mcq',
      questionType: 'mcq',
      labelBn: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন',
      questionCount: mcqCount,
      marksPerQuestion: 1,
      totalMarks: mcqCount,
    });
  }
  if (shortCount > 0) {
    offlineSlots.push({
      id: 'dist-off-short',
      questionType: 'short_answer',
      labelBn: 'খ-বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন',
      questionCount: shortCount,
      marksPerQuestion: 2,
      totalMarks: shortMarks,
    });
  }
  if (broadCount > 0) {
    offlineSlots.push({
      id: 'dist-off-broad',
      questionType: broadType,
      labelBn: broadLabel,
      questionCount: broadCount,
      marksPerQuestion: 5,
      totalMarks: broadMarks,
    });
  }
  return offlineSlots;
}

export function normalizeMarkDistribution(
  slots: MarkDistributionSlot[] | undefined,
  targetMarks: number,
  examType: 'Online' | 'Offline',
  subject = '',
  classGrade?: ClassGrade
): MarkDistributionSlot[] {
  if (!slots || slots.length === 0) {
    return getDefaultMarkDistribution(examType, targetMarks, subject, classGrade);
  }
  const cleaned = slots
    .map((s) => {
      const count = Math.max(0, Math.round(Number(s.questionCount) || 0));
      const mpq = Math.max(1, Math.round(Number(s.marksPerQuestion) || 1));
      return {
        ...s,
        questionCount: count,
        marksPerQuestion: mpq,
        totalMarks: count * mpq,
      };
    })
    .filter((s) => s.questionCount > 0);

  const sum = cleaned.reduce((acc, s) => acc + s.totalMarks, 0);
  if (sum === targetMarks) return cleaned;
  if (sum === 0) return getDefaultMarkDistribution(examType, targetMarks, subject, classGrade);

  // If sum doesn't match targetMarks, scale last/objective slot cleanly to hit exact targetMarks
  const diff = targetMarks - sum;
  const copy = cleaned.map((s) => ({ ...s }));
  const oneMarkSlot = copy.find((s) => s.marksPerQuestion === 1);
  if (oneMarkSlot && oneMarkSlot.questionCount + diff >= 1) {
    oneMarkSlot.questionCount += diff;
    oneMarkSlot.totalMarks = oneMarkSlot.questionCount * oneMarkSlot.marksPerQuestion;
    return copy;
  }
  if (diff > 0) {
    copy.push({
      id: `dist-balance-${Date.now()}`,
      questionType: 'mcq',
      labelBn: 'অতিরিক্ত নৈর্ব্যক্তিক সমন্বয় (MCQ)',
      questionCount: diff,
      marksPerQuestion: 1,
      totalMarks: diff,
    });
    return copy;
  }
  return getDefaultMarkDistribution(examType, targetMarks, subject, classGrade);
}

interface ChapterBlueprintSeed {
  title: string;
  sections: Array<{
    lessonTitle: string;
    topicTitle: string;
    definitions: string[];
    formulas: string[];
    outcome: string;
  }>;
}

const SUBJECT_CHAPTER_TEMPLATES: Record<string, ChapterBlueprintSeed[]> = {
  বাংলা: [
    {
      title: 'গদ্য ও দেশপ্রেমমূলক পাঠ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: মূল পাঠ ও শব্দার্থ অনুশীলন',
          topicTitle: 'প্রমিত উচ্চারণ, শব্দার্থ ও বাক্য গঠন',
          definitions: ['মাতৃভাষা', 'স্বদেশপ্রেম', 'নৈসর্গিক সৌন্দর্য'],
          formulas: [],
          outcome: 'পাঠ্যাংশের মূলভাব ও কঠিন শব্দের সঠিক অর্থ ব্যবহার করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: পাঠ বিশ্লেষণ ও প্রশ্নোত্তর',
          topicTitle: 'সারাংশ ও নৈতিক শিক্ষা',
          definitions: ['সৃজনশীল অনুচ্ছেদ', 'ভাবসম্প্রসারণ'],
          formulas: [],
          outcome: 'গদ্যাংশের মূল শিক্ষা নিজের ভাষায় ব্যাখ্যা করতে পারবে',
        },
      ],
    },
    {
      title: 'পদ্য, ছড়া ও কাব্যপাঠ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: কবিতার মূলভাব ও ছন্দ',
          topicTitle: 'কবি পরিচিতি ও চরণ বিশ্লেষণ',
          definitions: ['ছন্দ ও অন্ত্যমিল', 'কাব্যরস'],
          formulas: [],
          outcome: 'কবিতার মূলভাব ও কবির দৃষ্টিভঙ্গি ব্যাখ্যা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: পদ্যের শব্দভাণ্ডার ও যুক্তবর্ণ',
          topicTitle: 'সমার্থক ও বিপরীতার্থক শব্দ',
          definitions: ['সমার্থক শব্দ', 'বিপরীত শব্দ'],
          formulas: [],
          outcome: 'সঠিক সমার্থক ও বিপরীত শব্দ নির্ণয় করতে পারবে',
        },
      ],
    },
    {
      title: 'বাংলা ব্যাকরণ: ধ্বনি, বর্ণ ও শব্দ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: স্বরধ্বনি, ব্যঞ্জনধ্বনি ও যুক্তাক্ষর',
          topicTitle: 'বর্ণ বিশ্লেষণ ও বানান শুদ্ধিকরণ',
          definitions: ['স্বরবর্ণ', 'ব্যঞ্জনবর্ণ', 'মাত্রা'],
          formulas: ['স্বরবর্ণ ১১টি, ব্যঞ্জনবর্ণ ৩৯টি'],
          outcome: 'প্রমিত বাংলা বানান ও যুক্তাক্ষর সঠিকভাবে লিখতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: পদ প্রকরণ ও লিঙ্গ-বচন',
          topicTitle: 'বিশেষ্য, বিশেষণ, সর্বনাম, অব্যয় ও ক্রিয়া',
          definitions: ['বাক্যের ৫টি পদ', 'একবচন ও বহুবচন'],
          formulas: [],
          outcome: 'বাক্যে বিভিন্ন পদের অবস্থান ও ব্যবহার নির্ণয় করতে পারবে',
        },
      ],
    },
    {
      title: 'ব্যাকরণ: কাল, বিরাম চিহ্ন ও বাক্য রূপান্তর',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: ক্রিয়ার কাল ও বিরাম চিহ্ন',
          topicTitle: 'অতীত, বর্তমান ও ভবিষ্যৎ কাল এবং দাঁড়ি-কমা',
          definitions: ['দাঁড়ি (।)', 'প্রশ্নবোধক (?)', 'বিস্ময়চিহ্ন (!)'],
          formulas: [],
          outcome: 'বিরাম চিহ্নের যথাযথ প্রয়োগ ও কাল পরিবর্তন করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: এক কথায় প্রকাশ ও বাগধারা',
          topicTitle: 'প্রাঞ্জল বাংলা অভিব্যক্তি',
          definitions: ['সংক্ষিপ্ত প্রকাশ', 'বাগধারা'],
          formulas: [],
          outcome: 'রচনা ও অনুচ্ছেদে সুন্দর বাগধারা ব্যবহার করতে পারবে',
        },
      ],
    },
    {
      title: 'নির্মিতি: অনুচ্ছেদ, পত্র ও রচনা',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: আবেদনপত্র ও ব্যক্তিগত পত্র',
          topicTitle: 'পত্রের ৬টি অংশ ও প্রমিত বিন্যাস',
          definitions: ['প্রাপক', 'প্রেরক', 'সম্ভাষণ ও শিরোনাম'],
          formulas: [],
          outcome: 'নিয়ম মেনে প্রধান শিক্ষকের নিকট আবেদনপত্র লিখতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: প্রবন্ধ ও অনুচ্ছেদ রচনা',
          topicTitle: 'তথ্যবহুল ও যুক্তিনির্ভর রচনা কৌশল',
          definitions: ['ভূমিকা', 'মূল বক্তব্য', 'উপসংহার'],
          formulas: [],
          outcome: 'নির্ধারিত বিষয়ে সৃজনশীল অনুচ্ছেদ ও রচনা লিখতে পারবে',
        },
      ],
    },
  ],
  ইংরেজি: [
    {
      title: 'Reading Comprehension & Vocabulary',
      sections: [
        {
          lessonTitle: 'Section A: Seen & Unseen Passage Analysis',
          topicTitle: 'Main Idea, Synonyms & Antonyms',
          definitions: ['Vocabulary in Context', 'Comprehension Skills'],
          formulas: [],
          outcome: 'Identify key details, word meanings and opposite words from text',
        },
        {
          lessonTitle: 'Section B: Spelling, Wh-Questions & Word Formation',
          topicTitle: 'Framing Wh-Questions & Correct Spelling',
          definitions: ['Who, What, Where, When, Why, How'],
          formulas: [],
          outcome: 'Form grammatically accurate Wh-questions and verify spelling',
        },
      ],
    },
    {
      title: 'Parts of Speech, Number & Gender',
      sections: [
        {
          lessonTitle: 'Section A: Noun, Pronoun, Adjective & Verb',
          topicTitle: 'Classification and Sentence Usage',
          definitions: ['Noun (Naming word)', 'Verb (Action word)', 'Adjective'],
          formulas: [],
          outcome: 'Classify parts of speech accurately within sentences',
        },
        {
          lessonTitle: 'Section B: Singular-Plural & Masculine-Feminine',
          topicTitle: 'Rules of -s/-es Pluralization and Gender',
          definitions: ['Singular & Plural', 'Gender Conversion'],
          formulas: [],
          outcome: 'Convert nouns between singular/plural and genders correctly',
        },
      ],
    },
    {
      title: 'Articles, Prepositions & Punctuation',
      sections: [
        {
          lessonTitle: 'Section A: Use of A, An, The & Prepositions',
          topicTitle: 'Vowel/Consonant Sounds and Spatial Prepositions',
          definitions: ['Indefinite Articles (a/an)', 'Definite Article (the)'],
          formulas: ['a + consonant sound, an + vowel sound'],
          outcome: 'Apply articles and prepositions (in, on, at, under) properly',
        },
        {
          lessonTitle: 'Section B: Capitalization & Punctuation Marks',
          topicTitle: 'Full Stop, Comma, Question Mark & Capitals',
          definitions: ['Proper Noun Capitalization', 'Punctuation Rules'],
          formulas: [],
          outcome: 'Rewrite sentences with accurate punctuation and capitalization',
        },
      ],
    },
    {
      title: 'Tense, Right Form of Verbs & Voice',
      sections: [
        {
          lessonTitle: 'Section A: Present, Past & Future Tenses',
          topicTitle: 'Auxiliary Verbs (am/is/are, was/were, shall/will)',
          definitions: ['Tense Structure', 'Subject-Verb Agreement'],
          formulas: ['Subject + V1/V2 + Object'],
          outcome: 'Construct sentences across Simple and Continuous tenses',
        },
        {
          lessonTitle: 'Section B: Affirmative, Negative & Interrogative',
          topicTitle: 'Sentence Transformation Techniques',
          definitions: ['Do/Does/Did Support', 'Modal Auxiliaries'],
          formulas: [],
          outcome: 'Transform assertive sentences into negative and interrogative',
        },
      ],
    },
    {
      title: 'Guided Composition: Paragraph & Application',
      sections: [
        {
          lessonTitle: 'Section A: Paragraph & Short Dialogue Writing',
          topicTitle: 'Structured Topic Sentences & Concluding Lines',
          definitions: ['Topic Sentence', 'Supporting Details'],
          formulas: [],
          outcome: 'Write coherent short paragraphs on familiar topics',
        },
        {
          lessonTitle: 'Section B: Formal Letter & Application Format',
          topicTitle: 'Date, Salutation, Body & Subscription',
          definitions: ['Formal Salutation', 'Leave Application'],
          formulas: [],
          outcome: 'Draft a formal school application with proper formatting',
        },
      ],
    },
  ],
  গণিত: [
    {
      title: 'সংখ্যা, স্থানীয় মান ও মৌলিক সংখ্যাতত্ত্ব',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: সংখ্যা গঠন ও স্থানীয় মান',
          topicTitle: 'একক, দশক, শতক, হাজার ও অযুত',
          definitions: ['স্থানীয় মান', 'প্রকৃত মান', 'বৃহত্তম ও ক্ষুদ্রতম সংখ্যা'],
          formulas: ['১ হাজার = ১০ শতক'],
          outcome: 'সংখ্যার অঙ্কপাতন ও স্থানীয় মান নির্ভুলভাবে নির্ণয় করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: মৌলিক, যৌগিক ও সংখ্যার ক্রম',
          topicTitle: 'ছোট-বড় তুলনা ও বিভাজ্যতা যাচাই',
          definitions: ['মৌলিক সংখ্যা', 'জোড় ও বিজোড় সংখ্যা'],
          formulas: ['সবচেয়ে ছোট মৌলিক সংখ্যা = ২'],
          outcome: 'মৌলিক ও যৌগিক সংখ্যা চিহ্নিত করতে পারবে',
        },
      ],
    },
    {
      title: 'চার প্রক্রিয়া, গুণনীয়ক ও গুণিতক',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: যোগ, বিয়োগ, গুণ ও ভাগ প্রক্রিয়া',
          topicTitle: 'হিসাবের ক্রম ও ঐকিক নিয়ম',
          definitions: ['ভাজ্য', 'ভাজক', 'ভাগফল', 'ভাগশেষ'],
          formulas: ['ভাজ্য = ভাজক × ভাগফল + ভাগশেষ'],
          outcome: 'বাস্তবভিত্তিক চার প্রক্রিয়ার গাণিতিক সমস্যা সমাধান করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: গ.সা.গু ও ল.সা.গু প্রয়োগ',
          topicTitle: 'মৌলিক উৎপাদক ও সাধারণ গুণিতক',
          definitions: ['গ.সা.গু (HCF)', 'ল.সা.গু (LCM)'],
          formulas: ['দুটি সংখ্যার গুণফল = গ.সা.গু × ল.সা.গু'],
          outcome: 'গ.সা.গু ও ল.সা.গু নির্ণয় ও দৈনন্দিন সমস্যায় প্রয়োগ করতে পারবে',
        },
      ],
    },
    {
      title: 'ভগ্নাংশ, দশমিক ও শতকরা হিসাব',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: প্রকৃত, অপ্রকৃত ও মিশ্র ভগ্নাংশ',
          topicTitle: 'সমতুল ভগ্নাংশ ও যোগ-বিয়োগ',
          definitions: ['লব ও হর', 'প্রকৃত ভগ্নাংশ'],
          formulas: ['সমহর বিশিষ্ট ভগ্নাংশে রূপান্তর'],
          outcome: 'ভগ্নাংশের তুলনা ও সরল হিসাব সমাধান করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: শতকরা, লাভ-ক্ষতি ও মুনাফা',
          topicTitle: 'শতকরা হার ও সরল মুনাফার সূত্র',
          definitions: ['শতকরা (%)', 'আসল ও মুনাফা'],
          formulas: ['I = P × r × n'],
          outcome: 'শতকরা ও সরল মুনাফার অঙ্ক সমাধান করতে পারবে',
        },
      ],
    },
    {
      title: 'বীজগণিতীয় রাশি ও সমীকরণ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: চলক, সহগ, সূচক ও সূত্রাবলি',
          topicTitle: 'বর্গ ও মান নির্ণয়ের সূত্র',
          definitions: ['চলক', 'ধ্রুবক', 'সদৃশ পদ'],
          formulas: ['(a + b)² = a² + 2ab + b²', '(a - b)² = a² - 2ab + b²'],
          outcome: 'বীজগণিতীয় সূত্র প্রয়োগ করে রাশির মান নির্ণয় করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: সরল সমীকরণ গঠন ও সমাধান',
          topicTitle: 'অজ্ঞাত রাশি x এর মান নির্ণয়',
          definitions: ['সমীকরণের বীজ', 'বামপক্ষ ও ডানপক্ষ'],
          formulas: ['ax + b = c ⇒ x = (c - b)/a'],
          outcome: 'বাস্তব সমস্যা থেকে সমীকরণ গঠন ও সমাধান করতে পারবে',
        },
      ],
    },
    {
      title: 'জ্যামিতি ও পরিমাপ বিদ্যা',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: রেখা, কোণ, ত্রিভুজ ও চতুর্ভুজ',
          topicTitle: 'সমকোণ, সূক্ষ্মকোণ, স্থূলকোণ ও বৃত্ত',
          definitions: ['সমকোণ = ৯০°', 'ত্রিভুজের তিন কোণের সমষ্টি ১৮০°'],
          formulas: ['বর্গক্ষেত্রের পরিসীমা = ৪ × বাহু', 'বৃত্তের ব্যাস = ২ × ব্যাসার্ধ'],
          outcome: 'জ্যামিতিক চিত্রের বৈশিষ্ট্য ও কোণ নির্ণয় করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: দৈর্ঘ্য, ওজন, ক্ষেত্রফল ও সময় পরিমাপ',
          topicTitle: 'মিটার-সেমি, কেজি-গ্রাম ও আয়তক্ষেত্রের ক্ষেত্রফল',
          definitions: ['ক্ষেত্রফল', 'পরিসীমা'],
          formulas: ['আয়তের ক্ষেত্রফল = দৈর্ঘ্য × প্রস্থ', '১ মিটার = ১০০ সেমি'],
          outcome: 'বিভিন্ন এককে পরিমাপ রূপান্তর ও ক্ষেত্রফল নির্ণয় করতে পারবে',
        },
      ],
    },
  ],
  বিজ্ঞান: [
    {
      title: 'জীব ও আমাদের পরিবেশ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: উদ্ভিদ ও প্রাণীর পারস্পরিক নির্ভরশীলতা',
          topicTitle: 'সালোকসংশ্লেষণ ও খাদ্যশৃঙ্খল',
          definitions: ['সালোকসংশ্লেষণ', 'খাদ্যজাল'],
          formulas: ['CO₂ + H₂O → গ্লুকোজ + O₂'],
          outcome: 'উদ্ভিদ ও প্রাণীর জীবনচক্র ও পরিবেশের ভারসাম্য ব্যাখ্যা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: জীবকোষ ও অনুজীব পরিচিতি',
          topicTitle: 'কোষের অঙ্গাণু ও মাইটোকন্ড্রিয়া',
          definitions: ['নিউক্লিয়াস', 'মাইটোকন্ড্রিয়া', 'প্লাস্টিড'],
          formulas: [],
          outcome: 'উদ্ভিদ কোষ ও প্রাণী কোষের মূল পার্থক্য চিহ্নিত করতে পারবে',
        },
      ],
    },
    {
      title: 'পদার্থ, শক্তি ও গতি',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: পদার্থের অবস্থা ও পরমাণুর ধারণা',
          topicTitle: 'কঠিন, তরল ও বায়বীয় অবস্থার পরিবর্তন',
          definitions: ['অণু', 'পরমাণু', 'তাপমাত্রা'],
          formulas: ['পানির হিমাঙ্ক ০°সে, স্ফুটনাঙ্ক ১০০°সে'],
          outcome: 'পদার্থের ভৌত ও রাসায়নিক পরিবর্তন ব্যাখ্যা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: বল, গতি, কাজ ও শক্তির রূপান্তর',
          topicTitle: 'গতির সমীকরণ ও নিউটনের সূত্র',
          definitions: ['বেগ', 'ত্বরণ', 'নিউটন (বলের একক)'],
          formulas: ['F = ma', 'v = u + at'],
          outcome: 'বল ও গতির সাধারণ গাণিতিক সমস্যা সমাধান করতে পারবে',
        },
      ],
    },
    {
      title: 'পানি, বায়ু ও প্রাকৃতিক সম্পদ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: পানিচক্র ও নিরাপদ পানি সংরক্ষণ',
          topicTitle: 'বাষ্পীভবন, ঘনীভবন ও পানি বিশুদ্ধকরণ',
          definitions: ['পানিচক্র', 'পরিস্রাবণ ও স্ফুটন'],
          formulas: ['পানির সংকেত H₂O'],
          outcome: 'পানি দূষণ রোধ ও বিশুদ্ধ করার কার্যকর উপায় বর্ণনা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: বায়ুর উপাদান ও পরিবেশ সংরক্ষণ',
          topicTitle: 'নাইট্রোজেন, অক্সিজেন ও কার্বন ডাইঅক্সাইড',
          definitions: ['গ্রিনহাউস প্রভাব', 'বায়ুদূষণ'],
          formulas: ['বায়ুতে নাইট্রোজেন ৭৮%, অক্সিজেন ২১%'],
          outcome: 'বায়ুর বিভিন্ন গ্যাসের ভূমিকা ও দূষণ প্রতিরোধের উপায় লিখতে পারবে',
        },
      ],
    },
    {
      title: 'স্বাস্থ্যবিধি, পুষ্টি ও সংক্রামক রোগ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: সুষম খাদ্য ও ভিটামিনের উৎস',
          topicTitle: 'শর্করা, আমিষ, স্নেহ, ভিটামিন ও খনিজ লবণ',
          definitions: ['সুষম খাদ্য', 'অভাবজনিত রোগ'],
          formulas: [],
          outcome: 'খাদ্যের ৬টি উপাদান ও দৈনন্দিন পুষ্টি চাহিদা নির্ণয় করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: সংক্রামক রোগ প্রতিরোধ ও প্রাথমিক চিকিৎসা',
          topicTitle: 'পরিষ্কার-পরিচ্ছন্নতা ও টিকাদান',
          definitions: ['ভাইরাস', 'ব্যাকটেরিয়া', 'রোগ প্রতিরোধ ক্ষমতা'],
          formulas: [],
          outcome: 'সংক্রামক রোগ ছড়ানোর মাধ্যম ও প্রতিরোধ ব্যবস্থা জানতে পারবে',
        },
      ],
    },
    {
      title: 'মহাবিশ্ব, পৃথিবী ও তথ্যপ্রযুক্তি',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: সৌরজগৎ ও পৃথিবীর গতি',
          topicTitle: 'আহ্নিক গতি, বার্ষিক গতি ও ঋতু পরিবর্তন',
          definitions: ['আহ্নিক গতি (২৪ ঘণ্টা)', 'বার্ষিক গতি (৩৬৫ দিন ৬ ঘণ্টা)'],
          formulas: ['আহ্নিক গতির ফলে দিন-রাত হয়'],
          outcome: 'দিন-রাত ও ঋতু পরিবর্তনের বৈজ্ঞানিক কারণ ব্যাখ্যা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: দৈনন্দিন জীবনে বিজ্ঞান ও তথ্যপ্রযুক্তি',
          topicTitle: 'ইন্টারনেট, কম্পিউটার ও বৈজ্ঞানিক যন্ত্রপাতি',
          definitions: ['কম্পিউটার', 'তথ্য সংরক্ষণ'],
          formulas: [],
          outcome: 'আধুনিক প্রযুক্তি ব্যবহারের সঠিক ও নিরাপদ দিক বর্ণনা করতে পারবে',
        },
      ],
    },
  ],
  সমাজ: [
    {
      title: 'আমাদের মুক্তিযুদ্ধ ও গৌরবময় ইতিহাস',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: ১৯৫২-এর ভাষা আন্দোলন ও ১৯৭১-এর মুক্তিযুদ্ধ',
          topicTitle: 'শহীদ দিবস, ২৬শে মার্চ ও ১৬ই ডিসেম্বর',
          definitions: ['মুক্তিবাহিনী', 'বিজয় দিবস'],
          formulas: ['১৯৭১ সালের ১৬ই ডিসেম্বর চূড়ান্ত বিজয় অর্জিত হয়'],
          outcome: 'বাংলাদেশের স্বাধীনতা সংগ্রামের গুরুত্বপূর্ণ তারিখ ও তাৎপর্য জানবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: বীরশ্রেষ্ঠ ও ঐতিহাসিক নিদর্শন',
          topicTitle: 'জাতীয় স্মৃতিসৌধ ও ঐতিহ্য সংরক্ষণ',
          definitions: ['জাতীয় ঐতিহ্য', 'পাহাড়পুর ও মহাস্থানগড়'],
          formulas: [],
          outcome: 'বাংলাদেশের প্রধান ঐতিহাসিক স্থানসমূহের গুরুত্ব বর্ণনা করতে পারবে',
        },
      ],
    },
    {
      title: 'বাংলাদেশের ভূপ্রকৃতি, নদ-নদী ও জলবায়ু',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: নদ-নদী, সমভূমি ও পাহাড়ি অঞ্চল',
          topicTitle: 'পদ্মা, মেঘনা, যমুনা ও করতোয়া নদী',
          definitions: ['নদীমাতৃক দেশ', 'জলবায়ু ও ছয় ঋতু'],
          formulas: [],
          outcome: 'দেশের প্রধান নদ-নদী ও কৃষি অর্থনীতিতে এদের অবদান উল্লেখ করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: প্রাকৃতিক দুর্যোগ ও দুর্যোগ ব্যবস্থাপনা',
          topicTitle: 'বন্যা, ঘূর্ণিঝড় ও খরা মোকাবিলা',
          definitions: ['দুর্যোগ প্রস্তুতি', 'পরিবেশ সুরক্ষা'],
          formulas: [],
          outcome: 'দুর্যোগকালীন করণীয় ও সতর্কতামূলক পদক্ষেপ ব্যাখ্যা করতে পারবে',
        },
      ],
    },
    {
      title: 'নাগরিক অধিকার, দায়িত্ব ও সমাজকল্যাণ',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: শিশু অধিকার ও রাষ্ট্রীয় দায়িত্ব',
          topicTitle: 'শিক্ষা, চিকিৎসা ও সামাজিক শৃঙ্খলা',
          definitions: ['মৌলিক অধিকার', 'নাগরিক কর্তব্য'],
          formulas: [],
          outcome: 'একজন সুনাগরিকের মৌলিক দায়িত্ব ও কর্তব্য অনুসরণ করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: পরিবার, সমাজ ও পারস্পরিক শ্রদ্ধাবোধ',
          topicTitle: 'সম্মিলিত বসবাস ও সহযোগিতা',
          definitions: ['সামাজিক সম্প্রীতি', 'সহনশীলতা'],
          formulas: [],
          outcome: 'সমাজের সবার প্রতি সম্মান ও সহমর্মিতা প্রদর্শন করতে পারবে',
        },
      ],
    },
    {
      title: 'বাংলাদেশের অর্থনীতি: কৃষি, শিল্প ও বাণিজ্য',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: প্রধান কৃষিজ ও রপ্তানি পণ্য',
          topicTitle: 'ধান, পাট, চা ও তৈরি পোশাক শিল্প',
          definitions: ['সোনালি আঁশ (পাট)', 'বৈদেশিক মুদ্রা'],
          formulas: [],
          outcome: 'বাংলাদেশের অর্থনৈতিক উন্নয়নে কৃষি ও শিল্পের ভূমিকা ব্যাখ্যা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: জনসংখ্যা ও মানবসম্পদ উন্নয়ন',
          topicTitle: 'কারিগরি শিক্ষা ও দক্ষ জনশক্তি',
          definitions: ['মানবসম্পদ', 'জনসংখ্যা ঘনত্ব'],
          formulas: [],
          outcome: 'জনসংখ্যাকে জনসম্পদে রূপান্তরের উপায় আলোচনা করতে পারবে',
        },
      ],
    },
  ],
  ইসলাম: [
    {
      title: 'আকাইদ ও ঈমানের মূল বিষয়',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: তাওহীদ, রিসালাত ও আখিরাত',
          topicTitle: 'আল্লাহর গুণবাচক নাম ও কালিমায়ে তাইয়্যেবা',
          definitions: ['তাওহীদ (একত্ববাদ)', 'রিসালাত'],
          formulas: [],
          outcome: 'ঈমানের মৌলিক ভিত্তিসমূহ সঠিকভাবে বর্ণনা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: আসমানি কিতাব ও ফেরেশতাগণের পরিচয়',
          topicTitle: 'চারটি প্রসিদ্ধ আসমানি কিতাব',
          definitions: ['আল-কুরআন', 'তাওরাত, যাবুর, ইনজিল'],
          formulas: [],
          outcome: 'প্রসিদ্ধ আসমানি কিতাব ও নবীগণের নাম জানতে পারবে',
        },
      ],
    },
    {
      title: 'ইবাদত: পবিত্রতা, সালাত ও সাওম',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: ওযু, তায়াম্মুম ও পবিত্রতা (তাহারাত)',
          topicTitle: 'ওযুর ফরয ও সুন্নত নিয়মাবলি',
          definitions: ['ওযুর ফরয ৪টি', 'তাহারাত অর্থ পবিত্রতা'],
          formulas: ['ইসলামের ভিত্তি ৫টি'],
          outcome: 'সঠিক নিয়মে ওযু ও পবিত্রতা অর্জনের গুরুত্ব জানতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: পাঁচ ওয়াক্ত সালাত, যাকাত ও সাওম',
          topicTitle: 'নামাজের রাকাত ও ফরয বিষয়সমূহ',
          definitions: ['ফজর, যোহর, আসর, মাগরিব, এশা', 'রমযানের রোযা'],
          formulas: [],
          outcome: 'পাঁচ ওয়াক্ত সালাতের সময় ও রাকাত সংখ্যা উল্লেখ করতে পারবে',
        },
      ],
    },
    {
      title: 'আখলাক ও সুন্দর চরিত্র গঠন',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: সত্যবাদিতা, আমানত ও পিতা-মাতার সেবা',
          topicTitle: 'উত্তম আচরণ ও সৎকর্ম',
          definitions: ['সিদক (সত্যবাদিতা)', 'আমানতদারিতা'],
          formulas: [],
          outcome: 'দৈনন্দিন জীবনে সত্যবাদিতা ও নৈতিক গুণাবলি চর্চা করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: মন্দ স্বভাব বর্জন ও মানবসেবা',
          topicTitle: 'মিথ্যা, গীবত ও হিংসা পরিহার',
          definitions: ['আখলাকে হামিদাহ', 'ভ্রাতৃত্ববোধ'],
          formulas: [],
          outcome: 'সমাজে শান্তি ও ভ্রাতৃত্ব বজায় রাখার শিক্ষা লাভ করবে',
        },
      ],
    },
    {
      title: 'কুরআন মাজীদ শিক্ষা ও জীবনাদর্শ (সীরাত)',
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: সূরা ফাতিহা, সূরা ইখলাস ও তাজবীদ',
          topicTitle: 'মাখরাজ ও সহীহ কুরআন তিলাওয়াত',
          definitions: ['তাজবীদ', 'মাখরাজ'],
          formulas: ['মাখরাজ মোট ১৭টি'],
          outcome: 'বিশুদ্ধ উচ্চারণে ছোট সূরা ও অর্থ শিখতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: মহানবী (সা.)-এর আদর্শ জীবনচরিত',
          topicTitle: 'আল-আমীন উপাধি ও ক্ষমাশীলতা',
          definitions: ['সীরাতুন্নবী (সা.)', 'হিজরত ও মদীনা সনদ'],
          formulas: [],
          outcome: 'মহানবী (সা.)-এর চরিত্রের আদর্শ অনুসরণে অনুপ্রাণিত হবে',
        },
      ],
    },
  ],
};

function pickTemplateFamily(subject: string): ChapterBlueprintSeed[] {
  const s = (subject || '').toLowerCase();
  if (s.includes('বাংলাদেশ') || s.includes('সমাজ') || s.includes('বিশ্বপরিচয়') || s.includes('বিশ্ব পরিচয়')) {
    return SUBJECT_CHAPTER_TEMPLATES['সমাজ'];
  }
  if (s.includes('বাংলা')) return SUBJECT_CHAPTER_TEMPLATES['বাংলা'];
  if (s.includes('ইংরেজি') || s.includes('english')) return SUBJECT_CHAPTER_TEMPLATES['ইংরেজি'];
  if (s.includes('গণিত') || s.includes('math') || s.includes('জ্যামিতি')) {
    return SUBJECT_CHAPTER_TEMPLATES['গণিত'];
  }
  if (s.includes('ইসলাম') || s.includes('ধর্ম')) return SUBJECT_CHAPTER_TEMPLATES['ইসলাম'];
  if (
    s.includes('বিজ্ঞান') ||
    s.includes('পদার্থ') ||
    s.includes('রসায়ন') ||
    s.includes('বায়োলজি') ||
    s.includes('জীব') ||
    s.includes('physics') ||
    s.includes('chemistry') ||
    s.includes('biology')
  ) {
    return SUBJECT_CHAPTER_TEMPLATES['বিজ্ঞান'];
  }

  // Generic multi-chapter blueprint for ICT / dynamic custom subjects
  return [
    {
      title: `${subject}: মৌলিক ধারণা ও পরিচিতি`,
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: মূল তত্ত্ব ও সংজ্ঞা',
          topicTitle: `${subject} এর প্রারম্ভিক কাঠামো`,
          definitions: [`${subject} এর মৌলিক ধারণা`],
          formulas: [],
          outcome: `${subject} এর মৌলিক পরিভাষা ও নীতি ব্যাখ্যা করতে পারবে`,
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: শ্রেণিবিভাগ ও বৈশিষ্ট্য',
          topicTitle: `${subject} এর প্রকারভেদ`,
          definitions: ['তাত্ত্বিক বৈশিষ্ট্য'],
          formulas: [],
          outcome: 'বিভিন্ন উপাদানের তুলনামূলক বিশ্লেষণ করতে পারবে',
        },
      ],
    },
    {
      title: `${subject}: পদ্ধতি, সূত্র ও ব্যবহারিক প্রয়োগ`,
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: কর্মপদ্ধতি ও মূল নিয়ম',
          topicTitle: `${subject} সমাধানের কৌশল`,
          definitions: ['কার্যপ্রণালি'],
          formulas: [],
          outcome: 'বাস্তব ক্ষেত্রে নির্ধারিত নিয়ম প্রয়োগ করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: ব্যবহারিক উদাহরণ ও বিশ্লেষণ',
          topicTitle: 'সৃজনশীল সমস্যা সমাধান',
          definitions: ['বাস্তব প্রয়োগ'],
          formulas: [],
          outcome: 'উদাহরণের মাধ্যমে বিষয়বস্তু প্রমাণ করতে পারবে',
        },
      ],
    },
    {
      title: `${subject}: আধুনিক প্রযুক্তি ও তথ্যবিশ্লেষণ`,
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: আধুনিক উপাত্ত ও প্রক্রিয়াকরণ',
          topicTitle: 'ডিজিটাল ও বিশ্লেষণী দক্ষতা',
          definitions: ['তথ্য প্রক্রিয়াকরণ'],
          formulas: [],
          outcome: 'তথ্য ও উপাত্ত সঠিকভাবে বিশ্লেষণ করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: নৈতিকতা ও নিরাপদ ব্যবহার',
          topicTitle: 'দায়িত্বশীল প্রয়োগ বিধি',
          definitions: ['নিরাপত্তা ও নৈতিকতা'],
          formulas: [],
          outcome: 'নিরাপদ ও কার্যকর পদ্ধতি অনুসরণ করতে পারবে',
        },
      ],
    },
    {
      title: `${subject}: পূর্ণাঙ্গ মূল্যায়ন ও সমন্বিত অনুশীলন`,
      sections: [
        {
          lessonTitle: 'পরিচ্ছেদ ১: ধারাবাহিক পুনরালোচনা',
          topicTitle: 'গুরুত্বপূর্ণ প্রশ্নোত্তর পর্যালোচনা',
          definitions: ['সারসংক্ষেপ'],
          formulas: [],
          outcome: 'সম্পূর্ণ অধ্যায়ের সমন্বিত জ্ঞান যাচাই করতে পারবে',
        },
        {
          lessonTitle: 'পরিচ্ছেদ ২: উচ্চতর দক্ষতা ও মডেল অনুশীলনী',
          topicTitle: 'বোর্ড ও বৃত্তি মানের প্রশ্ন অনুশীলন',
          definitions: ['উচ্চতর দক্ষতা'],
          formulas: [],
          outcome: 'পরীক্ষার নির্ধারিত সময়ে নির্ভুল উত্তর উপস্থাপন করতে পারবে',
        },
      ],
    },
  ];
}

export function buildDefaultChaptersForSubject(
  classGrade: ClassGrade,
  subject: string,
  dbSyllabusItems: SyllabusItem[] = []
): SyllabusChapter[] {
  const family = pickTemplateFamily(subject);

  const matchingDbItems = dbSyllabusItems.filter((item) => {
    if (item.classGrade !== classGrade) return false;
    const normDb = item.subjectName.toLowerCase();
    const normTarget = subject.toLowerCase();
    return normDb.includes(normTarget) || normTarget.includes(normDb.split('(')[0].trim());
  });

  const chapters: SyllabusChapter[] = family.map((seed, idx) => {
    const chapNo = idx + 1;
    const chapId = `chap-${classGrade.replace(/\s+/g, '').toLowerCase()}-${chapNo}-${subject.slice(0, 3)}`;
    const lessons: SyllabusLesson[] = seed.sections.map((sec, sIdx) => ({
      id: `${chapId}-les-${sIdx + 1}`,
      lessonNo: sIdx + 1,
      title: sec.lessonTitle,
      topics: [
        {
          id: `${chapId}-top-${sIdx + 1}`,
          title: sec.topicTitle,
          subtopics: [sec.lessonTitle, sec.topicTitle],
          definitions: sec.definitions,
          formulas: sec.formulas,
          learningOutcomes: [sec.outcome],
          examSuitability: 'High',
          testedCount: 0,
        },
      ],
    }));

    return {
      id: chapId,
      chapterNo: chapNo,
      title: `${subject} — ${seed.title}`,
      estimatedPeriods: 4 + (idx % 2),
      testedCount: 0,
      lessons,
    };
  });

  // Merge any extra chapter from db SyllabusItem if it adds a distinct chapter topic
  matchingDbItems.forEach((dbItem, mIdx) => {
    if (dbItem.chapter && !chapters.some((c) => c.title.includes(dbItem.chapter))) {
      const nextNo = chapters.length + 1;
      const chapId = `chap-db-${dbItem.id}-${mIdx}`;
      chapters.push({
        id: chapId,
        chapterNo: nextNo,
        title: dbItem.chapter,
        estimatedPeriods: 5,
        testedCount: 0,
        lessons: [
          {
            id: `${chapId}-les-1`,
            lessonNo: 1,
            title: `পরিচ্ছেদ ১: ${dbItem.term} নির্ধারিত পাঠ`,
            topics: (dbItem.topics.length > 0 ? dbItem.topics : [dbItem.chapter]).map((t, tIdx) => ({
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
    }
  });

  return chapters;
}

/**
 * Generates an authentic, curriculum-specific question anchored directly to a specific
 * syllabus chapter & section (অধ্যায় ও পরিচ্ছেদ) when the bank lacks one for that slot.
 */
export function synthesizeChapterQuestion(params: {
  classGrade: ClassGrade;
  subject: string;
  chapter: SyllabusChapter;
  lesson: SyllabusLesson;
  topicTitle: string;
  questionType: QuestionType;
  examFormat: QuestionExamFormat;
  marks: number;
  slotIndex: number;
  definitions?: string[];
  formulas?: string[];
  learningOutcome?: string;
}): QuestionItem {
  const {
    classGrade,
    subject,
    chapter,
    lesson,
    topicTitle,
    questionType,
    examFormat,
    marks,
    slotIndex,
    definitions = [],
    formulas = [],
    learningOutcome = '',
  } = params;

  const isEnglish = subject.toLowerCase().includes('ইংরেজি') || subject.toLowerCase().includes('english');
  const isMath =
    subject.toLowerCase().includes('গণিত') ||
    subject.toLowerCase().includes('math') ||
    subject.toLowerCase().includes('জ্যামিতি');

  const keyConcept = definitions[slotIndex % Math.max(1, definitions.length)] || topicTitle;
  const formulaHint = formulas[slotIndex % Math.max(1, formulas.length)] || '';
  const cleanChapTitle = chapter.title.replace(/^অধ্যায়\s*[০-৯0-9]+[:\s—-]*/i, '').trim();
  const sectionLabel = lesson.title || `পরিচ্ছেদ ${toBnNumber(lesson.lessonNo)}`;
  const gradeLabelBn: Record<ClassGrade, string> = {
    'Class Three': '৩য় শ্রেণি',
    'Class Four': '৪র্থ শ্রেণি',
    'Class Five': '৫ম শ্রেণি',
    'Class Six': '৬ষ্ঠ শ্রেণি',
    'Class Seven': '৭ম শ্রেণি',
    'Class Eight': '৮ম শ্রেণি',
    'Class Nine': '৯ম শ্রেণি',
    'Class Ten': '১০ম শ্রেণি',
  };
  const gBn = gradeLabelBn[classGrade] || classGrade;

  let questionText = '';
  let options: string[] | undefined;
  let correctAnswer = '';
  let explanation = '';
  let diagramUrl: string | undefined;

  if (questionType === 'mcq' || questionType === 'word_meaning') {
    if (isEnglish) {
      const variants = [
        {
          q: `[Ch ${chapter.chapterNo}: ${cleanChapTitle}] In "${sectionLabel}", what is the primary focus of "${topicTitle}"?`,
          opts: [
            keyConcept,
            'Unrelated historical dates only',
            'Random numerical guessing',
            'None of these rules apply',
          ],
          ans: keyConcept,
          exp: `Under ${sectionLabel}, students master ${keyConcept} (${learningOutcome || topicTitle}).`,
        },
        {
          q: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Choose the correct concept covered in ${classGrade} English (${topicTitle}):`,
          opts: [
            'Ignoring sentence agreement',
            learningOutcome || keyConcept,
            'Mixing unrelated tenses',
            'Skipping punctuation rules',
          ],
          ans: learningOutcome || keyConcept,
          exp: `${learningOutcome || keyConcept} is a core objective of Chapter ${chapter.chapterNo}.`,
        },
        {
          q: `[Ch ${chapter.chapterNo}] Which grammatical/reading principle matches "${keyConcept}" in ${sectionLabel}?`,
          opts: [
            'Accurate contextual application',
            'Omitting subject and predicate',
            'Arbitrary spelling change',
            'Non-standard abbreviation',
          ],
          ans: 'Accurate contextual application',
          exp: `Mastery of ${keyConcept} ensures accurate contextual English usage.`,
        },
      ];
      const pick = variants[slotIndex % variants.length];
      questionText = pick.q;
      options = pick.opts;
      correctAnswer = pick.ans;
      explanation = pick.exp;
    } else if (isMath && formulaHint) {
      const variants = [
        {
          q: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] "${topicTitle}" অনুযায়ী সঠিক সূত্র বা গাণিতিক সম্পর্ক কোনটি?`,
          opts: [
            formulaHint,
            `${keyConcept} সবসময় শূন্য হয়`,
            'মান নির্ণয়ে কোনো এককের প্রয়োজন নেই',
            'উল্লিখিত কোনটিই সঠিক নয়',
          ],
          ans: formulaHint,
          exp: `${sectionLabel}-এ নির্ধারিত প্রমিত গাণিতিক সম্পর্ক হলো: ${formulaHint}।`,
        },
        {
          q: `[অধ্যায় ${toBnNumber(chapter.chapterNo)}: ${cleanChapTitle}] ${gBn} গণিতের "${keyConcept}" ধারণায় কোনটি নির্ভুল?`,
          opts: [
            formulaHint,
            'অজ্ঞাত রাশির মান সর্বদা ঋণাত্মক',
            'গুণ ও ভাগ পরস্পর অভিন্ন প্রক্রিয়া',
            'ভগ্নাংশের হর সর্বদা শূন্য থাকে',
          ],
          ans: formulaHint,
          exp: `সঠিক গাণিতিক বিধি অনুযায়ী ${formulaHint} প্রযোজ্য।`,
        },
      ];
      const pick = variants[slotIndex % variants.length];
      questionText = pick.q;
      options = pick.opts;
      correctAnswer = pick.ans;
      explanation = pick.exp;
    } else {
      const variants = [
        {
          q: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] "${cleanChapTitle}" অধ্যায়ে "${topicTitle}" এর মূল আলোচ্য বিষয় কোনটি?`,
          opts: [
            keyConcept,
            'সম্পূর্ণ অপ্রাসঙ্গিক বিষয়বস্তু',
            'কেবলমাত্র মুখস্থ তারিখ তালিকা',
            'উপরের কোনোটিই নয়',
          ],
          ans: keyConcept,
          exp: `অধ্যায় ${toBnNumber(chapter.chapterNo)} (${sectionLabel})-এর প্রধান আলোচ্য ধারণা হলো "${keyConcept}"।`,
        },
        {
          q: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] ${subject} বিষয়ের "${keyConcept}" পাঠ থেকে শিক্ষার্থীরা কোন দক্ষতা অর্জন করে?`,
          opts: [
            'মূল পাঠের সাথে সম্পর্কহীন অনুমান',
            learningOutcome || `${topicTitle} সম্পর্কিত নির্ভুল বিশ্লেষণ`,
            'বিষয়বস্তু পরিহার করার কৌশল',
            'কোনো শিক্ষণফল নির্ধারিত নয়',
          ],
          ans: learningOutcome || `${topicTitle} সম্পর্কিত নির্ভুল বিশ্লেষণ`,
          exp: `সিলেবাসের ${sectionLabel} অনুসারে এটি একটি আবশ্যিক শিখনফল।`,
        },
        {
          q: `[অধ্যায় ${toBnNumber(chapter.chapterNo)}] "${topicTitle}" পরিচ্ছেদে নিচের কোনটি সঠিকভাবে প্রযোজ্য?`,
          opts: [
            `${keyConcept} ও এর প্রমিত প্রয়োগ`,
            'অসম্পূর্ণ ও ভ্রান্ত তথ্য বিশ্লেষণ',
            'প্রাসঙ্গিক সূত্র বর্জন',
            'সকল বিকল্প অসত্য',
          ],
          ans: `${keyConcept} ও এর প্রমিত প্রয়োগ`,
          exp: `${sectionLabel}-এ "${keyConcept}" বিষয়ের প্রমিত প্রয়োগ শেখানো হয়েছে।`,
        },
      ];
      const pick = variants[slotIndex % variants.length];
      questionText = pick.q;
      options = pick.opts;
      correctAnswer = pick.ans;
      explanation = pick.exp;
    }
  } else if (questionType === 'true_false') {
    const isTrueStatement = slotIndex % 3 !== 2;
    if (isEnglish) {
      questionText = isTrueStatement
        ? `[Ch ${chapter.chapterNo} · ${sectionLabel}] "${keyConcept}" is an essential learning point of "${topicTitle}" — True or False?`
        : `[Ch ${chapter.chapterNo} · ${sectionLabel}] "${topicTitle}" has no relation to "${keyConcept}" in ${classGrade} English — True or False?`;
      correctAnswer = isTrueStatement ? 'সত্য' : 'মিথ্যা';
      explanation = isTrueStatement
        ? `Yes, ${keyConcept} is explicitly taught under ${sectionLabel}.`
        : `This statement is false because ${keyConcept} is directly included in ${sectionLabel}.`;
    } else {
      questionText = isTrueStatement
        ? `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] ${subject}-এর "${cleanChapTitle}" অধ্যায়ে "${keyConcept}" একটি গুরুত্বপূর্ণ বিষয়বস্তু — উক্তিটি সত্য না মিথ্যা?`
        : `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] "${topicTitle}" পরিচ্ছেদের সাথে "${keyConcept}" ধারণার কোনো সম্পর্ক নেই — উক্তিটি সত্য না মিথ্যা?`;
      correctAnswer = isTrueStatement ? 'সত্য' : 'মিথ্যা';
      explanation = isTrueStatement
        ? `হ্যাঁ, ${sectionLabel}-এর মূল পাঠ্যসূচিতে "${keyConcept}" অন্তর্ভুক্ত রয়েছে।`
        : `মিথ্যা; "${keyConcept}" সরাসরি অধ্যায় ${toBnNumber(chapter.chapterNo)}-এর অন্তর্ভুক্ত বিষয়।`;
    }
  } else if (questionType === 'fill_in_blank' || questionType === 'fill_in_the_blanks') {
    if (isEnglish) {
      questionText = `[Ch ${chapter.chapterNo} · ${sectionLabel}] In Chapter ${chapter.chapterNo} (${cleanChapTitle}), the core grammar/reading topic "${topicTitle}" centers on _____ .`;
      correctAnswer = keyConcept;
      explanation = `Exact concept from ${sectionLabel}: ${keyConcept}.`;
    } else {
      questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] "${cleanChapTitle}" অধ্যায়ের অন্যতম মৌলিক বিষয় হলো _____।`;
      correctAnswer = keyConcept;
      explanation = `${sectionLabel} অনুসারে সঠিক শূন্যস্থানের শব্দটি হলো "${keyConcept}"।`;
    }
  } else if (questionType === 'very_short') {
    if (isEnglish) {
      questionText = `[Ch ${chapter.chapterNo} · ${sectionLabel}] Answer in one sentence: What is the core idea of "${keyConcept}" in "${topicTitle}"?`;
      correctAnswer = `${keyConcept}: ${learningOutcome || topicTitle}`;
      explanation = `Award ${marks} mark for a concise, exact one-sentence answer.`;
    } else {
      questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] এক কথায় বা এক বাক্যে উত্তর দাও: "${keyConcept}" বলতে কী বোঝায়?`;
      correctAnswer = `${keyConcept}: ${learningOutcome || formulaHint || topicTitle}`;
      explanation = `সঠিক সংজ্ঞা বা মূল তথ্য এক বাক্যে লিখলে পূর্ণ ${toBnNumber(marks)} নম্বর প্রাপ্য।`;
    }
  } else if (questionType === 'short_answer') {
    if (isEnglish) {
      questionText = `[Ch ${chapter.chapterNo} · ${sectionLabel}] Briefly explain "${keyConcept}" with an example based on "${topicTitle}".`;
      correctAnswer = `${keyConcept}: ${learningOutcome || topicTitle}`;
      explanation = `Award ${marks} marks for clear explanation and 1 accurate example.`;
    } else {
      questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] "${keyConcept}" বলতে কী বোঝায়? "${topicTitle}" আলোকে সংক্ষেপে উদাহরণসহ লিখ।`;
      correctAnswer = `${keyConcept}: ${learningOutcome || formulaHint || topicTitle}`;
      explanation = `মূল সংজ্ঞা ও একটি উপযুক্ত উদাহরণ লিখলে পূর্ণ ${toBnNumber(marks)} নম্বর প্রাপ্য।`;
    }
  } else if (questionType === 'geometry_draw' || questionType === 'geometry_drawing') {
    const isPrimaryGrade =
      classGrade === 'Class Three' || classGrade === 'Class Four' || classGrade === 'Class Five';
    const makeSvgDataUri = (inner: string) =>
      `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 135" width="220" height="135"><rect width="220" height="135" fill="#ffffff"/>${inner}</svg>`
      )}`;

    if (isPrimaryGrade) {
      const primaryShapes = [
        {
          qBn: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] জ্যামিতি (${gBn}): চিত্রসহ সমকোণ, সূক্ষ্মকোণ ও স্থূলকোণের সংজ্ঞা লেখ এবং এদের অন্তত ২টি পার্থক্য উল্লেখ কর।`,
          qEn: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Geometry: Draw a right angle, acute angle, and obtuse angle and write their definitions.`,
          ansBn: 'সমকোণ = ৯০°, সূক্ষ্মকোণ < ৯০°, এবং ৯০° < স্থূলকোণ < ১৮০°। স্কেল ও চাঁদার সাহায্যে চিহ্নিত চিত্র অঙ্কন করতে হবে।',
          svg: makeSvgDataUri(
            '<line x1="25" y1="100" x2="85" y2="100" stroke="#0f172a" stroke-width="2"/><line x1="25" y1="100" x2="25" y2="40" stroke="#0f172a" stroke-width="2"/><rect x="25" y="88" width="12" height="12" fill="none" stroke="#0f172a" stroke-width="1.5"/><text x="20" y="118" font-size="11" fill="#0f172a">৯০° সমকোণ</text><line x1="125" y1="100" x2="195" y2="100" stroke="#0f172a" stroke-width="2"/><line x1="125" y1="100" x2="178" y2="48" stroke="#0f172a" stroke-width="2"/><text x="125" y="118" font-size="11" fill="#0f172a">সূক্ষ্মকোণ</text>'
          ),
        },
        {
          qBn: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] জ্যামিতি (${gBn}): একটি আয়ত এবং একটি বর্গের চিহ্নিত চিত্র এঁকে প্রতিটির ৩টি করে বৈশিষ্ট্য লেখ।`,
          qEn: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Geometry: Draw a labeled rectangle and square and list 3 properties of each.`,
          ansBn: 'আয়তের বিপরীত বাহুগুলো সমান ও সমান্তরাল এবং প্রতিটি কোণ ৯০°; বর্গের চারটি বাহুই সমান এবং চারটি কোণই সমকোণ।',
          svg: makeSvgDataUri(
            '<rect x="20" y="35" width="85" height="55" fill="none" stroke="#0f172a" stroke-width="2"/><text x="45" y="108" font-size="11" fill="#0f172a">আয়ত</text><rect x="135" y="32" width="58" height="58" fill="none" stroke="#0f172a" stroke-width="2"/><text x="152" y="108" font-size="11" fill="#0f172a">বর্গ</text>'
          ),
        },
        {
          qBn: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] জ্যামিতি (${gBn}): ৩ সে.মি. ব্যাসার্ধবিশিষ্ট একটি বৃত্ত এঁকে এর কেন্দ্র, ব্যাসার্ধ, ব্যাস ও জ্যা চিহ্নিত কর।`,
          qEn: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Geometry: Draw a circle of radius 3 cm and label center, radius, diameter, and chord.`,
          ansBn: 'কম্পাসের সাহায্যে O কেন্দ্রবিশিষ্ট ৩ সে.মি. ব্যাসার্ধের বৃত্ত এঁকে ব্যাসার্ধ (OA), ব্যাস (AB = ৬ সে.মি.) ও জ্যা (CD) চিহ্নিত করতে হবে।',
          svg: makeSvgDataUri(
            '<circle cx="110" cy="68" r="44" fill="none" stroke="#0f172a" stroke-width="2"/><circle cx="110" cy="68" r="2.5" fill="#0f172a"/><line x1="66" y1="68" x2="154" y2="68" stroke="#0f172a" stroke-width="1.5"/><line x1="78" y1="38" x2="142" y2="38" stroke="#0f172a" stroke-width="1.5" stroke-dasharray="3,2"/><text x="106" y="62" font-size="11" fill="#0f172a">O</text><text x="54" y="71" font-size="11" fill="#0f172a">A</text><text x="158" y="71" font-size="11" fill="#0f172a">B</text>'
          ),
        },
      ];
      const pick = primaryShapes[slotIndex % primaryShapes.length];
      questionText = isEnglish ? pick.qEn : pick.qBn;
      correctAnswer = pick.ansBn;
      diagramUrl = pick.svg;
      explanation = `সঠিক পরিমাপ ও পরিচ্ছন্ন চিহ্নিত চিত্র অঙ্কনের জন্য পূর্ণ ${toBnNumber(marks)} নম্বর।`;
    } else {
      const secondaryGeo = [
        {
          qBn: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] জ্যামিতি (উপপাদ্য — ${gBn}): প্রমাণ কর যে, △ABC-এর তিন কোণের সমষ্টি দুই সমকোণ (∠A + ∠B + ∠C = ১৮০°)। (${topicTitle})`,
          qEn: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Geometry (Theorem): Prove that the sum of the three angles of △ABC is equal to two right angles (180°).`,
          ansBn: 'বিশেষ নির্বচন: মনে করি △ABC একটি ত্রিভুজ। অঙ্কন: BC বাহুকে D পর্যন্ত বর্ধিত করি এবং C বিন্দু দিয়ে AB-এর সমান্তরাল CE রেখা আঁকি। প্রমাণ: একান্তর কোণ ও অনুরূপ কোণের সমতা থেকে ∠A + ∠B + ∠C = ১৮০°।',
          svg: makeSvgDataUri(
            '<polygon points="65,30 30,105 145,105" fill="none" stroke="#0f172a" stroke-width="2"/><line x1="145" y1="105" x2="195" y2="105" stroke="#0f172a" stroke-width="1.5"/><line x1="145" y1="105" x2="178" y2="35" stroke="#0f172a" stroke-width="1.5" stroke-dasharray="4,2"/><text x="61" y="24" font-size="11" fill="#0f172a">A</text><text x="19" y="114" font-size="11" fill="#0f172a">B</text><text x="142" y="120" font-size="11" fill="#0f172a">C</text><text x="192" y="118" font-size="11" fill="#0f172a">D</text><text x="180" y="35" font-size="11" fill="#0f172a">E</text>'
          ),
        },
        {
          qBn: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] জ্যামিতি (সম্পাদ্য — ${gBn}): একটি ত্রিভুজের ভূমি ৬ সে.মি., ভূমি সংলগ্ন একটি কোণ ৬০° এবং অপর দুই বাহুর সমষ্টি ৯ সে.মি. দেওয়া আছে। অঙ্কনের বিবরণসহ ত্রিভুজটি আঁক।`,
          qEn: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Geometry (Construction): Construct a triangle given base 6 cm, base angle 60°, and sum of other two sides 9 cm, with steps of construction.`,
          ansBn: 'বিশেষ নির্বচন ও অঙ্কন: রুলার-কম্পাসের সাহায্যে BC = ৬ সে.মি. নিয়ে ∠CBF = ৬০° আঁকি, BF থেকে BD = ৯ সে.মি. কেটে CD যোগ করে লম্বদ্বিখণ্ডক দিয়ে A বিন্দু নির্ণয় করি।',
          svg: makeSvgDataUri(
            '<polygon points="95,35 45,105 165,105" fill="none" stroke="#0f172a" stroke-width="2"/><line x1="95" y1="35" x2="118" y2="20" stroke="#0f172a" stroke-width="1.5" stroke-dasharray="3,2"/><text x="91" y="50" font-size="11" fill="#0f172a">A</text><text x="36" y="115" font-size="11" fill="#0f172a">B</text><text x="165" y="115" font-size="11" fill="#0f172a">C</text><text x="58" y="99" font-size="10" fill="#0f172a">৬০°</text>'
          ),
        },
        {
          qBn: `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] জ্যামিতি (${gBn} · ${cleanChapTitle}): প্রমাণ কর যে, O কেন্দ্রবিশিষ্ট বৃত্তের ব্যাস ভিন্ন কোনো জ্যা AB-এর মধ্যবিন্দু M হলে OM ⊥ AB।`,
          qEn: `[Ch ${chapter.chapterNo} · ${sectionLabel}] Geometry: Prove that the line segment joining the center O of a circle to the midpoint M of chord AB is perpendicular to AB.`,
          ansBn: 'অঙ্কন: O, A এবং O, B যোগ করি। প্রমাণ: △OAM ≅ △OBM (বাহু-বাহু-বাহু সর্বসমতা) থেকে ∠OMA = ∠OMB = ৯০°, সুতরাং OM ⊥ AB।',
          svg: makeSvgDataUri(
            '<circle cx="110" cy="66" r="46" fill="none" stroke="#0f172a" stroke-width="2"/><circle cx="110" cy="66" r="2.5" fill="#0f172a"/><line x1="72" y1="92" x2="148" y2="92" stroke="#0f172a" stroke-width="2"/><line x1="110" y1="66" x2="110" y2="92" stroke="#0f172a" stroke-width="1.5"/><line x1="110" y1="66" x2="72" y2="92" stroke="#0f172a" stroke-width="1.2" stroke-dasharray="3,2"/><line x1="110" y1="66" x2="148" y2="92" stroke="#0f172a" stroke-width="1.2" stroke-dasharray="3,2"/><text x="106" y="59" font-size="11" fill="#0f172a">O</text><text x="61" y="96" font-size="11" fill="#0f172a">A</text><text x="152" y="96" font-size="11" fill="#0f172a">B</text><text x="106" y="106" font-size="11" fill="#0f172a">M</text>'
          ),
        },
      ];
      const pick = secondaryGeo[slotIndex % secondaryGeo.length];
      questionText = isEnglish ? pick.qEn : pick.qBn;
      correctAnswer = pick.ansBn;
      diagramUrl = pick.svg;
      explanation = `চিত্র অঙ্কন, বিশেষ নির্বচন ও যুক্তিযুক্ত প্রমাণের ধাপগুলোর জন্য পূর্ণ ${toBnNumber(marks)} নম্বর।`;
    }
  } else {
    // Broad creative / creative_stem / structured math & science CQ vs Descriptive/Broad questions
    const splitCreativeMarks = (total: number): [number, number, number, number] => {
      const m = Math.max(4, Math.round(total));
      if (m === 10) return [1, 2, 3, 4];
      if (m === 8) return [1, 2, 2, 3];
      if (m === 6) return [1, 1, 2, 2];
      if (m === 5) return [1, 1, 1, 2];
      if (m === 4) return [1, 1, 1, 1];
      const k = 1;
      const kh = Math.max(1, Math.round(m * 0.2));
      const g = Math.max(1, Math.round(m * 0.3));
      const gh = Math.max(1, m - k - kh - g);
      return [k, kh, g, gh];
    };

    const isStructuredCq =
      questionType === 'creative' ||
      questionType === 'creative_stem' ||
      ((questionType === 'math_problem' ||
        questionType === 'physics_math' ||
        questionType === 'chemistry_reaction') &&
        marks >= 4);

    if (isStructuredCq) {
      const [m1, m2, m3, m4] = splitCreativeMarks(marks);
      const actors = ['রাফি', 'মীনা', 'সাকিব', 'তাসনিম', 'নাফিস', 'আয়েশা', 'তানহা', 'রাহুল'];
      const actor = actors[slotIndex % actors.length];
      const partner = actors[(slotIndex + 3) % actors.length];
      const normSub = subject.toLowerCase();
      const isScience =
        /বিজ্ঞান|science|পদার্থ|physics|রসায়ন|chemistry|জীববিজ্ঞান|biology/.test(normSub);
      const isIct = /আইসিটি|তথ্য|ict|computer/.test(normSub);
      const isSocial = /সমাজ|বাংলাদেশ|বিশ্বপরিচয়|ইতিহাস|ভূগোল|পৌরনীতি|অর্থনীতি|bgs/.test(normSub);
      const isReligion = /ধর্ম|ইসলাম|হিন্দু|নৈতিক|আরবি/.test(normSub);

      let stemText = '';
      let subQuestions: QuestionItem['subQuestions'] = [];

      if (isEnglish) {
        const engScenarios = [
          `At Green Valley School, ${actor} prepared a wall-magazine article on "${cleanChapTitle}" highlighting practical uses of "${topicTitle}" and key rules around "${keyConcept}". ${partner} reviewed the draft and noticed ${learningOutcome ? `how "${learningOutcome}" helps learners avoid common mistakes` : `two contrasting examples that sparked a lively classroom discussion`}.`,
          `During an inter-class communication workshop on "${cleanChapTitle}", ${actor} shared a short case note about "${topicTitle}". Comparing the notes with ${partner}'s summary showed clear evidence of how "${keyConcept}" shapes effective meaning in real-world writing.`,
        ];
        stemText = `Stimulus [Ch ${chapter.chapterNo} · ${sectionLabel}]:\n${engScenarios[slotIndex % engScenarios.length]}`;
        subQuestions = [
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-a`,
            label: 'a',
            text: `What is meant by "${keyConcept}"?`,
            marks: m1,
            correctAnswer: `${keyConcept} is a foundational concept in "${cleanChapTitle}" (${topicTitle}) governing accurate expression.`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-b`,
            label: 'b',
            text: `Why is "${topicTitle}" essential for mastering "${cleanChapTitle}"? Explain in 2–3 sentences.`,
            marks: m2,
            correctAnswer: `${learningOutcome || `${topicTitle} strengthens grammatical precision and reading clarity`}, helping learners structure ideas coherently.`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-c`,
            label: 'c',
            text: `Based on the stimulus, explain how ${actor} can apply "${keyConcept}" to improve the passage in "${topicTitle}".`,
            marks: m3,
            correctAnswer: `Identify ${actor}'s focus on ${keyConcept} in the scenario, then apply the textbook rule of ${topicTitle} with a concrete rewritten example.`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-d`,
            label: 'd',
            text: `Evaluate ${partner}'s observation and justify why combining textual rules from "${cleanChapTitle}" leads to higher accuracy.`,
            marks: m4,
            correctAnswer: `Compare the two perspectives, analyze textual correctness using ${topicTitle}, and conclude with a reasoned justification.`,
          },
        ];
      } else if (isMath) {
        const valA = 14 + ((slotIndex * 5) % 18);
        const valB = 6 + ((slotIndex * 3) % 11);
        const valC = valA + valB;
        const mathStems = [
          `শ্রেণির ব্যবহারিক গণিত প্রকল্পে ${actor} "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" বিষয়ক দুটি উপাত্ত যথাক্রমে ${toBnNumber(valA)} এবং ${toBnNumber(valB)} সংগ্রহ করে (যেখানে সমষ্টি ${toBnNumber(valC)})। ${formulaHint ? `ফলাফল বিশ্লেষণে সে প্রমিত সূত্র "${formulaHint}" ব্যবহার করে` : `হিসাবে সে "${keyConcept}"-এর নিয়ম অনুসরণ করে`}। অপরদিকে ${partner} ভিন্ন একটি ধাপে উক্ত উপাত্তের তুলনামূলক মান যাচাই করে।`,
          `${partner} ও ${actor} বিদ্যালয়ের বার্ষিক গণিত অলিম্পিয়াড প্রস্তুতিতে "${cleanChapTitle}"-এর "${topicTitle}" থেকে ${toBnNumber(valA)} একক ও ${toBnNumber(valB)} একক বিশিষ্ট একটি গাণিতিক সম্পর্ক পর্যালোচনা করছে। ${formulaHint ? `তারা সমীকরণ ও সূত্র "${formulaHint}" প্রয়োগ করে` : `তারা "${keyConcept}" অনুযায়ী অনুপাত ও সম্পর্ক নির্ণয় করে`}।`,
        ];
        stemText = `উদ্দীপক [অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}]:\n${mathStems[slotIndex % mathStems.length]}`;
        subQuestions = [
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-k`,
            label: 'ক',
            text: `"${keyConcept}" কাকে বলে বা এর মৌলিক গাণিতিক সূত্রটি লেখ।`,
            marks: m1,
            correctAnswer: formulaHint
              ? `${keyConcept}-এর প্রমিত সূত্র হলো: ${formulaHint}।`
              : `${keyConcept} হলো "${cleanChapTitle}" অধ্যায়ের মৌলিক গাণিতিক ধারণা।`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-kh`,
            label: 'খ',
            text: `"${topicTitle}" সমস্যা সমাধানে ${formulaHint ? `"${formulaHint}" সম্পর্কটির` : `"${keyConcept}" বিধির`} প্রয়োগযোগ্যতা একটি ছোট উদাহরণসহ ব্যাখ্যা কর।`,
            marks: m2,
            correctAnswer: `প্রথমে নিয়মটি বিবৃত করতে হবে (১ নম্বর), অতঃপর একটি সংখ্যাগত উদাহরণের মাধ্যমে ধাপটি প্রদর্শন করতে হবে (১ নম্বর)।`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-g`,
            label: 'গ',
            text: `উদ্দীপকে প্রদত্ত মান ${toBnNumber(valA)} ও ${toBnNumber(valB)} ব্যবহার করে "${topicTitle}"-এর নিয়ম অনুযায়ী মূল মান নির্ণয় কর।`,
            marks: m3,
            correctAnswer: `প্রদত্ত মান ${toBnNumber(valA)} ও ${toBnNumber(valB)} থেকে সূত্র ${formulaHint || keyConcept} প্রয়োগ করে ধাপভিত্তিক নির্ভুল মান নির্ণয়।`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-gh`,
            label: 'ঘ',
            text: `উদ্দীপকে ${actor} ও ${partner}-এর যাচাইকৃত ফলাফল বিশ্লেষণ কর এবং উপাত্ত পরিবর্তন হলে ফলাফলের কীরূপ পরিবর্তন ঘটে তা যুক্তিসহ প্রমাণ কর।`,
            marks: m4,
            correctAnswer: `উভয় পদ্ধতির তুলনামূলক গাণিতিক যাচাই (২ নম্বর) এবং প্রদত্ত শর্তে সিদ্ধান্ত প্রমাণ ও সাধারণীকরণ (২ নম্বর)।`,
          },
        ];
      } else {
        const subjectStems = isScience
          ? [
              `বিজ্ঞান গবেষণাগারে ${actor} "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" বিষয়টি পরীক্ষার জন্য দুটি ভিন্ন নমুনায় "${keyConcept}"-এর প্রভাব পর্যবেক্ষণ করে। পরীক্ষণে দেখা যায়, ${learningOutcome || `উপযুক্ত পরিবেশে "${topicTitle}"-এর কার্যকর পরিবর্তন ঘটে`}। সহপাঠী ${partner} পর্যবেক্ষণলব্ধ তথ্যগুলো সারণিতে লিপিবদ্ধ করে সিদ্ধান্তে পৌঁছায়।`,
              `দৈনন্দিন জীবনে বিজ্ঞানের প্রয়োগ বুঝতে গিয়ে ${partner} দেখে তার এলাকার পরিবেশে "${topicTitle}" সংক্রান্ত একটি সমস্যা তৈরি হয়েছে। সে পাঠ্যবইয়ের "${cleanChapTitle}" অধ্যায়ের "${keyConcept}" ধারণাটি কাজে লাগিয়ে কারণ অনুসন্ধান করে এবং ${actor}-এর সাথে আলোচনা করে সমাধানের উপায় নির্ধারণ করে।`,
            ]
          : isIct
            ? [
                `একটি শিক্ষা প্রতিষ্ঠানের ডিজিটাল ল্যাবে ${actor} ও ${partner} "${cleanChapTitle}"-এর অধীনে "${topicTitle}" ব্যবহার করে ডেটা ও তথ্য প্রক্রিয়াকরণ করছে। কাজের সময় "${keyConcept}" যথাযথভাবে প্রয়োগ করায় ত্রুটি কমে যায় এবং ${learningOutcome || 'কাজের গতি ও নিরাপত্তা উল্লেখযোগ্যভাবে বৃদ্ধি পায়'}।`,
              ]
            : isSocial || isReligion
              ? [
                  `বার্ষিক শিক্ষামূলক সেমিনারে ${actor} "${cleanChapTitle}" অধ্যায়ের আলোকে সমাজ ও ব্যক্তি জীবনে "${topicTitle}"-এর প্রভাব নিয়ে একটি প্রতিবেদন উপস্থাপন করে। সেখানে "${keyConcept}"-এর বাস্তব গুরুত্ব তুলে ধরা হয়। ${partner} উক্ত তথ্যের সাথে পাঠ্যবইয়ের নৈতিক ও সামাজিক দিকগুলো মিলিয়ে পর্যালোচনা করে।`,
                ]
              : [
                  `পাঠচক্রের আলোচনায় ${actor} "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" পাঠটি বিশ্লেষণ করে দেখায় কীভাবে "${keyConcept}" মূল বক্তব্যকে সমৃদ্ধ করেছে। পরবর্তীতে ${partner} উদাহরণসহ ব্যাখ্যা করে যে, ${learningOutcome || `"${topicTitle}"-এর গভীর অনুধাবন বাস্তব জীবনে সঠিক দৃষ্টিভঙ্গি গড়ে তোলে`}।`,
                ];

        stemText = `উদ্দীপক [অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}]:\n${subjectStems[slotIndex % subjectStems.length]}`;
        subQuestions = [
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-k`,
            label: 'ক',
            text: `"${keyConcept}" কাকে বলে?`,
            marks: m1,
            correctAnswer: `${keyConcept} হলো "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" পরিচ্ছেদের একটি মৌলিক ধারণা (${learningOutcome || cleanChapTitle})।`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-kh`,
            label: 'খ',
            text: `"${topicTitle}" কীভাবে কাজ করে বা কেন গুরুত্বপূর্ণ তা দুটি কারণসহ ব্যাখ্যা কর।`,
            marks: m2,
            correctAnswer: `মূল জ্ঞান (১): ${keyConcept}-এর সংক্ষিপ্ত ধারণা; অনুধাবন ব্যাখ্যা (১): ${learningOutcome || `${topicTitle}-এর কার্যকর ভূমিকা ও দুটি সুনির্দিষ্ট কারণ`}।`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-g`,
            label: 'গ',
            text: `উদ্দীপকে ${actor}-এর পর্যবেক্ষিত বা উপস্থাপিত ঘটনায় "${cleanChapTitle}" অধ্যায়ের কোন দিকটি প্রতিফলিত হয়েছে? পাঠ্যবইয়ের আলোকে ব্যাখ্যা কর।`,
            marks: m3,
            correctAnswer: `উদ্দীপকের সূত্র শনাক্তকরণ (১): ${topicTitle} ও ${keyConcept}-এর প্রতিফলন; প্রয়োগ বিশ্লেষণ (২): ${actor}-এর পরিস্থিতিতে পাঠ্যবইয়ের নিয়মের ধাপভিত্তিক সংযোগ।`,
          },
          {
            id: `sq-${chapter.chapterNo}-${lesson.lessonNo}-${slotIndex}-gh`,
            label: 'ঘ',
            text: `উদ্দীপকের প্রেক্ষাপটে ${partner}-এর পর্যালোচনা ও গৃহীত সিদ্ধান্তের যথার্থতা পাঠ্যবইয়ের আলোকে বিশ্লেষণপূর্বক তোমার মতামত দাও।`,
            marks: m4,
            correctAnswer: `তথ্য ও কারণ বিশ্লেষণ (২): ${learningOutcome || keyConcept}-এর সামগ্রিক প্রভাব; মূল্যায়ন ও যুক্তিসঙ্গত সিদ্ধান্ত (২): পাঠ্যবইয়ের আলোকে তুলনামূলক বিচার ও করণীয়।`,
          },
        ];
      }

      questionText = stemText;
      correctAnswer = subQuestions
        .map((sq) => `${sq.label}) ${sq.correctAnswer || ''}`)
        .join('\n');
      explanation = `সৃজনশীল মানবণ্টন: ক [জ্ঞান] ${toBnNumber(m1)} + খ [অনুধাবন] ${toBnNumber(m2)} + গ [প্রয়োগ] ${toBnNumber(m3)} + ঘ [উচ্চতর দক্ষতা] ${toBnNumber(m4)} = মোট ${toBnNumber(marks)} নম্বর।`;

      return {
        id: `q-syn-${chapter.chapterNo}-${lesson.lessonNo}-${questionType}-${Date.now().toString(36)}-${slotIndex}`,
        uniqueCode: `Q-SYN-C${chapter.chapterNo}L${lesson.lessonNo}-${slotIndex + 1}`,
        academicYear: '2026',
        classGrade,
        subject,
        chapterNo: chapter.chapterNo,
        chapterTitle: chapter.title,
        lessonNo: lesson.lessonNo,
        lessonTitle: lesson.title,
        sectionTitle: sectionLabel,
        topicTitle,
        questionType,
        examFormat,
        questionText,
        marks,
        difficulty: marks >= 5 ? 'Hard' : marks >= 2 ? 'Medium' : 'Easy',
        options,
        subQuestions,
        correctAnswer,
        explanation,
        approvalStatus: 'Approved',
        isDemo: false,
        usageCount: 0,
        usageHistory: [],
      };
    }

    if (questionType === 'broad_question') {
      const mIntro = Math.max(1, Math.round(marks * 0.2));
      const mConc = 1;
      const mCore = Math.max(1, marks - mIntro - mConc);
      if (isEnglish) {
        questionText = `[Ch ${chapter.chapterNo} · ${sectionLabel}] Broad Question (${marks} Marks): Discuss "${cleanChapTitle}" comprehensively with special focus on "${topicTitle}" and "${keyConcept}". Include a clear definition, 3–4 analytical points with real examples, and a reasoned conclusion.`;
        correctAnswer = `1. Introduction & Core Definition (${mIntro} mark): Define ${keyConcept} within "${cleanChapTitle}".\n2. Analytical Discussion & Examples (${mCore} marks): Explain ${topicTitle} through 3–4 structured points (${learningOutcome || 'key textbook concepts'}) supported by clear examples.\n3. Conclusion (${mConc} mark): Summarize practical significance.`;
        explanation = `Marking Rubric (${marks} Marks): Intro/Definition (${mIntro}) + Structured Points & Examples (${mCore}) + Conclusion (${mConc}).`;
      } else if (isMath) {
        questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] বড় প্রশ্ন (মান: ${toBnNumber(marks)}): "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" বিষয়ে ${formulaHint ? `"${formulaHint}" সূত্রের` : `"${keyConcept}" নীতির`} জ্যামিতিক/বীজগাণিতিক ভিত্তি বিবৃত কর, সূত্রটি ধাপে ধাপে প্রমাণ বা প্রতিষ্ঠা কর এবং একটি বাস্তব উদাহরণ সমাধান করে ফলাফল যাচাই কর।`;
        correctAnswer = `১. প্রদত্ত তথ্য ও মূল সূত্র (${toBnNumber(mIntro)} নম্বর): ${formulaHint || keyConcept} সুস্পষ্টভাবে উপস্থাপন।\n২. ধাপভিত্তিক প্রমাণ ও গাণিতিক সমাধান (${toBnNumber(mCore)} নম্বর): যুক্তিসঙ্গত সমীকরণ ও নির্ভুল হিসাব প্রদর্শন।\n৩. উদাহরণ প্রয়োগ ও উত্তর যাচাই (${toBnNumber(mConc)} নম্বর): এককসহ চূড়ান্ত ফলাফল নির্ণয়।`;
        explanation = `বড় প্রশ্নের মানবণ্টন (মোট ${toBnNumber(marks)}): সূত্র/বিবৃতি ${toBnNumber(mIntro)} + ধাপভিত্তিক প্রমাণ ও সমাধান ${toBnNumber(mCore)} + যাচাই ও চূড়ান্ত উত্তর ${toBnNumber(mConc)}।`;
      } else {
        questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] বড় প্রশ্ন (মান: ${toBnNumber(marks)}): "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" পাঠের আলোকে "${keyConcept}"-এর সংজ্ঞা, ৪টি প্রধান বৈশিষ্ট্য বা কারণ এবং বাস্তব জীবনে এর গুরুত্ব ও প্রয়োগ উদাহরণসহ বিস্তারিত আলোচনা কর।`;
        correctAnswer = `১. ভূমিকা ও সংজ্ঞা (${toBnNumber(mIntro)} নম্বর): ${keyConcept}-এর প্রামাণ্য সংজ্ঞা ও প্রেক্ষাপট।\n২. মূল বিশ্লেষণ — ৪টি প্রধান পয়েন্ট ও উদাহরণ (${toBnNumber(mCore)} নম্বর): ${topicTitle} ও ${learningOutcome || keyConcept}-এর ধারাবাহিক ব্যাখ্যা ও বাস্তব দৃষ্টান্ত।\n৩. গুরুত্ব ও উপসংহার (${toBnNumber(mConc)} নম্বর): সার্বিক মূল্যায়ন ও উপসংহার।`;
        explanation = `বড় প্রশ্নের মানবণ্টন (মোট ${toBnNumber(marks)}): ভূমিকা ও সংজ্ঞা ${toBnNumber(mIntro)} + মূল ৪টি পয়েন্ট ও উদাহরণ ${toBnNumber(mCore)} + উপসংহার ${toBnNumber(mConc)}।`;
      }
    } else if (isEnglish) {
      questionText = `[Ch ${chapter.chapterNo} · ${sectionLabel}] Descriptive Question (${marks} Marks): Analyze "${cleanChapTitle}" focusing on "${topicTitle}" and illustrate "${keyConcept}" with 2–3 structured points and examples.`;
      correctAnswer = `Definition of ${keyConcept}, followed by structured explanation of ${learningOutcome || topicTitle} and 2 clear textbook examples.`;
      explanation = `Evaluate definition accuracy, clarity, and chapter-level examples for ${marks} marks.`;
    } else if (isMath) {
      questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" অনুযায়ী ${formulaHint ? `"${formulaHint}" সূত্র প্রয়োগ করে` : `"${keyConcept}" অনুসরণে`} সমস্যাটি ধাপে ধাপে সমাধান ও যুক্তি প্রদর্শন কর।`;
      correctAnswer = formulaHint
        ? `প্রদত্ত উপাত্ত ➔ সূত্র (${formulaHint}) প্রয়োগ ➔ ধাপভিত্তিক হিসাব ➔ নির্ণীত সঠিক উত্তর।`
        : `${keyConcept}-এর ধাপভিত্তিক বিশ্লেষণ, সূত্র প্রয়োগ ও নির্ভুল সমাধান।`;
      explanation = `সঠিক সূত্র, ধারাবাহিক হিসাব ও নির্ভুল উত্তরের জন্য পূর্ণ ${toBnNumber(marks)} নম্বর।`;
    } else {
      questionText = `[অধ্যায় ${toBnNumber(chapter.chapterNo)} · ${sectionLabel}] বর্ণনামূলক প্রশ্ন (মান: ${toBnNumber(marks)}): পাঠ্যবইয়ের আলোকে "${cleanChapTitle}" অধ্যায়ের "${topicTitle}" ব্যাখ্যা কর এবং "${keyConcept}"-এর মূল বৈশিষ্ট্য ও প্রয়োগ উদাহরণসহ লেখ।`;
      correctAnswer = `অধ্যায় ${toBnNumber(chapter.chapterNo)} (${sectionLabel}):\n১. মূল সংজ্ঞা: ${keyConcept}\n২. প্রধান পয়েন্টসমূহ ও ব্যাখ্যা: ${learningOutcome || topicTitle}\n৩. প্রাসঙ্গিক বাস্তব উদাহরণ ও সিদ্ধান্ত।`;
      explanation = `সুস্পষ্ট সংজ্ঞা, পয়েন্টভিত্তিক উপস্থাপনা ও উদাহরণের জন্য পূর্ণ ${toBnNumber(marks)} নম্বর প্রাপ্য।`;
    }
  }

  return {
    id: `q-syn-${chapter.chapterNo}-${lesson.lessonNo}-${questionType}-${Date.now().toString(36)}-${slotIndex}`,
    uniqueCode: `Q-SYN-C${chapter.chapterNo}L${lesson.lessonNo}-${slotIndex + 1}`,
    academicYear: '2026',
    classGrade,
    subject,
    chapterNo: chapter.chapterNo,
    chapterTitle: chapter.title,
    lessonNo: lesson.lessonNo,
    lessonTitle: lesson.title,
    sectionTitle: sectionLabel,
    topicTitle,
    questionType,
    examFormat,
    questionText,
    marks,
    difficulty: marks >= 5 ? 'Hard' : marks >= 2 ? 'Medium' : 'Easy',
    options,
    diagramUrl,
    correctAnswer,
    explanation,
    approvalStatus: 'Approved',
    isDemo: false,
    usageCount: 0,
    usageHistory: [],
  };
}
