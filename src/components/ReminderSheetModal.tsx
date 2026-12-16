import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Clock, Calendar, Trash2, Check, BellRing, ExternalLink } from 'lucide-react';
import { Customer, Language } from '../types';
import { translations } from '../i18n/translations';
import {
  getNotificationPermissionStatus,
  hasAndroidNotificationBridge,
  isRunningInIframe,
  NotificationPermState,
  requestReminderNotificationPermission,
  unlockAudioEngine,
} from '../utils/reminderAlarm';

interface ReminderSheetModalProps {
  customer: Customer | null;
  isOpen: boolean;
  onClose: () => void;
  onSaveReminder: (customerId: string, reminderAt: string | null, reminderNote?: string) => void;
  language: Language;
}

export function formatTime12h(date: Date): string {
  let hours = date.getHours();
  const minutes = date.getMinutes();
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const minStr = minutes < 10 ? `0${minutes}` : `${minutes}`;
  return `${hours}:${minStr} ${ampm}`;
}

export function getReminderStatus(isoString?: string | null): 'overdue' | 'today' | 'upcoming' | null {
  if (!isoString) return null;
  const target = new Date(isoString);
  if (isNaN(target.getTime())) return null;

  const now = new Date();
  if (target.getTime() < now.getTime()) {
    return 'overdue';
  }

  const isSameDay =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();

  return isSameDay ? 'today' : 'upcoming';
}

export function formatReminderLabel(isoString: string, language: Language): string {
  const target = new Date(isoString);
  if (isNaN(target.getTime())) return '';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const dayAfterStart = new Date(todayStart);
  dayAfterStart.setDate(dayAfterStart.getDate() + 2);

  const timeStr = formatTime12h(target);

  if (target >= todayStart && target < tomorrowStart) {
    return `${language === 'te' ? 'ఈరోజు' : 'Today'}, ${timeStr}`;
  }
  if (target >= tomorrowStart && target < dayAfterStart) {
    return `${language === 'te' ? 'రేపు' : 'Tomorrow'}, ${timeStr}`;
  }

  const datePart = target.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
  return `${datePart}, ${timeStr}`;
}

