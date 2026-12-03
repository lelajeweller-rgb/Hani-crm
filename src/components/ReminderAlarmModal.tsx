import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  PhoneCall,
  Check,
  Clock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Customer, Language } from '../types';
import { translations } from '../i18n/translations';
import { formatReminderLabel } from './ReminderSheetModal';

interface ReminderAlarmModalProps {
  customer: Customer | null;
  totalDueCount: number;
  isRinging: boolean;
  soundEnabled: boolean;
  language: Language;
  onCall: (customer: Customer) => void;
  onMarkDone: (customer: Customer) => void;
  onSnooze: (customer: Customer, minutes: number) => void;
  onStopSound: () => void;
  onReplaySound: () => void;
  onDismiss: (customer: Customer) => void;
}

export const ReminderAlarmModal: React.FC<ReminderAlarmModalProps> = ({
  customer,
  totalDueCount,
  isRinging,
  soundEnabled,
  language,
  onCall,
  onMarkDone,
  onSnooze,
  onStopSound,
  onReplaySound,
  onDismiss,
}) => {
  const t = translations[language];
  const isTe = language === 'te';

  return (
    <AnimatePresence>
      {customer && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="reminder-alarm-title"
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => onDismiss(customer)}
          />

          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 16 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-sm bg-white dark:bg-slate-900 rounded-[28px] overflow-hidden shadow-2xl border-2 border-amber-400 dark:border-amber-500/70"
          >
            {/* Top Ringing Banner */}
            <div className="bg-gradient-to-r from-amber-400 via-[#FAD928] to-amber-500 px-5 py-4 text-slate-950 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl bg-slate-950 text-[#FAD928] flex items-center justify-center shrink-0 shadow-md ${
                    isRinging ? 'animate-bounce' : ''
                  }`}
                >
                  <BellRing className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-900/80">
                      {isRinging
                        ? isTe
                          ? 'రిమైండర్ అలారం'
                          : 'Reminder Alarm'
                        : isTe
                        ? 'ఫాలో-అప్ సమయం'
                        : 'Follow-up Due'}
                    </span>
                    {totalDueCount > 1 && (
                      <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-950 text-amber-300 tabular-nums">
                        +{totalDueCount - 1}
                      </span>
                    )}
                  </div>
                  {customer.reminderAt && (
                    <p className="text-xs font-extrabold text-slate-900 truncate tabular-nums">
                      {formatReminderLabel(customer.reminderAt, language)}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {soundEnabled && (
                  <button
                    type="button"
                    onClick={isRinging ? onStopSound : onReplaySound}
                    className="p-2 rounded-xl bg-slate-950/15 hover:bg-slate-950/25 text-slate-950 transition-colors"
                    title={
                      isRinging
                        ? isTe
                          ? 'సౌండ్ ఆపండి'
                          : 'Mute alarm'
                        : isTe
                        ? 'మళ్లీ రింగ్ చేయండి'
                        : 'Ring again'
                    }
                  >
                    {isRinging ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDismiss(customer)}
                  className="p-2 rounded-xl bg-slate-950/15 hover:bg-slate-950/25 text-slate-950 transition-colors"
                  aria-label={t.cancel}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Customer Info Body */}
            <div className="p-5 space-y-4">
              <div className="space-y-1">
                <h3
                  id="reminder-alarm-title"
                  className="text-xl font-black text-slate-950 dark:text-white tracking-tight leading-snug break-words"
                >
                  {customer.name}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                    {customer.mobile}
                  </span>
                  {customer.accountNumber && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-extrabold text-amber-700 dark:text-amber-400">
                        {t.accountNoShort}: {customer.accountNumber}
                      </span>
                    </>
                  )}
                </div>

                {customer.reminderNote && (
                  <div className="mt-2.5 p-3 rounded-2xl bg-amber-50 dark:bg-slate-800 border border-amber-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
                    {customer.reminderNote}
                  </div>
                )}
              </div>

              {/* Primary Actions: Call Now & Mark Done */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onCall(customer)}
                  className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all min-h-[46px]"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>{t.callNow}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onMarkDone(customer)}
                  className="py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-slate-950 active:scale-95 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all min-h-[46px]"
                >
                  <Check className="w-4 h-4" />
                  <span>{t.markDone}</span>
                </button>
              </div>

              {/* Snooze Options */}
              <div className="pt-1 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {isTe ? 'తర్వాత మళ్లీ గుర్తుచేయండి (Snooze)' : 'Snooze Alarm'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { mins: 5, label: isTe ? '5 నిమి.' : '5 min' },
                    { mins: 15, label: isTe ? '15 నిమి.' : '15 min' },
                    { mins: 60, label: isTe ? '1 గంట' : '1 hour' },
                  ].map((opt) => (
                    <button
                      key={opt.mins}
                      type="button"
                      onClick={() => onSnooze(customer, opt.mins)}
                      className="py-2 px-2 rounded-xl bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 transition-colors min-h-[38px]"
                    >
                      +{opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
