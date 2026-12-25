import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  X,
  CheckCircle2,
  Trash2,
  Calendar,
  MapPin,
  Coins,
  Pencil,
  RotateCcw,
  Landmark,
  AlertCircle,
  Hash,
  FileText,
  Phone,
  PhoneCall,
  Bell,
  BellRing,
  Clock,
  Check,
  ArrowUp,
  Menu,
} from 'lucide-react';
import { GirviInterestPayment, GirviItem, Language } from '../types';
import { StorageService } from '../services/storage';
import { HighlightText } from './HighlightText';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  cleanPhoneForDial,
  dialPhoneNumber,
  formatReminderDateBadge,
  getPaymentReminderStatus,
  isValidDateKey,
  matchesMobileQuery,
} from '../utils/paymentReminder';
import {
  computeCalendarDuration,
  formatCalendarDurationLabel,
  formatSlashDate,
} from '../utils/dueInterest';

interface GirviListViewProps {
  items: GirviItem[];
  language: Language;
  todayKey: string;
  focusItemId?: string | null;
  onClearFocusItem?: () => void;
  onSaveItem: (item: GirviItem) => void;
  onDeleteItem: (itemId: string) => void;
  onAddInterestPayment: (itemId: string, payment: GirviInterestPayment) => void;
  onDeleteInterestPayment: (itemId: string, paymentId: string) => void;
  onSetReminder?: (itemId: string, reminderDate: string, reminderNote: string) => void;
  onCloseItem: (itemId: string, closedAmountPaid: number, closedDate: string) => void;
  onReopenItem: (itemId: string) => void;
}

type GirviMode = 'get' | 'add';
type GirviStatusFilter = 'all' | 'active' | 'reminders' | 'closed';

const MONTH_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

