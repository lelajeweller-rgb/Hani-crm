import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ArrowLeft, X, Check, AlertCircle, RotateCcw } from 'lucide-react';
import { Customer, Language, ColorNoteColor } from '../types';
import { translations } from '../i18n/translations';
import { normalizeCustomerCategory } from '../utils/customerCategories';
import { registerModalBackHandler } from '../utils/modalBackHistory';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (customer: Customer) => void;
  onDeleteDraft?: (customerId: string) => void;
  initialCustomer?: Customer | null;
  defaultReminderAt?: string | null;
  defaultIsSecondaryList?: boolean;
  nextAutoId: string;
  language: Language;
}

const NOTEPAD_THEMES: Record<
  ColorNoteColor,
  {
    headerBg: string;
    bodyBg: string;
    footerBg: string;
    swatchBg: string;
    border: string;
  }
> = {
  white: {
    headerBg: 'bg-[#E5E7EB]',
    bodyBg: 'bg-[#FAFAFA]',
    footerBg: 'bg-[#F1F5F9]',
    swatchBg: 'bg-[#FFFFFF] border border-slate-400',
    border: 'border-[#D1D5DB]',
  },
  yellow: {
    headerBg: 'bg-[#FAD928]',
    bodyBg: 'bg-[#FEF6B5]',
    footerBg: 'bg-[#F8EE9C]',
    swatchBg: 'bg-[#E3A008]',
    border: 'border-[#E6C832]',
  },
  orange: {
    headerBg: 'bg-[#FB923C]',
    bodyBg: 'bg-[#FFEDD5]',
    footerBg: 'bg-[#FED7AA]',
    swatchBg: 'bg-[#F97316]',
    border: 'border-[#FDBA74]',
  },
  green: {
    headerBg: 'bg-[#4ADE80]',
    bodyBg: 'bg-[#DCFCE7]',
    footerBg: 'bg-[#BBF7D0]',
    swatchBg: 'bg-[#22C55E]',
    border: 'border-[#86EFAC]',
  },
  blue: {
    headerBg: 'bg-[#38BDF8]',
    bodyBg: 'bg-[#E0F2FE]',
    footerBg: 'bg-[#BAE6FD]',
    swatchBg: 'bg-[#0EA5E9]',
    border: 'border-[#7DD3FC]',
  },
  purple: {
    headerBg: 'bg-[#A78BFA]',
    bodyBg: 'bg-[#EDE9FE]',
    footerBg: 'bg-[#DDD6FE]',
    swatchBg: 'bg-[#8B5CF6]',
    border: 'border-[#C4B5FD]',
  },
  rose: {
    headerBg: 'bg-[#F472B6]',
    bodyBg: 'bg-[#FCE7F3]',
    footerBg: 'bg-[#FBCFE8]',
    swatchBg: 'bg-[#EC4899]',
    border: 'border-[#F9A8D4]',
  },
  cyan: {
    headerBg: 'bg-[#22D3EE]',
    bodyBg: 'bg-[#CFFAFE]',
    footerBg: 'bg-[#A5F3FC]',
    swatchBg: 'bg-[#06B6D4]',
    border: 'border-[#67E8F9]',
  },
  amber: {
    headerBg: 'bg-[#D9A066]',
    bodyBg: 'bg-[#FAF0E4]',
    footerBg: 'bg-[#F2DFCA]',
    swatchBg: 'bg-[#A87A5B]',
    border: 'border-[#DFBE9F]',
  },
};

const SWATCH_ORDER: ColorNoteColor[] = ['white', 'rose', 'yellow', 'green'];

