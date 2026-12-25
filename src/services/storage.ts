import {
  Customer,
  DailyBalanceEntry,
  DailyCallQueue,
  DueListItem,
  GirviInterestPayment,
  GirviItem,
  LedgerEntry,
  SchemeItem,
  SchemePayment,
  ShopSettings,
} from '../types';
import { normalizeCustomerCategory } from '../utils/customerCategories';

const STORAGE_KEYS = {
  CUSTOMERS: 'hani_crm_customers_v1',
  SETTINGS: 'hani_crm_settings_v1',
  DAILY_QUEUE: 'hani_crm_daily_queue_v1',
  DAILY_QUEUE_BATCH: 'hani_crm_daily_id_batch_v1',
  LEDGER: 'hani_crm_ledger_v1',
  DUE_LIST: 'hani_crm_duelist_v1',
  DAILY_BALANCE: 'hani_crm_daily_balance_v1',
  GIRVI_LIST: 'hani_crm_girvi_list_v1',
  SCHEME_LIST: 'hani_crm_scheme_list_v1',
};

export const ID_BATCH_SIZE = 30;
export const DEFAULT_DAILY_CALL_GOAL = 30;

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: '',
  shopNameTe: '',
  language: 'te',
  dailyCallGoal: DEFAULT_DAILY_CALL_GOAL,
  theme: 'light',
  soundEnabled: true,
};

const OLD_DEMO_NOTE_SNIPPETS = [
  'antique gold haram',
  'kangan bangles',
  'Laxmi Gold Coin',
  'solitaire diamond ring',
  'Nallapusalu',
  'Silver Vilakku',
  'Kasumala 60g',
  'Men Italian model',
];

export function getTodayDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function clampDailyGoal(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 1) return DEFAULT_DAILY_CALL_GOAL;
  return Math.min(500, Math.max(1, Math.round(num)));
}

