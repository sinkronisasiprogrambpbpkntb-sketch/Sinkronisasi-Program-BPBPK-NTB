import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, ImagePlus, Plus, Save, Search, Trash2, X } from 'lucide-react';
import {
  deriveReadinessFromRcTable,
  formatActiveYears,
  formatRcChecklistSummary,
  formatRpMiliar,
  getRcChecklistFlags,
  getReadinessScore,
  getTotalPaguUsulan,
  KEMENPU_RC_ROWS,
  parseNumberFlexible,
  resolveProposalTemplateDetails,
  syncRcEntryFromReadinessToggle,
  tryParseNumberFlexible,
} from '../data/initialProposals';
import { PlaceSuggestionItem, useModernPlaceAutocomplete } from '../hooks/useSpatialResolver';
import {
  AdditionalRcSection,
  CustomRcDocumentEntry,
  LatLngPoint,
  ProposalTemplateDetails,
  RcDocKey,
  RcDocumentEntry,
  ReadinessCriteria,
  ResolvedPlaceInfo,
  SektorCiptaKarya,
  StatusVerifikasi,
  SumberDana,
  UsulanProgram,
} from '../types/ciptaKarya';
import {
  resolveGambaranUmumText,
  resolveKebutuhanAnggaranText,
  resolveLingkupParagraphText,
  resolveUrgensiStrategisText,
  stripInlineFormat,
} from '../utils/inlineFormat';
import { AdditionalRcSectionCard } from './AdditionalRcSectionCard';
import {
  InlineFormattedCellEditor,
  InlineFormattedParagraphEditor,
} from './InlineFormattedParagraphEditor';
import { compressUploadedImageFile } from './ProposalPreviewModal';

interface ProposalFormDrawerProps {
  isOpen: boolean;
  editingProposal: UsulanProgram | null;
  existingResolvedPosition?: LatLngPoint;
  totalCount: number;
  onClose: () => void;
  onSave: (
    proposal: UsulanProgram,
    resolvedFromSearch?: ResolvedPlaceInfo,
    keepOpen?: boolean
  ) => void;
  onAutoSave?: (proposal: UsulanProgram, resolvedFromSearch?: ResolvedPlaceInfo) => void;
  onRequestDelete?: (proposal: UsulanProgram) => void;
}

const DEFAULT_READINESS: ReadinessCriteria = {
  dokumenPerencanaan: false,
  dedRab: false,
  kesiapanLahan: false,
  dokumenLingkungan: false,
  lembagaPengelola: false,
};

function createEmptyRcTable(): Record<RcDocKey, RcDocumentEntry> {
  return {
    rencanaInduk: { status: '', ada: false, kurang: false, sesuai: false, keterangan: '' },
    fsDedRab: { status: '', ada: false, kurang: false, sesuai: false, keterangan: '' },
    suratMinatKepalaDaerah: {
      status: '',
      ada: false,
      kurang: false,
      sesuai: false,
      keterangan: '',
    },
    sertifikatLahan: { status: '', ada: false, kurang: false, sesuai: false, keterangan: '' },
    dokumenLingkungan: { status: '', ada: false, kurang: false, sesuai: false, keterangan: '' },
    lainnya: {
      customLabel: 'Lainnya.....(silakan tambahkan)',
      status: '',
      ada: false,
      kurang: false,
      sesuai: false,
      keterangan: '',
    },
  };
}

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

function formatNumberMiliar(val: number): string {
  return val.toLocaleString('id-ID', {
    minimumFractionDigits: val % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  });
}

