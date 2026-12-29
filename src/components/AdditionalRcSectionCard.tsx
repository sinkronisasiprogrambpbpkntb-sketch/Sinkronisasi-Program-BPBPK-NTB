import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  formatRcChecklistSummary,
  getRcChecklistFlags,
  KEMENPU_RC_ROWS,
} from '../data/initialProposals';
import {
  AdditionalRcSection,
  CustomRcDocumentEntry,
  RcDocKey,
} from '../types/ciptaKarya';

interface AdditionalRcSectionCardProps {
  section: AdditionalRcSection;
  sectionNumber: number; // 2, 3, ...
  canEdit: boolean;
  onChange: (updated: AdditionalRcSection) => void;
  onDelete: (sectionId: string) => void;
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

export const AdditionalRcSectionCard: React.FC<AdditionalRcSectionCardProps> = ({
  section,
  sectionNumber,
  canEdit,
  onChange,
  onDelete,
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

  const customItems = section.customRcItems ?? [];

  const handleToggleFlag = (key: RcDocKey, flag: 'ada' | 'kurang' | 'sesuai') => {
    const current = section.rcDetails[key] ?? { status: '', keterangan: '' };
    const currentFlags = getRcChecklistFlags(current);
    const nextFlags = {
      ...currentFlags,
      [flag]: !currentFlags[flag],
    };
    onChange({
      ...section,
      rcDetails: {
        ...section.rcDetails,
        [key]: {
          ...current,
          ...nextFlags,
          status: formatRcChecklistSummary(nextFlags),
        },
      },
    });
  };

  const handleCellChange = (
    key: RcDocKey,
    field: 'keterangan' | 'customLabel',
    value: string
  ) => {
    const current = section.rcDetails[key] ?? { status: '', keterangan: '' };
    onChange({
      ...section,
      rcDetails: {
        ...section.rcDetails,
        [key]: {
          ...current,
          [field]: value,
        },
      },
    });
  };

  const handleCustomFlagToggle = (id: string, flag: 'ada' | 'kurang' | 'sesuai') => {
    onChange({
      ...section,
      customRcItems: customItems.map((item) => {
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
      }),
    });
  };

  const handleCustomFieldChange = (
    id: string,
    field: 'namaDokumen' | 'acuanStandar' | 'keterangan',
    value: string
  ) => {
    onChange({
      ...section,
      customRcItems: customItems.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    });
  };

  const handleDeleteCustom = (id: string) => {
    onChange({
      ...section,
      customRcItems: customItems.filter((item) => item.id !== id),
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
    onChange({
      ...section,
      customRcItems: [...customItems, newItem],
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
    const cleaned = raw.trim().replace(',', '.');
    if (cleaned === '') {
      onChange({ ...section, skorRc: undefined });
      return;
    }
    const num = Number(cleaned);
    if (Number.isFinite(num)) {
      onChange({
        ...section,
        skorRc: Math.min(100, Math.max(0, Number(num.toFixed(1)))),
      });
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
                value={section.skorRc !== undefined ? String(section.skorRc) : ''}
                onChange={(e) => handleScoreChange(e.target.value)}
                placeholder="—"
                aria-label={`Skor RC Kegiatan ${sectionNumber}`}
                className="w-12 px-1 py-0.5 text-center font-mono font-bold text-[#051044] bg-white rounded text-[11px] focus:outline-none print:hidden"
              />
            ) : null}
            <span
              className={`font-mono font-bold text-[#FDE68A] ${
                canEdit ? 'hidden print:inline' : ''
              }`}
            >
              {section.skorRc !== undefined ? `${section.skorRc}%` : '—'}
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
                      <>
                        <textarea
                          rows={2}
                          value={entry.keterangan}
                          onChange={(e) =>
                            handleCellChange(row.key, 'keterangan', e.target.value)
                          }
                          placeholder="Tambahkan keterangan / status verifikasi..."
                          className="w-full px-2 py-1 text-xs text-slate-800 bg-white border border-[#C7D3E8] rounded-md resize-y focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
                        />
                        <div className="hidden print:block text-[11px] text-slate-700 whitespace-pre-wrap">
                          {entry.keterangan || 'Belum ada keterangan tambahan.'}
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-slate-700 whitespace-pre-wrap">
                        {entry.keterangan || 'Belum ada keterangan tambahan.'}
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
                          <textarea
                            rows={2}
                            value={item.keterangan}
                            onChange={(e) =>
                              handleCustomFieldChange(item.id, 'keterangan', e.target.value)
                            }
                            placeholder="Catatan verifikasi..."
                            className="flex-1 px-2 py-1 text-xs text-slate-800 bg-white border border-[#C7D3E8] rounded-md resize-y focus:outline-none focus:ring-1 focus:ring-[#061459] print:hidden"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteCustom(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer shrink-0 print:hidden"
                            title="Hapus baris dokumen ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <div className="hidden print:block text-[11px] text-slate-700 whitespace-pre-wrap">
                            {item.keterangan || 'Belum ada keterangan tambahan.'}
                          </div>
                        </>
                      ) : (
                        <div className="text-[11px] text-slate-700 whitespace-pre-wrap">
                          {item.keterangan || 'Belum ada keterangan tambahan.'}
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
    </div>
  );
};
