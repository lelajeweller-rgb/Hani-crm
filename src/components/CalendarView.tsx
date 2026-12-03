import React, { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  PhoneCall,
  Bell,
  BellRing,
  Clock,
  Search,
  X,
  UserPlus,
  ArrowLeft,
} from 'lucide-react';
import { Customer, Language } from '../types';
import { translations, COLORNOTE_PALETTES } from '../i18n/translations';
import { formatTime12h, getReminderStatus } from './ReminderSheetModal';
import { EmptyState } from './EmptyState';
import { SearchCustomerPreview } from './SearchCustomerPreview';
import { HighlightText } from './HighlightText';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';

interface CalendarViewProps {
  customers: Customer[];
  language: Language;
  syncStatus?: SyncStatus;
  onSelectCustomer: (customer: Customer) => void;
  onCallCustomer: (customer: Customer) => void;
  onOpenReminder: (customer: Customer) => void;
  onToggleArchive: (customerId: string) => void;
  onAddCustomerForDate: (dateIso: string) => void;
  onScheduleCustomerOnDate: (customerId: string, reminderIso: string) => void;
  onBackToCustomers?: () => void;
}

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_TE = ['ఆది', 'సోమ', 'మంగళ', 'బుధ', 'గురు', 'శుక్ర', 'శని'];

