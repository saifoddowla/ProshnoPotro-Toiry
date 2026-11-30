import { CheckCircle2, CreditCard, Smartphone } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../services/apiClient';
import { formatBDT, formatNumberByLang } from '../../shared/i18n';
import { isFreeAccessPromoActive } from '../../../utils/freeAccessPromo';

interface PlansData {
  free: {
    limits: {
      maxPapersPerMonth: number;
      maxStorageMb: number;
      maxSetsPerPaper: number;
    };
  };
  premiumMonthly: { priceBdt: number };
  premiumYearly: { priceBdt: number };
}

interface BkashConfig {
  bkashPersonalNumber: string;
  bkashAccountHolderName: string;
  bkashInstructionsBn: string;
  bkashInstructionsEn: string;
}

const toBanglaDigits = (value: string) =>
  value.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

export const PricingAndPaymentPage: React.FC = () => {
  const { lang, user, navigate, notify } = useStudio();
  const [plans, setPlans] = useState<PlansData | null>(null);
  const [bkash, setBkash] = useState<BkashConfig | null>(null);
  const [purpose, setPurpose] = useState<'subscription_monthly' | 'subscription_yearly'>(
    'subscription_monthly'
  );
  const [senderMobile, setSenderMobile] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [amount, setAmount] = useState<number>(299);
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<PlansData>('/subscriptions/plans')
      .then((res) => {
        setPlans(res);
        setAmount(res.premiumMonthly.priceBdt);
      })
      .catch(() => undefined);
    apiRequest<BkashConfig>('/payments/config')
      .then(setBkash)
      .catch(() => undefined);
  }, []);

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('auth');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/payments/submit', {
        method: 'POST',
        body: JSON.stringify({
          purpose,
          targetId: purpose,
          senderMobile,
          transactionId,
          amount,
          paymentDate,
        }),
      });
      notify(
        'success',
        'বিকাশ পেমেন্ট তথ্য জমা হয়েছে (Pending)। অ্যাডমিন যাচাইয়ের পর আপনার প্রিমিয়াম অ্যাকাউন্ট সক্রিয় হবে।'
      );
      setTransactionId('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500">
        <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
          {isFreeAccessPromoActive()
            ? '১৫ ডিসেম্বর, ২০২৬ পর্যন্ত সকল প্রিমিয়াম সুবিধা সম্পূর্ণ ফ্রি!'
            : 'প্রাতিষ্ঠানিক ও প্রিমিয়াম প্যাকেজ'}
        </span>
        <h1 className="text-2xl font-bold text-white">
          {isFreeAccessPromoActive()
            ? '১৫ ডিসেম্বর পর্যন্ত সম্পূর্ণ ফ্রি অ্যাক্সেস চালু রয়েছে!'
            : lang === 'bn'
              ? 'সাবস্ক্রিপশন প্যাকেজ ও পার্সোনাল বিকাশ পেমেন্ট'
              : 'Subscription Plans & Personal bKash Payment'}
        </h1>
        <p className="text-sm text-blue-100 mt-1">
          {isFreeAccessPromoActive()
            ? '১৫ ডিসেম্বর, ২০২৬ পর্যন্ত কোনো পেমেন্ট ছাড়াই আনলিমিটেড প্রশ্নপত্র, সেট (ক–চ) ও কাস্টম ওয়াটারমার্ক সুবিধা সবার জন্য উন্মুক্ত করা হয়েছে।'
            : lang === 'bn'
              ? 'ফ্রি অ্যাকাউন্ট দিয়ে শুরু করুন অথবা প্রিমিয়াম অ্যাকাউন্টে আপগ্রেড করে ওয়াটারমার্কমুক্ত নিজস্ব ব্র্যান্ডিং ব্যবহার করুন।'
              : 'Start free or upgrade to Premium for watermark-free exports and custom institutional branding.'}
        </p>
      </div>

      {/* Plans Grid */}
      <div className="grid md:grid-cols-3 gap-5">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold text-blue-700">শিক্ষক ও সাধারণ ব্যবহারকারী</div>
            <h2 className="text-xl font-bold text-blue-950 mt-1">ফ্রি অ্যাকাউন্ট (Free)</h2>
            <div className="text-3xl font-extrabold font-mono-num text-blue-950 mt-3">৳০</div>
            <ul className="mt-5 space-y-2 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  মাসে সর্বোচ্চ{' '}
                  {formatNumberByLang(plans?.free.limits.maxPapersPerMonth || 10, lang)}টি প্রশ্নপত্র
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  সর্বোচ্চ {formatNumberByLang(plans?.free.limits.maxSetsPerPaper || 2, lang)}টি সেট
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>এডিটেবল DOCX ও A4 PDF ডাউনলোড</span>
              </li>
              <li className="text-slate-500 pt-1">
                * ফ্রি এক্সপোর্টে JOGBIOG (০১৭৭২ ০৫৫ ১৩১, ০১৭১২ ৪৩৮ ১০৫) ওয়াটারমার্ক যুক্ত থাকবে।
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => navigate(user ? 'generator' : 'auth')}
            className="mt-6 w-full py-2.5 rounded-lg border-2 border-blue-600 text-xs font-bold text-blue-800 hover:bg-blue-50 cursor-pointer"
          >
            ফ্রি শুরু করুন
          </button>
        </div>

        <div className="bg-blue-50 border-2 border-orange-500 rounded-xl p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="text-xs font-bold text-orange-600">প্রতিষ্ঠান ও নিয়মিত শিক্ষক (জনপ্রিয়)</div>
            <h2 className="text-xl font-bold text-blue-950 mt-1">প্রিমিয়াম মাসিক</h2>
            <div className="text-3xl font-extrabold font-mono-num text-orange-600 mt-3">
              {formatBDT(plans?.premiumMonthly.priceBdt || 299, lang)}
              <span className="text-xs font-normal text-slate-600"> / মাস</span>
            </div>
            <ul className="mt-5 space-y-2 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                <span>JOGBIOG ওয়াটারমার্ক সম্পূর্ণ অপসারণ</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                <span>প্রতিষ্ঠানের নিজস্ব লোগো, নাম ও কাস্টম ওয়াটারমার্ক</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                <span>একাধিক সেট (সেট ক/খ/গ/ঘ/ঙ/চ) ও আনলিমিটেড টেমপ্লেট</span>
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => {
              setPurpose('subscription_monthly');
              setAmount(plans?.premiumMonthly.priceBdt || 299);
            }}
            className="mt-6 w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
          >
            মাসিক প্ল্যান নির্বাচন করুন
          </button>
        </div>

        <div className="bg-white border-2 border-blue-600 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="text-xs font-bold text-blue-700">সর্বোচ্চ সাশ্রয়</div>
            <h2 className="text-xl font-bold text-blue-950 mt-1">প্রিমিয়াম বাৎসরিক</h2>
            <div className="text-3xl font-extrabold font-mono-num text-blue-800 mt-3">
              {formatBDT(plans?.premiumYearly.priceBdt || 2499, lang)}
              <span className="text-xs font-normal text-slate-500"> / বছর</span>
            </div>
            <ul className="mt-5 space-y-2 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>প্রিমিয়াম মাসিকের সকল সুবিধা ১ বছর</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>অ্যাডভান্সড প্রশ্ন ব্যাংক ও প্রাতিষ্ঠানিক এক্সেস</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>অগ্রাধিকারমূলক সাপোর্ট</span>
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => {
              setPurpose('subscription_yearly');
              setAmount(plans?.premiumYearly.priceBdt || 2499);
            }}
            className="mt-6 w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
          >
            বাৎসরিক প্ল্যান নির্বাচন করুন
          </button>
        </div>
      </div>

      {/* Personal bKash Manual Payment Form */}
      <section className="bg-white border-2 border-blue-200 rounded-xl p-6 grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3 border-b lg:border-b-0 lg:border-r border-blue-100 pb-5 lg:pb-0 lg:pr-6">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-orange-600">
            <Smartphone className="w-4 h-4" />
            <span>পার্সোনাল বিকাশ (Personal bKash) নির্দেশনা</span>
          </div>
          <div className="p-4 rounded-lg bg-orange-50 border-2 border-orange-300">
            <div className="text-xs text-blue-900 font-semibold">ফোন ও বিকাশ পার্সোনাল নম্বর:</div>
            <div className="text-2xl font-extrabold font-mono-num text-blue-950 mt-0.5">
              {toBanglaDigits(bkash?.bkashPersonalNumber || '০১৭১২ ৪৩৮ ১০৫')}
            </div>
            <div className="text-xs font-bold text-blue-800 mt-1">
              হটলাইন ফোন: <span className="font-mono-num">০১৭৭২ ০৫৫ ১৩১</span>
            </div>
            <div className="text-xs text-orange-800 font-bold mt-1">
              {bkash?.bkashAccountHolderName || 'JOGBIOG QUESTION STUDIO'}
            </div>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {lang === 'bn'
              ? toBanglaDigits(bkash?.bkashInstructionsBn || '')
              : bkash?.bkashInstructionsEn}
          </p>
        </div>

        <form onSubmit={handleSubmitPayment} className="lg:col-span-7 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-blue-950">
            <CreditCard className="w-4 h-4 text-orange-600" />
            <span>বিকাশ পেমেন্ট তথ্য জমা দিন</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">প্যাকেজ</label>
              <select
                value={purpose}
                onChange={(e) => {
                  const val = e.target.value as 'subscription_monthly' | 'subscription_yearly';
                  setPurpose(val);
                  if (plans) {
                    setAmount(
                      val === 'subscription_yearly'
                        ? plans.premiumYearly.priceBdt
                        : plans.premiumMonthly.priceBdt
                    );
                  }
                }}
                className="w-full px-3 py-2 border border-blue-200 rounded-lg bg-white"
              >
                <option value="subscription_monthly">প্রিমিয়াম মাসিক</option>
                <option value="subscription_yearly">প্রিমিয়াম বাৎসরিক</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">টাকার পরিমাণ (৳ BDT)</label>
              <input
                type="number"
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3 py-2 border border-blue-200 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">প্রেরকের বিকাশ নম্বর *</label>
              <input
                type="tel"
                required
                value={senderMobile}
                onChange={(e) => setSenderMobile(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 border border-blue-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ট্রানজেকশন আইডি (TrxID) *</label>
              <input
                type="text"
                required
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                placeholder="যেমন: BGH7X92KL1"
                className="w-full px-3 py-2 border border-blue-200 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">পেমেন্ট তারিখ (ঐচ্ছিক)</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 border border-blue-200 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
          >
            {submitting ? 'জমা হচ্ছে...' : 'যাচাইয়ের জন্য জমা দিন (Pending)'}
          </button>
        </form>
      </section>
    </div>
  );
};
