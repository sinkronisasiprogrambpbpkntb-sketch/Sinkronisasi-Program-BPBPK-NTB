import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart2,
  BarChart3,
  BookOpen,
  CloudUpload,
  Edit3,
  Eye,
  Lock,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquareText,
  Plus,
  Save,
  Share2,
  ShieldCheck,
  Table2,
  Trash2,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import { AccessPortalView } from './components/AccessPortalView';
import { AnalyticsView } from './components/AnalyticsView';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { DiscussionView } from './components/DiscussionView';
import { GoogleDriveBackupModal } from './components/GoogleDriveBackupModal';
import { ProposalDetailPanel } from './components/ProposalDetailPanel';
import { ProposalFormDrawer } from './components/ProposalFormDrawer';
import { ProposalPdfPreviewOverlay } from './components/ProposalPdfPreviewOverlay';
import {
  loadInitialProfilSignatories,
  ProposalPreviewModal,
} from './components/ProposalPreviewModal';
import { ProposalTable } from './components/ProposalTable';
import { RcInfographicPreviewModal } from './components/RcInfographicPreviewModal';
import { RcInfographicView } from './components/RcInfographicView';
import { ShareReadOnlyLinkModal } from './components/ShareReadOnlyLinkModal';
import { SpatialMapView } from './components/SpatialMapView';
import { TechnicalGuideModal } from './components/TechnicalGuideModal';
import { WelcomeAudioControl } from './components/WelcomeAudioControl';
import {
  exportProposalsAsCsv,
  exportProposalsAsGeoJson,
  formatRpMiliar,
  getPaguForYearFilter,
  getReadinessScore,
  getTotalPaguUsulan,
  INITIAL_PROPOSALS,
  isActiveInYear,
  resolveProposalTemplateDetails,
  SEKTOR_SHORT_LABELS,
  TEMPLATE_DEMO_PROPOSAL,
} from './data/initialProposals';
import {
  exportProposalProfilePdf,
  ProposalProfilePdfInput,
} from './utils/exportProposalProfilePdf';
import {
  exportRcInfographicPdf,
  RcPdfLayoutMode,
} from './utils/exportRcInfographicPdf';
import {
  loadPuBatikAssets,
  loadPuLogoDataUrl,
  loadPuWordmarkDataUrl,
} from './utils/puLogoAsset';
import {
  ALL_SEKTORS,
  buildRcInfographicData,
  loadInitialRcSignatories,
  RcTierFilter,
  SEKTOR_CODE_TO_ENUM as RC_SEKTOR_CODE_TO_ENUM,
  SortOrder,
} from './utils/rcInfographicData';
import { buildRcInfographicPdfShareUrl } from './utils/shareProposalLink';
import { useSpatialResolver } from './hooks/useSpatialResolver';
import { useWelcomeAudio } from './hooks/useWelcomeAudio';
import {
  db,
  deleteProposalsFromFirestore,
  EDITOR_OPERATOR_UID,
  ensureEditorSession,
  extractQuotaNoticeFromError,
  fetchPublishedProposalsOnce,
  fromFirestoreProposalDoc,
  getPendingMutationCount,
  handleFirestoreError,
  hasActivePinSession,
  isSystemBootstrapped,
  OperationType,
  restoreDeletedProposalsToFirestore,
  saveProposalToFirestore,
  seedProposalsBatchIfEmpty,
  signOutAccount,
  subscribeMutationStatus,
  syncProposalsSnapshotToFirestore,
  updateProposalCoordinatesInFirestore,
  updateProposalReadinessInFirestore,
  updateProposalSkorRcInFirestore,
} from './lib/firebase';
import {
  AccessMode,
  AccountSessionProfile,
  LatLngPoint,
  PaguTahunan,
  RcDocKey,
  ReadinessCriteria,
  ResolvedPlaceInfo,
  SektorCiptaKarya,
  SumberDana,
  UsulanProgram,
  WorkspaceView,
} from './types/ciptaKarya';
import { StatusFilterOption } from './components/StatusChecklistFilter';

const STORAGE_KEY = 'simpra_ntb_ta_2027_2030_rekap_v4';
const LOCAL_BOOTSTRAP_KEY = 'simpra_ntb_bootstrapped_rekap_v4';
const SESSION_MODE_KEY = 'simpra_ntb_pin_mode_v1';
const ACCOUNT_PROFILE_STORAGE_KEY = 'simpra_ntb_pin_profile_v1';

const DEFAULT_ACCOUNT_PROFILE: AccountSessionProfile = {
  displayName: 'Pengelola SIMPRA BPBPK NTB',
  unitKerja: 'Tim Sinkronisasi Program BPBPK Nusa Tenggara Barat',
  loginMethod: 'pin',
};

type YearFilter = 'ALL' | '2027' | '2028' | '2029' | '2030';
type SektorFilter = 'ALL' | SektorCiptaKarya;

function normalizeProposalSektor(raw: UsulanProgram): UsulanProgram {
  const sektorStr = String(raw.sektor);
  if (sektorStr.includes('PLP') || sektorStr.includes('Penyehatan Lingkungan')) {
    return { ...raw, sektor: SektorCiptaKarya.SANITASI };
  }
  if (sektorStr.includes('PKP') || sektorStr.includes('Kawasan Permukiman')) {
    return { ...raw, sektor: SektorCiptaKarya.KAWASAN_STRATEGIS };
  }
  if (sektorStr.includes('BGL') || sektorStr.includes('Bangunan Gedung')) {
    return { ...raw, sektor: SektorCiptaKarya.BINA_PENATAAN_BANGUNAN };
  }
  return raw;
}

function readInitialLocalProposals(): UsulanProgram[] {
  try {
    // Purge legacy sample proposal caches so removed proposals do not reappear
    localStorage.removeItem('sipaki_ntb_ta_2027_2030_v2');
    localStorage.removeItem('sipro_ciptakarya_ta_2027_2030_v1');
    localStorage.removeItem('simpra_ntb_bootstrapped_v1');
    localStorage.removeItem('simpra_ntb_ta_2027_2030_clean_v3');
    localStorage.removeItem('simpra_ntb_bootstrapped_clean_v3');

    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as UsulanProgram[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeProposalSektor);
      }
    }
  } catch (e) {
    console.warn('Gagal memuat data lokal awal:', e);
  }
  return INITIAL_PROPOSALS;
}

interface InitialShareParams {
  isReadOnlyUrl: boolean;
  initialView: WorkspaceView;
  initialYear: YearFilter;
  initialSektor: SektorFilter;
  initialProposalProfileKey: string | null;
  initialProfileOpenPdf: boolean;
  initialRcInfographicOpenPdf: boolean;
  initialRcSectors: SektorCiptaKarya[] | null;
  initialRcFundingSources: string[] | null;
  initialRcTier: RcTierFilter;
  initialRcSortOrder: SortOrder;
  initialRcLayoutMode: RcPdfLayoutMode;
  initialRcSearchQuery: string;
}

const SEKTOR_CODE_TO_ENUM: Record<string, SektorCiptaKarya> = {
  SPAM: SektorCiptaKarya.AIR_MINUM,
  SAN: SektorCiptaKarya.SANITASI,
  PKS: SektorCiptaKarya.KAWASAN_STRATEGIS,
  BPB: SektorCiptaKarya.BINA_PENATAAN_BANGUNAN,
};

function readInitialShareParams(): InitialShareParams {
  const defaults: InitialShareParams = {
    isReadOnlyUrl: false,
    initialView: WorkspaceView.MATRIX,
    initialYear: 'ALL',
    initialSektor: 'ALL',
    initialProposalProfileKey: null,
    initialProfileOpenPdf: false,
    initialRcInfographicOpenPdf: false,
    initialRcSectors: null,
    initialRcFundingSources: null,
    initialRcTier: 'ALL',
    initialRcSortOrder: 'desc',
    initialRcLayoutMode: 'multi',
    initialRcSearchQuery: '',
  };

  if (typeof window === 'undefined') return defaults;

  try {
    const params = new URLSearchParams(window.location.search);
    const modeRaw = (params.get('mode') ?? params.get('akses') ?? '').trim().toLowerCase();
    const profilRaw = (params.get('profil') ?? params.get('usulan') ?? '').trim();
    const initialProposalProfileKey = profilRaw.length > 0 ? profilRaw : null;
    const formatRaw = (params.get('format') ?? params.get('tampilan') ?? '').trim().toLowerCase();
    const initialProfileOpenPdf =
      initialProposalProfileKey !== null && formatRaw !== 'sheet' && formatRaw !== 'web';

    const viewRaw = (params.get('view') ?? '').trim().toLowerCase();
    let initialView = WorkspaceView.MATRIX;
    if (viewRaw === WorkspaceView.SPATIAL) initialView = WorkspaceView.SPATIAL;
    else if (viewRaw === WorkspaceView.RC_INFOGRAPHIC) initialView = WorkspaceView.RC_INFOGRAPHIC;
    else if (viewRaw === WorkspaceView.BUDGET) initialView = WorkspaceView.BUDGET;
    else if (viewRaw === WorkspaceView.DISCUSSION) initialView = WorkspaceView.DISCUSSION;

    const initialRcInfographicOpenPdf =
      initialProposalProfileKey === null &&
      initialView === WorkspaceView.RC_INFOGRAPHIC &&
      formatRaw === 'pdf' &&
      modeRaw !== 'edit';

    const isReadOnlyUrl =
      modeRaw === 'lihat' ||
      modeRaw === 'view' ||
      modeRaw === 'readonly' ||
      modeRaw === 'read-only' ||
      (initialProposalProfileKey !== null && modeRaw !== 'edit') ||
      initialRcInfographicOpenPdf;

    const taRaw = (params.get('ta') ?? '').trim().toUpperCase();
    const initialYear: YearFilter =
      taRaw === '2027' || taRaw === '2028' || taRaw === '2029' || taRaw === '2030'
        ? taRaw
        : 'ALL';

    const sektorRaw = (params.get('sektor') ?? '').trim();
    const sektorUpper = sektorRaw.toUpperCase();
    let initialSektor: SektorFilter = 'ALL';
    if (SEKTOR_CODE_TO_ENUM[sektorUpper]) {
      initialSektor = SEKTOR_CODE_TO_ENUM[sektorUpper];
    } else if (Object.values(SektorCiptaKarya).includes(sektorRaw as SektorCiptaKarya)) {
      initialSektor = sektorRaw as SektorCiptaKarya;
    }

    const sektorsRaw = (params.get('sektors') ?? '').trim();
    let initialRcSectors: SektorCiptaKarya[] | null = null;
    if (sektorsRaw) {
      const parsedSectors = sektorsRaw
        .split(',')
        .map((c) => RC_SEKTOR_CODE_TO_ENUM[c.trim().toUpperCase()])
        .filter((v): v is SektorCiptaKarya => Boolean(v));
      if (parsedSectors.length > 0) {
        initialRcSectors = parsedSectors;
      }
    }

    const danaRaw = (params.get('dana') ?? '').trim();
    const initialRcFundingSources = danaRaw
      ? danaRaw
          .split('|')
          .map((d) => d.trim())
          .filter(Boolean)
      : null;

    const tierRaw = (params.get('tier') ?? '').trim().toUpperCase();
    const initialRcTier: RcTierFilter =
      tierRaw === 'HIGH' || tierRaw === 'MEDIUM' || tierRaw === 'LOW' ? tierRaw : 'ALL';

    const sortRaw = (params.get('sort') ?? '').trim().toLowerCase();
    const initialRcSortOrder: SortOrder = sortRaw === 'asc' ? 'asc' : 'desc';

    const layoutRaw = (params.get('layout') ?? '').trim().toLowerCase();
    const initialRcLayoutMode: RcPdfLayoutMode =
      layoutRaw === 'single-sheet' || layoutRaw === 'single' ? 'single-sheet' : 'multi';

    const initialRcSearchQuery = (params.get('q') ?? '').trim();

    return {
      isReadOnlyUrl,
      initialView,
      initialYear,
      initialSektor,
      initialProposalProfileKey,
      initialProfileOpenPdf,
      initialRcInfographicOpenPdf,
      initialRcSectors,
      initialRcFundingSources,
      initialRcTier,
      initialRcSortOrder,
      initialRcLayoutMode,
      initialRcSearchQuery,
    };
  } catch {
    return defaults;
  }
}

