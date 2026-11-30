import { BookOpen, Plus, Search, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../services/apiClient';
import { BD_BOARDS, BD_CLASSES, getSubjectsForQsClass, QUESTION_TYPE_LABELS } from '../../shared/i18n';
import { QuestionBankItem, QuestionType } from '../../shared/types';

export const QuestionBankPage: React.FC = () => {
  const { lang, user, notify, navigate } = useStudio();
  const [items, setItems] = useState<QuestionBankItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterClass, setFilterClass] = useState('all');
  const [filterSubject, setFilterSubject] = useState('all');
  const [filterScope, setFilterScope] = useState('all');
  const [showCreate, setShowCreate] = useState(false);

  // Create form
  const [text, setText] = useState('');
  const [className, setClassName] = useState(BD_CLASSES[8]);
  const formSubjects = useMemo(() => getSubjectsForQsClass(className), [className]);
  const filterSubjects = useMemo(() => getSubjectsForQsClass(filterClass), [filterClass]);
  const [subject, setSubject] = useState('গণিত');
  const [chapter, setChapter] = useState('');
  const [topic, setTopic] = useState('');
  const [board, setBoard] = useState(BD_BOARDS[0]);
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [difficulty, setDifficulty] = useState<'easy' | 'moderate' | 'difficult'>('moderate');
  const [marks, setMarks] = useState(1);
  const [optionsText, setOptionsText] = useState('বিকল্প ১ | বিকল্প ২ | বিকল্প ৩ | বিকল্প ৪');
  const [cqSubQuestions, setCqSubQuestions] = useState([
    { label: 'ক', text: '', marks: 1, correctAnswer: '' },
    { label: 'খ', text: '', marks: 2, correctAnswer: '' },
    { label: 'গ', text: '', marks: 3, correctAnswer: '' },
    { label: 'ঘ', text: '', marks: 4, correctAnswer: '' },
  ]);
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [scope, setScope] = useState<'personal' | 'public_pending'>('personal');

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterClass !== 'all') params.set('className', filterClass);
      if (filterSubject !== 'all') params.set('subject', filterSubject);
      if (filterScope !== 'all') params.set('scope', filterScope);
      if (search.trim()) params.set('q', search.trim());
      const res = await apiRequest<{ items: QuestionBankItem[] }>(
        `/question-bank?${params.toString()}`
      );
      setItems(res.items || []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load question bank');
    } finally {
      setLoading(false);
    }
  }, [filterClass, filterSubject, filterScope, search, notify]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('auth');
      return;
    }
    try {
      await apiRequest('/question-bank', {
        method: 'POST',
        body: JSON.stringify({
          text,
          className,
          subject,
          chapter,
          topic,
          board,
          type: qType,
          difficulty,
          marks,
          options:
            qType === 'mcq' || qType === 'true_false'
              ? optionsText
                  .split('|')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : undefined,
          subQuestions:
            qType === 'creative_cq'
              ? cqSubQuestions
                  .filter((sq) => sq.text.trim())
                  .map((sq, idx) => ({
                    id: `sq_qb_${Date.now()}_${idx}`,
                    label: sq.label,
                    text: sq.text.trim(),
                    marks: Number(sq.marks) || 1,
                    correctAnswer: sq.correctAnswer.trim() || undefined,
                  }))
              : undefined,
          correctAnswer:
            correctAnswer.trim() ||
            (qType === 'creative_cq'
              ? cqSubQuestions
                  .filter((sq) => sq.correctAnswer.trim())
                  .map((sq) => `${sq.label}) ${sq.correctAnswer.trim()}`)
                  .join(' | ')
              : ''),
          scope,
          tags: [subject, chapter].filter(Boolean),
        }),
      });
      notify(
        'success',
        scope === 'public_pending'
          ? 'প্রশ্নটি পাবলিক মডারেশনের জন্য জমা দেওয়া হয়েছে।'
          : 'প্রশ্ন ব্যাংকে সংরক্ষণ করা হয়েছে।'
      );
      setShowCreate(false);
      setText('');
      setCqSubQuestions([
        { label: 'ক', text: '', marks: 1, correctAnswer: '' },
        { label: 'খ', text: '', marks: 2, correctAnswer: '' },
        { label: 'গ', text: '', marks: 3, correctAnswer: '' },
        { label: 'ঘ', text: '', marks: 4, correctAnswer: '' },
      ]);
      fetchItems();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save question');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/question-bank/${id}`, { method: 'DELETE' });
      fetchItems();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
            সংরক্ষিত ও মডারেশনকৃত প্রশ্ন ভান্ডার
          </span>
          <h1 className="text-2xl font-bold text-white">
            {lang === 'bn' ? 'প্রশ্ন ব্যাংক (Question Bank)' : 'Question Bank'}
          </h1>
          <p className="text-sm text-blue-100 mt-1">
            {lang === 'bn'
              ? 'শ্রেণি, বিষয়, অধ্যায়, বোর্ড ও কঠিন্য অনুযায়ী প্রশ্ন খুঁজুন ও নিজস্ব প্রশ্ন সংরক্ষণ করুন।'
              : 'Search, filter, and organize personal, institutional, and moderated public questions.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (user ? setShowCreate(!showCreate) : navigate('auth'))}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'bn' ? 'নতুন প্রশ্ন যোগ করুন' : 'Add Question'}</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white border-2 border-blue-300 rounded-xl p-6 space-y-4"
        >
          <div className="text-sm font-bold text-blue-950">নতুন প্রশ্ন সংরক্ষণ</div>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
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
            <select
              value={board}
              onChange={(e) => setBoard(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {BD_BOARDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="অধ্যায়"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="টপিক"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={qType}
              onChange={(e) => {
                const next = e.target.value as QuestionType;
                setQType(next);
                if (next === 'creative_cq') {
                  setMarks(10);
                } else if (next === 'broad_question') {
                  setMarks(5);
                } else if (next === 'geometry' || next === 'descriptive') {
                  setMarks(4);
                } else if (next === 'true_false') {
                  setMarks(1);
                  setOptionsText('সত্য | মিথ্যা');
                } else if (next === 'mcq' || next === 'fill_in_blanks' || next === 'very_short') {
                  setMarks(1);
                } else if (next === 'short_question') {
                  setMarks(2);
                }
              }}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((qt) => (
                <option key={qt} value={qt}>
                  {QUESTION_TYPE_LABELS[qt][lang]}
                </option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'easy' | 'moderate' | 'difficult')}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="easy">সহজ (Easy)</option>
              <option value="moderate">মধ্যম (Moderate)</option>
              <option value="difficult">কঠিন (Difficult)</option>
            </select>
            <input
              type="number"
              min={1}
              value={marks}
              onChange={(e) => setMarks(Number(e.target.value))}
              placeholder="নম্বর"
              className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'personal' | 'public_pending')}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="personal">ব্যক্তিগত প্রশ্ন ব্যাংক</option>
              <option value="public_pending">পাবলিক শেয়ার (মডারেশনসহ)</option>
            </select>
          </div>
          <textarea
            required
            rows={qType === 'creative_cq' ? 3 : 2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              qType === 'creative_cq'
                ? 'সৃজনশীল উদ্দীপক (Stem/Stimulus) লিখুন...'
                : 'প্রশ্নটি লিখুন...'
            }
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          {qType === 'creative_cq' && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="text-xs font-bold text-blue-950">সৃজনশীল উপ-প্রশ্ন (ক, খ, গ, ঘ)</div>
              {cqSubQuestions.map((sq, idx) => (
                <div key={sq.label} className="grid sm:grid-cols-12 gap-2 items-center">
                  <span className="sm:col-span-1 text-xs font-bold text-center text-slate-700">
                    {sq.label})
                  </span>
                  <input
                    type="text"
                    required
                    value={sq.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCqSubQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, text: val } : item))
                      );
                    }}
                    placeholder={`${sq.label}) প্রশ্ন লিখুন...`}
                    className="sm:col-span-6 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                  <input
                    type="text"
                    value={sq.correctAnswer}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCqSubQuestions((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, correctAnswer: val } : item))
                      );
                    }}
                    placeholder="উত্তর সংকেত"
                    className="sm:col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={sq.marks}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 1;
                      setCqSubQuestions((prev) => {
                        const next = prev.map((item, i) => (i === idx ? { ...item, marks: val } : item));
                        setMarks(next.reduce((sum, x) => sum + x.marks, 0));
                        return next;
                      });
                    }}
                    className="sm:col-span-2 px-2 py-1.5 text-xs font-mono-num text-center border border-slate-300 rounded bg-white"
                  />
                </div>
              ))}
            </div>
          )}
          {(qType === 'mcq' || qType === 'true_false') && (
            <input
              type="text"
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              placeholder="বিকল্পসমূহ ( | চিহ্ন দিয়ে আলাদা করুন)"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          )}
          <input
            type="text"
            value={correctAnswer}
            onChange={(e) => setCorrectAnswer(e.target.value)}
            placeholder="সঠিক উত্তর / মার্কিং নির্দেশনা"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
            >
              বাতিল
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              সংরক্ষণ করুন
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-4 grid sm:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === 'bn' ? 'প্রশ্ন বা অধ্যায় খুঁজুন...' : 'Search questions...'}
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={filterClass}
          onChange={(e) => {
            const nextClass = e.target.value;
            setFilterClass(nextClass);
            if (nextClass !== 'all') {
              const valid = getSubjectsForQsClass(nextClass);
              if (filterSubject !== 'all' && !valid.some((s) => s.name === filterSubject)) {
                setFilterSubject('all');
              }
            }
          }}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">{lang === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
          {BD_CLASSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={filterSubject}
          onChange={(e) => setFilterSubject(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">{lang === 'bn' ? 'সকল বিষয়' : 'All Subjects'}</option>
          {filterSubjects.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={filterScope}
          onChange={(e) => setFilterScope(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">{lang === 'bn' ? 'সব উৎস' : 'All Scopes'}</option>
          <option value="public_approved">{lang === 'bn' ? 'পাবলিক অনুমোদিত' : 'Public Approved'}</option>
          <option value="personal">{lang === 'bn' ? 'আমার ব্যক্তিগত' : 'Personal'}</option>
          <option value="institutional">{lang === 'bn' ? 'প্রাতিষ্ঠানিক' : 'Institutional'}</option>
        </select>
      </div>

      {/* Results List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">লোড হচ্ছে...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-600">
              {lang === 'bn' ? 'কোনো প্রশ্ন পাওয়া যায়নি।' : 'No matching questions found.'}
            </p>
          </div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">{item.className}</span>
                  <span>•</span>
                  <span>{item.subject}</span>
                  {item.chapter && (
                    <>
                      <span>•</span>
                      <span>{item.chapter}</span>
                    </>
                  )}
                  <span>•</span>
                  <span>{QUESTION_TYPE_LABELS[item.type]?.[lang] || item.type}</span>
                  <span>•</span>
                  <span className="font-mono-num">{item.marks} নম্বর</span>
                </div>
                <div className="text-sm font-medium text-slate-900 whitespace-pre-line">{item.text}</div>
                {item.subQuestions && item.subQuestions.length > 0 && (
                  <div className="pl-3 space-y-1 text-xs text-slate-700">
                    {item.subQuestions.map((sq) => (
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
                {item.options && item.options.length > 0 && (
                  <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                    {item.options.map((opt, idx) => (
                      <span key={idx}>
                        ({idx + 1}) {opt}
                      </span>
                    ))}
                  </div>
                )}
                {item.correctAnswer && (
                  <div className="text-xs text-emerald-700 font-semibold">
                    উত্তর: {item.correctAnswer}
                  </div>
                )}
              </div>
              {user && (user.id === item.ownerId || user.role === 'super_admin') && (
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="p-1.5 text-red-500 hover:bg-red-50 rounded shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
