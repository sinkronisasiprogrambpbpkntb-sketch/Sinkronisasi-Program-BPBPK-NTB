import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  ListChecks,
  MapPin,
  MessageSquarePlus,
  MessageSquareText,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  formatRpMiliar,
  getReadinessScore,
  getTotalPaguUsulan,
  SEKTOR_SHORT_LABELS,
} from '../data/initialProposals';
import {
  DiscussionFollowUpStatus,
  DiscussionForumType,
  ProposalDiscussionEntry,
  UsulanProgram,
} from '../types/ciptaKarya';

interface DiscussionViewProps {
  proposals: UsulanProgram[];
  canEdit: boolean;
  canManageProposal: (p: UsulanProgram) => boolean;
  onSaveProposal: (updated: UsulanProgram) => Promise<void> | void;
  onPreviewProposal: (id: string) => void;
  onFocusOnMap: (id: string) => void;
  onNotice: (message: string) => void;
}

type DisplayMode = 'PER_USULAN' | 'SEMUA_SESI';
type ProposalDiscussionFilter = 'ALL' | 'DISCUSSED' | 'UNDISCUSSED' | 'OPEN_ACTION';
type SortOption = 'LATEST' | 'MOST_DISCUSSED' | 'HIGHEST_PAGU' | 'HIGHEST_RC';

const FORUM_OPTIONS: DiscussionForumType[] = [
  'Desk Konreg',
  'Pembahasan Wilayah',
  'Rapat Koordinasi',
  'Verifikasi Lapangan',
  'Rapat Teknis Balai',
  'Lainnya',
];

const FOLLOW_UP_STATUS_OPTIONS: DiscussionFollowUpStatus[] = [
  'Terbuka',
  'Proses',
  'Selesai',
];

const STATUS_BADGE_STYLES: Record<DiscussionFollowUpStatus, string> = {
  Terbuka: 'bg-amber-50 text-amber-800 border border-amber-200',
  Proses: 'bg-blue-50 text-blue-800 border border-blue-200',
  Selesai: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
};

const FORUM_BADGE_STYLES: Record<DiscussionForumType, string> = {
  'Desk Konreg': 'bg-[#EEF2FA] text-[#061459] border border-[#C7D3E8]',
  'Pembahasan Wilayah': 'bg-indigo-50 text-indigo-800 border border-indigo-200',
  'Rapat Koordinasi': 'bg-sky-50 text-sky-800 border border-sky-200',
  'Verifikasi Lapangan': 'bg-teal-50 text-teal-800 border border-teal-200',
  'Rapat Teknis Balai': 'bg-slate-100 text-slate-700 border border-slate-200',
  Lainnya: 'bg-slate-50 text-slate-600 border border-slate-200',
};

