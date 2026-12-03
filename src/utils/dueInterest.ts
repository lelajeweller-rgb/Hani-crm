import * as XLSX from 'xlsx';
import { Customer, DueListItem, Language } from '../types';
import { formatCurrencyINR, formatDisplayDate } from './ledgerExport';

export interface DueInterestBreakdown {
  elapsedDays: number;
  monthsWhole: number;
  remainingDays: number;
  years: number;
  months: number;
  days: number;
  elapsedLabel: string;
  calendarDurationLabel: string;
  effectiveEndDate: string;
  interestAmount: number;
  totalDue: number;
  dueStatus: 'paid' | 'overdue' | 'due_today' | 'upcoming' | 'running';
  daysUntilDue: number | null;
}

export function parseLocalDateKey(dateStr: string | null | undefined): Date | null {
  if (!dateStr || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function diffDaysBetweenKeys(fromKey: string, toKey: string): number {
  const fromDt = parseLocalDateKey(fromKey);
  const toDt = parseLocalDateKey(toKey);
  if (!fromDt || !toDt) return 0;
  return Math.round((toDt.getTime() - fromDt.getTime()) / 86400000);
}

export function computeCalendarDuration(
  fromKey: string,
  toKey: string
): { years: number; months: number; days: number } {
  const fromDt = parseLocalDateKey(fromKey);
  const toDt = parseLocalDateKey(toKey);
  if (!fromDt || !toDt || toDt.getTime() <= fromDt.getTime()) {
    return { years: 0, months: 0, days: 0 };
  }

  let years = toDt.getFullYear() - fromDt.getFullYear();
  let months = toDt.getMonth() - fromDt.getMonth();
  let days = toDt.getDate() - fromDt.getDate();

  if (days < 0) {
    const prevMonthLastDay = new Date(toDt.getFullYear(), toDt.getMonth(), 0).getDate();
    days += prevMonthLastDay;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }

  return {
    years: Math.max(0, years),
    months: Math.max(0, months),
    days: Math.max(0, days),
  };
}

export function formatCalendarDurationLabel(
  years: number,
  months: number,
  days: number,
  language: Language
): string {
  if (language === 'te') {
    return `${years}సం ${months}నె ${days}రో`;
  }
  const yrUnit = years === 1 ? 'yr' : 'yrs';
  const mthUnit = months === 1 ? 'mth' : 'mths';
  const dayUnit = days === 1 ? 'Day' : 'Days';
  return `${years}${yrUnit} ${months}${mthUnit} ${days}${dayUnit}`;
}

export function formatSlashDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatElapsedDuration(elapsedDays: number, language: Language): string {
  const safeDays = Math.max(0, elapsedDays);
  const months = Math.floor(safeDays / 30);
  const remDays = safeDays % 30;
  if (language === 'te') {
    if (months === 0) return `${remDays} రోజులు`;
    if (remDays === 0) return `${months} నె.`;
    return `${months} నె. ${remDays} రో.`;
  }
  if (months === 0) return `${remDays}d`;
  if (remDays === 0) return `${months}m`;
  return `${months}m ${remDays}d`;
}

export function computeInterestBreakdown(
  item: Pick<
    DueListItem,
    'amount' | 'interestRate' | 'ratePeriod' | 'calcMode' | 'startDate' | 'dueDate' | 'isPaid' | 'paidAt'
  >,
  asOfDateKey: string,
  language: Language = 'en'
): DueInterestBreakdown {
  const effectiveEndDate = item.isPaid && item.paidAt ? item.paidAt : asOfDateKey;
  const rawElapsed = diffDaysBetweenKeys(item.startDate, effectiveEndDate);
  const elapsedDays = Math.max(0, rawElapsed);
  const monthsWhole = Math.floor(elapsedDays / 30);
  const remainingDays = elapsedDays % 30;
  const cal = computeCalendarDuration(item.startDate, effectiveEndDate);

  const principal = Number(item.amount) > 0 ? Number(item.amount) : 0;
  const ratePct = Number(item.interestRate) >= 0 ? Number(item.interestRate) : 0;
  const rateDecimal = ratePct / 100;
  const periods = item.ratePeriod === 'annual' ? elapsedDays / 365 : elapsedDays / 30;

  let rawInterest = 0;
  if (principal > 0 && rateDecimal > 0 && periods > 0) {
    if (item.calcMode === 'compound') {
      rawInterest = principal * (Math.pow(1 + rateDecimal, periods) - 1);
    } else {
      rawInterest = principal * rateDecimal * periods;
    }
  }

  const interestAmount = Math.round(rawInterest * 100) / 100;
  const totalDue = Math.round((principal + interestAmount) * 100) / 100;

  let dueStatus: DueInterestBreakdown['dueStatus'] = 'running';
  let daysUntilDue: number | null = null;

  if (item.isPaid) {
    dueStatus = 'paid';
  } else if (item.dueDate && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(item.dueDate)) {
    const delta = diffDaysBetweenKeys(asOfDateKey, item.dueDate);
    daysUntilDue = delta;
    if (delta < 0) dueStatus = 'overdue';
    else if (delta === 0) dueStatus = 'due_today';
    else dueStatus = 'upcoming';
  }

  return {
    elapsedDays,
    monthsWhole,
    remainingDays,
    years: cal.years,
    months: cal.months,
    days: cal.days,
    elapsedLabel: formatElapsedDuration(elapsedDays, language),
    calendarDurationLabel: formatCalendarDurationLabel(cal.years, cal.months, cal.days, language),
    effectiveEndDate,
    interestAmount,
    totalDue,
    dueStatus,
    daysUntilDue,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface DueExportRow {
  item: DueListItem;
  customer?: Customer | null;
  breakdown: DueInterestBreakdown;
}

export function exportDueListToCsv(
  rows: DueExportRow[],
  asOfDateKey: string,
  language: Language
): void {
  const isTe = language === 'te';
  const headers = isTe
    ? [
        'క్ర.సం',
        'కస్టమర్ పేరు',
        'A/c నంబర్',
        'మొబైల్',
        'అసలు మొత్తం (₹)',
        'వడ్డీ రేటు (%)',
        'రేటు రకం',
        'విధానం',
        'ప్రారంభ తేదీ',
        'గడువు తేదీ',
        'రోజులు',
        'వడ్డీ (₹)',
        'మొత్తం బాకీ (₹)',
        'స్థితి',
        'చెల్లించిన తేదీ',
        'గమనిక',
      ]
    : [
        'S.No',
        'Customer Name',
        'A/c No.',
        'Mobile',
        'Principal (₹)',
        'Rate (%)',
        'Period',
        'Mode',
        'Start Date',
        'Due Date',
        'Elapsed Days',
        'Interest (₹)',
        'Total Due (₹)',
        'Status',
        'Paid Date',
        'Note',
      ];

  const dataRows = rows.map(({ item, customer, breakdown }, idx) => [
    idx + 1,
    customer?.name || item.customerName,
    customer?.accountNumber || '',
    customer?.mobile || '',
    item.amount,
    item.interestRate,
    item.ratePeriod === 'monthly'
      ? isTe
        ? 'నెలవారీ'
        : 'Monthly'
      : isTe
      ? 'వార్షిక'
      : 'Annual',
    item.calcMode === 'compound'
      ? isTe
        ? 'చక్రవడ్డీ'
        : 'Compound'
      : isTe
      ? 'సాధారణ వడ్డీ'
      : 'Simple',
    item.startDate,
    item.dueDate || '',
    breakdown.elapsedDays,
    breakdown.interestAmount,
    breakdown.totalDue,
    item.isPaid ? (isTe ? 'చెల్లించారు' : 'Paid') : isTe ? 'బాకీ' : 'Due',
    item.paidAt || '',
    item.note || '',
  ]);

  const totalPrincipal = Math.round(rows.reduce((s, r) => s + r.item.amount, 0) * 100) / 100;
  const totalInterest =
    Math.round(rows.reduce((s, r) => s + r.breakdown.interestAmount, 0) * 100) / 100;
  const grandTotal = Math.round((totalPrincipal + totalInterest) * 100) / 100;

  const totalsRow = [
    '',
    isTe ? `మొత్తం (${asOfDateKey} నాటికి)` : `Total (As of ${asOfDateKey})`,
    '',
    '',
    totalPrincipal,
    '',
    '',
    '',
    '',
    '',
    '',
    totalInterest,
    grandTotal,
    '',
    '',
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
  link.href = url;
  link.download = `due_interest_list_${asOfDateKey}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportDueListToExcel(
  rows: DueExportRow[],
  asOfDateKey: string,
  language: Language
): void {
  const isTe = language === 'te';
  const workbook = XLSX.utils.book_new();

  const sheetRows = rows.map(({ item, customer, breakdown }, idx) =>
    isTe
      ? {
          'క్ర.సం': idx + 1,
          'కస్టమర్ పేరు': customer?.name || item.customerName,
          'A/c నంబర్': customer?.accountNumber || '',
          'మొబైల్': customer?.mobile || '',
          'అసలు మొత్తం (₹)': item.amount,
          'వడ్డీ (%)': `${item.interestRate}% / ${item.ratePeriod === 'monthly' ? 'నెల' : 'సం'}`,
          'విధానం': item.calcMode === 'compound' ? 'చక్రవడ్డీ' : 'సాధారణ',
          'ప్రారంభ తేదీ': formatDisplayDate(item.startDate, language),
          'గడువు తేదీ': item.dueDate ? formatDisplayDate(item.dueDate, language) : '',
          'రోజులు': breakdown.elapsedDays,
          'వడ్డీ మొత్తం (₹)': breakdown.interestAmount,
          'మొత్తం బాకీ (₹)': breakdown.totalDue,
          'స్థితి': item.isPaid ? 'చెల్లించారు' : 'బాకీ',
          'గమనిక': item.note || '',
        }
      : {
          'S.No': idx + 1,
          'Customer Name': customer?.name || item.customerName,
          'A/c No.': customer?.accountNumber || '',
          'Mobile': customer?.mobile || '',
          'Principal (₹)': item.amount,
          'Rate': `${item.interestRate}% / ${item.ratePeriod === 'monthly' ? 'mo' : 'yr'}`,
          'Mode': item.calcMode === 'compound' ? 'Compound' : 'Simple',
          'Start Date': formatDisplayDate(item.startDate, language),
          'Due Date': item.dueDate ? formatDisplayDate(item.dueDate, language) : '',
          'Days': breakdown.elapsedDays,
          'Interest (₹)': breakdown.interestAmount,
          'Total Due (₹)': breakdown.totalDue,
          'Status': item.isPaid ? 'Paid' : 'Due',
          'Note': item.note || '',
        }
  );

  const sheet = XLSX.utils.json_to_sheet(sheetRows);
  sheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 12 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 8 },
    { wch: 16 },
    { wch: 16 },
    { wch: 12 },
    { wch: 28 },
  ];

  XLSX.utils.book_append_sheet(
    workbook,
    sheet,
    isTe ? 'డ్యూ & వడ్డీ లిస్ట్' : 'Due & Interest List'
  );

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `due_interest_list_${asOfDateKey}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export { formatCurrencyINR, formatDisplayDate };