function readInitialAccountProfile(): AccountSessionProfile {
  try {
    const raw = localStorage.getItem(ACCOUNT_PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AccountSessionProfile>;
      if (typeof parsed.displayName === 'string') {
        return {
          displayName: parsed.displayName || DEFAULT_ACCOUNT_PROFILE.displayName,
          unitKerja: parsed.unitKerja || DEFAULT_ACCOUNT_PROFILE.unitKerja,
          loginMethod: 'pin',
        };
      }
    }
  } catch {
    // Ignore restricted localStorage errors
  }
  return DEFAULT_ACCOUNT_PROFILE;
}

function sortProposalsStable(items: UsulanProgram[]): UsulanProgram[] {
  return [...items].sort((a, b) => a.kodeUsulan.localeCompare(b.kodeUsulan));
}

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const VIEW_LABELS: Record<WorkspaceView, string> = {
  [WorkspaceView.OVERVIEW]: 'Ikhtisar & Peta Terpadu',
  [WorkspaceView.SPATIAL]: 'Fitur Spasial GIS',
  [WorkspaceView.MATRIX]: 'Matriks Usulan & Kesiapan RC',
  [WorkspaceView.RC_INFOGRAPHIC]: 'Infografis Skor RC (Tertinggi – Terendah)',
  [WorkspaceView.BUDGET]: 'Proyeksi Anggaran 2027–2030',
  [WorkspaceView.DISCUSSION]: 'Pembahasan & Tindak Lanjut',
};

