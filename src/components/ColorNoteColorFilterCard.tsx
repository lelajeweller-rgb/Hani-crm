import React, { useEffect, useState } from 'react';
import { Pencil, Check, ArrowRight, RotateCcw } from 'lucide-react';
import { ColorNoteColor, Language } from '../types';
import { COLOR_NAME_MAP } from '../utils/customerCategories';
import { translations } from '../i18n/translations';

interface ColorNoteColorFilterCardProps {
  language: Language;
  colorCounts: Record<string, number>;
  selectedColorFilter: ColorNoteColor | 'all';
  onColorFilterChange: (color: ColorNoteColor | 'all') => void;
  onViewCustomers: () => void;
}

const COLOR_LABELS_STORAGE_KEY = 'hani_crm_color_labels';
const SHOW_COUNTS_STORAGE_KEY = 'hani_crm_color_filter_show_counts';

// Ordered to match ColorNote's 2-column grid (Clear '/' at top-left, then Coral/Rose, Orange, Yellow, Green, Blue, Purple, Cyan, Gold)
const GRID_COLOR_ORDER: {
  color: ColorNoteColor;
  bgClass: string;
  hoverBgClass: string;
}[] = [
  {
    color: 'rose',
    bgClass: 'bg-[#FA7578]',
    hoverBgClass: 'hover:bg-[#F46367]',
  },
  {
    color: 'orange',
    bgClass: 'bg-[#FFA64C]',
    hoverBgClass: 'hover:bg-[#FA9938]',
  },
  {
    color: 'yellow',
    bgClass: 'bg-[#F3DA5E]',
    hoverBgClass: 'hover:bg-[#EDD045]',
  },
  {
    color: 'green',
    bgClass: 'bg-[#91D85A]',
    hoverBgClass: 'hover:bg-[#82CE49]',
  },
  {
    color: 'blue',
    bgClass: 'bg-[#7CA9FF]',
    hoverBgClass: 'hover:bg-[#699BFF]',
  },
  {
    color: 'purple',
    bgClass: 'bg-[#B88DF2]',
    hoverBgClass: 'hover:bg-[#AA79EE]',
  },
  {
    color: 'cyan',
    bgClass: 'bg-[#67D4E4]',
    hoverBgClass: 'hover:bg-[#52C8DA]',
  },
  {
    color: 'amber',
    bgClass: 'bg-[#E2AD6B]',
    hoverBgClass: 'hover:bg-[#D99F58]',
  },
];

function loadSavedLabels(): Partial<Record<ColorNoteColor, string>> {
  try {
    const raw = localStorage.getItem(COLOR_LABELS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<Record<ColorNoteColor, string>>;
    }
  } catch {}
  return {};
}

function loadShowCounts(): boolean {
  try {
    const raw = localStorage.getItem(SHOW_COUNTS_STORAGE_KEY);
    if (raw === 'false') return false;
  } catch {}
  return true;
}

