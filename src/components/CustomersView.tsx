import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  PhoneCall,
  X,
  Bell,
  BellRing,
  Clock,
  Filter,
  ArchiveRestore,
  Archive,
  BookOpen,
  FolderOutput,
  Landmark,
  PiggyBank,
} from 'lucide-react';
import {
  ArchiveSubTab,
  Customer,
  GirviInterestPayment,
  GirviItem,
  Language,
  SchemeItem,
  SchemePayment,
  ColorNoteColor,
  ColorNoteViewMode,
  ColorNoteSortOption,
} from '../types';
import { translations, COLORNOTE_PALETTES } from '../i18n/translations';
import { ALL_COLORS } from '../utils/customerCategories';
import { formatReminderLabel, getReminderStatus } from './ReminderSheetModal';
import { HighlightText } from './HighlightText';
import { EmptyState } from './EmptyState';
import { SearchCustomerPreview } from './SearchCustomerPreview';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { GirviListView } from './GirviListView';
import { SchemeListView } from './SchemeListView';
import { DailyAccountsView } from './DailyAccountsView';
import { getDailyAccountsCustomerCount } from '../services/dailyAccountsDb';

export type CustomerSearchScope = 'name_acc' | 'name' | 'account' | 'mobile';

interface CustomersViewProps {
  customers: Customer[];
  isArchiveView?: boolean;
  archiveSubTab?: ArchiveSubTab;
  onArchiveSubTabChange?: (subTab: ArchiveSubTab) => void;
  language: Language;
  syncStatus?: SyncStatus;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  searchScope?: CustomerSearchScope;
  viewMode?: ColorNoteViewMode;
  sortOption?: ColorNoteSortOption;
  onlyFollowups?: boolean;
  selectedColorFilter?: ColorNoteColor | 'all';
  onColorFilterChange?: (color: ColorNoteColor | 'all') => void;
  onSelectCustomer: (customer: Customer) => void;
  onAddNewCustomer: () => void;
  onCallCustomer: (customer: Customer) => void;
  onTogglePin: (customerId: string) => void;
  onToggleArchive: (customerId: string) => void;
  onToggleSecondaryList?: (customerId: string) => void;
  onDeleteCustomer: (customerId: string) => void;
  onOpenReminder: (customer: Customer) => void;
  onUpdateCustomer?: (customer: Customer) => void;
  onViewHistory?: (customer: Customer) => void;
  todayKey?: string;
  girviItems?: GirviItem[];
  focusGirviItemId?: string | null;
  onClearFocusGirviItem?: () => void;
  onSaveGirviItem?: (item: GirviItem) => void;
  onDeleteGirviItem?: (itemId: string) => void;
  onAddGirviInterest?: (itemId: string, payment: GirviInterestPayment) => void;
  onDeleteGirviInterest?: (itemId: string, paymentId: string) => void;
  onCloseGirviItem?: (itemId: string, closedAmountPaid: number, closedDate: string) => void;
  onReopenGirviItem?: (itemId: string) => void;
  onSetGirviReminder?: (itemId: string, reminderDate: string, reminderNote: string) => void;
  schemeItems?: SchemeItem[];
  focusSchemeItemId?: string | null;
  onClearFocusSchemeItem?: () => void;
  onSaveSchemeItem?: (item: SchemeItem) => void;
  onDeleteSchemeItem?: (itemId: string) => void;
  onAddSchemePayment?: (itemId: string, payment: SchemePayment) => void;
  onDeleteSchemePayment?: (itemId: string, paymentId: string) => void;
  onCloseSchemeItem?: (itemId: string, finalAmountPaid: number, closedDate: string) => void;
  onReopenSchemeItem?: (itemId: string) => void;
  onSetSchemeReminder?: (itemId: string, reminderDate: string, reminderNote: string) => void;
}

function matchesSearchScope(
  customer: Customer,
  rawQuery: string,
  scope: CustomerSearchScope
): boolean {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return true;

  const nameLower = (customer.name || '').toLowerCase();
  const accLower = (customer.accountNumber || '').toLowerCase();
  const accAlnum = accLower.replace(/[^a-z0-9]/g, '');
  const qAlnum = q.replace(/[^a-z0-9]/g, '');
  const mobileLower = (customer.mobile || '').toLowerCase();
  const cleanMobile = mobileLower.replace(/\D/g, '');
  const digitsOnlyQ = q.replace(/\D/g, '');

  if (scope === 'name') {
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => nameLower.includes(tok));
  }

  if (scope === 'account') {
    return (
      accLower.includes(q) ||
      (qAlnum.length > 0 && accAlnum.includes(qAlnum))
    );
  }

  if (scope === 'mobile') {
    return (
      mobileLower.includes(q) ||
      (digitsOnlyQ.length > 0 && cleanMobile.includes(digitsOnlyQ))
    );
  }

  // 'name_acc': Match by Customer Name OR Account Number
  if (
    nameLower.includes(q) ||
    accLower.includes(q) ||
    (qAlnum.length > 0 && accAlnum.includes(qAlnum))
  ) {
    return true;
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    return tokens.every((tok) => {
      const tokAlnum = tok.replace(/[^a-z0-9]/g, '');
      return (
        nameLower.includes(tok) ||
        accLower.includes(tok) ||
        (tokAlnum.length > 0 && accAlnum.includes(tokAlnum))
      );
    });
  }

  return false;
}

