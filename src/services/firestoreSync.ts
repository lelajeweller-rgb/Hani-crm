import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CallHistoryEntry,
  CallOutcome,
  ColorNoteColor,
  Customer,
  CustomerCategory,
  DailyBalanceEntry,
  DailyCallQueue,
  DueListItem,
  GirviInterestPayment,
  GirviItem,
  InterestCalcMode,
  InterestRatePeriod,
  Language,
  LedgerEntry,
  LedgerEntryType,
  SchemeItem,
  SchemePayment,
  ShopSettings,
} from '../types';
import { clampDailyGoal, DEFAULT_SETTINGS } from './storage';
import { normalizeCustomerCategory } from '../utils/customerCategories';

const ALLOWED_COLORS = new Set<ColorNoteColor>([
  'white',
  'yellow',
  'green',
  'blue',
  'rose',
  'purple',
  'orange',
  'cyan',
  'amber',
]);

const ALLOWED_OUTCOMES = new Set<CallOutcome>([
  'spoke',
  'interested',
  'no_answer',
  'busy',
  'followup_scheduled',
]);

const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const DATE_KEY_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export function sanitizeFirestoreId(rawId: string, fallbackPrefix = 'cust'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  if (cleaned.length >= 1 && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

function toIsoString(value: unknown, fallback?: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }
  return fallback || new Date().toISOString();
}

function sanitizeColor(color: unknown): ColorNoteColor {
  return typeof color === 'string' && ALLOWED_COLORS.has(color as ColorNoteColor)
    ? (color as ColorNoteColor)
    : 'yellow';
}

function sanitizeCategory(category: unknown): CustomerCategory {
  return normalizeCustomerCategory(category);
}

function sanitizeCalledDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 16);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
    if (unique.length >= 365) break;
  }
  return unique.sort();
}

function sanitizeCallHistory(raw: unknown): CallHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const sanitized: CallHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<CallHistoryEntry>;
    const outcome =
      typeof entry.outcome === 'string' && ALLOWED_OUTCOMES.has(entry.outcome as CallOutcome)
        ? (entry.outcome as CallOutcome)
        : 'spoke';
    sanitized.push({
      id: sanitizeFirestoreId(String(entry.id || `call_${sanitized.length + 1}`), 'call').slice(
        0,
        64
      ),
      calledAt: String(entry.calledAt || new Date().toISOString()).slice(0, 64),
      outcome,
      note: String(entry.note || '').slice(0, 300),
    });
    if (sanitized.length >= 50) break;
  }
  return sanitized;
}

function buildCustomerMutableFields(customer: Customer) {
  const safeName = String(customer.name || '').trim().slice(0, 120) || 'Customer';
  return {
    name: safeName,
    accountNumber: String(customer.accountNumber || '').slice(0, 64),
    mobile: String(customer.mobile || '').slice(0, 32),
    address: String(customer.address || '').slice(0, 300),
    notes: String(customer.notes || '').slice(0, 2000),
    color: sanitizeColor(customer.color),
    category: sanitizeCategory(customer.category),
    isPinned: Boolean(customer.isPinned),
    isArchived: Boolean(customer.isArchived),
    isSecondaryList: Boolean(customer.isSecondaryList),
    archivedAt: customer.archivedAt ? String(customer.archivedAt).slice(0, 64) : '',
    reminderAt: customer.reminderAt ? String(customer.reminderAt).slice(0, 64) : '',
    reminderNote: String(customer.reminderNote || '').slice(0, 300),
    lastCalledDate: customer.lastCalledDate
      ? String(customer.lastCalledDate).slice(0, 16)
      : '',
    calledDates: sanitizeCalledDates(customer.calledDates),
    callHistory: sanitizeCallHistory(customer.callHistory),
  };
}

