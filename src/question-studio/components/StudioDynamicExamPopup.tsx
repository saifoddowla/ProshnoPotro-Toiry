import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Move,
  FileText,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { QuestionPaper as StudioPaper } from '../shared/types';
import { formatDuration, formatNumberByLang } from '../shared/i18n';
import { useOptionalStudio } from '../context/StudioContext';
import { smartExamService } from '../../services/smartExamService';
import { db } from '../../services/db';
import { Student } from '../../types';
import { getPersonAvatarDataUri, resolvePersonAvatarUrl } from '../../utils/mediaAssets';
import { MarketplaceExamSummary, StudioPopupFocusItem } from './StudioNewItemsModal';

const POPUP_POS_KEY = 'JOG_BIYOG_UNIFIED_DYNAMIC_POPUP_POS';
const INITIAL_SHOW_DELAY_MS = 1000;
const STAY_VISIBLE_MS = 9000;
const POPUP_GAP_MS = 15000;

interface DynamicPopupEntry {
  id: string;
  kind: 'paper' | 'exam' | 'portal' | 'member';
  badge: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  avatarUrl?: string;
  avatarName?: string;
  avatarIndex?: number;
}

interface StudioDynamicExamPopupProps {
  onOpenPopupModal: (focusItem?: StudioPopupFocusItem) => void;
}

