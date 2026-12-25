import { ColorNoteColor, CustomerCategory, Language } from '../types';

export const ALL_COLORS: ColorNoteColor[] = [
  'white',
  'rose',
  'yellow',
  'green',
  'blue',
  'purple',
  'orange',
  'cyan',
  'amber',
];

export const COLOR_NAME_MAP: Record<
  ColorNoteColor,
  { en: string; te: string; dotClass: string }
> = {
  white: { en: 'White', te: 'తెలుపు', dotClass: 'bg-white border-slate-400' },
  yellow: { en: 'Yellow', te: 'పసుపు', dotClass: 'bg-amber-300 border-amber-400' },
  green: { en: 'Green', te: 'పచ్చ', dotClass: 'bg-emerald-400 border-emerald-500' },
  blue: { en: 'Blue', te: 'నీలం', dotClass: 'bg-sky-400 border-sky-500' },
  rose: { en: 'Pink', te: 'గులాబీ', dotClass: 'bg-rose-400 border-rose-500' },
  purple: { en: 'Purple', te: 'ఊదా', dotClass: 'bg-purple-400 border-purple-500' },
  orange: { en: 'Orange', te: 'నారింజ', dotClass: 'bg-orange-400 border-orange-500' },
  cyan: { en: 'Cyan', te: 'సయాన్', dotClass: 'bg-cyan-400 border-cyan-500' },
  amber: { en: 'Amber', te: 'యాంబర్', dotClass: 'bg-yellow-400 border-yellow-500' },
};

export const CUSTOMER_CATEGORIES: CustomerCategory[] = [
  'regular',
  'vip',
  'new',
  'wholesale',
];

export const CATEGORY_META: Record<
  CustomerCategory,
  {
    en: string;
    te: string;
    badgeClass: string;
    dotClass: string;
    activeFilterClass: string;
  }
> = {
  regular: {
    en: 'Regular',
    te: 'రెగ్యులర్',
    badgeClass: 'bg-sky-600 text-white border-sky-700',
    dotClass: 'bg-sky-500 border-sky-600',
    activeFilterClass: 'bg-sky-600 text-white border-sky-700 ring-2 ring-sky-400/60',
  },
  vip: {
    en: 'VIP',
    te: 'VIP',
    badgeClass: 'bg-purple-700 text-white border-purple-800',
    dotClass: 'bg-purple-600 border-purple-700',
    activeFilterClass: 'bg-purple-700 text-white border-purple-800 ring-2 ring-purple-400/60',
  },
  new: {
    en: 'New',
    te: 'కొత్త',
    badgeClass: 'bg-emerald-600 text-white border-emerald-700',
    dotClass: 'bg-emerald-500 border-emerald-600',
    activeFilterClass: 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-400/60',
  },
  wholesale: {
    en: 'Business',
    te: 'బిజినెస్',
    badgeClass: 'bg-orange-600 text-white border-orange-700',
    dotClass: 'bg-orange-500 border-orange-600',
    activeFilterClass: 'bg-orange-600 text-white border-orange-700 ring-2 ring-orange-400/60',
  },
};

export function normalizeCustomerCategory(value: unknown): CustomerCategory {
  if (
    value === 'regular' ||
    value === 'vip' ||
    value === 'new' ||
    value === 'wholesale'
  ) {
    return value;
  }
  return 'regular';
}

export function getCategoryLabel(
  category: CustomerCategory,
  language: Language
): string {
  const meta = CATEGORY_META[category] || CATEGORY_META.regular;
  return language === 'te' ? meta.te : meta.en;
}
