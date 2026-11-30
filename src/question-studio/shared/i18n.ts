import { getNctbSubjectsByQsClassName } from '../../data/nctbMasterSyllabus2026';
import {
  AcademicGroup,
  CurriculumSystem,
  ExamType,
  GradingRule,
  Language,
  QuestionType,
  TemplateStyle,
  UserRole,
  UserType,
} from './types';

export const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function normalizeYearDigits(input: string | number): string {
  const map: Record<string, string> = {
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
  return String(input || '')
    .trim()
    .replace(/[০-৯]/g, (c) => map[c] ?? c);
}

export function formatNumberByLang(num: number | string, lang: Language): string {
  return lang === 'bn' ? toBnDigits(num) : String(num);
}

export function formatBDT(amount: number, lang: Language): string {
  if (amount <= 0) {
    return lang === 'bn' ? 'ফ্রি' : 'Free';
  }
  return lang === 'bn' ? `৳${toBnDigits(amount)}` : `৳${amount}`;
}

export function formatDuration(hours: number, minutes: number, lang: Language): string {
  if (lang === 'bn') {
    const parts: string[] = [];
    if (hours > 0) parts.push(`${toBnDigits(hours)} ঘণ্টা`);
    if (minutes > 0 || hours === 0) parts.push(`${toBnDigits(minutes)} মিনিট`);
    return parts.join(' ');
  }
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} hour${hours > 1 ? 's' : ''}`);
  if (minutes > 0 || hours === 0) parts.push(`${minutes} minute${minutes !== 1 ? 's' : ''}`);
  return parts.join(' ');
}

export function formatBanglaDate(isoDate: string, lang: Language): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  if (lang === 'bn') {
    return d.toLocaleDateString('bn-BD', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
  return d.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const BD_CLASSES = [
  '১ম শ্রেণি / Class 1',
  '২য় শ্রেণি / Class 2',
  '৩য় শ্রেণি / Class 3',
  '৪র্থ শ্রেণি / Class 4',
  '৫ম শ্রেণি / Class 5',
  '৬ষ্ঠ শ্রেণি / Class 6',
  '৭ম শ্রেণি / Class 7',
  '৮ম শ্রেণি / Class 8',
  '৯ম শ্রেণি / Class 9',
  '১০ম শ্রেণি / Class 10 (SSC)',
  'একাদশ শ্রেণি / Class 11 (HSC)',
  'দ্বাদশ শ্রেণি / Class 12 (HSC)',
  'ইবতেদায়ি / Ebtedayee',
  'দাখিল / Dakhil',
  'আলিম / Alim',
  'বিশ্ববিদ্যালয় ভর্তি / Admission',
  'চাকরি / বিসিএস প্রস্তুতি',
];

export const BD_BOARDS = [
  'ঢাকা বোর্ড (Dhaka Board)',
  'রাজশাহী বোর্ড (Rajshahi Board)',
  'চট্টগ্রাম বোর্ড (Chattogram Board)',
  'কুমিল্লা বোর্ড (Cumilla Board)',
  'যশোর বোর্ড (Jashore Board)',
  'সিলেট বোর্ড (Sylhet Board)',
  'বরিশাল বোর্ড (Barishal Board)',
  'দিনাজপুর বোর্ড (Dinajpur Board)',
  'ময়মনসিংহ বোর্ড (Mymensingh Board)',
  'বাংলাদেশ মাদ্রাসা শিক্ষা বোর্ড',
  'বাংলাদেশ কারিগরি শিক্ষা বোর্ড',
  'Cambridge / Edexcel (English Medium)',
  'প্রতিষ্ঠান নিজস্ব (Institutional)',
];

export function normalizeBnYoQs(text: string): string {
  return String(text || '').normalize('NFC').replace(/\u09DF/g, '\u09AF\u09BC').trim();
}

export const BD_SUBJECTS: { name: string; code: string }[] = [
  // প্রাথমিক (৩য়–৫ম শ্রেণি)
  { name: 'প্রাথমিক বাংলা', code: '101-P' },
  { name: 'প্রাথমিক ইংরেজি', code: '107-P' },
  { name: 'প্রাথমিক গণিত', code: '109-P' },
  { name: 'প্রাথমিক বাংলাদেশ ও বিশ্বপরিচয়', code: '150-P' },
  { name: 'প্রাথমিক বিজ্ঞান', code: '127-P' },
  { name: 'প্রাথমিক ইসলাম শিক্ষা', code: '111-P' },
  // মাধ্যমিক (৬ষ্ঠ–১০ম শ্রেণি NCTB)
  { name: 'বাংলা সাহিত্য', code: '101' },
  { name: 'বাংলা প্রথম পত্র (চারুপাঠ)', code: '101-6' },
  { name: 'বাংলা প্রথম পত্র (সপ্তবর্ণা)', code: '101-7' },
  { name: 'বাংলা প্রথম পত্র (সাহিত্য-কণিকা)', code: '101-8' },
  { name: 'বাংলা সহপাঠ', code: '101-S' },
  { name: 'বাংলা সহপাঠ (আনন্দ পাঠ)', code: '101-S6' },
  { name: 'বাংলা সহপাঠ (আনন্দপাঠ)', code: '101-S8' },
  { name: 'বাংলা ভাষার ব্যাকরণ ও নির্মিতি', code: '102' },
  { name: 'বাংলা ব্যাকরণ ও নির্মিতি', code: '102-6' },
  { name: 'ইংরেজি (English)', code: '107-6' },
  { name: 'ইংরেজি (English For Today)', code: '107-7' },
  { name: 'ইংরেজি (English for Today)', code: '107' },
  { name: 'English Grammar', code: '108-6' },
  { name: 'English Grammar and Composition', code: '108' },
  { name: 'গণিত', code: '109' },
  { name: 'উচ্চতর গণিত', code: '126' },
  { name: 'পদার্থ বিজ্ঞান', code: '136' },
  { name: 'রসায়ন', code: '137' },
  { name: 'বায়োলজি', code: '138' },
  { name: 'বিজ্ঞান', code: '127' },
  { name: 'বাংলাদেশ ও বিশ্বপরিচয়', code: '150' },
  { name: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)', code: '154' },
  { name: 'কৃষিশিক্ষা', code: '134' },
  { name: 'ইসলাম শিক্ষা', code: '111' },
  // উচ্চমাধ্যমিক, ব্যবসায় শিক্ষা ও মাদ্রাসা
  { name: 'বাংলা প্রথম পত্র', code: '101-H' },
  { name: 'বাংলা দ্বিতীয় পত্র', code: '102-H' },
  { name: 'English 1st Paper', code: '107-H' },
  { name: 'English 2nd Paper', code: '108-H' },
  { name: 'হিসাববিজ্ঞান (Accounting)', code: '146' },
  { name: 'ফিন্যান্স ও ব্যাংকিং', code: '152' },
  { name: 'ব্যবসায় উদ্যোগ', code: '143' },
  { name: 'কুরআন মাজিদ ও তাজভিদ', code: '101-M' },
  { name: 'হাদিস শরিফ', code: '102-M' },
];

export function getSubjectsForQsClass(className?: string): { name: string; code: string }[] {
  if (!className || className === 'all') {
    return BD_SUBJECTS;
  }
  const nctbList = getNctbSubjectsByQsClassName(className);
  if (nctbList.length > 0) {
    return nctbList;
  }
  if (className === '১ম শ্রেণি / Class 1' || className === '২য় শ্রেণি / Class 2') {
    return [
      { name: 'প্রাথমিক বাংলা', code: '101-P' },
      { name: 'প্রাথমিক ইংরেজি', code: '107-P' },
      { name: 'প্রাথমিক গণিত', code: '109-P' },
      { name: 'প্রাথমিক ইসলাম শিক্ষা', code: '111-P' },
    ];
  }
  return BD_SUBJECTS;
}

export const EXAM_TYPE_LABELS: Record<ExamType, { bn: string; en: string }> = {
  model_test: { bn: 'মডেল টেস্ট', en: 'Model Test' },
  annual: { bn: 'বার্ষিক পরীক্ষা', en: 'Annual Examination' },
  half_yearly: { bn: 'অর্ধ-বার্ষিক পরীক্ষা', en: 'Half-Yearly Examination' },
  first_terminal: { bn: 'প্রথম সাময়িক পরীক্ষা', en: 'First Terminal Examination' },
  second_terminal: { bn: 'দ্বিতীয় সাময়িক পরীক্ষা', en: 'Second Terminal Examination' },
  third_terminal: { bn: 'তৃতীয় সাময়িক পরীক্ষা', en: 'Third Terminal Examination' },
  pre_test: { bn: 'প্রাক-নির্বাচনি পরীক্ষা', en: 'Pre-Test Examination' },
  test_exam: { bn: 'নির্বাচনি (টেস্ট) পরীক্ষা', en: 'Test Examination' },
  selection: { bn: 'বাছাই পরীক্ষা', en: 'Selection Examination' },
  monthly: { bn: 'মাসিক পরীক্ষা', en: 'Monthly Examination' },
  class_test: { bn: 'শ্রেণি পরীক্ষা (CT)', en: 'Class Test' },
  admission: { bn: 'ভর্তি পরীক্ষা', en: 'Admission Test' },
  scholarship: { bn: 'বৃত্তি পরীক্ষা', en: 'Scholarship Examination' },
  other: { bn: 'অন্যান্য পরীক্ষা', en: 'Other Examination' },
};

export const GROUP_LABELS: Record<AcademicGroup, { bn: string; en: string }> = {
  science: { bn: 'বিজ্ঞান', en: 'Science' },
  humanities: { bn: 'মানবিক', en: 'Humanities' },
  business_studies: { bn: 'ব্যবসায় শিক্ষা', en: 'Business Studies' },
  general: { bn: 'সাধারণ', en: 'General' },
  not_applicable: { bn: 'প্রযোজ্য নয়', en: 'Not Applicable' },
};

export const CURRICULUM_LABELS: Record<CurriculumSystem, { bn: string; en: string }> = {
  nctb: { bn: 'জাতীয় শিক্ষাক্রম (NCTB)', en: 'NCTB Curriculum' },
  general: { bn: 'সাধারণ শিক্ষা', en: 'General Education' },
  madrasah: { bn: 'মাদ্রাসা শিক্ষা বোর্ড', en: 'Madrasah Education' },
  english_medium: { bn: 'ইংরেজি মাধ্যম', en: 'English Medium' },
  institutional: { bn: 'প্রতিষ্ঠানের নিজস্ব সিলেবাস', en: 'Institution-Specific' },
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, { bn: string; en: string }> = {
  mcq: { bn: 'বহুনির্বাচনি (MCQ)', en: 'MCQ' },
  multiple_select: { bn: 'বহুনির্বাচনি (একাধিক সঠিক)', en: 'Multiple-Select' },
  fill_in_blanks: { bn: 'শূন্যস্থান পূরণ', en: 'Fill in the Blanks' },
  true_false: { bn: 'সত্য / মিথ্যা নির্ণয়', en: 'True / False' },
  very_short: { bn: 'অতি সংক্ষিপ্ত প্রশ্ন', en: 'Very Short Questions' },
  short_question: { bn: 'সংক্ষিপ্ত প্রশ্ন', en: 'Short Questions' },
  descriptive: { bn: 'বর্ণনামূলক প্রশ্ন', en: 'Descriptive Questions' },
  broad_question: { bn: 'বড় প্রশ্ন (দীর্ঘ উত্তর / প্রমাণের প্রশ্ন)', en: 'Broad / Long Questions' },
  creative_cq: { bn: 'সৃজনশীল প্রশ্ন (ক-খ-গ-ঘ)', en: 'Creative Questions (CQ)' },
  mathematical: { bn: 'গাণিতিক সমস্যা', en: 'Mathematical Problems' },
  geometry: { bn: 'জ্যামিতি (উপপাদ্য / সম্পাদ্য / চিত্র)', en: 'Geometry (Theorem / Construction / Diagram)' },
  grammar: { bn: 'ব্যাকরণ / Grammar', en: 'Grammar' },
  translation: { bn: 'অনুবাদ (Translation)', en: 'Translation' },
  essay: { bn: 'রচনা / প্রবন্ধ / Essay', en: 'Essay' },
  practical: { bn: 'ব্যবহারিক প্রশ্ন', en: 'Practical Questions' },
  custom: { bn: 'কাস্টম প্রশ্নের ধরন', en: 'Custom Question Type' },
};

export const TEMPLATE_STYLE_LABELS: Record<TemplateStyle, { bn: string; en: string }> = {
  government_school: { bn: 'সরকারি বিদ্যালয় স্টাইল', en: 'Government School Style' },
  private_school: { bn: 'বেসরকারি বিদ্যালয় স্টাইল', en: 'Private School Style' },
  college: { bn: 'কলেজ পরীক্ষা স্টাইল', en: 'College Examination Style' },
  madrasah: { bn: 'মাদ্রাসা পরীক্ষা স্টাইল', en: 'Madrasah Examination Style' },
  coaching_centre: { bn: 'কোচিং সেন্টার স্টাইল', en: 'Coaching Centre Style' },
  custom: { bn: 'কাস্টম প্রাতিষ্ঠানিক স্টাইল', en: 'Custom Institutional Style' },
};

export const USER_TYPE_LABELS: Record<UserType, { bn: string; en: string }> = {
  teacher: { bn: 'শিক্ষক', en: 'Teacher' },
  student: { bn: 'শিক্ষার্থী', en: 'Student' },
  institution: { bn: 'শিক্ষা প্রতিষ্ঠান', en: 'Institution' },
  coaching_centre: { bn: 'কোচিং সেন্টার', en: 'Coaching Centre' },
  private_tutor: { bn: 'প্রাইভেট টিউটর', en: 'Private Tutor' },
  other: { bn: 'অন্যান্য', en: 'Other' },
};

export const ROLE_LABELS: Record<UserRole, { bn: string; en: string }> = {
  super_admin: { bn: 'সুপার অ্যাডমিন', en: 'Super Admin' },
  admin: { bn: 'অ্যাডমিন', en: 'Admin' },
  institution_owner: { bn: 'প্রতিষ্ঠান প্রধান', en: 'Institution Owner' },
  teacher: { bn: 'শিক্ষক', en: 'Teacher' },
  student: { bn: 'শিক্ষার্থী', en: 'Student' },
  general_user: { bn: 'সাধারণ ব্যবহারকারী', en: 'General User' },
};

export const DEFAULT_BD_GRADING_RULES: GradingRule[] = [
  { letter: 'A+', gpa: 5.0, minPercent: 80, maxPercent: 100 },
  { letter: 'A', gpa: 4.0, minPercent: 70, maxPercent: 79.99 },
  { letter: 'A-', gpa: 3.5, minPercent: 60, maxPercent: 69.99 },
  { letter: 'B', gpa: 3.0, minPercent: 50, maxPercent: 59.99 },
  { letter: 'C', gpa: 2.0, minPercent: 40, maxPercent: 49.99 },
  { letter: 'D', gpa: 1.0, minPercent: 33, maxPercent: 39.99 },
  { letter: 'F', gpa: 0.0, minPercent: 0, maxPercent: 32.99 },
];

export function computeGradeFromPercent(
  percent: number,
  rules: GradingRule[] = DEFAULT_BD_GRADING_RULES
): { letter: string; gpa: number } {
  const sorted = [...rules].sort((a, b) => b.minPercent - a.minPercent);
  for (const rule of sorted) {
    if (percent >= rule.minPercent) {
      return { letter: rule.letter, gpa: rule.gpa };
    }
  }
  return { letter: 'F', gpa: 0.0 };
}

export const NAV_LABELS = {
  home: { bn: 'হোম', en: 'Home' },
  generator: { bn: 'প্রশ্নপত্র জেনারেটর', en: 'Generator' },
  questionBank: { bn: 'প্রশ্ন ব্যাংক', en: 'Question Bank' },
  publishedPapers: { bn: 'প্রকাশিত প্রশ্নপত্র', en: 'Published Papers' },
  onlineExams: { bn: 'অনলাইন পরীক্ষা', en: 'Online Exams' },
  offlineExams: { bn: 'অফলাইন পরীক্ষা', en: 'Offline Exams' },
  results: { bn: 'ফলাফল', en: 'Results' },
  pricing: { bn: 'সাবস্ক্রিপশন', en: 'Pricing' },
  support: { bn: 'সহায়তা', en: 'Help & Support' },
  auth: { bn: 'লগইন / নিবন্ধন', en: 'Login / Register' },
  dashboard: { bn: 'ড্যাশবোর্ড', en: 'Dashboard' },
  editor: { bn: 'প্রশ্ন এডিটর', en: 'Paper Editor' },
  syllabus: { bn: 'সিলেবাস লাইব্রেরি', en: 'Syllabus Library' },
  institutions: { bn: 'প্রতিষ্ঠান', en: 'Institutions' },
  admin: { bn: 'অ্যাডমিন প্যানেল', en: 'Admin Panel' },
};
