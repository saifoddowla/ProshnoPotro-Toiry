import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { buildQuestionStudioMasterSyllabi } from '../../../data/nctbMasterSyllabus2026';
import { normalizeBnYoQs, normalizeYearDigits } from '../../shared/i18n';
import { db } from './adapter';

function normalizeQsSeedSubject(subject: string, className: string): string {
  let s = normalizeBnYoQs(subject);
  const c = String(className || '');
  const isPrimary = /\bClass [1-5]\b/.test(c) || /^(১ম|২য়|৩য়|৪র্থ|৫ম)/.test(c);
  if (isPrimary) {
    if (s.startsWith('প্রাথমিক ')) return s;
    if (s === 'বাংলা' || s === 'বাংলা প্রথম পত্র' || s === 'আমার বাংলা বই') return 'প্রাথমিক বাংলা';
    if (s === 'ইংরেজি' || s === 'English For Today' || s === 'English 1st Paper') return 'প্রাথমিক ইংরেজি';
    if (s === 'গণিত' || s === 'গণিত (Mathematics)' || s === 'গণিত ও জ্যামিতি') return 'প্রাথমিক গণিত';
    if (s === 'বাংলাদেশ ও বিশ্বপরিচয়' || s === 'বাংলাদেশ ও বিশ্ব পরিচয়') return 'প্রাথমিক বাংলাদেশ ও বিশ্বপরিচয়';
    if (s === 'বিজ্ঞান' || s === 'সাধারণ বিজ্ঞান (General Science)') return 'প্রাথমিক বিজ্ঞান';
    if (s === 'ইসলাম শিক্ষা' || s === 'ইসলাম ও নৈতিক শিক্ষা') return 'প্রাথমিক ইসলাম শিক্ষা';
    return `প্রাথমিক ${s}`;
  }
  if (s.startsWith('প্রাথমিক ')) {
    s = s.replace(/^প্রাথমিক /, '').trim();
  }
  if (s === 'গণিত (Mathematics)') return 'গণিত';
  if (s === 'পদার্থবিজ্ঞান (Physics)') return 'পদার্থ বিজ্ঞান';
  if (s === 'উচ্চতর গণিত (Higher Math)') return 'উচ্চতর গণিত';
  if (s === 'রসায়ন (Chemistry)') return 'রসায়ন';
  if (s === 'জীববিজ্ঞান (Biology)') return 'বায়োলজি';
  if (s === 'সাধারণ বিজ্ঞান (General Science)') return 'বিজ্ঞান';
  if (s === 'কৃষিশিক্ষা (Agriculture Studies)') return 'কৃষিশিক্ষা';
  return s;
}

