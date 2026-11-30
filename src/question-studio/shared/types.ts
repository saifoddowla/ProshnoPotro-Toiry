export type Language = 'bn' | 'en';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'institution_owner'
  | 'teacher'
  | 'student'
  | 'general_user';

export type UserType =
  | 'teacher'
  | 'student'
  | 'institution'
  | 'coaching_centre'
  | 'private_tutor'
  | 'other';

export type AccountTier = 'free' | 'premium';

export type AccountStatus = 'active' | 'suspended' | 'deletion_requested';

export interface User {
  id: string;
  jogbiogUserId?: string;
  authSource?: 'jogbiog-sso' | 'standalone';
  fullName: string;
  mobile: string;
  mobileVerified: boolean;
  email?: string;
  role: UserRole;
  userType: UserType;
  tier: AccountTier;
  status: AccountStatus;
  institutionIds: string[];
  papersCreatedCount: number;
  storageUsedBytes: number;
  subscriptionExpiresAt?: string;
  createdAt: string;
}

export type ExamType =
  | 'model_test'
  | 'annual'
  | 'half_yearly'
  | 'first_terminal'
  | 'second_terminal'
  | 'third_terminal'
  | 'pre_test'
  | 'test_exam'
  | 'selection'
  | 'monthly'
  | 'class_test'
  | 'admission'
  | 'scholarship'
  | 'other';

export type AcademicGroup =
  | 'science'
  | 'humanities'
  | 'business_studies'
  | 'general'
  | 'not_applicable';

export type CurriculumSystem =
  | 'nctb'
  | 'general'
  | 'madrasah'
  | 'english_medium'
  | 'institutional';

export type QuestionType =
  | 'mcq'
  | 'multiple_select'
  | 'fill_in_blanks'
  | 'true_false'
  | 'short_question'
  | 'very_short'
  | 'descriptive'
  | 'broad_question'
  | 'creative_cq'
  | 'mathematical'
  | 'geometry'
  | 'grammar'
  | 'translation'
  | 'essay'
  | 'practical'
  | 'custom';

export type DifficultyLevel = 'easy' | 'moderate' | 'difficult' | 'mixed';

export interface PageRange {
  id: string;
  startPage: number;
  endPage: number;
}

export interface QuestionDistributionRule {
  id: string;
  type: QuestionType;
  customLabel?: string;
  totalQuestions: number;
  answerCount: number; // e.g., Answer any 5 out of 7
  marksPerQuestion: number;
  totalMarks: number;
  isRequired: boolean;
  instruction?: string;
}

export interface SetDefinition {
  id: string;
  name: string; // e.g. "Set A", "সেট ক"
  label: string; // e.g. "A", "ক"
}

export interface SubQuestion {
  id: string;
  label: string; // ক, খ, গ, ঘ or a, b, c, d
  text: string;
  marks: number;
  correctAnswer?: string;
}

export interface QuestionFormatting {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  fontSize?: number;
  fontFamily?: 'Hind Siliguri' | 'Plus Jakarta Sans' | 'IBM Plex Mono';
}

export interface QuestionBlock {
  id: string;
  setId: string;
  sectionTitle?: string;
  type: QuestionType;
  numberLabel: string;
  text: string;
  options?: string[];
  correctAnswer?: string;
  correctOptionIndices?: number[];
  markingScheme?: string;
  subQuestions?: SubQuestion[];
  marks: number;
  difficulty: Exclude<DifficultyLevel, 'mixed'>;
  sourceType: 'verified_syllabus' | 'ai_supplementary' | 'manual';
  sourceNote?: string;
  isApproved: boolean;
  isOptionalSection?: boolean;
  formatting?: QuestionFormatting;
  tableData?: string[][];
  formulaLatex?: string;
  diagramSvg?: string;
  chartSpec?: { title: string; labels: string[]; values: number[] };
  imageDataUrl?: string;
  pageBreakBefore?: boolean;
}

