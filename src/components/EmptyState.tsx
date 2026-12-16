import React from 'react';
import { Plus, Sparkles, UserPlus } from 'lucide-react';
import { Language } from '../types';

interface EmptyStateProps {
  type: 'customers' | 'today_calls' | 'calendar' | 'search' | 'archive' | 'secondary_list';
  language: Language;
  onAction?: () => void;
  actionLabel?: string;
  searchQuery?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  type,
  language,
  onAction,
  actionLabel,
  searchQuery,
}) => {
  // Customized friendly titles, messages and prompts
  const config = {
    customers: {
      badge: language === 'te' ? 'స్వాగతం!' : 'Welcome!',
      title:
        language === 'te'
          ? 'మీ మొదటి కస్టమర్‌ను ఇప్పుడే చేర్చండి!'
          : 'Add Your Very First Customer!',
      desc:
        language === 'te'
          ? 'కస్టమర్ పేరు, మొబైల్ నంబర్ మరియు ID No. నమోదు చేయండి. ColorNote రంగులతో ఆర్డర్లు, ఫాలో-అప్‌లు సులభంగా నిర్వహించండి.'
          : 'Keep customer details, mobile numbers, ID numbers, and follow-up reminders neatly organized with vibrant ColorNote cards.',
      cta: language === 'te' ? '+ మొదటి కస్టమర్‌ను చేర్చండి' : '+ Add First Customer',
    },
    today_calls: {
      badge: language === 'te' ? 'కాల్ లిస్ట్ సిద్ధం!' : 'Queue Empty!',
      title:
        language === 'te'
          ? 'ఈరోజు కాల్ లిస్ట్ పూర్తయింది లేదా ఖాళీగా ఉంది'
          : 'All Caught Up with Calls Today!',
      desc:
        language === 'te'
          ? 'ఈరోజు ఫాలో-అప్ కాల్స్ అన్నీ పూర్తయ్యాయి లేదా కస్టమర్లు ఇంకా లేరు. కొత్త కస్టమర్లను చేర్చండి లేదా క్యాలెండర్‌లో రిమైండర్‌ను సెట్ చేయండి.'
          : 'You are all caught up! Add new customers or schedule follow-up reminders in the calendar to populate your call queue.',
      cta: language === 'te' ? '+ కొత్త కస్టమర్ చేరిక' : '+ Add New Customer',
    },
    calendar: {
      badge: language === 'te' ? 'షెడ్యూల్ ఉచితం' : 'No Schedule',
      title:
        language === 'te'
          ? 'ఈ తేదీకి ఫాలో-అప్‌లు ఏవీ లేవు'
          : 'No Follow-ups Scheduled For This Date',
      desc:
        language === 'te'
          ? 'ఈ రోజు కోసం కస్టమర్‌కు ఫాలో-అప్ లేదా కాల్ రిమైండర్‌ను సులభంగా షెడ్యూల్ చేయవచ్చు.'
          : 'Plan ahead by scheduling a follow-up reminder or phone call for this date.',
      cta: language === 'te' ? '+ ఈ తేదీకి కస్టమర్‌ను చేర్చండి' : '+ Schedule on this Date',
    },
    search: {
      badge: language === 'te' ? 'ఫలితాలు లేవు' : 'No Matches',
      title:
        language === 'te'
          ? 'ఈ పేరు లేదా ID No. తో కస్టమర్లు ఎవరూ లేరు'
          : 'No Customers Matched Your Search',
      desc:
        language === 'te'
          ? `"${searchQuery || ''}" తో ఏ కస్టమర్ కనిపించలేదు. కొత్తగా కస్టమర్‌ను ఇప్పుడే క్రియేట్ చేయండి.`
          : `No customer record matches "${searchQuery || ''}". You can easily add them right now.`,
      cta: language === 'te' ? '+ కొత్త కస్టమర్‌గా చేర్చండి' : '+ Add as New Customer',
    },
    archive: {
      badge: language === 'te' ? 'ఆర్కైవ్ ఖాళీ' : 'Archive Empty',
      title:
        language === 'te'
          ? 'ఆర్కైవ్ చేసిన కస్టమర్లు ఎవరూ లేరు'
          : 'No Archived Customers Yet',
      desc:
        language === 'te'
          ? 'ఫాలో-అప్ పూర్తయిన లేదా పాత కస్టమర్లను ప్రధాన జాబితా నుండి దాచడానికి ఆర్కైవ్ చేయవచ్చు.'
          : 'Archived customers will appear here so your active follow-up list remains crisp and focused.',
      cta: undefined,
    },
    secondary_list: {
      badge: language === 'te' ? 'ప్రత్యేక కస్టమర్ లిస్ట్' : 'Separate Customer List',
      title:
        language === 'te'
          ? 'ఈ ప్రత్యేక లిస్ట్‌లో ఇంకా కస్టమర్లు లేరు'
          : 'No Customers in Separate List Yet',
      desc:
        language === 'te'
          ? 'ప్రధాన కస్టమర్ లిస్ట్ మరియు ఈరోజు 1–30 కాల్ క్యూకు దూరంగా ఉంచాలనుకునే ప్రత్యేక కస్టమర్లను ఇక్కడ విడిగా సేవ్ చేయండి.'
          : 'Keep a second independent customer list here without mixing it into your main Customers list or daily 1–30 call queue.',
      cta: language === 'te' ? '+ ఈ లిస్ట్‌లో కస్టమర్‌ను చేర్చండి' : '+ Add Customer to List',
    },
  }[type];

  const effectiveActionLabel = actionLabel || config.cta;

  return (
    <div className="bg-linear-to-b from-amber-50/70 via-white to-amber-50/40 dark:from-slate-900 dark:via-slate-900/90 dark:to-slate-900 rounded-3xl p-6 sm:p-8 text-center border border-amber-200/80 dark:border-slate-800 shadow-sm space-y-4 max-w-md mx-auto my-3">
      {/* Friendly Illustration Frame */}
      <div className="relative mx-auto w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shadow-sm border border-amber-200/60 dark:border-amber-500/20 bg-amber-100/40 dark:bg-slate-800 flex items-center justify-center">
        <img
          src="/src/assets/images/followup_empty_illustration_1797281178079.jpg"
          alt="Customer follow-up and reminders illustration"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover select-none"
          loading="lazy"
        />
        <div className="absolute top-2 right-2 p-1.5 rounded-full bg-white/90 dark:bg-slate-950/90 shadow-xs text-amber-600 dark:text-amber-400">
          <Sparkles className="w-3.5 h-3.5" />
        </div>
      </div>

      {/* Encouraging Headline & Subtitle */}
      <div className="space-y-1.5">
        <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 bg-amber-100/80 dark:bg-amber-500/20 px-2.5 py-0.5 rounded-full">
          {config.badge}
        </span>
        <h3 className="font-extrabold text-slate-950 dark:text-white text-base sm:text-lg tracking-tight">
          {config.title}
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
          {config.desc}
        </p>
      </div>

      {/* Sticky thumb-friendly CTA Button */}
      {onAction && effectiveActionLabel && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onAction}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs sm:text-sm shadow-md active:scale-95 transition-all min-h-[46px]"
          >
            <UserPlus className="w-4 h-4 stroke-[2.5]" />
            <span>{effectiveActionLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
};
