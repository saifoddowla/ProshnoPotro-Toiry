import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Clock,
  CheckCircle,
  AlertTriangle,
  Award,
  Printer,
  RotateCcw,
  BookOpen,
  ArrowRight,
  ArrowLeft,
  Check,
  FileText,
  Download,
} from 'lucide-react';
import {
  QuestionPaper,
  StudentExamAttempt,
  UserProfile,
  QuestionItem,
} from '../../types';
import { db } from '../../services/db';
import { evaluateStudentAnswer, smartExamService } from '../../services/smartExamService';
import confetti from 'canvas-confetti';
import { DocumentWatermark } from './DocumentWatermark';
import { LOCAL_DEFAULT_LOGO, downloadWatermarkedHtmlDocument, resolveSiteLogoUrl } from '../../utils/mediaAssets';
import { ensureAuthenticatedForDownload } from '../../utils/authGuard';
import { DraggableModalBox } from './DraggableModalFrame';

interface SmartExamCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  paper: QuestionPaper;
  currentUser: UserProfile;
  onViewResults?: () => void;
}

export const SmartExamCenterModal: React.FC<SmartExamCenterModalProps> = ({
  isOpen,
  onClose,
  paper,
  currentUser,
  onViewResults,
}) => {
  const [attempt, setAttempt] = useState<StudentExamAttempt | null>(null);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState<number>(paper.durationMinutes * 60);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [showAnswerSheet, setShowAnswerSheet] = useState(false);
  const [retakeCount, setRetakeCount] = useState(0);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const settings = db.getSettings();

  // Initialize or resume attempt
  useEffect(() => {
    if (!isOpen) {
      setAttempt(null);
      setIsSubmitted(false);
      setShowAnswerSheet(false);
      setNoticeBanner(null);
      setConfirmSubmit(false);
      return;
    }

    const matchedStudent = db
      .getStudents()
      .find(
        (s) =>
          (currentUser.studentId && s.studentId === currentUser.studentId) ||
          s.name.toLowerCase() === currentUser.name.toLowerCase()
      );

    const studentInfo = {
      studentId: matchedStudent?.studentId || currentUser.studentId || `JBN-2026-${currentUser.id.slice(-4)}`,
      bnName: matchedStudent?.bnName || currentUser.name,
      rollNo: matchedStudent?.rollNo || 1,
      classGrade: paper.classGrade,
    };

    const newAttempt = smartExamService.startExamAttempt(paper, studentInfo);
    setAttempt(newAttempt);
    setSelectedAnswers(newAttempt.answers || {});
    setTimeLeft(newAttempt.remainingSeconds || paper.durationMinutes * 60);
    setRetakeCount(newAttempt.attemptNumber - 1);
    setCurrentQIndex(0);
    setIsSubmitted(newAttempt.status === 'Graded');
    setNoticeBanner(null);
    setConfirmSubmit(false);
  }, [isOpen, paper.id, currentUser.id]);

  // Memoize attempt questions safely before conditional return
  const questions = useMemo<QuestionItem[]>(() => {
    if (!attempt) return [];
    return smartExamService.getAttemptQuestions(paper, attempt);
  }, [paper, attempt?.id, attempt?.attemptNumber]);

  // Handle Final Submit
  const handleFinalSubmit = (isAuto = false) => {
    if (isSubmitted || !attempt) return;
    const graded = smartExamService.submitExamAttempt(attempt.id, currentUser);
    if (graded) {
      setAttempt(graded);
      setIsSubmitted(true);
      setConfirmSubmit(false);
      if (graded.percentage >= 60) {
        try {
          confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        } catch {
          // ignore confetti errors
        }
      }
      if (isAuto) {
        setNoticeBanner('পরীক্ষার নির্ধারিত সময় সমাপ্ত হয়েছে! আপনার উত্তরপত্রটি স্বয়ংক্রিয়ভাবে জমা নেওয়া হয়েছে।');
      } else {
        setNoticeBanner('অভিনন্দন! আপনার উত্তরপত্র সফলভাবে জমা হয়েছে এবং মেধা তালিকায় যুক্ত হয়েছে।');
      }
    }
  };

  // Timer & Auto-submit
  useEffect(() => {
    if (!attempt || isSubmitted || timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleFinalSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [attempt, isSubmitted, timeLeft]);

  if (!isOpen || !attempt) return null;

  const currentQuestion: QuestionItem | undefined = questions[currentQIndex];

  // Handle single answer selection
  const handleSelectAnswer = (qId: string, answerText: string) => {
    if (isSubmitted) return;
    const updated = { ...selectedAnswers, [qId]: answerText };
    setSelectedAnswers(updated);
    smartExamService.saveAnswer(attempt.id, qId, answerText);
  };

  // Handle Retake with fresh shuffled question set
  const handleRetakeExam = () => {
    if (!paper.retakeAllowed) {
      setNoticeBanner('এই পরীক্ষায় পুনরায় অংশগ্রহণের সুযোগ নেই।');
      return;
    }
    const matchedStudent = db
      .getStudents()
      .find(
        (s) =>
          (currentUser.studentId && s.studentId === currentUser.studentId) ||
          s.name.toLowerCase() === currentUser.name.toLowerCase()
      );
    const studentInfo = {
      studentId: matchedStudent?.studentId || currentUser.studentId || `JBN-2026-${currentUser.id.slice(-4)}`,
      bnName: matchedStudent?.bnName || currentUser.name,
      rollNo: matchedStudent?.rollNo || 1,
      classGrade: paper.classGrade,
    };
    const freshAttempt = smartExamService.startExamAttempt(paper, studentInfo);
    setAttempt(freshAttempt);
    setSelectedAnswers({});
    setTimeLeft(paper.durationMinutes * 60);
    setCurrentQIndex(0);
    setIsSubmitted(false);
    setShowAnswerSheet(false);
    setConfirmSubmit(false);
    setNoticeBanner('নতুন ক্রমে সাজানো প্রশ্নসেট তৈরি হয়েছে। শুভকামনা!');
    setRetakeCount(freshAttempt.attemptNumber - 1);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const openEndedTypes = [
    'very_short',
    'short_answer',
    'descriptive',
    'broad_question',
    'creative',
    'creative_stem',
    'math_problem',
    'physics_math',
    'chemistry_reaction',
    'explanatory',
    'diagram_labeling',
    'poem',
    'paragraph',
    'geometry_drawing',
    'geometry_draw',
  ];

  return (
    <DraggableModalBox
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-blue-950/80 backdrop-blur-md animate-fadeIn overflow-y-auto"
      className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden border-2 border-blue-700 text-left flex flex-col max-h-[95vh]"
      dragLabel="অনলাইন পরীক্ষা পপআপ সরান"
      storageKey="JOG_BIYOG_MODAL_SMART_EXAM"
    >
      {/* Top Header */}
      <div className="bg-blue-900 text-white px-5 py-4 flex items-center justify-between border-b-4 border-orange-500 shrink-0">
        <div className="flex items-center gap-3">
          <img
            src={resolveSiteLogoUrl(settings.officialLogoUrl)}
            alt="যোগ বিয়োগ লোগো"
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.target as HTMLImageElement).src = LOCAL_DEFAULT_LOGO;
            }}
            className="w-11 h-11 rounded-full bg-white p-0.5 object-contain shrink-0 shadow-sm"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold leading-tight">{paper.title}</h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-600 text-white">
                সেট {attempt.assignedSetId}
              </span>
                {retakeCount > 0 && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    প্রচেষ্টা #{retakeCount + 1}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                শ্রেণি: {paper.classGrade} · বিষয়: {paper.subject} · পূর্ণমান: {paper.totalMarks}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {!isSubmitted && (
              <div
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono text-sm font-bold border ${
                  timeLeft <= 180
                    ? 'bg-red-950 text-red-400 border-red-600 animate-pulse'
                    : 'bg-slate-800 text-emerald-400 border-slate-700'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{formatTime(timeLeft)}</span>
              </div>
            )}

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Notice Banner */}
        {noticeBanner && (
          <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs font-bold text-amber-900 flex items-center justify-between gap-3 shrink-0">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              {noticeBanner}
            </span>
            <button
              onClick={() => setNoticeBanner(null)}
              className="text-amber-700 hover:text-amber-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {!isSubmitted ? (
            /* ================= LIVE EXAMINATION SCREEN ================= */
            <div className="space-y-6">
              {/* Question Navigator Bar */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-2 overflow-x-auto">
                <span className="text-xs font-bold text-slate-600 shrink-0">প্রশ্ন তালিকা:</span>
                <div className="flex items-center gap-1.5">
                  {questions.map((q, idx) => {
                    const isAnswered = !!selectedAnswers[q.id];
                    const isCurrent = idx === currentQIndex;
                    return (
                      <button
                        key={q.id}
                        onClick={() => setCurrentQIndex(idx)}
                        className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-red-600 text-white shadow-sm ring-2 ring-red-400'
                            : isAnswered
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[11px] text-slate-500 font-mono shrink-0">
                  উত্তর প্রদান: {Object.keys(selectedAnswers).length}/{questions.length}
                </div>
              </div>

              {/* Active Question Box */}
              {currentQuestion ? (
                <div className="p-5 sm:p-7 bg-white border border-slate-200 rounded-3xl shadow-sm space-y-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <span className="w-8 h-8 rounded-xl bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center shrink-0">
                        {currentQIndex + 1}
                      </span>
                      <div>
                        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                          {currentQuestion.chapterTitle} · {currentQuestion.topicTitle}
                        </span>
                        <h4 className="text-base sm:text-lg font-bold text-slate-900 mt-1 leading-relaxed whitespace-pre-line">
                          {currentQuestion.questionText}
                        </h4>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold shrink-0 font-mono">
                      নম্বর: {currentQuestion.marks}
                    </span>
                  </div>

                  {currentQuestion.diagramUrl && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl inline-block">
                      <img
                        src={currentQuestion.diagramUrl}
                        alt="জ্যামিতিক চিত্র"
                        className="max-h-48 object-contain rounded-lg bg-white p-1"
                      />
                    </div>
                  )}

                  {currentQuestion.subQuestions && currentQuestion.subQuestions.length > 0 && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-sm text-slate-800">
                      {currentQuestion.subQuestions.map((sq, sIdx) => (
                        <div key={sq.id || sIdx} className="flex items-start justify-between gap-3">
                          <span>
                            <strong className="text-slate-950 mr-1.5">{sq.label})</strong>
                            {sq.text}
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-500 shrink-0">[{sq.marks}]</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* MCQ */}
                  {currentQuestion.questionType === 'mcq' && currentQuestion.options && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {currentQuestion.options.map((opt, oIdx) => {
                        const isSelected = selectedAnswers[currentQuestion.id] === opt;
                        const optionPrefixes =
                          paper.subject.includes('ইংরেজি') ||
                          paper.subject.toLowerCase().includes('english')
                            ? ['a', 'b', 'c', 'd', 'e']
                            : ['ক', 'খ', 'গ', 'ঘ'];
                        return (
                          <button
                            key={opt}
                            onClick={() => handleSelectAnswer(currentQuestion.id, opt)}
                            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                              isSelected
                                ? 'bg-red-50 border-red-500 text-red-900 shadow-xs ring-1 ring-red-400'
                                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center ${
                                  isSelected ? 'bg-red-600 text-white' : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {optionPrefixes[oIdx] || oIdx + 1}
                              </span>
                              <span className="text-sm font-semibold">{opt}</span>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-red-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Fill in blank */}
                  {(currentQuestion.questionType === 'fill_in_blank' ||
                    currentQuestion.questionType === 'fill_in_the_blanks') && (
                    <div className="space-y-2 pt-2">
                      <label className="text-xs font-semibold text-slate-700">আপনার উত্তর লিখুন:</label>
                      <input
                        type="text"
                        placeholder="এখানে শূন্যস্থানের সঠিক উত্তর লিখুন..."
                        value={selectedAnswers[currentQuestion.id] || ''}
                        onChange={(e) => handleSelectAnswer(currentQuestion.id, e.target.value)}
                        className="w-full p-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 outline-hidden focus:border-red-500 focus:bg-white"
                      />
                    </div>
                  )}

                  {/* True / False */}
                  {currentQuestion.questionType === 'true_false' && (
                    <div className="flex items-center gap-4 pt-2">
                      {(currentQuestion.options && currentQuestion.options.length > 0
                        ? currentQuestion.options
                        : ['সত্য', 'মিথ্যা']
                      ).map((val) => {
                        const isSelected = selectedAnswers[currentQuestion.id] === val;
                        const isPositive = val === 'সত্য' || val === 'True';
                        return (
                          <button
                            key={val}
                            onClick={() => handleSelectAnswer(currentQuestion.id, val)}
                            className={`flex-1 py-3 px-4 rounded-xl border text-center font-bold text-sm transition-all cursor-pointer ${
                              isSelected
                                ? isPositive
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : 'bg-red-600 text-white border-red-600 shadow-sm'
                                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Word Meaning */}
                  {currentQuestion.questionType === 'word_meaning' && currentQuestion.options && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {currentQuestion.options.map((opt) => {
                        const isSelected = selectedAnswers[currentQuestion.id] === opt;
                        return (
                          <button
                            key={opt}
                            onClick={() => handleSelectAnswer(currentQuestion.id, opt)}
                            className={`p-3.5 rounded-2xl border text-left text-sm font-semibold transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-red-50 border-red-500 text-red-900 shadow-xs'
                                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Matching */}
                  {currentQuestion.questionType === 'matching' && currentQuestion.matchingPairs && (
                    <div className="space-y-3 pt-2">
                      <div className="text-xs font-semibold text-slate-600">নিচের তথ্যগুলো মিলিয়ে উত্তর বাছাই করুন:</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200 font-mono">
                        {currentQuestion.matchingPairs.map((p, idx) => (
                          <div key={idx} className="flex items-center justify-between p-2 bg-white rounded-lg border border-slate-100">
                            <span className="font-bold text-slate-800">{p.left}</span>
                            <span className="text-slate-400">➔</span>
                            <span className="text-emerald-700 font-bold">{p.right}</span>
                          </div>
                        ))}
                      </div>
                      <button
                        onClick={() => handleSelectAnswer(currentQuestion.id, currentQuestion.correctAnswer)}
                        className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                          selectedAnswers[currentQuestion.id]
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                        }`}
                      >
                        {selectedAnswers[currentQuestion.id] ? '✓ মিলকরণ নিশ্চিত হয়েছে' : 'মিলকরণ চিহ্নিত করুন'}
                      </button>
                    </div>
                  )}

                  {/* Open-Ended Written Questions */}
                  {openEndedTypes.includes(currentQuestion.questionType) && (
                    <div className="space-y-2 pt-2">
                      <label className="text-xs font-semibold text-slate-700">আপনার বিস্তারিত উত্তর লিখুন:</label>
                      <textarea
                        rows={4}
                        placeholder="এখানে প্রশ্নটির পূর্ণাঙ্গ উত্তর লিখুন..."
                        value={selectedAnswers[currentQuestion.id] || ''}
                        onChange={(e) => handleSelectAnswer(currentQuestion.id, e.target.value)}
                        className="w-full p-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 outline-hidden focus:border-red-500 focus:bg-white"
                      />
                    </div>
                  )}

                  {/* Auto-save indicator */}
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                    <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                      প্রতিটি উত্তর স্বয়ংক্রিয়ভাবে সংরক্ষিত হচ্ছে
                    </span>
                    <span className="font-mono">প্রশ্ন আইডি: {currentQuestion.uniqueCode || currentQuestion.id}</span>
                  </div>
                </div>
              ) : null}

              {/* Navigation & Submit Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  disabled={currentQIndex === 0}
                  onClick={() => setCurrentQIndex((prev) => Math.max(0, prev - 1))}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>পূর্ববর্তী প্রশ্ন</span>
                </button>

                <div className="flex items-center gap-3">
                  {currentQIndex < questions.length - 1 && (
                    <button
                      onClick={() => setCurrentQIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                      className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <span>পরবর্তী প্রশ্ন</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}

                  {!confirmSubmit ? (
                    <button
                      onClick={() => setConfirmSubmit(true)}
                      className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black text-xs rounded-xl shadow-md hover:shadow-lg flex items-center gap-2 cursor-pointer transition-all"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>পরীক্ষা চূড়ান্ত সাবমিট করুন</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-red-50 border border-red-200 px-3 py-1.5 rounded-xl">
                      <span className="text-[11px] font-bold text-red-800">চূড়ান্ত জমা দেবেন?</span>
                      <button
                        onClick={() => handleFinalSubmit(false)}
                        className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                      >
                        হ্যাঁ, সাবমিট
                      </button>
                      <button
                        onClick={() => setConfirmSubmit(false)}
                        className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 text-xs font-bold rounded-lg cursor-pointer"
                      >
                        না
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* ================= POST-EXAM INSTANT RESULT SCREEN ================= */
            <div className="relative space-y-6 rounded-3xl overflow-hidden">
              <DocumentWatermark logoUrl={settings.officialLogoUrl} />
              {/* Scorecard Hero */}
              <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-6 sm:p-8 rounded-3xl border border-slate-800 shadow-xl relative overflow-hidden">
                <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-6">
                  <div className="text-center sm:text-left space-y-1">
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-block">
                      {attempt.isPassed ? '✓ সফলভাবে উত্তীর্ণ' : 'উন্নতি প্রয়োজন'}
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-black text-white mt-1">
                      {currentUser.name} - এর পরীক্ষার ফলাফল
                    </h3>
                    <p className="text-xs text-slate-400">
                      পরীক্ষার নাম: {paper.title} · রোল: {attempt.rollNo} · শ্রেণি: {paper.classGrade} · সেট: {attempt.assignedSetId}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-center p-4 bg-white/5 border border-white/10 rounded-2xl">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">মোট নম্বর</span>
                      <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                        {attempt.totalObtainedMarks} <span className="text-xs text-slate-400">/ {attempt.fullMarks}</span>
                      </span>
                    </div>

                    <div className="text-center p-4 bg-white/5 border border-white/10 rounded-2xl">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">প্রাপ্ত গ্রেড</span>
                      <span className="text-2xl sm:text-3xl font-black text-amber-400 font-mono">
                        {attempt.grade}
                      </span>
                      <span className="text-[10px] text-slate-400 block font-mono">GPA {attempt.gradePoint.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Performance Stats Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center">
                  <span className="text-xs font-semibold text-emerald-700 block">সঠিক উত্তর</span>
                  <span className="text-2xl font-black text-emerald-800 font-mono mt-1 block">
                    {attempt.correctAnswersCount}
                  </span>
                </div>
                <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-center">
                  <span className="text-xs font-semibold text-red-700 block">ভুল উত্তর</span>
                  <span className="text-2xl font-black text-red-800 font-mono mt-1 block">
                    {attempt.wrongAnswersCount}
                  </span>
                </div>
                <div className="p-4 bg-slate-100 border border-slate-200 rounded-2xl text-center">
                  <span className="text-xs font-semibold text-slate-600 block">উত্তর না দেওয়া</span>
                  <span className="text-2xl font-black text-slate-800 font-mono mt-1 block">
                    {attempt.unattemptedCount}
                  </span>
                </div>
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl text-center">
                  <span className="text-xs font-semibold text-blue-700 block">সাফল্যের হার</span>
                  <span className="text-2xl font-black text-blue-800 font-mono mt-1 block">
                    {attempt.percentage}%
                  </span>
                </div>
              </div>

              {/* Action Buttons: Answer Sheet Review, Print, Results & Retake */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setShowAnswerSheet(!showAnswerSheet)}
                    className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <BookOpen className="w-4 h-4 text-amber-400" />
                    <span>{showAnswerSheet ? 'উত্তরপত্র লুকান' : 'উত্তরপত্র ও সঠিক সমাধান দেখুন'}</span>
                  </button>

                  <button
                    onClick={() => {
                      const authUser =
                        currentUser && !currentUser.id.startsWith('guest-') ? currentUser : null;
                      if (!ensureAuthenticatedForDownload(authUser)) return;
                      window.print();
                    }}
                    className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Printer className="w-4 h-4 text-slate-500" />
                    <span>রেজাল্ট শিট প্রিন্ট / PDF</span>
                  </button>

                  <button
                    onClick={() => {
                      const authUser =
                        currentUser && !currentUser.id.startsWith('guest-') ? currentUser : null;
                      if (!ensureAuthenticatedForDownload(authUser)) return;
                      void downloadWatermarkedHtmlDocument({
                        filename: `${currentUser.name}_Exam_Result_${paper.title}`,
                        title: `${currentUser.name} - পরীক্ষার ফলাফল`,
                        metaItems: [
                          { label: 'পরীক্ষা', value: paper.title },
                          { label: 'শ্রেণি / সেট', value: `${paper.classGrade} · সেট ${attempt.assignedSetId}` },
                          { label: 'প্রাপ্ত নম্বর', value: `${attempt.totalObtainedMarks} / ${attempt.fullMarks}` },
                          { label: 'গ্রেড / GPA', value: `${attempt.grade} (GPA ${attempt.gradePoint.toFixed(2)})` },
                        ],
                        bodyHtml: `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;"><div style="padding:12px;border:1px solid #d1fae5;border-radius:10px;"><strong>সঠিক উত্তর:</strong> ${attempt.correctAnswersCount}</div><div style="padding:12px;border:1px solid #fee2e2;border-radius:10px;"><strong>ভুল উত্তর:</strong> ${attempt.wrongAnswersCount}</div><div style="padding:12px;border:1px solid #e2e8f0;border-radius:10px;"><strong>উত্তর না দেওয়া:</strong> ${attempt.unattemptedCount}</div><div style="padding:12px;border:1px solid #dbeafe;border-radius:10px;"><strong>সাফল্যের হার:</strong> ${attempt.percentage}%</div></div>`,
                        logoUrl: settings.officialLogoUrl,
                      });
                    }}
                    className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>রেজাল্ট ডাউনলোড</span>
                  </button>

                  {onViewResults && (
                    <button
                      onClick={() => {
                        onClose();
                        onViewResults();
                      }}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Award className="w-4 h-4" />
                      <span>রেজাল্টশীট ও মেধা তালিকা দেখুন</span>
                    </button>
                  )}
                </div>

                {paper.retakeAllowed && (
                  <button
                    onClick={handleRetakeExam}
                    className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-xl flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>পুনরায় পরীক্ষা দিন (নতুন ক্রমে প্রশ্নসেট)</span>
                  </button>
                )}
              </div>

              {/* Answer Sheet Comparison Section */}
              {showAnswerSheet && (
                <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                    <FileText className="w-4 h-4 text-red-600" />
                    <span>উত্তরপত্র বিশ্লেষণ (Answer Sheet Breakdown) · সেট {attempt.assignedSetId}</span>
                  </h4>

                  <div className="space-y-3">
                    {questions.map((q, idx) => {
                      const rawAns = attempt.answers[q.id] || '';
                      const studentAns = rawAns || '— (উত্তর দেওয়া হয়নি)';
                      const evalRes = evaluateStudentAnswer(q, rawAns);
                      const isCorrect = evalRes.isCorrect;

                      return (
                        <div
                          key={q.id}
                          className={`p-4 rounded-2xl border text-xs space-y-2 ${
                            isCorrect ? 'bg-emerald-50/50 border-emerald-200' : 'bg-red-50/50 border-red-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-slate-900 whitespace-pre-line">
                              {idx + 1}. {q.questionText}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {isCorrect ? `✓ সঠিক (${evalRes.awardedMarks}/${q.marks})` : '✗ ভুল'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                            <div>
                              <span className="text-slate-400 block font-sans text-[10px]">আপনার উত্তর:</span>
                              <span className={isCorrect ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
                                {studentAns}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block font-sans text-[10px]">সঠিক উত্তর:</span>
                              <span className="text-slate-900 font-bold">{q.correctAnswer}</span>
                            </div>
                          </div>

                          {q.explanation && (
                            <p className="text-[11px] text-slate-600 bg-white p-2.5 rounded-xl border border-slate-200">
                              <strong>ব্যাখ্যা:</strong> {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
    </DraggableModalBox>
  );
};
