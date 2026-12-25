export type DailyAccountNoteColor =
  | 'yellow'
  | 'orange'
  | 'red'
  | 'green'
  | 'blue'
  | 'purple'
  | 'teal'
  | 'gray';

export type DailyAccountTxType = 'credit' | 'deposit';

export interface DailyAccountCustomer {
  id: string;
  acNo: string;
  name: string;
  mobile: string;
  address: string;
  openingBalance: number;
  currentBalance: number;
  registrationDate: string; // 'YYYY-MM-DD'
  notes: string;
  color: DailyAccountNoteColor;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface DailyAccountTransaction {
  id: string;
  customerId: string;
  acNo: string;
  customerName: string;
  date: string; // 'YYYY-MM-DD'
  time: string; // 'HH:mm:ss'
  type: DailyAccountTxType;
  previousBalance: number;
  amount: number;
  closingBalance: number;
  notes: string;
  createdAt: string; // ISO
}

export interface DailyAccountsSnapshot {
  customers: DailyAccountCustomer[];
  transactions: DailyAccountTransaction[];
}

export interface DailyAccountsBackupPayload {
  app: 'DAILY CUSTOMER ACCOUNTS APP';
  schemaVersion: 1;
  exportedAt: string;
  counts: {
    customers: number;
    transactions: number;
  };
  customers: DailyAccountCustomer[];
  transactions: DailyAccountTransaction[];
}

const DB_NAME = 'daily_customer_accounts_db';
const DB_VERSION = 1;
const STORE_CUSTOMERS = 'customers';
const STORE_TRANSACTIONS = 'transactions';
const LAST_BACKUP_KEY = 'daily_accounts_last_backup_at';

function roundMoney(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe * 100) / 100;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTimeKey(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function getLastBackupTimestamp(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

export function setLastBackupTimestamp(iso: string = new Date().toISOString()): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, iso);
  } catch {
    // ignore storage quota errors
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported on this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CUSTOMERS)) {
        const custStore = db.createObjectStore(STORE_CUSTOMERS, { keyPath: 'id' });
        custStore.createIndex('acNo', 'acNo', { unique: true });
        custStore.createIndex('name', 'name', { unique: false });
        custStore.createIndex('mobile', 'mobile', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_TRANSACTIONS)) {
        const txStore = db.createObjectStore(STORE_TRANSACTIONS, { keyPath: 'id' });
        txStore.createIndex('customerId', 'customerId', { unique: false });
        txStore.createIndex('date', 'date', { unique: false });
        txStore.createIndex('type', 'type', { unique: false });
        txStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Failed to open local IndexedDB database.'));
  });
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB operation failed.'));
  });
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction error.'));
  });
}

function sortTransactionsChronologically(
  txs: DailyAccountTransaction[]
): DailyAccountTransaction[] {
  return [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
    return a.id.localeCompare(b.id);
  });
}

/**
 * Recomputes the exact running balance chain for a single customer so historical
 * balances always stay accurate even if an opening balance changes or an entry is deleted.
 */
function recomputeCustomerChain(
  customer: DailyAccountCustomer,
  customerTxs: DailyAccountTransaction[]
): {
  updatedCustomer: DailyAccountCustomer;
  updatedTransactions: DailyAccountTransaction[];
} {
  let running = roundMoney(customer.openingBalance);
  const ordered = sortTransactionsChronologically(customerTxs);
  const updatedTransactions = ordered.map((t) => {
    const prev = running;
    const amt = Math.max(0, roundMoney(t.amount));
    const closing = t.type === 'credit' ? roundMoney(prev + amt) : roundMoney(prev - amt);
    running = closing;
    return {
      ...t,
      acNo: customer.acNo,
      customerName: customer.name,
      previousBalance: prev,
      amount: amt,
      closingBalance: closing,
    };
  });

  return {
    updatedCustomer: {
      ...customer,
      currentBalance: running,
    },
    updatedTransactions,
  };
}