export const ColorNoteColorFilterCard: React.FC<ColorNoteColorFilterCardProps> = ({
  language,
  colorCounts,
  selectedColorFilter,
  onColorFilterChange,
  onViewCustomers,
}) => {
  const t = translations[language];
  const [showCounts, setShowCounts] = useState<boolean>(() => loadShowCounts());
  const [isEditingLabels, setIsEditingLabels] = useState(false);
  const [customLabels, setCustomLabels] = useState<Partial<Record<ColorNoteColor, string>>>(
    () => loadSavedLabels()
  );

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_COUNTS_STORAGE_KEY, String(showCounts));
    } catch {}
  }, [showCounts]);

  const saveLabels = (next: Partial<Record<ColorNoteColor, string>>) => {
    setCustomLabels(next);
    try {
      localStorage.setItem(COLOR_LABELS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const getDisplayLabel = (color: ColorNoteColor): string => {
    const custom = customLabels[color];
    if (typeof custom === 'string') {
      return custom;
    }
    const meta = COLOR_NAME_MAP[color];
    return language === 'te' ? meta.te : meta.en;
  };

  const handleLabelChange = (color: ColorNoteColor, value: string) => {
    saveLabels({
      ...customLabels,
      [color]: value.slice(0, 24),
    });
  };

  const handleResetLabels = () => {
    saveLabels({});
  };

  const activeLabel =
    selectedColorFilter === 'all'
      ? t.allColors
      : getDisplayLabel(selectedColorFilter) ||
        (language === 'te'
          ? COLOR_NAME_MAP[selectedColorFilter].te
          : COLOR_NAME_MAP[selectedColorFilter].en);

  const activeCount =
    selectedColorFilter === 'all'
      ? colorCounts.all ?? 0
      : colorCounts[selectedColorFilter] ?? 0;

  return (
    <div className="bg-[#EFEFEF] dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-3.5">
      {/* Header Row matching ColorNote 'Color' dialog: Title left, [123] & Pencil right */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
            {language === 'te' ? 'రంగు ఫిల్టర్' : 'Color'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
            <span>{activeLabel}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono font-bold tabular-nums">{activeCount}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* [123] Toggle Count Display Button */}
          <button
            type="button"
            onClick={() => setShowCounts((prev) => !prev)}
            aria-pressed={showCounts}
            title={
              language === 'te'
                ? 'సంఖ్యలను చూపించు / దాచు'
                : 'Toggle customer counts'
            }
            aria-label={
              language === 'te'
                ? 'సంఖ్యలను చూపించు / దాచు'
                : 'Toggle customer counts'
            }
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
              showCounts
                ? 'text-slate-800 dark:text-amber-300 bg-black/5 dark:bg-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            {/* Custom [123] icon matching screenshot */}
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4.5" width="18" height="15" rx="2" />
              <text
                x="12"
                y="14.5"
                textAnchor="middle"
                fill="currentColor"
                stroke="none"
                fontSize="8.5"
                fontWeight="800"
                fontFamily="monospace"
              >
                123
              </text>
            </svg>
          </button>

          {/* Pencil Toggle Edit Color Labels Button */}
          <button
            type="button"
            onClick={() => setIsEditingLabels((prev) => !prev)}
            aria-pressed={isEditingLabels}
            title={
              isEditingLabels
                ? language === 'te'
                  ? 'పూర్తయింది'
                  : 'Done editing labels'
                : language === 'te'
                ? 'రంగు పేర్లు మార్చండి'
                : 'Edit color labels'
            }
            aria-label={
              isEditingLabels
                ? language === 'te'
                  ? 'పూర్తయింది'
                  : 'Done editing labels'
                : language === 'te'
                ? 'రంగు పేర్లు మార్చండి'
                : 'Edit color labels'
            }
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors ${
              isEditingLabels
                ? 'bg-slate-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            {isEditingLabels ? (
              <Check className="w-5 h-5 stroke-[2.5]" />
            ) : (
              <Pencil className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {/* ColorNote 2-Column Split-Rectangle Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Top-Left Slot: Clear / All Colors (Diagonal Slash Rectangle) */}
        <button
          type="button"
          onClick={() => onColorFilterChange('all')}
          title={`${t.allColors} (${colorCounts.all ?? 0})`}
          aria-label={`${t.allColors} (${colorCounts.all ?? 0})`}
          aria-pressed={selectedColorFilter === 'all'}
          className={`min-h-[44px] w-full rounded-[3px] bg-[#F7F7F7] dark:bg-slate-800 border transition-all relative overflow-hidden flex items-center justify-center active:scale-[0.98] ${
            selectedColorFilter === 'all'
              ? 'border-slate-900 dark:border-amber-400 ring-2 ring-slate-900/25 dark:ring-amber-400/35'
              : 'border-[#C6C6C6] dark:border-slate-600 hover:border-slate-500'
          }`}
        >
          <svg
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            className="w-full h-10 block text-[#C2C2C2] dark:text-slate-500"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="40"
              x2="100"
              y2="0"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
        </button>

        {/* Remaining 8 Color Slots */}
        {GRID_COLOR_ORDER.map(({ color, bgClass, hoverBgClass }) => {
          const isSelected = selectedColorFilter === color;
          const count = colorCounts[color] ?? 0;
          const label = getDisplayLabel(color);
          const defaultName =
            language === 'te' ? COLOR_NAME_MAP[color].te : COLOR_NAME_MAP[color].en;

          if (isEditingLabels) {
            return (
              <div
                key={color}
                className="min-h-[44px] w-full flex items-stretch gap-[2px]"
              >
                {showCounts && (
                  <div
                    className={`w-11 shrink-0 ${bgClass} rounded-l-[3px] flex items-center justify-center font-mono text-[13px] font-bold text-slate-950 tabular-nums`}
                  >
                    {count}
                  </div>
                )}
                <input
                  type="text"
                  maxLength={24}
                  value={label}
                  onChange={(e) => handleLabelChange(color, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setIsEditingLabels(false);
                    }
                  }}
                  placeholder={defaultName}
                  aria-label={`${defaultName} label`}
                  className={`flex-1 min-w-0 px-2.5 ${bgClass} ${
                    showCounts ? 'rounded-r-[3px]' : 'rounded-[3px]'
                  } text-[13px] font-bold text-slate-950 placeholder:text-slate-800/50 focus:outline-hidden focus:ring-2 focus:ring-slate-950`}
                />
              </div>
            );
          }

          return (
            <button
              key={color}
              type="button"
              onClick={() => onColorFilterChange(isSelected ? 'all' : color)}
              aria-pressed={isSelected}
              aria-label={`${label || defaultName}: ${count}`}
              className={`min-h-[44px] w-full flex items-stretch gap-[2px] text-left rounded-[3px] transition-all active:scale-[0.98] ${
                isSelected
                  ? 'ring-2 ring-slate-950 dark:ring-white ring-offset-2 ring-offset-[#EFEFEF] dark:ring-offset-slate-900'
                  : ''
              }`}
            >
              {showCounts && (
                <span
                  className={`w-11 shrink-0 ${bgClass} ${hoverBgClass} rounded-l-[3px] flex items-center justify-center font-mono text-[13px] font-bold text-slate-950 tabular-nums transition-colors`}
                >
                  {count}
                </span>
              )}
              <span
                className={`flex-1 min-w-0 px-2.5 ${bgClass} ${hoverBgClass} ${
                  showCounts ? 'rounded-r-[3px]' : 'rounded-[3px]'
                } flex items-center justify-between gap-1 text-[13px] font-semibold text-slate-950 transition-colors`}
              >
                <span className="truncate">{label}</span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 shrink-0 stroke-[2.75] text-slate-950" />
                )}
              </span>
            </button>
          );
        })}

        {/* 10th Symmetrical Slot: Quick View Filtered Customers or Reset Label action */}
        <button
          type="button"
          onClick={isEditingLabels ? handleResetLabels : onViewCustomers}
          className="min-h-[44px] w-full rounded-[3px] bg-white dark:bg-slate-800 border border-[#C6C6C6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 px-2.5 flex items-center justify-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100 transition-colors active:scale-[0.98]"
        >
          {isEditingLabels ? (
            <>
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {language === 'te' ? 'పేర్లు రిసెట్' : 'Reset names'}
              </span>
            </>
          ) : (
            <>
              <span className="truncate">
                {language === 'te' ? 'లిస్ట్ చూడు' : 'View list'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};
