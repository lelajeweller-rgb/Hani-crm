import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  PhoneCall,
  Trash2,
  Bell,
  BellRing,
  Send,
  History,
  FileText,
  ArrowLeftRight,
  Copy,
  Check,
  Edit3,
  ArrowLeft,
  MoreVertical,
  Search,
  CheckSquare,
  Archive,
  ArchiveRestore,
  Landmark,
  Calendar,
  FolderInput,
} from 'lucide-react';
import {
  CallHistoryEntry,
  CallOutcome,
  ColorNoteColor,
  Customer,
  DailyBalanceEntry,
  Language,
} from '../types';
import { translations } from '../i18n/translations';
import { formatReminderLabel } from './ReminderSheetModal';
import { buildDailyBalanceLedger } from '../utils/dailyBalanceAggregation';
import { registerModalBackHandler } from '../utils/modalBackHistory';

interface CustomerDetailModalProps {
  customer: Customer | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (customer: Customer) => void;
  onUpdateCustomer: (customer: Customer) => void;
  onDuplicateCustomer: (customer: Customer) => void;
  onTogglePin: (customerId: string) => void;
  onDelete: (customerId: string) => void;
  onCall: (customer: Customer) => void;
  onOpenReminder: (customer: Customer) => void;
  onToggleArchive: (customerId: string) => void;
  onToggleSecondaryList?: (customerId: string) => void;
  onAddCallLog: (customerId: string, outcome: CallOutcome, note: string) => void;
  onDeleteCallLog: (customerId: string, logId: string) => void;
  dailyBalanceEntries?: DailyBalanceEntry[];
  initialViewMode?: 'note' | 'calls' | 'history';
  language: Language;
}

const NOTEPAD_THEMES: Record<
  ColorNoteColor,
  {
    headerBg: string;
    bodyBg: string;
    footerBg: string;
    swatchBg: string;
    border: string;
  }
> = {
  white: {
    headerBg: 'bg-[#E5E7EB]',
    bodyBg: 'bg-[#FAFAFA]',
    footerBg: 'bg-[#F1F5F9]',
    swatchBg: 'bg-[#FFFFFF] border border-slate-400',
    border: 'border-[#D1D5DB]',
  },
  yellow: {
    headerBg: 'bg-[#FAD928]',
    bodyBg: 'bg-[#FEF6B5]',
    footerBg: 'bg-[#F8EE9C]',
    swatchBg: 'bg-[#E3A008]',
    border: 'border-[#E6C832]',
  },
  orange: {
    headerBg: 'bg-[#FB923C]',
    bodyBg: 'bg-[#FFEDD5]',
    footerBg: 'bg-[#FED7AA]',
    swatchBg: 'bg-[#F97316]',
    border: 'border-[#FDBA74]',
  },
  green: {
    headerBg: 'bg-[#4ADE80]',
    bodyBg: 'bg-[#DCFCE7]',
    footerBg: 'bg-[#BBF7D0]',
    swatchBg: 'bg-[#22C55E]',
    border: 'border-[#86EFAC]',
  },
  blue: {
    headerBg: 'bg-[#38BDF8]',
    bodyBg: 'bg-[#E0F2FE]',
    footerBg: 'bg-[#BAE6FD]',
    swatchBg: 'bg-[#0EA5E9]',
    border: 'border-[#7DD3FC]',
  },
  purple: {
    headerBg: 'bg-[#A78BFA]',
    bodyBg: 'bg-[#EDE9FE]',
    footerBg: 'bg-[#DDD6FE]',
    swatchBg: 'bg-[#8B5CF6]',
    border: 'border-[#C4B5FD]',
  },
  rose: {
    headerBg: 'bg-[#F472B6]',
    bodyBg: 'bg-[#FCE7F3]',
    footerBg: 'bg-[#FBCFE8]',
    swatchBg: 'bg-[#EC4899]',
    border: 'border-[#F9A8D4]',
  },
  cyan: {
    headerBg: 'bg-[#22D3EE]',
    bodyBg: 'bg-[#CFFAFE]',
    footerBg: 'bg-[#A5F3FC]',
    swatchBg: 'bg-[#06B6D4]',
    border: 'border-[#67E8F9]',
  },
  amber: {
    headerBg: 'bg-[#D9A066]',
    bodyBg: 'bg-[#FAF0E4]',
    footerBg: 'bg-[#F2DFCA]',
    swatchBg: 'bg-[#A87A5B]',
    border: 'border-[#DFBE9F]',
  },
};

const SWATCH_ORDER: ColorNoteColor[] = ['white', 'rose', 'yellow', 'green'];

