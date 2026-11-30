import { HelpCircle, MessageSquare, PhoneCall } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { STUDIO_CONFIG } from '../../config/studio.config';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../services/apiClient';
import { ComplaintTicket } from '../../shared/types';

export const HelpSupportPage: React.FC = () => {
  const { lang, user, navigate, notify } = useStudio();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [tickets, setTickets] = useState<ComplaintTicket[]>([]);

  useEffect(() => {
    if (!user) return;
    apiRequest<{ tickets: ComplaintTicket[] }>('/support/complaints/my')
      .then((res) => setTickets(res.tickets || []))
      .catch(() => undefined);
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('auth');
      return;
    }
    try {
      await apiRequest('/support/complaints', {
        method: 'POST',
        body: JSON.stringify({ subject, message }),
      });
      notify('success', 'আপনার সাপোর্ট টিকেট / অভিযোগ জমা হয়েছে।');
      setSubject('');
      setMessage('');
      const res = await apiRequest<{ tickets: ComplaintTicket[] }>('/support/complaints/my');
      setTickets(res.tickets || []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Submit failed');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500">
        <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
          তাৎক্ষণিক সহায়তা ও টিকেট সিস্টেম
        </span>
        <h1 className="text-2xl font-bold text-white">
          {lang === 'bn' ? 'সহায়তা ও সাপোর্ট কেন্দ্র' : 'Help & Support Center'}
        </h1>
        <p className="text-sm text-blue-100 mt-1">
          {lang === 'bn'
            ? 'প্রশ্নপত্র তৈরি, বিকাশ পেমেন্ট যাচাই, অনলাইন পরীক্ষা বা প্রযুক্তিগত সহায়তার জন্য।'
            : 'Guidance on AI paper creation, bKash verification, online exams, and support.'}
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-blue-950">
            <HelpCircle className="w-4 h-4 text-orange-600" />
            <span>সাধারণ জিজ্ঞাস্য (FAQ)</span>
          </div>
          <div className="space-y-3 text-xs text-slate-700">
            <div>
              <strong className="text-slate-900 block">
                ১. পার্সোনাল বিকাশ পেমেন্ট অনুমোদন হতে কত সময় লাগে?
              </strong>
              <span>
                টাকা পাঠিয়ে সঠিক TrxID জমা দেওয়ার পর অ্যাডমিন যাচাই করে সাধারণত অল্প সময়ের মধ্যেই অনুমোদন করে দেন।
              </span>
            </div>
            <div>
              <strong className="text-slate-900 block">
                ২. বাংলা ফন্ট কি Word (DOCX) ও PDF-এ ভেঙে যাবে?
              </strong>
              <span>
                না। প্ল্যাটফর্মে সম্পূর্ণ বাংলা ইউনিকোড (Hind Siliguri) এবং এডিটেবল DOCX ফরম্যাট ব্যবহার করা হয়েছে।
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-blue-100 flex flex-wrap items-center gap-2 text-xs text-blue-900 font-semibold">
            <PhoneCall className="w-4 h-4 text-orange-600 shrink-0" />
            <span>হটলাইন: ০১৭৭২ ০৫৫ ১৩১ • ফোন ও বিকাশ: ০১৭১২ ৪৩৮ ১০৫</span>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border-2 border-blue-200 rounded-xl p-6 space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-blue-950">
            <MessageSquare className="w-4 h-4 text-orange-600" />
            <span>অভিযোগ বা সহায়তা অনুরোধ পাঠান</span>
          </div>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="বিষয় (যেমন: পেমেন্ট যাচাই / কারিগরি সমস্যা)"
            className="w-full px-3 py-2 border border-blue-200 rounded-lg"
          />
          <textarea
            rows={4}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="বিস্তারিত লিখুন..."
            className="w-full px-3 py-2 border border-blue-200 rounded-lg"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-semibold cursor-pointer"
          >
            টিকেট জমা দিন
          </button>

          {tickets.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="font-bold text-slate-700">আপনার পূর্ববর্তী টিকেট:</div>
              {tickets.map((t) => (
                <div key={t.id} className="p-2.5 bg-slate-50 rounded border border-slate-200">
                  <div className="font-semibold">
                    {t.subject} ({t.status})
                  </div>
                  {t.adminReply && <div className="text-emerald-700 mt-0.5">উত্তর: {t.adminReply}</div>}
                </div>
              ))}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
