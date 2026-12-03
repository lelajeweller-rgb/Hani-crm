import React, { useState, useEffect, useRef } from 'react';
import { X, FileText, Check, AlertCircle, RotateCcw } from 'lucide-react';
import { Customer, Language, ColorNoteColor } from '../types';
import { translations } from '../i18n/translations';
import { normalizeCustomerCategory } from '../utils/customerCategories';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (customer: Customer) => void;
  initialCustomer?: Customer | null;
  defaultReminderAt?: string | null;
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

const SWATCH_ORDER: ColorNoteColor[] = [
  'yellow',
  'orange',
  'green',
  'blue',
  'purple',
  'rose',
  'amber',
  'cyan',
];

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialCustomer,
  defaultReminderAt = null,
  nextAutoId,
  language,
}) => {
  const t = translations[language];
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (isOpen) {
      setValidationError(null);
      if (initialCustomer) {
        setFormData({
          ...initialCustomer,
          category: normalizeCustomerCategory(initialCustomer.category),
        });
      } else {
        setFormData({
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
      }
      window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 120);
    }
  }, [initialCustomer, nextAutoId, isOpen]);

  if (!isOpen) return null;

  const activeColor: ColorNoteColor = formData.color || 'yellow';
  const theme = NOTEPAD_THEMES[activeColor] || NOTEPAD_THEMES.yellow;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (formData.name || '').trim().slice(0, 120);
    const cleanMobile = (formData.mobile || '').trim().slice(0, 32);

    if (!cleanName) {
      setValidationError(
        language === 'te' ? 'దయచేసి కస్టమర్ పేరు నమోదు చేయండి.' : 'Please enter Customer Name.'
      );
      nameInputRef.current?.focus();
      return;
    }

    if (!cleanMobile) {
      setValidationError(
        language === 'te' ? 'దయచేసి మొబైల్ నంబర్ నమోదు చేయండి.' : 'Please enter Mobile Number.'
      );
      mobileInputRef.current?.focus();
      return;
    }

    const savedRecord: Customer = {
      id: formData.id || nextAutoId,
      name: cleanName,
      accountNumber: (formData.accountNumber || '').trim().slice(0, 64),
      mobile: cleanMobile,
      address: (formData.address || '').trim().slice(0, 300),
      notes: (formData.notes || '').trim().slice(0, 2000),
      color: activeColor,
      category: normalizeCustomerCategory(formData.category),
      isPinned: Boolean(formData.isPinned),
      isArchived: initialCustomer?.isArchived || false,
      archivedAt: initialCustomer?.archivedAt || null,
      reminderAt: initialCustomer ? initialCustomer.reminderAt || null : defaultReminderAt,
      reminderNote: initialCustomer?.reminderNote || '',
      lastCalledDate: initialCustomer?.lastCalledDate || null,
      calledDates: initialCustomer?.calledDates || [],
      callHistory: initialCustomer?.callHistory || [],
      createdAt: initialCustomer ? initialCustomer.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    onSave(savedRecord);
    onClose();
  };

  const handleResetFields = () => {
    setValidationError(null);
    setFormData((prev) => ({
      ...prev,
      name: '',
      accountNumber: '',
      mobile: '',
      address: '',
      notes: '',
    }));
    nameInputRef.current?.focus();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className={`rounded-[26px] max-w-md w-full my-auto max-h-[92vh] shadow-2xl border ${theme.border} overflow-hidden flex flex-col text-slate-900`}
      >
        {/* ColorNote Top Saturated Header Bar */}
        <div
          className={`${theme.headerBg} px-4 py-3 flex items-center justify-between gap-2 shrink-0`}
        >
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/10 text-slate-900 font-bold text-xs min-h-[34px]">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>{initialCustomer ? t.editCustomer : t.addNew}</span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-slate-900 hover:bg-black/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
              aria-label={t.cancel}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Ruled Notepad Sheet Body */}
        <div
          className={`${theme.bodyBg} bg-[repeating-linear-gradient(to_bottom,transparent_0px,transparent_35px,rgba(15,23,42,0.08)_35px,rgba(15,23,42,0.08)_36px)] overflow-y-auto flex-1 min-h-[320px] px-5 pt-1 pb-4`}
        >
          {/* Row 1: Title (Customer Name Left + A/C-Number Right) */}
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
              placeholder={
                language === 'te' ? 'కస్టమర్ పేరు *' : 'Customer Name *'
              }
              className="flex-1 min-w-0 bg-transparent text-slate-950 placeholder:text-slate-400/90 font-extrabold text-[19px] leading-[36px] focus:outline-hidden"
            />

            <div className="flex items-center shrink-0 text-[18px] font-black font-mono bg-white text-black px-2.5 py-0.5 rounded-lg border border-black/20 shadow-2xs leading-[28px]">
              <span>A/C-</span>
              <input
                type="text"
                maxLength={64}
                value={formData.accountNumber || ''}
                onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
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
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder={language === 'te' ? 'చిరునామా / ఊరు' : 'Address / Town'}
              className="w-full bg-transparent text-slate-900 placeholder:text-slate-400/90 text-[15px] leading-[36px] font-bold focus:outline-hidden"
            />
          </div>

          {/* Row 3: Mobile Number Line (M-no-...) */}
          <div className="min-h-[36px] flex items-center text-[15px] leading-[36px] text-slate-900 font-bold">
            <span className="shrink-0">M-no-</span>
            <input
              ref={mobileInputRef}
              type="tel"
              maxLength={32}
              value={formData.mobile || ''}
              onChange={(e) => {
                setValidationError(null);
                setFormData({ ...formData, mobile: e.target.value });
              }}
              placeholder="9848012345 *"
              className="flex-1 min-w-0 bg-transparent text-slate-950 placeholder:text-slate-400/90 font-mono font-bold text-[15px] leading-[36px] focus:outline-hidden"
            />
          </div>

          {/* Row 4+: Multi-line Note Area */}
          <textarea
            rows={5}
            maxLength={2000}
            value={formData.notes || ''}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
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

          {/* 8 Color Swatches */}
          <div className="flex items-center justify-between gap-1.5 px-1">
            {SWATCH_ORDER.map((swatchColor) => {
              const isSelected = activeColor === swatchColor;
              const swatchStyle = NOTEPAD_THEMES[swatchColor];
              return (
                <button
                  key={swatchColor}
                  type="button"
                  onClick={() => setFormData({ ...formData, color: swatchColor })}
                  aria-label={swatchColor}
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full ${swatchStyle.swatchBg} flex items-center justify-center transition-transform active:scale-90 ${
                    isSelected
                      ? 'ring-2 ring-slate-950 ring-offset-2 ring-offset-white/80 scale-105 shadow-xs'
                      : 'opacity-90 hover:opacity-100 hover:scale-105'
                  }`}
                >
                  {isSelected && <Check className="w-4 h-4 text-white stroke-[3]" />}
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

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-slate-800 hover:bg-black/10 font-bold transition-colors min-h-[38px]"
              >
                {t.cancel}
              </button>

              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs shadow-xs active:scale-95 transition-all min-h-[38px]"
              >
                {t.markDone}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
