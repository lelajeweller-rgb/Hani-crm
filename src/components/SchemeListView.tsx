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
  PiggyBank,
  AlertCircle,
  Hash,
  FileText,
  UserCheck,
  Check,
  Clock,
  Phone,
  PhoneCall,
  Bell,
  BellRing,
} from 'lucide-react';
import { Customer, Language, SchemeItem, SchemePayment } from '../types';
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

interface SchemeListViewProps {
  items: SchemeItem[];
  customers?: Customer[];
  language: Language;
  todayKey: string;
  focusItemId?: string | null;
  onClearFocusItem?: () => void;
  onSaveItem: (item: SchemeItem) => void;
  onDeleteItem: (itemId: string) => void;
  onAddPayment: (itemId: string, payment: SchemePayment) => void;
  onDeletePayment: (itemId: string, paymentId: string) => void;
  onCloseItem: (itemId: string, finalAmountPaid: number, closedDate: string) => void;
  onReopenItem: (itemId: string) => void;
  onSetReminder?: (itemId: string, reminderDate: string, reminderNote: string) => void;
}

type SchemeMode = 'list' | 'add';
type SchemeStatusFilter = 'monthly' | 'all' | 'active' | 'reminders' | 'closed';
type MonthlySubFilter = 'both' | 'unpaid' | 'paid';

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

const MONTH_NAMES_TE = [
  'జనవరి',
  'ఫిబ్రవరి',
  'మార్చి',
  'ఏప్రిల్',
  'మే',
  'జూన్',
  'జూలై',
  'ఆగస్టు',
  'సెప్టెంబర్',
  'అక్టోబర్',
  'నవంబర్',
  'డిసెంబర్',
];

const MONTH_PRESETS = [6, 11, 12, 18, 24];

const PROGRESS_WIDTH_CLASSES = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-[50%]',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-[75%]',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

function getProgressWidthClass(pct: number): string {
  if (pct <= 0) return PROGRESS_WIDTH_CLASSES[0];
  if (pct >= 100) return PROGRESS_WIDTH_CLASSES[20];
  return PROGRESS_WIDTH_CLASSES[Math.max(1, Math.min(19, Math.round(pct / 5)))];
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

function formatInr(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₹${inrFormatter.format(safe)}`;
}

function formatDateKey(dateStr: string): string {
  if (!dateStr || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return dateStr || '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const mon = MONTH_SHORT_EN[(m || 1) - 1] || '';
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

function getMonthSlotLabel(startDate: string, monthNumber: number): string {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)) return '';
  const [y, m] = startDate.split('-').map(Number);
  const baseIdx = (m || 1) - 1 + (monthNumber - 1);
  const targetYear = (y || new Date().getFullYear()) + Math.floor(baseIdx / 12);
  const targetMonth = ((baseIdx % 12) + 12) % 12;
  return `${MONTH_SHORT_EN[targetMonth]} '${String(targetYear).slice(-2)}`;
}

function getCurrentMonthInfo(todayKey: string) {
  const valid = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(todayKey);
  const now = new Date();
  const [ty, tm] = valid
    ? todayKey.split('-').map(Number)
    : [now.getFullYear(), now.getMonth() + 1];
  const year = ty || now.getFullYear();
  const month = tm >= 1 && tm <= 12 ? tm : now.getMonth() + 1;
  const ym = `${year}-${String(month).padStart(2, '0')}`;
  return {
    year,
    month,
    ym,
    shortEn: MONTH_SHORT_EN[month - 1] || '',
    shortTe: MONTH_NAMES_TE[month - 1] || '',
    labelEn: `${MONTH_SHORT_EN[month - 1] || ''} ${year}`,
    labelTe: `${MONTH_NAMES_TE[month - 1] || ''} ${year}`,
  };
}

function getSchemeMonthlyStatus(
  item: SchemeItem,
  currentYear: number,
  currentMonth: number,
  currentYm: string
) {
  let currentMonthSlot: number | null = null;
  let startsInFuture = false;
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.startDate)) {
    const [sy, sm] = item.startDate.split('-').map(Number);
    const diff = (currentYear - sy) * 12 + (currentMonth - sm);
    if (diff < 0) {
      startsInFuture = true;
    } else if (diff + 1 <= item.totalMonths) {
      currentMonthSlot = diff + 1;
    }
  }

  let paidAmount = 0;
  let lastPaidDate = '';
  const paidSlotSet = new Set<number>();
  for (const p of item.payments) {
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    const matchesDate = p.paidDate.startsWith(currentYm);
    const matchesSlot = currentMonthSlot !== null && p.monthNumber === currentMonthSlot;
    if (matchesDate || matchesSlot) {
      paidAmount += amt;
      paidSlotSet.add(p.monthNumber);
      if (p.paidDate > lastPaidDate) lastPaidDate = p.paidDate;
    }
  }
  paidAmount = Math.round(paidAmount * 100) / 100;
  const paidSlots = Array.from(paidSlotSet).sort((a, b) => a - b);

  return {
    currentMonthSlot,
    startsInFuture,
    isPaidThisMonth: paidAmount > 0,
    paidAmount,
    paidSlots,
    lastPaidDate,
  };
}

function getSchemeStats(item: SchemeItem) {
  const monthTotals = new Map<number, number>();
  let totalPaid = 0;
  for (const p of item.payments) {
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    totalPaid += amt;
    monthTotals.set(p.monthNumber, (monthTotals.get(p.monthNumber) || 0) + amt);
  }
  totalPaid = Math.round(totalPaid * 100) / 100;

  let paidMonthsCount = 0;
  let firstUnpaidMonth = item.totalMonths;
  let foundUnpaid = false;
  for (let m = 1; m <= item.totalMonths; m += 1) {
    if ((monthTotals.get(m) || 0) > 0) {
      paidMonthsCount += 1;
    } else if (!foundUnpaid) {
      firstUnpaidMonth = m;
      foundUnpaid = true;
    }
  }

  const remainingMonths = Math.max(0, item.totalMonths - paidMonthsCount);
  const progressPct =
    item.totalMonths > 0
      ? Math.min(100, Math.round((paidMonthsCount / item.totalMonths) * 100))
      : 0;
  const plannedTotal =
    item.monthlyInstallment > 0
      ? Math.round(item.monthlyInstallment * item.totalMonths * 100) / 100
      : 0;

  return {
    monthTotals,
    totalPaid,
    paidMonthsCount,
    remainingMonths,
    firstUnpaidMonth,
    allMonthsPaid: paidMonthsCount >= item.totalMonths,
    progressPct,
    plannedTotal,
  };
}

function normalizeCode(val: string): string {
  return val.toLowerCase().replace(/^id[\s\-_:]*/i, '').replace(/[^a-z0-9]/g, '');
}

function matchesSchemeQuery(item: SchemeItem, rawQuery: string): boolean {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return true;
  const qCode = normalizeCode(q);

  const schemeId = (item.schemeId || '').toLowerCase();
  const schemeCode = schemeId.replace(/[^a-z0-9]/g, '');
  const custId = (item.customerId || '').toLowerCase();
  const custCode = normalizeCode(custId);
  const docId = (item.id || '').toLowerCase();
  const name = (item.customerName || '').toLowerCase();
  const address = (item.address || '').toLowerCase();
  const notes = (item.notes || '').toLowerCase();
  const reminderNote = (item.reminderNote || '').toLowerCase();

  if (
    schemeId.includes(q) ||
    custId.includes(q) ||
    docId.includes(q) ||
    name.includes(q) ||
    address.includes(q) ||
    notes.includes(q) ||
    reminderNote.includes(q) ||
    matchesMobileQuery(item.mobile, q)
  ) {
    return true;
  }

  if (qCode.length > 0 && (schemeCode.includes(qCode) || custCode.includes(qCode))) {
    return true;
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    return tokens.every((tok) => {
      const tokCode = normalizeCode(tok);
      return (
        schemeId.includes(tok) ||
        custId.includes(tok) ||
        docId.includes(tok) ||
        name.includes(tok) ||
        address.includes(tok) ||
        notes.includes(tok) ||
        reminderNote.includes(tok) ||
        matchesMobileQuery(item.mobile, tok) ||
        (tokCode.length > 0 && (schemeCode.includes(tokCode) || custCode.includes(tokCode)))
      );
    });
  }

  return false;
}

function getSchemeRelevanceRank(item: SchemeItem, rawQuery: string): number {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return 10;
  const qCode = normalizeCode(q);
  const qDigits = q.replace(/\D/g, '');

  const schemeId = (item.schemeId || '').toLowerCase();
  const schemeCode = schemeId.replace(/[^a-z0-9]/g, '');
  const custId = (item.customerId || '').toLowerCase();
  const custCode = normalizeCode(custId);
  const name = (item.customerName || '').toLowerCase();
  const mobileDigits = (item.mobile || '').replace(/\D/g, '');
  const address = (item.address || '').toLowerCase();

  if (schemeId === q || (qCode && schemeCode === qCode)) return 0;
  if (custId === q || (qCode && custCode === qCode)) return 1;
  if (name === q) return 2;
  if (qDigits && mobileDigits === qDigits) return 2;
  if (schemeId.startsWith(q) || (qCode && schemeCode.startsWith(qCode))) return 3;
  if (custId.startsWith(q) || (qCode && custCode.startsWith(qCode))) return 4;
  if (name.startsWith(q)) return 5;
  if (schemeId.includes(q) || custId.includes(q) || name.includes(q)) return 6;
  if (matchesMobileQuery(item.mobile, q)) return 6;
  if (address.includes(q)) return 7;
  return 8;
}

