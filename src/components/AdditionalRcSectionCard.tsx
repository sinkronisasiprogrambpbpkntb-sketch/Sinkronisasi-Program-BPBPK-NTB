import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  FileCheck2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  createEmptyRcTable,
  deriveReadinessFromRcTable,
  formatRcChecklistSummary,
  formatSkorRc,
  getRcChecklistFlags,
  getReadinessScore,
  KEMENPU_RC_ROWS,
  syncRcEntryFromReadinessToggle,
  tryParseNumberFlexible,
} from '../data/initialProposals';
import {
  AdditionalRcSection,
  CustomRcDocumentEntry,
  RcDocKey,
  RcDocumentEntry,
  ReadinessCriteria,
  SektorCiptaKarya,
} from '../types/ciptaKarya';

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
    label: 'Lembaga Pengelola',
    desc: 'Surat Minat & Komitmen Pemda / UPTD / BUMD',
  },
  {
    key: 'ipsda',
    label: 'Izin Pemanfaatan Air Baku (IPSDA)',
    desc: 'Izin Pengambilan & Pemanfaatan Air Baku (khusus Air Minum)',
    airMinumOnly: true,
  },
];

function getRcRowStatusMeta(flags: { ada: boolean; kurang: boolean; sesuai: boolean }): {
  label: string;
  badgeClass: string;
} {
  if (flags.sesuai && !flags.kurang) {
    return {
      label: 'Sesuai & Lengkap',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (flags.ada && flags.kurang) {
    return {
      label: 'Ada · Perlu Dilengkapi',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (flags.kurang) {
    return {
      label: 'Kurang / Revisi',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (flags.ada) {
    return {
      label: 'Ada (Dalam Reviu)',
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    };
  }
  return {
    label: 'Belum Tersedia',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  };
}

function getSafeExternalUrl(rawLink?: string): string | null {
  const trimmed = (rawLink ?? '').trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed) || /\s/.test(trimmed)) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes('.')) return `https://${trimmed}`;
  return null;
}

function ensureFullRcTable(
  raw?: Partial<Record<RcDocKey, RcDocumentEntry>>
): Record<RcDocKey, RcDocumentEntry> {
  const empty = createEmptyRcTable();
  return {
    rencanaInduk: { ...empty.rencanaInduk, ...(raw?.rencanaInduk ?? {}) },
    fsDedRab: { ...empty.fsDedRab, ...(raw?.fsDedRab ?? {}) },
    suratMinatKepalaDaerah: {
      ...empty.suratMinatKepalaDaerah,
      ...(raw?.suratMinatKepalaDaerah ?? {}),
    },
    sertifikatLahan: { ...empty.sertifikatLahan, ...(raw?.sertifikatLahan ?? {}) },
    dokumenLingkungan: { ...empty.dokumenLingkungan, ...(raw?.dokumenLingkungan ?? {}) },
    lainnya: {
      ...empty.lainnya,
      ...(raw?.lainnya ?? {}),
      customLabel: raw?.lainnya?.customLabel ?? empty.lainnya.customLabel,
    },
  };
}

interface AdditionalRcSectionCardProps {
  section: AdditionalRcSection;
  kegiatanNumber: number; // 2, 3, 4, ...
  sektor: SektorCiptaKarya;
  canEdit: boolean;
  onChange: (nextSection: AdditionalRcSection) => void;
  onSave?: (nextSection: AdditionalRcSection) => void;
  onDelete?: () => void;
}

export const AdditionalRcSectionCard: React.FC<AdditionalRcSectionCardProps> = ({
  section,
  kegiatanNumber,
  sektor,
  canEdit,
  onChange,
  onSave,
  onDelete,
}) => {
  const rcTable = useMemo(() => ensureFullRcTable(section.rcDetails), [section.rcDetails]);
  const customRcItems = useMemo(() => section.customRcItems ?? [], [section.customRcItems]);

  const readiness = useMemo<ReadinessCriteria>(() => {
    const base: ReadinessCriteria = {
      dokumenPerencanaan: Boolean(section.readiness?.dokumenPerencanaan),
      dedRab: Boolean(section.readiness?.dedRab),
      kesiapanLahan: Boolean(section.readiness?.kesiapanLahan),
      dokumenLingkungan: Boolean(section.readiness?.dokumenLingkungan),
      lembagaPengelola: Boolean(section.readiness?.lembagaPengelola),
      ...(sektor === SektorCiptaKarya.AIR_MINUM || section.readiness?.ipsda !== undefined
        ? { ipsda: Boolean(section.readiness?.ipsda) }
        : {}),
    };
    return deriveReadinessFromRcTable(rcTable, base, customRcItems);
  }, [rcTable, customRcItems, section.readiness, sektor]);

  const computedScore = useMemo(
    () => getReadinessScore(readiness, section.skorRc, sektor).percentage,
    [readiness, section.skorRc, sektor]
  );

  const [skorDraft, setSkorDraft] = useState<string>(() => formatSkorRc(computedScore));
  const [showNewDocForm, setShowNewDocForm] = useState<boolean>(false);
  const [newNama, setNewNama] = useState<string>('');
  const [newAcuan, setNewAcuan] = useState<string>('');
  const [newAda, setNewAda] = useState<boolean>(true);
  const [newKurang, setNewKurang] = useState<boolean>(false);
  const [newSesuai, setNewSesuai] = useState<boolean>(false);
  const [newKeterangan, setNewKeterangan] = useState<string>('');
  const [newError, setNewError] = useState<string | null>(null);

  useEffect(() => {
    setSkorDraft(formatSkorRc(computedScore));
  }, [section.id, section.skorRc, computedScore]);

  const visibleCoreItems = useMemo(
    () => CORE_READINESS_META.filter((item) => !item.airMinumOnly || sektor === SektorCiptaKarya.AIR_MINUM),
    [sektor]
  );

  const checklistSummary = useMemo(() => {
    let ada = 0;
    let kurang = 0;
    let sesuai = 0;
    KEMENPU_RC_ROWS.forEach((row) => {
      const f = getRcChecklistFlags(rcTable[row.key]);
      if (f.ada) ada += 1;
      if (f.kurang) kurang += 1;
      if (f.sesuai) sesuai += 1;
    });
    customRcItems.forEach((item) => {
      const f = getRcChecklistFlags(item);
      if (f.ada) ada += 1;
      if (f.kurang) kurang += 1;
      if (f.sesuai) sesuai += 1;
    });
    return { ada, kurang, sesuai, total: KEMENPU_RC_ROWS.length + customRcItems.length };
  }, [rcTable, customRcItems]);

  const safeLinkHref = getSafeExternalUrl(section.linkDataRc);

  const emitUpdate = (patch: Partial<AdditionalRcSection>) => {
    const nextRcDetails = (patch.rcDetails as Record<RcDocKey, RcDocumentEntry>) ?? rcTable;
    const nextCustomItems = patch.customRcItems ?? customRcItems;
    const baseReadiness = patch.readiness ?? readiness;
    const syncedReadiness = deriveReadinessFromRcTable(nextRcDetails, baseReadiness, nextCustomItems);
    onChange({
      ...section,
      ...patch,
      rcDetails: nextRcDetails,
      customRcItems: nextCustomItems,
      readiness: syncedReadiness,
    });
  };

  const handleScoreChange = (raw: string) => {
    setSkorDraft(raw);
    const parsed = tryParseNumberFlexible(raw);
    if (parsed !== null && parsed >= 0 && parsed <= 100) {
      const clamped = Math.min(100, Math.max(0, Number(parsed.toFixed(1))));
      emitUpdate({ skorRc: clamped });
    }
  };

  const handleScoreBlurFormat = () => {
    const parsed = tryParseNumberFlexible(skorDraft);
    if (parsed !== null) {
      const clamped = Math.min(100, Math.max(0, Number(parsed.toFixed(1))));
      setSkorDraft(formatSkorRc(clamped));
      emitUpdate({ skorRc: clamped });
    } else {
      setSkorDraft(formatSkorRc(computedScore));
    }
  };

  const handleRcFlagToggle = (key: RcDocKey, flag: 'ada' | 'kurang' | 'sesuai') => {
    const current = rcTable[key] ?? { status: '', keterangan: '' };
    const currentFlags = getRcChecklistFlags(current);
    const nextFlags = { ...currentFlags, [flag]: !currentFlags[flag] };
    const nextRcDetails: Record<RcDocKey, RcDocumentEntry> = {
      ...rcTable,
      [key]: {
        ...current,
        ...nextFlags,
        status: formatRcChecklistSummary(nextFlags),
      },
    };
    emitUpdate({ rcDetails: nextRcDetails });
  };

  const handleRcCellChange = (
    key: RcDocKey,
    field: 'keterangan' | 'customLabel',
    value: string
  ) => {
    emitUpdate({
      rcDetails: {
        ...rcTable,
        [key]: {
          ...rcTable[key],
          [field]: value,
        },
      },
    });
  };

  const handleToggleCoreIndicator = (key: keyof ReadinessCriteria) => {
    const nextVal = !Boolean(readiness[key]);
    const { nextRcDetails, nextCustomRcItems } = syncRcEntryFromReadinessToggle(
      rcTable,
      customRcItems,
      key,
      nextVal
    );
    emitUpdate({
      rcDetails: nextRcDetails,
      customRcItems: nextCustomRcItems,
      readiness: {
        ...readiness,
        [key]: nextVal,
      },
    });
  };

  const handleCustomFieldChange = (
    id: string,
    field: 'namaDokumen' | 'acuanStandar' | 'keterangan',
    value: string
  ) => {
    emitUpdate({
      customRcItems: customRcItems.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    });
  };

  const handleCustomFlagToggle = (id: string, flag: 'ada' | 'kurang' | 'sesuai') => {
    emitUpdate({
      customRcItems: customRcItems.map((item) => {
        if (item.id !== id) return item;
        const f = getRcChecklistFlags(item);
        const nextFlags = { ...f, [flag]: !f[flag] };
        return {
          ...item,
          ...nextFlags,
          status: formatRcChecklistSummary(nextFlags),
        };
      }),
    });
  };

  const handleRemoveCustomItem = (id: string) => {
    emitUpdate({
      customRcItems: customRcItems.filter((item) => item.id !== id),
    });
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newNama.trim().slice(0, 200);
    if (!cleanName) {
      setNewError('Nama dokumen Readiness Criteria wajib diisi.');
      return;
    }
    const flags = { ada: newAda, kurang: newKurang, sesuai: newSesuai };
    const nextItem: CustomRcDocumentEntry = {
      id: `rc-keg${kegiatanNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      namaDokumen: cleanName,
      acuanStandar: newAcuan.trim().slice(0, 240),
      ...flags,
      status: formatRcChecklistSummary(flags),
      keterangan: newKeterangan.trim().slice(0, 600),
    };
    emitUpdate({ customRcItems: [...customRcItems, nextItem] });
    setNewNama('');
    setNewAcuan('');
    setNewAda(true);
    setNewKurang(false);
    setNewSesuai(false);
    setNewKeterangan('');
    setNewError(null);
    setShowNewDocForm(false);
  };

  const buildCurrentSectionForSave = (): AdditionalRcSection => {
    const parsedScore = tryParseNumberFlexible(skorDraft);
    const nextSkor =
      parsedScore !== null && parsedScore >= 0 && parsedScore <= 100
        ? Math.min(100, Math.max(0, Number(parsedScore.toFixed(1))))
        : section.skorRc;
    return {
      ...section,
      namaKegiatan: section.namaKegiatan.trim() || `Kegiatan ${kegiatanNumber}`,
      statusManual: (section.statusManual ?? '').trim(),
      linkDataRc: (section.linkDataRc ?? '').trim(),
      ...(typeof nextSkor === 'number' ? { skorRc: nextSkor } : {}),
      rcDetails: rcTable,
      customRcItems,
      readiness,
      catatanTeknis: section.catatanTeknis ?? '',
    };
  };

  return (
    <div className="border-2 border-[#061459]/25 rounded-2xl bg-white overflow-hidden">
      {/* Header Kegiatan 2+ */}
      <div className="px-4 py-3 bg-[#EEF2FA] border-b border-[#C7D3E8] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#061459] text-white text-[11px] font-bold uppercase tracking-wide shrink-0">
            <FileCheck2 className="w-3.5 h-3.5 text-[#E89611]" />
            <span>Kegiatan {kegiatanNumber}</span>
          </span>

          {canEdit ? (
            <input
              type="text"
              value={section.namaKegiatan}
              onChange={(e) => emitUpdate({ namaKegiatan: e.target.value })}
              placeholder={`Isi nama Kegiatan ${kegiatanNumber}...`}
              aria-label={`Nama Kegiatan ${kegiatanNumber}`}
              className="min-w-[200px] flex-1 max-w-md px-2.5 py-1.5 text-xs font-bold text-[#061459] bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#061459]"
            />
          ) : (
            <h4 className="text-sm font-bold text-[#061459] truncate">
              {section.namaKegiatan || `Kegiatan ${kegiatanNumber}`}
            </h4>
          )}

          {canEdit ? (
            <div className="flex items-center bg-white border border-[#E89611] rounded-md px-2 py-1 w-24 shrink-0 focus-within:ring-2 focus-within:ring-[#E89611]/40">
              <span className="text-[10px] font-semibold text-slate-500 mr-1">Skor:</span>
              <input
                type="text"
                inputMode="decimal"
                aria-label={`Skor RC Kegiatan ${kegiatanNumber} (%)`}
                value={skorDraft}
                onChange={(e) => handleScoreChange(e.target.value)}
                onBlur={handleScoreBlurFormat}
                className="w-full text-xs font-mono font-bold tabular-nums text-right text-[#061459] bg-transparent focus:outline-none"
              />
              <span className="text-[11px] font-mono text-slate-500 ml-0.5">%</span>
            </div>
          ) : (
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#E89611] text-[#051044] shrink-0">
              Skor RC: {formatSkorRc(computedScore)}%
            </span>
          )}

          <span className="font-mono text-[11px] text-[#061459] bg-white px-2 py-0.5 rounded border border-[#C7D3E8] shrink-0">
            {checklistSummary.total} Dokumen RC
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {canEdit && onSave && (
            <button
              type="button"
              onClick={() => onSave(buildCurrentSectionForSave())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Kegiatan {kegiatanNumber}</span>
            </button>
          )}
          {canEdit && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              title={`Hapus Kegiatan ${kegiatanNumber}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Metadata Verifikasi RC Kegiatan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
            <label className="block text-[11px] font-medium text-slate-500">
              Status Verifikasi / Matriks
            </label>
            {canEdit ? (
              <input
                type="text"
                value={section.statusManual ?? ''}
                onChange={(e) => emitUpdate({ statusManual: e.target.value })}
                placeholder="Isi status verifikasi..."
                className="mt-1 w-full px-2.5 py-1.5 text-xs font-semibold text-[#061459] bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#061459]"
              />
            ) : (
              <div className="mt-0.5 text-xs font-bold text-[#061459]">
                {section.statusManual?.trim() || 'Belum diisi'}
              </div>
            )}
          </div>

          <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
            <label className="block text-[11px] font-medium text-slate-500">
              Pembahasan dengan BPBPK NTB
            </label>
            {canEdit ? (
              <div className="mt-1 flex items-center bg-white border border-[#C7D3E8] rounded-lg px-2.5 py-1.5 focus-within:ring-1 focus-within:ring-[#061459]">
                <input
                  type="text"
                  inputMode="numeric"
                  value={String(section.jumlahPembahasanBpbpk ?? 0)}
                  onChange={(e) => {
                    const parsed = tryParseNumberFlexible(e.target.value);
                    emitUpdate({
                      jumlahPembahasanBpbpk:
                        parsed !== null && Number.isFinite(parsed)
                          ? Math.min(999, Math.max(0, Math.round(parsed)))
                          : 0,
                    });
                  }}
                  placeholder="0"
                  className="w-full font-mono text-xs font-bold tabular-nums text-[#061459] bg-transparent focus:outline-none"
                />
                <span className="text-[11px] text-slate-500 ml-1.5 select-none">Kali</span>
              </div>
            ) : (
              <div className="mt-0.5 font-mono text-xs font-bold text-[#061459] tabular-nums">
                {section.jumlahPembahasanBpbpk ?? 0} Kali Pembahasan
              </div>
            )}
          </div>

          <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
            <div className="text-[11px] font-medium text-slate-500">Kelengkapan Dokumen RC</div>
            <div className="mt-1.5 text-xs font-bold text-slate-800 font-mono tabular-nums">
              Ada {checklistSummary.ada}/{checklistSummary.total} · Sesuai{' '}
              {checklistSummary.sesuai}/{checklistSummary.total} · Kurang{' '}
              {checklistSummary.kurang}/{checklistSummary.total}
            </div>
          </div>

          <div className="border border-[#C7D3E8] rounded-xl px-3.5 py-2.5 bg-[#F8FAFE]">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-slate-500">
                Tautan Berkas / Data RC
              </label>
              {safeLinkHref && (
                <a
                  href={safeLinkHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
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
                onChange={(e) => emitUpdate({ linkDataRc: e.target.value })}
                placeholder="https://drive.google.com/..."
                className="mt-1 w-full px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-[#C7D3E8] rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#061459]"
              />
            ) : (
              <div className="mt-0.5 text-xs truncate">
                {safeLinkHref ? (
                  <a
                    href={safeLinkHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                  >
                    <span className="truncate">Buka Link Data RC</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ) : section.linkDataRc?.trim() ? (
                  <span className="font-medium text-slate-700">{section.linkDataRc.trim()}</span>
                ) : (
                  <span className="text-slate-400">Belum diisi</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tabel Detail Status RC Kegiatan 2+ */}
        <div className="overflow-x-auto border border-[#C7D3E8] rounded-xl">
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
                const entry = rcTable[row.key] ?? { status: '', keterangan: '' };
                const flags = getRcChecklistFlags(entry);
                const statusMeta = getRcRowStatusMeta(flags);
                const docLabel = entry.customLabel || row.defaultLabel;
                return (
                  <tr key={`keg-${kegiatanNumber}-${row.key}`} className="hover:bg-[#F8FAFE]">
                    <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center font-mono font-semibold text-slate-500 align-top">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#C7D3E8] align-top">
                      {row.key === 'lainnya' && canEdit ? (
                        <input
                          type="text"
                          value={entry.customLabel ?? row.defaultLabel}
                          onChange={(e) => handleRcCellChange('lainnya', 'customLabel', e.target.value)}
                          placeholder="Lainnya (silakan tambahkan)"
                          className="w-full px-2 py-1 text-xs font-semibold text-[#061459] bg-white border border-[#C7D3E8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#061459]"
                        />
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
                    ).map((col) => {
                      const checked = flags[col.key];
                      return (
                        <td
                          key={`keg-${kegiatanNumber}-${row.key}-${col.key}`}
                          className="py-2.5 px-2 border-r border-[#C7D3E8] text-center align-top"
                        >
                          {canEdit ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleRcFlagToggle(row.key, col.key)}
                              aria-label={`Kegiatan ${kegiatanNumber} ${docLabel} - ${col.label}`}
                              className={`w-4 h-4 rounded border-slate-300 cursor-pointer ${col.accent}`}
                            />
                          ) : (
                            <span
                              className={`font-bold text-sm leading-none ${
                                checked ? col.accent.split(' ')[0] : 'text-slate-300'
                              }`}
                            >
                              {checked ? '✓' : '—'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center align-top">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 align-top leading-relaxed">
                      {canEdit ? (
                        <textarea
                          rows={2}
                          value={entry.keterangan}
                          onChange={(e) => handleRcCellChange(row.key, 'keterangan', e.target.value)}
                          placeholder={`Isi keterangan detail (${row.placeholderNote})...`}
                          className="w-full px-2 py-1 text-xs bg-white border border-[#C7D3E8] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#061459]"
                        />
                      ) : (
                        <div className="text-xs text-slate-700 whitespace-pre-wrap">
                          {entry.keterangan || 'Belum ada keterangan tambahan.'}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}

              {customRcItems.map((item, customIdx) => {
                const rowNumber = KEMENPU_RC_ROWS.length + customIdx + 1;
                const flags = getRcChecklistFlags(item);
                const statusMeta = getRcRowStatusMeta(flags);
                return (
                  <tr key={item.id} className="hover:bg-[#F8FAFE]">
                    <td className="py-2.5 px-2 border-r border-[#C7D3E8] text-center align-top">
                      <div className="font-mono font-semibold text-[#061459]">{rowNumber}</div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomItem(item.id)}
                          title={`Hapus dokumen "${item.namaDokumen}"`}
                          className="mt-1.5 inline-flex items-center justify-center p-1 rounded text-red-600 hover:bg-red-50 cursor-pointer print:hidden"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#C7D3E8] align-top">
                      {canEdit ? (
                        <input
                          type="text"
                          value={item.namaDokumen}
                          onChange={(e) =>
                            handleCustomFieldChange(item.id, 'namaDokumen', e.target.value)
                          }
                          placeholder="Nama Dokumen RC..."
                          className="w-full px-2 py-1 text-xs font-semibold text-[#061459] bg-white border border-[#C7D3E8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#061459]"
                        />
                      ) : (
                        <div className="font-semibold text-[#061459]">{item.namaDokumen}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#C7D3E8] align-top">
                      {canEdit ? (
                        <input
                          type="text"
                          value={item.acuanStandar ?? ''}
                          onChange={(e) =>
                            handleCustomFieldChange(item.id, 'acuanStandar', e.target.value)
                          }
                          placeholder="Acuan / standar kelengkapan..."
                          className="w-full px-2 py-1 text-[11px] text-slate-700 bg-white border border-[#C7D3E8] rounded-md focus:outline-none focus:ring-1 focus:ring-[#061459]"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-600 leading-relaxed">
                          {item.acuanStandar || 'Dokumen pendukung tambahan sesuai kebutuhan verifikasi.'}
                        </span>
                      )}
                    </td>
                    {(
                      [
                        { key: 'ada', label: 'Ada', accent: 'text-emerald-700 accent-emerald-700' },
                        { key: 'kurang', label: 'Kurang', accent: 'text-amber-700 accent-amber-600' },
                        { key: 'sesuai', label: 'Sesuai', accent: 'text-blue-700 accent-blue-700' },
                      ] as const
                    ).map((col) => {
                      const checked = flags[col.key];
                      return (
                        <td
                          key={`custom-keg${kegiatanNumber}-${item.id}-${col.key}`}
                          className="py-2.5 px-2 border-r border-[#C7D3E8] text-center align-top"
                        >
                          {canEdit ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleCustomFlagToggle(item.id, col.key)}
                              aria-label={`Kegiatan ${kegiatanNumber} ${item.namaDokumen} - ${col.label}`}
                              className={`w-4 h-4 rounded border-slate-300 cursor-pointer ${col.accent}`}
                            />
                          ) : (
                            <span
                              className={`font-bold text-sm leading-none ${
                                checked ? col.accent.split(' ')[0] : 'text-slate-300'
                              }`}
                            >
                              {checked ? '✓' : '—'}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-2.5 border-r border-[#C7D3E8] text-center align-top">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 align-top leading-relaxed">
                      {canEdit ? (
                        <textarea
                          rows={2}
                          value={item.keterangan}
                          onChange={(e) =>
                            handleCustomFieldChange(item.id, 'keterangan', e.target.value)
                          }
                          placeholder="Isi keterangan & catatan verifikasi dokumen tambahan..."
                          className="w-full px-2 py-1 text-xs bg-white border border-[#C7D3E8] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#061459]"
                        />
                      ) : (
                        <div className="text-xs text-slate-700 whitespace-pre-wrap">
                          {item.keterangan || 'Belum ada keterangan tambahan.'}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Tambah Dokumen RC Tambahan */}
        {canEdit && (
          <div className="print:hidden">
            {!showNewDocForm ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#EEF2FA] border border-[#C7D3E8] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-700">
                  {customRcItems.length > 0
                    ? `Terdapat ${customRcItems.length} dokumen RC tambahan pada Kegiatan ${kegiatanNumber}.`
                    : `Butuh dokumen RC tambahan pada Kegiatan ${kegiatanNumber}? Tambahkan baris baru di sini.`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewDocForm(true);
                    setNewError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#061459] hover:bg-[#0A1D6E] text-white border border-[#E89611]/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[#E89611]" />
                  <span>Tambah Isian Baru Dokumen RC</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleAddCustomItem}
                className="border border-[#061459]/30 rounded-xl p-4 bg-[#F8FAFE] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C7D3E8] pb-2">
                  <div className="text-xs font-bold text-[#061459]">
                    Isian Baru Dokumen RC — Kegiatan {kegiatanNumber}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Klik Simpan Kegiatan {kegiatanNumber} setelah menambahkan
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#061459] mb-1">
                      Nama Dokumen Readiness Criteria <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={newNama}
                      onChange={(e) => {
                        setNewNama(e.target.value);
                        if (newError) setNewError(null);
                      }}
                      placeholder="Contoh: Surat Rekomendasi Teknis..."
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#061459]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#061459] mb-1">
                      Acuan / Standar Kelengkapan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={newAcuan}
                      onChange={(e) => setNewAcuan(e.target.value)}
                      placeholder="Contoh: Sesuai ketentuan KemenPU"
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#061459]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-5">
                    <div className="block text-[11px] font-semibold text-[#061459] mb-1.5">
                      Status Checklist
                    </div>
                    <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-white border border-[#C7D3E8]">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newAda}
                          onChange={(e) => setNewAda(e.target.checked)}
                          className="w-4 h-4 rounded accent-emerald-700 cursor-pointer"
                        />
                        <span>Ada</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newKurang}
                          onChange={(e) => setNewKurang(e.target.checked)}
                          className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                        />
                        <span>Kurang</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newSesuai}
                          onChange={(e) => setNewSesuai(e.target.checked)}
                          className="w-4 h-4 rounded accent-blue-700 cursor-pointer"
                        />
                        <span>Sesuai</span>
                      </label>
                    </div>
                  </div>
                  <div className="md:col-span-7">
                    <label className="block text-[11px] font-semibold text-[#061459] mb-1">
                      Keterangan &amp; Catatan Verifikasi
                    </label>
                    <input
                      type="text"
                      value={newKeterangan}
                      onChange={(e) => setNewKeterangan(e.target.value)}
                      placeholder="Catatan kondisi dokumen..."
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C7D3E8] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#061459]"
                    />
                  </div>
                </div>
                {newError && (
                  <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                    {newError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewDocForm(false);
                      setNewError(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#C7D3E8] rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambahkan ke Tabel Kegiatan {kegiatanNumber}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 5/6 Indikator Inti RC & Catatan Teknis di bawah Kegiatan 2+ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-7 border border-[#C7D3E8] rounded-xl p-3.5 bg-[#F8FAFE]">
            <div className="text-xs font-bold text-[#061459] mb-2">
              {visibleCoreItems.length} Indikator Inti Readiness Criteria (RC) — Kegiatan{' '}
              {kegiatanNumber}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {visibleCoreItems.map((item) => {
                const checked = Boolean(readiness[item.key]);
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
                      key={`keg${kegiatanNumber}-core-${item.key}`}
                      type="button"
                      onClick={() => handleToggleCoreIndicator(item.key)}
                      className="p-2 rounded-lg bg-white border border-[#C7D3E8] hover:border-[#061459] transition-colors cursor-pointer text-left"
                    >
                      {content}
                    </button>
                  );
                }
                return (
                  <div
                    key={`keg${kegiatanNumber}-core-${item.key}`}
                    className="p-2 rounded-lg bg-white border border-[#C7D3E8]"
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 border border-[#C7D3E8] rounded-xl p-3.5 bg-[#F8FAFE] flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#061459] mb-1.5">
                Catatan Teknis &amp; Tindak Lanjut — Kegiatan {kegiatanNumber}
              </div>
              {canEdit ? (
                <textarea
                  rows={3}
                  value={section.catatanTeknis ?? ''}
                  onChange={(e) => emitUpdate({ catatanTeknis: e.target.value })}
                  placeholder={`Isi catatan teknis dan tindak lanjut untuk Kegiatan ${kegiatanNumber}...`}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#061459]"
                />
              ) : (
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {section.catatanTeknis?.trim() ||
                    `Belum ada catatan teknis tambahan untuk Kegiatan ${kegiatanNumber}.`}
                </p>
              )}
            </div>

            {canEdit && onSave && (
              <div className="pt-2 border-t border-[#D7E0F0] flex flex-wrap items-center justify-between gap-2 print:hidden">
                <span className="text-[11px] text-slate-500">
                  Simpan perubahan Detail RC pada Kegiatan {kegiatanNumber}.
                </span>
                <button
                  type="button"
                  onClick={() => onSave(buildCurrentSectionForSave())}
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
    </div>
  );
};
