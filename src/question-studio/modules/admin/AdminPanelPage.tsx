import {
  Activity,
  Bell,
  Check,
  CreditCard,
  Database,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest, buildExportDownloadUrl } from '../../services/apiClient';
import { formatBanglaDate, formatBDT } from '../../shared/i18n';
import {
  AuditLogEntry,
  ComplaintTicket,
  PaymentRecord,
  PlatformSettings,
  QuestionBankItem,
  QuestionPaper,
  User,
} from '../../shared/types';

interface AdminOverview {
  metrics: {
    totalUsers: number;
    premiumUsers: number;
    totalInstitutions: number;
    totalPapers: number;
    publishedExams: number;
    totalAttempts: number;
    pendingPaymentsCount: number;
    approvedPaymentsCount: number;
    totalRevenueBdt: number;
    pendingQuestionBankCount: number;
    openComplaintsCount: number;
  };
  storage: { fileSizeBytes: number; collections: Record<string, number> };
  settings: PlatformSettings;
}

export const AdminPanelPage: React.FC = () => {
  const { lang, user, notify } = useStudio();
  const [tab, setTab] = useState<
    'overview' | 'payments' | 'users' | 'settings' | 'moderation' | 'logs'
  >('payments');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [pendingQuestions, setPendingQuestions] = useState<QuestionBankItem[]>([]);
  const [publishedPapers, setPublishedPapers] = useState<QuestionPaper[]>([]);
  const [complaints, setComplaints] = useState<ComplaintTicket[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  // Broadcast
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');

  const isAdmin = user && (user.role === 'super_admin' || user.role === 'admin');

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [ov, pay, usr, mod, lg] = await Promise.all([
        apiRequest<AdminOverview>('/admin/overview'),
        apiRequest<{ payments: PaymentRecord[] }>('/admin/payments'),
        apiRequest<{ users: User[] }>('/admin/users'),
        apiRequest<{
          pendingQuestions: QuestionBankItem[];
          publishedPapers: QuestionPaper[];
          complaints: ComplaintTicket[];
        }>('/admin/moderation'),
        apiRequest<{ logs: AuditLogEntry[] }>('/admin/logs'),
      ]);
      setOverview(ov);
      setSettings(ov.settings);
      setPayments(pay.payments || []);
      setUsers(usr.users || []);
      setPendingQuestions(mod.pendingQuestions || []);
      setPublishedPapers(mod.publishedPapers || []);
      setComplaints(mod.complaints || []);
      setLogs(lg.logs || []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Admin load failed');
    }
  }, [isAdmin, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <ShieldAlert className="w-8 h-8 text-red-600 mx-auto mb-2" />
          <h2 className="text-lg font-bold text-[#0F294A]">
            অ্যাডমিন অ্যাক্সেস প্রয়োজন (Super Admin / Admin Only)
          </h2>
        </div>
      </div>
    );
  }

  const handleReviewPayment = async (
    id: string,
    decision: 'approved' | 'rejected' | 'refunded'
  ) => {
    try {
      await apiRequest(`/admin/payments/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      notify('success', `পেমেন্ট ${decision} হিসেবে আপডেট হয়েছে।`);
      loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Review failed');
    }
  };

  const handleUpdateUser = async (
    uid: string,
    patch: Partial<{ role: User['role']; tier: User['tier']; status: User['status'] }>
  ) => {
    try {
      await apiRequest(`/admin/users/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify('success', 'ব্যবহারকারী তথ্য হালনাগাদ হয়েছে।');
      loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiRequest('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      notify('success', 'প্ল্যাটফর্ম সেটিংস ও বিকাশ কনফিগারেশন সংরক্ষিত হয়েছে।');
      loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ sentCount: number }>('/admin/announce', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle, message: annMessage }),
      });
      notify('success', `${res.sentCount} জন ব্যবহারকারীকে নোটিফিকেশন পাঠানো হয়েছে।`);
      setAnnTitle('');
      setAnnMessage('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Broadcast failed');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
            মাস্টার সুপার অ্যাডমিন স্টুডিও কন্ট্রোল
          </span>
          <h1 className="text-2xl font-bold text-white">
            সুপার অ্যাডমিন কন্ট্রোল প্যানেল
          </h1>
          <p className="text-sm text-blue-100 mt-1">
            বিকাশ পেমেন্ট ভেরিফিকেশন, ব্যবহারকারী ও প্রতিষ্ঠান নিয়ন্ত্রণ, মডারেশন এবং অডিট লগ।
          </p>
        </div>
        <a
          href={buildExportDownloadUrl('/integrations/export-db')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
        >
          <Database className="w-3.5 h-3.5" />
          <span>ডেটাবেজ ব্যাকআপ (JSON)</span>
        </a>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-blue-50 border border-blue-200 rounded-xl w-fit">
        {[
          { id: 'overview', label: 'অ্যানালিটিক্স', icon: <Activity className="w-3.5 h-3.5" /> },
          {
            id: 'payments',
            label: `বিকাশ যাচাই (${overview?.metrics.pendingPaymentsCount || 0})`,
            icon: <CreditCard className="w-3.5 h-3.5" />,
          },
          { id: 'users', label: 'ব্যবহারকারী', icon: <Users className="w-3.5 h-3.5" /> },
          { id: 'settings', label: 'বিকাশ ও সাইট সেটিংস', icon: <Settings className="w-3.5 h-3.5" /> },
          { id: 'moderation', label: 'মডারেশন ও অভিযোগ', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
          { id: 'logs', label: 'অডিট লগ', icon: <Bell className="w-3.5 h-3.5" /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              tab === t.id ? 'bg-blue-700 text-white shadow-xs' : 'text-blue-900 hover:bg-blue-100'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-5">
              <div className="text-xs font-bold text-blue-800">মোট ব্যবহারকারী / প্রিমিয়াম</div>
              <div className="text-2xl font-bold font-mono-num text-blue-950 mt-1">
                {overview.metrics.totalUsers} / {overview.metrics.premiumUsers}
              </div>
            </div>
            <div className="bg-orange-50 border-2 border-orange-200 rounded-xl p-5">
              <div className="text-xs font-bold text-orange-800">মোট অনুমোদিত আয়</div>
              <div className="text-2xl font-bold font-mono-num text-orange-700 mt-1">
                {formatBDT(overview.metrics.totalRevenueBdt, lang)}
              </div>
            </div>
            <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-5">
              <div className="text-xs font-bold text-blue-800">প্রশ্নপত্র / প্রকাশিত পরীক্ষা</div>
              <div className="text-2xl font-bold font-mono-num text-blue-950 mt-1">
                {overview.metrics.totalPapers} / {overview.metrics.publishedExams}
              </div>
            </div>
            <div className="bg-orange-50 border-2 border-orange-200 rounded-xl p-5">
              <div className="text-xs font-bold text-orange-800">ডেটাবেজ স্টোরেজ</div>
              <div className="text-2xl font-bold font-mono-num text-blue-950 mt-1">
                {(overview.storage.fileSizeBytes / 1024).toFixed(1)} KB
              </div>
            </div>
          </div>

          <form
            onSubmit={handleBroadcast}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs"
          >
            <div className="text-sm font-bold text-blue-950">সকল ব্যবহারকারীকে নোটিফিকেশন পাঠান</div>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="ঘোষণার শিরোনাম"
              className="w-full px-3 py-2 border border-blue-200 rounded-lg"
            />
            <textarea
              rows={2}
              required
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder="বিস্তারিত বার্তা..."
              className="w-full px-3 py-2 border border-blue-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
            >
              সবাইকে পাঠান
            </button>
          </form>
        </div>
      )}

      {/* Payments Verification Queue */}
      {tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {payments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              এখনো কোনো বিকাশ পেমেন্ট জমা হয়নি।
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4">ব্যবহারকারী</th>
                    <th className="py-3 px-4">উদ্দেশ্য</th>
                    <th className="py-3 px-4">প্রেরক নম্বর</th>
                    <th className="py-3 px-4">TrxID</th>
                    <th className="py-3 px-4 text-right">টাকা</th>
                    <th className="py-3 px-4">স্ট্যাটাস</th>
                    <th className="py-3 px-4">সিদ্ধান্ত</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.userName}</div>
                        <div className="text-slate-500 font-mono-num">{p.userMobile}</div>
                      </td>
                      <td className="py-3 px-4">{p.targetTitle}</td>
                      <td className="py-3 px-4 font-mono-num">{p.senderMobile}</td>
                      <td className="py-3 px-4 font-mono font-bold text-[#0F294A]">
                        {p.transactionId}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold">
                        ৳{p.amount}
                      </td>
                      <td className="py-3 px-4 font-bold uppercase">{p.status}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReviewPayment(p.id, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewPayment(p.id, 'rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 text-white font-semibold"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Users Management */}
      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4">নাম</th>
                <th className="py-3 px-4">মোবাইল</th>
                <th className="py-3 px-4">রোল</th>
                <th className="py-3 px-4">প্ল্যান</th>
                <th className="py-3 px-4">অবস্থা</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4 font-semibold">{u.fullName}</td>
                  <td className="py-3 px-4 font-mono-num">{u.mobile}</td>
                  <td className="py-3 px-4">
                    <select
                      value={u.role}
                      disabled={user.role !== 'super_admin'}
                      onChange={(e) =>
                        handleUpdateUser(u.id, { role: e.target.value as User['role'] })
                      }
                      className="px-2 py-1 border border-slate-300 rounded bg-white"
                    >
                      <option value="super_admin">super_admin</option>
                      <option value="admin">admin</option>
                      <option value="institution_owner">institution_owner</option>
                      <option value="teacher">teacher</option>
                      <option value="student">student</option>
                      <option value="general_user">general_user</option>
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={u.tier}
                      onChange={(e) =>
                        handleUpdateUser(u.id, { tier: e.target.value as User['tier'] })
                      }
                      className="px-2 py-1 border border-slate-300 rounded bg-white"
                    >
                      <option value="free">free</option>
                      <option value="premium">premium</option>
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateUser(u.id, {
                          status: u.status === 'active' ? 'suspended' : 'active',
                        })
                      }
                      className={`px-2.5 py-1 rounded font-semibold ${
                        u.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {u.status}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* bKash, Pricing, Watermark & AI Settings */}
      {tab === 'settings' && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 text-xs"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                পার্সোনাল বিকাশ নম্বর
              </label>
              <input
                type="text"
                value={settings.bkashPersonalNumber}
                onChange={(e) =>
                  setSettings({ ...settings, bkashPersonalNumber: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                অ্যাকাউন্ট হোল্ডার নাম
              </label>
              <input
                type="text"
                value={settings.bkashAccountHolderName}
                onChange={(e) =>
                  setSettings({ ...settings, bkashAccountHolderName: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                প্রিমিয়াম মাসিক মূল্য (৳ BDT)
              </label>
              <input
                type="number"
                value={settings.pricing.premiumMonthlyBdt}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    pricing: { ...settings.pricing, premiumMonthlyBdt: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                প্রিমিয়াম বাৎসরিক মূল্য (৳ BDT)
              </label>
              <input
                type="number"
                value={settings.pricing.premiumYearlyBdt}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    pricing: { ...settings.pricing, premiumYearlyBdt: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                ফ্রি অ্যাকাউন্ট মাসিক প্রশ্নপত্র লিমিট
              </label>
              <input
                type="number"
                value={settings.freePlanLimits.maxPapersPerMonth}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    freePlanLimits: {
                      ...settings.freePlanLimits,
                      maxPapersPerMonth: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                ফ্রি ওয়াটারমার্ক টেক্সট / ফোন
              </label>
              <input
                type="text"
                value={settings.freePlanLimits.mandatoryWatermarkPhone}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    freePlanLimits: {
                      ...settings.freePlanLimits,
                      mandatoryWatermarkPhone: e.target.value,
                    },
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">বিকাশ পেমেন্ট নির্দেশনা (বাংলা)</label>
            <textarea
              rows={2}
              value={settings.bkashInstructionsBn}
              onChange={(e) =>
                setSettings({ ...settings, bkashInstructionsBn: e.target.value })
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
          >
            সেটিংস সংরক্ষণ করুন
          </button>
        </form>
      )}

      {/* Moderation & Complaints */}
      {tab === 'moderation' && (
        <div className="grid lg:grid-cols-2 gap-6 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F294A]">
              পাবলিক প্রশ্ন ব্যাংক মডারেশন ({pendingQuestions.length})
            </h3>
            {pendingQuestions.length === 0 ? (
              <p className="text-slate-500">অপেক্ষমাণ কোনো প্রশ্ন নেই।</p>
            ) : (
              pendingQuestions.map((q) => (
                <div key={q.id} className="p-3 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold">{q.text}</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        apiRequest(`/admin/moderation/question/${q.id}`, {
                          method: 'POST',
                          body: JSON.stringify({ approve: true }),
                        }).then(loadAll)
                      }
                      className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold"
                    >
                      অনুমোদন
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        apiRequest(`/admin/moderation/question/${q.id}`, {
                          method: 'POST',
                          body: JSON.stringify({ approve: false }),
                        }).then(loadAll)
                      }
                      className="px-3 py-1 rounded bg-red-600 text-white font-semibold"
                    >
                      বাতিল
                    </button>
                  </div>
                </div>
              ))
            )}

            <h3 className="text-sm font-bold text-[#0F294A] pt-4 border-t border-slate-100">
              প্রকাশিত প্রশ্নপত্র মডারেশন ({publishedPapers.length})
            </h3>
            {publishedPapers.map((p) => (
              <div key={p.id} className="flex items-center justify-between p-2.5 border border-slate-200 rounded">
                <span className="font-semibold">{p.metadata.title}</span>
                <button
                  type="button"
                  onClick={() =>
                    apiRequest(`/admin/moderation/paper/${p.id}/unpublish`, {
                      method: 'POST',
                    }).then(loadAll)
                  }
                  className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-semibold"
                >
                  Unpublish
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F294A]">
              অভিযোগ ও সাপোর্ট টিকেট ({complaints.length})
            </h3>
            {complaints.length === 0 ? (
              <p className="text-slate-500">কোনো অভিযোগ জমা পড়েনি।</p>
            ) : (
              complaints.map((c) => (
                <div key={c.id} className="p-3 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="font-bold">{c.subject} — {c.userName}</div>
                  <p className="text-slate-600">{c.message}</p>
                  <div className="flex justify-between items-center pt-1">
                    <span className="font-semibold text-amber-700">{c.status}</span>
                    {c.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() =>
                          apiRequest(`/admin/complaints/${c.id}/resolve`, {
                            method: 'POST',
                            body: JSON.stringify({
                              status: 'resolved',
                              adminReply: 'সমস্যার সমাধান করা হয়েছে।',
                            }),
                          }).then(loadAll)
                        }
                        className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Activity Audit Logs */}
      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4">সময়</th>
                <th className="py-3 px-4">অ্যাক্টর</th>
                <th className="py-3 px-4">অ্যাকশন</th>
                <th className="py-3 px-4">বিবরণ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 text-slate-500 font-mono-num">
                    {formatBanglaDate(l.createdAt, lang)}
                  </td>
                  <td className="py-2.5 px-4 font-semibold">
                    {l.actorName} ({l.actorRole})
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#1D4ED8]">{l.action}</td>
                  <td className="py-2.5 px-4 text-slate-700">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