export const ProposalFormDrawer: React.FC<ProposalFormDrawerProps> = ({
  isOpen,
  editingProposal,
  existingResolvedPosition,
  totalCount,
  onClose,
  onSave,
  onAutoSave,
  onRequestDelete,
}) => {
  const [kodeUsulan, setKodeUsulan] = useState('');
  const [namaProgram, setNamaProgram] = useState('');
  const [sektor, setSektor] = useState<SektorCiptaKarya>(SektorCiptaKarya.AIR_MINUM);
  const [kabupatenKota, setKabupatenKota] = useState('Kota Mataram');
  const [provinsi, setProvinsi] = useState('Nusa Tenggara Barat');
  const [kecamatanKawasan, setKecamatanKawasan] = useState('');
  const [locationSearchInput, setLocationSearchInput] = useState('');
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [pickedAddress, setPickedAddress] = useState<string>('');

  // KEMENPU Executive Slide Narrative & Scope Fields
  const [gambaranParagraf, setGambaranParagraf] = useState('');
  const [latarBelakang, setLatarBelakang] = useState('');
  const [dasarPenugasan, setDasarPenugasan] = useState('');
  const [urgensiParagraf, setUrgensiParagraf] = useState('');
  const [prioritasNasional, setPrioritasNasional] = useState(
    'PN 2 · Layanan Dasar Infrastruktur Permukiman'
  );
  const [manfaatKegiatan, setManfaatKegiatan] = useState('');
  const [lingkupText, setLingkupText] = useState('');

  // Budget & Multi-year Pagu
  const [sumberDana, setSumberDana] = useState<SumberDana>(SumberDana.APBN_RM);
  const [skemaKontrak, setSkemaKontrak] = useState<'SYC' | 'MYC'>('MYC');
  const [pagu2027, setPagu2027] = useState<string>('25');
  const [pagu2028, setPagu2028] = useState<string>('40');
  const [pagu2029, setPagu2029] = useState<string>('0');
  const [pagu2030, setPagu2030] = useState<string>('0');
  const [biayaFisikMiliar, setBiayaFisikMiliar] = useState<string>('61.75');
  const [biayaSupervisiMiliar, setBiayaSupervisiMiliar] = useState<string>('3.25');
  const [keteranganAnggaran, setKeteranganAnggaran] = useState<string>('');
  const [kebutuhanAnggaranParagraf, setKebutuhanAnggaranParagraf] = useState<string>('');

  // Schedule & Output / Outcome
  const [durasiHari, setDurasiHari] = useState<string>('540');
  const [durasiBulan, setDurasiBulan] = useState<string>('18');
  const [waktuMulai, setWaktuMulai] = useState<string>('Januari 2027');
  const [waktuSelesai, setWaktuSelesai] = useState<string>('Juni 2028');
  const [outputTambahan, setOutputTambahan] = useState<string>('');
  const [outcomeTambahan, setOutcomeTambahan] = useState<string>('');

  // Spatial Context & Location Image
  const [serviceRadiusKm, setServiceRadiusKm] = useState<string>('4.0');
  const [corridorGroup, setCorridorGroup] = useState<string>('');
  const [deskripsiLokasi, setDeskripsiLokasi] = useState<string>('');
  const [lokasiGambarUrl, setLokasiGambarUrl] = useState<string | undefined>(undefined);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  // Readiness Criteria (8-Row KEMENPU Table + Score)
  const [statusVerifikasi, setStatusVerifikasi] = useState<StatusVerifikasi>(
    StatusVerifikasi.MENUNGGU_KONREG
  );
  const [namaKegiatanUtama, setNamaKegiatanUtama] = useState<string>('');
  const [statusManual, setStatusManual] = useState<string>('');
  const [linkDataRc, setLinkDataRc] = useState<string>('');
  const [jumlahPembahasanBpbpk, setJumlahPembahasanBpbpk] = useState<string>('0');
  const [skorRcInput, setSkorRcInput] = useState<string>('80');
  const [readiness, setReadiness] = useState<ReadinessCriteria>(DEFAULT_READINESS);
  const [rcTable, setRcTable] = useState<Record<RcDocKey, RcDocumentEntry>>(createEmptyRcTable);
  const [customRcItems, setCustomRcItems] = useState<CustomRcDocumentEntry[]>([]);
  const [additionalRcTables, setAdditionalRcTables] = useState<AdditionalRcSection[]>([]);
  const [showNewCustomRcForm, setShowNewCustomRcForm] = useState<boolean>(false);
  const [newCustomRcNama, setNewCustomRcNama] = useState<string>('');
  const [newCustomRcAcuan, setNewCustomRcAcuan] = useState<string>('');
  const [newCustomRcAda, setNewCustomRcAda] = useState<boolean>(true);
  const [newCustomRcKurang, setNewCustomRcKurang] = useState<boolean>(false);
  const [newCustomRcSesuai, setNewCustomRcSesuai] = useState<boolean>(false);
  const [newCustomRcKeterangan, setNewCustomRcKeterangan] = useState<string>('');
  const [newCustomRcError, setNewCustomRcError] = useState<string | null>(null);
  const [catatanTeknis, setCatatanTeknis] = useState<string>('');

  const [formError, setFormError] = useState<string | null>(null);
  const [editVersion, setEditVersion] = useState<number>(0);
  const [autoSaveNote, setAutoSaveNote] = useState<string | null>(null);

  const hydratedSessionRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const markFieldEdited = useCallback(() => {
    setEditVersion((v) => v + 1);
  }, []);

  const { suggestions, isLoading, selectSuggestion, clearSuggestions } =
    useModernPlaceAutocomplete(locationSearchInput);

  useEffect(() => {
    if (!isOpen) {
      hydratedSessionRef.current = null;
      setEditVersion(0);
      setAutoSaveNote(null);
      setImageUploadError(null);
      return;
    }

    const sessionKey = editingProposal ? `edit:${editingProposal.id}` : 'create:new';
    if (hydratedSessionRef.current === sessionKey) {
      return;
    }
    hydratedSessionRef.current = sessionKey;
    setFormError(null);
    setImageUploadError(null);
    setEditVersion(0);
    setAutoSaveNote(null);

    if (editingProposal) {
      const currentPos = editingProposal.manualPosition ?? existingResolvedPosition;
      const tpl = resolveProposalTemplateDetails(editingProposal);
      setKodeUsulan(editingProposal.kodeUsulan);
      setNamaProgram(editingProposal.namaProgram);
      setSektor(editingProposal.sektor);
      setKabupatenKota(editingProposal.kabupatenKota);
      setProvinsi(tpl.provinsi);
      setKecamatanKawasan(editingProposal.kecamatanKawasan);
      setLocationSearchInput(editingProposal.locationQuery);
      setLatInput(currentPos ? String(currentPos.lat) : '');
      setLngInput(currentPos ? String(currentPos.lng) : '');
      setPickedAddress(editingProposal.manualAddressLabel ?? '');

      const totalPaguExisting = getTotalPaguUsulan(editingProposal.pagu);
      const fallbackBudgetMeta = `${editingProposal.sumberDana} · ${formatActiveYears(
        editingProposal.pagu
      )}`;

      setGambaranParagraf(resolveGambaranUmumText(tpl));
      setLatarBelakang(tpl.latarBelakang);
      setDasarPenugasan(tpl.dasarPenugasan);
      setUrgensiParagraf(
        resolveUrgensiStrategisText(tpl, editingProposal.prioritasNasional)
      );
      setPrioritasNasional(editingProposal.prioritasNasional);
      setManfaatKegiatan(tpl.manfaatKegiatan);
      setLingkupText(resolveLingkupParagraphText(tpl));

      setSumberDana(editingProposal.sumberDana);
      setSkemaKontrak(editingProposal.skemaKontrak);
      setPagu2027(String(editingProposal.pagu.y2027));
      setPagu2028(String(editingProposal.pagu.y2028));
      setPagu2029(String(editingProposal.pagu.y2029));
      setPagu2030(String(editingProposal.pagu.y2030));
      setBiayaFisikMiliar(String(tpl.biayaFisikMiliar));
      setBiayaSupervisiMiliar(String(tpl.biayaSupervisiMiliar));
      setKeteranganAnggaran(tpl.keteranganAnggaran ?? '');
      setKebutuhanAnggaranParagraf(
        resolveKebutuhanAnggaranText(
          tpl,
          formatNumberMiliar(totalPaguExisting),
          fallbackBudgetMeta
        )
      );

      setDurasiHari(String(tpl.durasiHari));
      setDurasiBulan(String(tpl.durasiBulan));
      setWaktuMulai(tpl.waktuMulai);
      setWaktuSelesai(tpl.waktuSelesai);
      setOutputTambahan(
        tpl.outputTambahan ||
          (editingProposal.volumeTarget > 0
            ? `${editingProposal.volumeTarget} ${editingProposal.satuanTarget}`.trim()
            : '')
      );
      setOutcomeTambahan(tpl.outcomeTambahan);

      setServiceRadiusKm(String(editingProposal.serviceRadiusKm));
      setCorridorGroup(editingProposal.corridorGroup ?? '');
      setDeskripsiLokasi(tpl.deskripsiLokasi);
      setLokasiGambarUrl(tpl.lokasiGambarUrl);

      setStatusVerifikasi(editingProposal.statusVerifikasi);
      setNamaKegiatanUtama(tpl.namaKegiatanUtama ?? '');
      setStatusManual(tpl.statusManual);
      setLinkDataRc(tpl.linkDataRc);
      setJumlahPembahasanBpbpk(String(tpl.jumlahPembahasanBpbpk ?? 0));
      setSkorRcInput(
        String(
          getReadinessScore(
            editingProposal.readiness,
            editingProposal.skorRc,
            editingProposal.sektor
          ).percentage
        )
      );
      setReadiness(
        deriveReadinessFromRcTable(
          tpl.rcDetails,
          editingProposal.readiness,
          tpl.customRcItems
        )
      );
      setRcTable(tpl.rcDetails);
      setCustomRcItems(tpl.customRcItems);
      setAdditionalRcTables(tpl.additionalRcTables ?? []);
      setShowNewCustomRcForm(false);
      setNewCustomRcNama('');
      setNewCustomRcAcuan('');
      setNewCustomRcAda(true);
      setNewCustomRcKurang(false);
      setNewCustomRcSesuai(false);
      setNewCustomRcKeterangan('');
      setNewCustomRcError(null);
      setCatatanTeknis(editingProposal.catatanTeknis);
    } else {
      const nextNum = String(totalCount + 1).padStart(3, '0');
      setKodeUsulan(`CK-NTB-27-${nextNum}`);
      setNamaProgram('');
      setSektor(SektorCiptaKarya.AIR_MINUM);
      setKabupatenKota('Kota Mataram');
      setProvinsi('Nusa Tenggara Barat');
      setKecamatanKawasan('');
      setLocationSearchInput('');
      setLatInput('');
      setLngInput('');
      setPickedAddress('');

      setGambaranParagraf('');
      setLatarBelakang('');
      setDasarPenugasan(
        'Sinkronisasi Program Infrastruktur Cipta Karya BPBPK Nusa Tenggara Barat TA 2027–2030'
      );
      setUrgensiParagraf('');
      setPrioritasNasional('PN 2 · Layanan Dasar Infrastruktur Permukiman');
      setManfaatKegiatan('');
      setLingkupText('');

      setSumberDana(SumberDana.APBN_RM);
      setSkemaKontrak('MYC');
      setPagu2027('30');
      setPagu2028('45');
      setPagu2029('0');
      setPagu2030('0');
      setBiayaFisikMiliar('71.25');
      setBiayaSupervisiMiliar('3.75');
      setKeteranganAnggaran('');
      setKebutuhanAnggaranParagraf('');

      setDurasiHari('540');
      setDurasiBulan('18');
      setWaktuMulai('Januari 2027');
      setWaktuSelesai('Juni 2028');
      setOutputTambahan('');
      setOutcomeTambahan('');

      setServiceRadiusKm('4.0');
      setCorridorGroup('');
      setDeskripsiLokasi('');
      setLokasiGambarUrl(undefined);

      setStatusVerifikasi(StatusVerifikasi.MENUNGGU_KONREG);
      setNamaKegiatanUtama('');
      setStatusManual('');
      setLinkDataRc('');
      setJumlahPembahasanBpbpk('0');
      setSkorRcInput('80');
      setReadiness(DEFAULT_READINESS);
      setRcTable(createEmptyRcTable());
      setCustomRcItems([]);
      setAdditionalRcTables([]);
      setShowNewCustomRcForm(false);
      setNewCustomRcNama('');
      setNewCustomRcAcuan('');
      setNewCustomRcAda(true);
      setNewCustomRcKurang(false);
      setNewCustomRcSesuai(false);
      setNewCustomRcKeterangan('');
      setNewCustomRcError(null);
      setCatatanTeknis('');
    }
  }, [isOpen, editingProposal, existingResolvedPosition, totalCount]);

  const liveTotalPagu = useMemo(() => {
    return (
      Math.max(0, parseNumberFlexible(pagu2027)) +
      Math.max(0, parseNumberFlexible(pagu2028)) +
      Math.max(0, parseNumberFlexible(pagu2029)) +
      Math.max(0, parseNumberFlexible(pagu2030))
    );
  }, [pagu2027, pagu2028, pagu2029, pagu2030]);

  const buildValidatedProposal = useCallback(():
    | {
        ok: true;
        proposal: UsulanProgram;
        resolvedObj?: ResolvedPlaceInfo;
      }
    | {
        ok: false;
        error: string;
      } => {
    if (!namaProgram.trim()) {
      return { ok: false, error: 'Nama usulan kegiatan wajib diisi.' };
    }

    const y2027 = Math.max(0, parseNumberFlexible(pagu2027));
    const y2028 = Math.max(0, parseNumberFlexible(pagu2028));
    const y2029 = Math.max(0, parseNumberFlexible(pagu2029));
    const y2030 = Math.max(0, parseNumberFlexible(pagu2030));

    if (y2027 + y2028 + y2029 + y2030 <= 0) {
      return {
        ok: false,
        error: 'Minimal satu Tahun Anggaran (2027–2030) harus memiliki nilai pagu > 0.',
      };
    }

    const parsedSkorRc = tryParseNumberFlexible(skorRcInput);
    if (
      parsedSkorRc === null ||
      parsedSkorRc < 0 ||
      parsedSkorRc > 100
    ) {
      return {
        ok: false,
        error: 'Skor Readiness Criteria (RC) wajib diisi angka manual antara 0 hingga 100%.',
      };
    }

    let parsedManualPosition: LatLngPoint | undefined = undefined;
    if (latInput.trim() !== '' || lngInput.trim() !== '') {
      if (latInput.trim() === '' || lngInput.trim() === '') {
        return {
          ok: false,
          error: 'Koordinat Latitude dan Longitude harus diisi keduanya atau dikosongkan keduanya.',
        };
      }
      const latNum = tryParseNumberFlexible(latInput);
      const lngNum = tryParseNumberFlexible(lngInput);
      if (
        latNum === null ||
        lngNum === null ||
        latNum < -90 ||
        latNum > 90 ||
        lngNum < -180 ||
        lngNum > 180
      ) {
        return {
          ok: false,
          error:
            'Nilai koordinat Latitude (-90 s.d. 90) atau Longitude (-180 s.d. 180) tidak valid.',
        };
      }
      parsedManualPosition = {
        lat: Number(latNum.toFixed(6)),
        lng: Number(lngNum.toFixed(6)),
      };
    }

    const effectiveProvinsi = provinsi.trim() || 'Nusa Tenggara Barat';
    const effectiveQuery =
      locationSearchInput.trim() ||
      `${kecamatanKawasan.trim()} ${kabupatenKota.trim()}, ${effectiveProvinsi}, Indonesia`.trim();

    const parsedLingkup = lingkupText
      .split('\n')
      .map((line) => stripInlineFormat(line).replace(/^[-*•☐✓]\s*/, '').trim())
      .filter(Boolean);

    const totalPaguSum = Number((y2027 + y2028 + y2029 + y2030).toFixed(2));
    const parsedFisik =
      biayaFisikMiliar.trim() !== ''
        ? Math.max(0, parseNumberFlexible(biayaFisikMiliar))
        : Number((totalPaguSum * 0.95).toFixed(2));
    const parsedSupervisi =
      biayaSupervisiMiliar.trim() !== ''
        ? Math.max(0, parseNumberFlexible(biayaSupervisiMiliar))
        : Number(Math.max(0, totalPaguSum - parsedFisik).toFixed(2));

    const parsedBulan = Math.max(1, Math.round(parseNumberFlexible(durasiBulan) || 12));
    const parsedHari = Math.max(1, Math.round(parseNumberFlexible(durasiHari) || parsedBulan * 30));

    const normalizedCustomRc = customRcItems.map((item, idx) => {
      const flags = getRcChecklistFlags(item);
      return {
        ...item,
        namaDokumen: item.namaDokumen.trim().slice(0, 200) || `Dokumen Tambahan ${idx + 1}`,
        acuanStandar: (item.acuanStandar ?? '').trim().slice(0, 240),
        ...flags,
        status: item.status?.trim() || formatRcChecklistSummary(flags),
        keterangan: (item.keterangan ?? '').trim().slice(0, 600),
      };
    });

    const trimmedGambaranParagraf = gambaranParagraf.trim();
    const trimmedUrgensiParagraf = urgensiParagraf.trim();
    const trimmedLingkupParagraf = lingkupText.trim();
    const trimmedAnggaranParagraf = kebutuhanAnggaranParagraf.trim();

    const templateDetails: ProposalTemplateDetails = {
      ...(editingProposal?.templateDetails?.riwayatPembahasan
        ? { riwayatPembahasan: editingProposal.templateDetails.riwayatPembahasan }
        : {}),
      additionalRcTables,
      namaKegiatanUtama: namaKegiatanUtama.trim(),
      provinsi: effectiveProvinsi,
      latarBelakang: latarBelakang.trim(),
      dasarPenugasan: dasarPenugasan.trim(),
      manfaatKegiatan: manfaatKegiatan.trim(),
      gambaranUmumParagraf: trimmedGambaranParagraf,
      urgensiStrategisParagraf: trimmedUrgensiParagraf,
      lingkupPekerjaanParagraf: trimmedLingkupParagraf,
      kebutuhanAnggaranParagraf: trimmedAnggaranParagraf,
      lingkupPekerjaan: parsedLingkup,
      biayaFisikMiliar: Number(parsedFisik.toFixed(2)),
      biayaSupervisiMiliar: Number(parsedSupervisi.toFixed(2)),
      keteranganAnggaran: keteranganAnggaran.trim(),
      durasiHari: parsedHari,
      durasiBulan: parsedBulan,
      waktuMulai: waktuMulai.trim() || '-',
      waktuSelesai: waktuSelesai.trim() || '-',
      outputTambahan: outputTambahan.trim(),
      outcomeTambahan: outcomeTambahan.trim(),
      deskripsiLokasi: deskripsiLokasi.trim(),
      lokasiGambarUrl,
      statusManual: statusManual.trim(),
      linkDataRc: linkDataRc.trim(),
      jumlahPembahasanBpbpk: Math.max(
        0,
        Math.round(parseNumberFlexible(jumlahPembahasanBpbpk) || 0)
      ),
      rcDetails: rcTable,
      customRcItems: normalizedCustomRc,
    };

    const derivedReadiness = deriveReadinessFromRcTable(
      rcTable,
      readiness,
      normalizedCustomRc
    );

    const savedProposal: UsulanProgram = {
      id: editingProposal?.id ?? `usulan-${Date.now()}`,
      kodeUsulan: kodeUsulan.trim() || `CK-NTB-27-${String(totalCount + 1).padStart(3, '0')}`,
      namaProgram: namaProgram.trim(),
      sektor,
      kabupatenKota: kabupatenKota.trim() || 'Kota Mataram',
      kecamatanKawasan: kecamatanKawasan.trim() || kabupatenKota.trim() || 'Kawasan Prioritas',
      locationQuery: effectiveQuery,
      manualPosition: parsedManualPosition,
      manualAddressLabel: pickedAddress || undefined,
      volumeTarget:
        outputTambahan.trim() === '' ? 0 : (editingProposal?.volumeTarget ?? 0),
      satuanTarget:
        outputTambahan.trim() === '' ? '' : (editingProposal?.satuanTarget ?? ''),
      penerimaManfaatJiwa: editingProposal?.penerimaManfaatJiwa ?? 0,
      sumberDana,
      skemaKontrak,
      pagu: { y2027, y2028, y2029, y2030 },
      skorRc: Number(parsedSkorRc.toFixed(1)),
      readiness: derivedReadiness,
      statusVerifikasi,
      prioritasNasional: prioritasNasional.trim() || 'PN 2 · Layanan Dasar Infrastruktur',
      serviceRadiusKm: Math.max(0.5, parseNumberFlexible(serviceRadiusKm) || 3.5),
      corridorGroup: corridorGroup.trim() || undefined,
      catatanTeknis:
        catatanTeknis.trim() || deskripsiLokasi.trim() || latarBelakang.trim() || '-',
      templateDetails,
      updatedAt: new Date().toISOString().slice(0, 10),
      authorUid: editingProposal?.authorUid,
      isLocked: editingProposal?.isLocked,
      isPublished: editingProposal?.isPublished ?? true,
    };

    const resolvedObj: ResolvedPlaceInfo | undefined = parsedManualPosition
      ? {
          position: parsedManualPosition,
          displayName: savedProposal.kecamatanKawasan,
          formattedAddress: pickedAddress || effectiveQuery,
          source: 'nominatim',
        }
      : undefined;

    return { ok: true, proposal: savedProposal, resolvedObj };
  }, [
    namaProgram,
    pagu2027,
    pagu2028,
    pagu2029,
    pagu2030,
    skorRcInput,
    latInput,
    lngInput,
    provinsi,
    locationSearchInput,
    kecamatanKawasan,
    kabupatenKota,
    lingkupText,
    biayaFisikMiliar,
    biayaSupervisiMiliar,
    keteranganAnggaran,
    durasiBulan,
    durasiHari,
    latarBelakang,
    dasarPenugasan,
    manfaatKegiatan,
    gambaranParagraf,
    urgensiParagraf,
    kebutuhanAnggaranParagraf,
    waktuMulai,
    waktuSelesai,
    outputTambahan,
    outcomeTambahan,
    deskripsiLokasi,
    lokasiGambarUrl,
    rcTable,
    customRcItems,
    additionalRcTables,
    namaKegiatanUtama,
    readiness,
    editingProposal,
    kodeUsulan,
    totalCount,
    sektor,
    pickedAddress,
    sumberDana,
    skemaKontrak,
    statusVerifikasi,
    statusManual,
    linkDataRc,
    jumlahPembahasanBpbpk,
    prioritasNasional,
    serviceRadiusKm,
    corridorGroup,
    catatanTeknis,
  ]);

  // Debounced auto-save when editing an existing proposal
  useEffect(() => {
    if (!isOpen || !editingProposal || !onAutoSave || editVersion === 0) return;

    const timer = window.setTimeout(() => {
      const result = buildValidatedProposal();
      if (!result.ok) return;
      setFormError(null);
      onAutoSave(result.proposal, result.resolvedObj);
      setAutoSaveNote('Tersimpan otomatis');
    }, 450);

    return () => window.clearTimeout(timer);
  }, [isOpen, editingProposal, onAutoSave, editVersion, buildValidatedProposal]);

  if (!isOpen) return null;

  const handleChooseSuggestion = async (item: PlaceSuggestionItem) => {
    const resolved = await selectSuggestion(item);
    setLocationSearchInput(item.label);
    clearSuggestions();
    if (resolved) {
      setLatInput(String(Number(resolved.position.lat.toFixed(6))));
      setLngInput(String(Number(resolved.position.lng.toFixed(6))));
      setPickedAddress(resolved.formattedAddress);
      if (!kecamatanKawasan.trim()) {
        setKecamatanKawasan(resolved.displayName);
      }
    }
    markFieldEdited();
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageUploadError(null);
    try {
      const dataUrl = await compressUploadedImageFile(file);
      setLokasiGambarUrl(dataUrl);
      markFieldEdited();
    } catch (err) {
      setImageUploadError(
        err instanceof Error ? err.message : 'Gagal memproses gambar lokasi kegiatan.'
      );
    }
  };

  const updateRcCell = (key: RcDocKey, field: 'keterangan' | 'customLabel', value: string) => {
    setRcTable((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
    markFieldEdited();
  };

  const toggleRcFlag = (key: RcDocKey, flag: 'ada' | 'kurang' | 'sesuai') => {
    setRcTable((prev) => {
      const current = prev[key] ?? { status: '', keterangan: '' };
      const currentFlags = getRcChecklistFlags(current);
      const nextFlags = {
        ...currentFlags,
        [flag]: !currentFlags[flag],
      };
      return {
        ...prev,
        [key]: {
          ...current,
          ...nextFlags,
          status: formatRcChecklistSummary(nextFlags),
        },
      };
    });
    markFieldEdited();
  };

  const handleAddCustomRcItem = () => {
    const cleanName = newCustomRcNama.trim().slice(0, 200);
    if (!cleanName) {
      setNewCustomRcError('Nama dokumen Readiness Criteria wajib diisi.');
      return;
    }
    const flags = {
      ada: newCustomRcAda,
      kurang: newCustomRcKurang,
      sesuai: newCustomRcSesuai,
    };
    const nextItem: CustomRcDocumentEntry = {
      id: `rc-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      namaDokumen: cleanName,
      acuanStandar: newCustomRcAcuan.trim().slice(0, 240),
      ...flags,
      status: formatRcChecklistSummary(flags),
      keterangan: newCustomRcKeterangan.trim().slice(0, 600),
    };
    setCustomRcItems((prev) => [...prev, nextItem]);
    setNewCustomRcNama('');
    setNewCustomRcAcuan('');
    setNewCustomRcAda(true);
    setNewCustomRcKurang(false);
    setNewCustomRcSesuai(false);
    setNewCustomRcKeterangan('');
    setNewCustomRcError(null);
    setShowNewCustomRcForm(false);
    markFieldEdited();
  };

  const updateCustomRcField = (
    id: string,
    field: 'namaDokumen' | 'acuanStandar' | 'keterangan',
    value: string
  ) => {
    setCustomRcItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
    markFieldEdited();
  };

  const toggleCustomRcFlag = (id: string, flag: 'ada' | 'kurang' | 'sesuai') => {
    setCustomRcItems((prev) =>
      prev.map((item) => {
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
      })
    );
    markFieldEdited();
  };

  const removeCustomRcItem = (id: string) => {
    setCustomRcItems((prev) => prev.filter((item) => item.id !== id));
    markFieldEdited();
  };

  const syncedPrimaryReadiness = useMemo(
    () => deriveReadinessFromRcTable(rcTable, readiness, customRcItems),
    [rcTable, readiness, customRcItems]
  );

  const visibleCoreReadiness = useMemo(
    () =>
      CORE_READINESS_META.filter(
        (m) => !m.airMinumOnly || sektor === SektorCiptaKarya.AIR_MINUM
      ),
    [sektor]
  );

  const handleToggleCoreReadinessSynced = (key: keyof ReadinessCriteria) => {
    const nextChecked = !syncedPrimaryReadiness[key];
    const synced = syncRcEntryFromReadinessToggle(
      rcTable,
      customRcItems,
      key,
      nextChecked
    );
    setRcTable(synced.rcDetails);
    setCustomRcItems(synced.customRcItems);
    setReadiness((prev) =>
      deriveReadinessFromRcTable(
        synced.rcDetails,
        { ...prev, [key]: nextChecked },
        synced.customRcItems
      )
    );
    markFieldEdited();
  };

  const handleAddAdditionalRcSection = () => {
    const nextNumber = additionalRcTables.length + 2;
    const newSection: AdditionalRcSection = {
      id: `rc-kegiatan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      namaKegiatan: `Usulan Kegiatan ${nextNumber}`,
      rcDetails: createEmptyRcTable(),
      customRcItems: [],
      readiness: {
        dokumenPerencanaan: false,
        dedRab: false,
        kesiapanLahan: false,
        dokumenLingkungan: false,
        lembagaPengelola: false,
        ipsda: false,
      },
      catatanTeknis: '',
    };
    setAdditionalRcTables((prev) => [...prev, newSection]);
    markFieldEdited();
  };

  const handleUpdateAdditionalRcSection = (updatedSection: AdditionalRcSection) => {
    setAdditionalRcTables((prev) =>
      prev.map((sec) => (sec.id === updatedSection.id ? updatedSection : sec))
    );
    markFieldEdited();
  };

  const handleDeleteAdditionalRcSection = (sectionId: string) => {
    setAdditionalRcTables((prev) => prev.filter((sec) => sec.id !== sectionId));
    markFieldEdited();
  };

  const buildCompositeGambaran = (latar: string, dasar: string) => {
    const parts: string[] = [];
    if (latar.trim()) parts.push(`**Latar belakang:** ${latar.trim()}`);
    if (dasar.trim()) parts.push(`**Dasar penugasan:** ${dasar.trim()}`);
    return parts.join('\n');
  };

  const buildCompositeUrgensi = (pn: string, manfaat: string) => {
    const parts: string[] = [];
    if (pn.trim()) parts.push(`**Dukungan PN / PKPN / Prioritas:** ${pn.trim()}`);
    if (manfaat.trim()) parts.push(`**Manfaat kegiatan:** ${manfaat.trim()}`);
    return parts.join('\n');
  };

  const buildCompositeAnggaran = (
    p27: string,
    p28: string,
    p29: string,
    p30: string,
    sd: SumberDana,
    ket: string
  ) => {
    const paguObj = {
      y2027: Math.max(0, parseNumberFlexible(p27)),
      y2028: Math.max(0, parseNumberFlexible(p28)),
      y2029: Math.max(0, parseNumberFlexible(p29)),
      y2030: Math.max(0, parseNumberFlexible(p30)),
    };
    const total = getTotalPaguUsulan(paguObj);
    const meta = ket.trim() || `${sd} · ${formatActiveYears(paguObj)}`;
    return `Estimasi total kebutuhan anggaran sebesar **Rp ${formatNumberMiliar(total)} Miliar** (${meta})`;
  };

  const triggerManualSave = (keepOpen: boolean) => {
    const result = buildValidatedProposal();
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setFormError(null);
    if (keepOpen) {
      setAutoSaveNote('Perubahan berhasil disimpan');
    }
    onSave(result.proposal, result.resolvedObj, keepOpen);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerManualSave(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-3xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="drawer-title" className="text-base font-bold text-slate-900">
                {editingProposal
                  ? `Edit Usulan Kegiatan (${editingProposal.kodeUsulan})`
                  : 'Tambah Usulan Kegiatan (Format Template KEMENPU)'}
              </h2>
              {editingProposal && autoSaveNote && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{autoSaveNote}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Seluruh isian otomatis tampil sesuai tata letak lembar Preview Usulan KEMENPU
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{editingProposal ? 'Simpan Perubahan' : 'Simpan Usulan'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
              aria-label="Tutup formulir"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {formError}
            </div>
          )}

          {/* 1. Header Usulan Kegiatan & Lokasi */}
          <section className="space-y-4">
            <div className="text-xs font-bold uppercase tracking-wide text-[#0b3c7c] border-b border-slate-200 pb-1.5">
              1. Identitas Usulan Kegiatan & Lokasi
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kode Usulan</label>
                <input
                  type="text"
                  value={kodeUsulan}
                  onChange={(e) => {
                    setKodeUsulan(e.target.value);
                    markFieldEdited();
                  }}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sektor Cipta Karya
                </label>
                <select
                  value={sektor}
                  onChange={(e) => {
                    const val = e.target.value as SektorCiptaKarya;
                    setSektor(val);
                    markFieldEdited();
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                >
                  {Object.values(SektorCiptaKarya).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Usulan Kegiatan
              </label>
              <input
                type="text"
                required
                value={namaProgram}
                onChange={(e) => {
                  setNamaProgram(e.target.value);
                  markFieldEdited();
                }}
                placeholder="Contoh: Pembangunan IPA & Jaringan Perpipaan SPAM IKK..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Kabupaten/Kota, Provinsi & Koordinat Spasial
                </span>
                {(latInput || lngInput) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLatInput('');
                      setLngInput('');
                      setPickedAddress('');
                      markFieldEdited();
                    }}
                    className="text-[11px] text-blue-700 hover:underline cursor-pointer"
                  >
                    Reset ke Pencarian Otomatis
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Kabupaten / Kota</label>
                  <input
                    type="text"
                    value={kabupatenKota}
                    onChange={(e) => {
                      setKabupatenKota(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="Contoh: Kab. Lombok Tengah"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Provinsi</label>
                  <input
                    type="text"
                    value={provinsi}
                    onChange={(e) => {
                      setProvinsi(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="Nusa Tenggara Barat"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Kecamatan / Kawasan</label>
                  <input
                    type="text"
                    value={kecamatanKawasan}
                    onChange={(e) => {
                      setKecamatanKawasan(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="Contoh: Kec. Praya Barat"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="relative">
                <label className="block text-xs text-slate-600 mb-1">
                  Cari Titik Lokasi pada Peta (OpenStreetMap)
                </label>
                <div className="flex items-center bg-white border border-slate-300 rounded-lg px-3 py-1.5 focus-within:border-blue-700">
                  <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={locationSearchInput}
                    onChange={(e) => {
                      setLocationSearchInput(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="Ketik nama kecamatan, kota, atau lokasi infrastruktur..."
                    className="w-full text-xs focus:outline-none bg-transparent"
                  />
                </div>

                {(suggestions.length > 0 || isLoading) && (
                  <div className="absolute left-0 right-0 top-14 bg-white border border-slate-200 rounded-lg shadow-lg z-20 max-h-48 overflow-y-auto">
                    {isLoading && suggestions.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-slate-500">
                        Mencari lokasi pada peta...
                      </div>
                    ) : (
                      suggestions.map((item) => (
                        <button
                          key={item.placeId}
                          type="button"
                          onClick={() => void handleChooseSuggestion(item)}
                          className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 cursor-pointer"
                        >
                          <div className="font-medium text-slate-900">{item.displayName}</div>
                          <div className="text-[11px] text-slate-500 truncate">{item.label}</div>
                        </button>
                      ))
                    )}
                    <div className="px-3 py-1 bg-slate-50 text-[10px] text-slate-400 text-right">
                      OpenStreetMap
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Latitude (Opsional)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={latInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const pairMatch = raw.match(
                        /^\s*(-?\d+(?:[.,]\d+)?)\s*(?:[;\s]+|,\s+)(-?\d+(?:[.,]\d+)?)\s*$/
                      );
                      if (pairMatch) {
                        setLatInput(pairMatch[1]);
                        setLngInput(pairMatch[2]);
                      } else {
                        setLatInput(raw);
                      }
                      markFieldEdited();
                    }}
                    placeholder="-8.5833 (Otomatis)"
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Longitude (Opsional)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={lngInput}
                    onChange={(e) => {
                      setLngInput(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="116.1167 (Otomatis)"
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Radius Layanan (km)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={serviceRadiusKm}
                    onChange={(e) => {
                      setServiceRadiusKm(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="4.0"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Koridor (Opsional)</label>
                  <input
                    type="text"
                    value={corridorGroup}
                    onChange={(e) => {
                      setCorridorGroup(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="SPAM Regional"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 2. Gambaran Umum, Urgensi Strategis, & Lingkup Pekerjaan */}
          <section className="space-y-4">
            <div className="text-xs font-bold uppercase tracking-wide text-[#0b3c7c] border-b border-slate-200 pb-1.5">
              2. Gambaran Umum, Urgensi Strategis & Lingkup Pekerjaan
            </div>

            {/* Gambaran Umum */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <InlineFormattedParagraphEditor
                label="Gambaran Umum (Sinkron dengan Profil Usulan)"
                value={gambaranParagraf}
                onChange={(val) => {
                  setGambaranParagraf(val);
                  markFieldEdited();
                }}
                ariaLabel="Paragraf Gambaran Umum Formulir"
                placeholder="Tulis gambaran umum... Gunakan **teks** untuk Bold, *teks* untuk Italic, dan tombol 1.2.3 untuk penomoran."
                rows={4}
                showActions={false}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200/80">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Isian Terstruktur — Latar Belakang
                  </label>
                  <textarea
                    rows={2}
                    value={latarBelakang}
                    onChange={(e) => {
                      const next = e.target.value;
                      const prevComposite = buildCompositeGambaran(latarBelakang, dasarPenugasan);
                      setLatarBelakang(next);
                      if (!gambaranParagraf.trim() || gambaranParagraf.trim() === prevComposite.trim()) {
                        setGambaranParagraf(buildCompositeGambaran(next, dasarPenugasan));
                      }
                      markFieldEdited();
                    }}
                    placeholder="Jelaskan latar belakang pelaksanaan kegiatan..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Isian Terstruktur — Dasar Penugasan
                  </label>
                  <textarea
                    rows={2}
                    value={dasarPenugasan}
                    onChange={(e) => {
                      const next = e.target.value;
                      const prevComposite = buildCompositeGambaran(latarBelakang, dasarPenugasan);
                      setDasarPenugasan(next);
                      if (!gambaranParagraf.trim() || gambaranParagraf.trim() === prevComposite.trim()) {
                        setGambaranParagraf(buildCompositeGambaran(latarBelakang, next));
                      }
                      markFieldEdited();
                    }}
                    placeholder="Dasar penugasan, dokumen perencanaan induk, atau arahan strategis..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>
            </div>

            {/* Urgensi Strategis */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <InlineFormattedParagraphEditor
                label="Urgensi Strategis (Sinkron dengan Profil Usulan)"
                value={urgensiParagraf}
                onChange={(val) => {
                  setUrgensiParagraf(val);
                  markFieldEdited();
                }}
                ariaLabel="Paragraf Urgensi Strategis Formulir"
                placeholder="Tulis urgensi strategis... Gunakan **teks** untuk Bold, *teks* untuk Italic, dan tombol 1.2.3 untuk penomoran."
                rows={4}
                showActions={false}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200/80">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Isian Terstruktur — Dukungan PN / PKPN / Prioritas Lainnya
                  </label>
                  <textarea
                    rows={2}
                    value={prioritasNasional}
                    onChange={(e) => {
                      const next = e.target.value;
                      const prevComposite = buildCompositeUrgensi(prioritasNasional, manfaatKegiatan);
                      setPrioritasNasional(next);
                      if (!urgensiParagraf.trim() || urgensiParagraf.trim() === prevComposite.trim()) {
                        setUrgensiParagraf(buildCompositeUrgensi(next, manfaatKegiatan));
                      }
                      markFieldEdited();
                    }}
                    placeholder="Jelaskan dukungan kegiatan terhadap PN, PKPN, dan/atau prioritas lainnya..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Isian Terstruktur — Manfaat Kegiatan
                  </label>
                  <textarea
                    rows={2}
                    value={manfaatKegiatan}
                    onChange={(e) => {
                      const next = e.target.value;
                      const prevComposite = buildCompositeUrgensi(prioritasNasional, manfaatKegiatan);
                      setManfaatKegiatan(next);
                      if (!urgensiParagraf.trim() || urgensiParagraf.trim() === prevComposite.trim()) {
                        setUrgensiParagraf(buildCompositeUrgensi(prioritasNasional, next));
                      }
                      markFieldEdited();
                    }}
                    placeholder="Jelaskan manfaat langsung kegiatan bagi wilayah & masyarakat..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>
            </div>

            {/* Lingkup Pekerjaan */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <InlineFormattedParagraphEditor
                label="Lingkup Pekerjaan (Sinkron dengan Profil Usulan — Bold, Italic, 1.2.3)"
                value={lingkupText}
                onChange={(val) => {
                  setLingkupText(val);
                  markFieldEdited();
                }}
                ariaLabel="Paragraf Lingkup Pekerjaan Formulir"
                placeholder={'Pembangunan Intake & IPA Kapasitas 100 L/detik\nPemasangan Jaringan Perpipaan Transmisi & Distribusi Utama'}
                rows={5}
                showActions={false}
              />
            </div>
          </section>

          {/* 3. Kebutuhan Anggaran & Output–Outcome */}
          <section className="space-y-4">
            <div className="text-xs font-bold uppercase tracking-wide text-[#0b3c7c] border-b border-slate-200 pb-1.5">
              3. Kebutuhan Anggaran & Output–Outcome
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Kebutuhan Pagu Tahun Anggaran 2027–2030 (Rp Miliar)
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                    Total Pagu: {formatRpMiliar(liveTotalPagu)}
                  </span>
                  <div className="inline-flex bg-white border border-slate-200 p-0.5 rounded-md">
                    {(['SYC', 'MYC'] as const).map((skema) => (
                      <button
                        key={skema}
                        type="button"
                        onClick={() => {
                          setSkemaKontrak(skema);
                          markFieldEdited();
                        }}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                          skemaKontrak === skema
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {skema}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    { key: '2027', label: 'TA 2027', val: pagu2027, setter: setPagu2027 },
                    { key: '2028', label: 'TA 2028', val: pagu2028, setter: setPagu2028 },
                    { key: '2029', label: 'TA 2029', val: pagu2029, setter: setPagu2029 },
                    { key: '2030', label: 'TA 2030', val: pagu2030, setter: setPagu2030 },
                  ] as const
                ).map((item) => (
                  <div key={item.label}>
                    <label className="block text-[11px] text-slate-600 mb-1">{item.label}</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.val}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        const prevComp = buildCompositeAnggaran(
                          pagu2027,
                          pagu2028,
                          pagu2029,
                          pagu2030,
                          sumberDana,
                          keteranganAnggaran
                        );
                        item.setter(nextVal);
                        if (
                          !kebutuhanAnggaranParagraf.trim() ||
                          kebutuhanAnggaranParagraf.trim() === prevComp.trim()
                        ) {
                          setKebutuhanAnggaranParagraf(
                            buildCompositeAnggaran(
                              item.key === '2027' ? nextVal : pagu2027,
                              item.key === '2028' ? nextVal : pagu2028,
                              item.key === '2029' ? nextVal : pagu2029,
                              item.key === '2030' ? nextVal : pagu2030,
                              sumberDana,
                              keteranganAnggaran
                            )
                          );
                        }
                        markFieldEdited();
                      }}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Biaya Fisik (Rp Miliar)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={biayaFisikMiliar}
                    onChange={(e) => {
                      setBiayaFisikMiliar(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Manajemen Konstruksi / Supervisi (Rp Miliar)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={biayaSupervisiMiliar}
                    onChange={(e) => {
                      setBiayaSupervisiMiliar(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Sumber Pendanaan</label>
                  <select
                    value={sumberDana}
                    onChange={(e) => {
                      const nextSd = e.target.value as SumberDana;
                      const prevComp = buildCompositeAnggaran(
                        pagu2027,
                        pagu2028,
                        pagu2029,
                        pagu2030,
                        sumberDana,
                        keteranganAnggaran
                      );
                      setSumberDana(nextSd);
                      if (
                        !kebutuhanAnggaranParagraf.trim() ||
                        kebutuhanAnggaranParagraf.trim() === prevComp.trim()
                      ) {
                        setKebutuhanAnggaranParagraf(
                          buildCompositeAnggaran(
                            pagu2027,
                            pagu2028,
                            pagu2029,
                            pagu2030,
                            nextSd,
                            keteranganAnggaran
                          )
                        );
                      }
                      markFieldEdited();
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                  >
                    {Object.values(SumberDana).map((sd) => (
                      <option key={sd} value={sd}>
                        {sd}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Keterangan Kebutuhan Anggaran (Opsional — tampil dalam tanda kurung di Profil Usulan)
                </label>
                <input
                  type="text"
                  value={keteranganAnggaran}
                  onChange={(e) => {
                    const nextKet = e.target.value;
                    const prevComp = buildCompositeAnggaran(
                      pagu2027,
                      pagu2028,
                      pagu2029,
                      pagu2030,
                      sumberDana,
                      keteranganAnggaran
                    );
                    setKeteranganAnggaran(nextKet);
                    if (
                      !kebutuhanAnggaranParagraf.trim() ||
                      kebutuhanAnggaranParagraf.trim() === prevComp.trim()
                    ) {
                      setKebutuhanAnggaranParagraf(
                        buildCompositeAnggaran(
                          pagu2027,
                          pagu2028,
                          pagu2029,
                          pagu2030,
                          sumberDana,
                          nextKet
                        )
                      );
                    }
                    markFieldEdited();
                  }}
                  placeholder={`${sumberDana} · TA 2027–2030`}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="pt-2 border-t border-slate-200/80">
                <InlineFormattedParagraphEditor
                  label="Narasi Kebutuhan Anggaran (Sinkron dengan Profil Usulan)"
                  value={kebutuhanAnggaranParagraf}
                  onChange={(val) => {
                    setKebutuhanAnggaranParagraf(val);
                    markFieldEdited();
                  }}
                  ariaLabel="Paragraf Kebutuhan Anggaran Formulir"
                  placeholder="Contoh: Estimasi total kebutuhan anggaran sebesar **Rp 25,00 Miliar** (APBN Rupiah Murni · TA 2027)"
                  rows={3}
                  showActions={false}
                />
              </div>
            </div>

            {/* Output & Outcome */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <InlineFormattedParagraphEditor
                label="Output (Sinkron dengan Profil Usulan)"
                value={outputTambahan}
                onChange={(val) => {
                  setOutputTambahan(val);
                  markFieldEdited();
                }}
                ariaLabel="Paragraf Output Formulir"
                placeholder="Contoh: 5.000 Sambungan Rumah"
                rows={3}
                showActions={false}
              />
              <InlineFormattedParagraphEditor
                label="Outcome (Sinkron dengan Profil Usulan)"
                value={outcomeTambahan}
                onChange={(val) => {
                  setOutcomeTambahan(val);
                  markFieldEdited();
                }}
                ariaLabel="Paragraf Outcome Formulir"
                placeholder="Contoh: Peningkatan cakupan layanan air minum aman"
                rows={3}
                showActions={false}
              />
            </div>
          </section>

          {/* 4. Gambaran Lokasi Kegiatan */}
          <section className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-wide text-[#0b3c7c] border-b border-slate-200 pb-1.5">
              4. Gambaran Lokasi Kegiatan (Peta / Skema Jaringan)
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan Gambaran Lokasi / Kondisi Sistem Jaringan / Urgensitas Lokasi
              </label>
              <textarea
                rows={2}
                value={deskripsiLokasi}
                onChange={(e) => {
                  setDeskripsiLokasi(e.target.value);
                  markFieldEdited();
                }}
                placeholder="Gambaran lokasi kegiatan / kondisi sistem jaringan / kondisi awal vs rencana yang menjelaskan urgensitas kegiatan..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                <div className="font-semibold text-slate-800">
                  Gambar Peta / Skema Jaringan Lokasi (Opsional)
                </div>
                <div className="text-[11px] text-slate-500">
                  Jika tidak diunggah, Preview Usulan otomatis menampilkan Peta GIS Interaktif.
                </div>
                {imageUploadError && (
                  <div className="text-[11px] text-red-700 mt-1">{imageUploadError}</div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImageFileSelect(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-blue-700" />
                  <span>{lokasiGambarUrl ? 'Ganti Gambar' : 'Unggah Gambar'}</span>
                </button>
                {lokasiGambarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLokasiGambarUrl(undefined);
                      markFieldEdited();
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    Hapus Gambar
                  </button>
                )}
              </div>
            </div>

            {lokasiGambarUrl && (
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100 max-h-48 flex items-center justify-center">
                <img
                  src={lokasiGambarUrl}
                  alt="Pratinjau skema lokasi kegiatan"
                  className="max-h-48 w-auto object-contain"
                />
              </div>
            )}
          </section>

          {/* 5. Tabel Status Readiness Criteria (RC) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
              <div className="text-xs font-bold uppercase tracking-wide text-[#0b3c7c]">
                5. Status Readiness Criteria (RC) — Dokumen Standar &amp; Isian Baru
              </div>
              <span className="text-[11px] text-slate-500">
                Centang Status (Ada / Kurang / Sesuai), isi Keterangan, atau tambah dokumen RC baru
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kegiatan 1 (Tabel Detail RC Utama)
              </label>
              <input
                type="text"
                value={namaKegiatanUtama}
                onChange={(e) => {
                  setNamaKegiatanUtama(e.target.value);
                  markFieldEdited();
                }}
                placeholder={namaProgram || 'Nama kegiatan utama...'}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status Matriks (Manual)
                </label>
                <input
                  type="text"
                  value={statusManual}
                  onChange={(e) => {
                    setStatusManual(e.target.value);
                    markFieldEdited();
                  }}
                  placeholder="Isi status manual..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pembahasan dengan BPBPK NTB
                </label>
                <div className="flex items-center bg-white border border-slate-300 rounded-lg px-3 py-2 focus-within:border-blue-700">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={jumlahPembahasanBpbpk}
                    onChange={(e) => {
                      setJumlahPembahasanBpbpk(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="0"
                    className="w-full font-mono text-xs tabular-nums text-slate-900 bg-transparent focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-500 ml-1.5 select-none">Kali</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Link Data RC
                </label>
                <input
                  type="text"
                  value={linkDataRc}
                  onChange={(e) => {
                    setLinkDataRc(e.target.value);
                    markFieldEdited();
                  }}
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Skor Kesiapan RC (%)
                </label>
                <div className="flex items-center bg-white border border-slate-300 rounded-lg px-3 py-2 focus-within:border-blue-700">
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={skorRcInput}
                    onChange={(e) => {
                      setSkorRcInput(e.target.value);
                      markFieldEdited();
                    }}
                    placeholder="0 - 100"
                    className="w-full text-xs font-mono font-semibold tabular-nums text-slate-900 bg-transparent focus:outline-none"
                  />
                  <span className="text-xs font-mono text-slate-500 ml-1.5 select-none">%</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <th rowSpan={2} className="py-2 px-3 w-[37%] align-middle">
                      Dokumen
                    </th>
                    <th
                      colSpan={3}
                      className="py-1.5 px-2 text-center border-l border-b border-slate-200"
                    >
                      Status
                    </th>
                    <th rowSpan={2} className="py-2 px-3 border-l border-slate-200 align-middle">
                      Keterangan
                    </th>
                  </tr>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-600 text-[11px] font-semibold">
                    <th className="py-1 px-2 text-center border-l border-slate-200 w-[8%]">Ada</th>
                    <th className="py-1 px-2 text-center border-l border-slate-200 w-[8%]">Kurang</th>
                    <th className="py-1 px-2 text-center border-l border-slate-200 w-[8%]">Sesuai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {KEMENPU_RC_ROWS.map((row) => {
                    const entry = rcTable[row.key] ?? { status: '', keterangan: '' };
                    const flags = getRcChecklistFlags(entry);
                    const docLabel = entry.customLabel || row.defaultLabel;
                    return (
                      <tr key={row.key}>
                        <td className="py-1.5 px-3 text-slate-800 align-middle">
                          {row.key === 'lainnya' ? (
                            <input
                              type="text"
                              value={entry.customLabel ?? row.defaultLabel}
                              onChange={(e) =>
                                updateRcCell('lainnya', 'customLabel', e.target.value)
                              }
                              className="w-full px-2 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:border-blue-700"
                            />
                          ) : (
                            <span>{row.defaultLabel}</span>
                          )}
                        </td>
                        {(
                          [
                            { key: 'ada', label: 'Ada', accent: 'accent-emerald-700' },
                            { key: 'kurang', label: 'Kurang', accent: 'accent-amber-600' },
                            { key: 'sesuai', label: 'Sesuai', accent: 'accent-blue-700' },
                          ] as const
                        ).map((col) => (
                          <td
                            key={col.key}
                            className="py-1.5 px-2 border-l border-slate-200 align-middle text-center"
                          >
                            <input
                              type="checkbox"
                              checked={flags[col.key]}
                              onChange={() => toggleRcFlag(row.key, col.key)}
                              aria-label={`${docLabel} - ${col.label}`}
                              className={`w-4 h-4 rounded border-slate-300 cursor-pointer align-middle ${col.accent}`}
                            />
                          </td>
                        ))}
                        <td className="py-1.5 px-2 border-l border-slate-200 align-top">
                          <InlineFormattedCellEditor
                            value={entry.keterangan}
                            onChange={(val) => updateRcCell(row.key, 'keterangan', val)}
                            placeholder={row.placeholderNote}
                            ariaLabel={`Keterangan ${docLabel}`}
                            rows={2}
                          />
                        </td>
                      </tr>
                    );
                  })}

                  {customRcItems.map((item, customIdx) => {
                    const flags = getRcChecklistFlags(item);
                    const rowNum = KEMENPU_RC_ROWS.length + customIdx + 1;
                    return (
                      <tr key={item.id}>
                        <td className="py-2 px-3 text-slate-800 align-top">
                          <div className="flex items-start gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-slate-500 mt-1.5 shrink-0">
                              {rowNum}.
                            </span>
                            <div className="flex-1 space-y-1 min-w-0">
                              <input
                                type="text"
                                value={item.namaDokumen}
                                onChange={(e) =>
                                  updateCustomRcField(item.id, 'namaDokumen', e.target.value)
                                }
                                placeholder="Nama dokumen RC..."
                                className="w-full px-2 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-700"
                              />
                              <input
                                type="text"
                                value={item.acuanStandar ?? ''}
                                onChange={(e) =>
                                  updateCustomRcField(item.id, 'acuanStandar', e.target.value)
                                }
                                placeholder="Acuan / standar kelengkapan (opsional)..."
                                className="w-full px-2 py-1 text-[11px] text-slate-600 bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-700"
                              />
                            </div>
                          </div>
                        </td>
                        {(
                          [
                            { key: 'ada', label: 'Ada', accent: 'accent-emerald-700' },
                            { key: 'kurang', label: 'Kurang', accent: 'accent-amber-600' },
                            { key: 'sesuai', label: 'Sesuai', accent: 'accent-blue-700' },
                          ] as const
                        ).map((col) => (
                          <td
                            key={col.key}
                            className="py-2 px-2 border-l border-slate-200 align-middle text-center"
                          >
                            <input
                              type="checkbox"
                              checked={flags[col.key]}
                              onChange={() => toggleCustomRcFlag(item.id, col.key)}
                              aria-label={`${item.namaDokumen} - ${col.label}`}
                              className={`w-4 h-4 rounded border-slate-300 cursor-pointer align-middle ${col.accent}`}
                            />
                          </td>
                        ))}
                        <td className="py-2 px-2 border-l border-slate-200 align-top">
                          <div className="flex items-start gap-1.5">
                            <InlineFormattedCellEditor
                              value={item.keterangan}
                              onChange={(val) =>
                                updateCustomRcField(item.id, 'keterangan', val)
                              }
                              placeholder="Keterangan dokumen tambahan..."
                              ariaLabel={`Keterangan ${item.namaDokumen}`}
                              rows={2}
                              className="flex-1 min-w-0"
                            />
                            <button
                              type="button"
                              onClick={() => removeCustomRcItem(item.id)}
                              title={`Hapus dokumen "${item.namaDokumen}"`}
                              aria-label={`Hapus dokumen ${item.namaDokumen}`}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tambah Isian Baru Dokumen Readiness Criteria */}
            <div>
              {!showNewCustomRcForm ? (
                <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">
                    {customRcItems.length > 0
                      ? `Terdapat ${customRcItems.length} isian dokumen RC tambahan.`
                      : 'Perlu menambah dokumen Readiness Criteria selain 6 item standar?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewCustomRcForm(true);
                      setNewCustomRcError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0b3c7c] hover:bg-blue-900 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Isian Baru Dokumen RC</span>
                  </button>
                </div>
              ) : (
                <div className="border border-blue-200 rounded-xl p-4 bg-blue-50/40 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-blue-100 pb-2">
                    <span className="text-xs font-bold text-[#0b3c7c]">
                      Isian Baru Dokumen Readiness Criteria (RC)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewCustomRcForm(false);
                        setNewCustomRcError(null);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Nama Dokumen Readiness Criteria <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newCustomRcNama}
                        onChange={(e) => {
                          setNewCustomRcNama(e.target.value);
                          if (newCustomRcError) setNewCustomRcError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomRcItem();
                          }
                        }}
                        placeholder="Contoh: Surat Rekomendasi Teknis / Berita Acara Lahan"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Acuan / Standar Kelengkapan (Opsional)
                      </label>
                      <input
                        type="text"
                        value={newCustomRcAcuan}
                        onChange={(e) => setNewCustomRcAcuan(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomRcItem();
                          }
                        }}
                        placeholder="Contoh: Disahkan pejabat berwenang..."
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    <div className="sm:col-span-5">
                      <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Status Checklist
                      </span>
                      <div className="flex flex-wrap items-center gap-3 px-3 py-2 bg-white border border-slate-300 rounded-lg">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newCustomRcAda}
                            onChange={(e) => setNewCustomRcAda(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 accent-emerald-700 cursor-pointer"
                          />
                          <span>Ada</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newCustomRcKurang}
                            onChange={(e) => setNewCustomRcKurang(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 accent-amber-600 cursor-pointer"
                          />
                          <span>Kurang</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newCustomRcSesuai}
                            onChange={(e) => setNewCustomRcSesuai(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 accent-blue-700 cursor-pointer"
                          />
                          <span>Sesuai</span>
                        </label>
                      </div>
                    </div>
                    <div className="sm:col-span-7">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Keterangan &amp; Catatan Verifikasi
                      </label>
                      <input
                        type="text"
                        value={newCustomRcKeterangan}
                        onChange={(e) => setNewCustomRcKeterangan(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomRcItem();
                          }
                        }}
                        placeholder="Catatan kondisi dokumen atau tindak lanjut..."
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                  </div>

                  {newCustomRcError && (
                    <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                      {newCustomRcError}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewCustomRcForm(false);
                        setNewCustomRcError(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCustomRcItem}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambahkan ke Tabel RC</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 6/5 Indikator Inti RC — Kegiatan 1 (sinkron 2 arah dengan tabel di atas) */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#061459]">
                  {visibleCoreReadiness.length} Indikator Inti Readiness Criteria (RC) — Kegiatan 1
                </span>
                <span className="text-[11px] font-mono font-semibold text-blue-700">
                  {visibleCoreReadiness.filter((m) => syncedPrimaryReadiness[m.key]).length}/
                  {visibleCoreReadiness.length} terpenuhi
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {visibleCoreReadiness.map((meta) => {
                  const isChecked = Boolean(syncedPrimaryReadiness[meta.key]);
                  return (
                    <button
                      key={meta.key}
                      type="button"
                      onClick={() => handleToggleCoreReadinessSynced(meta.key)}
                      className={`text-left p-2.5 rounded-lg border transition-colors flex items-start gap-2 cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isChecked ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold leading-snug">{meta.label}</div>
                        <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                          {meta.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan Teknis &amp; Tindak Lanjut Verifikasi Balai — Kegiatan 1
              </label>
              <textarea
                rows={2}
                value={catatanTeknis}
                onChange={(e) => {
                  setCatatanTeknis(e.target.value);
                  markFieldEdited();
                }}
                placeholder="Catatan tindak lanjut Konreg atau sinkronisasi lintas sektor..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            {/* Kegiatan 2+ (Sinkron dengan Profil Usulan) */}
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#0b3c7c]">
                    Detail Status RC — Kegiatan 2 &amp; Seterusnya
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Seluruh perubahan di sini otomatis sinkron dengan Profil Usulan.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAddAdditionalRcSection}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0b3c7c] hover:bg-blue-900 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Kegiatan {additionalRcTables.length + 2}</span>
                </button>
              </div>
              {additionalRcTables.map((sec, idx) => (
                <AdditionalRcSectionCard
                  key={sec.id}
                  section={sec}
                  sectionNumber={idx + 2}
                  sektor={sektor}
                  canEdit={true}
                  onChange={handleUpdateAdditionalRcSection}
                  onDelete={handleDeleteAdditionalRcSection}
                  onSave={editingProposal ? () => triggerManualSave(true) : undefined}
                />
              ))}
            </div>
          </section>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {editingProposal && onRequestDelete ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestDelete(editingProposal);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Usulan</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Batal
            </button>
            {editingProposal && (
              <button
                type="button"
                onClick={() => triggerManualSave(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{editingProposal ? 'Simpan Perubahan' : 'Simpan Usulan Baru'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
