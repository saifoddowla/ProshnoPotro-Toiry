import {
  Bell,
  Copy,
  Download,
  Edit3,
  FileText,
  Globe,
  Phone,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, buildExportDownloadUrl } from '../../services/apiClient';
import { formatBanglaDate, formatBDT, formatNumberByLang, ROLE_LABELS } from '../../shared/i18n';
import { PaymentRecord, QuestionPaper } from '../../shared/types';
import { normalizeSubjectAlias, smartExamService } from '../../../services/smartExamService';
import {
  mapQsClassToMainSiteGrade,
  mapQsExamTypeToMainSiteCategory,
} from '../../../services/questionStudioBridge';
import { isFreeAccessPromoActive } from '../../../utils/freeAccessPromo';

interface UsageInfo {
  tier: 'free' | 'premium';
  papersCount: number;
  papersCreatedThisMonth: number;
  storageUsedBytes: number;
  limits: { maxPapersPerMonth: number; maxStorageMb: number; maxSetsPerPaper: number };
}

export const DashboardPage: React.FC = () => {
  const { lang, user, navigate, notifications, refreshNotifications, notify, requestHostLogin } = useStudio();
  const [papers, setPapers] = useState<QuestionPaper[]>([]);
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [pRes, uRes, payRes] = await Promise.all([
        apiRequest<{ papers: QuestionPaper[] }>('/papers'),
        apiRequest<UsageInfo>('/users/usage'),
        apiRequest<{ payments: PaymentRecord[] }>('/payments/my'),
      ]);
      setPapers(pRes.papers || []);
      setUsage(uRes);
      setPayments(payRes.payments || []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [user, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-8">
          <h2 className="text-xl font-bold text-blue-950">
            {lang === 'bn' ? 'লগইন করুন' : 'Sign In'}
          </h2>
          <button
            type="button"
            onClick={() => requestHostLogin('লগইন করুন')}
            className="mt-5 px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'লগইন করুন' : 'Sign In'}
          </button>
        </div>
      </div>
    );
  }

  const handleDuplicate = async (paperId: string) => {
    try {
      await apiRequest(`/papers/${paperId}/duplicate`, { method: 'POST' });
      notify('success', lang === 'bn' ? 'প্রশ্নপত্র ডুপ্লিকেট করা হয়েছে।' : 'Paper duplicated.');
      loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Error duplicating');
    }
  };

  const handleDelete = async (paperId: string) => {
    try {
      await apiRequest(`/papers/${paperId}`, { method: 'DELETE' });
      smartExamService.removeFromQuestionStudio(paperId);
      notify('success', lang === 'bn' ? 'প্রশ্নপত্র মুছে ফেলা হয়েছে।' : 'Paper deleted.');
      loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Error deleting');
    }
  };

  const handleQuickPublishToMainSite = async (paper: QuestionPaper) => {
    const mappedClass =
      mapQsClassToMainSiteGrade(paper.publishConfig?.mainSiteSync?.classGrade) ||
      mapQsClassToMainSiteGrade(paper.metadata.className);
    if (!mappedClass) {
      notify('info', 'মূল সাইটের ৩য়–১০ম শ্রেণিতে প্রকাশ করতে এডিটর থেকে শ্রেণি নির্বাচন করুন।');
      navigate('editor', paper.id);
      return;
    }
    const normSubject = normalizeSubjectAlias(
      paper.publishConfig?.mainSiteSync?.subject || paper.metadata.subject,
      mappedClass
    );
    try {
      const res = await apiRequest<{ paper: QuestionPaper }>(`/papers/${paper.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'published',
          publishConfig: {
            ...paper.publishConfig,
            target: paper.publishConfig?.target || 'both',
            visibility: 'public',
            allowedSetIds:
              paper.publishConfig?.allowedSetIds?.length > 0
                ? paper.publishConfig.allowedSetIds
                : paper.sets.map((s) => s.id),
            mainSiteSync: {
              enabled: true,
              classGrade: mappedClass,
              subject: normSubject,
              examCategory: mapQsExamTypeToMainSiteCategory(paper.metadata.examType),
              isDemo: paper.publishConfig?.mainSiteSync?.isDemo,
              syncedAt: new Date().toISOString(),
            },
          },
        }),
      });
      smartExamService.upsertFromQuestionStudio(res.paper, {
        targetClassGrade: mappedClass,
        targetSubject: normSubject,
        mainSiteStatus: 'Published',
        examCategory: mapQsExamTypeToMainSiteCategory(res.paper.metadata.examType),
      });
      notify('success', `মূল সাইটের ${mappedClass} (${normSubject}) পাতায় পাবলিশ হয়েছে!`);
      loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Publish failed');
    }
  };

  const handleRequestOtp = async () => {
    try {
      const res = await apiRequest<{ message?: string }>('/auth/otp/request', { method: 'POST' });
      notify('success', res.message || 'OTP sent');
    } catch (err) {
      notify('info', err instanceof Error ? err.message : 'SMS provider not configured');
    }
  };

  const handleMarkAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    refreshNotifications();
  };

  const handleAccountDeletion = async () => {
    try {
      const res = await apiRequest<{ message: string }>('/auth/account/delete-request', {
        method: 'POST',
      });
      notify('info', res.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Request failed');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header Row */}
      <div className="bg-blue-950 border-2 border-orange-500 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4 text-white">
        <div>
          <div className="text-xs text-blue-200 flex items-center gap-2">
            <span>{ROLE_LABELS[user.role][lang]}</span>
            <span aria-hidden="true">•</span>
            <span className="font-mono-num">{user.mobile}</span>
            <span aria-hidden="true">•</span>
            <span className={user.tier === 'premium' ? 'text-orange-400 font-bold' : 'text-blue-100 font-semibold'}>
              {user.tier === 'premium'
                ? lang === 'bn'
                  ? 'প্রিমিয়াম অ্যাকাউন্ট'
                  : 'Premium Account'
                : lang === 'bn'
                  ? 'ফ্রি অ্যাকাউন্ট'
                  : 'Free Account'}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">{user.fullName}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!user.mobileVerified && (
            <button
              type="button"
              onClick={handleRequestOtp}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-orange-400 bg-orange-50 text-orange-900 text-xs font-semibold hover:bg-orange-100 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'মোবাইল OTP যাচাই' : 'Verify Mobile OTP'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('generator')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'bn' ? 'নতুন প্রশ্নপত্র তৈরি' : 'New Question Paper'}</span>
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-5">
          <div className="text-xs font-bold text-blue-800">
            {lang === 'bn' ? 'মোট প্রশ্নপত্র' : 'Saved Question Papers'}
          </div>
          <div className="text-2xl font-bold text-blue-950 font-mono-num mt-1">
            {formatNumberByLang(papers.length, lang)}
          </div>
        </div>
        <div className="bg-orange-50 border-2 border-orange-200 rounded-xl p-5">
          <div className="text-xs font-bold text-orange-800">
            {lang === 'bn' ? 'মাসিক জেনারেশন কোটা' : 'Monthly AI Quota'}
          </div>
          <div className="text-2xl font-bold text-blue-950 font-mono-num mt-1">
            {usage
              ? usage.tier === 'premium'
                ? `${formatNumberByLang(usage.papersCreatedThisMonth, lang)} / ∞`
                : `${formatNumberByLang(usage.papersCreatedThisMonth, lang)} / ${formatNumberByLang(
                    usage.limits.maxPapersPerMonth,
                    lang
                  )}`
              : '—'}
          </div>
        </div>
        <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-5">
          <div className="text-xs font-bold text-blue-800">
            {lang === 'bn' ? 'ব্যবহৃত স্টোরেজ' : 'Storage Used'}
          </div>
          <div className="text-2xl font-bold text-blue-950 font-mono-num mt-1">
            {usage ? `${(usage.storageUsedBytes / 1024).toFixed(1)} KB` : '—'}
          </div>
        </div>
        <div className="bg-orange-50 border-2 border-orange-200 rounded-xl p-5">
          <div className="text-xs font-bold text-orange-800">
            {lang === 'bn' ? 'সাবস্ক্রিপশন অবস্থা' : 'Subscription Tier'}
          </div>
          <div className="text-lg font-bold text-blue-950 mt-1 flex items-center justify-between gap-2">
            <span>
              {isFreeAccessPromoActive()
                ? 'ফ্রি প্রো (১৫ ডিসেম্বর পর্যন্ত)'
                : user.tier === 'premium'
                  ? 'Premium'
                  : 'Free'}
            </span>
            {!isFreeAccessPromoActive() && user.tier === 'free' && (
              <button
                type="button"
                onClick={() => navigate('pricing')}
                className="text-xs text-orange-600 underline font-bold cursor-pointer"
              >
                {lang === 'bn' ? 'আপগ্রেড' : 'Upgrade'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Saved Papers Table */}
        <div className="lg:col-span-8 bg-white border-2 border-blue-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-200 bg-blue-50 flex items-center justify-between">
            <h2 className="text-base font-bold text-blue-950">
              {lang === 'bn' ? 'আমার প্রশ্নপত্র লাইব্রেরি' : 'My Question Paper Library'}
            </h2>
            <button
              type="button"
              onClick={() => navigate('generator')}
              className="text-xs font-bold text-orange-600 hover:underline cursor-pointer"
            >
              + {lang === 'bn' ? 'তৈরি করুন' : 'Create'}
            </button>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500">লোড হচ্ছে...</div>
          ) : papers.length === 0 ? (
            <div className="p-10 text-center">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">
                {lang === 'bn'
                  ? 'এখনো কোনো প্রশ্নপত্র তৈরি করা হয়নি।'
                  : 'You have not created any question papers yet.'}
              </p>
              <button
                type="button"
                onClick={() => navigate('generator')}
                className="mt-4 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'প্রথম প্রশ্নপত্র তৈরি করুন' : 'Create First Paper'}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {papers.map((p) => (
                <div
                  key={p.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>{p.metadata.className}</span>
                      <span>•</span>
                      <span>{p.metadata.subject}</span>
                      <span>•</span>
                      <span className="font-mono-num">
                        {formatNumberByLang(p.metadata.totalMarks, lang)}{' '}
                        {lang === 'bn' ? 'নম্বর' : 'Marks'}
                      </span>
                      <span>•</span>
                      <span className="font-semibold text-slate-700">{p.status}</span>
                      {p.publishConfig?.mainSiteSync?.enabled && p.status === 'published' && (
                        <>
                          <span>•</span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px]">
                            মূল সাইট: {p.publishConfig.mainSiteSync.classGrade} ({p.publishConfig.mainSiteSync.subject})
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{p.metadata.title}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleQuickPublishToMainSite(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-orange-300 bg-orange-50 text-xs font-bold text-orange-800 hover:bg-orange-100 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>
                        {p.publishConfig?.mainSiteSync?.enabled && p.status === 'published'
                          ? 'পুনরায় সিঙ্ক'
                          : 'মূল সাইটে পাবলিশ'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('editor', p.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'এডিটর' : 'Edit'}</span>
                    </button>
                    <a
                      href={buildExportDownloadUrl(`/export/${p.id}/docx?setId=all`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>DOCX</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(p.id)}
                      title="Duplicate"
                      className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('results')}
                      title="Results"
                      className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p.id)}
                      title="Delete"
                      className="p-1.5 rounded border border-slate-200 bg-white text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notifications & Payments Column */}
        <div className="lg:col-span-4 space-y-6">
          {/* Notifications */}
          <div className="bg-white border border-blue-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-blue-200 bg-blue-50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-blue-950">
                <Bell className="w-4 h-4 text-orange-600" />
                <span>{lang === 'bn' ? 'নোটিফিকেশন' : 'Notifications'}</span>
              </div>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-xs text-blue-700 hover:underline font-semibold cursor-pointer"
                >
                  {lang === 'bn' ? 'সব পঠিত চিহ্নিত' : 'Mark all read'}
                </button>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 text-center">
                  {lang === 'bn' ? 'কোনো নতুন নোটিফিকেশন নেই।' : 'No notifications.'}
                </div>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div key={n.id} className={`p-4 text-xs ${n.read ? 'bg-white' : 'bg-blue-50/40'}`}>
                    <div className="font-bold text-slate-900">{n.title}</div>
                    <div className="text-slate-600 mt-0.5">{n.message}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {formatBanglaDate(n.createdAt, lang)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Payment History */}
          <div className="bg-white border border-blue-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-blue-200 bg-orange-50 flex items-center justify-between">
              <span className="text-sm font-bold text-blue-950">
                {lang === 'bn' ? 'বিকাশ পেমেন্ট ইতিহাস' : 'bKash Payments'}
              </span>
              <button
                type="button"
                onClick={() => navigate('pricing')}
                className="text-xs font-bold text-orange-600 hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'নতুন পেমেন্ট' : 'New Payment'}
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 text-center">
                  {lang === 'bn' ? 'কোনো পেমেন্ট জমা দেওয়া হয়নি।' : 'No payments submitted yet.'}
                </div>
              ) : (
                payments.map((pay) => (
                  <div key={pay.id} className="p-4 text-xs flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{pay.targetTitle}</div>
                      <div className="text-slate-500 font-mono-num">
                        TrxID: {pay.transactionId} • {formatBDT(pay.amount, lang)}
                      </div>
                    </div>
                    <span
                      className={`font-bold uppercase text-[11px] ${
                        pay.status === 'approved'
                          ? 'text-emerald-700'
                          : pay.status === 'rejected'
                            ? 'text-red-600'
                            : 'text-amber-700'
                      }`}
                    >
                      {pay.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Privacy / Deletion Workflow */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {lang === 'bn' ? 'ডেটা গোপনীয়তা ও অ্যাকাউন্ট অপশন' : 'Data Privacy & Account'}
            </div>
            <button
              type="button"
              onClick={handleAccountDeletion}
              className="text-xs font-semibold text-red-600 hover:underline whitespace-nowrap"
            >
              {lang === 'bn' ? 'অ্যাকাউন্ট মুছে ফেলার অনুরোধ' : 'Request Account Deletion'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
