import React from 'react';
import { PhoneCall, CheckCircle2, ArrowRight, SlidersHorizontal } from 'lucide-react';
import { Language } from '../types';
import { translations } from '../i18n/translations';

interface DailyCallProgressCardProps {
  completedCalls: number;
  dailyGoal: number;
  language: Language;
  onOpenCalls?: () => void;
  onAdjustGoal?: () => void;
}

export const DailyCallProgressCard: React.FC<DailyCallProgressCardProps> = ({
  completedCalls,
  dailyGoal,
  language,
  onOpenCalls,
  onAdjustGoal,
}) => {
  const t = translations[language];
  const safeGoal = Math.max(1, Math.round(dailyGoal || 20));
  const safeCompleted = Math.max(0, Math.round(completedCalls || 0));

  const rawPercent = Math.round((safeCompleted / safeGoal) * 100);
  const clampedPercent = Math.min(100, Math.max(0, rawPercent));
  const remaining = Math.max(0, safeGoal - safeCompleted);
  const extraCalls = Math.max(0, safeCompleted - safeGoal);
  const isGoalAchieved = safeCompleted >= safeGoal;

  // SVG circular progress geometry (uses SVG attributes only — no inline HTML styles)
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (clampedPercent / 100) * circumference;

  return (
    <section
      aria-label={t.dailyCallProgressTitle}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5"
    >
      {/* Top Row: Title + Circular Progress Ring & X/Y Counter */}
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isGoalAchieved
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
              }`}
            >
              {isGoalAchieved ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <PhoneCall className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white tracking-tight truncate">
                {t.dailyCallProgressTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {t.dailyGoalLabel}:{' '}
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                  {safeGoal}
                </span>
                {' · '}
                {isGoalAchieved ? (
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {t.goalAchievedLabel}
                    {extraCalls > 0 ? ` (+${extraCalls} ${t.exceededGoalSuffix})` : ''}
                  </span>
                ) : (
                  <span>
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      {remaining}
                    </span>{' '}
                    {t.callsRemainingSuffix}
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Primary Numeric Ratio */}
          <div className="pt-1 flex items-baseline gap-2.5 flex-wrap">
            <span
              className={`font-mono text-3xl sm:text-4xl font-black tracking-tight tabular-nums ${
                isGoalAchieved
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {safeCompleted}/{safeGoal}
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.callsCompletedUnit}
            </span>
          </div>
        </div>

        {/* Circular SVG Progress Indicator */}
        <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
          <svg
            className="w-16 h-16 -rotate-90"
            viewBox="0 0 64 64"
            role="img"
            aria-label={`${clampedPercent}%`}
          >
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              strokeWidth="6"
              className="stroke-slate-100 dark:stroke-slate-800"
            />
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className={`transition-all duration-500 ${
                isGoalAchieved
                  ? 'stroke-emerald-600 dark:stroke-emerald-500'
                  : 'stroke-amber-500 dark:stroke-amber-400'
              }`}
            />
          </svg>
          <span
            className={`absolute font-mono text-xs font-extrabold tabular-nums ${
              isGoalAchieved
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            {rawPercent}%
          </span>
        </div>
      </div>

      {/* Linear SVG Progress Bar (zero inline styles) */}
      <div
        role="progressbar"
        aria-valuenow={safeCompleted}
        aria-valuemin={0}
        aria-valuemax={safeGoal}
        aria-label={t.dailyCallProgressTitle}
        className="w-full h-2.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800"
      >
        <svg
          className="w-full h-full block"
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <rect
            x="0"
            y="0"
            width={clampedPercent}
            height="10"
            rx="5"
            className={`transition-all duration-500 ${
              isGoalAchieved
                ? 'fill-emerald-600 dark:fill-emerald-500'
                : 'fill-amber-500 dark:fill-amber-400'
            }`}
          />
        </svg>
      </div>

      {/* Footer Actions */}
      {(onOpenCalls || onAdjustGoal) && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          {onAdjustGoal ? (
            <button
              type="button"
              onClick={onAdjustGoal}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white py-1.5 px-2.5 -ml-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[36px]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t.adjustGoalAction}</span>
            </button>
          ) : (
            <span />
          )}

          {onOpenCalls && (
            <button
              type="button"
              onClick={onOpenCalls}
              className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2 rounded-xl transition-colors min-h-[38px] ${
                isGoalAchieved
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-600 text-amber-300 dark:text-slate-950'
              }`}
            >
              <span>{t.startCallingAction}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
