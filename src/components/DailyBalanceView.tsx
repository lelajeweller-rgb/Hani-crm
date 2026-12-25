import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Search,
  X,
  FileSpreadsheet,
  Trash2,
  Check,
  Calendar,
  Landmark,
  Phone,
  History,
  Users,
  ListOrdered,
  Edit3,
  ArrowLeft,
} from 'lucide-react';
import { ColorNoteColor, Customer, DailyBalanceEntry, Language } from '../types';
import { translations } from '../i18n/translations';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { getTodayDateKey } from '../services/storage';
import {
  downloadFileBlob,
  getDownloadErrorMessage,
} from '../utils/fileDownload';
import {
  buildDailyBalanceLedger,
  CustomerDailyBalanceGroup,
  ResolvedDailyBalanceEntry,
  resolveCustomerGroupKey,
  roundMoney,
} from '../utils/dailyBalanceAggregation';

interface DailyBalanceViewProps {
  entries: DailyBalanceEntry[];
  customers: Customer[];
  language: Language;
  syncStatus?: SyncStatus;
  onSaveEntry: (entry: DailyBalanceEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  getNextEntryId: () => string;
}

type DateFilterMode = 'all' | 'today' | 'custom';
type StatementViewMode = 'entries' | 'customers';

const STICKY_PICKER_THEMES: Record<
  ColorNoteColor,
  { paper: string; border: string }
> = {
  white: {
    paper: 'bg-gradient-to-b from-[#FFFFFF] via-[#F8FAFC] to-[#F1F5F9]',
    border: 'border-[#CBD5E1] border-b-[#94A3B8]',
  },
  yellow: {
    paper: 'bg-gradient-to-b from-[#FFF38A] via-[#FCEB76] to-[#F3DE59]',
    border: 'border-[#E6CE42] border-b-[#D5BC2B]',
  },
  green: {
    paper: 'bg-gradient-to-b from-[#97F26E] via-[#86E85B] to-[#74DB49]',
    border: 'border-[#65CA3B] border-b-[#55B82C]',
  },
  blue: {
    paper: 'bg-gradient-to-b from-[#A3E2FF] via-[#8FD7FC] to-[#7ACAFA]',
    border: 'border-[#67B9EC] border-b-[#54A7DC]',
  },
  rose: {
    paper: 'bg-gradient-to-b from-[#FFC4DA] via-[#FFB0CE] to-[#FA9CC0]',
    border: 'border-[#EB88AE] border-b-[#DA749B]',
  },
  purple: {
    paper: 'bg-gradient-to-b from-[#E1CBFF] via-[#D4B8FD] to-[#C6A3FA]',
    border: 'border-[#B48FEA] border-b-[#A17BD9]',
  },
  orange: {
    paper: 'bg-gradient-to-b from-[#FFD4A1] via-[#FFC482] to-[#FBB266]',
    border: 'border-[#EB9E52] border-b-[#D98B3E]',
  },
  cyan: {
    paper: 'bg-gradient-to-b from-[#A0F4FA] via-[#89ECF4] to-[#72E2EC]',
    border: 'border-[#5ED0DC] border-b-[#4BBECA]',
  },
  amber: {
    paper: 'bg-gradient-to-b from-[#F5E0C2] via-[#EED2AC] to-[#E4C295]',
    border: 'border-[#D4B082] border-b-[#C29C6C]',
  },
};

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(month) || !Number.isFinite(day)) return isoDate;
  return `${day}/${month}`;
}

function formatFullDate(isoDate: string, language: Language): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatShortTime(isoTimestamp?: string): string {
  if (!isoTimestamp) return '';
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  const rounded = Math.round(amount * 100) / 100;
  return rounded.toLocaleString('en-IN');
}

function formatSignedBalance(amount: number): string {
  const rounded = roundMoney(amount);
  if (rounded < 0) return `-₹${formatAmount(Math.abs(rounded))}`;
  return `₹${formatAmount(rounded)}`;
}