export function ensureMasterSyllabiSeeded(): void {
  const state = db.read();
  const adminId = state.users.find((u) => u.role === 'super_admin')?.id || 'usr_super_admin_01';
  const masterItems = buildQuestionStudioMasterSyllabi(adminId, '২০২৬');
  const masterById = new Map(masterItems.map((m) => [m.id, m]));

  const needsSyllabusUpgrade =
    masterItems.some((item) => {
      const existing = state.syllabi.find((s) => s.id === item.id);
      if (!existing) return true;
      return (
        existing.curriculumVersion !== item.curriculumVersion ||
        normalizeBnYoQs(existing.subject) !== normalizeBnYoQs(item.subject) ||
        (existing.structuredChapters?.length || 0) !== (item.structuredChapters?.length || 0)
      );
    }) ||
    state.syllabi.some((s) => s.id === 'syl_ssc_math_01' || s.id === 'syl_ssc_physics_01');

  const needsQbOrPaperNorm =
    state.questionBank.some((q) => normalizeQsSeedSubject(q.subject, q.className) !== q.subject) ||
    state.papers.some((p) => normalizeQsSeedSubject(p.metadata.subject, p.metadata.className) !== p.metadata.subject);

  if (!needsSyllabusUpgrade && !needsQbOrPaperNorm) {
    return;
  }

  db.write((draft) => {
    // 1. Remove legacy stub syllabi superseded by complete NCTB master catalog
    draft.syllabi = draft.syllabi.filter(
      (s) => s.id !== 'syl_ssc_math_01' && s.id !== 'syl_ssc_physics_01'
    );

    // 2. Upsert all canonical V3 master syllabi
    for (const master of masterItems) {
      const idx = draft.syllabi.findIndex((s) => s.id === master.id);
      if (idx === -1) {
        draft.syllabi.push(master);
      } else {
        draft.syllabi[idx] = master;
      }
    }

    // 3. Deduplicate by (scope/owner, academicYear, className, subject), prioritizing qs_nctb-2026-* master records
    const seenKeys = new Map<string, number>();
    const deduped: typeof draft.syllabi = [];
    // Sort so canonical master items appear first when deduplicating
    const ordered = [...draft.syllabi].sort((a, b) => {
      const aMaster = masterById.has(a.id) ? 0 : 1;
      const bMaster = masterById.has(b.id) ? 0 : 1;
      return aMaster - bMaster;
    });
    for (const s of ordered) {
      const normSubj = normalizeQsSeedSubject(s.subject, s.className);
      const normalizedItem = normSubj !== s.subject ? { ...s, subject: normSubj } : s;
      const key = `${normalizedItem.isPublic ? 'pub' : normalizedItem.ownerId}::${normalizeYearDigits(normalizedItem.academicYear)}::${normalizedItem.className}::${normSubj}`;
      if (!seenKeys.has(key)) {
        seenKeys.set(key, deduped.length);
        deduped.push(normalizedItem);
      }
    }
    draft.syllabi = deduped;

    // 4. Align legacy question bank and paper subject names with canonical Class-scoped names
    draft.questionBank = draft.questionBank.map((q) => {
      const norm = normalizeQsSeedSubject(q.subject, q.className);
      return norm !== q.subject ? { ...q, subject: norm } : q;
    });

    draft.papers = draft.papers.map((p) => {
      const norm = normalizeQsSeedSubject(p.metadata.subject, p.metadata.className);
      const nextSavedSyl =
        p.syllabus.savedSyllabusId === 'syl_ssc_math_01'
          ? 'qs_nctb-2026-c10-math'
          : p.syllabus.savedSyllabusId === 'syl_ssc_physics_01'
            ? 'qs_nctb-2026-c09-physics'
            : p.syllabus.savedSyllabusId;
      if (norm !== p.metadata.subject || nextSavedSyl !== p.syllabus.savedSyllabusId) {
        return {
          ...p,
          metadata: { ...p.metadata, subject: norm },
          syllabus: { ...p.syllabus, savedSyllabusId: nextSavedSyl },
        };
      }
      return p;
    });
  });
}

