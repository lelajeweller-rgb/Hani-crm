import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ArrowDownLeft,
  ArrowUpRight,
  FileBarChart2,
  Plus,
  Search,
  X,
  Phone,
  MapPin,
  Calendar,
  Pencil,
  Trash2,
  Printer,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
  ShieldCheck,
  DatabaseBackup,
  ArrowLeft,
  Clock,
  Wallet,
  HardDrive,
} from 'lucide-react';
import { Language } from '../types';
import {
  addDailyAccountTransaction,
  createDailyAccountsBackupPayload,
  createTransactionRequestId,
  DailyAccountCustomer,
  DailyAccountNoteColor,
  DailyAccountTransaction,
  deleteDailyAccountCustomer,
  deleteDailyAccountTransaction,
  generateNextAcNo,
  getLastBackupTimestamp,
  getLocalDateKey,
  importDailyAccountsBackup,
  loadDailyAccountsSnapshot,
  saveDailyAccountCustomer,
  setLastBackupTimestamp,
} from '../services/dailyAccountsDb';
import { downloadFileBlob, getDownloadErrorMessage } from '../utils/fileDownload';
import { HighlightText } from './HighlightText';

interface DailyAccountsViewProps {
  language: Language;
  todayKey: string;
  onCountChange?: (count: number) => void;
}

type AccountsTab = 'dashboard' | 'customers' | 'credit' | 'deposit' | 'reports';
type ReportSubTab = 'daily' | 'monthly' | 'backup';

const NOTE_COLORS: {
  id: DailyAccountNoteColor;
  labelEn: string;
  labelTe: string;
  headerBg: string;
  headerText: string;
  bodyBg: string;
  border: string;
  swatch: string;
  line: string;
}[] = [
  {
    id: 'yellow',
    labelEn: 'Yellow',
    labelTe: 'పసుపు',
    headerBg: 'bg-[#F8DC5B]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#FFF9CE]',
    border: 'border-[#E6CE5C]',
    swatch: 'bg-[#F8DC5B]',
    line: 'border-[#EBD98A]',
  },
  {
    id: 'orange',
    labelEn: 'Orange',
    labelTe: 'ఆరెంజ్',
    headerBg: 'bg-[#F9B45A]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#FFECD2]',
    border: 'border-[#E6A24C]',
    swatch: 'bg-[#F9B45A]',
    line: 'border-[#EBC89A]',
  },
  {
    id: 'red',
    labelEn: 'Red',
    labelTe: 'ఎరుపు',
    headerBg: 'bg-[#F38C8C]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#FFE4E4]',
    border: 'border-[#DF7878]',
    swatch: 'bg-[#F38C8C]',
    line: 'border-[#E8B8B8]',
  },
  {
    id: 'green',
    labelEn: 'Green',
    labelTe: 'ఆకుపచ్చ',
    headerBg: 'bg-[#94E09E]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#E3F9E6]',
    border: 'border-[#7CCB86]',
    swatch: 'bg-[#94E09E]',
    line: 'border-[#B4E0BA]',
  },
  {
    id: 'blue',
    labelEn: 'Blue',
    labelTe: 'నీలం',
    headerBg: 'bg-[#8DC7F8]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#E3F2FD]',
    border: 'border-[#76B1E3]',
    swatch: 'bg-[#8DC7F8]',
    line: 'border-[#B6D7F2]',
  },
  {
    id: 'purple',
    labelEn: 'Purple',
    labelTe: 'ఊదా',
    headerBg: 'bg-[#C7A6F5]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#F2E8FF]',
    border: 'border-[#B08DE0]',
    swatch: 'bg-[#C7A6F5]',
    line: 'border-[#D5C0F0]',
  },
  {
    id: 'teal',
    labelEn: 'Teal',
    labelTe: 'టీల్',
    headerBg: 'bg-[#7EDDD3]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#E0F7F4]',
    border: 'border-[#65C4BA]',
    swatch: 'bg-[#7EDDD3]',
    line: 'border-[#A7DFD9]',
  },
  {
    id: 'gray',
    labelEn: 'Gray',
    labelTe: 'బూడిద',
    headerBg: 'bg-[#CBD5E1]',
    headerText: 'text-slate-950',
    bodyBg: 'bg-[#F1F5F9]',
    border: 'border-[#B4C1D0]',
    swatch: 'bg-[#CBD5E1]',
    line: 'border-[#D3DCE6]',
  },
];

function getPalette(color: DailyAccountNoteColor | undefined) {
  return NOTE_COLORS.find((c) => c.id === color) || NOTE_COLORS[0];
}