export const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: 'HN-1001',
    name: 'Srinivasa Rao',
    accountNumber: '1',
    mobile: '9848011223',
    address: 'Governorpet, Vijayawada',
    notes: '',
    color: 'yellow',
    category: 'vip',
    isPinned: true,
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1002',
    name: 'Lakshmi Prasanna',
    accountNumber: '2',
    mobile: '9989045612',
    address: 'Kothapet, Guntur',
    notes: '',
    color: 'green',
    category: 'vip',
    isPinned: true,
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1003',
    name: 'Venkateswara Reddy',
    accountNumber: '3',
    mobile: '9440188990',
    address: 'Bhimavaram',
    notes: '',
    color: 'rose',
    category: 'regular',
    isPinned: false,
    createdAt: new Date(Date.now() - 14 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1004',
    name: 'Ananya Sharma',
    accountNumber: '4',
    mobile: '9121233445',
    address: 'Benz Circle, Vijayawada',
    notes: '',
    color: 'cyan',
    category: 'new',
    isPinned: false,
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1005',
    name: 'K. Ramalingam',
    accountNumber: '5',
    mobile: '9866123987',
    address: 'Tenali',
    notes: '',
    color: 'purple',
    category: 'wholesale',
    isPinned: false,
    createdAt: new Date(Date.now() - 20 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1006',
    name: 'Bhavani Shankar',
    accountNumber: '6',
    mobile: '9490155221',
    address: 'Eluru Road, Gudivada',
    notes: '',
    color: 'blue',
    category: 'regular',
    isPinned: false,
    createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1007',
    name: 'Padmavathi Amma',
    accountNumber: '7',
    mobile: '9701882233',
    address: 'Gandhinagar, Vijayawada',
    notes: '',
    color: 'amber',
    category: 'vip',
    isPinned: true,
    createdAt: new Date(Date.now() - 8 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'HN-1008',
    name: 'Naveen Kumar Chowdary',
    accountNumber: '8',
    mobile: '9000199283',
    address: 'Tadepalli, Amaravati',
    notes: '',
    color: 'orange',
    category: 'new',
    isPinned: false,
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export function isDueOrTodayReminder(
  reminderAt: string | null | undefined,
  todayKey: string
): boolean {
  if (!reminderAt) return false;
  const dt = new Date(reminderAt);
  if (isNaN(dt.getTime())) return false;

  const [y, m, d] = todayKey.split('-').map(Number);
  if (!y || !m || !d) return false;
  const endOfToday = new Date(y, m - 1, d, 23, 59, 59, 999);
  return dt.getTime() <= endOfToday.getTime();
}

export function extractCustomerIdNumber(accountNumber?: string | null): number | null {
  const raw = (accountNumber || '').trim();
  if (!raw) return null;
  const norm = raw.replace(/^id[\s\-_:]*/i, '').trim() || raw;
  const match = norm.match(/\d+/);
  if (!match) return null;
  const num = parseInt(match[0], 10);
  return Number.isFinite(num) && num >= 1 ? num : null;
}

export interface DailyIdBatchInfo {
  bucketIndex: number;
  startId: number;
  endId: number;
  nextStartId: number;
  nextEndId: number;
  inRangeCount: number;
}

interface DailyIdBatchState {
  date: string;
  bucketIndex: number;
}

export class StorageService {
  private static saveListeners = new Set<() => void>();

  static subscribeSave(listener: () => void): () => void {
    this.saveListeners.add(listener);
    return () => {
      this.saveListeners.delete(listener);
    };
  }

  private static notifySave(): void {
    this.saveListeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  static getCustomers(): Customer[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
      if (!data) {
        this.saveCustomers(INITIAL_CUSTOMERS);
        return INITIAL_CUSTOMERS;
      }
      const parsed: Customer[] = JSON.parse(data);
      const demoMap = new Map(INITIAL_CUSTOMERS.map((c) => [c.id, c.accountNumber]));
      return parsed.map((c) => {
        const rawNotes = c.notes || '';
        const isOldDemoOrnamentNote = OLD_DEMO_NOTE_SNIPPETS.some((snippet) =>
          rawNotes.includes(snippet)
        );
        return {
          id: c.id,
          name: c.name || '',
          accountNumber:
            c.accountNumber !== undefined ? c.accountNumber : demoMap.get(c.id) || '',
          mobile: c.mobile || '',
          address: c.address || '',
          notes: isOldDemoOrnamentNote ? '' : rawNotes,
          color: c.color || 'yellow',
          category: normalizeCustomerCategory(c.category),
          isPinned: Boolean(c.isPinned),
          isArchived: Boolean(c.isArchived),
          isSecondaryList: Boolean(c.isSecondaryList),
          archivedAt: c.archivedAt || null,
          reminderAt: c.reminderAt || null,
          reminderNote: c.reminderNote || '',
          lastCalledDate: c.lastCalledDate || null,
          calledDates: Array.isArray(c.calledDates)
            ? c.calledDates
            : c.lastCalledDate
            ? [c.lastCalledDate]
            : [],
          callHistory: Array.isArray(c.callHistory) ? c.callHistory : [],
          createdAt: c.createdAt || new Date().toISOString(),
          updatedAt: c.updatedAt || new Date().toISOString(),
        };
      });
    } catch {
      return INITIAL_CUSTOMERS;
    }
  }

  static saveCustomers(customers: Customer[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save customers', e);
    }
  }

  static getAvailableIdBuckets(customers: Customer[]): number[] {
    const bucketSet = new Set<number>();
    for (const c of customers) {
      if (c.isArchived || c.isSecondaryList) continue;
      const idNum = extractCustomerIdNumber(c.accountNumber);
      if (idNum !== null) {
        bucketSet.add(Math.floor((idNum - 1) / ID_BATCH_SIZE));
      }
    }
    return Array.from(bucketSet).sort((a, b) => a - b);
  }

  private static readDailyBatchState(): DailyIdBatchState | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DAILY_QUEUE_BATCH);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<DailyIdBatchState>;
      if (
        typeof parsed?.date === 'string' &&
        typeof parsed?.bucketIndex === 'number' &&
        Number.isInteger(parsed.bucketIndex) &&
        parsed.bucketIndex >= 0
      ) {
        return { date: parsed.date, bucketIndex: parsed.bucketIndex };
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  }

  private static saveDailyBatchState(state: DailyIdBatchState): void {
    try {
      localStorage.setItem(STORAGE_KEYS.DAILY_QUEUE_BATCH, JSON.stringify(state));
    } catch {
      // Ignore storage errors
    }
  }

  private static resolveBucketIndex(
    buckets: number[],
    todayKey: string,
    advanceSteps = 0
  ): number | null {
    if (buckets.length === 0) return null;

    const saved = this.readDailyBatchState();
    let chosen: number;

    if (!saved) {
      const idx = advanceSteps % buckets.length;
      chosen = buckets[idx];
      this.saveDailyBatchState({ date: todayKey, bucketIndex: chosen });
      return chosen;
    }

    if (saved.date === todayKey) {
      let currentPos = buckets.indexOf(saved.bucketIndex);
      if (currentPos === -1) {
        const nextGreater = buckets.findIndex((b) => b >= saved.bucketIndex);
        currentPos = nextGreater !== -1 ? nextGreater : 0;
      }
      const nextPos = (currentPos + advanceSteps) % buckets.length;
      chosen = buckets[nextPos];
      if (chosen !== saved.bucketIndex || advanceSteps > 0) {
        this.saveDailyBatchState({ date: todayKey, bucketIndex: chosen });
      }
      return chosen;
    }

    // Calendar date moved forward -> automatically advance to next 30-ID range (31-60, 61-90, etc.)
    const currentPos = buckets.indexOf(saved.bucketIndex);
    if (currentPos !== -1) {
      const step = (saved.date < todayKey ? 1 : 0) + advanceSteps;
      chosen = buckets[(currentPos + step) % buckets.length];
    } else {
      const nextGreater = buckets.find((b) => b > saved.bucketIndex);
      if (nextGreater !== undefined) {
        const basePos = buckets.indexOf(nextGreater);
        chosen = buckets[(basePos + advanceSteps) % buckets.length];
      } else {
        chosen = buckets[advanceSteps % buckets.length];
      }
    }

    this.saveDailyBatchState({ date: todayKey, bucketIndex: chosen });
    return chosen;
  }

  static buildDailyIdBatchIds(
    customers: Customer[],
    todayKey: string,
    bucketIndex: number
  ): { customerIds: string[]; startId: number; endId: number; inRangeCount: number } {
    const startId = bucketIndex * ID_BATCH_SIZE + 1;
    const endId = (bucketIndex + 1) * ID_BATCH_SIZE;
    const active = customers.filter((c) => !c.isArchived && !c.isSecondaryList);

    const inRange: Array<{ customer: Customer; idNum: number }> = [];
    const inRangeIds = new Set<string>();

    for (const c of active) {
      const idNum = extractCustomerIdNumber(c.accountNumber);
      if (idNum !== null && idNum >= startId && idNum <= endId) {
        inRange.push({ customer: c, idNum });
        inRangeIds.add(c.id);
      }
    }

    inRange.sort((a, b) => {
      if (a.idNum !== b.idNum) return a.idNum - b.idNum;
      const accCmp = (a.customer.accountNumber || '').localeCompare(
        b.customer.accountNumber || '',
        'en',
        { numeric: true, sensitivity: 'base' }
      );
      if (accCmp !== 0) return accCmp;
      const nameCmp = a.customer.name.localeCompare(b.customer.name, undefined, {
        sensitivity: 'base',
      });
      if (nameCmp !== 0) return nameCmp;
      return (
        new Date(a.customer.createdAt).getTime() -
        new Date(b.customer.createdAt).getTime()
      );
    });

    // Any today/overdue reminder outside this ID range is placed at the top so it always appears in today's list
    const extraDue = active
      .filter((c) => !inRangeIds.has(c.id) && isDueOrTodayReminder(c.reminderAt, todayKey))
      .sort(
        (a, b) =>
          new Date(a.reminderAt || 0).getTime() -
          new Date(b.reminderAt || 0).getTime()
      );

    return {
      customerIds: [...extraDue.map((c) => c.id), ...inRange.map((item) => item.customer.id)],
      startId,
      endId,
      inRangeCount: inRange.length,
    };
  }

  static getDailyIdBatchInfo(
    customers: Customer[],
    todayKey: string
  ): DailyIdBatchInfo | null {
    const buckets = this.getAvailableIdBuckets(customers);
    if (buckets.length === 0) return null;

    const bucketIndex = this.resolveBucketIndex(buckets, todayKey, 0);
    if (bucketIndex === null) return null;

    const currentPos = Math.max(0, buckets.indexOf(bucketIndex));
    const nextBucketIndex = buckets[(currentPos + 1) % buckets.length];
    const startId = bucketIndex * ID_BATCH_SIZE + 1;
    const endId = (bucketIndex + 1) * ID_BATCH_SIZE;
    const nextStartId = nextBucketIndex * ID_BATCH_SIZE + 1;
    const nextEndId = (nextBucketIndex + 1) * ID_BATCH_SIZE;

    let inRangeCount = 0;
    for (const c of customers) {
      if (c.isArchived || c.isSecondaryList) continue;
      const idNum = extractCustomerIdNumber(c.accountNumber);
      if (idNum !== null && idNum >= startId && idNum <= endId) {
        inRangeCount += 1;
      }
    }

    return {
      bucketIndex,
      startId,
      endId,
      nextStartId,
      nextEndId,
      inRangeCount,
    };
  }

  static advanceToNextDailyIdBatch(
    customers: Customer[],
    todayKey: string,
    dailyLimit: number = DEFAULT_DAILY_CALL_GOAL
  ): string[] {
    const buckets = this.getAvailableIdBuckets(customers);
    if (buckets.length === 0) {
      const fallback = this.buildSmartDailyQueue(customers, todayKey, dailyLimit, true);
      this.saveDailyQueue({ date: todayKey, customerIds: fallback });
      return fallback;
    }
    const nextBucket = this.resolveBucketIndex(buckets, todayKey, 1);
    if (nextBucket === null) return [];
    const built = this.buildDailyIdBatchIds(customers, todayKey, nextBucket);
    this.saveDailyQueue({
      date: todayKey,
      customerIds: built.customerIds,
      batchStartId: built.startId,
      batchEndId: built.endId,
    });
    return built.customerIds;
  }

  static syncBatchFromCloudIds(
    cloudIds: string[],
    customers: Customer[],
    todayKey: string
  ): boolean {
    const buckets = this.getAvailableIdBuckets(customers);
    if (buckets.length === 0 || cloudIds.length === 0) return false;

    const activeMap = new Map(
      customers
        .filter((c) => !c.isArchived && !c.isSecondaryList)
        .map((c) => [c.id, c])
    );

    const bucketCounts = new Map<number, number>();
    for (const id of cloudIds) {
      const c = activeMap.get(id);
      if (!c) continue;
      if (isDueOrTodayReminder(c.reminderAt, todayKey)) continue;
      const idNum = extractCustomerIdNumber(c.accountNumber);
      if (idNum === null) return false;
      const b = Math.floor((idNum - 1) / ID_BATCH_SIZE);
      bucketCounts.set(b, (bucketCounts.get(b) || 0) + 1);
    }

    if (bucketCounts.size !== 1) return false;
    const [cloudBucket] = Array.from(bucketCounts.keys());
    if (!buckets.includes(cloudBucket)) return false;

    const built = this.buildDailyIdBatchIds(customers, todayKey, cloudBucket);
    this.saveDailyBatchState({ date: todayKey, bucketIndex: cloudBucket });
    this.saveDailyQueue({
      date: todayKey,
      customerIds: built.customerIds,
      batchStartId: built.startId,
      batchEndId: built.endId,
    });
    return true;
  }

  static buildSmartDailyQueue(
    customers: Customer[],
    todayKey: string,
    dailyLimit: number = DEFAULT_DAILY_CALL_GOAL,
    preferUncalledToday = false
  ): string[] {
    const buckets = this.getAvailableIdBuckets(customers);
    if (buckets.length > 0) {
      const bucketIndex = this.resolveBucketIndex(
        buckets,
        todayKey,
        preferUncalledToday ? 1 : 0
      );
      if (bucketIndex !== null) {
        return this.buildDailyIdBatchIds(customers, todayKey, bucketIndex).customerIds;
      }
    }

    const limit = clampDailyGoal(dailyLimit);
    const active = customers.filter((c) => !c.isArchived && !c.isSecondaryList);

    const dueOrToday: Customer[] = [];
    const others: Customer[] = [];

    for (const c of active) {
      if (isDueOrTodayReminder(c.reminderAt, todayKey)) {
        if (!preferUncalledToday || c.lastCalledDate !== todayKey) {
          dueOrToday.push(c);
        }
        continue;
      }
      if (preferUncalledToday && c.lastCalledDate === todayKey) {
        continue;
      }
      others.push(c);
    }

    dueOrToday.sort(
      (a, b) =>
        new Date(a.reminderAt || 0).getTime() - new Date(b.reminderAt || 0).getTime()
    );

    others.sort((a, b) => {
      const aDate = a.lastCalledDate || '0000-00-00';
      const bDate = b.lastCalledDate || '0000-00-00';
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return a.id.localeCompare(b.id);
    });

    const combined = [...dueOrToday.map((c) => c.id), ...others.map((c) => c.id)];
    const targetLimit = Math.max(limit, dueOrToday.length);
    return combined.slice(0, targetLimit);
  }

  static getOrInitDailyQueue(
    customers: Customer[],
    todayKey: string,
    dailyLimit: number = DEFAULT_DAILY_CALL_GOAL
  ): string[] {
    const limit = clampDailyGoal(dailyLimit);
    try {
      const buckets = this.getAvailableIdBuckets(customers);
      if (buckets.length > 0) {
        const bucketIndex = this.resolveBucketIndex(buckets, todayKey, 0);
        if (bucketIndex !== null) {
          const built = this.buildDailyIdBatchIds(customers, todayKey, bucketIndex);
          const raw = localStorage.getItem(STORAGE_KEYS.DAILY_QUEUE);
          let needsSave = true;
          if (raw) {
            try {
              const parsed: DailyCallQueue = JSON.parse(raw);
              if (
                parsed.date === todayKey &&
                parsed.batchStartId === built.startId &&
                parsed.batchEndId === built.endId &&
                Array.isArray(parsed.customerIds) &&
                parsed.customerIds.length === built.customerIds.length &&
                parsed.customerIds.every((id, idx) => id === built.customerIds[idx])
              ) {
                needsSave = false;
              }
            } catch {
              needsSave = true;
            }
          }
          if (needsSave) {
            this.saveDailyQueue({
              date: todayKey,
              customerIds: built.customerIds,
              batchStartId: built.startId,
              batchEndId: built.endId,
            });
          }
          return built.customerIds;
        }
      }

      const freshIds = this.buildSmartDailyQueue(customers, todayKey, limit);
      this.saveDailyQueue({ date: todayKey, customerIds: freshIds });
      return freshIds;
    } catch {
      return this.buildSmartDailyQueue(customers, todayKey, limit);
    }
  }

  static saveDailyQueue(queue: DailyCallQueue): void {
    try {
      localStorage.setItem(STORAGE_KEYS.DAILY_QUEUE, JSON.stringify(queue));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save daily queue', e);
    }
  }

  static getSettings(): ShopSettings {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!data) {
        this.saveSettings(DEFAULT_SETTINGS);
        return DEFAULT_SETTINGS;
      }
      const parsed = JSON.parse(data);
      const rawShop = typeof parsed.shopName === 'string' ? parsed.shopName : '';
      const rawShopTe = typeof parsed.shopNameTe === 'string' ? parsed.shopNameTe : '';
      const cleanShop = /hani|jeweller/i.test(rawShop) ? '' : rawShop;
      const cleanShopTe = /hani|హని|జ్యువెలర్స్|jeweller/i.test(rawShopTe) ? '' : rawShopTe;
      return {
        shopName: cleanShop,
        shopNameTe: cleanShopTe,
        language: parsed.language || DEFAULT_SETTINGS.language,
        dailyCallGoal: clampDailyGoal(parsed.dailyCallGoal),
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        soundEnabled: parsed.soundEnabled !== false,
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  static saveSettings(settings: ShopSettings): void {
    try {
      localStorage.setItem(
        STORAGE_KEYS.SETTINGS,
        JSON.stringify({
          ...settings,
          dailyCallGoal: clampDailyGoal(settings.dailyCallGoal),
          theme: settings.theme === 'dark' ? 'dark' : 'light',
          soundEnabled: settings.soundEnabled !== false,
        })
      );
      this.notifySave();
    } catch (e) {
      console.error('Failed to save settings', e);
    }
  }

  static getNextCustomerId(customers: Customer[]): string {
    return `cust_${Date.now()}_${customers.length + 1}`;
  }

  static getLedgerEntries(): LedgerEntry[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.LEDGER);
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item): item is Partial<LedgerEntry> => Boolean(item && typeof item === 'object'))
        .map((item, idx): LedgerEntry => ({
          id: String(item.id || `led_${Date.now()}_${idx}`),
          customerId: String(item.customerId || ''),
          date:
            typeof item.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.date)
              ? item.date
              : getTodayDateKey(),
          type: item.type === 'credit' ? 'credit' : 'debit',
          amount: Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 ? Number(item.amount) : 0,
          note: typeof item.note === 'string' ? item.note : '',
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
          updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        }))
        .filter((e) => Boolean(e.customerId) && e.amount > 0);
    } catch {
      return [];
    }
  }

  static saveLedgerEntries(entries: LedgerEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.LEDGER, JSON.stringify(entries));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save ledger entries', e);
    }
  }

  static getNextLedgerEntryId(entries: LedgerEntry[]): string {
    return `led_${Date.now()}_${entries.length + 1}`;
  }

  static getDueListItems(): DueListItem[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DUE_LIST);
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item): item is Partial<DueListItem> => Boolean(item && typeof item === 'object'))
        .map((item, idx): DueListItem => ({
          id: String(item.id || `due_${Date.now()}_${idx}`),
          customerId: String(item.customerId || 'custom'),
          customerName: String(item.customerName || '').trim() || 'Customer',
          amount:
            Number.isFinite(Number(item.amount)) && Number(item.amount) > 0
              ? Number(item.amount)
              : 0,
          interestRate:
            Number.isFinite(Number(item.interestRate)) && Number(item.interestRate) >= 0
              ? Math.min(100, Number(item.interestRate))
              : 0,
          ratePeriod: item.ratePeriod === 'annual' ? 'annual' : 'monthly',
          calcMode: item.calcMode === 'compound' ? 'compound' : 'simple',
          startDate:
            typeof item.startDate === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.startDate)
              ? item.startDate
              : getTodayDateKey(),
          dueDate:
            typeof item.dueDate === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.dueDate)
              ? item.dueDate
              : '',
          isPaid: Boolean(item.isPaid),
          paidAt:
            typeof item.paidAt === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.paidAt)
              ? item.paidAt
              : '',
          note: typeof item.note === 'string' ? item.note : '',
          createdAt:
            typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
          updatedAt:
            typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        }))
        .filter((d) => d.amount > 0);
    } catch {
      return [];
    }
  }

  static saveDueListItems(items: DueListItem[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.DUE_LIST, JSON.stringify(items));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save due list items', e);
    }
  }

  static getNextDueItemId(items: DueListItem[]): string {
    return `due_${Date.now()}_${items.length + 1}`;
  }

  static getDailyBalanceEntries(): DailyBalanceEntry[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DAILY_BALANCE);
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item): item is Partial<DailyBalanceEntry> =>
            Boolean(item && typeof item === 'object')
        )
        .map((item, idx): DailyBalanceEntry => ({
          id: String(item.id || `dbal_${Date.now()}_${idx}`),
          accountNumber: String(item.accountNumber || '').trim().slice(0, 64),
          date:
            typeof item.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.date)
              ? item.date
              : getTodayDateKey(),
          customerName: String(item.customerName || '').trim().slice(0, 120),
          relationPrefix: String(item.relationPrefix || '').trim().slice(0, 16),
          mobile: String(item.mobile || '').trim().slice(0, 32),
          credit:
            Number.isFinite(Number(item.credit)) && Number(item.credit) >= 0
              ? Number(item.credit)
              : 0,
          debit:
            Number.isFinite(Number(item.debit)) && Number(item.debit) >= 0
              ? Number(item.debit)
              : 0,
          balance: Number.isFinite(Number(item.balance)) ? Number(item.balance) : 0,
          customerId: String(item.customerId || '').trim().slice(0, 128),
          note: String(item.note || '').slice(0, 300),
          createdAt:
            typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
          updatedAt:
            typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        }))
        .filter((item) => item.customerName.length > 0);
    } catch {
      return [];
    }
  }

  static saveDailyBalanceEntries(entries: DailyBalanceEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.DAILY_BALANCE, JSON.stringify(entries));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save daily balance entries', e);
    }
  }

  static getNextDailyBalanceId(entries: DailyBalanceEntry[]): string {
    return `dbal_${Date.now()}_${entries.length + 1}`;
  }

  static getGirviItems(): GirviItem[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.GIRVI_LIST);
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      const todayStr = getTodayDateKey();
      return parsed
        .filter((item): item is Partial<GirviItem> => Boolean(item && typeof item === 'object'))
        .map((item, idx): GirviItem => {
          const takenDate =
            typeof item.takenDate === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.takenDate)
              ? item.takenDate
              : todayStr;
          const fallbackDay = Math.min(
            31,
            Math.max(1, parseInt(takenDate.slice(8, 10), 10) || 1)
          );
          const rawDueDay = Number(item.dueDayOfMonth);
          const dueDayOfMonth =
            Number.isFinite(rawDueDay) && rawDueDay >= 1
              ? Math.min(31, Math.max(1, Math.round(rawDueDay)))
              : fallbackDay;
          const rawAmount = Number(item.amount);
          const amount =
            Number.isFinite(rawAmount) && rawAmount > 0
              ? Math.min(1000000000, Math.round(rawAmount * 100) / 100)
              : 0;
          const hasRate =
            typeof item.interestRate === 'number' ||
            (typeof item.interestRate === 'string' && String(item.interestRate).trim() !== '');
          const rawRate = hasRate ? Number(item.interestRate) : NaN;
          const interestRate =
            Number.isFinite(rawRate) && rawRate >= 0
              ? Math.min(100, Math.round(rawRate * 100) / 100)
              : 2;
          const isClosed = Boolean(item.isClosed);
          const closedDate =
            isClosed &&
            typeof item.closedDate === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.closedDate)
              ? item.closedDate
              : isClosed
              ? todayStr
              : '';
          const rawClosedAmt = Number(item.closedAmountPaid);
          const closedAmountPaid = isClosed
            ? Number.isFinite(rawClosedAmt) && rawClosedAmt >= 0
              ? Math.min(1000000000, Math.round(rawClosedAmt * 100) / 100)
              : amount
            : 0;
          const rawPayments: unknown[] = Array.isArray(item.interestPayments)
            ? item.interestPayments
            : [];
          const interestPayments: GirviInterestPayment[] = rawPayments
            .filter(
              (p): p is Partial<GirviInterestPayment> => Boolean(p && typeof p === 'object')
            )
            .map((p, pIdx) => ({
              id: String(p.id || `int_${Date.now()}_${pIdx}`).slice(0, 64),
              amount:
                Number.isFinite(Number(p.amount)) && Number(p.amount) > 0
                  ? Math.min(1000000000, Math.round(Number(p.amount) * 100) / 100)
                  : 0,
              paidDate:
                typeof p.paidDate === 'string' &&
                /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(p.paidDate)
                  ? p.paidDate
                  : todayStr,
              note: typeof p.note === 'string' ? p.note.slice(0, 200) : '',
              createdAt:
                typeof p.createdAt === 'string'
                  ? p.createdAt.slice(0, 64)
                  : new Date().toISOString(),
            }))
            .filter((p) => p.amount > 0)
            .slice(0, 240);

          return {
            id: String(item.id || `girvi_${Date.now()}_${idx}`),
            serialNumber: String(item.serialNumber || '').trim().slice(0, 64) || String(idx + 1),
            name: String(item.name || '').trim().slice(0, 120),
            mobile: typeof item.mobile === 'string' ? item.mobile.trim().slice(0, 32) : '',
            address: String(item.address || '').trim().slice(0, 300),
            amount,
            interestRate,
            takenDate,
            dueDayOfMonth,
            interestPayments,
            isClosed,
            closedDate,
            closedAmountPaid,
            notes: typeof item.notes === 'string' ? item.notes.slice(0, 500) : '',
            reminderDate:
              typeof item.reminderDate === 'string' &&
              /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.reminderDate)
                ? item.reminderDate
                : '',
            reminderNote:
              typeof item.reminderNote === 'string' ? item.reminderNote.slice(0, 300) : '',
            createdAt:
              typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
            updatedAt:
              typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
          };
        })
        .filter((item) => item.name.length > 0 && item.amount > 0);
    } catch {
      return [];
    }
  }

  static saveGirviItems(items: GirviItem[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.GIRVI_LIST, JSON.stringify(items));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save girvi items', e);
    }
  }

  static getNextGirviId(items: GirviItem[]): string {
    return `girvi_${Date.now()}_${items.length + 1}`;
  }

  static getNextGirviSerialNumber(items: GirviItem[]): string {
    let maxNum = 0;
    for (const item of items) {
      const match = String(item.serialNumber || '').trim().match(/^\d+$/);
      if (match) {
        const n = parseInt(match[0], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    return String(maxNum + 1);
  }

  static getSchemeItems(): SchemeItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SCHEME_LIST);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const todayStr = getTodayDateKey();
      return parsed
        .filter((item): item is Partial<SchemeItem> => Boolean(item && typeof item === 'object'))
        .map((item, idx): SchemeItem => {
          const startDate =
            typeof item.startDate === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.startDate)
              ? item.startDate
              : todayStr;
          const rawMonths = Number(item.totalMonths);
          const totalMonths =
            Number.isFinite(rawMonths) && rawMonths >= 1
              ? Math.min(120, Math.max(1, Math.round(rawMonths)))
              : 11;
          const rawMonthly = Number(item.monthlyInstallment);
          const monthlyInstallment =
            Number.isFinite(rawMonthly) && rawMonthly >= 0
              ? Math.min(1000000000, Math.round(rawMonthly * 100) / 100)
              : 0;
          const rawPayments: unknown[] = Array.isArray(item.payments) ? item.payments : [];
          const payments: SchemePayment[] = rawPayments
            .filter((p): p is Partial<SchemePayment> => Boolean(p && typeof p === 'object'))
            .map((p, pIdx) => {
              const rawMonthNum = Number(p.monthNumber);
              const monthNumber =
                Number.isFinite(rawMonthNum) && rawMonthNum >= 1
                  ? Math.min(240, Math.max(1, Math.round(rawMonthNum)))
                  : Math.min(totalMonths, pIdx + 1);
              return {
                id: String(p.id || `spay_${Date.now()}_${pIdx}`).slice(0, 64),
                monthNumber,
                amount:
                  Number.isFinite(Number(p.amount)) && Number(p.amount) > 0
                    ? Math.min(1000000000, Math.round(Number(p.amount) * 100) / 100)
                    : 0,
                paidDate:
                  typeof p.paidDate === 'string' &&
                  /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(p.paidDate)
                    ? p.paidDate
                    : todayStr,
                note: typeof p.note === 'string' ? p.note.slice(0, 200) : '',
                createdAt:
                  typeof p.createdAt === 'string'
                    ? p.createdAt.slice(0, 64)
                    : new Date().toISOString(),
              };
            })
            .filter((p) => p.amount > 0)
            .slice(0, 240);

          const isClosed = Boolean(item.isClosed);
          const closedDate =
            isClosed &&
            typeof item.closedDate === 'string' &&
            /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.closedDate)
              ? item.closedDate
              : isClosed
              ? todayStr
              : '';
          const totalPaidSum =
            Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
          const rawFinal = Number(item.finalAmountPaid);
          const finalAmountPaid = isClosed
            ? Number.isFinite(rawFinal) && rawFinal >= 0
              ? Math.min(1000000000, Math.round(rawFinal * 100) / 100)
              : totalPaidSum
            : 0;

          return {
            id: String(item.id || `scheme_${Date.now()}_${idx}`),
            schemeId: String(item.schemeId || '').trim().slice(0, 64) || `S-${idx + 1}`,
            customerId: String(item.customerId || '').trim().slice(0, 64),
            customerName: String(item.customerName || '').trim().slice(0, 120),
            mobile: typeof item.mobile === 'string' ? item.mobile.trim().slice(0, 32) : '',
            address: String(item.address || '').trim().slice(0, 300),
            monthlyInstallment,
            totalMonths,
            startDate,
            payments,
            isClosed,
            closedDate,
            finalAmountPaid,
            notes: typeof item.notes === 'string' ? item.notes.slice(0, 500) : '',
            reminderDate:
              typeof item.reminderDate === 'string' &&
              /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.reminderDate)
                ? item.reminderDate
                : '',
            reminderNote:
              typeof item.reminderNote === 'string' ? item.reminderNote.slice(0, 300) : '',
            createdAt:
              typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
            updatedAt:
              typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
          };
        })
        .filter((item) => item.customerName.length > 0 && item.schemeId.length > 0);
    } catch {
      return [];
    }
  }

  static saveSchemeItems(items: SchemeItem[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.SCHEME_LIST, JSON.stringify(items));
      this.notifySave();
    } catch (e) {
      console.error('Failed to save scheme items', e);
    }
  }

  static getNextSchemeId(items: SchemeItem[]): string {
    return `scheme_${Date.now()}_${items.length + 1}`;
  }

  static getNextSchemeCode(items: SchemeItem[]): string {
    let maxNum = 0;
    for (const item of items) {
      const cleaned = String(item.schemeId || '')
        .trim()
        .replace(/^s[\s\-_:]*/i, '');
      const match = cleaned.match(/^\d+$/);
      if (match) {
        const n = parseInt(match[0], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    return `S-${maxNum + 1}`;
  }
}