const CALENDAR_STRIP_BG: Record<string, string> = {
  yellow: 'bg-amber-200/90 border-amber-400 text-slate-950',
  green: 'bg-emerald-200/90 border-emerald-400 text-slate-950',
  blue: 'bg-sky-200/90 border-sky-400 text-slate-950',
  rose: 'bg-rose-200/90 border-rose-400 text-slate-950',
  purple: 'bg-purple-200/90 border-purple-400 text-slate-950',
  orange: 'bg-orange-200/90 border-orange-400 text-slate-950',
  cyan: 'bg-cyan-200/90 border-cyan-400 text-slate-950',
  amber: 'bg-yellow-200/90 border-yellow-400 text-slate-950',
};

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  customers,
  language,
  syncStatus = 'idle',
  onSelectCustomer,
  onCallCustomer,
  onOpenReminder,
  onToggleArchive: _onToggleArchive,
  onAddCustomerForDate,
  onScheduleCustomerOnDate,
  onBackToCustomers,
}) => {
  const t = translations[language];
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const [viewMonth, setViewMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedKey, setSelectedKey] = useState<string>(todayKey);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSchedulePickerOpen, setIsSchedulePickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.isArchived),
    [customers]
  );

  // Filter active customers by persistent search bar if entered
  const searchedActiveCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return activeCustomers;
    const digitsQ = q.replace(/\D/g, '');
    return activeCustomers.filter((c) => {
      const matchName = c.name.toLowerCase().includes(q);
      const matchAcc = (c.accountNumber || '').toLowerCase().includes(q);
      const cleanMobile = (c.mobile || '').replace(/\D/g, '');
      const matchMobile =
        (c.mobile || '').toLowerCase().includes(q) ||
        (digitsQ.length > 0 && cleanMobile.includes(digitsQ));
      return matchName || matchAcc || matchMobile;
    });
  }, [activeCustomers, searchQuery]);

  // Group customers by their reminder date (or created date if no reminder? In ColorNote Calendar, scheduled reminder/note dates appear on the grid)
  const customersByDate = useMemo(() => {
    const map = new Map<string, Customer[]>();
    for (const c of searchedActiveCustomers) {
      if (!c.reminderAt) continue;
      const dt = new Date(c.reminderAt);
      if (isNaN(dt.getTime())) continue;
      const key = toDateKey(dt);
      const list = map.get(key) || [];
      list.push(c);
      map.set(key, list);
    }
    // Sort each day's list by time
    for (const [k, list] of map.entries()) {
      list.sort(
        (a, b) =>
          new Date(a.reminderAt || 0).getTime() - new Date(b.reminderAt || 0).getTime()
      );
      map.set(k, list);
    }
    return map;
  }, [searchedActiveCustomers]);

  // Generate 6-week / 5-week calendar cells for viewMonth
  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const cells: { date: Date; key: string; inCurrentMonth: boolean }[] = [];

    // Leading days from previous month
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({ date: d, key: toDateKey(d), inCurrentMonth: false });
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ date: d, key: toDateKey(d), inCurrentMonth: true });
    }

    // Trailing days to complete row of 7
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(year, month + 1, day);
      cells.push({ date: d, key: toDateKey(d), inCurrentMonth: false });
    }

    return cells;
  }, [viewMonth]);

  const monthTitle = useMemo(() => {
    return viewMonth.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewMonth, language]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedKey.split('-').map(Number);
    return new Date(y, m - 1, d, 10, 0, 0, 0);
  }, [selectedKey]);

  const selectedDateFormatted = useMemo(() => {
    return selectedDateObj.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedDateObj, language]);

  const selectedDayCustomers = customersByDate.get(selectedKey) || [];

  const pickerFilteredCustomers = useMemo(() => {
    const q = pickerSearch.toLowerCase().trim();
    if (!q) return activeCustomers;
    return activeCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.accountNumber || '').toLowerCase().includes(q) ||
        c.mobile.includes(q)
    );
  }, [activeCustomers, pickerSearch]);

  const handlePrevMonth = () => {
    setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1));
  };

  const handleJumpToday = () => {
    const now = new Date();
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedKey(toDateKey(now));
  };

  const weekdays = language === 'te' ? WEEKDAYS_TE : WEEKDAYS_EN;

  return (
    <div className="pb-28 space-y-3">
      {/* Persistent Sticky Search Bar */}
      <div className="sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md pt-3 pb-2.5 -mx-3 px-3 sm:-mx-5 sm:px-5 border-b border-slate-200/80 dark:border-slate-800">
        <SearchCustomerPreview
          query={searchQuery}
          matches={searchedActiveCustomers}
          language={language}
          onSelectCustomer={onSelectCustomer}
        />
        <div className="flex items-center gap-2">
          {onBackToCustomers && (
            <button
              type="button"
              onClick={onBackToCustomers}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs shadow-xs hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all min-h-[42px]"
              aria-label={t.back}
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{t.customers}</span>
            </button>
          )}
          <div className="relative flex-1 min-w-0">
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
      </div>

      {/* ColorNote Style Monthly Calendar Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs overflow-hidden">
        {/* Month Navigation Bar */}
        <div className="px-3 sm:px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-xl hover:bg-slate-800 active:scale-95 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="font-extrabold text-sm sm:text-base tracking-tight px-1">
              {monthTitle}
            </h2>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-xl hover:bg-slate-800 active:scale-95 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleJumpToday}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition-colors min-h-[34px]"
          >
            {t.todayBtn}
          </button>
        </div>

        {/* Weekday Header Row (Classic ColorNote: Sun in Red, Sat in Blue) */}
        <div className="grid grid-cols-7 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
          {weekdays.map((day, idx) => (
            <div
              key={day}
              className={`py-2 text-center text-[11px] sm:text-xs font-extrabold ${
                idx === 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : idx === 6
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {day}
            </div>
          ))}
        </div>

        {/* 7-Column ColorNote Calendar Grid */}
        <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          {calendarDays.map(({ date, key, inCurrentMonth }) => {
            const dayItems = customersByDate.get(key) || [];
            const isToday = key === todayKey;
            const isSelected = key === selectedKey;
            const dayOfWeek = date.getDay();

            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedKey(key)}
                className={`min-h-[76px] sm:min-h-[92px] p-1 flex flex-col items-stretch text-left transition-colors relative ${
                  !inCurrentMonth
                    ? 'bg-slate-50/70 dark:bg-slate-950/50 opacity-50'
                    : isSelected
                    ? 'bg-amber-50/80 dark:bg-amber-950/30 ring-2 ring-inset ring-amber-500'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                {/* Date Number */}
                <div className="flex items-center justify-between px-0.5 mb-0.5">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono tabular-nums ${
                      isToday
                        ? 'bg-[#1A73E8] text-white font-extrabold'
                        : dayOfWeek === 0
                        ? 'text-rose-600 dark:text-rose-400 font-bold'
                        : dayOfWeek === 6
                        ? 'text-sky-600 dark:text-sky-400 font-bold'
                        : 'text-slate-800 dark:text-slate-200 font-bold'
                    }`}
                  >
                    {date.getDate()}
                  </span>
                  {dayItems.length > 2 && (
                    <span className="text-[10px] font-mono font-bold text-slate-500">
                      +{dayItems.length - 2}
                    </span>
                  )}
                </div>

                {/* ColorNote Sticky Note Bars inside the Day Cell */}
                <div className="space-y-0.5 overflow-hidden flex-1">
                  {dayItems.slice(0, 2).map((item) => {
                    const stripClass =
                      CALENDAR_STRIP_BG[item.color] || CALENDAR_STRIP_BG.yellow;
                    return (
                      <div
                        key={item.id}
                        className={`px-1 py-0.5 rounded-[4px] border-l-2 text-[10px] sm:text-[11px] font-extrabold leading-tight truncate ${stripClass}`}
                      >
                        {item.name}
                      </div>
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Date Details & Actions (ColorNote Day Agenda) */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between gap-2 flex-wrap px-1">
          <div>
            <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
              {selectedDateFormatted}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.customersOnDate}:{' '}
              <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {selectedDayCustomers.length}
              </strong>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsSchedulePickerOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1A73E8] hover:bg-blue-700 text-white font-bold text-xs shadow-xs active:scale-95 transition-all min-h-[38px]"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{t.scheduleCustomer}</span>
            </button>

            <button
              type="button"
              onClick={() => onAddCustomerForDate(selectedDateObj.toISOString())}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-xs active:scale-95 transition-all min-h-[38px]"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{t.addNew}</span>
            </button>
          </div>
        </div>

        {/* Date-wise Customer Tiles */}
        {selectedDayCustomers.length === 0 ? (
          <EmptyState
            type="calendar"
            language={language}
            onAction={() => onAddCustomerForDate(selectedDateObj.toISOString())}
          />
        ) : (
          <div className="space-y-2.5">
            {selectedDayCustomers.map((c) => {
              const palette = COLORNOTE_PALETTES[c.color] || COLORNOTE_PALETTES.yellow;
              const reminderStatus = getReminderStatus(c.reminderAt);

              return (
                <div
                  key={c.id}
                  onClick={() => onSelectCustomer(c)}
                  className={`colornote-card rounded-2xl border ${palette.border} ${palette.bg} px-3.5 sm:px-4 py-3 cursor-pointer space-y-2`}
                >
                  {/* Full-width Bold Name + Right-Side Account Number */}
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="font-extrabold text-base sm:text-lg text-black tracking-tight truncate">
                      <HighlightText text={c.name} query={searchQuery} />
                    </h4>
                    {c.accountNumber && (
                      <span className="font-mono text-xs sm:text-sm font-semibold text-amber-900 shrink-0 tabular-nums">
                        {t.accountNoShort}:{' '}
                        <HighlightText
                          text={c.accountNumber}
                          query={searchQuery}
                          isNumericCode
                        />
                      </span>
                    )}
                  </div>

                  {/* Bottom Row: Time/Mobile on Left + Action Buttons on Right */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs text-slate-700 truncate">
                        <span className="font-mono font-medium text-slate-800 tabular-nums">
                          <HighlightText text={c.mobile} query={searchQuery} isPhone />
                        </span>
                        {c.address && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate text-slate-600">{c.address}</span>
                          </>
                        )}
                      </div>

                      {c.reminderAt && (
                        <div
                          className={`inline-flex items-center gap-1 text-xs font-bold ${
                            reminderStatus === 'overdue'
                              ? 'text-rose-700'
                              : 'text-[#1A73E8]'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span className="tabular-nums">
                            {formatTime12h(new Date(c.reminderAt))}
                          </span>
                          {c.reminderNote && (
                            <span className="text-slate-600 font-normal truncate max-w-[150px]">
                              — {c.reminderNote}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenReminder(c);
                        }}
                        className="p-2 rounded-xl bg-[#1A73E8] text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
                        title={t.setFollowupReminder}
                      >
                        <BellRing className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCallCustomer(c);
                        }}
                        className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
                        title={t.callNow}
                      >
                        <PhoneCall className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal to Quickly Schedule an Existing Customer onto Selected Calendar Date */}
      {isSchedulePickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md max-h-[80vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-sm sm:text-base">
                  {t.selectCustomerToSchedule}
                </h4>
                <p className="text-xs text-amber-300 mt-0.5">{selectedDateFormatted}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsSchedulePickerOpen(false);
                  setPickerSearch('');
                }}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 dark:border-slate-800">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="p-3 overflow-y-auto space-y-2 flex-1">
              {pickerFilteredCustomers.map((c) => {
                const palette = COLORNOTE_PALETTES[c.color] || COLORNOTE_PALETTES.yellow;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      const target = new Date(selectedDateObj);
                      target.setHours(10, 0, 0, 0);
                      onScheduleCustomerOnDate(c.id, target.toISOString());
                      setIsSchedulePickerOpen(false);
                      setPickerSearch('');
                    }}
                    className={`w-full text-left rounded-xl border ${palette.border} ${palette.bg} px-3.5 py-2.5 flex items-center justify-between gap-2 hover:brightness-97 transition-all`}
                  >
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm sm:text-base text-black truncate">
                        {c.name}
                      </p>
                      <p className="text-xs font-mono text-slate-700">
                        {c.mobile}
                        {c.accountNumber ? ` · ${t.accountNoShort}: ${c.accountNumber}` : ''}
                      </p>
                    </div>
                    <UserPlus className="w-4 h-4 text-[#1A73E8] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
