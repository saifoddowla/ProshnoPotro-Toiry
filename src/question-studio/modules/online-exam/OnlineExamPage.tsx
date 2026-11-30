import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Send,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { DraggableModalBox } from '../../../components/common/DraggableModalFrame';
import { apiRequest } from '../../services/apiClient';
import { formatBDT, formatDuration, formatNumberByLang } from '../../shared/i18n';
import { ExamAttempt, QuestionBlock } from '../../shared/types';

interface ExamSummary {
  id: string;
  title: string;
  institutionName: string;
  className: string;
  subject: string;
  totalMarks: number;
  durationHours: number;
  durationMinutes: number;
  publishConfig: {
    target: 'online' | 'offline' | 'both';
    accessType: 'free' | 'paid';
    feeAmount: number;
    requiresCode: boolean;
  };
}

interface AccessStatus {
  paperId: string;
  title: string;
  instructions: string;
  className: string;
  subject: string;
  totalMarks: number;
  durationHours: number;
  durationMinutes: number;
  sets: Array<{ id: string; name: string; label: string }>;
  publishConfig: {
    accessType: 'free' | 'paid';
    feeAmount: number;
    requiresCode: boolean;
    allowedAttempts: number;
  };
  viewerStatus: {
    authenticated: boolean;
    withinSchedule: boolean;
    paymentApproved: boolean;
    paymentPending: boolean;
    attemptsUsed: number;
    canStart: boolean;
  };
}

interface PaymentConfig {
  bkashPersonalNumber: string;
  bkashAccountHolderName: string;
  bkashInstructionsBn: string;
  bkashInstructionsEn: string;
}

