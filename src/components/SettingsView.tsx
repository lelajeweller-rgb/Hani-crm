import React, { useMemo, useRef, useState } from 'react';
import {
  Languages,
  ArrowLeft,
  ArrowRight,
  Users,
  BellRing,
  PhoneOutgoing,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  LayoutGrid,
  List,
  AlignJustify,
  Check,
  AlertTriangle,
  FileSpreadsheet,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  RefreshCw,
  TrendingUp,
  DatabaseBackup,
  Search,
  ArrowUpDown,
  Archive,
  Share2,
  Loader2,
} from 'lucide-react';
import {
  ActiveTab,
  ColorNoteColor,
  ColorNoteSortOption,
  ColorNoteViewMode,
  Customer,
  DailyBalanceEntry,
  DailyCallQueue,
  DueListItem,
  FullDatabaseBackup,
  GirviItem,
  Language,
  LedgerEntry,
  SchemeItem,
  ShopSettings,
} from '../types';
import { translations } from '../i18n/translations';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { CustomerSearchScope } from './CustomersView';
import { exportCustomersToExcel } from '../utils/customerExcelExport';
import {
  canUseNativeOrWebShare,
  downloadFileBlob,
  getDownloadErrorMessage,
} from '../utils/fileDownload';
import { getReminderStatus } from './ReminderSheetModal';
import { useFirebaseAuth } from './FirebaseProvider';
import { ALL_COLORS } from '../utils/customerCategories';
import { ColorNoteColorFilterCard } from './ColorNoteColorFilterCard';
import { PWAInstallButton } from './PWAInstallButton';
import {
  getNotificationPermissionStatus,
  hasAndroidNotificationBridge,
  isRunningInIframe,
  requestReminderNotificationPermission,
  sendTestMobileNotification,
  unlockAudioEngine,
  NotificationPermState,
} from '../utils/reminderAlarm';

