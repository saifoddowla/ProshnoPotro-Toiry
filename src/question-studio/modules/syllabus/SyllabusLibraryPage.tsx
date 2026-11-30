import {
  ArrowRight,
  BookOpen,
  CalendarSync,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FileCheck2,
  FileUp,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../services/apiClient';
import {
  BD_CLASSES,
  CURRICULUM_LABELS,
  getSubjectsForQsClass,
  normalizeYearDigits,
  toBnDigits,
} from '../../shared/i18n';
import {
  CurriculumSystem,
  PageRange,
  SyllabusChapterEntry,
  SyllabusDocument,
} from '../../shared/types';

function parseBnOrEnPageRange(raw?: string): PageRange | null {
  if (!raw) return null;
  const ascii = normalizeYearDigits(raw);
  const nums = ascii.match(/\d+/g);
  if (!nums || nums.length === 0) return null;
  const startPage = Math.max(1, Number(nums[0]) || 1);
  const endPage = nums.length > 1 ? Math.max(startPage, Number(nums[1]) || startPage) : startPage;
  return { id: `pr_${startPage}_${endPage}`, startPage, endPage };
}

export const SyllabusLibraryPage: React.FC = () => {
  const { lang, user, notify, navigate } = useStudio();
  const [syllabi, setSyllabi] = useState<SyllabusDocument[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  // Filters
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterClass, setFilterClass] = useState<string>('all');
  const [filterSubject, setFilterSubject] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});

  // Clone Year Modal
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [cloneSourceYear, setCloneSourceYear] = useState('২০২৬');
  const [cloneTargetYear, setCloneTargetYear] = useState('২০২৭');
  const [cloneSingleId, setCloneSingleId] = useState<string | null>(null);
  const [cloning, setCloning] = useState(false);

  // Add Form state
  const [curriculum, setCurriculum] = useState<CurriculumSystem>('nctb');
  const [academicYear, setAcademicYear] = useState('২০২৬');
  const [curriculumVersion, setCurriculumVersion] = useState('NCTB-২০২৬');
  const [className, setClassName] = useState(BD_CLASSES[2]);
  const formSubjects = useMemo(() => getSubjectsForQsClass(className), [className]);
  const [subject, setSubject] = useState('প্রাথমিক বাংলা');
  const [chapter, setChapter] = useState('');
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(30);
  const [topics, setTopics] = useState('');
  const [chaptersLines, setChaptersLines] = useState('');
  const [learningOutcomes, setLearningOutcomes] = useState('');
  const [contentExcerpt, setContentExcerpt] = useState('');
  const [uploadedFile, setUploadedFile] = useState<{
    fileName: string;
    fileUrl: string;
    mimeType: string;
  } | null>(null);

  // Edit Modal state
  const [editingDoc, setEditingDoc] = useState<SyllabusDocument | null>(null);
  const [editYear, setEditYear] = useState('');
  const [editVersion, setEditVersion] = useState('');
  const [editChapterTitle, setEditChapterTitle] = useState('');
  const [editLearningOutcomes, setEditLearningOutcomes] = useState('');
  const [editChapters, setEditChapters] = useState<SyllabusChapterEntry[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadSyllabi = useCallback(async () => {
    try {
      const res = await apiRequest<{ syllabi: SyllabusDocument[] }>('/syllabus');
      setSyllabi(res.syllabi || []);
    } catch {
      setSyllabi([]);
    }
  }, []);

  useEffect(() => {
    loadSyllabi();
  }, [loadSyllabi]);

  const availableYears = useMemo(() => {
    const map = new Map<string, string>();
    syllabi.forEach((s) => {
      const norm = normalizeYearDigits(s.academicYear);
      if (norm && !map.has(norm)) map.set(norm, s.academicYear);
    });
    return Array.from(map.entries()).map(([norm, label]) => ({ norm, label }));
  }, [syllabi]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>(syllabi.map((s) => s.className));
    return BD_CLASSES.filter((c) => set.has(c)).concat(
      Array.from(set).filter((c) => !BD_CLASSES.includes(c))
    );
  }, [syllabi]);

  const availableSubjects = useMemo(() => {
    const source = filterClass === 'all' ? syllabi : syllabi.filter((s) => s.className === filterClass);
    const set = new Set<string>(source.map((s) => s.subject));
    return Array.from(set);
  }, [syllabi, filterClass]);

  const filteredSyllabi = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return syllabi.filter((s) => {
      if (filterYear !== 'all' && normalizeYearDigits(s.academicYear) !== filterYear) return false;
      if (filterClass !== 'all' && s.className !== filterClass) return false;
      if (filterSubject !== 'all' && s.subject !== filterSubject) return false;
      if (q) {
        const hay = [
          s.className,
          s.subject,
          s.chapter,
          s.academicYear,
          ...(s.topics || []),
          ...(s.structuredChapters?.map((c) => c.title) || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [syllabi, filterYear, filterClass, filterSubject, searchQuery]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest<{ fileName: string; fileUrl: string; mimeType: string }>(
        '/syllabus/upload',
        { method: 'POST', body: fd }
      );
      setUploadedFile(res);
      notify('success', `${res.fileName} আপলোড সম্পন্ন।`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('auth');
      return;
    }

    const parsedChapters: SyllabusChapterEntry[] = chaptersLines
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const parts = line.split('|').map((p) => p.trim());
        return {
          id: `ch_${Date.now()}_${idx + 1}`,
          chapterNo: idx + 1,
          title: parts[0],
          pageRange: parts[1] || undefined,
          lessons: parts[2]
            ? parts[2]
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean)
            : undefined,
        };
      });

    try {
      await apiRequest('/syllabus', {
        method: 'POST',
        body: JSON.stringify({
          curriculum,
          academicYear,
          curriculumVersion,
          className,
          subject,
          chapter,
          pageRanges: [{ id: `pr_${Date.now()}`, startPage, endPage }],
          topics: topics
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          structuredChapters: parsedChapters.length > 0 ? parsedChapters : undefined,
          learningOutcomes,
          contentExcerpt:
            contentExcerpt ||
            (parsedChapters.length > 0
              ? parsedChapters
                  .map(
                    (c) =>
                      `${toBnDigits(c.chapterNo)}. ${c.title}${c.pageRange ? ` (পৃষ্ঠা ${c.pageRange})` : ''}`
                  )
                  .join('\n')
              : ''),
          uploadedFileName: uploadedFile?.fileName,
          uploadedFileUrl: uploadedFile?.fileUrl,
          uploadedFileMime: uploadedFile?.mimeType,
        }),
      });
      notify('success', 'সিলেবাস লাইব্রেরিতে সংরক্ষিত হয়েছে।');
      setShowAdd(false);
      setChapter('');
      setChaptersLines('');
      setTopics('');
      loadSyllabi();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed');
    }
  };

  const openEditModal = (doc: SyllabusDocument) => {
    if (!user) {
      navigate('auth');
      return;
    }
    setEditingDoc(doc);
    setEditYear(doc.academicYear);
    setEditVersion(doc.curriculumVersion);
    setEditChapterTitle(doc.chapter);
    setEditLearningOutcomes(doc.learningOutcomes || '');
    setEditChapters(
      doc.structuredChapters && doc.structuredChapters.length > 0
        ? doc.structuredChapters.map((c) => ({ ...c, lessons: c.lessons ? [...c.lessons] : [] }))
        : [
            {
              id: `ch_edit_${Date.now()}`,
              chapterNo: 1,
              title: doc.chapter,
              pageRange: doc.pageRanges[0]
                ? `${doc.pageRanges[0].startPage}–${doc.pageRanges[0].endPage}`
                : '',
              lessons: doc.topics || [],
            },
          ]
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setSavingEdit(true);
    try {
      const cleanedChapters = editChapters
        .filter((c) => c.title.trim())
        .map((c, idx) => ({
          ...c,
          chapterNo: Number(c.chapterNo) || idx + 1,
          title: c.title.trim(),
          pageRange: c.pageRange?.trim() || undefined,
          lessons: (c.lessons || []).map((l) => l.trim()).filter(Boolean),
        }));

      const parsedRanges = cleanedChapters
        .map((c) => parseBnOrEnPageRange(c.pageRange))
        .filter((x): x is PageRange => Boolean(x));

      const pageRanges: PageRange[] =
        parsedRanges.length > 0
          ? [
              {
                id: `pr_${editingDoc.id}`,
                startPage: Math.min(...parsedRanges.map((r) => r.startPage)),
                endPage: Math.max(...parsedRanges.map((r) => r.endPage)),
              },
            ]
          : editingDoc.pageRanges;

      const topicsList = cleanedChapters.flatMap((c) =>
        c.lessons && c.lessons.length > 0 ? [c.title, ...c.lessons] : [c.title]
      );

      await apiRequest(`/syllabus/${editingDoc.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          academicYear: editYear.trim() || editingDoc.academicYear,
          curriculumVersion: editVersion.trim() || editingDoc.curriculumVersion,
          chapter: editChapterTitle.trim() || editingDoc.chapter,
          learningOutcomes: editLearningOutcomes,
          structuredChapters: cleanedChapters,
          pageRanges,
          topics: topicsList,
          contentExcerpt: cleanedChapters
            .map(
              (c) =>
                `${toBnDigits(c.chapterNo)}. ${c.title}${c.pageRange ? ` (পৃষ্ঠা ${c.pageRange})` : ''}`
            )
            .join('\n'),
        }),
      });
      notify('success', 'সিলেবাস ও অধ্যায়সমূহ সফলভাবে হালনাগাদ হয়েছে।');
      setEditingDoc(null);
      loadSyllabi();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCloneYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('auth');
      return;
    }
    if (!cloneTargetYear.trim()) return;
    setCloning(true);
    try {
      const res = await apiRequest<{ clonedCount: number }>('/syllabus/clone-year', {
        method: 'POST',
        body: JSON.stringify({
          sourceYear: cloneSingleId ? undefined : cloneSourceYear,
          targetYear: cloneTargetYear.trim(),
          syllabusId: cloneSingleId || undefined,
        }),
      });
      notify(
        'success',
        `${cloneTargetYear} শিক্ষাবর্ষের জন্য ${toBnDigits(res.clonedCount)}টি সিলেবাস কপি হয়েছে।`
      );
      setShowCloneModal(false);
      setCloneSingleId(null);
      loadSyllabi();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Clone failed');
    } finally {
      setCloning(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/syllabus/${id}`, { method: 'DELETE' });
      loadSyllabi();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleUseInGenerator = (s: SyllabusDocument) => {
    try {
      sessionStorage.setItem('qs_preselect_syllabus_id', s.id);
    } catch {
      // ignore
    }
    navigate('generator');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
            NCTB (৩য়–৬ষ্ঠ শ্রেণিসহ) ও শিক্ষাবর্ষভিত্তিক সিলেবাস ভান্ডার
          </span>
          <h1 className="text-2xl font-bold text-white">
            {lang === 'bn' ? 'সিলেবাস লাইব্রেরি' : 'Syllabus Library'}
          </h1>
          <p className="text-sm text-blue-100 mt-1">
            {lang === 'bn'
              ? 'প্রতি বছর পরিবর্তনশীল পাঠ্যসূচি, অধ্যায় ও পৃষ্ঠা নম্বর সংরক্ষণ, সম্পাদনা এবং প্রশ্ন জেনারেটরে ব্যবহার করুন।'
              : 'Manage NCTB, General, Madrasah, English Medium, and yearly-updated syllabi.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!user) {
                navigate('auth');
                return;
              }
              setCloneSingleId(null);
              setShowCloneModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-blue-800 hover:bg-blue-700 text-white text-xs font-semibold border border-blue-400 cursor-pointer"
          >
            <CalendarSync className="w-4 h-4" />
            <span>নতুন শিক্ষাবর্ষে কপি</span>
          </button>
          <button
            type="button"
            onClick={() => (user ? setShowAdd(!showAdd) : navigate('auth'))}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'নতুন সিলেবাস যোগ' : 'Add Syllabus'}</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block font-semibold text-slate-600 mb-1">শিক্ষাবর্ষ</label>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="all">সকল শিক্ষাবর্ষ ({toBnDigits(syllabi.length)})</option>
            {availableYears.map((y) => (
              <option key={y.norm} value={y.norm}>
                শিক্ষাবর্ষ {y.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-600 mb-1">শ্রেণি</label>
          <select
            value={filterClass}
            onChange={(e) => {
              const nextClass = e.target.value;
              setFilterClass(nextClass);
              if (nextClass !== 'all') {
                const validForClass = new Set(syllabi.filter((s) => s.className === nextClass).map((s) => s.subject));
                if (filterSubject !== 'all' && !validForClass.has(filterSubject)) {
                  setFilterSubject('all');
                }
              }
            }}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="all">সকল শ্রেণি</option>
            {availableClasses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-600 mb-1">বিষয়</label>
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="all">সকল বিষয়</option>
            {availableSubjects.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-600 mb-1">অনুসন্ধান</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="অধ্যায়, বিষয় বা বই খুঁজুন..."
              className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Add Syllabus Form */}
      {showAdd && (
        <form
          onSubmit={handleSave}
          className="bg-white border-2 border-blue-300 rounded-xl p-6 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-blue-950">নতুন সিলেবাস যোগ করুন</h2>
            <button type="button" onClick={() => setShowAdd(false)} className="text-slate-500">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <select
              value={curriculum}
              onChange={(e) => setCurriculum(e.target.value as CurriculumSystem)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {(Object.keys(CURRICULUM_LABELS) as CurriculumSystem[]).map((c) => (
                <option key={c} value={c}>
                  {CURRICULUM_LABELS[c][lang]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="শিক্ষাবর্ষ (যেমন: ২০২৬)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={curriculumVersion}
              onChange={(e) => setCurriculumVersion(e.target.value)}
              placeholder="কারিকুলাম সংস্করণ"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={className}
              onChange={(e) => {
                const nextClass = e.target.value;
                setClassName(nextClass);
                const nextList = getSubjectsForQsClass(nextClass);
                if (nextList.length > 0 && !nextList.some((s) => s.name === subject)) {
                  setSubject(nextList[0].name);
                }
              }}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {BD_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {formSubjects.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={startPage}
                onChange={(e) => setStartPage(Number(e.target.value))}
                placeholder="শুরুর পৃষ্ঠা"
                className="px-2 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
              <input
                type="number"
                value={endPage}
                onChange={(e) => setEndPage(Number(e.target.value))}
                placeholder="শেষ পৃষ্ঠা"
                className="px-2 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>

          <input
            type="text"
            required
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            placeholder="সিলেবাস / বইয়ের শিরোনাম *"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              অধ্যায় তালিকা (প্রতি লাইনে ১টি: অধ্যায়ের নাম | পৃষ্ঠা রেঞ্জ | পাঠসমূহ কমা দিয়ে — ঐচ্ছিক)
            </label>
            <textarea
              rows={4}
              value={chaptersLines}
              onChange={(e) => setChaptersLines(e.target.value)}
              placeholder={`আমাদের পরিবেশ | ১–১২ | প্রাকৃতিক পরিবেশ, সামাজিক পরিবেশ\nগুণ ও ভাগ | ১–১৬ | গুণ করার প্রক্রিয়া, ভাগ`}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <input
            type="text"
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
            placeholder="টপিকসমূহ (কমা দিয়ে লিখুন)"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={learningOutcomes}
            onChange={(e) => setLearningOutcomes(e.target.value)}
            placeholder="শিখনফল (Learning Outcomes)"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />
          <textarea
            rows={2}
            value={contentExcerpt}
            onChange={(e) => setContentExcerpt(e.target.value)}
            placeholder="পাঠ্যবইয়ের মূল অংশ / তথ্য..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 cursor-pointer">
              <FileUp className="w-4 h-4 text-blue-700" />
              <span>{uploadedFile ? uploadedFile.fileName : 'PDF / DOCX / Image আপলোড'}</span>
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Syllabus Cards Grid */}
      <div className="grid md:grid-cols-2 gap-4">
        {filteredSyllabi.map((s) => {
          const isExpanded = !!expandedCardIds[s.id];
          const canModify =
            user &&
            (user.id === s.ownerId || user.role === 'super_admin' || user.role === 'admin');
          const chapterCount = s.structuredChapters?.length || 0;

          return (
            <div
              key={s.id}
              className="bg-white border-2 border-blue-200 hover:border-orange-400 rounded-xl p-5 flex flex-col justify-between space-y-3 transition-colors"
            >
              <div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {CURRICULUM_LABELS[s.curriculum][lang]}
                  </span>
                  <span>•</span>
                  <span className="font-semibold text-orange-700">শিক্ষাবর্ষ {s.academicYear}</span>
                  <span>•</span>
                  <span>{s.curriculumVersion}</span>
                </div>
                <h3 className="text-base font-bold text-blue-950 mt-1.5">
                  {s.className} — {s.subject}
                </h3>
                <div className="text-sm font-medium text-slate-800 mt-1">{s.chapter}</div>
                {s.pageRanges.length > 0 && (
                  <div className="text-xs text-slate-600 mt-1 font-mono-num">
                    পৃষ্ঠা: {s.pageRanges.map((pr) => `${pr.startPage}–${pr.endPage}`).join(', ')}
                  </div>
                )}

                {chapterCount > 0 && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCardIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-orange-600 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>
                        অধ্যায় তালিকা দেখুন ({toBnDigits(chapterCount)}টি অধ্যায়)
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="mt-2 max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50 text-xs">
                        {s.structuredChapters!.map((ch) => (
                          <div key={ch.id} className="px-3 py-2">
                            <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
                              <span>
                                {toBnDigits(ch.chapterNo)}. {ch.title}
                              </span>
                              {ch.pageRange && (
                                <span className="text-[11px] font-mono-num text-blue-700 shrink-0">
                                  পৃষ্ঠা {ch.pageRange}
                                </span>
                              )}
                            </div>
                            {ch.lessons && ch.lessons.length > 0 && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                পাঠ: {ch.lessons.join(' • ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {s.learningOutcomes && (
                  <p className="text-xs text-slate-600 mt-2">{s.learningOutcomes}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-500">
                  <FileCheck2 className="w-4 h-4 text-emerald-600" />
                  <span>{s.uploadedFileName || 'যাচাইকৃত পাঠ্যসূচি'}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleUseInGenerator(s)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
                  >
                    <span>প্রশ্নে ব্যবহার</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  {user && (
                    <button
                      type="button"
                      onClick={() => {
                        setCloneSingleId(s.id);
                        setCloneTargetYear('২০২৭');
                        setShowCloneModal(true);
                      }}
                      title="নতুন শিক্ষাবর্ষে কপি"
                      className="p-1.5 text-blue-700 hover:bg-blue-50 rounded border border-blue-200 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {canModify && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
                        title="অধ্যায় ও সিলেবাস সম্পাদনা"
                        className="p-1.5 text-slate-700 hover:bg-slate-100 rounded border border-slate-200 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        title="মুছে ফেলুন"
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Clone Academic Year Modal */}
      {showCloneModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCloneYear}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border-2 border-blue-300 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-blue-950">
                {cloneSingleId
                  ? 'নির্বাচিত সিলেবাস নতুন শিক্ষাবর্ষে কপি'
                  : 'সকল সিলেবাস নতুন শিক্ষাবর্ষে কপি'}
              </h3>
              <button type="button" onClick={() => setShowCloneModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            {!cloneSingleId && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  কোন শিক্ষাবর্ষ থেকে কপি হবে?
                </label>
                <input
                  type="text"
                  required
                  value={cloneSourceYear}
                  onChange={(e) => setCloneSourceYear(e.target.value)}
                  placeholder="যেমন: ২০২৬"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                নতুন শিক্ষাবর্ষ লিখুন *
              </label>
              <input
                type="text"
                required
                value={cloneTargetYear}
                onChange={(e) => setCloneTargetYear(e.target.value)}
                placeholder="যেমন: ২০২৭"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              নতুন শিক্ষাবর্ষের কপি তৈরি হলে আপনি যেকোনো অধ্যায় বা পৃষ্ঠা নম্বর পরিবর্তন করে নিতে পারবেন।
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCloneModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={cloning}
                className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
              >
                {cloning ? 'কপি হচ্ছে...' : 'কপি তৈরি করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Syllabus & Chapters Modal */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 border-2 border-blue-400 shadow-2xl text-xs max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-blue-950">
                  সিলেবাস ও অধ্যায় সম্পাদনা — {editingDoc.className} ({editingDoc.subject})
                </h3>
              </div>
              <button type="button" onClick={() => setEditingDoc(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">শিক্ষাবর্ষ</label>
                  <input
                    type="text"
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">সংস্করণ</label>
                  <input
                    type="text"
                    value={editVersion}
                    onChange={(e) => setEditVersion(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">শিরোনাম</label>
                  <input
                    type="text"
                    value={editChapterTitle}
                    onChange={(e) => setEditChapterTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">শিখনফল / বিবরণ</label>
                <input
                  type="text"
                  value={editLearningOutcomes}
                  onChange={(e) => setEditLearningOutcomes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-blue-950">
                    অধ্যায় ও পাঠসমূহ ({toBnDigits(editChapters.length)}টি)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditChapters((prev) => [
                        ...prev,
                        {
                          id: `ch_new_${Date.now()}`,
                          chapterNo: prev.length + 1,
                          title: '',
                          pageRange: '',
                          lessons: [],
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>নতুন অধ্যায়</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {editChapters.map((ch, idx) => (
                    <div
                      key={ch.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                    >
                      <div className="grid sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="number"
                          min={1}
                          value={ch.chapterNo}
                          onChange={(e) =>
                            setEditChapters((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, chapterNo: Number(e.target.value) || idx + 1 }
                                  : item
                              )
                            )
                          }
                          className="sm:col-span-2 px-2 py-1.5 bg-white border border-slate-300 rounded font-mono-num"
                          placeholder="নং"
                        />
                        <input
                          type="text"
                          value={ch.title}
                          onChange={(e) =>
                            setEditChapters((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, title: e.target.value } : item
                              )
                            )
                          }
                          className="sm:col-span-6 px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold"
                          placeholder="অধ্যায়ের নাম"
                        />
                        <input
                          type="text"
                          value={ch.pageRange || ''}
                          onChange={(e) =>
                            setEditChapters((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, pageRange: e.target.value } : item
                              )
                            )
                          }
                          className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                          placeholder="পৃষ্ঠা (যেমন: ১–১৬)"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditChapters((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="sm:col-span-1 p-1.5 text-red-600 hover:bg-red-50 rounded justify-self-end"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={(ch.lessons || []).join(', ')}
                        onChange={(e) =>
                          setEditChapters((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    lessons: e.target.value
                                      .split(',')
                                      .map((s) => s.trim()),
                                  }
                                : item
                            )
                          )
                        }
                        placeholder="উপ-পাঠসমূহ (কমা দিয়ে লিখুন, ঐচ্ছিক)"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
              >
                {savingEdit ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