function getRecordSignature(data: Partial<Customer>): string {
  return JSON.stringify({
    name: (data.name || '').trim(),
    accountNumber: (data.accountNumber || '').trim(),
    mobile: (data.mobile || '').trim(),
    address: (data.address || '').trim(),
    notes: (data.notes || '').trim(),
    color: data.color || 'yellow',
    category: normalizeCustomerCategory(data.category),
    isPinned: Boolean(data.isPinned),
  });
}

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDeleteDraft,
  initialCustomer,
  defaultReminderAt = null,
  defaultIsSecondaryList = false,
  nextAutoId,
  language,
}) => {
  const t = translations[language];
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [formData, setFormData] = useState<Partial<Customer>>({
    id: nextAutoId,
    name: '',
    accountNumber: '',
    mobile: '',
    address: '',
    notes: '',
    color: 'yellow',
    category: 'regular',
    isPinned: false,
  });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saved'>('idle');

  const formDataRef = useRef<Partial<Customer>>(formData);
  formDataRef.current = formData;

  const wasOpenRef = useRef(false);
  const sessionIdRef = useRef<string>(nextAutoId);
  const sessionCreatedAtRef = useRef<string>(new Date().toISOString());
  const sessionInitialRef = useRef<Customer | null>(null);
  const sessionDefaultReminderRef = useRef<string | null>(defaultReminderAt);
  const sessionDefaultSecondaryRef = useRef<boolean>(defaultIsSecondaryList);
  const lastSavedSigRef = useRef<string>('');
  const hasSavedInSessionRef = useRef<boolean>(false);
  const isClosingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);

  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const flushAutoSave = useCallback(
    (data: Partial<Customer>): boolean => {
      const cleanName = (data.name || '').trim().slice(0, 120);
      const cleanAccount = (data.accountNumber || '').trim().slice(0, 64);
      const cleanMobile = (data.mobile || '').trim().slice(0, 32);
      const cleanAddress = (data.address || '').trim().slice(0, 300);
      const cleanNotes = (data.notes || '').trim().slice(0, 2000);

      const hasAnyText = Boolean(
        cleanName || cleanAccount || cleanMobile || cleanAddress || cleanNotes
      );

      // Don't create a blank customer if nothing has been fed yet
      if (!hasAnyText && !sessionInitialRef.current && !hasSavedInSessionRef.current) {
        return false;
      }

      const sig = getRecordSignature(data);
      if (sig === lastSavedSigRef.current) {
        return hasAnyText;
      }

      const initCust = sessionInitialRef.current;
      const fallbackName = cleanAccount
        ? `ID-${cleanAccount}`
        : cleanMobile ||
          cleanAddress ||
          (language === 'te' ? 'కొత్త కస్టమర్' : 'New Customer');
      const resolvedName = cleanName || initCust?.name || fallbackName;
      const activeColor: ColorNoteColor = data.color || 'yellow';

      const savedRecord: Customer = {
        id: sessionIdRef.current,
        name: resolvedName,
        accountNumber: cleanAccount,
        mobile: cleanMobile,
        address: cleanAddress,
        notes: cleanNotes,
        color: activeColor,
        category: normalizeCustomerCategory(data.category),
        isPinned: Boolean(data.isPinned),
        isArchived: initCust?.isArchived || false,
        isSecondaryList: initCust
          ? Boolean(initCust.isSecondaryList)
          : sessionDefaultSecondaryRef.current,
        archivedAt: initCust?.archivedAt || null,
        reminderAt: initCust ? initCust.reminderAt || null : sessionDefaultReminderRef.current,
        reminderNote: initCust?.reminderNote || '',
        lastCalledDate: initCust?.lastCalledDate || null,
        calledDates: initCust?.calledDates || [],
        callHistory: initCust?.callHistory || [],
        createdAt: sessionCreatedAtRef.current,
        updatedAt: new Date().toISOString(),
      };

      onSaveRef.current(savedRecord);
      lastSavedSigRef.current = sig;
      hasSavedInSessionRef.current = true;
      setAutoSaveState('saved');
      return true;
    },
    [language]
  );

  // Initialize only when modal transitions open (never reset when nextAutoId increments after auto-save)
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      isClosingRef.current = false;
      setValidationError(null);
      setAutoSaveState('idle');

      const initCust = initialCustomer || null;
      sessionInitialRef.current = initCust;
      sessionDefaultReminderRef.current = defaultReminderAt;
      sessionDefaultSecondaryRef.current = defaultIsSecondaryList;

      if (initCust) {
        sessionIdRef.current = initCust.id;
        sessionCreatedAtRef.current = initCust.createdAt;
        const nextState: Partial<Customer> = {
          ...initCust,
          category: normalizeCustomerCategory(initCust.category),
        };
        setFormData(nextState);
        formDataRef.current = nextState;
        lastSavedSigRef.current = getRecordSignature(nextState);
        hasSavedInSessionRef.current = true;
      } else {
        sessionIdRef.current = nextAutoId;
        sessionCreatedAtRef.current = new Date().toISOString();
        const blankState: Partial<Customer> = {
          id: nextAutoId,
          name: '',
          accountNumber: '',
          mobile: '',
          address: '',
          notes: '',
          color: 'yellow',
          category: 'regular',
          isPinned: false,
        };
        setFormData(blankState);
        formDataRef.current = blankState;
        lastSavedSigRef.current = getRecordSignature(blankState);
        hasSavedInSessionRef.current = false;
      }

      window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 120);
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (!isClosingRef.current) {
        flushAutoSave(formDataRef.current);
      }
    }
  }, [isOpen, initialCustomer, defaultReminderAt, defaultIsSecondaryList, nextAutoId, flushAutoSave]);

  const handleBackSave = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    flushAutoSave(formDataRef.current);
    onCloseRef.current();
  }, [flushAutoSave]);

  // Live debounced automatic save while feeding customer details
  useEffect(() => {
    if (!isOpen || isClosingRef.current) return;

    const sig = getRecordSignature(formData);
    if (sig === lastSavedSigRef.current) return;

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      flushAutoSave(formDataRef.current);
    }, 300);

    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [formData, isOpen, flushAutoSave]);

  // Intercept browser / Android Back button & Escape key & app switch to auto-save
  useEffect(() => {
    if (!isOpen) return;

    const unregisterBack = registerModalBackHandler(() => {
      handleBackSave();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleBackSave();
      }
    };

    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        flushAutoSave(formDataRef.current);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handleVisibilityOrHide);

    return () => {
      unregisterBack();
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handleVisibilityOrHide);
    };
  }, [isOpen, handleBackSave, flushAutoSave]);

  if (!isOpen) return null;

  const activeColor: ColorNoteColor = formData.color || 'yellow';
  const theme = NOTEPAD_THEMES[activeColor] || NOTEPAD_THEMES.yellow;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (formData.name || '').trim();
    const cleanAccount = (formData.accountNumber || '').trim();
    const cleanMobile = (formData.mobile || '').trim();
    const cleanAddress = (formData.address || '').trim();
    const cleanNotes = (formData.notes || '').trim();

    if (!cleanName && !cleanAccount && !cleanMobile && !cleanAddress && !cleanNotes) {
      setValidationError(
        language === 'te'
          ? 'దయచేసి కస్టమర్ పేరు లేదా వివరాలు నమోదు చేయండి.'
          : 'Please enter Customer Name or details.'
      );
      nameInputRef.current?.focus();
      return;
    }

    handleBackSave();
  };

  const handleResetFields = () => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setValidationError(null);
    setAutoSaveState('idle');

    // If a brand-new draft was auto-saved during this session, delete it on Clear
    if (!sessionInitialRef.current && hasSavedInSessionRef.current) {
      onDeleteDraft?.(sessionIdRef.current);
      hasSavedInSessionRef.current = false;
    }

    const cleared: Partial<Customer> = {
      ...formDataRef.current,
      name: '',
      accountNumber: '',
      mobile: '',
      address: '',
      notes: '',
    };
    setFormData(cleared);
    formDataRef.current = cleared;
    lastSavedSigRef.current = getRecordSignature(cleared);
    nameInputRef.current?.focus();
  };

  return (
    <div
      onClick={handleBackSave}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className={`rounded-[26px] max-w-md w-full my-auto max-h-[92vh] shadow-2xl border ${theme.border} overflow-hidden flex flex-col text-slate-900`}
      >
        {/* ColorNote Top Saturated Header Bar (Back Arrow Auto-Saves) */}
        <div
          className={`${theme.headerBg} px-3 py-2.5 flex items-center justify-between gap-2 shrink-0`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleBackSave}
              className="p-2 rounded-full text-slate-950 hover:bg-black/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center shrink-0"
              aria-label={t.back}
              title={t.back}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.4]" />
            </button>

            <span className="font-extrabold text-base sm:text-lg text-slate-950 truncate">
              {initialCustomer ? t.editCustomer : t.addNew}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/10 text-slate-950 font-bold text-[11px]">
              {autoSaveState === 'saved' && <Check className="w-3 h-3 stroke-[3]" />}
              <span>
                {autoSaveState === 'saved'
                  ? language === 'te'
                    ? 'ఆటో సేవ్ అయింది'
                    : 'Auto-saved'
                  : language === 'te'
                  ? 'ఆటో సేవ్'
                  : 'Auto-save'}
              </span>
            </span>

            <button
              type="button"
              onClick={handleBackSave}
              className="p-2 rounded-full text-slate-900 hover:bg-black/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
              aria-label={t.back}
              title={t.back}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Ruled Notepad Sheet Body */}
        <div
          className={`${theme.bodyBg} bg-[repeating-linear-gradient(to_bottom,transparent_0px,transparent_35px,rgba(15,23,42,0.08)_35px,rgba(15,23,42,0.08)_36px)] overflow-y-auto flex-1 min-h-[320px] px-5 pt-1 pb-4`}
        >
          {/* Row 1: Title (Customer Name Left + ID-Number Right) */}
          <div className="flex items-center justify-between gap-2 min-h-[36px]">
            <input
              ref={nameInputRef}
              type="text"
              maxLength={120}
              value={formData.name || ''}
              onChange={(e) => {
                setValidationError(null);
                setFormData({ ...formData, name: e.target.value });
              }}
              onBlur={() => flushAutoSave(formDataRef.current)}
              placeholder={
                language === 'te' ? 'కస్టమర్ పేరు *' : 'Customer Name *'
              }
              className="flex-1 min-w-0 bg-transparent text-slate-950 placeholder:text-slate-400/90 font-extrabold text-[19px] leading-[36px] focus:outline-hidden"
            />

            <div className="flex items-center shrink-0 text-[18px] font-black font-mono bg-white text-black px-2.5 py-0.5 rounded-lg border border-black/20 shadow-2xs leading-[28px]">
              <span>ID-</span>
              <input
                type="text"
                maxLength={64}
                value={formData.accountNumber || ''}
                onChange={(e) => {
                  setValidationError(null);
                  setFormData({ ...formData, accountNumber: e.target.value });
                }}
                onBlur={() => flushAutoSave(formDataRef.current)}
                placeholder="1"
                className="w-16 bg-transparent text-black placeholder:text-slate-400 font-black font-mono text-[18px] leading-[28px] focus:outline-hidden text-left"
              />
            </div>
          </div>

          {/* Row 2: Address Line */}
          <div className="min-h-[36px] flex items-center">
            <input
              type="text"
              maxLength={300}
              value={formData.address || ''}
              onChange={(e) => {
                setValidationError(null);
                setFormData({ ...formData, address: e.target.value });
              }}
              onBlur={() => flushAutoSave(formDataRef.current)}
              placeholder={language === 'te' ? 'చిరునామా / ఊరు' : 'Address / Town'}
              className="w-full bg-transparent text-slate-900 placeholder:text-slate-400/90 text-[15px] leading-[36px] font-bold focus:outline-hidden"
            />
          </div>

          {/* Row 3: Mobile Number Line (Optional, M-no-...) */}
          <div className="min-h-[36px] flex items-center text-[15px] leading-[36px] text-slate-900 font-bold">
            <span className="shrink-0">M-no-</span>
            <input
              type="tel"
              maxLength={32}
              value={formData.mobile || ''}
              onChange={(e) => {
                setValidationError(null);
                setFormData({ ...formData, mobile: e.target.value });
              }}
              onBlur={() => flushAutoSave(formDataRef.current)}
              placeholder={
                language === 'te' ? '9848012345 (ఐచ్ఛికం)' : '9848012345 (Optional)'
              }
              className="flex-1 min-w-0 bg-transparent text-slate-950 placeholder:text-slate-400/90 font-mono font-bold text-[15px] leading-[36px] focus:outline-hidden"
            />
          </div>

          {/* Row 4+: Multi-line Note Area */}
          <textarea
            rows={5}
            maxLength={2000}
            value={formData.notes || ''}
            onChange={(e) => {
              setValidationError(null);
              setFormData({ ...formData, notes: e.target.value });
            }}
            onBlur={() => flushAutoSave(formDataRef.current)}
            placeholder={
              language === 'te'
                ? 'ఇక్కడ గమనికలు రాయండి...'
                : 'Type your note here...'
            }
            className="w-full bg-transparent text-slate-900 placeholder:text-slate-400/90 text-[15px] leading-[36px] font-bold resize-none focus:outline-hidden min-h-[180px]"
          />
        </div>

        {/* Bottom ColorNote Swatches & Save Footer */}
        <div
          className={`${theme.footerBg} px-4 pt-3 pb-3.5 border-t border-black/10 space-y-3 shrink-0`}
        >
          {validationError && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/15 border border-rose-600/30 text-rose-900 text-xs font-bold">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* 4 Color Swatches: White, Pink, Yellow, Green */}
          <div className="flex items-center justify-center gap-6 px-1">
            {SWATCH_ORDER.map((swatchColor) => {
              const isSelected = activeColor === swatchColor;
              const swatchStyle = NOTEPAD_THEMES[swatchColor];
              const isWhite = swatchColor === 'white';
              return (
                <button
                  key={swatchColor}
                  type="button"
                  onClick={() => setFormData({ ...formData, color: swatchColor })}
                  aria-label={swatchColor === 'rose' ? 'pink' : swatchColor}
                  className={`w-9 h-9 rounded-full ${swatchStyle.swatchBg} flex items-center justify-center transition-transform active:scale-90 ${
                    isSelected
                      ? 'ring-2 ring-slate-950 ring-offset-2 ring-offset-white/80 scale-105 shadow-xs'
                      : 'opacity-95 hover:opacity-100 hover:scale-105'
                  }`}
                >
                  {isSelected && (
                    <Check
                      className={`w-4.5 h-4.5 stroke-[3] ${
                        isWhite ? 'text-slate-950' : 'text-white'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Bottom Action Row */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={handleResetFields}
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-slate-800 hover:bg-black/10 font-semibold transition-colors min-h-[38px]"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{language === 'te' ? 'క్లియర్' : 'Clear'}</span>
            </button>

            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs shadow-xs active:scale-95 transition-all min-h-[38px]"
            >
              {t.markDone}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