export function generateNextAcNo(customers: DailyAccountCustomer[]): string {
  let maxNum = 1000;
  for (const c of customers) {
    const match = String(c.acNo || '').match(/(\d+)/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `AC-${maxNum + 1}`;
}

export async function loadDailyAccountsSnapshot(): Promise<DailyAccountsSnapshot> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readonly');
    const [customers, transactions] = await Promise.all([
      requestToPromise<DailyAccountCustomer[]>(tx.objectStore(STORE_CUSTOMERS).getAll()),
      requestToPromise<DailyAccountTransaction[]>(tx.objectStore(STORE_TRANSACTIONS).getAll()),
    ]);
    await waitForTransaction(tx);

    const sortedCustomers = [...(customers || [])].sort((a, b) => {
      const na = parseInt(String(a.acNo || '').replace(/\D+/g, ''), 10);
      const nb = parseInt(String(b.acNo || '').replace(/\D+/g, ''), 10);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
      return a.acNo.localeCompare(b.acNo);
    });

    const sortedTransactions = sortTransactionsChronologically(transactions || []);
    return {
      customers: sortedCustomers,
      transactions: sortedTransactions,
    };
  } finally {
    db.close();
  }
}

export async function getDailyAccountsCustomerCount(): Promise<number> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS], 'readonly');
    const count = await requestToPromise<number>(tx.objectStore(STORE_CUSTOMERS).count());
    await waitForTransaction(tx);
    return count || 0;
  } catch {
    return 0;
  } finally {
    db.close();
  }
}

export interface SaveDailyAccountCustomerInput {
  id?: string;
  acNo?: string;
  name: string;
  mobile: string;
  address: string;
  openingBalance: number;
  registrationDate: string;
  notes: string;
  color: DailyAccountNoteColor;
}

export async function saveDailyAccountCustomer(
  input: SaveDailyAccountCustomerInput
): Promise<DailyAccountCustomer> {
  const name = input.name.trim().slice(0, 120);
  if (!name) {
    throw new Error('Customer name is required.');
  }
  const openingBalance = roundMoney(Number(input.openingBalance));
  if (!Number.isFinite(openingBalance) || openingBalance < 0) {
    throw new Error('Opening balance must be 0 or greater.');
  }

  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const txStore = tx.objectStore(STORE_TRANSACTIONS);
    const nowIso = new Date().toISOString();

    const existingAll = await requestToPromise<DailyAccountCustomer[]>(custStore.getAll());
    const existing = input.id
      ? existingAll.find((c) => c.id === input.id) || null
      : null;

    if (existing) {
      const targetAcNo = (input.acNo || existing.acNo).trim().slice(0, 32);
      const duplicateAc = existingAll.find(
        (c) => c.id !== existing.id && c.acNo.toLowerCase() === targetAcNo.toLowerCase()
      );
      if (duplicateAc) {
        throw new Error(`A/C Number ${targetAcNo} already exists.`);
      }

      const custTxIndex = txStore.index('customerId');
      const customerTxs = await requestToPromise<DailyAccountTransaction[]>(
        custTxIndex.getAll(existing.id)
      );

      const baseCustomer: DailyAccountCustomer = {
        ...existing,
        acNo: targetAcNo,
        name,
        mobile: input.mobile.trim().slice(0, 32),
        address: input.address.trim().slice(0, 300),
        openingBalance,
        registrationDate:
          /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.registrationDate)
            ? input.registrationDate
            : existing.registrationDate,
        notes: input.notes.trim().slice(0, 1000),
        color: input.color,
        updatedAt: nowIso,
      };

      const { updatedCustomer, updatedTransactions } = recomputeCustomerChain(
        baseCustomer,
        customerTxs || []
      );

      custStore.put(updatedCustomer);
      for (const t of updatedTransactions) {
        txStore.put(t);
      }

      await waitForTransaction(tx);
      return updatedCustomer;
    }

    const nextAcNo = (input.acNo || '').trim() || generateNextAcNo(existingAll || []);
    const duplicateAc = (existingAll || []).find(
      (c) => c.acNo.toLowerCase() === nextAcNo.toLowerCase()
    );
    if (duplicateAc) {
      throw new Error(`A/C Number ${nextAcNo} already exists.`);
    }

    const newCustomer: DailyAccountCustomer = {
      id: generateId('dca_cust'),
      acNo: nextAcNo.slice(0, 32),
      name,
      mobile: input.mobile.trim().slice(0, 32),
      address: input.address.trim().slice(0, 300),
      openingBalance,
      currentBalance: openingBalance,
      registrationDate:
        /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.registrationDate)
          ? input.registrationDate
          : getLocalDateKey(),
      notes: input.notes.trim().slice(0, 1000),
      color: input.color,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    custStore.add(newCustomer);
    await waitForTransaction(tx);
    return newCustomer;
  } finally {
    db.close();
  }
}