function toLocalDateInputValue(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toLocalTimeInputValue(d: Date): string {
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const ReminderSheetModal: React.FC<ReminderSheetModalProps> = ({
  customer,
  isOpen,
  onClose,
  onSaveReminder,
  language,
}) => {
  const t = translations[language];
  const [customDate, setCustomDate] = useState('');
  const [customTime, setCustomTime] = useState('');
  const [note, setNote] = useState('');
  const [notifPerm, setNotifPerm] = useState<NotificationPermState>(() =>
    getNotificationPermissionStatus()
  );
  const inIframe = isRunningInIframe() && !hasAndroidNotificationBridge();

  useEffect(() => {
    if (isOpen && customer) {
      setNotifPerm(getNotificationPermissionStatus());
      setNote(customer.reminderNote || '');
      if (customer.reminderAt) {
        const existing = new Date(customer.reminderAt);
        if (!isNaN(existing.getTime())) {
          setCustomDate(toLocalDateInputValue(existing));
          setCustomTime(toLocalTimeInputValue(existing));
          return;
        }
      }
      // Default to today + 15 minutes from now for quick single-step scheduling
      const nextDefault = new Date(Date.now() + 15 * 60 * 1000);
      nextDefault.setSeconds(0, 0);
      setCustomDate(toLocalDateInputValue(nextDefault));
      setCustomTime(toLocalTimeInputValue(nextDefault));
    }
  }, [isOpen, customer]);

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer || !customDate || !customTime) return;
    const [year, month, day] = customDate.split('-').map(Number);
    const [hours, minutes] = customTime.split(':').map(Number);
    const chosen = new Date(year, month - 1, day, hours, minutes, 0, 0);
    if (isNaN(chosen.getTime())) return;
    void unlockAudioEngine();
    if (!inIframe && getNotificationPermissionStatus() === 'default') {
      const nextPerm = await requestReminderNotificationPermission();
      setNotifPerm(nextPerm);
    }
    onSaveReminder(customer.id, chosen.toISOString(), note.trim());
    onClose();
  };

  const handleClearReminder = () => {
    if (!customer) return;
    onSaveReminder(customer.id, null, '');
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && customer && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45"
          />

          {/* Bottom Sheet Card — Single Choose Date & Time Picker */}
          <motion.div
            initial={{ y: '100%', opacity: 0.8 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full sm:max-w-md bg-[#FAF6F4] dark:bg-slate-900 rounded-t-[28px] sm:rounded-[28px] px-6 pt-6 pb-7 shadow-2xl border-t sm:border border-slate-200/80 dark:border-slate-800"
          >
            {/* Header */}
            <div className="pb-4 border-b border-slate-300/80 dark:border-slate-700">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#1A73E8] shrink-0 stroke-[2.2]" />
                <h3 className="text-[19px] font-medium text-slate-900 dark:text-white tracking-tight">
                  {t.chooseDateAndTime}
                </h3>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-300 mt-2.5 truncate">
                {t.reminderSavedSubtitle}{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {customer.name}
                </strong>
                {customer.accountNumber ? ` (${t.accountNoShort}: ${customer.accountNumber})` : ''}
              </p>

              {/* Active Reminder Strip (if already scheduled) */}
              {customer.reminderAt && (
                <div className="mt-3 flex items-center justify-between gap-2 bg-blue-50/90 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 rounded-xl px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-blue-900 dark:text-blue-300 block truncate">
                      {t.scheduledFollowup}: {formatReminderLabel(customer.reminderAt, language)}
                    </span>
                    {customer.reminderNote && (
                      <span className="text-xs text-slate-600 dark:text-slate-400 block truncate">
                        {customer.reminderNote}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleClearReminder}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold min-h-[34px]"
                      title={t.markDone}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.markDone}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearReminder}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-950/50 min-h-[34px] min-w-[34px] flex items-center justify-center"
                      title={t.deleteReminder}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Direct Date & Time Picker Form */}
            <form onSubmit={handleSaveCustom} className="pt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    <Calendar className="w-3.5 h-3.5 inline mr-1" />
                    {t.dateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    className="w-full px-3 py-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 min-h-[48px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                    <Clock className="w-3.5 h-3.5 inline mr-1" />
                    {t.timeLabel}
                  </label>
                  <input
                    type="time"
                    required
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    className="w-full px-3 py-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 min-h-[48px]"
                  />
                </div>
              </div>

              <div>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.followupNotePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Mobile Message Alert Status */}
              <div
                className={`rounded-xl px-3 py-2 text-[11px] font-bold flex items-center justify-between gap-2 border ${
                  notifPerm === 'granted' && !inIframe
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {inIframe
                      ? language === 'te'
                        ? 'మొబైల్ మెసేజ్ అలర్ట్ కోసం పూర్తి ట్యాబ్‌లో తెరవండి'
                        : 'Open in full browser tab for phone message alerts'
                      : notifPerm === 'granted'
                      ? language === 'te'
                        ? 'మొబైల్ మెసేజ్ అలర్ట్ ఆన్ — సమయానికి ఫోన్‌పై వస్తుంది'
                        : 'Phone message alert ON — pops up automatically'
                      : notifPerm === 'denied'
                      ? language === 'te'
                        ? 'బ్రౌజర్ సెట్టింగ్స్‌లో Notifications Allow చేయండి'
                        : 'Allow Notifications in browser settings for phone alerts'
                      : language === 'te'
                      ? 'Save నొక్కితే మొబైల్ మెసేజ్ అలర్ట్ ఆన్ అవుతుంది'
                      : 'Allow phone notifications on Save for message alerts'}
                  </span>
                </div>
                {inIframe ? (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-extrabold shrink-0"
                  >
                    <span>{language === 'te' ? 'ఓపెన్' : 'Open'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : notifPerm === 'default' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const next = await requestReminderNotificationPermission();
                      setNotifPerm(next);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-extrabold shrink-0"
                  >
                    {language === 'te' ? 'ఆన్ చేయి' : 'Allow'}
                  </button>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 min-h-[42px]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#1A73E8] hover:bg-blue-700 text-white text-sm font-semibold shadow-xs active:scale-95 transition-all min-h-[42px]"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