function DashboardWorkspace() {
  const initialShareParams = useMemo(() => readInitialShareParams(), []);
  const isStandaloneUrlMode =
    initialShareParams.isReadOnlyUrl &&
    ((initialShareParams.initialProposalProfileKey !== null &&
      initialShareParams.initialProfileOpenPdf) ||
      initialShareParams.initialRcInfographicOpenPdf);

  const [proposals, setProposals] = useState<UsulanProgram[]>(() => readInitialLocalProposals());
  const proposalsRef = useRef<UsulanProgram[]>(proposals);
  proposalsRef.current = proposals;
  const bootstrappedRef = useRef<boolean>(false);
  const deferredSnapshotRef = useRef<UsulanProgram[] | null>(null);

  const [dbQuotaAlert, setDbQuotaAlert] = useState<{
    message: string;
    upgradeUrl?: string;
  } | null>(null);
  const [isSavingManual, setIsSavingManual] = useState<boolean>(false);

  const welcomeAudio = useWelcomeAudio({ disabled: isStandaloneUrlMode });

  const [accessMode, setAccessMode] = useState<AccessMode>(() =>
    initialShareParams.isReadOnlyUrl ? 'readonly' : 'account'
  );
  const [isInAppReadOnlyPreview, setIsInAppReadOnlyPreview] = useState<boolean>(false);
  const [accountProfile, setAccountProfile] = useState<AccountSessionProfile>(() =>
    readInitialAccountProfile()
  );

  const markLocalBootstrapped = useCallback(() => {
    bootstrappedRef.current = true;
    try {
      localStorage.setItem(LOCAL_BOOTSTRAP_KEY, 'true');
    } catch {
      // Ignore localStorage restrictions
    }
  }, []);

  const updateAccessMode = useCallback((nextMode: AccessMode) => {
    setAccessMode(nextMode);
    if (nextMode !== 'readonly') {
      try {
        sessionStorage.setItem(SESSION_MODE_KEY, nextMode);
      } catch {
        // Ignore sessionStorage restrictions
      }
    }
  }, []);

  // Keep local proposal cache synchronized whenever proposals state changes in Editor mode
  useEffect(() => {
    if (accessMode !== 'account') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(proposals));
    } catch {
      // Ignore localStorage quota/restriction errors
    }
  }, [proposals, accessMode]);

  // Apply any deferred Firestore snapshot once all queued mutations settle
  useEffect(() => {
    return subscribeMutationStatus((pendingCount) => {
      if (pendingCount === 0 && deferredSnapshotRef.current !== null) {
        const latest = deferredSnapshotRef.current;
        deferredSnapshotRef.current = null;
        if (bootstrappedRef.current || latest.length > 0) {
          setProposals(sortProposalsStable(latest));
        }
      }
    });
  }, []);

  // Real-time Firestore listener (auto-initializes editor session only in 'account' mode; read-only stream in 'readonly' mode)
  useEffect(() => {
    if (accessMode !== 'account' && accessMode !== 'readonly') return;

    let cancelled = false;
    const localFallback = readInitialLocalProposals();

    if (accessMode === 'account') {
      const initAndSubscribe = async () => {
        try {
          await ensureEditorSession();
          const ready = await seedProposalsBatchIfEmpty(localFallback);
          if (ready && !cancelled) {
            markLocalBootstrapped();
            if (getPendingMutationCount() === 0 && deferredSnapshotRef.current !== null) {
              const latest = deferredSnapshotRef.current;
              deferredSnapshotRef.current = null;
              setProposals(sortProposalsStable(latest));
            }
          }
        } catch (err) {
          const quota = extractQuotaNoticeFromError(err);
          if (quota && !cancelled) {
            setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
          }
        }
      };

      void initAndSubscribe();
    }

    const q = query(collection(db, 'proposals'), where('isPublished', '==', true));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (cancelled) return;
        setRemoteSyncCompleted(true);
        const docs = snapshot.docs.map((d) => fromFirestoreProposalDoc(d.id, d.data()));
        if (docs.length > 0) {
          markLocalBootstrapped();
        }

        if (getPendingMutationCount() > 0) {
          deferredSnapshotRef.current = docs;
          return;
        }

        deferredSnapshotRef.current = null;
        if (docs.length > 0 || bootstrappedRef.current) {
          setProposals(sortProposalsStable(docs));
        } else {
          void isSystemBootstrapped().then((booted) => {
            if (!cancelled && booted && getPendingMutationCount() === 0) {
              markLocalBootstrapped();
              setProposals(sortProposalsStable(docs));
            }
          });
        }
      },
      (error) => {
        if (!cancelled) setRemoteSyncCompleted(true);
        const quota = extractQuotaNoticeFromError(error);
        if (quota) {
          setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, 'proposals');
        } catch {
          // Logged structured FirestoreErrorInfo for diagnostics
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [accessMode, markLocalBootstrapped]);

  // Firestore read when on Login Portal so package count reflects live persisted data
  const refreshPortalProposals = useCallback(async () => {
    try {
      const { items: remoteItems, bootstrapped } = await fetchPublishedProposalsOnce();
      if (bootstrapped || remoteItems.length > 0) {
        markLocalBootstrapped();
        setProposals(sortProposalsStable(remoteItems));
      }
    } catch (err) {
      const quota = extractQuotaNoticeFromError(err);
      if (quota) {
        setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
      }
    }
  }, [markLocalBootstrapped]);

  useEffect(() => {
    if (accessMode !== 'portal') return;
    void refreshPortalProposals();
  }, [accessMode, refreshPortalProposals]);

  const canEdit = accessMode === 'account';
  const isReadOnlyMode = accessMode === 'readonly';

  const canManageProposal = useCallback(
    (_proposal: UsulanProgram): boolean => {
      return canEdit;
    },
    [canEdit]
  );

  const { resolvedPlaces, isResolving, resolverError, registerResolvedPlace } =
    useSpatialResolver(proposals);

  const [activeView, setActiveView] = useState<WorkspaceView>(initialShareParams.initialView);
  const [yearFilter, setYearFilter] = useState<YearFilter>(initialShareParams.initialYear);
  const [sektorFilter, setSektorFilter] = useState<SektorFilter>(initialShareParams.initialSektor);
  const [selectedFundingSources, setSelectedFundingSources] = useState<string[] | null>(null);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [focusTrigger, setFocusTrigger] = useState<number>(0);

  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [driveBackupOpen, setDriveBackupOpen] = useState<boolean>(false);
  const [shareLinkOpen, setShareLinkOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [editingProposal, setEditingProposal] = useState<UsulanProgram | null>(null);
  const [previewProposalId, setPreviewProposalId] = useState<string | null>(null);
  const [showTemplateDemo, setShowTemplateDemo] = useState<boolean>(false);
  const [pendingDeleteTargets, setPendingDeleteTargets] = useState<UsulanProgram[]>([]);
  const [lastDeletedItems, setLastDeletedItems] = useState<UsulanProgram[]>([]);
  const [pickingProposalId, setPickingProposalId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [remoteSyncCompleted, setRemoteSyncCompleted] = useState<boolean>(false);
  const [standalonePdfProposalId, setStandalonePdfProposalId] = useState<string | null>(null);
  const [standaloneRcPdfConfig, setStandaloneRcPdfConfig] = useState<{
    year: YearFilter;
    sektor: SektorFilter;
    sectors: SektorCiptaKarya[];
    fundingSources: string[] | null;
    tier: RcTierFilter;
    sortOrder: SortOrder;
    layoutMode: RcPdfLayoutMode;
    searchQuery: string;
  } | null>(() =>
    initialShareParams.isReadOnlyUrl && initialShareParams.initialRcInfographicOpenPdf
      ? {
          year: initialShareParams.initialYear,
          sektor: initialShareParams.initialSektor,
          sectors: initialShareParams.initialRcSectors ?? ALL_SEKTORS,
          fundingSources: initialShareParams.initialRcFundingSources,
          tier: initialShareParams.initialRcTier,
          sortOrder: initialShareParams.initialRcSortOrder,
          layoutMode: initialShareParams.initialRcLayoutMode,
          searchQuery: initialShareParams.initialRcSearchQuery,
        }
      : null
  );
  const [openPreviewAsPdfDoc, setOpenPreviewAsPdfDoc] = useState<boolean>(false);
  const pendingShareProposalRef = useRef<string | null>(
    initialShareParams.initialProposalProfileKey
  );

  useEffect(() => {
    const targetKey = pendingShareProposalRef.current;
    if (!targetKey || proposals.length === 0) return;

    const normalized = targetKey.trim().toLowerCase();
    const matched = proposals.find(
      (p) =>
        p.id === targetKey ||
        p.kodeUsulan.trim().toLowerCase() === normalized
    );
    if (matched) {
      pendingShareProposalRef.current = null;
      setShowTemplateDemo(false);
      if (isStandaloneUrlMode && initialShareParams.initialProposalProfileKey !== null) {
        setStandalonePdfProposalId(matched.id);
      } else {
        setOpenPreviewAsPdfDoc(initialShareParams.initialProfileOpenPdf);
        setSelectedProposalId(matched.id);
        setPreviewProposalId(matched.id);
      }
    }
  }, [
    proposals,
    initialShareParams.initialProfileOpenPdf,
    initialShareParams.initialProposalProfileKey,
    isStandaloneUrlMode,
  ]);

  const standaloneTargetProposal = useMemo(() => {
    const lookupKey =
      standalonePdfProposalId ??
      (isStandaloneUrlMode ? initialShareParams.initialProposalProfileKey : null);
    if (!lookupKey) return null;
    const normalized = lookupKey.trim().toLowerCase();
    return (
      proposals.find(
        (p) => p.id === lookupKey || p.kodeUsulan.trim().toLowerCase() === normalized
      ) ?? null
    );
  }, [
    proposals,
    standalonePdfProposalId,
    isStandaloneUrlMode,
    initialShareParams.initialProposalProfileKey,
  ]);

  const standalonePdfInput = useMemo<ProposalProfilePdfInput | null>(() => {
    if (!standaloneTargetProposal) return null;
    const details = resolveProposalTemplateDetails(standaloneTargetProposal);
    const rcScore = getReadinessScore(
      standaloneTargetProposal.readiness,
      standaloneTargetProposal.skorRc,
      standaloneTargetProposal.sektor
    );
    const pos =
      standaloneTargetProposal.manualPosition ??
      resolvedPlaces[standaloneTargetProposal.locationQuery]?.position ?? {
        lat: -8.62,
        lng: 117.35,
      };
    return {
      proposal: standaloneTargetProposal,
      details,
      totalPagu: getTotalPaguUsulan(standaloneTargetProposal.pagu),
      rcPercentage: rcScore.percentage,
      rcTable: details.rcDetails,
      customRcItems: details.customRcItems,
      includeDetailRc: true,
      position: pos,
      imageDataUrl: details.lokasiGambarUrl,
      signatories: loadInitialProfilSignatories(),
    };
  }, [standaloneTargetProposal, resolvedPlaces]);

  const standaloneRcReportData = useMemo(() => {
    if (!standaloneRcPdfConfig) return null;
    return buildRcInfographicData({
      proposals,
      yearFilter: standaloneRcPdfConfig.year,
      sektorFilter: standaloneRcPdfConfig.sektor,
      selectedFundingSources: standaloneRcPdfConfig.fundingSources,
      selectedSectors: standaloneRcPdfConfig.sectors,
      tierFilter: standaloneRcPdfConfig.tier,
      sortOrder: standaloneRcPdfConfig.sortOrder,
      searchQuery: standaloneRcPdfConfig.searchQuery,
      signatories: loadInitialRcSignatories(),
    });
  }, [proposals, standaloneRcPdfConfig]);

  const standaloneRcShareUrl = useMemo(() => {
    if (!standaloneRcPdfConfig) return '';
    return buildRcInfographicPdfShareUrl({
      preferSharedHost: true,
      year: standaloneRcPdfConfig.year,
      sektor: standaloneRcPdfConfig.sektor,
      sectors: standaloneRcPdfConfig.sectors,
      fundingSources: standaloneRcPdfConfig.fundingSources,
      tier: standaloneRcPdfConfig.tier,
      sortOrder: standaloneRcPdfConfig.sortOrder,
      layoutMode: standaloneRcPdfConfig.layoutMode,
      searchQuery: standaloneRcPdfConfig.searchQuery,
    });
  }, [standaloneRcPdfConfig]);

  useEffect(() => {
    if (proposals.length === 0) {
      if (selectedProposalId !== null) setSelectedProposalId(null);
      return;
    }
    if (!selectedProposalId || !proposals.some((p) => p.id === selectedProposalId)) {
      setSelectedProposalId(proposals[0].id);
    }
  }, [proposals, selectedProposalId]);

  const mapSectionRef = useRef<HTMLDivElement>(null);

  const showNotice = useCallback((msg: string, clearUndo = true) => {
    if (clearUndo) setLastDeletedItems([]);
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage(null);
      setLastDeletedItems([]);
    }, 6000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleEnterAccount = useCallback(
    (profile: AccountSessionProfile) => {
      setAccountProfile(profile);
      try {
        localStorage.setItem(ACCOUNT_PROFILE_STORAGE_KEY, JSON.stringify(profile));
      } catch {
        // Ignore restricted localStorage errors
      }
      updateAccessMode('account');
    },
    [updateAccessMode]
  );

  const handleLogoutAccount = useCallback(async () => {
    setDrawerOpen(false);
    setEditingProposal(null);
    setPickingProposalId(null);
    setPendingDeleteTargets([]);
    setPreviewProposalId(null);
    setShowTemplateDemo(false);
    await signOutAccount();
    updateAccessMode('portal');
  }, [updateAccessMode]);

  const proposalsBeforeFundingFilter = useMemo(() => {
    return proposals.filter((p) => {
      if (sektorFilter !== 'ALL' && p.sektor !== sektorFilter) return false;
      if (!isActiveInYear(p, yearFilter)) return false;
      return true;
    });
  }, [proposals, sektorFilter, yearFilter]);

  const fundingSourceOptions = useMemo<StatusFilterOption[]>(() => {
    const countMap = new Map<string, number>();
    for (const sd of Object.values(SumberDana)) {
      countMap.set(sd, 0);
    }
    for (const p of proposalsBeforeFundingFilter) {
      countMap.set(p.sumberDana, (countMap.get(p.sumberDana) ?? 0) + 1);
    }
    return Array.from(countMap.entries()).map(([label, count]) => ({
      value: label,
      label,
      count,
    }));
  }, [proposalsBeforeFundingFilter]);

  const effectiveSelectedFundingSources = useMemo(() => {
    if (selectedFundingSources === null) return null;
    if (selectedFundingSources.length === 0) return [];
    const validKeys = new Set(fundingSourceOptions.map((o) => o.value));
    const kept = selectedFundingSources.filter((k) => validKeys.has(k));
    if (kept.length === 0) return null;
    if (kept.length === fundingSourceOptions.length) return null;
    return kept;
  }, [selectedFundingSources, fundingSourceOptions]);

  const filteredProposals = useMemo(() => {
    if (effectiveSelectedFundingSources === null) {
      return proposalsBeforeFundingFilter;
    }
    if (effectiveSelectedFundingSources.length === 0) {
      return [];
    }
    const allowed = new Set(effectiveSelectedFundingSources);
    return proposalsBeforeFundingFilter.filter((p) => allowed.has(p.sumberDana));
  }, [proposalsBeforeFundingFilter, effectiveSelectedFundingSources]);

  const selectedProposal = useMemo(() => {
    if (!selectedProposalId) return null;
    return proposals.find((p) => p.id === selectedProposalId) ?? null;
  }, [proposals, selectedProposalId]);

  const previewProposal = useMemo(() => {
    if (!previewProposalId) return null;
    return proposals.find((p) => p.id === previewProposalId) ?? null;
  }, [proposals, previewProposalId]);

  const pickingProposal = useMemo(() => {
    if (!pickingProposalId) return null;
    return proposals.find((p) => p.id === pickingProposalId) ?? null;
  }, [proposals, pickingProposalId]);

  const kpis = useMemo(() => {
    const count = filteredProposals.length;
    const totalPagu = filteredProposals.reduce(
      (sum, p) => sum + getPaguForYearFilter(p, yearFilter),
      0
    );
    const totalBeneficiaries = filteredProposals.reduce(
      (sum, p) => sum + p.penerimaManfaatJiwa,
      0
    );
    const mycCount = filteredProposals.filter((p) => p.skemaKontrak === 'MYC').length;

    return {
      count,
      mycCount,
      totalPagu: Number(totalPagu.toFixed(1)),
      totalBeneficiaries,
    };
  }, [filteredProposals, yearFilter]);

  const handleFocusOnMap = useCallback(
    (id: string) => {
      setSelectedProposalId(id);
      if (activeView === WorkspaceView.MATRIX || activeView === WorkspaceView.BUDGET) {
        setActiveView(WorkspaceView.SPATIAL);
      }
      setFocusTrigger((c) => c + 1);
      mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    [activeView]
  );

  const handleStartPickCoordinate = useCallback(
    (proposal: UsulanProgram) => {
      if (!canEdit) return;
      setPickingProposalId(proposal.id);
      setSelectedProposalId(proposal.id);
      if (activeView === WorkspaceView.MATRIX || activeView === WorkspaceView.BUDGET) {
        setActiveView(WorkspaceView.SPATIAL);
      }
      mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    [activeView, canEdit]
  );

  const handlePickCoordinate = useCallback(
    async (pos: LatLngPoint) => {
      if (!pickingProposalId || !canEdit) return;
      const label = `Titik Spasial (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)})`;
      const targetId = pickingProposalId;
      const targetProposal = proposals.find((p) => p.id === targetId);

      setProposals((prev) =>
        prev.map((p) =>
          p.id === targetId
            ? {
                ...p,
                manualPosition: pos,
                manualAddressLabel: label,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : p
        )
      );
      setPickingProposalId(null);
      markLocalBootstrapped();

      try {
        await updateProposalCoordinatesInFirestore(targetId, pos, label, targetProposal);
        showNotice(
          `Titik koordinat diperbarui ke ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)} dan tersimpan otomatis.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Titik koordinat tersimpan di perangkat ini (sinkronisasi Cloud tertunda).');
      }
    },
    [pickingProposalId, canEdit, proposals, markLocalBootstrapped, showNotice]
  );

  const handleToggleReadiness = useCallback(
    async (id: string, key: keyof ReadinessCriteria) => {
      if (!canEdit) return;
      const target = proposals.find((p) => p.id === id);
      if (!target) return;

      const nextValue = !target.readiness[key];
      const nextReadiness: ReadinessCriteria = {
        ...target.readiness,
        [key]: nextValue,
      };

      const readinessToRcDocKey: Partial<Record<keyof ReadinessCriteria, RcDocKey>> = {
        dokumenPerencanaan: 'rencanaInduk',
        dedRab: 'fsDedRab',
        kesiapanLahan: 'sertifikatLahan',
        dokumenLingkungan: 'dokumenLingkungan',
        lembagaPengelola: 'suratMinatKepalaDaerah',
      };
      const docKey = readinessToRcDocKey[key];
      const updatedProposal: UsulanProgram = docKey
        ? (() => {
            const resolvedDetails = resolveProposalTemplateDetails(target);
            const currentEntry = resolvedDetails.rcDetails[docKey] ?? {
              status: '',
              keterangan: '',
            };
            const nextEntry = nextValue
              ? { ...currentEntry, ada: true, kurang: false, sesuai: true, status: 'Ada, Sesuai' }
              : { ...currentEntry, ada: false, kurang: true, sesuai: false, status: 'Kurang' };
            return {
              ...target,
              readiness: nextReadiness,
              templateDetails: {
                ...target.templateDetails,
                ...resolvedDetails,
                rcDetails: {
                  ...resolvedDetails.rcDetails,
                  [docKey]: nextEntry,
                },
              },
              updatedAt: new Date().toISOString().slice(0, 10),
            };
          })()
        : {
            ...target,
            readiness: nextReadiness,
            updatedAt: new Date().toISOString().slice(0, 10),
          };

      setProposals((prev) =>
        prev.map((p) => (p.id === id ? updatedProposal : p))
      );
      markLocalBootstrapped();

      try {
        await saveProposalToFirestore(updatedProposal);
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Perubahan dokumen RC tersimpan secara lokal (sinkronisasi Cloud tertunda).');
      }
    },
    [canEdit, proposals, markLocalBootstrapped, showNotice]
  );

  const handleUpdateSkorRc = useCallback(
    async (id: string, rawScore: number) => {
      if (!canEdit) return;
      const target = proposals.find((p) => p.id === id);
      if (!target) return;

      const clampedScore = Math.min(100, Math.max(0, Number(rawScore.toFixed(1))));

      setProposals((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                skorRc: clampedScore,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : p
        )
      );
      markLocalBootstrapped();

      try {
        await updateProposalSkorRcInFirestore(id, clampedScore, target);
        showNotice(
          `Skor RC manual usulan "${target.kodeUsulan}" (${clampedScore}%) tersimpan otomatis.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Skor RC manual tersimpan secara lokal (sinkronisasi Cloud tertunda).');
      }
    },
    [canEdit, proposals, markLocalBootstrapped, showNotice]
  );

  const handleUpdateStatusManual = useCallback(
    async (id: string, rawStatusManual: string) => {
      if (!canEdit) return;
      const target = proposals.find((p) => p.id === id);
      if (!target) return;

      const cleanedStatus = rawStatusManual.trim();
      const updatedProposal: UsulanProgram = {
        ...target,
        templateDetails: {
          ...(target.templateDetails ?? {}),
          statusManual: cleanedStatus,
        },
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      setProposals((prev) => prev.map((p) => (p.id === id ? updatedProposal : p)));
      markLocalBootstrapped();

      try {
        await saveProposalToFirestore(updatedProposal);
        showNotice(
          cleanedStatus
            ? `Status manual usulan "${target.kodeUsulan}" (${cleanedStatus}) tersimpan.`
            : `Status manual usulan "${target.kodeUsulan}" diperbarui.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Status manual tersimpan secara lokal (sinkronisasi Cloud tertunda).');
      }
    },
    [canEdit, proposals, markLocalBootstrapped, showNotice]
  );

  const handleUpdateLinkDataRc = useCallback(
    async (id: string, rawLink: string) => {
      if (!canEdit) return;
      const target = proposals.find((p) => p.id === id);
      if (!target) return;

      const cleanedLink = rawLink.trim();
      const updatedProposal: UsulanProgram = {
        ...target,
        templateDetails: {
          ...(target.templateDetails ?? {}),
          linkDataRc: cleanedLink,
        },
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      setProposals((prev) => prev.map((p) => (p.id === id ? updatedProposal : p)));
      markLocalBootstrapped();

      try {
        await saveProposalToFirestore(updatedProposal);
        showNotice(
          cleanedLink
            ? `Link Data RC usulan "${target.kodeUsulan}" tersimpan.`
            : `Link Data RC usulan "${target.kodeUsulan}" diperbarui.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Link Data RC tersimpan secara lokal (sinkronisasi Cloud tertunda).');
      }
    },
    [canEdit, proposals, markLocalBootstrapped, showNotice]
  );

  const handleUpdateJumlahPembahasan = useCallback(
    async (id: string, rawCount: number) => {
      if (!canEdit) return;
      const target = proposals.find((p) => p.id === id);
      if (!target) return;

      const cleanedCount = Number.isFinite(rawCount)
        ? Math.min(999, Math.max(0, Math.round(rawCount)))
        : 0;

      const updatedProposal: UsulanProgram = {
        ...target,
        templateDetails: {
          ...(target.templateDetails ?? {}),
          jumlahPembahasanBpbpk: cleanedCount,
        },
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      setProposals((prev) => prev.map((p) => (p.id === id ? updatedProposal : p)));
      markLocalBootstrapped();

      try {
        await saveProposalToFirestore(updatedProposal);
        showNotice(
          `Jumlah pembahasan dengan BPBPK NTB usulan "${target.kodeUsulan}" (${cleanedCount} Kali) tersimpan.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Jumlah pembahasan tersimpan secara lokal (sinkronisasi Cloud tertunda).');
      }
    },
    [canEdit, proposals, markLocalBootstrapped, showNotice]
  );

  const handleAutoSaveProposal = useCallback(
    async (saved: UsulanProgram, resolvedFromSearch?: ResolvedPlaceInfo) => {
      if (!canEdit) return;
      if (resolvedFromSearch) {
        registerResolvedPlace(saved.locationQuery, resolvedFromSearch);
      }
      const enriched: UsulanProgram = {
        ...saved,
        authorUid: saved.authorUid || EDITOR_OPERATOR_UID,
        isPublished: true,
      };

      setProposals((prev) =>
        sortProposalsStable(
          prev.some((p) => p.id === enriched.id)
            ? prev.map((p) => (p.id === enriched.id ? enriched : p))
            : [enriched, ...prev]
        )
      );
      markLocalBootstrapped();

      try {
        await saveProposalToFirestore(enriched);
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
      }
    },
    [canEdit, markLocalBootstrapped, registerResolvedPlace]
  );

  const handleSaveProposal = useCallback(
    async (
      saved: UsulanProgram,
      resolvedFromSearch?: ResolvedPlaceInfo,
      keepOpen = false
    ) => {
      if (!canEdit) return;
      if (resolvedFromSearch) {
        registerResolvedPlace(saved.locationQuery, resolvedFromSearch);
      }
      const enriched: UsulanProgram = {
        ...saved,
        authorUid: saved.authorUid || EDITOR_OPERATOR_UID,
        isPublished: true,
      };

      setProposals((prev) =>
        sortProposalsStable(
          prev.some((p) => p.id === enriched.id)
            ? prev.map((p) => (p.id === enriched.id ? enriched : p))
            : [enriched, ...prev]
        )
      );
      setSelectedProposalId(enriched.id);
      if (keepOpen) {
        setEditingProposal(enriched);
      } else {
        setDrawerOpen(false);
        setEditingProposal(null);
      }
      markLocalBootstrapped();

      try {
        const { wasExisting } = await saveProposalToFirestore(enriched);
        showNotice(
          wasExisting
            ? `Perubahan pada usulan "${enriched.kodeUsulan}" berhasil disimpan.`
            : `Usulan baru "${enriched.kodeUsulan}" berhasil ditambahkan dan disimpan.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice('Data usulan tersimpan secara lokal (sinkronisasi Cloud tertunda).');
      }
    },
    [canEdit, markLocalBootstrapped, registerResolvedPlace, showNotice]
  );

  const handleSaveSingleFromPanel = useCallback(
    async (target: UsulanProgram, options?: { silent?: boolean }) => {
      if (!canEdit) return;
      if (!options?.silent) {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }

      const existing = proposalsRef.current.find((p) => p.id === target.id);
      const enriched: UsulanProgram = {
        ...target,
        authorUid: target.authorUid || existing?.authorUid || EDITOR_OPERATOR_UID,
        isPublished: true,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      setProposals((prev) =>
        sortProposalsStable(
          prev.some((p) => p.id === enriched.id)
            ? prev.map((p) => (p.id === enriched.id ? enriched : p))
            : [enriched, ...prev]
        )
      );
      markLocalBootstrapped();

      try {
        await saveProposalToFirestore(enriched);
        if (!options?.silent) {
          showNotice(`Perubahan pada usulan "${enriched.kodeUsulan}" berhasil disimpan.`);
        }
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        if (!options?.silent) {
          showNotice('Perubahan usulan tersimpan secara lokal (sinkronisasi Cloud tertunda).');
        }
      }
    },
    [canEdit, markLocalBootstrapped, showNotice]
  );

  const handleManualSaveAll = useCallback(async () => {
    if (!canEdit || isSavingManual) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    await new Promise((resolve) => setTimeout(resolve, 25));

    setIsSavingManual(true);
    markLocalBootstrapped();
    const snapshot = proposalsRef.current;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore localStorage restrictions
    }

    try {
      await syncProposalsSnapshotToFirestore(snapshot);
      showNotice(`Seluruh data usulan (${snapshot.length} paket) berhasil disimpan.`);
    } catch (err) {
      const quota = extractQuotaNoticeFromError(err);
      if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
      showNotice(
        `Data usulan (${snapshot.length} paket) tersimpan di perangkat ini (sinkronisasi Cloud tertunda).`
      );
    } finally {
      setIsSavingManual(false);
    }
  }, [canEdit, isSavingManual, markLocalBootstrapped, showNotice]);

  const handleDuplicateProposals = useCallback(
    async (targets: UsulanProgram[]) => {
      if (!canEdit || targets.length === 0) return;

      const today = new Date().toISOString().slice(0, 10);
      const nowStamp = Date.now();
      const current = proposalsRef.current;
      const usedIds = new Set(current.map((p) => p.id));
      const usedCodes = new Set(current.map((p) => p.kodeUsulan.trim().toUpperCase()));
      const usedNames = new Set(current.map((p) => p.namaProgram.trim().toLowerCase()));

      const buildUniqueCode = (sourceCode: string): string => {
        const cleanBase = (sourceCode || 'USULAN').trim().replace(/-COPY(?:-\d+)?$/i, '');
        let attempt = 1;
        while (attempt < 500) {
          const suffix = attempt === 1 ? '-COPY' : `-COPY-${attempt}`;
          const maxBaseLen = Math.max(4, 64 - suffix.length);
          const candidate = `${cleanBase.slice(0, maxBaseLen)}${suffix}`;
          if (!usedCodes.has(candidate.toUpperCase())) {
            usedCodes.add(candidate.toUpperCase());
            return candidate;
          }
          attempt += 1;
        }
        const fallback = `${cleanBase.slice(0, 48)}-COPY-${nowStamp.toString().slice(-4)}`;
        usedCodes.add(fallback.toUpperCase());
        return fallback;
      };

      const buildDuplicateName = (sourceName: string): string => {
        const baseName = sourceName.trim().replace(/\s*\(Salinan(?:\s+\d+)?\)$/i, '');
        let attempt = 1;
        while (attempt < 500) {
          const suffix = attempt === 1 ? '(Salinan)' : `(Salinan ${attempt})`;
          const candidate = `${baseName} ${suffix}`;
          if (!usedNames.has(candidate.toLowerCase())) {
            usedNames.add(candidate.toLowerCase());
            return candidate;
          }
          attempt += 1;
        }
        return `${baseName} (Salinan)`;
      };

      const duplicates: UsulanProgram[] = targets.map((source, idx) => {
        let newId = `usulan-${nowStamp}-${Math.random().toString(36).slice(2, 7)}-${idx + 1}`;
        while (usedIds.has(newId)) {
          newId = `usulan-${nowStamp}-${Math.random().toString(36).slice(2, 8)}-${idx + 1}`;
        }
        usedIds.add(newId);

        const clonedRcDetails = source.templateDetails?.rcDetails
          ? Object.fromEntries(
              Object.entries(source.templateDetails.rcDetails).map(([k, entry]) => [
                k,
                entry ? { ...entry } : entry,
              ])
            )
          : undefined;

        const clonedCustomRcItems = source.templateDetails?.customRcItems
          ? source.templateDetails.customRcItems.map((item, itemIdx) => ({
              ...item,
              id: item.id ? `${item.id}-copy-${idx + 1}-${itemIdx + 1}` : `custom-rc-${nowStamp}-${itemIdx + 1}`,
            }))
          : undefined;

        return {
          ...source,
          id: newId,
          kodeUsulan: buildUniqueCode(source.kodeUsulan),
          namaProgram: buildDuplicateName(source.namaProgram),
          pagu: { ...source.pagu },
          readiness: { ...source.readiness },
          manualPosition: source.manualPosition ? { ...source.manualPosition } : undefined,
          templateDetails: source.templateDetails
            ? {
                ...source.templateDetails,
                lingkupPekerjaan: source.templateDetails.lingkupPekerjaan
                  ? [...source.templateDetails.lingkupPekerjaan]
                  : undefined,
                rcDetails: clonedRcDetails,
                customRcItems: clonedCustomRcItems,
              }
            : undefined,
          isLocked: false,
          isPublished: true,
          authorUid: EDITOR_OPERATOR_UID,
          updatedAt: today,
        };
      });

      setProposals((prev) => sortProposalsStable([...duplicates, ...prev]));
      setSelectedProposalId(duplicates[0].id);
      markLocalBootstrapped();

      try {
        await Promise.all(duplicates.map((dup) => saveProposalToFirestore(dup)));
        showNotice(
          duplicates.length === 1
            ? `Usulan "${duplicates[0].kodeUsulan}" berhasil diduplikasi.`
            : `${duplicates.length} paket usulan berhasil diduplikasi.`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice(
          `${duplicates.length} duplikat usulan tersimpan secara lokal (sinkronisasi Cloud tertunda).`
        );
      }
    },
    [canEdit, markLocalBootstrapped, showNotice]
  );

  const handleShiftProposalYears = useCallback(
    async (
      updates: Array<{ id: string; nextPagu: PaguTahunan }>,
      delta: number
    ) => {
      if (!canEdit || updates.length === 0) return;

      const today = new Date().toISOString().slice(0, 10);
      const updateMap = new Map(updates.map((item) => [item.id, item.nextPagu]));
      const changedProposals: UsulanProgram[] = [];

      const nextList = proposalsRef.current.map((proposal) => {
        const nextPagu = updateMap.get(proposal.id);
        if (!nextPagu) return proposal;
        const updated: UsulanProgram = {
          ...proposal,
          pagu: { ...nextPagu },
          updatedAt: today,
        };
        changedProposals.push(updated);
        return updated;
      });

      if (changedProposals.length === 0) return;

      setProposals(sortProposalsStable(nextList));
      markLocalBootstrapped();

      const directionLabel =
        delta > 0 ? `maju +${delta} tahun` : `mundur ${Math.abs(delta)} tahun`;

      try {
        await Promise.all(changedProposals.map((item) => saveProposalToFirestore(item)));
        showNotice(
          `Jadwal pagu ${changedProposals.length} paket berhasil digeser (${directionLabel}).`
        );
      } catch (err) {
        const quota = extractQuotaNoticeFromError(err);
        if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
        showNotice(
          `Pergeseran tahun (${changedProposals.length} paket) tersimpan secara lokal (sinkronisasi Cloud tertunda).`
        );
      }
    },
    [canEdit, markLocalBootstrapped, showNotice]
  );

  const handleRequestDeleteById = useCallback(
    (id: string) => {
      if (!canEdit) return;
      const found = proposals.find((p) => p.id === id);
      if (found && canManageProposal(found)) {
        setPendingDeleteTargets([found]);
      }
    },
    [canEdit, proposals, canManageProposal]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!canEdit || pendingDeleteTargets.length === 0) return;
    const allowedTargets = pendingDeleteTargets.filter((t) => canManageProposal(t));
    if (allowedTargets.length === 0) {
      setPendingDeleteTargets([]);
      return;
    }

    const idsToRemove = new Set(allowedTargets.map((t) => t.id));
    const removedSnapshot = [...allowedTargets];

    markLocalBootstrapped();
    setProposals((prev) => {
      const remaining = prev.filter((p) => !idsToRemove.has(p.id));
      if (selectedProposalId && idsToRemove.has(selectedProposalId)) {
        setSelectedProposalId(remaining[0]?.id ?? null);
      }
      if (previewProposalId && idsToRemove.has(previewProposalId)) {
        setPreviewProposalId(null);
      }
      return remaining;
    });
    setPendingDeleteTargets([]);

    try {
      await deleteProposalsFromFirestore(Array.from(idsToRemove));
      setLastDeletedItems(removedSnapshot);
      setToastMessage(
        removedSnapshot.length === 1
          ? `Usulan "${removedSnapshot[0].kodeUsulan}" telah dihapus dan tersimpan otomatis.`
          : `${removedSnapshot.length} usulan program telah dihapus dan tersimpan otomatis.`
      );
    } catch (err) {
      const quota = extractQuotaNoticeFromError(err);
      if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
      showNotice('Usulan dihapus secara lokal (sinkronisasi Cloud tertunda).');
    }
  }, [
    canEdit,
    pendingDeleteTargets,
    canManageProposal,
    markLocalBootstrapped,
    selectedProposalId,
    previewProposalId,
    showNotice,
  ]);

  const handleUndoDelete = useCallback(async () => {
    if (!canEdit || lastDeletedItems.length === 0) return;
    const snapshotToRestore = [...lastDeletedItems];

    markLocalBootstrapped();
    setProposals((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const restored = snapshotToRestore.filter((item) => !existingIds.has(item.id));
      return sortProposalsStable([...restored, ...prev]);
    });
    if (snapshotToRestore[0]) {
      setSelectedProposalId(snapshotToRestore[0].id);
    }
    setLastDeletedItems([]);

    try {
      await restoreDeletedProposalsToFirestore(snapshotToRestore);
      setToastMessage('Penghapusan dibatalkan. Data usulan berhasil dipulihkan otomatis.');
    } catch (err) {
      const quota = extractQuotaNoticeFromError(err);
      if (quota) setDbQuotaAlert({ message: quota.message, upgradeUrl: quota.upgradeUrl });
      showNotice('Data usulan dipulihkan secara lokal (sinkronisasi Cloud tertunda).');
    }
  }, [canEdit, lastDeletedItems, markLocalBootstrapped, showNotice]);

  const handleOpenPreviewOrTemplate = useCallback(() => {
    const target = selectedProposal ?? filteredProposals[0] ?? proposals[0] ?? null;
    if (target) {
      setShowTemplateDemo(false);
      setSelectedProposalId(target.id);
      setPreviewProposalId(target.id);
    } else {
      setPreviewProposalId(null);
      setShowTemplateDemo(true);
    }
  }, [selectedProposal, filteredProposals, proposals]);

  const handleExportGeoJson = useCallback(() => {
    const geojson = exportProposalsAsGeoJson(filteredProposals, resolvedPlaces);
    downloadTextFile(
      geojson,
      `usulan-ciptakarya-${yearFilter.toLowerCase()}-spasial.geojson`,
      'application/geo+json'
    );
    showNotice('Berkas spasial GeoJSON berhasil diunduh.');
  }, [filteredProposals, resolvedPlaces, yearFilter, showNotice]);

  const handleExportCsv = useCallback(() => {
    const csv = exportProposalsAsCsv(filteredProposals, resolvedPlaces);
    downloadTextFile(
      csv,
      `matriks-usulan-ciptakarya-${yearFilter.toLowerCase()}.csv`,
      'text/csv;charset=utf-8;'
    );
    showNotice('Matriks CSV berhasil diunduh.');
  }, [filteredProposals, resolvedPlaces, yearFilter, showNotice]);

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: WorkspaceView.MATRIX, label: 'Matriks Usulan & RC', icon: Table2 },
    { id: WorkspaceView.SPATIAL, label: 'Fitur Spasial GIS', icon: MapIcon },
    { id: WorkspaceView.RC_INFOGRAPHIC, label: 'Infografis Skor RC', icon: BarChart2 },
    { id: WorkspaceView.BUDGET, label: 'Proyeksi 2027–2030', icon: BarChart3 },
    { id: WorkspaceView.DISCUSSION, label: 'Pembahasan', icon: MessageSquareText },
  ];

  // Render PIN Sign-In Portal when mode is 'portal'
  if (accessMode === 'portal') {
    return (
      <>
        <AccessPortalView
          totalPackages={proposals.length}
          onEnterAccount={handleEnterAccount}
          welcomeAudio={welcomeAudio}
          onOpenGuide={() => setGuideOpen(true)}
        />
        <TechnicalGuideModal
          isOpen={guideOpen}
          onClose={() => setGuideOpen(false)}
          onExportSuccess={(fileName) =>
            showNotice(`Petunjuk teknis berhasil diunduh: "${fileName}".`)
          }
        />
      </>
    );
  }

  // Render Standalone Mode Perlihat Saja (View Dokumen PDF Infografis Skor RC)
  const isStandaloneRcPdfActive =
    isReadOnlyMode && standaloneRcPdfConfig !== null;

  if (isStandaloneRcPdfActive && standaloneRcPdfConfig) {
    if (proposals.length === 0 && !remoteSyncCompleted) {
      return (
        <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#C7D3E8] rounded-2xl p-6 text-center shadow-2xl space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#061459] text-[#E89611] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-base font-bold text-[#061459]">
              Menyiapkan Dokumen PDF Infografis Skor RC...
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sedang mengambil data resmi peringkat kesiapan usulan dalam Mode Perlihat Saja (Read-Only).
            </p>
            {isInAppReadOnlyPreview && (
              <button
                type="button"
                onClick={() => {
                  setIsInAppReadOnlyPreview(false);
                  setStandaloneRcPdfConfig(null);
                  setAccessMode('account');
                }}
                className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#0A1D6E] hover:bg-[#061459] rounded-lg cursor-pointer"
              >
                Kembali ke Mode Edit
              </button>
            )}
          </div>
        </div>
      );
    }

    if (standaloneRcReportData) {
      return (
        <>
          <RcInfographicPreviewModal
            isOpen={true}
            initialMode="pdf"
            standaloneReadOnly={true}
            initialLayoutMode={standaloneRcPdfConfig.layoutMode}
            shareUrl={standaloneRcShareUrl}
            onBackToEditor={
              isInAppReadOnlyPreview
                ? () => {
                    setIsInAppReadOnlyPreview(false);
                    setStandaloneRcPdfConfig(null);
                    setAccessMode('account');
                  }
                : undefined
            }
            onClose={() => {
              if (isInAppReadOnlyPreview) {
                setIsInAppReadOnlyPreview(false);
                setStandaloneRcPdfConfig(null);
                setAccessMode('account');
              }
            }}
            onDownloadPdf={(layoutMode) => {
              void (async () => {
                const [logoDataUrl, batikAssets] = await Promise.all([
                  loadPuLogoDataUrl(),
                  loadPuBatikAssets(),
                ]);
                const fileName = exportRcInfographicPdf(
                  standaloneRcReportData.filteredRanked,
                  standaloneRcReportData.summaryStats,
                  standaloneRcReportData.sectorAverages,
                  standaloneRcReportData.regionalAverages,
                  {
                    ...standaloneRcReportData.pdfContext,
                    logoDataUrl,
                    batikAssets,
                    layoutMode,
                  }
                );
                showNotice(
                  `Infografis Skor RC berhasil diunduh ke berkas "${fileName}".`
                );
              })();
            }}
            onCopyPdfLink={() =>
              showNotice(
                'Link Dokumen PDF Infografis Skor RC (Perlihat Saja) berhasil disalin.'
              )
            }
            rankedItems={standaloneRcReportData.filteredRanked}
            summaryStats={standaloneRcReportData.summaryStats}
            sectorAverages={standaloneRcReportData.sectorAverages}
            regionalAverages={standaloneRcReportData.regionalAverages}
            context={standaloneRcReportData.pdfContext}
          />
          {toastMessage && (
            <div className="fixed bottom-5 right-5 z-[70] bg-[#061459] text-white text-xs font-medium px-4 py-3 rounded-xl shadow-2xl border border-[#E89611]/70">
              {toastMessage}
            </div>
          )}
        </>
      );
    }
  }

  // Render Standalone Mode Perlihat Saja (View Dokumen PDF untuk 1 Profil Usulan)
  const isStandaloneProfileViewActive =
    (initialShareParams.isReadOnlyUrl &&
      initialShareParams.initialProposalProfileKey !== null &&
      initialShareParams.initialProfileOpenPdf) ||
    (isReadOnlyMode && standalonePdfProposalId !== null);

  if (isStandaloneProfileViewActive) {
    if (standalonePdfInput && standaloneTargetProposal) {
      return (
        <>
          <ProposalPdfPreviewOverlay
            isOpen={true}
            initialMode="pdf"
            standaloneReadOnly={true}
            onBackToEditor={
              isInAppReadOnlyPreview
                ? () => {
                    setIsInAppReadOnlyPreview(false);
                    setStandalonePdfProposalId(null);
                    setAccessMode('account');
                  }
                : undefined
            }
            onClose={() => {
              if (isInAppReadOnlyPreview) {
                setIsInAppReadOnlyPreview(false);
                setStandalonePdfProposalId(null);
                setAccessMode('account');
              }
            }}
            onDownloadPdf={() => {
              void (async () => {
                const [wordmarkDataUrl, batikAssets] = await Promise.all([
                  loadPuWordmarkDataUrl(),
                  loadPuBatikAssets(),
                ]);
                exportProposalProfilePdf({
                  ...standalonePdfInput,
                  wordmarkDataUrl,
                  batikAssets,
                });
              })();
            }}
            onPrintDirect={() => window.print()}
            onCopyPdfLink={() =>
              showNotice(
                `Link Profil untuk Perlihat Saja "${standaloneTargetProposal.kodeUsulan}" berhasil disalin.`
              )
            }
            pdfInput={standalonePdfInput}
          />
          {toastMessage && (
            <div className="fixed bottom-5 right-5 z-[70] bg-[#061459] text-white text-xs font-medium px-4 py-3 rounded-xl shadow-2xl border border-[#E89611]/70">
              {toastMessage}
            </div>
          )}
        </>
      );
    }

    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#C7D3E8] rounded-2xl p-6 text-center shadow-2xl space-y-3">
          <div className="w-11 h-11 rounded-xl bg-[#061459] text-[#E89611] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-base font-bold text-[#061459]">
            {remoteSyncCompleted
              ? 'Profil Usulan Tidak Ditemukan'
              : 'Menyiapkan Dokumen PDF Profil Usulan...'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {remoteSyncCompleted
              ? 'Tautan Mode Perlihat Saja tidak cocok dengan paket usulan aktif atau paket usulan telah dihapus/belum dipublikasikan.'
              : 'Sedang mengambil data resmi Profil Usulan dalam Mode Perlihat Saja (Read-Only).'}
          </p>
          {isInAppReadOnlyPreview && (
            <button
              type="button"
              onClick={() => {
                setIsInAppReadOnlyPreview(false);
                setStandalonePdfProposalId(null);
                setAccessMode('account');
              }}
              className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#0A1D6E] hover:bg-[#061459] rounded-lg cursor-pointer"
            >
              Kembali ke Mode Edit
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F6FB] text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#051044]/60 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Workspace Sidebar (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 batik-pu-surface text-indigo-50 border-r border-[#0C2278] flex flex-col justify-between transition-transform duration-150 lg:static lg:translate-x-0 shrink-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-white/15">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-6 rounded-xs bg-[#E89611] shrink-0"
                aria-hidden="true"
              />
              <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
                SIMPRA BPBPK NTB
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1 text-indigo-200 hover:text-white cursor-pointer"
              aria-label="Tutup navigasi"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-5">
            <nav className="space-y-1" aria-label="Menu Utama">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#E89611] text-[#051044] font-semibold shadow-xs'
                        : 'text-indigo-100/90 font-medium hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Quick Sector Filter in Sidebar */}
            <div className="mt-8 pt-6 border-t border-white/15">
              <div className="px-3 text-[11px] font-semibold text-amber-300/90 mb-2">
                Cakupan Sektor Teknis
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setSektorFilter('ALL')}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                    sektorFilter === 'ALL'
                      ? 'bg-white/15 text-white border border-amber-400/40 font-medium'
                      : 'text-indigo-200/85 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span>Semua Sektor</span>
                  <span className="font-mono tabular-nums text-[11px]">{proposals.length}</span>
                </button>
                {Object.values(SektorCiptaKarya).map((sek) => {
                  const count = proposals.filter((p) => p.sektor === sek).length;
                  return (
                    <button
                      key={sek}
                      type="button"
                      onClick={() => setSektorFilter(sek)}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                        sektorFilter === sek
                          ? 'bg-white/15 text-white border border-amber-400/40 font-medium'
                          : 'text-indigo-200/85 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      <span className="truncate pr-2">{SEKTOR_SHORT_LABELS[sek]}</span>
                      <span className="font-mono tabular-nums text-[11px]">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar Footer: Active Mode & Controls */}
        <div className="p-4 border-t border-white/15 space-y-2.5 bg-[#040E42]/50">
          <div className="px-2 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
              {isReadOnlyMode ? (
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                {isReadOnlyMode ? 'Akses Pratinjau Publik' : accountProfile.displayName}
              </span>
            </div>
            <div className="text-[11px] text-indigo-200/80 truncate">
              {isReadOnlyMode
                ? 'SIMPRA BPBPK Nusa Tenggara Barat'
                : accountProfile.unitKerja}
            </div>
            <div
              className={`text-[10px] font-medium truncate ${
                isReadOnlyMode ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {isReadOnlyMode
                ? 'Mode Lihat Saja (Read-Only)'
                : 'Mode Pengelola & Edit Aktif (Tanpa PIN)'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setGuideOpen(true);
            }}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-100 bg-white/10 hover:bg-white/15 border border-amber-400/35 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            title="Buka buku petunjuk teknis penggunaan aplikasi web SIMPRA"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#E89611]" />
            <span>Petunjuk Teknis</span>
          </button>

          <button
            type="button"
            onClick={handleOpenPreviewOrTemplate}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5 text-amber-300" />
            <span>Preview Usulan / Template</span>
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setShareLinkOpen(true)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-100 bg-white/10 hover:bg-white/15 border border-amber-400/35 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                title="Buat link web khusus lihat saja (read-only) untuk dibagikan"
              >
                <Share2 className="w-3.5 h-3.5 text-amber-300" />
                <span>Generate Link Lihat Saja</span>
              </button>

              <button
                type="button"
                onClick={() => setDriveBackupOpen(true)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0E9F6E]/90 hover:bg-[#0E9F6E] border border-emerald-300/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                title="Simpan cadangan perubahan usulan ke Google Drive"
              >
                <CloudUpload className="w-3.5 h-3.5 text-emerald-100" />
                <span>Simpan ke Google Drive</span>
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Batik PU Accent Ribbon */}
        <div className="h-1.5 w-full batik-pu-strip shrink-0 print:hidden" aria-hidden="true" />

        {/* Top Bar Contract: Breadcrumb Trail Left — Account & Primary Actions Right */}
        <header className="h-16 bg-white border-b border-[#D7E0F0] px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#061459] hover:text-[#0A1D6E] cursor-pointer"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden md:inline whitespace-nowrap">
                SIMPRA BPBPK Nusa Tenggara Barat TA. 2027–2030
              </span>
              <span className="text-amber-500 hidden md:inline font-semibold" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[#061459] truncate">
                {VIEW_LABELS[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden xl:inline text-xs text-slate-500 truncate max-w-[200px]">
              {isReadOnlyMode ? 'Tampilan Lihat Saja' : accountProfile.displayName}
            </span>

            <WelcomeAudioControl welcomeAudio={welcomeAudio} variant="header" />

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#061459] bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Buka Petunjuk Teknis Penggunaan Web App"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#C27803]" />
              <span className="hidden sm:inline">Petunjuk Teknis</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPreviewOrTemplate}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#061459] bg-white border border-[#C7D3E8] hover:bg-[#F3F6FB] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Buka tampilan Preview Usulan (Template KEMENPU)"
            >
              <Eye className="w-3.5 h-3.5 text-[#0A1D6E]" />
              <span>Preview Usulan</span>
            </button>

            {canEdit ? (
              <>
                <button
                  type="button"
                  onClick={() => setShareLinkOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#061459] bg-white border border-[#C7D3E8] hover:bg-[#F3F6FB] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Generate link web khusus lihat saja (read-only) untuk dibagikan"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#0A1D6E]" />
                  <span>Link Lihat Saja</span>
                </button>

                <button
                  type="button"
                  disabled={isSavingManual}
                  onClick={() => void handleManualSaveAll()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Simpan seluruh perubahan edit maupun penambahan usulan ke Cloud Database"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingManual ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDriveBackupOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0A1D6E] hover:bg-[#061459] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Simpan cadangan data usulan ke link folder Google Drive resmi"
                >
                  <CloudUpload className="w-3.5 h-3.5 text-amber-300" />
                  <span>Simpan ke Google Drive</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingProposal(null);
                    setDrawerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#051044] bg-[#E89611] hover:bg-[#D4840A] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Usulan</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogoutAccount()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-[#C7D3E8] hover:bg-[#F3F6FB] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Buka portal informasi akses"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-500" />
                  <span>Portal Akses</span>
                </button>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg whitespace-nowrap shrink-0">
                  <Lock className="w-3.5 h-3.5 text-blue-700" />
                  <span>Mode Lihat Saja</span>
                </span>
                {isInAppReadOnlyPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsInAppReadOnlyPreview(false);
                      updateAccessMode('account');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Kembali ke Mode Edit</span>
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {/* Read-Only Banner when opened via View-Only Shared Link */}
        {isReadOnlyMode && (
          <div className="bg-blue-50 border-b border-blue-200 text-blue-950 px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="flex items-center gap-2">
              <Eye className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span>
                <strong>Mode Pratinjau (Lihat Saja)</strong> — Anda dapat melihat matriks usulan,
                peta spasial, infografis skor RC, serta mengunduh laporan CSV/PDF. Pengeditan dan
                penyimpanan data dinonaktifkan.
              </span>
            </div>
          </div>
        )}

        {/* Firestore Quota Notice if Triggered */}
        {dbQuotaAlert && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-950 px-6 py-2.5 text-xs flex flex-wrap items-center justify-between gap-3 print:hidden">
            <span>
              {dbQuotaAlert.message}{' '}
              {dbQuotaAlert.upgradeUrl && (
                <a
                  href={dbQuotaAlert.upgradeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold"
                >
                  Lihat rincian kuota Firestore
                </a>
              )}
            </span>
            <button
              type="button"
              onClick={() => setDbQuotaAlert(null)}
              className="text-amber-800 hover:text-amber-950 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Action Feedback Banner with Undo Support */}
        {toastMessage && (
          <div className="bg-slate-900 text-white px-6 py-2.5 text-xs flex items-center justify-between gap-4 print:hidden">
            <span>{toastMessage}</span>
            <div className="flex items-center gap-3 shrink-0">
              {canEdit && lastDeletedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleUndoDelete()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Urungkan</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setToastMessage(null);
                  setLastDeletedItems([]);
                }}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* Workspace Viewport */}
        <main
          className={`flex-1 p-6 max-w-[1600px] w-full mx-auto space-y-6 ${
            previewProposal || showTemplateDemo
              ? 'print:hidden'
              : 'print:p-0 print:max-w-none'
          }`}
        >
          {/* Context Header & Interactive Year / Sector Segmented Controls (Batik PU Institutional Banner) */}
          <div
            className={`batik-pu-banner rounded-xl p-5 sm:p-6 border border-[#0C2278] border-b-2 border-b-[#E89611] flex flex-col xl:flex-row xl:items-center justify-between gap-4 ${
              activeView === WorkspaceView.RC_INFOGRAPHIC ? 'print:hidden' : ''
            }`}
          >
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Dashboard Sinkronisasi Program Infrastruktur Cipta Karya Tahun Anggaran 2027–2030
              </h1>
              <p className="text-sm text-amber-200/95 mt-1 font-medium">
                Usulan Program Infrastruktur Cipta Karya - BPBPK Nusa Tenggara Barat
              </p>
            </div>

            {/* Interactive Year Filter Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                className="inline-flex items-center p-1 bg-[#040E42]/80 border border-white/15 rounded-lg"
                role="group"
                aria-label="Filter Tahun Anggaran"
              >
                {(
                  [
                    { id: 'ALL', label: '2027–2030' },
                    { id: '2027', label: 'TA 2027' },
                    { id: '2028', label: 'TA 2028' },
                    { id: '2029', label: 'TA 2029' },
                    { id: '2030', label: 'TA 2030' },
                  ] as const
                ).map((yr) => (
                  <button
                    key={yr.id}
                    type="button"
                    onClick={() => setYearFilter(yr.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      yearFilter === yr.id
                        ? 'bg-[#E89611] text-[#051044] font-semibold shadow-xs'
                        : 'text-indigo-100 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {yr.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3-Column Full-Width KPI Strip */}
          <section
            aria-label="Ringkasan Indikator Utama"
            className={`grid grid-cols-1 md:grid-cols-3 gap-4 ${
              activeView === WorkspaceView.RC_INFOGRAPHIC ? 'print:hidden' : ''
            }`}
          >
            <div className="bg-white border border-[#D7E0F0] rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">Total Paket Usulan</div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#061459]">
                {kpis.count} Paket
              </div>
              <div className="mt-1 text-xs text-slate-500">
                <span>{kpis.mycCount} Kontrak Tahun Jamak (MYC)</span>
                <span aria-hidden="true"> · </span>
                <span>{kpis.count - kpis.mycCount} SYC</span>
              </div>
            </div>

            <div className="bg-white border border-[#D7E0F0] rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">
                Kebutuhan Pagu ({yearFilter === 'ALL' ? 'TA 2027–2030' : `TA ${yearFilter}`})
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#0A1D6E]">
                {formatRpMiliar(kpis.totalPagu)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {effectiveSelectedFundingSources === null
                  ? 'Akumulasi APBN RM, SBSN, PHLN, dan KPBU'
                  : effectiveSelectedFundingSources.length === 0
                    ? 'Tidak ada Sumber Pendanaan dipilih'
                    : `Filter: ${effectiveSelectedFundingSources.join(', ')}`}
              </div>
            </div>

            <div className="bg-white border border-[#D7E0F0] rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">
                Estimasi Cakupan Penerima Manfaat
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#061459]">
                {kpis.totalBeneficiaries.toLocaleString('id-ID')} Jiwa
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Layanan SPAM, Sanitasi, PKS & Bina Penataan Bangunan
              </div>
            </div>
          </section>

          {/* VIEW: MATRIKS USULAN & KESIAPAN RC */}
          {activeView === WorkspaceView.MATRIX && (
            <div>
              <ProposalTable
                proposals={filteredProposals}
                resolvedPlaces={resolvedPlaces}
                selectedProposalId={selectedProposalId}
                canEdit={canEdit}
                isSavingAll={isSavingManual}
                canManageProposal={canManageProposal}
                onSelectProposal={(id) => setSelectedProposalId(id)}
                onPreviewProposal={(id) => {
                  setShowTemplateDemo(false);
                  setPreviewProposalId(id);
                }}
                onEditProposal={(p) => {
                  if (!canManageProposal(p)) return;
                  setEditingProposal(p);
                  setDrawerOpen(true);
                }}
                onUpdateSkorRc={(id, val) => void handleUpdateSkorRc(id, val)}
                onUpdateStatusManual={(id, val) => void handleUpdateStatusManual(id, val)}
                onUpdateJumlahPembahasan={(id, val) => void handleUpdateJumlahPembahasan(id, val)}
                onUpdateLinkDataRc={(id, val) => void handleUpdateLinkDataRc(id, val)}
                onDeleteProposals={(targets) => setPendingDeleteTargets(targets)}
                onDuplicateProposals={(targets) => void handleDuplicateProposals(targets)}
                onShiftProposalYears={handleShiftProposalYears}
                onCopyProfileLink={(p) =>
                  showNotice(`Link Dokumen PDF Profil Usulan "${p.kodeUsulan}" berhasil disalin ke clipboard.`)
                }
                onJumpToMap={handleFocusOnMap}
                onAddNew={() => {
                  if (!canEdit) return;
                  setEditingProposal(null);
                  setDrawerOpen(true);
                }}
                onSaveAll={() => void handleManualSaveAll()}
                onExportCsv={handleExportCsv}
                onExportGeoJson={handleExportGeoJson}
                onOpenTemplateDemo={() => {
                  setPreviewProposalId(null);
                  setShowTemplateDemo(true);
                }}
                fundingOptions={fundingSourceOptions}
                totalBeforeFundingCount={proposalsBeforeFundingFilter.length}
                selectedFundingSources={effectiveSelectedFundingSources}
                onChangeFundingSources={setSelectedFundingSources}
              />
            </div>
          )}

          {/* VIEW: FITUR SPASIAL GIS */}
          {activeView === WorkspaceView.SPATIAL && (
            <div ref={mapSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8">
                <SpatialMapView
                  proposals={filteredProposals}
                  resolvedPlaces={resolvedPlaces}
                  isResolving={isResolving}
                  resolverError={resolverError}
                  selectedProposalId={selectedProposalId}
                  focusTrigger={focusTrigger}
                  yearFilter={yearFilter}
                  canEdit={canEdit}
                  canManageProposal={canManageProposal}
                  heightClassName="h-[640px]"
                  pickingModeForTitle={pickingProposal?.namaProgram ?? null}
                  onCancelPickingMode={() => setPickingProposalId(null)}
                  onPickCoordinate={(pos) => void handlePickCoordinate(pos)}
                  onSelectProposal={(id) => setSelectedProposalId(id || null)}
                  onInspectDetail={(id) => {
                    setSelectedProposalId(id);
                    setPreviewProposalId(id);
                  }}
                  onEditProposal={(p) => {
                    if (!canManageProposal(p)) return;
                    setEditingProposal(p);
                    setDrawerOpen(true);
                  }}
                  onDeleteProposal={(p) => {
                    if (!canManageProposal(p)) return;
                    setPendingDeleteTargets([p]);
                  }}
                  onExportGeoJson={handleExportGeoJson}
                />
              </div>

              <div className="lg:col-span-4 space-y-4">
                <ProposalDetailPanel
                  proposal={selectedProposal}
                  resolvedInfo={
                    selectedProposal ? resolvedPlaces[selectedProposal.locationQuery] : undefined
                  }
                  canEdit={canEdit}
                  canManageSelected={selectedProposal ? canManageProposal(selectedProposal) : false}
                  onPreview={(id) => {
                    setShowTemplateDemo(false);
                    setPreviewProposalId(id);
                  }}
                  onFocusOnMap={handleFocusOnMap}
                  onStartPickCoordinate={handleStartPickCoordinate}
                  onToggleReadiness={(id, key) => void handleToggleReadiness(id, key)}
                  onUpdateSkorRc={(id, val) => void handleUpdateSkorRc(id, val)}
                  onSaveProposal={(p) => void handleSaveSingleFromPanel(p)}
                  onEdit={(p) => {
                    if (!canManageProposal(p)) return;
                    setEditingProposal(p);
                    setDrawerOpen(true);
                  }}
                  onDelete={handleRequestDeleteById}
                  onAddNew={() => {
                    if (!canEdit) return;
                    setEditingProposal(null);
                    setDrawerOpen(true);
                  }}
                  onOpenTemplateDemo={() => {
                    setPreviewProposalId(null);
                    setShowTemplateDemo(true);
                  }}
                />

                {/* Spatial Active Directory */}
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-semibold text-slate-900 mb-2">
                    Daftar Objek Spasial Aktif ({filteredProposals.length})
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {filteredProposals.map((p) => {
                      const active = p.id === selectedProposalId;
                      const allowItemManage = canManageProposal(p);
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-2 py-2 px-2 rounded-md text-xs transition-colors ${
                            active ? 'bg-blue-50 text-blue-900 font-medium' : 'hover:bg-slate-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleFocusOnMap(p.id)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="text-[11px] text-slate-500">
                              <span className="font-mono">{p.kodeUsulan}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{p.kabupatenKota}</span>
                            </div>
                            <div className="truncate text-slate-900">{p.namaProgram}</div>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedProposalId(p.id);
                                setPreviewProposalId(p.id);
                              }}
                              className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-white rounded-md transition-colors cursor-pointer"
                              title="Pratinjau lembar usulan"
                              aria-label={`Pratinjau ${p.namaProgram}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {allowItemManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedProposalId(p.id);
                                    setEditingProposal(p);
                                    setDrawerOpen(true);
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer"
                                  title="Edit usulan"
                                  aria-label={`Edit ${p.namaProgram}`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteTargets([p])}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-white rounded-md transition-colors cursor-pointer"
                                  title="Hapus usulan"
                                  aria-label={`Hapus ${p.namaProgram}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SUB-MENU VIEW: INFOGRAFIS SKOR RC TERTINGGI - TERENDAH */}
          {activeView === WorkspaceView.RC_INFOGRAPHIC && (
            <RcInfographicView
              proposals={filteredProposals}
              yearFilter={yearFilter}
              yearFilterLabel={yearFilter === 'ALL' ? 'TA 2027–2030' : `TA ${yearFilter}`}
              sektorFilter={sektorFilter}
              sectorFilterLabel={
                sektorFilter === 'ALL' ? 'Semua Sektor Teknis (4 Bidang)' : sektorFilter
              }
              fundingOptions={fundingSourceOptions}
              totalBeforeFundingCount={proposalsBeforeFundingFilter.length}
              selectedFundingSources={effectiveSelectedFundingSources}
              onChangeFundingSources={setSelectedFundingSources}
              onPreviewProposal={(id) => {
                setSelectedProposalId(id);
                setShowTemplateDemo(false);
                setPreviewProposalId(id);
              }}
              onFocusOnMap={handleFocusOnMap}
              onPdfExported={(fileName) =>
                showNotice(`Infografis Skor RC berhasil dicetak ke berkas "${fileName}".`)
              }
              onCopyShareLink={() =>
                showNotice(
                  'Link Perlihat Dokumen PDF Infografis Skor RC berhasil disalin ke clipboard.'
                )
              }
            />
          )}

          {/* VIEW 2: PROYEKSI ANGGARAN 2027-2030 */}
          {activeView === WorkspaceView.BUDGET && (
            <AnalyticsView
              proposals={filteredProposals}
              fundingOptions={fundingSourceOptions}
              totalBeforeFundingCount={proposalsBeforeFundingFilter.length}
              selectedFundingSources={effectiveSelectedFundingSources}
              onChangeFundingSources={setSelectedFundingSources}
            />
          )}

          {/* VIEW 3: PEMBAHASAN & TINDAK LANJUT */}
          {activeView === WorkspaceView.DISCUSSION && (
            <DiscussionView
              proposals={filteredProposals}
              canEdit={canEdit}
              canManageProposal={canManageProposal}
              onSaveProposal={(updated) => handleSaveSingleFromPanel(updated)}
              onPreviewProposal={(id) => {
                setSelectedProposalId(id);
                setShowTemplateDemo(false);
                setPreviewProposalId(id);
              }}
              onFocusOnMap={handleFocusOnMap}
              onNotice={showNotice}
            />
          )}
        </main>

        {/* Quiet Institutional Footer */}
        <footer className="px-6 py-4 border-t border-[#D7E0F0] bg-white text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            SIMPRA BPBPK Nusa Tenggara Barat TA. 2027–2030 · Sinkronisasi Program Infrastruktur Cipta Karya
          </span>
          <span className="text-[#0A1D6E] font-medium">Layanan Peta & Geospasial Terbuka · OpenStreetMap</span>
        </footer>
      </div>

      {/* Add / Edit Proposal Drawer (Only active when canEdit is true) */}
      {canEdit && (
        <ProposalFormDrawer
          isOpen={drawerOpen}
          editingProposal={
            editingProposal
              ? proposals.find((p) => p.id === editingProposal.id) ?? editingProposal
              : null
          }
          existingResolvedPosition={
            editingProposal ? resolvedPlaces[editingProposal.locationQuery]?.position : undefined
          }
          totalCount={proposals.length}
          onClose={() => {
            setDrawerOpen(false);
            setEditingProposal(null);
          }}
          onAutoSave={(saved, resolved) => void handleAutoSaveProposal(saved, resolved)}
          onSave={(saved, resolved, keepOpen) =>
            void handleSaveProposal(saved, resolved, keepOpen)
          }
          onRequestDelete={(p) => {
            if (canManageProposal(p)) setPendingDeleteTargets([p]);
          }}
        />
      )}

      {/* Executive Proposal Preview Modal (KEMENPU Template) */}
      <ProposalPreviewModal
        proposal={showTemplateDemo ? TEMPLATE_DEMO_PROPOSAL : previewProposal}
        proposalsList={filteredProposals}
        resolvedPlaces={resolvedPlaces}
        canEdit={canEdit}
        isTemplateDemo={showTemplateDemo}
        initialPdfDocumentView={openPreviewAsPdfDoc}
        onConsumeInitialPdfView={() => setOpenPreviewAsPdfDoc(false)}
        canManageProposal={canManageProposal}
        onClose={() => {
          pendingShareProposalRef.current = null;
          setOpenPreviewAsPdfDoc(false);
          setShowTemplateDemo(false);
          setPreviewProposalId(null);
        }}
        onSelectProposal={(id) => {
          setShowTemplateDemo(false);
          setSelectedProposalId(id);
          setPreviewProposalId(id);
        }}
        onToggleReadiness={(id, key) => void handleToggleReadiness(id, key)}
        onUpdateSkorRc={(id, val) => void handleUpdateSkorRc(id, val)}
        onSaveProposal={(p, opts) => void handleSaveSingleFromPanel(p, opts)}
        onEditProposal={(p) => {
          if (showTemplateDemo) {
            setShowTemplateDemo(false);
            setEditingProposal(null);
            setDrawerOpen(true);
            return;
          }
          if (!canManageProposal(p)) return;
          setEditingProposal(p);
          setDrawerOpen(true);
        }}
        onDeleteProposal={(p) => {
          if (showTemplateDemo || !canManageProposal(p)) return;
          setPendingDeleteTargets([p]);
        }}
        onFocusMainMap={handleFocusOnMap}
        onCopyProfileLink={(p) =>
          showNotice(`Link Dokumen PDF Profil Usulan "${p.kodeUsulan}" berhasil disalin ke clipboard.`)
        }
      />

      {/* Safe Deletion Confirmation Modal */}
      {canEdit && (
        <DeleteConfirmModal
          targets={pendingDeleteTargets}
          onCancel={() => setPendingDeleteTargets([])}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}

      {/* Google Drive Backup & Save Modal (Only active when canEdit is true) */}
      {canEdit && (
        <GoogleDriveBackupModal
          isOpen={driveBackupOpen}
          onClose={() => setDriveBackupOpen(false)}
          proposals={proposals}
          resolvedPlaces={resolvedPlaces}
          operatorName={accountProfile.displayName}
          onSuccessNotice={(msg) => showNotice(msg)}
        />
      )}

      {/* Generate Shareable Read-Only Link Modal */}
      {canEdit && (
        <ShareReadOnlyLinkModal
          isOpen={shareLinkOpen}
          currentView={activeView}
          currentYearFilter={yearFilter}
          currentSektorFilter={sektorFilter}
          totalProposalsCount={filteredProposals.length}
          proposals={proposals}
          selectedProposalId={selectedProposalId}
          onClose={() => setShareLinkOpen(false)}
          onPreviewReadOnly={({
            view,
            year,
            sektor,
            proposalId,
            isRcPdfStandalone,
            rcLayoutMode,
          }) => {
            setDrawerOpen(false);
            setEditingProposal(null);
            setPickingProposalId(null);
            setPendingDeleteTargets([]);
            setActiveView(view);
            setYearFilter(year);
            setSektorFilter(sektor);
            setIsInAppReadOnlyPreview(true);
            setAccessMode('readonly');
            if (proposalId) {
              setShowTemplateDemo(false);
              setStandaloneRcPdfConfig(null);
              setStandalonePdfProposalId(proposalId);
              showNotice(
                'Pratinjau Link Profil (Perlihat Saja) aktif. Klik "Kembali ke Mode Edit" untuk keluar.'
              );
            } else if (isRcPdfStandalone) {
              setShowTemplateDemo(false);
              setStandalonePdfProposalId(null);
              setStandaloneRcPdfConfig({
                year,
                sektor,
                sectors: ALL_SEKTORS,
                fundingSources: null,
                tier: 'ALL',
                sortOrder: 'desc',
                layoutMode: rcLayoutMode ?? 'multi',
                searchQuery: '',
              });
              showNotice(
                'Pratinjau Dokumen PDF Infografis Skor RC (Perlihat Saja) aktif. Klik "Kembali ke Mode Edit" untuk keluar.'
              );
            } else {
              setStandalonePdfProposalId(null);
              setStandaloneRcPdfConfig(null);
              showNotice(
                'Pratinjau Mode Lihat Saja aktif. Klik "Kembali ke Mode Edit" untuk keluar.'
              );
            }
          }}
          onCopiedNotice={() =>
            showNotice('Link web Lihat Saja (Read-Only) berhasil disalin ke clipboard.')
          }
        />
      )}

      {/* Interactive Technical Usage Guide Modal (Available in Edit & Read-Only modes) */}
      <TechnicalGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        onExportSuccess={(fileName) =>
          showNotice(`Petunjuk teknis berhasil diunduh: "${fileName}".`)
        }
      />

      {welcomeAudio.needsInteraction && !welcomeAudio.isPlaying && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 batik-pu-banner text-white border-2 border-[#E89611] rounded-xl px-4 py-2.5 shadow-2xl max-w-[92vw] print:hidden">
          <button
            type="button"
            data-welcome-audio-control="true"
            onClick={welcomeAudio.togglePlay}
            className="inline-flex items-center gap-2.5 text-xs font-semibold text-white hover:text-amber-200 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-[#E89611] text-[#051044] flex items-center justify-center shrink-0">
              <Volume2 className="w-4 h-4 animate-pulse" />
            </span>
            <span className="text-left leading-snug">
              <span className="block text-amber-200">Suara Pembuka SIMPRA Siap Diputar</span>
              <span className="block text-[11px] font-normal text-indigo-100">
                Ketuk di mana saja atau klik di sini untuk memutar suara pembuka
              </span>
            </span>
          </button>
          <button
            type="button"
            data-welcome-audio-control="true"
            onClick={welcomeAudio.dismissPrompt}
            className="p-1 text-indigo-200 hover:text-white rounded cursor-pointer shrink-0"
            aria-label="Tutup pemberitahuan suara pembuka"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return <DashboardWorkspace />;
}
