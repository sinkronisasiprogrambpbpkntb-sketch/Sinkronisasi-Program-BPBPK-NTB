import React, { useRef } from 'react';
import { Bold, Italic, ListOrdered, Save } from 'lucide-react';
import { renderInlineFormattedText } from '../utils/inlineFormat';

interface InlineFormattedParagraphEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSave?: () => void;
  onCancel?: () => void;
  placeholder?: string;
  ariaLabel: string;
  rows?: number;
  label?: string;
  showActions?: boolean;
  showPreview?: boolean;
  footerNote?: string;
}

export const InlineFormattedParagraphEditor: React.FC<
  InlineFormattedParagraphEditorProps
> = ({
  value,
  onChange,
  onSave,
  onCancel,
  placeholder = 'Tulis paragraf... Gunakan **teks** untuk Bold dan *teks* untuk Italic.',
  ariaLabel,
  rows = 5,
  label,
  showActions = true,
  showPreview = true,
  footerNote,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const applyFormat = (marker: '**' | '*') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const current = value;
    const selected = current.slice(start, end);
    const fallbackText = marker === '**' ? 'teks tebal' : 'teks miring';
    const inner = selected || fallbackText;

    const beforeMarker = current.slice(Math.max(0, start - marker.length), start);
    const afterMarker = current.slice(end, end + marker.length);
    let nextValue: string;
    let nextSelStart: number;
    let nextSelEnd: number;

    if (selected && beforeMarker === marker && afterMarker === marker) {
      nextValue =
        current.slice(0, start - marker.length) +
        selected +
        current.slice(end + marker.length);
      nextSelStart = start - marker.length;
      nextSelEnd = nextSelStart + selected.length;
    } else if (
      selected &&
      selected.startsWith(marker) &&
      selected.endsWith(marker) &&
      selected.length > marker.length * 2
    ) {
      const unwrapped = selected.slice(marker.length, -marker.length);
      nextValue = current.slice(0, start) + unwrapped + current.slice(end);
      nextSelStart = start;
      nextSelEnd = start + unwrapped.length;
    } else {
      nextValue = `${current.slice(0, start)}${marker}${inner}${marker}${current.slice(end)}`;
      nextSelStart = start + marker.length;
      nextSelEnd = nextSelStart + inner.length;
    }

    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextSelStart, nextSelEnd);
    });
  };

  const applyNumbering = () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const current = value;

    const blockStart = current.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextBreak = current.indexOf('\n', end);
    const blockEnd = nextBreak === -1 ? current.length : nextBreak;

    const blockText = current.slice(blockStart, blockEnd);
    const lines = blockText.split('\n');
    const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
    const allNumbered =
      nonEmptyLines.length > 0 &&
      nonEmptyLines.every((l) => /^\s*\d+\.\s*/.test(l));

    let num = 1;
    const transformed = lines
      .map((line) => {
        if (allNumbered) {
          return line.replace(/^\s*\d+\.\s*/, '');
        }
        const stripped = line.replace(/^\s*\d+\.\s*/, '');
        if (!stripped.trim() && lines.length > 1) {
          return '';
        }
        return `${num++}. ${stripped}`;
      })
      .join('\n');

    const nextValue =
      current.slice(0, blockStart) + transformed + current.slice(blockEnd);
    const nextSelStart = blockStart;
    const nextSelEnd = blockStart + transformed.length;

    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextSelStart, nextSelEnd);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyFormat('**');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyFormat('*');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (start !== end) return;

      const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const currentLine = value.slice(lineStart, start);
      const match = /^(\s*)(\d+)\.\s+(.*)$/.exec(currentLine);
      if (match) {
        const [, indent, numStr, content] = match;
        if (!content.trim()) {
          // Pressing Enter on an empty numbered item exits numbering cleanly
          e.preventDefault();
          const nextValue = value.slice(0, lineStart) + value.slice(start);
          onChange(nextValue);
          window.requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(lineStart, lineStart);
          });
        } else {
          // Continue with next sequential number
          e.preventDefault();
          const nextPrefix = `\n${indent}${Number(numStr) + 1}. `;
          const nextValue =
            value.slice(0, start) + nextPrefix + value.slice(end);
          const nextCursor = start + nextPrefix.length;
          onChange(nextValue);
          window.requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(nextCursor, nextCursor);
          });
        }
      }
    }
  };

  return (
    <div className="space-y-2 print:hidden">
      {label && (
        <div className="text-[11px] font-bold text-[#061459]">{label}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-1.5 bg-[#F8FAFE] border border-[#C7D3E8] rounded-lg px-2 py-1">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('**');
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded cursor-pointer"
            title="Tebalkan teks terpilih (Ctrl+B)"
            aria-label={`Bold ${ariaLabel}`}
          >
            <Bold className="w-3 h-3" />
            <span>Bold</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('*');
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold italic text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded cursor-pointer"
            title="Miringkan teks terpilih (Ctrl+I)"
            aria-label={`Italic ${ariaLabel}`}
          >
            <Italic className="w-3 h-3" />
            <span>Italic</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyNumbering();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded cursor-pointer"
            title="Tambah / hapus penomoran otomatis (1. 2. 3.)"
            aria-label={`Penomoran ${ariaLabel}`}
          >
            <ListOrdered className="w-3 h-3" />
            <span>1.2.3</span>
          </button>
        </div>
        <span className="text-[10px] text-slate-400">Blok teks lalu klik</span>
      </div>

      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full px-2.5 py-2 text-xs text-slate-800 bg-white border border-[#C7D3E8] rounded-lg leading-relaxed resize-y focus:outline-none focus:ring-1 focus:ring-[#061459]"
      />

      {showPreview && value.trim() && (
        <div className="rounded-lg bg-[#F8FAFE] border border-[#C7D3E8]/80 px-2.5 py-2">
          <div className="text-[10px] font-semibold text-slate-500 mb-1">
            Pratinjau Format:
          </div>
          <div className="text-xs text-slate-700 leading-relaxed">
            {renderInlineFormattedText(value)}
          </div>
        </div>
      )}

      {showActions && (onSave || onCancel || footerNote) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[10px] text-slate-500">
            {footerNote ?? ''}
          </div>
          <div className="flex items-center justify-end gap-1.5 ml-auto">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-[#C7D3E8] rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
            )}
            {onSave && (
              <button
                type="button"
                onClick={onSave}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>Simpan</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface InlineFormattedCellEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  ariaLabel: string;
  rows?: number;
  className?: string;
  emptyFallback?: string;
}

export const InlineFormattedCellEditor: React.FC<
  InlineFormattedCellEditorProps
> = ({
  value,
  onChange,
  placeholder = 'Isi keterangan...',
  ariaLabel,
  rows = 2,
  className = '',
  emptyFallback = 'Belum ada keterangan tambahan.',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const applyFormat = (marker: '**' | '*') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const current = value;
    const selected = current.slice(start, end);
    const fallbackText = marker === '**' ? 'teks tebal' : 'teks miring';
    const inner = selected || fallbackText;

    const beforeMarker = current.slice(Math.max(0, start - marker.length), start);
    const afterMarker = current.slice(end, end + marker.length);
    let nextValue: string;
    let nextSelStart: number;
    let nextSelEnd: number;

    if (selected && beforeMarker === marker && afterMarker === marker) {
      nextValue =
        current.slice(0, start - marker.length) +
        selected +
        current.slice(end + marker.length);
      nextSelStart = start - marker.length;
      nextSelEnd = nextSelStart + selected.length;
    } else if (
      selected &&
      selected.startsWith(marker) &&
      selected.endsWith(marker) &&
      selected.length > marker.length * 2
    ) {
      const unwrapped = selected.slice(marker.length, -marker.length);
      nextValue = current.slice(0, start) + unwrapped + current.slice(end);
      nextSelStart = start;
      nextSelEnd = start + unwrapped.length;
    } else {
      nextValue = `${current.slice(0, start)}${marker}${inner}${marker}${current.slice(end)}`;
      nextSelStart = start + marker.length;
      nextSelEnd = nextSelStart + inner.length;
    }

    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextSelStart, nextSelEnd);
    });
  };

  const applyNumbering = () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const current = value;

    const blockStart = current.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextBreak = current.indexOf('\n', end);
    const blockEnd = nextBreak === -1 ? current.length : nextBreak;

    const blockText = current.slice(blockStart, blockEnd);
    const lines = blockText.split('\n');
    const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
    const allNumbered =
      nonEmptyLines.length > 0 &&
      nonEmptyLines.every((l) => /^\s*\d+\.\s*/.test(l));

    let num = 1;
    const transformed = lines
      .map((line) => {
        if (allNumbered) {
          return line.replace(/^\s*\d+\.\s*/, '');
        }
        const stripped = line.replace(/^\s*\d+\.\s*/, '');
        if (!stripped.trim() && lines.length > 1) {
          return '';
        }
        return `${num++}. ${stripped}`;
      })
      .join('\n');

    const nextValue =
      current.slice(0, blockStart) + transformed + current.slice(blockEnd);
    const nextSelStart = blockStart;
    const nextSelEnd = blockStart + transformed.length;

    onChange(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextSelStart, nextSelEnd);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyFormat('**');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyFormat('*');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (start !== end) return;

      const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const currentLine = value.slice(lineStart, start);
      const match = /^(\s*)(\d+)\.\s+(.*)$/.exec(currentLine);
      if (match) {
        const [, indent, numStr, content] = match;
        if (!content.trim()) {
          e.preventDefault();
          const nextValue = value.slice(0, lineStart) + value.slice(start);
          onChange(nextValue);
          window.requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(lineStart, lineStart);
          });
        } else {
          e.preventDefault();
          const nextPrefix = `\n${indent}${Number(numStr) + 1}. `;
          const nextValue =
            value.slice(0, start) + nextPrefix + value.slice(end);
          const nextCursor = start + nextPrefix.length;
          onChange(nextValue);
          window.requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(nextCursor, nextCursor);
          });
        }
      }
    }
  };

  const hasFormatting = /(\*\*[^*]+\*\*|\*[^*]+\*|^\s*\d+\.\s+)/m.test(value);

  return (
    <div className={`min-w-0 ${className}`}>
      <div className="space-y-1 print:hidden">
        <div className="inline-flex items-center gap-0.5 bg-[#F8FAFE] border border-[#C7D3E8] rounded px-1 py-0.5">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('**');
            }}
            className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-bold text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded cursor-pointer"
            title="Bold (Ctrl+B)"
            aria-label={`Bold ${ariaLabel}`}
          >
            <Bold className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyFormat('*');
            }}
            className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-semibold italic text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded cursor-pointer"
            title="Italic (Ctrl+I)"
            aria-label={`Italic ${ariaLabel}`}
          >
            <Italic className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applyNumbering();
            }}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded cursor-pointer"
            title="Penomoran (1. 2. 3.)"
            aria-label={`Penomoran ${ariaLabel}`}
          >
            <ListOrdered className="w-2.5 h-2.5" />
            <span>1.2.3</span>
          </button>
        </div>
        <textarea
          ref={textareaRef}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="w-full px-2 py-1 text-xs bg-white border border-[#C7D3E8] rounded-md text-slate-800 placeholder:text-slate-400 resize-y leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#061459]"
        />
        {hasFormatting && (
          <div className="px-2 py-1 rounded bg-[#F8FAFE] border border-[#C7D3E8]/70 text-[11px] text-slate-700 leading-relaxed">
            {renderInlineFormattedText(value)}
          </div>
        )}
      </div>
      <div className="hidden print:block text-[11px] text-slate-700 leading-relaxed">
        {value.trim() ? renderInlineFormattedText(value) : emptyFallback}
      </div>
    </div>
  );
};
