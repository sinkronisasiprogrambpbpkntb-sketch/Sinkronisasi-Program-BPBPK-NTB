import PptxGenJS from 'pptxgenjs';
import {
  deriveReadinessFromRcTable,
  formatActiveYears,
  getRcChecklistFlags,
  KEMENPU_RC_ROWS,
} from '../data/initialProposals';
import { ProposalProfilePdfInput } from './exportProposalProfilePdf';
import {
  parseInlineFormat,
  resolveGambaranUmumText,
  resolveKebutuhanAnggaranText,
  resolveLingkupParagraphText,
  resolveUrgensiStrategisText,
} from './inlineFormat';
import { ReadinessCriteria, SektorCiptaKarya } from '../types/ciptaKarya';

const CORE_READINESS_PPTX_META: Array<{
  key: keyof ReadinessCriteria;
  label: string;
  desc: string;
  airMinumOnly?: boolean;
}> = [
  {
    key: 'dokumenPerencanaan',
    label: 'Dokumen Perencanaan',
    desc: 'RISPAM / RIPS / RISPAL / RIPKS / Masterplan',
  },
  {
    key: 'dedRab',
    label: 'DED & RAB',
    desc: 'FS, Detailed Engineering Design & RAB',
  },
  {
    key: 'kesiapanLahan',
    label: 'Kesiapan Lahan',
    desc: 'Sertifikat / Status Lahan Clean & Clear',
  },
  {
    key: 'dokumenLingkungan',
    label: 'Dokumen Lingkungan',
    desc: 'AMDAL / UKL-UPL / SPPL',
  },
  {
    key: 'lembagaPengelola',
    label: 'Kesiapan Lembaga Pengelola',
    desc: 'Surat Minat, Komitmen Pemda / UPTD / BUMD',
  },
  {
    key: 'ipsda',
    label: 'Izin Pemanfaatan Air Baku (IPSDA)',
    desc: 'Izin Pengambilan & Pemanfaatan Air Baku (khusus Air Minum)',
    airMinumOnly: true,
  },
];

const PU_NAVY = '061459';
const PU_ROYAL = '0A1D6E';
const PU_GOLD = 'E89611';
const PU_GOLD_LIGHT = 'FDE68A';
const PU_BORDER = 'C7D3E8';
const PU_TINT = 'EEF2FA';
const PU_TINT_SOFT = 'F8FAFE';
const TEXT_DARK = '0F172A';
const TEXT_BODY = '334155';
const TEXT_MUTED = '64748B';
const WHITE = 'FFFFFF';
const EMERALD_TEXT = '047857';
const EMERALD_BG = 'ECFDF5';
const AMBER_TEXT = 'B45309';
const AMBER_BG = 'FFFBEB';
const BLUE_TEXT = '1D4ED8';
const BLUE_BG = 'EFF6FF';
const SLATE_BG = 'F1F5F9';

const SLIDE_W = 13.333;
const SLIDE_H = 7.5;
const MARGIN_X = 0.36;
const CONTENT_W = SLIDE_W - MARGIN_X * 2; // 12.613"

function formatNumberId(val: number): string {
  return val.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatScoreComma(val?: number): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  return String(Number(val.toFixed(2))).replace('.', ',');
}

function getSafeExternalUrl(raw?: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const candidate = /^(www\.|drive\.google\.com)/i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getStatusStyle(flags: {
  ada: boolean;
  kurang: boolean;
  sesuai: boolean;
}): { label: string; color: string; fill: string } {
  if (flags.sesuai && !flags.kurang) {
    return { label: 'Sesuai', color: BLUE_TEXT, fill: BLUE_BG };
  }
  if (flags.kurang) {
    return { label: 'Kurang', color: AMBER_TEXT, fill: AMBER_BG };
  }
  if (flags.ada) {
    return { label: 'Ada', color: EMERALD_TEXT, fill: EMERALD_BG };
  }
  return { label: 'Belum Ada', color: TEXT_MUTED, fill: SLATE_BG };
}

function addBatikChrome(
  slide: PptxGenJS.Slide,
  input: ProposalProfilePdfInput
): void {
  const batik = input.batikAssets;
  if (batik?.watermarkDataUrl) {
    slide.background = { data: batik.watermarkDataUrl };
  } else {
    slide.background = { color: WHITE };
  }

  // Top Batik strip + gold accent
  if (batik?.stripDataUrl) {
    slide.addImage({
      data: batik.stripDataUrl,
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: 0.14,
    });
  } else {
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: 0.14,
      fill: { color: PU_NAVY },
      line: { type: 'none' },
    });
  }
  slide.addShape('rect', {
    x: 0,
    y: 0.14,
    w: SLIDE_W,
    h: 0.035,
    fill: { color: PU_GOLD },
    line: { type: 'none' },
  });

  // Bottom Batik strip + gold accent
  slide.addShape('rect', {
    x: 0,
    y: SLIDE_H - 0.175,
    w: SLIDE_W,
    h: 0.035,
    fill: { color: PU_GOLD },
    line: { type: 'none' },
  });
  if (batik?.stripDataUrl) {
    slide.addImage({
      data: batik.stripDataUrl,
      x: 0,
      y: SLIDE_H - 0.14,
      w: SLIDE_W,
      h: 0.14,
    });
  } else {
    slide.addShape('rect', {
      x: 0,
      y: SLIDE_H - 0.14,
      w: SLIDE_W,
      h: 0.14,
      fill: { color: PU_NAVY },
      line: { type: 'none' },
    });
  }
}

