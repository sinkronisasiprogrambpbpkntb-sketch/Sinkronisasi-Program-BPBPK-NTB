import React, { useEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, Pilcrow } from 'lucide-react';
import { SignatoryTextAlign } from '../utils/exportRcInfographicPdf';

export const MENGESAHKAN_JABATAN_OPTIONS = [
  'Kepala Balai PBPK NTB',
  'Kasi Pelaksanaan Wilayah I',
  'Kasi Pelaksanaan Wilayah II',
  'PPK Perencanaan BPBPK NTB',
] as const;

const CUSTOM_OPTION_VALUE = '__CUSTOM__';

export function getSignatoryAlignClass(align?: SignatoryTextAlign): string {
  if (align === 'left') return 'text-left';
  if (align === 'right') return 'text-right';
  return 'text-center';
}

interface SignatoryAlignToolbarProps {
  align: SignatoryTextAlign;
  onAlignChange: (align: SignatoryTextAlign) => void;
  variant?: 'pu' | 'slate';
}

export const SignatoryAlignToolbar: React.FC<SignatoryAlignToolbarProps> = ({
  align,
  onAlignChange,
  variant = 'pu',
}) => {
  const activeClasses =
    variant === 'pu'
      ? 'bg-[#061459] text-white border-[#061459]'
      : 'bg-blue-700 text-white border-blue-700';
  const idleClasses =
    variant === 'pu'
      ? 'bg-white text-slate-600 border-[#C7D3E8] hover:bg-[#EEF2FA]'
      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100';

  const options: { value: SignatoryTextAlign; label: string; icon: React.ReactNode }[] = [
    { value: 'left', label: 'Rata Kiri', icon: <AlignLeft className="w-3.5 h-3.5" /> },
    { value: 'center', label: 'Rata Tengah', icon: <AlignCenter className="w-3.5 h-3.5" /> },
    { value: 'right', label: 'Rata Kanan', icon: <AlignRight className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Perataan paragraf jabatan">
      <span className="text-[10px] text-slate-500 mr-0.5">Paragraf:</span>
      {options.map((opt) => {
        const isActive = align === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onAlignChange(opt.value)}
            title={opt.label}
            aria-label={opt.label}
            aria-pressed={isActive}
            className={`inline-flex items-center justify-center w-6 h-6 rounded border transition-colors cursor-pointer ${
              isActive ? activeClasses : idleClasses
            }`}
          >
            {opt.icon}
          </button>
        );
      })}
    </div>
  );
};

interface JabatanTextareaFieldProps {
  value: string;
  onChange: (value: string) => void;
  align?: SignatoryTextAlign;
  onAlignChange?: (align: SignatoryTextAlign) => void;
  variant?: 'pu' | 'slate';
  placeholder?: string;
  ariaLabel?: string;
}

export const JabatanTextareaField: React.FC<JabatanTextareaFieldProps> = ({
  value,
  onChange,
  align = 'center',
  onAlignChange,
  variant = 'pu',
  placeholder = 'Ketik jabatan... (Enter untuk baris baru)',
  ariaLabel = 'Jabatan',
}) => {
  const textareaClasses =
    variant === 'pu'
      ? 'w-full px-3 py-2 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#061459]/20 focus:border-[#061459] resize-y leading-relaxed'
      : 'w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y leading-relaxed';

  return (
    <div className="space-y-1.5">
      {onAlignChange && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <SignatoryAlignToolbar
            align={align}
            onAlignChange={onAlignChange}
            variant={variant}
          />
        </div>
      )}
      <textarea
        rows={3}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${textareaClasses} ${getSignatoryAlignClass(align)}`}
      />
      <p className="text-[10px] text-slate-400">
        Tekan Enter untuk baris baru / paragraf.
      </p>
    </div>
  );
};

interface JabatanSelectFieldProps {
  value: string;
  onChange: (value: string) => void;
  align?: SignatoryTextAlign;
  onAlignChange?: (align: SignatoryTextAlign) => void;
  variant?: 'pu' | 'slate';
  placeholder?: string;
  ariaLabel?: string;
}

export const JabatanSelectField: React.FC<JabatanSelectFieldProps> = ({
  value,
  onChange,
  align = 'center',
  onAlignChange,
  variant = 'pu',
  placeholder = 'Ketik jabatan lainnya secara manual (Enter untuk baris baru)',
  ariaLabel = 'Jabatan Pengesah',
}) => {
  const isPreset = (MENGESAHKAN_JABATAN_OPTIONS as readonly string[]).includes(value);
  const [isManualSelected, setIsManualSelected] = useState(
    () => value.trim() !== '' && !isPreset
  );

  const internalClearRef = useRef(false);
  const prevValueRef = useRef(value);
  const manualInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (prevValueRef.current !== '' && value === '' && !internalClearRef.current) {
      setIsManualSelected(false);
    }
    internalClearRef.current = false;
    prevValueRef.current = value;
  }, [value]);

  const showManualInput = isManualSelected || (value !== '' && !isPreset);
  const selectValue = isPreset
    ? value
    : showManualInput
      ? CUSTOM_OPTION_VALUE
      : '';

  const selectClasses =
    variant === 'pu'
      ? 'w-full h-9 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#061459]/20 focus:border-[#061459]'
      : 'w-full h-9 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600';

  const textareaClasses =
    variant === 'pu'
      ? 'w-full px-3 py-2 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#061459]/20 focus:border-[#061459] resize-y leading-relaxed'
      : 'w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y leading-relaxed';

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value;
    if (next === CUSTOM_OPTION_VALUE) {
      setIsManualSelected(true);
      if (isPreset || value === '') {
        internalClearRef.current = true;
        onChange('');
      }
      requestAnimationFrame(() => {
        manualInputRef.current?.focus();
      });
      return;
    }

    setIsManualSelected(false);
    internalClearRef.current = next === '';
    onChange(next);
  };

  const handleSwitchToParagraphEdit = () => {
    setIsManualSelected(true);
    requestAnimationFrame(() => {
      manualInputRef.current?.focus();
    });
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <select
          aria-label={ariaLabel}
          value={selectValue}
          onChange={handleSelectChange}
          className={`${selectClasses} appearance-none pl-3 pr-8 cursor-pointer font-medium`}
        >
          <option value="">-- Pilih Jabatan --</option>
          {MENGESAHKAN_JABATAN_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          <option value={CUSTOM_OPTION_VALUE}>
            Lainnya (Ketik Manual)...
          </option>
        </select>
        <ChevronDown
          className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
      </div>

      {onAlignChange && (value.trim() !== '' || showManualInput) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <SignatoryAlignToolbar
            align={align}
            onAlignChange={onAlignChange}
            variant={variant}
          />
          {!showManualInput && isPreset && (
            <button
              type="button"
              onClick={handleSwitchToParagraphEdit}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-[#061459] bg-white border border-[#C7D3E8] rounded hover:bg-[#EEF2FA] cursor-pointer"
              title="Ubah teks menjadi beberapa baris / paragraf"
            >
              <Pilcrow className="w-3 h-3" />
              <span>Atur Baris</span>
            </button>
          )}
        </div>
      )}

      {showManualInput && (
        <div className="space-y-1">
          <textarea
            ref={manualInputRef}
            rows={3}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`${textareaClasses} ${getSignatoryAlignClass(align)}`}
          />
          <p className="text-[10px] text-slate-400">
            Tekan Enter untuk baris baru / paragraf.
          </p>
        </div>
      )}
    </div>
  );
};
