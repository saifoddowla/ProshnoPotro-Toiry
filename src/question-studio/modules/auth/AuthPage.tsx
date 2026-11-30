import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import React, { useEffect } from 'react';
import { useStudio } from '../../context/StudioContext';
import { isFreeAccessPromoActive } from '../../../utils/freeAccessPromo';

export const AuthPage: React.FC = () => {
  const { lang, user, navigate, requestHostLogin } = useStudio();

  useEffect(() => {
    if (!user) {
      requestHostLogin();
    }
  }, [user, requestHostLogin]);

  if (user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center">
        <div className="bg-white border-2 border-blue-200 rounded-2xl p-8 space-y-4 shadow-xs">
          <ShieldCheck className="w-10 h-10 text-blue-700 mx-auto" />
          <h2 className="text-xl font-bold text-blue-950">
            {lang === 'bn'
              ? `স্বাগতম, ${user.fullName}!`
              : `Signed in as ${user.fullName}`}
          </h2>
          <p className="text-sm text-slate-600">
            {lang === 'bn'
              ? 'আপনার যোগ বিয়োগ ইউনিফায়েড অ্যাকাউন্টের সাথে প্রশ্নপত্র স্টুডিও সক্রিয়ভাবে যুক্ত রয়েছে।'
              : 'Your unified JOGBIOG account is active across both the main portal and Question Studio.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('generator')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold cursor-pointer"
            >
              <span>{lang === 'bn' ? 'প্রশ্নপত্র তৈরি করুন' : 'Create Paper'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="px-5 py-2.5 rounded-xl border-2 border-blue-200 text-blue-900 hover:bg-blue-50 text-sm font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'স্টুডিও ড্যাশবোর্ড' : 'Studio Dashboard'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-12">
      <div className="bg-white border-2 border-blue-200 rounded-2xl p-8 shadow-sm text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-orange-50 border-2 border-orange-300 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7 text-orange-600" />
        </div>
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
            ইউনিফায়েড অ্যাক্সেস • যোগ বিয়োগ
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-blue-950">
            {isFreeAccessPromoActive()
              ? '১৫ ডিসেম্বর পর্যন্ত সম্পূর্ণ ফ্রি! মোবাইল নম্বরে প্রবেশ করুন'
              : lang === 'bn'
                ? 'লগইন করুন'
                : 'Sign In'}
          </h1>
          {isFreeAccessPromoActive() && (
            <p className="text-xs sm:text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 font-medium">
              শুধু আপনার ১১ সংখ্যার মোবাইল নম্বর দিয়ে লগইন বা রেজিস্ট্রেশন করেই প্রশ্নপত্র স্টুডিওর সব প্রিমিয়াম সুবিধা ফ্রিতে ব্যবহার করুন।
            </p>
          )}
        </div>

        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() =>
              requestHostLogin(
                isFreeAccessPromoActive()
                  ? '১৫ ডিসেম্বর পর্যন্ত ফ্রি! শুধু মোবাইল নম্বর দিয়ে লগইন বা রেজিস্ট্রেশন করুন।'
                  : 'লগইন করুন'
              )
            }
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            <span>
              {isFreeAccessPromoActive()
                ? 'মোবাইল নম্বর দিয়ে ফ্রি প্রবেশ'
                : lang === 'bn'
                  ? 'লগইন করুন'
                  : 'Sign In'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="px-5 py-3 rounded-xl border-2 border-blue-200 text-blue-900 hover:bg-blue-50 text-sm font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'স্টুডিও হোমে ফিরুন' : 'Back to Studio Home'}
          </button>
        </div>
      </div>
    </div>
  );
};