export const StudioDynamicExamPopup: React.FC<StudioDynamicExamPopupProps> = ({
  onOpenPopupModal,
}) => {
  const studio = useOptionalStudio();
  const lang = studio?.lang ?? 'bn';
  const user = studio?.user ?? null;

  const [studioPapers, setStudioPapers] = useState<StudioPaper[]>([]);
  const [marketExams, setMarketExams] = useState<MarketplaceExamSummary[]>([]);
  const [recentMembers, setRecentMembers] = useState<Student[]>([]);
  const [entries, setEntries] = useState<DynamicPopupEntry[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [phase, setPhase] = useState<'initial' | 'visible' | 'gap'>('initial');
  const [isDragging, setIsDragging] = useState(false);

  const [dragPosition, setDragPosition] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = localStorage.getItem(POPUP_POS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    try {
      sessionStorage.removeItem('JOG_BIYOG_POPUP_DISMISSED');
    } catch {
      // ignore
    }
    const loadMembers = () => {
      try {
        setRecentMembers(db.getRecentRegistrations(10));
      } catch {
        setRecentMembers([]);
      }
    };
    loadMembers();
    const unsub = db.subscribe(loadMembers);
    return () => unsub();
  }, []);

  useEffect(() => {
    apiRequest<{ examinations: MarketplaceExamSummary[] }>('/examinations/marketplace')
      .then((res) => setMarketExams(res.examinations || []))
      .catch(() => setMarketExams([]));
  }, []);

  useEffect(() => {
    if (!user) {
      setStudioPapers([]);
      return;
    }
    apiRequest<{ papers: StudioPaper[] }>('/papers')
      .then((res) => setStudioPapers(res.papers || []))
      .catch(() => setStudioPapers([]));
  }, [user]);

  useEffect(() => {
    const questionAndExamList: DynamicPopupEntry[] = [];
    const memberList: DynamicPopupEntry[] = [];

    for (const p of studioPapers.slice(0, 6)) {
      questionAndExamList.push({
        id: p.id,
        kind: 'paper',
        badge: 'নতুন প্রশ্নপত্র',
        title: p.metadata.title,
        subtitle: `${p.metadata.className} • ${p.metadata.subject} • ${formatNumberByLang(p.metadata.totalMarks, lang)} নম্বর`,
        actionLabel: 'প্রশ্ন ও পরীক্ষা দেখুন',
      });
    }

    for (const ex of marketExams.slice(0, 8)) {
      const isFree = ex.publishConfig?.accessType === 'free';
      questionAndExamList.push({
        id: ex.id,
        kind: 'exam',
        badge: isFree ? 'ফ্রি অনলাইন পরীক্ষা' : `অনলাইন পরীক্ষা (৳${ex.publishConfig?.feeAmount || 0})`,
        title: ex.title,
        subtitle: `${ex.className} • ${ex.subject} • ${formatDuration(ex.durationHours, ex.durationMinutes, lang)} • ${formatNumberByLang(ex.totalMarks, lang)} নম্বর`,
        actionLabel: 'অনলাইন পরীক্ষা ও প্রশ্ন দেখুন',
      });
    }

    try {
      const portalPapers = smartExamService.getQuestionPapers({ status: 'Published' });
      for (const qp of portalPapers.slice(0, 16)) {
        questionAndExamList.push({
          id: qp.id,
          kind: 'portal',
          badge:
            qp.examType === 'Online'
              ? 'অনলাইন পরীক্ষা'
              : qp.isExactCustomUpload
                ? 'অফলাইন মডেল টেস্ট'
                : 'নতুন মডেল প্রশ্ন',
          title: qp.title,
          subtitle: `${qp.classGrade} • ${qp.subject} • পূর্ণমান ${qp.totalMarks}`,
          actionLabel: 'প্রশ্ন ও মেম্বার পপআপ খুলুন',
        });
      }
    } catch {
      // ignore
    }

    recentMembers.forEach((student, idx) => {
      const displayAddress =
        student.address && !student.address.includes('ঢাকা')
          ? student.address
          : 'জলেশ্বরীতলা, বগুড়া';
      memberList.push({
        id: student.id,
        kind: 'member',
        badge: 'নতুন মেম্বার • নিবন্ধন',
        title: student.bnName || student.name,
        subtitle: `${student.classGrade}${student.batch ? ` • ${student.batch}` : ''} • ${displayAddress}`,
        actionLabel: 'মেম্বার ও প্রশ্ন পপআপ দেখুন',
        avatarUrl: student.photoUrl,
        avatarName: student.bnName || student.name,
        avatarIndex: idx,
      });
    });

    // Interleave questions/exams and recent members so both appear seamlessly in the single popup
    const combined: DynamicPopupEntry[] = [];
    const maxLen = Math.max(questionAndExamList.length, memberList.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < questionAndExamList.length) combined.push(questionAndExamList[i]);
      if (i < memberList.length) combined.push(memberList[i]);
    }

    if (combined.length === 0) {
      combined.push({
        id: 'default-studio-highlight',
        kind: 'paper',
        badge: 'প্রশ্নপত্র ও মেম্বার',
        title: 'নতুন প্রশ্নপত্র, অনলাইন পরীক্ষা ও মেম্বার আপডেট',
        subtitle: '৩য়–১০ম শ্রেণি • A4 PDF / DOCX / অটো-মূল্যায়ন',
        actionLabel: 'বিস্তারিত পপআপ খুলুন',
      });
    }

    setEntries(combined);
    setActiveIndex(0);
  }, [studioPapers, marketExams, recentMembers, lang]);

  const isVisible = phase === 'visible';
  const effectivePaused = isPaused || isHovered || isDragging || isDismissed;

  // Periodic show/hide cycle: shows shortly after every reload, stays visible for 9s (pauses on hover/drag/pause), waits 15s and pops up again
  useEffect(() => {
    if (isDismissed || entries.length === 0) return;

    if (phase === 'initial') {
      const t = window.setTimeout(() => setPhase('visible'), INITIAL_SHOW_DELAY_MS);
      return () => window.clearTimeout(t);
    }

    if (phase === 'visible') {
      if (isPaused || isHovered || isDragging) return;
      const t = window.setTimeout(() => setPhase('gap'), STAY_VISIBLE_MS);
      return () => window.clearTimeout(t);
    }

    const t = window.setTimeout(() => {
      setActiveIndex((prev) => (entries.length > 0 ? (prev + 1) % entries.length : 0));
      setPhase('visible');
    }, POPUP_GAP_MS);
    return () => window.clearTimeout(t);
  }, [phase, isDismissed, isPaused, isHovered, isDragging, entries.length]);

  // Rotate items smoothly while visible
  useEffect(() => {
    if (!isVisible || effectivePaused || entries.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % entries.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isVisible, effectivePaused, entries.length]);

  const clampPosition = useCallback((x: number, y: number) => {
    if (typeof window === 'undefined') return { x, y };
    const el = containerRef.current;
    const w = el?.offsetWidth || 320;
    const h = el?.offsetHeight || 145;
    return {
      x: Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, x))),
      y: Math.round(Math.max(8, Math.min(window.innerHeight - h - 8, y))),
    };
  }, []);

  useEffect(() => {
    if (!dragPosition) return;
    const onResize = () => {
      setDragPosition((prev) => (prev ? clampPosition(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [dragPosition, clampPosition]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-no-drag="true"]')) return;

    const rect = containerRef.current?.getBoundingClientRect();
    const origX = dragPosition ? dragPosition.x : rect ? rect.left : 16;
    const origY = dragPosition ? dragPosition.y : rect ? rect.top : window.innerHeight - 180;

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
      moved: false,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    setDragPosition(clampPosition(drag.origX + dx, drag.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const didMove = drag.moved;
    dragRef.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (didMove) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 150);
    }
  };

  useEffect(() => {
    if (!dragPosition) return;
    try {
      localStorage.setItem(POPUP_POS_KEY, JSON.stringify(dragPosition));
    } catch {
      // ignore
    }
  }, [dragPosition]);

  if (isDismissed) return null;

  const currentItem = entries[activeIndex] || entries[0];
  if (!currentItem) return null;

  const positionStyle: React.CSSProperties = dragPosition
    ? { left: `${dragPosition.x}px`, top: `${dragPosition.y}px` }
    : { left: '1rem', bottom: '1rem' };

  return (
    <div
      ref={containerRef}
      style={positionStyle}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`no-print fixed z-[55] w-[calc(100vw-2rem)] sm:w-[330px] max-w-[340px] select-none ${
        isDragging ? 'transition-none scale-[1.02]' : 'transition-[opacity,transform] duration-500 ease-out'
      } ${
        isVisible
          ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
          : 'opacity-0 translate-y-6 scale-95 pointer-events-none'
      }`}
    >
      <div className="animate-border-shade-blink rounded-2xl border-[3px] bg-white shadow-2xl overflow-hidden">
        {/* Draggable Solid Blue Header */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ touchAction: 'none' }}
          className="px-3 py-2 bg-blue-800 text-white flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing border-b-2 border-orange-500"
          title="ধরে যেকোনো দিকে সরান"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Move className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span className="px-2 py-0.5 rounded bg-orange-600 text-white text-[10px] font-black tracking-wide shrink-0">
              {currentItem.badge}
            </span>
            <span className="text-[10px] text-blue-100 font-mono truncate">
              {activeIndex + 1}/{entries.length}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length)
              }
              aria-label="আগের তথ্য"
              className="p-1 rounded bg-blue-700 hover:bg-orange-600 text-white cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              aria-label={isPaused ? 'চালু করুন' : 'থামান'}
              className="p-1 rounded bg-blue-700 hover:bg-orange-600 text-white cursor-pointer transition-colors"
            >
              {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % entries.length)}
              aria-label="পরের তথ্য"
              className="p-1 rounded bg-blue-700 hover:bg-orange-600 text-white cursor-pointer transition-colors"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setIsDismissed(true)}
              aria-label="পপআপ বন্ধ করুন"
              title="স্ক্রিন থেকে সরান"
              className="p-1 rounded bg-blue-900 hover:bg-orange-600 text-white cursor-pointer transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Clickable Dynamic Question / Exam / Member Body */}
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={() => {
            if (suppressClickRef.current) return;
            onOpenPopupModal({ kind: currentItem.kind, id: currentItem.id });
          }}
          style={{ touchAction: 'none' }}
          className="w-full text-left p-3 bg-white hover:bg-blue-50/70 transition-colors cursor-pointer space-y-2"
        >
          <div className="flex items-start gap-2.5">
            {currentItem.kind === 'member' ? (
              <div className="relative shrink-0 mt-0.5">
                <img
                  src={resolvePersonAvatarUrl(
                    currentItem.avatarUrl,
                    currentItem.avatarName || currentItem.title,
                    'student',
                    currentItem.avatarIndex ?? 0
                  )}
                  alt={currentItem.title}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-xl object-cover ring-2 ring-blue-700"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = getPersonAvatarDataUri(
                      currentItem.avatarName || currentItem.title,
                      'student',
                      currentItem.avatarIndex ?? 0
                    );
                  }}
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-orange-600 border border-white" />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-orange-100 border border-orange-300 text-orange-700 flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-black text-blue-950 line-clamp-2 leading-snug">
                {currentItem.title}
              </div>
              <div className="text-[11px] font-medium text-slate-600 truncate">
                {currentItem.subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-blue-100">
            <span className="text-[11px] font-bold text-blue-700 flex items-center gap-1 truncate">
              <Sparkles className="w-3 h-3 text-orange-600 shrink-0" />
              <span className="truncate">{currentItem.actionLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-600 text-white text-[11px] font-black shrink-0">
              <span>খুলুন</span>
              <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </button>
      </div>
    </div>
  );
};
