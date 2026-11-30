import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Move, RotateCcw } from 'lucide-react';

interface DragOffset {
  x: number;
  y: number;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [data-no-drag="true"]';

interface DraggableModalBoxProps {
  children: React.ReactNode;
  backdropClassName?: string;
  className?: string;
  onBackdropClick?: () => void;
  dragLabel?: string;
  showDragBar?: boolean;
  storageKey?: string;
  stopPropagation?: boolean;
}

export const DraggableModalBox: React.FC<DraggableModalBoxProps> = ({
  children,
  backdropClassName = 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-blue-950/75 backdrop-blur-xs overflow-y-auto',
  className = '',
  onBackdropClick,
  dragLabel = 'পপআপটি ধরে যেকোনো দিকে সরান',
  showDragBar = true,
  storageKey,
  stopPropagation = true,
}) => {
  const [offset, setOffset] = useState<DragOffset>(() => {
    if (!storageKey || typeof window === 'undefined') return { x: 0, y: 0 };
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { x: 0, y: 0 };
  });

  const [isDragging, setIsDragging] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const clampOffset = useCallback((nextX: number, nextY: number): DragOffset => {
    if (typeof window === 'undefined') return { x: nextX, y: nextY };
    const box = boxRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = box ? box.offsetWidth : 400;
    const height = box ? box.offsetHeight : 300;
    const maxX = Math.max(120, vw * 0.45 + width * 0.25);
    const maxY = Math.max(120, vh * 0.42 + height * 0.2);
    return {
      x: Math.round(Math.max(-maxX, Math.min(maxX, nextX))),
      y: Math.round(Math.max(-maxY, Math.min(maxY, nextY))),
    };
  }, []);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(offset));
    } catch {
      // ignore storage errors
    }
  }, [offset, storageKey]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_SELECTOR)) return;

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setIsDragging(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore capture failure
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const next = clampOffset(
      drag.originX + (e.clientX - drag.startX),
      drag.originY + (e.clientY - drag.startY)
    );
    setOffset(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const isMoved = Math.abs(offset.x) > 4 || Math.abs(offset.y) > 4;

  return (
    <div
      className={backdropClassName}
      onClick={onBackdropClick}
    >
      <div
        ref={boxRef}
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
        }}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          willChange: isDragging ? 'transform' : undefined,
        }}
        className={`relative transition-shadow ${
          isDragging ? 'ring-2 ring-orange-500 shadow-2xl' : ''
        } ${className}`}
      >
        {showDragBar && (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={() => setOffset({ x: 0, y: 0 })}
            style={{ touchAction: 'none' }}
            className="no-print flex items-center justify-between gap-2 px-4 py-1.5 bg-blue-900 text-white border-b border-blue-800 cursor-grab active:cursor-grabbing select-none shrink-0"
            title="মাউস বা আঙুল দিয়ে ধরে পপআপটি যেকোনো দিকে সরান (ডাবল ক্লিকে মাঝে ফিরবে)"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-100">
              <Move className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span>{dragLabel}</span>
            </div>
            {isMoved && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOffset({ x: 0, y: 0 });
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-600 hover:bg-orange-700 text-white text-[10px] font-bold cursor-pointer"
                title="মাঝখানে ফিরিয়ে আনুন"
              >
                <RotateCcw className="w-3 h-3" />
                <span>রিসেট</span>
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
};
