import { Language } from '../types';

export type PaymentReminderStatus = 'overdue' | 'today' | 'upcoming';

const MONTH_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const DATE_KEY_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export function isValidDateKey(val: string | undefined | null): val is string {
  return typeof val === 'string' && DATE_KEY_PATTERN.test(val);
}

export function getPaymentReminderStatus(
  reminderDate: string,
  todayKey: string
): PaymentReminderStatus {
  if (reminderDate < todayKey) return 'overdue';
  if (reminderDate === todayKey) return 'today';
  return 'upcoming';
}

export function formatShortDateKey(dateStr: string): string {
  if (!isValidDateKey(dateStr)) return dateStr || '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const mon = MONTH_SHORT_EN[(m || 1) - 1] || '';
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

export function formatReminderDateBadge(
  reminderDate: string,
  todayKey: string,
  language: Language
): string {
  const isTe = language === 'te';
  const status = getPaymentReminderStatus(reminderDate, todayKey);
  const [y, m, d] = reminderDate.split('-').map(Number);
  const mon = MONTH_SHORT_EN[(m || 1) - 1] || '';
  const shortDayMon = `${String(d).padStart(2, '0')} ${mon}`;
  if (status === 'today') {
    return isTe ? 'ఈరోజు' : 'Today';
  }
  if (status === 'overdue') {
    return isTe ? `ఆలస్యం · ${shortDayMon}` : `Overdue · ${shortDayMon}`;
  }
  const todayYear = parseInt(todayKey.slice(0, 4), 10);
  if (y && todayYear && y !== todayYear) {
    return `${shortDayMon} ${y}`;
  }
  return shortDayMon;
}

export function addDaysToDateKey(baseDateKey: string, days: number): string {
  const [y, m, d] = isValidDateKey(baseDateKey)
    ? baseDateKey.split('-').map(Number)
    : (() => {
        const now = new Date();
        return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
      })();
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function addMonthsToDateKey(baseDateKey: string, months: number): string {
  const [y, m, d] = isValidDateKey(baseDateKey)
    ? baseDateKey.split('-').map(Number)
    : (() => {
        const now = new Date();
        return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
      })();
  const targetIdx = (m || 1) - 1 + months;
  const targetYear = y + Math.floor(targetIdx / 12);
  const targetMonth = ((targetIdx % 12) + 12) % 12;
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(d || 1, maxDay);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(
    clampedDay
  ).padStart(2, '0')}`;
}

export function cleanPhoneForDial(mobile: string | undefined | null): string {
  const raw = String(mobile || '').trim();
  if (!raw) return '';
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function dialPhoneNumber(mobile: string | undefined | null): void {
  const dial = cleanPhoneForDial(mobile);
  if (!dial) return;
  window.location.href = `tel:${dial}`;
}

export function matchesMobileQuery(
  mobile: string | undefined | null,
  rawQueryLower: string
): boolean {
  const m = String(mobile || '').toLowerCase();
  if (!m) return false;
  if (m.includes(rawQueryLower)) return true;
  const digitsQ = rawQueryLower.replace(/\D/g, '');
  if (!digitsQ) return false;
  return m.replace(/\D/g, '').includes(digitsQ);
}
