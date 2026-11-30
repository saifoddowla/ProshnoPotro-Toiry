import React from 'react';
import { formatBanglaDate, formatDuration, formatNumberByLang } from '../shared/i18n';
import { QuestionBlock, QuestionPaper, WatermarkPosition } from '../shared/types';

interface A4PaperRendererProps {
  paper: QuestionPaper;
  setId: string;
  includeAnswerKey?: boolean;
  forceMandatoryWatermark?: boolean;
  scale?: number;
}

function getWatermarkPositionStyle(pos: WatermarkPosition, rotation: number): React.CSSProperties {
  const base: React.CSSProperties = {
    position: 'absolute',
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: 10,
  };
  switch (pos) {
    case 'top_left':
      return { ...base, top: '12mm', left: '14mm', transform: `rotate(${rotation}deg)` };
    case 'top_center':
      return { ...base, top: '12mm', left: '50%', transform: `translateX(-50%) rotate(${rotation}deg)` };
    case 'top_right':
      return { ...base, top: '12mm', right: '14mm', transform: `rotate(${rotation}deg)` };
    case 'bottom_left':
      return { ...base, bottom: '14mm', left: '14mm', transform: `rotate(${rotation}deg)` };
    case 'bottom_center':
      return { ...base, bottom: '14mm', left: '50%', transform: `translateX(-50%) rotate(${rotation}deg)` };
    case 'bottom_right':
      return { ...base, bottom: '14mm', right: '14mm', transform: `rotate(${rotation}deg)` };
    case 'center':
      return { ...base, top: '50%', left: '50%', transform: `translate(-50%, -50%) rotate(0deg)` };
    case 'diagonal':
    default:
      return {
        ...base,
        top: '50%',
        left: '50%',
        transform: `translate(-50%, -50%) rotate(${rotation || -32}deg)`,
      };
  }
}

