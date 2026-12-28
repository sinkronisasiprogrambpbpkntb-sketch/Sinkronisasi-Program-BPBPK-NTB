import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, ExternalLink, Plus, Save, Trash2 } from 'lucide-react';
import {
  deriveReadinessFromRcTable,
  formatRcChecklistSummary,
  getRcChecklistFlags,
  KEMENPU_RC_ROWS,
  syncRcEntryFromReadinessToggle,
} from '../data/initialProposals';
import {
  AdditionalRcSection,
  CustomRcDocumentEntry,
  RcDocKey,
  ReadinessCriteria,
  SektorCiptaKarya,
} from '../types/ciptaKarya';
import { InlineFormattedCellEditor } from './InlineFormattedParagraphEditor';
import { renderInlineFormattedText } from '../utils/inlineFormat';

const CORE_READINESS_META: Array<{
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

interface AdditionalRcSectionCardProps {
  section: AdditionalRcSection;
  sectionNumber: number; // 2, 3, ...
  sektor: SektorCiptaKarya;
  canEdit: boolean;
  onChange: (updated: AdditionalRcSection) => void;
  onDelete: (sectionId: string) => void;
  onSave?: () => void;
}

function getRowStatusMeta(flags: {
  ada: boolean;
  kurang: boolean;
  sesuai: boolean;
}): { label: string; badgeClass: string } {
  if (flags.sesuai && !flags.kurang) {
    return {
      label: 'Sesuai',
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    };
  }
  if (flags.kurang) {
    return {
      label: 'Kurang',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (flags.ada) {
    return {
      label: 'Ada',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  return {
    label: 'Belum Ada',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  };
}

function formatScoreComma(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  return String(Number(value.toFixed(2))).replace('.', ',');
}

export const AdditionalRcSectionCard: React.FC<AdditionalRcSectionCardProps> = ({
  section,
  sectionNumber,
  sektor,
  canEdit,
  onChange,
  onDelete,
  onSave,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [newNama, setNewNama] = useState('');
  const [newAcuan, setNewAcuan] = useState('');
  const [newAda, setNewAda] = useState(true);
  const [newKurang, setNewKurang] = useState(false);
  const [newSesuai, setNewSesuai] = useState(false);
  const [newKeterangan, setNewKeterangan] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [scoreDraft, setScoreDraft] = useState<string>(() => formatScoreComma(section.skorRc));
  const [isScoreFocused, setIsScoreFocused] = useState(false);

  useEffect(() => {
    if (!isScoreFocused) {
      setScoreDraft(formatScoreComma(section.skorRc));
    }
  }, [section.id, section.skorRc, isScoreFocused]);

  const customItems = section.customRcItems ?? [];

  const checklistSummary = useMemo(() => {
    let ada = 0;
    let kurang = 0;
    let sesuai = 0;
    const total = KEMENPU_RC_ROWS.length + customItems.length;
    for (const row of KEMENPU_RC_ROWS) {
      const f = getRcChecklistFlags(section.rcDetails[row.key]);
      if (f.ada) ada += 1;
      if (f.kurang) kurang += 1;
      if (f.sesuai) sesuai += 1;
    }
    for (const item of customItems) {
      const f = getRcChecklistFlags(item);
      if (f.ada) ada += 1;
      if (f.kurang) kurang += 1;
      if (f.sesuai) sesuai += 1;
    }
    return { ada, kurang, sesuai, total };
  }, [section.rcDetails, customItems]);

  const safeLinkHref = useMemo(() => {
    const raw = (section.linkDataRc ?? '').trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^www\./i.test(raw) || /^drive\.google\.com/i.test(raw)) return `https://${raw}`;
    return null;
  }, [section.linkDataRc]);

  const baseReadiness: ReadinessCriteria = section.readiness ?? {
    dokumenPerencanaan: false,
    dedRab: false,
    kesiapanLahan: false,
    dokumenLingkungan: false,
    lembagaPengelola: false,
    ipsda: false,
  };

  const syncedReadiness = useMemo(
    () =>
      deriveReadinessFromRcTable(section.rcDetails, baseReadiness, customItems),
    [section.rcDetails, section.readiness, customItems]
  );

  const handleToggleFlag = (key: RcDocKey, flag: 'ada' | 'kurang' | 'sesuai') => {
    const current = section.rcDetails[key] ?? { status: '', keterangan: '' };
    const currentFlags = getRcChecklistFlags(current);
    const nextFlags = {
      ...currentFlags,
      [flag]: !currentFlags[flag],
    };
    const nextRcDetails: Record<RcDocKey, typeof current> = {
      ...section.rcDetails,
      [key]: {
        ...current,
        ...nextFlags,
        status: formatRcChecklistSummary(nextFlags),
      },
    };
    onChange({
      ...section,
      rcDetails: nextRcDetails,
      readiness: deriveReadinessFromRcTable(nextRcDetails, baseReadiness, customItems),
    });
  };

  const handleCellChange = (
    key: RcDocKey,
    field: 'keterangan' | 'customLabel',
    value: string
  ) => {
    const current = section.rcDetails[key] ?? { status: '', keterangan: '' };
    const nextRcDetails: Record<RcDocKey, typeof current> = {
      ...section.rcDetails,
      [key]: {
        ...current,
        [field]: value,
      },
    };
    onChange({
      ...section,
      rcDetails: nextRcDetails,
      ...(field === 'customLabel'
        ? { readiness: deriveReadinessFromRcTable(nextRcDetails, baseReadiness, customItems) }
        : {}),
    });
  };

  const handleCustomFlagToggle = (id: string, flag: 'ada' | 'kurang' | 'sesuai') => {
    const nextCustom = customItems.map((item) => {
      if (item.id !== id) return item;
      const currentFlags = getRcChecklistFlags(item);
      const nextFlags = {
        ...currentFlags,
        [flag]: !currentFlags[flag],
      };
      return {
        ...item,
        ...nextFlags,
        status: formatRcChecklistSummary(nextFlags),
      };
    });
    onChange({
      ...section,
      customRcItems: nextCustom,
      readiness: deriveReadinessFromRcTable(section.rcDetails, baseReadiness, nextCustom),
    });
  };

  const handleCustomFieldChange = (
    id: string,
    field: 'namaDokumen' | 'acuanStandar' | 'keterangan',
    value: string
  ) => {
    const nextCustom = customItems.map((item) =>
      item.id === id ? { ...item, [field]: value } : item
    );
    onChange({
      ...section,
      customRcItems: nextCustom,
      ...(field === 'namaDokumen'
        ? { readiness: deriveReadinessFromRcTable(section.rcDetails, baseReadiness, nextCustom) }
        : {}),
    });
  };

  const handleDeleteCustom = (id: string) => {
    const nextCustom = customItems.filter((item) => item.id !== id);
    onChange({
      ...section,
      customRcItems: nextCustom,
      readiness: deriveReadinessFromRcTable(section.rcDetails, baseReadiness, nextCustom),
    });
  };

  const handleAddCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nama = newNama.trim();
    if (!nama) {
      setFormError('Nama dokumen RC tambahan wajib diisi.');
      return;
    }
    const flags = { ada: newAda, kurang: newKurang, sesuai: newSesuai };
    const newItem: CustomRcDocumentEntry = {
      id: `add-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      namaDokumen: nama.slice(0, 200),
      acuanStandar: newAcuan.trim().slice(0, 240),
      ...flags,
      status: formatRcChecklistSummary(flags),
      keterangan: newKeterangan.trim().slice(0, 600),
    };
    const nextCustom = [...customItems, newItem];
    onChange({
      ...section,
      customRcItems: nextCustom,
      readiness: deriveReadinessFromRcTable(section.rcDetails, baseReadiness, nextCustom),
    });
    setNewNama('');
    setNewAcuan('');
    setNewAda(true);
    setNewKurang(false);
    setNewSesuai(false);
    setNewKeterangan('');
    setFormError(null);
    setShowAddCustom(false);
  };

  const handleScoreChange = (raw: string) => {
    // Allow digits with comma (or dot converted to comma) for Indonesian decimal input
    const sanitized = raw.replace(/\./g, ',').replace(/[^0-9,]/g, '');
    const parts = sanitized.split(',');
    const normalized =
      parts.length > 1 ? `${parts[0]},${parts.slice(1).join('').slice(0, 2)}` : parts[0];

    setScoreDraft(normalized);

    if (normalized === '' || normalized === ',') {
      onChange({ ...section, skorRc: undefined });
      return;
    }
    const numericCandidate = normalized.endsWith(',')
      ? normalized.slice(0, -1)
      : normalized.replace(',', '.');
    const num = Number(numericCandidate);
    if (Number.isFinite(num)) {
      onChange({
        ...section,
        skorRc: Math.min(100, Math.max(0, Number(num.toFixed(2)))),
      });
    }
  };

  const handleScoreBlur = () => {
    setIsScoreFocused(false);
    const cleaned = scoreDraft.trim().replace(',', '.');
    if (cleaned === '' || cleaned === '.') {
      setScoreDraft('');
      if (section.skorRc !== undefined) {
        onChange({ ...section, skorRc: undefined });
      }
      return;
    }
    const num = Number(cleaned);
    if (Number.isFinite(num)) {
      const clamped = Math.min(100, Math.max(0, Number(num.toFixed(2))));
      setScoreDraft(formatScoreComma(clamped));
      if (clamped !== section.skorRc) {
        onChange({ ...section, skorRc: clamped });
      }
    } else {
      setScoreDraft(formatScoreComma(section.skorRc));
    }
  };

  return (
    <div className="border-2 border-[#061459]/25 rounded-2xl overflow-hidden bg-white shadow-xs">
      {/* Header Kegiatan Tambahan */}
      <div className="px-4 py-3 bg-[#061459] text-white border-b-2 border-[#E89611] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <span className="px-2 py-0.5 rounded bg-[#E89611] text-[#051044] text-[10px] font-bold uppercase tracking-wide shrink-0">
            Kegiatan {sectionNumber}
          </span>
          {canEdit ? (
            <input
              type="text"
              value={section.namaKegiatan}
              onChange={(e) => onChange({ ...section, namaKegiatan: e.target.value })}
              placeholder={`Nama Usulan Kegiatan ${sectionNumber}`}
              aria-label={`Nama Usulan Kegiatan ${sectionNumber}`}
              className="flex-1 min-w-[200px] px-2.5 py-1 text-xs font-semibold text-white bg-white/10 border border-white/25 rounded-lg placeholder:text-indigo-200 focus:outline-none focus:bg-white focus:text-[#061459] print:hidden"
            />
          ) : null}
          <span
            className={`text-xs font-bold text-white truncate ${
              canEdit ? 'hidden print:inline' : ''
            }`}
          >
            {section.namaKegiatan || `Usulan Kegiatan ${sectionNumber}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-lg px-2.5 py-1 text-[11px]">
            <span className="text-indigo-100 font-medium">Skor RC:</span>
            {canEdit ? (
              <input
                type="text"
                inputMode="decimal"
                value={scoreDraft}
                onFocus={() => setIsScoreFocused(true)}
                onChange={(e) => handleScoreChange(e.target.value)}
                onBlur={handleScoreBlur}
                placeholder="0,0"
                aria-label={`Skor RC Kegiatan ${sectionNumber}`}
                className="w-14 px-1.5 py-0.5 text-center font-mono font-bold text-[#051044] bg-white rounded text-[11px] focus:outline-none print:hidden"
              />
            ) : null}
            <span
              className={`font-mono font-bold text-[#FDE68A] ${
                canEdit ? 'hidden print:inline' : ''
              }`}
            >
              {section.skorRc !== undefined ? `${formatScoreComma(section.skorRc)}%` : '—'}
            </span>
            {canEdit && <span className="text-[#FDE68A] font-bold print:hidden">%</span>}
          </div>

          {canEdit && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-rose-100 bg-rose-600/30 hover:bg-rose-600/60 border border-rose-300/40 rounded-lg cursor-pointer print:hidden"
              title="Hapus Detail Status RC kegiatan ini"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus</span>
            </button>
          )}

          {canEdit && confirmDelete && (
            <div className="inline-flex items-center gap-1.5 bg-rose-900/80 border border-rose-300/60 px-2 py-1 rounded-lg print:hidden">
              <span className="text-[10px] text-rose-100 font-medium">Hapus tabel?</span>
              <button
                type="button"
                onClick={() => onDelete(section.id)}
                className="px-2 py-0.5 text-[10px] font-bold bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2 py-0.5 text-[10px] font-medium bg-white/15 hover:bg-white/25 text-white rounded cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Rekapitulasi RC & Link Google Drive (sama seperti Kegiatan 1) */}
      <div className="p-3.5 sm:p-4 border-b border-[#C7D3E8] bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
          <label className="block text-[11px] font-medium text-slate-500">
            Status Verifikasi / Matriks
          </label>
          {canEdit ? (
            <input
              type="text"
              value={section.statusManual ?? ''}
              onChange={(e) => onChange({ ...section, statusManual: e.target.value })}
              placeholder="Contoh: Terverifikasi / Revisi RC"
              className="mt-1 w-full px-2.5 py-1.5 text-xs font-semibold text-[#061459] bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
            />
          ) : null}
          <div
            className={`mt-0.5 text-xs font-bold text-[#061459] ${
              canEdit ? 'hidden print:block' : ''
            }`}
          >
            {(section.statusManual ?? '').trim() || '—'}
          </div>
        </div>

        <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
          <label className="block text-[11px] font-medium text-slate-500">
            Pembahasan dengan BPBPK NTB
          </label>
          {canEdit ? (
            <div className="mt-1 flex items-center bg-white border border-[#C7D3E8] rounded-lg px-2.5 py-1.5 focus-within:ring-1 focus-within:ring-[#061459] print:hidden">
              <input
                type="text"
                inputMode="numeric"
                value={String(section.jumlahPembahasanBpbpk ?? 0)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, '');
                  const val = digits === '' ? 0 : Math.min(999, Math.max(0, Number(digits)));
                  onChange({ ...section, jumlahPembahasanBpbpk: val });
                }}
                placeholder="0"
                className="w-full font-mono text-xs font-bold tabular-nums text-[#061459] bg-transparent focus:outline-none"
              />
              <span className="text-[11px] text-slate-500 ml-1.5 select-none">Kali</span>
            </div>
          ) : null}
          <div
            className={`mt-0.5 font-mono text-xs font-bold text-[#061459] tabular-nums ${
              canEdit ? 'hidden print:block' : ''
            }`}
          >
            {section.jumlahPembahasanBpbpk ?? 0} Kali Pembahasan
          </div>
        </div>

        <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
          <div className="text-[11px] font-medium text-slate-500">
            Kelengkapan Dokumen RC
          </div>
          <div className="mt-1.5 text-xs font-bold text-slate-800 font-mono tabular-nums">
            Ada {checklistSummary.ada}/{checklistSummary.total} · Sesuai{' '}
            {checklistSummary.sesuai}/{checklistSummary.total} · Kurang{' '}
            {checklistSummary.kurang}/{checklistSummary.total}
          </div>
        </div>

        <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-slate-500">
              Tautan Berkas / Data RC (Google Drive)
            </label>
            {safeLinkHref && (
              <a
                href={safeLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-700 hover:underline shrink-0 print:hidden"
              >
                <span>Buka</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          {canEdit ? (
            <input
              type="text"
              value={section.linkDataRc ?? ''}
              onChange={(e) => onChange({ ...section, linkDataRc: e.target.value })}
              placeholder="https://drive.google.com/..."
              className="mt-1 w-full px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-[#C7D3E8] rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
            />
          ) : null}
          <div
            className={`mt-0.5 text-xs ${
              canEdit ? 'hidden print:block' : ''
            }`}
          >
            {safeLinkHref ? (
              <a
                href={safeLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline max-w-full"
                title={section.linkDataRc}
              >
                <span className="truncate">Buka Link Google Drive / Data RC</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (section.linkDataRc ?? '').trim() ? (
              <span className="font-medium text-slate-700 truncate block">
                {(section.linkDataRc ?? '').trim()}
              </span>
            ) : (
              <span className="text-slate-400">Belum diisi</span>
            )}
          </div>
        </div>
      </div>

      {/* Tabel 8 Kolom Detail Status RC */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#EEF2FA] border-b border-[#C7D3E8] text-[#061459]">
              <th className="py-2 px-2.5 text-center font-bold border-r border-[#C7D3E8] w-10">
                No
              </th>
              <th className="py-2 px-3 text-left font-bold border-r border-[#C7D3E8] w-[22%]">
                Dokumen Readiness Criteria
              </th>
              <th className="py-2 px-3 text-left font-bold border-r border-[#C7D3E8] w-[22%]">
                Acuan / Standar Kelengkapan
              </th>
              <th className="py-2 px-2 text-center font-bold border-r border-[#C7D3E8] w-12">
                Ada
              </th>
              <th className="py-2 px-2 text-center font-bold border-r border-[#C7D3E8] w-14">
                Kurang
              </th>
              <th className="py-2 px-2 text-center font-bold border-r border-[#C7D3E8] w-14">
                Sesuai
              </th>
              <th className="py-2 px-2.5 text-center font-bold border-r border-[#C7D3E8] w-[14%]">
                Status Detail
              </th>
              <th className="py-2 px-3 text-left font-bold">
                Keterangan &amp; Catatan Verifikasi Lengkap
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C7D3E8] text-slate-700">
            {KEMENPU_RC_ROWS.map((row, idx) => {
              const entry = section.rcDetails[row.key] ?? { status: '', keterangan: '' };
              const flags = getRcChecklistFlags(entry);
              const statusMeta = getRowStatusMeta(flags);
              const docLabel = entry.customLabel || row.defaultLabel;
              return (
                <tr key={`${section.id}-${row.key}`} className="hover:bg-[#F8FAFE]">
                  <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center font-mono font-semibold text-slate-500 align-top">
                    {idx + 1}
                  </td>
                  <td className="py-2.5 px-3 border-r border-[#C7D3E8] align-top">
                    {row.key === 'lainnya' && canEdit ? (
                      <>
                        <input
                          type="text"
                          value={entry.customLabel ?? row.defaultLabel}
                          onChange={(e) =>
                            handleCellChange('lainnya', 'customLabel', e.target.value)
                          }
                          placeholder="Lainnya (silakan tambahkan)"
                          className="w-full px-2 py-1 text-xs font-semibold text-[#061459] bg-white border border-[#C7D3E8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
                        />
                        <div className="hidden print:block font-semibold text-[#061459]">
                          {docLabel}
                        </div>
                      </>
                    ) : (
                      <div className="font-semibold text-[#061459]">{docLabel}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 border-r border-[#C7D3E8] text-[11px] text-slate-600 align-top leading-relaxed">
                    {row.placeholderNote}
                  </td>
                  {(
                    [
                      { key: 'ada', label: 'Ada', accent: 'text-emerald-700 accent-emerald-700' },
                      { key: 'kurang', label: 'Kurang', accent: 'text-amber-700 accent-amber-600' },
                      { key: 'sesuai', label: 'Sesuai', accent: 'text-blue-700 accent-blue-700' },
                    ] as const
                  ).map((col) => (
                    <td
                      key={col.key}
                      className="py-2.5 px-2 border-r border-[#C7D3E8] text-center align-top"
                    >
                      {canEdit ? (
                        <>
                          <input
                            type="checkbox"
                            checked={flags[col.key]}
                            onChange={() => handleToggleFlag(row.key, col.key)}
                            aria-label={`${col.label} ${docLabel} Kegiatan ${sectionNumber}`}
                            className={`w-4 h-4 rounded border-slate-300 cursor-pointer print:hidden ${col.accent}`}
                          />
                          <span className={`hidden print:inline font-bold ${col.accent}`}>
                            {flags[col.key] ? '✓' : '—'}
                          </span>
                        </>
                      ) : (
                        <span className={`font-bold ${col.accent}`}>
                          {flags[col.key] ? '✓' : '—'}
                        </span>
                      )}
                    </td>
                  ))}
                  <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center align-top">
                    <span
                      className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    {canEdit ? (
                      <InlineFormattedCellEditor
                        value={entry.keterangan}
                        onChange={(nextVal) =>
                          handleCellChange(row.key, 'keterangan', nextVal)
                        }
                        ariaLabel={`Keterangan ${docLabel} Kegiatan ${sectionNumber}`}
                        placeholder="Tambahkan keterangan / status verifikasi..."
                      />
                    ) : (
                      <div className="text-[11px] text-slate-700 leading-relaxed">
                        {entry.keterangan?.trim()
                          ? renderInlineFormattedText(entry.keterangan)
                          : 'Belum ada keterangan tambahan.'}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}

            {customItems.map((item, customIdx) => {
              const flags = getRcChecklistFlags(item);
              const statusMeta = getRowStatusMeta(flags);
              return (
                <tr key={item.id} className="bg-[#F8FAFE]/70 hover:bg-[#EEF2FA]/50">
                  <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center font-mono font-semibold text-[#061459] align-top">
                    {KEMENPU_RC_ROWS.length + customIdx + 1}
                  </td>
                  <td className="py-2.5 px-3 border-r border-[#C7D3E8] align-top">
                    {canEdit ? (
                      <>
                        <input
                          type="text"
                          value={item.namaDokumen}
                          onChange={(e) =>
                            handleCustomFieldChange(item.id, 'namaDokumen', e.target.value)
                          }
                          className="w-full px-2 py-1 text-xs font-semibold text-[#061459] bg-white border border-[#C7D3E8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
                        />
                        <div className="hidden print:block font-semibold text-[#061459]">
                          {item.namaDokumen}
                        </div>
                      </>
                    ) : (
                      <div className="font-semibold text-[#061459]">{item.namaDokumen}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 border-r border-[#C7D3E8] align-top">
                    {canEdit ? (
                      <>
                        <input
                          type="text"
                          value={item.acuanStandar ?? ''}
                          onChange={(e) =>
                            handleCustomFieldChange(item.id, 'acuanStandar', e.target.value)
                          }
                          placeholder="Acuan / standar..."
                          className="w-full px-2 py-1 text-[11px] text-slate-700 bg-white border border-[#C7D3E8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
                        />
                        <div className="hidden print:block text-[11px] text-slate-600">
                          {item.acuanStandar ||
                            'Dokumen pendukung tambahan sesuai kebutuhan verifikasi.'}
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-slate-600">
                        {item.acuanStandar ||
                          'Dokumen pendukung tambahan sesuai kebutuhan verifikasi.'}
                      </div>
                    )}
                  </td>
                  {(
                    [
                      { key: 'ada', accent: 'text-emerald-700 accent-emerald-700' },
                      { key: 'kurang', accent: 'text-amber-700 accent-amber-600' },
                      { key: 'sesuai', accent: 'text-blue-700 accent-blue-700' },
                    ] as const
                  ).map((col) => (
                    <td
                      key={col.key}
                      className="py-2.5 px-2 border-r border-[#C7D3E8] text-center align-top"
                    >
                      {canEdit ? (
                        <input
                          type="checkbox"
                          checked={flags[col.key]}
                          onChange={() => handleCustomFlagToggle(item.id, col.key)}
                          className={`w-4 h-4 rounded border-slate-300 cursor-pointer print:hidden ${col.accent}`}
                        />
                      ) : (
                        <span className={`font-bold ${col.accent}`}>
                          {flags[col.key] ? '✓' : '—'}
                        </span>
                      )}
                    </td>
                  ))}
                  <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center align-top">
                    <span
                      className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <div className="flex items-start gap-1.5">
                      {canEdit ? (
                        <>
                          <InlineFormattedCellEditor
                            className="flex-1"
                            value={item.keterangan}
                            onChange={(nextVal) =>
                              handleCustomFieldChange(item.id, 'keterangan', nextVal)
                            }
                            ariaLabel={`Keterangan ${item.namaDokumen} Kegiatan ${sectionNumber}`}
                            placeholder="Catatan verifikasi..."
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteCustom(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer shrink-0 print:hidden"
                            title="Hapus baris dokumen ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <div className="text-[11px] text-slate-700 leading-relaxed">
                          {item.keterangan?.trim()
                            ? renderInlineFormattedText(item.keterangan)
                            : 'Belum ada keterangan tambahan.'}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tambah Isian Baru Dokumen RC di dalam kegiatan tambahan */}
      {canEdit && (
        <div className="p-3 bg-[#F8FAFE] border-t border-[#C7D3E8] print:hidden">
          {!showAddCustom ? (
            <button
              type="button"
              onClick={() => setShowAddCustom(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Baris Dokumen RC (Kegiatan {sectionNumber})</span>
            </button>
          ) : (
            <form onSubmit={handleAddCustomSubmit} className="space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newNama}
                  onChange={(e) => {
                    setNewNama(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Nama Dokumen RC Tambahan *"
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:border-[#061459]"
                />
                <input
                  type="text"
                  value={newAcuan}
                  onChange={(e) => setNewAcuan(e.target.value)}
                  placeholder="Acuan / Standar Kelengkapan (Opsional)"
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:border-[#061459]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-emerald-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newAda}
                    onChange={(e) => setNewAda(e.target.checked)}
                    className="accent-emerald-700"
                  />
                  Ada
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-amber-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newKurang}
                    onChange={(e) => setNewKurang(e.target.checked)}
                    className="accent-amber-600"
                  />
                  Kurang
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-blue-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newSesuai}
                    onChange={(e) => setNewSesuai(e.target.checked)}
                    className="accent-blue-700"
                  />
                  Sesuai
                </label>
                <input
                  type="text"
                  value={newKeterangan}
                  onChange={(e) => setNewKeterangan(e.target.value)}
                  placeholder="Keterangan / catatan verifikasi..."
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:border-[#061459]"
                />
              </div>
              {formError && (
                <div className="text-[11px] text-rose-700 font-medium">{formError}</div>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCustom(false);
                    setFormError(null);
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-[#C7D3E8] rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Tambahkan
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Indikator Inti Readiness Criteria (RC) & Catatan Teknis Verifikasi Balai — Kegiatan 2+ */}
      <div className="p-3.5 sm:p-4 bg-white border-t border-[#C7D3E8] grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <div className="lg:col-span-7 border border-[#C7D3E8] rounded-xl p-3 bg-[#F8FAFE]">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#E89611] text-[#051044] text-[10px] font-bold shrink-0">
              Kegiatan {sectionNumber}
            </span>
            <span className="text-xs font-bold text-[#061459]">
              {CORE_READINESS_META.filter(
                (item) => !item.airMinumOnly || sektor === SektorCiptaKarya.AIR_MINUM
              ).length}{' '}
              Indikator Inti Readiness Criteria (RC)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {CORE_READINESS_META.filter(
              (item) => !item.airMinumOnly || sektor === SektorCiptaKarya.AIR_MINUM
            ).map((item) => {
              const checked = Boolean(syncedReadiness[item.key]);
              const content = (
                <div className="flex items-start gap-2 text-left">
                  {checked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.desc}</div>
                  </div>
                </div>
              );

              if (canEdit) {
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      const nextChecked = !checked;
                      const synced = syncRcEntryFromReadinessToggle(
                        section.rcDetails,
                        customItems,
                        item.key,
                        nextChecked
                      );
                      onChange({
                        ...section,
                        rcDetails: synced.rcDetails,
                        customRcItems: synced.customRcItems,
                        readiness: deriveReadinessFromRcTable(
                          synced.rcDetails,
                          {
                            ...syncedReadiness,
                            [item.key]: nextChecked,
                          },
                          synced.customRcItems
                        ),
                      });
                    }}
                    className="p-2 rounded-lg bg-white border border-[#C7D3E8] hover:border-[#061459] transition-colors cursor-pointer text-left"
                  >
                    {content}
                  </button>
                );
              }

              return (
                <div key={item.key} className="p-2 rounded-lg bg-white border border-[#C7D3E8]">
                  {content}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 border border-[#C7D3E8] rounded-xl p-3 bg-[#F8FAFE] flex flex-col justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#E89611] text-[#051044] text-[10px] font-bold shrink-0">
                Kegiatan {sectionNumber}
              </span>
              <span className="text-xs font-bold text-[#061459]">
                Catatan Teknis &amp; Tindak Lanjut Verifikasi Balai
              </span>
            </div>
            {canEdit ? (
              <>
                <textarea
                  rows={4}
                  value={section.catatanTeknis ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...section,
                      catatanTeknis: e.target.value,
                    })
                  }
                  placeholder={`Isi catatan teknis, progres lahan, DED, atau tindak lanjut verifikasi balai untuk Kegiatan ${sectionNumber}...`}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
                />
                <p className="hidden print:block text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {section.catatanTeknis?.trim() ||
                    'Belum ada catatan teknis tambahan untuk kegiatan ini.'}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                {section.catatanTeknis?.trim() ||
                  'Belum ada catatan teknis tambahan untuk kegiatan ini.'}
              </p>
            )}
          </div>

          {canEdit && onSave && (
            <div className="pt-2 border-t border-[#D7E0F0] flex flex-wrap items-center justify-between gap-2 print:hidden">
              <span className="text-[11px] text-slate-500">
                Perubahan Detail RC tersimpan otomatis.
              </span>
              <button
                type="button"
                onClick={onSave}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap ml-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Perubahan Detail RC</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