export async function deleteDailyAccountCustomer(customerId: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const txStore = tx.objectStore(STORE_TRANSACTIONS);

    custStore.delete(customerId);
    const keys = await requestToPromise<IDBValidKey[]>(
      txStore.index('customerId').getAllKeys(customerId)
    );
    for (const key of keys || []) {
      txStore.delete(key);
    }

    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}

export interface AddDailyAccountTransactionInput {
  requestId: string; // Idempotency key to prevent duplicate submissions
  customerId: string;
  date: string; // 'YYYY-MM-DD'
  type: DailyAccountTxType;
  amount: number;
  notes: string;
}

export async function addDailyAccountTransaction(
  input: AddDailyAccountTransactionInput
): Promise<{
  transaction: DailyAccountTransaction;
  customer: DailyAccountCustomer;
}> {
  const amount = roundMoney(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than 0.');
  }
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.date)) {
    throw new Error('Please choose a valid date.');
  }

  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const txStore = tx.objectStore(STORE_TRANSACTIONS);

    // Prevent duplicate submission with the same requestId
    const existingSameId = await requestToPromise<DailyAccountTransaction | undefined>(
      txStore.get(input.requestId)
    );
    if (existingSameId) {
      const cust = await requestToPromise<DailyAccountCustomer | undefined>(
        custStore.get(existingSameId.customerId)
      );
      await waitForTransaction(tx);
      if (cust) {
        return { transaction: existingSameId, customer: cust };
      }
      throw new Error('Duplicate transaction ignored.');
    }

    const customer = await requestToPromise<DailyAccountCustomer | undefined>(
      custStore.get(input.customerId)
    );
    if (!customer) {
      throw new Error('Selected customer not found.');
    }

    const existingTxs = await requestToPromise<DailyAccountTransaction[]>(
      txStore.index('customerId').getAll(customer.id)
    );

    const now = new Date();
    const nowIso = now.toISOString();
    const draftTx: DailyAccountTransaction = {
      id: input.requestId || generateId('dca_tx'),
      customerId: customer.id,
      acNo: customer.acNo,
      customerName: customer.name,
      date: input.date,
      time: getLocalTimeKey(now),
      type: input.type,
      previousBalance: customer.currentBalance,
      amount,
      closingBalance: customer.currentBalance,
      notes: input.notes.trim().slice(0, 500),
      createdAt: nowIso,
    };

    const { updatedCustomer, updatedTransactions } = recomputeCustomerChain(
      { ...customer, updatedAt: nowIso },
      [...(existingTxs || []), draftTx]
    );

    // Strictly prevent overpayment / negative balance anywhere in the ledger chain
    if (input.type === 'deposit') {
      const hasNegative = updatedTransactions.some((t) => t.closingBalance < -0.001);
      if (hasNegative) {
        throw new Error(
          'Deposit amount cannot exceed the outstanding balance.'
        );
      }
    }

    custStore.put(updatedCustomer);
    for (const t of updatedTransactions) {
      txStore.put(t);
    }

    await waitForTransaction(tx);
    const savedTx =
      updatedTransactions.find((t) => t.id === draftTx.id) || draftTx;
    return { transaction: savedTx, customer: updatedCustomer };
  } finally {
    db.close();
  }
}

export async function deleteDailyAccountTransaction(
  transactionId: string
): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const txStore = tx.objectStore(STORE_TRANSACTIONS);

    const target = await requestToPromise<DailyAccountTransaction | undefined>(
      txStore.get(transactionId)
    );
    if (!target) {
      await waitForTransaction(tx);
      return;
    }

    txStore.delete(transactionId);
    const customer = await requestToPromise<DailyAccountCustomer | undefined>(
      custStore.get(target.customerId)
    );
    if (customer) {
      const remaining = (
        await requestToPromise<DailyAccountTransaction[]>(
          txStore.index('customerId').getAll(customer.id)
        )
      ).filter((t) => t.id !== transactionId);

      const { updatedCustomer, updatedTransactions } = recomputeCustomerChain(
        { ...customer, updatedAt: new Date().toISOString() },
        remaining
      );
      custStore.put(updatedCustomer);
      for (const t of updatedTransactions) {
        txStore.put(t);
      }
    }

    await waitForTransaction(tx);
  } finally {
    db.close();
  }
}

