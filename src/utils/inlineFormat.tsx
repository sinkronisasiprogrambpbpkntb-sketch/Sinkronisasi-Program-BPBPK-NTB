import React from 'react';
import { ProposalTemplateDetails } from '../types/ciptaKarya';

export interface InlineFormatSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

const INLINE_TOKEN_RE = /(\*\*\*[\s\S]+?\*\*\*|\*\*[\s\S]+?\*\*|\*[^*\n]+?\*)/g;

/**
 * Parses safe inline emphasis markers (***bold italic***, **bold**, *italic*)
 * into plain structured segments without any raw HTML injection.
 */
export function parseInlineFormat(input: string): InlineFormatSegment[] {
  if (!input) return [];
  const segments: InlineFormatSegment[] = [];
  let lastIndex = 0;

  for (const match of input.matchAll(INLINE_TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      segments.push({ text: input.slice(lastIndex, start) });
    }
    const token = match[0];
    if (token.startsWith('***') && token.endsWith('***') && token.length > 6) {
      segments.push({
        text: token.slice(3, -3),
        bold: true,
        italic: true,
      });
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      segments.push({
        text: token.slice(2, -2),
        bold: true,
      });
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      segments.push({
        text: token.slice(1, -1),
        italic: true,
      });
    } else {
      segments.push({ text: token });
    }
    lastIndex = start + token.length;
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex) });
  }
  return segments;
}

export function stripInlineFormat(input: string): string {
  return parseInlineFormat(input)
    .map((s) => s.text)
    .join('');
}

export function resolveLingkupParagraphText(
  details: Pick<ProposalTemplateDetails, 'lingkupPekerjaan' | 'lingkupPekerjaanParagraf'>
): string {
  if (
    typeof details.lingkupPekerjaanParagraf === 'string' &&
    details.lingkupPekerjaanParagraf.trim().length > 0
  ) {
    return details.lingkupPekerjaanParagraf;
  }
  return (details.lingkupPekerjaan ?? []).join('\n');
}

export function resolveGambaranUmumText(
  details: Pick<
    ProposalTemplateDetails,
    'gambaranUmumParagraf' | 'latarBelakang' | 'dasarPenugasan'
  >
): string {
  if (
    typeof details.gambaranUmumParagraf === 'string' &&
    details.gambaranUmumParagraf.trim().length > 0
  ) {
    return details.gambaranUmumParagraf;
  }
  const parts: string[] = [];
  if (details.latarBelakang?.trim()) {
    parts.push(`**Latar belakang:** ${details.latarBelakang.trim()}`);
  }
  if (details.dasarPenugasan?.trim()) {
    parts.push(`**Dasar penugasan:** ${details.dasarPenugasan.trim()}`);
  }
  return parts.join('\n');
}

export function resolveUrgensiStrategisText(
  details: Pick<ProposalTemplateDetails, 'urgensiStrategisParagraf' | 'manfaatKegiatan'>,
  prioritasNasional?: string
): string {
  if (
    typeof details.urgensiStrategisParagraf === 'string' &&
    details.urgensiStrategisParagraf.trim().length > 0
  ) {
    return details.urgensiStrategisParagraf;
  }
  const parts: string[] = [];
  if (prioritasNasional?.trim()) {
    parts.push(`**Dukungan PN / PKPN / Prioritas:** ${prioritasNasional.trim()}`);
  }
  if (details.manfaatKegiatan?.trim()) {
    parts.push(`**Manfaat kegiatan:** ${details.manfaatKegiatan.trim()}`);
  }
  return parts.join('\n');
}

export function resolveKebutuhanAnggaranText(
  details: Pick<ProposalTemplateDetails, 'kebutuhanAnggaranParagraf' | 'keteranganAnggaran'>,
  formattedTotalMiliar: string,
  fallbackMeta: string
): string {
  if (
    typeof details.kebutuhanAnggaranParagraf === 'string' &&
    details.kebutuhanAnggaranParagraf.trim().length > 0
  ) {
    return details.kebutuhanAnggaranParagraf;
  }
  const ket = details.keteranganAnggaran?.trim() || fallbackMeta;
  return `Estimasi total kebutuhan anggaran sebesar **Rp ${formattedTotalMiliar} Miliar** (${ket})`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Converts formatted paragraph text into HTML-escaped safe markup using only
 * <strong>, <em>, <div>, <span>, and <br /> tags, with aligned hanging indents for numbered lines.
 */
export function inlineFormatToSafeHtml(input: string): string {
  const normalized = (input ?? '').replace(/\r\n/g, '\n');
  return normalized
    .split('\n')
    .map((line) => {
      const renderSegs = (text: string) =>
        parseInlineFormat(text)
          .map((seg) => {
            const safe = escapeHtml(seg.text);
            if (seg.bold && seg.italic) return `<strong><em>${safe}</em></strong>`;
            if (seg.bold) return `<strong>${safe}</strong>`;
            if (seg.italic) return `<em>${safe}</em>`;
            return safe;
          })
          .join('');

      const numMatch = /^\s*(\d+\.)\s+(.*)$/.exec(line);
      if (numMatch) {
        return `<div style="display:flex;align-items:flex-start;gap:6px;margin-bottom:2px;"><span style="min-width:16px;font-weight:600;color:#061459;flex-shrink:0;">${escapeHtml(
          numMatch[1]
        )}</span><span style="flex:1;">${renderSegs(numMatch[2])}</span></div>`;
      }
      if (!line.trim()) {
        return `<div style="height:6px;"></div>`;
      }
      return `<div>${renderSegs(line)}</div>`;
    })
    .join('');
}

/**
 * Renders formatted paragraph text as pure React elements (no raw HTML injection),
 * with aligned hanging indentation for numbered lines (e.g. "1. ...").
 */
export function renderInlineFormattedText(input: string): React.ReactNode {
  const normalized = (input ?? '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return null;
  }

  const renderSegments = (text: string, lineIdx: number) =>
    parseInlineFormat(text).map((seg, segIdx) => {
      if (seg.bold && seg.italic) {
        return (
          <strong key={`seg-${lineIdx}-${segIdx}`} className="font-bold italic">
            {seg.text}
          </strong>
        );
      }
      if (seg.bold) {
        return (
          <strong key={`seg-${lineIdx}-${segIdx}`} className="font-bold">
            {seg.text}
          </strong>
        );
      }
      if (seg.italic) {
        return (
          <em key={`seg-${lineIdx}-${segIdx}`} className="italic">
            {seg.text}
          </em>
        );
      }
      return <React.Fragment key={`seg-${lineIdx}-${segIdx}`}>{seg.text}</React.Fragment>;
    });

  const lines = normalized.split('\n');
  return lines.map((line, lineIdx) => {
    const numMatch = /^\s*(\d+\.)\s+(.*)$/.exec(line);
    if (numMatch) {
      return (
        <div key={`line-${lineIdx}`} className="flex items-start gap-1.5">
          <span className="font-semibold text-[#061459] tabular-nums shrink-0 min-w-[1.1rem]">
            {numMatch[1]}
          </span>
          <span className="flex-1 min-w-0">{renderSegments(numMatch[2], lineIdx)}</span>
        </div>
      );
    }
    if (!line.trim()) {
      return <div key={`line-${lineIdx}`} className="h-2" aria-hidden="true" />;
    }
    return <div key={`line-${lineIdx}`}>{renderSegments(line, lineIdx)}</div>;
  });
}
