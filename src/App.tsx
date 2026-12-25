import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, PhoneCall, Check, Plus } from 'lucide-react';
import {
  ArchiveSubTab,
  Customer,
  ColorNoteColor,
  ColorNoteViewMode,
  ColorNoteSortOption,
  ShopSettings,
  Language,
  ActiveTab,
  CallOutcome,
  CallHistoryEntry,
  LedgerEntry,
  DueListItem,
  DailyBalanceEntry,
  GirviInterestPayment,
  GirviItem,
  SchemeItem,
  SchemePayment,
  FullDatabaseBackup,
} from './types';
import {
  StorageService,
  getTodayDateKey,
  INITIAL_CUSTOMERS,
  isDueOrTodayReminder,
} from './services/storage';
import { translations } from './i18n/translations';
import { CustomersView, CustomerSearchScope } from './components/CustomersView';
import { TodayCallsView } from './components/TodayCallsView';
import { DashboardView } from './components/DashboardView';
import { CalendarView } from './components/CalendarView';
import { SettingsView } from './components/SettingsView';
import { BottomNav, TAB_ORDER } from './components/BottomNav';
import { CustomerFormModal } from './components/CustomerFormModal';
import { CustomerDetailModal } from './components/CustomerDetailModal';
import { ReminderSheetModal, formatReminderLabel } from './components/ReminderSheetModal';
import { ReminderAlarmModal } from './components/ReminderAlarmModal';
import { SyncStatus } from './components/SyncStatusBadge';
import { FirebaseProvider, useFirebaseAuth } from './components/FirebaseProvider';
import {
  getNotificationPermissionStatus,
  hasAndroidNotificationBridge,
  isRunningInIframe,
  markReminderNotifiedInBackground,
  NotificationPermState,
  playAlarmRingOnce,
  requestReminderNotificationPermission,
  setupGlobalAudioUnlock,
  startAlarmLoop,
  stopAlarmLoop,
  syncRemindersToBackground,
  triggerReminderSystemNotification,
  unlockAudioEngine,
} from './utils/reminderAlarm';
import {
  closeGirviItemInCloud,
  closeSchemeItemInCloud,
  deleteCustomerInCloud,
  deleteDueListItemInCloud,
  deleteGirviItemInCloud,
  deleteLedgerEntryInCloud,
  deleteSchemeItemInCloud,
  migrateLocalDailyBalanceToCloudIfEmpty,
  migrateLocalDataToCloudIfEmpty,
  migrateLocalDueListToCloudIfEmpty,
  migrateLocalGirviToCloudIfEmpty,
  migrateLocalLedgerToCloudIfEmpty,
  migrateLocalSchemeToCloudIfEmpty,
  reopenGirviItemInCloud,
  reopenSchemeItemInCloud,
  replaceAllCustomersInCloud,
  replaceAllDailyBalanceEntriesInCloud,
  replaceAllDueListItemsInCloud,
  replaceAllGirviItemsInCloud,
  replaceAllLedgerEntriesInCloud,
  replaceAllSchemeItemsInCloud,
  saveDailyQueueInCloud,
  saveSettingsInCloud,
  subscribeDailyQueue,
  subscribeUserCustomers,
  subscribeUserDailyBalanceEntries,
  subscribeUserDueListItems,
  subscribeUserGirviItems,
  subscribeUserLedgerEntries,
  subscribeUserSchemeItems,
  subscribeUserSettings,
  updateGirviReminderInCloud,
  updateSchemeReminderInCloud,
  upsertCustomerInCloud,
  upsertDueListItemInCloud,
  upsertGirviItemInCloud,
  upsertLedgerEntryInCloud,
  upsertSchemeItemInCloud,
} from './services/firestoreSync';
import { isValidDateKey } from './utils/paymentReminder';

function playReminderChime() {
  void playAlarmRingOnce(true);
}

