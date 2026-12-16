export type Language = 'en' | 'te';

export type ActiveTab =
  | 'customers'
  | 'duelist'
  | 'ledger'
  | 'dashboard'
  | 'calendar'
  | 'today20'
  | 'archive'
  | 'settings';

export type ColorNoteColor =
  | 'yellow'
  | 'green'
  | 'blue'
  | 'rose'
  | 'purple'
  | 'orange'
  | 'cyan'
  | 'amber';

export type CustomerCategory = 'regular' | 'vip' | 'new' | 'wholesale';

export type ColorNoteViewMode = 'grid' | 'list' | 'compact';
export type ColorNoteSortOption =
  | 'id_serial'
  | 'newest'
  | 'oldest'
  | 'alphabetical'
  | 'modified'
  | 'color'
  | 'reminder';

export type CallOutcome =
  | 'spoke'
  | 'interested'
  | 'no_answer'
  | 'busy'
  | 'followup_scheduled';

export interface CallHistoryEntry {
  id: string;
  calledAt: string; // ISO timestamp
  outcome: CallOutcome;
  note: string;
}

export interface Customer {
  id: string; // e.g., 'HN-1001'
  name: string;
  accountNumber: string;
  mobile: string;
  address: string;
  notes: string;
  color: ColorNoteColor;
  category?: CustomerCategory;
  isPinned: boolean;
  isArchived?: boolean;
  isSecondaryList?: boolean;
  archivedAt?: string | null;
  reminderAt?: string | null; // ISO string for follow-up reminder
  reminderNote?: string;
  lastCalledDate?: string | null; // 'YYYY-MM-DD'
  calledDates?: string[]; // Array of 'YYYY-MM-DD' dates called
  callHistory?: CallHistoryEntry[];
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface DailyCallQueue {
  date: string; // 'YYYY-MM-DD'
  customerIds: string[];
  batchStartId?: number;
  batchEndId?: number;
}

export interface ShopSettings {
  shopName: string;
  shopNameTe: string;
  language: Language;
  dailyCallGoal: number;
  theme?: 'light' | 'dark';
  soundEnabled?: boolean;
}

export type LedgerEntryType = 'credit' | 'debit';

export interface LedgerEntry {
  id: string;
  customerId: string;
  date: string; // 'YYYY-MM-DD'
  type: LedgerEntryType;
  amount: number;
  note: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export type InterestRatePeriod = 'monthly' | 'annual';
export type InterestCalcMode = 'simple' | 'compound';

export interface DueListItem {
  id: string;
  customerId: string; // Customer ID or 'custom'
  customerName: string; // Display name
  amount: number; // Principal amount
  interestRate: number; // % rate
  ratePeriod: InterestRatePeriod;
  calcMode: InterestCalcMode;
  startDate: string; // 'YYYY-MM-DD'
  dueDate: string; // 'YYYY-MM-DD' or ''
  isPaid: boolean;
  paidAt: string; // 'YYYY-MM-DD' or ''
  note: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface DailyBalanceEntry {
  id: string;
  accountNumber: string; // e.g., '559'
  date: string; // 'YYYY-MM-DD'
  customerName: string; // e.g., 'DEVERI'
  relationPrefix?: string; // optional 'S/O', 'W/O', 'D/O'
  mobile?: string; // e.g., '9848012345'
  credit?: number; // Credit amount
  debit?: number; // Debit amount
  balance: number; // Balance amount
  customerId?: string; // linked Customer ID or ''
  note?: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface FullDatabaseBackup {
  schemaVersion: number;
  app: string;
  exportedAt: string;
  counts: {
    customers: number;
    ledgerEntries: number;
    dueListItems: number;
    dailyBalanceEntries?: number;
    dailyQueue: number;
  };
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  dueListItems: DueListItem[];
  dailyBalanceEntries?: DailyBalanceEntry[];
  dailyQueue: DailyCallQueue;
  settings: ShopSettings;
  uiPreferences?: {
    viewMode?: string | null;
    sortOption?: string | null;
  };
}