interface SettingsViewProps {
  settings: ShopSettings;
  language: Language;
  syncStatus?: SyncStatus;
  activeCount: number;
  archivedCount: number;
  followupsCount: number;
  todayCalledCount: number;
  todayTotalQueue: number;
  customers: Customer[];
  ledgerEntries?: LedgerEntry[];
  dueListItems?: DueListItem[];
  dailyBalanceEntries?: DailyBalanceEntry[];
  girviItems?: GirviItem[];
  schemeItems?: SchemeItem[];
  dailyQueue?: DailyCallQueue;
  selectedColorFilter?: ColorNoteColor | 'all';
  onColorFilterChange?: (color: ColorNoteColor | 'all') => void;
  searchScope?: CustomerSearchScope;
  onSearchScopeChange?: (scope: CustomerSearchScope) => void;
  viewMode?: ColorNoteViewMode;
  onViewModeChange?: (mode: ColorNoteViewMode) => void;
  sortOption?: ColorNoteSortOption;
  onSortOptionChange?: (opt: ColorNoteSortOption) => void;
  onlyFollowups?: boolean;
  onOnlyFollowupsChange?: (only: boolean) => void;
  onLanguageChange: (lang: Language) => void;
  onUpdateSettings: (partial: Partial<ShopSettings>) => void;
  onTestSound: () => void;
  onTestAlarmPopup?: () => void;
  onRestoreCustomers: (restored: Customer[]) => void;
  onRestoreFullBackup?: (backup: Partial<FullDatabaseBackup>) => void;
  onLoadSampleData: () => void;
  onClearAllData: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onBackToTodayCalls: () => void;
  cloudSyncError?: string | null;
  onSyncNow?: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  language,
  syncStatus = 'idle',
  activeCount,
  archivedCount,
  followupsCount,
  todayCalledCount,
  todayTotalQueue,
  customers,
  ledgerEntries = [],
  dueListItems = [],
  dailyBalanceEntries = [],
  girviItems = [],
  schemeItems = [],
  dailyQueue,
  selectedColorFilter = 'all',
  onColorFilterChange,
  searchScope = 'name_acc',
  onSearchScopeChange,
  viewMode: externalViewMode,
  onViewModeChange,
  sortOption: externalSortOption,
  onSortOptionChange,
  onlyFollowups = false,
  onOnlyFollowupsChange,
  onLanguageChange,
  onUpdateSettings,
  onTestSound,
  onTestAlarmPopup,
  onRestoreCustomers,
  onRestoreFullBackup,
  onLoadSampleData,
  onClearAllData,
  onNavigateTab,
  onBackToTodayCalls,
  cloudSyncError = null,
  onSyncNow,
}) => {
  const {
    user,
    authReady,
    authLoading,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
  } = useFirebaseAuth();
  const [manualSyncing, setManualSyncing] = useState(false);
  const t = translations[language];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [internalViewMode, setInternalViewMode] = useState<ColorNoteViewMode>(() => {
    try {
      const saved = localStorage.getItem('hani_crm_view_mode');
      if (saved === 'grid' || saved === 'list' || saved === 'compact') return saved;
    } catch {}
    return 'list';
  });
  const defaultViewMode = externalViewMode ?? internalViewMode;

  const [internalSortOption, setInternalSortOption] = useState<ColorNoteSortOption>(() => {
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
      ) {
        return saved;
      }
    } catch {}
    return 'newest';
  });
  const currentSortOption = externalSortOption ?? internalSortOption;

  const [statusMsg, setStatusMsg] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const [exportBusy, setExportBusy] = useState<'all' | 'today' | 'backup' | null>(null);
  const shareSupported = canUseNativeOrWebShare();

  const [confirmAction, setConfirmAction] = useState<'sample' | 'clear' | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermState>(() =>
    getNotificationPermissionStatus()
  );
  const inIframe = isRunningInIframe() && !hasAndroidNotificationBridge();

  const currentTheme = settings.theme === 'dark' ? 'dark' : 'light';
  const soundEnabled = settings.soundEnabled !== false;

  const handleRequestNotifications = async () => {
    void unlockAudioEngine();
    const res = await requestReminderNotificationPermission();
    setNotifPermission(res);
    if (res === 'granted') {
      setStatusMsg({
        text:
          language === 'te'
            ? 'రిమైండర్ నోటిఫికేషన్‌లు ఆన్ చేయబడ్డాయి!'
            : 'Reminder notifications enabled!',
        tone: 'success',
      });
      window.setTimeout(() => setStatusMsg(null), 3200);
    } else if (res === 'denied') {
      setStatusMsg({
        text:
          language === 'te'
            ? 'బ్రౌజర్ సెట్టింగ్స్‌లో నోటిఫికేషన్‌లు బ్లాక్ చేయబడ్డాయి.'
            : 'Notifications are blocked in browser settings.',
        tone: 'error',
      });
      window.setTimeout(() => setStatusMsg(null), 3200);
    }
  };

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.isArchived),
    [customers]
  );

  const colorCounts = useMemo(() => {
    const counts: Record<string, number> = { all: activeCustomers.length };
    for (const color of ALL_COLORS) {
      counts[color] = 0;
    }
    for (const c of activeCustomers) {
      const colorKey = c.color || 'yellow';
      counts[colorKey] = (counts[colorKey] || 0) + 1;
    }
    return counts;
  }, [activeCustomers]);

  const totalCallsCount = useMemo(() => {
    let total = 0;
    for (const c of customers) {
      const historyDates = new Set<string>();
      for (const entry of c.callHistory || []) {
        total += 1;
        const dt = new Date(entry.calledAt);
        if (!Number.isNaN(dt.getTime())) {
          const y = dt.getFullYear();
          const m = String(dt.getMonth() + 1).padStart(2, '0');
          const d = String(dt.getDate()).padStart(2, '0');
          historyDates.add(`${y}-${m}-${d}`);
        }
      }
      const dateSet = new Set<string>(c.calledDates || []);
      if (c.lastCalledDate) dateSet.add(c.lastCalledDate);
      for (const key of dateSet) {
        if (!historyDates.has(key)) total += 1;
      }
    }
    return total;
  }, [customers]);

  const showNotice = (text: string, tone: 'success' | 'error' = 'success') => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setStatusMsg({ text, tone });
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMsg(null);
      statusTimerRef.current = null;
    }, 4000);
  };

  const handleViewModeChange = (mode: ColorNoteViewMode) => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
    try {
      localStorage.setItem('hani_crm_view_mode', mode);
    } catch {}
    showNotice(
      language === 'te'
        ? 'డిస్ప్లే మోడ్ అప్‌డేట్ చేయబడింది'
        : 'Default view mode updated'
    );
  };

  const handleSortOptionChange = (opt: ColorNoteSortOption) => {
    setInternalSortOption(opt);
    onSortOptionChange?.(opt);
    try {
      localStorage.setItem('hani_crm_sort_option', opt);
    } catch {}
    showNotice(
      language === 'te'
        ? 'సార్ట్ ఆర్డర్ అప్‌డేట్ చేయబడింది'
        : 'Customer sort order updated'
    );
  };

  const handleQuickBackup = async () => {
    if (exportBusy) return;
    setExportBusy('backup');
    try {
      const now = new Date();
      let storedViewMode: string | null = null;
      let storedSortOption: string | null = null;
      try {
        storedViewMode = localStorage.getItem('hani_crm_view_mode');
        storedSortOption = localStorage.getItem('hani_crm_sort_option');
      } catch {
        // Ignore storage errors
      }

      const resolvedQueue: DailyCallQueue = dailyQueue || {
        date: now.toISOString().slice(0, 10),
        customerIds: [],
      };

      const payload: FullDatabaseBackup = {
        schemaVersion: 2,
        app: 'Customer Follow-up CRM',
        exportedAt: now.toISOString(),
        counts: {
          customers: customers.length,
          ledgerEntries: ledgerEntries.length,
          dueListItems: dueListItems.length,
          dailyBalanceEntries: dailyBalanceEntries.length,
          girviItems: girviItems.length,
          schemeItems: schemeItems.length,
          dailyQueue: resolvedQueue.customerIds.length,
        },
        customers,
        ledgerEntries,
        dueListItems,
        dailyBalanceEntries,
        girviItems,
        schemeItems,
        dailyQueue: resolvedQueue,
        settings,
        uiPreferences: {
          viewMode: storedViewMode,
          sortOption: storedSortOption,
        },
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
        now.getHours()
      )}-${pad(now.getMinutes())}`;
      const result = await downloadFileBlob(
        blob,
        `crm_quick_backup_${stamp}.json`,
        'application/json'
      );
      if (result.ok) {
        showNotice(
          result.method === 'capacitor-documents' && result.savedLocation
            ? `${t.quickBackupSaved} (${result.savedLocation})`
            : t.quickBackupSaved
        );
      } else {
        const errMsg = getDownloadErrorMessage(result, language);
        if (errMsg) showNotice(errMsg, 'error');
      }
    } catch {
      showNotice(
        language === 'te' ? 'బ్యాకప్ డౌన్‌లోడ్ విఫలమైంది' : 'Quick backup failed',
        'error'
      );
    } finally {
      setExportBusy(null);
    }
  };

  const todaysFollowupCustomers = useMemo(
    () =>
      activeCustomers.filter((c) => {
        const status = getReminderStatus(c.reminderAt);
        return status === 'today' || status === 'overdue';
      }),
    [activeCustomers]
  );

  const formatExportSuccess = (
    count: number,
    isToday: boolean,
    method: string | undefined,
    savedLocation: string | undefined
  ) => {
    const savedSuffix =
      method === 'capacitor-documents' && savedLocation ? ` (${savedLocation})` : '';
    const shared = method === 'capacitor-share' || method === 'web-share';
    if (language === 'te') {
      if (isToday) {
        return shared
          ? `ఈరోజు ఫాలో-అప్ (${count}) Excel ఫైల్ షేర్/సేవ్ చేయబడింది!`
          : `ఈరోజు ఫాలో-అప్ (${count}) Excel ఫైల్ డౌన్‌లోడ్ అయింది!${savedSuffix}`;
      }
      return shared
        ? `${count} కస్టమర్ల Excel (.xlsx) ఫైల్ షేర్/సేవ్ చేయబడింది!`
        : `${count} కస్టమర్ల Excel (.xlsx) ఫైల్ డౌన్‌లోడ్ అయింది!${savedSuffix}`;
    }
    if (isToday) {
      return shared
        ? `Ready to save/share ${count} today's follow-ups (.xlsx)!`
        : `Exported ${count} today's follow-ups to Excel (.xlsx)!${savedSuffix}`;
    }
    return shared
      ? `Ready to save/share ${count} customers (.xlsx)!`
      : `Exported ${count} customers to Excel (.xlsx)!${savedSuffix}`;
  };

  const handleDownloadExcel = async (preferShare = false) => {
    if (exportBusy) return;
    if (customers.length === 0) {
      showNotice(
        language === 'te'
          ? 'ఎగుమతి చేయడానికి కస్టమర్ రికార్డులు లేవు.'
          : 'No customer records available to export.',
        'error'
      );
      return;
    }
    setExportBusy('all');
    try {
      const result = await exportCustomersToExcel(
        customers,
        language,
        'customers_export',
        { preferShare }
      );
      if (result.ok) {
        showNotice(
          formatExportSuccess(customers.length, false, result.method, result.savedLocation)
        );
      } else {
        const errMsg = getDownloadErrorMessage(result, language);
        if (errMsg) showNotice(errMsg, 'error');
      }
    } catch {
      showNotice(
        language === 'te' ? 'Excel ఎగుమతి విఫలమైంది' : 'Excel export failed',
        'error'
      );
    } finally {
      setExportBusy(null);
    }
  };

  const handleDownloadTodayFollowupsExcel = async (preferShare = false) => {
    if (exportBusy) return;
    if (todaysFollowupCustomers.length === 0) {
      showNotice(
        language === 'te'
          ? 'ఈరోజు పెండింగ్ ఫాలో-అప్ కస్టమర్లు ఎవరూ లేరు.'
          : 'No customers due for follow-up today.',
        'error'
      );
      return;
    }
    setExportBusy('today');
    try {
      const result = await exportCustomersToExcel(
        todaysFollowupCustomers,
        language,
        'todays_followups',
        { preferShare }
      );
      if (result.ok) {
        showNotice(
          formatExportSuccess(
            todaysFollowupCustomers.length,
            true,
            result.method,
            result.savedLocation
          )
        );
      } else {
        const errMsg = getDownloadErrorMessage(result, language);
        if (errMsg) showNotice(errMsg, 'error');
      }
    } catch {
      showNotice(
        language === 'te' ? 'Excel ఎగుమతి విఫలమైంది' : 'Excel export failed',
        'error'
      );
    } finally {
      setExportBusy(null);
    }
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result || '{}'));
        const list = Array.isArray(raw) ? raw : raw?.customers;
        if (!Array.isArray(list)) {
          throw new Error('Invalid format');
        }

        const hasFullCollections =
          !Array.isArray(raw) &&
          raw &&
          typeof raw === 'object' &&
          (Array.isArray(raw.ledgerEntries) ||
            Array.isArray(raw.dueListItems) ||
            Array.isArray(raw.dailyBalanceEntries) ||
            Array.isArray(raw.girviItems) ||
            Array.isArray(raw.schemeItems) ||
            Boolean(raw.settings) ||
            Boolean(raw.dailyQueue));

        if (hasFullCollections && onRestoreFullBackup) {
          onRestoreFullBackup(raw as Partial<FullDatabaseBackup>);
          showNotice(t.restoreFullSuccess);
        } else {
          onRestoreCustomers(list);
          showNotice(
            language === 'te'
              ? `${list.length} కస్టమర్ రికార్డులు రీస్టోర్ అయ్యాయి!`
              : `Restored ${list.length} customer records!`
          );
        }
      } catch {
        showNotice(
          language === 'te'
            ? 'చెల్లని బ్యాకప్ ఫైల్. దయచేసి సరైన JSON ఎంచుకోండి.'
            : 'Invalid backup file. Please select a valid JSON backup.',
          'error'
        );
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="pb-28 pt-3 space-y-4">
      {/* Settings Header Bar */}
      <div className="bg-slate-900 text-white rounded-2xl px-4 py-3.5 flex items-center justify-between gap-2 shadow-xs">
        <div className="min-w-0">
          <h2 className="font-extrabold text-base sm:text-lg tracking-tight">
            {t.settings}
          </h2>
          <p className="text-xs text-slate-400 truncate">
            {language === 'te'
              ? 'అన్ని సెట్టింగ్‌లు & డేటా నిర్వహణ'
              : 'All Preferences & Data Management'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <SyncStatusBadge status={syncStatus} language={language} variant="dark" />
          <button
            type="button"
            onClick={() => onNavigateTab('customers')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition-colors min-h-[38px] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.customers}</span>
          </button>
        </div>
      </div>

      {/* Inline Status Notice */}
      {statusMsg && (
        <div
          className={`rounded-2xl px-4 py-2.5 text-xs font-bold flex items-center gap-2 border ${
            statusMsg.tone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900'
              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
          }`}
        >
          {statusMsg.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Total Summary Overview Tiles (3 Clean Navigation Tiles) */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigateTab('customers')}
          className="bg-amber-50 dark:bg-slate-900 border border-amber-200 dark:border-slate-800 rounded-2xl p-3.5 text-left hover:shadow-xs active:scale-[0.98] transition-all"
        >
          <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 mb-1">
            <Users className="w-4 h-4" />
            <span className="font-mono text-lg font-extrabold text-slate-950 dark:text-white tabular-nums">
              {activeCount}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 truncate">
            {t.totalCustomers}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('calendar')}
          className="bg-sky-50 dark:bg-slate-900 border border-sky-200 dark:border-slate-800 rounded-2xl p-3.5 text-left hover:shadow-xs active:scale-[0.98] transition-all"
        >
          <div className="flex items-center justify-between text-sky-700 dark:text-sky-400 mb-1">
            <BellRing className="w-4 h-4" />
            <span className="font-mono text-lg font-extrabold text-slate-950 dark:text-white tabular-nums">
              {followupsCount}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 truncate">
            {t.calendar}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('archive')}
          className="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-left hover:shadow-xs active:scale-[0.98] transition-all"
        >
          <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 mb-1">
            <Archive className="w-4 h-4" />
            <span className="font-mono text-lg font-extrabold text-slate-950 dark:text-white tabular-nums">
              {archivedCount}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 truncate">
            {t.archive}
          </p>
        </button>
      </div>

      {/* Total Settings Tiles Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Cloud Sync & Google Sign-In Tile (Full width on mobile & desktop grid) */}
        <div className="sm:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              {user ? (
                <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span>
                {language === 'te' ? 'క్లౌడ్ సింక్ (Firebase)' : 'Cloud Sync (Firebase)'}
              </span>
            </div>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                user
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {!authReady
                ? language === 'te'
                  ? 'లోడ్ అవుతోంది...'
                  : 'Checking...'
                : user
                ? language === 'te'
                  ? 'కనెక్ట్ అయింది'
                  : 'Connected'
                : language === 'te'
                ? 'ఆఫ్‌లైన్ మాత్రమే'
                : 'Local Only'}
            </span>
          </div>

          {user ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 object-cover"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-amber-500 text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {user.displayName || 'Google Account'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {onSyncNow && (
                  <button
                    type="button"
                    disabled={manualSyncing || authLoading}
                    onClick={async () => {
                      setManualSyncing(true);
                      try {
                        await onSyncNow();
                        showNotice(
                          language === 'te'
                            ? 'క్లౌడ్ డేటా సింక్ పూర్తయింది!'
                            : 'Synced with Firebase Cloud!'
                        );
                      } catch {
                        showNotice(
                          language === 'te'
                            ? 'క్లౌడ్ సింక్ విఫలమైంది'
                            : 'Cloud sync failed',
                          'error'
                        );
                      } finally {
                        setManualSyncing(false);
                      }
                    }}
                    className="py-2 px-3 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors min-h-[38px] flex items-center gap-1.5"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${manualSyncing ? 'animate-spin' : ''}`}
                    />
                    <span>{language === 'te' ? 'ఇప్పుడే సింక్' : 'Sync Now'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void signOutUser()}
                  className="py-2 px-3 rounded-xl font-bold text-xs bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-slate-200 dark:border-slate-700 transition-colors min-h-[38px] flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{language === 'te' ? 'సైన్ అవుట్' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/70 dark:bg-slate-800/60 border border-amber-200/80 dark:border-slate-700/80 rounded-xl p-3">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {language === 'te'
                  ? 'మీ కస్టమర్ డేటాను సురక్షితంగా క్లౌడ్‌లో సేవ్ చేయడానికి మరియు ఇతర పరికరాల్లో సింక్ చేయడానికి Google తో సైన్ ఇన్ చేయండి.'
                  : 'Sign in with Google to securely back up your customer records in Firebase Cloud and sync across devices.'}
              </p>
              <button
                type="button"
                disabled={!authReady || authLoading}
                onClick={() => {
                  clearAuthError();
                  void signInWithGoogle();
                }}
                className="py-2.5 px-4 rounded-xl font-extrabold text-xs bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-600 text-amber-300 dark:text-slate-950 disabled:opacity-60 transition-colors min-h-[40px] flex items-center justify-center gap-2 shrink-0"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>
                  {authLoading
                    ? language === 'te'
                      ? 'సైన్ ఇన్ అవుతోంది...'
                      : 'Signing in...'
                    : language === 'te'
                    ? 'Google తో సైన్ ఇన్'
                    : 'Sign in with Google'}
                </span>
              </button>
            </div>
          )}

          {(authError || cloudSyncError) && (
            <div className="rounded-xl px-3 py-2 text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="break-words">{authError || cloudSyncError}</span>
            </div>
          )}
        </div>

        {/* Tile 1: Language Setting */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
            <Languages className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.languageSetting}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onLanguageChange('te')}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[42px] ${
                language === 'te'
                  ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {t.teluguLang}
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[42px] ${
                language === 'en'
                  ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {t.englishLang}
            </button>
          </div>
        </div>

        {/* Tile 2: Theme / Dark Mode */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
            {currentTheme === 'dark' ? (
              <Moon className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Sun className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{language === 'te' ? 'థీమ్ (Theme)' : 'Appearance'}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[42px] flex items-center justify-center gap-1.5 ${
                currentTheme === 'light'
                  ? 'bg-slate-900 text-amber-300 border-slate-900'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>{language === 'te' ? 'లైట్' : 'Light'}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[42px] flex items-center justify-center gap-1.5 ${
                currentTheme === 'dark'
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>{language === 'te' ? 'డార్క్' : 'Dark'}</span>
            </button>
          </div>
        </div>

        {/* Tile 3: Default Customer Display Mode */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
            <LayoutGrid className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{language === 'te' ? 'కార్డ్ డిస్ప్లే మోడ్' : 'Customer View Layout'}</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => handleViewModeChange('list')}
              className={`py-2 px-2 rounded-xl font-bold text-xs border transition-colors min-h-[42px] flex items-center justify-center gap-1 ${
                defaultViewMode === 'list'
                  ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="truncate">{language === 'te' ? 'జాబితా' : 'List'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleViewModeChange('grid')}
              className={`py-2 px-2 rounded-xl font-bold text-xs border transition-colors min-h-[42px] flex items-center justify-center gap-1 ${
                defaultViewMode === 'grid'
                  ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="truncate">{language === 'te' ? 'గ్రిడ్' : 'Grid'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleViewModeChange('compact')}
              className={`py-2 px-2 rounded-xl font-bold text-xs border transition-colors min-h-[42px] flex items-center justify-center gap-1 ${
                defaultViewMode === 'compact'
                  ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <AlignJustify className="w-3.5 h-3.5" />
              <span className="truncate">{language === 'te' ? 'సంక్షిప్త' : 'Compact'}</span>
            </button>
          </div>
        </div>

        {/* Tile: Search Option (Name / ID No. / Mobile) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <Search className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{language === 'te' ? 'సెర్చ్ ఆప్షన్' : 'Search Option'}</span>
            </div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {searchScope === 'name_acc'
                ? t.searchScopeNameAcc
                : searchScope === 'name'
                ? t.searchScopeName
                : searchScope === 'account'
                ? t.searchScopeAccount
                : t.searchScopeMobile}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'name_acc', label: t.searchScopeNameAcc },
                { id: 'name', label: t.searchScopeName },
                { id: 'account', label: t.searchScopeAccount },
                { id: 'mobile', label: t.searchScopeMobile },
              ] as { id: CustomerSearchScope; label: string }[]
            ).map((opt) => {
              const active = searchScope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSearchScopeChange?.(opt.id);
                    showNotice(
                      language === 'te'
                        ? `సెర్చ్ ఆప్షన్: ${opt.label}`
                        : `Search option set to ${opt.label}`
                    );
                  }}
                  className={`py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[42px] flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {language === 'te'
              ? 'కస్టమర్ లిస్ట్ సెర్చ్‌లో పేరు, ID నంబర్ లేదా మొబైల్‌లో ఏ వివరాలతో వెతకాలో ఎంచుకోండి.'
              : 'Choose whether customer search matches Name, ID No., or Mobile.'}
          </p>
        </div>

        {/* Tile: Customer Sort Order (Date Added, Name, etc.) & Quick Filter */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <ArrowUpDown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{language === 'te' ? 'సార్ట్ & ఫిల్టర్' : 'Sort Order & Filter'}</span>
            </div>
            {(onlyFollowups || selectedColorFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  onOnlyFollowupsChange?.(false);
                  onColorFilterChange?.('all');
                }}
                className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                {language === 'te' ? 'రిసెట్' : 'Reset'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'id_serial', label: t.sortIdSerial, spanFull: true },
                { id: 'newest', label: t.sortNewest },
                { id: 'oldest', label: t.sortOldest },
                { id: 'alphabetical', label: t.sortName },
                { id: 'modified', label: t.sortModified },
                { id: 'color', label: t.sortColor },
                { id: 'reminder', label: t.sortReminder },
              ] as { id: ColorNoteSortOption; label: string; spanFull?: boolean }[]
            ).map((opt) => {
              const active = currentSortOption === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSortOptionChange(opt.id)}
                  className={`${
                    opt.spanFull ? 'col-span-2' : ''
                  } py-2 px-2.5 rounded-xl font-bold text-xs border transition-colors min-h-[40px] flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-slate-900 text-amber-300 border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {onOnlyFollowupsChange && (
            <button
              type="button"
              onClick={() => onOnlyFollowupsChange(!onlyFollowups)}
              className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[40px] flex items-center justify-between gap-2 ${
                onlyFollowups
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {language === 'te' ? 'ఫాలో-అప్ కస్టమర్లు మాత్రమే' : 'Only Follow-ups Filter'}
                </span>
              </span>
              <span className="font-mono text-[11px] font-extrabold tabular-nums">
                {onlyFollowups ? 'ON' : followupsCount}
              </span>
            </button>
          )}
        </div>

        {/* Tile: Dashboard & Weekly Trends */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t.dashboard}</span>
            </div>
            <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
              {totalCallsCount} {language === 'te' ? 'కాల్స్' : 'calls'}
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.dashboardSubtitle}
          </p>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {t.totalCustomers}
              </div>
              <div className="font-mono text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                {activeCount}
              </div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {t.totalCallsLogged}
              </div>
              <div className="font-mono text-base font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
                {totalCallsCount}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('dashboard')}
            className="w-full py-2.5 px-3 rounded-xl font-extrabold text-xs bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-600 text-amber-300 dark:text-slate-950 transition-colors flex items-center justify-center gap-1.5 min-h-[40px]"
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>
              {language === 'te' ? 'డాష్‌బోర్డ్ చూడండి' : 'Open Dashboard'}
            </span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Tile: ColorNote Color Filter */}
        <ColorNoteColorFilterCard
          language={language}
          colorCounts={colorCounts}
          selectedColorFilter={selectedColorFilter}
          onColorFilterChange={(color) => onColorFilterChange?.(color)}
          onViewCustomers={() => onNavigateTab('customers')}
        />

        {/* Tile 4: Reminder Sound & Chime Test */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span>{language === 'te' ? 'రిమైండర్ సౌండ్' : 'Reminder Alerts'}</span>
            </div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {soundEnabled
                ? language === 'te'
                  ? 'ఆన్'
                  : 'ON'
                : language === 'te'
                ? 'ఆఫ్'
                : 'OFF'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                void unlockAudioEngine();
                onUpdateSettings({ soundEnabled: !soundEnabled });
              }}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs border transition-colors min-h-[42px] ${
                soundEnabled
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {soundEnabled
                ? language === 'te'
                  ? 'సౌండ్ ఆన్'
                  : 'Sound On'
                : language === 'te'
                ? 'సౌండ్ ఆఫ్'
                : 'Muted'}
            </button>

            <button
              type="button"
              onClick={() => {
                void unlockAudioEngine();
                if (onTestAlarmPopup) {
                  onTestAlarmPopup();
                } else {
                  onTestSound();
                }
              }}
              className="py-2.5 px-3 rounded-xl font-bold text-xs bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 transition-colors min-h-[42px]"
            >
              {t.testSound}
            </button>
          </div>

          {/* In-App Alarm Active Banner + Browser Notification Status */}
          <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
              <span className="flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {language === 'te'
                    ? 'యాప్ లోపల రిమైండర్ అలారం'
                    : 'In-App Alarm & Ringing Popup'}
                </span>
              </span>
              <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                {language === 'te' ? 'యాక్టివ్' : 'ACTIVE'}
              </span>
            </div>
            <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/80 leading-snug">
              {inIframe
                ? language === 'te'
                  ? 'ప్రివ్యూ విండో లోపల సౌండ్ & అలారం పాప్-అప్ పనిచేస్తాయి. ఫోన్ నోటిఫికేషన్ కోసం పూర్తి ట్యాబ్‌లో తెరవండి.'
                  : 'Alarm sound & ringing popup work automatically here. Open in full browser tab for lock-screen notifications.'
                : notifPermission === 'granted'
                ? language === 'te'
                  ? 'సౌండ్ అలారం + ఫోన్ నోటిఫికేషన్‌లు రెండూ ఆన్‌లో ఉన్నాయి.'
                  : 'Both in-app ringing alarm and device notifications are enabled.'
                : notifPermission === 'denied'
                ? language === 'te'
                  ? 'యాప్ లోపల అలారం మోగుతుంది. ఫోన్ నోటిఫికేషన్ కావాలంటే బ్రౌజర్ సైట్ సెట్టింగ్స్‌లో Allow చేయండి.'
                  : 'In-app alarm & sound are active. Allow Notifications in browser site settings for background alerts.'
                : language === 'te'
                ? 'రిమైండర్ సమయానికి అలారం సౌండ్ & పాప్-అప్ వస్తాయి.'
                : 'Alarm rings on time when app is open. Enable notifications below for background alerts.'}
            </p>

            {inIframe ? (
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-sky-700 dark:text-sky-400 hover:underline pt-0.5"
              >
                <span>
                  {language === 'te'
                    ? 'పూర్తి యాప్ ట్యాబ్‌లో తెరవండి'
                    : 'Open Full App Tab'}
                </span>
                <ArrowRight className="w-3 h-3" />
              </a>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {notifPermission === 'default' && (
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="flex-1 min-w-[160px] py-2 px-3 rounded-lg font-extrabold text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {language === 'te'
                        ? 'ఫోన్ నోటిఫికేషన్‌లు ఆన్ చేయండి'
                        : 'Enable Device Notifications'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    const status = await sendTestMobileNotification(language);
                    setNotifPermission(getNotificationPermissionStatus());
                    if (status === 'sent') {
                      setStatusMsg({
                        text:
                          language === 'te'
                            ? 'టెస్ట్ మొబైల్ మెసేజ్ పంపబడింది! మీ ఫోన్ నోటిఫికేషన్ బార్ చూడండి.'
                            : 'Test mobile message sent! Check your phone notification bar.',
                        tone: 'success',
                      });
                      window.setTimeout(() => setStatusMsg(null), 3200);
                    } else if (status === 'denied') {
                      setStatusMsg({
                        text:
                          language === 'te'
                            ? 'బ్రౌజర్ సెట్టింగ్స్‌లో నోటిఫికేషన్‌లను Allow చేయండి.'
                            : 'Notifications are blocked in browser settings.',
                        tone: 'error',
                      });
                      window.setTimeout(() => setStatusMsg(null), 3200);
                    }
                  }}
                  className="py-2 px-3 rounded-lg font-extrabold text-xs bg-blue-600 hover:bg-blue-700 text-white transition-colors flex items-center justify-center gap-1.5"
                >
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {language === 'te'
                      ? 'టెస్ట్ ఫోన్ మెసేజ్'
                      : 'Test Phone Message'}
                  </span>
                </button>

                <PWAInstallButton language={language} />
              </div>
            )}
          </div>
        </div>

        {/* Excel Sheet Export Cards (Download + One-Tap Share for Mobile) */}
        <div className="sm:col-span-2 space-y-2.5">
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleDownloadExcel(false)}
              className="flex-1 min-w-0 bg-emerald-50 hover:bg-emerald-100/90 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] shadow-xs disabled:opacity-60"
            >
              <span className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 flex items-center justify-center shrink-0 shadow-xs">
                {exportBusy === 'all' ? (
                  <Loader2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold text-emerald-800 dark:text-emerald-300 truncate">
                  {language === 'te'
                    ? 'కస్టమర్ జాబితా డౌన్‌లోడ్'
                    : 'Download Customer List'}
                </span>
                <span className="block text-xs font-medium text-emerald-700/80 dark:text-emerald-400/80 truncate mt-0.5">
                  {language === 'te'
                    ? `Excel షీట్ • అన్ని కస్టమర్లు (${customers.length})`
                    : `Excel sheet • All customers (${customers.length})`}
                </span>
              </span>
              <Download className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            </button>

            {shareSupported && (
              <button
                type="button"
                disabled={exportBusy !== null}
                onClick={() => void handleDownloadExcel(true)}
                className="px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex flex-col items-center justify-center gap-1 shrink-0 shadow-xs active:scale-[0.98] transition-all disabled:opacity-60"
                title={language === 'te' ? 'షేర్ / సేవ్ చేయి' : 'Share / Save'}
                aria-label={language === 'te' ? 'షేర్ / సేవ్ చేయి' : 'Share / Save'}
              >
                <Share2 className="w-4 h-4" />
                <span>{language === 'te' ? 'షేర్' : 'Share'}</span>
              </button>
            )}
          </div>

          <div className="flex items-stretch gap-2">
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleDownloadTodayFollowupsExcel(false)}
              className="flex-1 min-w-0 bg-emerald-50 hover:bg-emerald-100/90 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] shadow-xs disabled:opacity-60"
            >
              <span className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-800/60 flex items-center justify-center shrink-0 shadow-xs">
                {exportBusy === 'today' ? (
                  <Loader2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold text-emerald-800 dark:text-emerald-300 truncate">
                  {language === 'te'
                    ? 'ఈరోజు ఫాలో-అప్స్ డౌన్‌లోడ్'
                    : "Download Today's Follow-ups"}
                </span>
                <span className="block text-xs font-medium text-emerald-700/80 dark:text-emerald-400/80 truncate mt-0.5">
                  {language === 'te'
                    ? `Excel షీట్ • ఈరోజు పెండింగ్ కస్టమర్లు (${todaysFollowupCustomers.length})`
                    : `Excel sheet • Customers due today (${todaysFollowupCustomers.length})`}
                </span>
              </span>
              <Download className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            </button>

            {shareSupported && (
              <button
                type="button"
                disabled={exportBusy !== null}
                onClick={() => void handleDownloadTodayFollowupsExcel(true)}
                className="px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex flex-col items-center justify-center gap-1 shrink-0 shadow-xs active:scale-[0.98] transition-all disabled:opacity-60"
                title={language === 'te' ? 'షేర్ / సేవ్ చేయి' : 'Share / Save'}
                aria-label={language === 'te' ? 'షేర్ / సేవ్ చేయి' : 'Share / Save'}
              >
                <Share2 className="w-4 h-4" />
                <span>{language === 'te' ? 'షేర్' : 'Share'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Tile 5: Quick Backup & Restore */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <DatabaseBackup className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>{t.dataBackup}</span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {customers.length}{' '}
              {language === 'te' ? 'రికార్డులు' : 'items'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleQuickBackup}
            className="w-full py-3 px-3.5 rounded-xl font-extrabold text-xs bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white transition-all min-h-[44px] flex items-center justify-between gap-2 shadow-xs"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Download className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.quickBackupBtn} (JSON)</span>
            </span>
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/20 text-white shrink-0 tabular-nums">
              {customers.length} {language === 'te' ? 'కస్టమర్లు' : 'customers'}
            </span>
          </button>

          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug">
            {t.quickBackupDesc}
          </p>

          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 px-3 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors min-h-[42px] flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {language === 'te' ? 'బ్యాకప్ రీస్టోర్ (JSON)' : 'Restore Backup (JSON)'}
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />
          </div>
        </div>

        {/* Tile 6: Sample Data & Reset Data */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900 dark:text-white">
              <RotateCcw className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{language === 'te' ? 'డేటా నిర్వహణ' : 'Data Tools'}</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t.offlineDbStatus}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {confirmAction === 'sample' ? (
              <div className="col-span-2 flex items-center gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-2">
                <button
                  type="button"
                  onClick={() => {
                    onLoadSampleData();
                    setConfirmAction(null);
                    showNotice(
                      language === 'te'
                        ? 'నమూనా కస్టమర్ డేటా లోడ్ అయింది!'
                        : 'Sample customer data loaded!'
                    );
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-amber-500 text-slate-950 font-extrabold text-xs min-h-[38px]"
                >
                  {language === 'te' ? 'నిర్ధారించు (లోడ్)' : 'Confirm Load'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="py-2 px-3 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs min-h-[38px]"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('sample')}
                className="py-2.5 px-3 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors min-h-[42px] flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{language === 'te' ? 'డెమో లోడ్' : 'Load Sample'}</span>
              </button>
            )}

            {confirmAction === 'clear' ? (
              <div className="col-span-2 flex items-center gap-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-xl p-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAllData();
                    setConfirmAction(null);
                    showNotice(
                      language === 'te'
                        ? 'మొత్తం కస్టమర్ డేటా తొలగించబడింది.'
                        : 'All customer data cleared.'
                    );
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-rose-600 text-white font-extrabold text-xs min-h-[38px]"
                >
                  {language === 'te' ? 'అన్నీ తొలగించు' : 'Confirm Clear All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="py-2 px-3 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs min-h-[38px]"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('clear')}
                className="py-2.5 px-3 rounded-xl font-bold text-xs bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 transition-colors min-h-[42px] flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.clearAllData}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Fixed Bottom Toast so Download/Error feedback is always visible on mobile */}
      {statusMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-3 right-3 bottom-24 z-50 max-w-md mx-auto rounded-2xl px-4 py-3 text-xs font-bold flex items-center gap-2 shadow-xl border ${
            statusMsg.tone === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 dark:bg-emerald-600 text-white border-slate-800 dark:border-emerald-500'
          }`}
        >
          {statusMsg.tone === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{statusMsg.text}</span>
        </div>
      )}
    </div>
  );
};
