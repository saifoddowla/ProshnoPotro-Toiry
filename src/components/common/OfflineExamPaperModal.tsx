import React, { useState } from 'react';
import {
  X,
  Printer,
  Download,
  KeyRound,
  FileText,
} from 'lucide-react';
import { QuestionPaper, MasterAdminSettings, UserProfile } from '../../types';
import { DocumentWatermark } from './DocumentWatermark';
import {
  LOCAL_DEFAULT_LOGO,
  downloadWatermarkedHtmlDocument,
  downloadWatermarkedImage,
  resolveSiteLogoUrl,
} from '../../utils/mediaAssets';
import { ensureAuthenticatedForDownload } from '../../utils/authGuard';
import { DraggableModalBox } from './DraggableModalFrame';

interface OfflineExamPaperModalProps {
  isOpen: boolean;
  onClose: () => void;
  paper: QuestionPaper;
  settings?: MasterAdminSettings;
  currentUser?: UserProfile | null;
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerExactVerbatimDownload(paper: QuestionPaper): void {
  if (!paper.verbatimRawText && paper.attachmentDataUrl) {
    const link = document.createElement('a');
    link.href = paper.attachmentDataUrl;
    link.download = paper.attachmentFileName || `${paper.title}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }

  const rawText = paper.verbatimRawText || '';
  const imageSection =
    paper.attachmentDataUrl && paper.attachmentDataUrl.startsWith('data:image/')
      ? `<div style="margin-top:20px;"><img src="${paper.attachmentDataUrl}" alt="" style="max-width:100%;height:auto;" /></div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(paper.title)}</title>
  <style>
    body { margin: 28px auto; max-width: 820px; padding: 0 20px; background: #fff; color: #0f172a; font-family: system-ui, -apple-system, 'Segoe UI', 'Hind Siliguri', sans-serif; }
    pre { white-space: pre-wrap; word-wrap: break-word; tab-size: 4; font-family: inherit; font-size: 14.5px; line-height: 1.75; margin: 0; }
    @media print { body { margin: 0; padding: 0; max-width: 100%; } }
  </style>
</head>
<body>
  <pre>${escapeHtmlText(rawText)}</pre>
  ${imageSection}
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${paper.paperCode || paper.title}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export const OfflineExamPaperModal: React.FC<OfflineExamPaperModalProps> = ({
  isOpen,
  onClose,
  paper,
  settings,
  currentUser,
}) => {
  const [selectedSet, setSelectedSet] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [showTeacherKey, setShowTeacherKey] = useState(false);

  if (!isOpen) return null;

  const isExactPaper = Boolean(paper.isExactCustomUpload || paper.verbatimRawText);
  const currentSet = paper.sets[selectedSet] || paper.sets['A'];
  const questions = currentSet.questions || [];

  return (
    <DraggableModalBox
      onBackdropClick={onClose}
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-blue-950/80 backdrop-blur-md animate-fadeIn overflow-y-auto"
      className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden border-2 border-blue-700 text-left flex flex-col max-h-[95vh]"
      dragLabel="অফলাইন প্রশ্নপত্র পপআপ সরান"
      storageKey="JOG_BIYOG_MODAL_OFFLINE_PAPER"
    >
      {/* Top Control Bar (Hidden when printing) */}
      <div className="print:hidden bg-blue-900 text-white px-5 py-3.5 flex items-center justify-between gap-2 flex-wrap border-b-4 border-orange-500 shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-bold text-sm">
            {isExactPaper ? 'হুবহু অফলাইন প্রশ্নপত্র প্রিন্ট ও ডাউনলোড' : 'অফলাইন প্রশ্নপত্র প্রিন্ট ও ডাউনলোড সেন্টার'}
          </span>
          {!isExactPaper && (
            <div className="flex items-center gap-1 bg-blue-950 p-1 rounded-xl">
              {(['A', 'B', 'C', 'D'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setSelectedSet(s)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                    selectedSet === s
                      ? 'bg-orange-600 text-white'
                      : 'text-blue-200 hover:text-white'
                  }`}
                >
                  সেট {s}
                </button>
              ))}
            </div>
          )}
        </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {!isExactPaper && (
              <button
                onClick={() => setShowTeacherKey(!showTeacherKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showTeacherKey
                    ? 'bg-amber-500 text-slate-950 font-black'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{showTeacherKey ? 'উত্তর-কী বন্ধ করুন' : 'শিক্ষক উত্তর-কী দেখুন'}</span>
              </button>
            )}

            <button
              onClick={() => {
                if (!ensureAuthenticatedForDownload(currentUser)) return;
                if (isExactPaper) {
                  triggerExactVerbatimDownload(paper);
                  return;
                }
                void downloadWatermarkedHtmlDocument({
                  filename: `${paper.title}_Set_${selectedSet}`,
                  title: paper.title,
                  metaItems: [
                    { label: 'শ্রেণি', value: paper.classGrade },
                    { label: 'বিষয়', value: paper.subject },
                    { label: 'সময়', value: `${paper.durationMinutes} মিনিট` },
                    { label: 'পূর্ণমান / সেট', value: `${paper.totalMarks} (সেট ${selectedSet})` },
                  ],
                  bodyHtml: `${
                    paper.instruction
                      ? `<div style="margin-bottom:10px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;font-size:12px;"><strong>নির্দেশনা:</strong> <span style="white-space:pre-line;">${paper.instruction}</span></div>`
                      : ''
                  }${
                    paper.chapterBreakdown && paper.chapterBreakdown.length > 0
                      ? `<div style="margin-bottom:14px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;font-size:12px;"><div><strong>সিলেবাস অধ্যায়, পরিচ্ছেদ ও মানবণ্টন (${paper.totalMarks} নম্বর):</strong> ${paper.chapterBreakdown
                          .map((c) => `অধ্যায় ${c.chapterNo} (${c.chapterTitle}${c.sectionTitles.length ? ` — ${c.sectionTitles.join(', ')}` : ''}): ${c.totalMarks} নম্বর`)
                          .join(' | ')}</div>${
                          paper.topicIds && paper.topicIds.length > 0
                            ? `<div style="margin-top:6px;color:#334155;"><strong>অন্তর্ভুক্ত বিষয়সমূহ:</strong> ${paper.topicIds.join(' · ')}</div>`
                            : ''
                        }</div>`
                      : ''
                  }<ol style="padding-left:20px;margin:0;">${questions
                    .map((q, idx) => {
                      const prevSec = idx > 0 ? questions[idx - 1]?.sectionTitle : undefined;
                      const secHeader =
                        q.sectionTitle && q.sectionTitle !== prevSec
                          ? `<li style="list-style:none;margin:14px 0 8px -20px;padding:6px 10px;background:#0f172a;color:#fff;font-weight:700;border-radius:6px;font-size:13px;">${q.sectionTitle}</li>`
                          : '';
                      const subHtml =
                        q.subQuestions && q.subQuestions.length > 0
                          ? `<div style="margin-top:6px;padding-left:14px;font-size:13px;">${q.subQuestions
                              .map(
                                (sq) =>
                                  `<div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:3px;"><span><strong>${escapeHtmlText(sq.label)})</strong> ${escapeHtmlText(sq.text)}</span><span style="color:#475569;font-family:monospace;">[${sq.marks}]</span></div>`
                              )
                              .join('')}</div>`
                          : '';
                      return `${secHeader}<li style="margin-bottom:14px;"><div style="white-space:pre-line;"><strong>${escapeHtmlText(q.questionText)}</strong> <span style="color:#475569;">[${q.marks}]</span></div>${subHtml}${
                        q.options
                          ? `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:6px;font-size:13px;">${q.options
                              .map((o, i) => `<span>${['(ক)', '(খ)', '(গ)', '(ঘ)'][i] || ''} ${escapeHtmlText(o)}</span>`)
                              .join('')}</div>`
                          : ''
                      }</li>`;
                    })
                    .join('')}</ol>`,
                  logoUrl: settings?.officialLogoUrl,
                });
              }}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ডাউনলোড</span>
            </button>

            <button
              onClick={() => {
                if (!ensureAuthenticatedForDownload(currentUser)) return;
                window.print();
              }}
              className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট / PDF ডাউনলোড</span>
            </button>

            <button
              onClick={onClose}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Paper Document Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-10 print:p-0 print:overflow-visible">
          {isExactPaper ? (
            <div className="space-y-6 bg-white">
              {paper.verbatimRawText && (
                <div className="whitespace-pre-wrap [tab-size:4] font-sans text-[14px] sm:text-[15px] leading-[1.75] text-slate-950 select-text">
                  {paper.verbatimRawText}
                </div>
              )}

              {paper.attachmentDataUrl && (
                <div>
                  {paper.attachmentDataUrl.startsWith('data:image/') ? (
                    <img
                      src={paper.attachmentDataUrl}
                      alt={paper.title}
                      referrerPolicy="no-referrer"
                      className="w-full max-w-3xl mx-auto rounded-xl border border-slate-200 object-contain"
                    />
                  ) : (
                    <iframe
                      src={paper.attachmentDataUrl}
                      title={paper.attachmentFileName || paper.title}
                      className="w-full h-[640px] rounded-xl border border-slate-200 bg-white"
                    />
                  )}
                </div>
              )}
            </div>
          ) : (
          <div className="relative space-y-6">
            <DocumentWatermark logoUrl={settings?.officialLogoUrl} />

            {/* Institutional Header */}
            <div className="text-center border-b-2 border-slate-900 pb-4 space-y-1">
              <div className="flex items-center justify-center gap-3">
                <img
                  src={resolveSiteLogoUrl(settings?.officialLogoUrl)}
                  alt="যোগ বিয়োগ"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 object-contain rounded-full"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = LOCAL_DEFAULT_LOGO;
                  }}
                />
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-950">
                  {settings?.institutionName || 'যোগ বিয়োগ'}
                </h1>
              </div>
            <p className="text-xs text-slate-600 font-semibold">
              {settings?.tagline || 'সাফল্যের পথে নির্ভরযোগ্য সহযাত্রী'} · বগুড়া শাখা
            </p>
            <div className="pt-2 text-sm font-bold text-slate-900 uppercase">
              {paper.title} · শিক্ষাবর্ষ: {paper.academicYear}
            </div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 pt-2 border-t border-slate-200">
              <span>শ্রেণি: <strong>{paper.classGrade}</strong></span>
              <span>বিষয়: <strong>{paper.subject}</strong></span>
              <span>সময়: <strong>{paper.durationMinutes} মিনিট</strong></span>
              <span>পূর্ণমান: <strong>{paper.totalMarks}</strong></span>
              <span className="px-2 py-0.5 bg-slate-900 text-white rounded font-mono text-[11px]">
                সেট: {selectedSet}
              </span>
            </div>
          </div>

          {/* Student Fill-in Section */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold">
            <div>শিক্ষার্থীর নাম: ____________________</div>
            <div>রোল নং: ____________________</div>
            <div>শাখা / ব্যাচ: ____________________</div>
            <div>তারিখ: ____________________</div>
          </div>

          {/* Instructions */}
          <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200 leading-relaxed font-sans space-y-2">
            {paper.instruction && (
              <div className="text-slate-800 whitespace-pre-line">
                <strong>নির্দেশনা:</strong> {paper.instruction}
              </div>
            )}
            <div>
              <strong>বিশেষ নির্দেশাবলি:</strong> প্রতিটি প্রশ্নের মান ডানপাশে উল্লেখ রয়েছে। পরিষ্কার ও পরিচ্ছন্ন হস্তাক্ষরে উত্তর প্রদান করতে হবে। বহুনির্বাচনি প্রশ্নের ক্ষেত্রে সঠিক উত্তরের বৃত্ত ভরাট বা টিকচিহ্ন দাও।
            </div>
            {(paper.chapterBreakdown && paper.chapterBreakdown.length > 0) && (
              <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-700 space-y-1">
                <div>
                  <strong>সিলেবাস অধ্যায় ও পরিচ্ছেদ কভারেজ (মোট {paper.totalMarks} নম্বর):</strong>{' '}
                  {paper.chapterBreakdown.map((cb, i) => (
                    <span key={cb.chapterNo}>
                      {i > 0 ? ' · ' : ''}অধ্যায় {cb.chapterNo} ({cb.chapterTitle}: {cb.questionCount}টি প্রশ্ন, {cb.totalMarks} নম্বর)
                    </span>
                  ))}
                </div>
                {paper.markDistribution && paper.markDistribution.length > 0 && (
                  <div>
                    <strong>মানবণ্টন:</strong>{' '}
                    {paper.markDistribution
                      .map((m) => `${m.labelBn}: ${m.questionCount}×${m.marksPerQuestion}=${m.totalMarks}`)
                      .join(' | ')}
                  </div>
                )}
                {paper.topicIds && paper.topicIds.length > 0 && (
                  <div>
                    <strong>অন্তর্ভুক্ত বিষয়সমূহ:</strong> {paper.topicIds.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Questions Listing */}
          <div className="space-y-5 pt-2">
            {questions.map((q, idx) => {
              const showSectionHeader =
                !!q.sectionTitle && (idx === 0 || questions[idx - 1]?.sectionTitle !== q.sectionTitle);
              return (
              <React.Fragment key={q.id}>
                {showSectionHeader && (
                  <div className="bg-slate-900 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-black tracking-wide">
                    {q.sectionTitle}
                  </div>
                )}
              <div className="space-y-2 border-b border-slate-150 pb-4 text-slate-900">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2 text-sm leading-relaxed">
                    <span className="font-bold shrink-0">{idx + 1}.</span>
                    <span className="font-semibold whitespace-pre-line">{q.questionText}</span>
                  </div>
                  <span className="text-xs font-bold text-slate-600 shrink-0 font-mono">
                    [{q.marks}]
                  </span>
                </div>

                {q.diagramUrl && (
                  <div className="pl-6 py-1">
                    <img
                      src={q.diagramUrl}
                      alt="জ্যামিতিক চিত্র"
                      className="max-h-36 object-contain border border-slate-200 rounded-lg bg-white p-1"
                    />
                  </div>
                )}

                {/* MCQ Options in 4-column layout */}
                {q.questionType === 'mcq' && q.options && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pl-6 text-xs text-slate-800 font-sans">
                    {q.options.map((opt, oIdx) => {
                      const prefix = ['(ক)', '(খ)', '(গ)', '(ঘ)'][oIdx] || `(${oIdx + 1})`;
                      return (
                        <div key={opt} className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-600">{prefix}</span>
                          <span>{opt}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Creative / Structured Sub-Questions (ক, খ, গ, ঘ) */}
                {q.subQuestions && q.subQuestions.length > 0 && (
                  <div className="pl-6 space-y-1.5 text-xs text-slate-800">
                    {q.subQuestions.map((sq, sIdx) => (
                      <div key={sq.id || sIdx} className="flex items-start justify-between gap-4 leading-relaxed">
                        <div>
                          <span className="font-bold text-slate-900 mr-1.5">{sq.label})</span>
                          <span>{sq.text}</span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-600 font-mono shrink-0">
                          [{sq.marks}]
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Blank space for offline written answering */}
                {['very_short', 'short_answer', 'descriptive', 'broad_question', 'creative', 'creative_stem', 'fill_in_blank', 'fill_in_the_blanks', 'true_false', 'explanatory', 'poem', 'paragraph', 'geometry_drawing', 'geometry_draw', 'math_problem', 'physics_math', 'chemistry_reaction', 'diagram_labeling'].includes(q.questionType) && (
                  <div className="h-16 border border-dashed border-slate-300 rounded-xl bg-slate-50/50 p-2 text-[10px] text-slate-400">
                    উত্তর লেখার নির্ধারিত স্থান
                  </div>
                )}

                {/* Matching type offline layout */}
                {q.questionType === 'matching' && q.matchingPairs && (
                  <div className="grid grid-cols-2 gap-4 pl-6 text-xs font-mono pt-1">
                    <div className="space-y-1">
                      <span className="font-bold text-slate-700 block">ক-কলাম:</span>
                      {q.matchingPairs.map((p, pIdx) => (
                        <div key={pIdx}>{pIdx + 1}. {p.left}</div>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <span className="font-bold text-slate-700 block">খ-কলাম:</span>
                      {q.matchingPairs.map((p, pIdx) => (
                        <div key={pIdx}>({String.fromCharCode(97 + pIdx)}) {p.right}</div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Teacher Key preview toggle */}
                {showTeacherKey && (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 font-sans space-y-1">
                    {q.subQuestions && q.subQuestions.some((sq) => sq.correctAnswer) ? (
                      <div className="space-y-0.5">
                        <strong className="block">শিক্ষক উত্তর-কী:</strong>
                        {q.subQuestions.map((sq, sIdx) =>
                          sq.correctAnswer ? (
                            <div key={sq.id || sIdx} className="text-[11px]">
                              <strong>{sq.label})</strong> {sq.correctAnswer}
                            </div>
                          ) : null
                        )}
                      </div>
                    ) : (
                      <div className="whitespace-pre-line">
                        <strong>শিক্ষক উত্তর-কী:</strong> {q.correctAnswer}
                      </div>
                    )}
                    {q.explanation && (
                      <div className="text-[11px] text-amber-800 whitespace-pre-line">
                        <strong>ব্যাখ্যা:</strong> {q.explanation}
                      </div>
                    )}
                  </div>
                )}
              </div>
              </React.Fragment>
            );
            })}
          </div>

          {/* Custom Uploaded Question Attachment (Image / PDF) */}
          {paper.attachmentDataUrl && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <FileText className="w-4 h-4 text-red-600" />
                  <span>সংযুক্ত প্রশ্নপত্র ফাইল: {paper.attachmentFileName || 'question-paper'}</span>
                </div>
                {paper.attachmentDataUrl.startsWith('data:image/') ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!ensureAuthenticatedForDownload(currentUser)) return;
                      void downloadWatermarkedImage(
                        paper.attachmentDataUrl!,
                        paper.attachmentFileName || `${paper.title}.png`,
                        settings?.officialLogoUrl
                      );
                    }}
                    className="print:hidden px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-300" />
                    <span>ফাইল ডাউনলোড</span>
                  </button>
                ) : (
                  <a
                    href={paper.attachmentDataUrl}
                    download={paper.attachmentFileName || 'question-paper'}
                    onClick={(e) => {
                      if (!ensureAuthenticatedForDownload(currentUser)) {
                        e.preventDefault();
                      }
                    }}
                    className="print:hidden px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-300" />
                    <span>ফাইল ডাউনলোড</span>
                  </a>
                )}
              </div>
              {paper.attachmentDataUrl.startsWith('data:image/') ? (
                <img
                  src={paper.attachmentDataUrl}
                  alt={paper.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[520px] w-auto mx-auto rounded-xl border border-slate-200 object-contain"
                />
              ) : (
                <iframe
                  src={paper.attachmentDataUrl}
                  title={paper.attachmentFileName || paper.title}
                  className="w-full h-[460px] rounded-xl border border-slate-200 bg-white"
                />
              )}
            </div>
          )}

            {/* Mandatory Offline Submission Instruction */}
            <div className="p-3.5 bg-amber-50 border-2 border-amber-300 rounded-2xl text-xs font-bold text-amber-950 text-center">
              বি:দ্র: অফলাইনে সমাধানকৃত উত্তরপত্র পরদিন সংশ্লিষ্ট শিক্ষকের নিকট জমা দিতে হবে।
            </div>
          </div>
          )}
        </div>
    </DraggableModalBox>
  );
};
