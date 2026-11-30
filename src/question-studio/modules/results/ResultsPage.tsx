import { Award, CheckSquare, Download, Printer } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { DraggableModalBox } from '../../../components/common/DraggableModalFrame';
import { apiRequest, buildExportDownloadUrl } from '../../services/apiClient';
import { formatBanglaDate } from '../../shared/i18n';
import { ExamAttempt, QuestionBlock, QuestionPaper } from '../../shared/types';

export const ResultsPage: React.FC = () => {
  const { lang, user, navigate, notify, requestHostLogin } = useStudio();
  const [tab, setTab] = useState<'my' | 'teacher'>('my');
  const [myResults, setMyResults] = useState<Array<ExamAttempt & { resultHiddenUntil?: string }>>([]);
  const [myPapers, setMyPapers] = useState<QuestionPaper[]>([]);
  const [selectedPaperId, setSelectedPaperId] = useState<string>('');
  const [paperAttempts, setPaperAttempts] = useState<ExamAttempt[]>([]);
  const [paperQuestions, setPaperQuestions] = useState<QuestionBlock[]>([]);
  const [gradingAttempt, setGradingAttempt] = useState<ExamAttempt | null>(null);
  const [manualScores, setManualScores] = useState<Record<string, { score: number; feedback?: string }>>({});

  const isTeacherOrAdmin =
    user && ['super_admin', 'admin', 'institution_owner', 'teacher'].includes(user.role);

  useEffect(() => {
    if (!user) return;
    apiRequest<{ results: ExamAttempt[] }>('/results/my')
      .then((res) => setMyResults(res.results || []))
      .catch(() => setMyResults([]));

    if (isTeacherOrAdmin) {
      apiRequest<{ papers: QuestionPaper[] }>('/papers')
        .then((res) => {
          const list = res.papers || [];
          setMyPapers(list);
          if (list.length > 0 && !selectedPaperId) {
            setSelectedPaperId(list[0].id);
          }
        })
        .catch(() => setMyPapers([]));
    }
  }, [user, isTeacherOrAdmin, selectedPaperId]);

  const loadPaperAttempts = useCallback(async () => {
    if (!selectedPaperId || !isTeacherOrAdmin) return;
    try {
      const res = await apiRequest<{
        paper: { questions: QuestionBlock[] };
        attempts: ExamAttempt[];
      }>(`/results/paper/${selectedPaperId}`);
      setPaperAttempts(res.attempts || []);
      setPaperQuestions(res.paper.questions || []);
    } catch {
      setPaperAttempts([]);
    }
  }, [selectedPaperId, isTeacherOrAdmin]);

  useEffect(() => {
    loadPaperAttempts();
  }, [loadPaperAttempts]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-8">
          <h2 className="text-lg font-bold text-blue-950">
            {lang === 'bn' ? 'ফলাফল দেখতে লগইন করুন' : 'Sign in to view Results'}
          </h2>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="mt-4 px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            লগইন করুন
          </button>
        </div>
      </div>
    );
  }

  const openGradingModal = (att: ExamAttempt) => {
    setGradingAttempt(att);
    setManualScores(att.manualScores || {});
  };

  const submitManualGrades = async () => {
    if (!gradingAttempt) return;
    try {
      await apiRequest(`/results/attempt/${gradingAttempt.id}/grade`, {
        method: 'POST',
        body: JSON.stringify({ manualScores }),
      });
      notify('success', 'নম্বর মূল্যায়ন সংরক্ষিত হয়েছে ও শিক্ষার্থীকে জানানো হয়েছে।');
      setGradingAttempt(null);
      loadPaperAttempts();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Grading failed');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="no-print bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
            ফলাফল, মেধাতালিকা ও লিখিত খাতা মূল্যায়ন
          </span>
          <h1 className="text-2xl font-bold text-white">
            {lang === 'bn' ? 'উত্তরপত্র মূল্যায়ন ও ফলাফল' : 'Answer Sheets & Result Management'}
          </h1>
          <p className="text-sm text-blue-100 mt-1">
            {lang === 'bn'
              ? 'ব্যক্তিগত ফলাফল, শিক্ষকের লিখিত খাতা মূল্যায়ন, মেধাতালিকা এবং Excel/PDF রিপোর্ট।'
              : 'Student performance history, manual subjective marking, merit lists, and Excel/PDF export.'}
          </p>
        </div>

        {isTeacherOrAdmin && (
          <div className="flex items-center gap-1 p-1 bg-blue-900 border border-blue-700 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('my')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                tab === 'my' ? 'bg-orange-600 text-white' : 'text-blue-100 hover:bg-blue-800'
              }`}
            >
              আমার ফলাফল
            </button>
            <button
              type="button"
              onClick={() => setTab('teacher')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                tab === 'teacher' ? 'bg-orange-600 text-white' : 'text-blue-100 hover:bg-blue-800'
              }`}
            >
              খাতা মূল্যায়ন ও মেধাতালিকা
            </button>
          </div>
        )}
      </div>

      {tab === 'my' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {myResults.length === 0 ? (
            <div className="p-10 text-center">
              <Award className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">
                আপনার কোনো সম্পন্ন পরীক্ষার ফলাফল এখনো নেই।
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4">পরীক্ষার নাম</th>
                    <th className="py-3 px-4">তারিখ</th>
                    <th className="py-3 px-4 text-right">অবজেক্টিভ</th>
                    <th className="py-3 px-4 text-right">লিখিত</th>
                    <th className="py-3 px-4 text-right">মোট</th>
                    <th className="py-3 px-4 text-right">শতকরা</th>
                    <th className="py-3 px-4">গ্রেড</th>
                    <th className="py-3 px-4">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myResults.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{r.paperTitle}</td>
                      <td className="py-3 px-4 text-slate-500">
                        {formatBanglaDate(r.submittedAt || r.startedAt, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.objectiveScore}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.subjectiveScore}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-[#0F294A]">
                        {r.totalScore} / {r.maxScore}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.percentage}%</td>
                      <td className="py-3 px-4 font-bold">{r.grade}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {r.resultHiddenUntil
                          ? 'প্রকাশের অপেক্ষায়'
                          : r.evaluationStatus === 'evaluated'
                            ? 'মূল্যায়িত'
                            : 'লিখিত মূল্যায়ন বাকি'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'teacher' && isTeacherOrAdmin && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <select
              value={selectedPaperId}
              onChange={(e) => setSelectedPaperId(e.target.value)}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white max-w-md"
            >
              {myPapers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.metadata.title}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              {selectedPaperId && (
                <a
                  href={buildExportDownloadUrl(`/results/paper/${selectedPaperId}/export-csv`)}
                  onClick={(e) => {
                    if (!user) {
                      e.preventDefault();
                      const msg = 'লগইন করুন';
                      notify('info', msg);
                      requestHostLogin(msg);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Excel / CSV ডাউনলোড</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    const msg = 'লগইন করুন';
                    notify('info', msg);
                    requestHostLogin(msg);
                    return;
                  }
                  window.print();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>ফলাফল PDF প্রিন্ট</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {paperAttempts.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                এই পরীক্ষায় এখনো কোনো শিক্ষার্থী অংশগ্রহণ করেনি।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4">মেধাক্রম</th>
                      <th className="py-3 px-4">শিক্ষার্থীর নাম</th>
                      <th className="py-3 px-4">মোবাইল</th>
                      <th className="py-3 px-4 text-right">অবজেক্টিভ</th>
                      <th className="py-3 px-4 text-right">লিখিত</th>
                      <th className="py-3 px-4 text-right">মোট</th>
                      <th className="py-3 px-4">গ্রেড (GPA)</th>
                      <th className="py-3 px-4 no-print">মূল্যায়ন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paperAttempts.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono-num font-bold">#{a.rank}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{a.studentName}</td>
                        <td className="py-3 px-4 font-mono-num text-slate-600">{a.studentMobile}</td>
                        <td className="py-3 px-4 text-right font-mono-num">{a.objectiveScore}</td>
                        <td className="py-3 px-4 text-right font-mono-num">{a.subjectiveScore}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-[#0F294A]">
                          {a.totalScore} / {a.maxScore}
                        </td>
                        <td className="py-3 px-4 font-bold">
                          {a.grade} ({a.gpa})
                        </td>
                        <td className="py-3 px-4 no-print">
                          <button
                            type="button"
                            onClick={() => openGradingModal(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 text-[#1D4ED8] font-semibold hover:bg-blue-100"
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>খাতা দেখুন</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Teacher Manual Subjective Grading Modal */}
      {gradingAttempt && (
        <DraggableModalBox
          onBackdropClick={() => setGradingAttempt(null)}
          backdropClassName="no-print fixed inset-0 z-50 bg-blue-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          className="bg-white border-2 border-blue-700 rounded-2xl max-w-2xl w-full overflow-hidden max-h-[90vh] flex flex-col shadow-2xl"
          dragLabel="পপআপটি ধরে সরান • লিখিত উত্তরপত্র মূল্যায়ন"
          storageKey="JOG_BIYOG_QS_RESULTS_MODAL_POS"
        >
          <div className="p-6 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-blue-100">
              <div>
                <h3 className="text-base font-black text-blue-950">
                  লিখিত উত্তরপত্র মূল্যায়ন — {gradingAttempt.studentName}
                </h3>
                <div className="text-xs text-blue-700 font-semibold">
                  অবজেক্টিভ স্কোর: {gradingAttempt.objectiveScore}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGradingAttempt(null)}
                className="text-xs font-bold text-blue-700 hover:text-orange-600 cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>

            <div className="space-y-4">
              {paperQuestions
                .filter(
                  (q) =>
                    q.setId === gradingAttempt.setId &&
                    q.type !== 'mcq' &&
                    q.type !== 'true_false' &&
                    q.type !== 'multiple_select'
                )
                .map((q) => {
                  const ans = gradingAttempt.answers[q.id];
                  const cur = manualScores[q.id] || { score: 0, feedback: '' };
                  return (
                    <div key={q.id} className="p-4 border border-slate-200 rounded-lg space-y-2 text-xs">
                      <div className="font-bold text-slate-900">
                        {q.numberLabel}। {q.text} <span className="font-mono-num">[{q.marks}]</span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded border border-slate-200 text-slate-800 whitespace-pre-wrap">
                        <strong>শিক্ষার্থীর উত্তর:</strong>{' '}
                        {ans?.textAnswer || 'কোনো উত্তর লেখা হয়নি।'}
                      </div>
                      <div className="grid sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500">প্রদত্ত নম্বর</label>
                          <input
                            type="number"
                            min={0}
                            max={q.marks}
                            step={0.5}
                            value={cur.score}
                            onChange={(e) =>
                              setManualScores((prev) => ({
                                ...prev,
                                [q.id]: { ...cur, score: Number(e.target.value) },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] text-slate-500">শিক্ষকের মন্তব্য</label>
                          <input
                            type="text"
                            value={cur.feedback || ''}
                            onChange={(e) =>
                              setManualScores((prev) => ({
                                ...prev,
                                [q.id]: { ...cur, feedback: e.target.value },
                              }))
                            }
                            placeholder="মন্তব্য লিখুন..."
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-blue-100">
              <button
                type="button"
                onClick={() => setGradingAttempt(null)}
                className="px-4 py-2 rounded-lg border border-blue-200 text-blue-900 hover:bg-blue-50 text-xs font-bold cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={submitManualGrades}
                className="px-5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer"
              >
                মূল্যায়ন সংরক্ষণ ও ফলাফল প্রকাশ
              </button>
            </div>
          </div>
        </DraggableModalBox>
      )}
    </div>
  );
};
