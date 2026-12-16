import React, { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Plus,
  Search,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  FileText,
  FileSpreadsheet,
  Edit3,
  Trash2,
  Check,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { Customer, Language, LedgerEntry, LedgerEntryType } from '../types';
import { translations } from '../i18n/translations';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { HighlightText } from './HighlightText';
import { getTodayDateKey } from '../services/storage';
import {
  buildCustomerBalanceSummaries,
  buildDatedLedgerRows,
  exportLedgerSheetToCsv,
  exportLedgerSheetToExcel,
  formatCurrencyINR,
  formatDisplayDate,
} from '../utils/ledgerExport';
import { getDownloadErrorMessage } from '../utils/fileDownload';

interface LedgerViewProps {
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  language: Language;
  syncStatus?: SyncStatus;
  onSaveLedgerEntry: (entry: LedgerEntry) => void;
  onDeleteLedgerEntry: (entryId: string) => void;
  getNextEntryId: () => string;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  customers,
  ledgerEntries,
  language,
  syncStatus = 'idle',
  onSaveLedgerEntry,
  onDeleteLedgerEntry,
  getNextEntryId,
}) => {
  const t = translations[language];
  const isTe = language === 'te';

  const [subTab, setSubTab] = useState<'balances' | 'sheet'>('balances');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [showArchivedCustomers, setShowArchivedCustomers] = useState<boolean>(false);

  // Add / Edit entry modal state
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);
  const [formCustomerId, setFormCustomerId] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(getTodayDateKey());
  const [formType, setFormType] = useState<LedgerEntryType>('debit');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<LedgerEntry | null>(null);

  // Notice toast
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(
    null
  );

  const showNotice = (text: string, tone: 'success' | 'error' = 'success') => {
    setNotice({ text, tone });
    window.setTimeout(() => setNotice(null), 3000);
  };

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const visibleCustomers = useMemo(() => {
    const base = showArchivedCustomers
      ? customers
      : customers.filter((c) => !c.isArchived);
    return [...base].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [customers, showArchivedCustomers]);

  const selectedCustomer =
    selectedCustomerId !== 'all' ? customerMap.get(selectedCustomerId) || null : null;

  // All entries scoped by customer filter (before date/search filter, to compute opening balance)
  const customerScopedEntries = useMemo(() => {
    if (selectedCustomerId === 'all') return ledgerEntries;
    return ledgerEntries.filter((e) => e.customerId === selectedCustomerId);
  }, [ledgerEntries, selectedCustomerId]);

  // Opening balance for entries strictly before `fromDate`
  const openingBalance = useMemo(() => {
    if (!fromDate) return 0;
    let total = 0;
    for (const e of customerScopedEntries) {
      if (e.date < fromDate) {
        total += e.type === 'debit' ? e.amount : -e.amount;
      }
    }
    return Math.round(total * 100) / 100;
  }, [customerScopedEntries, fromDate]);

  // Entries filtered by customer, date range, and search query
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customerScopedEntries.filter((e) => {
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      if (!q) return true;
      const cust = customerMap.get(e.customerId);
      const nameMatch = (cust?.name || '').toLowerCase().includes(q);
      const accMatch = (cust?.accountNumber || '').toLowerCase().includes(q);
      const mobileMatch = (cust?.mobile || '').toLowerCase().includes(q);
      const noteMatch = (e.note || '').toLowerCase().includes(q);
      const dateMatch = e.date.includes(q);
      return nameMatch || accMatch || mobileMatch || noteMatch || dateMatch;
    });
  }, [customerScopedEntries, fromDate, toDate, searchQuery, customerMap]);

  // Customer summaries (built across date-filtered entries so sheet/summary stay aligned)
  const dateFilteredEntriesForSummary = useMemo(() => {
    return ledgerEntries.filter((e) => {
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      return true;
    });
  }, [ledgerEntries, fromDate, toDate]);

  const customerSummaries = useMemo(() => {
    const allSummaries = buildCustomerBalanceSummaries(
      visibleCustomers,
      dateFilteredEntriesForSummary
    );
    const q = searchQuery.trim().toLowerCase();
    const filtered = allSummaries.filter((item) => {
      if (selectedCustomerId !== 'all' && item.customer.id !== selectedCustomerId) {
        return false;
      }
      if (!q) return true;
      return (
        item.customer.name.toLowerCase().includes(q) ||
        (item.customer.accountNumber || '').toLowerCase().includes(q) ||
        (item.customer.mobile || '').toLowerCase().includes(q)
      );
    });
    // Sort customers with active balances/entries to top, then pinned, then name
    return filtered.sort((a, b) => {
      const aHas = a.entryCount > 0 ? 1 : 0;
      const bHas = b.entryCount > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if (Math.abs(a.netBalance) !== Math.abs(b.netBalance)) {
        return Math.abs(b.netBalance) - Math.abs(a.netBalance);
      }
      return a.customer.name.localeCompare(b.customer.name);
    });
  }, [visibleCustomers, dateFilteredEntriesForSummary, searchQuery, selectedCustomerId]);

  const datedRows = useMemo(() => {
    // Only apply opening balance when no text search splits continuity
    const effectiveOpening = searchQuery.trim() ? 0 : openingBalance;
    return buildDatedLedgerRows(filteredEntries, customerMap, effectiveOpening);
  }, [filteredEntries, customerMap, openingBalance, searchQuery]);

  // Overall KPI totals matching current filter
  const totals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const e of filteredEntries) {
      if (e.type === 'debit') debit += e.amount;
      else credit += e.amount;
    }
    const baseOpening = searchQuery.trim() ? 0 : openingBalance;
    const net = baseOpening + debit - credit;
    return {
      debit: Math.round(debit * 100) / 100,
      credit: Math.round(credit * 100) / 100,
      net: Math.round(net * 100) / 100,
    };
  }, [filteredEntries, openingBalance, searchQuery]);

  const openNewEntryModal = (preselectedCustId?: string, presetType: LedgerEntryType = 'debit') => {
    const fallbackCust =
      preselectedCustId ||
      (selectedCustomerId !== 'all' ? selectedCustomerId : visibleCustomers[0]?.id || customers[0]?.id || '');
    setEditingEntry(null);
    setFormCustomerId(fallbackCust);
    setFormDate(getTodayDateKey());
    setFormType(presetType);
    setFormAmount('');
    setFormNote('');
    setFormError(null);
    setIsEntryModalOpen(true);
  };

  const openEditEntryModal = (entry: LedgerEntry) => {
    setEditingEntry(entry);
    setFormCustomerId(entry.customerId);
    setFormDate(entry.date);
    setFormType(entry.type);
    setFormAmount(String(entry.amount));
    setFormNote(entry.note || '');
    setFormError(null);
    setIsEntryModalOpen(true);
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCustomerId) {
      setFormError(isTe ? 'దయచేసి కస్టమర్‌ను ఎంచుకోండి.' : 'Please select a customer.');
      return;
    }
    const parsedAmount = Number(formAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 1000000000) {
      setFormError(
        isTe
          ? 'సరైన మొత్తం (0 కంటే ఎక్కువ) నమోదు చేయండి.'
          : 'Please enter a valid positive amount.'
      );
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(formDate)) {
      setFormError(isTe ? 'సరైన తేదీ ఎంచుకోండి.' : 'Please choose a valid date.');
      return;
    }

    const nowIso = new Date().toISOString();
    const roundedAmount = Math.round(parsedAmount * 100) / 100;
    const saved: LedgerEntry = editingEntry
      ? {
          ...editingEntry,
          customerId: formCustomerId,
          date: formDate,
          type: formType,
          amount: roundedAmount,
          note: formNote.trim().slice(0, 300),
          updatedAt: nowIso,
        }
      : {
          id: getNextEntryId(),
          customerId: formCustomerId,
          date: formDate,
          type: formType,
          amount: roundedAmount,
          note: formNote.trim().slice(0, 300),
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    onSaveLedgerEntry(saved);
    setIsEntryModalOpen(false);
    setEditingEntry(null);
    showNotice(
      editingEntry
        ? isTe
          ? 'ఎంట్రీ అప్‌డేట్ చేయబడింది!'
          : 'Entry updated!'
        : isTe
        ? 'క్రెడిట్ / డెబిట్ ఎంట్రీ సేవ్ అయింది!'
        : 'Credit / Debit entry saved!'
    );
  };

  const handleExportCsv = async () => {
    if (datedRows.length === 0) {
      showNotice(
        isTe ? 'డౌన్‌లోడ్ చేయడానికి ఎంట్రీలు లేవు.' : 'No ledger entries to export.',
        'error'
      );
      return;
    }
    const prefix = selectedCustomer
      ? `ledger_${selectedCustomer.name.replace(/[^a-zA-Z0-9]+/g, '_')}`
      : 'credit_debit_balance_sheet';
    const result = await exportLedgerSheetToCsv(datedRows, language, prefix);
    if (result.ok) {
      showNotice(
        isTe
          ? `${datedRows.length} ఎంట్రీల CSV షీట్ డౌన్‌లోడ్ అయింది!`
          : `Exported ${datedRows.length} entries to CSV!`
      );
    } else {
      const errMsg = getDownloadErrorMessage(result, language);
      if (errMsg) showNotice(errMsg, 'error');
    }
  };

  const handleExportExcel = async () => {
    if (datedRows.length === 0 && customerSummaries.every((s) => s.entryCount === 0)) {
      showNotice(
        isTe ? 'డౌన్‌లోడ్ చేయడానికి ఎంట్రీలు లేవు.' : 'No ledger entries to export.',
        'error'
      );
      return;
    }
    const prefix = selectedCustomer
      ? `ledger_${selectedCustomer.name.replace(/[^a-zA-Z0-9]+/g, '_')}`
      : 'credit_debit_balance_sheet';
    const result = await exportLedgerSheetToExcel(datedRows, customerSummaries, language, prefix);
    if (result.ok) {
      showNotice(
        isTe
          ? 'క్రెడిట్ / డెబిట్ Excel (.xlsx) షీట్ డౌన్‌లోడ్ అయింది!'
          : 'Credit / Debit Excel (.xlsx) sheet downloaded!'
      );
    } else {
      const errMsg = getDownloadErrorMessage(result, language);
      if (errMsg) showNotice(errMsg, 'error');
    }
  };

  const renderBalanceBadge = (balance: number) => {
    if (Math.abs(balance) < 0.005) {
      return (
        <span className="font-mono text-xs font-extrabold text-slate-600 dark:text-slate-300">
          ₹0 · {t.settledTag}
        </span>
      );
    }
    if (balance > 0) {
      return (
        <span className="font-mono text-xs sm:text-sm font-extrabold text-rose-700 dark:text-rose-400 tabular-nums">
          {formatCurrencyINR(balance)} <span className="text-[10px]">{t.dueDrTag}</span>
        </span>
      );
    }
    return (
      <span className="font-mono text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
        {formatCurrencyINR(balance)} <span className="text-[10px]">{t.advanceCrTag}</span>
      </span>
    );
  };

  return (
    <div className="pb-28 pt-3 space-y-3">
      {/* Header Bar */}
      <div className="bg-slate-900 text-white rounded-2xl px-4 py-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-base sm:text-lg tracking-tight truncate">
                {t.ledgerTitle}
              </h2>
              <p className="text-xs text-slate-300 truncate">{t.ledgerSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusBadge status={syncStatus} language={language} variant="dark" />
            <button
              type="button"
              onClick={() => openNewEntryModal(undefined, 'debit')}
              disabled={customers.length === 0}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-extrabold text-xs transition-colors min-h-[38px]"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
              <span>{t.addLedgerEntry}</span>
            </button>
          </div>
        </div>

        {/* Quick Export Sheet Controls */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
          <span className="text-[11px] font-bold text-slate-300 truncate">
            {selectedCustomer
              ? `${selectedCustomer.name}${
                  selectedCustomer.accountNumber
                    ? ` (ID-${selectedCustomer.accountNumber})`
                    : ''
                }`
              : `${t.allCustomersOpt} (${customers.length})`}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] transition-colors min-h-[32px]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors min-h-[32px]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Status Notice */}
      {notice && (
        <div
          className={`rounded-2xl px-4 py-2.5 text-xs font-bold flex items-center gap-2 border ${
            notice.tone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900'
              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
          }`}
        >
          {notice.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Selected Customer Drilldown Banner */}
      {selectedCustomer && (
        <div className="bg-amber-50 dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedCustomerId('all')}
              className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-amber-100 shrink-0"
              title={t.allCustomersOpt}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="font-extrabold text-sm text-slate-950 dark:text-white truncate">
                {selectedCustomer.name}
                {selectedCustomer.accountNumber
                  ? ` · ID-${selectedCustomer.accountNumber}`
                  : ''}
              </p>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 truncate">
                {selectedCustomer.mobile || selectedCustomer.address}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openNewEntryModal(selectedCustomer.id, 'debit')}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] min-h-[34px]"
            >
              + {isTe ? 'డెబిట్' : 'Debit'}
            </button>
            <button
              type="button"
              onClick={() => openNewEntryModal(selectedCustomer.id, 'credit')}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] min-h-[34px]"
            >
              + {isTe ? 'క్రెడిట్' : 'Credit'}
            </button>
          </div>
        </div>
      )}

      {/* 3-Card Totals Summary */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-rose-50 dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-3">
          <div className="flex items-center gap-1 text-[11px] font-extrabold text-rose-700 dark:text-rose-400">
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.totalDebitGiven}</span>
          </div>
          <p className="font-mono text-sm sm:text-base font-extrabold text-rose-900 dark:text-rose-300 mt-1 tabular-nums truncate">
            {formatCurrencyINR(totals.debit)}
          </p>
        </div>

        <div className="bg-emerald-50 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/50 rounded-2xl p-3">
          <div className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
            <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.totalCreditReceived}</span>
          </div>
          <p className="font-mono text-sm sm:text-base font-extrabold text-emerald-900 dark:text-emerald-300 mt-1 tabular-nums truncate">
            {formatCurrencyINR(totals.credit)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-xs">
          <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-400 truncate">
            {t.netBalanceLabel}
          </div>
          <div className="mt-1 truncate">{renderBalanceBadge(totals.net)}</div>
        </div>
      </div>

      {/* Sub-Tabs & Filters Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-xs">
        {/* View Switcher: Customer Balances vs Date-Wise Sheet */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('balances')}
            className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors min-h-[38px] ${
              subTab === 'balances'
                ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            {t.customerBalancesTab}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sheet')}
            className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors min-h-[38px] ${
              subTab === 'sheet'
                ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            {t.datedSheetTab} ({datedRows.length})
          </button>
        </div>

        {/* Search + Customer Picker */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.ledgerSearchPlaceholder}
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[38px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={selectedCustomerId}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedCustomerId(val);
              if (val !== 'all') setSubTab('sheet');
            }}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[38px]"
          >
            <option value="all">{t.allCustomersOpt}</option>
            {visibleCustomers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.accountNumber ? ` (ID-${c.accountNumber})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Date Range Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
          <div className="sm:col-span-2 flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 shrink-0">
              {t.fromDateLabel}:
            </span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white min-h-[34px]"
            />
          </div>
          <div className="sm:col-span-2 flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 shrink-0">
              {t.toDateLabel}:
            </span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white min-h-[34px]"
            />
          </div>
          <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-1.5">
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="w-full py-1.5 px-2.5 rounded-lg bg-amber-100 dark:bg-slate-800 text-amber-900 dark:text-amber-300 font-bold text-[11px] min-h-[34px]"
              >
                {t.clearDatesBtn}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area: Customer Balances List OR Date-Wise Credit/Debit/Balance Sheet */}
      {subTab === 'balances' ? (
        <div className="space-y-2">
          {customerSummaries.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm font-bold text-slate-500">
              {t.noSearchMatches}
            </div>
          ) : (
            customerSummaries.map((item) => {
              const { customer, totalDebit, totalCredit, netBalance, entryCount, lastEntryDate } =
                item;
              return (
                <div
                  key={customer.id}
                  onClick={() => {
                    setSelectedCustomerId(customer.id);
                    setSubTab('sheet');
                  }}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs hover:border-amber-400 dark:hover:border-amber-600 transition-colors cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-extrabold text-sm sm:text-base text-slate-950 dark:text-white truncate leading-snug">
                          <HighlightText text={customer.name} query={searchQuery} />
                        </h3>
                        {customer.accountNumber && (
                          <span className="font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                            ID-
                            <HighlightText
                              text={customer.accountNumber}
                              query={searchQuery}
                              isNumericCode
                            />
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                        {customer.mobile ? `M-no-${customer.mobile}` : ''}
                        {customer.mobile && lastEntryDate ? ' · ' : ''}
                        {lastEntryDate
                          ? `${isTe ? 'చివరి తేదీ' : 'Last'}: ${formatDisplayDate(
                              lastEntryDate,
                              language
                            )}`
                          : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      {renderBalanceBadge(netBalance)}
                      <p className="text-[10px] font-bold text-slate-500 mt-0.5">
                        {entryCount} {isTe ? 'ఎంట్రీలు' : 'entries'}
                      </p>
                    </div>
                  </div>

                  {/* Row Debit / Credit Totals + Quick Actions */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-3 text-xs font-bold">
                      <span className="text-rose-700 dark:text-rose-400 tabular-nums">
                        {isTe ? 'డెబిట్' : 'Dr'}: {formatCurrencyINR(totalDebit)}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {isTe ? 'క్రెడిట్' : 'Cr'}: {formatCurrencyINR(totalCredit)}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openNewEntryModal(customer.id, 'debit')}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 font-extrabold text-[11px] min-h-[32px]"
                      >
                        + {isTe ? 'డెబిట్' : 'Debit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewEntryModal(customer.id, 'credit')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 font-extrabold text-[11px] min-h-[32px]"
                      >
                        + {isTe ? 'క్రెడిట్' : 'Credit'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {customers.some((c) => c.isArchived) && (
            <button
              type="button"
              onClick={() => setShowArchivedCustomers((v) => !v)}
              className="w-full py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              {showArchivedCustomers
                ? isTe
                  ? 'ఆర్కైవ్ కస్టమర్లను దాచు'
                  : 'Hide Archived Customers'
                : isTe
                ? 'ఆర్కైవ్ కస్టమర్లను కూడా చూపించు'
                : 'Include Archived Customers'}
            </button>
          )}
        </div>
      ) : (
        /* Date-Wise Credit / Debit / Balance Ledger Sheet Table */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          {datedRows.length === 0 && Math.abs(openingBalance) < 0.005 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-bold text-slate-600 dark:text-slate-400">
                {t.noLedgerEntries}
              </p>
              <button
                type="button"
                onClick={() => openNewEntryModal()}
                disabled={customers.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-amber-300 dark:text-slate-950 font-extrabold text-xs min-h-[38px]"
              >
                <Plus className="w-4 h-4" />
                <span>{t.addLedgerEntry}</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px] font-extrabold uppercase tracking-wide">
                    <th className="py-2.5 px-3">{t.dateLabel}</th>
                    <th className="py-2.5 px-3">
                      {isTe ? 'కస్టమర్ / వివరాలు' : 'Customer / Particulars'}
                    </th>
                    <th className="py-2.5 px-2.5 text-right text-rose-300">
                      {isTe ? 'డెబిట్ (-)' : 'Debit (Dr)'}
                    </th>
                    <th className="py-2.5 px-2.5 text-right text-emerald-300">
                      {isTe ? 'క్రెడిట్ (+)' : 'Credit (Cr)'}
                    </th>
                    <th className="py-2.5 px-3 text-right">{t.balanceLabel}</th>
                    <th className="py-2.5 px-2 text-right w-16" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {/* Opening Balance Row if filtering by From Date */}
                  {fromDate && !searchQuery.trim() && Math.abs(openingBalance) >= 0.005 && (
                    <tr className="bg-amber-50/70 dark:bg-slate-800/60 font-bold">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {formatDisplayDate(fromDate, language)}
                      </td>
                      <td className="py-2 px-3 text-slate-800 dark:text-slate-200" colSpan={3}>
                        {t.openingBalanceLabel}
                      </td>
                      <td className="py-2 px-3 text-right">{renderBalanceBadge(openingBalance)}</td>
                      <td />
                    </tr>
                  )}

                  {datedRows.map((row) => (
                    <tr
                      key={row.entry.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        {formatDisplayDate(row.entry.date, language)}
                      </td>
                      <td className="py-2.5 px-3 min-w-[160px]">
                        <div className="font-extrabold text-slate-950 dark:text-white leading-snug">
                          <HighlightText text={row.customerName} query={searchQuery} />
                          {row.accountNumber ? (
                            <span className="ml-1.5 font-mono text-[10px] font-bold text-slate-600 dark:text-slate-400">
                              (ID-
                              <HighlightText
                                text={row.accountNumber}
                                query={searchQuery}
                                isNumericCode
                              />
                              )
                            </span>
                          ) : null}
                        </div>
                        {row.entry.note && (
                          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 break-words mt-0.5">
                            {row.entry.note}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-mono font-extrabold text-rose-700 dark:text-rose-400 tabular-nums">
                        {row.debitAmount > 0 ? formatCurrencyINR(row.debitAmount) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {row.creditAmount > 0 ? formatCurrencyINR(row.creditAmount) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {renderBalanceBadge(row.runningBalance)}
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditEntryModal(row.entry)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700"
                            title={t.editLedgerEntry}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteEntry(row.entry)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title={t.deleteReminder}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-700 font-extrabold text-xs">
                    <td className="py-2.5 px-3" colSpan={2}>
                      {t.closingBalanceLabel}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-rose-800 dark:text-rose-300 tabular-nums">
                      {formatCurrencyINR(totals.debit)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {formatCurrencyINR(totals.credit)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {renderBalanceBadge(totals.net)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Credit-Debit Entry Modal */}
      {isEntryModalOpen && (
        <div
          onClick={() => setIsEntryModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-extrabold text-base text-slate-950 dark:text-white">
                {editingEntry ? t.editLedgerEntry : t.addLedgerEntry}
              </h3>
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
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

            <form onSubmit={handleSubmitEntry} className="space-y-3">
              {/* Customer Dropdown */}
              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                  {t.customerName}
                </label>
                <select
                  required
                  value={formCustomerId}
                  onChange={(e) => setFormCustomerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.accountNumber ? ` (ID-${c.accountNumber})` : ''}
                      {c.isArchived ? (isTe ? ' [ఆర్కైవ్]' : ' [Archived]') : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Type Selector: Debit vs Credit */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormType('debit')}
                  className={`py-2.5 px-3 rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 min-h-[42px] transition-colors ${
                    formType === 'debit'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>{t.debitLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormType('credit')}
                  className={`py-2.5 px-3 rounded-xl font-extrabold text-xs border flex items-center justify-center gap-1.5 min-h-[42px] transition-colors ${
                    formType === 'credit'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>{t.creditLabel}</span>
                </button>
              </div>

              {/* Date + Amount */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                    <Calendar className="w-3.5 h-3.5 inline mr-1" />
                    {t.dateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                    {isTe ? 'మొత్తం (₹)' : 'Amount (₹)'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max="1000000000"
                    step="any"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-extrabold text-slate-950 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                  />
                </div>
              </div>

              {/* Particulars / Note */}
              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                  {t.notes}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder={t.particularsPlaceholder}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-amber-500 min-h-[42px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEntryModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs min-h-[40px]"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-amber-300 dark:text-slate-950 font-extrabold text-xs shadow-xs min-h-[40px]"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Entry Confirmation Dialog */}
      {pendingDeleteEntry && (
        <div
          onClick={() => setPendingDeleteEntry(null)}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-xs w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <h3 className="text-base font-extrabold text-slate-950 dark:text-white">
              {isTe ? 'ఎంట్రీ తొలగించు' : 'Delete Entry'}
            </h3>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
              {isTe
                ? `${formatDisplayDate(pendingDeleteEntry.date, language)} · ${formatCurrencyINR(
                    pendingDeleteEntry.amount
                  )} ఎంట్రీని తొలగించాలా?`
                : `Delete ${formatCurrencyINR(pendingDeleteEntry.amount)} entry on ${formatDisplayDate(
                    pendingDeleteEntry.date,
                    language
                  )}?`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteEntry(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 min-h-[38px]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteLedgerEntry(pendingDeleteEntry.id);
                  setPendingDeleteEntry(null);
                  showNotice(isTe ? 'ఎంట్రీ తొలగించబడింది.' : 'Entry deleted.');
                }}
                className="px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 min-h-[38px]"
              >
                {isTe ? 'తొలగించు' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
