import { Download, Play, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, buildExportDownloadUrl } from '../../services/apiClient';
import {
  BD_CLASSES,
  EXAM_TYPE_LABELS,
  formatBanglaDate,
  formatBDT,
  formatDuration,
  formatNumberByLang,
  getSubjectsForQsClass,
} from '../../shared/i18n';
import { ExamType } from '../../shared/types';

interface MarketplaceItem {
  id: string;
  title: string;
  examType: ExamType;
  institutionName: string;
  ownerName: string;
  className: string;
  subject: string;
  totalMarks: number;
  durationHours: number;
  durationMinutes: number;
  examDate: string;
  participantsCount: number;
  publishConfig: {
    target: 'online' | 'offline' | 'both';
    accessType: 'free' | 'paid';
    feeAmount: number;
    requiresCode: boolean;
  };
}

export const MarketplacePage: React.FC = () => {
  const { lang, user, navigate, requestHostLogin, notify } = useStudio();
  const [exams, setExams] = useState<MarketplaceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [accessType, setAccessType] = useState<'all' | 'free' | 'paid'>('all');
  const [className, setClassName] = useState('all');
  const [subject, setSubject] = useState('all');
  const availableSubjects = useMemo(() => getSubjectsForQsClass(className), [className]);
  const [examType, setExamType] = useState('all');
  const [sort, setSort] = useState('newest');

  const fetchExams = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (accessType !== 'all') params.set('accessType', accessType);
      if (className !== 'all') params.set('className', className);
      if (subject !== 'all') params.set('subject', subject);
      if (examType !== 'all') params.set('examType', examType);
      if (search.trim()) params.set('q', search.trim());
      params.set('sort', sort);
      const res = await apiRequest<{ examinations: MarketplaceItem[] }>(
        `/examinations/marketplace?${params.toString()}`
      );
      setExams(res.examinations || []);
    } catch {
      setExams([]);
    } finally {
      setLoading(false);
    }
  }, [accessType, className, subject, examType, search, sort]);

  useEffect(() => {
    fetchExams();
  }, [fetchExams]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500">
        <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
          গুরুত্বপূর্ণ ও জনপ্রিয় পরীক্ষা মার্কেটপ্লেস
        </span>
        <h1 className="text-2xl font-bold text-white">
          {lang === 'bn'
            ? 'প্রকাশিত প্রশ্নপত্র ও পরীক্ষা মার্কেটপ্লেস'
            : 'Published Question Papers & Examination Marketplace'}
        </h1>
        <p className="text-sm text-blue-100 mt-1">
          {lang === 'bn'
            ? 'ফ্রি ও পেইড অনলাইন মডেল টেস্ট, ভর্তি ও বৃত্তি পরীক্ষা এবং প্রিন্টযোগ্য প্রশ্নপত্র খুঁজুন।'
            : 'Discover free and paid online model tests, admission tests, scholarships, and printable exams.'}
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border-2 border-blue-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-blue-50 border border-blue-200 rounded-lg">
            {(['all', 'free', 'paid'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAccessType(t)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  accessType === t ? 'bg-blue-700 text-white shadow-xs' : 'text-blue-900 hover:bg-blue-100'
                }`}
              >
                {t === 'all'
                  ? lang === 'bn'
                    ? 'সকল পরীক্ষা'
                    : 'All'
                  : t === 'free'
                    ? lang === 'bn'
                      ? 'ফ্রি পরীক্ষা'
                      : 'Free'
                    : lang === 'bn'
                      ? 'পেইড পরীক্ষা'
                      : 'Paid'}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'bn' ? 'পরীক্ষা, প্রতিষ্ঠান বা বিষয় খুঁজুন...' : 'Search exams...'}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-4 gap-3 text-xs">
          <select
            value={className}
            onChange={(e) => {
              const nextClass = e.target.value;
              setClassName(nextClass);
              if (nextClass !== 'all') {
                const valid = getSubjectsForQsClass(nextClass);
                if (subject !== 'all' && !valid.some((s) => s.name === subject)) {
                  setSubject('all');
                }
              }
            }}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">{lang === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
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
            <option value="all">{lang === 'bn' ? 'সকল বিষয়' : 'All Subjects'}</option>
            {availableSubjects.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={examType}
            onChange={(e) => setExamType(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">{lang === 'bn' ? 'সকল ধরন' : 'All Categories'}</option>
            {(Object.keys(EXAM_TYPE_LABELS) as ExamType[]).map((k) => (
              <option key={k} value={k}>
                {EXAM_TYPE_LABELS[k][lang]}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="newest">{lang === 'bn' ? 'নতুনতম' : 'Newest'}</option>
            <option value="participants">{lang === 'bn' ? 'সর্বাধিক পরীক্ষার্থী' : 'Most Popular'}</option>
            <option value="fee_low">{lang === 'bn' ? 'কম ফি থেকে বেশি' : 'Fee: Low to High'}</option>
          </select>
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="p-10 text-center text-sm text-slate-500">লোড হচ্ছে...</div>
      ) : exams.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
          {lang === 'bn' ? 'কোনো প্রকাশিত পরীক্ষা পাওয়া যায়নি।' : 'No examinations found.'}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {exams.map((ex) => (
              <div
                key={ex.id}
                className="bg-white border-2 border-blue-200 hover:border-orange-400 rounded-xl p-5 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="text-xs text-blue-800 font-semibold flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200">{EXAM_TYPE_LABELS[ex.examType]?.[lang] || ex.examType}</span>
                    <span>•</span>
                    <span>{ex.className}</span>
                  </div>
                  <h3 className="text-base font-bold text-blue-950 mt-1.5">{ex.title}</h3>
                  <div className="text-xs text-slate-600 mt-1">
                    {ex.institutionName} • {ex.ownerName}
                  </div>

                  <div className="mt-4 pt-3 border-t border-blue-100 grid grid-cols-3 gap-2 text-xs font-mono-num text-slate-700">
                    <div>
                      <div className="text-[10px] text-slate-500">পূর্ণমান</div>
                      <div className="font-bold text-blue-950">{formatNumberByLang(ex.totalMarks, lang)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">সময়</div>
                      <div className="font-bold text-blue-950">
                        {formatDuration(ex.durationHours, ex.durationMinutes, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">অংশগ্রহণ</div>
                      <div className="font-bold text-orange-600">{formatNumberByLang(ex.participantsCount, lang)}</div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2">
                    তারিখ: {formatBanglaDate(ex.examDate, lang)}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-blue-100 flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-extrabold font-mono-num ${
                      ex.publishConfig.accessType === 'free' ? 'text-blue-700' : 'text-orange-600'
                    }`}
                  >
                    {formatBDT(ex.publishConfig.feeAmount, lang)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(ex.publishConfig.target === 'offline' || ex.publishConfig.target === 'both') &&
                      ex.publishConfig.accessType === 'free' && (
                        <a
                          href={buildExportDownloadUrl(`/export/${ex.id}/docx?setId=all`)}
                          onClick={(e) => {
                            if (!user) {
                              e.preventDefault();
                              const msg = 'লগইন করুন';
                              notify('info', msg);
                              requestHostLogin(msg);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>DOCX</span>
                        </a>
                      )}
                    {(ex.publishConfig.target === 'online' || ex.publishConfig.target === 'both') && (
                      <button
                        type="button"
                        onClick={() => navigate('online-exams', ex.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'অংশ নিন' : 'Take Exam'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
          ))}
        </div>
      )}
    </div>
  );
};