function CRMWorkspace() {
  const { user, authReady } = useFirebaseAuth();

  const [customers, setCustomers] = useState<Customer[]>(() => StorageService.getCustomers());
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>(() =>
    StorageService.getLedgerEntries()
  );
  const [dueListItems, setDueListItems] = useState<DueListItem[]>(() =>
    StorageService.getDueListItems()
  );
  const [dailyBalanceEntries, setDailyBalanceEntries] = useState<DailyBalanceEntry[]>(() =>
    StorageService.getDailyBalanceEntries()
  );
  const [girviItems, setGirviItems] = useState<GirviItem[]>(() =>
    StorageService.getGirviItems()
  );
  const [schemeItems, setSchemeItems] = useState<SchemeItem[]>(() =>
    StorageService.getSchemeItems()
  );
  const [settings, setSettings] = useState<ShopSettings>(() => StorageService.getSettings());
  const [language, setLanguage] = useState<Language>(() => settings.language || 'te');
  const [activeTab, setActiveTab] = useState<ActiveTab>('customers');
  const [customerSearchQuery, setCustomerSearchQuery] = useState<string>('');
  const [searchScope, setSearchScope] = useState<CustomerSearchScope>(() => {
    try {
      if (localStorage.getItem('hani_crm_stickies_v1')) {
        localStorage.removeItem('hani_crm_stickies_v1');
        if (localStorage.getItem('hani_crm_view_mode') === 'grid') {
          localStorage.setItem('hani_crm_view_mode', 'list');
        }
        if (localStorage.getItem('hani_crm_search_scope') === 'any') {
          localStorage.setItem('hani_crm_search_scope', 'name_acc');
        }
      }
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
  });
  const handleSearchScopeChange = (scope: CustomerSearchScope) => {
    setSearchScope(scope);
    try {
      localStorage.setItem('hani_crm_search_scope', scope);
    } catch {}
  };
  const [viewMode, setViewMode] = useState<ColorNoteViewMode>(() => {
    try {
      const saved = localStorage.getItem('hani_crm_view_mode');
      if (saved === 'grid' || saved === 'list' || saved === 'compact') return saved;
    } catch {}
    return 'list';
  });
  const handleViewModeChange = (mode: ColorNoteViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('hani_crm_view_mode', mode);
    } catch {}
  };
  const [sortOption, setSortOption] = useState<ColorNoteSortOption>(() => {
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
  const handleSortOptionChange = (opt: ColorNoteSortOption) => {
    setSortOption(opt);
    try {
      localStorage.setItem('hani_crm_sort_option', opt);
    } catch {}
  };
  const [onlyFollowups, setOnlyFollowups] = useState(false);
  const [selectedColorFilter, setSelectedColorFilter] = useState<ColorNoteColor | 'all'>('all');
  const [slideDirection, setSlideDirection] = useState<number>(0);
  const [dragOffsetX, setDragOffsetX] = useState<number>(0);

  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const [dailyQueueIds, setDailyQueueIds] = useState<string[]>(() => {
    const initialSettings = StorageService.getSettings();
    return StorageService.getOrInitDailyQueue(
      StorageService.getCustomers(),
      getTodayDateKey(),
      initialSettings.dailyCallGoal
    );
  });

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [defaultReminderAt, setDefaultReminderAt] = useState<string | null>(null);
  const [archiveSubTab, setArchiveSubTab] = useState<ArchiveSubTab>('archived');
  const [focusGirviItemId, setFocusGirviItemId] = useState<string | null>(null);
  const [focusSchemeItemId, setFocusSchemeItemId] = useState<string | null>(null);
  const [formDefaultSecondaryList, setFormDefaultSecondaryList] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [detailInitialMode, setDetailInitialMode] = useState<'note' | 'calls'>('note');
  const [reminderTargetCustomer, setReminderTargetCustomer] = useState<Customer | null>(null);
  const [archiveToast, setArchiveToast] = useState<{
    customerId: string;
    wasArchived: boolean;
  } | null>(null);

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [activeAlarmCustomerId, setActiveAlarmCustomerId] = useState<string | null>(null);
  const [testAlarmPreviewCustomer, setTestAlarmPreviewCustomer] = useState<Customer | null>(null);
  const [isAlarmRinging, setIsAlarmRinging] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermState>(() =>
    getNotificationPermissionStatus()
  );
  const [notifBannerDismissed, setNotifBannerDismissed] = useState<boolean>(false);
  const mountTimeRef = useRef<number>(Date.now());
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  const getDismissedAlarmKeys = (): Set<string> => {
    try {
      const raw = sessionStorage.getItem('hani_crm_dismissed_alarms');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.map(String));
      }
    } catch {}
    return new Set();
  };

  const markAlarmDismissedInSession = (c: Customer | null) => {
    if (!c || !c.reminderAt || c.id === '__test_alarm__') return;
    try {
      const set = getDismissedAlarmKeys();
      set.add(`${c.id}_${c.reminderAt}`);
      sessionStorage.setItem('hani_crm_dismissed_alarms', JSON.stringify(Array.from(set).slice(-50)));
    } catch {}
  };
  const toastTimerRef = useRef<number | null>(null);
  const syncTimersRef = useRef<{ doneTimer?: number; idleTimer?: number }>({});
  const knownCloudCustomerIdsRef = useRef<Set<string>>(new Set());
  const knownCloudLedgerIdsRef = useRef<Set<string>>(new Set());
  const knownCloudDueIdsRef = useRef<Set<string>>(new Set());
  const knownCloudDailyBalIdsRef = useRef<Set<string>>(new Set());
  const knownCloudGirviIdsRef = useRef<Set<string>>(new Set());
  const knownCloudSchemeIdsRef = useRef<Set<string>>(new Set());
  const customersRef = useRef<Customer[]>(customers);
  const ledgerEntriesRef = useRef<LedgerEntry[]>(ledgerEntries);
  const dueListItemsRef = useRef<DueListItem[]>(dueListItems);
  const dailyBalanceEntriesRef = useRef<DailyBalanceEntry[]>(dailyBalanceEntries);
  const girviItemsRef = useRef<GirviItem[]>(girviItems);
  const schemeItemsRef = useRef<SchemeItem[]>(schemeItems);
  const settingsRef = useRef<ShopSettings>(settings);
  const dailyQueueIdsRef = useRef<string[]>(dailyQueueIds);
  const lastCloudQueueSigRef = useRef<string>('');

  customersRef.current = customers;
  ledgerEntriesRef.current = ledgerEntries;
  dueListItemsRef.current = dueListItems;
  dailyBalanceEntriesRef.current = dailyBalanceEntries;
  girviItemsRef.current = girviItems;
  schemeItemsRef.current = schemeItems;
  settingsRef.current = settings;
  dailyQueueIdsRef.current = dailyQueueIds;

  // Touch gesture state for Android ViewPager-style finger swipe between menu tabs
  const touchSwipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    lockedAxis: 'horizontal' | 'vertical' | null;
  } | null>(null);

  const triggerSyncPulse = () => {
    if (syncTimersRef.current.doneTimer) {
      window.clearTimeout(syncTimersRef.current.doneTimer);
    }
    if (syncTimersRef.current.idleTimer) {
      window.clearTimeout(syncTimersRef.current.idleTimer);
    }
    setSyncStatus('syncing');
    syncTimersRef.current.doneTimer = window.setTimeout(() => {
      setSyncStatus('synced');
      syncTimersRef.current.idleTimer = window.setTimeout(() => {
        setSyncStatus('idle');
      }, 1800);
    }, 420);
  };

  const runCloudWrite = async (task: () => Promise<void>) => {
    if (!authReady || !user || !user.emailVerified) return;
    if (syncTimersRef.current.doneTimer) {
      window.clearTimeout(syncTimersRef.current.doneTimer);
    }
    if (syncTimersRef.current.idleTimer) {
      window.clearTimeout(syncTimersRef.current.idleTimer);
    }
    setSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      await task();
      setSyncStatus('synced');
      syncTimersRef.current.idleTimer = window.setTimeout(() => {
        setSyncStatus('idle');
      }, 1800);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.includes('Quota exceeded')) {
        setCloudSyncError(
          'Firestore free daily quota exceeded. Quota resets tomorrow.'
        );
      } else {
        setCloudSyncError('Cloud sync paused: check network or permissions.');
      }
      setSyncStatus('idle');
    }
  };

  const t = translations[language];

  const switchTab = (nextTab: ActiveTab) => {
    if (nextTab === activeTab) return;
    const prevIdx = TAB_ORDER.indexOf(activeTab);
    const nextIdx = TAB_ORDER.indexOf(nextTab);
    if (prevIdx === -1 || nextIdx === -1) {
      setSlideDirection(nextTab === 'calendar' || nextTab === 'dashboard' ? 1 : -1);
    } else {
      setSlideDirection(nextIdx >= prevIdx ? 1 : -1);
    }
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  // Apply dark/light theme class on root element
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Listen to StorageService save events to drive subtle header sync spinner & checkmark
  useEffect(() => {
    const unsubscribe = StorageService.subscribeSave(() => {
      triggerSyncPulse();
    });

    return () => {
      unsubscribe();
      if (syncTimersRef.current.doneTimer) {
        window.clearTimeout(syncTimersRef.current.doneTimer);
      }
      if (syncTimersRef.current.idleTimer) {
        window.clearTimeout(syncTimersRef.current.idleTimer);
      }
    };
  }, []);

  // Attach Firestore realtime listeners once authenticated with a verified Google account
  useEffect(() => {
    if (!authReady || !user) {
      knownCloudCustomerIdsRef.current = new Set();
      knownCloudLedgerIdsRef.current = new Set();
      knownCloudDueIdsRef.current = new Set();
      knownCloudDailyBalIdsRef.current = new Set();
      knownCloudGirviIdsRef.current = new Set();
      knownCloudSchemeIdsRef.current = new Set();
      lastCloudQueueSigRef.current = '';
      setCloudSyncError(null);
      return;
    }

    if (!user.emailVerified) {
      setCloudSyncError('Please verify your Google account email to enable cloud sync.');
      return;
    }

    let cancelled = false;
    let unsubCustomers: (() => void) | null = null;
    let unsubLedger: (() => void) | null = null;
    let unsubDueList: (() => void) | null = null;
    let unsubDailyBalance: (() => void) | null = null;
    let unsubGirvi: (() => void) | null = null;
    let unsubScheme: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;
    let unsubQueue: (() => void) | null = null;

    const handleListenerError = (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Quota exceeded')) {
        setCloudSyncError(
          'Firestore free daily quota exceeded. Quota resets tomorrow.'
        );
      } else {
        setCloudSyncError('Cloud sync error. Local offline storage remains active.');
      }
    };

    const startSync = async () => {
      setSyncStatus('syncing');
      setCloudSyncError(null);
      let migrationFailed = false;
      try {
        await migrateLocalDataToCloudIfEmpty(
          user.uid,
          customersRef.current,
          settingsRef.current,
          {
            date: todayKey,
            customerIds: dailyQueueIdsRef.current,
          }
        );
        await migrateLocalLedgerToCloudIfEmpty(user.uid, ledgerEntriesRef.current);
        await migrateLocalDueListToCloudIfEmpty(user.uid, dueListItemsRef.current);
        await migrateLocalDailyBalanceToCloudIfEmpty(
          user.uid,
          dailyBalanceEntriesRef.current
        );
        await migrateLocalGirviToCloudIfEmpty(user.uid, girviItemsRef.current);
        await migrateLocalSchemeToCloudIfEmpty(user.uid, schemeItemsRef.current);
      } catch (err) {
        migrationFailed = true;
        if (!cancelled) {
          handleListenerError(err);
        }
      }

      if (cancelled) return;

      unsubCustomers = subscribeUserCustomers(
        user.uid,
        (cloudCustomers) => {
          if (cancelled) return;
          if (
            migrationFailed &&
            cloudCustomers.length === 0 &&
            customersRef.current.length > 0
          ) {
            return;
          }
          knownCloudCustomerIdsRef.current = new Set(
            cloudCustomers.map((c) => c.id)
          );
          setCustomers(cloudCustomers);
          StorageService.saveCustomers(cloudCustomers);
          setSelectedCustomer((prev) =>
            prev ? cloudCustomers.find((c) => c.id === prev.id) || null : null
          );
        },
        handleListenerError
      );

      unsubLedger = subscribeUserLedgerEntries(
        user.uid,
        (cloudEntries) => {
          if (cancelled) return;
          knownCloudLedgerIdsRef.current = new Set(cloudEntries.map((e) => e.id));
          setLedgerEntries(cloudEntries);
          StorageService.saveLedgerEntries(cloudEntries);
        },
        handleListenerError
      );

      unsubDueList = subscribeUserDueListItems(
        user.uid,
        (cloudDueItems) => {
          if (cancelled) return;
          knownCloudDueIdsRef.current = new Set(cloudDueItems.map((d) => d.id));
          setDueListItems(cloudDueItems);
          StorageService.saveDueListItems(cloudDueItems);
        },
        handleListenerError
      );

      unsubDailyBalance = subscribeUserDailyBalanceEntries(
        user.uid,
        (cloudBalances) => {
          if (cancelled) return;
          knownCloudDailyBalIdsRef.current = new Set(cloudBalances.map((b) => b.id));
          setDailyBalanceEntries(cloudBalances);
          StorageService.saveDailyBalanceEntries(cloudBalances);
        },
        handleListenerError
      );

      unsubGirvi = subscribeUserGirviItems(
        user.uid,
        (cloudGirvi) => {
          if (cancelled) return;
          if (
            migrationFailed &&
            cloudGirvi.length === 0 &&
            girviItemsRef.current.length > 0
          ) {
            return;
          }
          knownCloudGirviIdsRef.current = new Set(cloudGirvi.map((g) => g.id));
          girviItemsRef.current = cloudGirvi;
          setGirviItems(cloudGirvi);
          StorageService.saveGirviItems(cloudGirvi);
        },
        handleListenerError
      );

      unsubScheme = subscribeUserSchemeItems(
        user.uid,
        (cloudSchemes) => {
          if (cancelled) return;
          if (
            migrationFailed &&
            cloudSchemes.length === 0 &&
            schemeItemsRef.current.length > 0
          ) {
            return;
          }
          knownCloudSchemeIdsRef.current = new Set(cloudSchemes.map((s) => s.id));
          schemeItemsRef.current = cloudSchemes;
          setSchemeItems(cloudSchemes);
          StorageService.saveSchemeItems(cloudSchemes);
        },
        handleListenerError
      );

      unsubSettings = subscribeUserSettings(
        user.uid,
        (cloudSettings) => {
          if (cancelled || !cloudSettings) return;
          const merged: ShopSettings = {
            ...settingsRef.current,
            ...cloudSettings,
          };
          setSettings(merged);
          if (cloudSettings.language) {
            setLanguage(cloudSettings.language);
          }
          StorageService.saveSettings(merged);
        },
        handleListenerError
      );

      unsubQueue = subscribeDailyQueue(
        user.uid,
        todayKey,
        (cloudIds) => {
          if (cancelled || !cloudIds) return;
          const adopted = StorageService.syncBatchFromCloudIds(
            cloudIds,
            customersRef.current,
            todayKey
          );
          if (adopted) {
            const refreshed = StorageService.getOrInitDailyQueue(
              customersRef.current,
              todayKey,
              settingsRef.current.dailyCallGoal
            );
            lastCloudQueueSigRef.current = `${todayKey}:${refreshed.join(',')}`;
            setDailyQueueIds(refreshed);
          }
        },
        handleListenerError
      );
    };

    void startSync();

    return () => {
      cancelled = true;
      unsubCustomers?.();
      unsubLedger?.();
      unsubDueList?.();
      unsubDailyBalance?.();
      unsubGirvi?.();
      unsubScheme?.();
      unsubSettings?.();
      unsubQueue?.();
    };
  }, [authReady, user?.uid, user?.emailVerified, todayKey]);

  // Unlock browser Web Audio on the first user gesture & stop alarm cleanly on unmount
  useEffect(() => {
    const cleanupUnlock = setupGlobalAudioUnlock();
    return () => {
      cleanupUnlock();
      stopAlarmLoop();
    };
  }, []);

  // Check due follow-up reminders & date rollover every 5s + immediately on tab/screen wake
  useEffect(() => {
    const refreshTick = () => {
      setNowTick(Date.now());
      const currentKey = getTodayDateKey();
      setTodayKey((prev) => (prev !== currentKey ? currentKey : prev));
    };

    const interval = window.setInterval(refreshTick, 5000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshTick();
      }
    };
    window.addEventListener('focus', refreshTick);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshTick);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Sync reminders to background Service Worker & IndexedDB whenever reminders or permission change
  useEffect(() => {
    void syncRemindersToBackground(customers, language);
  }, [customers, language, notifPermission]);

  // Open customer card when tapping a mobile reminder notification (URL query or SW postMessage)
  useEffect(() => {
    const openCustomerById = (customerId: string, shouldCall = false) => {
      if (!customerId) return;
      const target = customersRef.current.find((c) => c.id === customerId);
      if (!target) return;
      setActiveTab('customers');
      setDetailInitialMode('note');
      setSelectedCustomer(target);
      if (shouldCall && target.mobile) {
        const cleanDigits = target.mobile.replace(/[^+\d]/g, '');
        if (cleanDigits) {
          window.location.href = `tel:${cleanDigits}`;
        }
      }
    };

    try {
      const params = new URLSearchParams(window.location.search);
      const queryCustId = params.get('customerId');
      if (queryCustId) {
        openCustomerById(queryCustId, false);
        params.delete('customerId');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL errors
    }

    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; customerId?: string }
        | undefined;
      if (!data?.customerId) return;
      if (data.type === 'OPEN_REMINDER_CUSTOMER') {
        openCustomerById(data.customerId, false);
      } else if (data.type === 'CALL_REMINDER_CUSTOMER') {
        openCustomerById(data.customerId, true);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  // Precision timer: wake exactly when the next upcoming reminder hits
  useEffect(() => {
    const now = Date.now();
    let earliestNextTs: number | null = null;
    for (const c of customers) {
      if (c.isArchived || !c.reminderAt) continue;
      const ts = new Date(c.reminderAt).getTime();
      if (!isNaN(ts) && ts > now) {
        if (earliestNextTs === null || ts < earliestNextTs) {
          earliestNextTs = ts;
        }
      }
    }
    if (earliestNextTs === null) return;

    const delayMs = Math.min(24 * 60 * 60 * 1000, Math.max(0, earliestNextTs - now) + 50);
    const timerId = window.setTimeout(() => {
      setNowTick(Date.now());
    }, delayMs);

    return () => window.clearTimeout(timerId);
  }, [customers, nowTick]);

  // Keep daily call queue synced when customers, todayKey, or dailyCallGoal change
  useEffect(() => {
    const syncedIds = StorageService.getOrInitDailyQueue(
      customers,
      todayKey,
      settings.dailyCallGoal
    );
    setDailyQueueIds(syncedIds);
  }, [customers, todayKey, settings.dailyCallGoal]);

  const todayCallCustomers = useMemo(() => {
    const map = new Map(customers.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const queued: Customer[] = [];
    for (const id of dailyQueueIds) {
      const c = map.get(id);
      if (c && !c.isArchived && !c.isSecondaryList && !seen.has(c.id)) {
        seen.add(c.id);
        queued.push(c);
      }
    }
    const extraDue = customers
      .filter(
        (c) =>
          !c.isArchived &&
          !c.isSecondaryList &&
          !seen.has(c.id) &&
          isDueOrTodayReminder(c.reminderAt, todayKey)
      )
      .sort(
        (a, b) =>
          new Date(a.reminderAt || 0).getTime() -
          new Date(b.reminderAt || 0).getTime()
      );
    return [...extraDue, ...queued];
  }, [customers, dailyQueueIds, todayKey]);

  const todayBatchInfo = useMemo(
    () => StorageService.getDailyIdBatchInfo(customers, todayKey),
    [customers, dailyQueueIds, todayKey]
  );

  const todayCalledCount = useMemo(
    () => todayCallCustomers.filter((c) => c.lastCalledDate === todayKey).length,
    [todayCallCustomers, todayKey]
  );

  const duePaymentReminderCount = useMemo(() => {
    let count = 0;
    for (const g of girviItems) {
      if (!g.isClosed && isValidDateKey(g.reminderDate) && g.reminderDate <= todayKey) {
        count += 1;
      }
    }
    for (const s of schemeItems) {
      if (!s.isClosed && isValidDateKey(s.reminderDate) && s.reminderDate <= todayKey) {
        count += 1;
      }
    }
    return count;
  }, [girviItems, schemeItems, todayKey]);

  const dueCustomers = useMemo(() => {
    return customers
      .filter((c) => {
        if (c.isArchived || !c.reminderAt) return false;
        const ts = new Date(c.reminderAt).getTime();
        return !isNaN(ts) && ts <= nowTick;
      })
      .sort(
        (a, b) =>
          new Date(b.reminderAt || 0).getTime() - new Date(a.reminderAt || 0).getTime()
      );
  }, [customers, nowTick]);

  const activeAlarmCustomer = useMemo(
    () => dueCustomers.find((c) => c.id === activeAlarmCustomerId) || null,
    [dueCustomers, activeAlarmCustomerId]
  );

  // Stop alarm loop automatically if the active alarm customer is cleared or resolved elsewhere
  useEffect(() => {
    if (activeAlarmCustomerId && !activeAlarmCustomer) {
      stopAlarmLoop();
      setIsAlarmRinging(false);
      setActiveAlarmCustomerId(null);
    }
  }, [activeAlarmCustomerId, activeAlarmCustomer]);

  // Trigger ringing alarm modal, looping bell sound, vibration, and system notification when a reminder becomes due
  useEffect(() => {
    const dismissedKeys = getDismissedAlarmKeys();
    let newestTriggered: Customer | null = null;
    for (const c of dueCustomers) {
      const key = `${c.id}_${c.reminderAt}`;
      if (notifiedKeysRef.current.has(key) || dismissedKeys.has(key)) continue;

      notifiedKeysRef.current.add(key);
      const ts = new Date(c.reminderAt || 0).getTime();
      // Ring for reminders becoming due during this session (or within last 12 hours if un-dismissed)
      if (!isNaN(ts) && ts >= mountTimeRef.current - 12 * 60 * 60 * 1000) {
        newestTriggered = newestTriggered || c;
        const accPart = c.accountNumber ? ` (ID-${c.accountNumber})` : '';
        const notifTitle = `💬 ${c.name}${accPart}`;
        const defaultMsg =
          language === 'te'
            ? 'కస్టమర్ ఫాలో-అప్ రిమైండర్ సమయం అయింది.'
            : 'Customer follow-up reminder is due now.';
        const notifBody = [
          c.mobile ? `📞 ${c.mobile}` : '',
          c.reminderNote || defaultMsg,
        ]
          .filter(Boolean)
          .join(' — ');
        void triggerReminderSystemNotification(notifTitle, notifBody, key, {
          customerId: c.id,
          mobile: c.mobile,
          language,
        });
        void markReminderNotifiedInBackground(key);
      }
    }

    if (newestTriggered) {
      setTestAlarmPreviewCustomer(null);
      setActiveAlarmCustomerId(newestTriggered.id);
      if (settings.soundEnabled !== false) {
        setIsAlarmRinging(true);
        startAlarmLoop(() => {
          setIsAlarmRinging(false);
        });
      } else {
        setIsAlarmRinging(false);
      }
    }
  }, [dueCustomers, settings.soundEnabled, language, t.accountNoShort]);

  const activeCount = useMemo(
    () => customers.filter((c) => !c.isArchived && !c.isSecondaryList).length,
    [customers]
  );

  const calendarCount = useMemo(
    () => customers.filter((c) => !c.isArchived && Boolean(c.reminderAt)).length,
    [customers]
  );

  const archivedCount = useMemo(
    () =>
      customers.filter(
        (c) =>
          (Boolean(c.isArchived) && !c.isSecondaryList) ||
          (Boolean(c.isSecondaryList) && !c.isArchived)
      ).length +
      girviItems.filter((g) => !g.isClosed).length +
      schemeItems.filter((s) => !s.isClosed).length,
    [customers, girviItems, schemeItems]
  );

  const pendingDueCount = useMemo(
    () => dueListItems.filter((d) => !d.isPaid).length,
    [dueListItems]
  );

  const handleSaveCustomer = (customer: Customer) => {
    const currentList = customersRef.current;
    const exists = currentList.some((c) => c.id === customer.id);
    const updated = exists
      ? currentList.map((c) => (c.id === customer.id ? customer : c))
      : [customer, ...currentList];

    customersRef.current = updated;
    setCustomers(updated);
    StorageService.saveCustomers(updated);

    if (selectedCustomer && selectedCustomer.id === customer.id) {
      setSelectedCustomer(customer);
    }

    if (user?.uid) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, customer, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleSaveReminder = (
    customerId: string,
    reminderAt: string | null,
    reminderNote?: string
  ) => {
    if (reminderAt) {
      const nextKey = `${customerId}_${reminderAt}`;
      notifiedKeysRef.current.delete(nextKey);
      try {
        const set = getDismissedAlarmKeys();
        if (set.delete(nextKey)) {
          sessionStorage.setItem('hani_crm_dismissed_alarms', JSON.stringify(Array.from(set)));
        }
      } catch {}
    }

    const updated = customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            reminderAt,
            reminderNote: reminderNote !== undefined ? reminderNote : c.reminderNote || '',
            updatedAt: new Date().toISOString(),
          }
        : c
    );
    setCustomers(updated);
    StorageService.saveCustomers(updated);
    setNowTick(Date.now());

    const target = updated.find((c) => c.id === customerId) || null;
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(target);
    }

    if (user?.uid && target) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, target, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleTriggerAlarmForCustomer = (c: Customer, isPreview = false) => {
    void unlockAudioEngine();
    if (isPreview) {
      setActiveAlarmCustomerId(null);
      setTestAlarmPreviewCustomer(c);
      const accPart = c.accountNumber ? ` (ID-${c.accountNumber})` : '';
      const notifTitle = `💬 ${c.name}${accPart}`;
      const notifBody = [c.mobile ? `📞 ${c.mobile}` : '', c.reminderNote || '']
        .filter(Boolean)
        .join(' — ');
      void triggerReminderSystemNotification(
        notifTitle,
        notifBody,
        `preview_${Date.now()}`,
        {
          customerId: c.id,
          mobile: c.mobile,
          language,
        }
      );
    } else {
      setTestAlarmPreviewCustomer(null);
      setActiveAlarmCustomerId(c.id);
    }
    if (settings.soundEnabled !== false || isPreview) {
      setIsAlarmRinging(true);
      startAlarmLoop(() => setIsAlarmRinging(false));
    } else {
      setIsAlarmRinging(false);
    }
  };

  const handleTestAlarmPopup = () => {
    if (dueCustomers.length > 0) {
      handleTriggerAlarmForCustomer(dueCustomers[0], false);
      return;
    }
    const sample = customers.find((c) => !c.isArchived && !c.isSecondaryList);
    const previewCustomer: Customer = {
      id: '__test_alarm__',
      name: sample ? sample.name : language === 'te' ? 'టెస్ట్ కస్టమర్' : 'Sample Customer',
      accountNumber: sample?.accountNumber || '101',
      mobile: sample?.mobile || '9848012345',
      address: sample?.address || '',
      notes: '',
      color: 'yellow',
      category: 'regular',
      isPinned: false,
      isArchived: false,
      reminderAt: new Date().toISOString(),
      reminderNote:
        language === 'te'
          ? 'ఇది రిమైండర్ అలారం టెస్ట్ ప్రివ్యూ.'
          : 'This is a live test preview of your reminder alarm.',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    handleTriggerAlarmForCustomer(previewCustomer, true);
  };

  const handleToggleCalledToday = (customerId: string) => {
    const updated = customers.map((c) => {
      if (c.id !== customerId) return c;
      const alreadyCalled = c.lastCalledDate === todayKey;
      const prevDates = new Set(c.calledDates || []);
      if (alreadyCalled) {
        prevDates.delete(todayKey);
      } else {
        prevDates.add(todayKey);
      }
      const datesArr = Array.from(prevDates).sort();
      return {
        ...c,
        lastCalledDate: alreadyCalled ? datesArr[datesArr.length - 1] || null : todayKey,
        calledDates: datesArr,
        updatedAt: new Date().toISOString(),
      };
    });
    setCustomers(updated);
    StorageService.saveCustomers(updated);

    const target = updated.find((c) => c.id === customerId);
    if (user?.uid && target) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, target, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleRefreshNextBatch = () => {
    const goal = settings.dailyCallGoal;
    const finalIds = StorageService.advanceToNextDailyIdBatch(
      customers,
      todayKey,
      goal
    );
    setDailyQueueIds(finalIds);

    if (user?.uid) {
      lastCloudQueueSigRef.current = `${todayKey}:${finalIds.join(',')}`;
      void runCloudWrite(() =>
        saveDailyQueueInCloud(user.uid, { date: todayKey, customerIds: finalIds })
      );
    }
  };

  const handleToggleArchive = (customerId: string, skipToast = false) => {
    const target = customers.find((c) => c.id === customerId);
    if (!target) return;
    const nextArchived = !target.isArchived;

    const updated = customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            isArchived: nextArchived,
            archivedAt: nextArchived ? new Date().toISOString() : null,
            ...(nextArchived ? { isSecondaryList: false } : {}),
            updatedAt: new Date().toISOString(),
          }
        : c
    );

    setCustomers(updated);
    StorageService.saveCustomers(updated);

    const refreshed = updated.find((c) => c.id === customerId) || null;
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(refreshed);
    }

    if (user?.uid && refreshed) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, refreshed, knownCloudCustomerIdsRef.current)
      );
    }

    if (!skipToast) {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setArchiveToast({ customerId, wasArchived: nextArchived });
      toastTimerRef.current = window.setTimeout(() => {
        setArchiveToast(null);
      }, 4500);
    }
  };

  const handleToggleSecondaryList = (customerId: string) => {
    const target = customers.find((c) => c.id === customerId);
    if (!target) return;
    const nextSecondary = !target.isSecondaryList;

    const updated = customers.map((c) =>
      c.id === customerId
        ? {
            ...c,
            isSecondaryList: nextSecondary,
            isArchived: false,
            archivedAt: null,
            updatedAt: new Date().toISOString(),
          }
        : c
    );

    setCustomers(updated);
    StorageService.saveCustomers(updated);

    const refreshed = updated.find((c) => c.id === customerId) || null;
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(refreshed);
    }

    if (user?.uid && refreshed) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, refreshed, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleDeleteCustomer = (customerId: string) => {
    const updated = customers.filter((c) => c.id !== customerId);
    setCustomers(updated);
    StorageService.saveCustomers(updated);
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(null);
    }

    const removedLedger = ledgerEntries.filter((e) => e.customerId === customerId);
    if (removedLedger.length > 0) {
      const nextLedger = ledgerEntries.filter((e) => e.customerId !== customerId);
      setLedgerEntries(nextLedger);
      StorageService.saveLedgerEntries(nextLedger);
    }

    if (user?.uid) {
      void runCloudWrite(async () => {
        await deleteCustomerInCloud(user.uid, customerId);
        for (const le of removedLedger) {
          await deleteLedgerEntryInCloud(user.uid, le.id);
        }
      });
    }
  };

  const handleSaveLedgerEntry = (entry: LedgerEntry) => {
    const exists = ledgerEntries.some((e) => e.id === entry.id);
    const updated = exists
      ? ledgerEntries.map((e) => (e.id === entry.id ? entry : e))
      : [...ledgerEntries, entry];

    setLedgerEntries(updated);
    StorageService.saveLedgerEntries(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        upsertLedgerEntryInCloud(user.uid, entry, knownCloudLedgerIdsRef.current)
      );
    }
  };

  const handleDeleteLedgerEntry = (entryId: string) => {
    const updated = ledgerEntries.filter((e) => e.id !== entryId);
    setLedgerEntries(updated);
    StorageService.saveLedgerEntries(updated);

    if (user?.uid) {
      void runCloudWrite(() => deleteLedgerEntryInCloud(user.uid, entryId));
    }
  };

  const handleSaveDueItem = (item: DueListItem) => {
    const exists = dueListItems.some((d) => d.id === item.id);
    const updated = exists
      ? dueListItems.map((d) => (d.id === item.id ? item : d))
      : [item, ...dueListItems];

    setDueListItems(updated);
    StorageService.saveDueListItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        upsertDueListItemInCloud(user.uid, item, knownCloudDueIdsRef.current)
      );
    }
  };

  const handleToggleDuePaid = (itemId: string) => {
    const nowIso = new Date().toISOString();
    const todayStr = getTodayDateKey();
    const updated = dueListItems.map((d) => {
      if (d.id !== itemId) return d;
      const nextPaid = !d.isPaid;
      return {
        ...d,
        isPaid: nextPaid,
        paidAt: nextPaid ? todayStr : '',
        updatedAt: nowIso,
      };
    });

    setDueListItems(updated);
    StorageService.saveDueListItems(updated);

    const target = updated.find((d) => d.id === itemId);
    if (user?.uid && target) {
      void runCloudWrite(() =>
        upsertDueListItemInCloud(user.uid, target, knownCloudDueIdsRef.current)
      );
    }
  };

  const handleDeleteDueItem = (itemId: string) => {
    const updated = dueListItems.filter((d) => d.id !== itemId);
    setDueListItems(updated);
    StorageService.saveDueListItems(updated);

    if (user?.uid) {
      void runCloudWrite(() => deleteDueListItemInCloud(user.uid, itemId));
    }
  };

  const handleSaveGirviItem = (item: GirviItem) => {
    const current = girviItemsRef.current;
    const exists = current.some((g) => g.id === item.id);
    const updated = exists
      ? current.map((g) => (g.id === item.id ? item : g))
      : [item, ...current];

    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        upsertGirviItemInCloud(user.uid, item, knownCloudGirviIdsRef.current)
      );
    }
  };

  const handleDeleteGirviItem = (itemId: string) => {
    const updated = girviItemsRef.current.filter((g) => g.id !== itemId);
    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    if (user?.uid) {
      void runCloudWrite(() => deleteGirviItemInCloud(user.uid, itemId));
    }
  };

  const handleAddGirviInterest = (itemId: string, payment: GirviInterestPayment) => {
    const nowIso = new Date().toISOString();
    let target: GirviItem | null = null;
    const updated = girviItemsRef.current.map((g) => {
      if (g.id !== itemId || g.isClosed) return g;
      const next: GirviItem = {
        ...g,
        interestPayments: [...(g.interestPayments || []), payment].slice(0, 240),
        updatedAt: nowIso,
      };
      target = next;
      return next;
    });
    if (!target) return;

    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    const saved = target;
    if (user?.uid) {
      void runCloudWrite(() =>
        upsertGirviItemInCloud(user.uid, saved, knownCloudGirviIdsRef.current)
      );
    }
  };

  const handleDeleteGirviInterest = (itemId: string, paymentId: string) => {
    const nowIso = new Date().toISOString();
    let target: GirviItem | null = null;
    const updated = girviItemsRef.current.map((g) => {
      if (g.id !== itemId || g.isClosed) return g;
      const next: GirviItem = {
        ...g,
        interestPayments: (g.interestPayments || []).filter((p) => p.id !== paymentId),
        updatedAt: nowIso,
      };
      target = next;
      return next;
    });
    if (!target) return;

    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    const saved = target;
    if (user?.uid) {
      void runCloudWrite(() =>
        upsertGirviItemInCloud(user.uid, saved, knownCloudGirviIdsRef.current)
      );
    }
  };

  const handleCloseGirviItem = (
    itemId: string,
    closedAmountPaid: number,
    closedDate: string
  ) => {
    const existing = girviItemsRef.current.find((g) => g.id === itemId);
    if (!existing || existing.isClosed) return;

    const nowIso = new Date().toISOString();
    const resolvedDate = closedDate || getTodayDateKey();
    const saved: GirviItem = {
      ...existing,
      isClosed: true,
      closedDate: resolvedDate,
      closedAmountPaid,
      updatedAt: nowIso,
    };
    const updated = girviItemsRef.current.map((g) => (g.id === itemId ? saved : g));

    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        knownCloudGirviIdsRef.current.has(saved.id)
          ? closeGirviItemInCloud(user.uid, saved.id, closedAmountPaid, resolvedDate)
          : upsertGirviItemInCloud(user.uid, saved, knownCloudGirviIdsRef.current)
      );
    }
  };

  const handleReopenGirviItem = (itemId: string) => {
    const existing = girviItemsRef.current.find((g) => g.id === itemId);
    if (!existing || !existing.isClosed) return;

    const nowIso = new Date().toISOString();
    const saved: GirviItem = {
      ...existing,
      isClosed: false,
      closedDate: '',
      closedAmountPaid: 0,
      updatedAt: nowIso,
    };
    const updated = girviItemsRef.current.map((g) => (g.id === itemId ? saved : g));

    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        knownCloudGirviIdsRef.current.has(saved.id)
          ? reopenGirviItemInCloud(user.uid, saved.id)
          : upsertGirviItemInCloud(user.uid, saved, knownCloudGirviIdsRef.current)
      );
    }
  };

  const handleSetGirviReminder = (
    itemId: string,
    reminderDate: string,
    reminderNote: string
  ) => {
    const existing = girviItemsRef.current.find((g) => g.id === itemId);
    if (!existing || existing.isClosed) return;

    const safeDate = isValidDateKey(reminderDate) ? reminderDate : '';
    const safeNote = safeDate ? reminderNote.trim().slice(0, 300) : '';
    const nowIso = new Date().toISOString();
    const saved: GirviItem = {
      ...existing,
      reminderDate: safeDate,
      reminderNote: safeNote,
      updatedAt: nowIso,
    };
    const updated = girviItemsRef.current.map((g) => (g.id === itemId ? saved : g));

    girviItemsRef.current = updated;
    setGirviItems(updated);
    StorageService.saveGirviItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        knownCloudGirviIdsRef.current.has(saved.id)
          ? updateGirviReminderInCloud(user.uid, saved.id, safeDate, safeNote)
          : upsertGirviItemInCloud(user.uid, saved, knownCloudGirviIdsRef.current)
      );
    }
  };

  const handleSaveSchemeItem = (item: SchemeItem) => {
    const current = schemeItemsRef.current;
    const exists = current.some((s) => s.id === item.id);
    const updated = exists
      ? current.map((s) => (s.id === item.id ? item : s))
      : [item, ...current];

    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        upsertSchemeItemInCloud(user.uid, item, knownCloudSchemeIdsRef.current)
      );
    }
  };

  const handleDeleteSchemeItem = (itemId: string) => {
    const updated = schemeItemsRef.current.filter((s) => s.id !== itemId);
    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    if (user?.uid) {
      void runCloudWrite(() => deleteSchemeItemInCloud(user.uid, itemId));
    }
  };

  const handleAddSchemePayment = (itemId: string, payment: SchemePayment) => {
    const nowIso = new Date().toISOString();
    let target: SchemeItem | null = null;
    const updated = schemeItemsRef.current.map((s) => {
      if (s.id !== itemId || s.isClosed) return s;
      const next: SchemeItem = {
        ...s,
        payments: [...(s.payments || []), payment].slice(0, 240),
        updatedAt: nowIso,
      };
      target = next;
      return next;
    });
    if (!target) return;

    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    const saved = target;
    if (user?.uid) {
      void runCloudWrite(() =>
        upsertSchemeItemInCloud(user.uid, saved, knownCloudSchemeIdsRef.current)
      );
    }
  };

  const handleDeleteSchemePayment = (itemId: string, paymentId: string) => {
    const nowIso = new Date().toISOString();
    let target: SchemeItem | null = null;
    const updated = schemeItemsRef.current.map((s) => {
      if (s.id !== itemId || s.isClosed) return s;
      const next: SchemeItem = {
        ...s,
        payments: (s.payments || []).filter((p) => p.id !== paymentId),
        updatedAt: nowIso,
      };
      target = next;
      return next;
    });
    if (!target) return;

    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    const saved = target;
    if (user?.uid) {
      void runCloudWrite(() =>
        upsertSchemeItemInCloud(user.uid, saved, knownCloudSchemeIdsRef.current)
      );
    }
  };

  const handleCloseSchemeItem = (
    itemId: string,
    finalAmountPaid: number,
    closedDate: string
  ) => {
    const existing = schemeItemsRef.current.find((s) => s.id === itemId);
    if (!existing || existing.isClosed) return;

    const nowIso = new Date().toISOString();
    const resolvedDate = closedDate || getTodayDateKey();
    const saved: SchemeItem = {
      ...existing,
      isClosed: true,
      closedDate: resolvedDate,
      finalAmountPaid,
      updatedAt: nowIso,
    };
    const updated = schemeItemsRef.current.map((s) =>
      s.id === itemId ? saved : s
    );

    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        knownCloudSchemeIdsRef.current.has(saved.id)
          ? closeSchemeItemInCloud(user.uid, saved.id, finalAmountPaid, resolvedDate)
          : upsertSchemeItemInCloud(user.uid, saved, knownCloudSchemeIdsRef.current)
      );
    }
  };

  const handleReopenSchemeItem = (itemId: string) => {
    const existing = schemeItemsRef.current.find((s) => s.id === itemId);
    if (!existing || !existing.isClosed) return;

    const nowIso = new Date().toISOString();
    const saved: SchemeItem = {
      ...existing,
      isClosed: false,
      closedDate: '',
      finalAmountPaid: 0,
      updatedAt: nowIso,
    };
    const updated = schemeItemsRef.current.map((s) =>
      s.id === itemId ? saved : s
    );

    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        knownCloudSchemeIdsRef.current.has(saved.id)
          ? reopenSchemeItemInCloud(user.uid, saved.id)
          : upsertSchemeItemInCloud(user.uid, saved, knownCloudSchemeIdsRef.current)
      );
    }
  };

  const handleSetSchemeReminder = (
    itemId: string,
    reminderDate: string,
    reminderNote: string
  ) => {
    const existing = schemeItemsRef.current.find((s) => s.id === itemId);
    if (!existing || existing.isClosed) return;

    const safeDate = isValidDateKey(reminderDate) ? reminderDate : '';
    const safeNote = safeDate ? reminderNote.trim().slice(0, 300) : '';
    const nowIso = new Date().toISOString();
    const saved: SchemeItem = {
      ...existing,
      reminderDate: safeDate,
      reminderNote: safeNote,
      updatedAt: nowIso,
    };
    const updated = schemeItemsRef.current.map((s) => (s.id === itemId ? saved : s));

    schemeItemsRef.current = updated;
    setSchemeItems(updated);
    StorageService.saveSchemeItems(updated);

    if (user?.uid) {
      void runCloudWrite(() =>
        knownCloudSchemeIdsRef.current.has(saved.id)
          ? updateSchemeReminderInCloud(user.uid, saved.id, safeDate, safeNote)
          : upsertSchemeItemInCloud(user.uid, saved, knownCloudSchemeIdsRef.current)
      );
    }
  };

  const handleTogglePin = (customerId: string) => {
    const updated = customers.map((c) =>
      c.id === customerId
        ? { ...c, isPinned: !c.isPinned, updatedAt: new Date().toISOString() }
        : c
    );
    setCustomers(updated);
    StorageService.saveCustomers(updated);

    const target = updated.find((c) => c.id === customerId) || null;
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(target);
    }

    if (user?.uid && target) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, target, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleDuplicateCustomer = (source: Customer) => {
    const suffix = language === 'te' ? ' (నకలు)' : ' (Copy)';
    const maxBase = 120 - suffix.length;
    const baseName = source.name.slice(0, maxBase).trim() || 'Customer';
    const nowIso = new Date().toISOString();
    const duplicated: Customer = {
      ...source,
      id: `cust_${Date.now()}_${customers.length + 1}`,
      name: `${baseName}${suffix}`,
      isPinned: false,
      isArchived: false,
      archivedAt: null,
      reminderAt: null,
      reminderNote: '',
      lastCalledDate: null,
      calledDates: [],
      callHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    handleSaveCustomer(duplicated);
    setSelectedCustomer(duplicated);
  };

  const handleCallCustomer = (customer: Customer) => {
    const cleanMobile = (customer.mobile || '').replace(/\D/g, '');
    if (!cleanMobile) return;

    if (customer.lastCalledDate !== todayKey) {
      const updated = customers.map((c) => {
        if (c.id !== customer.id) return c;
        const datesSet = new Set(c.calledDates || []);
        datesSet.add(todayKey);
        return {
          ...c,
          lastCalledDate: todayKey,
          calledDates: Array.from(datesSet).sort(),
          updatedAt: new Date().toISOString(),
        };
      });
      setCustomers(updated);
      StorageService.saveCustomers(updated);

      const refreshed = updated.find((c) => c.id === customer.id);
      if (user?.uid && refreshed) {
        void runCloudWrite(() =>
          upsertCustomerInCloud(user.uid, refreshed, knownCloudCustomerIdsRef.current)
        );
      }
    }

    window.location.href = `tel:${cleanMobile}`;
  };

  const handleAddCallLog = (
    customerId: string,
    outcome: CallOutcome,
    note: string
  ) => {
    const entry: CallHistoryEntry = {
      id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      calledAt: new Date().toISOString(),
      outcome,
      note,
    };

    const updated = customers.map((c) => {
      if (c.id !== customerId) return c;
      const datesSet = new Set(c.calledDates || []);
      datesSet.add(todayKey);
      return {
        ...c,
        lastCalledDate: todayKey,
        calledDates: Array.from(datesSet).sort(),
        callHistory: [entry, ...(c.callHistory || [])],
        updatedAt: new Date().toISOString(),
      };
    });

    setCustomers(updated);
    StorageService.saveCustomers(updated);

    const refreshed = updated.find((c) => c.id === customerId) || null;
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(refreshed);
    }

    if (user?.uid && refreshed) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, refreshed, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleDeleteCallLog = (customerId: string, logId: string) => {
    const updated = customers.map((c) => {
      if (c.id !== customerId) return c;
      return {
        ...c,
        callHistory: (c.callHistory || []).filter((item) => item.id !== logId),
        updatedAt: new Date().toISOString(),
      };
    });

    setCustomers(updated);
    StorageService.saveCustomers(updated);

    const refreshed = updated.find((c) => c.id === customerId) || null;
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(refreshed);
    }

    if (user?.uid && refreshed) {
      void runCloudWrite(() =>
        upsertCustomerInCloud(user.uid, refreshed, knownCloudCustomerIdsRef.current)
      );
    }
  };

  const handleLanguageChange = (lang: Language) => {
    setLanguage(lang);
    const updated = { ...settings, language: lang };
    setSettings(updated);
    StorageService.saveSettings(updated);

    if (user?.uid) {
      void runCloudWrite(() => saveSettingsInCloud(user.uid, updated));
    }
  };

  const handleUpdateSettings = (partial: Partial<ShopSettings>) => {
    const updated = { ...settings, ...partial };
    setSettings(updated);
    StorageService.saveSettings(updated);

    if (user?.uid) {
      void runCloudWrite(() => saveSettingsInCloud(user.uid, updated));
    }
  };

  const handleRestoreCustomers = (restored: Customer[]) => {
    setCustomers(restored);
    StorageService.saveCustomers(restored);
    setSelectedCustomer(null);

    if (user?.uid) {
      void runCloudWrite(() => replaceAllCustomersInCloud(user.uid, restored));
    }
  };

  const handleRestoreFullBackup = (backup: Partial<FullDatabaseBackup>) => {
    const nextCustomers = Array.isArray(backup.customers) ? backup.customers : customers;
    setCustomers(nextCustomers);
    StorageService.saveCustomers(nextCustomers);
    setSelectedCustomer(null);

    let nextLedger = ledgerEntries;
    if (Array.isArray(backup.ledgerEntries)) {
      StorageService.saveLedgerEntries(backup.ledgerEntries);
      nextLedger = StorageService.getLedgerEntries();
      setLedgerEntries(nextLedger);
    }

    let nextDue = dueListItems;
    if (Array.isArray(backup.dueListItems)) {
      StorageService.saveDueListItems(backup.dueListItems);
      nextDue = StorageService.getDueListItems();
      setDueListItems(nextDue);
    }

    let nextDailyBal = dailyBalanceEntries;
    if (Array.isArray(backup.dailyBalanceEntries)) {
      StorageService.saveDailyBalanceEntries(backup.dailyBalanceEntries);
      nextDailyBal = StorageService.getDailyBalanceEntries();
      setDailyBalanceEntries(nextDailyBal);
    }

    let nextGirvi = girviItemsRef.current;
    if (Array.isArray(backup.girviItems)) {
      StorageService.saveGirviItems(backup.girviItems);
      nextGirvi = StorageService.getGirviItems();
      girviItemsRef.current = nextGirvi;
      setGirviItems(nextGirvi);
    }

    let nextSchemes = schemeItemsRef.current;
    if (Array.isArray(backup.schemeItems)) {
      StorageService.saveSchemeItems(backup.schemeItems);
      nextSchemes = StorageService.getSchemeItems();
      schemeItemsRef.current = nextSchemes;
      setSchemeItems(nextSchemes);
    }

    let nextSettings = settings;
    if (backup.settings && typeof backup.settings === 'object') {
      nextSettings = { ...settings, ...backup.settings };
      setSettings(nextSettings);
      if (nextSettings.language) {
        setLanguage(nextSettings.language);
      }
      StorageService.saveSettings(nextSettings);
    }

    if (
      backup.dailyQueue &&
      typeof backup.dailyQueue.date === 'string' &&
      Array.isArray(backup.dailyQueue.customerIds)
    ) {
      StorageService.saveDailyQueue(backup.dailyQueue);
      if (backup.dailyQueue.date === todayKey) {
        setDailyQueueIds(backup.dailyQueue.customerIds);
      }
    }

    if (backup.uiPreferences && typeof backup.uiPreferences === 'object') {
      try {
        if (backup.uiPreferences.viewMode) {
          localStorage.setItem('hani_crm_view_mode', backup.uiPreferences.viewMode);
        }
        if (backup.uiPreferences.sortOption) {
          localStorage.setItem('hani_crm_sort_option', backup.uiPreferences.sortOption);
        }
      } catch {
        // Ignore storage errors
      }
    }

    if (user?.uid) {
      void runCloudWrite(async () => {
        await replaceAllCustomersInCloud(user.uid, nextCustomers);
        await replaceAllLedgerEntriesInCloud(user.uid, nextLedger);
        await replaceAllDueListItemsInCloud(user.uid, nextDue);
        await replaceAllDailyBalanceEntriesInCloud(user.uid, nextDailyBal);
        await replaceAllGirviItemsInCloud(user.uid, nextGirvi);
        await replaceAllSchemeItemsInCloud(user.uid, nextSchemes);
        await saveSettingsInCloud(user.uid, nextSettings);
        if (
          backup.dailyQueue &&
          typeof backup.dailyQueue.date === 'string' &&
          Array.isArray(backup.dailyQueue.customerIds)
        ) {
          await saveDailyQueueInCloud(user.uid, backup.dailyQueue);
        }
      });
    }
  };

  const handleLoadSampleData = () => {
    const sample = INITIAL_CUSTOMERS.map((c) => ({ ...c }));
    setCustomers(sample);
    StorageService.saveCustomers(sample);
    setSelectedCustomer(null);

    if (user?.uid) {
      void runCloudWrite(() => replaceAllCustomersInCloud(user.uid, sample));
    }
  };

  const handleClearAllData = () => {
    setCustomers([]);
    StorageService.saveCustomers([]);
    setLedgerEntries([]);
    StorageService.saveLedgerEntries([]);
    setDueListItems([]);
    StorageService.saveDueListItems([]);
    setDailyBalanceEntries([]);
    StorageService.saveDailyBalanceEntries([]);
    girviItemsRef.current = [];
    setGirviItems([]);
    StorageService.saveGirviItems([]);
    schemeItemsRef.current = [];
    setSchemeItems([]);
    StorageService.saveSchemeItems([]);
    setSelectedCustomer(null);

    if (user?.uid) {
      void runCloudWrite(async () => {
        await replaceAllCustomersInCloud(user.uid, []);
        await replaceAllLedgerEntriesInCloud(user.uid, []);
        await replaceAllDueListItemsInCloud(user.uid, []);
        await replaceAllDailyBalanceEntriesInCloud(user.uid, []);
        await replaceAllGirviItemsInCloud(user.uid, []);
        await replaceAllSchemeItemsInCloud(user.uid, []);
      });
    }
  };

  const handleManualSyncNow = async () => {
    if (!authReady || !user || !user.emailVerified) return;
    await runCloudWrite(async () => {
      await replaceAllCustomersInCloud(user.uid, customersRef.current);
      await replaceAllLedgerEntriesInCloud(user.uid, ledgerEntriesRef.current);
      await replaceAllDueListItemsInCloud(user.uid, dueListItemsRef.current);
      await replaceAllDailyBalanceEntriesInCloud(
        user.uid,
        dailyBalanceEntriesRef.current
      );
      await replaceAllGirviItemsInCloud(user.uid, girviItemsRef.current);
      await replaceAllSchemeItemsInCloud(user.uid, schemeItemsRef.current);
      await saveSettingsInCloud(user.uid, settingsRef.current);
      await saveDailyQueueInCloud(user.uid, {
        date: todayKey,
        customerIds: dailyQueueIdsRef.current,
      });
    });
  };

  // Finger-swipe handlers to slide smoothly between adjacent menu tabs
  const isAnyModalOpen =
    isFormModalOpen || Boolean(selectedCustomer) || Boolean(reminderTargetCustomer);

  const handleMainTouchStart = (e: React.TouchEvent) => {
    if (isAnyModalOpen || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input, textarea, select, [data-no-tab-swipe], [role="dialog"], .overflow-x-auto'
      )
    ) {
      return;
    }
    const touch = e.touches[0];
    touchSwipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lockedAxis: null,
    };
  };

  const handleMainTouchMove = (e: React.TouchEvent) => {
    const state = touchSwipeRef.current;
    if (!state || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;

    if (!state.lockedAxis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        state.lockedAxis = 'horizontal';
      } else {
        state.lockedAxis = 'vertical';
      }
    }

    if (state.lockedAxis === 'horizontal') {
      const currIdx = TAB_ORDER.indexOf(activeTab);
      if (currIdx === -1) return;
      const atFirst = currIdx === 0 && dx > 0;
      const atLast = currIdx === TAB_ORDER.length - 1 && dx < 0;
      const resistance = atFirst || atLast ? 0.12 : 0.35;
      const clamped = Math.max(-85, Math.min(85, dx * resistance));
      setDragOffsetX(clamped);
    }
  };

  const handleMainTouchEnd = (e: React.TouchEvent) => {
    const state = touchSwipeRef.current;
    touchSwipeRef.current = null;
    setDragOffsetX(0);

    if (!state || state.lockedAxis !== 'horizontal') return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - state.startX;
    const elapsed = Math.max(1, Date.now() - state.startTime);
    const velocity = Math.abs(dx) / elapsed; // px/ms

    const shouldSwitch = Math.abs(dx) >= 52 || (Math.abs(dx) >= 28 && velocity > 0.45);
    if (!shouldSwitch) return;

    const currIdx = TAB_ORDER.indexOf(activeTab);
    if (currIdx === -1) return;
    if (dx < 0 && currIdx < TAB_ORDER.length - 1) {
      // Finger swiped left -> slide to right-side adjacent menu
      switchTab(TAB_ORDER[currIdx + 1]);
    } else if (dx > 0 && currIdx > 0) {
      // Finger swiped right -> slide to left-side adjacent menu
      switchTab(TAB_ORDER[currIdx - 1]);
    }
  };

  const nextAutoId = useMemo(() => StorageService.getNextCustomerId(customers), [customers]);

  return (
    <div
      onTouchStart={handleMainTouchStart}
      onTouchMove={handleMainTouchMove}
      onTouchEnd={handleMainTouchEnd}
      onTouchCancel={() => {
        touchSwipeRef.current = null;
        setDragOffsetX(0);
      }}
      className="min-h-screen bg-[#FCEEF2] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-x-clip"
    >
      <main className="w-full max-w-3xl mx-auto flex-1 px-3 sm:px-5 pb-6 space-y-3">

        {/* Animated ViewPager-Style Tab Content */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={
              slideDirection === 0
                ? false
                : { x: slideDirection * 64, opacity: 0.35 }
            }
            animate={{ x: dragOffsetX, opacity: 1 }}
            exit={{ x: slideDirection * -48, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.7 }}
          >
            {activeTab === 'dashboard' ? (
              <DashboardView
                customers={customers}
                language={language}
                dailyCallGoal={settings.dailyCallGoal}
                todayCalledCount={todayCalledCount}
                syncStatus={syncStatus}
                onAddNewCustomer={() => {
                  setEditingCustomer(null);
                  setDefaultReminderAt(null);
                  setFormDefaultSecondaryList(false);
                  setIsFormModalOpen(true);
                }}
                onOpenCustomers={() => switchTab('customers')}
                onOpenTodayCalls={() => switchTab('today20')}
                onBackToSettings={() => switchTab('settings')}
              />
            ) : activeTab === 'today20' ? (
              <TodayCallsView
                todayKey={todayKey}
                todayCustomers={todayCallCustomers}
                batchInfo={todayBatchInfo}
                language={language}
                syncStatus={syncStatus}
                onCallCustomer={handleCallCustomer}
                onToggleCalledToday={handleToggleCalledToday}
                onOpenReminder={(c) => setReminderTargetCustomer(c)}
                onSelectCustomer={(c) => {
                  setDetailInitialMode('note');
                  setSelectedCustomer(c);
                }}
                onRefreshNextBatch={handleRefreshNextBatch}
                onAddNewCustomer={() => {
                  setEditingCustomer(null);
                  setDefaultReminderAt(null);
                  setFormDefaultSecondaryList(false);
                  setIsFormModalOpen(true);
                }}
                girviItems={girviItems}
                schemeItems={schemeItems}
                onOpenGirviItem={(itemId) => {
                  setArchiveSubTab('girvi');
                  setFocusGirviItemId(itemId);
                  switchTab('archive');
                }}
                onOpenSchemeItem={(itemId) => {
                  setArchiveSubTab('scheme');
                  setFocusSchemeItemId(itemId);
                  switchTab('archive');
                }}
                onClearGirviReminder={(itemId) => handleSetGirviReminder(itemId, '', '')}
                onClearSchemeReminder={(itemId) => handleSetSchemeReminder(itemId, '', '')}
              />
            ) : activeTab === 'calendar' ? (
              <CalendarView
                customers={customers}
                language={language}
                syncStatus={syncStatus}
                onSelectCustomer={(c) => setSelectedCustomer(c)}
                onCallCustomer={handleCallCustomer}
                onOpenReminder={(c) => setReminderTargetCustomer(c)}
                onToggleArchive={(id) => handleToggleArchive(id)}
                onAddCustomerForDate={(dateIso) => {
                  setEditingCustomer(null);
                  setDefaultReminderAt(dateIso);
                  setFormDefaultSecondaryList(false);
                  setIsFormModalOpen(true);
                }}
                onScheduleCustomerOnDate={(customerId, reminderIso) => {
                  handleSaveReminder(customerId, reminderIso);
                }}
              />
            ) : activeTab === 'settings' ? (
              <SettingsView
                settings={settings}
                language={language}
                syncStatus={syncStatus}
                activeCount={activeCount}
                archivedCount={archivedCount}
                followupsCount={calendarCount}
                todayCalledCount={todayCalledCount}
                todayTotalQueue={todayCallCustomers.length}
                customers={customers}
                ledgerEntries={ledgerEntries}
                dueListItems={dueListItems}
                dailyBalanceEntries={dailyBalanceEntries}
                girviItems={girviItems}
                schemeItems={schemeItems}
                dailyQueue={{ date: todayKey, customerIds: dailyQueueIds }}
                selectedColorFilter={selectedColorFilter}
                onColorFilterChange={setSelectedColorFilter}
                searchScope={searchScope}
                onSearchScopeChange={handleSearchScopeChange}
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
                sortOption={sortOption}
                onSortOptionChange={handleSortOptionChange}
                onlyFollowups={onlyFollowups}
                onOnlyFollowupsChange={setOnlyFollowups}
                onLanguageChange={handleLanguageChange}
                onUpdateSettings={handleUpdateSettings}
                onTestSound={playReminderChime}
                onTestAlarmPopup={handleTestAlarmPopup}
                onRestoreCustomers={handleRestoreCustomers}
                onRestoreFullBackup={handleRestoreFullBackup}
                onLoadSampleData={handleLoadSampleData}
                onClearAllData={handleClearAllData}
                onNavigateTab={switchTab}
                onBackToTodayCalls={() => switchTab('today20')}
                cloudSyncError={cloudSyncError}
                onSyncNow={handleManualSyncNow}
              />
            ) : (
              <CustomersView
                customers={customers}
                isArchiveView={activeTab === 'archive'}
                archiveSubTab={archiveSubTab}
                onArchiveSubTabChange={setArchiveSubTab}
                language={language}
                syncStatus={syncStatus}
                searchQuery={customerSearchQuery}
                onSearchQueryChange={setCustomerSearchQuery}
                searchScope={searchScope}
                viewMode={viewMode}
                sortOption={sortOption}
                onlyFollowups={onlyFollowups}
                selectedColorFilter={selectedColorFilter}
                onColorFilterChange={setSelectedColorFilter}
                onSelectCustomer={(c) => {
                  setDetailInitialMode('note');
                  setSelectedCustomer(c);
                }}
                onAddNewCustomer={() => {
                  setEditingCustomer(null);
                  setDefaultReminderAt(null);
                  setFormDefaultSecondaryList(
                    activeTab === 'archive' && archiveSubTab === 'secondary'
                  );
                  setIsFormModalOpen(true);
                }}
                onCallCustomer={handleCallCustomer}
                onTogglePin={handleTogglePin}
                onToggleArchive={(id) => handleToggleArchive(id)}
                onToggleSecondaryList={handleToggleSecondaryList}
                onDeleteCustomer={handleDeleteCustomer}
                onOpenReminder={(c) => setReminderTargetCustomer(c)}
                onUpdateCustomer={handleSaveCustomer}
                onViewHistory={(c) => {
                  setDetailInitialMode('calls');
                  setSelectedCustomer(c);
                }}
                todayKey={todayKey}
                girviItems={girviItems}
                focusGirviItemId={focusGirviItemId}
                onClearFocusGirviItem={() => setFocusGirviItemId(null)}
                onSaveGirviItem={handleSaveGirviItem}
                onDeleteGirviItem={handleDeleteGirviItem}
                onAddGirviInterest={handleAddGirviInterest}
                onDeleteGirviInterest={handleDeleteGirviInterest}
                onCloseGirviItem={handleCloseGirviItem}
                onReopenGirviItem={handleReopenGirviItem}
                onSetGirviReminder={handleSetGirviReminder}
                schemeItems={schemeItems}
                focusSchemeItemId={focusSchemeItemId}
                onClearFocusSchemeItem={() => setFocusSchemeItemId(null)}
                onSaveSchemeItem={handleSaveSchemeItem}
                onDeleteSchemeItem={handleDeleteSchemeItem}
                onAddSchemePayment={handleAddSchemePayment}
                onDeleteSchemePayment={handleDeleteSchemePayment}
                onCloseSchemeItem={handleCloseSchemeItem}
                onReopenSchemeItem={handleReopenSchemeItem}
                onSetSchemeReminder={handleSetSchemeReminder}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* One-Tap Mobile Message Notification Enable Strip when Reminders exist */}
      {!isRunningInIframe() &&
        !hasAndroidNotificationBridge() &&
        notifPermission === 'default' &&
        !notifBannerDismissed &&
        calendarCount > 0 &&
        dueCustomers.length === 0 && (
          <div className="fixed bottom-20 inset-x-0 z-25 pointer-events-none px-3 sm:px-5">
            <div className="max-w-3xl mx-auto pr-14">
              <div className="pointer-events-auto bg-slate-900 text-white rounded-2xl px-3.5 py-2.5 shadow-lg border border-amber-400/40 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <BellRing className="w-4 h-4 text-amber-300 shrink-0" />
                  <p className="text-xs font-bold leading-snug truncate">
                    {language === 'te'
                      ? 'రిమైండర్‌లు మొబైల్‌పై మెసేజ్‌లా రావాలంటే ఆన్ చేయండి'
                      : 'Enable phone message alerts for customer reminders'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await requestReminderNotificationPermission();
                      setNotifPermission(res);
                      if (res === 'granted') {
                        void syncRemindersToBackground(customers, language);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs min-h-[34px]"
                  >
                    {language === 'te' ? 'ఆన్ చేయి' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifBannerDismissed(true)}
                    className="px-2 py-1.5 rounded-xl text-slate-300 hover:text-white text-xs font-bold"
                    aria-label={t.cancel}
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Due Follow-up Reminder Floating Banner (keeps search box at very top) */}
      {dueCustomers.length > 0 && !archiveToast && (
        <div
          className={`fixed bottom-20 inset-x-0 z-25 pointer-events-none px-3 sm:px-5`}
        >
          <div
            className={`max-w-3xl mx-auto space-y-2 ${
              activeTab !== 'archive' &&
              activeTab !== 'settings' &&
              activeTab !== 'dashboard' &&
              activeTab !== 'ledger' &&
              activeTab !== 'duelist'
                ? 'pr-14'
                : ''
            }`}
          >
            {dueCustomers.slice(0, 2).map((dc) => (
              <div
                key={dc.id}
                className="pointer-events-auto bg-blue-600 text-white rounded-2xl px-4 py-2.5 shadow-lg flex items-center justify-between gap-3"
              >
                <div
                  onClick={() => setReminderTargetCustomer(dc)}
                  className="min-w-0 flex-1 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-100">
                    <BellRing className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.dueNow}</span>
                    {dc.reminderAt && (
                      <span>· {formatReminderLabel(dc.reminderAt, language)}</span>
                    )}
                  </div>
                  <p className="font-extrabold text-sm truncate mt-0.5">
                    {dc.name}
                    {dc.accountNumber ? ` (${t.accountNoShort}: ${dc.accountNumber})` : ''}
                  </p>
                  {dc.reminderNote && (
                    <p className="text-[11px] text-blue-100 truncate">{dc.reminderNote}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTriggerAlarmForCustomer(dc, false)}
                    className="p-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 min-h-[38px] min-w-[38px] flex items-center justify-center"
                    title={language === 'te' ? 'అలారం చూడండి' : 'Open Alarm'}
                  >
                    <BellRing className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCallCustomer(dc)}
                    className="p-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
                    title={t.callNow}
                  >
                    <PhoneCall className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReminder(dc.id, null, '')}
                    className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white text-blue-700 font-bold text-xs min-h-[38px]"
                    title={t.markDone}
                  >
                    <Check className="w-4 h-4" />
                    <span>{t.markDone}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ColorNote-style Undo Snackbar for Archive / Unarchive */}
      {archiveToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-xs sm:text-sm">
          <span className="truncate font-medium">
            {archiveToast.wasArchived ? t.customerArchivedMsg : t.customerUnarchivedMsg}
          </span>
          <button
            type="button"
            onClick={() => {
              handleToggleArchive(archiveToast.customerId, true);
              setArchiveToast(null);
            }}
            className="text-amber-400 hover:text-amber-300 font-extrabold uppercase tracking-wide shrink-0 px-2 py-1"
          >
            {t.undo}
          </button>
        </div>
      )}

      {/* ColorNote-style Customer Create Button at Bottom-Right (above BottomNav) */}
      {activeTab !== 'archive' &&
        activeTab !== 'settings' &&
        activeTab !== 'dashboard' && (
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setDefaultReminderAt(null);
              setFormDefaultSecondaryList(false);
              setIsFormModalOpen(true);
            }}
            aria-label={t.addNew}
            title={t.addNew}
            className={`fixed bottom-20 right-4 z-30 w-12 h-12 rounded-2xl bg-[#FAD928] hover:bg-[#FACC15] text-slate-950 shadow-lg flex items-center justify-center active:scale-95 transition-all border border-[#E6C832] ${
              customers.length === 0 ? 'animate-add-customer-pulse' : ''
            }`}
          >
            <Plus className="w-6 h-6 stroke-[2.75]" />
          </button>
        )}

      <BottomNav
        activeTab={activeTab}
        onChangeTab={switchTab}
        activeCount={activeCount}
        todayTotalCount={todayCallCustomers.length + duePaymentReminderCount}
        dailyCallGoal={settings.dailyCallGoal}
        todayRangeText={
          todayBatchInfo
            ? `${todayBatchInfo.startId}–${todayBatchInfo.endId}`
            : null
        }
        calendarCount={calendarCount}
        archivedCount={archivedCount}
        language={language}
      />

      <CustomerFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingCustomer(null);
          setDefaultReminderAt(null);
          setFormDefaultSecondaryList(false);
        }}
        onSave={handleSaveCustomer}
        onDeleteDraft={handleDeleteCustomer}
        initialCustomer={editingCustomer}
        defaultReminderAt={defaultReminderAt}
        defaultIsSecondaryList={formDefaultSecondaryList}
        nextAutoId={nextAutoId}
        language={language}
      />

      <CustomerDetailModal
        customer={selectedCustomer}
        isOpen={Boolean(selectedCustomer)}
        onClose={() => {
          setSelectedCustomer(null);
          setDetailInitialMode('note');
        }}
        onEdit={(c) => {
          setEditingCustomer(c);
          setDefaultReminderAt(null);
          setIsFormModalOpen(true);
        }}
        onUpdateCustomer={handleSaveCustomer}
        onDuplicateCustomer={handleDuplicateCustomer}
        onTogglePin={handleTogglePin}
        onDelete={handleDeleteCustomer}
        onCall={handleCallCustomer}
        onOpenReminder={(c) => setReminderTargetCustomer(c)}
        onToggleArchive={(id) => handleToggleArchive(id)}
        onToggleSecondaryList={handleToggleSecondaryList}
        onAddCallLog={handleAddCallLog}
        onDeleteCallLog={handleDeleteCallLog}
        dailyBalanceEntries={dailyBalanceEntries}
        initialViewMode={detailInitialMode}
        language={language}
      />

      <ReminderSheetModal
        customer={reminderTargetCustomer}
        isOpen={Boolean(reminderTargetCustomer)}
        onClose={() => setReminderTargetCustomer(null)}
        onSaveReminder={handleSaveReminder}
        language={language}
      />

      <ReminderAlarmModal
        customer={testAlarmPreviewCustomer || activeAlarmCustomer}
        totalDueCount={testAlarmPreviewCustomer ? 1 : dueCustomers.length}
        isRinging={isAlarmRinging}
        soundEnabled={settings.soundEnabled !== false}
        language={language}
        onCall={(c) => {
          stopAlarmLoop();
          setIsAlarmRinging(false);
          markAlarmDismissedInSession(c);
          setTestAlarmPreviewCustomer(null);
          setActiveAlarmCustomerId(null);
          if (c.id !== '__test_alarm__') {
            handleCallCustomer(c);
          }
        }}
        onMarkDone={(c) => {
          stopAlarmLoop();
          setIsAlarmRinging(false);
          markAlarmDismissedInSession(c);
          setTestAlarmPreviewCustomer(null);
          setActiveAlarmCustomerId(null);
          if (c.id !== '__test_alarm__') {
            handleSaveReminder(c.id, null, '');
          }
        }}
        onSnooze={(c, mins) => {
          void unlockAudioEngine();
          stopAlarmLoop();
          setIsAlarmRinging(false);
          setTestAlarmPreviewCustomer(null);
          setActiveAlarmCustomerId(null);
          if (c.id !== '__test_alarm__') {
            const nextIso = new Date(Date.now() + mins * 60 * 1000).toISOString();
            handleSaveReminder(c.id, nextIso);
          }
        }}
        onStopSound={() => {
          stopAlarmLoop();
          setIsAlarmRinging(false);
        }}
        onReplaySound={() => {
          void unlockAudioEngine();
          setIsAlarmRinging(true);
          startAlarmLoop(() => setIsAlarmRinging(false));
        }}
        onDismiss={(c) => {
          stopAlarmLoop();
          setIsAlarmRinging(false);
          markAlarmDismissedInSession(c);
          setTestAlarmPreviewCustomer(null);
          setActiveAlarmCustomerId(null);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <FirebaseProvider>
      <CRMWorkspace />
    </FirebaseProvider>
  );
}