function buildCustomerCreatePayload(customer: Customer, uid: string, cleanId: string) {
  return {
    id: cleanId,
    ownerId: uid,
    ...buildCustomerMutableFields(customer),
    clientCreatedAt: String(customer.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function mapDocToCustomer(id: string, data: Record<string, unknown>): Customer {
  const createdIso = toIsoString(data.clientCreatedAt || data.createdAt);
  const updatedIso = toIsoString(data.updatedAt, createdIso);
  const archivedAt =
    typeof data.archivedAt === 'string' && data.archivedAt.trim().length > 0
      ? data.archivedAt
      : null;
  const reminderAt =
    typeof data.reminderAt === 'string' && data.reminderAt.trim().length > 0
      ? data.reminderAt
      : null;
  const lastCalledDate =
    typeof data.lastCalledDate === 'string' && data.lastCalledDate.trim().length > 0
      ? data.lastCalledDate
      : null;

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    name: typeof data.name === 'string' ? data.name : '',
    accountNumber: typeof data.accountNumber === 'string' ? data.accountNumber : '',
    mobile: typeof data.mobile === 'string' ? data.mobile : '',
    address: typeof data.address === 'string' ? data.address : '',
    notes: typeof data.notes === 'string' ? data.notes : '',
    color: sanitizeColor(data.color),
    category: sanitizeCategory(data.category),
    isPinned: Boolean(data.isPinned),
    isArchived: Boolean(data.isArchived),
    isSecondaryList: Boolean(data.isSecondaryList),
    archivedAt,
    reminderAt,
    reminderNote: typeof data.reminderNote === 'string' ? data.reminderNote : '',
    lastCalledDate,
    calledDates: sanitizeCalledDates(data.calledDates),
    callHistory: sanitizeCallHistory(data.callHistory),
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export function subscribeUserCustomers(
  uid: string,
  onData: (customers: Customer[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/customers`;
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapDocToCustomer(d.id, d.data() as Record<string, unknown>)
      );
      list.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserSettings(
  uid: string,
  onData: (settings: Partial<ShopSettings> | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, path);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const language: Language = data.language === 'en' ? 'en' : 'te';
      const theme = data.theme === 'dark' ? 'dark' : 'light';
      onData({
        language,
        dailyCallGoal: clampDailyGoal(data.dailyCallGoal),
        theme,
        soundEnabled: data.soundEnabled !== false,
      });
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeDailyQueue(
  uid: string,
  dateKey: string,
  onData: (customerIds: string[] | null) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!DATE_KEY_REGEX.test(dateKey)) {
    return () => {};
  }
  const path = `users/${uid}/dailyQueues/${dateKey}`;
  const ref = doc(db, path);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const ids = Array.isArray(data.customerIds)
        ? data.customerIds
            .filter((x): x is string => typeof x === 'string' && x.length > 0)
            .slice(0, 500)
        : [];
      onData(ids);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function upsertCustomerInCloud(
  uid: string,
  customer: Customer,
  knownExistingIds?: Set<string>
): Promise<void> {
  const cleanId = sanitizeFirestoreId(customer.id);
  const path = `users/${uid}/customers/${cleanId}`;
  const docRef = doc(db, path);
  const mutableFields = buildCustomerMutableFields(customer);

  if (knownExistingIds?.has(cleanId)) {
    try {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, buildCustomerCreatePayload(customer, uid, cleanId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomerInCloud(uid: string, customerId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(customerId);
  const path = `users/${uid}/customers/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSettingsInCloud(
  uid: string,
  settings: ShopSettings
): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, path);
  const cleanSettings = {
    language: settings.language === 'en' ? 'en' : 'te',
    dailyCallGoal: clampDailyGoal(settings.dailyCallGoal),
    theme: settings.theme === 'dark' ? 'dark' : 'light',
    soundEnabled: settings.soundEnabled !== false,
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...cleanSettings,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...cleanSettings,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveDailyQueueInCloud(
  uid: string,
  queue: DailyCallQueue
): Promise<void> {
  if (!DATE_KEY_REGEX.test(queue.date)) return;
  const path = `users/${uid}/dailyQueues/${queue.date}`;
  const ref = doc(db, path);
  const safeIds = queue.customerIds
    .map((id) => sanitizeFirestoreId(id))
    .filter(Boolean)
    .slice(0, 500);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        customerIds: safeIds,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        date: queue.date,
        customerIds: safeIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function replaceAllCustomersInCloud(
  uid: string,
  nextCustomers: Customer[]
): Promise<void> {
  const collectionPath = `users/${uid}/customers`;
  try {
    const q = query(collection(db, collectionPath), where('ownerId', '==', uid));
    const existingSnap = await getDocs(q);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const normalizedNext = nextCustomers.map((c, idx) => ({
      cleanId: sanitizeFirestoreId(c.id || `cust_${Date.now()}_${idx}`),
      customer: c,
    }));
    const nextIdSet = new Set(normalizedNext.map((item) => item.cleanId));

    const ops: Array<() => Promise<void>> = [];
    const CHUNK = 400;

    // Delete removed records
    const toDelete = Array.from(existingIds).filter((id) => !nextIdSet.has(id));
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, `${collectionPath}/${id}`));
        }
        await batch.commit();
      });
    }

    // Upsert remaining records
    for (let i = 0; i < normalizedNext.length; i += CHUNK) {
      const slice = normalizedNext.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const { cleanId, customer } of slice) {
          const ref = doc(db, `${collectionPath}/${cleanId}`);
          if (existingIds.has(cleanId)) {
            batch.update(ref, {
              ...buildCustomerMutableFields(customer),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, buildCustomerCreatePayload(customer, uid, cleanId));
          }
        }
        await batch.commit();
      });
    }

    for (const run of ops) {
      await run();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function migrateLocalDataToCloudIfEmpty(
  uid: string,
  localCustomers: Customer[],
  localSettings: ShopSettings,
  localQueue: DailyCallQueue
): Promise<{ migratedCustomers: boolean; migratedSettings: boolean }> {
  const customersPath = `users/${uid}/customers`;
  const settingsPath = `users/${uid}/settings/preferences`;
  const queuePath = `users/${uid}/dailyQueues/${localQueue.date}`;

  let migratedCustomers = false;
  let migratedSettings = false;

  try {
    const existingCustQuery = query(
      collection(db, customersPath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const existingCustSnap = await getDocs(existingCustQuery);

    if (existingCustSnap.empty && localCustomers.length > 0) {
      const CHUNK = 400;
      for (let i = 0; i < localCustomers.length; i += CHUNK) {
        const slice = localCustomers.slice(i, i + CHUNK);
        const batch = writeBatch(db);
        for (let j = 0; j < slice.length; j++) {
          const customer = slice[j];
          const cleanId = sanitizeFirestoreId(
            customer.id || `cust_${Date.now()}_${i + j}`
          );
          const ref = doc(db, `${customersPath}/${cleanId}`);
          batch.set(ref, buildCustomerCreatePayload(customer, uid, cleanId));
        }
        await batch.commit();
      }
      migratedCustomers = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, customersPath);
  }

  try {
    const settingsSnap = await getDoc(doc(db, settingsPath));
    if (!settingsSnap.exists()) {
      await saveSettingsInCloud(uid, localSettings || DEFAULT_SETTINGS);
      migratedSettings = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }

  try {
    if (DATE_KEY_REGEX.test(localQueue.date) && localQueue.customerIds.length > 0) {
      const queueSnap = await getDoc(doc(db, queuePath));
      if (!queueSnap.exists()) {
        await saveDailyQueueInCloud(uid, localQueue);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, queuePath);
  }

  return { migratedCustomers, migratedSettings };
}

function buildLedgerMutableFields(entry: LedgerEntry) {
  const numericAmount = Number(entry.amount);
  const safeAmount =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? Math.min(1000000000, Math.round(numericAmount * 100) / 100)
      : 1;
  const safeType: LedgerEntryType = entry.type === 'credit' ? 'credit' : 'debit';
  const safeDate = DATE_KEY_REGEX.test(entry.date)
    ? entry.date
    : new Date().toISOString().slice(0, 10);

  return {
    customerId: sanitizeFirestoreId(entry.customerId, 'cust'),
    date: safeDate,
    type: safeType,
    amount: safeAmount,
    note: String(entry.note || '').slice(0, 300),
  };
}

function buildLedgerCreatePayload(entry: LedgerEntry, uid: string, cleanId: string) {
  return {
    id: cleanId,
    ownerId: uid,
    ...buildLedgerMutableFields(entry),
    clientCreatedAt: String(entry.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function mapDocToLedgerEntry(id: string, data: Record<string, unknown>): LedgerEntry {
  const createdIso = toIsoString(data.clientCreatedAt || data.createdAt);
  const updatedIso = toIsoString(data.updatedAt, createdIso);
  const rawDate = typeof data.date === 'string' && DATE_KEY_REGEX.test(data.date)
    ? data.date
    : createdIso.slice(0, 10);
  const amountNum = Number(data.amount);

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    customerId: typeof data.customerId === 'string' ? data.customerId : '',
    date: rawDate,
    type: data.type === 'credit' ? 'credit' : 'debit',
    amount: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0,
    note: typeof data.note === 'string' ? data.note : '',
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export function subscribeUserLedgerEntries(
  uid: string,
  onData: (entries: LedgerEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/ledgerEntries`;
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapDocToLedgerEntry(d.id, d.data() as Record<string, unknown>))
        .filter((e) => Boolean(e.customerId) && e.amount > 0);
      list.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt.localeCompare(b.createdAt);
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertLedgerEntryInCloud(
  uid: string,
  entry: LedgerEntry,
  knownExistingIds?: Set<string>
): Promise<void> {
  const cleanId = sanitizeFirestoreId(entry.id, 'led');
  const path = `users/${uid}/ledgerEntries/${cleanId}`;
  const docRef = doc(db, path);
  const mutableFields = buildLedgerMutableFields(entry);

  if (knownExistingIds?.has(cleanId)) {
    try {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, buildLedgerCreatePayload(entry, uid, cleanId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLedgerEntryInCloud(uid: string, entryId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(entryId, 'led');
  const path = `users/${uid}/ledgerEntries/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceAllLedgerEntriesInCloud(
  uid: string,
  nextEntries: LedgerEntry[]
): Promise<void> {
  const collectionPath = `users/${uid}/ledgerEntries`;
  try {
    const q = query(collection(db, collectionPath), where('ownerId', '==', uid));
    const existingSnap = await getDocs(q);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const normalizedNext = nextEntries.map((entry, idx) => ({
      cleanId: sanitizeFirestoreId(entry.id || `led_${Date.now()}_${idx}`, 'led'),
      entry,
    }));
    const nextIdSet = new Set(normalizedNext.map((item) => item.cleanId));

    const ops: Array<() => Promise<void>> = [];
    const CHUNK = 400;

    const toDelete = Array.from(existingIds).filter((id) => !nextIdSet.has(id));
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, `${collectionPath}/${id}`));
        }
        await batch.commit();
      });
    }

    for (let i = 0; i < normalizedNext.length; i += CHUNK) {
      const slice = normalizedNext.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const { cleanId, entry } of slice) {
          const ref = doc(db, `${collectionPath}/${cleanId}`);
          if (existingIds.has(cleanId)) {
            batch.update(ref, {
              ...buildLedgerMutableFields(entry),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, buildLedgerCreatePayload(entry, uid, cleanId));
          }
        }
        await batch.commit();
      });
    }

    for (const run of ops) {
      await run();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function migrateLocalLedgerToCloudIfEmpty(
  uid: string,
  localEntries: LedgerEntry[]
): Promise<boolean> {
  if (localEntries.length === 0) return false;
  const ledgerPath = `users/${uid}/ledgerEntries`;
  try {
    const existingQuery = query(
      collection(db, ledgerPath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const snap = await getDocs(existingQuery);
    if (!snap.empty) return false;

    const CHUNK = 400;
    for (let i = 0; i < localEntries.length; i += CHUNK) {
      const slice = localEntries.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (let j = 0; j < slice.length; j++) {
        const entry = slice[j];
        const cleanId = sanitizeFirestoreId(entry.id || `led_${Date.now()}_${i + j}`, 'led');
        const ref = doc(db, `${ledgerPath}/${cleanId}`);
        batch.set(ref, buildLedgerCreatePayload(entry, uid, cleanId));
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ledgerPath);
    return false;
  }
}

function buildDueListMutableFields(item: DueListItem) {
  const numericAmount = Number(item.amount);
  const safeAmount =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? Math.min(1000000000, Math.round(numericAmount * 100) / 100)
      : 1;
  const numericRate = Number(item.interestRate);
  const safeRate =
    Number.isFinite(numericRate) && numericRate >= 0
      ? Math.min(100, Math.round(numericRate * 1000) / 1000)
      : 0;
  const ratePeriod: InterestRatePeriod = item.ratePeriod === 'annual' ? 'annual' : 'monthly';
  const calcMode: InterestCalcMode = item.calcMode === 'compound' ? 'compound' : 'simple';
  const todayStr = new Date().toISOString().slice(0, 10);
  const safeStartDate = DATE_KEY_REGEX.test(item.startDate) ? item.startDate : todayStr;
  const safeDueDate = DATE_KEY_REGEX.test(item.dueDate) ? item.dueDate : '';
  const isPaid = Boolean(item.isPaid);
  const safePaidAt = isPaid && DATE_KEY_REGEX.test(item.paidAt) ? item.paidAt : '';
  const safeName = String(item.customerName || '').trim().slice(0, 120) || 'Customer';

  return {
    customerId: sanitizeFirestoreId(item.customerId || 'custom', 'cust'),
    customerName: safeName,
    amount: safeAmount,
    interestRate: safeRate,
    ratePeriod,
    calcMode,
    startDate: safeStartDate,
    dueDate: safeDueDate,
    isPaid,
    paidAt: safePaidAt,
    note: String(item.note || '').slice(0, 300),
  };
}

function buildDueListCreatePayload(item: DueListItem, uid: string, cleanId: string) {
  return {
    id: cleanId,
    ownerId: uid,
    ...buildDueListMutableFields(item),
    clientCreatedAt: String(item.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function mapDocToDueListItem(id: string, data: Record<string, unknown>): DueListItem {
  const createdIso = toIsoString(data.clientCreatedAt || data.createdAt);
  const updatedIso = toIsoString(data.updatedAt, createdIso);
  const startDate =
    typeof data.startDate === 'string' && DATE_KEY_REGEX.test(data.startDate)
      ? data.startDate
      : createdIso.slice(0, 10);
  const dueDate =
    typeof data.dueDate === 'string' && DATE_KEY_REGEX.test(data.dueDate)
      ? data.dueDate
      : '';
  const isPaid = Boolean(data.isPaid);
  const paidAt =
    isPaid && typeof data.paidAt === 'string' && DATE_KEY_REGEX.test(data.paidAt)
      ? data.paidAt
      : '';
  const amountNum = Number(data.amount);
  const rateNum = Number(data.interestRate);

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    customerId: typeof data.customerId === 'string' && data.customerId ? data.customerId : 'custom',
    customerName: typeof data.customerName === 'string' && data.customerName ? data.customerName : 'Customer',
    amount: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0,
    interestRate: Number.isFinite(rateNum) && rateNum >= 0 ? Math.min(100, rateNum) : 0,
    ratePeriod: data.ratePeriod === 'annual' ? 'annual' : 'monthly',
    calcMode: data.calcMode === 'compound' ? 'compound' : 'simple',
    startDate,
    dueDate,
    isPaid,
    paidAt,
    note: typeof data.note === 'string' ? data.note : '',
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export function subscribeUserDueListItems(
  uid: string,
  onData: (items: DueListItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/dueListItems`;
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapDocToDueListItem(d.id, d.data() as Record<string, unknown>))
        .filter((d) => d.amount > 0);
      list.sort((a, b) => {
        if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertDueListItemInCloud(
  uid: string,
  item: DueListItem,
  knownExistingIds?: Set<string>
): Promise<void> {
  const cleanId = sanitizeFirestoreId(item.id, 'due');
  const path = `users/${uid}/dueListItems/${cleanId}`;
  const docRef = doc(db, path);
  const mutableFields = buildDueListMutableFields(item);

  if (knownExistingIds?.has(cleanId)) {
    try {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, buildDueListCreatePayload(item, uid, cleanId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDueListItemInCloud(uid: string, itemId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'due');
  const path = `users/${uid}/dueListItems/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceAllDueListItemsInCloud(
  uid: string,
  nextItems: DueListItem[]
): Promise<void> {
  const collectionPath = `users/${uid}/dueListItems`;
  try {
    const q = query(collection(db, collectionPath), where('ownerId', '==', uid));
    const existingSnap = await getDocs(q);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const normalizedNext = nextItems.map((item, idx) => ({
      cleanId: sanitizeFirestoreId(item.id || `due_${Date.now()}_${idx}`, 'due'),
      item,
    }));
    const nextIdSet = new Set(normalizedNext.map((x) => x.cleanId));

    const ops: Array<() => Promise<void>> = [];
    const CHUNK = 400;

    const toDelete = Array.from(existingIds).filter((id) => !nextIdSet.has(id));
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, `${collectionPath}/${id}`));
        }
        await batch.commit();
      });
    }

    for (let i = 0; i < normalizedNext.length; i += CHUNK) {
      const slice = normalizedNext.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const { cleanId, item } of slice) {
          const ref = doc(db, `${collectionPath}/${cleanId}`);
          if (existingIds.has(cleanId)) {
            batch.update(ref, {
              ...buildDueListMutableFields(item),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, buildDueListCreatePayload(item, uid, cleanId));
          }
        }
        await batch.commit();
      });
    }

    for (const run of ops) {
      await run();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function migrateLocalDueListToCloudIfEmpty(
  uid: string,
  localItems: DueListItem[]
): Promise<boolean> {
  if (localItems.length === 0) return false;
  const duePath = `users/${uid}/dueListItems`;
  try {
    const existingQuery = query(
      collection(db, duePath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const snap = await getDocs(existingQuery);
    if (!snap.empty) return false;

    const CHUNK = 400;
    for (let i = 0; i < localItems.length; i += CHUNK) {
      const slice = localItems.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (let j = 0; j < slice.length; j++) {
        const item = slice[j];
        const cleanId = sanitizeFirestoreId(item.id || `due_${Date.now()}_${i + j}`, 'due');
        const ref = doc(db, `${duePath}/${cleanId}`);
        batch.set(ref, buildDueListCreatePayload(item, uid, cleanId));
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, duePath);
    return false;
  }
}

function buildDailyBalanceMutableFields(entry: DailyBalanceEntry) {
  const numericCredit = Number(entry.credit);
  const safeCredit =
    Number.isFinite(numericCredit) && numericCredit >= 0
      ? Math.min(1000000000, Math.round(numericCredit * 100) / 100)
      : 0;
  const numericDebit = Number(entry.debit);
  const safeDebit =
    Number.isFinite(numericDebit) && numericDebit >= 0
      ? Math.min(1000000000, Math.round(numericDebit * 100) / 100)
      : 0;
  const numericBalance = Number(entry.balance);
  const safeBalance = Number.isFinite(numericBalance)
    ? Math.max(-1000000000, Math.min(1000000000, Math.round(numericBalance * 100) / 100))
    : 0;
  const todayStr = new Date().toISOString().slice(0, 10);
  const safeDate = DATE_KEY_REGEX.test(entry.date) ? entry.date : todayStr;
  const safeName = String(entry.customerName || '').trim().slice(0, 120) || 'Customer';
  const rawCustId = String(entry.customerId || '').trim();
  const safeCustId =
    rawCustId && ID_REGEX.test(rawCustId) ? rawCustId.slice(0, 128) : '';

  return {
    accountNumber: String(entry.accountNumber || '').trim().slice(0, 64),
    date: safeDate,
    customerName: safeName,
    relationPrefix: String(entry.relationPrefix || '').trim().slice(0, 16),
    mobile: String(entry.mobile || '').trim().slice(0, 32),
    credit: safeCredit,
    debit: safeDebit,
    balance: safeBalance,
    customerId: safeCustId,
    note: String(entry.note || '').slice(0, 300),
  };
}

function buildDailyBalanceCreatePayload(
  entry: DailyBalanceEntry,
  uid: string,
  cleanId: string
) {
  return {
    id: cleanId,
    ownerId: uid,
    ...buildDailyBalanceMutableFields(entry),
    clientCreatedAt: String(entry.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function mapDocToDailyBalanceEntry(
  id: string,
  data: Record<string, unknown>
): DailyBalanceEntry {
  const createdIso = toIsoString(data.clientCreatedAt || data.createdAt);
  const updatedIso = toIsoString(data.updatedAt, createdIso);
  const date =
    typeof data.date === 'string' && DATE_KEY_REGEX.test(data.date)
      ? data.date
      : createdIso.slice(0, 10);
  const creditNum = Number(data.credit);
  const debitNum = Number(data.debit);
  const balNum = Number(data.balance);

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    accountNumber: typeof data.accountNumber === 'string' ? data.accountNumber : '',
    date,
    customerName:
      typeof data.customerName === 'string' && data.customerName
        ? data.customerName
        : 'Customer',
    relationPrefix:
      typeof data.relationPrefix === 'string' ? data.relationPrefix : '',
    mobile: typeof data.mobile === 'string' ? data.mobile : '',
    credit: Number.isFinite(creditNum) && creditNum >= 0 ? creditNum : 0,
    debit: Number.isFinite(debitNum) && debitNum >= 0 ? debitNum : 0,
    balance: Number.isFinite(balNum) ? balNum : 0,
    customerId: typeof data.customerId === 'string' ? data.customerId : '',
    note: typeof data.note === 'string' ? data.note : '',
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export function subscribeUserDailyBalanceEntries(
  uid: string,
  onData: (entries: DailyBalanceEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/dailyBalanceEntries`;
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapDocToDailyBalanceEntry(d.id, d.data() as Record<string, unknown>)
      );
      list.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertDailyBalanceEntryInCloud(
  uid: string,
  entry: DailyBalanceEntry,
  knownExistingIds?: Set<string>
): Promise<void> {
  const cleanId = sanitizeFirestoreId(entry.id, 'dbal');
  const path = `users/${uid}/dailyBalanceEntries/${cleanId}`;
  const docRef = doc(db, path);
  const mutableFields = buildDailyBalanceMutableFields(entry);

  if (knownExistingIds?.has(cleanId)) {
    try {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, buildDailyBalanceCreatePayload(entry, uid, cleanId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDailyBalanceEntryInCloud(
  uid: string,
  entryId: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(entryId, 'dbal');
  const path = `users/${uid}/dailyBalanceEntries/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceAllDailyBalanceEntriesInCloud(
  uid: string,
  nextEntries: DailyBalanceEntry[]
): Promise<void> {
  const collectionPath = `users/${uid}/dailyBalanceEntries`;
  try {
    const q = query(collection(db, collectionPath), where('ownerId', '==', uid));
    const existingSnap = await getDocs(q);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const normalizedNext = nextEntries.map((entry, idx) => ({
      cleanId: sanitizeFirestoreId(entry.id || `dbal_${Date.now()}_${idx}`, 'dbal'),
      entry,
    }));
    const nextIdSet = new Set(normalizedNext.map((x) => x.cleanId));

    const ops: Array<() => Promise<void>> = [];
    const CHUNK = 400;

    const toDelete = Array.from(existingIds).filter((id) => !nextIdSet.has(id));
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, `${collectionPath}/${id}`));
        }
        await batch.commit();
      });
    }

    for (let i = 0; i < normalizedNext.length; i += CHUNK) {
      const slice = normalizedNext.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const { cleanId, entry } of slice) {
          const ref = doc(db, `${collectionPath}/${cleanId}`);
          if (existingIds.has(cleanId)) {
            batch.update(ref, {
              ...buildDailyBalanceMutableFields(entry),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, buildDailyBalanceCreatePayload(entry, uid, cleanId));
          }
        }
        await batch.commit();
      });
    }

    for (const run of ops) {
      await run();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function migrateLocalDailyBalanceToCloudIfEmpty(
  uid: string,
  localEntries: DailyBalanceEntry[]
): Promise<boolean> {
  if (localEntries.length === 0) return false;
  const colPath = `users/${uid}/dailyBalanceEntries`;
  try {
    const existingQuery = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const snap = await getDocs(existingQuery);
    if (!snap.empty) return false;

    const CHUNK = 400;
    for (let i = 0; i < localEntries.length; i += CHUNK) {
      const slice = localEntries.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (let j = 0; j < slice.length; j++) {
        const entry = slice[j];
        const cleanId = sanitizeFirestoreId(
          entry.id || `dbal_${Date.now()}_${i + j}`,
          'dbal'
        );
        const ref = doc(db, `${colPath}/${cleanId}`);
        batch.set(ref, buildDailyBalanceCreatePayload(entry, uid, cleanId));
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
    return false;
  }
}

function sanitizeGirviInterestPayments(raw: unknown): GirviInterestPayment[] {
  if (!Array.isArray(raw)) return [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const sanitized: GirviInterestPayment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<GirviInterestPayment>;
    const amtNum = Number(entry.amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) continue;
    const safeAmt = Math.min(1000000000, Math.round(amtNum * 100) / 100);
    const safeDate =
      typeof entry.paidDate === 'string' && DATE_KEY_REGEX.test(entry.paidDate)
        ? entry.paidDate
        : todayStr;
    sanitized.push({
      id: sanitizeFirestoreId(String(entry.id || `int_${sanitized.length + 1}`), 'int').slice(
        0,
        64
      ),
      amount: safeAmt,
      paidDate: safeDate,
      note: String(entry.note || '').slice(0, 200),
      createdAt: String(entry.createdAt || new Date().toISOString()).slice(0, 64),
    });
    if (sanitized.length >= 240) break;
  }
  return sanitized;
}

function buildGirviMutableFields(item: GirviItem) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const safeSerial = String(item.serialNumber || '').trim().slice(0, 64) || '1';
  const safeName = String(item.name || '').trim().slice(0, 120) || 'Customer';
  const safeAddress = String(item.address || '').trim().slice(0, 300);
  const numericAmount = Number(item.amount);
  const safeAmount =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? Math.min(1000000000, Math.round(numericAmount * 100) / 100)
      : 1;
  const hasRate =
    typeof item.interestRate === 'number' ||
    (typeof item.interestRate === 'string' && String(item.interestRate).trim() !== '');
  const rawRate = hasRate ? Number(item.interestRate) : NaN;
  const safeInterestRate =
    Number.isFinite(rawRate) && rawRate >= 0
      ? Math.min(100, Math.round(rawRate * 100) / 100)
      : 2;
  const safeTakenDate = DATE_KEY_REGEX.test(item.takenDate) ? item.takenDate : todayStr;
  const fallbackDay = Math.min(31, Math.max(1, parseInt(safeTakenDate.slice(8, 10), 10) || 1));
  const rawDueDay = Number(item.dueDayOfMonth);
  const safeDueDay =
    Number.isFinite(rawDueDay) && rawDueDay >= 1
      ? Math.min(31, Math.max(1, Math.round(rawDueDay)))
      : fallbackDay;
  const isClosed = Boolean(item.isClosed);
  const safeClosedDate = isClosed
    ? DATE_KEY_REGEX.test(item.closedDate)
      ? item.closedDate
      : todayStr
    : '';
  const rawClosedAmt = Number(item.closedAmountPaid);
  const safeClosedAmt = isClosed
    ? Number.isFinite(rawClosedAmt) && rawClosedAmt >= 0
      ? Math.min(1000000000, Math.round(rawClosedAmt * 100) / 100)
      : safeAmount
    : 0;

  const safeMobile = String(item.mobile || '').trim().slice(0, 32);
  const safeReminderDate =
    typeof item.reminderDate === 'string' && DATE_KEY_REGEX.test(item.reminderDate)
      ? item.reminderDate
      : '';
  const safeReminderNote = safeReminderDate ? String(item.reminderNote || '').trim().slice(0, 300) : '';

  return {
    serialNumber: safeSerial,
    name: safeName,
    mobile: safeMobile,
    address: safeAddress,
    amount: safeAmount,
    interestRate: safeInterestRate,
    takenDate: safeTakenDate,
    dueDayOfMonth: safeDueDay,
    interestPayments: sanitizeGirviInterestPayments(item.interestPayments),
    isClosed,
    closedDate: safeClosedDate,
    closedAmountPaid: safeClosedAmt,
    notes: String(item.notes || '').slice(0, 500),
    reminderDate: safeReminderDate,
    reminderNote: safeReminderNote,
  };
}

function buildGirviCreatePayload(item: GirviItem, uid: string, cleanId: string) {
  return {
    id: cleanId,
    ownerId: uid,
    ...buildGirviMutableFields(item),
    clientCreatedAt: String(item.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function mapDocToGirviItem(id: string, data: Record<string, unknown>): GirviItem {
  const createdIso = toIsoString(data.clientCreatedAt || data.createdAt);
  const updatedIso = toIsoString(data.updatedAt, createdIso);
  const takenDate =
    typeof data.takenDate === 'string' && DATE_KEY_REGEX.test(data.takenDate)
      ? data.takenDate
      : createdIso.slice(0, 10);
  const fallbackDay = Math.min(31, Math.max(1, parseInt(takenDate.slice(8, 10), 10) || 1));
  const rawDueDay = Number(data.dueDayOfMonth);
  const dueDayOfMonth =
    Number.isFinite(rawDueDay) && rawDueDay >= 1
      ? Math.min(31, Math.max(1, Math.round(rawDueDay)))
      : fallbackDay;
  const amountNum = Number(data.amount);
  const amount = Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0;
  const hasRate =
    typeof data.interestRate === 'number' ||
    (typeof data.interestRate === 'string' && String(data.interestRate).trim() !== '');
  const rawRate = hasRate ? Number(data.interestRate) : NaN;
  const interestRate =
    Number.isFinite(rawRate) && rawRate >= 0
      ? Math.min(100, Math.round(rawRate * 100) / 100)
      : 2;
  const isClosed = Boolean(data.isClosed);
  const closedDate =
    isClosed && typeof data.closedDate === 'string' && DATE_KEY_REGEX.test(data.closedDate)
      ? data.closedDate
      : isClosed
      ? takenDate
      : '';
  const closedAmtNum = Number(data.closedAmountPaid);
  const closedAmountPaid = isClosed
    ? Number.isFinite(closedAmtNum) && closedAmtNum >= 0
      ? closedAmtNum
      : amount
    : 0;

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    serialNumber:
      typeof data.serialNumber === 'string' && data.serialNumber.trim()
        ? data.serialNumber.trim()
        : '1',
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Customer',
    mobile: typeof data.mobile === 'string' ? data.mobile.trim().slice(0, 32) : '',
    address: typeof data.address === 'string' ? data.address : '',
    amount,
    interestRate,
    takenDate,
    dueDayOfMonth,
    interestPayments: sanitizeGirviInterestPayments(data.interestPayments),
    isClosed,
    closedDate,
    closedAmountPaid,
    notes: typeof data.notes === 'string' ? data.notes : '',
    reminderDate:
      typeof data.reminderDate === 'string' && DATE_KEY_REGEX.test(data.reminderDate)
        ? data.reminderDate
        : '',
    reminderNote: typeof data.reminderNote === 'string' ? data.reminderNote.slice(0, 300) : '',
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export function subscribeUserGirviItems(
  uid: string,
  onData: (items: GirviItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/girviItems`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapDocToGirviItem(d.id, d.data() as Record<string, unknown>))
        .filter((item) => item.amount > 0);
      list.sort((a, b) => {
        if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertGirviItemInCloud(
  uid: string,
  item: GirviItem,
  knownExistingIds?: Set<string>
): Promise<void> {
  const cleanId = sanitizeFirestoreId(item.id, 'girvi');
  const path = `users/${uid}/girviItems/${cleanId}`;
  const docRef = doc(db, path);
  const mutableFields = buildGirviMutableFields(item);

  if (knownExistingIds?.has(cleanId)) {
    try {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, buildGirviCreatePayload(item, uid, cleanId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function closeGirviItemInCloud(
  uid: string,
  itemId: string,
  closedAmountPaid: number,
  closedDate: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'girvi');
  const path = `users/${uid}/girviItems/${cleanId}`;
  const safeAmt =
    Number.isFinite(closedAmountPaid) && closedAmountPaid >= 0
      ? Math.min(1000000000, Math.round(closedAmountPaid * 100) / 100)
      : 0;
  const safeDate = DATE_KEY_REGEX.test(closedDate)
    ? closedDate
    : new Date().toISOString().slice(0, 10);
  try {
    await updateDoc(doc(db, path), {
      isClosed: true,
      closedDate: safeDate,
      closedAmountPaid: safeAmt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenGirviItemInCloud(uid: string, itemId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'girvi');
  const path = `users/${uid}/girviItems/${cleanId}`;
  try {
    await updateDoc(doc(db, path), {
      isClosed: false,
      closedDate: '',
      closedAmountPaid: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateGirviReminderInCloud(
  uid: string,
  itemId: string,
  reminderDate: string,
  reminderNote: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'girvi');
  const path = `users/${uid}/girviItems/${cleanId}`;
  const safeDate = DATE_KEY_REGEX.test(reminderDate) ? reminderDate : '';
  const safeNote = safeDate ? String(reminderNote || '').trim().slice(0, 300) : '';
  try {
    await updateDoc(doc(db, path), {
      reminderDate: safeDate,
      reminderNote: safeNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGirviItemInCloud(uid: string, itemId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'girvi');
  const path = `users/${uid}/girviItems/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceAllGirviItemsInCloud(
  uid: string,
  nextItems: GirviItem[]
): Promise<void> {
  const collectionPath = `users/${uid}/girviItems`;
  try {
    const q = query(collection(db, collectionPath), where('ownerId', '==', uid), limit(500));
    const existingSnap = await getDocs(q);
    const existingDocs = new Map<string, Record<string, unknown>>(
      existingSnap.docs.map((d) => [d.id, d.data() as Record<string, unknown>])
    );

    const normalizedNext = nextItems.map((item, idx) => ({
      cleanId: sanitizeFirestoreId(item.id || `girvi_${Date.now()}_${idx}`, 'girvi'),
      item,
    }));
    const nextIdSet = new Set(normalizedNext.map((x) => x.cleanId));

    const ops: Array<() => Promise<void>> = [];
    const CHUNK = 400;

    const toDelete = Array.from(existingDocs.keys()).filter((id) => !nextIdSet.has(id));
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, `${collectionPath}/${id}`));
        }
        await batch.commit();
      });
    }

    for (let i = 0; i < normalizedNext.length; i += CHUNK) {
      const slice = normalizedNext.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        let writeCount = 0;
        for (const { cleanId, item } of slice) {
          const ref = doc(db, `${collectionPath}/${cleanId}`);
          const prev = existingDocs.get(cleanId);
          if (prev) {
            const nextMutable = buildGirviMutableFields(item);
            if (Boolean(prev.isClosed) && nextMutable.isClosed) {
              // Skip re-writing already-closed Girvi docs that are locked against edits
              continue;
            }
            if (!Boolean(prev.isClosed) && nextMutable.isClosed) {
              batch.update(ref, {
                isClosed: true,
                closedDate: nextMutable.closedDate,
                closedAmountPaid: nextMutable.closedAmountPaid,
                updatedAt: serverTimestamp(),
              });
              writeCount += 1;
              continue;
            }
            if (Boolean(prev.isClosed) && !nextMutable.isClosed) {
              batch.update(ref, {
                isClosed: false,
                closedDate: '',
                closedAmountPaid: 0,
                updatedAt: serverTimestamp(),
              });
              writeCount += 1;
              continue;
            }
            batch.update(ref, {
              ...nextMutable,
              updatedAt: serverTimestamp(),
            });
            writeCount += 1;
          } else {
            batch.set(ref, buildGirviCreatePayload(item, uid, cleanId));
            writeCount += 1;
          }
        }
        if (writeCount > 0) {
          await batch.commit();
        }
      });
    }

    for (const run of ops) {
      await run();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function migrateLocalGirviToCloudIfEmpty(
  uid: string,
  localItems: GirviItem[]
): Promise<boolean> {
  if (localItems.length === 0) return false;
  const colPath = `users/${uid}/girviItems`;
  try {
    const existingQuery = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const snap = await getDocs(existingQuery);
    if (!snap.empty) return false;

    const CHUNK = 400;
    for (let i = 0; i < localItems.length; i += CHUNK) {
      const slice = localItems.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (let j = 0; j < slice.length; j++) {
        const item = slice[j];
        const cleanId = sanitizeFirestoreId(
          item.id || `girvi_${Date.now()}_${i + j}`,
          'girvi'
        );
        const ref = doc(db, `${colPath}/${cleanId}`);
        batch.set(ref, buildGirviCreatePayload(item, uid, cleanId));
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
    return false;
  }
}

function sanitizeSchemePayments(raw: unknown, maxMonthFallback = 12): SchemePayment[] {
  if (!Array.isArray(raw)) return [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const sanitized: SchemePayment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<SchemePayment>;
    const amtNum = Number(entry.amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) continue;
    const safeAmt = Math.min(1000000000, Math.round(amtNum * 100) / 100);
    const rawMonth = Number(entry.monthNumber);
    const safeMonth =
      Number.isFinite(rawMonth) && rawMonth >= 1
        ? Math.min(240, Math.max(1, Math.round(rawMonth)))
        : Math.min(maxMonthFallback, sanitized.length + 1);
    const safeDate =
      typeof entry.paidDate === 'string' && DATE_KEY_REGEX.test(entry.paidDate)
        ? entry.paidDate
        : todayStr;
    sanitized.push({
      id: sanitizeFirestoreId(String(entry.id || `spay_${sanitized.length + 1}`), 'spay').slice(
        0,
        64
      ),
      monthNumber: safeMonth,
      amount: safeAmt,
      paidDate: safeDate,
      note: String(entry.note || '').slice(0, 200),
      createdAt: String(entry.createdAt || new Date().toISOString()).slice(0, 64),
    });
    if (sanitized.length >= 240) break;
  }
  return sanitized;
}

function buildSchemeMutableFields(item: SchemeItem) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const safeSchemeId = String(item.schemeId || '').trim().slice(0, 64) || 'S-1';
  const safeCustomerId = String(item.customerId || '').trim().slice(0, 64);
  const safeName = String(item.customerName || '').trim().slice(0, 120) || 'Customer';
  const safeAddress = String(item.address || '').trim().slice(0, 300);
  const rawMonthly = Number(item.monthlyInstallment);
  const safeMonthly =
    Number.isFinite(rawMonthly) && rawMonthly >= 0
      ? Math.min(1000000000, Math.round(rawMonthly * 100) / 100)
      : 0;
  const rawMonths = Number(item.totalMonths);
  const safeMonths =
    Number.isFinite(rawMonths) && rawMonths >= 1
      ? Math.min(120, Math.max(1, Math.round(rawMonths)))
      : 11;
  const safeStartDate = DATE_KEY_REGEX.test(item.startDate) ? item.startDate : todayStr;
  const payments = sanitizeSchemePayments(item.payments, safeMonths);
  const totalPaid = Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
  const isClosed = Boolean(item.isClosed);
  const safeClosedDate = isClosed
    ? DATE_KEY_REGEX.test(item.closedDate)
      ? item.closedDate
      : todayStr
    : '';
  const rawFinal = Number(item.finalAmountPaid);
  const safeFinal = isClosed
    ? Number.isFinite(rawFinal) && rawFinal >= 0
      ? Math.min(1000000000, Math.round(rawFinal * 100) / 100)
      : totalPaid
    : 0;

  const safeMobile = String(item.mobile || '').trim().slice(0, 32);
  const safeReminderDate =
    typeof item.reminderDate === 'string' && DATE_KEY_REGEX.test(item.reminderDate)
      ? item.reminderDate
      : '';
  const safeReminderNote = safeReminderDate ? String(item.reminderNote || '').trim().slice(0, 300) : '';

  return {
    schemeId: safeSchemeId,
    customerId: safeCustomerId,
    customerName: safeName,
    mobile: safeMobile,
    address: safeAddress,
    monthlyInstallment: safeMonthly,
    totalMonths: safeMonths,
    startDate: safeStartDate,
    payments,
    isClosed,
    closedDate: safeClosedDate,
    finalAmountPaid: safeFinal,
    notes: String(item.notes || '').slice(0, 500),
    reminderDate: safeReminderDate,
    reminderNote: safeReminderNote,
  };
}

function buildSchemeCreatePayload(item: SchemeItem, uid: string, cleanId: string) {
  return {
    id: cleanId,
    ownerId: uid,
    ...buildSchemeMutableFields(item),
    clientCreatedAt: String(item.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function mapDocToSchemeItem(id: string, data: Record<string, unknown>): SchemeItem {
  const createdIso = toIsoString(data.clientCreatedAt || data.createdAt);
  const updatedIso = toIsoString(data.updatedAt, createdIso);
  const startDate =
    typeof data.startDate === 'string' && DATE_KEY_REGEX.test(data.startDate)
      ? data.startDate
      : createdIso.slice(0, 10);
  const rawMonths = Number(data.totalMonths);
  const totalMonths =
    Number.isFinite(rawMonths) && rawMonths >= 1
      ? Math.min(120, Math.max(1, Math.round(rawMonths)))
      : 11;
  const rawMonthly = Number(data.monthlyInstallment);
  const monthlyInstallment =
    Number.isFinite(rawMonthly) && rawMonthly >= 0 ? rawMonthly : 0;
  const payments = sanitizeSchemePayments(data.payments, totalMonths);
  const totalPaid = Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
  const isClosed = Boolean(data.isClosed);
  const closedDate =
    isClosed && typeof data.closedDate === 'string' && DATE_KEY_REGEX.test(data.closedDate)
      ? data.closedDate
      : isClosed
      ? startDate
      : '';
  const rawFinal = Number(data.finalAmountPaid);
  const finalAmountPaid = isClosed
    ? Number.isFinite(rawFinal) && rawFinal >= 0
      ? rawFinal
      : totalPaid
    : 0;

  return {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    schemeId:
      typeof data.schemeId === 'string' && data.schemeId.trim()
        ? data.schemeId.trim()
        : 'S-1',
    customerId: typeof data.customerId === 'string' ? data.customerId : '',
    customerName:
      typeof data.customerName === 'string' && data.customerName.trim()
        ? data.customerName.trim()
        : 'Customer',
    mobile: typeof data.mobile === 'string' ? data.mobile.trim().slice(0, 32) : '',
    address: typeof data.address === 'string' ? data.address : '',
    monthlyInstallment,
    totalMonths,
    startDate,
    payments,
    isClosed,
    closedDate,
    finalAmountPaid,
    notes: typeof data.notes === 'string' ? data.notes : '',
    reminderDate:
      typeof data.reminderDate === 'string' && DATE_KEY_REGEX.test(data.reminderDate)
        ? data.reminderDate
        : '',
    reminderNote: typeof data.reminderNote === 'string' ? data.reminderNote.slice(0, 300) : '',
    createdAt: createdIso,
    updatedAt: updatedIso,
  };
}

export function subscribeUserSchemeItems(
  uid: string,
  onData: (items: SchemeItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${uid}/schemeItems`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapDocToSchemeItem(d.id, d.data() as Record<string, unknown>)
      );
      list.sort((a, b) => {
        if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertSchemeItemInCloud(
  uid: string,
  item: SchemeItem,
  knownExistingIds?: Set<string>
): Promise<void> {
  const cleanId = sanitizeFirestoreId(item.id, 'scheme');
  const path = `users/${uid}/schemeItems/${cleanId}`;
  const docRef = doc(db, path);
  const mutableFields = buildSchemeMutableFields(item);

  if (knownExistingIds?.has(cleanId)) {
    try {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'not-found') {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, buildSchemeCreatePayload(item, uid, cleanId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function closeSchemeItemInCloud(
  uid: string,
  itemId: string,
  finalAmountPaid: number,
  closedDate: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'scheme');
  const path = `users/${uid}/schemeItems/${cleanId}`;
  const safeAmt =
    Number.isFinite(finalAmountPaid) && finalAmountPaid >= 0
      ? Math.min(1000000000, Math.round(finalAmountPaid * 100) / 100)
      : 0;
  const safeDate = DATE_KEY_REGEX.test(closedDate)
    ? closedDate
    : new Date().toISOString().slice(0, 10);
  try {
    await updateDoc(doc(db, path), {
      isClosed: true,
      closedDate: safeDate,
      finalAmountPaid: safeAmt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenSchemeItemInCloud(uid: string, itemId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'scheme');
  const path = `users/${uid}/schemeItems/${cleanId}`;
  try {
    await updateDoc(doc(db, path), {
      isClosed: false,
      closedDate: '',
      finalAmountPaid: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSchemeReminderInCloud(
  uid: string,
  itemId: string,
  reminderDate: string,
  reminderNote: string
): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'scheme');
  const path = `users/${uid}/schemeItems/${cleanId}`;
  const safeDate = DATE_KEY_REGEX.test(reminderDate) ? reminderDate : '';
  const safeNote = safeDate ? String(reminderNote || '').trim().slice(0, 300) : '';
  try {
    await updateDoc(doc(db, path), {
      reminderDate: safeDate,
      reminderNote: safeNote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSchemeItemInCloud(uid: string, itemId: string): Promise<void> {
  const cleanId = sanitizeFirestoreId(itemId, 'scheme');
  const path = `users/${uid}/schemeItems/${cleanId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceAllSchemeItemsInCloud(
  uid: string,
  nextItems: SchemeItem[]
): Promise<void> {
  const collectionPath = `users/${uid}/schemeItems`;
  try {
    const q = query(collection(db, collectionPath), where('ownerId', '==', uid), limit(500));
    const existingSnap = await getDocs(q);
    const existingDocs = new Map<string, Record<string, unknown>>(
      existingSnap.docs.map((d) => [d.id, d.data() as Record<string, unknown>])
    );

    const normalizedNext = nextItems.map((item, idx) => ({
      cleanId: sanitizeFirestoreId(item.id || `scheme_${Date.now()}_${idx}`, 'scheme'),
      item,
    }));
    const nextIdSet = new Set(normalizedNext.map((x) => x.cleanId));

    const ops: Array<() => Promise<void>> = [];
    const CHUNK = 400;

    const toDelete = Array.from(existingDocs.keys()).filter((id) => !nextIdSet.has(id));
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const slice = toDelete.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        for (const id of slice) {
          batch.delete(doc(db, `${collectionPath}/${id}`));
        }
        await batch.commit();
      });
    }

    for (let i = 0; i < normalizedNext.length; i += CHUNK) {
      const slice = normalizedNext.slice(i, i + CHUNK);
      ops.push(async () => {
        const batch = writeBatch(db);
        let writeCount = 0;
        for (const { cleanId, item } of slice) {
          const ref = doc(db, `${collectionPath}/${cleanId}`);
          const prev = existingDocs.get(cleanId);
          if (prev) {
            const nextMutable = buildSchemeMutableFields(item);
            if (Boolean(prev.isClosed) && nextMutable.isClosed) {
              continue;
            }
            if (!Boolean(prev.isClosed) && nextMutable.isClosed) {
              batch.update(ref, {
                isClosed: true,
                closedDate: nextMutable.closedDate,
                finalAmountPaid: nextMutable.finalAmountPaid,
                updatedAt: serverTimestamp(),
              });
              writeCount += 1;
              continue;
            }
            if (Boolean(prev.isClosed) && !nextMutable.isClosed) {
              batch.update(ref, {
                isClosed: false,
                closedDate: '',
                finalAmountPaid: 0,
                updatedAt: serverTimestamp(),
              });
              writeCount += 1;
              continue;
            }
            batch.update(ref, {
              ...nextMutable,
              updatedAt: serverTimestamp(),
            });
            writeCount += 1;
          } else {
            batch.set(ref, buildSchemeCreatePayload(item, uid, cleanId));
            writeCount += 1;
          }
        }
        if (writeCount > 0) {
          await batch.commit();
        }
      });
    }

    for (const run of ops) {
      await run();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, collectionPath);
  }
}

export async function migrateLocalSchemeToCloudIfEmpty(
  uid: string,
  localItems: SchemeItem[]
): Promise<boolean> {
  if (localItems.length === 0) return false;
  const colPath = `users/${uid}/schemeItems`;
  try {
    const existingQuery = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(1)
    );
    const snap = await getDocs(existingQuery);
    if (!snap.empty) return false;

    const CHUNK = 400;
    for (let i = 0; i < localItems.length; i += CHUNK) {
      const slice = localItems.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (let j = 0; j < slice.length; j++) {
        const item = slice[j];
        const cleanId = sanitizeFirestoreId(
          item.id || `scheme_${Date.now()}_${i + j}`,
          'scheme'
        );
        const ref = doc(db, `${colPath}/${cleanId}`);
        batch.set(ref, buildSchemeCreatePayload(item, uid, cleanId));
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
    return false;
  }
}