export const SchemeListView: React.FC<SchemeListViewProps> = ({
  items,
  customers = [],
  language,
  todayKey,
  focusItemId,
  onClearFocusItem,
  onSaveItem,
  onDeleteItem,
  onAddPayment,
  onDeletePayment,
  onCloseItem,
  onReopenItem,
  onSetReminder,
}) => {
  const isTe = language === 'te';

  const [mode, setMode] = useState<SchemeMode>('list');
  const [statusFilter, setStatusFilter] = useState<SchemeStatusFilter>('monthly');
  const [monthlySubFilter, setMonthlySubFilter] = useState<MonthlySubFilter>('both');
  const [query, setQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Add / Edit form state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [schemeId, setSchemeId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [monthlyInstallment, setMonthlyInstallment] = useState('');
  const [totalMonths, setTotalMonths] = useState('11');
  const [startDate, setStartDate] = useState(todayKey);
  const [notes, setNotes] = useState('');
  const [formReminderDate, setFormReminderDate] = useState('');
  const [formReminderNote, setFormReminderNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);

  // Detail modal sub-states
  const [payMonth, setPayMonth] = useState<number>(1);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayKey);
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [confirmDeletePayId, setConfirmDeletePayId] = useState<string | null>(null);

  const [showReminderEditor, setShowReminderEditor] = useState(false);
  const [remDate, setRemDate] = useState('');
  const [remNote, setRemNote] = useState('');
  const [remError, setRemError] = useState<string | null>(null);
  const reminderSectionRef = useRef<HTMLDivElement | null>(null);

  const [showClosePanel, setShowClosePanel] = useState(false);
  const [closeFinalAmount, setCloseFinalAmount] = useState('');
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

  const handleSaveReminder = (item: SchemeItem, nextDate: string, nextNote: string) => {
    const cleanDate = isValidDateKey(nextDate) ? nextDate : '';
    const cleanNote = cleanDate ? nextNote.trim().slice(0, 300) : '';
    if (onSetReminder) {
      onSetReminder(item.id, cleanDate, cleanNote);
    } else {
      onSaveItem({
        ...item,
        reminderDate: cleanDate,
        reminderNote: cleanNote,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const resetDetailPanels = () => {
    setPayAmount('');
    setPayDate(todayKey);
    setPayNote('');
    setPayError(null);
    setConfirmDeletePayId(null);
    setShowReminderEditor(false);
    setRemError(null);
    setShowClosePanel(false);
    setCloseError(null);
    setConfirmReopen(false);
    setConfirmDeleteItem(false);
  };

  const openDetailModal = (
    item: SchemeItem,
    options?: { openClose?: boolean; openReminder?: boolean; defaultMonth?: number }
  ) => {
    resetDetailPanels();
    const stats = getSchemeStats(item);
    const chosenMonth =
      options?.defaultMonth &&
      options.defaultMonth >= 1 &&
      options.defaultMonth <= item.totalMonths
        ? options.defaultMonth
        : stats.firstUnpaidMonth;
    setPayMonth(chosenMonth);
    setCloseFinalAmount(String(stats.totalPaid));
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
      setMode('list');
      openDetailModal(match, { openReminder: false });
      onClearFocusItem?.();
    }
  }, [focusItemId, items]);

  const openAddForm = () => {
    setEditingItemId(null);
    setSchemeId(StorageService.getNextSchemeCode(items));
    setCustomerId('');
    setCustomerName('');
    setMobile('');
    setAddress('');
    setMonthlyInstallment('');
    setTotalMonths('11');
    setStartDate(todayKey);
    setNotes('');
    setFormReminderDate('');
    setFormReminderNote('');
    setFormError(null);
    setShowCustomerSuggestions(false);
    setMode('add');
  };

  const openEditForm = (item: SchemeItem) => {
    setSelectedItemId(null);
    setEditingItemId(item.id);
    setSchemeId(item.schemeId);
    setCustomerId(item.customerId || '');
    setCustomerName(item.customerName);
    setMobile(item.mobile || '');
    setAddress(item.address || '');
    setMonthlyInstallment(item.monthlyInstallment > 0 ? String(item.monthlyInstallment) : '');
    setTotalMonths(String(item.totalMonths));
    setStartDate(item.startDate);
    setNotes(item.notes || '');
    setFormReminderDate(isValidDateKey(item.reminderDate) ? item.reminderDate : '');
    setFormReminderNote(item.reminderNote || '');
    setFormError(null);
    setShowCustomerSuggestions(false);
    setMode('add');
  };

  const customerSuggestions = useMemo(() => {
    if (editingItemId || !showCustomerSuggestions || customers.length === 0) return [];
    const q = (customerName || customerId || mobile).trim().toLowerCase();
    if (!q) return [];
    const qCode = normalizeCode(q);
    return customers
      .filter((c) => {
        if (c.isArchived) return false;
        const name = (c.name || '').toLowerCase();
        const acc = (c.accountNumber || '').toLowerCase();
        const accCode = normalizeCode(acc);
        return (
          name.includes(q) ||
          acc.includes(q) ||
          matchesMobileQuery(c.mobile, q) ||
          (qCode.length > 0 && accCode.includes(qCode))
        );
      })
      .slice(0, 5);
  }, [customers, customerName, customerId, mobile, editingItemId, showCustomerSuggestions]);

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSchemeId = schemeId.trim();
    const cleanName = customerName.trim();
    const cleanCustId = customerId.trim();
    const cleanMobile = mobile.trim();
    const cleanAddress = address.trim();
    const cleanNotes = notes.trim();
    const cleanRemDate = formReminderDate.trim();
    const cleanRemNote = formReminderNote.trim();

    if (!cleanSchemeId) {
      setFormError(isTe ? 'దయచేసి స్కీమ్ ID నమోదు చేయండి.' : 'Please enter a Scheme ID.');
      return;
    }
    if (!cleanName) {
      setFormError(isTe ? 'దయచేసి కస్టమర్ పేరు నమోదు చేయండి.' : 'Please enter customer name.');
      return;
    }

    const parsedMonths = Number(totalMonths);
    if (!Number.isInteger(parsedMonths) || parsedMonths < 1 || parsedMonths > 120) {
      setFormError(
        isTe
          ? 'నెలల సంఖ్య 1 నుండి 120 మధ్య ఉండాలి.'
          : 'Number of months must be a whole number between 1 and 120.'
      );
      return;
    }

    let parsedMonthly = 0;
    if (monthlyInstallment.trim() !== '') {
      const num = Number(monthlyInstallment);
      if (!Number.isFinite(num) || num < 0 || num > 1000000000) {
        setFormError(
          isTe
            ? 'సరైన నెలవారీ వాయిదా మొత్తాన్ని నమోదు చేయండి.'
            : 'Please enter a valid monthly installment amount.'
        );
        return;
      }
      parsedMonthly = Math.round(num * 100) / 100;
    }

    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)) {
      setFormError(isTe ? 'సరైన ప్రారంభ తేదీని ఎంచుకోండి.' : 'Please select a valid start date.');
      return;
    }

    const duplicate = items.find(
      (it) =>
        it.id !== editingItemId &&
        it.schemeId.trim().toLowerCase() === cleanSchemeId.toLowerCase()
    );
    if (duplicate) {
      setFormError(
        isTe
          ? `స్కీమ్ ID "${cleanSchemeId}" ఇప్పటికే ఉంది.`
          : `Scheme ID "${cleanSchemeId}" already exists.`
      );
      return;
    }

    if (cleanRemDate && !isValidDateKey(cleanRemDate)) {
      setFormError(
        isTe ? 'సరైన రిమైండర్ తేదీని ఎంచుకోండి.' : 'Please select a valid reminder date.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const existing = editingItemId ? items.find((it) => it.id === editingItemId) : undefined;
    const nextItem: SchemeItem = {
      id: existing ? existing.id : StorageService.getNextSchemeId(items),
      schemeId: cleanSchemeId.slice(0, 64),
      customerId: cleanCustId.slice(0, 64),
      customerName: cleanName.slice(0, 120),
      mobile: cleanMobile.slice(0, 32),
      address: cleanAddress.slice(0, 300),
      monthlyInstallment: parsedMonthly,
      totalMonths: parsedMonths,
      startDate,
      payments: existing ? existing.payments : [],
      isClosed: existing ? existing.isClosed : false,
      closedDate: existing ? existing.closedDate : '',
      finalAmountPaid: existing ? existing.finalAmountPaid : 0,
      notes: cleanNotes.slice(0, 500),
      reminderDate: cleanRemDate,
      reminderNote: cleanRemDate ? cleanRemNote.slice(0, 300) : '',
      createdAt: existing ? existing.createdAt : nowIso,
      updatedAt: nowIso,
    };

    onSaveItem(nextItem);
    setEditingItemId(null);
    setFormError(null);
    if (!existing && startDate.slice(0, 7) > currentMonth.ym) {
      setStatusFilter('all');
    }
    setMode('list');
    showTempBanner(
      existing
        ? isTe
          ? 'స్కీమ్ వివరాలు అప్‌డేట్ అయ్యాయి.'
          : 'Scheme updated.'
        : isTe
        ? 'కొత్త స్కీమ్ జోడించబడింది.'
        : 'New scheme added.'
    );
  };

  const selectedItem = useMemo(
    () => (selectedItemId ? items.find((it) => it.id === selectedItemId) || null : null),
    [items, selectedItemId]
  );

  const selectedStats = useMemo(
    () => (selectedItem ? getSchemeStats(selectedItem) : null),
    [selectedItem]
  );

  const sortedSelectedPayments = useMemo(() => {
    if (!selectedItem) return [];
    return [...selectedItem.payments].sort((a, b) => {
      if (a.paidDate !== b.paidDate) return b.paidDate.localeCompare(a.paidDate);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [selectedItem]);

  const handleAddPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || selectedItem.isClosed) return;
    if (selectedItem.payments.length >= 240) {
      setPayError(
        isTe ? 'గరిష్టంగా 240 చెల్లింపులు మాత్రమే చేర్చగలరు.' : 'Maximum 240 payment entries reached.'
      );
      return;
    }
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 1000000000) {
      setPayError(
        isTe ? 'సరైన చెల్లింపు మొత్తాన్ని నమోదు చేయండి.' : 'Enter a valid payment amount greater than 0.'
      );
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(payDate)) {
      setPayError(isTe ? 'సరైన తేదీని ఎంచుకోండి.' : 'Select a valid payment date.');
      return;
    }

    const chosenMonth = Math.min(selectedItem.totalMonths, Math.max(1, Math.round(payMonth)));
    const payment: SchemePayment = {
      id: `spay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      monthNumber: chosenMonth,
      amount: Math.round(amt * 100) / 100,
      paidDate: payDate,
      note: payNote.trim().slice(0, 200),
      createdAt: new Date().toISOString(),
    };

    onAddPayment(selectedItem.id, payment);

    // Advance default month selector to the next unpaid month
    const nextPayments = [...selectedItem.payments, payment];
    const nextStats = getSchemeStats({ ...selectedItem, payments: nextPayments });
    setPayMonth(nextStats.firstUnpaidMonth);
    setPayAmount('');
    setPayNote('');
    setPayError(null);
    setCloseFinalAmount(String(nextStats.totalPaid));
    showTempBanner(
      isTe
        ? `నెల ${chosenMonth} కు ${formatInr(payment.amount)} జమ అయింది.`
        : `Recorded ${formatInr(payment.amount)} for Month ${chosenMonth}.`
    );
  };

  const handleConfirmClose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || selectedItem.isClosed) return;
    const amt = Number(closeFinalAmount);
    if (!Number.isFinite(amt) || amt < 0 || amt > 1000000000) {
      setCloseError(
        isTe ? 'సరైన తుది మొత్తాన్ని నమోదు చేయండి.' : 'Enter a valid final settlement amount.'
      );
      return;
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(closeDate)) {
      setCloseError(isTe ? 'సరైన క్లోజ్ తేదీని ఎంచుకోండి.' : 'Select a valid close date.');
      return;
    }
    onCloseItem(selectedItem.id, Math.round(amt * 100) / 100, closeDate);
    setShowClosePanel(false);
    setCloseError(null);
    showTempBanner(isTe ? 'స్కీమ్ క్లోజ్ చేయబడింది.' : 'Scheme closed successfully.');
  };

  const currentMonth = useMemo(() => getCurrentMonthInfo(todayKey), [todayKey]);

  const summary = useMemo(() => {
    let activeCount = 0;
    let closedCount = 0;
    let totalCollected = 0;
    let reminderCount = 0;
    let dueReminderCount = 0;
    for (const it of items) {
      if (it.isClosed) {
        closedCount += 1;
      } else {
        activeCount += 1;
        if (isValidDateKey(it.reminderDate)) {
          reminderCount += 1;
          if (it.reminderDate <= todayKey) {
            dueReminderCount += 1;
          }
        }
      }
      for (const p of it.payments) {
        totalCollected += Number(p.amount) || 0;
      }
    }
    return {
      activeCount,
      closedCount,
      reminderCount,
      dueReminderCount,
      totalCollected: Math.round(totalCollected * 100) / 100,
    };
  }, [items, todayKey]);

  const reminderGroups = useMemo(() => {
    const trimmed = query.trim();
    const due: SchemeItem[] = [];
    const upcoming: SchemeItem[] = [];
    for (const it of items) {
      if (it.isClosed || !isValidDateKey(it.reminderDate)) continue;
      if (!matchesSchemeQuery(it, trimmed)) continue;
      if (it.reminderDate <= todayKey) {
        due.push(it);
      } else {
        upcoming.push(it);
      }
    }
    const sortByDate = (a: SchemeItem, b: SchemeItem) => {
      const da = a.reminderDate || '';
      const db = b.reminderDate || '';
      if (da !== db) return da.localeCompare(db);
      return a.customerName.localeCompare(b.customerName);
    };
    due.sort(sortByDate);
    upcoming.sort(sortByDate);
    return { due, upcoming, total: due.length + upcoming.length };
  }, [items, query, todayKey]);

  const monthlyData = useMemo(() => {
    const unpaid: {
      item: SchemeItem;
      stats: ReturnType<typeof getSchemeStats>;
      monthly: ReturnType<typeof getSchemeMonthlyStatus>;
    }[] = [];
    const paid: {
      item: SchemeItem;
      stats: ReturnType<typeof getSchemeStats>;
      monthly: ReturnType<typeof getSchemeMonthlyStatus>;
    }[] = [];
    let collected = 0;
    let readyToCloseCount = 0;
    let futureStartCount = 0;

    for (const item of items) {
      if (item.isClosed) continue;
      const stats = getSchemeStats(item);
      const monthly = getSchemeMonthlyStatus(
        item,
        currentMonth.year,
        currentMonth.month,
        currentMonth.ym
      );
      if (monthly.isPaidThisMonth) {
        paid.push({ item, stats, monthly });
        collected += monthly.paidAmount;
      } else if (stats.allMonthsPaid) {
        readyToCloseCount += 1;
      } else if (monthly.startsInFuture) {
        futureStartCount += 1;
      } else {
        unpaid.push({ item, stats, monthly });
      }
    }

    const trimmed = query.trim();
    const sortUnpaid = (
      a: (typeof unpaid)[number],
      b: (typeof unpaid)[number]
    ) => {
      if (trimmed) {
        const diff =
          getSchemeRelevanceRank(a.item, trimmed) -
          getSchemeRelevanceRank(b.item, trimmed);
        if (diff !== 0) return diff;
      }
      return a.item.customerName.localeCompare(b.item.customerName);
    };
    const sortPaid = (a: (typeof paid)[number], b: (typeof paid)[number]) => {
      if (trimmed) {
        const diff =
          getSchemeRelevanceRank(a.item, trimmed) -
          getSchemeRelevanceRank(b.item, trimmed);
        if (diff !== 0) return diff;
      }
      if (a.monthly.lastPaidDate !== b.monthly.lastPaidDate) {
        return b.monthly.lastPaidDate.localeCompare(a.monthly.lastPaidDate);
      }
      return a.item.customerName.localeCompare(b.item.customerName);
    };

    const filteredUnpaid = unpaid
      .filter((r) => matchesSchemeQuery(r.item, trimmed))
      .sort(sortUnpaid);
    const filteredPaid = paid
      .filter((r) => matchesSchemeQuery(r.item, trimmed))
      .sort(sortPaid);

    let filteredPaidTotal = 0;
    for (const r of filteredPaid) filteredPaidTotal += r.monthly.paidAmount;

    const totalCount = unpaid.length + paid.length;
    const paidPct =
      totalCount > 0 ? Math.min(100, Math.round((paid.length / totalCount) * 100)) : 0;

    return {
      totalCount,
      unpaidCount: unpaid.length,
      paidCount: paid.length,
      paidPct,
      collected: Math.round(collected * 100) / 100,
      readyToCloseCount,
      futureStartCount,
      filteredUnpaid,
      filteredPaid,
      filteredPaidTotal: Math.round(filteredPaidTotal * 100) / 100,
    };
  }, [items, currentMonth, query]);

  const allQueryMatchCount = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return items.length;
    return items.filter((it) => matchesSchemeQuery(it, trimmed)).length;
  }, [items, query]);

  const filteredItems = useMemo(() => {
    const trimmed = query.trim();
    const list = items.filter((it) => {
      if (statusFilter === 'active' && it.isClosed) return false;
      if (statusFilter === 'closed' && !it.isClosed) return false;
      return matchesSchemeQuery(it, trimmed);
    });
    return list.sort((a, b) => {
      if (trimmed) {
        const diff = getSchemeRelevanceRank(a, trimmed) - getSchemeRelevanceRank(b, trimmed);
        if (diff !== 0) return diff;
      }
      if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [items, statusFilter, query]);

  const visibleResultCount =
    statusFilter === 'monthly'
      ? (monthlySubFilter === 'paid' ? 0 : monthlyData.filteredUnpaid.length) +
        (monthlySubFilter === 'unpaid' ? 0 : monthlyData.filteredPaid.length)
      : statusFilter === 'reminders'
      ? reminderGroups.total
      : filteredItems.length;

  return (
    <div className="space-y-3" data-no-tab-swipe="true">
      {/* Header & 2-Provision Switcher */}
      <div className="bg-amber-50/95 dark:bg-slate-900 border border-amber-200/90 dark:border-slate-800 rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-2xs">
              <PiggyBank className="w-4 h-4 stroke-[2.5]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-950 dark:text-white leading-tight truncate">
                {isTe ? 'స్కీమ్ లిస్ట్' : 'Scheme List'}
              </h2>
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 truncate">
                {isTe
                  ? 'నెలవారీ ఫ్లెక్సిబుల్ చెల్లింపులు & తుది మొత్తం'
                  : 'Flexible monthly payments, total paid & closure'}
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
              setMode('list');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all min-h-[42px] border ${
              mode === 'list'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-xs'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Search className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            <span className="truncate">{isTe ? 'స్కీమ్ చూడండి' : 'Get Scheme'}</span>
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
                  ? 'స్కీమ్ ఎడిట్'
                  : 'Edit Scheme'
                : isTe
                ? 'స్కీమ్ యాడ్ చేయి'
                : 'Add Scheme'}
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

      {/* MODE: ADD / EDIT SCHEME */}
      {mode === 'add' ? (
        <form
          onSubmit={handleSubmitForm}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-black text-slate-950 dark:text-white">
              {editingItemId
                ? isTe
                  ? 'స్కీమ్ వివరాలు మార్చండి'
                  : 'Edit Scheme'
                : isTe
                ? 'కొత్త స్కీమ్ చేర్చండి'
                : 'Add New Scheme'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditingItemId(null);
                setFormError(null);
                setMode('list');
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
                {isTe ? 'స్కీమ్ ID *' : 'Scheme ID *'}
              </span>
              <input
                type="text"
                value={schemeId}
                onChange={(e) => setSchemeId(e.target.value)}
                maxLength={64}
                placeholder={isTe ? 'ఉదా: S-1 లేదా 101' : 'e.g., S-1 or 101'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'కస్టమర్ ID (ఐచ్ఛికం)' : 'Customer ID (Optional)'}
              </span>
              <input
                type="text"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setShowCustomerSuggestions(true);
                }}
                maxLength={64}
                placeholder={isTe ? 'ఉదా: 559' : 'e.g., 559'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {isTe ? 'కస్టమర్ పేరు *' : 'Customer Name *'}
                </span>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setShowCustomerSuggestions(true);
                  }}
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
                  onChange={(e) => {
                    setMobile(e.target.value);
                    setShowCustomerSuggestions(true);
                  }}
                  maxLength={32}
                  placeholder={isTe ? 'ఉదా: 9876543210' : 'e.g., 9876543210'}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
                />
              </label>
            </div>

            {customerSuggestions.length > 0 && (
              <div className="bg-amber-50/90 dark:bg-slate-800 border border-amber-200 dark:border-slate-700 rounded-xl p-1.5 space-y-1">
                <p className="px-2 pt-0.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-800 dark:text-amber-300 flex items-center gap-1">
                  <UserCheck className="w-3 h-3" />
                  <span>
                    {isTe ? 'ఉన్న కస్టమర్‌ను ఎంచుకోండి' : 'Quick-fill from existing customers'}
                  </span>
                </p>
                {customerSuggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCustomerName(c.name);
                      setCustomerId(c.accountNumber || '');
                      setMobile(c.mobile || '');
                      setAddress(c.address || '');
                      setShowCustomerSuggestions(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-amber-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate uppercase">{c.name}</span>
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                      {[c.accountNumber ? `ID-${c.accountNumber}` : '', c.mobile || '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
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
                {isTe ? 'నెలవారీ వాయిదా (₹) — ఫ్లెక్సిబుల్' : 'Monthly Installment (₹) — Flexible'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={monthlyInstallment}
                onChange={(e) => setMonthlyInstallment(e.target.value)}
                placeholder={isTe ? 'ఉదా: 2000 (స్థిరం కాదు)' : 'e.g., 2000 (not fixed)'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
              <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {isTe
                  ? 'సూచన మాత్రమే — ప్రతి నెల ఎంతైనా చెల్లించవచ్చు.'
                  : 'Reference only — customer can pay any amount every month.'}
              </span>
            </label>

            <div className="space-y-1">
              <label className="block space-y-1">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {isTe ? 'నెలల సంఖ్య *' : 'No. of Months *'}
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="120"
                  step="1"
                  value={totalMonths}
                  onChange={(e) => setTotalMonths(e.target.value)}
                  placeholder="11"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
                />
              </label>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {MONTH_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTotalMonths(String(m))}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold font-mono border transition-colors ${
                      totalMonths === String(m)
                        ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 border-slate-900 dark:border-amber-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'ప్రారంభ తేదీ *' : 'Start Date *'}
              </span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                {isTe ? 'గమనిక (ఐచ్ఛికం)' : 'Notes (Optional)'}
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                placeholder={isTe ? 'ఉదా: గోల్డ్ సేవింగ్ స్కీమ్' : 'e.g., Gold savings plan'}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500"
              />
            </label>
          </div>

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
                  isTe ? 'ఉదా: ఈ నెల డబ్బు ఇస్తా అన్నారు' : 'e.g., Promised to pay installment'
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
                setMode('list');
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
                  : 'Save Changes'
                : isTe
                ? 'స్కీమ్ సేవ్ చేయి'
                : 'Save Scheme'}
            </button>
          </div>
        </form>
      ) : (
        /* MODE: SEARCH / LIST SCHEMES */
        <div className="space-y-2.5">
          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 truncate">
                {isTe ? 'యాక్టివ్' : 'Active'}
              </p>
              <p className="text-base sm:text-lg font-black font-mono text-slate-950 dark:text-white tabular-nums">
                {summary.activeCount}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 truncate">
                {isTe ? 'మొత్తం జమ' : 'Total Paid'}
              </p>
              <p className="text-sm sm:text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                {formatInr(summary.totalCollected)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5">
              <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 truncate">
                {isTe ? 'క్లోజ్ అయినవి' : 'Closed'}
              </p>
              <p className="text-base sm:text-lg font-black font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                {summary.closedCount}
              </p>
            </div>
          </div>

          {/* Search Box (Scheme ID, Customer ID, Name, Address) */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 min-h-[48px] bg-white dark:bg-slate-900 border-2 border-slate-200/90 dark:border-slate-700/90 rounded-2xl shadow-2xs focus-within:border-amber-500 dark:focus-within:border-amber-400 transition-all">
            <span className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-slate-800 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Search className="w-4 h-4 stroke-[2.5]" />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isTe
                  ? 'స్కీమ్ ID, ID, పేరు, మొబైల్, చిరునామాతో వెతకండి...'
                  : 'Search by Scheme ID, ID, Name, Mobile, Address...'
              }
              aria-label={isTe ? 'స్కీమ్ వెతకండి' : 'Search schemes'}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 min-w-0 bg-transparent py-1 text-sm font-semibold text-slate-900 dark:text-white placeholder:font-medium placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
            />
            {query.trim() && (
              <div className="flex items-center gap-1 shrink-0">
                <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 tabular-nums">
                  {visibleResultCount}
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Status Filter Tabs (This Month before All) */}
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                {
                  id: 'monthly',
                  label: isTe ? 'ఈ నెల' : 'This Month',
                  shortLabel: isTe ? 'ఈ నెల' : 'Month',
                  count: monthlyData.totalCount,
                },
                {
                  id: 'all',
                  label: isTe ? 'అన్నీ' : 'All',
                  shortLabel: isTe ? 'అన్నీ' : 'All',
                  count: items.length,
                },
                {
                  id: 'active',
                  label: isTe ? 'యాక్టివ్' : 'Active',
                  shortLabel: isTe ? 'యాక్టివ్' : 'Active',
                  count: summary.activeCount,
                },
                {
                  id: 'reminders',
                  label: isTe ? 'రిమైండర్' : 'Reminders',
                  shortLabel: isTe ? 'రిమైండర్' : 'Remind',
                  count: summary.reminderCount,
                  alert: summary.dueReminderCount > 0,
                },
                {
                  id: 'closed',
                  label: isTe ? 'క్లోజ్' : 'Closed',
                  shortLabel: isTe ? 'క్లోజ్' : 'Closed',
                  count: summary.closedCount,
                },
              ] as {
                id: SchemeStatusFilter;
                label: string;
                shortLabel: string;
                count: number;
                alert?: boolean;
              }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`py-1.5 px-1 sm:px-2 rounded-xl text-[10px] sm:text-[11px] font-extrabold transition-all min-h-[40px] flex flex-col sm:flex-row items-center justify-center gap-0 sm:gap-1 leading-tight min-w-0 ${
                  statusFilter === tab.id
                    ? tab.id === 'reminders'
                      ? 'bg-[#1A73E8] text-white shadow-2xs'
                      : 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-2xs'
                    : tab.alert
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
                }`}
              >
                <span className="truncate max-w-full flex items-center gap-0.5">
                  {tab.id === 'reminders' && (
                    <BellRing className="w-3 h-3 shrink-0 hidden sm:inline" />
                  )}
                  <span className="sm:hidden truncate">{tab.shortLabel}</span>
                  <span className="hidden sm:inline truncate">{tab.label}</span>
                </span>
                <span className="font-mono text-[10px] tabular-nums opacity-85">
                  ({tab.count})
                </span>
              </button>
            ))}
          </div>

          {/* MONTHLY PAID / UNPAID LIST (Present Month) */}
          {statusFilter === 'monthly' ? (
            <div className="space-y-2.5">
              {/* Present Month Summary & Sub-Filter */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 flex items-center justify-center shrink-0">
                      <Calendar className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-950 dark:text-white truncate">
                        {isTe ? currentMonth.labelTe : currentMonth.labelEn}
                      </p>
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                        {isTe
                          ? `${monthlyData.paidCount}/${monthlyData.totalCount} చెల్లించారు · ${monthlyData.unpaidCount} బాకీ`
                          : `${monthlyData.paidCount}/${monthlyData.totalCount} paid · ${monthlyData.unpaidCount} unpaid`}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      {isTe ? 'ఈ నెల వసూలు' : 'Collected'}
                    </p>
                    <p className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums leading-tight">
                      {formatInr(monthlyData.collected)}
                    </p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-emerald-600 transition-all ${getProgressWidthClass(
                      monthlyData.paidPct
                    )}`}
                  />
                </div>

                {/* Sub-filter: All / Unpaid / Paid */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMonthlySubFilter('both')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold transition-colors border ${
                      monthlySubFilter === 'both'
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isTe
                      ? `అన్నీ (${monthlyData.totalCount})`
                      : `All (${monthlyData.totalCount})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthlySubFilter('unpaid')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold transition-colors border ${
                      monthlySubFilter === 'unpaid'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900'
                    }`}
                  >
                    {isTe
                      ? `బాకీ (${monthlyData.unpaidCount})`
                      : `Unpaid (${monthlyData.unpaidCount})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthlySubFilter('paid')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold transition-colors border ${
                      monthlySubFilter === 'paid'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                    }`}
                  >
                    {isTe
                      ? `చెల్లించినవి (${monthlyData.paidCount})`
                      : `Paid (${monthlyData.paidCount})`}
                  </button>
                </div>
              </div>

              {items.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-2.5">
                  <PiggyBank className="w-8 h-8 text-amber-500 mx-auto" />
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {isTe ? 'స్కీమ్ లిస్ట్ ఖాళీగా ఉంది' : 'Your Scheme list is empty'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isTe
                      ? 'కొత్త స్కీమ్ చేర్చడానికి "స్కీమ్ యాడ్ చేయి" నొక్కండి.'
                      : 'Tap "Add Scheme" to enroll your first customer.'}
                  </p>
                  <button
                    type="button"
                    onClick={openAddForm}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black mt-1"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{isTe ? 'స్కీమ్ యాడ్ చేయి' : 'Add Scheme'}</span>
                  </button>
                </div>
              ) : monthlyData.totalCount === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-2">
                  <Calendar className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {isTe
                      ? `${currentMonth.labelTe} కు యాక్టివ్ స్కీమ్‌లు లేవు`
                      : `No active schemes due for ${currentMonth.labelEn}`}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {monthlyData.readyToCloseCount > 0
                      ? isTe
                        ? `${monthlyData.readyToCloseCount} పూర్తయిన స్కీమ్‌లు క్లోజ్ చేయడానికి సిద్ధంగా ఉన్నాయి.`
                        : `${monthlyData.readyToCloseCount} completed scheme(s) are ready to close.`
                      : isTe
                      ? 'అన్ని స్కీమ్‌లను చూడటానికి "అన్నీ" ట్యాబ్‌ను తెరవండి.'
                      : 'Switch to the All tab to view closed or upcoming schemes.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 text-xs font-extrabold mt-1"
                  >
                    {isTe ? `అన్నీ చూడండి (${items.length})` : `View All (${items.length})`}
                  </button>
                </div>
              ) : query.trim() && visibleResultCount === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-2">
                  <Search className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {isTe
                      ? `${currentMonth.labelTe} లో సరిపోలే స్కీమ్‌లు లేవు`
                      : `No matching schemes in ${currentMonth.labelEn}`}
                  </p>
                  {allQueryMatchCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black mt-1"
                    >
                      {isTe
                        ? `అన్నీలో ${allQueryMatchCount} ఫలితాలు చూడండి`
                        : `Show ${allQueryMatchCount} in All`}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* UNPAID SECTION */}
                  {monthlySubFilter !== 'paid' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 stroke-[2.5]" />
                          <h3 className="text-xs font-black uppercase tracking-wide text-rose-700 dark:text-rose-300">
                            {isTe ? 'చెల్లించాల్సినవి (బాకీ)' : 'Unpaid This Month'}
                          </h3>
                        </div>
                        <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 tabular-nums">
                          {monthlyData.filteredUnpaid.length}
                        </span>
                      </div>

                      {monthlyData.filteredUnpaid.length === 0 ? (
                        <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl px-3 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {query.trim()
                              ? isTe
                                ? 'ఈ శోధనలో బాకీ స్కీమ్‌లు లేవు.'
                                : 'No matching unpaid schemes.'
                              : isTe
                              ? `${currentMonth.labelTe} కు అందరూ చెల్లించారు!`
                              : `Everyone has paid for ${currentMonth.labelEn}!`}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {monthlyData.filteredUnpaid.map(({ item, stats, monthly }) => (
                            <div
                              key={item.id}
                              onClick={() =>
                                openDetailModal(item, {
                                  defaultMonth: monthly.currentMonthSlot ?? undefined,
                                })
                              }
                              className="rounded-2xl border border-rose-200/90 dark:border-rose-900/70 bg-white dark:bg-slate-900 px-3.5 py-2.5 cursor-pointer hover:border-rose-300 dark:hover:border-rose-700 hover:shadow-2xs transition-all space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] font-black text-slate-950 dark:text-amber-300 tabular-nums">
                                      <Hash className="w-2.5 h-2.5" />
                                      <HighlightText
                                        text={item.schemeId}
                                        query={query}
                                        isNumericCode
                                      />
                                    </span>
                                    {item.customerId && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-extrabold text-slate-700 dark:text-slate-300 tabular-nums">
                                        ID-
                                        <HighlightText
                                          text={item.customerId}
                                          query={query}
                                          isNumericCode
                                        />
                                      </span>
                                    )}
                                    {monthly.currentMonthSlot && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 font-mono text-[10px] font-black">
                                        M{monthly.currentMonthSlot}
                                      </span>
                                    )}
                                    <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-black uppercase">
                                      {isTe ? 'బాకీ' : 'Unpaid'}
                                    </span>
                                  </div>

                                  <h4 className="text-sm font-black text-slate-950 dark:text-white truncate uppercase">
                                    <HighlightText text={item.customerName} query={query} />
                                  </h4>

                                  {(item.mobile || item.address) && (
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
                                      {item.mobile && (
                                        <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                                          <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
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
                                </div>

                                <div className="flex flex-col items-end gap-1.5 shrink-0">
                                  <div className="text-right">
                                    <p className="text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                      {stats.paidMonthsCount}/{item.totalMonths}{' '}
                                      {isTe ? 'నెలలు' : 'mo'}
                                    </p>
                                    <p className="text-[11px] font-black font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                                      {item.monthlyInstallment > 0
                                        ? `~${formatInr(item.monthlyInstallment)}`
                                        : isTe
                                        ? 'ఫ్లెక్సిబుల్'
                                        : 'Flexible'}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {cleanPhoneForDial(item.mobile) && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          dialPhoneNumber(item.mobile);
                                        }}
                                        className="p-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white min-h-[32px] min-w-[32px] flex items-center justify-center transition-colors"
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
                                      className={`p-1.5 rounded-xl min-h-[32px] min-w-[32px] flex items-center justify-center border transition-colors ${
                                        isValidDateKey(item.reminderDate)
                                          ? getPaymentReminderStatus(item.reminderDate, todayKey) ===
                                            'overdue'
                                            ? 'bg-rose-600 text-white border-rose-600'
                                            : 'bg-[#1A73E8] text-white border-[#1A73E8]'
                                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:text-[#1A73E8]'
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
                                        openDetailModal(item, {
                                          defaultMonth: monthly.currentMonthSlot ?? undefined,
                                        });
                                      }}
                                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black min-h-[32px] transition-colors"
                                    >
                                      + {isTe ? 'చెల్లింపు' : 'Pay'}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {isValidDateKey(item.reminderDate) && (() => {
                                const rStatus = getPaymentReminderStatus(
                                  item.reminderDate,
                                  todayKey
                                );
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openDetailModal(item, { openReminder: true });
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1.5 ${
                                      rStatus === 'overdue'
                                        ? 'bg-rose-100/90 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                                        : rStatus === 'today'
                                        ? 'bg-blue-100/90 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                                        : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">
                                      {isTe ? 'రిమైండర్:' : 'Promised:'}{' '}
                                      {formatReminderDateBadge(
                                        item.reminderDate,
                                        todayKey,
                                        language
                                      )}
                                      {item.reminderNote ? ` · ${item.reminderNote}` : ''}
                                    </span>
                                  </button>
                                );
                              })()}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* PAID SECTION */}
                  {monthlySubFilter !== 'unpaid' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 stroke-[2.5]" />
                          <h3 className="text-xs font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                            {isTe ? 'చెల్లించినవి' : 'Paid This Month'}
                          </h3>
                          <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {monthlyData.filteredPaid.length}
                          </span>
                        </div>
                        {monthlyData.filteredPaid.length > 0 && (
                          <span className="font-mono text-xs font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatInr(monthlyData.filteredPaidTotal)}
                          </span>
                        )}
                      </div>

                      {monthlyData.filteredPaid.length === 0 ? (
                        <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {query.trim()
                            ? isTe
                              ? 'ఈ శోధనలో చెల్లించిన స్కీమ్‌లు లేవు.'
                              : 'No matching paid schemes.'
                            : isTe
                            ? `${currentMonth.labelTe} లో ఇంకా చెల్లింపులు నమోదు కాలేదు.`
                            : `No payments recorded yet for ${currentMonth.labelEn}.`}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {monthlyData.filteredPaid.map(({ item, stats, monthly }) => (
                            <div
                              key={item.id}
                              onClick={() => openDetailModal(item)}
                              className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/55 dark:bg-slate-900 px-3.5 py-2.5 cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-2xs transition-all"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-emerald-200 dark:border-slate-700 font-mono text-[11px] font-black text-slate-950 dark:text-amber-300 tabular-nums">
                                      <Hash className="w-2.5 h-2.5" />
                                      <HighlightText
                                        text={item.schemeId}
                                        query={query}
                                        isNumericCode
                                      />
                                    </span>
                                    {item.customerId && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-extrabold text-slate-700 dark:text-slate-300 tabular-nums">
                                        ID-
                                        <HighlightText
                                          text={item.customerId}
                                          query={query}
                                          isNumericCode
                                        />
                                      </span>
                                    )}
                                    {monthly.paidSlots.length > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 font-mono text-[10px] font-black">
                                        {monthly.paidSlots.map((m) => `M${m}`).join(', ')}
                                      </span>
                                    )}
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black uppercase">
                                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                                      {isTe ? 'చెల్లించారు' : 'Paid'}
                                    </span>
                                  </div>

                                  <h4 className="text-sm font-black text-slate-950 dark:text-white truncate uppercase">
                                    <HighlightText text={item.customerName} query={query} />
                                  </h4>

                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
                                    {item.mobile && (
                                      <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                                        <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                                        <HighlightText text={item.mobile} query={query} isPhone />
                                      </span>
                                    )}
                                    {(monthly.lastPaidDate || item.address) && (
                                      <span className="truncate min-w-0">
                                        {monthly.lastPaidDate
                                          ? formatDateKey(monthly.lastPaidDate)
                                          : ''}
                                        {monthly.lastPaidDate && item.address ? ' · ' : ''}
                                        {item.address ? (
                                          <HighlightText text={item.address} query={query} />
                                        ) : null}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-col items-end gap-1 shrink-0">
                                  <div className="text-right">
                                    <p className="text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                                      {isTe ? 'ఈ నెల' : currentMonth.shortEn}
                                    </p>
                                    <p className="text-sm sm:text-base font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums leading-tight">
                                      {formatInr(monthly.paidAmount)}
                                    </p>
                                    <p className="text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                      {stats.paidMonthsCount}/{item.totalMonths}{' '}
                                      {isTe ? 'నెలలు' : 'mo'} · {formatInr(stats.totalPaid)}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {cleanPhoneForDial(item.mobile) && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          dialPhoneNumber(item.mobile);
                                        }}
                                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white min-h-[28px] min-w-[28px] flex items-center justify-center transition-colors"
                                        title={isTe ? 'కాల్ చేయి' : 'Call'}
                                        aria-label={isTe ? 'కాల్ చేయి' : 'Call'}
                                      >
                                        <PhoneCall className="w-3 h-3" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openDetailModal(item, { openReminder: true });
                                      }}
                                      className={`p-1.5 rounded-lg min-h-[28px] min-w-[28px] flex items-center justify-center border transition-colors ${
                                        isValidDateKey(item.reminderDate)
                                          ? getPaymentReminderStatus(item.reminderDate, todayKey) ===
                                            'overdue'
                                            ? 'bg-rose-600 text-white border-rose-600'
                                            : 'bg-[#1A73E8] text-white border-[#1A73E8]'
                                          : 'bg-white/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-emerald-200 dark:border-slate-700 hover:text-[#1A73E8]'
                                      }`}
                                      title={isTe ? 'రిమైండర్ సెట్ చేయి' : 'Set reminder'}
                                      aria-label={isTe ? 'రిమైండర్ సెట్ చేయి' : 'Set reminder'}
                                    >
                                      {isValidDateKey(item.reminderDate) ? (
                                        <BellRing className="w-3 h-3" />
                                      ) : (
                                        <Bell className="w-3 h-3" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {isValidDateKey(item.reminderDate) && (() => {
                                const rStatus = getPaymentReminderStatus(
                                  item.reminderDate,
                                  todayKey
                                );
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openDetailModal(item, { openReminder: true });
                                    }}
                                    className={`w-full mt-1.5 text-left px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1.5 ${
                                      rStatus === 'overdue'
                                        ? 'bg-rose-100/90 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                                        : rStatus === 'today'
                                        ? 'bg-blue-100/90 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                                        : 'bg-white/90 dark:bg-slate-800/80 border-emerald-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">
                                      {isTe ? 'రిమైండర్:' : 'Promised:'}{' '}
                                      {formatReminderDateBadge(
                                        item.reminderDate,
                                        todayKey,
                                        language
                                      )}
                                      {item.reminderNote ? ` · ${item.reminderNote}` : ''}
                                    </span>
                                  </button>
                                );
                              })()}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Footer hint for completed/upcoming schemes or extra search matches */}
                  {!query.trim() &&
                    (monthlyData.readyToCloseCount > 0 || monthlyData.futureStartCount > 0) && (
                      <button
                        type="button"
                        onClick={() => setStatusFilter('active')}
                        className="w-full py-2 px-3 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 text-center transition-colors"
                      >
                        {monthlyData.readyToCloseCount > 0 && monthlyData.futureStartCount > 0
                          ? isTe
                            ? `+ ${monthlyData.readyToCloseCount} పూర్తయినవి, ${monthlyData.futureStartCount} రాబోయేవి — యాక్టివ్‌లో చూడండి`
                            : `+ ${monthlyData.readyToCloseCount} ready to close, ${monthlyData.futureStartCount} upcoming — view in Active`
                          : monthlyData.readyToCloseCount > 0
                          ? isTe
                            ? `+ ${monthlyData.readyToCloseCount} పూర్తయిన స్కీమ్‌లు క్లోజ్ చేయడానికి సిద్ధం — చూడండి`
                            : `+ ${monthlyData.readyToCloseCount} completed scheme(s) ready to close — view`
                          : isTe
                          ? `+ ${monthlyData.futureStartCount} రాబోయే నెల స్కీమ్‌లు — యాక్టివ్‌లో చూడండి`
                          : `+ ${monthlyData.futureStartCount} upcoming scheme(s) — view in Active`}
                      </button>
                    )}

                  {query.trim() && allQueryMatchCount > visibleResultCount && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      className="w-full py-2 px-3 rounded-xl bg-amber-100/80 hover:bg-amber-200/80 dark:bg-slate-800 text-slate-900 dark:text-amber-300 text-xs font-extrabold text-center transition-colors"
                    >
                      {isTe
                        ? `అన్నీలో మొత్తం ${allQueryMatchCount} ఫలితాలు చూడండి`
                        : `Show all ${allQueryMatchCount} matches in All`}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : statusFilter === 'reminders' ? (
            reminderGroups.total === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-2">
                <Bell className="w-8 h-8 text-[#1A73E8] mx-auto" />
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {query.trim()
                    ? isTe
                      ? 'ఈ శోధనకు రిమైండర్లు లేవు'
                      : 'No matching reminders found'
                    : isTe
                    ? 'స్కీమ్ చెల్లింపు రిమైండర్లు లేవు'
                    : 'No Scheme payment reminders yet'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isTe
                    ? 'ఏదైనా యాక్టివ్ స్కీమ్‌పై బెల్ ఐకాన్ నొక్కి కస్టమర్ చెప్పిన చెల్లింపు తేదీని సెట్ చేయండి.'
                    : 'Tap the bell icon on any active scheme to set the date a customer promised to pay.'}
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
                        const stats = getSchemeStats(item);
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
                                    <HighlightText text={item.schemeId} query={query} isNumericCode />
                                  </span>
                                  {item.customerId && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-extrabold text-slate-700 dark:text-slate-300 tabular-nums">
                                      ID-
                                      <HighlightText
                                        text={item.customerId}
                                        query={query}
                                        isNumericCode
                                      />
                                    </span>
                                  )}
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
                                  <HighlightText text={item.customerName} query={query} />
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
                                  {formatInr(stats.totalPaid)}
                                </p>
                                <p className="text-[10px] font-bold font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  {stats.paidMonthsCount}/{item.totalMonths}{' '}
                                  {isTe ? 'నెలలు' : 'mo'}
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
          ) : /* Scheme Cards List (All / Active / Closed) */
          filteredItems.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-2.5">
              <PiggyBank className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                {query.trim()
                  ? isTe
                    ? 'ఈ శోధనకు స్కీమ్‌లు లేవు'
                    : 'No matching schemes found'
                  : statusFilter === 'closed'
                  ? isTe
                    ? 'క్లోజ్ చేసిన స్కీమ్‌లు ఇంకా లేవు'
                    : 'No closed schemes yet'
                  : isTe
                  ? 'స్కీమ్ లిస్ట్ ఖాళీగా ఉంది'
                  : 'Your Scheme list is empty'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isTe
                  ? 'కొత్త స్కీమ్ చేర్చడానికి "స్కీమ్ యాడ్ చేయి" నొక్కండి.'
                  : 'Tap "Add Scheme" to enroll your first customer.'}
              </p>
              {!query.trim() && statusFilter !== 'closed' && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black mt-1"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{isTe ? 'స్కీమ్ యాడ్ చేయి' : 'Add Scheme'}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredItems.map((item) => {
                const stats = getSchemeStats(item);
                const monthly = !item.isClosed
                  ? getSchemeMonthlyStatus(
                      item,
                      currentMonth.year,
                      currentMonth.month,
                      currentMonth.ym
                    )
                  : null;
                const displayFinal = item.isClosed ? item.finalAmountPaid : stats.totalPaid;

                return (
                  <div
                    key={item.id}
                    onClick={() => openDetailModal(item)}
                    className={`rounded-2xl border px-3.5 py-3 cursor-pointer transition-all hover:shadow-xs space-y-2 ${
                      item.isClosed
                        ? 'bg-slate-100/90 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 opacity-90'
                        : 'bg-[#FFF9D6] dark:bg-slate-900 border-amber-300 dark:border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-black/15 dark:border-slate-700 font-mono text-xs font-black text-slate-950 dark:text-amber-300 tabular-nums">
                            <Hash className="w-3 h-3" />
                            <HighlightText text={item.schemeId} query={query} isNumericCode />
                          </span>

                          {item.customerId && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-800 border border-black/10 dark:border-slate-700 font-mono text-[11px] font-extrabold text-slate-800 dark:text-slate-200 tabular-nums">
                              ID-
                              <HighlightText text={item.customerId} query={query} isNumericCode />
                            </span>
                          )}

                          {item.isClosed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase">
                              <CheckCircle2 className="w-3 h-3" />
                              {isTe ? 'క్లోజ్ అయింది' : 'Closed'}
                            </span>
                          ) : stats.allMonthsPaid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10px] font-black uppercase">
                              <Check className="w-3 h-3" />
                              {isTe ? 'పూర్తయింది' : 'Ready to Close'}
                            </span>
                          ) : monthly?.isPaidThisMonth ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10px] font-black uppercase">
                              <Check className="w-3 h-3" />
                              {isTe ? 'ఈ నెల చెల్లించారు' : `Paid ${currentMonth.shortEn}`}
                            </span>
                          ) : monthly && !monthly.startsInFuture ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-black uppercase">
                              <Clock className="w-3 h-3" />
                              {isTe ? 'ఈ నెల బాకీ' : `Unpaid ${currentMonth.shortEn}`}
                            </span>
                          ) : null}
                        </div>

                        <h4 className="text-base font-black text-slate-950 dark:text-white truncate uppercase">
                          <HighlightText text={item.customerName} query={query} />
                        </h4>

                        {(item.mobile || item.address) && (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-slate-700 dark:text-slate-300 mt-0.5">
                            {item.mobile && (
                              <span className="inline-flex items-center gap-1 font-mono text-slate-950 dark:text-slate-100 tabular-nums shrink-0">
                                <Phone className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" />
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
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">
                          {item.isClosed
                            ? isTe
                              ? 'తుది మొత్తం'
                              : 'Final Paid'
                            : isTe
                            ? 'చెల్లించినది'
                            : 'Total Paid'}
                        </p>
                        <p className="text-base sm:text-lg font-black font-mono text-slate-950 dark:text-amber-300 tabular-nums leading-tight">
                          {formatInr(displayFinal)}
                        </p>
                        <p className="text-[10px] font-bold font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                          {stats.paidMonthsCount}/{item.totalMonths} {isTe ? 'నెలలు' : 'mo'}
                        </p>
                      </div>
                    </div>

                    {/* Promised Payment Reminder Strip */}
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
                              ? 'bg-rose-100/90 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                              : rStatus === 'today'
                              ? 'bg-blue-100/90 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                              : 'bg-white/80 dark:bg-slate-800/80 border-black/10 dark:border-slate-700 text-slate-800 dark:text-slate-200'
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

                    {/* Progress bar */}
                    <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${getProgressWidthClass(
                          stats.progressPct
                        )} ${
                          item.isClosed || stats.allMonthsPaid ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 min-w-0 truncate">
                        <Coins className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span className="truncate font-mono">
                          {item.monthlyInstallment > 0
                            ? `${formatInr(item.monthlyInstallment)}/${isTe ? 'నెల' : 'mo'} · ${
                                isTe ? 'ఫ్లెక్సిబుల్' : 'Flex'
                              }`
                            : isTe
                            ? 'ఫ్లెక్సిబుల్ మొత్తం'
                            : 'Flexible amount'}
                        </span>
                      </div>

                      {item.isClosed ? (
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 shrink-0 font-mono">
                          {isTe ? 'క్లోజ్:' : 'Closed'} {formatDateKey(item.closedDate)}
                        </span>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          {cleanPhoneForDial(item.mobile) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                dialPhoneNumber(item.mobile);
                              }}
                              className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white min-h-[34px] min-w-[34px] flex items-center justify-center transition-colors"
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
                            className={`p-2 rounded-xl min-h-[34px] min-w-[34px] flex items-center justify-center border transition-colors ${
                              isValidDateKey(item.reminderDate)
                                ? getPaymentReminderStatus(item.reminderDate, todayKey) ===
                                  'overdue'
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-[#1A73E8] text-white border-[#1A73E8]'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-black/15 dark:border-slate-700 hover:text-[#1A73E8]'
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
                            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-900 dark:text-slate-100 border border-black/15 dark:border-slate-700 text-[11px] font-extrabold min-h-[34px] transition-colors"
                          >
                            + {isTe ? 'చెల్లింపు' : 'Pay'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetailModal(item, { openClose: true });
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-white dark:text-slate-950 text-[11px] font-extrabold min-h-[34px] transition-colors"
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

      {/* SCHEME DETAIL MODAL */}
      {selectedItem && selectedStats && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedItemId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-mono text-xs font-black shrink-0">
                  #{selectedItem.schemeId}
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black truncate uppercase">
                    {selectedItem.customerName}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-300 truncate">
                    {selectedItem.customerId ? `ID-${selectedItem.customerId} · ` : ''}
                    {selectedItem.isClosed
                      ? isTe
                        ? 'క్లోజ్ చేసిన స్కీమ్'
                        : 'Closed Scheme'
                      : isTe
                      ? 'యాక్టివ్ స్కీమ్'
                      : 'Active Scheme'}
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
                      <span>{isTe ? 'స్కీమ్ క్లోజ్ చేయబడింది' : 'Scheme Closed & Settled'}</span>
                    </p>
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 font-mono">
                      {isTe ? 'తేదీ:' : 'Date:'} {formatDateKey(selectedItem.closedDate)} ·{' '}
                      {isTe ? 'తుది మొత్తం:' : 'Final:'} {formatInr(selectedItem.finalAmountPaid)}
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
                          showTempBanner(isTe ? 'స్కీమ్ మళ్లీ ఓపెన్ అయింది.' : 'Scheme reopened.');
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

              {!selectedItem.isClosed && selectedStats.allMonthsPaid && (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-2xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                      {isTe
                        ? `అన్ని ${selectedItem.totalMonths} నెలలు పూర్తయ్యాయి!`
                        : `All ${selectedItem.totalMonths} committed months paid!`}
                    </p>
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 font-mono">
                      {isTe ? 'మొత్తం చెల్లించినది:' : 'Final paid:'}{' '}
                      {formatInr(selectedStats.totalPaid)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCloseFinalAmount(String(selectedStats.totalPaid));
                      setCloseDate(todayKey);
                      setShowClosePanel(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black shrink-0"
                  >
                    {isTe ? 'క్లోజ్ చేయి' : 'Close Scheme'}
                  </button>
                </div>
              )}

              {/* Summary Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-emerald-50 dark:bg-slate-800/80 border border-emerald-200 dark:border-slate-700 rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">
                    {isTe ? 'తుది చెల్లించిన మొత్తం' : 'Final Amount Paid'}
                  </p>
                  <p className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                    {formatInr(selectedStats.totalPaid)}
                  </p>
                  {selectedItem.isClosed &&
                    selectedItem.finalAmountPaid !== selectedStats.totalPaid && (
                      <p className="text-[10px] font-bold font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                        {isTe ? 'సెటిల్:' : 'Settled:'} {formatInr(selectedItem.finalAmountPaid)}
                      </p>
                    )}
                </div>

                <div className="bg-amber-50 dark:bg-slate-800/80 border border-amber-200 dark:border-slate-700 rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">
                    {isTe ? 'చెల్లించిన నెలలు' : 'Committed Months'}
                  </p>
                  <p className="text-lg font-black font-mono text-slate-950 dark:text-amber-300 tabular-nums mt-0.5">
                    {selectedStats.paidMonthsCount} / {selectedItem.totalMonths}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 mt-0.5">
                    {selectedStats.remainingMonths > 0
                      ? isTe
                        ? `${selectedStats.remainingMonths} నెలలు మిగిలి ఉన్నాయి`
                        : `${selectedStats.remainingMonths} months left`
                      : isTe
                      ? 'పూర్తయింది'
                      : 'Completed'}
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    {isTe ? 'నెలవారీ వాయిదా' : 'Monthly Installment'}
                  </p>
                  <p className="text-xs font-black font-mono text-slate-900 dark:text-white mt-0.5">
                    {selectedItem.monthlyInstallment > 0
                      ? formatInr(selectedItem.monthlyInstallment)
                      : isTe
                      ? 'స్థిరం కాదు (ఫ్లెక్సిబుల్)'
                      : 'Flexible (Any)'}
                  </p>
                  {selectedStats.plannedTotal > 0 && (
                    <p className="text-[10px] font-semibold font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {isTe ? 'సూచన:' : 'Ref:'} {formatInr(selectedStats.plannedTotal)}
                    </p>
                  )}
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    {isTe ? 'ప్రారంభ తేదీ' : 'Start Date'}
                  </p>
                  <p className="text-xs font-black font-mono text-slate-900 dark:text-white mt-0.5 flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>{formatDateKey(selectedItem.startDate)}</span>
                  </p>
                </div>
              </div>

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
                            ? 'గమనిక (ఉదా: ఈ నెల ₹2,000 ఇస్తా అన్నారు)'
                            : 'Note (e.g., Will pay ₹2,000 this month)'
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
                        {isValidDateKey(selectedItem.reminderDate) && (
                          <button
                            type="button"
                            onClick={() => {
                              handleSaveReminder(selectedItem, '', '');
                              setShowReminderEditor(false);
                              showTempBanner(
                                isTe ? 'రిమైండర్ తొలగించబడింది.' : 'Reminder cleared.'
                              );
                            }}
                            className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-extrabold"
                          >
                            {isTe ? 'తొలగించు' : 'Clear'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!isValidDateKey(remDate)) {
                              setRemError(
                                isTe
                                  ? 'సరైన రిమైండర్ తేదీని ఎంచుకోండి.'
                                  : 'Please select a valid reminder date.'
                              );
                              return;
                            }
                            handleSaveReminder(selectedItem, remDate, remNote);
                            setShowReminderEditor(false);
                            setRemError(null);
                            showTempBanner(
                              isTe ? 'చెల్లింపు రిమైండర్ సేవ్ అయింది.' : 'Payment reminder saved.'
                            );
                          }}
                          className="flex-1 py-2 rounded-xl bg-[#1A73E8] hover:bg-blue-700 text-white text-xs font-black"
                        >
                          {isTe ? 'రిమైండర్ సేవ్' : 'Save Reminder'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Month-by-Month Schedule Grid */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white">
                    {isTe ? 'నెలవారీ వివరాలు' : 'Month-by-Month Tracker'}
                  </h4>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    {!selectedItem.isClosed
                      ? isTe
                        ? 'చెల్లించడానికి నెలపై నొక్కండి'
                        : 'Tap a month to pay'
                      : ''}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {Array.from({ length: selectedItem.totalMonths }, (_, i) => i + 1).map((m) => {
                    const paidAmt = selectedStats.monthTotals.get(m) || 0;
                    const isPaid = paidAmt > 0;
                    const isSelected = !selectedItem.isClosed && payMonth === m;
                    const slotLabel = getMonthSlotLabel(selectedItem.startDate, m);
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={selectedItem.isClosed}
                        onClick={() => setPayMonth(m)}
                        className={`rounded-xl px-2 py-1.5 text-left border transition-all ${
                          isSelected
                            ? 'ring-2 ring-amber-500 border-amber-500 bg-amber-50 dark:bg-amber-950/40'
                            : isPaid
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                        } ${selectedItem.isClosed ? 'cursor-default' : 'cursor-pointer'}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-black text-slate-700 dark:text-slate-200 font-mono">
                            M{m}
                          </span>
                          {isPaid && (
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </div>
                        {slotLabel && (
                          <p className="text-[9px] font-semibold text-slate-500 dark:text-slate-400 leading-tight">
                            {slotLabel}
                          </p>
                        )}
                        <p
                          className={`text-[10px] font-black font-mono truncate mt-0.5 ${
                            isPaid
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {isPaid ? formatInr(paidAmt) : '—'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Monthly Payment + History */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-emerald-600" />
                    <span>{isTe ? 'చెల్లింపులు' : 'Monthly Payments'}</span>
                  </h4>
                  <span className="font-mono text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                    {selectedItem.payments.length} {isTe ? 'ఎంట్రీలు' : 'entries'}
                  </span>
                </div>

                {!selectedItem.isClosed && (
                  <form onSubmit={handleAddPaymentSubmit} className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {isTe
                        ? 'కస్టమర్ ప్రతి నెల ఎంత మొత్తమైనా చెల్లించవచ్చు.'
                        : 'Amount is flexible — enter any amount the customer pays.'}
                    </p>
                    {payError && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        {payError}
                      </p>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={payMonth}
                        onChange={(e) => setPayMonth(Number(e.target.value))}
                        aria-label={isTe ? 'నెల ఎంచుకోండి' : 'Select month'}
                        className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      >
                        {Array.from({ length: selectedItem.totalMonths }, (_, i) => i + 1).map(
                          (m) => {
                            const slot = getMonthSlotLabel(selectedItem.startDate, m);
                            return (
                              <option key={m} value={m}>
                                {isTe ? `నెల ${m}` : `Month ${m}`}
                                {slot ? ` (${slot})` : ''}
                              </option>
                            );
                          }
                        )}
                      </select>

                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="1"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        placeholder={
                          isTe ? 'చెల్లించిన మొత్తం (₹)' : 'Any amount paid (₹)'
                        }
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                      {selectedItem.monthlyInstallment > 0 && (
                        <button
                          type="button"
                          onClick={() => setPayAmount(String(selectedItem.monthlyInstallment))}
                          className="px-2.5 py-2 rounded-xl bg-amber-100 dark:bg-slate-800 border border-amber-300 dark:border-slate-700 text-amber-900 dark:text-amber-300 text-[11px] font-mono font-extrabold shrink-0"
                        >
                          {formatInr(selectedItem.monthlyInstallment)}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={payNote}
                        onChange={(e) => setPayNote(e.target.value)}
                        maxLength={200}
                        placeholder={isTe ? 'గమనిక (ఐచ్ఛికం)' : 'Note (optional)'}
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shrink-0 min-h-[38px]"
                      >
                        + {isTe ? 'జమ చేయి' : 'Add Pay'}
                      </button>
                    </div>
                  </form>
                )}

                {sortedSelectedPayments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-2">
                    {isTe
                      ? 'ఇంకా చెల్లింపులు నమోదు కాలేదు.'
                      : 'No payments recorded yet.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {sortedSelectedPayments.map((payment) => (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 font-mono text-[10px] font-black">
                              M{payment.monthNumber}
                            </span>
                            <p className="font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {formatInr(payment.amount)}
                            </p>
                          </div>
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 truncate mt-0.5">
                            {formatDateKey(payment.paidDate)}
                            {payment.note ? ` · ${payment.note}` : ''}
                          </p>
                        </div>

                        {!selectedItem.isClosed &&
                          (confirmDeletePayId === payment.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeletePayment(selectedItem.id, payment.id);
                                  setConfirmDeletePayId(null);
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-black"
                              >
                                {isTe ? 'తొలగించు' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePayId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-[10px] font-bold"
                              >
                                {isTe ? 'వద్దు' : 'No'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePayId(payment.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                              aria-label="Delete payment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-700 dark:text-slate-300">
                    {isTe ? 'మొత్తం చెల్లించినది' : 'Final Total Paid'}
                  </span>
                  <span className="font-black font-mono text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatInr(selectedStats.totalPaid)}
                  </span>
                </div>
              </div>

              {/* Close Scheme Panel */}
              {!selectedItem.isClosed && showClosePanel && (
                <form
                  onSubmit={handleConfirmClose}
                  className="bg-amber-50 dark:bg-slate-800/80 border border-amber-300 dark:border-amber-600/50 rounded-2xl p-3.5 space-y-2.5"
                >
                  <h4 className="text-xs font-black uppercase text-slate-950 dark:text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{isTe ? 'స్కీమ్ క్లోజ్ చేయండి' : 'Close Scheme'}</span>
                  </h4>
                  <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {isTe
                      ? `${selectedStats.paidMonthsCount}/${selectedItem.totalMonths} నెలల్లో మొత్తం ${formatInr(
                          selectedStats.totalPaid
                        )} చెల్లించారు.`
                      : `Paid ${formatInr(selectedStats.totalPaid)} across ${
                          selectedStats.paidMonthsCount
                        }/${selectedItem.totalMonths} committed months.`}
                  </p>
                  {closeError && (
                    <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                      {closeError}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] font-extrabold uppercase text-slate-600 dark:text-slate-400">
                        {isTe ? 'తుది మొత్తం (₹)' : 'Final Paid (₹)'}
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={closeFinalAmount}
                        onChange={(e) => setCloseFinalAmount(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] font-extrabold uppercase text-slate-600 dark:text-slate-400">
                        {isTe ? 'క్లోజ్ తేదీ' : 'Close Date'}
                      </span>
                      <input
                        type="date"
                        value={closeDate}
                        onChange={(e) => setCloseDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-emerald-500"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowClosePanel(false)}
                      className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                    >
                      {isTe ? 'రద్దు' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                    >
                      {isTe ? 'క్లోజ్ నిర్ధారించు' : 'Confirm Close'}
                    </button>
                  </div>
                </form>
              )}

              {/* Bottom Danger / Close Buttons */}
              <div className="flex items-center justify-between gap-2 pt-1">
                {!selectedItem.isClosed && !showClosePanel ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCloseFinalAmount(String(selectedStats.totalPaid));
                      setCloseDate(todayKey);
                      setShowClosePanel(true);
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 text-white dark:text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 min-h-[42px]"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isTe ? 'స్కీమ్ క్లోజ్ చేయి' : 'Close Scheme'}</span>
                  </button>
                ) : (
                  <div className="flex-1" />
                )}

                {!confirmDeleteItem ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteItem(true)}
                    className="py-2.5 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-black flex items-center gap-1.5 min-h-[42px]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isTe ? 'తొలగించు' : 'Delete'}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteItem(selectedItem.id);
                        setSelectedItemId(null);
                        showTempBanner(isTe ? 'స్కీమ్ తొలగించబడింది.' : 'Scheme deleted.');
                      }}
                      className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black min-h-[42px]"
                    >
                      {isTe ? 'నిజంగా తొలగించు' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteItem(false)}
                      className="py-2.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold min-h-[42px]"
                    >
                      {isTe ? 'వద్దు' : 'Cancel'}
                    </button>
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