export async function createDailyAccountsBackupPayload(): Promise<DailyAccountsBackupPayload> {
  const snapshot = await loadDailyAccountsSnapshot();
  return {
    app: 'DAILY CUSTOMER ACCOUNTS APP',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    counts: {
      customers: snapshot.customers.length,
      transactions: snapshot.transactions.length,
    },
    customers: snapshot.customers,
    transactions: snapshot.transactions,
  };
}

const VALID_COLORS: DailyAccountNoteColor[] = [
  'yellow',
  'orange',
  'red',
  'green',
  'blue',
  'purple',
  'teal',
  'gray',
];

export async function importDailyAccountsBackup(
  raw: unknown
): Promise<{ customers: number; transactions: number }> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.customers) || !Array.isArray(obj.transactions)) {
    throw new Error('Backup file must contain customers and transactions lists.');
  }

  const nowIso = new Date().toISOString();
  const safeCustomers: DailyAccountCustomer[] = obj.customers
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c, idx) => {
      const rawColor = String(c.color || 'yellow') as DailyAccountNoteColor;
      const color = VALID_COLORS.includes(rawColor) ? rawColor : 'yellow';
      const opening = Math.max(0, roundMoney(Number(c.openingBalance) || 0));
      return {
        id: String(c.id || `dca_cust_imp_${Date.now()}_${idx}`),
        acNo: String(c.acNo || `AC-${1001 + idx}`).trim().slice(0, 32),
        name: String(c.name || '').trim().slice(0, 120),
        mobile: String(c.mobile || '').trim().slice(0, 32),
        address: String(c.address || '').trim().slice(0, 300),
        openingBalance: opening,
        currentBalance: opening,
        registrationDate:
          typeof c.registrationDate === 'string' &&
          /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(c.registrationDate)
            ? c.registrationDate
            : getLocalDateKey(),
        notes: String(c.notes || '').slice(0, 1000),
        color,
        createdAt: typeof c.createdAt === 'string' ? c.createdAt : nowIso,
        updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : nowIso,
      };
    })
    .filter((c) => c.name.length > 0);

  const custIdSet = new Set(safeCustomers.map((c) => c.id));
  const safeTxs: DailyAccountTransaction[] = obj.transactions
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t, idx) => ({
      id: String(t.id || `dca_tx_imp_${Date.now()}_${idx}`),
      customerId: String(t.customerId || ''),
      acNo: String(t.acNo || ''),
      customerName: String(t.customerName || ''),
      date:
        typeof t.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(t.date)
          ? t.date
          : getLocalDateKey(),
      time: typeof t.time === 'string' && t.time ? t.time : '00:00:00',
      type: (t.type === 'deposit' ? 'deposit' : 'credit') as DailyAccountTxType,
      previousBalance: roundMoney(Number(t.previousBalance) || 0),
      amount: Math.max(0, roundMoney(Number(t.amount) || 0)),
      closingBalance: roundMoney(Number(t.closingBalance) || 0),
      notes: String(t.notes || '').slice(0, 500),
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : nowIso,
    }))
    .filter((t) => custIdSet.has(t.customerId) && t.amount > 0);

  const txByCustomer = new Map<string, DailyAccountTransaction[]>();
  for (const t of safeTxs) {
    const list = txByCustomer.get(t.customerId) || [];
    list.push(t);
    txByCustomer.set(t.customerId, list);
  }

  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
    const custStore = tx.objectStore(STORE_CUSTOMERS);
    const txStore = tx.objectStore(STORE_TRANSACTIONS);

    custStore.clear();
    txStore.clear();

    let totalTxs = 0;
    for (const c of safeCustomers) {
      const { updatedCustomer, updatedTransactions } = recomputeCustomerChain(
        c,
        txByCustomer.get(c.id) || []
      );
      custStore.put(updatedCustomer);
      for (const ut of updatedTransactions) {
        txStore.put(ut);
        totalTxs += 1;
      }
    }

    await waitForTransaction(tx);
    return { customers: safeCustomers.length, transactions: totalTxs };
  } finally {
    db.close();
  }
}

export function createTransactionRequestId(): string {
  return generateId('dca_tx');
}