export const A4PaperRenderer: React.FC<A4PaperRendererProps> = ({
  paper,
  setId,
  includeAnswerKey = false,
  forceMandatoryWatermark = false,
  scale = 1,
}) => {
  const { metadata, design, sets } = paper;
  const lang = metadata.language || 'bn';
  const activeSet = sets.find((s) => s.id === setId) || sets[0];
  const questions = paper.questions.filter((q) => q.setId === activeSet?.id);

  const wm = design.watermark;
  const showMandatory = forceMandatoryWatermark || wm.showContactLine;
  const optionLabels = lang === 'bn' ? ['ক', 'খ', 'গ', 'ঘ', 'ঙ'] : ['A', 'B', 'C', 'D', 'E'];

  const templateHeaderClass = (() => {
    switch (design.templateStyle) {
      case 'government_school':
        return 'border-b-2 border-slate-900 pb-3 mb-4 text-center';
      case 'madrasah':
        return 'border-b-2 border-emerald-800 pb-3 mb-4 text-center';
      case 'college':
        return 'border-b-2 border-[#0F294A] pb-3 mb-4 text-center';
      case 'coaching_centre':
        return 'border-b-2 border-blue-700 pb-3 mb-4 text-center bg-slate-50/70 p-3 rounded';
      default:
        return 'border-b border-slate-800 pb-3 mb-4 text-center';
    }
  })();

  let lastSection = '';

  const renderQuestionBlock = (q: QuestionBlock) => {
    const showSection = q.sectionTitle && q.sectionTitle !== lastSection;
    if (showSection && q.sectionTitle) lastSection = q.sectionTitle;

    return (
      <React.Fragment key={q.id}>
        {q.pageBreakBefore && <div className="page-break-before border-t border-dashed border-slate-300 my-4" />}
        {showSection && (
          <div className="text-center font-bold text-[14px] text-[#0F294A] mt-4 mb-2 border-b border-slate-200 pb-1">
            {q.sectionTitle}
          </div>
        )}
        <div
          className="mb-3 leading-relaxed"
          style={{
            textAlign: q.formatting?.align || 'left',
            fontSize: `${q.formatting?.fontSize || 13}px`,
            fontFamily: q.formatting?.fontFamily || 'Hind Siliguri, sans-serif',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div
              className={`${q.formatting?.bold ? 'font-bold' : ''} ${
                q.formatting?.italic ? 'italic' : ''
              } ${q.formatting?.underline ? 'underline' : ''}`}
            >
              <span className="font-bold mr-1.5">
                {formatNumberByLang(q.numberLabel, lang)}।
              </span>
              {q.type === 'creative_cq' && !/^(উদ্দীপক|stimulus)/i.test(q.text.trim()) && (
                <span className="font-semibold text-[#0F294A] mr-1.5">
                  {lang === 'bn' ? 'উদ্দীপক:' : 'Stimulus:'}
                </span>
              )}
              <span className="whitespace-pre-line">{q.text}</span>
            </div>
            <span className="font-mono-num font-semibold text-xs text-slate-700 shrink-0">
              [{formatNumberByLang(q.marks, lang)}]
            </span>
          </div>

          {q.formulaLatex && (
            <div className="ml-5 my-1.5 px-3 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-xs text-slate-800 inline-block">
              {q.formulaLatex}
            </div>
          )}

          {q.imageDataUrl && (
            <div className="ml-5 my-2">
              <img
                src={q.imageDataUrl}
                alt="Question visual"
                referrerPolicy="no-referrer"
                className="max-h-40 object-contain border border-slate-200 rounded"
              />
            </div>
          )}

          {q.diagramSvg && (
            <div
              className="ml-5 my-2 max-w-xs border border-slate-200 rounded p-2 bg-white"
              dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
            />
          )}

          {q.chartSpec && q.chartSpec.labels.length > 0 && (
            <div className="ml-5 my-2 p-2.5 border border-slate-200 rounded bg-slate-50 max-w-sm">
              <div className="text-xs font-semibold text-slate-700 mb-1.5">{q.chartSpec.title}</div>
              <div className="space-y-1">
                {q.chartSpec.labels.map((lbl, idx) => {
                  const val = q.chartSpec?.values[idx] || 0;
                  const max = Math.max(1, ...(q.chartSpec?.values || [1]));
                  return (
                    <div key={idx} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 truncate">{lbl}</span>
                      <div className="flex-1 bg-slate-200 h-2.5 rounded overflow-hidden">
                        <div
                          className="bg-[#0F294A] h-full"
                          style={{ width: `${Math.round((val / max) * 100)}%` }}
                        />
                      </div>
                      <span className="font-mono-num w-8 text-right">{val}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {q.tableData && q.tableData.length > 0 && (
            <div className="ml-5 my-2 overflow-x-auto">
              <table className="border-collapse border border-slate-400 text-xs">
                <tbody>
                  {q.tableData.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`border border-slate-400 px-2.5 py-1 ${
                            rIdx === 0 ? 'font-semibold bg-slate-100' : ''
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {q.options && q.options.length > 0 && (
            <div className="ml-5 mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px]">
              {q.options.map((opt, idx) => (
                <div key={idx}>
                  <span className="font-semibold mr-1">({optionLabels[idx] || idx + 1})</span>
                  <span>{opt}</span>
                </div>
              ))}
            </div>
          )}

          {q.subQuestions && q.subQuestions.length > 0 && (
            <div className="ml-5 mt-1.5 space-y-1 text-[12.5px]">
              {q.subQuestions.map((sq) => (
                <div key={sq.id} className="flex items-start justify-between gap-4">
                  <div>
                    <span className="font-semibold mr-1.5">{sq.label})</span>
                    <span>{sq.text}</span>
                  </div>
                  <span className="font-mono-num text-xs text-slate-600 shrink-0">
                    {formatNumberByLang(sq.marks, lang)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {includeAnswerKey &&
            (q.correctAnswer ||
              q.markingScheme ||
              q.subQuestions?.some((sq) => Boolean(sq.correctAnswer))) && (
            <div className="ml-5 mt-1.5 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-950 space-y-1">
              {q.subQuestions && q.subQuestions.some((sq) => sq.correctAnswer) ? (
                <div className="space-y-0.5">
                  <div className="font-bold">{lang === 'bn' ? 'উত্তর ও সমাধান:' : 'Answer Key:'}</div>
                  {q.subQuestions.map(
                    (sq) =>
                      sq.correctAnswer && (
                        <div key={sq.id} className="whitespace-pre-line pl-1">
                          <span className="font-bold">{sq.label})</span> {sq.correctAnswer}
                        </div>
                      )
                  )}
                </div>
              ) : (
                <div className="whitespace-pre-line">
                  <span className="font-bold">{lang === 'bn' ? 'উত্তর / মূল পয়েন্ট: ' : 'Answer: '}</span>
                  <span>{q.correctAnswer}</span>
                </div>
              )}
              {q.markingScheme && (
                <div className="text-[11px] text-emerald-800 pt-0.5 border-t border-emerald-200/70">
                  <span className="font-semibold">{lang === 'bn' ? 'মানবণ্টন: ' : 'Rubric: '}</span>
                  {q.markingScheme}
                </div>
              )}
            </div>
          )}
        </div>
      </React.Fragment>
    );
  };

  return (
    <div
      className="origin-top-left"
      style={{
        transform: scale !== 1 ? `scale(${scale})` : undefined,
        transformOrigin: 'top left',
      }}
    >
      <div
        className={`relative bg-white text-slate-900 border border-slate-300 shadow-sm font-bengali overflow-hidden ${
          design.orientation === 'landscape' ? 'a4-sheet-landscape' : 'a4-sheet-portrait'
        }`}
        style={{
          paddingTop: `${design.marginTopMm}mm`,
          paddingRight: `${design.marginRightMm}mm`,
          paddingBottom: `${design.marginBottomMm}mm`,
          paddingLeft: `${design.marginLeftMm}mm`,
        }}
      >
      {/* Watermark Layer */}
        {(wm.enabled || showMandatory) && (
          <div
            style={{
              ...getWatermarkPositionStyle(
                showMandatory ? 'center' : wm.position,
                showMandatory ? 0 : wm.rotation
              ),
              color: wm.color || '#0F294A',
              opacity: showMandatory ? 0.14 : wm.opacity ?? 0.1,
              fontSize: `${showMandatory ? 28 : wm.size || 34}px`,
              fontFamily: wm.font || 'Hind Siliguri, sans-serif',
            }}
            className="text-center font-extrabold tracking-wider whitespace-nowrap"
          >
            {(showMandatory || wm.logoUrl) && (
              <img
                src={showMandatory ? '/assets/aistudio/Logo_Site_ccfa0212.png' : wm.logoUrl}
                alt="Watermark"
                referrerPolicy="no-referrer"
                className="h-16 mx-auto mb-1.5 object-contain"
              />
            )}
            <div>{showMandatory ? 'যোগ বিয়োগ • JOGBIOG' : wm.text}</div>
            {showMandatory && (
              <div className="text-xs font-bold tracking-normal mt-0.5">
                ০১৭৭২ ০৫৫ ১৩১ • ০১৭১২ ৪৩৮ ১০৫
              </div>
            )}
          </div>
        )}

        {/* Header */}
        <div className={templateHeaderClass}>
          {design.institutionLogoUrl && (
            <img
              src={design.institutionLogoUrl}
              alt="Institution Logo"
              referrerPolicy="no-referrer"
              className="h-12 mx-auto mb-1.5 object-contain"
            />
          )}
          <div className="text-lg font-extrabold text-[#0F294A]">
            {design.institutionName || metadata.institutionName}
          </div>
          {(design.institutionAddress || design.contactMobile || design.teacherName) && (
            <div className="text-xs text-slate-600">
              {[
                design.institutionAddress,
                design.teacherName ? `${lang === 'bn' ? 'প্রস্তুতকারক' : 'Prepared by'}: ${design.teacherName}` : '',
                design.contactMobile,
              ]
                .filter(Boolean)
                .join(' • ')}
            </div>
          )}
          <div className="text-base font-bold mt-1">{metadata.title}</div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-700 mt-1.5">
            <span>
              {lang === 'bn' ? 'শ্রেণি:' : 'Class:'} <strong>{metadata.className}</strong>
            </span>
            <span>•</span>
            <span>
              {lang === 'bn' ? 'বিষয়:' : 'Subject:'} <strong>{metadata.subject}</strong>
              {metadata.subjectCode ? ` (${metadata.subjectCode})` : ''}
            </span>
            {activeSet && (
              <>
                <span>•</span>
                <span className="font-bold border border-slate-800 px-2 py-0.5 rounded">
                  {activeSet.name}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center justify-between text-xs font-semibold text-slate-800 mt-3 pt-2 border-t border-slate-300">
            <span>
              {lang === 'bn' ? 'সময়:' : 'Time:'}{' '}
              {formatDuration(metadata.durationHours, metadata.durationMinutes, lang)}
            </span>
            {metadata.examDate && (
              <span>
                {lang === 'bn' ? 'তারিখ:' : 'Date:'} {formatBanglaDate(metadata.examDate, lang)}
              </span>
            )}
            <span>
              {lang === 'bn' ? 'পূর্ণমান:' : 'Total Marks:'}{' '}
              {formatNumberByLang(metadata.totalMarks, lang)}
            </span>
          </div>
        </div>

        {/* Instructions */}
        {metadata.instructions && (
          <div className="text-xs italic text-slate-700 mb-4 bg-slate-50 px-3 py-1.5 border border-slate-200 rounded">
            <strong>{lang === 'bn' ? 'বিশেষ নির্দেশনা:' : 'Instructions:'}</strong>{' '}
            {metadata.instructions}
          </div>
        )}

        {/* Questions Body */}
        <div className="relative z-20">
          {questions.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400">
              {lang === 'bn'
                ? 'এই সেটে এখনো কোনো প্রশ্ন যুক্ত করা হয়নি।'
                : 'No questions added to this set yet.'}
            </div>
          ) : (
            questions.map((q) => renderQuestionBlock(q))
          )}
        </div>

        {/* Footer */}
        <div className="mt-10 pt-2 border-t border-slate-300 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {design.footerText}
            {showMandatory ? ' • Powered by JOGBIOG (০১৭৭২ ০৫৫ ১৩১ • ০১৭১২ ৪৩৮ ১০৫)' : ''}
          </span>
          {design.showPageNumbers && (
            <span className="font-mono-num">{lang === 'bn' ? 'পৃষ্ঠা ১' : 'Page 1'}</span>
          )}
        </div>
      </div>
    </div>
  );
};
