import React, { useMemo, useState, useId } from 'react';
import * as d3 from 'd3';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Language, LedgerEntry } from '../types';
import { translations } from '../i18n/translations';
import { formatCurrencyINR } from '../utils/dueInterest';

interface TransactionHistorySparklineProps {
  entries: LedgerEntry[];
  language: Language;
}

interface MonthlyPoint {
  index: number;
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  debit: number;
  credit: number;
  txCount: number;
  balance: number;
}

const CHART_WIDTH = 280;
const CHART_HEIGHT = 72;
const PAD_X = 10;
const PAD_Y = 10;

function formatBalanceCompact(balance: number): string {
  if (Math.abs(balance) < 0.005) return '₹0';
  const absFormatted = formatCurrencyINR(Math.abs(balance));
  return balance > 0 ? `${absFormatted} Dr` : `${absFormatted} Cr`;
}

export const TransactionHistorySparkline: React.FC<TransactionHistorySparklineProps> = ({
  entries,
  language,
}) => {
  const t = translations[language];
  const gradientId = useId().replace(/:/g, '');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null);

  const { points, hasAnyActivity6m, trendDirection } = useMemo(() => {
    const now = new Date();
    const months: { monthKey: string; shortLabel: string; fullLabel: string }[] = [];
    const locale = language === 'te' ? 'te-IN' : 'en-IN';

    for (let offset = 5; offset >= 0; offset -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      months.push({
        monthKey: `${y}-${m}`,
        shortLabel: dt.toLocaleDateString(locale, { month: 'short' }),
        fullLabel: dt.toLocaleDateString(locale, { month: 'short', year: 'numeric' }),
      });
    }

    const firstMonthKey = months[0].monthKey;

    const sorted = [...entries].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt.localeCompare(b.createdAt);
    });

    let baselineBalance = 0;
    const monthBuckets = new Map<
      string,
      { debit: number; credit: number; txCount: number }
    >();

    for (const m of months) {
      monthBuckets.set(m.monthKey, { debit: 0, credit: 0, txCount: 0 });
    }

    let any6m = false;
    for (const entry of sorted) {
      const entryMonth = (entry.date || '').slice(0, 7);
      const delta = entry.type === 'debit' ? entry.amount : -entry.amount;

      if (entryMonth < firstMonthKey) {
        baselineBalance += delta;
      } else if (monthBuckets.has(entryMonth)) {
        const bucket = monthBuckets.get(entryMonth)!;
        if (entry.type === 'debit') bucket.debit += entry.amount;
        else bucket.credit += entry.amount;
        bucket.txCount += 1;
        any6m = true;
      }
    }

    let running = Math.round(baselineBalance * 100) / 100;
    const series: MonthlyPoint[] = months.map((m, index) => {
      const b = monthBuckets.get(m.monthKey)!;
      running = Math.round((running + b.debit - b.credit) * 100) / 100;
      return {
        index,
        monthKey: m.monthKey,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        debit: Math.round(b.debit * 100) / 100,
        credit: Math.round(b.credit * 100) / 100,
        txCount: b.txCount,
        balance: running,
      };
    });

    const firstBal = series[0]?.balance ?? 0;
    const lastBal = series[series.length - 1]?.balance ?? 0;
    const diff = lastBal - firstBal;
    const direction: 'up' | 'down' | 'flat' =
      diff > 0.005 ? 'up' : diff < -0.005 ? 'down' : 'flat';

    return {
      points: series,
      hasAnyActivity6m: any6m,
      trendDirection: direction,
    };
  }, [entries, language]);

  const { linePath, areaPath, zeroY, coords, strokeColor, fillColor } = useMemo(() => {
    const xScale = d3
      .scaleLinear()
      .domain([0, Math.max(1, points.length - 1)])
      .range([PAD_X, CHART_WIDTH - PAD_X]);

    const balances = points.map((p) => p.balance);
    const [rawMin, rawMax] = d3.extent(balances) as [number, number];
    let minVal = rawMin ?? 0;
    let maxVal = rawMax ?? 0;

    if (Math.abs(maxVal - minVal) < 1) {
      const anchor = maxVal;
      minVal = anchor - 100;
      maxVal = anchor + 100;
    } else {
      const pad = (maxVal - minVal) * 0.16;
      minVal -= pad;
      maxVal += pad;
    }

    const yScale = d3
      .scaleLinear()
      .domain([minVal, maxVal])
      .range([CHART_HEIGHT - PAD_Y, PAD_Y]);

    const lineGen = d3
      .line<MonthlyPoint>()
      .x((d) => xScale(d.index))
      .y((d) => yScale(d.balance))
      .curve(d3.curveMonotoneX);

    const baselineY =
      minVal <= 0 && maxVal >= 0 ? yScale(0) : CHART_HEIGHT - PAD_Y;

    const areaGen = d3
      .area<MonthlyPoint>()
      .x((d) => xScale(d.index))
      .y0(baselineY)
      .y1((d) => yScale(d.balance))
      .curve(d3.curveMonotoneX);

    const latestBal = points[points.length - 1]?.balance ?? 0;
    const lineStroke =
      latestBal > 0.005
        ? '#e11d48'
        : latestBal < -0.005
        ? '#059669'
        : '#475569';
    const areaFill =
      latestBal > 0.005
        ? '#fb7185'
        : latestBal < -0.005
        ? '#34d399'
        : '#94a3b8';

    return {
      linePath: lineGen(points) || '',
      areaPath: areaGen(points) || '',
      zeroY: minVal < 0 && maxVal > 0 ? yScale(0) : null,
      coords: points.map((p) => ({
        ...p,
        cx: xScale(p.index),
        cy: yScale(p.balance),
      })),
      strokeColor: lineStroke,
      fillColor: areaFill,
    };
  }, [points]);

  const activePoint =
    selectedMonthIdx !== null ? coords[selectedMonthIdx] : coords[coords.length - 1];

  return (
    <div className="rounded-xl bg-white/95 border border-black/10 p-2.5 space-y-1.5 shadow-xs">
      {/* Header: Title + 6-Month Window + Active Point Readout */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-extrabold text-slate-900">
              {t.transactionHistoryTitle}
            </span>
            <span className="text-[10px] font-semibold text-slate-500">
              · {t.last6MonthsLabel}
            </span>
          </div>
          {activePoint && (
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 mt-0.5">
              <span>{activePoint.fullLabel}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono font-extrabold tabular-nums ${
                  activePoint.balance > 0.005
                    ? 'text-rose-700'
                    : activePoint.balance < -0.005
                    ? 'text-emerald-700'
                    : 'text-slate-800'
                }`}
              >
                {formatBalanceCompact(activePoint.balance)}
              </span>
              {activePoint.txCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {activePoint.debit > 0 ? `+${formatCurrencyINR(activePoint.debit)}` : ''}
                    {activePoint.debit > 0 && activePoint.credit > 0 ? ' / ' : ''}
                    {activePoint.credit > 0 ? `-${formatCurrencyINR(activePoint.credit)}` : ''}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div
          className={`flex items-center gap-0.5 text-[10px] font-extrabold shrink-0 ${
            trendDirection === 'up'
              ? 'text-rose-700'
              : trendDirection === 'down'
              ? 'text-emerald-700'
              : 'text-slate-500'
          }`}
          title={t.last6MonthsLabel}
        >
          {trendDirection === 'up' ? (
            <TrendingUp className="w-3.5 h-3.5" />
          ) : trendDirection === 'down' ? (
            <TrendingDown className="w-3.5 h-3.5" />
          ) : (
            <Minus className="w-3.5 h-3.5" />
          )}
        </div>
      </div>

      {/* D3 SVG Sparkline Canvas */}
      <div className="w-full select-none">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="w-full h-[64px] overflow-visible"
          role="img"
          aria-label={`${t.transactionHistoryTitle} (${t.last6MonthsLabel})`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillColor} stopOpacity="0.32" />
              <stop offset="100%" stopColor={fillColor} stopOpacity="0.03" />
            </linearGradient>
          </defs>

          {zeroY !== null && (
            <line
              x1={PAD_X}
              x2={CHART_WIDTH - PAD_X}
              y1={zeroY}
              y2={zeroY}
              stroke="#94a3b8"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity={0.7}
            />
          )}

          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((pt) => {
            const isSelected = activePoint?.index === pt.index;
            return (
              <g key={pt.monthKey}>
                {isSelected && (
                  <line
                    x1={pt.cx}
                    x2={pt.cx}
                    y1={PAD_Y - 2}
                    y2={CHART_HEIGHT - PAD_Y + 2}
                    stroke={strokeColor}
                    strokeWidth="1"
                    strokeDasharray="2 2"
                    opacity={0.45}
                  />
                )}
                <circle
                  cx={pt.cx}
                  cy={pt.cy}
                  r={isSelected ? 4 : pt.txCount > 0 ? 2.75 : 2}
                  fill={isSelected ? strokeColor : '#ffffff'}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2 : 1.75}
                />
                {/* Generous invisible hit target for easy touch/hover */}
                <rect
                  x={pt.cx - 20}
                  y={0}
                  width={40}
                  height={CHART_HEIGHT}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setSelectedMonthIdx(pt.index)}
                  onMouseLeave={() => setSelectedMonthIdx(null)}
                  onClick={() =>
                    setSelectedMonthIdx((prev) => (prev === pt.index ? null : pt.index))
                  }
                />
              </g>
            );
          })}
        </svg>

        {/* 6-Month X-Axis Labels */}
        <div className="grid grid-cols-6 gap-0.5 pt-0.5">
          {coords.map((pt) => {
            const isSelected = activePoint?.index === pt.index;
            return (
              <button
                key={pt.monthKey}
                type="button"
                onClick={() =>
                  setSelectedMonthIdx((prev) => (prev === pt.index ? null : pt.index))
                }
                className={`text-center text-[10px] leading-tight py-0.5 rounded transition-colors ${
                  isSelected
                    ? 'font-extrabold text-slate-950 bg-slate-100'
                    : 'font-semibold text-slate-500 hover:text-slate-800'
                }`}
              >
                {pt.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {!hasAnyActivity6m && (
        <p className="text-[10px] font-medium text-slate-500 text-center">
          {t.noTxIn6Months}
        </p>
      )}
    </div>
  );
};
