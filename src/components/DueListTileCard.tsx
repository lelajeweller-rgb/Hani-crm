import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Clock,
  Edit3,
  Menu,
  PhoneCall,
  Trash2,
} from 'lucide-react';
import { Customer, DueListItem, Language } from '../types';
import { translations } from '../i18n/translations';
import { HighlightText } from './HighlightText';
import {
  DueInterestBreakdown,
  formatCurrencyINR,
  formatSlashDate,
} from '../utils/dueInterest';

interface DueListTileCardProps {
  item: DueListItem;
  customer?: Customer | null;
  displayName: string;
  breakdown: DueInterestBreakdown;
  language: Language;
  searchQuery?: string;
  onTogglePaid: (itemId: string) => void;
  onEdit: (item: DueListItem) => void;
  onDelete: (item: DueListItem) => void;
  onCallCustomer?: (customer: Customer) => void;
  hideCustomerHeaderName?: boolean;
}

export const DueListTileCard: React.FC<DueListTileCardProps> = ({
  item,
  customer,
  displayName,
  breakdown,
  language,
  searchQuery = '',
  onTogglePaid,
  onEdit,
  onDelete,
  onCallCustomer,
  hideCustomerHeaderName = false,
}) => {
  const t = translations[language];
  const isTe = language === 'te';
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const hasInterest = Number(item.interestRate) > 0;
  const isOverdue = !item.isPaid && breakdown.dueStatus === 'overdue';
  const isDueToday = !item.isPaid && breakdown.dueStatus === 'due_today';

  const formatRateText = () => {
    const rateVal = Number(item.interestRate);
    if (item.ratePeriod === 'monthly') {
      if (isTe) return `${rateVal} రూపాయలు`;
      return `${rateVal} ${rateVal === 1 ? 'rupee' : 'rupees'}`;
    }
    if (isTe) return `${rateVal}% వార్షికం`;
    return `${rateVal} percentage`;
  };

  const renderDueBadge = () => {
    if (item.isPaid) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          <Check className="w-3 h-3" />
          {t.paidBadge}
        </span>
      );
    }
    if (breakdown.dueStatus === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          <Clock className="w-3 h-3" />
          {t.overdueBadge}
          {breakdown.daysUntilDue !== null ? ` (${Math.abs(breakdown.daysUntilDue)}d)` : ''}
        </span>
      );
    }
    if (breakdown.dueStatus === 'due_today') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-200 text-amber-950 dark:bg-amber-900/60 dark:text-amber-200">
          <Clock className="w-3 h-3" />
          {t.dueTodayBadge}
        </span>
      );
    }
    if (breakdown.dueStatus === 'upcoming') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
          {t.upcomingDueBadge}
        </span>
      );
    }
    return null;
  };

  const cardContainerClass = item.isPaid
    ? 'bg-emerald-50/40 dark:bg-slate-900 border-emerald-300 dark:border-emerald-800'
    : isOverdue
    ? 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-800'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700';

  const headerTitle = hideCustomerHeaderName
    ? hasInterest
      ? t.withInterestOpt
      : t.noInterestOpt
    : displayName;

  return (
    <div
      className={`relative rounded-xl border shadow-sm px-3.5 py-3 space-y-2 transition-all ${cardContainerClass}`}
    >
      {/* Top Row: Customer Name (Left) | Lend ↑ + ≡ Tile Menu (Right) */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-sky-200 dark:border-slate-700">
        <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
          <button
            type="button"
            onClick={() => onTogglePaid(item.id)}
            aria-label={item.isPaid ? t.markPendingAction : t.markPaidAction}
            title={item.isPaid ? t.markPendingAction : t.markPaidAction}
            className={`w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
              item.isPaid
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white dark:bg-slate-800 border-slate-400 dark:border-slate-500 hover:border-emerald-600'
            }`}
          >
            {item.isPaid && <Check className="w-3 h-3 stroke-[3]" />}
          </button>

          <h4
            className={`font-extrabold text-[15px] text-slate-950 dark:text-white truncate ${
              item.isPaid ? 'line-through opacity-70' : ''
            }`}
          >
            {searchQuery && !hideCustomerHeaderName ? (
              <HighlightText text={headerTitle} query={searchQuery} />
            ) : (
              headerTitle
            )}
          </h4>

          {!hideCustomerHeaderName && customer?.accountNumber && (
            <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
              {searchQuery ? (
                <HighlightText
                  text={customer.accountNumber}
                  query={searchQuery}
                  isNumericCode
                />
              ) : (
                customer.accountNumber
              )}
            </span>
          )}
        </div>

        {/* Right: Green Lend ↑ + Navy ≡ Menu */}
        <div className="flex items-center gap-2 shrink-0 relative" ref={menuRef}>
          <span
            className={`inline-flex items-center gap-0.5 text-xs font-extrabold ${
              item.isPaid
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[#047857] dark:text-emerald-400'
            }`}
          >
            <span>{item.isPaid ? t.paidBadge : t.lendTag}</span>
            {!item.isPaid && (
              <span className="w-4 h-4 rounded-full bg-[#047857] text-white inline-flex items-center justify-center">
                <ArrowUp className="w-3 h-3 stroke-[3]" />
              </span>
            )}
          </span>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Tile menu"
            className="p-1 rounded-lg text-[#0D3B8E] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[28px] min-w-[28px] flex items-center justify-center"
          >
            <Menu className="w-5 h-5 stroke-[2.5]" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-8 z-30 w-44 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-1 text-slate-900 dark:text-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTogglePaid(item.id);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{item.isPaid ? t.markPendingAction : t.markPaidAction}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onEdit(item);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>{t.editDueItem}</span>
              </button>

              {customer?.mobile && onCallCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onCallCustomer(customer);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{t.callNow}</span>
                </button>
              )}

              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(item);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.deleteReminder}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Body Grid (With Interest vs No Interest) */}
      {hasInterest ? (
        <div className="space-y-1.5 text-[13px] text-slate-800 dark:text-slate-200">
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.amountFieldLabel}:{' '}
              </span>
              <span
                className={`font-extrabold italic tabular-nums text-slate-950 dark:text-white ${
                  item.isPaid ? 'line-through opacity-70' : ''
                }`}
              >
                {formatCurrencyINR(item.amount)}
              </span>
            </div>

            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.interestRateFieldLabel}:{' '}
              </span>
              <span className="font-extrabold italic text-slate-950 dark:text-white">
                {formatRateText()}
              </span>
            </div>

            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.givenDateFieldLabel}:{' '}
              </span>
              <span className="font-extrabold italic tabular-nums text-slate-950 dark:text-white">
                {formatSlashDate(item.startDate)}
              </span>
            </div>

            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.interestAmtFieldLabel}:{' '}
              </span>
              <span className="font-extrabold italic tabular-nums text-slate-950 dark:text-white">
                {formatCurrencyINR(breakdown.interestAmount)}
              </span>
            </div>
          </div>

          <div className="text-center pt-0.5">
            <span className="font-medium text-slate-600 dark:text-slate-400">
              {t.totalTimeFieldLabel}:{' '}
            </span>
            <span className="font-extrabold italic text-slate-950 dark:text-white">
              {breakdown.calendarDurationLabel}
            </span>
          </div>

          {(item.dueDate || item.isPaid) && (
            <div className="flex items-center justify-center gap-2 flex-wrap text-xs">
              {item.dueDate && (
                <span
                  className={`font-bold ${
                    isOverdue
                      ? 'text-rose-700 dark:text-rose-400'
                      : isDueToday
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.dueDateShortLabel}:{' '}
                  <span className="italic font-extrabold tabular-nums">
                    {formatSlashDate(item.dueDate)}
                  </span>
                </span>
              )}
              {renderDueBadge()}
            </div>
          )}
        </div>
      ) : (
        /* No Interest Mode: Clean Principal + Given Date + Prominent Due Date */
        <div className="space-y-1.5 text-[13px] text-slate-800 dark:text-slate-200">
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 items-center">
            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.amountFieldLabel}:{' '}
              </span>
              <span
                className={`font-extrabold italic tabular-nums text-slate-950 dark:text-white ${
                  item.isPaid ? 'line-through opacity-70' : ''
                }`}
              >
                {formatCurrencyINR(item.amount)}
              </span>
            </div>

            <div className="min-w-0 flex items-center justify-end gap-1.5 flex-wrap">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {t.noInterestOpt}
              </span>
              {renderDueBadge()}
            </div>

            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.givenDateFieldLabel}:{' '}
              </span>
              <span className="font-extrabold italic tabular-nums text-slate-950 dark:text-white">
                {formatSlashDate(item.startDate)}
              </span>
            </div>

            <div className="min-w-0 truncate text-right">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                {t.dueDateShortLabel}:{' '}
              </span>
              <span
                className={`font-extrabold italic tabular-nums ${
                  isOverdue
                    ? 'text-rose-700 dark:text-rose-400'
                    : isDueToday
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-950 dark:text-white'
                }`}
              >
                {item.dueDate ? formatSlashDate(item.dueDate) : '—'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Optional Note Line */}
      {item.note && (
        <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 text-center break-words">
          {item.note}
        </p>
      )}

      {/* Bottom Lime-Green Highlight Total Strip */}
      <div
        className={`rounded-lg py-1.5 px-3 text-center text-sm ${
          item.isPaid
            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
            : 'bg-[#DCF79A] dark:bg-lime-900/45 text-slate-950 dark:text-lime-100'
        }`}
      >
        <span className="font-semibold">{t.totalAmountFieldLabel}: </span>
        <span className="font-extrabold italic tabular-nums">
          {formatCurrencyINR(breakdown.totalDue)}
        </span>
      </div>
    </div>
  );
};
