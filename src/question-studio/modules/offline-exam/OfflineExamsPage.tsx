import { Download, Eye, Printer } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { A4PaperRenderer } from '../../components/A4PaperRenderer';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, buildExportDownloadUrl } from '../../services/apiClient';
import { formatBDT, formatDuration, formatNumberByLang } from '../../shared/i18n';
import { QuestionPaper } from '../../shared/types';

interface OfflineSummary {
  id: string;
  title: string;
  institutionName: string;
  ownerName: string;
  className: string;
  subject: string;
  totalMarks: number;
  durationHours: number;
  durationMinutes: number;
  sets: Array<{ id: string; name: string; label: string }>;
  publishConfig: {
    accessType: 'free' | 'paid';
    feeAmount: number;
    showAnswerKey: boolean;
  };
  downloadsCount: number;
}

export const OfflineExamsPage: React.FC = () => {
  const { lang, user, notify, requestHostLogin } = useStudio();
  const [papers, setPapers] = useState<OfflineSummary[]>([]);
  const [previewPaper, setPreviewPaper] = useState<QuestionPaper | null>(null);
  const [previewSetId, setPreviewSetId] = useState<string>('set_a');
  const [includeAnswerKey, setIncludeAnswerKey] = useState(false);

  const requireAuthForDownload = (e?: React.MouseEvent): boolean => {
    if (user) return true;
    e?.preventDefault();
    const msg = 'লগইন করুন';
    notify('info', msg);
    requestHostLogin(msg);
    return false;
  };

  useEffect(() => {
    apiRequest<{ papers: OfflineSummary[] }>('/offline-exam/library')
      .then((res) => setPapers(res.papers || []))
      .catch(() => setPapers([]));
  }, []);

  const openPrintPreview = async (paperId: string) => {
    try {
      const res = await apiRequest<{ paper: QuestionPaper }>(`/papers/${paperId}`);
      setPreviewPaper(res.paper);
      setPreviewSetId(res.paper.sets[0]?.id || 'set_a');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Preview unavailable');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="no-print bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500">
        <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
          প্রিন্ট-রেডি A4 PDF ও Word DOCX লাইব্রেরি
        </span>
        <h1 className="text-2xl font-bold text-white">
          {lang === 'bn' ? 'অফলাইন পরীক্ষা লাইব্রেরি (প্রিন্ট ও DOCX)' : 'Offline Examination Library'}
        </h1>
        <p className="text-sm text-blue-100 mt-1">
          {lang === 'bn'
            ? 'সকল সেট বা পৃথক সেট, উত্তরপত্র ও মার্কিং স্কিমসহ প্রিন্ট-রেডি A4 PDF এবং এডিটেবল Word ফাইল ডাউনলোড করুন।'
            : 'Download printable A4 PDF and editable DOCX files for all sets, individual sets, answer keys, and marking schemes.'}
        </p>
      </div>

      <div className="no-print grid md:grid-cols-2 gap-5">
        {papers.map((p) => (
          <div key={p.id} className="bg-white border-2 border-blue-200 hover:border-orange-400 rounded-xl p-5 space-y-4 transition-colors">
            <div>
              <div className="text-xs text-blue-800 font-semibold flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200">{p.className}</span>
                <span>•</span>
                <span>{p.subject}</span>
                <span>•</span>
                <span className="font-mono-num text-orange-600 font-bold">{formatBDT(p.publishConfig.feeAmount, lang)}</span>
              </div>
              <h3 className="text-base font-bold text-blue-950 mt-1">{p.title}</h3>
              <div className="text-xs text-slate-600 mt-1">
                {p.institutionName} • পূর্ণমান: {formatNumberByLang(p.totalMarks, lang)} •{' '}
                {formatDuration(p.durationHours, p.durationMinutes, lang)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-blue-100">
              <button
                type="button"
                onClick={() => openPrintPreview(p.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'A4 প্রিভিউ ও PDF' : 'A4 Preview & PDF'}</span>
              </button>

              <a
                href={buildExportDownloadUrl(`/export/${p.id}/docx?setId=all`)}
                onClick={(e) => {
                  requireAuthForDownload(e);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-300 bg-orange-50 text-xs font-semibold text-orange-800 hover:bg-orange-100"
              >
                <Download className="w-3.5 h-3.5" />
                <span>সব সেট DOCX</span>
              </a>

              {p.sets.map((s) => (
                <a
                  key={s.id}
                  href={buildExportDownloadUrl(`/export/${p.id}/docx?setId=${s.id}`)}
                  onClick={(e) => {
                    requireAuthForDownload(e);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 text-xs text-blue-800 hover:bg-blue-50"
                >
                  <span>{s.name} DOCX</span>
                </a>
              ))}

              {p.publishConfig.showAnswerKey && (
                <a
                  href={buildExportDownloadUrl(
                    `/export/${p.id}/docx?setId=all&includeAnswerKey=true`
                  )}
                  onClick={(e) => {
                    requireAuthForDownload(e);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-xs font-semibold text-white"
                >
                  <span>উত্তরপত্রসহ DOCX</span>
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      {previewPaper && (
        <div className="bg-white border-2 border-blue-300 rounded-xl p-6 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-blue-200">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-blue-950">{previewPaper.metadata.title}</span>
              <div className="flex gap-1 bg-blue-50 border border-blue-200 p-1 rounded-lg">
                {previewPaper.sets.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setPreviewSetId(s.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded cursor-pointer ${
                      previewSetId === s.id ? 'bg-blue-700 text-white' : 'text-blue-900'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              {previewPaper.publishConfig.showAnswerKey && (
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-950">
                  <input
                    type="checkbox"
                    checked={includeAnswerKey}
                    onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                  />
                  <span>উত্তরপত্রসহ প্রিন্ট</span>
                </label>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!requireAuthForDownload()) return;
                  window.print();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>PDF প্রিন্ট / সেভ করুন</span>
              </button>
            </div>
          </div>

          <div className="print-only-area flex justify-center overflow-x-auto bg-blue-50 p-4 rounded-lg">
            <A4PaperRenderer
              paper={previewPaper}
              setId={previewSetId}
              includeAnswerKey={includeAnswerKey}
            />
          </div>
        </div>
      )}
    </div>
  );
};