function addCard(
  slide: PptxGenJS.Slide,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  badge?: string
): { bodyX: number; bodyY: number; bodyW: number; bodyH: number } {
  const headerH = 0.34;
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: 0.06,
    fill: { color: WHITE },
    line: { color: PU_BORDER, width: 0.8 },
  });

  // Card header bar
  slide.addShape('rect', {
    x: x + 0.008,
    y: y + 0.008,
    w: w - 0.016,
    h: headerH,
    fill: { color: PU_NAVY },
    line: { type: 'none' },
  });
  slide.addShape('rect', {
    x: x + 0.008,
    y: y + headerH - 0.025,
    w: w - 0.016,
    h: 0.032,
    fill: { color: PU_GOLD },
    line: { type: 'none' },
  });

  // Gold indicator dot
  slide.addShape('ellipse', {
    x: x + 0.12,
    y: y + 0.125,
    w: 0.085,
    h: 0.085,
    fill: { color: PU_GOLD },
    line: { type: 'none' },
  });

  const badgeW = badge ? 2.1 : 0;
  slide.addText(title, {
    x: x + 0.25,
    y: y + 0.03,
    w: w - 0.35 - badgeW,
    h: headerH - 0.05,
    fontFace: 'Calibri',
    fontSize: 10.5,
    bold: true,
    color: WHITE,
    valign: 'middle',
    margin: 0,
  });

  if (badge) {
    slide.addText(badge, {
      x: x + w - badgeW - 0.12,
      y: y + 0.03,
      w: badgeW,
      h: headerH - 0.05,
      fontFace: 'Calibri',
      fontSize: 9,
      bold: true,
      color: PU_GOLD_LIGHT,
      align: 'right',
      valign: 'middle',
      margin: 0,
    });
  }

  return {
    bodyX: x + 0.12,
    bodyY: y + headerH + 0.08,
    bodyW: w - 0.24,
    bodyH: h - headerH - 0.16,
  };
}

function addHeaderBanner(
  slide: PptxGenJS.Slide,
  input: ProposalProfilePdfInput,
  title: string,
  subtitle: string
): void {
  const hy = 0.25;
  const hh = 0.68;

  slide.addShape('roundRect', {
    x: MARGIN_X,
    y: hy,
    w: CONTENT_W,
    h: hh,
    rectRadius: 0.07,
    fill: { color: WHITE },
    line: { color: PU_BORDER, width: 0.9 },
  });

  // Navy + Gold vertical accent bars
  slide.addShape('rect', {
    x: MARGIN_X + 0.1,
    y: hy + 0.09,
    w: 0.09,
    h: hh - 0.18,
    fill: { color: PU_NAVY },
    line: { type: 'none' },
  });
  slide.addShape('rect', {
    x: MARGIN_X + 0.21,
    y: hy + 0.09,
    w: 0.09,
    h: hh - 0.18,
    fill: { color: PU_GOLD },
    line: { type: 'none' },
  });

  const logoReserve = input.wordmarkDataUrl ? 2.45 : 0.2;
  slide.addText(title, {
    x: MARGIN_X + 0.39,
    y: hy + 0.07,
    w: CONTENT_W - 0.45 - logoReserve,
    h: 0.31,
    fontFace: 'Calibri',
    fontSize: 13.5,
    bold: true,
    color: PU_NAVY,
    valign: 'middle',
    margin: 0,
    fit: 'shrink',
  });

  slide.addText(subtitle, {
    x: MARGIN_X + 0.39,
    y: hy + 0.38,
    w: CONTENT_W - 0.45 - logoReserve,
    h: 0.23,
    fontFace: 'Calibri',
    fontSize: 9.2,
    bold: true,
    color: PU_ROYAL,
    valign: 'middle',
    margin: 0,
    fit: 'shrink',
  });

  if (input.wordmarkDataUrl) {
    const logoH = 0.5;
    const logoW = logoH * (262 / 64);
    slide.addImage({
      data: input.wordmarkDataUrl,
      x: MARGIN_X + CONTENT_W - logoW - 0.12,
      y: hy + (hh - logoH) / 2,
      w: logoW,
      h: logoH,
    });
  }
}

function addSummaryStrip(
  slide: PptxGenJS.Slide,
  y: number,
  items: Array<{ label: string; value: string; href?: string | null }>
): void {
  const gap = 0.14;
  const cardW = (CONTENT_W - gap * 3) / 4;
  const cardH = 0.58;

  items.forEach((item, idx) => {
    const cx = MARGIN_X + idx * (cardW + gap);
    slide.addShape('roundRect', {
      x: cx,
      y,
      w: cardW,
      h: cardH,
      rectRadius: 0.05,
      fill: { color: PU_TINT_SOFT },
      line: { color: PU_BORDER, width: 0.7 },
    });

    slide.addText(item.label, {
      x: cx + 0.11,
      y: y + 0.07,
      w: cardW - 0.22,
      h: 0.18,
      fontFace: 'Calibri',
      fontSize: 7.5,
      color: TEXT_MUTED,
      margin: 0,
    });

    if (item.href) {
      slide.addText(
        [
          {
            text: item.value.length > 42 ? `${item.value.slice(0, 39)}...` : item.value,
            options: {
              hyperlink: { url: item.href, tooltip: item.value },
              color: BLUE_TEXT,
              underline: { style: 'sng' },
              bold: true,
              fontSize: 8.5,
              fontFace: 'Calibri',
            },
          },
        ],
        {
          x: cx + 0.11,
          y: y + 0.25,
          w: cardW - 0.22,
          h: 0.27,
          valign: 'middle',
          margin: 0,
        }
      );
    } else {
      slide.addText(item.value, {
        x: cx + 0.11,
        y: y + 0.25,
        w: cardW - 0.22,
        h: 0.27,
        fontFace: 'Calibri',
        fontSize: 8.8,
        bold: true,
        color: PU_NAVY,
        valign: 'middle',
        margin: 0,
        fit: 'shrink',
      });
    }
  });
}

function toPptxFormattedRuns(
  raw: string,
  defaultColor = TEXT_BODY,
  fontSize?: number
): PptxGenJS.TextProps[] {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return [{ text: '—', options: { color: TEXT_MUTED, italic: true, fontSize } }];
  }
  const runs: PptxGenJS.TextProps[] = [];
  const lines = trimmed.replace(/\r\n/g, '\n').split('\n');
  lines.forEach((line, lIdx) => {
    const segs = parseInlineFormat(line);
    if (segs.length === 0 && lIdx < lines.length - 1) {
      runs.push({ text: '\n', options: { color: defaultColor, fontSize } });
    } else {
      segs.forEach((seg, sIdx) => {
        const isLastSeg = sIdx === segs.length - 1;
        runs.push({
          text: `${seg.text}${isLastSeg && lIdx < lines.length - 1 ? '\n' : ''}`,
          options: {
            color: defaultColor,
            bold: Boolean(seg.bold),
            italic: Boolean(seg.italic),
            fontSize,
          },
        });
      });
    }
  });
  return runs;
}