const OUTCOME_OPTIONS: {
  value: CallOutcome;
  activeClass: string;
  badgeClass: string;
}[] = [
  {
    value: 'spoke',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
    badgeClass: 'text-emerald-800',
  },
  {
    value: 'interested',
    activeClass: 'bg-amber-600 text-white border-amber-600',
    badgeClass: 'text-amber-800',
  },
  {
    value: 'no_answer',
    activeClass: 'bg-rose-600 text-white border-rose-600',
    badgeClass: 'text-rose-800',
  },
  {
    value: 'busy',
    activeClass: 'bg-orange-600 text-white border-orange-600',
    badgeClass: 'text-orange-800',
  },
  {
    value: 'followup_scheduled',
    activeClass: 'bg-[#1A73E8] text-white border-[#1A73E8]',
    badgeClass: 'text-[#1A73E8]',
  },
];

export const CustomerDetailModal: React.FC<CustomerDetailModalProps> = ({
  customer,
  isOpen,
  onClose,
  onEdit,
  onUpdateCustomer,
  onDuplicateCustomer,
  onTogglePin: _onTogglePin,
  onDelete,
  onCall,
  onOpenReminder,
  onToggleArchive,
  onToggleSecondaryList,
  onAddCallLog,
  onDeleteCallLog,
  dailyBalanceEntries = [],
  initialViewMode = 'note',
  language,
}) => {
  const t = translations[language];
  const isTe = language === 'te';

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isFindOpen, setIsFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'note' | 'calls' | 'history'>('note');
  const [selectedOutcome, setSelectedOutcome] = useState<CallOutcome>('spoke');
  const [quickCallNote, setQuickCallNote] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftAccount, setDraftAccount] = useState('');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftMobile, setDraftMobile] = useState('');
  const [draftNotes, setDraftNotes] = useState('');

  const quickNoteInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const debounceSaveRef = useRef<number | null>(null);
  const lastSelfSavedUpdatedAtRef = useRef<string>('');
  const isClosingRef = useRef<boolean>(false);

  const latestRef = useRef({
    customer,
    draftName,
    draftAccount,
    draftAddress,
    draftMobile,
    draftNotes,
    confirmingDelete,
    onUpdateCustomer,
    onClose,
  });
  latestRef.current = {
    customer,
    draftName,
    draftAccount,
    draftAddress,
    draftMobile,
    draftNotes,
    confirmingDelete,
    onUpdateCustomer,
    onClose,
  };

  useEffect(() => {
    if (isOpen && customer) {
      isClosingRef.current = false;
      setConfirmingDelete(false);
      setIsMenuOpen(false);
      setIsFindOpen(false);
      setFindQuery('');
      setShareNotice(null);
      setViewMode(initialViewMode);
      setQuickCallNote('');
      setSelectedOutcome('spoke');
      setDraftName(customer.name || '');
      setDraftAccount(customer.accountNumber || '');
      setDraftAddress(customer.address || '');
      setDraftMobile(customer.mobile || '');
      setDraftNotes(customer.notes || '');
    }
  }, [isOpen, customer?.id, initialViewMode]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [isMenuOpen]);

  useEffect(() => {
    if (customer && customer.updatedAt !== lastSelfSavedUpdatedAtRef.current) {
      setDraftName(customer.name || '');
      setDraftAccount(customer.accountNumber || '');
      setDraftAddress(customer.address || '');
      setDraftMobile(customer.mobile || '');
      setDraftNotes(customer.notes || '');
    }
  }, [
    customer?.name,
    customer?.accountNumber,
    customer?.address,
    customer?.mobile,
    customer?.notes,
    customer?.updatedAt,
  ]);

  const flushDraftSave = useCallback(() => {
    const cur = latestRef.current;
    if (!cur.customer) return;
    const changed =
      cur.draftName.trim() !== (cur.customer.name || '').trim() ||
      cur.draftAccount.trim() !== (cur.customer.accountNumber || '').trim() ||
      cur.draftAddress.trim() !== (cur.customer.address || '').trim() ||
      cur.draftMobile.trim() !== (cur.customer.mobile || '').trim() ||
      cur.draftNotes !== (cur.customer.notes || '');
    if (!changed) return;

    const cleanAcc = cur.draftAccount.trim().slice(0, 64);
    const cleanName =
      cur.draftName.trim().slice(0, 120) ||
      (cleanAcc ? `ID-${cleanAcc}` : cur.customer.name);
    const nextUpdatedAt = new Date().toISOString();
    lastSelfSavedUpdatedAtRef.current = nextUpdatedAt;
    cur.onUpdateCustomer({
      ...cur.customer,
      name: cleanName,
      accountNumber: cur.draftAccount.trim().slice(0, 64),
      address: cur.draftAddress.trim().slice(0, 300),
      mobile: cur.draftMobile.trim().slice(0, 32),
      notes: cur.draftNotes.slice(0, 2000),
      updatedAt: nextUpdatedAt,
    });
  }, []);

  const handleDone = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    if (debounceSaveRef.current) {
      window.clearTimeout(debounceSaveRef.current);
      debounceSaveRef.current = null;
    }
    flushDraftSave();
    latestRef.current.onClose();
  }, [flushDraftSave]);

  // Live debounced automatic save while editing inside CustomerDetailModal
  useEffect(() => {
    if (!isOpen || !customer || isClosingRef.current) return;
    const changed =
      draftName.trim() !== (customer.name || '').trim() ||
      draftAccount.trim() !== (customer.accountNumber || '').trim() ||
      draftAddress.trim() !== (customer.address || '').trim() ||
      draftMobile.trim() !== (customer.mobile || '').trim() ||
      draftNotes !== (customer.notes || '');
    if (!changed) return;

    if (debounceSaveRef.current) {
      window.clearTimeout(debounceSaveRef.current);
    }
    debounceSaveRef.current = window.setTimeout(() => {
      debounceSaveRef.current = null;
      flushDraftSave();
    }, 500);

    return () => {
      if (debounceSaveRef.current) {
        window.clearTimeout(debounceSaveRef.current);
        debounceSaveRef.current = null;
      }
    };
  }, [
    isOpen,
    customer,
    draftName,
    draftAccount,
    draftAddress,
    draftMobile,
    draftNotes,
    flushDraftSave,
  ]);

  // Browser / Android hardware Back button & Escape auto-save
  useEffect(() => {
    if (!isOpen || !customer) return;

    const unregisterBack = registerModalBackHandler(() => {
      if (latestRef.current.confirmingDelete) {
        setConfirmingDelete(false);
        return;
      }
      handleDone();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (latestRef.current.confirmingDelete) {
          setConfirmingDelete(false);
        } else {
          handleDone();
        }
      }
    };

    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        flushDraftSave();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handleVisibilityOrHide);

    return () => {
      unregisterBack();
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handleVisibilityOrHide);
    };
  }, [isOpen, customer?.id, handleDone, flushDraftSave]);

  const customerDailyGroup = useMemo(() => {
    if (!customer || dailyBalanceEntries.length === 0) return null;
    const ledger = buildDailyBalanceLedger(dailyBalanceEntries, [customer]);
    return ledger.groupByKey.get(`cust:${customer.id}`) || null;
  }, [customer, dailyBalanceEntries]);

  if (!isOpen || !customer) return null;

  const theme = NOTEPAD_THEMES[customer.color] || NOTEPAD_THEMES.yellow;
  const callLogs: CallHistoryEntry[] = customer.callHistory || [];

  const formatMoney = (amt: number) => {
    const r = Math.round((Number(amt) || 0) * 100) / 100;
    return r.toLocaleString('en-IN');
  };
  const formatSignedMoney = (amt: number) => {
    const r = Math.round((Number(amt) || 0) * 100) / 100;
    return r < 0 ? `-₹${formatMoney(Math.abs(r))}` : `₹${formatMoney(r)}`;
  };

  const getOutcomeLabel = (outcome: CallOutcome): string => {
    switch (outcome) {
      case 'spoke':
        return t.spoke;
      case 'interested':
        return t.interested;
      case 'no_answer':
        return t.no_answer;
      case 'busy':
        return t.busy;
      case 'followup_scheduled':
        return t.followup_scheduled;
    }
  };

  const buildUpdatedFromDraft = (overrides?: Partial<Customer>): Customer => {
    const cleanAcc = draftAccount.trim().slice(0, 64);
    const cleanName =
      draftName.trim().slice(0, 120) || (cleanAcc ? `ID-${cleanAcc}` : customer.name);
    const nextUpdatedAt = new Date().toISOString();
    lastSelfSavedUpdatedAtRef.current = nextUpdatedAt;
    return {
      ...customer,
      name: cleanName,
      accountNumber: draftAccount.trim().slice(0, 64),
      address: draftAddress.trim().slice(0, 300),
      mobile: draftMobile.trim().slice(0, 32),
      notes: draftNotes.slice(0, 2000),
      updatedAt: nextUpdatedAt,
      ...overrides,
    };
  };

  const hasTextChanges = () =>
    draftName.trim() !== (customer.name || '').trim() ||
    draftAccount.trim() !== (customer.accountNumber || '').trim() ||
    draftAddress.trim() !== (customer.address || '').trim() ||
    draftMobile.trim() !== (customer.mobile || '').trim() ||
    draftNotes !== (customer.notes || '');

  const handleColorSelect = (nextColor: ColorNoteColor) => {
    if (nextColor === customer.color && !hasTextChanges()) return;
    onUpdateCustomer(buildUpdatedFromDraft({ color: nextColor }));
  };

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickCallNote.trim();
    const finalNote = trimmed || getOutcomeLabel(selectedOutcome);
    onAddCallLog(customer.id, selectedOutcome, finalNote);
    setQuickCallNote('');
  };

  const handleCallAndSwitchToLogs = () => {
    onCall(customer);
    window.setTimeout(() => {
      quickNoteInputRef.current?.focus();
    }, 250);
  };

  const handleShareCustomer = async () => {
    setIsMenuOpen(false);
    const lines = [
      `${draftName.trim() || customer.name}${
        draftAccount.trim() ? ` (ID-${draftAccount.trim()})` : ''
      }`,
      draftAddress.trim() ? draftAddress.trim() : null,
      draftMobile.trim() ? `M-no-${draftMobile.trim()}` : null,
      draftNotes.trim() ? draftNotes.trim() : null,
    ].filter(Boolean);
    const shareText = lines.join('\n');

    try {
      if (navigator.share) {
        await navigator.share({
          title: draftName.trim() || customer.name,
          text: shareText,
        });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        setShareNotice(
          language === 'te' ? 'వివరాలు కాపీ చేయబడ్డాయి' : 'Copied customer details'
        );
        window.setTimeout(() => setShareNotice(null), 2200);
      }
    } catch {
      // Ignore user-cancelled share
    }
  };

  const createdShortDate = (() => {
    const dt = new Date(customer.createdAt);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-GB', {
      day: 'numeric',
      month: 'short',
    });
  })();

  const reminderFullStamp = (() => {
    if (!customer.reminderAt) return '';
    const dt = new Date(customer.reminderAt);
    if (Number.isNaN(dt.getTime())) return '';
    const dStr = dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const tStr = dt
      .toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      .toLowerCase();
    return `${dStr} ${tStr}`;
  })();

  const findMatchCount = (() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return 0;
    const haystack =
      `${draftName}\n${draftAccount}\n${draftAddress}\n${draftMobile}\n${draftNotes}`.toLowerCase();
    let idx = 0;
    let count = 0;
    while ((idx = haystack.indexOf(q, idx)) !== -1) {
      count += 1;
      idx += q.length;
    }
    return count;
  })();

  return (
    <div
      onClick={handleDone}
      className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative rounded-[26px] max-w-md w-full my-auto max-h-[90vh] shadow-2xl border ${theme.border} overflow-hidden flex flex-col text-slate-900`}
      >
        {/* ColorNote Top Saturated Header Bar */}
        <div
          className={`${theme.headerBg} px-3 py-2.5 flex items-center justify-between gap-2 shrink-0`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleDone}
              className="p-2 rounded-full text-slate-950 hover:bg-black/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center shrink-0"
              aria-label={t.back}
              title={t.back}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.4]" />
            </button>

            <h2 className="font-extrabold text-base sm:text-lg text-slate-950 truncate">
              {draftName.trim() || customer.name}
            </h2>
          </div>

          <div className="flex items-center gap-0.5 shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() =>
                setViewMode((m) => (m === 'history' ? 'note' : 'history'))
              }
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg font-extrabold text-[11px] transition-all min-h-[34px] ${
                viewMode === 'history'
                  ? 'bg-slate-950 text-amber-300'
                  : 'bg-black/10 hover:bg-black/15 text-slate-950'
              }`}
              title={t.transactionHistoryTitle}
            >
              <Landmark className="w-3.5 h-3.5 shrink-0" />
              <span>{customerDailyGroup ? customerDailyGroup.billCount : 0}</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'calls' ? 'note' : 'calls'))}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg font-extrabold text-[11px] transition-all min-h-[34px] ${
                viewMode === 'calls'
                  ? 'bg-slate-950 text-amber-300'
                  : 'bg-black/10 hover:bg-black/15 text-slate-950'
              }`}
              title={
                viewMode === 'note'
                  ? language === 'te'
                    ? 'కాల్ హిస్టరీ చూడండి'
                    : 'Switch to Call History'
                  : language === 'te'
                  ? 'కస్టమర్ నోట్‌కు మారండి'
                  : 'Switch to Customer Note'
              }
            >
              {viewMode === 'note' ? (
                <History className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{viewMode === 'calls' ? t.back : `${callLogs.length}`}</span>
              <ArrowLeftRight className="w-3 h-3 opacity-75 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                onEdit(hasTextChanges() ? buildUpdatedFromDraft() : customer);
                onClose();
              }}
              className="p-2 rounded-full text-slate-950 hover:bg-black/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
              title={t.editCustomer}
            >
              <Edit3 className="w-4 h-4 stroke-[2.2]" />
            </button>

            <button
              type="button"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              className={`p-2 rounded-full transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center ${
                isMenuOpen
                  ? 'bg-black/15 text-slate-950'
                  : 'text-slate-950 hover:bg-black/10'
              }`}
              aria-label="More options"
              title={language === 'te' ? 'మరిన్ని ఎంపికలు' : 'More options'}
            >
              <MoreVertical className="w-5 h-5 stroke-[2.4]" />
            </button>

            {isMenuOpen && (
              <div className="absolute top-12 right-3 z-30 w-56 bg-white rounded-xl shadow-2xl border border-slate-200 py-1.5 text-slate-900">

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setViewMode((m) => (m === 'calls' ? 'note' : 'calls'));
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-3.5 transition-colors"
                >
                  <CheckSquare className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>
                    {viewMode === 'calls'
                      ? language === 'te'
                        ? 'కస్టమర్ నోట్'
                        : 'Customer Note'
                      : `${t.callHistory} (${callLogs.length})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareCustomer()}
                  className="w-full px-4 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-3.5 transition-colors"
                >
                  <Send className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>{language === 'te' ? 'పంపండి / కాపీ' : 'Send'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenReminder(customer);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-3.5 transition-colors"
                >
                  <Bell
                    className={`w-4 h-4 shrink-0 ${
                      customer.reminderAt ? 'text-[#1A73E8]' : 'text-slate-600'
                    }`}
                  />
                  <span>{language === 'te' ? 'రిమైండర్' : 'Reminder'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsFindOpen((prev) => !prev);
                    window.setTimeout(() => findInputRef.current?.focus(), 60);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-3.5 transition-colors"
                >
                  <Search className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>{language === 'te' ? 'వెతకండి' : 'Find'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onToggleArchive(customer.id);
                    onClose();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-3.5 transition-colors"
                >
                  {customer.isArchived ? (
                    <ArchiveRestore className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Archive className="w-4 h-4 text-slate-600 shrink-0" />
                  )}
                  <span>
                    {customer.isArchived ? t.unarchiveCustomer : t.archiveCustomer}
                  </span>
                </button>

                {onToggleSecondaryList && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onToggleSecondaryList(customer.id);
                      onClose();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-3.5 transition-colors"
                  >
                    <FolderInput className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>
                      {customer.isSecondaryList
                        ? language === 'te'
                          ? 'ప్రధాన లిస్ట్‌కు మార్చండి'
                          : 'Move to Main List'
                        : language === 'te'
                        ? 'ఆర్కైవ్ ప్రత్యేక లిస్ట్‌కు మార్చండి'
                        : 'Move to Archive List 2'}
                    </span>
                  </button>
                )}

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setConfirmingDelete(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-bold text-rose-700 hover:bg-rose-50 flex items-center gap-3.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{language === 'te' ? 'తొలగించు' : 'Delete'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Inline Find Bar */}
        {isFindOpen && (
          <div
            className={`${theme.footerBg} px-4 py-2 border-b border-black/10 flex items-center gap-2 shrink-0`}
          >
            <Search className="w-4 h-4 text-slate-700 shrink-0" />
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder={
                language === 'te' ? 'నోట్‌లో వెతకండి...' : 'Find in customer note...'
              }
              className="flex-1 min-w-0 bg-white/80 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-hidden"
            />
            {findQuery.trim() && (
              <span className="font-mono text-[11px] font-bold text-slate-800 tabular-nums shrink-0">
                {findMatchCount}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setIsFindOpen(false);
                setFindQuery('');
              }}
              className="p-1 rounded-full text-slate-700 hover:bg-black/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {shareNotice && (
          <div className="bg-slate-900 text-amber-300 text-xs font-bold px-4 py-1.5 text-center shrink-0">
            {shareNotice}
          </div>
        )}

        {/* Ruled ColorNote Sheet Body */}
        <div
          className={`${theme.bodyBg} bg-[repeating-linear-gradient(to_bottom,transparent_0px,transparent_35px,rgba(15,23,42,0.08)_35px,rgba(15,23,42,0.08)_36px)] overflow-y-auto flex-1 min-h-[300px]`}
        >
          {/* Created Date Left + Reminder Timestamp Right */}
          <div className="px-5 pt-2 pb-0.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-700/90">
            <span className="tabular-nums">{createdShortDate}</span>
            <button
              type="button"
              onClick={() => onOpenReminder(customer)}
              className="inline-flex items-center gap-1 hover:text-slate-950 transition-colors"
              title={t.setFollowupReminder}
            >
              {customer.reminderAt ? (
                <>
                  <BellRing className="w-3.5 h-3.5 text-[#1557B0] shrink-0" />
                  <span className="tabular-nums text-[#1557B0] font-extrabold">
                    {reminderFullStamp}
                  </span>
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span>{language === 'te' ? 'రిమైండర్ సెట్' : 'Set Reminder'}</span>
                </>
              )}
            </button>
          </div>

          {viewMode === 'note' ? (
            <div className="px-5 pt-0.5 pb-5">
              {/* Row 1: Customer Name Left + ID-Number Right */}
              <div className="flex items-center justify-between gap-2 min-h-[36px]">
                <input
                  type="text"
                  maxLength={120}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={flushDraftSave}
                  placeholder={language === 'te' ? 'పేరు...' : 'Title'}
                  className="flex-1 min-w-0 bg-transparent text-slate-950 placeholder:text-slate-400 font-extrabold text-[19px] leading-[36px] focus:outline-hidden"
                />

                <div className="flex items-center shrink-0 text-[18px] font-black font-mono bg-white text-black px-2.5 py-0.5 rounded-lg border border-black/20 shadow-2xs leading-[28px]">
                  <span>ID-</span>
                  <input
                    type="text"
                    maxLength={64}
                    value={draftAccount}
                    onChange={(e) => setDraftAccount(e.target.value)}
                    onBlur={flushDraftSave}
                    placeholder="—"
                    className="w-16 bg-transparent text-black placeholder:text-slate-400 font-black font-mono text-[18px] leading-[28px] focus:outline-hidden text-left"
                  />
                </div>
              </div>

              {/* Row 2: Address Line */}
              <div className="min-h-[36px] flex items-center">
                <input
                  type="text"
                  maxLength={300}
                  value={draftAddress}
                  onChange={(e) => setDraftAddress(e.target.value)}
                  onBlur={flushDraftSave}
                  placeholder={language === 'te' ? 'చిరునామా / ఊరు...' : 'Address / Town...'}
                  className="w-full bg-transparent text-slate-900 placeholder:text-slate-400 text-[15px] leading-[36px] font-bold focus:outline-hidden"
                />
              </div>

              {/* Row 3: Mobile Number Line (M-no-...) + One-Tap Call Action */}
              <div className="min-h-[36px] flex items-center justify-between gap-2">
                <div className="flex items-center flex-1 min-w-0 text-[15px] leading-[36px] text-slate-900 font-bold">
                  <span className="shrink-0">M-no-</span>
                  <input
                    type="tel"
                    maxLength={32}
                    value={draftMobile}
                    onChange={(e) => setDraftMobile(e.target.value)}
                    onBlur={flushDraftSave}
                    placeholder={
                      language === 'te' ? '9848012345 (ఐచ్ఛికం)' : '9848012345 (Optional)'
                    }
                    className="flex-1 min-w-0 bg-transparent text-slate-950 placeholder:text-slate-400 font-mono font-bold text-[15px] leading-[36px] focus:outline-hidden"
                  />
                </div>

                {draftMobile.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={handleCallAndSwitchToLogs}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs active:scale-95 transition-all shrink-0"
                  >
                    <PhoneCall className="w-3 h-3" />
                    <span>{t.callNow}</span>
                  </button>
                )}
              </div>

              {/* Scheduled Follow-Up Strip */}
              {customer.reminderAt && (
                <div
                  onClick={() => onOpenReminder(customer)}
                  className="my-2 px-3 py-1.5 rounded-xl bg-blue-500/12 border border-blue-600/25 flex items-center justify-between gap-2 cursor-pointer hover:bg-blue-500/20 transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold text-[#1557B0]">
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-bold">
                      {t.scheduledFollowup}: {formatReminderLabel(customer.reminderAt, language)}
                    </span>
                  </div>
                  {customer.reminderNote && (
                    <span className="text-[11px] font-bold text-slate-800 truncate max-w-[130px]">
                      {customer.reminderNote}
                    </span>
                  )}
                </div>
              )}

              {/* Customer Notes Ruled Textarea */}
              <div className="pt-1">
                <textarea
                  rows={6}
                  maxLength={2000}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder={
                    language === 'te'
                      ? 'ఇక్కడ గమనికలు / వివరాలు రాయండి...'
                      : 'Write customer notes here...'
                  }
                  className="w-full bg-transparent text-slate-900 placeholder:text-slate-400 text-[15px] leading-[36px] font-bold resize-none focus:outline-hidden"
                />
              </div>
            </div>
          ) : viewMode === 'history' ? (
            /* Customer Combined + / - Balance & Date-Grouped Transaction History */
            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-black text-sm text-slate-950 flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-[#0F274D]" />
                  <span>{t.transactionHistoryTitle}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setViewMode('note')}
                  className="px-2.5 py-1 rounded-lg bg-white/80 border border-black/15 font-bold text-[11px] text-slate-800 hover:bg-white"
                >
                  {t.back}
                </button>
              </div>

              {!customerDailyGroup || customerDailyGroup.billCount === 0 ? (
                <div className="rounded-2xl bg-white/80 border border-black/10 p-5 text-center text-slate-600 font-bold">
                  {isTe
                    ? 'ఈ కస్టమర్‌కు ఇంకా రోజువారీ బ్యాలెన్స్ బిల్లులు లేవు.'
                    : 'No daily balance bills recorded for this customer yet.'}
                </div>
              ) : (
                <>
                  {/* Combined + / - / Total Bal Summary */}
                  <div className="rounded-2xl bg-white border border-black/15 grid grid-cols-3 divide-x divide-slate-200 overflow-hidden shadow-2xs">
                    <div className="p-2.5 min-w-0">
                      <span className="block text-[9px] font-extrabold uppercase text-slate-500">
                        {t.colCredit} (+)
                      </span>
                      <span className="font-mono font-black text-xs sm:text-sm text-emerald-700 truncate block">
                        +₹{formatMoney(customerDailyGroup.totalCredit)}
                      </span>
                    </div>
                    <div className="p-2.5 min-w-0">
                      <span className="block text-[9px] font-extrabold uppercase text-slate-500">
                        {t.colDebit} (-)
                      </span>
                      <span className="font-mono font-black text-xs sm:text-sm text-rose-600 truncate block">
                        -₹{formatMoney(customerDailyGroup.totalDebit)}
                      </span>
                    </div>
                    <div className="p-2.5 min-w-0">
                      <span className="block text-[9px] font-extrabold uppercase text-slate-500">
                        {isTe ? 'టోటల్ బ్యాలెన్స్' : 'Total Bal'}
                      </span>
                      <span
                        className={`font-mono font-black text-xs sm:text-sm truncate block ${
                          customerDailyGroup.totalBalance < 0
                            ? 'text-rose-700'
                            : 'text-[#0F274D]'
                        }`}
                      >
                        {formatSignedMoney(customerDailyGroup.totalBalance)}
                      </span>
                    </div>
                  </div>

                  {/* Date-by-date Transaction History */}
                  <div className="space-y-2.5">
                    {customerDailyGroup.dateGroupsDesc.map((dayGrp) => {
                      const isMulti = dayGrp.bills.length >= 2;
                      return (
                        <div
                          key={dayGrp.date}
                          className="rounded-2xl bg-white/95 border border-black/15 overflow-hidden"
                        >
                          <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 font-mono font-black text-[11px] text-slate-800">
                              <Calendar className="w-3 h-3 text-[#0F274D]" />
                              {dayGrp.date}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                                isMulti
                                  ? 'bg-amber-200 text-amber-950'
                                  : 'bg-white text-slate-700'
                              }`}
                            >
                              {dayGrp.bills.length}{' '}
                              {isTe ? 'బిల్లులు' : dayGrp.bills.length === 1 ? 'Bill' : 'Bills'}
                            </span>
                          </div>

                          <div className="divide-y divide-slate-100">
                            {dayGrp.bills.map((bill, idx) => (
                              <div key={bill.id} className="px-3 py-2 space-y-1">
                                {bill.note && (
                                  <p className="text-[11px] font-bold text-slate-700">
                                    #{idx + 1} · {bill.note}
                                  </p>
                                )}
                                <div className="grid grid-cols-3 font-mono text-xs items-center">
                                  <span className="font-extrabold text-emerald-700">
                                    {bill.credit > 0 ? `+${formatMoney(bill.credit)}` : '—'}
                                  </span>
                                  <span className="text-center font-extrabold text-rose-600">
                                    {bill.debit > 0 ? `-${formatMoney(bill.debit)}` : '—'}
                                  </span>
                                  <span className="text-right font-black text-[#0F274D]">
                                    {formatSignedMoney(bill.runningBalance)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          {isMulti && (
                            <div className="px-3 py-1.5 bg-amber-50 border-t border-amber-200 flex items-center justify-between text-[10px] font-black text-amber-950">
                              <span>
                                {isTe
                                  ? `రోజు మొత్తం (+${formatMoney(dayGrp.dayCredit)} / -${formatMoney(dayGrp.dayDebit)})`
                                  : `Day Combined (+${formatMoney(dayGrp.dayCredit)} / -${formatMoney(dayGrp.dayDebit)})`}
                              </span>
                              <span className="font-mono">
                                {isTe ? 'నెట్:' : 'Net:'} {formatSignedMoney(dayGrp.dayBalance)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Call History & Quick Outcome Logger View */
            <div className="p-4 space-y-3 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCallAndSwitchToLogs}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs active:scale-97 transition-all min-h-[40px]"
                >
                  <PhoneCall className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.callNow}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenReminder(customer)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 bg-[#1A73E8] hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs active:scale-97 transition-all min-h-[40px]"
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t.remindMeLater}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {OUTCOME_OPTIONS.map((opt) => {
                  const isSelected = selectedOutcome === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedOutcome(opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border whitespace-nowrap transition-colors min-h-[30px] ${
                        isSelected
                          ? opt.activeClass
                          : 'bg-white/75 text-slate-800 border-black/15 hover:bg-white'
                      }`}
                    >
                      {getOutcomeLabel(opt.value)}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleLogSubmit} className="flex items-center gap-2">
                <input
                  ref={quickNoteInputRef}
                  type="text"
                  maxLength={300}
                  value={quickCallNote}
                  onChange={(e) => setQuickCallNote(e.target.value)}
                  placeholder={t.quickCallNotePlaceholder}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/85 border border-black/15 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs active:scale-95 transition-all shrink-0 min-h-[38px]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.addCallLogBtn}</span>
                </button>
              </form>

              {callLogs.length === 0 ? (
                <p className="text-xs text-slate-600 italic pt-1">{t.noCallLogsYet}</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pt-1 divide-y divide-black/10">
                  {callLogs.map((entry) => {
                    const optMeta =
                      OUTCOME_OPTIONS.find((o) => o.value === entry.outcome) ||
                      OUTCOME_OPTIONS[0];
                    return (
                      <div
                        key={entry.id}
                        className="pt-2 first:pt-0 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[11px] font-extrabold ${optMeta.badgeClass}`}>
                              {getOutcomeLabel(entry.outcome)}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-slate-700 tabular-nums">
                              {formatReminderLabel(entry.calledAt, language)}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-950 mt-0.5 break-words">
                            {entry.note}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteCallLog(customer.id, entry.id)}
                          className="p-1 text-slate-500 hover:text-rose-700 rounded-md shrink-0"
                          title={t.deleteReminder}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom ColorNote Swatch Row & Action Bar */}
        <div
          className={`${theme.footerBg} px-4 pt-3 pb-3.5 border-t border-black/10 space-y-3 shrink-0`}
        >
          <div className="flex items-center justify-center gap-6 px-1">
            {SWATCH_ORDER.map((swatchColor) => {
              const isSelected = customer.color === swatchColor;
              const swatchStyle = NOTEPAD_THEMES[swatchColor];
              const isWhite = swatchColor === 'white';
              return (
                <button
                  key={swatchColor}
                  type="button"
                  onClick={() => handleColorSelect(swatchColor)}
                  aria-label={swatchColor === 'rose' ? 'pink' : swatchColor}
                  className={`w-9 h-9 rounded-full ${swatchStyle.swatchBg} flex items-center justify-center transition-transform active:scale-90 ${
                    isSelected
                      ? 'ring-2 ring-slate-950 ring-offset-2 ring-offset-white/80 scale-105 shadow-xs'
                      : 'opacity-95 hover:opacity-100 hover:scale-105'
                  }`}
                >
                  {isSelected && (
                    <Check
                      className={`w-4.5 h-4.5 stroke-[3] ${
                        isWhite ? 'text-slate-950' : 'text-white'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => onDuplicateCustomer(buildUpdatedFromDraft())}
              className="flex items-center gap-1 px-2 py-2 rounded-xl text-slate-800 hover:bg-black/10 font-bold transition-colors min-h-[38px]"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {language === 'te' ? 'నకలు' : 'Duplicate'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleArchive(customer.id);
                onClose();
              }}
              className="flex items-center gap-1 px-2 py-2 rounded-xl text-slate-800 hover:bg-black/10 font-bold transition-colors min-h-[38px]"
            >
              {customer.isArchived ? (
                <ArchiveRestore className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
              ) : (
                <Archive className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {customer.isArchived ? t.unarchiveCustomer : t.archiveCustomer}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="flex items-center gap-1 px-2 py-2 rounded-xl text-rose-700 hover:bg-rose-500/15 font-bold transition-colors min-h-[38px]"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {language === 'te' ? 'తొలగించు' : 'Delete'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDone}
              className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs shadow-xs active:scale-95 transition-all min-h-[38px] shrink-0"
            >
              {t.markDone}
            </button>
          </div>
        </div>

        {/* Centered Delete Confirmation Dialog */}
        {confirmingDelete && (
          <div
            onClick={() => setConfirmingDelete(false)}
            className="absolute inset-0 z-40 bg-black/45 flex items-center justify-center p-5"
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[24px] max-w-[300px] w-full p-6 shadow-2xl space-y-4 text-slate-900"
            >
              <h3 className="text-xl font-bold text-slate-900">
                {language === 'te' ? 'తొలగించు' : 'Delete'}
              </h3>
              <p className="text-sm font-medium text-slate-700 leading-relaxed">
                {language === 'te'
                  ? `మీరు "${draftName.trim() || customer.name}" ను ఖచ్చితంగా తొలగించాలనుకుంటున్నారా?`
                  : `Are you sure you want to delete "${draftName.trim() || customer.name}"?`}
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="px-4 py-2 rounded-xl text-sm font-bold text-teal-700 hover:bg-teal-50 transition-colors min-h-[40px]"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(customer.id);
                    setConfirmingDelete(false);
                    onClose();
                  }}
                  className="px-5 py-2 rounded-xl text-sm font-extrabold text-teal-700 hover:bg-teal-50 transition-colors min-h-[40px]"
                >
                  {language === 'te' ? 'సరే (OK)' : 'OK'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
