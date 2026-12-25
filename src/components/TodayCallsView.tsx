import React, { useState, useMemo } from 'react';
import {
  Phone,
  PhoneCall,
  Check,
  Bell,
  BellRing,
  RefreshCw,
  Calendar,
  Clock,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  Landmark,
  PiggyBank,
} from 'lucide-react';
import { Customer, GirviItem, Language, SchemeItem } from '../types';
import { translations, COLORNOTE_PALETTES } from '../i18n/translations';
import { formatReminderLabel, getReminderStatus } from './ReminderSheetModal';
import { HighlightText } from './HighlightText';
import { EmptyState } from './EmptyState';
import { SearchCustomerPreview } from './SearchCustomerPreview';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { DailyIdBatchInfo } from '../services/storage';
import {
  cleanPhoneForDial,
  dialPhoneNumber,
  formatReminderDateBadge,
  getPaymentReminderStatus,
  isValidDateKey,
  matchesMobileQuery,
} from '../utils/paymentReminder';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

function formatInr(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₹${inrFormatter.format(safe)}`;
}

interface PaymentReminderEntry {
  key: string;
  kind: 'girvi' | 'scheme';
  id: string;
  code: string;
  customerId?: string;
  name: string;
  mobile: string;
  address: string;
  reminderDate: string;
  reminderNote: string;
  amountLabel: string;
  subLabel?: string;
}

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
  girviItems?: GirviItem[];
  schemeItems?: SchemeItem[];
  onOpenGirviItem?: (itemId: string) => void;
  onOpenSchemeItem?: (itemId: string) => void;
  onClearGirviReminder?: (itemId: string) => void;
  onClearSchemeReminder?: (itemId: string) => void;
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
  girviItems = [],
  schemeItems = [],
  onOpenGirviItem,
  onOpenSchemeItem,
  onClearGirviReminder,
  onClearSchemeReminder,
}) => {
  const t = translations[language];
  const isTe = language === 'te';
  const [searchQuery, setSearchQuery] = useState('');
  const [showUpcomingReminders, setShowUpcomingReminders] = useState(false);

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

  const paymentReminders = useMemo(() => {
    const allDue: PaymentReminderEntry[] = [];
    const allUpcoming: PaymentReminderEntry[] = [];

    for (const g of girviItems) {
      if (g.isClosed || !isValidDateKey(g.reminderDate)) continue;
      const entry: PaymentReminderEntry = {
        key: `girvi_${g.id}`,
        kind: 'girvi',
        id: g.id,
        code: g.serialNumber || '',
        name: g.name || '',
        mobile: g.mobile || '',
        address: g.address || '',
        reminderDate: g.reminderDate,
        reminderNote: g.reminderNote || '',
        amountLabel: formatInr(g.amount),
      };
      if (g.reminderDate <= todayKey) {
        allDue.push(entry);
      } else {
        allUpcoming.push(entry);
      }
    }

    for (const s of schemeItems) {
      if (s.isClosed || !isValidDateKey(s.reminderDate)) continue;
      let totalPaid = 0;
      const paidMonths = new Set<number>();
      for (const p of s.payments || []) {
        const amt = Number(p.amount) || 0;
        if (amt > 0) {
          totalPaid += amt;
          paidMonths.add(p.monthNumber);
        }
      }
      const entry: PaymentReminderEntry = {
        key: `scheme_${s.id}`,
        kind: 'scheme',
        id: s.id,
        code: s.schemeId || '',
        customerId: s.customerId || undefined,
        name: s.customerName || '',
        mobile: s.mobile || '',
        address: s.address || '',
        reminderDate: s.reminderDate,
        reminderNote: s.reminderNote || '',
        amountLabel: formatInr(Math.round(totalPaid * 100) / 100),
        subLabel: `${paidMonths.size}/${s.totalMonths} ${isTe ? 'నెలలు' : 'mo'}`,
      };
      if (s.reminderDate <= todayKey) {
        allDue.push(entry);
      } else {
        allUpcoming.push(entry);
      }
    }

    const sortEntries = (a: PaymentReminderEntry, b: PaymentReminderEntry) => {
      if (a.reminderDate !== b.reminderDate) {
        return a.reminderDate.localeCompare(b.reminderDate);
      }
      return a.name.localeCompare(b.name);
    };
    allDue.sort(sortEntries);
    allUpcoming.sort(sortEntries);

    const q = searchQuery.toLowerCase().trim();
    const matchesEntry = (e: PaymentReminderEntry) => {
      if (!q) return true;
      const kindWord = e.kind === 'girvi' ? 'girvi గిర్వీ' : 'scheme స్కీమ్';
      return (
        e.name.toLowerCase().includes(q) ||
        e.code.toLowerCase().includes(q) ||
        (e.customerId || '').toLowerCase().includes(q) ||
        e.address.toLowerCase().includes(q) ||
        e.reminderNote.toLowerCase().includes(q) ||
        kindWord.includes(q) ||
        matchesMobileQuery(e.mobile, q)
      );
    };

    const due = allDue.filter(matchesEntry);
    const upcoming = allUpcoming.filter(matchesEntry);
    const hasOverdue = due.some((e) => e.reminderDate < todayKey);

    return {
      due,
      upcoming,
      totalDueCount: allDue.length,
      totalUpcomingCount: allUpcoming.length,
      totalCount: allDue.length + allUpcoming.length,
      hasOverdue,
    };
  }, [girviItems, schemeItems, todayKey, searchQuery, isTe]);

  const isSearching = searchQuery.trim().length > 0;
  const shouldShowUpcoming =
    showUpcomingReminders || (isSearching && paymentReminders.upcoming.length > 0);
  const visiblePaymentReminderCount =
    paymentReminders.due.length + (shouldShowUpcoming ? paymentReminders.upcoming.length : 0);

  const renderPaymentReminderCard = (entry: PaymentReminderEntry) => {
    const rStatus = getPaymentReminderStatus(entry.reminderDate, todayKey);
    const hasPhone = Boolean(cleanPhoneForDial(entry.mobile));
    const isGirvi = entry.kind === 'girvi';
    return (
      <div
        key={entry.key}
        onClick={() => {
          if (isGirvi) {
            onOpenGirviItem?.(entry.id);
          } else {
            onOpenSchemeItem?.(entry.id);
          }
        }}
        className={`rounded-2xl border px-3.5 py-2.5 cursor-pointer transition-all hover:shadow-2xs space-y-1.5 ${
          rStatus === 'overdue'
            ? 'bg-rose-50/85 dark:bg-slate-900 border-rose-300 dark:border-rose-800'
            : rStatus === 'today'
            ? 'bg-blue-50/85 dark:bg-slate-900 border-blue-300 dark:border-blue-800'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono text-[10px] font-black uppercase tabular-nums ${
                  isGirvi
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900 dark:bg-amber-500/20 text-amber-300 border border-slate-800 dark:border-amber-500/40'
                }`}
              >
                {isGirvi ? (
                  <Landmark className="w-2.5 h-2.5 shrink-0" />
                ) : (
                  <PiggyBank className="w-2.5 h-2.5 shrink-0" />
                )}
                <span>
                  {isGirvi ? (isTe ? 'గిర్వీ' : 'GIRVI') : isTe ? 'స్కీమ్' : 'SCHEME'} #
                  <HighlightText text={entry.code} query={searchQuery} isNumericCode />
                </span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase ${
                  rStatus === 'overdue'
                    ? 'bg-rose-600 text-white'
                    : rStatus === 'today'
                    ? 'bg-[#1A73E8] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Clock className="w-2.5 h-2.5 shrink-0" />
                {formatReminderDateBadge(entry.reminderDate, todayKey, language)}
              </span>
            </div>

            <h4 className="text-sm font-black text-slate-950 dark:text-white truncate uppercase">
              <HighlightText text={entry.name} query={searchQuery} />
            </h4>

            {(entry.mobile || entry.address) && (
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                {entry.mobile && (
                  <span className="font-mono tabular-nums inline-flex items-center gap-1 text-slate-950 dark:text-slate-100 shrink-0">
                    <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                    <HighlightText text={entry.mobile} query={searchQuery} isPhone />
                  </span>
                )}
                {entry.address && (
                  <span className="truncate text-slate-600 dark:text-slate-400">
                    <HighlightText text={entry.address} query={searchQuery} />
                  </span>
                )}
              </div>
            )}

            {entry.reminderNote && (
              <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mt-1 bg-white/85 dark:bg-slate-800/70 rounded-lg px-2 py-1 border border-black/5 dark:border-slate-700">
                “<HighlightText text={entry.reminderNote} query={searchQuery} />”
              </p>
            )}
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs font-black font-mono text-slate-950 dark:text-amber-300 tabular-nums">
              {entry.amountLabel}
            </p>
            {entry.subLabel && (
              <p className="text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {entry.subLabel}
              </p>
            )}
            <div className="flex items-center justify-end gap-1 mt-1.5">
              {(isGirvi ? onClearGirviReminder : onClearSchemeReminder) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isGirvi) {
                      onClearGirviReminder?.(entry.id);
                    } else {
                      onClearSchemeReminder?.(entry.id);
                    }
                  }}
                  className="px-2 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-black/15 dark:border-slate-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-slate-800 dark:text-slate-200 text-[10px] font-black min-h-[34px] inline-flex items-center gap-0.5 transition-colors"
                  title={isTe ? 'రిమైండర్ పూర్తి' : 'Clear reminder'}
                >
                  <Check className="w-3 h-3" />
                  <span>{isTe ? 'పూర్తి' : 'Done'}</span>
                </button>
              )}
              {hasPhone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dialPhoneNumber(entry.mobile);
                  }}
                  className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs active:scale-95 min-h-[34px] min-w-[34px] flex items-center justify-center"
                  title={`${t.callNow}: ${entry.mobile}`}
                  aria-label={isTe ? 'కాల్ చేయి' : 'Call'}
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const listTitle = batchInfo
    ? language === 'te'
      ? `ఈరోజు కాల్ లిస్ట్ (ID ${batchInfo.startId}–${batchInfo.endId})`
      : `Today's Call List (ID ${batchInfo.startId}–${batchInfo.endId})`
    : t.todayCallListTitle;

  const baseSubtitle = batchInfo
    ? language === 'te'
      ? `ID-${batchInfo.startId} నుండి ID-${batchInfo.endId} (${batchInfo.inRangeCount} మంది) + ఈరోజు రిమైండర్లు`
      : `ID-${batchInfo.startId} to ID-${batchInfo.endId} (${batchInfo.inRangeCount} members) + Today's reminders`
    : t.dailyTargetSubtitle;

  const listSubtitle =
    paymentReminders.totalDueCount > 0
      ? isTe
        ? `${baseSubtitle} · ${paymentReminders.totalDueCount} గిర్వీ/స్కీమ్ రిమైండర్లు`
        : `${baseSubtitle} · ${paymentReminders.totalDueCount} Girvi/Scheme due`
      : baseSubtitle;

  const loadNextLabel = batchInfo
    ? language === 'te'
      ? `తర్వాత: ID ${batchInfo.nextStartId}–${batchInfo.nextEndId}`
      : `Next: ID ${batchInfo.nextStartId}–${batchInfo.nextEndId}`
    : t.refreshNext20;

  return (
    <div className="pb-28 space-y-3">
      {/* Persistent Sticky Search Bar */}
      <div className="sticky top-0 z-20 bg-[#FCEEF2]/95 dark:bg-slate-950/95 backdrop-blur-md pt-3 pb-2.5 -mx-3 px-3 sm:-mx-5 sm:px-5 border-b border-[#F4D3DF] dark:border-slate-800">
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

      {/* Girvi & Scheme Payment Reminders */}
      {paymentReminders.totalCount > 0 &&
        (!isSearching ||
          paymentReminders.due.length > 0 ||
          paymentReminders.upcoming.length > 0) && (
          <div className="space-y-2">
            {paymentReminders.due.length > 0 || isSearching ? (
              <>
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <BellRing
                      className={`w-4 h-4 shrink-0 ${
                        paymentReminders.hasOverdue
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#1A73E8]'
                      }`}
                    />
                    <h3 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white truncate">
                      {isTe ? 'గిర్వీ & స్కీమ్ రిమైండర్లు' : 'Girvi & Scheme Reminders'}
                    </h3>
                    {paymentReminders.due.length > 0 && (
                      <span
                        className={`font-mono text-[11px] font-black px-2 py-0.5 rounded-lg tabular-nums shrink-0 ${
                          paymentReminders.hasOverdue
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#1A73E8] text-white'
                        }`}
                      >
                        {paymentReminders.due.length}
                      </span>
                    )}
                  </div>

                  {!isSearching && paymentReminders.totalUpcomingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowUpcomingReminders((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-extrabold text-slate-700 dark:text-slate-300 shrink-0"
                    >
                      <span>
                        {isTe
                          ? `రాబోయేవి (${paymentReminders.totalUpcomingCount})`
                          : `Upcoming (${paymentReminders.totalUpcomingCount})`}
                      </span>
                      {showUpcomingReminders ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {paymentReminders.due.length > 0 && (
                  <div className="space-y-2">
                    {paymentReminders.due.map(renderPaymentReminderCard)}
                  </div>
                )}

                {shouldShowUpcoming && paymentReminders.upcoming.length > 0 && (
                  <div className="space-y-2 pt-0.5">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
                      {isTe ? 'రాబోయే చెల్లింపు రిమైండర్లు' : 'Upcoming Payment Reminders'} (
                      {paymentReminders.upcoming.length})
                    </p>
                    {paymentReminders.upcoming.map(renderPaymentReminderCard)}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowUpcomingReminders((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 text-xs font-extrabold text-slate-800 dark:text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-[#1A73E8] shrink-0" />
                    <span className="truncate">
                      {isTe ? 'గిర్వీ & స్కీమ్ రిమైండర్లు' : 'Girvi & Scheme Reminders'}
                    </span>
                    <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#1A73E8] dark:text-blue-300 tabular-nums shrink-0">
                      {isTe
                        ? `${paymentReminders.totalUpcomingCount} రాబోయేవి`
                        : `${paymentReminders.totalUpcomingCount} upcoming`}
                    </span>
                  </span>
                  {showUpcomingReminders ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {showUpcomingReminders && (
                  <div className="space-y-2">
                    {paymentReminders.upcoming.map(renderPaymentReminderCard)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      {/* Customer Call Queue List */}
      {filteredQueue.length === 0 ? (
        visiblePaymentReminderCount === 0 ? (
          <EmptyState
            type="today_calls"
            language={language}
            onAction={onAddNewCustomer}
          />
        ) : null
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