function formatInr(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₹${inrFormatter.format(safe)}`;
}

function formatPlainInr(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return inrFormatter.format(safe);
}

const DEFAULT_GIRVI_INTEREST_RATE = 2;
const INTEREST_RATE_PRESETS = [1, 1.5, 2, 2.5, 3];

function getEffectiveGirviRate(item: Pick<GirviItem, 'interestRate'>): number {
  const hasRate =
    typeof item.interestRate === 'number' ||
    (typeof item.interestRate === 'string' && String(item.interestRate).trim() !== '');
  const raw = hasRate ? Number(item.interestRate) : NaN;
  if (!Number.isFinite(raw) || raw < 0) return DEFAULT_GIRVI_INTEREST_RATE;
  return Math.min(100, Math.round(raw * 100) / 100);
}

function formatRateLabel(rate: number, language: Language): string {
  const clean = Number.isInteger(rate) ? String(rate) : String(Math.round(rate * 100) / 100);
  if (language === 'te') {
    return rate === 1 ? `${clean} రూపాయి` : `${clean} రూపాయలు`;
  }
  return rate === 1 ? `${clean} rupee` : `${clean} rupees`;
}

function computeGirviInterestSummary(
  item: Pick<
    GirviItem,
    'amount' | 'interestRate' | 'takenDate' | 'isClosed' | 'closedDate' | 'interestPayments'
  >,
  todayKey: string,
  language: Language
) {
  const rate = getEffectiveGirviRate(item);
  const endDateKey =
    item.isClosed && isValidDateKey(item.closedDate) ? item.closedDate : todayKey;
  const cal = computeCalendarDuration(item.takenDate, endDateKey);
  const totalMonths = cal.years * 12 + cal.months + cal.days / 30;
  const principal =
    Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 ? Number(item.amount) : 0;
  const interestAmt = Math.round(principal * (rate / 100) * totalMonths);
  const totalAmount = Math.round(principal + interestAmt);
  const paidInterest = item.interestPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const netBalance = Math.max(0, Math.round(totalAmount - paidInterest));
  const monthlyInterest = Math.round(principal * (rate / 100));

  return {
    rate,
    rateLabel: formatRateLabel(rate, language),
    givenDateSlash: formatSlashDate(item.takenDate),
    endDateKey,
    durationLabel: formatCalendarDurationLabel(cal.years, cal.months, cal.days, language),
    interestAmt,
    totalAmount,
    paidInterest,
    netBalance,
    monthlyInterest,
  };
}

function formatOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function formatDueDayLabel(day: number, language: Language): string {
  return language === 'te'
    ? `ప్రతి నెల ${day}వ తేదీ`
    : `Every month on ${formatOrdinal(day)}`;
}

function formatDateKey(dateStr: string): string {
  if (!dateStr || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return dateStr || '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const mon = MONTH_SHORT_EN[(m || 1) - 1] || '';
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

function daysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(year, monthIndexZeroBased + 1, 0).getDate();
}

function toDateKey(year: number, monthIndexZeroBased: number, day: number): string {
  return `${year}-${String(monthIndexZeroBased + 1).padStart(2, '0')}-${String(day).padStart(
    2,
    '0'
  )}`;
}

function getMonthlyDueInfo(
  dueDayOfMonth: number,
  todayKey: string,
  interestPayments: GirviInterestPayment[],
  takenDate: string
) {
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const year = ty || new Date().getFullYear();
  const monthIdx = (tm || new Date().getMonth() + 1) - 1;
  const day = td || new Date().getDate();
  const currentYm = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;

  const clampedThisMonth = Math.min(dueDayOfMonth, daysInMonth(year, monthIdx));
  const thisMonthDueKey = toDateKey(year, monthIdx, clampedThisMonth);
  const isPaidThisMonth = interestPayments.some((p) => p.paidDate.startsWith(currentYm));

  const nextMonthYear = monthIdx === 11 ? year + 1 : year;
  const nextMonthIdx = monthIdx === 11 ? 0 : monthIdx + 1;
  const clampedNextMonth = Math.min(dueDayOfMonth, daysInMonth(nextMonthYear, nextMonthIdx));
  const nextMonthDueKey = toDateKey(nextMonthYear, nextMonthIdx, clampedNextMonth);

  const isDueToday = !isPaidThisMonth && day === clampedThisMonth;
  const isOverdueThisMonth =
    !isPaidThisMonth && day > clampedThisMonth && thisMonthDueKey > takenDate;
  const nextDueKey =
    isPaidThisMonth || day > clampedThisMonth ? nextMonthDueKey : thisMonthDueKey;

  const todayMs = new Date(year, monthIdx, day).getTime();
  const [ny, nm, nd] = nextDueKey.split('-').map(Number);
  const nextMs = new Date(ny, (nm || 1) - 1, nd || 1).getTime();
  const daysUntil = Math.round((nextMs - todayMs) / 86400000);
  const isDueSoon = !isPaidThisMonth && !isDueToday && daysUntil > 0 && daysUntil <= 3;

  return {
    nextDueKey,
    isPaidThisMonth,
    isDueToday,
    isDueSoon,
    isOverdueThisMonth,
    daysUntil,
  };
}

function getTotalInterest(item: GirviItem): number {
  return item.interestPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}

const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => i + 1);

export const GirviListView: React.FC<GirviListViewProps> = ({
  items,
  language,
  todayKey,
  focusItemId,
  onClearFocusItem,
  onSaveItem,
  onDeleteItem,
  onAddInterestPayment,
  onDeleteInterestPayment,
  onSetReminder,
  onCloseItem,
  onReopenItem,
}) => {
  const isTe = language === 'te';

  const [mode, setMode] = useState<GirviMode>('get');
  const [statusFilter, setStatusFilter] = useState<GirviStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Add / Edit form state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [serialNumber, setSerialNumber] = useState('');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [interestRate, setInterestRate] = useState(String(DEFAULT_GIRVI_INTEREST_RATE));
  const [takenDate, setTakenDate] = useState(todayKey);
  const [dueDayOfMonth, setDueDayOfMonth] = useState<number>(
    Math.min(31, Math.max(1, parseInt(todayKey.slice(8, 10), 10) || 1))
  );
  const [dueDayManuallySet, setDueDayManuallySet] = useState(false);
  const [notes, setNotes] = useState('');
  const [formReminderDate, setFormReminderDate] = useState('');
  const [formReminderNote, setFormReminderNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Detail modal sub-states
  const [interestAmount, setInterestAmount] = useState('');
  const [interestDate, setInterestDate] = useState(todayKey);
  const [interestNote, setInterestNote] = useState('');
  const [interestError, setInterestError] = useState<string | null>(null);
  const [confirmDeleteInterestId, setConfirmDeleteInterestId] = useState<string | null>(null);

  const [showReminderEditor, setShowReminderEditor] = useState(false);
  const [remDate, setRemDate] = useState('');
  const [remNote, setRemNote] = useState('');
  const [remError, setRemError] = useState<string | null>(null);
  const reminderSectionRef = useRef<HTMLDivElement | null>(null);

  const [showClosePanel, setShowClosePanel] = useState(false);
  const [closeAmountPaid, setCloseAmountPaid] = useState('');
  const [closeDate, setCloseDate] = useState(todayKey);
  const [closeError, setCloseError] = useState<string | null>(null);

  const [confirmReopen, setConfirmReopen] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(false);

  const showTempBanner = (msg: string) => {
    setBannerMsg(msg);
    window.setTimeout(() => {
      setBannerMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const resetDetailPanels = () => {
    setInterestAmount('');
    setInterestDate(todayKey);
    setInterestNote('');
    setInterestError(null);
    setConfirmDeleteInterestId(null);
    setShowReminderEditor(false);
    setRemError(null);
    setShowClosePanel(false);
    setCloseError(null);
    setConfirmReopen(false);
    setConfirmDeleteItem(false);
  };

  const openDetailModal = (
    item: GirviItem,
    options?: { openClose?: boolean; openReminder?: boolean }
  ) => {
    resetDetailPanels();
    setCloseAmountPaid(String(item.amount));
    setCloseDate(todayKey);
    setRemDate(isValidDateKey(item.reminderDate) ? item.reminderDate : addDaysToDateKey(todayKey, 1));
    setRemNote(item.reminderNote || '');
    setShowClosePanel(Boolean(options?.openClose && !item.isClosed));
    setShowReminderEditor(Boolean(options?.openReminder && !item.isClosed));
    setSelectedItemId(item.id);
    if (options?.openReminder) {
      window.setTimeout(() => {
        reminderSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  };

  useEffect(() => {
    if (!focusItemId) return;
    const match = items.find((i) => i.id === focusItemId);
    if (match) {
      setMode('get');
      openDetailModal(match, { openReminder: false });
      onClearFocusItem?.();
    }
  }, [focusItemId, items]);

  const openAddForm = () => {
    setEditingItemId(null);
    setSerialNumber(StorageService.getNextGirviSerialNumber(items));
    setName('');
    setMobile('');
    setAddress('');
    setAmount('');
    setInterestRate(String(DEFAULT_GIRVI_INTEREST_RATE));
    setTakenDate(todayKey);
    setDueDayOfMonth(Math.min(31, Math.max(1, parseInt(todayKey.slice(8, 10), 10) || 1)));
    setDueDayManuallySet(false);
    setNotes('');
    setFormReminderDate('');
    setFormReminderNote('');
    setFormError(null);
    setMode('add');
  };

  const openEditForm = (item: GirviItem) => {
    setSelectedItemId(null);
    setEditingItemId(item.id);
    setSerialNumber(item.serialNumber);
    setName(item.name);
    setMobile(item.mobile || '');
    setAddress(item.address);
    setAmount(String(item.amount));
    setInterestRate(String(getEffectiveGirviRate(item)));
    setTakenDate(item.takenDate);
    setDueDayOfMonth(item.dueDayOfMonth);
    setDueDayManuallySet(true);
    setNotes(item.notes || '');
    setFormReminderDate(isValidDateKey(item.reminderDate) ? item.reminderDate : '');
    setFormReminderNote(item.reminderNote || '');
    setFormError(null);
    setMode('add');
  };

  const handleTakenDateChange = (nextDate: string) => {
    setTakenDate(nextDate);
    if (!dueDayManuallySet && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(nextDate)) {
      const d = parseInt(nextDate.slice(8, 10), 10);
      if (d >= 1 && d <= 31) {
        setDueDayOfMonth(d);
      }
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedSerial = serialNumber.trim();
    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const parsedAmount = Number(amount);
    const trimmedRate = interestRate.trim();
    const parsedRate = trimmedRate === '' ? DEFAULT_GIRVI_INTEREST_RATE : Number(trimmedRate);

    if (!trimmedSerial) {
      setFormError(isTe ? 'సీరియల్ నంబర్ నమోదు చేయండి.' : 'Please enter a serial number.');
      return;
    }
    if (!trimmedName) {
      setFormError(isTe ? 'పేరు నమోదు చేయండి.' : 'Please enter the customer name.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError(isTe ? 'సరైన మొత్తం (₹) నమోదు చేయండి.' : 'Please enter a valid amount.');
      return;
    }
    if (parsedAmount > 1000000000) {
      setFormError(isTe ? 'మొత్తం చాలా ఎక్కువగా ఉంది.' : 'Amount is too large.');
      return;
    }
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
      setFormError(
        isTe
          ? 'వడ్డీ రేటు 0 నుండి 100 మధ్య నమోదు చేయండి.'
          : 'Interest rate must be between 0 and 100 rupees.'
      );
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(takenDate)) {
      setFormError(isTe ? 'సరైన తేదీని ఎంచుకోండి.' : 'Please select a valid taken date.');
      return;
    }

    const safeRate = Math.round(parsedRate * 100) / 100;
    const trimmedMobile = mobile.trim().slice(0, 32);
    const safeRemDate = isValidDateKey(formReminderDate) ? formReminderDate : '';
    const safeRemNote = safeRemDate ? formReminderNote.trim().slice(0, 300) : '';

    const nowIso = new Date().toISOString();
    const existing = editingItemId ? items.find((i) => i.id === editingItemId) : null;
    const savedItem: GirviItem = existing
      ? {
          ...existing,
          serialNumber: trimmedSerial.slice(0, 64),
          name: trimmedName.slice(0, 120),
          mobile: trimmedMobile,
          address: trimmedAddress.slice(0, 300),
          amount: Math.round(parsedAmount * 100) / 100,
          interestRate: safeRate,
          takenDate,
          dueDayOfMonth: Math.min(31, Math.max(1, Math.round(dueDayOfMonth))),
          notes: notes.trim().slice(0, 500),
          reminderDate: safeRemDate,
          reminderNote: safeRemNote,
          updatedAt: nowIso,
        }
      : {
          id: StorageService.getNextGirviId(items),
          serialNumber: trimmedSerial.slice(0, 64),
          name: trimmedName.slice(0, 120),
          mobile: trimmedMobile,
          address: trimmedAddress.slice(0, 300),
          amount: Math.round(parsedAmount * 100) / 100,
          interestRate: safeRate,
          takenDate,
          dueDayOfMonth: Math.min(31, Math.max(1, Math.round(dueDayOfMonth))),
          interestPayments: [],
          isClosed: false,
          closedDate: '',
          closedAmountPaid: 0,
          notes: notes.trim().slice(0, 500),
          reminderDate: safeRemDate,
          reminderNote: safeRemNote,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    onSaveItem(savedItem);
    setEditingItemId(null);
    setFormError(null);
    setMode('get');
    showTempBanner(
      existing
        ? isTe
          ? 'గిర్వీ వివరాలు అప్‌డేట్ అయ్యాయి.'
          : 'Girvi item updated.'
        : isTe
        ? `గిర్వీ #${savedItem.serialNumber} జోడించబడింది.`
        : `Girvi #${savedItem.serialNumber} added.`
    );
  };

  const selectedItem = useMemo(
    () => (selectedItemId ? items.find((i) => i.id === selectedItemId) || null : null),
    [items, selectedItemId]
  );

  const stats = useMemo(() => {
    let activeCount = 0;
    let closedCount = 0;
    let activePrincipal = 0;
    let totalInterest = 0;
    let reminderCount = 0;
    let dueReminderCount = 0;
    for (const item of items) {
      totalInterest += getTotalInterest(item);
      if (item.isClosed) {
        closedCount += 1;
      } else {
        activeCount += 1;
        activePrincipal += item.amount;
        if (isValidDateKey(item.reminderDate)) {
          reminderCount += 1;
          if (item.reminderDate <= todayKey) dueReminderCount += 1;
        }
      }
    }
    return {
      activeCount,
      closedCount,
      activePrincipal,
      totalInterest,
      reminderCount,
      dueReminderCount,
    };
  }, [items, todayKey]);

  const matchesQuery = (item: GirviItem, q: string) => {
    if (!q) return true;
    return (
      item.serialNumber.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      matchesMobileQuery(item.mobile, q) ||
      item.address.toLowerCase().includes(q) ||
      (item.notes || '').toLowerCase().includes(q) ||
      (item.reminderNote || '').toLowerCase().includes(q)
    );
  };

  const reminderGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const due: GirviItem[] = [];
    const upcoming: GirviItem[] = [];
    for (const item of items) {
      if (item.isClosed || !isValidDateKey(item.reminderDate)) continue;
      if (!matchesQuery(item, q)) continue;
      if (item.reminderDate <= todayKey) due.push(item);
      else upcoming.push(item);
    }
    const byDateAsc = (a: GirviItem, b: GirviItem) => {
      const da = a.reminderDate || '';
      const db = b.reminderDate || '';
      if (da !== db) return da.localeCompare(db);
      return a.name.localeCompare(b.name);
    };
    due.sort(byDateAsc);
    upcoming.sort(byDateAsc);
    return { due, upcoming, total: due.length + upcoming.length };
  }, [items, query, todayKey]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statusFilter === 'active' && item.isClosed) return false;
      if (statusFilter === 'closed' && !item.isClosed) return false;
      if (statusFilter === 'reminders' && (item.isClosed || !isValidDateKey(item.reminderDate))) {
        return false;
      }
      return matchesQuery(item, q);
    });

    return [...list].sort((a, b) => {
      if (q) {
        const aExact = a.serialNumber.toLowerCase() === q ? 0 : 1;
        const bExact = b.serialNumber.toLowerCase() === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts = a.serialNumber.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.serialNumber.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [items, query, statusFilter]);

  const handleSaveReminder = (item: GirviItem, nextDate: string, nextNote: string) => {
    const safeDate = isValidDateKey(nextDate) ? nextDate : '';
    const safeNote = safeDate ? nextNote.trim().slice(0, 300) : '';
    if (onSetReminder) {
      onSetReminder(item.id, safeDate, safeNote);
    } else {
      onSaveItem({
        ...item,
        reminderDate: safeDate,
        reminderNote: safeNote,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleAddInterestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || selectedItem.isClosed) return;
    if (selectedItem.interestPayments.length >= 240) {
      setInterestError(
        isTe
          ? 'గరిష్టంగా 240 వడ్డీ ఎంట్రీలు మాత్రమే అనుమతించబడతాయి.'
          : 'Maximum 240 interest entries reached for this item.'
      );
      return;
    }
    const parsed = Number(interestAmount);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1000000000) {
      setInterestError(isTe ? 'సరైన వడ్డీ మొత్తం (₹) నమోదు చేయండి.' : 'Enter a valid interest amount.');
      return;
    }
    const safeDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(interestDate) ? interestDate : todayKey;
    const payment: GirviInterestPayment = {
      id: `int_${Date.now()}_${selectedItem.interestPayments.length + 1}`,
      amount: Math.round(parsed * 100) / 100,
      paidDate: safeDate,
      note: interestNote.trim().slice(0, 200),
      createdAt: new Date().toISOString(),
    };
    onAddInterestPayment(selectedItem.id, payment);
    setInterestAmount('');
    setInterestNote('');
    setInterestDate(todayKey);
    setInterestError(null);
    showTempBanner(
      isTe ? `${formatInr(payment.amount)} వడ్డీ జమ అయింది.` : `Interest ${formatInr(payment.amount)} recorded.`
    );
  };

  const handleConfirmClose = () => {
    if (!selectedItem || selectedItem.isClosed) return;
    const parsed = Number(closeAmountPaid);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000000) {
      setCloseError(isTe ? 'సరైన మొత్తం (₹) నమోదు చేయండి.' : 'Enter a valid paid amount.');
      return;
    }
    const safeDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(closeDate) ? closeDate : todayKey;
    onCloseItem(selectedItem.id, Math.round(parsed * 100) / 100, safeDate);
    setShowClosePanel(false);
    setCloseError(null);
    showTempBanner(
      isTe
        ? `గిర్వీ #${selectedItem.serialNumber} క్లోజ్ చేయబడింది.`
        : `Girvi #${selectedItem.serialNumber} marked as closed.`
    );
  };

  const handleConfirmDelete = () => {
    if (!selectedItem) return;
    const label = selectedItem.serialNumber;
    onDeleteItem(selectedItem.id);
    setSelectedItemId(null);
    resetDetailPanels();
    showTempBanner(isTe ? `గిర్వీ #${label} తొలగించబడింది.` : `Girvi #${label} deleted.`);
  };

  const sortedSelectedPayments = useMemo(() => {
    if (!selectedItem) return [];
    return [...selectedItem.interestPayments].sort((a, b) => {
      if (a.paidDate !== b.paidDate) return b.paidDate.localeCompare(a.paidDate);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [selectedItem]);

  return (
    <div className="space-y-3" data-no-tab-swipe="true">
      {/* Primary 2-Provision Switcher: Get Girvi Item vs Add Girvi Item */}
      <div className="bg-amber-50/95 dark:bg-slate-900 border border-amber-200/90 dark:border-slate-800 rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-2xs">
              <Landmark className="w-4 h-4 stroke-[2.5]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-950 dark:text-white leading-tight truncate">
                {isTe ? 'గిర్వీ లిస్ట్' : 'Girvi List'}
              </h2>
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 truncate">
                {isTe
                  ? 'గిర్వీ నమోదు, వడ్డీ జమ & క్లోజ్ నిర్వహణ'
                  : 'Track pledged items, monthly due dates & interest'}
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-amber-200 dark:border-slate-700 text-slate-900 dark:text-amber-300 tabular-nums shrink-0">
            {items.length}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingItemId(null);
              setFormError(null);
              setMode('get');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all min-h-[42px] border ${
              mode === 'get'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Search className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            <span className="truncate">{isTe ? 'గిర్వీ చూడండి' : 'Get Girvi Item'}</span>
          </button>

          <button
            type="button"
            onClick={openAddForm}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all min-h-[42px] border ${
              mode === 'add'
                ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-xs'
                : 'bg-amber-400/90 hover:bg-amber-400 text-slate-950 border-amber-500/60'
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.75] shrink-0" />
            <span className="truncate">
              {editingItemId
                ? isTe
                  ? 'గిర్వీ ఎడిట్'
                  : 'Edit Girvi Item'
                : isTe
                ? 'గిర్వీ యాడ్ చేయి'
                : 'Add Girvi Item'}
            </span>
          </button>
        </div>
      </div>

      {/* Transient status notice */}
      {bannerMsg && (
        <div className="bg-emerald-600 text-white rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="p-0.5 text-emerald-100 hover:text-white"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MODE 1: ADD / EDIT GIRVI ITEM */}
      {mode === 'add' ? (
        <form
          onSubmit={handleSubmitForm}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-950 dark:text-white">
              {editingItemId
                ? isTe
                  ? 'గిర్వీ ఐటమ్ మార్చండి'
                  : 'Edit Girvi Item'
                : isTe
                ? 'కొత్త గిర్వీ ఐటమ్ చేర్చండి'
                : 'Add New Girvi Item'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditingItemId(null);
                setFormError(null);
                setMode('get');
              }}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white px-2 py-1 rounded-lg"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
          </div>

          {formError && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'సీరియల్ నంబర్ *' : 'Serial Number *'}
              </span>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                maxLength={64}
                placeholder={isTe ? 'ఉదా: 1 లేదా G-001' : 'e.g., 1 or G-001'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'మొత్తం (₹) *' : 'Amount Taken (₹) *'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g., 25000"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'పేరు *' : 'Name *'}
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder={isTe ? 'కస్టమర్ పూర్తి పేరు' : 'Customer full name'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'మొబైల్ నంబర్' : 'Mobile Number'}
              </span>
              <input
                type="tel"
                inputMode="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                maxLength={32}
                placeholder={isTe ? 'ఉదా: 9848012345' : 'e.g., 9848012345'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
              {isTe ? 'చిరునామా' : 'Address'}
            </span>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={300}
              placeholder={isTe ? 'ఊరు / వీధి చిరునామా' : 'Street / village / locality'}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'మొత్తం తీసుకున్న తేదీ *' : 'Amount Taken Date *'}
              </span>
              <input
                type="date"
                value={takenDate}
                onChange={(e) => handleTakenDateChange(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'ప్రతి నెల గడువు తేదీ *' : 'Due Date Every Month *'}
              </span>
              <select
                value={dueDayOfMonth}
                onChange={(e) => {
                  setDueDayOfMonth(Number(e.target.value));
                  setDueDayManuallySet(true);
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              >
                {DAY_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {isTe ? `ప్రతి నెల ${d}వ తేదీ` : `${formatOrdinal(d)} of every month`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Monthly Interest Rate (rupees per ₹100) */}
          <div className="bg-lime-50/80 dark:bg-lime-950/25 border border-lime-200 dark:border-lime-800/60 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900 dark:text-lime-200">
                {isTe
                  ? 'వడ్డీ రేటు (₹100 కు నెలకు రూపాయలు)'
                  : 'Interest Rate (rupees per ₹100 / month)'}
              </span>
              {(() => {
                const amt = Number(amount);
                const r = interestRate.trim() === '' ? DEFAULT_GIRVI_INTEREST_RATE : Number(interestRate);
                if (Number.isFinite(amt) && amt > 0 && Number.isFinite(r) && r >= 0 && r <= 100) {
                  return (
                    <span className="text-[11px] font-black font-mono text-emerald-800 dark:text-lime-300 tabular-nums shrink-0">
                      {formatInr(Math.round(amt * (r / 100)))}/{isTe ? 'నెల' : 'mo'}
                    </span>
                  );
                }
                return null;
              })()}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="number"
                inputMode="decimal"
                step="0.25"
                min="0"
                max="100"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                aria-label={isTe ? 'వడ్డీ రేటు' : 'Interest rate'}
                placeholder="2"
                className="w-24 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-lime-300 dark:border-lime-700 text-sm font-black font-mono text-slate-950 dark:text-white focus:outline-hidden focus:border-emerald-600"
              />
              {INTEREST_RATE_PRESETS.map((preset) => {
                const isSelected = Number(interestRate) === preset && interestRate.trim() !== '';
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setInterestRate(String(preset))}
                    className={`px-2.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                      isSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-500'
                    }`}
                  >
                    {preset} {isTe ? 'రూ' : 'rs'}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
              {isTe ? 'వస్తువు / గమనిక (ఐచ్ఛికం)' : 'Item Note (Optional)'}
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              placeholder={isTe ? 'ఉదా: బంగారు గొలుసు 10 గ్రా.' : 'e.g., Gold chain 10g, ring'}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
            />
          </label>

          {/* Optional Promised Payment Reminder */}
          <div className="bg-blue-50/60 dark:bg-slate-800/60 border border-blue-200/80 dark:border-slate-700 rounded-2xl p-3 space-y-2">
            <p className="text-[11px] font-extrabold text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isTe
                  ? 'చెల్లింపు రిమైండర్ తేదీ (ఐచ్ఛికం)'
                  : 'Payment Reminder Date (Optional)'}
              </span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="date"
                value={formReminderDate}
                onChange={(e) => setFormReminderDate(e.target.value)}
                aria-label={isTe ? 'రిమైండర్ తేదీ' : 'Reminder date'}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
              />
              <input
                type="text"
                value={formReminderNote}
                onChange={(e) => setFormReminderNote(e.target.value)}
                maxLength={300}
                placeholder={
                  isTe ? 'ఉదా: వడ్డీ ఇస్తా అన్నారు' : 'e.g., Promised to pay interest'
                }
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setEditingItemId(null);
                setFormError(null);
                setMode('get');
              }}
              className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold text-xs min-h-[44px]"
            >
              {isTe ? 'రద్దు చేయి' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-xs active:scale-[0.99] transition-all min-h-[44px]"
            >
              {editingItemId
                ? isTe
                  ? 'మార్పులు సేవ్ చేయి'
                  : 'Update Girvi Item'
                : isTe
                ? 'గిర్వీ సేవ్ చేయి'
                : 'Save Girvi Item'}
            </button>
          </div>
        </form>
      ) : (
        /* MODE 2: GET GIRVI ITEM (Lookup, List, Detail Actions) */
        <div className="space-y-2.5">
          {/* Compact 3-Stat Summary */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                {isTe ? 'యాక్టివ్' : 'Active'}
              </p>
              <p className="text-base font-black font-mono text-slate-950 dark:text-white tabular-nums mt-0.5">
                {stats.activeCount}
                <span className="text-[10px] font-bold text-slate-400 ml-1">
                  /{items.length}
                </span>
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                {isTe ? 'ఇచ్చిన అసలు' : 'Principal Out'}
              </p>
              <p className="text-sm sm:text-base font-black font-mono text-amber-700 dark:text-amber-400 tabular-nums truncate mt-0.5">
                {formatInr(stats.activePrincipal)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                {isTe ? 'వచ్చిన వడ్డీ' : 'Interest Paid'}
              </p>
              <p className="text-sm sm:text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums truncate mt-0.5">
                {formatInr(stats.totalInterest)}
              </p>
            </div>
          </div>

          {/* Search / Lookup Bar */}
          <div className="flex items-center gap-2 px-3 py-1.5 min-h-[48px] bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 rounded-2xl focus-within:border-amber-500 transition-all">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isTe
                  ? 'సీరియల్ నంబర్, పేరు, మొబైల్, చిరునామాతో వెతకండి...'
                  : 'Search by serial no., name, mobile, or address...'
              }
              autoComplete="off"
              className="flex-1 min-w-0 bg-transparent py-1 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
            />
            {query.trim() && (
              <>
                <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 tabular-nums">
                  {statusFilter === 'reminders' ? reminderGroups.total : filteredItems.length}
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  aria-label="Clear"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {/* Filter Strip: All / Active / Reminders / Closed */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'all', label: isTe ? 'అన్నీ' : 'All', count: items.length },
                { id: 'active', label: isTe ? 'యాక్టివ్' : 'Active', count: stats.activeCount },
                {
                  id: 'reminders',
                  label: isTe ? 'రిమైండర్' : 'Reminders',
                  count: stats.reminderCount,
                  alert: stats.dueReminderCount > 0,
                },
                { id: 'closed', label: isTe ? 'క్లోజ్' : 'Closed', count: stats.closedCount },
              ] as { id: GirviStatusFilter; label: string; count: number; alert?: boolean }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`py-1.5 px-1.5 sm:px-2 rounded-xl text-[11px] font-extrabold transition-colors min-h-[40px] flex flex-col sm:flex-row items-center justify-center gap-0 sm:gap-1 leading-tight ${
                  statusFilter === tab.id
                    ? tab.id === 'reminders'
                      ? 'bg-[#1A73E8] text-white shadow-2xs'
                      : 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-2xs'
                    : tab.alert
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
                }`}
              >
                <span className="truncate max-w-full flex items-center gap-1">
                  {tab.id === 'reminders' && <BellRing className="w-3 h-3 shrink-0 hidden sm:inline" />}
                  {tab.label}
                </span>
                <span className="font-mono text-[10px] tabular-nums opacity-85">
                  ({tab.count})
                </span>
              </button>
            ))}
          </div>

          {/* REMINDERS LIST TAB */}
          {statusFilter === 'reminders' ? (
            reminderGroups.total === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-2">
                <Bell className="w-8 h-8 text-[#1A73E8] mx-auto" />
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {query.trim()
                    ? isTe
                      ? 'ఈ శోధనకు రిమైండర్లు లేవు'
                      : 'No matching reminders found'
                    : isTe
                    ? 'గిర్వీ చెల్లింపు రిమైండర్లు లేవు'
                    : 'No Girvi payment reminders yet'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isTe
                    ? 'ఏదైనా యాక్టివ్ గిర్వీపై బెల్ ఐకాన్ నొక్కి కస్టమర్ చెప్పిన చెల్లింపు తేదీని సెట్ చేయండి.'
                    : 'Tap the bell icon on any active Girvi item to set the date a customer promised to pay.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {[
                  {
                    key: 'due',
                    list: reminderGroups.due,
                    title: isTe ? 'ఈరోజు & ఆలస్యమైనవి' : 'Due Today & Overdue',
                    isDueGroup: true,
                  },
                  {
                    key: 'upcoming',
                    list: reminderGroups.upcoming,
                    title: isTe ? 'రాబోయే రిమైండర్లు' : 'Upcoming Reminders',
                    isDueGroup: false,
                  },
                ]
                  .filter((g) => g.list.length > 0)
                  .map((group) => (
                    <div key={group.key} className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <h3
                          className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${
                            group.isDueGroup
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <BellRing className="w-3.5 h-3.5" />
                          <span>{group.title}</span>
                        </h3>
                        <span
                          className={`font-mono text-[11px] font-black px-2 py-0.5 rounded-lg tabular-nums ${
                            group.isDueGroup
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {group.list.length}
                        </span>
                      </div>

                      {group.list.map((item) => {
                        const rDate = item.reminderDate || '';
                        const rStatus = getPaymentReminderStatus(rDate, todayKey);
                        const hasPhone = Boolean(cleanPhoneForDial(item.mobile));
                        return (
                          <div
                            key={item.id}
                            onClick={() => openDetailModal(item)}
                            className={`rounded-2xl border px-3.5 py-2.5 cursor-pointer transition-all hover:shadow-2xs space-y-1.5 ${
                              rStatus === 'overdue'
                                ? 'bg-rose-50/70 dark:bg-slate-900 border-rose-300 dark:border-rose-800'
                                : rStatus === 'today'
                                ? 'bg-blue-50/70 dark:bg-slate-900 border-blue-300 dark:border-blue-800'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-black/15 dark:border-slate-700 font-mono text-[11px] font-black text-slate-950 dark:text-amber-300 tabular-nums">
                                    <Hash className="w-2.5 h-2.5" />
                                    <HighlightText text={item.serialNumber} query={query} isNumericCode />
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
                                    <Clock className="w-2.5 h-2.5" />
                                    {formatReminderDateBadge(rDate, todayKey, language)}
                                  </span>
                                </div>
                                <h4 className="text-sm font-black text-slate-950 dark:text-white truncate uppercase">
                                  <HighlightText text={item.name} query={query} />
                                </h4>
                                <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                                  {item.mobile && (
                                    <span className="font-mono tabular-nums inline-flex items-center gap-1">
                                      <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                                      <HighlightText text={item.mobile} query={query} isPhone />
                                    </span>
                                  )}
                                  {item.address && (
                                    <span className="truncate text-slate-600 dark:text-slate-400">
                                      <HighlightText text={item.address} query={query} />
                                    </span>
                                  )}
                                </div>
                                {item.reminderNote && (
                                  <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mt-1 bg-white/80 dark:bg-slate-800/70 rounded-lg px-2 py-1 border border-black/5 dark:border-slate-700">
                                    “<HighlightText text={item.reminderNote} query={query} />”
                                  </p>
                                )}
                              </div>

                              <div className="text-right shrink-0">
                                <p className="text-xs font-black font-mono text-slate-950 dark:text-amber-300 tabular-nums">
                                  {formatInr(item.amount)}
                                </p>
                                <div className="flex items-center justify-end gap-1 mt-1.5">
                                  {hasPhone && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        dialPhoneNumber(item.mobile);
                                      }}
                                      className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white min-h-[34px] min-w-[34px] flex items-center justify-center"
                                      title={isTe ? 'కాల్ చేయి' : 'Call'}
                                      aria-label={isTe ? 'కాల్ చేయి' : 'Call'}
                                    >
                                      <PhoneCall className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openDetailModal(item, { openReminder: true });
                                    }}
                                    className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 min-h-[34px] min-w-[34px] flex items-center justify-center"
                                    title={isTe ? 'తేదీ మార్చు' : 'Change date'}
                                    aria-label={isTe ? 'తేదీ మార్చు' : 'Change date'}
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSaveReminder(item, '', '');
                                      showTempBanner(
                                        isTe ? 'రిమైండర్ తొలగించబడింది.' : 'Reminder cleared.'
                                      );
                                    }}
                                    className="px-2 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 text-[10px] font-black min-h-[34px] inline-flex items-center gap-0.5"
                                    title={isTe ? 'రిమైండర్ పూర్తి' : 'Clear reminder'}
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>{isTe ? 'పూర్తి' : 'Done'}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            )
          ) : /* Girvi Items List (All / Active / Closed) */
          filteredItems.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-2.5">
              <Landmark className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                {query.trim()
                  ? isTe
                    ? 'ఈ శోధనకు గిర్వీ ఐటమ్స్ లేవు'
                    : 'No matching Girvi items found'
                  : statusFilter === 'closed'
                  ? isTe
                    ? 'క్లోజ్ చేసిన గిర్వీ ఐటమ్స్ ఇంకా లేవు'
                    : 'No closed Girvi items yet'
                  : isTe
                  ? 'గిర్వీ లిస్ట్ ఖాళీగా ఉంది'
                  : 'Your Girvi list is empty'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isTe
                  ? 'కొత్త గిర్వీ ఐటమ్ చేర్చడానికి "గిర్వీ యాడ్ చేయి" నొక్కండి.'
                  : 'Tap "Add Girvi Item" to record your first entry.'}
              </p>
              {!query.trim() && statusFilter !== 'closed' && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black mt-1"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{isTe ? 'గిర్వీ యాడ్ చేయి' : 'Add Girvi Item'}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const summary = computeGirviInterestSummary(item, todayKey, language);
                const dueInfo = !item.isClosed
                  ? getMonthlyDueInfo(
                      item.dueDayOfMonth,
                      todayKey,
                      item.interestPayments,
                      item.takenDate
                    )
                  : null;
                const hasPhone = Boolean(cleanPhoneForDial(item.mobile));

                return (
                  <div
                    key={item.id}
                    onClick={() => openDetailModal(item)}
                    className={`rounded-2xl border px-3.5 py-3 cursor-pointer transition-all shadow-2xs hover:shadow-sm space-y-2 ${
                      item.isClosed
                        ? 'bg-slate-50 dark:bg-slate-900/65 border-slate-200 dark:border-slate-800 opacity-90'
                        : 'bg-white dark:bg-slate-900 border-slate-200/95 dark:border-slate-700'
                    }`}
                  >
                    {/* Header Row: Name + #Serial | Call + Green Lend ↑ + Menu */}
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                      <div className="min-w-0 flex items-center gap-1.5 flex-1">
                        <h4 className="text-[15px] font-black text-slate-950 dark:text-white truncate">
                          <HighlightText text={item.name} query={query} />
                        </h4>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-black text-slate-600 dark:text-amber-300 tabular-nums shrink-0">
                          <HighlightText
                            text={item.serialNumber}
                            query={query}
                            isNumericCode
                          />
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {hasPhone && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              dialPhoneNumber(item.mobile);
                            }}
                            className="p-1.5 rounded-lg text-[#0B4EA2] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors"
                            title={isTe ? 'కాల్ చేయి' : 'Call'}
                            aria-label={isTe ? 'కాల్ చేయి' : 'Call'}
                          >
                            <Phone className="w-4 h-4 fill-current" />
                          </button>
                        )}
                        {item.isClosed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{isTe ? 'క్లోజ్' : 'Closed'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-sm font-black text-[#0F8A24] dark:text-emerald-400">
                            <span>{isTe ? 'ఇచ్చినది' : 'Lend'}</span>
                            <ArrowUp className="w-4 h-4 stroke-[3]" />
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetailModal(item);
                          }}
                          className="p-1 rounded-lg text-[#0B4EA2] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title={isTe ? 'వివరాలు' : 'Details'}
                          aria-label={isTe ? 'వివరాలు' : 'Details'}
                        >
                          <Menu className="w-4 h-4 stroke-[2.75]" />
                        </button>
                      </div>
                    </div>

                    {/* Photo-matched 2x2 Interest Details Grid */}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px] leading-snug pt-0.5">
                      <p className="text-slate-700 dark:text-slate-300 truncate">
                        <span>{isTe ? 'అసలు:' : 'Amount:'}</span>{' '}
                        <span className="font-extrabold italic font-mono text-slate-950 dark:text-white tabular-nums">
                          {formatPlainInr(item.amount)}
                        </span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 truncate text-right sm:text-left">
                        <span>{isTe ? 'వడ్డీ రేటు:' : 'Interest Rate:'}</span>{' '}
                        <span className="font-extrabold italic text-slate-950 dark:text-white">
                          {summary.rateLabel}
                        </span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 truncate">
                        <span>{isTe ? 'ఇచ్చిన తేదీ:' : 'Given Date:'}</span>{' '}
                        <span className="font-extrabold italic font-mono text-slate-950 dark:text-white tabular-nums">
                          {summary.givenDateSlash}
                        </span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 truncate text-right sm:text-left">
                        <span>{isTe ? 'వడ్డీ మొత్తం:' : 'Interest Amt:'}</span>{' '}
                        <span className="font-extrabold italic font-mono text-slate-950 dark:text-white tabular-nums">
                          {formatPlainInr(summary.interestAmt)}
                        </span>
                      </p>
                    </div>

                    {/* Centered Total Time */}
                    <p className="text-center text-[13px] text-slate-700 dark:text-slate-300 pt-0.5">
                      <span>{isTe ? 'మొత్తం సమయం:' : 'Total Time:'}</span>{' '}
                      <span className="font-extrabold italic text-slate-950 dark:text-white">
                        {summary.durationLabel}
                      </span>
                    </p>

                    {/* Highlighted Lime-Green Total Amount Bar */}
                    <div className="bg-[#E1F3B8] dark:bg-lime-950/60 border border-[#d2ea9c] dark:border-lime-800/60 rounded-xl px-3 py-1.5 text-center">
                      <span className="text-[14px] font-semibold text-slate-900 dark:text-lime-200">
                        {isTe ? 'మొత్తం బాకీ:' : 'Total Amount:'}{' '}
                      </span>
                      <span className="text-[15px] font-black italic font-mono text-slate-950 dark:text-lime-100 tabular-nums">
                        {formatPlainInr(summary.totalAmount)}
                      </span>
                    </div>

                    {/* Optional Partial Interest Paid / Net Balance Strip */}
                    {summary.paidInterest > 0 && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px] font-bold">
                        <span className="text-emerald-800 dark:text-emerald-300 font-mono tabular-nums truncate">
                          {isTe ? 'జమైన వడ్డీ:' : 'Paid Int:'} {formatInr(summary.paidInterest)}
                          {item.interestPayments.length > 0
                            ? ` (${item.interestPayments.length})`
                            : ''}
                        </span>
                        {!item.isClosed && (
                          <span className="text-slate-900 dark:text-white font-black font-mono tabular-nums shrink-0">
                            {isTe ? 'నికర బాకీ:' : 'Balance:'} {formatInr(summary.netBalance)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Optional Mobile / Address Metadata */}
                    {(item.mobile || item.address) && (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {item.mobile && (
                          <span className="inline-flex items-center gap-1 font-mono text-slate-800 dark:text-slate-200 tabular-nums shrink-0">
                            <Phone className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <HighlightText text={item.mobile} query={query} isPhone />
                          </span>
                        )}
                        {item.address && (
                          <span className="inline-flex items-center gap-1 truncate min-w-0">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              <HighlightText text={item.address} query={query} />
                            </span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Optional Promised Payment Reminder Strip */}
                    {!item.isClosed && isValidDateKey(item.reminderDate) && (() => {
                      const rStatus = getPaymentReminderStatus(item.reminderDate, todayKey);
                      return (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetailModal(item, { openReminder: true });
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1.5 ${
                            rStatus === 'overdue'
                              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                              : rStatus === 'today'
                              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                              : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <BellRing className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {isTe ? 'రిమైండర్:' : 'Promised:'}{' '}
                            {formatReminderDateBadge(item.reminderDate, todayKey, language)}
                            {item.reminderNote ? ` · ${item.reminderNote}` : ''}
                          </span>
                        </button>
                      );
                    })()}

                    {/* Compact Footer: Due Status + Actions */}
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {item.isClosed
                              ? `${isTe ? 'క్లోజ్:' : 'Closed:'} ${formatSlashDate(item.closedDate)}`
                              : formatDueDayLabel(item.dueDayOfMonth, language)}
                          </span>
                        </span>
                        {!item.isClosed && dueInfo?.isDueToday && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black uppercase">
                            {isTe ? 'ఈరోజు గడువు' : 'Due Today'}
                          </span>
                        )}
                        {!item.isClosed && !dueInfo?.isDueToday && dueInfo?.isOverdueThisMonth && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[9px] font-black uppercase">
                            {isTe ? 'గడువు దాటింది' : 'Due Passed'}
                          </span>
                        )}
                        {!item.isClosed && dueInfo?.isPaidThisMonth && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[9px] font-black uppercase">
                            {isTe ? 'ఈ నెల జమైంది' : 'Paid'}
                          </span>
                        )}
                        {!item.isClosed && dueInfo?.isDueSoon && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                            {isTe ? `${dueInfo.daysUntil}రో` : `${dueInfo.daysUntil}d`}
                          </span>
                        )}
                      </div>

                      {!item.isClosed && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetailModal(item, { openReminder: true });
                            }}
                            className={`p-1.5 rounded-xl min-h-[32px] min-w-[32px] flex items-center justify-center border transition-colors ${
                              isValidDateKey(item.reminderDate)
                                ? getPaymentReminderStatus(item.reminderDate, todayKey) === 'overdue'
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-[#1A73E8] text-white border-[#1A73E8]'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-[#1A73E8]'
                            }`}
                            title={isTe ? 'రిమైండర్ సెట్ చేయి' : 'Set reminder'}
                            aria-label={isTe ? 'రిమైండర్ సెట్ చేయి' : 'Set reminder'}
                          >
                            {isValidDateKey(item.reminderDate) ? (
                              <BellRing className="w-3.5 h-3.5" />
                            ) : (
                              <Bell className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetailModal(item);
                            }}
                            className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold min-h-[32px] transition-colors"
                          >
                            + {isTe ? 'వడ్డీ' : 'Interest'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetailModal(item, { openClose: true });
                            }}
                            className="px-2.5 py-1 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-white dark:text-slate-950 text-[11px] font-extrabold min-h-[32px] transition-colors"
                          >
                            {isTe ? 'క్లోజ్' : 'Close'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* GIRVI ITEM DETAIL MODAL (Interest Paid, Close Girvi, Edit, Delete) */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedItemId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Sticky Modal Header */}
            <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-mono text-xs font-black shrink-0">
                  #{selectedItem.serialNumber}
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black truncate uppercase">
                    {selectedItem.name}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-300">
                    {selectedItem.isClosed
                      ? isTe
                        ? 'క్లోజ్ చేసిన గిర్వీ'
                        : 'Closed Girvi Item'
                      : isTe
                      ? 'యాక్టివ్ గిర్వీ'
                      : 'Active Girvi Item'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!selectedItem.isClosed && (
                  <button
                    type="button"
                    onClick={() => openEditForm(selectedItem)}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
                    title={isTe ? 'ఎడిట్' : 'Edit'}
                    aria-label={isTe ? 'ఎడిట్' : 'Edit'}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedItemId(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-4 overflow-y-auto space-y-4">
              {selectedItem.isClosed && (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {isTe
                          ? 'అసలు చెల్లించి గిర్వీ క్లోజ్ చేశారు'
                          : 'Amount Paid & Girvi Closed'}
                      </span>
                    </p>
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 font-mono">
                      {isTe ? 'తేదీ:' : 'Date:'} {formatDateKey(selectedItem.closedDate)} ·{' '}
                      {isTe ? 'తిరిగి ఇచ్చిన మొత్తం:' : 'Paid:'}{' '}
                      {formatInr(selectedItem.closedAmountPaid)}
                    </p>
                  </div>
                  {!confirmReopen ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReopen(true)}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-[11px] font-extrabold flex items-center gap-1 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isTe ? 'రీఓపెన్' : 'Reopen'}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onReopenItem(selectedItem.id);
                          setConfirmReopen(false);
                          showTempBanner(
                            isTe ? 'గిర్వీ మళ్లీ ఓపెన్ అయింది.' : 'Girvi item reopened.'
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black"
                      >
                        {isTe ? 'అవును' : 'Yes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReopen(false)}
                        className="px-2 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-bold"
                      >
                        {isTe ? 'వద్దు' : 'No'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Photo-matched Interest Summary Box */}
              {(() => {
                const detailSummary = computeGirviInterestSummary(selectedItem, todayKey, language);
                return (
                  <div className="bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5 space-y-2 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-700">
                      <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                        {formatDueDayLabel(selectedItem.dueDayOfMonth, language)}
                      </span>
                      {selectedItem.isClosed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isTe ? 'క్లోజ్ అయింది' : 'Closed'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-xs font-black text-[#0F8A24] dark:text-emerald-400">
                          <span>{isTe ? 'ఇచ్చినది' : 'Lend'}</span>
                          <ArrowUp className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px] leading-snug">
                      <p className="text-slate-700 dark:text-slate-300">
                        <span>{isTe ? 'అసలు:' : 'Amount:'}</span>{' '}
                        <span className="font-extrabold italic font-mono text-slate-950 dark:text-white tabular-nums">
                          {formatPlainInr(selectedItem.amount)}
                        </span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 text-right sm:text-left">
                        <span>{isTe ? 'వడ్డీ రేటు:' : 'Interest Rate:'}</span>{' '}
                        <span className="font-extrabold italic text-slate-950 dark:text-white">
                          {detailSummary.rateLabel}
                        </span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300">
                        <span>{isTe ? 'ఇచ్చిన తేదీ:' : 'Given Date:'}</span>{' '}
                        <span className="font-extrabold italic font-mono text-slate-950 dark:text-white tabular-nums">
                          {detailSummary.givenDateSlash}
                        </span>
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 text-right sm:text-left">
                        <span>{isTe ? 'వడ్డీ మొత్తం:' : 'Interest Amt:'}</span>{' '}
                        <span className="font-extrabold italic font-mono text-slate-950 dark:text-white tabular-nums">
                          {formatPlainInr(detailSummary.interestAmt)}
                        </span>
                      </p>
                    </div>

                    <p className="text-center text-[13px] text-slate-700 dark:text-slate-300">
                      <span>{isTe ? 'మొత్తం సమయం:' : 'Total Time:'}</span>{' '}
                      <span className="font-extrabold italic text-slate-950 dark:text-white">
                        {detailSummary.durationLabel}
                      </span>
                    </p>

                    <div className="bg-[#E1F3B8] dark:bg-lime-950/60 border border-[#d2ea9c] dark:border-lime-800/60 rounded-xl px-3 py-2 text-center">
                      <span className="text-sm font-semibold text-slate-900 dark:text-lime-200">
                        {isTe ? 'మొత్తం బాకీ:' : 'Total Amount:'}{' '}
                      </span>
                      <span className="text-base font-black italic font-mono text-slate-950 dark:text-lime-100 tabular-nums">
                        {formatPlainInr(detailSummary.totalAmount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-bold">
                      <span className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                        {isTe ? 'నెలవారీ వడ్డీ:' : 'Monthly Int:'}{' '}
                        {formatInr(detailSummary.monthlyInterest)}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                        {isTe ? 'చెల్లించిన వడ్డీ:' : 'Paid Int:'}{' '}
                        {formatInr(detailSummary.paidInterest)}
                      </span>
                    </div>

                    {detailSummary.paidInterest > 0 && !selectedItem.isClosed && (
                      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-950 text-white text-xs font-extrabold">
                        <span>{isTe ? 'చెల్లించాల్సిన నికర మొత్తం:' : 'Net Balance Payable:'}</span>
                        <span className="font-mono text-[#E1F3B8] tabular-nums">
                          {formatInr(detailSummary.netBalance)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {(selectedItem.mobile || selectedItem.address || selectedItem.notes) && (
                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 space-y-2 text-xs">
                  {selectedItem.mobile && (
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-black font-mono text-slate-950 dark:text-white flex items-center gap-1.5 tabular-nums">
                        <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{selectedItem.mobile}</span>
                      </p>
                      {cleanPhoneForDial(selectedItem.mobile) && (
                        <button
                          type="button"
                          onClick={() => dialPhoneNumber(selectedItem.mobile)}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1 shrink-0"
                        >
                          <PhoneCall className="w-3 h-3" />
                          <span>{isTe ? 'కాల్ చేయి' : 'Call'}</span>
                        </button>
                      )}
                    </div>
                  )}
                  {selectedItem.address && (
                    <p className="font-bold text-slate-800 dark:text-slate-200 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span>{selectedItem.address}</span>
                    </p>
                  )}
                  {selectedItem.notes && (
                    <p className="font-semibold text-slate-700 dark:text-slate-300 flex items-start gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span>{selectedItem.notes}</span>
                    </p>
                  )}
                </div>
              )}

              {/* Payment Reminder (Promised Pay Date) */}
              {!selectedItem.isClosed && (
                <div
                  ref={reminderSectionRef}
                  className={`rounded-2xl border p-3.5 space-y-2.5 ${
                    isValidDateKey(selectedItem.reminderDate)
                      ? getPaymentReminderStatus(selectedItem.reminderDate, todayKey) === 'overdue'
                        ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800'
                        : 'bg-blue-50/70 dark:bg-blue-950/25 border-blue-200 dark:border-blue-800'
                      : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white flex items-center gap-1.5">
                      <BellRing className="w-4 h-4 text-[#1A73E8]" />
                      <span>{isTe ? 'చెల్లింపు రిమైండర్' : 'Payment Reminder'}</span>
                    </h4>
                    {!showReminderEditor && (
                      <div className="flex items-center gap-1">
                        {isValidDateKey(selectedItem.reminderDate) && (
                          <button
                            type="button"
                            onClick={() => {
                              handleSaveReminder(selectedItem, '', '');
                              showTempBanner(
                                isTe ? 'రిమైండర్ తొలగించబడింది.' : 'Reminder cleared.'
                              );
                            }}
                            className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold"
                          >
                            {isTe ? 'తొలగించు' : 'Clear'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRemDate(
                              isValidDateKey(selectedItem.reminderDate)
                                ? selectedItem.reminderDate
                                : addDaysToDateKey(todayKey, 1)
                            );
                            setRemNote(selectedItem.reminderNote || '');
                            setRemError(null);
                            setShowReminderEditor(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#1A73E8] hover:bg-blue-700 text-white text-[10px] font-black"
                        >
                          {isValidDateKey(selectedItem.reminderDate)
                            ? isTe
                              ? 'మార్చు'
                              : 'Change'
                            : isTe
                            ? '+ సెట్ చేయి'
                            : '+ Set Date'}
                        </button>
                      </div>
                    )}
                  </div>

                  {!showReminderEditor ? (
                    isValidDateKey(selectedItem.reminderDate) ? (
                      <div className="space-y-0.5 text-xs">
                        <p className="font-black text-slate-900 dark:text-white">
                          {formatDateKey(selectedItem.reminderDate)} (
                          {formatReminderDateBadge(selectedItem.reminderDate, todayKey, language)})
                        </p>
                        {selectedItem.reminderNote && (
                          <p className="font-semibold text-slate-700 dark:text-slate-300">
                            {selectedItem.reminderNote}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {isTe
                          ? 'కస్టమర్ చెల్లిస్తా అన్న తేదీని సెట్ చేస్తే అది ఈరోజు కాల్ లిస్ట్‌లో కనిపిస్తుంది.'
                          : 'Set the date they promised to pay — it will appear in Today’s Call List.'}
                      </p>
                    )
                  ) : (
                    <div className="space-y-2">
                      {remError && (
                        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          {remError}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: isTe ? 'రేపు' : 'Tomorrow', date: addDaysToDateKey(todayKey, 1) },
                          { label: isTe ? '+3 రోజులు' : '+3 days', date: addDaysToDateKey(todayKey, 3) },
                          { label: isTe ? '+7 రోజులు' : '+7 days', date: addDaysToDateKey(todayKey, 7) },
                          {
                            label: isTe ? 'వచ్చే నెల' : 'Next month',
                            date: addMonthsToDateKey(todayKey, 1),
                          },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setRemDate(preset.date)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border ${
                              remDate === preset.date
                                ? 'bg-[#1A73E8] text-white border-[#1A73E8]'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="date"
                        value={remDate}
                        onChange={(e) => setRemDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-[#1A73E8]"
                      />
                      <input
                        type="text"
                        value={remNote}
                        onChange={(e) => setRemNote(e.target.value)}
                        maxLength={300}
                        placeholder={
                          isTe
                            ? 'గమనిక (ఉదా: ₹1,000 వడ్డీ ఇస్తా అన్నారు)'
                            : 'Note (e.g., Will pay ₹1,000 interest)'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-[#1A73E8]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowReminderEditor(false)}
                          className="flex-1 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                        >
                          {isTe ? 'రద్దు' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isValidDateKey(remDate)) {
                              setRemError(
                                isTe ? 'సరైన తేదీని ఎంచుకోండి.' : 'Please pick a valid date.'
                              );
                              return;
                            }
                            handleSaveReminder(selectedItem, remDate, remNote);
                            setShowReminderEditor(false);
                            setRemError(null);
                            showTempBanner(
                              isTe
                                ? `${formatDateKey(remDate)} కు రిమైండర్ సేవ్ అయింది.`
                                : `Reminder set for ${formatDateKey(remDate)}.`
                            );
                          }}
                          className="flex-1 py-2 rounded-xl bg-[#1A73E8] hover:bg-blue-700 text-white text-xs font-black"
                        >
                          {isTe ? 'రిమైండర్ సేవ్ చేయి' : 'Save Reminder'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Add Interest Amount Paid */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-emerald-600" />
                    <span>{isTe ? 'వడ్డీ చెల్లింపులు' : 'Interest Payments'}</span>
                  </h4>
                  <span className="font-mono text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                    {selectedItem.interestPayments.length}{' '}
                    {isTe ? 'ఎంట్రీలు' : 'entries'}
                  </span>
                </div>

                {!selectedItem.isClosed && (
                  <form onSubmit={handleAddInterestSubmit} className="space-y-2">
                    {interestError && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        {interestError}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="1"
                        value={interestAmount}
                        onChange={(e) => setInterestAmount(e.target.value)}
                        placeholder={isTe ? 'వడ్డీ మొత్తం (₹)' : 'Interest amount (₹)'}
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                      <input
                        type="date"
                        value={interestDate}
                        onChange={(e) => setInterestDate(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={interestNote}
                        onChange={(e) => setInterestNote(e.target.value)}
                        maxLength={200}
                        placeholder={
                          isTe
                            ? 'గమనిక (ఉదా: డిసెంబర్ నెల)'
                            : 'Note (optional, e.g. Dec month)'
                        }
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shrink-0 min-h-[38px]"
                      >
                        + {isTe ? 'వడ్డీ జమ' : 'Add Interest'}
                      </button>
                    </div>
                  </form>
                )}

                {sortedSelectedPayments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                    {isTe
                      ? 'ఇంకా వడ్డీ చెల్లింపులు నమోదు కాలేదు.'
                      : 'No interest payments recorded yet.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {sortedSelectedPayments.map((payment) => (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatInr(payment.amount)}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 truncate">
                            {formatDateKey(payment.paidDate)}
                            {payment.note ? ` · ${payment.note}` : ''}
                          </p>
                        </div>

                        {!selectedItem.isClosed &&
                          (confirmDeleteInterestId === payment.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteInterestPayment(selectedItem.id, payment.id);
                                  setConfirmDeleteInterestId(null);
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-black"
                              >
                                {isTe ? 'తొలగించు' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInterestId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold"
                              >
                                {isTe ? 'వద్దు' : 'No'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInterestId(payment.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                              title={isTe ? 'వడ్డీ ఎంట్రీ తొలగించు' : 'Remove payment'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Close Girvi Item (Principal Paid & Closed) */}
              {!selectedItem.isClosed && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5 bg-slate-50/70 dark:bg-slate-800/40">
                  {!showClosePanel ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCloseAmountPaid(String(selectedItem.amount));
                        setCloseDate(todayKey);
                        setCloseError(null);
                        setShowClosePanel(true);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-white dark:text-slate-950 text-xs font-black flex items-center justify-center gap-2 min-h-[42px]"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {isTe
                          ? 'గిర్వీ క్లోజ్ చేయి (అసలు చెల్లించారు)'
                          : 'Close Girvi Item (Amount Paid)'}
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-xs font-black text-slate-900 dark:text-white">
                        {isTe
                          ? 'కస్టమర్ తీసుకున్న మొత్తం చెల్లించి గిర్వీ క్లోజ్ చేశారా?'
                          : 'Confirm customer paid back the Amount Taken and closed this Girvi?'}
                      </p>
                      {(() => {
                        const closeSummary = computeGirviInterestSummary(
                          selectedItem,
                          closeDate || todayKey,
                          language
                        );
                        return (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCloseAmountPaid(String(selectedItem.amount))}
                              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] font-extrabold text-slate-800 dark:text-slate-200 hover:border-amber-500"
                            >
                              {isTe ? 'అసలు మాత్రమే:' : 'Principal:'} {formatInr(selectedItem.amount)}
                            </button>
                            <button
                              type="button"
                              onClick={() => setCloseAmountPaid(String(closeSummary.netBalance))}
                              className="px-2.5 py-1 rounded-lg bg-[#E1F3B8] dark:bg-lime-950/70 border border-[#cde596] dark:border-lime-800 text-[11px] font-extrabold text-slate-950 dark:text-lime-200 hover:border-emerald-600"
                            >
                              {isTe ? 'నికర మొత్తం:' : 'Net Total:'} {formatInr(closeSummary.netBalance)}
                            </button>
                          </div>
                        );
                      })()}
                      {closeError && (
                        <p className="text-[11px] font-bold text-rose-600">{closeError}</p>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-[10px] font-bold uppercase text-slate-500">
                            {isTe ? 'తిరిగి ఇచ్చిన మొత్తం (₹)' : 'Amount Paid (₹)'}
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={closeAmountPaid}
                            onChange={(e) => setCloseAmountPaid(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[10px] font-bold uppercase text-slate-500">
                            {isTe ? 'క్లోజ్ తేదీ' : 'Closed Date'}
                          </span>
                          <input
                            type="date"
                            value={closeDate}
                            onChange={(e) => setCloseDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowClosePanel(false)}
                          className="flex-1 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold min-h-[38px]"
                        >
                          {isTe ? 'రద్దు' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmClose}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black min-h-[38px]"
                        >
                          {isTe ? 'క్లోజ్ నిర్ధారించు' : 'Confirm Close'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Delete Girvi Item */}
              <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                {!confirmDeleteItem ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteItem(true)}
                    className="w-full py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 text-xs font-extrabold flex items-center justify-center gap-1.5 min-h-[40px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isTe ? 'గిర్వీ ఐటమ్ తొలగించు' : 'Delete Girvi Item'}</span>
                  </button>
                ) : (
                  <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-2xl p-3 space-y-2">
                    <p className="text-xs font-extrabold text-rose-800 dark:text-rose-300 text-center">
                      {isTe
                        ? `గిర్వీ #${selectedItem.serialNumber} ను శాశ్వతంగా తొలగించాలా?`
                        : `Permanently delete Girvi #${selectedItem.serialNumber}?`}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItem(false)}
                        className="flex-1 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold min-h-[38px]"
                      >
                        {isTe ? 'రద్దు' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmDelete}
                        className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black min-h-[38px]"
                      >
                        {isTe ? 'అవును, తొలగించు' : 'Yes, Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