export const OnlineExamPage: React.FC = () => {
  const { lang, user, activeExamPaperId, setActiveExamPaperId, navigate, notify } = useStudio();
  const [examsList, setExamsList] = useState<ExamSummary[]>([]);
  const [accessInfo, setAccessInfo] = useState<AccessStatus | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [accessCode, setAccessCode] = useState('');
  const [selectedSetId, setSelectedSetId] = useState('');

  // bKash submission for paid exam
  const [senderMobile, setSenderMobile] = useState('');
  const [trxId, setTrxId] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Active exam runner state
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const [examQuestions, setExamQuestions] = useState<QuestionBlock[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<
    Record<
      string,
      {
        selectedOptionIndex?: number;
        selectedOptionIndices?: number[];
        textAnswer?: string;
        updatedAt: string;
      }
    >
  >({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [completedAttempt, setCompletedAttempt] = useState<ExamAttempt | null>(null);
  const [autoSaveNote, setAutoSaveNote] = useState<string>('');

  useEffect(() => {
    apiRequest<{ examinations: ExamSummary[] }>('/examinations/marketplace?target=online')
      .then((res) => {
        const list = res.examinations || [];
        setExamsList(list);
        if (!activeExamPaperId && list.length > 0) {
          setActiveExamPaperId(list[0].id);
        }
      })
      .catch(() => setExamsList([]));

    apiRequest<PaymentConfig>('/payments/config')
      .then(setPaymentConfig)
      .catch(() => undefined);
  }, [activeExamPaperId, setActiveExamPaperId]);

  const loadAccessStatus = useCallback(async () => {
    if (!activeExamPaperId) return;
    try {
      const info = await apiRequest<AccessStatus>(`/examinations/${activeExamPaperId}/access-status`);
      setAccessInfo(info);
      setSelectedSetId(info.sets[0]?.id || '');
    } catch {
      setAccessInfo(null);
    }
  }, [activeExamPaperId]);

  useEffect(() => {
    loadAccessStatus();
    setAttempt(null);
    setCompletedAttempt(null);
  }, [loadAccessStatus]);

  const submitExam = useCallback(
    async (isAuto: boolean) => {
      if (!attempt) return;
      try {
        const res = await apiRequest<{ attempt: ExamAttempt }>(
          `/online-exam/attempt/${attempt.id}/submit`,
          {
            method: 'POST',
            body: JSON.stringify({ autoSubmitted: isAuto, answers }),
          }
        );
        setCompletedAttempt(res.attempt);
        setAttempt(null);
        setConfirmSubmit(false);
        notify(
          'success',
          isAuto
            ? 'নির্ধারিত সময় শেষ হওয়ায় পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়েছে।'
            : 'আপনার পরীক্ষা সফলভাবে জমা হয়েছে!'
        );
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Submit failed');
      }
    },
    [attempt, answers, notify]
  );

  // Countdown timer + auto-submit when time expires
  useEffect(() => {
    if (!attempt) return;
    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - Date.now()) / 1000));
      setRemainingSeconds(diff);
      if (diff <= 0) {
        submitExam(true);
      }
    };
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [attempt, submitExam]);

  const handleStartExam = async () => {
    if (!user) {
      navigate('auth');
      return;
    }
    if (!activeExamPaperId) return;
    try {
      const res = await apiRequest<{
        attempt: ExamAttempt;
        questions: QuestionBlock[];
      }>(`/online-exam/${activeExamPaperId}/start`, {
        method: 'POST',
        body: JSON.stringify({ accessCode, requestedSetId: selectedSetId }),
      });
      setAttempt(res.attempt);
      setExamQuestions(res.questions || []);
      setAnswers(res.attempt.answers || {});
      setCurrentIdx(0);
      setCompletedAttempt(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not start exam');
    }
  };

  const handlePayForExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessInfo || !user) return;
    setSubmittingPay(true);
    try {
      await apiRequest('/payments/submit', {
        method: 'POST',
        body: JSON.stringify({
          purpose: 'exam_access',
          targetId: accessInfo.paperId,
          senderMobile,
          transactionId: trxId,
          amount: accessInfo.publishConfig.feeAmount,
        }),
      });
      notify(
        'success',
        'বিকাশ পেমেন্ট তথ্য জমা হয়েছে (Pending)। অ্যাডমিন অনুমোদনের পর পরীক্ষা শুরু করতে পারবেন।'
      );
      setTrxId('');
      loadAccessStatus();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment submission failed');
    } finally {
      setSubmittingPay(false);
    }
  };

  const saveAnswer = async (
    questionId: string,
    payload: {
      selectedOptionIndex?: number;
      selectedOptionIndices?: number[];
      textAnswer?: string;
    }
  ) => {
    const updatedAt = new Date().toISOString();
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { ...payload, updatedAt },
    }));
    if (!attempt) return;
    try {
      await apiRequest(`/online-exam/attempt/${attempt.id}/answer`, {
        method: 'PUT',
        body: JSON.stringify({ questionId, ...payload }),
      });
      setAutoSaveNote(lang === 'bn' ? 'উত্তর অটো-সেভ হয়েছে' : 'Auto-saved');
    } catch {
      // ignore transient autosave failure
    }
  };

  const formatClock = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  // Completed Screen
  if (completedAttempt) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-blue-700 mx-auto" />
          <h2 className="text-xl font-bold text-blue-950">
            {lang === 'bn' ? 'পরীক্ষা জমা সম্পন্ন হয়েছে' : 'Examination Submitted'}
          </h2>
          <p className="text-sm text-slate-600">{completedAttempt.paperTitle}</p>
          <div className="grid grid-cols-3 gap-3 bg-blue-50 border border-blue-200 rounded-lg p-4 text-xs font-mono-num">
            <div>
              <div className="text-blue-800">অবজেক্টিভ স্কোর</div>
              <div className="text-lg font-bold text-blue-950">{completedAttempt.objectiveScore}</div>
            </div>
            <div>
              <div className="text-blue-800">মোট নম্বর</div>
              <div className="text-lg font-bold text-orange-600">
                {completedAttempt.totalScore} / {completedAttempt.maxScore}
              </div>
            </div>
            <div>
              <div className="text-blue-800">অবস্থা</div>
              <div className="text-sm font-bold text-blue-700 mt-1">
                {completedAttempt.evaluationStatus === 'evaluated'
                  ? `গ্রেড: ${completedAttempt.grade}`
                  : 'লিখিত মূল্যায়ন অপেক্ষমাণ'}
              </div>
            </div>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('results')}
              className="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'ফলাফল পাতায় যান' : 'View Results'}
            </button>
            <button
              type="button"
              onClick={() => setCompletedAttempt(null)}
              className="px-5 py-2.5 rounded-lg border-2 border-blue-200 text-blue-900 text-xs font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'অন্য পরীক্ষা দেখুন' : 'Back to Exams'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active Exam Runner UI
  if (attempt && examQuestions.length > 0) {
    const q = examQuestions[currentIdx];
    const currentAnswer = answers[q.id] || {};
    const answeredCount = examQuestions.filter((item) => {
      const a = answers[item.id];
      return (
        a &&
        (a.selectedOptionIndex !== undefined ||
          (a.selectedOptionIndices && a.selectedOptionIndices.length > 0) ||
          (a.textAnswer && a.textAnswer.trim().length > 0))
      );
    }).length;

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Sticky Exam Header */}
        <div className="bg-blue-950 text-white border-2 border-orange-500 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-blue-200">{attempt.paperTitle}</div>
            <div className="text-xs font-semibold text-orange-300 mt-0.5">{autoSaveNote}</div>
          </div>
          <div className="flex items-center gap-4">
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg font-mono-num text-sm font-bold border ${
                remainingSeconds < 120
                  ? 'bg-orange-600 border-orange-400 text-white animate-pulse'
                  : 'bg-blue-900 border-blue-700 text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'জমা দিন' : 'Submit Exam'}</span>
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Question Stage */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 text-xs text-slate-500">
              <span>
                প্রশ্ন {currentIdx + 1} / {examQuestions.length}
              </span>
              <span className="font-mono-num font-bold text-[#0F294A]">নম্বর: {q.marks}</span>
            </div>

            <div className="text-base font-semibold text-slate-900 leading-relaxed">
              {q.numberLabel}। {q.text}
            </div>

            {q.imageDataUrl && (
              <img
                src={q.imageDataUrl}
                alt="Question visual"
                referrerPolicy="no-referrer"
                className="max-h-48 object-contain border border-slate-200 rounded"
              />
            )}

            {q.diagramSvg && (
              <div
                className="my-2 inline-block p-2.5 border border-slate-200 rounded-lg bg-white max-w-[280px]"
                dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
              />
            )}

            {q.subQuestions && q.subQuestions.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
                {q.subQuestions.map((sq) => (
                  <div key={sq.id} className="flex justify-between gap-4">
                    <span>
                      <strong>{sq.label})</strong> {sq.text}
                    </span>
                    <span className="font-mono-num text-xs text-slate-500">[{sq.marks}]</span>
                  </div>
                ))}
              </div>
            )}

            {/* Answer Input */}
            {(q.type === 'mcq' || q.type === 'true_false') && q.options ? (
              <div className="space-y-2.5">
                {q.options.map((opt, idx) => {
                  const selected = currentAnswer.selectedOptionIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => saveAnswer(q.id, { selectedOptionIndex: idx })}
                      className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors flex items-center gap-3 ${
                        selected
                          ? 'bg-blue-50 border-[#1D4ED8] text-[#0F294A] font-semibold'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center text-xs shrink-0 ${
                          selected
                            ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                            : 'border-slate-300 text-slate-500'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : q.type === 'multiple_select' && q.options ? (
              <div className="space-y-2.5">
                {q.options.map((opt, idx) => {
                  const list = currentAnswer.selectedOptionIndices || [];
                  const checked = list.includes(idx);
                  return (
                    <label
                      key={idx}
                      className={`w-full px-4 py-3 rounded-lg border text-sm flex items-center gap-3 cursor-pointer ${
                        checked ? 'bg-blue-50 border-[#1D4ED8]' : 'bg-white border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? list.filter((i) => i !== idx)
                            : [...list, idx];
                          saveAnswer(q.id, { selectedOptionIndices: next });
                        }}
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {lang === 'bn' ? 'আপনার উত্তর লিখুন:' : 'Write your answer:'}
                </label>
                <textarea
                  rows={5}
                  value={currentAnswer.textAnswer || ''}
                  onChange={(e) => saveAnswer(q.id, { textAnswer: e.target.value })}
                  placeholder={lang === 'bn' ? 'এখানে উত্তর লিখুন...' : 'Type your answer here...'}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-600"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{lang === 'bn' ? 'পূর্ববর্তী' : 'Previous'}</span>
              </button>
              <button
                type="button"
                disabled={currentIdx === examQuestions.length - 1}
                onClick={() =>
                  setCurrentIdx((i) => Math.min(examQuestions.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                <span>{lang === 'bn' ? 'পরবর্তী' : 'Next'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Question Palette */}
          <div className="lg:col-span-4 bg-white border-2 border-blue-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between text-xs font-bold text-blue-950">
              <span>{lang === 'bn' ? 'প্রশ্ন প্যালেট' : 'Question Palette'}</span>
              <span className="font-mono-num text-orange-600">
                {answeredCount} / {examQuestions.length} উত্তরকৃত
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {examQuestions.map((item, idx) => {
                const a = answers[item.id];
                const isAnswered =
                  a &&
                  (a.selectedOptionIndex !== undefined ||
                    (a.selectedOptionIndices && a.selectedOptionIndices.length > 0) ||
                    (a.textAnswer && a.textAnswer.trim().length > 0));
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-9 rounded-lg text-xs font-mono-num font-bold border transition-colors cursor-pointer ${
                      currentIdx === idx
                        ? 'border-orange-600 bg-orange-600 text-white'
                        : isAnswered
                          ? 'border-blue-400 bg-blue-100 text-blue-950'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Submit Confirmation Modal */}
        {confirmSubmit && (
          <DraggableModalBox
            onBackdropClick={() => setConfirmSubmit(false)}
            backdropClassName="fixed inset-0 z-50 bg-blue-950/75 backdrop-blur-xs flex items-center justify-center p-4"
            className="bg-white border-2 border-blue-700 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            dragLabel={lang === 'bn' ? 'পপআপটি ধরে সরান • পরীক্ষা জমা' : 'Drag popup • Submit Exam'}
            storageKey="JOG_BIYOG_QS_SUBMIT_MODAL_POS"
          >
            <div className="p-6 space-y-4">
              <h3 className="text-base font-black text-blue-950">
                {lang === 'bn' ? 'পরীক্ষা জমা নিশ্চিত করুন' : 'Confirm Exam Submission'}
              </h3>
              <p className="text-sm text-slate-600">
                আপনি মোট {examQuestions.length}টি প্রশ্নের মধ্যে {answeredCount}টি প্রশ্নের উত্তর দিয়েছেন। জমা দেওয়ার পর আর পরিবর্তন করা যাবে না।
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmit(false)}
                  className="px-4 py-2 rounded-lg border border-blue-200 text-blue-900 hover:bg-blue-50 text-xs font-bold cursor-pointer"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  onClick={() => submitExam(false)}
                  className="px-5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer"
                >
                  চূড়ান্ত জমা দিন
                </button>
              </div>
            </div>
          </DraggableModalBox>
        )}
      </div>
    );
  }

  // Lobby / Instructions / Payment Gate
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 space-y-3">
        <div className="bg-blue-950 text-white rounded-xl p-4 border-2 border-orange-500">
          <h1 className="text-xl font-bold text-white">
            {lang === 'bn' ? 'অনলাইন পরীক্ষাসমূহ' : 'Online Examinations'}
          </h1>
          <p className="text-xs text-blue-100 mt-0.5">চলমান ও প্রকাশিত পরীক্ষা তালিকা</p>
        </div>
        <div className="bg-white border-2 border-blue-200 rounded-xl divide-y divide-blue-100 overflow-hidden">
          {examsList.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => setActiveExamPaperId(ex.id)}
              className={`w-full text-left p-4 transition-colors cursor-pointer ${
                activeExamPaperId === ex.id ? 'bg-blue-50 border-l-4 border-orange-600' : 'hover:bg-blue-50/40'
              }`}
            >
              <div className="text-xs text-blue-700 font-semibold">
                {ex.className} • {ex.subject}
              </div>
              <div className="text-sm font-bold text-blue-950 mt-0.5">{ex.title}</div>
              <div className="text-xs font-mono-num text-slate-600 mt-1 flex justify-between">
                <span>{formatDuration(ex.durationHours, ex.durationMinutes, lang)}</span>
                <span className="font-bold text-orange-600">
                  {formatBDT(ex.publishConfig.feeAmount, lang)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-8">
        {!accessInfo ? (
          <div className="bg-white border-2 border-blue-200 rounded-xl p-10 text-center text-sm text-blue-900 font-semibold">
            বাম পাশ থেকে একটি অনলাইন পরীক্ষা নির্বাচন করুন।
          </div>
        ) : (
          <div className="bg-white border-2 border-blue-200 rounded-xl p-6 space-y-5">
            <div>
              <div className="text-xs text-orange-600 font-bold">
                {accessInfo.className} • {accessInfo.subject}
              </div>
              <h2 className="text-xl font-bold text-blue-950 mt-1">{accessInfo.title}</h2>
              <div className="flex flex-wrap gap-4 mt-3 text-xs font-mono-num text-blue-900 font-semibold">
                <span>পূর্ণমান: {formatNumberByLang(accessInfo.totalMarks, lang)}</span>
                <span>সময়: {formatDuration(accessInfo.durationHours, accessInfo.durationMinutes, lang)}</span>
                <span className="text-orange-600">প্রবেশ ফি: {formatBDT(accessInfo.publishConfig.feeAmount, lang)}</span>
              </div>
            </div>

            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg text-xs text-slate-700">
              <strong className="block mb-1 text-blue-950">পরীক্ষার নির্দেশনা:</strong>
              {accessInfo.instructions}
            </div>

            {!user ? (
              <div className="p-4 bg-blue-50 border-2 border-blue-300 rounded-lg flex items-center justify-between gap-3">
                <span className="text-xs text-blue-950 font-semibold">
                  লগইন করুন
                </span>
                <button
                  type="button"
                  onClick={() => navigate('auth')}
                  className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  লগইন করুন
                </button>
              </div>
            ) : !accessInfo.viewerStatus.paymentApproved ? (
              <div className="border-2 border-orange-300 bg-orange-50/70 rounded-xl p-5 space-y-4">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-5 h-5 text-orange-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-blue-950">
                      পেইড পরীক্ষা — পার্সোনাল বিকাশ পেমেন্ট প্রয়োজন ({formatBDT(accessInfo.publishConfig.feeAmount, lang)})
                    </div>
                    {accessInfo.viewerStatus.paymentPending ? (
                      <p className="text-xs text-orange-800 mt-1 flex items-center gap-1 font-semibold">
                        <AlertCircle className="w-3.5 h-3.5" />
                        আপনার পেমেন্ট তথ্য যাচাইয়ের জন্য অপেক্ষমাণ (Pending) আছে। অ্যাডমিন অনুমোদনের পর পরীক্ষা শুরু করতে পারবেন।
                      </p>
                    ) : (
                      <p className="text-xs text-slate-700 mt-1">
                        বিকাশ পার্সোনাল নম্বর:{' '}
                        <strong className="font-mono-num">
                          {(paymentConfig?.bkashPersonalNumber || '০১৭১২ ৪৩৮ ১০৫').replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])}
                        </strong>{' '}
                        ({paymentConfig?.bkashAccountHolderName || 'JOGBIOG QUESTION STUDIO'}) • হটলাইন: <strong className="font-mono-num">০১৭৭২ ০৫৫ ১৩১</strong>।{' '}
                        {paymentConfig?.bkashInstructionsBn?.replace(/01712\s*438\s*105/g, '০১৭১২ ৪৩৮ ১০৫')}
                      </p>
                    )}
                  </div>
                </div>

                {!accessInfo.viewerStatus.paymentPending && (
                  <form onSubmit={handlePayForExam} className="grid sm:grid-cols-3 gap-3 text-xs">
                    <input
                      type="tel"
                      required
                      value={senderMobile}
                      onChange={(e) => setSenderMobile(e.target.value)}
                      placeholder="প্রেরকের বিকাশ নম্বর"
                      className="px-3 py-2 border border-blue-200 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      required
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value)}
                      placeholder="Transaction ID (TrxID)"
                      className="px-3 py-2 border border-blue-200 rounded-lg bg-white font-mono"
                    />
                    <button
                      type="submit"
                      disabled={submittingPay}
                      className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
                    >
                      {submittingPay ? 'জমা হচ্ছে...' : 'পেমেন্ট তথ্য জমা দিন'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  {accessInfo.sets.length > 1 && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">প্রশ্ন সেট</label>
                      <select
                        value={selectedSetId}
                        onChange={(e) => setSelectedSetId(e.target.value)}
                        className="w-full px-3 py-2 border border-blue-200 rounded-lg bg-white"
                      >
                        {accessInfo.sets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {accessInfo.publishConfig.requiresCode && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">অ্যাক্সেস কোড</label>
                      <input
                        type="text"
                        value={accessCode}
                        onChange={(e) => setAccessCode(e.target.value)}
                        placeholder="শিক্ষকের দেওয়া কোড"
                        className="w-full px-3 py-2 border border-blue-200 rounded-lg"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleStartExam}
                  className="px-6 py-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {lang === 'bn' ? 'পরীক্ষা শুরু করুন' : 'Start Examination'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
