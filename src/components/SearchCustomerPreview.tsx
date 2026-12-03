import React from 'react';
import { User } from 'lucide-react';
import { Customer, Language } from '../types';
import { HighlightText } from './HighlightText';

interface SearchCustomerPreviewProps {
  query: string;
  matches: Customer[];
  language: Language;
  onSelectCustomer: (customer: Customer) => void;
}

export const SearchCustomerPreview: React.FC<SearchCustomerPreviewProps> = ({
  query,
  matches,
  language,
  onSelectCustomer,
}) => {
  const trimmed = query.trim();

  if (!trimmed) {
    return null;
  }

  if (matches.length === 0) {
    return (
      <div className="flex items-center gap-1.5 px-1 pb-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
        <User className="w-3.5 h-3.5 shrink-0" />
        <span>
          {language === 'te'
            ? 'కస్టమర్ పేరు కనుగొనబడలేదు'
            : 'No customer name matched'}
        </span>
      </div>
    );
  }

  const visibleMatches = matches.slice(0, 8);
  const remainingCount = matches.length - visibleMatches.length;

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1.5 px-0.5">
      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 shrink-0 flex items-center gap-1">
        <User className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
        <span>{language === 'te' ? 'కస్టమర్:' : 'Customer:'}</span>
      </span>

      {visibleMatches.map((c, idx) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onSelectCustomer(c)}
          className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black uppercase transition-all active:scale-95 border whitespace-nowrap min-h-[32px] ${
            idx === 0
              ? 'bg-amber-50 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-950 dark:text-white border-amber-500 ring-1 ring-amber-400/60 shadow-xs'
              : 'bg-white hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white border-slate-300 dark:border-slate-700'
          }`}
          title={`${c.name.toUpperCase()}${c.accountNumber ? ` (${c.accountNumber.toUpperCase()})` : ''}`}
        >
          <span className="max-w-[160px] truncate font-black uppercase">
            <HighlightText text={c.name} query={trimmed} />
          </span>
          {c.accountNumber && (
            <span
              className={`font-mono text-xs font-black uppercase tracking-wider tabular-nums ${
                idx === 0
                  ? 'text-amber-800 dark:text-amber-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              · <HighlightText text={c.accountNumber} query={trimmed} isNumericCode />
            </span>
          )}
        </button>
      ))}

      {remainingCount > 0 && (
        <span className="shrink-0 text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 px-1.5 tabular-nums">
          +{remainingCount}
        </span>
      )}
    </div>
  );
};