function getSearchRelevanceRank(customer: Customer, rawQuery: string): number {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return 10;

  const nameLower = (customer.name || '').toLowerCase();
  const accLower = (customer.accountNumber || '').toLowerCase();
  const accAlnum = accLower.replace(/[^a-z0-9]/g, '');
  const qAlnum = q.replace(/[^a-z0-9]/g, '');
  const mobileDigits = (customer.mobile || '').replace(/\D/g, '');
  const qDigits = q.replace(/\D/g, '');

  if (accLower === q || (qAlnum.length > 0 && accAlnum === qAlnum)) return 0;
  if (nameLower === q) return 1;
  if (qDigits.length > 0 && mobileDigits === qDigits) return 2;
  if (accLower.startsWith(q) || (qAlnum.length > 0 && accAlnum.startsWith(qAlnum))) return 3;
  if (nameLower.startsWith(q)) return 4;
  if (nameLower.includes(q)) return 5;
  if (accLower.includes(q) || (qDigits.length > 0 && mobileDigits.includes(qDigits))) return 6;
  return 7;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  isArchiveView = false,
  archiveSubTab: externalArchiveSubTab,
  onArchiveSubTabChange,
  language,
  syncStatus = 'idle',
  searchQuery: externalSearchQuery,
  onSearchQueryChange,
  searchScope: externalSearchScope,
  viewMode: externalViewMode,
  sortOption: externalSortOption,
  onlyFollowups: externalOnlyFollowups = false,
  selectedColorFilter: externalColorFilter,
  onColorFilterChange,
  onSelectCustomer,
  onAddNewCustomer,
  onCallCustomer,
  onTogglePin: _onTogglePin,
  onToggleArchive,
  onToggleSecondaryList,
  onDeleteCustomer: _onDeleteCustomer,
  onOpenReminder,
  onUpdateCustomer: _onUpdateCustomer,
  onViewHistory: _onViewHistory,
  todayKey,
  girviItems = [],
  focusGirviItemId,
  onClearFocusGirviItem,
  onSaveGirviItem,
  onDeleteGirviItem,
  onAddGirviInterest,
  onDeleteGirviInterest,
  onCloseGirviItem,
  onReopenGirviItem,
  onSetGirviReminder,
  schemeItems = [],
  focusSchemeItemId,
  onClearFocusSchemeItem,
  onSaveSchemeItem,
  onDeleteSchemeItem,
  onAddSchemePayment,
  onDeleteSchemePayment,
  onCloseSchemeItem,
  onReopenSchemeItem,
  onSetSchemeReminder,
}) => {
  const t = translations[language];
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [internalQuery, setInternalQuery] = useState('');
  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : internalQuery;
  const setSearchQuery = (val: string) => {
    if (onSearchQueryChange) {
      onSearchQueryChange(val);
    } else {
      setInternalQuery(val);
    }
  };

  const searchScope: CustomerSearchScope = (() => {
    if (externalSearchScope) return externalSearchScope;
    try {
      const saved = localStorage.getItem('hani_crm_search_scope');
      if (
        saved === 'name_acc' ||
        saved === 'name' ||
        saved === 'account' ||
        saved === 'mobile'
      ) {
        return saved;
      }
    } catch {}
    return 'name_acc';
  })();
  const onlyFollowups = externalOnlyFollowups;

  // ColorNote Display Settings State
  const viewMode: ColorNoteViewMode = (() => {
    if (externalViewMode) return externalViewMode;
    try {
      const saved = localStorage.getItem('hani_crm_view_mode');
      if (saved === 'grid' || saved === 'list' || saved === 'compact') return saved;
    } catch {}
    return 'list';
  })();

  const sortOption: ColorNoteSortOption = (() => {
    if (externalSortOption) return externalSortOption;
    try {
      const saved = localStorage.getItem('hani_crm_sort_option');
      if (
        saved === 'id_serial' ||
        saved === 'newest' ||
        saved === 'oldest' ||
        saved === 'alphabetical' ||
        saved === 'modified' ||
        saved === 'color' ||
        saved === 'reminder'
      )
        return saved;
    } catch {}
    return 'newest';
  })();

  const [internalColorFilter, setInternalColorFilter] = useState<ColorNoteColor | 'all'>('all');

  const selectedColorFilter =
    externalColorFilter !== undefined ? externalColorFilter : internalColorFilter;
  const setSelectedColorFilter = (color: ColorNoteColor | 'all') => {
    if (onColorFilterChange) {
      onColorFilterChange(color);
    } else {
      setInternalColorFilter(color);
    }
  };

  // Press '/' anywhere outside form fields to jump straight to the Global Search Bar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const active = document.activeElement;
        const tag = active?.tagName.toLowerCase();
        if (
          tag !== 'input' &&
          tag !== 'textarea' &&
          tag !== 'select' &&
          searchInputRef.current
        ) {
          e.preventDefault();
          searchInputRef.current.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [internalArchiveSubTab, setInternalArchiveSubTab] = useState<ArchiveSubTab>('archived');
  const archiveSubTab = externalArchiveSubTab ?? internalArchiveSubTab;
  const setArchiveSubTab = (tab: ArchiveSubTab) => {
    if (onArchiveSubTabChange) {
      onArchiveSubTabChange(tab);
    } else {
      setInternalArchiveSubTab(tab);
    }
  };

  const archivedOnlyCount = useMemo(
    () => customers.filter((c) => Boolean(c.isArchived) && !c.isSecondaryList).length,
    [customers]
  );

  const [dailyAccountsCount, setDailyAccountsCount] = useState(0);

  useEffect(() => {
    if (!isArchiveView) return;
    let active = true;
    getDailyAccountsCustomerCount()
      .then((count) => {
        if (active) setDailyAccountsCount(count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isArchiveView]);

  const isArchivedOnlyTab = isArchiveView && archiveSubTab === 'archived';
  const isSecondaryArchiveTab = isArchiveView && archiveSubTab === 'secondary';
  const isGirviArchiveTab = isArchiveView && archiveSubTab === 'girvi';
  const isSchemeArchiveTab = isArchiveView && archiveSubTab === 'scheme';
  const hideCustomerSearchBar =
    isGirviArchiveTab || isSchemeArchiveTab || isSecondaryArchiveTab;
  const resolvedTodayKey = todayKey || new Date().toISOString().slice(0, 10);

  const scopedCustomers = useMemo(
    () =>
      customers.filter((c) => {
        if (!isArchiveView) {
          return !c.isArchived && !c.isSecondaryList;
        }
        if (archiveSubTab === 'girvi' || archiveSubTab === 'scheme') {
          return false;
        }
        if (archiveSubTab === 'secondary') {
          return Boolean(c.isSecondaryList) && !c.isArchived;
        }
        return Boolean(c.isArchived) && !c.isSecondaryList;
      }),
    [customers, isArchiveView, archiveSubTab]
  );

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const sortCustomers = (list: Customer[]) => {
    return [...list].sort((a, b) => {
      // Searching always uses relevance rank first
      if (isSearching) {
        const rankDiff =
          getSearchRelevanceRank(a, trimmedQuery) -
          getSearchRelevanceRank(b, trimmedQuery);
        if (rankDiff !== 0) return rankDiff;
      }

      if (sortOption === 'id_serial') {
        const rawA = (a.accountNumber || '').trim();
        const rawB = (b.accountNumber || '').trim();
        if (rawA && !rawB) return -1;
        if (!rawA && rawB) return 1;
        if (rawA && rawB) {
          const normA = rawA.replace(/^id[\s\-_:]*/i, '').trim() || rawA;
          const normB = rawB.replace(/^id[\s\-_:]*/i, '').trim() || rawB;
          const numCmp = normA.localeCompare(normB, 'en', {
            numeric: true,
            sensitivity: 'base',
          });
          if (numCmp !== 0) return numCmp;
          if (rawA !== rawB) {
            return rawA.localeCompare(rawB, 'en', {
              numeric: true,
              sensitivity: 'base',
            });
          }
        }
        const nameDiff = a.name.localeCompare(b.name, undefined, {
          sensitivity: 'base',
        });
        if (nameDiff !== 0) return nameDiff;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }

      if (sortOption === 'newest') {
        const diff =
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }

      if (sortOption === 'oldest') {
        const diff =
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }

      if (sortOption === 'alphabetical') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }

      if (sortOption === 'color') {
        const colorOrder = ALL_COLORS.indexOf(a.color || 'yellow') - ALL_COLORS.indexOf(b.color || 'yellow');
        if (colorOrder !== 0) return colorOrder;
      }

      if (sortOption === 'reminder') {
        if (a.reminderAt && !b.reminderAt) return -1;
        if (!a.reminderAt && b.reminderAt) return 1;
        if (a.reminderAt && b.reminderAt) {
          return new Date(a.reminderAt).getTime() - new Date(b.reminderAt).getTime();
        }
      }

      // Default ('modified'): Sort by updatedAt / createdAt descending
      return (
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
      );
    });
  };

  const filteredCustomers = useMemo(() => {
    const matched = scopedCustomers.filter((c) => {
      // Follow-ups filter
      if (!isSearching && !isArchiveView && onlyFollowups && !c.reminderAt) {
        return false;
      }
      // Color note filter
      if (selectedColorFilter !== 'all' && c.color !== selectedColorFilter) {
        return false;
      }
      // Search query filter
      if (isSearching && !matchesSearchScope(c, trimmedQuery, searchScope)) {
        return false;
      }
      return true;
    });
    return sortCustomers(matched);
  }, [
    scopedCustomers,
    trimmedQuery,
    isSearching,
    searchScope,
    onlyFollowups,
    selectedColorFilter,
    sortOption,
    isArchiveView,
  ]);

  // Global search across Archived customers removed (Archive menu removed)
  const archivedSearchMatches: Customer[] = [];

  const highlightName = searchScope === 'name_acc' || searchScope === 'name';
  const highlightAcc = searchScope === 'name_acc' || searchScope === 'account';
  const highlightMobile = searchScope === 'mobile';
  const nameHighlightClass =
    'bg-yellow-300 text-slate-950 font-black rounded-[4px] px-0.5 ring-1 ring-amber-600/80 shadow-[0_1px_0_rgba(180,83,9,0.45)] box-decoration-clone';

  const getDynamicAcNoClass = (
    accountNumber: string,
    variant: 'list' | 'grid' | 'compact'
  ): string => {
    const len = accountNumber.trim().length;
    if (variant === 'list') {
      if (len <= 5) return 'text-[clamp(0.95rem,3.6vw,1.25rem)]';
      if (len <= 9) return 'text-[clamp(0.85rem,3.1vw,1.1rem)]';
      return 'text-xs sm:text-sm';
    }
    if (variant === 'grid') {
      if (len <= 6) return 'text-[clamp(0.8rem,3vw,1rem)]';
      return 'text-[11px] sm:text-xs';
    }
    if (len <= 6) return 'text-[clamp(0.85rem,3.1vw,1.0625rem)]';
    return 'text-xs sm:text-sm';
  };

  // ----------------------------------------------------
  // RENDER MODES (1. List View, 2. Grid View, 3. Compact View)
  // ----------------------------------------------------

  // MODE 1: Standard ColorNote Detailed List Card
  const renderListTile = (c: Customer) => {
    const palette = COLORNOTE_PALETTES[c.color] || COLORNOTE_PALETTES.yellow;
    const reminderStatus = getReminderStatus(c.reminderAt);

    return (
      <div
        key={c.id}
        onClick={() => onSelectCustomer(c)}
        className={`colornote-card rounded-2xl border ${palette.border} ${palette.bg} px-3.5 sm:px-4 py-3 cursor-pointer space-y-2 transition-all hover:shadow-xs uppercase font-bold`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="font-black uppercase text-base sm:text-lg text-black tracking-tight truncate leading-snug">
              {highlightName ? (
                <HighlightText
                  text={c.name}
                  query={searchQuery}
                  highlightClassName={nameHighlightClass}
                />
              ) : (
                c.name
              )}
            </h3>
            {c.address && (
              <p className="text-xs font-extrabold uppercase text-slate-900 truncate mt-0.5">
                {c.address}
              </p>
            )}
          </div>

          {c.accountNumber && (
            <span className="inline-flex items-baseline px-2.5 py-1 rounded-xl bg-white text-black border border-black/20 shadow-2xs shrink-0 uppercase">
              <span
                className={`font-mono font-black uppercase tracking-wider tabular-nums leading-none text-black ${getDynamicAcNoClass(
                  c.accountNumber,
                  'list'
                )}`}
              >
                ID-
                {highlightAcc ? (
                  <HighlightText
                    text={c.accountNumber}
                    query={searchQuery}
                    isNumericCode
                  />
                ) : (
                  c.accountNumber
                )}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-950 font-extrabold uppercase truncate">
              <span className="font-mono font-extrabold text-slate-950 tabular-nums">
                {highlightMobile ? (
                  <HighlightText text={c.mobile} query={searchQuery} isPhone />
                ) : (
                  c.mobile
                )}
              </span>
            </div>

            {c.notes && (
              <p className="text-xs font-extrabold uppercase text-slate-900 truncate">
                {c.notes}
              </p>
            )}

            {c.reminderAt && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenReminder(c);
                }}
                className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase pt-0.5 ${
                  reminderStatus === 'overdue'
                    ? 'text-rose-700'
                    : reminderStatus === 'today'
                    ? 'text-[#1A73E8]'
                    : 'text-slate-900'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums font-extrabold">
                  {formatReminderLabel(c.reminderAt, language)}
                </span>
                {c.reminderNote && (
                  <span className="text-slate-900 font-extrabold truncate max-w-[140px] sm:max-w-[220px]">
                    — {c.reminderNote}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isArchivedOnlyTab && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleArchive(c.id);
                }}
                className="p-2 rounded-xl bg-amber-950/10 hover:bg-emerald-600 hover:text-white text-slate-900 border border-black/10 shadow-xs active:scale-95 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center"
                title={t.unarchiveCustomer}
                aria-label={t.unarchiveCustomer}
              >
                <ArchiveRestore className="w-4 h-4" />
              </button>
            )}

            {isSecondaryArchiveTab && onToggleSecondaryList && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSecondaryList(c.id);
                }}
                className="p-2 rounded-xl bg-amber-950/10 hover:bg-sky-600 hover:text-white text-slate-900 border border-black/10 shadow-xs active:scale-95 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center"
                title={language === 'te' ? 'ప్రధాన లిస్ట్‌కు మార్చండి' : 'Move to Main List'}
                aria-label={language === 'te' ? 'ప్రధాన లిస్ట్‌కు మార్చండి' : 'Move to Main List'}
              >
                <FolderOutput className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenReminder(c);
              }}
              className={`p-2 rounded-xl transition-all active:scale-95 min-h-[38px] min-w-[38px] flex items-center justify-center ${
                c.reminderAt
                  ? reminderStatus === 'overdue'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-[#1A73E8] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#1A73E8] hover:bg-black/5 bg-white/70 border border-black/10'
              }`}
              title={t.setFollowupReminder}
            >
              {c.reminderAt ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </button>

            {c.mobile && c.mobile.trim().length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCallCustomer(c);
                }}
                className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs active:scale-95 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center"
                title={`${t.callNow}: ${c.mobile}`}
              >
                <PhoneCall className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // MODE 2: ColorNote 2-Column Colored Card Grid View
  const renderGridTile = (c: Customer) => {
    const palette = COLORNOTE_PALETTES[c.color] || COLORNOTE_PALETTES.yellow;
    const reminderStatus = getReminderStatus(c.reminderAt);

    return (
      <div
        key={c.id}
        onClick={() => onSelectCustomer(c)}
        className={`colornote-card rounded-2xl border ${palette.border} ${palette.bg} overflow-hidden cursor-pointer flex flex-col justify-between min-h-[148px] transition-all hover:shadow-xs uppercase font-bold`}
      >
        {/* Top ColorNote Header Strip */}
        <div
          className={`${palette.header} px-3 py-2 flex items-center justify-between gap-1.5 border-b ${palette.border}`}
        >
          <span className="inline-flex items-baseline px-2 py-0.5 rounded-lg bg-white text-black border border-black/20 shadow-2xs shrink-0 max-w-full truncate">
            <span
              className={`font-mono font-black uppercase tracking-wider tabular-nums leading-none text-black ${getDynamicAcNoClass(
                c.accountNumber || '—',
                'grid'
              )}`}
            >
              {c.accountNumber ? (
                <>
                  ID-
                  {highlightAcc ? (
                    <HighlightText
                      text={c.accountNumber}
                      query={searchQuery}
                      isNumericCode
                    />
                  ) : (
                    c.accountNumber
                  )}
                </>
              ) : (
                'ID-'
              )}
            </span>
          </span>

          {c.reminderAt && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenReminder(c);
              }}
              className={`p-1 rounded-lg shrink-0 ${
                reminderStatus === 'overdue'
                  ? 'bg-rose-600 text-white'
                  : 'bg-[#1A73E8] text-white'
              }`}
              title={formatReminderLabel(c.reminderAt, language)}
            >
              <BellRing className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-3 py-2.5 space-y-1 flex-1 min-w-0">
          <h3 className="font-black uppercase text-sm text-black tracking-tight line-clamp-2 leading-snug">
            {highlightName ? (
              <HighlightText
                text={c.name}
                query={searchQuery}
                highlightClassName={nameHighlightClass}
              />
            ) : (
              c.name
            )}
          </h3>

          {c.address && (
            <p className="text-[11px] font-extrabold uppercase text-slate-900 truncate">
              {c.address}
            </p>
          )}

          <p className="font-mono text-xs font-extrabold text-slate-950 tabular-nums truncate">
            {highlightMobile ? (
              <HighlightText text={c.mobile} query={searchQuery} isPhone />
            ) : (
              c.mobile
            )}
          </p>


          {c.notes && (
            <p className="text-[11px] font-extrabold uppercase text-slate-900 line-clamp-2 leading-snug">
              {c.notes}
            </p>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-1.5">
          {c.reminderAt ? (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase truncate ${
                reminderStatus === 'overdue'
                  ? 'text-rose-700'
                  : reminderStatus === 'today'
                  ? 'text-[#1A73E8]'
                  : 'text-slate-900'
              }`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span className="truncate tabular-nums">
                {formatReminderLabel(c.reminderAt, language)}
              </span>
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenReminder(c);
              }}
              className="p-1.5 rounded-lg text-slate-600 hover:text-[#1A73E8] bg-white/70 border border-black/10 flex items-center justify-center"
              title={t.setFollowupReminder}
            >
              <Bell className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {isArchivedOnlyTab && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleArchive(c.id);
                }}
                className="p-1.5 rounded-lg bg-amber-950/10 hover:bg-emerald-600 hover:text-white text-slate-900 border border-black/10 flex items-center justify-center"
                title={t.unarchiveCustomer}
                aria-label={t.unarchiveCustomer}
              >
                <ArchiveRestore className="w-3.5 h-3.5" />
              </button>
            )}
            {isSecondaryArchiveTab && onToggleSecondaryList && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSecondaryList(c.id);
                }}
                className="p-1.5 rounded-lg bg-amber-950/10 hover:bg-sky-600 hover:text-white text-slate-900 border border-black/10 flex items-center justify-center"
                title={language === 'te' ? 'ప్రధాన లిస్ట్‌కు మార్చండి' : 'Move to Main List'}
                aria-label={language === 'te' ? 'ప్రధాన లిస్ట్‌కు మార్చండి' : 'Move to Main List'}
              >
                <FolderOutput className="w-3.5 h-3.5" />
              </button>
            )}
            {c.mobile && c.mobile.trim().length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCallCustomer(c);
                }}
                className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs active:scale-95 transition-all flex items-center justify-center"
                title={`${t.callNow}: ${c.mobile}`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // MODE 3: ColorNote Compact Single-Line Row View
  const renderCompactTile = (c: Customer) => {
    const palette = COLORNOTE_PALETTES[c.color] || COLORNOTE_PALETTES.yellow;
    const reminderStatus = getReminderStatus(c.reminderAt);

    return (
      <div
        key={c.id}
        onClick={() => onSelectCustomer(c)}
        className="colornote-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 cursor-pointer flex items-center justify-between gap-2.5 transition-all hover:bg-slate-50 dark:hover:bg-slate-800/80 uppercase font-bold"
      >
        {/* Left Color Accent Bar & Customer Details */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`w-2.5 h-8 rounded-full shrink-0 border ${palette.border} ${palette.bg}`}
            title={`Color: ${c.color}`}
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-black uppercase text-sm sm:text-base text-slate-900 dark:text-white truncate leading-snug">
                {highlightName ? (
                  <HighlightText
                    text={c.name}
                    query={searchQuery}
                    highlightClassName={nameHighlightClass}
                  />
                ) : (
                  c.name
                )}
              </h3>
              {c.accountNumber && (
                <span className="inline-flex items-baseline px-2 py-0.5 rounded-lg bg-white text-black border border-black/20 shadow-2xs shrink-0 uppercase">
                  <span
                    className={`font-mono font-black uppercase tracking-wider tabular-nums leading-none text-black ${getDynamicAcNoClass(
                      c.accountNumber,
                      'compact'
                    )}`}
                  >
                    ID-
                    {highlightAcc ? (
                      <HighlightText
                        text={c.accountNumber}
                        query={searchQuery}
                        isNumericCode
                      />
                    ) : (
                      c.accountNumber
                    )}
                  </span>
                </span>
              )}
            </div>

            {c.address && (
              <p className="text-[11px] font-extrabold uppercase text-slate-800 dark:text-slate-200 truncate mt-0.5">
                {c.address}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold uppercase text-slate-800 dark:text-slate-200 mt-0.5">
              <span className="font-mono font-extrabold text-slate-950 dark:text-slate-100 tabular-nums">
                {highlightMobile ? (
                  <HighlightText text={c.mobile} query={searchQuery} isPhone />
                ) : (
                  c.mobile
                )}
              </span>
              {c.notes && (
                <span className="text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 truncate">
                  {c.notes}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {isArchivedOnlyTab && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleArchive(c.id);
              }}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-800 dark:bg-slate-800 dark:text-slate-200 min-h-[34px] min-w-[34px] flex items-center justify-center transition-colors"
              title={t.unarchiveCustomer}
              aria-label={t.unarchiveCustomer}
            >
              <ArchiveRestore className="w-3.5 h-3.5" />
            </button>
          )}

          {isSecondaryArchiveTab && onToggleSecondaryList && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSecondaryList(c.id);
              }}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-sky-600 hover:text-white text-slate-800 dark:bg-slate-800 dark:text-slate-200 min-h-[34px] min-w-[34px] flex items-center justify-center transition-colors"
              title={language === 'te' ? 'ప్రధాన లిస్ట్‌కు మార్చండి' : 'Move to Main List'}
              aria-label={language === 'te' ? 'ప్రధాన లిస్ట్‌కు మార్చండి' : 'Move to Main List'}
            >
              <FolderOutput className="w-3.5 h-3.5" />
            </button>
          )}

          {c.reminderAt && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenReminder(c);
              }}
              className={`p-1.5 rounded-lg min-h-[34px] min-w-[34px] flex items-center justify-center ${
                reminderStatus === 'overdue'
                  ? 'bg-rose-600 text-white'
                  : 'bg-[#1A73E8] text-white'
              }`}
              title={formatReminderLabel(c.reminderAt, language)}
            >
              <BellRing className="w-3.5 h-3.5" />
            </button>
          )}

          {c.mobile && c.mobile.trim().length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCallCustomer(c);
              }}
              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white min-h-[34px] min-w-[34px] flex items-center justify-center"
              title={`${t.callNow}: ${c.mobile}`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderTileByMode = (c: Customer) => {
    return viewMode === 'grid'
      ? renderGridTile(c)
      : viewMode === 'compact'
      ? renderCompactTile(c)
      : renderListTile(c);
  };

  const activeSearchPlaceholder =
    searchScope === 'name'
      ? language === 'te'
        ? 'పేరుతో వెతకండి...'
        : 'Search by Customer Name...'
      : searchScope === 'account'
      ? language === 'te'
        ? 'ID నంబర్‌తో వెతకండి...'
        : 'Search by ID Number...'
      : searchScope === 'mobile'
      ? language === 'te'
        ? 'మొబైల్ నంబర్‌తో వెతకండి...'
        : 'Search by Mobile Number...'
      : t.globalSearchPlaceholder;

  const totalMatchesCount = filteredCustomers.length + archivedSearchMatches.length;

  return (
    <div className="pb-28 relative space-y-2.5">
      {/* Sticky Top Customer Search Bar (hidden on Girvi & Scheme tabs which have their own lookup bar) */}
      <div
        data-no-tab-swipe
        className="sticky top-0 z-20 bg-[#FCEEF2]/95 dark:bg-slate-950/95 backdrop-blur-md pt-2.5 pb-2 -mx-3 px-3 sm:-mx-5 sm:px-5 border-b border-[#F4D3DF] dark:border-slate-800/80 space-y-2"
      >
        {!hideCustomerSearchBar && (
          <>
            <SearchCustomerPreview
              query={searchQuery}
              matches={[...filteredCustomers, ...archivedSearchMatches]}
              language={language}
              onSelectCustomer={onSelectCustomer}
            />

            <div
              onClick={() => searchInputRef.current?.focus()}
              className="flex items-center gap-2.5 px-2.5 py-1.5 min-h-[50px] bg-white dark:bg-slate-900 border-2 border-slate-200/90 dark:border-slate-700/90 rounded-2xl shadow-sm focus-within:border-amber-500 dark:focus-within:border-amber-400 focus-within:ring-4 focus-within:ring-amber-500/15 transition-all cursor-text"
            >
              <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-slate-800 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Search className="w-4 h-4 stroke-[2.5]" />
              </span>

              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={activeSearchPlaceholder}
                aria-label={activeSearchPlaceholder}
                autoComplete="off"
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent py-1.5 text-[15px] font-semibold text-slate-900 dark:text-white placeholder:font-medium placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden [&::-webkit-search-cancel-button]:hidden"
              />

              <div className="flex items-center gap-1.5 shrink-0">
                <SyncStatusBadge status={syncStatus} language={language} />

                {isSearching ? (
                  <>
                    <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-xl bg-amber-500 text-slate-950 tabular-nums">
                      {totalMatchesCount}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
                      title={language === 'te' ? 'క్లియర్' : 'Clear'}
                      aria-label={language === 'te' ? 'క్లియర్' : 'Clear'}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <kbd className="hidden sm:inline-flex items-center justify-center px-2 py-0.5 text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
                      /
                    </kbd>
                    <span
                      className="font-mono text-[11px] font-extrabold px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums"
                      title={isArchiveView ? t.archivedCustomers : t.customers}
                    >
                      {selectedColorFilter !== 'all' || onlyFollowups
                        ? `${filteredCustomers.length}/${scopedCustomers.length}`
                        : scopedCustomers.length}
                    </span>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {/* Archive Sub-Tabs: Archived, Separate List, Girvi List, Scheme List */}
        {isArchiveView && (
          <div className="flex items-center gap-1.5">
            <div className="flex-1 grid grid-cols-4 gap-1 sm:gap-1.5 p-1 bg-slate-200/80 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setArchiveSubTab('archived')}
                className={`py-1.5 sm:py-2 px-1 sm:px-2.5 rounded-xl text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all min-h-[42px] sm:min-h-[40px] min-w-0 ${
                  archiveSubTab === 'archived'
                    ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1">
                  <Archive className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden font-mono text-[10px] px-1 py-0 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 tabular-nums">
                    {archivedOnlyCount}
                  </span>
                </span>
                <span className="truncate max-w-full leading-tight">
                  {language === 'te' ? 'ఆర్కైవ్' : 'Archived'}
                </span>
                <span className="hidden sm:inline font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                  {archivedOnlyCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setArchiveSubTab('secondary')}
                className={`py-1.5 sm:py-2 px-1 sm:px-2.5 rounded-xl text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all min-h-[42px] sm:min-h-[40px] min-w-0 ${
                  archiveSubTab === 'secondary'
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span
                    className={`sm:hidden font-mono text-[10px] px-1 py-0 rounded tabular-nums ${
                      archiveSubTab === 'secondary'
                        ? 'bg-amber-400/20 dark:bg-slate-950/15 text-amber-200 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {dailyAccountsCount}
                  </span>
                </span>
                <span className="truncate max-w-full leading-tight">
                  {language === 'te' ? 'ఖాతాలు' : 'Accounts'}
                </span>
                <span
                  className={`hidden sm:inline font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                    archiveSubTab === 'secondary'
                      ? 'bg-amber-400/20 dark:bg-slate-950/15 text-amber-200 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {dailyAccountsCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setArchiveSubTab('girvi')}
                className={`py-1.5 sm:py-2 px-1 sm:px-2.5 rounded-xl text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all min-h-[42px] sm:min-h-[40px] min-w-0 ${
                  archiveSubTab === 'girvi'
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1">
                  <Landmark className="w-3.5 h-3.5 shrink-0" />
                  <span
                    className={`sm:hidden font-mono text-[10px] px-1 py-0 rounded tabular-nums ${
                      archiveSubTab === 'girvi'
                        ? 'bg-amber-400/20 dark:bg-slate-950/15 text-amber-200 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {girviItems.length}
                  </span>
                </span>
                <span className="truncate max-w-full leading-tight">
                  {language === 'te' ? 'గిర్వీ' : 'Girvi'}
                </span>
                <span
                  className={`hidden sm:inline font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                    archiveSubTab === 'girvi'
                      ? 'bg-amber-400/20 dark:bg-slate-950/15 text-amber-200 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {girviItems.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setArchiveSubTab('scheme')}
                className={`py-1.5 sm:py-2 px-1 sm:px-2.5 rounded-xl text-[10px] sm:text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all min-h-[42px] sm:min-h-[40px] min-w-0 ${
                  archiveSubTab === 'scheme'
                    ? 'bg-slate-900 dark:bg-amber-400 text-amber-300 dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1">
                  <PiggyBank className="w-3.5 h-3.5 shrink-0" />
                  <span
                    className={`sm:hidden font-mono text-[10px] px-1 py-0 rounded tabular-nums ${
                      archiveSubTab === 'scheme'
                        ? 'bg-amber-400/20 dark:bg-slate-950/15 text-amber-200 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {schemeItems.length}
                  </span>
                </span>
                <span className="truncate max-w-full leading-tight">
                  {language === 'te' ? 'స్కీమ్' : 'Scheme'}
                </span>
                <span
                  className={`hidden sm:inline font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                    archiveSubTab === 'scheme'
                      ? 'bg-amber-400/20 dark:bg-slate-950/15 text-amber-200 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {schemeItems.length}
                </span>
              </button>
            </div>

            {hideCustomerSearchBar && syncStatus !== 'idle' && (
              <div className="shrink-0">
                <SyncStatusBadge status={syncStatus} language={language} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Daily Customer Accounts (replaces Separate List), Girvi List, Scheme List, OR Customer Tiles */}
      {isSecondaryArchiveTab ? (
        <DailyAccountsView
          language={language}
          todayKey={resolvedTodayKey}
          onCountChange={setDailyAccountsCount}
        />
      ) : isGirviArchiveTab ? (
        <GirviListView
          items={girviItems}
          language={language}
          todayKey={resolvedTodayKey}
          focusItemId={focusGirviItemId}
          onClearFocusItem={onClearFocusGirviItem}
          onSaveItem={(item) => onSaveGirviItem?.(item)}
          onDeleteItem={(itemId) => onDeleteGirviItem?.(itemId)}
          onAddInterestPayment={(itemId, payment) =>
            onAddGirviInterest?.(itemId, payment)
          }
          onDeleteInterestPayment={(itemId, paymentId) =>
            onDeleteGirviInterest?.(itemId, paymentId)
          }
          onCloseItem={(itemId, closedAmountPaid, closedDate) =>
            onCloseGirviItem?.(itemId, closedAmountPaid, closedDate)
          }
          onReopenItem={(itemId) => onReopenGirviItem?.(itemId)}
          onSetReminder={onSetGirviReminder}
        />
      ) : isSchemeArchiveTab ? (
        <SchemeListView
          items={schemeItems}
          customers={customers}
          language={language}
          todayKey={resolvedTodayKey}
          focusItemId={focusSchemeItemId}
          onClearFocusItem={onClearFocusSchemeItem}
          onSaveItem={(item) => onSaveSchemeItem?.(item)}
          onDeleteItem={(itemId) => onDeleteSchemeItem?.(itemId)}
          onAddPayment={(itemId, payment) => onAddSchemePayment?.(itemId, payment)}
          onDeletePayment={(itemId, paymentId) =>
            onDeleteSchemePayment?.(itemId, paymentId)
          }
          onCloseItem={(itemId, finalAmountPaid, closedDate) =>
            onCloseSchemeItem?.(itemId, finalAmountPaid, closedDate)
          }
          onReopenItem={(itemId) => onReopenSchemeItem?.(itemId)}
          onSetReminder={onSetSchemeReminder}
        />
      ) : (
      <div>
        {filteredCustomers.length === 0 && archivedSearchMatches.length === 0 ? (
          isSearching ? (
            <EmptyState
              type="search"
              language={language}
              searchQuery={searchQuery}
              onAction={onAddNewCustomer}
            />
          ) : isArchiveView ? (
            <EmptyState
              type="archive"
              language={language}
            />
          ) : selectedColorFilter !== 'all' ? (
            <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 text-center border border-slate-200 dark:border-slate-700 space-y-3 max-w-md mx-auto">
              <Filter className="w-8 h-8 text-amber-500 mx-auto" />
              <h4 className="font-bold text-slate-800 dark:text-white text-sm">
                {language === 'te'
                  ? 'ఎంచుకున్న రంగులో కస్టమర్లు ఎవరూ లేరు'
                  : 'No customers found with this color'}
              </h4>
              <button
                type="button"
                onClick={() => setSelectedColorFilter('all')}
                className="px-4 py-2 bg-slate-900 text-amber-300 font-bold text-xs rounded-xl hover:bg-slate-800 transition-colors"
              >
                {language === 'te'
                  ? 'అన్ని రంగులు చూపించు'
                  : 'Show All Colors'}
              </button>
            </div>
          ) : (
            <EmptyState
              type="customers"
              language={language}
              onAction={onAddNewCustomer}
            />
          )
        ) : (
          <div className="space-y-4">
            {filteredCustomers.length > 0 && (
              <div
                className={
                  viewMode === 'grid'
                    ? 'grid grid-cols-2 gap-2.5 sm:gap-3'
                    : 'space-y-2.5'
                }
              >
                {filteredCustomers.map((c) => renderTileByMode(c))}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
