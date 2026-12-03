import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BellRing,
  History,
  MoreHorizontal,
  StickyNote,
} from 'lucide-react';
import { Language } from '../types';
import { translations } from '../i18n/translations';

interface SwipeableCustomerTileProps {
  customerId: string;
  isArchived: boolean;
  isOpen: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  onToggleArchive: () => void;
  onAddNote: () => void;
  onSetReminder: () => void;
  onViewHistory: () => void;
  onOpenQuickActions: () => void;
  language: Language;
  roundedClass?: string;
  compactTray?: boolean;
  children: React.ReactNode;
}

const LONG_PRESS_DELAY_MS = 460;

export const SwipeableCustomerTile: React.FC<SwipeableCustomerTileProps> = ({
  customerId,
  isArchived,
  isOpen,
  onOpen,
  onClose,
  onToggleArchive,
  onAddNote,
  onSetReminder,
  onViewHistory,
  onOpenQuickActions,
  language,
  roundedClass = 'rounded-2xl',
  compactTray = false,
  children,
}) => {
  const t = translations[language];
  const trayWidth = compactTray ? 156 : 224;
  const actionBtnWidth = compactTray ? 52 : 56;

  const [offsetX, setOffsetX] = useState<number>(isOpen ? -trayWidth : 0);
  const [isDragging, setIsDragging] = useState(false);

  const gestureRef = useRef<{
    startX: number;
    startY: number;
    baseOffset: number;
    lockedAxis: 'horizontal' | 'vertical' | null;
    moved: boolean;
    mode: 'touch' | 'mouse';
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  // Sync external open/close state when not actively dragging
  useEffect(() => {
    if (!isDragging) {
      setOffsetX(isOpen ? -trayWidth : 0);
    }
  }, [isOpen, trayWidth, isDragging]);

  const archiveLabel = isArchived
    ? language === 'te'
      ? 'పునరుద్ధరించు'
      : 'Restore'
    : language === 'te'
    ? 'ఆర్కైవ్'
    : 'Archive';

  const openThreshold = -48;
  const quickArchiveThreshold = 84;
  const isQuickArchive = offsetX >= quickArchiveThreshold;

  const triggerLongPressMenu = () => {
    clearLongPressTimer();
    gestureRef.current = null;
    setIsDragging(false);
    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 320);
    try {
      navigator.vibrate?.(16);
    } catch {
      // Ignore if vibrate unsupported
    }
    if (isOpen) onClose();
    onOpenQuickActions();
  };

  const finalizeGesture = (finalOffset: number, moved: boolean) => {
    setIsDragging(false);
    if (moved) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 220);
    }

    if (finalOffset <= openThreshold) {
      setOffsetX(-trayWidth);
      onOpen(customerId);
      return;
    }

    if (finalOffset >= quickArchiveThreshold && !isOpen) {
      setOffsetX(0);
      onClose();
      onToggleArchive();
      return;
    }

    setOffsetX(0);
    if (isOpen) {
      onClose();
    }
  };

  // Touch handlers (supports both horizontal swipe AND long-press)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-swipe-action]')) return;

    const touch = e.touches[0];
    gestureRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      baseOffset: isOpen ? -trayWidth : 0,
      lockedAxis: null,
      moved: false,
      mode: 'touch',
    };

    clearLongPressTimer();
    if (!target?.closest('button, a, input, select, textarea')) {
      longPressTimerRef.current = window.setTimeout(() => {
        triggerLongPressMenu();
      }, LONG_PRESS_DELAY_MS);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const g = gestureRef.current;
    if (!g || g.mode !== 'touch' || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;

    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      clearLongPressTimer();
    }

    if (!g.lockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'horizontal' : 'vertical';
    }

    if (g.lockedAxis !== 'horizontal') return;

    g.moved = true;
    setIsDragging(true);
    const next = Math.max(
      -(trayWidth + 28),
      Math.min(isOpen ? 0 : 120, g.baseOffset + dx)
    );
    setOffsetX(next);
  };

  const handleTouchEnd = () => {
    clearLongPressTimer();
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g || g.mode !== 'touch') return;
    if (g.lockedAxis === 'horizontal') {
      finalizeGesture(offsetX, g.moved);
    } else {
      setIsDragging(false);
    }
  };

  // Mouse handlers (supports mouse swipe drag AND mouse hold long-press)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-swipe-action]')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const baseOffset = isOpen ? -trayWidth : 0;

    gestureRef.current = {
      startX,
      startY,
      baseOffset,
      lockedAxis: null,
      moved: false,
      mode: 'mouse',
    };

    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      triggerLongPressMenu();
    }, LONG_PRESS_DELAY_MS);

    let latestOffset = baseOffset;

    const onMouseMove = (ev: MouseEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'mouse') return;
      const dx = ev.clientX - g.startX;
      const dy = ev.clientY - g.startY;

      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        clearLongPressTimer();
      }

      if (!g.lockedAxis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        g.lockedAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      }

      if (g.lockedAxis !== 'horizontal') return;
      g.moved = true;
      setIsDragging(true);
      latestOffset = Math.max(
        -(trayWidth + 28),
        Math.min(isOpen ? 0 : 120, g.baseOffset + dx)
      );
      setOffsetX(latestOffset);
    };

    const onMouseUp = () => {
      clearLongPressTimer();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      const g = gestureRef.current;
      gestureRef.current = null;
      if (!g || g.mode !== 'mouse') return;
      if (g.lockedAxis === 'horizontal') {
        finalizeGesture(latestOffset, g.moved);
      } else {
        setIsDragging(false);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (suppressNextClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (isOpen) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-swipe-action]')) {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    }
  };

  const showBackdrop = offsetX !== 0 || isOpen || isDragging;

  const shortNoteLabel = language === 'te' ? 'నోట్' : 'Note';
  const shortRemindLabel = language === 'te' ? 'రిమైండర్' : 'Remind';
  const shortHistoryLabel = language === 'te' ? 'హిస్టరీ' : 'History';
  const shortMoreLabel = language === 'te' ? 'మరిన్ని' : 'More';

  return (
    <div
      data-no-tab-swipe="true"
      className={`relative overflow-hidden ${roundedClass} touch-pan-y select-none`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => {
        clearLongPressTimer();
        gestureRef.current = null;
        setIsDragging(false);
        setOffsetX(isOpen ? -trayWidth : 0);
      }}
      onMouseDown={handleMouseDown}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('input, textarea')) return;
        e.preventDefault();
        triggerLongPressMenu();
      }}
      onClickCapture={handleClickCapture}
    >
      {/* Left Swipe-Right Backdrop: Quick Archive / Unarchive */}
      {showBackdrop && offsetX > 0 && (
        <div
          className={`absolute inset-y-0 left-0 flex items-center pl-4 pr-6 transition-colors ${
            isQuickArchive
              ? 'bg-amber-500 text-slate-950'
              : 'bg-amber-400/90 text-slate-950'
          }`}
          style={{ width: Math.max(offsetX + 16, 96) }}
        >
          <div className="flex items-center gap-1.5 font-extrabold text-xs">
            {isArchived ? (
              <ArchiveRestore className="w-4 h-4 shrink-0" />
            ) : (
              <Archive className="w-4 h-4 shrink-0" />
            )}
            <span>{archiveLabel}</span>
          </div>
        </div>
      )}

      {/* Right Swipe-Left Backdrop: Quick Actions Tray (Add Note | Set Reminder | View History | More) */}
      {showBackdrop && offsetX < 0 && (
        <div className="absolute inset-y-0 right-0 flex items-stretch overflow-hidden">
          <button
            type="button"
            data-swipe-action="true"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              onAddNote();
            }}
            style={{ width: actionBtnWidth }}
            className="bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-950 flex flex-col items-center justify-center gap-1 font-extrabold text-[10px] px-1 transition-colors"
            title={t.addNoteAction}
          >
            <StickyNote className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">{shortNoteLabel}</span>
          </button>

          <button
            type="button"
            data-swipe-action="true"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              onSetReminder();
            }}
            style={{ width: actionBtnWidth }}
            className="bg-[#1A73E8] hover:bg-blue-700 active:bg-blue-800 text-white flex flex-col items-center justify-center gap-1 font-extrabold text-[10px] px-1 transition-colors"
            title={t.setReminderAction}
          >
            <BellRing className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">{shortRemindLabel}</span>
          </button>

          <button
            type="button"
            data-swipe-action="true"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              onViewHistory();
            }}
            style={{ width: actionBtnWidth }}
            className="bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white flex flex-col items-center justify-center gap-1 font-extrabold text-[10px] px-1 transition-colors"
            title={t.viewHistoryAction}
          >
            <History className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">{shortHistoryLabel}</span>
          </button>

          {!compactTray && (
            <button
              type="button"
              data-swipe-action="true"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onOpenQuickActions();
              }}
              style={{ width: actionBtnWidth }}
              className="bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white flex flex-col items-center justify-center gap-1 font-extrabold text-[10px] px-1 transition-colors"
              title={t.quickActionsTitle}
            >
              <MoreHorizontal className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{shortMoreLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Foreground Customer Tile */}
      <div
        style={{ transform: `translate3d(${offsetX}px, 0, 0)` }}
        className={`relative z-10 ${
          isDragging ? '' : 'transition-transform duration-200 ease-out'
        }`}
      >
        {children}
      </div>
    </div>
  );
};
