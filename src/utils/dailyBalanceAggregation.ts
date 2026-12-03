import { Customer, DailyBalanceEntry } from '../types';

export interface ResolvedDailyBalanceEntry extends DailyBalanceEntry {
  mobile: string;
  credit: number;
  debit: number;
  balance: number;
  customerKey: string;
  linkedCustomer?: Customer;
  runningBalance: number;
  sameDayCount: number;
  sameDayIndex: number;
  customerTotalBills: number;
  customerTotalCredit: number;
  customerTotalDebit: number;
  customerTotalBalance: number;
}

export interface DailyBalanceDateGroup {
  date: string;
  bills: ResolvedDailyBalanceEntry[];
  dayCredit: number;
  dayDebit: number;
  dayBalance: number;
  runningBalanceEnd: number;
}

export interface CustomerDailyBalanceGroup {
  customerKey: string;
  linkedCustomer?: Customer;
  displayName: string;
  relationPrefix: string;
  accountNumber: string;
  mobile: string;
  totalCredit: number;
  totalDebit: number;
  totalBalance: number;
  billCount: number;
  sameDayMaxCount: number;
  latestDate: string;
  latestCreatedAt: string;
  entriesChronological: ResolvedDailyBalanceEntry[];
  dateGroupsDesc: DailyBalanceDateGroup[];
}

