import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calendar, X } from 'lucide-react';
import {
  Customer,
  DueListItem,
  InterestCalcMode,
  InterestRatePeriod,
  Language,
} from '../types';
import { translations } from '../i18n/translations';
import { getTodayDateKey } from '../services/storage';
import {
  computeInterestBreakdown,
  formatCurrencyINR,
  formatSlashDate,
} from '../utils/dueInterest';

interface DueItemFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (item: DueListItem, isEdit: boolean) => void;
  customers: Customer[];
  lockedCustomer?: Customer | null;
  editingItem?: DueListItem | null;
  initialInterestMode?: 'interest' | 'no_interest';
  asOfDateKey: string;
  language: Language;
  getNextDueItemId: () => string;
}

export const DueItemFormModal: React.FC<DueItemFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  customers,
  lockedCustomer = null,
  editingItem = null,
  initialInterestMode = 'interest',
  asOfDateKey,
  language,
  getNextDueItemId,
}) => {
  const t = translations[language];
  const isTe = language === 'te';
  const todayKey = getTodayDateKey();

  const sortedCustomers = useMemo(() => {
    return [...customers]
      .filter((c) => !c.isArchived)
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [customers]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const [hasInterest, setHasInterest] = useState<boolean>(true);
  const [formCustomerId, setFormCustomerId] = useState<string>('');
  const [formCustomName, setFormCustomName] = useState<string>('');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formRate, setFormRate] = useState<string>('2');
  const [formPeriod, setFormPeriod] = useState<InterestRatePeriod>('monthly');
  const [formCalcMode, setFormCalcMode] = useState<InterestCalcMode>('simple');
  const [formStartDate, setFormStartDate] = useState<string>(todayKey);
  const [formDueDate, setFormDueDate] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      const linkedExists =
        editingItem.customerId !== 'custom' && customerMap.has(editingItem.customerId);
      const itemHasInterest = Number(editingItem.interestRate) > 0;
      setHasInterest(itemHasInterest);
      setFormCustomerId(
        lockedCustomer
          ? lockedCustomer.id
          : linkedExists
          ? editingItem.customerId
          : 'custom'
      );
      setFormCustomName(
        lockedCustomer ? '' : linkedExists ? '' : editingItem.customerName
      );
      setFormAmount(String(editingItem.amount));
      setFormRate(itemHasInterest ? String(editingItem.interestRate) : '2');
      setFormPeriod(editingItem.ratePeriod);
      setFormCalcMode(editingItem.calcMode);
      setFormStartDate(editingItem.startDate);
      setFormDueDate(editingItem.dueDate || '');
      setFormNote(editingItem.note || '');
      setFormError(null);
    } else {
      const firstCust = sortedCustomers[0] || customers[0] || null;
      setHasInterest(initialInterestMode === 'interest');
      setFormCustomerId(
        lockedCustomer ? lockedCustomer.id : firstCust ? firstCust.id : 'custom'
      );
      setFormCustomName('');
      setFormAmount('');
      setFormRate('2');
      setFormPeriod('monthly');
      setFormCalcMode('simple');
      setFormStartDate(todayKey);
      setFormDueDate('');
      setFormNote('');
      setFormError(null);
    }
  }, [
    isOpen,
    editingItem,
    lockedCustomer,
    initialInterestMode,
    customerMap,
    sortedCustomers,
    customers,
    todayKey,
  ]);

  const livePreview = useMemo(() => {
    const amt = Number(formAmount);
    const rate = hasInterest ? Number(formRate) : 0;
    return computeInterestBreakdown(
      {
        amount: Number.isFinite(amt) && amt > 0 ? amt : 0,
        interestRate:
          hasInterest && Number.isFinite(rate) && rate >= 0 ? Math.min(100, rate) : 0,
        ratePeriod: formPeriod,
        calcMode: formCalcMode,
        startDate: formStartDate || todayKey,
        dueDate: formDueDate || '',
        isPaid: false,
        paidAt: '',
      },
      asOfDateKey || todayKey,
      language
    );
  }, [
    formAmount,
    hasInterest,
    formRate,
    formPeriod,
    formCalcMode,
    formStartDate,
    formDueDate,
    asOfDateKey,
    todayKey,
    language,
  ]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const isCustom = !lockedCustomer && (formCustomerId === 'custom' || !formCustomerId);
    const selectedCust = lockedCustomer || (!isCustom ? customerMap.get(formCustomerId) : null);
    const resolvedName = lockedCustomer
      ? lockedCustomer.name
      : isCustom
      ? formCustomName.trim()
      : selectedCust?.name || formCustomName.trim();

    if (!resolvedName) {
      setFormError(
        isTe
          ? 'దయచేసి కస్టమర్‌ను ఎంచుకోండి లేదా పేరు నమోదు చేయండి.'
          : 'Please select a customer or enter a customer name.'
      );
      return;
    }

    const parsedAmount = Number(formAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 1000000000) {
      setFormError(
        isTe
          ? 'సరైన అసలు మొత్తం నమోదు చేయండి.'
          : 'Please enter a valid positive principal amount.'
      );
      return;
    }

    const parsedRate = hasInterest ? Number(formRate) : 0;
    if (
      hasInterest &&
      (!Number.isFinite(parsedRate) || parsedRate <= 0 || parsedRate > 100)
    ) {
      setFormError(
        isTe
          ? 'వడ్డీ రేటు 0 కంటే ఎక్కువ మరియు 100% లోపు ఉండాలి.'
          : 'Interest rate must be greater than 0 and up to 100%.'
      );
      return;
    }

    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(formStartDate)) {
      setFormError(
        isTe ? 'సరైన ప్రారంభ తేదీ ఎంచుకోండి.' : 'Please choose a valid start date.'
      );
      return;
    }

    if (formDueDate && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(formDueDate)) {
      setFormError(
        isTe ? 'సరైన గడువు తేదీ ఎంచుకోండి.' : 'Please choose a valid due date.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const resolvedCustomerId = lockedCustomer
      ? lockedCustomer.id
      : isCustom
      ? 'custom'
      : formCustomerId;

    const saved: DueListItem = editingItem
      ? {
          ...editingItem,
          customerId: resolvedCustomerId,
          customerName: resolvedName.slice(0, 120),
          amount: Math.round(parsedAmount * 100) / 100,
          interestRate: hasInterest ? Math.round(parsedRate * 1000) / 1000 : 0,
          ratePeriod: formPeriod,
          calcMode: formCalcMode,
          startDate: formStartDate,
          dueDate: formDueDate || '',
          note: formNote.trim().slice(0, 300),
          updatedAt: nowIso,
        }
      : {
          id: getNextDueItemId(),
          customerId: resolvedCustomerId,
          customerName: resolvedName.slice(0, 120),
          amount: Math.round(parsedAmount * 100) / 100,
          interestRate: hasInterest ? Math.round(parsedRate * 1000) / 1000 : 0,
          ratePeriod: formPeriod,
          calcMode: formCalcMode,
          startDate: formStartDate,
          dueDate: formDueDate || '',
          isPaid: false,
          paidAt: '',
          note: formNote.trim().slice(0, 300),
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    onSave(saved, Boolean(editingItem));
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-3.5 my-auto"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-base text-slate-950 dark:text-white">
            {editingItem ? t.editDueItem : t.addDueItem}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {formError && (
          <div className="rounded-xl px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Customer Name (Locked or Picker) */}
          {lockedCustomer ? (
            <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  {t.customerName}
                </p>
                <p className="text-sm font-extrabold text-slate-950 dark:text-white truncate">
                  {lockedCustomer.name}
                  {lockedCustomer.accountNumber
                    ? ` (A/c-${lockedCustomer.accountNumber})`
                    : ''}
                </p>
              </div>
              {lockedCustomer.mobile && (
                <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
                  {lockedCustomer.mobile}
                </span>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                  {t.customerName}
                </label>
                <select
                  value={formCustomerId}
                  onChange={(e) => setFormCustomerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                >
                  {sortedCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.accountNumber ? ` (A/c-${c.accountNumber})` : ''}
                      {c.mobile ? ` · ${c.mobile}` : ''}
                    </option>
                  ))}
                  <option value="custom">{t.customCustomerOption}</option>
                </select>
              </div>

              {formCustomerId === 'custom' && (
                <div>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={formCustomName}
                    onChange={(e) => setFormCustomName(e.target.value)}
                    placeholder={
                      isTe ? 'కస్టమర్ పేరు రాయండి...' : 'Enter customer name...'
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                  />
                </div>
              )}
            </>
          )}

          {/* Interest vs No Interest Toggle */}
          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setHasInterest(true);
                if (!formRate || Number(formRate) <= 0) setFormRate('2');
              }}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors min-h-[36px] ${
                hasInterest
                  ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.withInterestOpt}
            </button>
            <button
              type="button"
              onClick={() => setHasInterest(false)}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors min-h-[36px] ${
                !hasInterest
                  ? 'bg-slate-900 text-lime-300 dark:bg-lime-500 dark:text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.noInterestOpt}
            </button>
          </div>

          {/* Amount (+ Rate if With Interest) */}
          <div className={hasInterest ? 'grid grid-cols-2 gap-2.5' : ''}>
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                {t.principalLabel}
              </label>
              <input
                type="number"
                required
                min="0.01"
                max="1000000000"
                step="any"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="10000"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-extrabold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
              />
            </div>

            {hasInterest && (
              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                  {t.interestRateLabel}
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  max="100"
                  step="any"
                  value={formRate}
                  onChange={(e) => setFormRate(e.target.value)}
                  placeholder="2"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-extrabold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                />
              </div>
            )}
          </div>

          {/* Interest Controls (hidden when No Interest is chosen) */}
          {hasInterest && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setFormPeriod('monthly')}
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
                      formPeriod === 'monthly'
                        ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.ratePeriodMonthly}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormPeriod('annual')}
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
                      formPeriod === 'annual'
                        ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.ratePeriodAnnual}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setFormCalcMode('simple')}
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
                      formCalcMode === 'simple'
                        ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isTe ? 'సాధారణ' : 'Simple'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormCalcMode('compound')}
                    className={`py-1.5 rounded-lg text-[11px] font-extrabold ${
                      formCalcMode === 'compound'
                        ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isTe ? 'చక్రవడ్డీ' : 'Compound'}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(formPeriod === 'monthly'
                  ? ['1', '1.5', '2', '3']
                  : ['12', '18', '24', '36']
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFormRate(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
                      formRate === preset
                        ? 'bg-amber-100 border-amber-400 text-amber-950 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {preset}
                    {formPeriod === 'monthly' ? (isTe ? ' రు.' : ' rs') : '%'}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Given Date & Due Date */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                <Calendar className="w-3.5 h-3.5 inline mr-1" />
                {t.startDateLabel}
              </label>
              <input
                type="date"
                required
                value={formStartDate}
                onChange={(e) => setFormStartDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-950 dark:text-white min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                {hasInterest ? t.dueDateLabel : t.dueDateShortLabel}
              </label>
              <input
                type="date"
                value={formDueDate}
                onChange={(e) => setFormDueDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-950 dark:text-white min-h-[40px]"
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <input
              type="text"
              maxLength={300}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder={t.particularsPlaceholder}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[40px]"
            />
          </div>

          {/* Live Summary Preview */}
          {hasInterest ? (
            <div className="rounded-xl bg-[#DCF79A]/70 dark:bg-slate-800 border border-lime-300 dark:border-lime-700/50 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-800 dark:text-lime-300">
                <span>{t.liveInterestPreview}</span>
                <span>{livePreview.calendarDurationLabel}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-lime-400/40 dark:border-slate-700 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                    {t.amountFieldLabel}
                  </p>
                  <p className="font-mono font-extrabold text-slate-950 dark:text-white">
                    {formatCurrencyINR(Number(formAmount) || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-amber-800 dark:text-amber-400">
                    {t.interestAmtFieldLabel}
                  </p>
                  <p className="font-mono font-extrabold text-amber-950 dark:text-amber-300">
                    +{formatCurrencyINR(livePreview.interestAmount)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-bold text-emerald-800 dark:text-lime-400">
                    {t.totalAmountFieldLabel}
                  </p>
                  <p className="font-mono font-extrabold text-slate-950 dark:text-lime-200">
                    {formatCurrencyINR(livePreview.totalDue)}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#DCF79A]/75 dark:bg-slate-800 border border-lime-300 dark:border-lime-700/50 p-3 flex items-center justify-between gap-2 text-xs">
              <div>
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                  {t.noInterestOpt} · {t.dueDateShortLabel}
                </p>
                <p className="font-extrabold text-slate-950 dark:text-white">
                  {formDueDate ? formatSlashDate(formDueDate) : '—'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                  {t.totalAmountFieldLabel}
                </p>
                <p className="font-mono text-sm font-extrabold text-slate-950 dark:text-lime-200">
                  {formatCurrencyINR(Number(formAmount) || 0)}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-sm min-h-[44px]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 text-amber-300 font-extrabold text-sm min-h-[44px]"
            >
              {t.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