const moneyFmt = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${moneyFmt.format(safe)}`;
}

function formatDateDisplay(dateStr: string, language: Language): string {
  if (!dateStr || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return dateStr || '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

const MONTH_OPTIONS = [
  { value: 1, en: 'January', te: 'జనవరి' },
  { value: 2, en: 'February', te: 'ఫిబ్రవరి' },
  { value: 3, en: 'March', te: 'మార్చి' },
  { value: 4, en: 'April', te: 'ఏప్రిల్' },
  { value: 5, en: 'May', te: 'మే' },
  { value: 6, en: 'June', te: 'జూన్' },
  { value: 7, en: 'July', te: 'జూలై' },
  { value: 8, en: 'August', te: 'ఆగస్టు' },
  { value: 9, en: 'September', te: 'సెప్టెంబర్' },
  { value: 10, en: 'October', te: 'అక్టోబర్' },
  { value: 11, en: 'November', te: 'నవంబర్' },
  { value: 12, en: 'December', te: 'డిసెంబర్' },
];

export const DailyAccountsView: React.FC<DailyAccountsViewProps> = ({
  language,
  todayKey,
  onCountChange,
}) => {
  const isTe = language === 'te';
  const effectiveToday =
    todayKey && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(todayKey)
      ? todayKey
      : getLocalDateKey();

  const [tab, setTab] = useState<AccountsTab>('dashboard');
  const [reportTab, setReportTab] = useState<ReportSubTab>('daily');
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<DailyAccountCustomer[]>([]);
  const [transactions, setTransactions] = useState<DailyAccountTransaction[]>([]);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => getLastBackupTimestamp());

  // Customer search & ColorNote Add/Edit form state
  const [customerQuery, setCustomerQuery] = useState('');
  const [isCustomerFormOpen, setIsCustomerFormOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [formAcNo, setFormAcNo] = useState('');
  const [formName, setFormName] = useState('');
  const [formMobile, setFormMobile] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formOpeningBalance, setFormOpeningBalance] = useState('0');
  const [formRegDate, setFormRegDate] = useState(effectiveToday);
  const [formNotes, setFormNotes] = useState('');
  const [formColor, setFormColor] = useState<DailyAccountNoteColor>('yellow');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Confirm delete states (no window.confirm)
  const [confirmDeleteCust, setConfirmDeleteCust] = useState<DailyAccountCustomer | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<DailyAccountTransaction | null>(null);

  // Customer Ledger modal state
  const [ledgerCustomerId, setLedgerCustomerId] = useState<string | null>(null);
  const [ledgerFromDate, setLedgerFromDate] = useState('');
  const [ledgerToDate, setLedgerToDate] = useState('');

  // Credit / Deposit Entry state
  const [txDate, setTxDate] = useState(effectiveToday);
  const [txCustomerId, setTxCustomerId] = useState('');
  const [txSearch, setTxSearch] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txError, setTxError] = useState<string | null>(null);
  const [isSubmittingTx, setIsSubmittingTx] = useState(false);
  const txRequestIdRef = useRef<string>(createTransactionRequestId());

  // Reports state
  const [dailyReportDate, setDailyReportDate] = useState(effectiveToday);
  const [monthlyYear, setMonthlyYear] = useState(() => parseInt(effectiveToday.slice(0, 4), 10) || 2026);
  const [monthlyMonth, setMonthlyMonth] = useState(() => parseInt(effectiveToday.slice(5, 7), 10) || 1);
  const [expandedMonthlyCustId, setExpandedMonthlyCustId] = useState<string | null>(null);

  // Backup import state
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImportData, setPendingImportData] = useState<{
    raw: unknown;
    customersCount: number;
    txCount: number;
  } | null>(null);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setNotice({ text, tone });
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3800);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const snap = await loadDailyAccountsSnapshot();
      setCustomers(snap.customers);
      setTransactions(snap.transactions);
      onCountChange?.(snap.customers.length);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isTe ? 'డేటా లోడ్ కాలేదు' : 'Failed to load local data',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [isTe, onCountChange, showToast]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Derived Totals (Dashboard always reflects live totals; Total Outstanding = sum of ALL customers' latest balances)
  const dashboardStats = useMemo(() => {
    const totalCustomers = customers.length;
    const totalOutstanding = customers.reduce(
      (sum, c) => sum + (Number(c.currentBalance) || 0),
      0
    );
    let todayCredit = 0;
    let todayDeposit = 0;
    let todayTxCount = 0;

    for (const tx of transactions) {
      if (tx.date === effectiveToday) {
        todayTxCount += 1;
        if (tx.type === 'credit') todayCredit += Number(tx.amount) || 0;
        else todayDeposit += Number(tx.amount) || 0;
      }
    }

    return {
      totalCustomers,
      todayCredit: Math.round(todayCredit * 100) / 100,
      todayDeposit: Math.round(todayDeposit * 100) / 100,
      totalOutstanding: Math.round(totalOutstanding * 100) / 100,
      todayTxCount,
    };
  }, [customers, transactions, effectiveToday]);

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const selectedTxCustomer = useMemo(
    () => (txCustomerId ? customerMap.get(txCustomerId) || null : null),
    [customerMap, txCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers;
    const qDigits = q.replace(/\D+/g, '');
    return customers.filter((c) => {
      if (c.acNo.toLowerCase().includes(q)) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.address.toLowerCase().includes(q)) return true;
      if (qDigits && c.mobile.replace(/\D+/g, '').includes(qDigits)) return true;
      return c.mobile.toLowerCase().includes(q);
    });
  }, [customers, customerQuery]);

  const filteredTxPickerCustomers = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    if (!q) return customers;
    const qDigits = q.replace(/\D+/g, '');
    return customers.filter(
      (c) =>
        c.acNo.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (qDigits ? c.mobile.replace(/\D+/g, '').includes(qDigits) : false)
    );
  }, [customers, txSearch]);

  // Customer Ledger
  const ledgerCustomer = useMemo(
    () => (ledgerCustomerId ? customerMap.get(ledgerCustomerId) || null : null),
    [customerMap, ledgerCustomerId]
  );

  const ledgerRows = useMemo(() => {
    if (!ledgerCustomer) return [];
    return transactions.filter((t) => {
      if (t.customerId !== ledgerCustomer.id) return false;
      if (ledgerFromDate && t.date < ledgerFromDate) return false;
      if (ledgerToDate && t.date > ledgerToDate) return false;
      return true;
    });
  }, [transactions, ledgerCustomer, ledgerFromDate, ledgerToDate]);

  const ledgerSummary = useMemo(() => {
    const totalCredit = ledgerRows
      .filter((t) => t.type === 'credit')
      .reduce((s, t) => s + t.amount, 0);
    const totalDeposit = ledgerRows
      .filter((t) => t.type === 'deposit')
      .reduce((s, t) => s + t.amount, 0);
    return {
      totalCredit: Math.round(totalCredit * 100) / 100,
      totalDeposit: Math.round(totalDeposit * 100) / 100,
    };
  }, [ledgerRows]);

  // Daily Report
  const dailyReportRows = useMemo(
    () => transactions.filter((t) => t.date === dailyReportDate),
    [transactions, dailyReportDate]
  );

  const dailyReportTotals = useMemo(() => {
    const totalCredit = dailyReportRows
      .filter((t) => t.type === 'credit')
      .reduce((s, t) => s + t.amount, 0);
    const totalDeposit = dailyReportRows
      .filter((t) => t.type === 'deposit')
      .reduce((s, t) => s + t.amount, 0);
    return {
      totalCredit: Math.round(totalCredit * 100) / 100,
      totalDeposit: Math.round(totalDeposit * 100) / 100,
      netIncrease: Math.round((totalCredit - totalDeposit) * 100) / 100,
      // Explicitly sum of latest balances of ALL customers
      totalOutstanding: dashboardStats.totalOutstanding,
    };
  }, [dailyReportRows, dashboardStats.totalOutstanding]);

  // Monthly Report
  const monthlyPrefix = `${monthlyYear}-${String(monthlyMonth).padStart(2, '0')}`;
  const monthlyTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(monthlyPrefix)),
    [transactions, monthlyPrefix]
  );

  const monthlyStats = useMemo(() => {
    let totalCredit = 0;
    let totalDeposit = 0;
    const byCust = new Map<
      string,
      {
        customerId: string;
        acNo: string;
        customerName: string;
        credit: number;
        deposit: number;
        txs: DailyAccountTransaction[];
      }
    >();

    for (const t of monthlyTransactions) {
      if (t.type === 'credit') totalCredit += t.amount;
      else totalDeposit += t.amount;

      const existing = byCust.get(t.customerId) || {
        customerId: t.customerId,
        acNo: t.acNo,
        customerName: t.customerName,
        credit: 0,
        deposit: 0,
        txs: [],
      };
      if (t.type === 'credit') existing.credit += t.amount;
      else existing.deposit += t.amount;
      existing.txs.push(t);
      byCust.set(t.customerId, existing);
    }

    const customerRows = Array.from(byCust.values()).sort((a, b) =>
      a.acNo.localeCompare(b.acNo)
    );

    return {
      totalCredit: Math.round(totalCredit * 100) / 100,
      totalDeposit: Math.round(totalDeposit * 100) / 100,
      netIncrease: Math.round((totalCredit - totalDeposit) * 100) / 100,
      customerRows,
    };
  }, [monthlyTransactions]);

  const availableYears = useMemo(() => {
    const curY = parseInt(effectiveToday.slice(0, 4), 10) || 2026;
    const set = new Set<number>([curY - 1, curY, curY + 1]);
    for (const t of transactions) {
      const y = parseInt(t.date.slice(0, 4), 10);
      if (Number.isFinite(y)) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [effectiveToday, transactions]);

  const recentTransactions = useMemo(
    () => [...transactions].reverse().slice(0, 6),
    [transactions]
  );

  // Actions
  const openAddCustomer = () => {
    setEditingCustomerId(null);
    setFormAcNo(generateNextAcNo(customers));
    setFormName('');
    setFormMobile('');
    setFormAddress('');
    setFormOpeningBalance('0');
    setFormRegDate(effectiveToday);
    setFormNotes('');
    setFormColor('yellow');
    setFormError(null);
    setIsCustomerFormOpen(true);
  };

  const openEditCustomer = (c: DailyAccountCustomer) => {
    setEditingCustomerId(c.id);
    setFormAcNo(c.acNo);
    setFormName(c.name);
    setFormMobile(c.mobile);
    setFormAddress(c.address);
    setFormOpeningBalance(String(c.openingBalance));
    setFormRegDate(c.registrationDate);
    setFormNotes(c.notes);
    setFormColor(c.color || 'yellow');
    setFormError(null);
    setIsCustomerFormOpen(true);
  };

  const clearCustomerForm = () => {
    setFormName('');
    setFormMobile('');
    setFormAddress('');
    setFormOpeningBalance('0');
    setFormNotes('');
    setFormError(null);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingCustomer) return;

    const trimmedName = formName.trim();
    const opening = formOpeningBalance.trim() === '' ? 0 : Number(formOpeningBalance);

    if (!trimmedName) {
      setFormError(isTe ? 'కస్టమర్ పేరు నమోదు చేయండి.' : 'Please enter customer name.');
      return;
    }
    if (!Number.isFinite(opening) || opening < 0) {
      setFormError(
        isTe
          ? 'ప్రారంభ బ్యాలెన్స్ 0 లేదా అంతకంటే ఎక్కువ ఉండాలి.'
          : 'Opening balance must be 0 or greater.'
      );
      return;
    }

    setIsSavingCustomer(true);
    try {
      const saved = await saveDailyAccountCustomer({
        id: editingCustomerId || undefined,
        acNo: formAcNo.trim(),
        name: trimmedName,
        mobile: formMobile.trim(),
        address: formAddress.trim(),
        openingBalance: opening,
        registrationDate: formRegDate || effectiveToday,
        notes: formNotes,
        color: formColor,
      });
      await refreshData();
      setIsCustomerFormOpen(false);
      setEditingCustomerId(null);
      setFormError(null);
      showToast(
        editingCustomerId
          ? isTe
            ? `${saved.name} (${saved.acNo}) వివరాలు అప్‌డేట్ అయ్యాయి.`
            : `Updated ${saved.name} (${saved.acNo}).`
          : isTe
          ? `కొత్త కస్టమర్ ${saved.name} (${saved.acNo}) సేవ్ అయింది!`
          : `Saved ${saved.name} (${saved.acNo})!`
      );
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isTe
          ? 'కస్టమర్ సేవ్ చేయడంలో లోపం'
          : 'Failed to save customer.'
      );
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!confirmDeleteCust) return;
    try {
      await deleteDailyAccountCustomer(confirmDeleteCust.id);
      if (ledgerCustomerId === confirmDeleteCust.id) setLedgerCustomerId(null);
      if (txCustomerId === confirmDeleteCust.id) setTxCustomerId('');
      const label = `${confirmDeleteCust.name} (${confirmDeleteCust.acNo})`;
      setConfirmDeleteCust(null);
      await refreshData();
      showToast(
        isTe ? `${label} తొలగించబడింది.` : `Deleted ${label}.`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isTe ? 'తొలగింపు విఫలమైంది' : 'Delete failed',
        'error'
      );
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!confirmDeleteTx) return;
    try {
      await deleteDailyAccountTransaction(confirmDeleteTx.id);
      setConfirmDeleteTx(null);
      await refreshData();
      showToast(
        isTe
          ? 'లావాదేవీ తొలగించి బ్యాలెన్స్ రీకాల్కులేట్ చేయబడింది.'
          : 'Transaction deleted and balances recalculated.'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isTe ? 'తొలగింపు విఫలమైంది' : 'Delete failed',
        'error'
      );
    }
  };

  const openEntryTab = (type: 'credit' | 'deposit', customerId?: string) => {
    setTxDate(effectiveToday);
    setTxAmount('');
    setTxNotes('');
    setTxError(null);
    txRequestIdRef.current = createTransactionRequestId();
    if (customerId) {
      setTxCustomerId(customerId);
    } else if (!txCustomerId && customers.length > 0) {
      setTxCustomerId(customers[0].id);
    }
    setTab(type);
  };

  const handleSubmitTransaction = async (
    e: React.FormEvent,
    type: 'credit' | 'deposit'
  ) => {
    e.preventDefault();
    if (isSubmittingTx) return;

    if (!selectedTxCustomer) {
      setTxError(isTe ? 'ముందుగా A/C నంబర్ ఎంచుకోండి.' : 'Please select an A/C Number.');
      return;
    }
    const amt = Number(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setTxError(
        isTe ? '0 కంటే ఎక్కువ సరైన మొత్తం నమోదు చేయండి.' : 'Please enter an amount greater than 0.'
      );
      return;
    }
    if (type === 'deposit' && amt > selectedTxCustomer.currentBalance + 0.001) {
      setTxError(
        isTe
          ? `జమ మొత్తం బాకీ (${formatInr(selectedTxCustomer.currentBalance)}) కంటే ఎక్కువగా ఉండకూడదు.`
          : `Deposit cannot exceed the outstanding balance (${formatInr(selectedTxCustomer.currentBalance)}).`
      );
      return;
    }

    setIsSubmittingTx(true);
    setTxError(null);
    try {
      const { transaction, customer } = await addDailyAccountTransaction({
        requestId: txRequestIdRef.current,
        customerId: selectedTxCustomer.id,
        date: txDate || effectiveToday,
        type,
        amount: amt,
        notes: txNotes,
      });
      await refreshData();
      // Reset idempotency key AFTER successful save
      txRequestIdRef.current = createTransactionRequestId();
      setTxAmount('');
      setTxNotes('');
      showToast(
        type === 'credit'
          ? isTe
            ? `బాకీ ${formatInr(transaction.amount)} నమోదైంది! కొత్త బ్యాలెన్స్: ${formatInr(customer.currentBalance)}`
            : `Credit ${formatInr(transaction.amount)} saved! New Balance: ${formatInr(customer.currentBalance)}`
          : isTe
          ? `జమ ${formatInr(transaction.amount)} నమోదైంది! మిగిలిన బ్యాలెన్స్: ${formatInr(customer.currentBalance)}`
          : `Deposit ${formatInr(transaction.amount)} saved! Remaining Balance: ${formatInr(customer.currentBalance)}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/exceed/i.test(msg)) {
        setTxError(
          isTe
            ? 'జమ మొత్తం మిగిలిన బాకీ కంటే ఎక్కువగా ఉండకూడదు.'
            : 'Deposit amount cannot exceed the outstanding balance.'
        );
      } else {
        setTxError(msg || (isTe ? 'సేవ్ చేయడంలో లోపం' : 'Failed to save transaction.'));
      }
    } finally {
      setIsSubmittingTx(false);
    }
  };

  // CSV & JSON Backup Export helpers
  const exportCsvFile = async (filename: string, headers: string[], rows: (string | number)[][]) => {
    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ];
    const mimeType = 'text/csv;charset=utf-8;';
    const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], { type: mimeType });
    const res = await downloadFileBlob(blob, filename, mimeType);
    if (res.ok) {
      showToast(isTe ? `${filename} డౌన్‌లోడ్ అయింది!` : `Exported ${filename}!`);
    } else {
      const errMsg = getDownloadErrorMessage(res, language);
      if (errMsg) showToast(errMsg, 'error');
    }
  };

  const handleExportBackupJson = async () => {
    try {
      const payload = await createDailyAccountsBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const filename = `daily_accounts_backup_${effectiveToday}.json`;
      const res = await downloadFileBlob(blob, filename, 'application/json');
      if (res.ok) {
        const iso = new Date().toISOString();
        setLastBackupTimestamp(iso);
        setLastBackupAt(iso);
        showToast(
          isTe
            ? 'JSON బ్యాకప్ ఫైల్ సేవ్/షేర్ చేయబడింది!'
            : 'JSON backup exported successfully!'
        );
      } else {
        const errMsg = getDownloadErrorMessage(res, language);
        if (errMsg) showToast(errMsg, 'error');
      }
    } catch {
      showToast(isTe ? 'బ్యాకప్ విఫలమైంది' : 'Backup export failed.', 'error');
    }
  };

  const handleBackupFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (
          !parsed ||
          !Array.isArray(parsed.customers) ||
          !Array.isArray(parsed.transactions)
        ) {
          throw new Error('Invalid format');
        }
        setPendingImportData({
          raw: parsed,
          customersCount: parsed.customers.length,
          txCount: parsed.transactions.length,
        });
      } catch {
        showToast(
          isTe
            ? 'సరైన JSON బ్యాకప్ ఫైల్ ఎంచుకోండి.'
            : 'Invalid JSON backup file.',
          'error'
        );
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (!pendingImportData) return;
    try {
      const result = await importDailyAccountsBackup(pendingImportData.raw);
      setPendingImportData(null);
      await refreshData();
      showToast(
        isTe
          ? `${result.customers} కస్టమర్లు, ${result.transactions} లావాదేవీలు రీస్టోర్ అయ్యాయి!`
          : `Restored ${result.customers} customers & ${result.transactions} transactions!`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : isTe ? 'రీస్టోర్ విఫలమైంది' : 'Restore failed.',
        'error'
      );
    }
  };

  const handleExportDailyCsv = () => {
    const headers = isTe
      ? ['తేదీ', 'సమయం', 'A/C నంబర్', 'కస్టమర్ పేరు', 'రకం', 'బాకీ (₹)', 'జమ (₹)', 'ముగింపు బ్యాలెన్స్ (₹)', 'గమనిక']
      : ['Date', 'Time', 'A/C No', 'Customer Name', 'Type', 'Credit (₹)', 'Deposit (₹)', 'Closing Balance (₹)', 'Notes'];
    const rows = dailyReportRows.map((t) => [
      t.date,
      t.time,
      t.acNo,
      t.customerName,
      t.type === 'credit' ? (isTe ? 'బాకీ' : 'Credit') : isTe ? 'జమ' : 'Deposit',
      t.type === 'credit' ? t.amount : 0,
      t.type === 'deposit' ? t.amount : 0,
      t.closingBalance,
      t.notes,
    ]);
    rows.push([
      dailyReportDate,
      '',
      '',
      isTe ? 'మొత్తం (Total)' : 'TOTAL',
      '',
      dailyReportTotals.totalCredit,
      dailyReportTotals.totalDeposit,
      dailyReportTotals.totalOutstanding,
      isTe ? 'మొత్తం బాకీ = అందరి తాజా బ్యాలెన్స్' : 'Total Outstanding = all customers latest balances',
    ]);
    void exportCsvFile(`daily_report_${dailyReportDate}.csv`, headers, rows);
  };

  const handleExportMonthlyCsv = () => {
    const headers = isTe
      ? ['నెల', 'A/C నంబర్', 'కస్టమర్ పేరు', 'బాకీ (₹)', 'జమ (₹)', 'నికర మార్పు (₹)', 'లావాదేవీలు']
      : ['Month', 'A/C No', 'Customer Name', 'Monthly Credit (₹)', 'Monthly Deposit (₹)', 'Net Increase (₹)', 'Transactions'];
    const rows = monthlyStats.customerRows.map((r) => [
      monthlyPrefix,
      r.acNo,
      r.customerName,
      r.credit,
      r.deposit,
      Math.round((r.credit - r.deposit) * 100) / 100,
      r.txs.length,
    ]);
    rows.push([
      monthlyPrefix,
      '',
      isTe ? 'మొత్తం (Total)' : 'TOTAL',
      monthlyStats.totalCredit,
      monthlyStats.totalDeposit,
      monthlyStats.netIncrease,
      monthlyTransactions.length,
    ]);
    void exportCsvFile(`monthly_report_${monthlyPrefix}.csv`, headers, rows);
  };

  const handleExportCustomerLedgerCsv = () => {
    if (!ledgerCustomer) return;
    const headers = isTe
      ? ['తేదీ', 'సమయం', 'రకం', 'మునుపటి బ్యాలెన్స్ (₹)', 'బాకీ (₹)', 'జమ (₹)', 'ముగింపు బ్యాలెన్స్ (₹)', 'గమనిక']
      : ['Date', 'Time', 'Type', 'Previous Balance (₹)', 'Credit (₹)', 'Deposit (₹)', 'Closing Balance (₹)', 'Notes'];
    const rows = ledgerRows.map((t) => [
      t.date,
      t.time,
      t.type === 'credit' ? (isTe ? 'బాకీ' : 'Credit') : isTe ? 'జమ' : 'Deposit',
      t.previousBalance,
      t.type === 'credit' ? t.amount : 0,
      t.type === 'deposit' ? t.amount : 0,
      t.closingBalance,
      t.notes,
    ]);
    void exportCsvFile(`ledger_${ledgerCustomer.acNo}_${effectiveToday}.csv`, headers, rows);
  };

  const handleExportAllCustomersCsv = () => {
    const headers = isTe
      ? ['A/C నంబర్', 'పేరు', 'మొబైల్', 'చిరునామా', 'ప్రారంభ బ్యాలెన్స్ (₹)', 'ప్రస్తుత బ్యాలెన్స్ (₹)', 'నమోదు తేదీ', 'గమనికలు']
      : ['A/C No', 'Name', 'Mobile', 'Address', 'Opening Balance (₹)', 'Current Balance (₹)', 'Registration Date', 'Notes'];
    const rows = customers.map((c) => [
      c.acNo,
      c.name,
      c.mobile,
      c.address,
      c.openingBalance,
      c.currentBalance,
      c.registrationDate,
      c.notes,
    ]);
    void exportCsvFile(`daily_accounts_customers_${effectiveToday}.csv`, headers, rows);
  };

  const handleExportAllTransactionsCsv = () => {
    const headers = isTe
      ? ['TX ID', 'తేదీ', 'సమయం', 'A/C నంబర్', 'కస్టమర్ పేరు', 'రకం', 'మునుపటి బ్యాలెన్స్ (₹)', 'మొత్తం (₹)', 'ముగింపు బ్యాలెన్స్ (₹)', 'గమనిక']
      : ['TX ID', 'Date', 'Time', 'A/C No', 'Customer Name', 'Type', 'Previous Balance (₹)', 'Amount (₹)', 'Closing Balance (₹)', 'Notes'];
    const rows = transactions.map((t) => [
      t.id,
      t.date,
      t.time,
      t.acNo,
      t.customerName,
      t.type === 'credit' ? (isTe ? 'బాకీ' : 'Credit') : isTe ? 'జమ' : 'Deposit',
      t.previousBalance,
      t.amount,
      t.closingBalance,
      t.notes,
    ]);
    void exportCsvFile(`daily_accounts_transactions_${effectiveToday}.csv`, headers, rows);
  };

  const selectedPalette = getPalette(formColor);
  const parsedTxAmt = Number(txAmount);
  const previewNewBalance =
    selectedTxCustomer && Number.isFinite(parsedTxAmt) && parsedTxAmt > 0
      ? tab === 'credit'
        ? Math.round((selectedTxCustomer.currentBalance + parsedTxAmt) * 100) / 100
        : Math.round((selectedTxCustomer.currentBalance - parsedTxAmt) * 100) / 100
      : selectedTxCustomer?.currentBalance ?? 0;

  const isBackupDue = useMemo(() => {
    if (customers.length === 0 && transactions.length === 0) return false;
    if (!lastBackupAt) return true;
    const elapsedDays = (Date.now() - new Date(lastBackupAt).getTime()) / 86400000;
    return elapsedDays >= 7;
  }, [customers.length, transactions.length, lastBackupAt]);

  return (
    <div className="space-y-3 pb-24" data-no-tab-swipe="true">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-2xs space-y-2.5 print:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <BookOpen className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-950 dark:text-white leading-tight truncate">
                {isTe ? 'రోజువారీ కస్టమర్ ఖాతాలు' : 'Daily Customer Accounts'}
              </h2>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                <HardDrive className="w-3 h-3 text-emerald-600 shrink-0" />
                <span>
                  {isTe
                    ? `ఆఫ్‌లైన్ లోకల్ డేటా • ${formatDateDisplay(effectiveToday, language)}`
                    : `Offline IndexedDB • ${formatDateDisplay(effectiveToday, language)}`}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddCustomer}
            className="px-3 py-2 rounded-xl bg-[#F8DC5B] hover:bg-[#f2d03f] text-slate-950 font-black text-xs flex items-center gap-1 shrink-0 border border-[#E6CE5C] shadow-2xs active:scale-95 transition-all"
          >
            <Plus className="w-4 h-4 stroke-[2.75]" />
            <span>{isTe ? 'కస్టమర్' : 'Add'}</span>
          </button>
        </div>

        {/* 5-Item Navigation Strip: Dashboard | Customers | Credit | Deposit | Reports */}
        <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {(
            [
              {
                id: 'dashboard',
                icon: LayoutDashboard,
                labelEn: 'Home',
                labelTe: 'డ్యాష్',
                activeClass: 'bg-slate-900 text-white dark:bg-white dark:text-slate-950',
              },
              {
                id: 'customers',
                icon: Users,
                labelEn: 'Customers',
                labelTe: 'కస్టమర్లు',
                activeClass: 'bg-[#F8DC5B] text-slate-950',
              },
              {
                id: 'credit',
                icon: ArrowDownLeft,
                labelEn: 'Credit',
                labelTe: 'బాకీ',
                activeClass: 'bg-blue-600 text-white',
              },
              {
                id: 'deposit',
                icon: ArrowUpRight,
                labelEn: 'Deposit',
                labelTe: 'జమ',
                activeClass: 'bg-emerald-600 text-white',
              },
              {
                id: 'reports',
                icon: FileBarChart2,
                labelEn: 'Reports',
                labelTe: 'రిపోర్ట్',
                activeClass: 'bg-slate-900 text-amber-300 dark:bg-amber-400 dark:text-slate-950',
              },
            ] as const
          ).map((nav) => {
            const Icon = nav.icon;
            const active = tab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => {
                  if (nav.id === 'credit' || nav.id === 'deposit') {
                    openEntryTab(nav.id);
                  } else {
                    setTab(nav.id);
                  }
                }}
                className={`py-2 px-0.5 rounded-lg text-[10px] font-extrabold flex flex-col items-center justify-center gap-0.5 transition-all min-h-[46px] ${
                  active
                    ? `${nav.activeClass} shadow-xs`
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full leading-tight">
                  {isTe ? nav.labelTe : nav.labelEn}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Toast Notice */}
      {notice && (
        <div
          role="status"
          className={`fixed left-3 right-3 bottom-24 z-50 max-w-md mx-auto rounded-2xl px-4 py-3 text-xs font-extrabold flex items-center gap-2 shadow-xl border print:hidden ${
            notice.tone === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 dark:bg-emerald-600 text-white border-slate-800 dark:border-emerald-500'
          }`}
        >
          {notice.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs font-bold text-slate-500">
          {isTe ? 'లోకల్ డేటా లోడ్ అవుతోంది...' : 'Loading local accounts...'}
        </div>
      ) : (
        <>
          {/* ==================== TAB 1: DASHBOARD ==================== */}
          {tab === 'dashboard' && (
            <div className="space-y-3">
              {/* Summary Cards */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70 rounded-2xl p-3.5">
                  <p className="text-[11px] font-extrabold text-blue-700 dark:text-blue-300">
                    {isTe ? 'ఈరోజు బాకీ (Credit)' : "Today's Credit"}
                  </p>
                  <p className="text-xl font-black font-mono text-blue-800 dark:text-blue-200 tabular-nums mt-1">
                    {formatInr(dashboardStats.todayCredit)}
                  </p>
                </div>

                <div className="bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-3.5">
                  <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                    {isTe ? 'ఈరోజు జమ (Deposit)' : "Today's Deposit"}
                  </p>
                  <p className="text-xl font-black font-mono text-emerald-800 dark:text-emerald-200 tabular-nums mt-1">
                    {formatInr(dashboardStats.todayDeposit)}
                  </p>
                </div>

                <div className="col-span-2 bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 rounded-2xl p-4 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                      {isTe ? 'మొత్తం బాకీ (Total Outstanding)' : 'Total Outstanding Balance'}
                    </p>
                    <p className="text-2xl font-black font-mono text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
                      {formatInr(dashboardStats.totalOutstanding)}
                    </p>
                  </div>
                  <Wallet className="w-8 h-8 text-rose-500/80 shrink-0" />
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {isTe ? 'మొత్తం కస్టమర్లు' : 'Total Customers'}
                  </p>
                  <p className="text-lg font-black font-mono text-slate-950 dark:text-white tabular-nums mt-0.5">
                    {dashboardStats.totalCustomers}
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {isTe ? 'ఈరోజు లావాదేవీలు' : "Today's Transactions"}
                  </p>
                  <p className="text-lg font-black font-mono text-slate-950 dark:text-white tabular-nums mt-0.5">
                    {dashboardStats.todayTxCount}
                  </p>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openEntryTab('credit')}
                  className="py-3 px-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98]"
                >
                  <ArrowDownLeft className="w-4 h-4 shrink-0" />
                  <span>{isTe ? 'బాకీ నమోదు' : 'Credit Entry'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEntryTab('deposit')}
                  className="py-3 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98]"
                >
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                  <span>{isTe ? 'జమ నమోదు' : 'Deposit Entry'}</span>
                </button>
              </div>

              {/* Backup Reminder */}
              {isBackupDue && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('reports');
                    setReportTab('backup');
                  }}
                  className="w-full text-left bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl p-3 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <DatabaseBackup className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                    <p className="text-[11px] font-extrabold text-amber-900 dark:text-amber-200 truncate">
                      {isTe
                        ? 'రిమైండర్: మీ లోకల్ ఖాతాల JSON బ్యాకప్ తీసుకోండి!'
                        : 'Backup reminder: export a JSON backup of your offline accounts.'}
                    </p>
                  </div>
                  <span className="text-[10px] font-black px-2 py-1 rounded-lg bg-amber-400 text-slate-950 shrink-0">
                    {isTe ? 'బ్యాకప్' : 'Backup'}
                  </span>
                </button>
              )}

              {/* Recent Transactions */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black uppercase tracking-wide text-slate-800 dark:text-slate-200">
                    {isTe ? 'తాజా లావాదేవీలు' : 'Recent Transactions'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('reports');
                      setReportTab('daily');
                    }}
                    className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {isTe ? 'అన్నీ చూడండి' : 'View Report'}
                  </button>
                </div>

                {recentTransactions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
                    {isTe
                      ? 'ఇంకా లావాదేవీలు లేవు. బాకీ లేదా జమ నమోదు చేయండి.'
                      : 'No transactions yet. Add a Credit or Deposit entry.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {recentTransactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white truncate">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 mr-1.5">
                              {tx.acNo}
                            </span>
                            {tx.customerName}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatDateDisplay(tx.date, language)} · {tx.time}
                            {tx.notes ? ` · ${tx.notes}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`font-black font-mono tabular-nums ${
                              tx.type === 'credit'
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {tx.type === 'credit' ? '+' : '-'}
                            {formatInr(tx.amount)}
                          </p>
                          <p className="text-[10px] font-mono text-slate-500 tabular-nums">
                            {isTe ? 'బాకీ:' : 'Bal:'} {formatInr(tx.closingBalance)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== TAB 2: CUSTOMERS (ColorNote Lined Style) ==================== */}
          {tab === 'customers' && (
            <div className="space-y-3">
              {/* Search Bar */}
              <div className="flex items-center gap-2 px-3 py-1.5 min-h-[48px] bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 rounded-2xl focus-within:border-blue-600">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="search"
                  value={customerQuery}
                  onChange={(e) => setCustomerQuery(e.target.value)}
                  placeholder={
                    isTe
                      ? 'A/C నంబర్, పేరు లేదా మొబైల్‌తో వెతకండి...'
                      : 'Search by A/C No, Name, or Mobile...'
                  }
                  className="flex-1 min-w-0 bg-transparent py-1 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
                />
                {customerQuery && (
                  <button
                    type="button"
                    onClick={() => setCustomerQuery('')}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    aria-label="Clear"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2.5">
                  <BookOpen className="w-9 h-9 text-amber-500 mx-auto" />
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {customerQuery.trim()
                      ? isTe
                        ? 'కస్టమర్లు కనుగొనబడలేదు'
                        : 'No matching customers found'
                      : isTe
                      ? 'కస్టమర్లు ఇంకా లేరు'
                      : 'No customers added yet'}
                  </p>
                  <button
                    type="button"
                    onClick={openAddCustomer}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F8DC5B] text-slate-950 font-black text-xs border border-[#E6CE5C]"
                  >
                    <Plus className="w-4 h-4 stroke-[2.75]" />
                    <span>{isTe ? 'కొత్త కస్టమర్ జోడించండి' : 'Add First Customer'}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredCustomers.map((c) => {
                    const pal = getPalette(c.color);
                    return (
                      <div
                        key={c.id}
                        className={`rounded-2xl overflow-hidden border shadow-xs ${pal.border}`}
                      >
                        {/* ColorNote Solid Header Bar */}
                        <div
                          className={`${pal.headerBg} ${pal.headerText} px-3.5 py-2 flex items-center justify-between gap-2`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded-md bg-white/85 text-slate-950 shrink-0 tabular-nums">
                              <HighlightText text={c.acNo} query={customerQuery} isNumericCode />
                            </span>
                            <h4 className="text-sm font-black truncate">
                              <HighlightText text={c.name} query={customerQuery} />
                            </h4>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditCustomer(c)}
                              className="p-1.5 rounded-lg bg-white/60 hover:bg-white text-slate-900"
                              title={isTe ? 'ఎడిట్' : 'Edit'}
                              aria-label={isTe ? 'ఎడిట్' : 'Edit'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCust(c)}
                              className="p-1.5 rounded-lg bg-white/60 hover:bg-rose-600 hover:text-white text-rose-800"
                              title={isTe ? 'తొలగించు' : 'Delete'}
                              aria-label={isTe ? 'తొలగించు' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* ColorNote Ruled Notepad Body */}
                        <div className={`${pal.bodyBg} text-slate-900 divide-y ${pal.line}`}>
                          <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-700 inline-flex items-center gap-1.5 truncate">
                              <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span>M-no-:</span>
                              {c.mobile ? (
                                <a
                                  href={`tel:${c.mobile.replace(/[^+\d]/g, '')}`}
                                  className="font-mono font-black text-slate-950 underline-offset-2 hover:underline"
                                >
                                  <HighlightText text={c.mobile} query={customerQuery} isPhone />
                                </a>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </span>
                            <span
                              className={`font-mono text-sm font-black tabular-nums shrink-0 ${
                                c.currentBalance > 0 ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {formatInr(c.currentBalance)}
                            </span>
                          </div>

                          {c.address && (
                            <div className="px-3.5 py-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                              <MapPin className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                              <span className="truncate">
                                <HighlightText text={c.address} query={customerQuery} />
                              </span>
                            </div>
                          )}

                          <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                            <span>
                              {isTe ? 'ప్రారంభం:' : 'Opening:'}{' '}
                              <span className="font-mono text-slate-950">
                                {formatInr(c.openingBalance)}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Calendar className="w-3 h-3" />
                              {formatDateDisplay(c.registrationDate, language)}
                            </span>
                          </div>

                          {c.notes && (
                            <div className="px-3.5 py-1.5 text-xs font-medium text-slate-800 whitespace-pre-wrap leading-relaxed">
                              {c.notes}
                            </div>
                          )}

                          {/* Quick Action Strip */}
                          <div className="px-3 py-2 flex items-center gap-1.5 bg-white/45">
                            <button
                              type="button"
                              onClick={() => openEntryTab('credit', c.id)}
                              className="flex-1 py-2 px-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center justify-center gap-1"
                            >
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              <span>{isTe ? 'బాకీ' : 'Credit'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEntryTab('deposit', c.id)}
                              className="flex-1 py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              <span>{isTe ? 'జమ' : 'Deposit'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLedgerFromDate('');
                                setLedgerToDate('');
                                setLedgerCustomerId(c.id);
                              }}
                              className="flex-1 py-2 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black flex items-center justify-center gap-1"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>{isTe ? 'లెడ్జర్' : 'Ledger'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3 & 4: CREDIT / DEPOSIT ENTRY ==================== */}
          {(tab === 'credit' || tab === 'deposit') && (
            <form
              onSubmit={(e) => void handleSubmitTransaction(e, tab)}
              className={`rounded-2xl border p-4 space-y-3.5 shadow-xs ${
                tab === 'credit'
                  ? 'bg-blue-50/70 dark:bg-slate-900 border-blue-200 dark:border-blue-800'
                  : 'bg-emerald-50/70 dark:bg-slate-900 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/10 dark:border-slate-800">
                <h3
                  className={`text-sm font-black flex items-center gap-1.5 ${
                    tab === 'credit'
                      ? 'text-blue-800 dark:text-blue-300'
                      : 'text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {tab === 'credit' ? (
                    <>
                      <ArrowDownLeft className="w-4 h-4" />
                      <span>
                        {isTe ? 'బాకీ నమోదు (Credit Entry)' : 'Daily Credit Entry (బాకీ)'}
                      </span>
                    </>
                  ) : (
                    <>
                      <ArrowUpRight className="w-4 h-4" />
                      <span>
                        {isTe ? 'జమ నమోదు (Deposit Entry)' : 'Daily Deposit Entry (జమ)'}
                      </span>
                    </>
                  )}
                </h3>
                <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-400">
                  {txDate}
                </span>
              </div>

              {customers.length === 0 ? (
                <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 text-center space-y-2.5 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {isTe
                      ? 'ముందుగా ఒక కస్టమర్‌ను నమోదు చేయండి.'
                      : 'Add a customer first before recording entries.'}
                  </p>
                  <button
                    type="button"
                    onClick={openAddCustomer}
                    className="px-4 py-2 rounded-xl bg-[#F8DC5B] text-slate-950 text-xs font-black border border-[#E6CE5C]"
                  >
                    + {isTe ? 'కస్టమర్ జోడించండి' : 'Add Customer'}
                  </button>
                </div>
              ) : (
                <>
                  {txError && (
                    <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl px-3 py-2 text-xs font-extrabold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{txError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                        {isTe ? 'తేదీ *' : 'Date *'}
                      </span>
                      <input
                        type="date"
                        value={txDate}
                        onChange={(e) => setTxDate(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                        {isTe ? 'A/C నంబర్ వెతకండి' : 'Filter A/C No / Name'}
                      </span>
                      <input
                        type="search"
                        value={txSearch}
                        onChange={(e) => setTxSearch(e.target.value)}
                        placeholder={isTe ? 'A/C / పేరు / మొబైల్' : 'Search A/C, name, mobile'}
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      {isTe ? 'A/C నంబర్ ఎంచుకోండి *' : 'Select A/C Number *'}
                    </span>
                    <select
                      value={txCustomerId}
                      onChange={(e) => {
                        setTxCustomerId(e.target.value);
                        setTxError(null);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white"
                    >
                      <option value="">
                        {isTe ? '-- కస్టమర్ ఎంచుకోండి --' : '-- Choose Customer --'}
                      </option>
                      {filteredTxPickerCustomers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.acNo} — {c.name} ({formatInr(c.currentBalance)})
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedTxCustomer && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          {isTe ? 'కస్టమర్ పేరు' : 'Customer Name'}
                        </p>
                        <p className="text-sm font-black text-slate-950 dark:text-white truncate mt-0.5">
                          {selectedTxCustomer.name}
                        </p>
                      </div>
                      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          {isTe ? 'మునుపటి బ్యాలెన్స్' : 'Previous Balance'}
                        </p>
                        <p className="text-sm font-black font-mono text-rose-700 dark:text-rose-400 tabular-nums mt-0.5">
                          {formatInr(selectedTxCustomer.currentBalance)}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                        {tab === 'credit'
                          ? isTe
                            ? 'బాకీ తీసుకున్న నగదు (₹) *'
                            : 'Credit Amount (₹) *'
                          : isTe
                          ? 'జమ చేసిన నగదు (₹) *'
                          : 'Deposit Amount (₹) *'}
                      </span>
                      {tab === 'deposit' && selectedTxCustomer && selectedTxCustomer.currentBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => setTxAmount(String(selectedTxCustomer.currentBalance))}
                          className="text-[11px] font-black px-2 py-0.5 rounded-lg bg-emerald-600 text-white"
                        >
                          {isTe ? 'మొత్తం బాకీ' : 'Full Balance'}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0.01"
                      value={txAmount}
                      onChange={(e) => {
                        setTxAmount(e.target.value);
                        setTxError(null);
                      }}
                      placeholder={isTe ? 'మొత్తం నమోదు చేయండి' : 'Enter amount'}
                      className="w-full px-3.5 py-3 rounded-xl bg-white dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 text-lg font-black font-mono text-slate-950 dark:text-white focus:outline-hidden focus:border-blue-600"
                    />
                  </div>

                  {selectedTxCustomer && (
                    <div
                      className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 border ${
                        previewNewBalance < 0
                          ? 'bg-rose-100 border-rose-300 text-rose-800'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                        {tab === 'credit'
                          ? isTe
                            ? 'కొత్త బ్యాలెన్స్'
                            : 'New Balance'
                          : isTe
                          ? 'మిగిలిన బ్యాలెన్స్'
                          : 'Remaining Balance'}
                      </span>
                      <span
                        className={`text-base font-black font-mono tabular-nums ${
                          previewNewBalance < 0
                            ? 'text-rose-700'
                            : previewNewBalance > 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatInr(previewNewBalance)}
                      </span>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      {isTe ? 'గమనిక (ఐచ్ఛికం)' : 'Notes (Optional)'}
                    </span>
                    <input
                      type="text"
                      value={txNotes}
                      onChange={(e) => setTxNotes(e.target.value)}
                      maxLength={500}
                      placeholder={
                        tab === 'credit'
                          ? isTe
                            ? 'ఉదా: వస్తువు లేదా నగదు వివరాలు'
                            : 'e.g., Cash taken / item details'
                          : isTe
                          ? 'ఉదా: ఫోన్‌పే / నగదు జమ'
                          : 'e.g., Cash received / UPI'
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={isSubmittingTx}
                    className={`w-full py-3.5 px-4 rounded-2xl text-white font-black text-sm shadow-sm active:scale-[0.99] transition-all disabled:opacity-60 ${
                      tab === 'credit'
                        ? 'bg-blue-600 hover:bg-blue-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {isSubmittingTx
                      ? isTe
                        ? 'సేవ్ అవుతోంది...'
                        : 'Saving...'
                      : tab === 'credit'
                      ? isTe
                        ? 'బాకీ ఎంట్రీ సేవ్ చేయి'
                        : 'Save Credit Entry'
                      : isTe
                      ? 'జమ ఎంట్రీ సేవ్ చేయి'
                      : 'Save Deposit Entry'}
                  </button>
                </>
              )}
            </form>
          )}

          {/* ==================== TAB 5: REPORTS & BACKUP ==================== */}
          {tab === 'reports' && (
            <div className="space-y-3">
              {/* Sub-switcher: Daily | Monthly | Backup */}
              <div className="grid grid-cols-3 gap-1.5 print:hidden">
                {(
                  [
                    { id: 'daily', label: isTe ? 'రోజువారీ' : 'Daily Report' },
                    { id: 'monthly', label: isTe ? 'నెలవారీ' : 'Monthly Report' },
                    { id: 'backup', label: isTe ? 'బ్యాకప్' : 'Backup' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setReportTab(sub.id)}
                    className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border transition-colors ${
                      reportTab === sub.id
                        ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {/* DAILY REPORT */}
              {reportTab === 'daily' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <input
                      type="date"
                      value={dailyReportDate}
                      onChange={(e) => setDailyReportDate(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportDailyCsv}
                        className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-[11px] font-black inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-black inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isTe ? 'ప్రింట్' : 'Print'}</span>
                      </button>
                    </div>
                  </div>

                  <h3 className="text-sm font-black text-slate-950 dark:text-white">
                    {isTe
                      ? `రోజువారీ రిపోర్ట్ — ${formatDateDisplay(dailyReportDate, language)}`
                      : `Daily Report — ${formatDateDisplay(dailyReportDate, language)}`}
                  </h3>

                  {dailyReportRows.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-5">
                      {isTe
                        ? 'ఈ తేదీకి లావాదేవీలు లేవు.'
                        : 'No transactions on the selected date.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase text-slate-500">
                            <th className="py-2 pr-2">A/C</th>
                            <th className="py-2 pr-2">{isTe ? 'పేరు' : 'Name'}</th>
                            <th className="py-2 pr-2 text-right text-blue-700 dark:text-blue-400">
                              {isTe ? 'బాకీ' : 'Credit'}
                            </th>
                            <th className="py-2 pr-2 text-right text-emerald-700 dark:text-emerald-400">
                              {isTe ? 'జమ' : 'Deposit'}
                            </th>
                            <th className="py-2 text-right">{isTe ? 'బ్యాలెన్స్' : 'Closing'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {dailyReportRows.map((t) => (
                            <tr key={t.id}>
                              <td className="py-2 pr-2 font-mono font-bold text-[11px]">{t.acNo}</td>
                              <td className="py-2 pr-2 font-bold text-slate-900 dark:text-white">
                                {t.customerName}
                              </td>
                              <td className="py-2 pr-2 text-right font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                                {t.type === 'credit' ? formatInr(t.amount) : '—'}
                              </td>
                              <td className="py-2 pr-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {t.type === 'deposit' ? formatInr(t.amount) : '—'}
                              </td>
                              <td className="py-2 text-right font-mono font-black text-slate-900 dark:text-white tabular-nums">
                                {formatInr(t.closingBalance)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Daily Report Totals Footer */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div className="bg-blue-50 dark:bg-blue-950/35 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-blue-700 dark:text-blue-300">
                        {isTe ? 'మొత్తం బాకీ (Total Credit)' : 'Total Credit'}
                      </p>
                      <p className="text-sm font-black font-mono text-blue-800 dark:text-blue-200 tabular-nums">
                        {formatInr(dailyReportTotals.totalCredit)}
                      </p>
                    </div>
                    <div className="bg-emerald-50 dark:bg-emerald-950/35 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        {isTe ? 'మొత్తం జమ (Total Deposit)' : 'Total Deposit'}
                      </p>
                      <p className="text-sm font-black font-mono text-emerald-800 dark:text-emerald-200 tabular-nums">
                        {formatInr(dailyReportTotals.totalDeposit)}
                      </p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        {isTe ? 'నికర పెరుగుదల' : 'Net Credit Increase'}
                      </p>
                      <p className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                        {dailyReportTotals.netIncrease >= 0 ? '+' : ''}
                        {formatInr(dailyReportTotals.netIncrease)}
                      </p>
                    </div>
                    <div className="bg-rose-50 dark:bg-rose-950/40 rounded-xl p-2.5 border border-rose-200 dark:border-rose-800">
                      <p className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                        {isTe ? 'అందరి మొత్తం బాకీ' : 'Total Outstanding'}
                      </p>
                      <p className="text-sm font-black font-mono text-rose-700 dark:text-rose-300 tabular-nums">
                        {formatInr(dailyReportTotals.totalOutstanding)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* MONTHLY REPORT */}
              {reportTab === 'monthly' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <div className="flex items-center gap-1.5">
                      <select
                        value={monthlyMonth}
                        onChange={(e) => setMonthlyMonth(Number(e.target.value))}
                        className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                      >
                        {MONTH_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {isTe ? m.te : m.en}
                          </option>
                        ))}
                      </select>
                      <select
                        value={monthlyYear}
                        onChange={(e) => setMonthlyYear(Number(e.target.value))}
                        className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white"
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportMonthlyCsv}
                        className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-[11px] font-black inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-black inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isTe ? 'ప్రింట్' : 'Print'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-blue-50 dark:bg-blue-950/35 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-blue-700 dark:text-blue-300 truncate">
                        {isTe ? 'నెల బాకీ' : 'Credit'}
                      </p>
                      <p className="text-xs sm:text-sm font-black font-mono text-blue-800 dark:text-blue-200 tabular-nums truncate">
                        {formatInr(monthlyStats.totalCredit)}
                      </p>
                    </div>
                    <div className="bg-emerald-50 dark:bg-emerald-950/35 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 truncate">
                        {isTe ? 'నెల జమ' : 'Deposits'}
                      </p>
                      <p className="text-xs sm:text-sm font-black font-mono text-emerald-800 dark:text-emerald-200 tabular-nums truncate">
                        {formatInr(monthlyStats.totalDeposit)}
                      </p>
                    </div>
                    <div className="bg-rose-50 dark:bg-rose-950/35 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-rose-700 dark:text-rose-300 truncate">
                        {isTe ? 'నికర మార్పు' : 'Net'}
                      </p>
                      <p className="text-xs sm:text-sm font-black font-mono text-rose-700 dark:text-rose-300 tabular-nums truncate">
                        {monthlyStats.netIncrease >= 0 ? '+' : ''}
                        {formatInr(monthlyStats.netIncrease)}
                      </p>
                    </div>
                  </div>

                  {monthlyStats.customerRows.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-5">
                      {isTe
                        ? 'ఈ నెలకు లావాదేవీలు లేవు.'
                        : 'No transactions for this month.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {monthlyStats.customerRows.map((row) => {
                        const isOpen = expandedMonthlyCustId === row.customerId;
                        return (
                          <div
                            key={row.customerId}
                            className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMonthlyCustId(isOpen ? null : row.customerId)
                              }
                              className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left bg-slate-50/70 dark:bg-slate-800/50"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                                  <span className="font-mono text-[10px] text-slate-500 mr-1.5">
                                    {row.acNo}
                                  </span>
                                  {row.customerName}
                                </p>
                                <p className="text-[10px] font-semibold text-slate-500">
                                  {row.txs.length} {isTe ? 'లావాదేవీలు' : 'entries'}
                                </p>
                              </div>
                              <div className="text-right font-mono text-[11px] font-black shrink-0 tabular-nums">
                                <span className="text-blue-700 dark:text-blue-400 mr-2">
                                  +{formatInr(row.credit)}
                                </span>
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  -{formatInr(row.deposit)}
                                </span>
                              </div>
                            </button>
                            {isOpen && (
                              <div className="divide-y divide-slate-100 dark:divide-slate-800 px-3 py-1 bg-white dark:bg-slate-900">
                                {row.txs.map((t) => (
                                  <div
                                    key={t.id}
                                    className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                  >
                                    <span className="text-slate-600 dark:text-slate-300">
                                      {formatDateDisplay(t.date, language)}
                                      {t.notes ? ` · ${t.notes}` : ''}
                                    </span>
                                    <span
                                      className={`font-mono font-black tabular-nums ${
                                        t.type === 'credit'
                                          ? 'text-blue-700 dark:text-blue-400'
                                          : 'text-emerald-700 dark:text-emerald-400'
                                      }`}
                                    >
                                      {t.type === 'credit' ? '+' : '-'}
                                      {formatInr(t.amount)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* BACKUP & RESTORE */}
              {reportTab === 'backup' && (
                <div className="space-y-3">
                  <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl p-3.5 space-y-1">
                    <p className="text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {isTe ? 'ఆఫ్‌లైన్ డేటా భద్రత & బ్యాకప్ రిమైండర్' : 'Offline Safety & Backup Reminder'}
                      </span>
                    </p>
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300/90 leading-relaxed">
                      {isTe
                        ? 'ఈ ఖాతాల డేటా అంతా మీ ఫోన్ IndexedDBలో ఆఫ్‌లైన్‌గా సేవ్ అవుతుంది. యాప్ అప్‌డేట్ చేసినా డేటా పోదు, కానీ ఫోన్ పోయినా లేదా క్లియర్ చేసినా సురక్షితంగా ఉండటానికి ప్రతి వారం JSON బ్యాకప్ తీసుకోండి.'
                        : 'All accounts data is stored locally in IndexedDB on this device. App updates never erase it, so please save a weekly JSON backup to keep your records safe.'}
                    </p>
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1 pt-0.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {lastBackupAt
                          ? `${isTe ? 'చివరి బ్యాకప్:' : 'Last backup:'} ${new Date(
                              lastBackupAt
                            ).toLocaleString(isTe ? 'te-IN' : 'en-IN')}`
                          : isTe
                          ? 'ఇంకా బ్యాకప్ తీసుకోలేదు'
                          : 'No backup exported yet'}
                      </span>
                    </p>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void handleExportBackupJson()}
                      className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs flex items-center justify-center gap-2 shadow-xs"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {isTe ? 'పూర్తి బ్యాకప్ డౌన్‌లోడ్ (JSON)' : 'Export Full Backup (JSON)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => backupFileInputRef.current?.click()}
                      className="w-full py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 font-black text-xs flex items-center justify-center gap-2"
                    >
                      <Upload className="w-4 h-4" />
                      <span>
                        {isTe ? 'బ్యాకప్ రీస్టోర్ (JSON)' : 'Import JSON Backup'}
                      </span>
                    </button>
                    <input
                      ref={backupFileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleBackupFilePick}
                      className="hidden"
                    />

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleExportAllCustomersCsv}
                        className="py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-extrabold text-[11px] flex items-center justify-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isTe ? 'కస్టమర్లు CSV' : 'Customers CSV'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportAllTransactionsCsv}
                        className="py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-extrabold text-[11px] flex items-center justify-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isTe ? 'లావాదేవీలు CSV' : 'Transactions CSV'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ==================== COLORNOTE LINED NOTEPAD ADD / EDIT MODAL ==================== */}
      {isCustomerFormOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 print:hidden"
          onClick={() => setIsCustomerFormOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleSaveCustomer(e)}
            className={`w-full max-w-md max-h-[92vh] rounded-t-3xl sm:rounded-3xl border-2 overflow-hidden shadow-2xl flex flex-col ${selectedPalette.border} ${selectedPalette.bodyBg}`}
          >
            {/* Solid ColorNote Header Bar */}
            <div
              className={`${selectedPalette.headerBg} ${selectedPalette.headerText} px-4 py-3 flex items-center justify-between gap-2 shrink-0`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-xs font-black px-2 py-0.5 rounded-lg bg-white/85 text-slate-950 shrink-0">
                  {formAcNo || 'AC-1001'}
                </span>
                <h3 className="text-sm font-black truncate">
                  {editingCustomerId
                    ? isTe
                      ? 'కస్టమర్ ఎడిట్ చేయండి'
                      : 'Edit Customer Note'
                    : isTe
                    ? 'కొత్త కస్టమర్ నమోదు'
                    : 'New Customer Note'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomerFormOpen(false)}
                className="p-1.5 rounded-lg bg-white/50 hover:bg-white text-slate-950"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Lined Notepad Rows */}
            <div className="flex-1 overflow-y-auto text-slate-900">
              {formError && (
                <div className="mx-3 mt-3 bg-rose-100 border border-rose-300 text-rose-800 rounded-xl px-3 py-2 text-xs font-extrabold">
                  {formError}
                </div>
              )}

              <div className={`divide-y ${selectedPalette.line} px-4 py-1`}>
                <label className="flex items-center gap-2 py-2.5">
                  <span className="text-xs font-extrabold text-slate-700 w-24 shrink-0">
                    {isTe ? 'పేరు *' : 'Name *'}
                  </span>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    maxLength={120}
                    placeholder={isTe ? 'కస్టమర్ పూర్తి పేరు' : 'Customer name'}
                    className="flex-1 min-w-0 bg-transparent text-sm font-black text-slate-950 placeholder:text-slate-500/70 focus:outline-hidden"
                  />
                </label>

                <label className="flex items-center gap-2 py-2.5">
                  <span className="text-xs font-extrabold text-slate-700 w-24 shrink-0">
                    {isTe ? 'చిరునామా' : 'Address'}
                  </span>
                  <input
                    type="text"
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    maxLength={300}
                    placeholder={isTe ? 'ఊరు / వీధి' : 'Town / Address (optional)'}
                    className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-slate-950 placeholder:text-slate-500/70 focus:outline-hidden"
                  />
                </label>

                <label className="flex items-center gap-2 py-2.5">
                  <span className="text-xs font-extrabold text-slate-700 w-24 shrink-0">
                    M-no-
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={formMobile}
                    onChange={(e) => setFormMobile(e.target.value)}
                    maxLength={32}
                    placeholder={isTe ? 'మొబైల్ నంబర్' : 'Mobile number'}
                    className="flex-1 min-w-0 bg-transparent text-sm font-bold font-mono text-slate-950 placeholder:text-slate-500/70 focus:outline-hidden"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3 py-2.5">
                  <label className="block">
                    <span className="block text-[10px] font-extrabold uppercase text-slate-600">
                      {isTe ? 'ప్రారంభ బ్యాలెన్స్ (₹)' : 'Opening Bal (₹)'}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={formOpeningBalance}
                      onChange={(e) => setFormOpeningBalance(e.target.value)}
                      className="w-full bg-transparent text-sm font-black font-mono text-slate-950 focus:outline-hidden pt-0.5"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] font-extrabold uppercase text-slate-600">
                      {isTe ? 'నమోదు తేదీ' : 'Reg Date'}
                    </span>
                    <input
                      type="date"
                      value={formRegDate}
                      onChange={(e) => setFormRegDate(e.target.value)}
                      className="w-full bg-transparent text-xs font-bold text-slate-950 focus:outline-hidden pt-1"
                    />
                  </label>
                </div>

                <label className="block py-2.5">
                  <span className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                    {isTe ? 'గమనికలు' : 'Notes'}
                  </span>
                  <textarea
                    rows={3}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    maxLength={1000}
                    placeholder={
                      isTe ? 'అదనపు వివరాలు ఇక్కడ రాయండి...' : 'Write additional notes here...'
                    }
                    className="w-full bg-transparent text-sm font-medium text-slate-950 placeholder:text-slate-500/70 focus:outline-hidden resize-none leading-6"
                  />
                </label>
              </div>
            </div>

            {/* 8-Color Swatch Picker + Clear / Cancel / Done Footer */}
            <div className="px-4 py-3 bg-white/80 border-t border-black/10 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-1.5">
                {NOTE_COLORS.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => setFormColor(swatch.id)}
                    aria-label={isTe ? swatch.labelTe : swatch.labelEn}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${swatch.swatch} ${
                      formColor === swatch.id
                        ? 'border-slate-950 scale-110 shadow-xs'
                        : 'border-black/20 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearCustomerForm}
                  className="px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-extrabold text-xs"
                >
                  {isTe ? 'క్లియర్' : 'Clear'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomerFormOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-900 font-extrabold text-xs"
                >
                  {isTe ? 'రద్దు' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingCustomer}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs disabled:opacity-60"
                >
                  {isSavingCustomer
                    ? isTe
                      ? 'సేవ్...'
                      : 'Saving...'
                    : isTe
                    ? 'సేవ్ (Done)'
                    : 'Done'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== CUSTOMER LEDGER MODAL (Date Filter + Printable) ==================== */}
      {ledgerCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setLedgerCustomerId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setLedgerCustomerId(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 print:hidden"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm font-black truncate">
                    {ledgerCustomer.name}{' '}
                    <span className="font-mono text-amber-300 text-xs">
                      ({ledgerCustomer.acNo})
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    {ledgerCustomer.mobile || ''}
                    {ledgerCustomer.address ? ` · ${ledgerCustomer.address}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 print:hidden shrink-0">
                <button
                  type="button"
                  onClick={handleExportCustomerLedgerCsv}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-black inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isTe ? 'ప్రింట్' : 'Print'}</span>
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold text-slate-500">
                    {isTe ? 'ప్రారంభం' : 'Opening'}
                  </p>
                  <p className="font-mono font-black text-slate-900 dark:text-white">
                    {formatInr(ledgerCustomer.openingBalance)}
                  </p>
                </div>
                <div className="bg-blue-50 dark:bg-blue-950/35 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold text-blue-700 dark:text-blue-300">
                    {isTe ? 'మొత్తం బాకీ' : 'Credit'}
                  </p>
                  <p className="font-mono font-black text-blue-800 dark:text-blue-200">
                    {formatInr(ledgerSummary.totalCredit)}
                  </p>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/35 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    {isTe ? 'మొత్తం జమ' : 'Deposit'}
                  </p>
                  <p className="font-mono font-black text-emerald-800 dark:text-emerald-200">
                    {formatInr(ledgerSummary.totalDeposit)}
                  </p>
                </div>
                <div className="bg-rose-50 dark:bg-rose-950/35 rounded-xl p-2.5">
                  <p className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                    {isTe ? 'ముగింపు బ్యాలెన్స్' : 'Closing Bal'}
                  </p>
                  <p className="font-mono font-black text-rose-700 dark:text-rose-300">
                    {formatInr(ledgerCustomer.currentBalance)}
                  </p>
                </div>
              </div>

              {/* Date Filter */}
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <input
                  type="date"
                  value={ledgerFromDate}
                  onChange={(e) => setLedgerFromDate(e.target.value)}
                  className="flex-1 min-w-[125px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                  aria-label="From date"
                />
                <input
                  type="date"
                  value={ledgerToDate}
                  onChange={(e) => setLedgerToDate(e.target.value)}
                  className="flex-1 min-w-[125px] px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                  aria-label="To date"
                />
                {(ledgerFromDate || ledgerToDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLedgerFromDate('');
                      setLedgerToDate('');
                    }}
                    className="px-2.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-bold"
                  >
                    {isTe ? 'క్లియర్' : 'Clear'}
                  </button>
                )}
              </div>

              {ledgerRows.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  {isTe ? 'లావాదేవీలు లేవు.' : 'No ledger transactions found.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-[10px] uppercase text-slate-500">
                        <th className="py-2 pr-2">{isTe ? 'తేదీ' : 'Date'}</th>
                        <th className="py-2 pr-2">{isTe ? 'రకం' : 'Type'}</th>
                        <th className="py-2 pr-2 text-right">{isTe ? 'మునుపటి' : 'Prev'}</th>
                        <th className="py-2 pr-2 text-right text-blue-700">{isTe ? 'బాకీ' : 'Credit'}</th>
                        <th className="py-2 pr-2 text-right text-emerald-700">{isTe ? 'జమ' : 'Deposit'}</th>
                        <th className="py-2 pr-2 text-right">{isTe ? 'ముగింపు' : 'Closing'}</th>
                        <th className="py-2 text-right print:hidden"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ledgerRows.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2 pr-2 whitespace-nowrap font-mono text-[11px]">
                            {t.date}
                          </td>
                          <td className="py-2 pr-2 font-bold">
                            {t.type === 'credit'
                              ? isTe
                                ? 'బాకీ'
                                : 'Credit'
                              : isTe
                              ? 'జమ'
                              : 'Deposit'}
                            {t.notes && (
                              <span className="block text-[10px] font-normal text-slate-500 truncate max-w-[100px]">
                                {t.notes}
                              </span>
                            )}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {formatInr(t.previousBalance)}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                            {t.type === 'credit' ? formatInr(t.amount) : '—'}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {t.type === 'deposit' ? formatInr(t.amount) : '—'}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono font-black text-slate-900 dark:text-white tabular-nums">
                            {formatInr(t.closingBalance)}
                          </td>
                          <td className="py-2 text-right print:hidden">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTx(t)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600"
                              aria-label="Delete transaction"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1 print:hidden">
                <button
                  type="button"
                  onClick={() => {
                    const id = ledgerCustomer.id;
                    setLedgerCustomerId(null);
                    openEntryTab('credit', id);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-black"
                >
                  + {isTe ? 'బాకీ' : 'Credit'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = ledgerCustomer.id;
                    setLedgerCustomerId(null);
                    openEntryTab('deposit', id);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black"
                >
                  + {isTe ? 'జమ' : 'Deposit'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE CUSTOMER ==================== */}
      {confirmDeleteCust && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteCust(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-800 p-4 space-y-3 shadow-2xl"
          >
            <p className="text-sm font-black text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{isTe ? 'కస్టమర్ తొలగించాలా?' : 'Delete Customer?'}</span>
            </p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isTe
                ? `${confirmDeleteCust.name} (${confirmDeleteCust.acNo}) మరియు వారి అన్ని లావాదేవీలు శాశ్వతంగా తొలగించబడతాయి.`
                : `Permanently delete ${confirmDeleteCust.name} (${confirmDeleteCust.acNo}) and all of their transactions?`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCust(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteCustomer()}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-black"
              >
                {isTe ? 'తొలగించు' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM DELETE TRANSACTION ==================== */}
      {confirmDeleteTx && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteTx(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-800 p-4 space-y-3 shadow-2xl"
          >
            <p className="text-sm font-black text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{isTe ? 'లావాదేవీ తొలగించాలా?' : 'Delete Transaction?'}</span>
            </p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isTe
                ? `${formatDateDisplay(confirmDeleteTx.date, language)} నాటి ${formatInr(
                    confirmDeleteTx.amount
                  )} లావాదేవీని తొలగించి బ్యాలెన్స్‌లను మళ్లీ లెక్కించాలా?`
                : `Delete the ${formatInr(confirmDeleteTx.amount)} entry on ${confirmDeleteTx.date} and recalculate balances?`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTx(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteTx()}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-black"
              >
                {isTe ? 'తొలగించు' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONFIRM IMPORT BACKUP ==================== */}
      {pendingImportData && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setPendingImportData(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-700 p-4 space-y-3 shadow-2xl"
          >
            <p className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-blue-600 shrink-0" />
              <span>{isTe ? 'బ్యాకప్ రీస్టోర్ నిర్ధారించండి' : 'Confirm Backup Restore'}</span>
            </p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isTe
                ? `ఈ ఫైల్‌లో ${pendingImportData.customersCount} కస్టమర్లు, ${pendingImportData.txCount} లావాదేవీలు ఉన్నాయి. ప్రస్తుత ఆఫ్‌లైన్ ఖాతాల డేటాను దీనితో రీప్లేస్ చేయాలా?`
                : `This backup contains ${pendingImportData.customersCount} customers and ${pendingImportData.txCount} transactions. Replace your current local accounts data with this backup?`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingImportData(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmImport()}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-black"
              >
                {isTe ? 'రీస్టోర్ చేయి' : 'Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