export function normalizePhone10(val?: string): string {
  const digits = (val || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function matchCustomerForEntry(
  entry: Pick<DailyBalanceEntry, 'customerId' | 'accountNumber' | 'mobile' | 'customerName'>,
  customers: Customer[]
): Customer | undefined {
  if (entry.customerId) {
    const byId = customers.find((c) => c.id === entry.customerId);
    if (byId) return byId;
  }

  const eAcc = (entry.accountNumber || '').trim().toUpperCase();
  if (eAcc) {
    const byAcc = customers.find(
      (c) => (c.accountNumber || '').trim().toUpperCase() === eAcc
    );
    if (byAcc) return byAcc;
  }

  const ePhone = normalizePhone10(entry.mobile);
  if (ePhone.length >= 7) {
    const byPhone = customers.find((c) => normalizePhone10(c.mobile) === ePhone);
    if (byPhone) return byPhone;
  }

  const eName = (entry.customerName || '').trim().toUpperCase();
  if (eName) {
    const byName = customers.find(
      (c) => (c.name || '').trim().toUpperCase() === eName
    );
    if (byName) return byName;
  }

  return undefined;
}

export function resolveCustomerGroupKey(
  entry: Pick<DailyBalanceEntry, 'customerId' | 'accountNumber' | 'mobile' | 'customerName'>,
  customers: Customer[]
): { key: string; linkedCustomer?: Customer } {
  const explicitId = (entry.customerId || '').trim();
  if (explicitId) {
    const byId = customers.find((c) => c.id === explicitId);
    return { key: `cust:${explicitId}`, linkedCustomer: byId };
  }

  const linked = matchCustomerForEntry(entry, customers);
  if (linked) {
    return { key: `cust:${linked.id}`, linkedCustomer: linked };
  }

  const acc = (entry.accountNumber || '').trim().toUpperCase();
  if (acc) return { key: `acc:${acc}` };

  const phone = normalizePhone10(entry.mobile);
  if (phone.length >= 7) return { key: `mob:${phone}` };

  const name = (entry.customerName || '').trim().toUpperCase();
  return { key: `name:${name || 'UNKNOWN'}` };
}

export function getEntryEffectiveDelta(entry: {
  credit?: number;
  debit?: number;
  balance?: number;
}): number {
  const cr = Number(entry.credit) || 0;
  const dr = Number(entry.debit) || 0;
  const bal = Number(entry.balance) || 0;
  // Use entry.balance when present or manual; otherwise fallback to credit - debit
  if (bal === 0 && (cr > 0 || dr > 0) && Math.abs(cr - dr) > 0.005) {
    // Only keep 0 if both are equal; otherwise preserve stored balance if credit === debit
    return roundMoney(bal);
  }
  return roundMoney(bal);
}

export function buildDailyBalanceLedger(
  entries: DailyBalanceEntry[],
  customers: Customer[]
): {
  resolvedById: Map<string, ResolvedDailyBalanceEntry>;
  customerGroups: CustomerDailyBalanceGroup[];
  groupByKey: Map<string, CustomerDailyBalanceGroup>;
} {
  // Sort oldest -> newest so running balances accumulate accurately
  const chronological = [...entries].sort((a, b) => {
    const dateCmp = (a.date || '').localeCompare(b.date || '');
    if (dateCmp !== 0) return dateCmp;
    const createdCmp = (a.createdAt || '').localeCompare(b.createdAt || '');
    if (createdCmp !== 0) return createdCmp;
    return (a.id || '').localeCompare(b.id || '');
  });

  // Group raw entries by resolved customer key
  const buckets = new Map<
    string,
    { linkedCustomer?: Customer; items: DailyBalanceEntry[] }
  >();

  for (const item of chronological) {
    const { key, linkedCustomer } = resolveCustomerGroupKey(item, customers);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { linkedCustomer, items: [] };
      buckets.set(key, bucket);
    } else if (!bucket.linkedCustomer && linkedCustomer) {
      bucket.linkedCustomer = linkedCustomer;
    }
    bucket.items.push(item);
  }

  const resolvedById = new Map<string, ResolvedDailyBalanceEntry>();
  const customerGroups: CustomerDailyBalanceGroup[] = [];
  const groupByKey = new Map<string, CustomerDailyBalanceGroup>();

  for (const [customerKey, bucket] of buckets.entries()) {
    const linked = bucket.linkedCustomer;
    const items = bucket.items;

    // Count bills per date for this customer
    const dateCounts = new Map<string, number>();
    for (const it of items) {
      dateCounts.set(it.date, (dateCounts.get(it.date) || 0) + 1);
    }

    let running = 0;
    let totalCredit = 0;
    let totalDebit = 0;
    let totalBalance = 0;

    for (const it of items) {
      const cr = roundMoney(Number(it.credit) || 0);
      const dr = roundMoney(Number(it.debit) || 0);
      const bal = roundMoney(Number(it.balance) || 0);
      totalCredit = roundMoney(totalCredit + cr);
      totalDebit = roundMoney(totalDebit + dr);
      totalBalance = roundMoney(totalBalance + bal);
    }

    const dateIndexTracker = new Map<string, number>();
    const entriesChronological: ResolvedDailyBalanceEntry[] = [];

    for (const it of items) {
      const cr = roundMoney(Number(it.credit) || 0);
      const dr = roundMoney(Number(it.debit) || 0);
      const bal = roundMoney(Number(it.balance) || 0);
      running = roundMoney(running + bal);

      const nextIdx = (dateIndexTracker.get(it.date) || 0) + 1;
      dateIndexTracker.set(it.date, nextIdx);

      const resolved: ResolvedDailyBalanceEntry = {
        ...it,
        mobile: (it.mobile || linked?.mobile || '').trim(),
        credit: cr,
        debit: dr,
        balance: bal,
        customerKey,
        linkedCustomer: linked,
        runningBalance: running,
        sameDayCount: dateCounts.get(it.date) || 1,
        sameDayIndex: nextIdx,
        customerTotalBills: items.length,
        customerTotalCredit: totalCredit,
        customerTotalDebit: totalDebit,
        customerTotalBalance: totalBalance,
      };

      resolvedById.set(it.id, resolved);
      entriesChronological.push(resolved);
    }

    // Build date-grouped history (newest date first, bills within a day chronological)
    const byDate = new Map<string, ResolvedDailyBalanceEntry[]>();
    for (const entry of entriesChronological) {
      const arr = byDate.get(entry.date) || [];
      arr.push(entry);
      byDate.set(entry.date, arr);
    }

    const dateGroupsDesc: DailyBalanceDateGroup[] = Array.from(byDate.entries())
      .sort(([d1], [d2]) => d2.localeCompare(d1))
      .map(([date, bills]) => {
        let dayCredit = 0;
        let dayDebit = 0;
        let dayBalance = 0;
        for (const b of bills) {
          dayCredit = roundMoney(dayCredit + b.credit);
          dayDebit = roundMoney(dayDebit + b.debit);
          dayBalance = roundMoney(dayBalance + b.balance);
        }
        return {
          date,
          bills,
          dayCredit,
          dayDebit,
          dayBalance,
          runningBalanceEnd: bills[bills.length - 1]?.runningBalance ?? 0,
        };
      });

    const latest = entriesChronological[entriesChronological.length - 1];
    const sameDayMaxCount = Math.max(1, ...Array.from(dateCounts.values()));

    const group: CustomerDailyBalanceGroup = {
      customerKey,
      linkedCustomer: linked,
      displayName: (linked?.name || latest?.customerName || '').trim().toUpperCase(),
      relationPrefix: (latest?.relationPrefix || '').trim().toUpperCase(),
      accountNumber: (
        latest?.accountNumber ||
        linked?.accountNumber ||
        ''
      )
        .trim()
        .toUpperCase(),
      mobile: (latest?.mobile || linked?.mobile || '').trim(),
      totalCredit,
      totalDebit,
      totalBalance,
      billCount: entriesChronological.length,
      sameDayMaxCount,
      latestDate: latest?.date || '',
      latestCreatedAt: latest?.createdAt || '',
      entriesChronological,
      dateGroupsDesc,
    };

    customerGroups.push(group);
    groupByKey.set(customerKey, group);
  }

  // Sort customer groups by most recent transaction first
  customerGroups.sort((a, b) => {
    const dateCmp = b.latestDate.localeCompare(a.latestDate);
    if (dateCmp !== 0) return dateCmp;
    return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
  });

  return { resolvedById, customerGroups, groupByKey };
}
