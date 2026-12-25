import React from 'react';
import {
  Users,
  PhoneCall,
  CalendarDays,
  Archive,
  Settings,
} from 'lucide-react';
import { ActiveTab, Language } from '../types';
import { translations } from '../i18n/translations';

interface BottomNavProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  activeCount: number;
  todayTotalCount?: number;
  dailyCallGoal?: number;
  todayRangeText?: string | null;
  calendarCount: number;
  archivedCount?: number;
  language: Language;
}

export const TAB_ORDER: ActiveTab[] = [
  'customers',
  'archive',
  'today20',
  'calendar',
  'settings',
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  activeCount,
  todayTotalCount = 0,
  dailyCallGoal = 30,
  todayRangeText,
  calendarCount,
  archivedCount = 0,
  language,
}) => {
  const t = translations[language];
  const todayLabel = todayRangeText
    ? `${t.todayTabPrefix} ${todayRangeText}`
    : `${t.todayTabPrefix} ${dailyCallGoal || 30}`;

  const navItems: {
    id: ActiveTab;
    label: string;
    badgeText: string | null;
    Icon: React.FC<{ className?: string }>;
  }[] = [
    {
      id: 'customers',
      label: t.customers,
      badgeText: activeCount > 0 ? String(activeCount) : null,
      Icon: Users,
    },
    {
      id: 'archive',
      label: t.archive,
      badgeText: archivedCount > 0 ? String(archivedCount) : null,
      Icon: Archive,
    },
    {
      id: 'today20',
      label: todayLabel,
      badgeText: todayTotalCount > 0 ? String(todayTotalCount) : null,
      Icon: PhoneCall,
    },
    {
      id: 'calendar',
      label: t.calendar,
      badgeText: calendarCount > 0 ? String(calendarCount) : null,
      Icon: CalendarDays,
    },
    {
      id: 'settings',
      label: t.settings,
      badgeText: null,
      Icon: Settings,
    },
  ];

  return (
    <nav
      data-no-tab-swipe="true"
      className="fixed bottom-0 inset-x-0 z-30 bg-[#FDF4F7]/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-[#F4D3DF] dark:border-slate-800 pb-safe"
    >
      <div className="max-w-3xl mx-auto grid grid-cols-5 items-center h-16 px-1 gap-0.5">
        {navItems.map(({ id, label, badgeText, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1 px-1 transition-all min-h-[48px] ${
                isActive
                  ? 'text-slate-950 dark:text-amber-400 font-extrabold'
                  : 'text-slate-500 dark:text-slate-400 font-medium hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <div
                className={`relative flex items-center justify-center px-2 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-amber-200/90 dark:bg-amber-500/20' : ''
                }`}
              >
                <Icon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                {badgeText && (
                  <span
                    className={`ml-1 font-mono text-[10px] tabular-nums ${
                      isActive
                        ? 'font-extrabold text-amber-950 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {badgeText}
                  </span>
                )}
              </div>
              <span className="text-[10px] sm:text-[11px] leading-tight whitespace-nowrap truncate max-w-full px-0.5">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