function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function formatDateIndo(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  return `${d} ${months[(m ?? 1) - 1] ?? ''} ${y}`;
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getProposalDiscussions(p: UsulanProgram): ProposalDiscussionEntry[] {
  const list = p.templateDetails?.riwayatPembahasan;
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
}

function getProposalTotalSessions(p: UsulanProgram): number {
  const entriesCount = getProposalDiscussions(p).length;
  const manualCount = p.templateDetails?.jumlahPembahasanBpbpk ?? 0;
  return Math.max(entriesCount, manualCount);
}

interface DiscussionModalState {
  isOpen: boolean;
  proposalId: string;
  editingEntry: ProposalDiscussionEntry | null;
}

const TODAY_ISO = () => new Date().toISOString().slice(0, 10);

export const DiscussionView: React.FC<DiscussionViewProps> = ({
  proposals,
  canEdit,
  canManageProposal,
  onSaveProposal,
  onPreviewProposal,
  onFocusOnMap,
  onNotice,
}) => {
  const [displayMode, setDisplayMode] = useState<DisplayMode>('PER_USULAN');
  const [statusFilter, setStatusFilter] = useState<ProposalDiscussionFilter>('ALL');
  const [forumFilter, setForumFilter] = useState<'ALL' | DiscussionForumType>('ALL');
  const [followUpFilter, setFollowUpFilter] = useState<'ALL' | DiscussionFollowUpStatus>('ALL');
  const [sortOption, setSortOption] = useState<SortOption>('LATEST');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Modal state for Add / Edit discussion entry
  const [modalState, setModalState] = useState<DiscussionModalState>({
    isOpen: false,
    proposalId: '',
    editingEntry: null,
  });
  const [formProposalId, setFormProposalId] = useState<string>('');
  const [formTanggal, setFormTanggal] = useState<string>(TODAY_ISO());
  const [formForum, setFormForum] = useState<DiscussionForumType>('Rapat Teknis Balai');
  const [formTopik, setFormTopik] = useState<string>('');
  const [formPimpinan, setFormPimpinan] = useState<string>('');
  const [formRingkasan, setFormRingkasan] = useState<string>('');
  const [formTindakLanjut, setFormTindakLanjut] = useState<string>('');
  const [formPic, setFormPic] = useState<string>('');
  const [formTargetSelesai, setFormTargetSelesai] = useState<string>('');
  const [formStatus, setFormStatus] = useState<DiscussionFollowUpStatus>('Terbuka');
  const [formTautan, setFormTautan] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // In-app delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<{
    proposal: UsulanProgram;
    entry: ProposalDiscussionEntry;
  } | null>(null);

  const editableProposals = useMemo(
    () => proposals.filter((p) => canManageProposal(p)),
    [proposals, canManageProposal]
  );

  // Flattened timeline rows across current filtered proposals
  const allEntries = useMemo(() => {
    const rows: Array<{
      proposal: UsulanProgram;
      entry: ProposalDiscussionEntry;
    }> = [];
    for (const p of proposals) {
      for (const entry of getProposalDiscussions(p)) {
        rows.push({ proposal: p, entry });
      }
    }
    return rows.sort((a, b) => {
      const dateCmp = b.entry.tanggal.localeCompare(a.entry.tanggal);
      if (dateCmp !== 0) return dateCmp;
      return (b.entry.createdAt ?? '').localeCompare(a.entry.createdAt ?? '');
    });
  }, [proposals]);

  // Global KPI stats
  const stats = useMemo(() => {
    let totalSessions = 0;
    let totalRecorded = 0;
    let discussedProposals = 0;
    let openActions = 0;
    let processActions = 0;
    let doneActions = 0;

    for (const p of proposals) {
      const entries = getProposalDiscussions(p);
      const count = getProposalTotalSessions(p);
      totalSessions += count;
      totalRecorded += entries.length;
      if (count > 0) discussedProposals += 1;
      for (const e of entries) {
        if (e.statusTindakLanjut === 'Terbuka') openActions += 1;
        else if (e.statusTindakLanjut === 'Proses') processActions += 1;
        else doneActions += 1;
      }
    }

    return {
      totalProposals: proposals.length,
      totalSessions,
      totalRecorded,
      discussedProposals,
      undiscussedProposals: Math.max(0, proposals.length - discussedProposals),
      openActions,
      processActions,
      doneActions,
      activeActions: openActions + processActions,
      discussionCoveragePct:
        proposals.length > 0 ? Math.round((discussedProposals / proposals.length) * 100) : 0,
    };
  }, [proposals]);

  // Filtered & sorted proposals for "Per Usulan" mode
  const filteredProposals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = proposals.filter((p) => {
      const entries = getProposalDiscussions(p);
      const totalCount = getProposalTotalSessions(p);
      const hasOpenAction = entries.some((e) => e.statusTindakLanjut !== 'Selesai');

      if (statusFilter === 'DISCUSSED' && totalCount === 0) return false;
      if (statusFilter === 'UNDISCUSSED' && totalCount > 0) return false;
      if (statusFilter === 'OPEN_ACTION' && !hasOpenAction) return false;

      if (forumFilter !== 'ALL' && !entries.some((e) => e.forum === forumFilter)) {
        return false;
      }

      if (
        followUpFilter !== 'ALL' &&
        !entries.some((e) => e.statusTindakLanjut === followUpFilter)
      ) {
        return false;
      }

      if (!q) return true;
      const inProposal =
        p.kodeUsulan.toLowerCase().includes(q) ||
        p.namaProgram.toLowerCase().includes(q) ||
        p.kabupatenKota.toLowerCase().includes(q) ||
        p.kecamatanKawasan.toLowerCase().includes(q) ||
        p.sektor.toLowerCase().includes(q);
      if (inProposal) return true;

      return entries.some(
        (e) =>
          e.topik.toLowerCase().includes(q) ||
          e.ringkasanHasil.toLowerCase().includes(q) ||
          (e.tindakLanjut ?? '').toLowerCase().includes(q) ||
          (e.pic ?? '').toLowerCase().includes(q) ||
          (e.pimpinanPeserta ?? '').toLowerCase().includes(q) ||
          e.forum.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortOption === 'MOST_DISCUSSED') {
        const diff = getProposalTotalSessions(b) - getProposalTotalSessions(a);
        if (diff !== 0) return diff;
      } else if (sortOption === 'HIGHEST_PAGU') {
        const diff = getTotalPaguUsulan(b.pagu) - getTotalPaguUsulan(a.pagu);
        if (diff !== 0) return diff;
      } else if (sortOption === 'HIGHEST_RC') {
        const diff =
          getReadinessScore(b.readiness, b.skorRc, b.sektor).percentage -
          getReadinessScore(a.readiness, a.skorRc, a.sektor).percentage;
        if (diff !== 0) return diff;
      } else {
        const aLatest = getProposalDiscussions(a)[0]?.tanggal ?? '';
        const bLatest = getProposalDiscussions(b)[0]?.tanggal ?? '';
        if (aLatest !== bLatest) return bLatest.localeCompare(aLatest);
        const countDiff = getProposalTotalSessions(b) - getProposalTotalSessions(a);
        if (countDiff !== 0) return countDiff;
      }
      return a.kodeUsulan.localeCompare(b.kodeUsulan);
    });
  }, [proposals, statusFilter, forumFilter, followUpFilter, sortOption, searchQuery]);

  // Filtered rows for "Semua Sesi" chronological view
  const filteredTimelineRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter(({ proposal: p, entry: e }) => {
      if (forumFilter !== 'ALL' && e.forum !== forumFilter) return false;
      if (followUpFilter !== 'ALL' && e.statusTindakLanjut !== followUpFilter) return false;
      if (statusFilter === 'OPEN_ACTION' && e.statusTindakLanjut === 'Selesai') return false;
      if (!q) return true;
      return (
        p.kodeUsulan.toLowerCase().includes(q) ||
        p.namaProgram.toLowerCase().includes(q) ||
        p.kabupatenKota.toLowerCase().includes(q) ||
        e.topik.toLowerCase().includes(q) ||
        e.ringkasanHasil.toLowerCase().includes(q) ||
        (e.tindakLanjut ?? '').toLowerCase().includes(q) ||
        (e.pic ?? '').toLowerCase().includes(q) ||
        (e.pimpinanPeserta ?? '').toLowerCase().includes(q) ||
        e.forum.toLowerCase().includes(q)
      );
    });
  }, [allEntries, forumFilter, followUpFilter, statusFilter, searchQuery]);

  const hasActiveFilter =
    statusFilter !== 'ALL' ||
    forumFilter !== 'ALL' ||
    followUpFilter !== 'ALL' ||
    searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setStatusFilter('ALL');
    setForumFilter('ALL');
    setFollowUpFilter('ALL');
    setSearchQuery('');
    setSortOption('LATEST');
  };

  const openAddModal = (proposalId?: string) => {
    const targetId = proposalId || editableProposals[0]?.id || proposals[0]?.id || '';
    setModalState({ isOpen: true, proposalId: proposalId ?? '', editingEntry: null });
    setFormProposalId(targetId);
    setFormTanggal(TODAY_ISO());
    setFormForum('Rapat Teknis Balai');
    setFormTopik('');
    setFormPimpinan('');
    setFormRingkasan('');
    setFormTindakLanjut('');
    setFormPic('');
    setFormTargetSelesai('');
    setFormStatus('Terbuka');
    setFormTautan('');
    setFormError(null);
  };

  const openEditModal = (proposal: UsulanProgram, entry: ProposalDiscussionEntry) => {
    setModalState({ isOpen: true, proposalId: proposal.id, editingEntry: entry });
    setFormProposalId(proposal.id);
    setFormTanggal(entry.tanggal || TODAY_ISO());
    setFormForum(entry.forum);
    setFormTopik(entry.topik);
    setFormPimpinan(entry.pimpinanPeserta ?? '');
    setFormRingkasan(entry.ringkasanHasil);
    setFormTindakLanjut(entry.tindakLanjut ?? '');
    setFormPic(entry.pic ?? '');
    setFormTargetSelesai(entry.targetSelesai ?? '');
    setFormStatus(entry.statusTindakLanjut);
    setFormTautan(entry.tautanNotulen ?? '');
    setFormError(null);
  };

  const closeModal = () => {
    setModalState({ isOpen: false, proposalId: '', editingEntry: null });
    setFormError(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || isSaving) return;

    const targetProposal = proposals.find((p) => p.id === formProposalId);
    if (!targetProposal) {
      setFormError('Pilih paket usulan yang akan dibahas terlebih dahulu.');
      return;
    }
    if (!formTopik.trim()) {
      setFormError('Topik atau agenda pembahasan wajib diisi.');
      return;
    }
    if (!formRingkasan.trim()) {
      setFormError('Ringkasan hasil atau arahan pembahasan wajib diisi.');
      return;
    }
    const cleanUrl = formTautan.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      setFormError('Tautan notulen harus diawali dengan http:// atau https://.');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    const existingEntries = getProposalDiscussions(targetProposal);
    const isEditing = Boolean(modalState.editingEntry);

    const savedEntry: ProposalDiscussionEntry = {
      id: modalState.editingEntry?.id ?? `pemb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tanggal: formTanggal || TODAY_ISO(),
      forum: formForum,
      topik: formTopik.trim(),
      pimpinanPeserta: formPimpinan.trim(),
      ringkasanHasil: formRingkasan.trim(),
      tindakLanjut: formTindakLanjut.trim(),
      pic: formPic.trim(),
      targetSelesai: formTargetSelesai.trim(),
      statusTindakLanjut: formStatus,
      tautanNotulen: cleanUrl,
      createdAt: modalState.editingEntry?.createdAt ?? new Date().toISOString(),
    };

    const nextEntries = isEditing
      ? existingEntries.map((item) => (item.id === savedEntry.id ? savedEntry : item))
      : [savedEntry, ...existingEntries];

    nextEntries.sort((a, b) => b.tanggal.localeCompare(a.tanggal));

    const prevCount = targetProposal.templateDetails?.jumlahPembahasanBpbpk ?? 0;
    const nextCount = isEditing
      ? Math.max(prevCount, nextEntries.length)
      : Math.max(prevCount + 1, nextEntries.length);

    const updatedProposal: UsulanProgram = {
      ...targetProposal,
      templateDetails: {
        ...(targetProposal.templateDetails ?? {}),
        riwayatPembahasan: nextEntries,
        jumlahPembahasanBpbpk: nextCount,
      },
      updatedAt: TODAY_ISO(),
    };

    try {
      await onSaveProposal(updatedProposal);
      setExpandedIds((prev) => ({ ...prev, [targetProposal.id]: true }));
      closeModal();
      onNotice(
        isEditing
          ? `Notulensi pembahasan "${savedEntry.topik}" pada usulan ${targetProposal.kodeUsulan} diperbarui.`
          : `Sesi pembahasan baru untuk usulan ${targetProposal.kodeUsulan} berhasil dicatat (${nextCount} Kali).`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !canEdit) return;
    const { proposal, entry } = pendingDelete;
    const existingEntries = getProposalDiscussions(proposal);
    const nextEntries = existingEntries.filter((item) => item.id !== entry.id);
    const prevCount = proposal.templateDetails?.jumlahPembahasanBpbpk ?? 0;
    const nextCount =
      prevCount > nextEntries.length ? Math.max(nextEntries.length, prevCount - 1) : nextEntries.length;

    const updatedProposal: UsulanProgram = {
      ...proposal,
      templateDetails: {
        ...(proposal.templateDetails ?? {}),
        riwayatPembahasan: nextEntries,
        jumlahPembahasanBpbpk: nextCount,
      },
      updatedAt: TODAY_ISO(),
    };

    setPendingDelete(null);
    await onSaveProposal(updatedProposal);
    onNotice(`Catatan pembahasan "${entry.topik}" telah dihapus dari usulan ${proposal.kodeUsulan}.`);
  };

  const handleCycleStatus = async (proposal: UsulanProgram, entry: ProposalDiscussionEntry) => {
    if (!canEdit || !canManageProposal(proposal)) return;
    const order: DiscussionFollowUpStatus[] = ['Terbuka', 'Proses', 'Selesai'];
    const nextStatus = order[(order.indexOf(entry.statusTindakLanjut) + 1) % order.length];
    const nextEntries = getProposalDiscussions(proposal).map((item) =>
      item.id === entry.id ? { ...item, statusTindakLanjut: nextStatus } : item
    );

    const updatedProposal: UsulanProgram = {
      ...proposal,
      templateDetails: {
        ...(proposal.templateDetails ?? {}),
        riwayatPembahasan: nextEntries,
      },
      updatedAt: TODAY_ISO(),
    };
    await onSaveProposal(updatedProposal);
    onNotice(`Status tindak lanjut diperbarui menjadi "${nextStatus}".`);
  };

  const handleExportCsv = () => {
    const header = [
      'Kode Usulan',
      'Nama Program',
      'Sektor',
      'Kabupaten/Kota',
      'Total Pagu (Rp Miliar)',
      'Jumlah Pembahasan (Kali)',
      'Tanggal Pembahasan',
      'Forum',
      'Topik / Agenda',
      'Pimpinan / Peserta',
      'Ringkasan Hasil / Arahan',
      'Tindak Lanjut',
      'PIC',
      'Target Selesai',
      'Status Tindak Lanjut',
      'Tautan Notulen',
    ];

    const lines: string[] = [header.map(escapeCsvCell).join(',')];

    if (displayMode === 'SEMUA_SESI') {
      for (const { proposal: p, entry: e } of filteredTimelineRows) {
        lines.push(
          [
            p.kodeUsulan,
            p.namaProgram,
            SEKTOR_SHORT_LABELS[p.sektor],
            p.kabupatenKota,
            getTotalPaguUsulan(p.pagu).toFixed(2),
            getProposalTotalSessions(p),
            e.tanggal,
            e.forum,
            e.topik,
            e.pimpinanPeserta ?? '',
            e.ringkasanHasil,
            e.tindakLanjut ?? '',
            e.pic ?? '',
            e.targetSelesai ?? '',
            e.statusTindakLanjut,
            e.tautanNotulen ?? '',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    } else {
      for (const p of filteredProposals) {
        const entries = getProposalDiscussions(p);
        if (entries.length === 0) {
          lines.push(
            [
              p.kodeUsulan,
              p.namaProgram,
              SEKTOR_SHORT_LABELS[p.sektor],
              p.kabupatenKota,
              getTotalPaguUsulan(p.pagu).toFixed(2),
              getProposalTotalSessions(p),
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ]
              .map(escapeCsvCell)
              .join(',')
          );
        } else {
          for (const e of entries) {
            lines.push(
              [
                p.kodeUsulan,
                p.namaProgram,
                SEKTOR_SHORT_LABELS[p.sektor],
                p.kabupatenKota,
                getTotalPaguUsulan(p.pagu).toFixed(2),
                getProposalTotalSessions(p),
                e.tanggal,
                e.forum,
                e.topik,
                e.pimpinanPeserta ?? '',
                e.ringkasanHasil,
                e.tindakLanjut ?? '',
                e.pic ?? '',
                e.targetSelesai ?? '',
                e.statusTindakLanjut,
                e.tautanNotulen ?? '',
              ]
                .map(escapeCsvCell)
                .join(',')
            );
          }
        }
      }
    }

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `rekap-pembahasan-bpbpk-ntb-${TODAY_ISO()}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    onNotice('Rekap pembahasan berhasil diekspor ke CSV.');
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D7E0F0] rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Total Sesi Pembahasan</span>
            <MessageSquareText className="w-4 h-4 text-[#0A1D6E]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#061459]">
            {stats.totalSessions} <span className="text-sm font-semibold text-slate-500">Sesi</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.totalRecorded} notulensi tercatat · tersinkron dengan Matriks RC
          </div>
        </div>

        <div className="bg-white border border-[#D7E0F0] rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Cakupan Usulan Dibahas</span>
            <Users className="w-4 h-4 text-[#0A1D6E]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#061459]">
            {stats.discussedProposals}
            <span className="text-sm font-semibold text-slate-500"> / {stats.totalProposals}</span>
          </div>
          <div className="mt-2 w-full h-1.5 rounded-full bg-[#EEF2FA] overflow-hidden">
            <div
              className="h-full bg-[#E89611] rounded-full transition-all"
              style={{ width: `${stats.discussionCoveragePct}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.discussionCoveragePct}% paket sudah dibahas · {stats.undiscussedProposals} belum
          </div>
        </div>

        <div className="bg-white border border-[#D7E0F0] rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Tindak Lanjut Aktif</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-700">
            {stats.activeActions} <span className="text-sm font-semibold text-slate-500">Item</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {stats.openActions} terbuka · {stats.processActions} dalam proses
          </div>
        </div>

        <div className="bg-white border border-[#D7E0F0] rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Tindak Lanjut Selesai</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {stats.doneActions} <span className="text-sm font-semibold text-slate-500">Item</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Arahan rapat & revisi dokumen telah dituntaskan
          </div>
        </div>
      </section>

      {/* Filter & Actions Bar */}
      <section className="bg-white border border-[#D7E0F0] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#061459]">
              Catatan & Tindak Lanjut Pembahasan BPBPK NTB
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekap hasil Desk Konreg, Pembahasan Wilayah, Rapat Koordinasi, dan Verifikasi Lapangan
              yang tersinkron dengan kolom Pembahasan pada Matriks Usulan & RC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#061459] bg-[#EEF2FA] hover:bg-[#E1E8F5] border border-[#C7D3E8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => openAddModal()}
                disabled={proposals.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#051044] bg-[#E89611] hover:bg-[#d8890e] disabled:opacity-50 rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Catat Pembahasan</span>
              </button>
            )}
          </div>
        </div>

        {/* Mode Switcher + Search */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-[#E5ECF7]">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Display Mode Toggle */}
            <div
              className="inline-flex items-center p-1 bg-[#EEF2FA] rounded-lg"
              role="group"
              aria-label="Mode Tampilan Pembahasan"
            >
              <button
                type="button"
                onClick={() => setDisplayMode('PER_USULAN')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'PER_USULAN'
                    ? 'bg-white text-[#061459] shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-[#061459]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Per Usulan ({filteredProposals.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('SEMUA_SESI')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'SEMUA_SESI'
                    ? 'bg-white text-[#061459] shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-[#061459]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Linimasa Sesi ({filteredTimelineRows.length})</span>
              </button>
            </div>

            {/* Proposal Discussion Filter */}
            {displayMode === 'PER_USULAN' && (
              <div
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EEF2FA] rounded-lg"
                role="group"
                aria-label="Filter Status Pembahasan"
              >
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'DISCUSSED', label: 'Sudah Dibahas' },
                    { id: 'UNDISCUSSED', label: 'Belum Dibahas' },
                    { id: 'OPEN_ACTION', label: 'Tindak Lanjut Aktif' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === opt.id
                        ? 'bg-white text-[#061459] shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-[#061459]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative w-full xl:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari usulan, topik, hasil, PIC..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20 focus:border-[#0A1D6E]"
            />
          </div>
        </div>

        {/* Secondary Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
            <Filter className="w-3.5 h-3.5" />
            Filter:
          </span>

          <select
            value={forumFilter}
            onChange={(e) => setForumFilter(e.target.value as 'ALL' | DiscussionForumType)}
            aria-label="Filter Forum Pembahasan"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
          >
            <option value="ALL">Semua Forum Pembahasan</option>
            {FORUM_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            value={followUpFilter}
            onChange={(e) =>
              setFollowUpFilter(e.target.value as 'ALL' | DiscussionFollowUpStatus)
            }
            aria-label="Filter Status Tindak Lanjut"
            className="px-2.5 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
          >
            <option value="ALL">Semua Status Tindak Lanjut</option>
            {FOLLOW_UP_STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {displayMode === 'PER_USULAN' && (
            <select
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
              aria-label="Urutkan Daftar Pembahasan"
              className="px-2.5 py-1.5 text-xs bg-white border border-[#C7D3E8] rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
            >
              <option value="LATEST">Urutkan: Terbaru Dibahas</option>
              <option value="MOST_DISCUSSED">Urutkan: Pembahasan Terbanyak</option>
              <option value="HIGHEST_PAGU">Urutkan: Pagu Terbesar</option>
              <option value="HIGHEST_RC">Urutkan: Skor RC Tertinggi</option>
            </select>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#061459] bg-[#EEF2FA] hover:bg-[#E1E8F5] border border-[#C7D3E8] rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </section>

      {/* Content Area: Per Usulan */}
      {displayMode === 'PER_USULAN' && (
        <section className="space-y-3">
          {filteredProposals.length === 0 ? (
            <div className="bg-white border border-[#D7E0F0] rounded-xl p-10 text-center space-y-2">
              <MessageSquareText className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-[#061459]">
                Tidak ada usulan yang cocok dengan filter
              </div>
              <p className="text-xs text-slate-500">
                Ubah kata kunci pencarian atau reset filter untuk melihat seluruh daftar pembahasan.
              </p>
            </div>
          ) : (
            filteredProposals.map((p) => {
              const entries = getProposalDiscussions(p);
              const totalSessions = getProposalTotalSessions(p);
              const rc = getReadinessScore(p.readiness, p.skorRc, p.sektor);
              const totalPagu = getTotalPaguUsulan(p.pagu);
              const openCount = entries.filter((e) => e.statusTindakLanjut !== 'Selesai').length;
              const isExpanded = Boolean(expandedIds[p.id]);
              const latest = entries[0];
              const allowEditProposal = canEdit && canManageProposal(p);

              return (
                <article
                  key={p.id}
                  className="bg-white border border-[#D7E0F0] rounded-xl overflow-hidden transition-shadow hover:shadow-xs"
                >
                  {/* Proposal Summary Header */}
                  <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-[#061459] bg-[#EEF2FA] border border-[#C7D3E8] px-2 py-0.5 rounded">
                          {p.kodeUsulan}
                        </span>
                        <span className="text-slate-600 font-medium">
                          {SEKTOR_SHORT_LABELS[p.sektor]}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          |
                        </span>
                        <span className="text-slate-600">{p.kabupatenKota}</span>
                        <span className="text-slate-300" aria-hidden="true">
                          |
                        </span>
                        <span className="font-mono tabular-nums text-slate-700 font-medium">
                          {formatRpMiliar(totalPagu)}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          |
                        </span>
                        <span className="font-mono tabular-nums text-[#061459] font-semibold">
                          RC {rc.percentage}% ({rc.completed}/{rc.total})
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {p.namaProgram}
                      </h3>

                      {latest ? (
                        <p className="text-xs text-slate-600 line-clamp-2">
                          <span className="font-semibold text-[#061459]">
                            {formatDateIndo(latest.tanggal)} · {latest.forum}:
                          </span>{' '}
                          {latest.topik} — {latest.ringkasanHasil}
                        </p>
                      ) : totalSessions > 0 ? (
                        <p className="text-xs text-slate-500 italic">
                          Tercatat {totalSessions} kali pembahasan pada Matriks Usulan & RC (belum
                          ada rincian notulensi).
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400 italic">
                          Belum ada catatan pembahasan untuk usulan ini.
                        </p>
                      )}
                    </div>

                    {/* Right Badges & Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold font-mono tabular-nums border ${
                          totalSessions > 0
                            ? 'bg-[#EEF2FA] text-[#061459] border-[#C7D3E8]'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        <MessageSquareText className="w-3.5 h-3.5 text-[#E89611]" />
                        {totalSessions}x Bahas
                      </span>

                      {openCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          {openCount} Aktif
                        </span>
                      )}

                      {allowEditProposal && (
                        <button
                          type="button"
                          onClick={() => openAddModal(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#051044] bg-[#E89611] hover:bg-[#d8890e] rounded-lg transition-colors cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5" />
                          <span>Tambah Sesi</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onPreviewProposal(p.id)}
                        className="p-1.5 text-slate-600 hover:text-[#061459] hover:bg-[#EEF2FA] rounded-lg border border-[#D7E0F0] cursor-pointer"
                        title="Lihat Profil Usulan"
                        aria-label={`Lihat Profil Usulan ${p.kodeUsulan}`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onFocusOnMap(p.id)}
                        className="p-1.5 text-slate-600 hover:text-[#061459] hover:bg-[#EEF2FA] rounded-lg border border-[#D7E0F0] cursor-pointer"
                        title="Lihat Lokasi di Peta"
                        aria-label={`Lihat Lokasi ${p.kodeUsulan}`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#061459] bg-white hover:bg-[#EEF2FA] border border-[#C7D3E8] rounded-lg cursor-pointer"
                      >
                        <span>Riwayat ({entries.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Discussion Timeline */}
                  {isExpanded && (
                    <div className="border-t border-[#E5ECF7] bg-[#F8FAFE] p-4 sm:p-5 space-y-3">
                      {entries.length === 0 ? (
                        <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Belum ada notulensi pembahasan terperinci untuk paket usulan ini.
                          </span>
                          {allowEditProposal && (
                            <button
                              type="button"
                              onClick={() => openAddModal(p.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A1D6E] hover:underline cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              Catat Sesi Pertama
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {entries.map((entry) => {
                            const safeLink = sanitizeExternalUrl(entry.tautanNotulen);
                            return (
                              <div
                                key={entry.id}
                                className="bg-white border border-[#D7E0F0] rounded-lg p-3.5 space-y-2"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#061459]">
                                      <CalendarDays className="w-3.5 h-3.5 text-[#E89611]" />
                                      {formatDateIndo(entry.tanggal)}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded font-medium ${FORUM_BADGE_STYLES[entry.forum]}`}
                                    >
                                      {entry.forum}
                                    </span>
                                    {allowEditProposal ? (
                                      <button
                                        type="button"
                                        onClick={() => void handleCycleStatus(p, entry)}
                                        className={`px-2 py-0.5 rounded font-semibold cursor-pointer transition-opacity hover:opacity-80 ${STATUS_BADGE_STYLES[entry.statusTindakLanjut]}`}
                                        title="Klik untuk mengganti status tindak lanjut"
                                      >
                                        {entry.statusTindakLanjut}
                                      </button>
                                    ) : (
                                      <span
                                        className={`px-2 py-0.5 rounded font-semibold ${STATUS_BADGE_STYLES[entry.statusTindakLanjut]}`}
                                      >
                                        {entry.statusTindakLanjut}
                                      </span>
                                    )}
                                  </div>

                                  {allowEditProposal && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => openEditModal(p, entry)}
                                        className="p-1 text-slate-500 hover:text-[#061459] hover:bg-[#EEF2FA] rounded cursor-pointer"
                                        title="Ubah catatan"
                                        aria-label="Ubah catatan pembahasan"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setPendingDelete({ proposal: p, entry })}
                                        className="p-1 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                        title="Hapus catatan"
                                        aria-label="Hapus catatan pembahasan"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                <div className="text-xs font-bold text-[#061459]">
                                  {entry.topik}
                                </div>
                                <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                                  {entry.ringkasanHasil}
                                </p>

                                {(entry.pimpinanPeserta ||
                                  entry.tindakLanjut ||
                                  entry.pic ||
                                  entry.targetSelesai ||
                                  safeLink) && (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                                    {entry.pimpinanPeserta && (
                                      <div>
                                        <span className="font-semibold text-slate-700">
                                          Pimpinan / Peserta:{' '}
                                        </span>
                                        {entry.pimpinanPeserta}
                                      </div>
                                    )}
                                    {entry.tindakLanjut && (
                                      <div>
                                        <span className="font-semibold text-slate-700">
                                          Tindak Lanjut:{' '}
                                        </span>
                                        {entry.tindakLanjut}
                                      </div>
                                    )}
                                    {(entry.pic || entry.targetSelesai) && (
                                      <div>
                                        <span className="font-semibold text-slate-700">
                                          PIC & Target:{' '}
                                        </span>
                                        {entry.pic || '-'}
                                        {entry.targetSelesai
                                          ? ` · Target ${formatDateIndo(entry.targetSelesai)}`
                                          : ''}
                                      </div>
                                    )}
                                    {safeLink && (
                                      <div>
                                        <a
                                          href={safeLink}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 font-semibold text-[#0A1D6E] hover:underline"
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                          <span>Buka Tautan Notulen / Bahan Tayang</span>
                                        </a>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Content Area: Linimasa Semua Sesi */}
      {displayMode === 'SEMUA_SESI' && (
        <section className="bg-white border border-[#D7E0F0] rounded-xl overflow-hidden">
          {filteredTimelineRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-[#061459]">
                Belum ada sesi pembahasan tercatat
              </div>
              <p className="text-xs text-slate-500">
                {canEdit
                  ? 'Klik tombol "Catat Pembahasan" di atas untuk menambahkan notulensi rapat pertama.'
                  : 'Belum ada notulensi pembahasan yang tersedia untuk filter saat ini.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#061459] text-white border-b-2 border-[#E89611]">
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Tanggal</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Forum</th>
                    <th className="py-3 px-3 font-semibold min-w-[200px]">Usulan Program</th>
                    <th className="py-3 px-3 font-semibold min-w-[220px]">Topik & Hasil</th>
                    <th className="py-3 px-3 font-semibold min-w-[180px]">Tindak Lanjut & PIC</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Status</th>
                    <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5ECF7]">
                  {filteredTimelineRows.map(({ proposal: p, entry: e }) => {
                    const allowEditRow = canEdit && canManageProposal(p);
                    const safeLink = sanitizeExternalUrl(e.tautanNotulen);
                    return (
                      <tr key={`${p.id}-${e.id}`} className="hover:bg-[#F8FAFE] align-top">
                        <td className="py-3 px-3 font-mono tabular-nums text-[#061459] whitespace-nowrap font-medium">
                          {formatDateIndo(e.tanggal)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${FORUM_BADGE_STYLES[e.forum]}`}
                          >
                            {e.forum}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono text-[11px] font-semibold text-[#0A1D6E]">
                            {p.kodeUsulan}
                          </div>
                          <div className="font-medium text-slate-900 leading-snug">
                            {p.namaProgram}
                          </div>
                          <div className="text-[11px] text-slate-500">{p.kabupatenKota}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#061459]">{e.topik}</div>
                          <p className="text-slate-600 mt-0.5 line-clamp-3 leading-relaxed">
                            {e.ringkasanHasil}
                          </p>
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-[#0A1D6E] hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Notulen
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          <div>{e.tindakLanjut || '-'}</div>
                          {(e.pic || e.targetSelesai) && (
                            <div className="text-[11px] text-slate-500 mt-1">
                              PIC: {e.pic || '-'}
                              {e.targetSelesai ? ` · ${formatDateIndo(e.targetSelesai)}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {allowEditRow ? (
                            <button
                              type="button"
                              onClick={() => void handleCycleStatus(p, e)}
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer hover:opacity-80 ${STATUS_BADGE_STYLES[e.statusTindakLanjut]}`}
                              title="Klik untuk mengganti status"
                            >
                              {e.statusTindakLanjut}
                            </button>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${STATUS_BADGE_STYLES[e.statusTindakLanjut]}`}
                            >
                              {e.statusTindakLanjut}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onPreviewProposal(p.id)}
                              className="p-1 text-slate-500 hover:text-[#061459] hover:bg-[#EEF2FA] rounded cursor-pointer"
                              title="Lihat Profil Usulan"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {allowEditRow && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p, e)}
                                  className="p-1 text-slate-500 hover:text-[#061459] hover:bg-[#EEF2FA] rounded cursor-pointer"
                                  title="Ubah catatan"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDelete({ proposal: p, entry: e })}
                                  className="p-1 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                  title="Hapus catatan"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Modal Tambah / Edit Pembahasan */}
      {modalState.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#051044]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-pembahasan-title"
        >
          <div className="bg-white border border-[#C7D3E8] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#061459] border-b-2 border-[#E89611] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <MessageSquareText className="w-5 h-5 text-[#E89611] shrink-0" />
                <h3
                  id="modal-pembahasan-title"
                  className="text-sm font-bold text-white truncate"
                >
                  {modalState.editingEntry
                    ? 'Ubah Catatan Pembahasan'
                    : 'Catat Sesi Pembahasan Baru'}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1 text-indigo-200 hover:text-white rounded cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitForm(e)} className="p-5 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#061459] mb-1">
                  Paket Usulan Program <span className="text-rose-600">*</span>
                </label>
                <select
                  value={formProposalId}
                  onChange={(e) => setFormProposalId(e.target.value)}
                  disabled={Boolean(modalState.proposalId || modalState.editingEntry)}
                  className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  required
                >
                  {editableProposals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.kodeUsulan} — {p.namaProgram} ({p.kabupatenKota})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#061459] mb-1">
                    Tanggal Pembahasan <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={formTanggal}
                    onChange={(e) => setFormTanggal(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#061459] mb-1">
                    Forum / Tahap Pembahasan
                  </label>
                  <select
                    value={formForum}
                    onChange={(e) => setFormForum(e.target.value as DiscussionForumType)}
                    className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  >
                    {FORUM_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#061459] mb-1">
                  Topik / Agenda Pembahasan <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={formTopik}
                  onChange={(e) => setFormTopik(e.target.value)}
                  placeholder="Contoh: Verifikasi kelengkapan DED, RAB, dan izin IPSDA"
                  className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-[#061459] mb-1">
                  Pimpinan Rapat / Peserta Hadir
                </label>
                <input
                  type="text"
                  value={formPimpinan}
                  onChange={(e) => setFormPimpinan(e.target.value)}
                  placeholder="Contoh: Kepala BPBPK NTB, Bappeda Kab., PDAM, Dinas PUPR"
                  className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#061459] mb-1">
                  Ringkasan Hasil / Arahan Pembahasan <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={formRingkasan}
                  onChange={(e) => setFormRingkasan(e.target.value)}
                  placeholder="Tuliskan poin keputusan, arahan teknis, atau catatan kesiapan RC..."
                  className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-[#061459] mb-1">
                  Rencana Tindak Lanjut
                </label>
                <textarea
                  rows={2}
                  value={formTindakLanjut}
                  onChange={(e) => setFormTindakLanjut(e.target.value)}
                  placeholder="Contoh: Pemda melengkapi surat komitmen lahan & revisi RAB paling lambat..."
                  className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#061459] mb-1">
                    PIC / Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={formPic}
                    onChange={(e) => setFormPic(e.target.value)}
                    placeholder="Nama / Unit Kerja"
                    className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#061459] mb-1">
                    Target Selesai
                  </label>
                  <input
                    type="date"
                    value={formTargetSelesai}
                    onChange={(e) => setFormTargetSelesai(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#061459] mb-1">
                    Status Tindak Lanjut
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as DiscussionFollowUpStatus)
                    }
                    className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                  >
                    {FOLLOW_UP_STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#061459] mb-1">
                  Tautan Notulen / Bahan Tayang (Opsional)
                </label>
                <input
                  type="url"
                  value={formTautan}
                  onChange={(e) => setFormTautan(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 bg-white border border-[#C7D3E8] rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A1D6E]/20"
                />
              </div>

              <div className="pt-3 border-t border-[#E5ECF7] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 text-xs font-semibold text-[#051044] bg-[#E89611] hover:bg-[#d8890e] disabled:opacity-50 rounded-lg shadow-xs cursor-pointer"
                >
                  {isSaving
                    ? 'Menyimpan...'
                    : modalState.editingEntry
                      ? 'Simpan Perubahan'
                      : 'Simpan Pembahasan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#051044]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#C7D3E8] rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#061459]">
                Hapus Catatan Pembahasan?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Catatan pembahasan <strong>"{pendingDelete.entry.topik}"</strong> pada usulan{' '}
                <strong className="font-mono">{pendingDelete.proposal.kodeUsulan}</strong> akan
                dihapus secara permanen.
              </p>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
