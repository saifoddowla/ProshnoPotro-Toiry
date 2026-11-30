import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Code2,
  Eye,
  FileText,
  Globe,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { STUDIO_CONFIG } from '../../config/studio.config';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../services/apiClient';
import { formatBDT, formatDuration, formatNumberByLang } from '../../shared/i18n';
import { MarketplaceExamSummary } from '../../components/StudioNewItemsModal';

export const HomePage: React.FC = () => {
  const { lang, navigate, user } = useStudio();
  const [featuredExams, setFeaturedExams] = useState<MarketplaceExamSummary[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);

  useEffect(() => {
    apiRequest<{ examinations: MarketplaceExamSummary[] }>('/examinations/marketplace')
      .then((data) => setFeaturedExams((data.examinations || []).slice(0, 4)))
      .catch(() => setFeaturedExams([]))
      .finally(() => setLoadingExams(false));
  }, []);

  const openStudioPopup = (kind?: 'paper' | 'exam' | 'portal', id?: string) => {
    window.dispatchEvent(
      new CustomEvent('jogbiog:studio-open-popup', {
        detail: kind && id ? { kind, id } : undefined,
      })
    );
  };

  const highlightedEssentials = [
    {
      badge: lang === 'bn' ? 'সর্বোচ্চ প্রয়োজনীয়' : 'Most Essential',
      title: lang === 'bn' ? 'AI প্রশ্নপত্র তৈরি ও সেট (ক/খ/গ/ঘ)' : 'AI Question & Multi-Set Generator',
      desc:
        lang === 'bn'
          ? '৩য়–১০ম শ্রেণি, NCTB ও মাদ্রাসা সিলেবাস অনুযায়ী মুহূর্তেই পূর্ণাঙ্গ প্রশ্নপত্র ও উত্তরপত্র তৈরি করুন।'
          : 'Generate NCTB & Madrasah exam papers with instant multi-sets and answer keys.',
      cta: lang === 'bn' ? 'প্রশ্ন তৈরি শুরু করুন' : 'Open Generator',
      onClick: () => navigate('generator'),
      accent: 'blue',
      icon: <Sparkles className="w-5 h-5" />,
    },
    {
      badge: lang === 'bn' ? 'প্রিন্ট ও Word এক্সপোর্ট' : 'Print & DOCX',
      title: lang === 'bn' ? 'A4 ডকুমেন্ট এডিটর ও PDF/DOCX' : 'A4 Document Editor & Export',
      desc:
        lang === 'bn'
          ? 'ড্র্যাগ-অ্যান্ড-ড্রপ সাজানো, প্রতিষ্ঠানের লোগো, জ্যামিতি/সূত্র, টেবিল ও বাংলা ইউনিকোড A4 ডাউনলোড।'
          : 'Drag-and-drop block editing, logos, formulas, tables & clean A4 PDF/DOCX export.',
      cta: lang === 'bn' ? 'A4 এডিটর খুলুন' : 'Open Editor',
      onClick: () => navigate('editor'),
      accent: 'orange',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      badge: lang === 'bn' ? 'লাইভ পপআপ প্রিভিউ' : 'Live Popup Center',
      title: lang === 'bn' ? 'নতুন প্রশ্ন, অনলাইন ও অফলাইন পরীক্ষা' : 'New Questions & Exam Popups',
      desc:
        lang === 'bn'
          ? 'স্টুডিও ও মূল পোর্টালের নতুন প্রকাশিত প্রশ্নপত্র, ফ্রি/পেইড পরীক্ষা এবং প্রিন্টযোগ্য প্রশ্ন এক পপআপে দেখুন।'
          : 'Inspect newly added Studio & Portal papers, online/offline exams in an interactive popup.',
      cta: lang === 'bn' ? 'পপআপ প্রিভিউ খুলুন' : 'Open Popup',
      onClick: () => openStudioPopup(),
      accent: 'orange',
      icon: <Eye className="w-5 h-5" />,
    },
    {
      badge: lang === 'bn' ? 'অনলাইন + অফলাইন' : 'Online + Offline',
      title: lang === 'bn' ? 'স্মার্ট পরীক্ষা ও অটো-ফলাফল' : 'Online Exams & Merit Sheets',
      desc:
        lang === 'bn'
          ? 'কাউন্টডাউন টাইমার, অটো-সাবমিট, অটো MCQ মূল্যায়ন, লিখিত খাতা দেখা ও তাৎক্ষণিক মেধাতালিকা।'
          : 'Countdown timer, auto-submit, instant MCQ grading, and downloadable merit list.',
      cta: lang === 'bn' ? 'অনলাইন পরীক্ষায় যান' : 'Go to Online Exams',
      onClick: () => navigate('online-exams'),
      accent: 'blue',
      icon: <Globe className="w-5 h-5" />,
    },
  ];

  const features = [
    {
      icon: <Sparkles className="w-5 h-5 text-blue-700" />,
      title: lang === 'bn' ? 'AI প্রশ্নপত্র জেনারেটর' : 'AI Question Paper Generator',
      desc:
        lang === 'bn'
          ? 'NCTB, মাদ্রাসা ও ইংরেজি মাধ্যম সিলেবাস ও পৃষ্ঠা নম্বর অনুযায়ী বহুনির্বাচনি, সৃজনশীল ও গাণিতিক প্রশ্ন ও একাধিক সেট তৈরি।'
          : 'Generate MCQ, Creative (CQ), and Math papers with equivalent multi-sets grounded in page ranges and chapters.',
      action: () => navigate('generator'),
    },
    {
      icon: <FileText className="w-5 h-5 text-orange-600" />,
      title: lang === 'bn' ? 'A4 ডকুমেন্ট এডিটর ও DOCX/PDF' : 'A4 Document Editor & Export',
      desc:
        lang === 'bn'
          ? 'ড্র্যাগ-অ্যান্ড-ড্রপ প্রশ্ন সাজানো, টেবিল, সূত্র, ডায়াগ্রাম, কাস্টম ওয়াটারমার্ক এবং বাংলা ইউনিকোড Word ও Print-ready PDF।'
          : 'Reorder blocks, add formulas, tables, watermarks, and export editable DOCX or print-ready A4 PDFs.',
      action: () => navigate('editor'),
    },
    {
      icon: <Globe className="w-5 h-5 text-blue-700" />,
      title: lang === 'bn' ? 'অনলাইন ও অফলাইন পরীক্ষা' : 'Online & Offline Examinations',
      desc:
        lang === 'bn'
          ? 'কাউন্টডাউন টাইমার, অটো-সেভ, অটো-সাবমিট, অটোমেটিক MCQ মূল্যায়ন এবং শিক্ষকের ম্যানুয়াল লিখিত খাতা মূল্যায়ন।'
          : 'Timed online exams with auto-save, auto-submit, objective auto-grading, and teacher subjective evaluation.',
      action: () => navigate('online-exams'),
    },
    {
      icon: <ShieldCheck className="w-5 h-5 text-orange-600" />,
      title: lang === 'bn' ? 'প্রতিষ্ঠান ও পেমেন্ট নিয়ন্ত্রণ' : 'Institution & bKash Verification',
      desc:
        lang === 'bn'
          ? 'স্কুল, কলেজ, মাদ্রাসা ও কোচিং সেন্টারের আলাদা ওয়ার্কস্পেস এবং পার্সোনাল বিকাশ ম্যানুয়াল ভেরিফিকেশন সিস্টেম।'
          : 'Isolated institutional workspaces with teacher roles, custom grading rules, and Personal bKash manual verification.',
      action: () => navigate('institutions'),
    },
  ];

  return (
    <div className="space-y-12 pb-16">
      {/* Solid Blue & Orange Hero Section */}
      <section className="bg-blue-900 text-white border-b-4 border-orange-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-14 grid lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-lg bg-orange-600 text-white text-xs font-black tracking-wide mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {lang === 'bn'
                  ? 'বাংলাদেশ শিক্ষাক্রম উপযোগী পূর্ণাঙ্গ অ্যাসেসমেন্ট স্টুডিও'
                  : 'Bangladesh Curriculum Assessment & Examination Studio'}
              </span>
            </div>
            <p className="text-base sm:text-lg lg:text-xl font-black text-orange-300 tracking-wide mb-2">
              {lang === 'bn'
                ? 'শিক্ষক- শিক্ষার্থী- অভিভাবকগণ'
                : 'Teachers • Students • Guardians'}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-white leading-[1.2] text-balance">
              {lang === 'bn' ? STUDIO_CONFIG.taglineBn : STUDIO_CONFIG.taglineEn}
            </h1>
            <p className="mt-4 text-base text-blue-100 max-w-2xl leading-relaxed">
              {lang === 'bn'
                ? 'শিক্ষক, প্রাইভেট টিউটর, কোচিং সেন্টার, স্কুল, কলেজ ও মাদ্রাসার জন্য AI প্রশ্নপত্র প্রণয়ন, সেট তৈরি (সেট ক/খ/গ/ঘ), এডিটেবল Word ও PDF ডাউনলোড এবং টাইমড অনলাইন পরীক্ষা গ্রহণের সমন্বিত স্টুডিও।'
                : 'Built for individual teachers, tutors, coaching centres, schools, colleges, and madrasahs — featuring AI question synthesis, equivalent exam sets, editable Word/PDF exports, and timed online exams.'}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('generator')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-black shadow-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{lang === 'bn' ? 'নতুন প্রশ্নপত্র তৈরি করুন' : 'Create Question Paper'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openStudioPopup()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-600 border-2 border-orange-400 text-white text-sm font-black transition-colors whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-4 h-4 text-orange-300" />
                <span>{lang === 'bn' ? 'নতুন প্রশ্ন ও পরীক্ষা (পপআপ)' : 'New Questions Popup'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('published-papers')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-blue-50 text-blue-900 text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{lang === 'bn' ? 'প্রকাশিত পরীক্ষাসমূহ দেখুন' : 'Browse Examinations'}</span>
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() => navigate('auth')}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-blue-800 hover:bg-orange-600 text-white border border-blue-500 text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{lang === 'bn' ? 'ফ্রি নিবন্ধন করুন' : 'Register Free'}</span>
                </button>
              )}
            </div>

            <div className="mt-7 pt-5 border-t border-blue-700 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-blue-100 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-orange-400" />
                NCTB ও মাদ্রাসা শিক্ষাক্রম
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-orange-400" />
                সেট ক / খ / গ / ঘ সমতুল্যতা
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-orange-400" />
                বাংলা ইউনিকোড DOCX ও A4 PDF
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-orange-400" />
                পার্সোনাল বিকাশ ম্যানুয়াল ভেরিফিকেশন
              </span>
            </div>
          </div>

          {/* Right Structural Preview Card */}
          <div className="lg:col-span-5 bg-white text-slate-900 border-2 border-orange-500 rounded-2xl p-6 flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-blue-100">
                <span className="text-xs font-black text-blue-900">
                  {lang === 'bn' ? 'এক নজরে ওয়ার্কফ্লো' : 'End-to-End Studio Workflow'}
                </span>
                <span className="px-2.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[11px] font-bold">
                  {lang === 'bn' ? 'দ্রুত ও নির্ভুল' : 'Fast & Accurate'}
                </span>
              </div>
              <ol className="mt-4 space-y-3.5 text-sm">
                <li className="flex items-start gap-3">
                  <span className="font-mono-num text-xs font-black w-6 h-6 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
                    ০১
                  </span>
                  <div>
                    <div className="font-bold text-blue-950">
                      {lang === 'bn' ? 'সিলেবাস, পৃষ্ঠা রেঞ্জ ও নম্বর বণ্টন' : 'Syllabus, Page Ranges & Marks'}
                    </div>
                    <div className="text-xs text-slate-600">
                      {lang === 'bn'
                        ? 'ঘণ্টা-মিনিট আলাদা ইনপুট ও স্বয়ংক্রিয় পূর্ণমান যাচাই।'
                        : 'Separate hours/minutes with automatic total marks check.'}
                    </div>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-num text-xs font-black w-6 h-6 rounded-lg bg-orange-600 text-white flex items-center justify-center shrink-0">
                    ০২
                  </span>
                  <div>
                    <div className="font-bold text-blue-950">
                      {lang === 'bn' ? 'AI জেনারেশন ও ভ্যালিডেশন রিপোর্ট' : 'AI Synthesis & Validation'}
                    </div>
                    <div className="text-xs text-slate-600">
                      {lang === 'bn'
                        ? 'প্রতিটি প্রশ্ন অনুমোদন, সম্পাদনা বা পুনরায় তৈরির সুবিধা।'
                        : 'Approve, edit, or regenerate individual questions.'}
                    </div>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-num text-xs font-black w-6 h-6 rounded-lg bg-blue-900 text-white flex items-center justify-center shrink-0">
                    ০৩
                  </span>
                  <div>
                    <div className="font-bold text-blue-950">
                      {lang === 'bn' ? 'A4 প্রিন্ট/DOCX ও অনলাইন পরীক্ষা' : 'Export & Live Examination'}
                    </div>
                    <div className="text-xs text-slate-600">
                      {lang === 'bn'
                        ? 'ফ্রি ওয়াটারমার্ক বা প্রিমিয়াম প্রতিষ্ঠানের লোগো সহ প্রকাশ।'
                        : 'Publish online/offline with merit list and CSV/PDF reports.'}
                    </div>
                  </div>
                </li>
              </ol>
            </div>

            <div className="mt-6 pt-4 border-t border-blue-100 flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-blue-800">
                {lang === 'bn' ? 'নতুন প্রশ্ন ও পরীক্ষা সরাসরি দেখুন' : 'Inspect new items live'}
              </div>
              <button
                type="button"
                onClick={() => openStudioPopup()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'পপআপ খুলুন' : 'Open Popup'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Highlighted Crucial & Necessary Studio Sections */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="bg-blue-50 border-2 border-blue-700 rounded-3xl p-5 sm:p-7 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-orange-600 text-white text-xs font-black mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'বিশেষ গুরুত্বপূর্ণ ও প্রয়োজনীয় অংশ' : 'Highlighted Essentials'}</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-blue-950">
                {lang === 'bn'
                  ? 'স্টুডিওর সবচেয়ে দরকারি ও দ্রুত ব্যবহারযোগ্য সেকশনসমূহ'
                  : 'Most Important & Frequently Used Studio Tools'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => openStudioPopup()}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-orange-300" />
              <span>{lang === 'bn' ? 'সর্বশেষ প্রশ্ন ও পরীক্ষা পপআপ' : 'Open Latest Popup'}</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {highlightedEssentials.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={item.onClick}
                className={`text-left bg-white rounded-2xl p-5 border-2 transition-all flex flex-col justify-between shadow-xs hover:shadow-md cursor-pointer ${
                  item.accent === 'orange'
                    ? 'border-orange-500 hover:bg-orange-50/40'
                    : 'border-blue-600 hover:bg-blue-50/50'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black text-white ${
                        item.accent === 'orange' ? 'bg-orange-600' : 'bg-blue-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        item.accent === 'orange'
                          ? 'bg-orange-100 text-orange-700'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {item.icon}
                    </div>
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-blue-950 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>

                <div
                  className={`mt-4 pt-3 border-t flex items-center justify-between text-xs font-black ${
                    item.accent === 'orange'
                      ? 'border-orange-100 text-orange-700'
                      : 'border-blue-100 text-blue-700'
                  }`}
                >
                  <span>{item.cta}</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Core Capabilities Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between mb-6">
          <div>
            <h2 className="text-2xl font-black text-blue-950">
              {lang === 'bn' ? 'প্ল্যাটফর্মের প্রধান মডিউলসমূহ' : 'Core Platform Capabilities'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {lang === 'bn'
                ? 'প্রশ্ন প্রণয়ন থেকে শুরু করে ফলাফল প্রকাশ পর্যন্ত প্রতিটি ধাপ।'
                : 'Every stage from paper authoring to result publication.'}
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((f, idx) => (
            <button
              key={idx}
              type="button"
              onClick={f.action}
              className="text-left bg-white border-2 border-blue-200 rounded-2xl p-5 hover:border-orange-500 transition-colors flex flex-col justify-between cursor-pointer"
            >
              <div>
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center mb-4">
                  {f.icon}
                </div>
                <h3 className="text-base font-black text-blue-950">{f.title}</h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{f.desc}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-blue-100 inline-flex items-center gap-1 text-xs font-bold text-orange-600">
                <span>{lang === 'bn' ? 'প্রবেশ করুন' : 'Open Module'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Live Marketplace Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-black text-blue-950">
              {lang === 'bn' ? 'সাম্প্রতিক প্রকাশিত পরীক্ষাসমূহ' : 'Recent Published Examinations'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {lang === 'bn'
                ? 'ফ্রি ও পেইড অনলাইন পরীক্ষা এবং প্রিন্টযোগ্য অফলাইন প্রশ্নপত্র (পপআপে বা সরাসরি খুলুন)।'
                : 'Browse free and paid online tests and printable offline papers.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openStudioPopup()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-black whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'পপআপে দেখুন' : 'View in Popup'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('offline-exams')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border-2 border-blue-300 text-xs font-bold text-blue-900 hover:bg-blue-50 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-orange-600" />
              <span>{lang === 'bn' ? 'অফলাইন লাইব্রেরি' : 'Offline Library'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('published-papers')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-bold hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              <span>{lang === 'bn' ? 'সব পরীক্ষা দেখুন' : 'View All'}</span>
            </button>
          </div>
        </div>

        {loadingExams ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-44 rounded-2xl bg-white border border-blue-200 animate-pulse p-5" />
            ))}
          </div>
        ) : featuredExams.length === 0 ? (
          <div className="bg-white border-2 border-blue-200 rounded-2xl p-8 text-center">
            <p className="text-sm text-slate-600">
              {lang === 'bn' ? 'এখনো কোনো প্রকাশিত পরীক্ষা নেই।' : 'No published examinations yet.'}
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {featuredExams.map((exam) => (
              <div
                key={exam.id}
                className="bg-white border-2 border-blue-200 hover:border-orange-500 rounded-2xl p-5 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="text-xs font-bold text-blue-700 flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200">
                      {exam.className}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-700">
                      {exam.subject}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-blue-950 mt-2 line-clamp-2">
                    {exam.title}
                  </h3>
                  <div className="text-xs text-slate-600 mt-1">{exam.institutionName}</div>
                  <div className="mt-3 pt-3 border-t border-blue-100 flex items-center justify-between text-xs text-slate-600 font-mono-num">
                    <span>
                      {lang === 'bn' ? 'নম্বর:' : 'Marks:'}{' '}
                      {formatNumberByLang(exam.totalMarks, lang)}
                    </span>
                    <span>{formatDuration(exam.durationHours, exam.durationMinutes, lang)}</span>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-black ${
                      exam.publishConfig.accessType === 'free'
                        ? 'text-orange-600'
                        : 'text-blue-700'
                    }`}
                  >
                    {formatBDT(exam.publishConfig.feeAmount, lang)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openStudioPopup('exam', exam.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold cursor-pointer"
                      title="পপআপে দেখুন"
                    >
                      পপআপ
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('online-exams', exam.id)}
                      className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      {lang === 'bn' ? 'অংশগ্রহণ করুন' : 'Open Exam'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Free vs Premium Summary */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="bg-blue-900 text-white border-2 border-orange-500 rounded-3xl p-6 sm:p-8 grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7">
            <h2 className="text-xl font-black text-white">
              {lang === 'bn'
                ? 'ফ্রি ও প্রিমিয়াম অ্যাকাউন্ট — পার্সোনাল বিকাশ পেমেন্ট সমর্থিত'
                : 'Free & Premium Accounts with Personal bKash Verification'}
            </h2>
            <p className="text-sm text-blue-100 mt-2">
              {lang === 'bn'
                ? 'ফ্রি অ্যাকাউন্টে নির্ধারিত কোটার মধ্যে প্রশ্নপত্র তৈরি ও JOGBIOG লোগো মার্কসহ DOCX/PDF ডাউনলোড করা যায়। প্রিমিয়াম অ্যাকাউন্টে ওয়াটারমার্কমুক্ত এক্সপোর্ট, নিজস্ব প্রতিষ্ঠানের লোগো এবং আনলিমিটেড সেট সুবিধা পাবেন।'
                : 'Free accounts export within monthly quotas. Premium removes platform watermarks and unlocks institutional logos, custom headers, and unlimited sets.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-blue-100 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-orange-400" />
                {lang === 'bn' ? 'নিরাপদ TrxID যাচাইকরণ' : 'Verified bKash TrxID workflow'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-orange-400" />
                {lang === 'bn' ? 'প্রশ্ন ব্যাংক ও সিলেবাস লাইব্রেরি' : 'Question Bank & Syllabus Library'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Award className="w-4 h-4 text-orange-400" />
                {lang === 'bn' ? 'মেধাতালিকা ও গ্রেডশিট এক্সপোর্ট' : 'Merit List & Excel/PDF Export'}
              </span>
            </div>
          </div>
          <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate('pricing')}
              className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-black hover:bg-orange-700 whitespace-nowrap cursor-pointer"
            >
              {lang === 'bn' ? 'প্যাকেজ ও পেমেন্ট দেখুন' : 'View Pricing & bKash'}
            </button>
            <button
              type="button"
              onClick={() => navigate('support')}
              className="px-5 py-2.5 rounded-xl bg-blue-800 border border-blue-500 text-white text-sm font-bold hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              {lang === 'bn' ? 'সহায়তা ও গাইড' : 'Help & Support'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