export function ensureDatabaseSeeded(): void {
  const state = db.read();
  if (state.users.length > 0) {
    ensureMasterSyllabiSeeded();
    return;
  }

  const now = new Date().toISOString();
  const adminPasswordHash = bcrypt.hashSync('Admin@2026', 10);
  const teacherPasswordHash = bcrypt.hashSync('Teacher@2026', 10);
  const studentPasswordHash = bcrypt.hashSync('Student@2026', 10);

  const adminId = 'usr_super_admin_01';
  const teacherId = 'usr_teacher_demo_01';
  const studentId = 'usr_student_demo_01';
  const instId = 'inst_dhaka_model_01';

  db.write((draft) => {
    draft.users.push(
      {
        id: adminId,
        fullName: 'সুপার অ্যাডমিন (JOGBIOG)',
        mobile: '01712438105',
        mobileVerified: true,
        email: 'admin@jogbiog.com',
        role: 'super_admin',
        userType: 'institution',
        tier: 'premium',
        status: 'active',
        institutionIds: [instId],
        papersCreatedCount: 2,
        storageUsedBytes: 24500,
        passwordHash: adminPasswordHash,
        createdAt: now,
      },
      {
        id: teacherId,
        fullName: 'মোঃ রাশেদুল ইসলাম',
        mobile: '01811000001',
        mobileVerified: true,
        email: 'rashed.teacher@example.com',
        role: 'teacher',
        userType: 'teacher',
        tier: 'free',
        status: 'active',
        institutionIds: [instId],
        papersCreatedCount: 2,
        storageUsedBytes: 18400,
        passwordHash: teacherPasswordHash,
        createdAt: now,
      },
      {
        id: studentId,
        fullName: 'তাসনিম তাবাসসুম',
        mobile: '01911000002',
        mobileVerified: true,
        email: 'tasnim.student@example.com',
        role: 'student',
        userType: 'student',
        tier: 'free',
        status: 'active',
        institutionIds: [instId],
        papersCreatedCount: 0,
        storageUsedBytes: 0,
        passwordHash: studentPasswordHash,
        createdAt: now,
      }
    );

    draft.institutions.push({
      id: instId,
      name: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ',
      type: 'school',
      ownerId: adminId,
      address: 'ধানমন্ডি, ঢাকা-১২০৫',
      phone: '01772055131',
      email: 'office@dhakamodel.edu.bd',
      eiinOrCode: 'EIIN-108245',
      members: [
        {
          userId: adminId,
          name: 'সুপার অ্যাডমিন (JOGBIOG)',
          mobile: '01712438105',
          role: 'owner',
          joinedAt: now,
        },
        {
          userId: teacherId,
          name: 'মোঃ রাশেদুল ইসলাম',
          mobile: '01811000001',
          role: 'teacher',
          joinedAt: now,
        },
        {
          userId: studentId,
          name: 'তাসনিম তাবাসসুম',
          mobile: '01911000002',
          role: 'student',
          joinedAt: now,
        },
      ],
      gradingRules: [
        { letter: 'A+', gpa: 5.0, minPercent: 80, maxPercent: 100 },
        { letter: 'A', gpa: 4.0, minPercent: 70, maxPercent: 79.99 },
        { letter: 'A-', gpa: 3.5, minPercent: 60, maxPercent: 69.99 },
        { letter: 'B', gpa: 3.0, minPercent: 50, maxPercent: 59.99 },
        { letter: 'C', gpa: 2.0, minPercent: 40, maxPercent: 49.99 },
        { letter: 'D', gpa: 1.0, minPercent: 33, maxPercent: 39.99 },
        { letter: 'F', gpa: 0.0, minPercent: 0, maxPercent: 32.99 },
      ],
      createdAt: now,
    });

    draft.syllabi.push(
      {
        id: 'syl_ssc_math_01',
        ownerId: adminId,
        isPublic: true,
        curriculum: 'nctb',
        academicYear: '২০২৬',
        curriculumVersion: 'NCTB-2026-Revised',
        className: '১০ম শ্রেণি / Class 10 (SSC)',
        subject: 'গণিত (Mathematics)',
        chapter: 'অধ্যায় ৩: বীজগাণিতিক রাশি ও অধ্যায় ৯: ত্রিকোণমিতিক অনুপাত',
        pageRanges: [
          { id: 'pr_1', startPage: 42, endPage: 68 },
          { id: 'pr_2', startPage: 175, endPage: 196 },
        ],
        topics: ['বর্গ ও ঘনের সূত্রাবলি', 'উৎপাদকে বিশ্লেষণ', 'sin, cos, tan অনুপাত ও অভেদাবলি'],
        learningOutcomes: 'বীজগাণিতিক রাশির মান নির্ণয় ও ত্রিকোণমিতিক অভেদ প্রমাণ করতে পারবে।',
        contentExcerpt:
          '(a+b)^2 = a^2 + 2ab + b^2, (a-b)^2 = a^2 - 2ab + b^2, a^3 + b^3 = (a+b)(a^2-ab+b^2), sin^2(theta) + cos^2(theta) = 1, sec^2(theta) - tan^2(theta) = 1.',
        createdAt: now,
      },
      {
        id: 'syl_ssc_physics_01',
        ownerId: adminId,
        isPublic: true,
        curriculum: 'nctb',
        academicYear: '২০২৬',
        curriculumVersion: 'NCTB-2026',
        className: '৯ম শ্রেণি / Class 9',
        subject: 'পদার্থবিজ্ঞান (Physics)',
        chapter: 'অধ্যায় ২: গতি ও অধ্যায় ৩: বল',
        pageRanges: [{ id: 'pr_3', startPage: 28, endPage: 82 }],
        topics: ['বেগ ও ত্বরণ', 'গতির সমীকরণসমূহ', 'নিউটনের গতিসূত্র', 'ভরবেগের সংরক্ষণশীলতা'],
        learningOutcomes: 'গতির চারটি সমীকরণ ও নিউটনের দ্বিতীয় সূত্র F = ma প্রয়োগ করে গাণিতিক সমস্যা সমাধান করতে পারবে।',
        contentExcerpt:
          'v = u + at, s = ut + 1/2 at^2, v^2 = u^2 + 2as, F = ma, ভরবেগ p = mv, ঘর্ষণ বল।',
        createdAt: now,
      }
    );

    draft.questionBank.push(
      {
        id: 'qb_math_01',
        ownerId: adminId,
        scope: 'public_approved',
        educationLevel: 'মাধ্যমিক (SSC)',
        className: '১০ম শ্রেণি / Class 10 (SSC)',
        subject: 'গণিত',
        chapter: 'অধ্যায় ৩: বীজগাণিতিক রাশি',
        topic: 'বর্গ ও ঘনের সূত্রাবলি',
        board: 'ঢাকা বোর্ড (Dhaka Board)',
        academicYear: '২০২৬',
        type: 'mcq',
        difficulty: 'easy',
        marks: 1,
        text: 'যদি x + 1/x = 4 হয়, তবে x^2 + 1/x^2 এর মান কত?',
        options: ['12', '14', '16', '18'],
        correctAnswer: '14',
        tags: ['বীজগণিত', 'NCTB', 'SSC'],
        createdAt: now,
      },
      {
        id: 'qb_math_02',
        ownerId: adminId,
        scope: 'public_approved',
        educationLevel: 'মাধ্যমিক (SSC)',
        className: '১০ম শ্রেণি / Class 10 (SSC)',
        subject: 'গণিত',
        chapter: 'অধ্যায় ৯: ত্রিকোণমিতিক অনুপাত',
        topic: 'ত্রিকোণমিতিক মান',
        board: 'রাজশাহী বোর্ড (Rajshahi Board)',
        academicYear: '২০২৬',
        type: 'mcq',
        difficulty: 'moderate',
        marks: 1,
        text: 'sin 30° + cos 60° এর মান কত?',
        options: ['0', '1/2', '1', '√3/2'],
        correctAnswer: '1',
        tags: ['ত্রিকোণমিতি', 'SSC'],
        createdAt: now,
      },
      {
        id: 'qb_phy_01',
        ownerId: adminId,
        scope: 'public_approved',
        educationLevel: 'মাধ্যমিক (SSC)',
        className: '৯ম শ্রেণি / Class 9',
        subject: 'পদার্থ বিজ্ঞান',
        chapter: 'অধ্যায় ৩: বল',
        topic: 'নিউটনের গতিসূত্র',
        board: 'ঢাকা বোর্ড (Dhaka Board)',
        academicYear: '২০২৬',
        type: 'short_question',
        difficulty: 'easy',
        marks: 2,
        text: 'নিউটনের দ্বিতীয় গতিসূত্রটি বিবৃত করো এবং বলের একক নিউটন (N) সংজ্ঞায়িত করো।',
        markingScheme: 'সূত্রের সঠিক বিবৃতি: ১ নম্বর; ১ নিউটনের সংজ্ঞা: ১ নম্বর।',
        tags: ['বল', 'পদার্থ বিজ্ঞান'],
        createdAt: now,
      }
    );

    const paper1Id = 'paper_ssc_math_model_01';
    const paper2Id = 'paper_ssc_phy_paid_01';

    draft.papers.push(
      {
        id: paper1Id,
        ownerId: teacherId,
        ownerName: 'মোঃ রাশেদুল ইসলাম',
        institutionId: instId,
        metadata: {
          examType: 'model_test',
          title: 'এসএসসি গণিত মডেল টেস্ট — ২০২৬ (অধ্যায় ৩ ও ৯)',
          institutionName: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ',
          academicYear: '২০২৬',
          className: '১০ম শ্রেণি / Class 10 (SSC)',
          group: 'science',
          subject: 'গণিত',
          subjectCode: '109',
          board: 'ঢাকা বোর্ড (Dhaka Board)',
          curriculum: 'nctb',
          textbookEdition: '২০২৬ সংস্করণ',
          examDate: new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
          durationHours: 0,
          durationMinutes: 30,
          totalMarks: 10,
          language: 'bn',
          instructions: 'সকল প্রশ্নের উত্তর দেওয়া আবশ্যক। বহুনির্বাচনি প্রশ্নের সঠিক উত্তর নির্বাচন করো।',
        },
        syllabus: {
          pageRanges: [
            { id: 'pr_p1_1', startPage: 42, endPage: 68 },
            { id: 'pr_p1_2', startPage: 175, endPage: 196 },
          ],
          chapters: ['অধ্যায় ৩: বীজগাণিতিক রাশি', 'অধ্যায় ৯: ত্রিকোণমিতিক অনুপাত'],
          topics: ['মান নির্ণয়', 'ত্রিকোণমিতিক অভেদ'],
          manualText: 'বীজগাণিতিক সূত্রাবলি এবং সূক্ষ্মকোণের ত্রিকোণমিতিক অনুপাত।',
          uploadedFileIds: [],
          savedSyllabusId: 'qs_nctb-2026-c10-math',
        },
        distribution: [
          {
            id: 'dist_1',
            type: 'mcq',
            totalQuestions: 4,
            answerCount: 4,
            marksPerQuestion: 1,
            totalMarks: 4,
            isRequired: true,
            instruction: 'সঠিক উত্তরটি বাছাই করো।',
          },
          {
            id: 'dist_2',
            type: 'short_question',
            totalQuestions: 2,
            answerCount: 2,
            marksPerQuestion: 3,
            totalMarks: 6,
            isRequired: true,
            instruction: 'সংক্ষিপ্ত ও গাণিতিক উত্তর দাও।',
          },
        ],
        difficulty: {
          mode: 'mixed',
          easyPercent: 40,
          moderatePercent: 40,
          difficultPercent: 20,
        },
        sets: [
          { id: 'set_a', name: 'সেট ক', label: 'ক' },
          { id: 'set_b', name: 'সেট খ', label: 'খ' },
        ],
        questions: [
          {
            id: 'q_m_1',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'mcq',
            numberLabel: '১',
            text: 'যদি x + 1/x = 4 হয়, তবে x^2 + 1/x^2 এর মান কত?',
            options: ['12', '14', '16', '18'],
            correctAnswer: '14',
            correctOptionIndices: [1],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_m_2',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'mcq',
            numberLabel: '২',
            text: 'sin 30° + cos 60° এর মান নিচের কোনটি?',
            options: ['0', '1/2', '1', '√3/2'],
            correctAnswer: '1',
            correctOptionIndices: [2],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_m_3',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'true_false',
            numberLabel: '৩',
            text: 'সকল সূক্ষ্মকোণ θ এর জন্য sin²θ + cos²θ = 1 সত্য।',
            options: ['সত্য (True)', 'মিথ্যা (False)'],
            correctAnswer: 'সত্য (True)',
            correctOptionIndices: [0],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_m_4',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'mcq',
            numberLabel: '৪',
            text: 'a - b = 3 এবং ab = 10 হলে, a² + b² এর মান কত?',
            options: ['19', '29', '39', '49'],
            correctAnswer: '29',
            correctOptionIndices: [1],
            marks: 1,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_m_5',
            setId: 'set_a',
            sectionTitle: 'খ বিভাগ: সংক্ষিপ্ত ও গাণিতিক প্রশ্ন',
            type: 'short_question',
            numberLabel: '৫',
            text: 'p + q = 7 এবং pq = 12 হলে, p³ + q³ এর মান নির্ণয় করো।',
            correctAnswer: '91',
            markingScheme: 'সূত্র প্রয়োগ ১ নম্বর, মান বসানো ১ নম্বর, সঠিক উত্তর 91 নির্ণয়ে ১ নম্বর।',
            marks: 3,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_m_6',
            setId: 'set_a',
            sectionTitle: 'খ বিভাগ: সংক্ষিপ্ত ও গাণিতিক প্রশ্ন',
            type: 'short_question',
            numberLabel: '৬',
            text: 'প্রমাণ করো যে, (1 / (1 + sin²A)) + (1 / (1 + cosec²A)) = 1।',
            correctAnswer: 'বামপক্ষ = 1/(1+sin²A) + sin²A/(sin²A+1) = (1+sin²A)/(1+sin²A) = 1 (প্রমাণিত)',
            markingScheme: 'cosec²A = 1/sin²A রূপান্তর ১.৫ নম্বর, ভগ্নাংশের যোগ ও সরলীকরণ ১.৫ নম্বর।',
            marks: 3,
            difficulty: 'difficult',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          // Set B equivalent alternative questions
          {
            id: 'q_mb_1',
            setId: 'set_b',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'mcq',
            numberLabel: '১',
            text: 'যদি y - 1/y = 3 হয়, তবে y^2 + 1/y^2 এর মান কত?',
            options: ['7', '9', '11', '13'],
            correctAnswer: '11',
            correctOptionIndices: [2],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_mb_2',
            setId: 'set_b',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'mcq',
            numberLabel: '২',
            text: 'tan 45° × cot 45° এর মান কত?',
            options: ['0', '1', '2', '√3'],
            correctAnswer: '1',
            correctOptionIndices: [1],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_mb_3',
            setId: 'set_b',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'true_false',
            numberLabel: '৩',
            text: 'sec²θ - tan²θ = 1 একটি মৌলিক ত্রিকোণমিতিক অভেদ।',
            options: ['সত্য (True)', 'মিথ্যা (False)'],
            correctAnswer: 'সত্য (True)',
            correctOptionIndices: [0],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_mb_4',
            setId: 'set_b',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি প্রশ্ন',
            type: 'mcq',
            numberLabel: '৪',
            text: 'a + b = 8 এবং ab = 15 হলে, a² + b² এর মান কত?',
            options: ['34', '44', '54', '64'],
            correctAnswer: '34',
            correctOptionIndices: [0],
            marks: 1,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_mb_5',
            setId: 'set_b',
            sectionTitle: 'খ বিভাগ: সংক্ষিপ্ত ও গাণিতিক প্রশ্ন',
            type: 'short_question',
            numberLabel: '৫',
            text: 'm - n = 5 এবং mn = 6 হলে, m³ - n³ এর মান নির্ণয় করো।',
            correctAnswer: '215',
            markingScheme: 'সূত্র প্রয়োগ ১ নম্বর, মান বসানো ১ নম্বর, উত্তর 215 নির্ণয়ে ১ নম্বর।',
            marks: 3,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_mb_6',
            setId: 'set_b',
            sectionTitle: 'খ বিভাগ: সংক্ষিপ্ত ও গাণিতিক প্রশ্ন',
            type: 'short_question',
            numberLabel: '৬',
            text: 'প্রমাণ করো যে, (1 / (1 + cos²A)) + (1 / (1 + sec²A)) = 1।',
            correctAnswer: 'বামপক্ষ = 1/(1+cos²A) + cos²A/(cos²A+1) = 1 (প্রমাণিত)',
            markingScheme: 'sec²A = 1/cos²A রূপান্তর ১.৫ নম্বর, যোগ ও প্রমাণ ১.৫ নম্বর।',
            marks: 3,
            difficulty: 'difficult',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
        ],
        validationReport: {
          marksVerified: true,
          declaredTotalMarks: 10,
          computedTotalMarksPerSet: { set_a: 10, set_b: 10 },
          syllabusCoverageSummary: 'অধ্যায় ৩ (পৃষ্ঠা ৪২–৬৮) এবং অধ্যায় ৯ (পৃষ্ঠা ১৭৫–১৯৬) সম্পূর্ণ কভার করা হয়েছে।',
          spellingAndGrammarNotes: ['কোনো বানান ত্রুটি পাওয়া যায়নি।'],
          clarityWarnings: [],
          ambiguityFlags: [],
          mathVerificationNotes: ['সকল গাণিতিক সমাধান যাচাইকৃত।'],
          repetitionCheckPassed: true,
          generatedAt: now,
        },
        design: {
          templateStyle: 'private_school',
          orientation: 'portrait',
          marginTopMm: 14,
          marginRightMm: 14,
          marginBottomMm: 14,
          marginLeftMm: 14,
          headerText: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ — মডেল টেস্ট ২০২৬',
          footerText: 'সততা ও মনোযোগের সাথে উত্তর লেখো',
          showPageNumbers: true,
          institutionName: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ',
          teacherName: 'মোঃ রাশেদুল ইসলাম',
          contactMobile: '01811000001',
          institutionAddress: 'ধানমন্ডি, ঢাকা-১২০৫',
          watermark: {
            enabled: true,
            text: 'JOGBIOG',
            position: 'diagonal',
            size: 38,
            color: '#0f294a',
            opacity: 0.1,
            rotation: -32,
            font: 'Hind Siliguri',
            showContactLine: true,
          },
        },
        status: 'published',
        publishConfig: {
          target: 'both',
          visibility: 'public',
          accessType: 'free',
          feeAmount: 0,
          allowedAttempts: 3,
          showAnswerKey: true,
          allowedSetIds: ['set_a', 'set_b'],
          categoryTags: ['SSC', 'গণিত', 'মডেল টেস্ট'],
        },
        shareToken: crypto.randomBytes(6).toString('hex'),
        participantsCount: 0,
        downloadsCount: 0,
        versions: [
          {
            versionId: 'v1',
            savedAt: now,
            savedBy: 'মোঃ রাশেদুল ইসলাম',
            note: 'প্রাথমিক সংস্করণ প্রকাশিত',
            questionsCount: 12,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: paper2Id,
        ownerId: adminId,
        ownerName: 'সুপার অ্যাডমিন (JOGBIOG)',
        institutionId: instId,
        metadata: {
          examType: 'scholarship',
          title: 'নবম শ্রেণি পদার্থবিজ্ঞান মেধা বৃত্তি পরীক্ষা — ২০২৬',
          institutionName: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ',
          academicYear: '২০২৬',
          className: '৯ম শ্রেণি / Class 9',
          group: 'science',
          subject: 'পদার্থ বিজ্ঞান',
          subjectCode: '136',
          board: 'ঢাকা বোর্ড (Dhaka Board)',
          curriculum: 'nctb',
          examDate: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10),
          durationHours: 0,
          durationMinutes: 25,
          totalMarks: 10,
          language: 'bn',
          instructions: 'প্রদত্ত সিলেবাস (গতি ও বল) থেকে প্রশ্ন তৈরি। মেধা বৃত্তি পরীক্ষার জন্য নির্ধারিত ফি প্রযোজ্য।',
        },
        syllabus: {
          pageRanges: [{ id: 'pr_p2_1', startPage: 28, endPage: 82 }],
          chapters: ['অধ্যায় ২: গতি', 'অধ্যায় ৩: বল'],
          topics: ['গতির সমীকরণ', 'নিউটনের সূত্র'],
          manualText: 'বেগ, ত্বরণ, বল, ভরবেগ।',
          uploadedFileIds: [],
          savedSyllabusId: 'qs_nctb-2026-c09-physics',
        },
        distribution: [
          {
            id: 'dist_p2_1',
            type: 'mcq',
            totalQuestions: 5,
            answerCount: 5,
            marksPerQuestion: 1,
            totalMarks: 5,
            isRequired: true,
          },
          {
            id: 'dist_p2_2',
            type: 'mathematical',
            totalQuestions: 1,
            answerCount: 1,
            marksPerQuestion: 5,
            totalMarks: 5,
            isRequired: true,
          },
        ],
        difficulty: {
          mode: 'mixed',
          easyPercent: 30,
          moderatePercent: 50,
          difficultPercent: 20,
        },
        sets: [{ id: 'set_a', name: 'সেট ক', label: 'ক' }],
        questions: [
          {
            id: 'q_p_1',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি',
            type: 'mcq',
            numberLabel: '১',
            text: 'বলের এসআই (SI) একক কোনটি?',
            options: ['জুল (J)', 'নিউটন (N)', 'ওয়াট (W)', 'প্যাসকেল (Pa)'],
            correctAnswer: 'নিউটন (N)',
            correctOptionIndices: [1],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_p_2',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি',
            type: 'mcq',
            numberLabel: '২',
            text: 'সমবেগে চলমান কোনো বস্তুর ত্বরণ কত?',
            options: ['সর্বোচ্চ', 'ঋণাত্মক', 'শূন্য', 'ধনাত্মক'],
            correctAnswer: 'শূন্য',
            correctOptionIndices: [2],
            marks: 1,
            difficulty: 'easy',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_p_3',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি',
            type: 'mcq',
            numberLabel: '৩',
            text: '10 kg ভরের একটি বস্তুর উপর 20 N বল প্রয়োগ করলে ত্বরণ কত হবে?',
            options: ['0.5 m/s²', '2 m/s²', '10 m/s²', '200 m/s²'],
            correctAnswer: '2 m/s²',
            correctOptionIndices: [1],
            marks: 1,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_p_4',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি',
            type: 'mcq',
            numberLabel: '৪',
            text: 'ভরবেগের মাত্রা সমীকরণ কোনটি?',
            options: ['[MLT⁻¹]', '[MLT⁻²]', '[ML²T⁻²]', '[MT⁻¹]'],
            correctAnswer: '[MLT⁻¹]',
            correctOptionIndices: [0],
            marks: 1,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_p_5',
            setId: 'set_a',
            sectionTitle: 'ক বিভাগ: বহুনির্বাচনি',
            type: 'mcq',
            numberLabel: '৫',
            text: 'স্থির অবস্থান থেকে 4 m/s² সুষম ত্বরণে 5 সেকেন্ডে অতিক্রান্ত দূরত্ব কত?',
            options: ['20 m', '40 m', '50 m', '100 m'],
            correctAnswer: '50 m',
            correctOptionIndices: [2],
            marks: 1,
            difficulty: 'difficult',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
          {
            id: 'q_p_6',
            setId: 'set_a',
            sectionTitle: 'খ বিভাগ: গাণিতিক সমস্যা',
            type: 'mathematical',
            numberLabel: '৬',
            text: '5 kg ভরের একটি স্থির বস্তুর উপর 15 N বল 4 সেকেন্ড ধরে ক্রিয়া করে। বস্তুটির শেষ বেগ এবং ৪ সেকেন্ডে অতিক্রান্ত দূরত্ব নির্ণয় করো।',
            correctAnswer: 'a = F/m = 3 m/s², v = 12 m/s, s = 24 m',
            markingScheme: 'ত্বরণ নির্ণয় ১.৫ নম্বর, শেষ বেগ ১.৫ নম্বর, দূরত্ব নির্ণয় ২ নম্বর।',
            marks: 5,
            difficulty: 'moderate',
            sourceType: 'verified_syllabus',
            isApproved: true,
          },
        ],
        validationReport: {
          marksVerified: true,
          declaredTotalMarks: 10,
          computedTotalMarksPerSet: { set_a: 10 },
          syllabusCoverageSummary: 'অধ্যায় ২ ও ৩ (পৃষ্ঠা ২৮–৮২) যাচাইকৃত।',
          spellingAndGrammarNotes: [],
          clarityWarnings: [],
          ambiguityFlags: [],
          mathVerificationNotes: ['গাণিতিক সমস্যা যাচাইকৃত (v=12 m/s, s=24 m)।'],
          repetitionCheckPassed: true,
          generatedAt: now,
        },
        design: {
          templateStyle: 'college',
          orientation: 'portrait',
          marginTopMm: 15,
          marginRightMm: 15,
          marginBottomMm: 15,
          marginLeftMm: 15,
          headerText: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ — মেধা বৃত্তি পরীক্ষা ২০২৬',
          footerText: 'JOGBIOG QUESTION STUDIO',
          showPageNumbers: true,
          institutionName: 'ঢাকা মডেল একাডেমি অ্যান্ড কলেজ',
          teacherName: 'সুপার অ্যাডমিন',
          contactMobile: '01712438105',
          institutionAddress: 'ধানমন্ডি, ঢাকা-১২০৫',
          watermark: {
            enabled: true,
            text: 'ঢাকা মডেল একাডেমি',
            position: 'diagonal',
            size: 32,
            color: '#1d4ed8',
            opacity: 0.08,
            rotation: -30,
            font: 'Hind Siliguri',
          },
        },
        status: 'published',
        publishConfig: {
          target: 'both',
          visibility: 'public',
          accessType: 'paid',
          feeAmount: 50,
          allowedAttempts: 1,
          showAnswerKey: false,
          allowedSetIds: ['set_a'],
          categoryTags: ['বৃত্তি পরীক্ষা', 'পদার্থবিজ্ঞান', 'নবম শ্রেণি'],
        },
        shareToken: crypto.randomBytes(6).toString('hex'),
        participantsCount: 0,
        downloadsCount: 0,
        versions: [
          {
            versionId: 'v1',
            savedAt: now,
            savedBy: 'সুপার অ্যাডমিন (JOGBIOG)',
            note: 'পাবলিশ করা হয়েছে',
            questionsCount: 6,
          },
        ],
        createdAt: now,
        updatedAt: now,
      }
    );
  });
}
