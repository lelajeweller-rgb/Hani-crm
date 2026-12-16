import React, { useState, useMemo } from 'react';
import {
  PhoneCall,
  Check,
  Bell,
  BellRing,
  RefreshCw,
  Calendar,
  Clock,
  Search,
  X,
} from 'lucide-react';
import { Customer, Language } from '../types';
import { translations, COLORNOTE_PALETTES } from '../i18n/translations';
import { formatReminderLabel, getReminderStatus } from './ReminderSheetModal';
import { HighlightText } from './HighlightText';
import { EmptyState } from './EmptyState';
import { SearchCustomerPreview } from './SearchCustomerPreview';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { DailyIdBatchInfo } from '../services/storage';

interface TodayCallsViewProps {
  todayKey: string;
  todayCustomers: Customer[];
  batchInfo?: DailyIdBatchInfo | null;
  language: Language;
  syncStatus?: SyncStatus;
  onCallCustomer: (customer: Customer) => void;
  onToggleCalledToday: (customerId: string) => void;
  onOpenReminder: (customer: Customer) => void;
  onSelectCustomer: (customer: Customer) => void;
  onRefreshNextBatch: () => void;
  onAddNewCustomer?: () => void;
}

export const TodayCallsView: React.FC<TodayCallsViewProps> = ({
  todayKey,
  todayCustomers,
  batchInfo,
  language,
  syncStatus = 'idle',
  onCallCustomer,
  onToggleCalledToday,
  onOpenReminder,
  onSelectCustomer,
  onRefreshNextBatch,
  onAddNewCustomer,
}) => {
  const t = translations[language];
  const [searchQuery, setSearchQuery] = useState('');

  const formattedToday = useMemo(() => {
    return new Date().toLocaleDateString(
      language === 'te' ? 'te-IN' : 'en-IN',
      {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }
    );
  }, [language, todayKey]);

  const calledCount = useMemo(
    () => todayCustomers.filter((c) => c.lastCalledDate === todayKey).length,
    [todayCustomers, todayKey]
  );

  const totalInQueue = todayCustomers.length;
  const progressPct =
    totalInQueue > 0
      ? Math.min(100, Math.round((calledCount / totalInQueue) * 100))
      : 0;

  const filteredQueue = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const digitsQ = q.replace(/\D/g, '');
    return todayCustomers
      .map((customer, index) => ({ customer, serial: index + 1 }))
      .filter(({ customer: c }) => {
        if (!q) return true;
        const matchName = c.name.toLowerCase().includes(q);
        const matchAcc = (c.accountNumber || '').toLowerCase().includes(q);
        const cleanMobile = (c.mobile || '').replace(/\D/g, '');
        const matchMobile =
          (c.mobile || '').toLowerCase().includes(q) ||
          (digitsQ.length > 0 && cleanMobile.includes(digitsQ));
        return matchName || matchAcc || matchMobile;
      });
  }, [todayCustomers, searchQuery]);

  const listTitle = batchInfo
    ? language === 'te'
      ? `ఈరోజు కాల్ లిస్ట్ (ID ${batchInfo.startId}–${batchInfo.endId})`
      : `Today's Call List (ID ${batchInfo.startId}–${batchInfo.endId})`
    : t.todayCallListTitle;

  const listSubtitle = batchInfo
    ? language === 'te'
      ? `ID-${batchInfo.startId} నుండి ID-${batchInfo.endId} (${batchInfo.inRangeCount} మంది) + ఈరోజు రిమైండర్లు`
      : `ID-${batchInfo.startId} to ID-${batchInfo.endId} (${batchInfo.inRangeCount} members) + Today's reminders`
    : t.dailyTargetSubtitle;

  const loadNextLabel = batchInfo
    ? language === 'te'
      ? `తర్వాత: ID ${batchInfo.nextStartId}–${batchInfo.nextEndId}`
      : `Next: ID ${batchInfo.nextStartId}–${batchInfo.nextEndId}`
    : t.refreshNext20;

  return (
    <div className="pb-28 space-y-3">
      {/* Persistent Sticky Search Bar */}
      <div className="sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md pt-3 pb-2.5 -mx-3 px-3 sm:-mx-5 sm:px-5 border-b border-slate-200/80 dark:border-slate-800">
        <SearchCustomerPreview
          query={searchQuery}
          matches={filteredQueue.map((item) => item.customer)}
          language={language}
          onSelectCustomer={onSelectCustomer}
        />
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-600 dark:text-amber-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className={`w-full pl-10 ${
              syncStatus !== 'idle' ? 'pr-28' : 'pr-10'
            } py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl text-sm font-medium text-slate-900 dark:text-white placeholder:font-normal placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 shadow-xs`}
          />
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
            <SyncStatusBadge status={syncStatus} language={language} />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Today's Date & Queue Summary Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>{formattedToday}</span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight mt-0.5">
              {listTitle}
            </h2>
            <p className="text-xs text-slate-400">{listSubtitle}</p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefreshNextBatch}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-xs transition-colors min-h-[38px]"
              title={loadNextLabel}
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>{loadNextLabel}</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="bg-slate-800/90 rounded-xl p-3 border border-slate-700/80 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-semibold">
              {t.calledTodayLabel}:{' '}
              <strong className="font-mono text-sm text-emerald-400 tabular-nums">
                {calledCount} / {totalInQueue}
              </strong>
            </span>
            <span className="font-mono text-amber-300 font-bold tabular-nums">
              {t.pendingCallsLabel}: {Math.max(0, totalInQueue - calledCount)}
            </span>
          </div>
          <div className="h-2 w-full bg-slate-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Customer Call Queue List */}
      {filteredQueue.length === 0 ? (
        <EmptyState
          type="today_calls"
          language={language}
          onAction={onAddNewCustomer}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredQueue.map(({ customer: c, serial }) => {
            const isCalled = c.lastCalledDate === todayKey;
            const palette =
              COLORNOTE_PALETTES[c.color] || COLORNOTE_PALETTES.yellow;
            const reminderStatus = getReminderStatus(c.reminderAt);

            return (
              <div
                key={c.id}
                onClick={() => onSelectCustomer(c)}
                className={`colornote-card rounded-2xl border px-3.5 sm:px-4 py-3 cursor-pointer space-y-2 ${
                  isCalled
                    ? 'bg-emerald-50/70 dark:bg-slate-900/70 border-emerald-300 dark:border-emerald-900/60 opacity-85'
                    : `${palette.bg} ${palette.border}`
                }`}
              >
                {/* Row 1: #Serial + BOLD Customer Name + Right-Side Account Number */}
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span
                      className={`font-mono text-xs font-extrabold px-1.5 py-0.5 rounded-md shrink-0 tabular-nums ${
                        isCalled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-900 text-amber-300'
                      }`}
                    >
                      #{serial}
                    </span>
                    <h3
                      className={`font-extrabold text-base sm:text-lg tracking-tight truncate ${
                        isCalled
                          ? 'line-through text-slate-600 dark:text-slate-400'
                          : 'text-black'
                      }`}
                    >
                      <HighlightText text={c.name} query={searchQuery} />
                    </h3>
                  </div>

                  {c.accountNumber && (
                    <span className="font-mono text-xs sm:text-sm font-extrabold text-amber-950 shrink-0 tabular-nums">
                      ID-
                      <HighlightText text={c.accountNumber} query={searchQuery} />
                    </span>
                  )}
                </div>

                {/* Row 2: Mobile/Address/Reminder on Left + Done / Bell / Call on Right */}
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    {(c.mobile || c.address) && (
                      <div className="flex items-center gap-2 text-xs text-slate-900 font-bold truncate">
                        {c.mobile && (
                          <span className="font-mono font-bold text-slate-950 tabular-nums">
                            <HighlightText text={c.mobile} query={searchQuery} isPhone />
                          </span>
                        )}
                        {c.mobile && c.address && <span aria-hidden="true">·</span>}
                        {c.address && (
                          <span className="truncate font-bold text-slate-800">{c.address}</span>
                        )}
                      </div>
                    )}

                    {c.reminderAt && (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenReminder(c);
                        }}
                        className={`inline-flex items-center gap-1.5 text-xs font-bold pt-0.5 ${
                          reminderStatus === 'overdue'
                            ? 'text-rose-700'
                            : reminderStatus === 'today'
                            ? 'text-[#1A73E8]'
                            : 'text-slate-800'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span className="tabular-nums">
                          {formatReminderLabel(c.reminderAt, language)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCalledToday(c.id);
                      }}
                      className={`px-2.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1 min-h-[38px] transition-colors ${
                        isCalled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white/80 text-slate-700 border border-black/10 hover:bg-emerald-50'
                      }`}
                      title={t.markCalled}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isCalled ? t.calledDone : t.markCalled}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenReminder(c);
                      }}
                      className={`p-2 rounded-xl min-h-[38px] min-w-[38px] flex items-center justify-center ${
                        c.reminderAt
                          ? reminderStatus === 'overdue'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#1A73E8] text-white'
                          : 'bg-white/80 text-slate-600 border border-black/10 hover:text-[#1A73E8]'
                      }`}
                      title={t.setFollowupReminder}
                    >
                      {c.reminderAt ? (
                        <BellRing className="w-4 h-4" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                    </button>

                    {c.mobile?.trim() && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCallCustomer(c);
                        }}
                        className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs active:scale-95 min-h-[38px] min-w-[38px] flex items-center justify-center"
                        title={`${t.callNow}: ${c.mobile}`}
                      >
                        <PhoneCall className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