export const DailyBalanceView: React.FC<DailyBalanceViewProps> = ({
  entries,
  customers,
  language,
  syncStatus = 'idle',
  onSaveEntry,
  onDeleteEntry,
  getNextEntryId,
}) => {
  const t = translations[language];
  const isTe = language === 'te';
  const todayKey = getTodayDateKey();

  const [dateFilterMode, setDateFilterMode] = useState<DateFilterMode>('all');
  const [customDate, setCustomDate] = useState<string>(todayKey);
  const [statementMode, setStatementMode] = useState<StatementViewMode>('entries');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);

  // Customer Transaction History Modal
  const [historyCustomerKey, setHistoryCustomerKey] = useState<string | null>(null);

  // Add / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DailyBalanceEntry | null>(null);
  const [formAc, setFormAc] = useState('');
  const [formDate, setFormDate] = useState(todayKey);
  const [formRelation, setFormRelation] = useState('');
  const [formName, setFormName] = useState('');
  const [formMobile, setFormMobile] = useState('');
  const [formCredit, setFormCredit] = useState('');
  const [formDebit, setFormDebit] = useState('');
  const [formBalance, setFormBalance] = useState('');
  const [isBalanceManual, setIsBalanceManual] = useState(false);
  const [formCustomerId, setFormCustomerId] = useState('');
  const [formNote, setFormNote] = useState('');
  const [pickSearchQuery, setPickSearchQuery] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const acInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pickSearchInputRef = useRef<HTMLInputElement>(null);

  const customerById = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  };

  // Full ledger aggregation across all entries (computes running balance, same-day bills, and customer totals)
  const fullLedger = useMemo(
    () => buildDailyBalanceLedger(entries, customers),
    [entries, customers]
  );

  const resolvedEntries = useMemo<ResolvedDailyBalanceEntry[]>(() => {
    return entries
      .map((item) => fullLedger.resolvedById.get(item.id))
      .filter((x): x is ResolvedDailyBalanceEntry => Boolean(x));
  }, [entries, fullLedger]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const digitsQ = q.replace(/\D/g, '');
    const list = resolvedEntries.filter((item) => {
      if (dateFilterMode === 'today' && item.date !== todayKey) return false;
      if (dateFilterMode === 'custom' && customDate && item.date !== customDate) {
        return false;
      }
      if (!q) return true;
      const cleanMob = item.mobile.replace(/\D/g, '');
      return (
        item.accountNumber.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        item.mobile.toLowerCase().includes(q) ||
        (digitsQ.length > 0 && cleanMob.includes(digitsQ)) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [resolvedEntries, dateFilterMode, customDate, todayKey, searchQuery]);

  // Customer-grouped combined view respecting active Date Filter & Search
  const filteredCustomerGroups = useMemo(() => {
    const byKey = new Map<
      string,
      {
        customerKey: string;
        fullGroup: CustomerDailyBalanceGroup;
        filteredBills: ResolvedDailyBalanceEntry[];
        filteredCredit: number;
        filteredDebit: number;
        filteredBalance: number;
        filteredSameDayMax: number;
        latestDate: string;
        latestCreatedAt: string;
      }
    >();

    for (const item of filteredEntries) {
      const fullGroup = fullLedger.groupByKey.get(item.customerKey);
      if (!fullGroup) continue;
      let row = byKey.get(item.customerKey);
      if (!row) {
        row = {
          customerKey: item.customerKey,
          fullGroup,
          filteredBills: [],
          filteredCredit: 0,
          filteredDebit: 0,
          filteredBalance: 0,
          filteredSameDayMax: 1,
          latestDate: item.date,
          latestCreatedAt: item.createdAt,
        };
        byKey.set(item.customerKey, row);
      }
      row.filteredBills.push(item);
      row.filteredCredit = roundMoney(row.filteredCredit + item.credit);
      row.filteredDebit = roundMoney(row.filteredDebit + item.debit);
      row.filteredBalance = roundMoney(row.filteredBalance + item.balance);
      if (
        item.date > row.latestDate ||
        (item.date === row.latestDate && item.createdAt > row.latestCreatedAt)
      ) {
        row.latestDate = item.date;
        row.latestCreatedAt = item.createdAt;
      }
    }

    for (const row of byKey.values()) {
      const dayMap = new Map<string, number>();
      for (const b of row.filteredBills) {
        dayMap.set(b.date, (dayMap.get(b.date) || 0) + 1);
      }
      row.filteredSameDayMax = Math.max(1, ...Array.from(dayMap.values()));
    }

    return Array.from(byKey.values()).sort((a, b) => {
      const dateCmp = b.latestDate.localeCompare(a.latestDate);
      if (dateCmp !== 0) return dateCmp;
      return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
    });
  }, [filteredEntries, fullLedger.groupByKey]);

  const totals = useMemo(() => {
    return filteredEntries.reduce(
      (acc, e) => ({
        credit: roundMoney(acc.credit + (Number(e.credit) || 0)),
        debit: roundMoney(acc.debit + (Number(e.debit) || 0)),
        balance: roundMoney(acc.balance + (Number(e.balance) || 0)),
      }),
      { credit: 0, debit: 0, balance: 0 }
    );
  }, [filteredEntries]);

  const activeHistoryGroup: CustomerDailyBalanceGroup | null = useMemo(() => {
    if (!historyCustomerKey) return null;
    return fullLedger.groupByKey.get(historyCustomerKey) || null;
  }, [historyCustomerKey, fullLedger.groupByKey]);

  // Customer suggestions matching Search Any (or A/C, Name, Mobile inside modal)
  const activeFedCustomersCount = useMemo(
    () => customers.filter((c) => !c.isArchived).length,
    [customers]
  );

  const customerSuggestions = useMemo(() => {
    const activeCustomers = customers.filter((c) => !c.isArchived);
    const pq = pickSearchQuery.trim().toLowerCase();
    if (pq) {
      const tokens = pq.split(/\s+/).filter(Boolean);
      return activeCustomers
        .filter((c) => {
          const hay = `${c.name || ''} ${c.accountNumber || ''} ${c.mobile || ''} ${
            c.address || ''
          } ${c.notes || ''}`.toLowerCase();
          return tokens.every((tok) => hay.includes(tok));
        })
        .slice(0, 30);
    }

    const acQ = formAc.trim().toLowerCase();
    const nameQ = formName.trim().toLowerCase();
    const mobQ = formMobile.trim().toLowerCase();
    if (!acQ && !nameQ && !mobQ) return activeCustomers.slice(0, 24);

    return activeCustomers
      .filter((c) => {
        const matchAc = acQ ? (c.accountNumber || '').toLowerCase().includes(acQ) : false;
        const matchName = nameQ ? (c.name || '').toLowerCase().includes(nameQ) : false;
        const matchMob = mobQ ? (c.mobile || '').toLowerCase().includes(mobQ) : false;
        return matchAc || matchName || matchMob;
      })
      .slice(0, 24);
  }, [customers, pickSearchQuery, formAc, formName, formMobile]);

  // Live combined balance preview for the customer currently typed/picked in Add/Edit modal
  const modalCustomerPreview = useMemo(() => {
    const hasIdentity =
      Boolean(formCustomerId) ||
      Boolean(formAc.trim()) ||
      Boolean(formMobile.trim()) ||
      Boolean(formName.trim());
    if (!hasIdentity) return null;

    const { key } = resolveCustomerGroupKey(
      {
        customerId: formCustomerId,
        accountNumber: formAc,
        mobile: formMobile,
        customerName: formName,
      },
      customers
    );

    const existingGroup = fullLedger.groupByKey.get(key);
    const otherBills = (existingGroup?.entriesChronological || []).filter(
      (b) => b.id !== editingEntry?.id
    );

    let prevCredit = 0;
    let prevDebit = 0;
    let prevBalance = 0;
    let sameDayCount = 0;
    let sameDayCredit = 0;
    let sameDayDebit = 0;
    let sameDayBalance = 0;

    for (const b of otherBills) {
      prevCredit = roundMoney(prevCredit + b.credit);
      prevDebit = roundMoney(prevDebit + b.debit);
      prevBalance = roundMoney(prevBalance + b.balance);
      if (b.date === formDate) {
        sameDayCount += 1;
        sameDayCredit = roundMoney(sameDayCredit + b.credit);
        sameDayDebit = roundMoney(sameDayDebit + b.debit);
        sameDayBalance = roundMoney(sameDayBalance + b.balance);
      }
    }

    const cr = Number(formCredit.replace(/,/g, '').trim() || '0');
    const dr = Number(formDebit.replace(/,/g, '').trim() || '0');
    const safeCr = Number.isFinite(cr) ? cr : 0;
    const safeDr = Number.isFinite(dr) ? dr : 0;
    const rawBal = formBalance.replace(/,/g, '').trim();
    const parsedBal = rawBal === '' ? safeCr - safeDr : Number(rawBal);
    const currentDelta = Number.isFinite(parsedBal) ? roundMoney(parsedBal) : 0;

    return {
      customerKey: key,
      existingGroup,
      otherBillsCount: otherBills.length,
      prevCredit,
      prevDebit,
      prevBalance,
      sameDayCount,
      sameDayCredit,
      sameDayDebit,
      sameDayBalance,
      currentDelta,
      newTotalBalance: roundMoney(prevBalance + currentDelta),
    };
  }, [
    formCustomerId,
    formAc,
    formMobile,
    formName,
    formDate,
    formCredit,
    formDebit,
    formBalance,
    customers,
    fullLedger.groupByKey,
    editingEntry?.id,
  ]);

  const openAddModal = (prefill?: {
    customerId?: string;
    accountNumber?: string;
    customerName?: string;
    relationPrefix?: string;
    mobile?: string;
    date?: string;
  }) => {
    setEditingEntry(null);
    setFormAc(prefill?.accountNumber || '');
    setFormDate(
      prefill?.date ||
        (dateFilterMode === 'custom' && customDate ? customDate : todayKey)
    );
    setFormRelation(prefill?.relationPrefix || '');
    setFormName(prefill?.customerName ? prefill.customerName.toUpperCase() : '');
    setFormMobile(prefill?.mobile || '');
    setFormCredit('');
    setFormDebit('');
    setFormBalance('');
    setIsBalanceManual(false);
    setFormCustomerId(prefill?.customerId || '');
    setFormNote('');
    setPickSearchQuery('');
    setFormError(null);
    setConfirmDeleteId(null);
    setIsModalOpen(true);
    if (!prefill?.customerName) {
      window.setTimeout(() => acInputRef.current?.focus(), 60);
    }
  };

  const openEditModal = (entry: DailyBalanceEntry) => {
    const linked = entry.customerId ? customerById.get(entry.customerId) : undefined;
    const creditVal = Number(entry.credit) || 0;
    const debitVal = Number(entry.debit) || 0;
    const balVal = Number(entry.balance) || 0;
    const matchesAuto =
      (creditVal > 0 || debitVal > 0) &&
      Math.abs(balVal - (creditVal - debitVal)) < 0.01;

    setEditingEntry(entry);
    setFormAc(entry.accountNumber || '');
    setFormDate(entry.date || todayKey);
    setFormRelation(entry.relationPrefix || '');
    setFormName(entry.customerName || '');
    setFormMobile((entry.mobile || linked?.mobile || '').trim());
    setFormCredit(creditVal > 0 ? String(creditVal) : '');
    setFormDebit(debitVal > 0 ? String(debitVal) : '');
    setFormBalance(balVal !== 0 ? String(balVal) : '');
    setIsBalanceManual(!matchesAuto && balVal !== 0);
    setFormCustomerId(entry.customerId || '');
    setFormNote(entry.note || '');
    setPickSearchQuery('');
    setFormError(null);
    setConfirmDeleteId(null);
    setIsModalOpen(true);
  };

  const handlePickCustomer = (c: Customer) => {
    setFormAc(c.accountNumber || '');
    setFormName((c.name || '').toUpperCase());
    setFormMobile(c.mobile || '');
    setFormCustomerId(c.id);
  };

  const handleCreditChange = (val: string) => {
    setFormCredit(val);
    if (!isBalanceManual) {
      const cr = Number(val.replace(/,/g, '').trim() || '0');
      const dr = Number(formDebit.replace(/,/g, '').trim() || '0');
      if (Number.isFinite(cr) && Number.isFinite(dr)) {
        const net = Math.round((cr - dr) * 100) / 100;
        setFormBalance(val === '' && formDebit === '' ? '' : String(net));
      }
    }
  };

  const handleDebitChange = (val: string) => {
    setFormDebit(val);
    if (!isBalanceManual) {
      const cr = Number(formCredit.replace(/,/g, '').trim() || '0');
      const dr = Number(val.replace(/,/g, '').trim() || '0');
      if (Number.isFinite(cr) && Number.isFinite(dr)) {
        const net = Math.round((cr - dr) * 100) / 100;
        setFormBalance(formCredit === '' && val === '' ? '' : String(net));
      }
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim().toUpperCase();
    if (!cleanName) {
      setFormError(isTe ? 'దయచేసి పేరు నమోదు చేయండి' : 'Please enter customer name');
      return;
    }

    const parsedCredit = Number(formCredit.replace(/,/g, '').trim() || '0');
    const parsedDebit = Number(formDebit.replace(/,/g, '').trim() || '0');
    if (!Number.isFinite(parsedCredit) || parsedCredit < 0) {
      setFormError(isTe ? 'సరైన క్రెడిట్ మొత్తం రాయండి' : 'Enter a valid credit amount');
      return;
    }
    if (!Number.isFinite(parsedDebit) || parsedDebit < 0) {
      setFormError(isTe ? 'సరైన డెబిట్ మొత్తం రాయండి' : 'Enter a valid debit amount');
      return;
    }

    const fallbackBal = parsedCredit - parsedDebit;
    const rawBalText = formBalance.replace(/,/g, '').trim();
    const parsedBal = rawBalText === '' ? fallbackBal : Number(rawBalText);
    if (!Number.isFinite(parsedBal)) {
      setFormError(isTe ? 'సరైన బ్యాలెన్స్ మొత్తం రాయండి' : 'Enter a valid balance amount');
      return;
    }

    const nowIso = new Date().toISOString();
    const nextEntry: DailyBalanceEntry = {
      id: editingEntry?.id || getNextEntryId(),
      accountNumber: formAc.trim().toUpperCase().slice(0, 64),
      date: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(formDate) ? formDate : todayKey,
      customerName: cleanName.slice(0, 120),
      relationPrefix: formRelation.trim().toUpperCase().slice(0, 16),
      mobile: formMobile.trim().slice(0, 32),
      credit: Math.min(1000000000, Math.round(parsedCredit * 100) / 100),
      debit: Math.min(1000000000, Math.round(parsedDebit * 100) / 100),
      balance: Math.max(
        -1000000000,
        Math.min(1000000000, Math.round(parsedBal * 100) / 100)
      ),
      customerId: formCustomerId,
      note: formNote.trim().slice(0, 300),
      createdAt: editingEntry?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    onSaveEntry(nextEntry);
    setIsModalOpen(false);
    showNotice(
      editingEntry
        ? isTe
          ? 'స్టేట్‌మెంట్ ఎంట్రీ అప్‌డేట్ అయింది'
          : 'Statement entry updated'
        : isTe
        ? 'స్టేట్‌మెంట్‌లో చేర్చబడింది'
        : 'Added to statement'
    );
  };

  const handleExportExcel = async () => {
    if (filteredEntries.length === 0) {
      showNotice(isTe ? 'డౌన్‌లోడ్ చేయడానికి ఎంట్రీలు లేవు' : 'No entries to export');
      return;
    }

    const rows = filteredEntries.map((item, idx) => ({
      'S.No': idx + 1,
      'ID': item.accountNumber || '',
      DATE: formatShortDate(item.date),
      'FULL DATE': item.date,
      RELATION: item.relationPrefix || '',
      NAME: item.customerName.toUpperCase(),
      'MOBILE NO': item.mobile || '',
      CREDIT: item.credit,
      DEBIT: item.debit,
      'BILL BAL': item.balance,
      'RUNNING TOTAL BAL': item.runningBalance,
      NOTE: item.note || '',
    }));

    const summaryRows = filteredCustomerGroups.map((grp, idx) => ({
      'S.No': idx + 1,
      'ID': grp.fullGroup.accountNumber || '',
      NAME: grp.fullGroup.displayName,
      'MOBILE NO': grp.fullGroup.mobile || '',
      BILLS: grp.filteredBills.length,
      'TOTAL CREDIT (+)': grp.filteredCredit,
      'TOTAL DEBIT (-)': grp.filteredDebit,
      'TOTAL BALANCE': grp.filteredBalance,
      'ALL-TIME TOTAL BAL': grp.fullGroup.totalBalance,
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 10 },
      { wch: 9 },
      { wch: 12 },
      { wch: 8 },
      { wch: 22 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 16 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Bank Statement');

    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    wsSummary['!cols'] = [
      { wch: 6 },
      { wch: 10 },
      { wch: 24 },
      { wch: 14 },
      { wch: 8 },
      { wch: 15 },
      { wch: 15 },
      { wch: 15 },
      { wch: 17 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Customer Totals');

    const stamp = getTodayDateKey();
    const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const mimeType =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
    const result = await downloadFileBlob(
      blob,
      `daily_balance_statement_${stamp}.xlsx`,
      mimeType
    );
    if (result.ok) {
      showNotice(
        isTe ? 'Excel (.xlsx) డౌన్‌లోడ్ అయింది!' : 'Exported Statement (.xlsx)!'
      );
    } else {
      const errMsg = getDownloadErrorMessage(result, language);
      if (errMsg) showNotice(errMsg);
    }
  };

  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="pb-28 relative space-y-3">
      {/* Sticky Top Search Bar for Filtering by Name or Mobile Number */}
      <div
        data-no-tab-swipe
        className="sticky top-0 z-20 bg-[#FCEEF2]/95 dark:bg-slate-950/95 backdrop-blur-md pt-2.5 pb-2 -mx-3 px-3 sm:-mx-5 sm:px-5 border-b border-[#F4D3DF] dark:border-slate-800/80"
      >
        <div
          onClick={() => searchInputRef.current?.focus()}
          className="flex items-center gap-2.5 px-2.5 py-1.5 min-h-[50px] bg-white dark:bg-slate-900 border-2 border-slate-200/90 dark:border-slate-700/90 rounded-2xl shadow-sm focus-within:border-[#0F274D] dark:focus-within:border-amber-400 focus-within:ring-4 focus-within:ring-amber-500/15 transition-all cursor-text"
        >
          <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0F274D] dark:text-amber-400 flex items-center justify-center shrink-0">
            <Search className="w-4 h-4 stroke-[2.5]" />
          </span>

          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isTe
                ? 'పేరు లేదా మొబైల్ నంబర్‌తో వెతకండి...'
                : 'Search by Name or Mobile No...'
            }
            aria-label={
              isTe
                ? 'పేరు లేదా మొబైల్ నంబర్‌తో వెతకండి'
                : 'Search by Name or Mobile Number'
            }
            autoComplete="off"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent py-1.5 text-[15px] font-semibold text-slate-900 dark:text-white placeholder:font-medium placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
          />

          <div className="flex items-center gap-1.5 shrink-0">
            {isSearching ? (
              <>
                <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-xl bg-[#0F274D] text-amber-300 dark:bg-amber-500 dark:text-slate-950 tabular-nums">
                  {filteredEntries.length}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
                  title={isTe ? 'క్లియర్' : 'Clear'}
                  aria-label={isTe ? 'క్లియర్' : 'Clear'}
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            ) : (
              <span className="font-mono text-[11px] font-extrabold px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                {dateFilterMode !== 'all'
                  ? `${filteredEntries.length}/${resolvedEntries.length}`
                  : resolvedEntries.length}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Title & Add Entry Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0F274D] text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-black text-base sm:text-lg text-slate-900 dark:text-white tracking-tight truncate">
                {t.dailyBalanceTitle}
              </h2>
              <SyncStatusBadge status={syncStatus} language={language} />
            </div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
              {t.dailyBalanceSubtitle} · {filteredCustomerGroups.length}{' '}
              {isTe ? 'కస్టమర్లు' : 'customers'} · {filteredEntries.length}{' '}
              {isTe ? 'బిల్లులు' : filteredEntries.length === 1 ? 'bill' : 'bills'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openAddModal()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0F274D] hover:bg-[#173A73] dark:bg-amber-500 dark:hover:bg-amber-600 text-white dark:text-slate-950 font-extrabold text-xs shadow-sm active:scale-95 transition-all shrink-0 min-h-[42px]"
        >
          <Plus className="w-4 h-4 stroke-[2.75]" />
          <span className="whitespace-nowrap">{t.addBalanceRow}</span>
        </button>
      </div>

      {/* Bank Statement Summary Totals Strip (3 Columns, Single Elevation) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 shadow-xs">
        <div className="px-3 py-2.5 min-w-0">
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">
            {t.totalCreditLabel}
          </p>
          <p className="font-mono text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums truncate mt-0.5">
            +₹{formatAmount(totals.credit)}
          </p>
        </div>

        <div className="px-3 py-2.5 min-w-0">
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">
            {t.totalDebitLabel}
          </p>
          <p className="font-mono text-sm sm:text-base font-extrabold text-rose-600 dark:text-rose-400 tabular-nums truncate mt-0.5">
            -₹{formatAmount(totals.debit)}
          </p>
        </div>

        <div className="px-3 py-2.5 min-w-0">
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">
            {t.colBal}
          </p>
          <p className="font-mono text-sm sm:text-base font-black text-[#0F274D] dark:text-amber-300 tabular-nums truncate mt-0.5">
            {totals.balance < 0
              ? `-₹${formatAmount(Math.abs(totals.balance))}`
              : `₹${formatAmount(totals.balance)}`}
          </p>
        </div>
      </div>

      {/* Date Filter + Excel Export Controls */}
      <div
        data-no-tab-swipe
        className="flex items-center justify-between gap-2 flex-wrap"
      >
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 rounded-xl shadow-xs">
          <button
            type="button"
            onClick={() => setDateFilterMode('all')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors min-h-[32px] whitespace-nowrap ${
              dateFilterMode === 'all'
                ? 'bg-[#0F274D] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.allDatesLabel}
          </button>
          <button
            type="button"
            onClick={() => setDateFilterMode('today')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors min-h-[32px] whitespace-nowrap ${
              dateFilterMode === 'today'
                ? 'bg-[#0F274D] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.todayOnlyLabel}
          </button>
          <label
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors min-h-[32px] ${
              dateFilterMode === 'custom'
                ? 'bg-[#0F274D] text-white dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-3 h-3 shrink-0" />
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                setDateFilterMode('custom');
              }}
              className="bg-transparent text-[11px] font-mono font-extrabold focus:outline-hidden cursor-pointer w-[98px]"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs min-h-[40px] shrink-0 transition-colors"
          title={t.exportBalanceExcel}
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">{t.exportBalanceExcel}</span>
        </button>
      </div>

      {/* View Mode Switcher: All Bills (running bal + history) vs Customer Totals (combined per customer) */}
      <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => setStatementMode('entries')}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-extrabold transition-colors min-h-[38px] ${
            statementMode === 'entries'
              ? 'bg-[#0F274D] text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <ListOrdered className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {isTe ? `అన్ని బిల్లులు (${filteredEntries.length})` : `All Bills (${filteredEntries.length})`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStatementMode('customers')}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-extrabold transition-colors min-h-[38px] ${
            statementMode === 'customers'
              ? 'bg-[#0F274D] text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {isTe
              ? `కస్టమర్ మొత్తం (${filteredCustomerGroups.length})`
              : `Customer Totals (${filteredCustomerGroups.length})`}
          </span>
        </button>
      </div>

      {notice && (
        <div className="bg-slate-900 text-amber-300 text-xs font-extrabold px-4 py-2 rounded-xl text-center shadow-sm">
          {notice}
        </div>
      )}

      {/* Bank Statement Ledger Sheet */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        {/* Bank Statement Top Navy Banner */}
        <div className="bg-[#0F274D] text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 shrink-0">
              {statementMode === 'customers'
                ? isTe
                  ? 'కస్టమర్ మొత్తం బ్యాలెన్స్'
                  : 'CUSTOMER COMBINED TOTALS'
                : isTe
                ? 'ఖాతా స్టేట్‌మెంట్'
                : 'ACCOUNT STATEMENT'}
            </span>
            <span className="text-slate-400 text-xs" aria-hidden="true">
              ·
            </span>
            <span className="text-[11px] font-semibold text-slate-200 truncate">
              {dateFilterMode === 'today'
                ? t.todayOnlyLabel
                : dateFilterMode === 'custom'
                ? customDate
                : t.allDatesLabel}
            </span>
          </div>
          <span className="font-mono text-[11px] font-bold text-slate-300 tabular-nums shrink-0">
            {statementMode === 'customers'
              ? `${filteredCustomerGroups.length} ${isTe ? 'కస్టమర్లు' : 'accts'}`
              : `${filteredEntries.length} ${isTe ? 'వరుసలు' : 'rows'}`}
          </span>
        </div>

        {/* One-Line Column Header Bar: MOBILE NO | CREDIT | DEBIT | BALANCE */}
        <div className="bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 grid grid-cols-[1.2fr_0.9fr_0.9fr_1fr] items-center px-3 py-2 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
          <div className="truncate pr-1">{t.colMobile}</div>
          <div className="text-right text-emerald-700 dark:text-emerald-400 pr-1.5">
            {t.colCredit}
          </div>
          <div className="text-right text-rose-600 dark:text-rose-400 pr-1.5">
            {t.colDebit}
          </div>
          <div className="text-right text-[#0F274D] dark:text-amber-300">
            {statementMode === 'customers'
              ? isTe
                ? 'మొత్తం బ్యాలెన్స్'
                : 'TOTAL BAL'
              : t.colBal}
          </div>
        </div>

        {/* Statement Rows */}
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
          {filteredEntries.length === 0 ? (
            isSearching ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
                  {isTe
                    ? `"${searchQuery.trim()}" తో సరిపోయే ఎంట్రీలు ఏవీ లేవు.`
                    : `No transactions match "${searchQuery.trim()}".`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-extrabold text-xs min-h-[40px] transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{isTe ? 'సెర్చ్ క్లియర్ చేయి' : 'Clear Search'}</span>
                </button>
              </div>
            ) : (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {t.noDailyBalancesYet}
                </p>
                <button
                  type="button"
                  onClick={() => openAddModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F274D] hover:bg-[#173A73] dark:bg-amber-500 dark:hover:bg-amber-600 text-white dark:text-slate-950 font-extrabold text-xs min-h-[40px] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.addBalanceRow}</span>
                </button>
              </div>
            )
          ) : statementMode === 'customers' ? (
            /* Customer-Wise Combined Totals Rows (Combines all + and - bills per customer) */
            filteredCustomerGroups.map((row) => {
              const g = row.fullGroup;
              const isMultiSameDay = row.filteredSameDayMax > 1;
              const isPeriodSubset =
                dateFilterMode !== 'all' &&
                row.filteredBills.length !== g.billCount;
              return (
                <div
                  key={row.customerKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => setHistoryCustomerKey(row.customerKey)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setHistoryCustomerKey(row.customerKey);
                    }
                  }}
                  className="px-3 py-2.5 even:bg-slate-50/70 dark:even:bg-slate-800/30 hover:bg-amber-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer space-y-1.5"
                >
                  {/* Identity Line */}
                  <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatShortDate(row.latestDate)}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-[11px] font-black text-[#0F274D] dark:text-amber-300 uppercase shrink-0">
                        {g.accountNumber ? `ID-${g.accountNumber}` : 'ID-'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-black uppercase text-slate-900 dark:text-white truncate">
                        {g.relationPrefix ? `${g.relationPrefix} ` : ''}
                        {g.displayName}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold shrink-0 ${
                        isMultiSameDay
                          ? 'bg-amber-100 text-amber-950 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300/70 dark:border-amber-500/40'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <History className="w-3 h-3 shrink-0" />
                      <span>
                        {row.filteredBills.length}{' '}
                        {isTe ? 'బిల్లులు' : row.filteredBills.length === 1 ? 'Bill' : 'Bills'}
                      </span>
                    </span>
                  </div>

                  {/* Single Aligned Bank Statement Line: MOBILE NO | +TOTAL CREDIT | -TOTAL DEBIT | TOTAL BAL */}
                  <div className="grid grid-cols-[1.2fr_0.9fr_0.9fr_1fr] items-center text-xs sm:text-sm">
                    <div className="min-w-0 pr-1">
                      {g.mobile ? (
                        <a
                          href={`tel:${g.mobile}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-mono text-[11px] sm:text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline tabular-nums truncate max-w-full"
                          title={g.mobile}
                        >
                          <Phone className="w-3 h-3 shrink-0" />
                          <span className="truncate">{g.mobile}</span>
                        </a>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-600">
                          —
                        </span>
                      )}
                    </div>

                    <div className="text-right pr-1.5 font-mono font-extrabold tabular-nums truncate">
                      {row.filteredCredit > 0 ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          +{formatAmount(row.filteredCredit)}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </div>

                    <div className="text-right pr-1.5 font-mono font-extrabold tabular-nums truncate">
                      {row.filteredDebit > 0 ? (
                        <span className="text-rose-600 dark:text-rose-400">
                          -{formatAmount(row.filteredDebit)}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </div>

                    <div className="text-right font-mono font-black tabular-nums truncate">
                      <span
                        className={
                          row.filteredBalance < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-[#0F274D] dark:text-amber-300'
                        }
                      >
                        {row.filteredBalance < 0
                          ? `-${formatAmount(Math.abs(row.filteredBalance))}`
                          : formatAmount(row.filteredBalance)}
                      </span>
                      {isPeriodSubset && (
                        <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 leading-tight">
                          {isTe ? 'మొత్తం:' : 'All:'} {formatSignedBalance(g.totalBalance)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            /* Chronological Individual Bills Statement (with Running Total Bal + History Button) */
            filteredEntries.map((item) => {
              const showBillSubLabel =
                item.customerTotalBills > 1 &&
                Math.abs(item.runningBalance - item.balance) > 0.005;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openEditModal(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openEditModal(item);
                    }
                  }}
                  className="px-3 py-2.5 even:bg-slate-50/70 dark:even:bg-slate-800/30 hover:bg-amber-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer space-y-1.5"
                >
                  {/* Compact Identity Line: DATE · ID · NAME (+ Same-day Bill badge / History button) */}
                  <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatShortDate(item.date)}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-[11px] font-black text-[#0F274D] dark:text-amber-300 uppercase shrink-0">
                        {item.accountNumber ? `ID-${item.accountNumber}` : 'ID-'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-black uppercase text-slate-900 dark:text-white truncate">
                        {item.relationPrefix ? `${item.relationPrefix} ` : ''}
                        {item.customerName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.note && (
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[90px] hidden sm:inline">
                          {item.note}
                        </span>
                      )}
                      {item.customerTotalBills > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setHistoryCustomerKey(item.customerKey);
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold transition-colors shrink-0 ${
                            item.sameDayCount > 1
                              ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/40'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                          title={
                            isTe
                              ? 'కస్టమర్ లావాదేవీల చరిత్ర చూడండి'
                              : 'View customer transaction history'
                          }
                        >
                          <History className="w-3 h-3 shrink-0" />
                          <span>
                            {item.sameDayCount > 1
                              ? isTe
                                ? `బిల్ ${item.sameDayIndex}/${item.sameDayCount}`
                                : `Bill ${item.sameDayIndex}/${item.sameDayCount}`
                              : isTe
                              ? `హిస్టరీ (${item.customerTotalBills})`
                              : `History (${item.customerTotalBills})`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Single Aligned Bank Statement Line: MOBILE NO | CREDIT | DEBIT | RUNNING BALANCE */}
                  <div className="grid grid-cols-[1.2fr_0.9fr_0.9fr_1fr] items-center text-xs sm:text-sm">
                    <div className="min-w-0 pr-1">
                      {item.mobile ? (
                        <a
                          href={`tel:${item.mobile}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-mono text-[11px] sm:text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline tabular-nums truncate max-w-full"
                          title={item.mobile}
                        >
                          <Phone className="w-3 h-3 shrink-0" />
                          <span className="truncate">{item.mobile}</span>
                        </a>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-600">
                          —
                        </span>
                      )}
                      {item.note && (
                        <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate sm:hidden mt-0.5">
                          {item.note}
                        </p>
                      )}
                    </div>

                    <div className="text-right pr-1.5 font-mono font-extrabold tabular-nums truncate">
                      {item.credit > 0 ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          +{formatAmount(item.credit)}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </div>

                    <div className="text-right pr-1.5 font-mono font-extrabold tabular-nums truncate">
                      {item.debit > 0 ? (
                        <span className="text-rose-600 dark:text-rose-400">
                          -{formatAmount(item.debit)}
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </div>

                    <div className="text-right font-mono font-black tabular-nums truncate">
                      <span
                        className={
                          item.runningBalance < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-[#0F274D] dark:text-white'
                        }
                      >
                        {item.runningBalance < 0
                          ? `-${formatAmount(Math.abs(item.runningBalance))}`
                          : formatAmount(item.runningBalance)}
                      </span>
                      {showBillSubLabel && (
                        <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 leading-tight">
                          {isTe ? 'ఈ బిల్:' : 'Bill:'}{' '}
                          {item.balance > 0
                            ? `+${formatAmount(item.balance)}`
                            : item.balance < 0
                            ? `-${formatAmount(Math.abs(item.balance))}`
                            : '0'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Total Balance Summary Strip for multi-bill customers */}
                  {item.customerTotalBills > 1 && (
                    <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-bold text-slate-600 dark:text-slate-400 border-t border-slate-100/90 dark:border-slate-800/80">
                      <span className="truncate">
                        {isTe
                          ? `మొత్తం ${item.customerTotalBills} బిల్లులు (+${formatAmount(item.customerTotalCredit)} / -${formatAmount(item.customerTotalDebit)})`
                          : `${item.customerTotalBills} Bills (+${formatAmount(item.customerTotalCredit)} / -${formatAmount(item.customerTotalDebit)})`}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHistoryCustomerKey(item.customerKey);
                        }}
                        className="font-mono font-black text-[#0F274D] dark:text-amber-300 hover:underline shrink-0"
                      >
                        {isTe ? 'టోటల్ బ్యాలెన్స్:' : 'Total Bal:'}{' '}
                        {formatSignedBalance(item.customerTotalBalance)} →
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Statement Totals Footer Row (Aligned to exact same 1-line grid) */}
        <div className="bg-slate-100 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 grid grid-cols-[1.2fr_0.9fr_0.9fr_1fr] items-center px-3 py-2.5 text-xs sm:text-sm">
          <div className="font-black uppercase tracking-wide text-slate-700 dark:text-slate-200 truncate pr-1">
            {t.totalRegisterLabel} ({filteredEntries.length})
          </div>
          <div className="text-right pr-1.5 font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
            +{formatAmount(totals.credit)}
          </div>
          <div className="text-right pr-1.5 font-mono font-black text-rose-600 dark:text-rose-400 tabular-nums truncate">
            -{formatAmount(totals.debit)}
          </div>
          <div className="text-right font-mono font-black text-[#0F274D] dark:text-amber-300 tabular-nums truncate">
            {totals.balance < 0
              ? `-${formatAmount(Math.abs(totals.balance))}`
              : formatAmount(totals.balance)}
          </div>
        </div>
      </div>

      {/* Customer Full Transaction History Modal (Same-Day Multi-Bill + All-Time Running History) */}
      {activeHistoryGroup && (
        <div
          role="dialog"
          aria-modal="true"
          data-no-tab-swipe
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={() => setHistoryCustomerKey(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[92vh] flex flex-col"
          >
            {/* Header */}
            <div className="bg-[#0F274D] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <History className="w-4 h-4 text-amber-300 shrink-0" />
                  <h3 className="font-black text-base uppercase truncate">
                    {activeHistoryGroup.relationPrefix
                      ? `${activeHistoryGroup.relationPrefix} `
                      : ''}
                    {activeHistoryGroup.displayName}
                  </h3>
                  {activeHistoryGroup.accountNumber && (
                    <span className="px-2 py-0.5 rounded-md bg-white text-black font-mono font-black text-[11px] shrink-0">
                      ID-{activeHistoryGroup.accountNumber}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-slate-200">
                  {activeHistoryGroup.mobile && (
                    <a
                      href={`tel:${activeHistoryGroup.mobile}`}
                      className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 hover:underline"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{activeHistoryGroup.mobile}</span>
                    </a>
                  )}
                  <span className="font-bold text-slate-300">
                    {activeHistoryGroup.billCount}{' '}
                    {isTe ? 'మొత్తం బిల్లులు' : 'Total Bills'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const g = activeHistoryGroup;
                    setHistoryCustomerKey(null);
                    openAddModal({
                      customerId: g.linkedCustomer?.id || g.entriesChronological[0]?.customerId || '',
                      accountNumber: g.accountNumber,
                      customerName: g.displayName,
                      relationPrefix: g.relationPrefix,
                      mobile: g.mobile,
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs min-h-[34px]"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                  <span>{isTe ? 'బిల్లు చేర్చు' : 'Add Bill'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryCustomerKey(null)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-slate-200"
                  aria-label={t.cancel}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Combined Customer Summary Strip */}
            <div className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-700 shrink-0">
              <div className="px-3 py-2.5 min-w-0">
                <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 truncate">
                  {t.totalCreditLabel} (+)
                </p>
                <p className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                  +₹{formatAmount(activeHistoryGroup.totalCredit)}
                </p>
              </div>
              <div className="px-3 py-2.5 min-w-0">
                <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 truncate">
                  {t.totalDebitLabel} (-)
                </p>
                <p className="font-mono text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums truncate">
                  -₹{formatAmount(activeHistoryGroup.totalDebit)}
                </p>
              </div>
              <div className="px-3 py-2.5 min-w-0">
                <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 truncate">
                  {isTe ? 'టోటల్ బ్యాలెన్స్' : 'Total Balance'}
                </p>
                <p
                  className={`font-mono text-sm font-black tabular-nums truncate ${
                    activeHistoryGroup.totalBalance < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-[#0F274D] dark:text-amber-300'
                  }`}
                >
                  {formatSignedBalance(activeHistoryGroup.totalBalance)}
                </p>
              </div>
            </div>

            {/* Date-Grouped Chronological Transaction History */}
            <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
              {activeHistoryGroup.dateGroupsDesc.map((dayGroup) => {
                const isMultiDay = dayGroup.bills.length >= 2;
                return (
                  <div
                    key={dayGroup.date}
                    className={`rounded-2xl border overflow-hidden ${
                      isMultiDay
                        ? 'border-amber-300 dark:border-amber-600/60 bg-amber-50/30 dark:bg-slate-800/50'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {/* Date Subheader */}
                    <div className="px-3 py-2 bg-slate-100/90 dark:bg-slate-800 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-[#0F274D] dark:text-amber-300 shrink-0" />
                        <span className="font-mono text-xs font-black text-slate-900 dark:text-white">
                          {formatFullDate(dayGroup.date, language)}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-lg ${
                          isMultiDay
                            ? 'bg-amber-200 text-amber-950 dark:bg-amber-500 dark:text-slate-950'
                            : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {dayGroup.bills.length}{' '}
                        {isTe
                          ? 'బిల్లులు'
                          : dayGroup.bills.length === 1
                          ? 'Bill'
                          : 'Bills'}
                      </span>
                    </div>

                    {/* Individual Bills on That Date */}
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {dayGroup.bills.map((bill, idx) => (
                        <div
                          key={bill.id}
                          onClick={() => {
                            setHistoryCustomerKey(null);
                            openEditModal(bill);
                          }}
                          className="px-3 py-2.5 hover:bg-amber-50/70 dark:hover:bg-slate-800/80 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono font-black text-[#0F274D] dark:text-amber-300">
                                #{idx + 1}
                              </span>
                              {formatShortTime(bill.createdAt) && (
                                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                                  {formatShortTime(bill.createdAt)}
                                </span>
                              )}
                              {bill.note && (
                                <span className="text-slate-700 dark:text-slate-300 font-bold truncate">
                                  · {bill.note}
                                </span>
                              )}
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                              <Edit3 className="w-3 h-3" />
                              <span>{isTe ? 'మార్చు' : 'Edit'}</span>
                            </span>
                          </div>

                          <div className="grid grid-cols-3 items-center font-mono text-xs sm:text-sm">
                            <div className="font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {bill.credit > 0 ? `+${formatAmount(bill.credit)}` : '—'}
                            </div>
                            <div className="text-center font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                              {bill.debit > 0 ? `-${formatAmount(bill.debit)}` : '—'}
                            </div>
                            <div className="text-right font-black tabular-nums">
                              <span
                                className={
                                  bill.runningBalance < 0
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-[#0F274D] dark:text-white'
                                }
                              >
                                {isTe ? 'బ్యాలెన్స్:' : 'Bal:'}{' '}
                                {formatSignedBalance(bill.runningBalance)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Same-Day Multi-Bill Combined Total Footer (+ and - combined for this day) */}
                    {isMultiDay && (
                      <div className="px-3 py-2 bg-amber-100/75 dark:bg-amber-500/15 border-t border-amber-200 dark:border-amber-600/40 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wide text-amber-950 dark:text-amber-300">
                          <span>
                            {isTe
                              ? `ఈరోజు మొత్తం (${dayGroup.bills.length} బిల్లులు కలిపి)`
                              : `Day Combined (${dayGroup.bills.length} Bills)`}
                          </span>
                          <span className="font-mono">
                            {isTe ? 'రోజు నెట్:' : 'Day Net:'}{' '}
                            {dayGroup.dayBalance >= 0
                              ? `+₹${formatAmount(dayGroup.dayBalance)}`
                              : `-₹${formatAmount(Math.abs(dayGroup.dayBalance))}`}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 font-mono text-xs font-black tabular-nums">
                          <div className="text-emerald-800 dark:text-emerald-300">
                            +₹{formatAmount(dayGroup.dayCredit)}
                          </div>
                          <div className="text-center text-rose-700 dark:text-rose-300">
                            -₹{formatAmount(dayGroup.dayDebit)}
                          </div>
                          <div className="text-right text-[#0F274D] dark:text-amber-300">
                            {isTe ? 'టోటల్:' : 'Closing:'}{' '}
                            {formatSignedBalance(dayGroup.runningBalanceEnd)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Bank Statement Entry Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-no-tab-swipe
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 max-h-[92vh] overflow-y-auto"
          >
            {/* Modal Header */}
            <div className="bg-[#0F274D] text-white px-4 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-amber-300" />
                <h3 className="font-black text-base">
                  {editingEntry ? t.editBalanceRow : t.addBalanceRow}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-200"
                aria-label={t.cancel}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-4 space-y-3">
              {formError && (
                <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold px-3 py-2 rounded-xl">
                  {formError}
                </div>
              )}

              {/* Row 1: A/C + DATE */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    {t.colAc}
                  </label>
                  <input
                    ref={acInputRef}
                    type="text"
                    maxLength={64}
                    value={formAc}
                    onChange={(e) => setFormAc(e.target.value)}
                    placeholder="e.g. 559"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-black uppercase text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    {t.colDate}
                  </label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                  />
                </div>
              </div>

              {/* Row 2: Relation Prefix + Customer Name */}
              <div className="grid grid-cols-[88px_1fr] gap-2.5">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    S/O · W/O
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={formRelation}
                    onChange={(e) => setFormRelation(e.target.value)}
                    placeholder="S/O"
                    className="w-full px-2.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-extrabold uppercase text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    {t.colName} *
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="DEVERI / RAMA DEVI"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-black uppercase text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                  />
                </div>
              </div>

              {/* Quick Customer List Auto-Fill Suggestions (Stickies Pin Grid + "Search any") */}
              {activeFedCustomersCount > 0 && (
                <div
                  data-no-tab-swipe
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  className="rounded-xl overflow-hidden border border-[#D8C9A9] dark:border-slate-700 bg-[#E7DCC4] dark:bg-[#1C1914] bg-[radial-gradient(rgba(110,82,36,0.10)_1px,transparent_0)] [background-size:7px_7px] shadow-xs"
                >
                  {/* Stickies-Style White Search Bar with Teal Bottom Border */}
                  <div
                    onClick={() => pickSearchInputRef.current?.focus()}
                    className="bg-white dark:bg-slate-900 border-b-[2.5px] border-[#00897B] dark:border-teal-400 px-2 py-1.5 flex items-center gap-1.5 cursor-text"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (pickSearchQuery) {
                          setPickSearchQuery('');
                        }
                        pickSearchInputRef.current?.focus();
                      }}
                      aria-label={pickSearchQuery ? 'Clear search' : 'Search'}
                      className="p-1 rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4 stroke-[2.2]" />
                    </button>

                    {/* Mini Sticky-Note Pin Badge Icon */}
                    <div
                      aria-hidden="true"
                      className="w-6 h-6 rounded-md bg-gradient-to-br from-[#FFF27A] to-[#F3D849] border border-[#DEC12B] shadow-2xs flex flex-col items-center justify-center shrink-0"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-red-600 border border-red-800/40 -mt-0.5 mb-0.5" />
                      <span className="w-3 h-[1.5px] bg-slate-700/50 rounded-full mb-0.5" />
                      <span className="w-2.5 h-[1.5px] bg-slate-700/40 rounded-full" />
                    </div>

                    {!pickSearchQuery.trim() && (
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-0.5" />
                    )}

                    <input
                      ref={pickSearchInputRef}
                      type="search"
                      value={pickSearchQuery}
                      onChange={(e) => setPickSearchQuery(e.target.value)}
                      placeholder="Search any"
                      aria-label="Search any"
                      autoComplete="off"
                      spellCheck={false}
                      className="flex-1 min-w-0 bg-transparent text-[14px] font-medium text-slate-900 dark:text-white caret-[#00897B] placeholder:font-normal placeholder:text-slate-400 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
                    />

                    {pickSearchQuery ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#00897B]/12 text-[#00796B] dark:bg-teal-500/20 dark:text-teal-300 tabular-nums">
                          {customerSuggestions.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPickSearchQuery('');
                            pickSearchInputRef.current?.focus();
                          }}
                          className="p-1 rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          aria-label="Clear"
                        >
                          <X className="w-4 h-4 stroke-[2.2]" />
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {activeFedCustomersCount}
                      </span>
                    )}
                  </div>

                  {/* 3-Column Colored Pinned Sticky Notes Customer Picker */}
                  {customerSuggestions.length === 0 ? (
                    <p className="p-3.5 text-center text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isTe ? 'సరిపోయే కస్టమర్లు లేరు' : 'No matching customers'}
                    </p>
                  ) : (
                    <div
                      data-no-tab-swipe
                      className="p-2.5 grid grid-cols-3 gap-2 max-h-44 overflow-y-auto"
                    >
                      {customerSuggestions.map((c) => {
                        const isPicked = formCustomerId === c.id;
                        const theme =
                          STICKY_PICKER_THEMES[c.color] || STICKY_PICKER_THEMES.yellow;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handlePickCustomer(c)}
                            className={`relative mt-1 rounded-[3px] border px-2 pt-3.5 pb-1.5 text-left transition-all shadow-[0_3px_6px_rgba(62,43,12,0.22)] hover:-translate-y-0.5 active:scale-97 ${
                              theme.paper
                            } ${
                              isPicked
                                ? 'border-[#0F274D] ring-2 ring-[#0F274D] dark:ring-amber-400'
                                : theme.border
                            }`}
                          >
                            {/* Centered Red 3D Push-Pin */}
                            <span
                              aria-hidden="true"
                              className="absolute -top-1.5 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                            >
                              <span className="w-3 h-3 rounded-full bg-gradient-to-br from-red-400 via-red-600 to-red-800 border border-red-900/50 shadow-[0_1.5px_2px_rgba(0,0,0,0.4)] relative">
                                <span className="absolute top-0.5 left-0.5 w-1 h-0.5 rounded-full bg-white/65" />
                              </span>
                            </span>

                            {isPicked && (
                              <span className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-[#0F274D] text-white flex items-center justify-center">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}

                            <span className="block text-[11px] font-extrabold text-slate-950 line-clamp-2 uppercase leading-tight break-words">
                              {c.name}
                            </span>
                            <span className="block font-mono text-[9.5px] font-bold text-slate-900/85 truncate mt-0.5">
                              {c.accountNumber
                                ? `ID-${c.accountNumber}`
                                : c.mobile || '—'}
                            </span>
                            {c.accountNumber && c.mobile && (
                              <span className="block font-mono text-[9px] font-semibold text-slate-800/80 truncate">
                                {c.mobile}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Row 3: Mobile No + Credit + Debit + Balance */}
              <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr_1fr_1fr] gap-2">
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    {t.colMobile}
                  </label>
                  <input
                    type="tel"
                    maxLength={32}
                    value={formMobile}
                    onChange={(e) => setFormMobile(e.target.value)}
                    placeholder="9848012345"
                    className="w-full px-2.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                  />
                </div>

                <div className="grid grid-cols-3 sm:contents gap-2">
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1 truncate">
                      {t.colCredit} (+)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={formCredit}
                      onChange={(e) => handleCreditChange(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-2.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 font-mono font-black text-sm text-emerald-800 dark:text-emerald-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-1 truncate">
                      {t.colDebit} (-)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={formDebit}
                      onChange={(e) => handleDebitChange(e.target.value)}
                      placeholder="0"
                      className="w-full px-2.5 py-2.5 rounded-xl bg-rose-50/50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 font-mono font-black text-sm text-rose-700 dark:text-rose-300 focus:outline-hidden focus:ring-2 focus:ring-rose-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#0F274D] dark:text-amber-300 mb-1 truncate">
                      {t.colBal}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={formBalance}
                      onChange={(e) => {
                        setIsBalanceManual(true);
                        setFormBalance(e.target.value);
                      }}
                      placeholder="0"
                      className="w-full px-2.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-black text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                    />
                  </div>
                </div>
              </div>

              {/* Live Combined Balance Preview when Customer already has Bills */}
              {modalCustomerPreview && modalCustomerPreview.otherBillsCount > 0 && (
                <div className="rounded-2xl bg-amber-50/90 dark:bg-slate-800/90 border border-amber-300/80 dark:border-amber-600/40 px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-extrabold text-amber-950 dark:text-amber-300">
                      {modalCustomerPreview.sameDayCount > 0
                        ? isTe
                          ? `${formatShortDate(formDate)} న ఇప్పటికే ${modalCustomerPreview.sameDayCount} బిల్లు(లు) ఉన్నాయి`
                          : `${modalCustomerPreview.sameDayCount} bill(s) already on ${formatShortDate(formDate)}`
                        : isTe
                        ? `పాత బిల్లులు (${modalCustomerPreview.otherBillsCount})`
                        : `Previous Bills (${modalCustomerPreview.otherBillsCount})`}
                    </span>
                    {modalCustomerPreview.existingGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetKey = modalCustomerPreview.customerKey;
                          setIsModalOpen(false);
                          setHistoryCustomerKey(targetKey);
                        }}
                        className="inline-flex items-center gap-1 font-extrabold text-[#0F274D] dark:text-amber-300 hover:underline"
                      >
                        <History className="w-3 h-3" />
                        <span>
                          {isTe
                            ? `హిస్టరీ (${modalCustomerPreview.existingGroup.billCount})`
                            : `History (${modalCustomerPreview.existingGroup.billCount})`}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1 border-t border-amber-200/80 dark:border-slate-700">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[9px] font-sans font-bold uppercase">
                        {isTe ? 'పాత బ్యాలెన్స్' : 'Prev Bal'}
                      </span>
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {formatSignedBalance(modalCustomerPreview.prevBalance)}
                      </span>
                    </div>
                    <div className="text-center">
                      <span className="text-slate-500 dark:text-slate-400 block text-[9px] font-sans font-bold uppercase">
                        {isTe ? 'ఈ బిల్లు (+ / -)' : 'This Bill'}
                      </span>
                      <span
                        className={`font-extrabold ${
                          modalCustomerPreview.currentDelta < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {modalCustomerPreview.currentDelta >= 0
                          ? `+₹${formatAmount(modalCustomerPreview.currentDelta)}`
                          : `-₹${formatAmount(Math.abs(modalCustomerPreview.currentDelta))}`}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 dark:text-slate-400 block text-[9px] font-sans font-bold uppercase">
                        {isTe ? 'కొత్త టోటల్ బ్యాలెన్స్' : 'New Total Bal'}
                      </span>
                      <span className="font-black text-[#0F274D] dark:text-amber-300">
                        {formatSignedBalance(modalCustomerPreview.newTotalBalance)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Row 4: Optional Note */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                  {t.textNoteLabel}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder={isTe ? 'బిల్లు / చిన్న గమనిక (ఐచ్ఛికం)...' : 'Bill / short note (optional)...'}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#0F274D] dark:focus:ring-amber-400"
                />
              </div>

              {/* Actions */}
              {editingEntry && confirmDeleteId === editingEntry.id ? (
                <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    {isTe ? 'ఈ ఎంట్రీని తొలగించాలా?' : 'Delete this statement row?'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteEntry(editingEntry.id);
                        setIsModalOpen(false);
                        showNotice(isTe ? 'ఎంట్రీ తొలగించబడింది' : 'Entry deleted');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-extrabold"
                    >
                      {t.deleteReminder}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-1">
                  {editingEntry ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(editingEntry.id)}
                      className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-bold text-xs min-h-[42px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.deleteReminder}</span>
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-slate-200/80 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs min-h-[42px]"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F274D] hover:bg-[#173A73] dark:bg-amber-500 dark:hover:bg-amber-600 text-white dark:text-slate-950 font-extrabold text-xs shadow-sm min-h-[42px]"
                    >
                      <Check className="w-4 h-4" />
                      <span>{t.save}</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
