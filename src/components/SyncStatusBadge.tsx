import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, RefreshCw } from 'lucide-react';
import { Language } from '../types';

export type SyncStatus = 'idle' | 'syncing' | 'synced';

interface SyncStatusBadgeProps {
  status: SyncStatus;
  language: Language;
  variant?: 'default' | 'dark';
}

export const SyncStatusBadge: React.FC<SyncStatusBadgeProps> = ({
  status,
  language,
  variant = 'default',
}) => {
  const syncingText = language === 'te' ? 'సింక్...' : 'Syncing';
  const syncedText = language === 'te' ? 'సేవ్' : 'Saved';

  const syncingStyles =
    variant === 'dark'
      ? 'bg-amber-500/20 text-amber-300 border-amber-400/30'
      : 'bg-amber-100/95 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';

  const syncedStyles =
    variant === 'dark'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
      : 'bg-emerald-100/95 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30';

  return (
    <AnimatePresence mode="wait" initial={false}>
      {status === 'syncing' && (
        <motion.div
          key="syncing"
          initial={{ opacity: 0, scale: 0.85, y: 2 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, y: -2 }}
          transition={{ duration: 0.16 }}
          aria-live="polite"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border pointer-events-none select-none shrink-0 ${syncingStyles}`}
        >
          <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
          <span>{syncingText}</span>
        </motion.div>
      )}

      {status === 'synced' && (
        <motion.div
          key="synced"
          initial={{ opacity: 0, scale: 0.8, y: 2 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, y: -2 }}
          transition={{ type: 'spring', stiffness: 460, damping: 24 }}
          aria-live="polite"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border pointer-events-none select-none shrink-0 ${syncedStyles}`}
        >
          <motion.span
            initial={{ scale: 0.4, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 18 }}
            className="inline-flex items-center justify-center"
          >
            <Check className="w-3 h-3 stroke-[3] shrink-0" />
          </motion.span>
          <span>{syncedText}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
