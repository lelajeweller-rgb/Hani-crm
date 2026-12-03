import * as XLSX from 'xlsx';
import { Customer, Language, LedgerEntry } from '../types';

export interface DatedLedgerRow {
  entry: LedgerEntry;
  customerName: string;
  accountNumber: string;
  mobile: string;
  debitAmount: number;
  creditAmount: number;
  runningBalance: number;
}

export interface CustomerBalanceSummary {
  customer: Customer;
  totalDebit: number;
  totalCredit: number;
  netBalance: number; // positive = customer owes (Dr / Baaki), negative = advance (Cr / Jama)
  entryCount: number;
  lastEntryDate: string | null;
}

export function formatCurrencyINR(amount: number): string {
  const abs = Math.abs(amount);
  return `₹${abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDisplayDate(dateStr: string | null | undefined, language: Language): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function buildCustomerBalanceSummaries(
  customers: Customer[],
  entries: LedgerEntry[]
): CustomerBalanceSummary[] {
  const statsMap = new Map<
    string,
    { totalDebit: number; totalCredit: number; count: number; lastDate: string | null }
  >();

  for (const e of entries) {
    const prev = statsMap.get(e.customerId) || {
      totalDebit: 0,
      totalCredit: 0,
      count: 0,
      lastDate: null,
    };
    if (e.type === 'debit') {
      prev.totalDebit += e.amount;
    } else {
      prev.totalCredit += e.amount;
    }
    prev.count += 1;
    if (!prev.lastDate || e.date > prev.lastDate) {
      prev.lastDate = e.date;
    }
    statsMap.set(e.customerId, prev);
  }

  return customers.map((customer) => {
    const st = statsMap.get(customer.id) || {
      totalDebit: 0,
      totalCredit: 0,
      count: 0,
      lastDate: null,
    };
    return {
      customer,
      totalDebit: Math.round(st.totalDebit * 100) / 100,
      totalCredit: Math.round(st.totalCredit * 100) / 100,
      netBalance: Math.round((st.totalDebit - st.totalCredit) * 100) / 100,
      entryCount: st.count,
      lastEntryDate: st.lastDate,
    };
  });
}

export function buildDatedLedgerRows(
  entries: LedgerEntry[],
  customerMap: Map<string, Customer>,
  openingBalance = 0
): DatedLedgerRow[] {
  const sorted = [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });

  let running = openingBalance;
  return sorted.map((entry) => {
    const cust = customerMap.get(entry.customerId);
    const debitAmount = entry.type === 'debit' ? entry.amount : 0;
    const creditAmount = entry.type === 'credit' ? entry.amount : 0;
    running = Math.round((running + debitAmount - creditAmount) * 100) / 100;

    return {
      entry,
      customerName: cust?.name || 'Unknown Customer',
      accountNumber: cust?.accountNumber || '',
      mobile: cust?.mobile || '',
      debitAmount,
      creditAmount,
      runningBalance: running,
    };
  });
}

function getBalanceTag(balance: number, language: Language): string {
  if (Math.abs(balance) < 0.005) {
    return language === 'te' ? 'సరిపోయింది' : 'Settled';
  }
  if (balance > 0) {
    return language === 'te' ? 'బాకీ (Dr)' : 'Due (Dr)';
  }
  return language === 'te' ? 'జమ (Cr)' : 'Advance (Cr)';
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportLedgerSheetToCsv(
  rows: DatedLedgerRow[],
  language: Language,
  filePrefix = 'credit_debit_balance_sheet'
): void {
  const isTe = language === 'te';
  const headers = isTe
    ? [
        'క్ర.సం',
        'తేదీ',
        'కస్టమర్ పేరు',
        'A/c నంబర్',
        'మొబైల్',
        'రకం',
        'డెబిట్ / ఇచ్చింది (₹)',
        'క్రెడిట్ / వచ్చింది (₹)',
        'బ్యాలెన్స్ (₹)',
        'స్థితి',
        'వివరాలు / గమనిక',
      ]
    : [
        'S.No',
        'Date',
        'Customer Name',
        'A/c No.',
        'Mobile',
        'Type',
        'Debit / Given (₹)',
        'Credit / Received (₹)',
        'Balance (₹)',
        'Balance Status',
        'Particulars / Note',
      ];

  const dataRows = rows.map((row, idx) => [
    idx + 1,
    row.entry.date,
    row.customerName,
    row.accountNumber,
    row.mobile,
    row.entry.type === 'debit'
      ? isTe
        ? 'డెబిట్ (బాకీ)'
        : 'Debit'
      : isTe
      ? 'క్రెడిట్ (జమ)'
      : 'Credit',
    row.debitAmount > 0 ? row.debitAmount : 0,
    row.creditAmount > 0 ? row.creditAmount : 0,
    Math.abs(row.runningBalance),
    getBalanceTag(row.runningBalance, language),
    row.entry.note || '',
  ]);

  const totalDebit = rows.reduce((s, r) => s + r.debitAmount, 0);
  const totalCredit = rows.reduce((s, r) => s + r.creditAmount, 0);
  const finalBalance = rows.length > 0 ? rows[rows.length - 1].runningBalance : 0;

  const totalsRow = [
    '',
    '',
    isTe ? 'మొత్తం (Total)' : 'Total',
    '',
    '',
    '',
    Math.round(totalDebit * 100) / 100,
    Math.round(totalCredit * 100) / 100,
    Math.abs(Math.round(finalBalance * 100) / 100),
    getBalanceTag(finalBalance, language),
    '',
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...dataRows.map((r) => r.map(escapeCsvCell).join(',')),
    totalsRow.map(escapeCsvCell).join(','),
  ];

  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filePrefix}_${dateStr}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLedgerSheetToExcel(
  rows: DatedLedgerRow[],
  summaries: CustomerBalanceSummary[],
  language: Language,
  filePrefix = 'credit_debit_balance_sheet'
): void {
  const isTe = language === 'te';
  const workbook = XLSX.utils.book_new();

  // Worksheet 1: Date-wise Credit / Debit / Balance Statement
  const statementRows = rows.map((row, idx) =>
    isTe
      ? {
          'క్ర.సం': idx + 1,
          'తేదీ': row.entry.date,
          'కస్టమర్ పేరు': row.customerName,
          'A/c నంబర్': row.accountNumber,
          'మొబైల్': row.mobile,
          'రకం': row.entry.type === 'debit' ? 'డెబిట్ (బాకీ)' : 'క్రెడిట్ (జమ)',
          'డెబిట్ / ఇచ్చింది (₹)': row.debitAmount,
          'క్రెడిట్ / వచ్చింది (₹)': row.creditAmount,
          'బ్యాలెన్స్ (₹)': Math.abs(row.runningBalance),
          'స్థితి': getBalanceTag(row.runningBalance, language),
          'వివరాలు / గమనిక': row.entry.note || '',
        }
      : {
          'S.No': idx + 1,
          'Date': row.entry.date,
          'Customer Name': row.customerName,
          'A/c No.': row.accountNumber,
          'Mobile': row.mobile,
          'Type': row.entry.type === 'debit' ? 'Debit' : 'Credit',
          'Debit / Given (₹)': row.debitAmount,
          'Credit / Received (₹)': row.creditAmount,
          'Balance (₹)': Math.abs(row.runningBalance),
          'Status': getBalanceTag(row.runningBalance, language),
          'Particulars / Note': row.entry.note || '',
        }
  );

  const statementSheet = XLSX.utils.json_to_sheet(statementRows);
  statementSheet['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 24 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 30 },
  ];

  XLSX.utils.book_append_sheet(
    workbook,
    statementSheet,
    isTe ? 'క్రెడిట్-డెబిట్ షీట్' : 'Credit Debit Sheet'
  );

  // Worksheet 2: Customer-wise Balance Summary
  const summaryRows = summaries.map((item, idx) =>
    isTe
      ? {
          'క్ర.సం': idx + 1,
          'కస్టమర్ పేరు': item.customer.name,
          'A/c నంబర్': item.customer.accountNumber || '',
          'మొబైల్': item.customer.mobile || '',
          'మొత్తం డెబిట్ (₹)': item.totalDebit,
          'మొత్తం క్రెడిట్ (₹)': item.totalCredit,
          'నికర బ్యాలెన్స్ (₹)': Math.abs(item.netBalance),
          'స్థితి': getBalanceTag(item.netBalance, language),
          'చివరి తేదీ': item.lastEntryDate || '',
          'ఎంట్రీలు': item.entryCount,
        }
      : {
          'S.No': idx + 1,
          'Customer Name': item.customer.name,
          'A/c No.': item.customer.accountNumber || '',
          'Mobile': item.customer.mobile || '',
          'Total Debit (₹)': item.totalDebit,
          'Total Credit (₹)': item.totalCredit,
          'Net Balance (₹)': Math.abs(item.netBalance),
          'Status': getBalanceTag(item.netBalance, language),
          'Last Entry Date': item.lastEntryDate || '',
          'Entries': item.entryCount,
        }
  );

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 12 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
  ];

  XLSX.utils.book_append_sheet(
    workbook,
    summarySheet,
    isTe ? 'కస్టమర్ బ్యాలెన్స్' : 'Customer Balances'
  );

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filePrefix}_${dateStr}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
