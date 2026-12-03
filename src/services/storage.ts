import {
  Customer,
  DailyBalanceEntry,
  DailyCallQueue,
  DueListItem,
  LedgerEntry,
  ShopSettings,
} from '../types';
import { normalizeCustomerCategory } from '../utils/customerCategories';

const STORAGE_KEYS = {
  CUSTOMERS: 'hani_crm_customers_v1',
  SETTINGS: 'hani_crm_settings_v1',
  DAILY_QUEUE: 'hani_crm_daily_queue_v1',
  LEDGER: 'hani_crm_ledger_v1',
  DUE_LIST: 'hani_crm_duelist_v1',
  DAILY_BALANCE: 'hani_crm_daily_balance_v1',
};

export const DEFAULT_DAILY_CALL_GOAL = 20;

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
    accountNumber: '5001',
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
    accountNumber: '5002',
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
    accountNumber: '5003',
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
    accountNumber: '5004',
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
    accountNumber: '5005',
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
    accountNumber: '5006',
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
    accountNumber: '5007',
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
    accountNumber: '5008',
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

  static buildSmartDailyQueue(
    customers: Customer[],
    todayKey: string,
    dailyLimit: number = DEFAULT_DAILY_CALL_GOAL,
    preferUncalledToday = false
  ): string[] {
    const limit = clampDailyGoal(dailyLimit);
    const active = customers.filter((c) => !c.isArchived);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    // 1. Customers with due or today's follow-up reminder come first
    const dueOrTodayIds: string[] = [];
    const others: Customer[] = [];

    for (const c of active) {
      if (preferUncalledToday && c.lastCalledDate === todayKey) {
        continue;
      }
      if (c.reminderAt) {
        const ts = new Date(c.reminderAt).getTime();
        if (!isNaN(ts) && ts <= endOfToday.getTime()) {
          dueOrTodayIds.push(c.id);
          continue;
        }
      }
      others.push(c);
    }

    // 2. Sort remaining customers by least-recently-called first, then pinned
    others.sort((a, b) => {
      const aDate = a.lastCalledDate || '0000-00-00';
      const bDate = b.lastCalledDate || '0000-00-00';
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return a.id.localeCompare(b.id);
    });

    const combined = [...dueOrTodayIds, ...others.map((c) => c.id)];
    return combined.slice(0, limit);
  }

  static getOrInitDailyQueue(
    customers: Customer[],
    todayKey: string,
    dailyLimit: number = DEFAULT_DAILY_CALL_GOAL
  ): string[] {
    const limit = clampDailyGoal(dailyLimit);
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DAILY_QUEUE);
      const activeMap = new Map(
        customers.filter((c) => !c.isArchived).map((c) => [c.id, c])
      );

      if (raw) {
        const parsed: DailyCallQueue = JSON.parse(raw);
        if (parsed.date === todayKey && Array.isArray(parsed.customerIds)) {
          const validIds = parsed.customerIds.filter((id) => activeMap.has(id));
          const idSet = new Set(validIds);

          const endOfToday = new Date();
          endOfToday.setHours(23, 59, 59, 999);

          for (const c of activeMap.values()) {
            if (idSet.has(c.id)) continue;
            if (c.reminderAt) {
              const ts = new Date(c.reminderAt).getTime();
              if (!isNaN(ts) && ts <= endOfToday.getTime() && validIds.length < limit) {
                validIds.unshift(c.id);
                idSet.add(c.id);
              }
            }
          }

          // If dailyLimit was increased or slots freed up, fill up to the custom limit
          if (validIds.length < limit) {
            const fillIds = this.buildSmartDailyQueue(customers, todayKey, limit);
            for (const fid of fillIds) {
              if (validIds.length >= limit) break;
              if (!idSet.has(fid)) {
                validIds.push(fid);
                idSet.add(fid);
              }
            }
          }

          // If dailyLimit was decreased, prioritize already-called today + top items up to limit
          let finalIds = validIds;
          if (validIds.length > limit) {
            const calledTodayIds = validIds.filter(
              (id) => activeMap.get(id)?.lastCalledDate === todayKey
            );
            const uncalledIds = validIds.filter(
              (id) => activeMap.get(id)?.lastCalledDate !== todayKey
            );
            finalIds = [...calledTodayIds, ...uncalledIds].slice(0, limit);
          }

          const changed =
            finalIds.length !== parsed.customerIds.length ||
            finalIds.some((id, idx) => id !== parsed.customerIds[idx]);
          if (changed) {
            this.saveDailyQueue({ date: todayKey, customerIds: finalIds });
          }
          return finalIds;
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
}
