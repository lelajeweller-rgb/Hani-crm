import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  Users,
  PhoneCall,
  UserPlus,
  Plus,
  ArrowRight,
  ArrowLeft,
  Calendar,
} from 'lucide-react';
import { CallOutcome, Customer, Language } from '../types';
import { translations } from '../i18n/translations';
import { SyncStatus, SyncStatusBadge } from './SyncStatusBadge';
import { DailyCallProgressCard } from './DailyCallProgressCard';

interface DashboardViewProps {
  customers: Customer[];
  language: Language;
  dailyCallGoal?: number;
  todayCalledCount?: number;
  syncStatus?: SyncStatus;
  onAddNewCustomer: () => void;
  onOpenCustomers: () => void;
  onOpenTodayCalls: () => void;
  onBackToSettings: () => void;
}

type WeekRange = 8 | 12 | 24;
type ChartMode = 'combined' | 'calls' | 'growth';

interface WeeklyPoint {
  weekKey: string;
  shortLabel: string;
  rangeLabel: string;
  calls: number;
  newCustomers: number;
  totalCustomers: number;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyLocal(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const dt = new Date(y, m, d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function parseIsoOrDateLocal(value: string | undefined | null): Date | null {
  if (!value) return null;
  const keyParsed = parseDateKeyLocal(value);
  if (keyParsed) return keyParsed;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function getMondayStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatShortMonthDay(date: Date, language: Language): string {
  return date.toLocaleDateString(language === 'te' ? 'te-IN' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatDeltaBadge(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
    payload?: WeeklyPoint;
  }>;
  t: (typeof translations)['en'];
}

const WeeklyChartTooltip: React.FC<CustomTooltipProps> = ({ active, payload, t }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 shadow-lg text-xs space-y-1.5 min-w-[165px]">
      <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1">
        {point.rangeLabel}
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-600 inline-block" />
          {t.callsPerWeekSeries}
        </span>
        <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
          {point.calls}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-sky-600 inline-block" />
          {t.newCustomersSeries}
        </span>
        <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
          {point.newCustomers}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
          {t.totalCustomersSeries}
        </span>
        <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
          {point.totalCustomers}
        </span>
      </div>
    </div>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  customers,
  language,
  dailyCallGoal = 20,
  todayCalledCount = 0,
  syncStatus = 'idle',
  onAddNewCustomer,
  onOpenCustomers,
  onOpenTodayCalls,
  onBackToSettings,
}) => {
  const t = translations[language];
  const [weekRange, setWeekRange] = useState<WeekRange>(12);
  const [chartMode, setChartMode] = useState<ChartMode>('combined');

  const analytics = useMemo(() => {
    const now = new Date();
    const todayDateKey = toLocalDateKey(now);
    const currentWeekMonday = getMondayStart(now);

    const weekBuckets: {
      weekKey: string;
      start: Date;
      end: Date;
      calls: number;
      newCustomers: number;
    }[] = [];
    const bucketByKey = new Map<string, (typeof weekBuckets)[number]>();

    for (let i = weekRange - 1; i >= 0; i--) {
      const start = new Date(currentWeekMonday);
      start.setDate(start.getDate() - i * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      const weekKey = toLocalDateKey(start);
      const bucket = {
        weekKey,
        start,
        end,
        calls: 0,
        newCustomers: 0,
      };
      weekBuckets.push(bucket);
      bucketByKey.set(weekKey, bucket);
    }

    const createdTimestamps: number[] = [];
    let totalCallsAllTime = 0;

    const outcomeCounts: Record<CallOutcome, number> = {
      spoke: 0,
      interested: 0,
      followup_scheduled: 0,
      busy: 0,
      no_answer: 0,
    };

    const activeCustomers = customers.filter((c) => !c.isArchived);
    const calledTodayIds = new Set<string>();

    for (const c of customers) {
      const createdDate = parseIsoOrDateLocal(c.createdAt);
      if (createdDate) {
        createdTimestamps.push(createdDate.getTime());
        const wkKey = toLocalDateKey(getMondayStart(createdDate));
        const bucket = bucketByKey.get(wkKey);
        if (bucket) {
          bucket.newCustomers += 1;
        }
      }

      const historyDateKeys = new Set<string>();
      for (const entry of c.callHistory || []) {
        const dt = parseIsoOrDateLocal(entry.calledAt);
        totalCallsAllTime += 1;
        if (entry.outcome && outcomeCounts[entry.outcome] !== undefined) {
          outcomeCounts[entry.outcome] += 1;
        }
        if (dt) {
          const entryKey = toLocalDateKey(dt);
          historyDateKeys.add(entryKey);
          if (!c.isArchived && entryKey === todayDateKey) {
            calledTodayIds.add(c.id);
          }
          const wkKey = toLocalDateKey(getMondayStart(dt));
          const bucket = bucketByKey.get(wkKey);
          if (bucket) {
            bucket.calls += 1;
          }
        }
      }

      const calledDateSet = new Set<string>(c.calledDates || []);
      if (c.lastCalledDate) {
        calledDateSet.add(c.lastCalledDate);
      }

      if (!c.isArchived && calledDateSet.has(todayDateKey)) {
        calledTodayIds.add(c.id);
      }

      for (const dateKey of calledDateSet) {
        if (historyDateKeys.has(dateKey)) continue;
        totalCallsAllTime += 1;
        const dt = parseDateKeyLocal(dateKey);
        if (dt) {
          const wkKey = toLocalDateKey(getMondayStart(dt));
          const bucket = bucketByKey.get(wkKey);
          if (bucket) {
            bucket.calls += 1;
          }
        }
      }
    }

    const weeklySeries: WeeklyPoint[] = weekBuckets.map((b) => {
      const endMs = b.end.getTime();
      let cumulative = 0;
      for (const ts of createdTimestamps) {
        if (ts <= endMs) cumulative += 1;
      }

      const shortLabel = formatShortMonthDay(b.start, language);
      const endLabel = formatShortMonthDay(b.end, language);
      return {
        weekKey: b.weekKey,
        shortLabel,
        rangeLabel: `${shortLabel} – ${endLabel}`,
        calls: b.calls,
        newCustomers: b.newCustomers,
        totalCustomers: cumulative,
      };
    });

    const latestWeek = weeklySeries[weeklySeries.length - 1];
    const previousWeek = weeklySeries[weeklySeries.length - 2];

    const callsThisWeek = latestWeek?.calls ?? 0;
    const callsPrevWeek = previousWeek?.calls ?? 0;
    const callsDelta = callsThisWeek - callsPrevWeek;

    const newThisWeek = latestWeek?.newCustomers ?? 0;
    const newPrevWeek = previousWeek?.newCustomers ?? 0;
    const newDelta = newThisWeek - newPrevWeek;

    const totalCallsInRange = weeklySeries.reduce((sum, w) => sum + w.calls, 0);
    const avgCallsPerWeek =
      weeklySeries.length > 0
        ? Math.round((totalCallsInRange / weeklySeries.length) * 10) / 10
        : 0;

    const totalOutcomes = Object.values(outcomeCounts).reduce((a, b) => a + b, 0);

    return {
      activeCount: activeCustomers.length,
      totalCount: customers.length,
      completedToday: Math.max(calledTodayIds.size, todayCalledCount),
      callsThisWeek,
      callsDelta,
      newThisWeek,
      newDelta,
      totalCallsAllTime,
      avgCallsPerWeek,
      weeklySeries,
      outcomeCounts,
      totalOutcomes,
    };
  }, [customers, weekRange, language, todayCalledCount]);

  const outcomeItems: { key: CallOutcome; label: string; barClass: string }[] = [
    {
      key: 'spoke',
      label: t.spoke,
      barClass: 'bg-emerald-600 dark:bg-emerald-500',
    },
    {
      key: 'interested',
      label: t.interested,
      barClass: 'bg-sky-600 dark:bg-sky-500',
    },
    {
      key: 'followup_scheduled',
      label: t.followup_scheduled,
      barClass: 'bg-amber-600 dark:bg-amber-500',
    },
    {
      key: 'busy',
      label: t.busy,
      barClass: 'bg-orange-500',
    },
    {
      key: 'no_answer',
      label: t.no_answer,
      barClass: 'bg-rose-500',
    },
  ];

  const recentWeeksReversed = useMemo(
    () => [...analytics.weeklySeries].slice(-6).reverse(),
    [analytics.weeklySeries]
  );

  return (
    <div className="pb-28 pt-3 space-y-4">
      {/* Header Bar */}
      <div className="bg-slate-900 text-white rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToSettings}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs transition-colors min-h-[34px] shrink-0"
            title={t.settings}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.settings}</span>
          </button>
          <div className="min-w-0">
            <h2 className="font-extrabold text-base sm:text-lg tracking-tight truncate">
              {t.dashboard}
            </h2>
            <p className="text-xs text-slate-400 truncate">{t.dashboardSubtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <SyncStatusBadge status={syncStatus} language={language} variant="dark" />
          <div
            role="group"
            aria-label="Week range"
            className="flex items-center bg-slate-800 p-1 rounded-xl gap-0.5"
          >
            {([8, 12, 24] as WeekRange[]).map((w) => {
              const active = weekRange === w;
              const label =
                w === 8 ? t.last8Weeks : w === 12 ? t.last12Weeks : t.last24Weeks;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWeekRange(w)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors min-h-[32px] ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/70'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Prominent Daily Call Progress Indicator */}
      <DailyCallProgressCard
        completedCalls={analytics.completedToday}
        dailyGoal={dailyCallGoal}
        language={language}
        onOpenCalls={onOpenTodayCalls}
        onAdjustGoal={onBackToSettings}
      />

      {customers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
            <TrendingUp className="w-6 h-6" />
          </div>
          <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
            {t.dashboardEmptyTitle}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            {t.dashboardEmptyDesc}
          </p>
          <button
            type="button"
            onClick={onAddNewCustomer}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-600 text-amber-300 dark:text-slate-950 font-extrabold text-xs min-h-[42px] transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addNew}</span>
          </button>
        </div>
      ) : (
        <>
          {/* 4-Column KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={onOpenCustomers}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-left hover:border-amber-400 dark:hover:border-amber-500/60 transition-colors"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-semibold truncate">{t.totalCustomers}</span>
                <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {analytics.activeCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                {analytics.totalCount > analytics.activeCount
                  ? `${analytics.totalCount} ${language === 'te' ? 'మొత్తం' : 'total'}`
                  : t.customers}
              </p>
            </button>

            <button
              type="button"
              onClick={onOpenTodayCalls}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-left hover:border-amber-400 dark:hover:border-amber-500/60 transition-colors"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-semibold truncate">{t.callsThisWeek}</span>
                <PhoneCall className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              </div>
              <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {analytics.callsThisWeek}
              </p>
              <p
                className={`text-[11px] font-semibold mt-0.5 truncate tabular-nums ${
                  analytics.callsDelta > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : analytics.callsDelta < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {formatDeltaBadge(analytics.callsDelta)} {t.vsLastWeek}
              </p>
            </button>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-semibold truncate">{t.newThisWeek}</span>
                <UserPlus className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              </div>
              <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {analytics.newThisWeek}
              </p>
              <p
                className={`text-[11px] font-semibold mt-0.5 truncate tabular-nums ${
                  analytics.newDelta > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : analytics.newDelta < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {formatDeltaBadge(analytics.newDelta)} {t.vsLastWeek}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
                <span className="text-xs font-semibold truncate">{t.avgCallsPerWeek}</span>
                <Calendar className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
              </div>
              <p className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {analytics.avgCallsPerWeek}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                {t.totalCallsLogged}: {analytics.totalCallsAllTime}
              </p>
            </div>
          </div>

          {/* Primary Recharts Line Chart: Weekly Calls & Customer Growth */}
          <div
            data-no-tab-swipe
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                  {t.weeklyTrendsTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {analytics.weeklySeries[0]?.rangeLabel.split('–')[0]?.trim()} –{' '}
                  {analytics.weeklySeries[analytics.weeklySeries.length - 1]?.rangeLabel
                    .split('–')[1]
                    ?.trim()}
                </p>
              </div>

              <div
                role="group"
                aria-label="Chart mode"
                className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'combined', label: t.chartModeCombined },
                    { id: 'calls', label: t.chartModeCalls },
                    { id: 'growth', label: t.chartModeGrowth },
                  ] as { id: ChartMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setChartMode(mode.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors min-h-[34px] ${
                      chartMode === mode.id
                        ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="w-full h-[265px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={analytics.weeklySeries}
                  margin={{ top: 10, right: 12, left: -14, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#94a3b8"
                    strokeOpacity={0.22}
                  />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1', strokeOpacity: 0.4 }}
                    interval="preserveStartEnd"
                    minTickGap={22}
                  />

                  {chartMode === 'calls' ? (
                    <>
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip content={<WeeklyChartTooltip t={t} />} />
                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                      <Line
                        type="monotone"
                        dataKey="calls"
                        name={t.callsPerWeekSeries}
                        stroke="#D97706"
                        strokeWidth={3}
                        dot={{ r: 3.5, fill: '#D97706', strokeWidth: 0 }}
                        activeDot={{ r: 6, stroke: '#ffffff', strokeWidth: 2 }}
                      />
                    </>
                  ) : chartMode === 'growth' ? (
                    <>
                      <YAxis
                        yAxisId="left"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#059669' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#0284C7' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip content={<WeeklyChartTooltip t={t} />} />
                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="totalCustomers"
                        name={t.totalCustomersSeries}
                        stroke="#059669"
                        strokeWidth={2.75}
                        dot={{ r: 3.5, fill: '#059669', strokeWidth: 0 }}
                        activeDot={{ r: 6, stroke: '#ffffff', strokeWidth: 2 }}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="newCustomers"
                        name={t.newCustomersSeries}
                        stroke="#0284C7"
                        strokeWidth={2.25}
                        strokeDasharray="5 3"
                        dot={{ r: 3, fill: '#0284C7', strokeWidth: 0 }}
                        activeDot={{ r: 5.5, stroke: '#ffffff', strokeWidth: 2 }}
                      />
                    </>
                  ) : (
                    <>
                      <YAxis
                        yAxisId="left"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#D97706' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#059669' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip content={<WeeklyChartTooltip t={t} />} />
                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="calls"
                        name={t.callsPerWeekSeries}
                        stroke="#D97706"
                        strokeWidth={2.75}
                        dot={{ r: 3.5, fill: '#D97706', strokeWidth: 0 }}
                        activeDot={{ r: 6, stroke: '#ffffff', strokeWidth: 2 }}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="totalCustomers"
                        name={t.totalCustomersSeries}
                        stroke="#059669"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: '#059669', strokeWidth: 0 }}
                        activeDot={{ r: 5.5, stroke: '#ffffff', strokeWidth: 2 }}
                      />
                    </>
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Secondary Grid: Weekly Table & Call Outcomes + Category Mix */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* High-Density Weekly Breakdown Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                  {t.weeklyBreakdownTitle}
                </h3>
                <button
                  type="button"
                  onClick={onOpenTodayCalls}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>{t.todayCallsBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 text-left font-bold">{t.weekColumn}</th>
                      <th className="py-2 text-right font-bold">{t.callsColumn}</th>
                      <th className="py-2 text-right font-bold">{t.newColumn}</th>
                      <th className="py-2 text-right font-bold">{t.totalColumn}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {recentWeeksReversed.map((row) => (
                      <tr
                        key={row.weekKey}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 text-left font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.rangeLabel}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                          {row.calls}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                          {row.newCustomers > 0 ? `+${row.newCustomers}` : '0'}
                        </td>
                        <td className="py-2.5 text-right font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {row.totalCustomers}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Call Outcomes */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    {t.callOutcomesTitle}
                  </h3>
                  <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {analytics.totalOutcomes}
                  </span>
                </div>

                {analytics.totalOutcomes === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2 leading-relaxed">
                    {t.noCallOutcomesYet}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {outcomeItems.map((item) => {
                      const count = analytics.outcomeCounts[item.key] || 0;
                      const pct =
                        analytics.totalOutcomes > 0
                          ? Math.round((count / analytics.totalOutcomes) * 100)
                          : 0;
                      return (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                              {item.label}
                            </span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${item.barClass}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
