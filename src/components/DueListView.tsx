import React, { useMemo, useState } from 'react';
import {
  ListChecks,
  Plus,
  Search,
  X,
  Check,
  AlertTriangle,
  FileText,
  FileSpreadsheet,
  Percent,
} from 'lucide-react';
import { Customer, DueListItem, Language } from '../types';
import { translations } from '../i18n/translations';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { DueListTileCard } from './DueListTileCard';
import { DueItemFormModal } from './DueItemFormModal';
import { getTodayDateKey } from '../services/storage';
import {
  computeInterestBreakdown,
  DueInterestBreakdown,
  exportDueListToCsv,
  exportDueListToExcel,
  formatCurrencyINR,
} from '../utils/dueInterest';
import { getDownloadErrorMessage } from '../utils/fileDownload';

interface DueListViewProps {
  customers: Customer[];
  dueListItems: DueListItem[];
  language: Language;
  syncStatus?: SyncStatus;
  onSaveDueItem: (item: DueListItem) => void;
  onToggleDuePaid: (itemId: string) => void;
  onDeleteDueItem: (itemId: string) => void;
  onCallCustomer: (customer: Customer) => void;
  getNextDueItemId: () => string;
}

type StatusFilter = 'pending' | 'all' | 'paid';

export const DueListView: React.FC<DueListViewProps> = ({
  customers,
  dueListItems,
  language,
  syncStatus = 'idle',
  onSaveDueItem,
  onToggleDuePaid,
  onDeleteDueItem,
  onCallCustomer,
  getNextDueItemId,
}) => {
  const t = translations[language];
  const isTe = language === 'te';
  const todayKey = getTodayDateKey();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [asOfDateKey, setAsOfDateKey] = useState<string>(todayKey);

  // Add / Edit modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DueListItem | null>(null);

  // Delete confirmation modal
  const [pendingDeleteItem, setPendingDeleteItem] = useState<DueListItem | null>(null);

  // Status toast notice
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

  const enrichedRows = useMemo(() => {
    return dueListItems.map((item) => {
      const linkedCustomer =
        item.customerId && item.customerId !== 'custom'
          ? customerMap.get(item.customerId) || null
          : null;
      const breakdown = computeInterestBreakdown(item, asOfDateKey, language);
      return {
        item,
        customer: linkedCustomer,
        displayName: linkedCustomer?.name || item.customerName,
        breakdown,
      };
    });
  }, [dueListItems, customerMap, asOfDateKey, language]);

  const counts = useMemo(() => {
    let pending = 0;
    let paid = 0;
    for (const row of enrichedRows) {
      if (row.item.isPaid) paid += 1;
      else pending += 1;
    }
    return { pending, paid, all: enrichedRows.length };
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedRows.filter(({ item, customer, displayName }) => {
      if (statusFilter === 'pending' && item.isPaid) return false;
      if (statusFilter === 'paid' && !item.isPaid) return false;
      if (!q) return true;
      return (
        displayName.toLowerCase().includes(q) ||
        (customer?.accountNumber || '').toLowerCase().includes(q) ||
        (customer?.mobile || '').toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });

    // Sort: pending overdue -> pending due/newest -> paid newest
    return list.sort((a, b) => {
      if (a.item.isPaid !== b.item.isPaid) return a.item.isPaid ? 1 : -1;
      const statusWeight = (s: DueInterestBreakdown['dueStatus']) =>
        s === 'overdue' ? 0 : s === 'due_today' ? 1 : s === 'upcoming' ? 2 : 3;
      const wDiff =
        statusWeight(a.breakdown.dueStatus) - statusWeight(b.breakdown.dueStatus);
      if (wDiff !== 0) return wDiff;
      return b.item.startDate.localeCompare(a.item.startDate);
    });
  }, [enrichedRows, statusFilter, searchQuery]);

  const summaryTotals = useMemo(() => {
    let principal = 0;
    let interest = 0;
    for (const r of filteredRows) {
      principal += r.item.amount;
      interest += r.breakdown.interestAmount;
    }
    principal = Math.round(principal * 100) / 100;
    interest = Math.round(interest * 100) / 100;
    return {
      principal,
      interest,
      totalDue: Math.round((principal + interest) * 100) / 100,
    };
  }, [filteredRows]);

  const openAddModal = () => {
    setEditingItem(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: DueListItem) => {
    setEditingItem(item);
    setIsModalOpen(true);
  };

  const handleSaveFromModal = (saved: DueListItem, isEdit: boolean) => {
    onSaveDueItem(saved);
    setEditingItem(null);
    showNotice(
      isEdit
        ? isTe
          ? 'డ్యూ వివరాలు అప్‌డేట్ చేయబడ్డాయి!'
          : 'Due item updated!'
        : isTe
        ? 'కొత్త డ్యూ & బ్యాలెన్స్ జాబితాకు చేర్చబడింది!'
        : 'Added to Due List!'
    );
  };

  const handleExportCsv = async () => {
    if (filteredRows.length === 0) {
      showNotice(
        isTe ? 'డౌన్‌లోడ్ చేయడానికి డ్యూ ఎంట్రీలు లేవు.' : 'No due items to export.',
        'error'
      );
      return;
    }
    const result = await exportDueListToCsv(filteredRows, asOfDateKey, language);
    if (result.ok) {
      showNotice(
        isTe ? 'డ్యూ లిస్ట్ CSV డౌన్‌లోడ్ అయింది!' : 'Due List CSV downloaded!'
      );
    } else {
      const errMsg = getDownloadErrorMessage(result, language);
      if (errMsg) showNotice(errMsg, 'error');
    }
  };

  const handleExportExcel = async () => {
    if (filteredRows.length === 0) {
      showNotice(
        isTe ? 'డౌన్‌లోడ్ చేయడానికి డ్యూ ఎంట్రీలు లేవు.' : 'No due items to export.',
        'error'
      );
      return;
    }
    const result = await exportDueListToExcel(filteredRows, asOfDateKey, language);
    if (result.ok) {
      showNotice(
        isTe ? 'డ్యూ లిస్ట్ Excel (.xlsx) డౌన్‌లోడ్ అయింది!' : 'Due List Excel (.xlsx) downloaded!'
      );
    } else {
      const errMsg = getDownloadErrorMessage(result, language);
      if (errMsg) showNotice(errMsg, 'error');
    }
  };

  return (
    <div className="pb-28 pt-3 space-y-3">
      {/* Dark Header Card */}
      <div className="bg-slate-900 text-white rounded-2xl px-4 py-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
              <ListChecks className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-base sm:text-lg tracking-tight truncate">
                {t.dueListTitle}
              </h2>
              <p className="text-xs text-slate-300 truncate">{t.dueListSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusBadge status={syncStatus} language={language} variant="dark" />
            <button
              type="button"
              onClick={openAddModal}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs transition-colors min-h-[38px]"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
              <span>{t.addDueItem}</span>
            </button>
          </div>
        </div>

        {/* As-Of Date & Export Bar */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-300">
              {t.asOfDateLabel}:
            </span>
            <input
              type="date"
              value={asOfDateKey}
              onChange={(e) => setAsOfDateKey(e.target.value || todayKey)}
              className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-extrabold text-amber-300 min-h-[30px]"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px] transition-colors min-h-[30px]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors min-h-[30px]"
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

      {/* 3-Card Auto Interest Summary Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-xs">
          <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-400 truncate">
            {t.principalLabel}
          </div>
          <p className="font-mono text-sm sm:text-base font-extrabold text-slate-950 dark:text-white mt-1 tabular-nums truncate">
            {formatCurrencyINR(summaryTotals.principal)}
          </p>
        </div>

        <div className="bg-amber-50 dark:bg-slate-900 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-3">
          <div className="flex items-center gap-1 text-[11px] font-extrabold text-amber-800 dark:text-amber-400">
            <Percent className="w-3 h-3 shrink-0" />
            <span className="truncate">{t.autoInterestLabel}</span>
          </div>
          <p className="font-mono text-sm sm:text-base font-extrabold text-amber-950 dark:text-amber-300 mt-1 tabular-nums truncate">
            {formatCurrencyINR(summaryTotals.interest)}
          </p>
        </div>

        <div className="bg-rose-50 dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-3">
          <div className="text-[11px] font-extrabold text-rose-700 dark:text-rose-400 truncate">
            {t.totalDueLabel}
          </div>
          <p className="font-mono text-sm sm:text-base font-extrabold text-rose-900 dark:text-rose-300 mt-1 tabular-nums truncate">
            {formatCurrencyINR(summaryTotals.totalDue)}
          </p>
        </div>
      </div>

      {/* Filter Tabs & Search Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-xs">
        <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors min-h-[36px] ${
              statusFilter === 'pending'
                ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {t.filterPendingDue} ({counts.pending})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors min-h-[36px] ${
              statusFilter === 'all'
                ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {t.filterAll} ({counts.all})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('paid')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold transition-colors min-h-[36px] ${
              statusFilter === 'paid'
                ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {t.filterPaidDone} ({counts.paid})
          </button>
        </div>

        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.dueListSearchPlaceholder}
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
      </div>

      {/* Checklist-Style Customer Due Cards */}
      {filteredRows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <p className="text-sm font-bold text-slate-600 dark:text-slate-400">
            {dueListItems.length === 0 ? t.noDueItemsYet : t.noSearchMatches}
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addDueItem}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRows.map(({ item, customer, displayName, breakdown }) => (
            <DueListTileCard
              key={item.id}
              item={item}
              customer={customer}
              displayName={displayName}
              breakdown={breakdown}
              language={language}
              searchQuery={searchQuery}
              onTogglePaid={onToggleDuePaid}
              onEdit={openEditModal}
              onDelete={(target) => setPendingDeleteItem(target)}
              onCallCustomer={onCallCustomer}
            />
          ))}
        </div>
      )}

      {/* Unified Add / Edit Due Item Modal (With Interest vs No Interest) */}
      <DueItemFormModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveFromModal}
        customers={customers}
        editingItem={editingItem}
        asOfDateKey={asOfDateKey}
        language={language}
        getNextDueItemId={getNextDueItemId}
      />

      {/* Custom In-App Delete Confirmation Dialog */}
      {pendingDeleteItem && (
        <div
          onClick={() => setPendingDeleteItem(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-3xl max-w-xs w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800"
          >
            <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
              {t.deleteReminder}
            </h3>
            <p className="mt-2.5 text-sm font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
              {isTe
                ? `${pendingDeleteItem.customerName} (${formatCurrencyINR(
                    pendingDeleteItem.amount
                  )}) డ్యూ లిస్ట్ ఎంట్రీని తొలగించాలా?`
                : `Delete due item for ${pendingDeleteItem.customerName} (${formatCurrencyINR(
                    pendingDeleteItem.amount
                  )})?`}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteItem(null)}
                className="px-4 py-2 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteDueItem(pendingDeleteItem.id);
                  setPendingDeleteItem(null);
                  showNotice(isTe ? 'డ్యూ ఎంట్రీ తొలగించబడింది.' : 'Due item deleted.');
                }}
                className="px-4 py-2 rounded-xl text-sm font-extrabold bg-rose-600 hover:bg-rose-700 text-white"
              >
                {t.deleteReminder}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
