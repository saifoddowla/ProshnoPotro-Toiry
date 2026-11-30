export const FREE_PROMO_DEADLINE_ISO = '2026-12-15T23:59:59+06:00';

export const FREE_PROMO_SHORT_BADGE = '১৫ ডিসেম্বর পর্যন্ত সম্পূর্ণ ফ্রি';
export const FREE_PROMO_TITLE = '১৫ ডিসেম্বর, ২০২৬ পর্যন্ত পুরো সাইট সবার জন্য সম্পূর্ণ ফ্রি!';
export const FREE_PROMO_SUBTITLE =
  'শুধুমাত্র আপনার মোবাইল নম্বর দিয়ে লগইন বা রেজিস্ট্রেশন করেই প্রশ্নপত্র স্টুডিও, অনলাইন পরীক্ষা, টিউটর কানেক্ট ও সব ফিচার বিনামূল্যে ব্যবহার করুন।';

export function isFreeAccessPromoActive(nowMs = Date.now()): boolean {
  const deadlineMs = Date.parse(FREE_PROMO_DEADLINE_ISO);
  if (Number.isNaN(deadlineMs)) return false;
  return nowMs <= deadlineMs;
}

const BN_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toAsciiDigits(raw: string): string {
  return String(raw || '').replace(/[০-৯]/g, (ch) => BN_DIGIT_MAP[ch] ?? ch);
}

export function normalizeBdMobileInput(raw: string): string {
  const ascii = toAsciiDigits(raw).replace(/[\s\-()]/g, '');
  if (ascii.startsWith('+88')) return ascii.slice(3);
  if (ascii.startsWith('880')) return ascii.slice(2);
  if (ascii.startsWith('88') && ascii.length === 13) return ascii.slice(2);
  return ascii;
}

export function isValidBdMobile(raw: string): boolean {
  const norm = normalizeBdMobileInput(raw);
  return /^01[3-9]\d{8}$/.test(norm);
}