export interface ValidationReport {
  marksVerified: boolean;
  declaredTotalMarks: number;
  computedTotalMarksPerSet: Record<string, number>;
  syllabusCoverageSummary: string;
  spellingAndGrammarNotes: string[];
  clarityWarnings: string[];
  ambiguityFlags: string[];
  mathVerificationNotes: string[];
  repetitionCheckPassed: boolean;
  generatedAt: string;
}

export type TemplateStyle =
  | 'government_school'
  | 'private_school'
  | 'college'
  | 'madrasah'
  | 'coaching_centre'
  | 'custom';

export type WatermarkPosition =
  | 'top_center'
  | 'top_left'
  | 'top_right'
  | 'bottom_center'
  | 'bottom_left'
  | 'bottom_right'
  | 'center'
  | 'diagonal';

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  logoUrl?: string;
  position: WatermarkPosition;
  size: number; // px
  color: string;
  opacity: number; // 0.05 to 0.5
  rotation: number; // degrees
  font: string;
  showContactLine?: boolean;
}

export interface DocumentDesignConfig {
  templateStyle: TemplateStyle;
  orientation: 'portrait' | 'landscape';
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  institutionLogoUrl?: string;
  institutionName: string;
  teacherName?: string;
  contactMobile?: string;
  institutionAddress?: string;
  watermark: WatermarkSettings;
}

export type PaperStatus =
  | 'draft'
  | 'final'
  | 'published'
  | 'private'
  | 'link_only'
  | 'scheduled'
  | 'archived';

export type PublishTarget = 'offline' | 'online' | 'both';

export interface MainSiteSyncConfig {
  enabled: boolean;
  classGrade: string;
  subject: string;
  examCategory?: string;
  isDemo?: boolean;
  syncedAt?: string;
}

export interface PaperPublishConfig {
  target: PublishTarget;
  visibility: 'public' | 'private' | 'link_only';
  accessType: 'free' | 'paid';
  feeAmount: number;
  accessCode?: string;
  startAt?: string;
  endAt?: string;
  scheduledPublishAt?: string;
  allowedAttempts: number;
  showAnswerKey: boolean;
  resultPublishAt?: string;
  allowedSetIds: string[];
  categoryTags: string[];
  mainSiteSync?: MainSiteSyncConfig;
}

export interface PaperVersionSnapshot {
  versionId: string;
  savedAt: string;
  savedBy: string;
  note: string;
  questionsCount: number;
}

export interface ExamPaperMetadata {
  examType: ExamType;
  title: string;
  institutionName: string;
  academicYear: string;
  className: string;
  group: AcademicGroup;
  subject: string;
  subjectCode: string;
  board: string;
  curriculum: CurriculumSystem;
  textbookEdition?: string;
  examDate: string;
  studentInfoFields?: string[];
  durationHours: number;
  durationMinutes: number;
  totalMarks: number;
  language: Language;
  instructions: string;
}

export interface SyllabusSpec {
  pageRanges: PageRange[];
  chapters: string[];
  topics: string[];
  manualText: string;
  uploadedFileIds: string[];
  savedSyllabusId?: string;
}