interface DetailRowData {
  no: number;
  docLabel: string;
  acuan: string;
  flags: { ada: boolean; kurang: boolean; sesuai: boolean };
  keterangan: string;
}

function addDetailRcSlides(
  pptx: PptxGenJS,
  input: ProposalProfilePdfInput,
  sectionTitle: string,
  sectionBadge: string,
  summaryItems: Array<{ label: string; value: string; href?: string | null }>,
  rows: DetailRowData[],
  includeSignatories: boolean,
  coreReadinessConfig?: {
    labelPrefix: string;
    readiness: ReadinessCriteria;
    catatanTeknis?: string;
  }
): void {
  const ROWS_PER_FIRST_PAGE = 7;
  const ROWS_PER_CONT_PAGE = 8;

  const chunks: DetailRowData[][] = [];
  if (rows.length === 0) {
    chunks.push([]);
  } else {
    chunks.push(rows.slice(0, ROWS_PER_FIRST_PAGE));
    let offset = ROWS_PER_FIRST_PAGE;
    while (offset < rows.length) {
      chunks.push(rows.slice(offset, offset + ROWS_PER_CONT_PAGE));
      offset += ROWS_PER_CONT_PAGE;
    }
  }

  chunks.forEach((chunk, pageIdx) => {
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === chunks.length - 1;
    const slide = pptx.addSlide();
    addBatikChrome(slide, input);

    const headerSub = `${input.proposal.kodeUsulan} · ${input.proposal.kabupatenKota} · ${input.details.provinsi}${
      chunks.length > 1 ? ` · Halaman ${pageIdx + 1}/${chunks.length}` : ''
    }`;
    addHeaderBanner(
      slide,
      input,
      `${sectionTitle}${!isFirst ? ' (Lanjutan)' : ''}`,
      headerSub
    );

    let tableStartY = 1.04;
    if (isFirst) {
      addSummaryStrip(slide, 1.02, summaryItems);
      tableStartY = 1.72;
    }

    const cardBottomMargin = includeSignatories && isLast ? 1.48 : 0.28;
    const availH = SLIDE_H - tableStartY - cardBottomMargin;

    const headerH = 0.34;
    slide.addShape('roundRect', {
      x: MARGIN_X,
      y: tableStartY,
      w: CONTENT_W,
      h: Math.min(availH, headerH + 0.38 + chunk.length * 0.57),
      rectRadius: 0.05,
      fill: { color: WHITE },
      line: { color: PU_BORDER, width: 0.8 },
    });
    // Card banner
    slide.addShape('rect', {
      x: MARGIN_X + 0.008,
      y: tableStartY + 0.008,
      w: CONTENT_W - 0.016,
      h: headerH,
      fill: { color: PU_NAVY },
      line: { type: 'none' },
    });
    slide.addShape('rect', {
      x: MARGIN_X + 0.008,
      y: tableStartY + headerH - 0.025,
      w: CONTENT_W - 0.016,
      h: 0.032,
      fill: { color: PU_GOLD },
      line: { type: 'none' },
    });
    slide.addText(sectionTitle, {
      x: MARGIN_X + 0.16,
      y: tableStartY + 0.03,
      w: CONTENT_W - 3.6,
      h: headerH - 0.05,
      fontFace: 'Calibri',
      fontSize: 10,
      bold: true,
      color: WHITE,
      valign: 'middle',
      margin: 0,
      fit: 'shrink',
    });
    slide.addText(sectionBadge, {
      x: MARGIN_X + CONTENT_W - 3.4,
      y: tableStartY + 0.03,
      w: 3.25,
      h: headerH - 0.05,
      fontFace: 'Calibri',
      fontSize: 8.8,
      bold: true,
      color: PU_GOLD_LIGHT,
      align: 'right',
      valign: 'middle',
      margin: 0,
    });

    const tableRows: PptxGenJS.TableRow[] = [
      [
        {
          text: 'No',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: 'Dokumen Readiness Criteria',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'left',
            valign: 'middle',
          },
        },
        {
          text: 'Acuan / Standar Kelengkapan',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'left',
            valign: 'middle',
          },
        },
        {
          text: 'Ada',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: 'Kurang',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: 'Sesuai',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: 'Status Detail',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: 'Keterangan & Catatan Verifikasi',
          options: {
            fill: { color: PU_TINT },
            color: PU_NAVY,
            bold: true,
            fontSize: 8,
            align: 'left',
            valign: 'middle',
          },
        },
      ],
    ];

    chunk.forEach((row) => {
      const statusMeta = getStatusStyle(row.flags);
      tableRows.push([
        {
          text: String(row.no),
          options: {
            color: TEXT_MUTED,
            bold: true,
            fontSize: 7.8,
            align: 'center',
            valign: 'top',
          },
        },
        {
          text: row.docLabel,
          options: {
            color: PU_NAVY,
            bold: true,
            fontSize: 7.8,
            align: 'left',
            valign: 'top',
          },
        },
        {
          text: row.acuan,
          options: {
            color: TEXT_MUTED,
            fontSize: 7.2,
            align: 'left',
            valign: 'top',
          },
        },
        {
          text: row.flags.ada ? '✓' : '—',
          options: {
            color: row.flags.ada ? EMERALD_TEXT : 'CBD5E1',
            bold: true,
            fontSize: 9.5,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: row.flags.kurang ? '✓' : '—',
          options: {
            color: row.flags.kurang ? AMBER_TEXT : 'CBD5E1',
            bold: true,
            fontSize: 9.5,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: row.flags.sesuai ? '✓' : '—',
          options: {
            color: row.flags.sesuai ? BLUE_TEXT : 'CBD5E1',
            bold: true,
            fontSize: 9.5,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: statusMeta.label,
          options: {
            fill: { color: statusMeta.fill },
            color: statusMeta.color,
            bold: true,
            fontSize: 7.4,
            align: 'center',
            valign: 'middle',
          },
        },
        {
          text: toPptxFormattedRuns(row.keterangan, TEXT_BODY, 7.3),
          options: {
            color: TEXT_BODY,
            fontSize: 7.3,
            align: 'left',
            valign: 'top',
          },
        },
      ]);
    });

    const rowHeight = Math.min(0.56, Math.max(0.42, (availH - headerH - 0.36) / Math.max(1, chunk.length)));
    slide.addTable(tableRows, {
      x: MARGIN_X + 0.02,
      y: tableStartY + headerH + 0.02,
      w: CONTENT_W - 0.04,
      colW: [0.42, 2.32, 2.25, 0.56, 0.62, 0.62, 1.15, CONTENT_W - 0.04 - 7.94],
      rowH: [0.34, ...chunk.map(() => rowHeight)],
      border: { pt: 0.6, color: PU_BORDER },
      margin: [0.045, 0.06, 0.045, 0.06],
      autoPage: false,
    });

    const tableBottomY =
      tableStartY + headerH + 0.02 + 0.34 + chunk.length * rowHeight;

    // Optional Indikator Inti RC & Catatan Teknis Balai on last chunk of Kegiatan 1 / 2+
    if (coreReadinessConfig && isLast) {
      const visibleCore = CORE_READINESS_PPTX_META.filter(
        (item) =>
          !item.airMinumOnly ||
          input.proposal.sektor === SektorCiptaKarya.AIR_MINUM
      );
      const coreBlockH = 1.92;
      const sigSpace = includeSignatories && input.signatories ? 1.32 : 0.25;
      let coreSlide = slide;
      let coreY = tableBottomY + 0.14;

      if (coreY + coreBlockH + sigSpace > SLIDE_H - 0.16) {
        coreSlide = pptx.addSlide();
        addBatikChrome(coreSlide, input);
        addHeaderBanner(
          coreSlide,
          input,
          `${sectionTitle} — Indikator Inti & Catatan Teknis`,
          `${input.proposal.kodeUsulan} · ${input.proposal.kabupatenKota} · ${input.details.provinsi}`
        );
        coreY = 1.06;
      }

      const gapX = 0.18;
      const leftW = CONTENT_W * 0.58 - gapX / 2;
      const rightW = CONTENT_W - leftW - gapX;
      const rightX = MARGIN_X + leftW + gapX;

      // Left Card: Indikator Inti RC
      coreSlide.addShape('roundRect', {
        x: MARGIN_X,
        y: coreY,
        w: leftW,
        h: coreBlockH,
        rectRadius: 0.05,
        fill: { color: PU_TINT_SOFT },
        line: { color: PU_BORDER, width: 0.8 },
      });
      coreSlide.addShape('rect', {
        x: MARGIN_X + 0.008,
        y: coreY + 0.008,
        w: leftW - 0.016,
        h: 0.3,
        fill: { color: PU_NAVY },
        line: { type: 'none' },
      });
      coreSlide.addShape('rect', {
        x: MARGIN_X + 0.008,
        y: coreY + 0.285,
        w: leftW - 0.016,
        h: 0.028,
        fill: { color: PU_GOLD },
        line: { type: 'none' },
      });
      coreSlide.addText(
        `${coreReadinessConfig.labelPrefix} · ${visibleCore.length} Indikator Inti Readiness Criteria (RC)`,
        {
          x: MARGIN_X + 0.12,
          y: coreY + 0.025,
          w: leftW - 0.24,
          h: 0.25,
          fontFace: 'Calibri',
          fontSize: 8.6,
          bold: true,
          color: WHITE,
          valign: 'middle',
          margin: 0,
        }
      );

      const indCols = 2;
      const indGapX = 0.12;
      const indGapY = 0.08;
      const indBoxW = (leftW - 0.24 - indGapX) / indCols;
      const indBoxH = 0.42;
      visibleCore.forEach((item, idx) => {
        const cIdx = idx % indCols;
        const rIdx = Math.floor(idx / indCols);
        const bx = MARGIN_X + 0.12 + cIdx * (indBoxW + indGapX);
        const by = coreY + 0.39 + rIdx * (indBoxH + indGapY);
        const isOk = Boolean(coreReadinessConfig.readiness[item.key]);

        coreSlide.addShape('roundRect', {
          x: bx,
          y: by,
          w: indBoxW,
          h: indBoxH,
          rectRadius: 0.04,
          fill: { color: WHITE },
          line: { color: PU_BORDER, width: 0.6 },
        });
        coreSlide.addShape('roundRect', {
          x: bx + 0.08,
          y: by + 0.12,
          w: 0.18,
          h: 0.18,
          rectRadius: 0.03,
          fill: { color: isOk ? '059669' : 'E2E8F0' },
          line: { type: 'none' },
        });
        if (isOk) {
          coreSlide.addText('✓', {
            x: bx + 0.08,
            y: by + 0.11,
            w: 0.18,
            h: 0.18,
            fontFace: 'Calibri',
            fontSize: 8,
            bold: true,
            color: WHITE,
            align: 'center',
            valign: 'middle',
            margin: 0,
          });
        }
        coreSlide.addText(
          [
            {
              text: `${item.label}\n`,
              options: { fontSize: 7.4, bold: true, color: TEXT_DARK },
            },
            {
              text: item.desc,
              options: { fontSize: 6.3, color: TEXT_MUTED },
            },
          ],
          {
            x: bx + 0.31,
            y: by + 0.04,
            w: indBoxW - 0.37,
            h: indBoxH - 0.08,
            valign: 'middle',
            fontFace: 'Calibri',
            margin: 0,
            fit: 'shrink',
          }
        );
      });

      // Right Card: Catatan Teknis & Tindak Lanjut Verifikasi Balai
      coreSlide.addShape('roundRect', {
        x: rightX,
        y: coreY,
        w: rightW,
        h: coreBlockH,
        rectRadius: 0.05,
        fill: { color: PU_TINT_SOFT },
        line: { color: PU_BORDER, width: 0.8 },
      });
      coreSlide.addShape('rect', {
        x: rightX + 0.008,
        y: coreY + 0.008,
        w: rightW - 0.016,
        h: 0.3,
        fill: { color: PU_NAVY },
        line: { type: 'none' },
      });
      coreSlide.addShape('rect', {
        x: rightX + 0.008,
        y: coreY + 0.285,
        w: rightW - 0.016,
        h: 0.028,
        fill: { color: PU_GOLD },
        line: { type: 'none' },
      });
      coreSlide.addText(
        `${coreReadinessConfig.labelPrefix} · Catatan Teknis & Tindak Lanjut Verifikasi Balai`,
        {
          x: rightX + 0.12,
          y: coreY + 0.025,
          w: rightW - 0.24,
          h: 0.25,
          fontFace: 'Calibri',
          fontSize: 8.6,
          bold: true,
          color: WHITE,
          valign: 'middle',
          margin: 0,
          fit: 'shrink',
        }
      );
      coreSlide.addText(
        coreReadinessConfig.catatanTeknis?.trim() ||
          'Belum ada catatan teknis tambahan untuk kegiatan ini.',
        {
          x: rightX + 0.14,
          y: coreY + 0.39,
          w: rightW - 0.28,
          h: coreBlockH - 0.49,
          fontFace: 'Calibri',
          fontSize: 8.1,
          color: TEXT_BODY,
          valign: 'top',
          margin: 0,
          fit: 'shrink',
        }
      );

      // Optional signatory footer block on last page (matching coreSlide)
      if (includeSignatories && input.signatories) {
        const sig = input.signatories;
        const sigY = SLIDE_H - 1.38;
        const colW = 4.6;
        const leftSigX = MARGIN_X + 0.5;
        coreSlide.addText(
          [
            {
              text: 'Mengesahkan,\n',
              options: { fontSize: 8.2, color: TEXT_BODY },
            },
            {
              text: `${sig.mengesahkan.jabatan || ''}\n\n\n`,
              options: { fontSize: 8.2, bold: true, color: TEXT_DARK },
            },
            {
              text: sig.mengesahkan.nama.trim() || '( .............................. )',
              options: {
                fontSize: 8.6,
                bold: true,
                color: PU_NAVY,
                underline: { style: 'sng' },
              },
            },
          ],
          {
            x: leftSigX,
            y: sigY,
            w: colW,
            h: 1.08,
            align: 'center',
            valign: 'top',
            fontFace: 'Calibri',
            margin: 0,
          }
        );

        const rightSigX = SLIDE_W - MARGIN_X - colW - 0.5;
        const dateLine = sig.tempatTanggal?.trim() || '';
        coreSlide.addText(
          [
            ...(dateLine
              ? [{ text: `${dateLine}\n`, options: { fontSize: 8, color: TEXT_MUTED } }]
              : []),
            {
              text: 'Menyetujui,\n',
              options: { fontSize: 8.2, color: TEXT_BODY },
            },
            {
              text: `${sig.menyetujui.jabatan || ''}\n\n\n`,
              options: { fontSize: 8.2, bold: true, color: TEXT_DARK },
            },
            {
              text: sig.menyetujui.nama.trim() || '( .............................. )',
              options: {
                fontSize: 8.6,
                bold: true,
                color: PU_NAVY,
                underline: { style: 'sng' },
              },
            },
          ],
          {
            x: rightSigX,
            y: sigY,
            w: colW,
            h: 1.08,
            align: 'center',
            valign: 'top',
            fontFace: 'Calibri',
            margin: 0,
          }
        );
      }
    } else if (includeSignatories && isLast && input.signatories) {
      const sig = input.signatories;
      const sigY = SLIDE_H - 1.38;
      const colW = 4.6;

      // Left: Mengesahkan
      const leftX = MARGIN_X + 0.5;
      slide.addText(
        [
          {
            text: 'Mengesahkan,\n',
            options: { fontSize: 8.2, color: TEXT_BODY },
          },
          {
            text: `${sig.mengesahkan.jabatan || ''}\n\n\n`,
            options: { fontSize: 8.2, bold: true, color: TEXT_DARK },
          },
          {
            text: sig.mengesahkan.nama.trim() || '( .............................. )',
            options: {
              fontSize: 8.6,
              bold: true,
              color: PU_NAVY,
              underline: { style: 'sng' },
            },
          },
        ],
        {
          x: leftX,
          y: sigY,
          w: colW,
          h: 1.08,
          align: 'center',
          valign: 'top',
          fontFace: 'Calibri',
          margin: 0,
        }
      );

      // Right: Menyetujui
      const rightX = SLIDE_W - MARGIN_X - colW - 0.5;
      const dateLine =
        sig.tempatTanggal?.trim() || '';
      slide.addText(
        [
          ...(dateLine
            ? [{ text: `${dateLine}\n`, options: { fontSize: 8, color: TEXT_MUTED } }]
            : []),
          {
            text: 'Menyetujui,\n',
            options: { fontSize: 8.2, color: TEXT_BODY },
          },
          {
            text: `${sig.menyetujui.jabatan || ''}\n\n\n`,
            options: { fontSize: 8.2, bold: true, color: TEXT_DARK },
          },
          {
            text: sig.menyetujui.nama.trim() || '( .............................. )',
            options: {
              fontSize: 8.6,
              bold: true,
              color: PU_NAVY,
              underline: { style: 'sng' },
            },
          },
        ],
        {
          x: rightX,
          y: sigY,
          w: colW,
          h: 1.08,
          align: 'center',
          valign: 'top',
          fontFace: 'Calibri',
          margin: 0,
        }
      );
    }
  });
}

export async function exportProposalProfilePptx(
  input: ProposalProfilePdfInput
): Promise<void> {
  const {
    proposal,
    details,
    totalPagu,
    rcPercentage,
    rcTable,
    customRcItems = [],
    includeDetailRc = true,
    position,
    imageDataUrl,
  } = input;

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'SIPAKI BPBPK NTB';
  pptx.company = 'Kementerian Pekerjaan Umum — BPBPK NTB';
  pptx.subject = `Profil Usulan ${proposal.kodeUsulan}`;
  pptx.title = proposal.namaProgram;

  // ==========================================================
  // SLIDE 1 — RINGKASAN EKSEKUTIF PROFIL USULAN
  // ==========================================================
  const slide1 = pptx.addSlide();
  addBatikChrome(slide1, input);

  addHeaderBanner(
    slide1,
    input,
    proposal.namaProgram,
    `${proposal.kabupatenKota} · ${details.provinsi}  |  ${proposal.kodeUsulan}  |  Sektor ${proposal.sektor}  |  ${proposal.statusVerifikasi}`
  );

  // Row 1: 3 Equal Cards
  const row1Y = 1.06;
  const row1H = 1.66;
  const gap = 0.16;
  const w3 = (CONTENT_W - gap * 2) / 3;

  const cGambaran = addCard(slide1, MARGIN_X, row1Y, w3, row1H, 'Gambaran Umum');
  slide1.addText(toPptxFormattedRuns(resolveGambaranUmumText(details), TEXT_BODY, 8.5), {
    x: cGambaran.bodyX,
    y: cGambaran.bodyY,
    w: cGambaran.bodyW,
    h: cGambaran.bodyH,
    fontFace: 'Calibri',
    valign: 'top',
    margin: 0,
    fit: 'shrink',
  });

  const cUrgensi = addCard(slide1, MARGIN_X + w3 + gap, row1Y, w3, row1H, 'Urgensi Strategis');
  slide1.addText(
    toPptxFormattedRuns(
      resolveUrgensiStrategisText(details, proposal.prioritasNasional),
      TEXT_BODY,
      8.5
    ),
    {
      x: cUrgensi.bodyX,
      y: cUrgensi.bodyY,
      w: cUrgensi.bodyW,
      h: cUrgensi.bodyH,
      fontFace: 'Calibri',
      valign: 'top',
      margin: 0,
      fit: 'shrink',
    }
  );

  const cLingkup = addCard(
    slide1,
    MARGIN_X + (w3 + gap) * 2,
    row1Y,
    w3,
    row1H,
    'Lingkup Pekerjaan'
  );
  slide1.addText(toPptxFormattedRuns(resolveLingkupParagraphText(details), TEXT_BODY, 8.5), {
    x: cLingkup.bodyX,
    y: cLingkup.bodyY,
    w: cLingkup.bodyW,
    h: cLingkup.bodyH,
    fontFace: 'Calibri',
    valign: 'top',
    margin: 0,
    fit: 'shrink',
  });

  // Row 2: 2 Cards (Kebutuhan Anggaran & Output/Outcome)
  const row2Y = row1Y + row1H + 0.14;
  const row2H = 1.05;
  const wAnggaran = CONTENT_W * 0.44 - gap / 2;
  const wOutput = CONTENT_W - wAnggaran - gap;

  const cAnggaran = addCard(slide1, MARGIN_X, row2Y, wAnggaran, row2H, 'Kebutuhan Anggaran');
  slide1.addText(
    toPptxFormattedRuns(
      resolveKebutuhanAnggaranText(
        details,
        formatNumberId(totalPagu),
        `${proposal.sumberDana} · ${formatActiveYears(proposal.pagu)}`
      ),
      PU_NAVY,
      9.6
    ),
    {
      x: cAnggaran.bodyX,
      y: cAnggaran.bodyY,
      w: cAnggaran.bodyW,
      h: cAnggaran.bodyH,
      fontFace: 'Calibri',
      valign: 'middle',
      margin: 0,
      fit: 'shrink',
    }
  );

  const cOutput = addCard(
    slide1,
    MARGIN_X + wAnggaran + gap,
    row2Y,
    wOutput,
    row2H,
    'Output & Outcome'
  );
  const outColW = (cOutput.bodyW - 0.18) / 2;
  slide1.addText(
    [
      { text: 'Output\n', options: { bold: true, color: PU_NAVY, fontSize: 8.8 } },
      ...toPptxFormattedRuns(details.outputTambahan ?? '', TEXT_BODY, 8.3),
    ],
    {
      x: cOutput.bodyX,
      y: cOutput.bodyY,
      w: outColW,
      h: cOutput.bodyH,
      fontFace: 'Calibri',
      valign: 'top',
      margin: 0,
      fit: 'shrink',
    }
  );
  slide1.addShape('line', {
    x: cOutput.bodyX + outColW + 0.09,
    y: cOutput.bodyY + 0.02,
    w: 0,
    h: cOutput.bodyH - 0.04,
    line: { color: PU_BORDER, width: 0.7 },
  });
  slide1.addText(
    [
      { text: 'Outcome\n', options: { bold: true, color: PU_NAVY, fontSize: 8.8 } },
      ...toPptxFormattedRuns(details.outcomeTambahan ?? '', TEXT_BODY, 8.3),
    ],
    {
      x: cOutput.bodyX + outColW + 0.18,
      y: cOutput.bodyY,
      w: outColW,
      h: cOutput.bodyH,
      fontFace: 'Calibri',
      valign: 'top',
      margin: 0,
      fit: 'shrink',
    }
  );

  // Row 3: Gambaran Lokasi Kegiatan + Tabel Ringkas Status RC
  const row3Y = row2Y + row2H + 0.14;
  const row3H = SLIDE_H - row3Y - 0.28; // ~3.17"
  const wLokasi = CONTENT_W * 0.44 - gap / 2;
  const wRc = CONTENT_W - wLokasi - gap;

  const cLokasi = addCard(
    slide1,
    MARGIN_X,
    row3Y,
    wLokasi,
    row3H,
    'Gambaran Lokasi Kegiatan'
  );
  const mediaH = cLokasi.bodyH - 0.62;
  if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
    slide1.addShape('rect', {
      x: cLokasi.bodyX,
      y: cLokasi.bodyY,
      w: cLokasi.bodyW,
      h: mediaH,
      fill: { color: PU_TINT_SOFT },
      line: { color: PU_BORDER, width: 0.6 },
    });
    slide1.addImage({
      data: imageDataUrl,
      x: cLokasi.bodyX + 0.04,
      y: cLokasi.bodyY + 0.04,
      w: cLokasi.bodyW - 0.08,
      h: mediaH - 0.08,
      sizing: {
        type: 'contain',
        w: cLokasi.bodyW - 0.08,
        h: mediaH - 0.08,
      },
    });
  } else {
    slide1.addShape('roundRect', {
      x: cLokasi.bodyX,
      y: cLokasi.bodyY,
      w: cLokasi.bodyW,
      h: mediaH,
      rectRadius: 0.05,
      fill: { color: PU_TINT_SOFT },
      line: { color: PU_BORDER, width: 0.7 },
    });
    slide1.addText(
      [
        {
          text: `${proposal.kecamatanKawasan}, ${proposal.kabupatenKota}\n`,
          options: { bold: true, color: PU_NAVY, fontSize: 10 },
        },
        {
          text: `Koordinat Lokasi: ${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`,
          options: { color: TEXT_MUTED, fontSize: 8.8 },
        },
      ],
      {
        x: cLokasi.bodyX + 0.16,
        y: cLokasi.bodyY,
        w: cLokasi.bodyW - 0.32,
        h: mediaH,
        align: 'center',
        valign: 'middle',
        fontFace: 'Calibri',
        margin: 0,
      }
    );
  }
  slide1.addText(
    [
      { text: '❖ ', options: { bold: true, color: PU_GOLD } },
      { text: details.deskripsiLokasi || '—', options: { color: TEXT_BODY } },
    ],
    {
      x: cLokasi.bodyX,
      y: cLokasi.bodyY + mediaH + 0.07,
      w: cLokasi.bodyW,
      h: 0.52,
      fontFace: 'Calibri',
      fontSize: 8,
      valign: 'top',
      margin: 0,
      fit: 'shrink',
    }
  );

  const primaryTitle = details.namaKegiatanUtama?.trim()
    ? `Status RC — Kegiatan 1: ${details.namaKegiatanUtama.trim()}`
    : 'Status Readiness Criteria (RC)';
  const cRc = addCard(
    slide1,
    MARGIN_X + wLokasi + gap,
    row3Y,
    wRc,
    row3H,
    primaryTitle,
    `Skor RC: ${formatScoreComma(rcPercentage)}%`
  );

  const compactRcRows: PptxGenJS.TableRow[] = [
    [
      {
        text: 'Dokumen',
        options: {
          fill: { color: PU_TINT },
          color: PU_NAVY,
          bold: true,
          fontSize: 7.4,
          align: 'left',
          valign: 'middle',
        },
      },
      {
        text: 'Ada',
        options: {
          fill: { color: PU_TINT },
          color: PU_NAVY,
          bold: true,
          fontSize: 7,
          align: 'center',
          valign: 'middle',
        },
      },
      {
        text: 'Kurang',
        options: {
          fill: { color: PU_TINT },
          color: PU_NAVY,
          bold: true,
          fontSize: 7,
          align: 'center',
          valign: 'middle',
        },
      },
      {
        text: 'Sesuai',
        options: {
          fill: { color: PU_TINT },
          color: PU_NAVY,
          bold: true,
          fontSize: 7,
          align: 'center',
          valign: 'middle',
        },
      },
      {
        text: 'Keterangan',
        options: {
          fill: { color: PU_TINT },
          color: PU_NAVY,
          bold: true,
          fontSize: 7.4,
          align: 'left',
          valign: 'middle',
        },
      },
    ],
  ];

  const allPrimaryDocs: DetailRowData[] = [
    ...KEMENPU_RC_ROWS.map((row, idx) => {
      const entry = rcTable[row.key] ?? { status: '', keterangan: '' };
      return {
        no: idx + 1,
        docLabel:
          row.key === 'lainnya' && entry.customLabel?.trim()
            ? entry.customLabel.trim()
            : row.defaultLabel,
        acuan: row.placeholderNote,
        flags: getRcChecklistFlags(entry),
        keterangan: entry.keterangan?.trim() || '—',
      };
    }),
    ...customRcItems.map((item, idx) => ({
      no: KEMENPU_RC_ROWS.length + idx + 1,
      docLabel: item.namaDokumen,
      acuan:
        item.acuanStandar?.trim() ||
        'Dokumen pendukung tambahan sesuai kebutuhan verifikasi.',
      flags: getRcChecklistFlags(item),
      keterangan: item.keterangan?.trim() || '—',
    })),
  ];

  const maxCompact = Math.min(allPrimaryDocs.length, 10);
  allPrimaryDocs.slice(0, maxCompact).forEach((row) => {
    const shortKet =
      row.keterangan.length > 65 ? `${row.keterangan.slice(0, 62)}...` : row.keterangan;
    compactRcRows.push([
      {
        text: row.docLabel,
        options: { color: PU_NAVY, bold: true, fontSize: 6.7, valign: 'middle' },
      },
      {
        text: row.flags.ada ? '✓' : '',
        options: {
          color: EMERALD_TEXT,
          bold: true,
          fontSize: 8.2,
          align: 'center',
          valign: 'middle',
        },
      },
      {
        text: row.flags.kurang ? '✓' : '',
        options: {
          color: AMBER_TEXT,
          bold: true,
          fontSize: 8.2,
          align: 'center',
          valign: 'middle',
        },
      },
      {
        text: row.flags.sesuai ? '✓' : '',
        options: {
          color: BLUE_TEXT,
          bold: true,
          fontSize: 8.2,
          align: 'center',
          valign: 'middle',
        },
      },
      {
        text: shortKet,
        options: { color: TEXT_BODY, fontSize: 6.6, valign: 'middle' },
      },
    ]);
  });

  const compactHeaderH = 0.24;
  const compactRowH = Math.min(
    0.25,
    (cRc.bodyH - compactHeaderH - (allPrimaryDocs.length > maxCompact ? 0.16 : 0)) /
      Math.max(1, maxCompact)
  );
  slide1.addTable(compactRcRows, {
    x: cRc.bodyX,
    y: cRc.bodyY,
    w: cRc.bodyW,
    colW: [2.35, 0.45, 0.52, 0.52, cRc.bodyW - 3.84],
    rowH: [compactHeaderH, ...Array(maxCompact).fill(compactRowH)],
    border: { pt: 0.5, color: PU_BORDER },
    margin: [0.02, 0.04, 0.02, 0.04],
    autoPage: false,
  });

  if (allPrimaryDocs.length > maxCompact) {
    slide1.addText(
      `+${allPrimaryDocs.length - maxCompact} dokumen RC lainnya ditampilkan lengkap pada slide Detail Status RC.`,
      {
        x: cRc.bodyX,
        y: cRc.bodyY + cRc.bodyH - 0.16,
        w: cRc.bodyW,
        h: 0.16,
        fontFace: 'Calibri',
        fontSize: 6.8,
        italic: true,
        color: TEXT_MUTED,
        margin: 0,
      }
    );
  }

  // ==========================================================
  // SLIDE 2+ — DETAIL STATUS RC (KEGIATAN 1)
  // ==========================================================
  if (includeDetailRc) {
    const primaryTotal = allPrimaryDocs.length;
    const primaryAda = allPrimaryDocs.filter((r) => r.flags.ada).length;
    const primarySesuai = allPrimaryDocs.filter((r) => r.flags.sesuai).length;
    const primaryKurang = allPrimaryDocs.filter((r) => r.flags.kurang).length;
    const primaryLink = details.linkDataRc?.trim() || '';
    const primaryHref = getSafeExternalUrl(primaryLink);

    const primaryDetailTitle = details.namaKegiatanUtama?.trim()
      ? `Detail Status RC — Kegiatan 1: ${details.namaKegiatanUtama.trim()}`
      : 'Detail Status Readiness Criteria (RC)';

    addDetailRcSlides(
      pptx,
      input,
      primaryDetailTitle,
      `${primaryTotal} Dokumen · Skor RC: ${formatScoreComma(rcPercentage)}%`,
      [
        {
          label: 'Status Verifikasi / Matriks',
          value: details.statusManual?.trim() || proposal.statusVerifikasi,
        },
        {
          label: 'Pembahasan dengan BPBPK NTB',
          value: `${details.jumlahPembahasanBpbpk ?? 0} Kali Pembahasan`,
        },
        {
          label: 'Kelengkapan Dokumen RC',
          value: `Ada ${primaryAda}/${primaryTotal} · Sesuai ${primarySesuai}/${primaryTotal} · Kurang ${primaryKurang}/${primaryTotal}`,
        },
        {
          label: 'Tautan Berkas / Data RC (Google Drive)',
          value: primaryLink || 'Belum diisi',
          href: primaryHref,
        },
      ],
      allPrimaryDocs.map((d) => ({
        ...d,
        keterangan: d.keterangan === '—' ? 'Belum ada keterangan tambahan.' : d.keterangan,
      })),
      Boolean(input.signatories),
      {
        labelPrefix: 'Kegiatan 1',
        readiness: deriveReadinessFromRcTable(
          details.rcDetails ?? {},
          proposal.readiness,
          details.customRcItems
        ),
        catatanTeknis: proposal.catatanTeknis,
      }
    );

    // ==========================================================
    // SLIDE TAMBAHAN — DETAIL STATUS RC (KEGIATAN 2, 3, ...)
    // ==========================================================
    const extraSections = details.additionalRcTables ?? [];
    extraSections.forEach((sec, secIdx) => {
      const secCustom = sec.customRcItems ?? [];
      const secRows: DetailRowData[] = [
        ...KEMENPU_RC_ROWS.map((row, rIdx) => {
          const ent = sec.rcDetails[row.key] ?? { status: '', keterangan: '' };
          return {
            no: rIdx + 1,
            docLabel: ent.customLabel || row.defaultLabel,
            acuan: row.placeholderNote,
            flags: getRcChecklistFlags(ent),
            keterangan: ent.keterangan?.trim() || 'Belum ada keterangan tambahan.',
          };
        }),
        ...secCustom.map((item, cIdx) => ({
          no: KEMENPU_RC_ROWS.length + cIdx + 1,
          docLabel: item.namaDokumen,
          acuan:
            item.acuanStandar?.trim() ||
            'Dokumen pendukung tambahan sesuai kebutuhan verifikasi.',
          flags: getRcChecklistFlags(item),
          keterangan: item.keterangan?.trim() || 'Belum ada keterangan tambahan.',
        })),
      ];

      const secTotal = secRows.length;
      const secAda = secRows.filter((r) => r.flags.ada).length;
      const secSesuai = secRows.filter((r) => r.flags.sesuai).length;
      const secKurang = secRows.filter((r) => r.flags.kurang).length;
      const secLink = sec.linkDataRc?.trim() || '';
      const secHref = getSafeExternalUrl(secLink);
      const secTitle = `Detail Status RC — Kegiatan ${secIdx + 2}: ${
        sec.namaKegiatan || `Usulan Kegiatan ${secIdx + 2}`
      }`;
      const secBadge = `${secTotal} Dokumen${
        sec.skorRc !== undefined ? ` · Skor RC: ${formatScoreComma(sec.skorRc)}%` : ''
      }`;

      addDetailRcSlides(
        pptx,
        input,
        secTitle,
        secBadge,
        [
          {
            label: 'Status Verifikasi / Matriks',
            value: sec.statusManual?.trim() || proposal.statusVerifikasi,
          },
          {
            label: 'Pembahasan dengan BPBPK NTB',
            value: `${sec.jumlahPembahasanBpbpk ?? 0} Kali Pembahasan`,
          },
          {
            label: 'Kelengkapan Dokumen RC',
            value: `Ada ${secAda}/${secTotal} · Sesuai ${secSesuai}/${secTotal} · Kurang ${secKurang}/${secTotal}`,
          },
          {
            label: 'Tautan Berkas / Data RC (Google Drive)',
            value: secLink || 'Belum diisi',
            href: secHref,
          },
        ],
        secRows,
        false,
        {
          labelPrefix: `Kegiatan ${secIdx + 2}`,
          readiness: deriveReadinessFromRcTable(
            sec.rcDetails,
            sec.readiness ?? {
              dokumenPerencanaan: false,
              dedRab: false,
              kesiapanLahan: false,
              dokumenLingkungan: false,
              lembagaPengelola: false,
              ipsda: false,
            },
            secCustom
          ),
          catatanTeknis: sec.catatanTeknis,
        }
      );
    });
  }

  const safeCode = (proposal.kodeUsulan || 'profil').replace(/[^a-zA-Z0-9_-]/g, '-');
  await pptx.writeFile({ fileName: `Profil-Usulan-${safeCode}.pptx` });
}