export interface QuestionPaper {
  id: string;
  ownerId: string;
  ownerName: string;
  institutionId?: string;
  metadata: ExamPaperMetadata;
  syllabus: SyllabusSpec;
  distribution: QuestionDistributionRule[];
  difficulty: {
    mode: DifficultyLevel;
    easyPercent: number;
    moderatePercent: number;
    difficultPercent: number;
  };
  sets: SetDefinition[];
  questions: QuestionBlock[];
  validationReport?: ValidationReport;
  design: DocumentDesignConfig;
  status: PaperStatus;
  publishConfig: PaperPublishConfig;
  shareToken: string;
  participantsCount: number;
  downloadsCount: number;
  versions: PaperVersionSnapshot[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionBankItem {
  id: string;
  ownerId: string;
  institutionId?: string;
  scope: 'personal' | 'institutional' | 'public_pending' | 'public_approved';
  educationLevel: string;
  className: string;
  subject: string;
  chapter: string;
  topic: string;
  board: string;
  academicYear: string;
  type: QuestionType;
  difficulty: Exclude<DifficultyLevel, 'mixed'>;
  marks: number;
  text: string;
  options?: string[];
  correctAnswer?: string;
  subQuestions?: SubQuestion[];
  markingScheme?: string;
  tags: string[];
  createdAt: string;
}

export interface SyllabusChapterEntry {
  id: string;
  chapterNo: number;
  title: string;
  pageRange?: string;
  lessons?: string[];
}

export interface SyllabusDocument {
  id: string;
  ownerId: string;
  institutionId?: string;
  isPublic: boolean;
  curriculum: CurriculumSystem;
  academicYear: string;
  curriculumVersion: string;
  className: string;
  subject: string;
  chapter: string;
  pageRanges: PageRange[];
  topics: string[];
  learningOutcomes: string;
  contentExcerpt: string;
  structuredChapters?: SyllabusChapterEntry[];
  uploadedFileName?: string;
  uploadedFileUrl?: string;
  uploadedFileMime?: string;
  createdAt: string;
}

export interface Institution {
  id: string;
  name: string;
  type: 'school' | 'college' | 'madrasah' | 'coaching_centre' | 'organization';
  ownerId: string;
  logoUrl?: string;
  address: string;
  phone: string;
  email?: string;
  eiinOrCode?: string;
  members: Array<{
    userId: string;
    name: string;
    mobile: string;
    role: 'owner' | 'teacher' | 'student';
    joinedAt: string;
  }>;
  gradingRules: GradingRule[];
  createdAt: string;
}

export interface GradingRule {
  letter: string;
  gpa: number;
  minPercent: number;
  maxPercent: number;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userName: string;
  userMobile: string;
  purpose: 'subscription_monthly' | 'subscription_yearly' | 'exam_access';
  targetId: string; // plan id or paper id
  targetTitle: string;
  senderMobile: string;
  transactionId: string;
  amount: number;
  paymentDate?: string;
  status: 'pending' | 'approved' | 'rejected' | 'refunded';
  reviewedBy?: string;
  reviewedAt?: string;
  adminNote?: string;
  createdAt: string;
}

export interface ExamAttempt {
  id: string;
  paperId: string;
  paperTitle: string;
  setId: string;
  studentId: string;
  studentName: string;
  studentMobile: string;
  startedAt: string;
  expiresAt: string;
  submittedAt?: string;
  autoSubmitted: boolean;
  answers: Record<
    string,
    {
      selectedOptionIndex?: number;
      selectedOptionIndices?: number[];
      textAnswer?: string;
      updatedAt: string;
    }
  >;
  manualScores: Record<string, { score: number; feedback?: string }>;
  objectiveScore: number;
  subjectiveScore: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  grade: string;
  gpa: number;
  rank?: number;
  evaluationStatus: 'in_progress' | 'pending_subjective' | 'evaluated';
}

export interface AppNotification {
  id: string;
  userId: string;
  type:
    | 'registration'
    | 'payment_submitted'
    | 'payment_approved'
    | 'payment_rejected'
    | 'subscription_expiry'
    | 'exam_published'
    | 'exam_reminder'
    | 'exam_completed'
    | 'result_published'
    | 'admin_announcement';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId?: string;
  details: string;
  createdAt: string;
}

export interface ComplaintTicket {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  adminReply?: string;
  createdAt: string;
}

export interface PlatformSettings {
  bkashPersonalNumber: string;
  bkashAccountHolderName: string;
  bkashInstructionsBn: string;
  bkashInstructionsEn: string;
  freePlanLimits: {
    maxPapersPerMonth: number;
    maxStorageMb: number;
    maxSetsPerPaper: number;
    mandatoryWatermarkText: string;
    mandatoryWatermarkSite: string;
    mandatoryWatermarkPhone: string;
  };
  pricing: {
    premiumMonthlyBdt: number;
    premiumYearlyBdt: number;
  };
  aiSettings: {
    defaultModel: string;
    allowSupplementaryQuestions: boolean;
    requireValidationReport: boolean;
  };
  siteSettings: {
    brandName: string;
    announcementBannerBn: string;
    announcementBannerEn: string;
    smsProviderStatus: 'disabled' | 'configured';
    emailProviderStatus: 'disabled' | 'configured';
  };
}
