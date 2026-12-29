import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  Building2,
  CalendarRange,
  ChevronRight,
  FileArchive,
  HardHat,
  KeyRound,
  LayoutDashboard,
  Menu,
  Play,
  RotateCcw,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  AccountingStandard,
  Company,
  ConstructionProject,
  ExpenseAccount,
  FiscalPlanSnapshot,
  ProjectBatch,
  Worker,
  WorkspaceStore,
} from './types/schema';
import {
  allocateWorkItemsToBudget,
  analyzeRisks,
  AutoDistributeOptions,
  buildProjectBatchesTimeline,
  distributeExactInteger,
  generateShortInstallationOrders,
  makeId,
  runDeterministicDistribution,
} from './engine/deterministicEngine';
import {
  getIndustryLabels,
  resolveAllocationStyle,
  resolveIndustryMode,
} from './utils/industryTerminology';
import { createInitialDemoWorkspace } from './data/demoData';
import {
  CleanupReport,
  defaultStorageAdapter,
  sanitizeWorkspaceData,
} from './storage/storageAdapter';
import { auth, googleProvider } from './firebase';
import {
  loadCloudWorkspace,
  type SyncedIndex,
  syncWorkspaceToCloud,
} from './storage/firestoreSync';
import {
  AiAccessRequestRecord,
  deleteAiAccessRequest,
  getMyAiAccessRequest,
  isSuperAdminUser,
  listAllAiAccessRequests,
  reviewAiAccessRequest,
  submitAiAccessRequest,
} from './services/aiAccessService';
import { OverviewView } from './components/OverviewView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CloudAuthControl, type CloudSyncState } from './components/CloudAuthControl';

const WorkersView = lazy(() =>
  import('./components/WorkersView').then((m) => ({ default: m.WorkersView }))
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsView').then((m) => ({ default: m.ProjectsView }))
);
const DistributionView = lazy(() =>
  import('./components/DistributionView').then((m) => ({ default: m.DistributionView }))
);
const RiskAuditView = lazy(() =>
  import('./components/RiskAuditView').then((m) => ({ default: m.RiskAuditView }))
);
const ExportCenterView = lazy(() =>
  import('./components/ExportCenterView').then((m) => ({ default: m.ExportCenterView }))
);
const GuideView = lazy(() =>
  import('./components/GuideView').then((m) => ({ default: m.GuideView }))
);
const AiAccessView = lazy(() =>
  import('./components/AiAccessView').then((m) => ({ default: m.AiAccessView }))
);
const CompanySettingsModal = lazy(() =>
  import('./components/CompanySettingsModal').then((m) => ({ default: m.CompanySettingsModal }))
);

type NavTab =
  | 'overview'
  | 'workers'
  | 'projects'
  | 'distribution'
  | 'risks'
  | 'export'
  | 'ai-access'
  | 'guide';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Tổng quan & Kế hoạch', shortLabel: 'Tổng quan', icon: LayoutDashboard },
  { id: 'workers', label: 'Công nhân & Tổ đội', shortLabel: 'Công nhân', icon: Users },
  { id: 'projects', label: 'Công trình & Hạng mục', shortLabel: 'Công trình', icon: HardHat },
  { id: 'distribution', label: 'Rải chi phí & Chấm công', shortLabel: 'Rải CP', icon: CalendarRange },
  { id: 'risks', label: 'Kiểm tra Rủi ro', shortLabel: 'Rủi ro', icon: ShieldAlert },
  { id: 'export', label: 'Xuất Hồ sơ ZIP', shortLabel: 'Xuất ZIP', icon: FileArchive },
  { id: 'ai-access', label: 'Quyền dùng AI', shortLabel: 'Quyền AI', icon: KeyRound },
  { id: 'guide', label: 'Hướng dẫn & Định khoản', shortLabel: 'Hướng dẫn', icon: BookOpen },
];

const MOBILE_BOTTOM_TABS: NavTab[] = ['overview', 'workers', 'projects', 'distribution', 'export'];

interface ToastMessage {
  id: number;
  text: string;
  canUndo?: boolean;
}

const ViewLoadingFallback: React.FC = () => (
  <div className="bg-white border border-slate-200 rounded-lg p-8 flex items-center justify-center min-h-[260px]">
    <div className="flex items-center gap-3 text-xs text-slate-500">
      <div className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-blue-700 animate-spin" />
      <span>Đang tải phân hệ...</span>
    </div>
  </div>
);

function formatSyncTime(): string {
  return new Date().toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceStore | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [showSettings, setShowSettings] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>('idle');
  const [syncErrorDetail, setSyncErrorDetail] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [myAiRequest, setMyAiRequest] = useState<AiAccessRequestRecord | null>(null);
  const [allAiRequests, setAllAiRequests] = useState<AiAccessRequestRecord[]>([]);
  const [aiAccessLoading, setAiAccessLoading] = useState(false);

  const workspaceRef = useRef<WorkspaceStore | null>(null);
  const undoSnapshotRef = useRef<WorkspaceStore | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const syncedIndexRef = useRef<SyncedIndex | null>(null);
  const syncedUidRef = useRef<string | null>(null);

  workspaceRef.current = workspace;

  const notify = useCallback((text: string, undoSnapshot?: WorkspaceStore) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    undoSnapshotRef.current = undoSnapshot ?? null;
    const id = Date.now();
    setToast({ id, text, canUndo: Boolean(undoSnapshot) });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, undoSnapshot ? 6000 : 3600);
  }, []);

  const reportCloudError = useCallback(
    (err: unknown) => {
      setSyncState('error');
      const raw = err instanceof Error ? err.message : String(err);
      let detail = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
        if (parsed?.error) detail = parsed.error;
      } catch {
        // raw string error
      }

      if (detail.includes('Quota exceeded')) {
        setSyncErrorDetail('Hết hạn mức Cloud hôm nay');
        notify('Đã hết hạn mức Firestore miễn phí trong ngày (tự động cấp lại ngày mai). Dữ liệu vẫn được lưu an toàn trên máy.');
      } else if (detail.includes('offline') || detail.includes('unavailable') || detail.includes('Failed to fetch')) {
        setSyncErrorDetail('Mất kết nối mạng Cloud');
        notify('Không có kết nối tới Firebase Cloud. Dữ liệu vẫn được lưu cục bộ an toàn.');
      } else if (detail.includes('Missing or insufficient permissions') || detail.includes('permission-denied')) {
        setSyncErrorDetail('Lỗi quyền ghi/đọc Cloud');
        notify('Lỗi quyền truy cập Firebase Cloud. Vui lòng thử nhấn "Đồng bộ" lại hoặc đăng nhập lại tài khoản Google.');
      } else {
        setSyncErrorDetail('Lỗi đồng bộ Cloud');
        notify('Không thể đồng bộ lên Firebase Cloud lúc này. Dữ liệu vẫn được lưu cục bộ an toàn.');
      }
    },
    [notify]
  );

  // Load local workspace first for instant offline-first boot
  useEffect(() => {
    defaultStorageAdapter.loadWorkspace().then((loaded) => {
      setWorkspace(loaded);
    });
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Firebase Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        syncedIndexRef.current = null;
        syncedUidRef.current = null;
        setSyncState('idle');
        setSyncErrorDetail(null);
        setLastSyncedAt(null);
        setMyAiRequest(null);
        setAllAiRequests([]);
      }
    });
    return unsubscribe;
  }, []);

  const isSuperAdmin = isSuperAdminUser(authUser);
  const canUseAi = Boolean(
    authUser &&
      authUser.emailVerified &&
      (isSuperAdmin || myAiRequest?.status === 'approved')
  );
  const pendingAiRequestsCount = isSuperAdmin
    ? allAiRequests.filter((r) => r.status === 'pending').length
    : 0;

  const refreshAiAccess = useCallback(async () => {
    if (!authUser || !authUser.emailVerified) {
      setMyAiRequest(null);
      setAllAiRequests([]);
      return;
    }
    setAiAccessLoading(true);
    try {
      if (isSuperAdminUser(authUser)) {
        const list = await listAllAiAccessRequests();
        setAllAiRequests(list);
        setMyAiRequest(null);
      } else {
        const req = await getMyAiAccessRequest(authUser.uid);
        setMyAiRequest(req);
        setAllAiRequests([]);
      }
    } catch {
      // Non-fatal: user can retry from the AI Access tab
    } finally {
      setAiAccessLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    if (!authReady) return;
    void refreshAiAccess();
  }, [authReady, refreshAiAccess]);

  const handleSubmitAiAccessRequest = async (note: string) => {
    if (!authUser) return;
    try {
      const saved = await submitAiAccessRequest(authUser, note);
      setMyAiRequest(saved);
      notify('Đã gửi yêu cầu cấp quyền sử dụng AI tới quản trị chính.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể gửi yêu cầu cấp quyền AI.');
    }
  };

  const handleReviewAiAccessRequest = async (
    targetUid: string,
    decision: 'approved' | 'rejected',
    adminNote: string
  ) => {
    if (!authUser || !isSuperAdmin || !authUser.email) return;
    try {
      await reviewAiAccessRequest(targetUid, decision, adminNote, authUser.email);
      await refreshAiAccess();
      notify(
        decision === 'approved'
          ? 'Đã cấp quyền sử dụng AI cho tài khoản con.'
          : 'Đã cập nhật trạng thái từ chối / thu hồi quyền AI.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể cập nhật phân quyền AI.');
    }
  };

  const handleDeleteAiAccessRequest = async (targetUid: string) => {
    if (!authUser || !isSuperAdmin) return;
    try {
      await deleteAiAccessRequest(targetUid);
      setAllAiRequests((prev) => prev.filter((r) => r.uid !== targetUid));
      notify('Đã xóa bản ghi yêu cầu sử dụng AI.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xóa bản ghi yêu cầu.');
    }
  };

  // Load or bootstrap cloud workspace once user is authenticated and local store is ready
  const authUid = authUser?.uid ?? null;
  const authDisplayName = authUser?.displayName ?? authUser?.email ?? '';
  const hasLocalWorkspace = Boolean(workspace);

  useEffect(() => {
    if (!authReady || !authUid || !hasLocalWorkspace) return;
    if (syncedUidRef.current === authUid) return;

    let cancelled = false;
    syncedUidRef.current = authUid;
    setSyncState('loading');
    setSyncErrorDetail(null);

    (async () => {
      try {
        const cloud = await loadCloudWorkspace(authUid);
        if (cancelled) return;

        if (cloud) {
          syncedIndexRef.current = cloud.index;
          setWorkspace(cloud.store);
          void defaultStorageAdapter.saveWorkspace(cloud.store);
          setSyncState('synced');
          setSyncErrorDetail(null);
          setLastSyncedAt(formatSyncTime());
          notify('Đã tải dữ liệu doanh nghiệp từ Firebase Cloud.');
        } else if (workspaceRef.current) {
          setSyncState('syncing');
          const res = await syncWorkspaceToCloud(
            authUid,
            authDisplayName,
            workspaceRef.current,
            null
          );
          if (cancelled) return;
          syncedIndexRef.current = res.index;
          setSyncState('synced');
          setSyncErrorDetail(null);
          setLastSyncedAt(formatSyncTime());
          notify('Đã sao lưu toàn bộ dữ liệu hiện tại lên Firebase Cloud.');
        }
      } catch (err) {
        if (!cancelled) {
          syncedUidRef.current = null;
          reportCloudError(err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, authUid, authDisplayName, hasLocalWorkspace, notify, reportCloudError]);

  const scheduleCloudSync = useCallback(
    (nextStore: WorkspaceStore) => {
      if (!authUser || !authUser.emailVerified) return;
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      setSyncState('syncing');
      setSyncErrorDetail(null);
      const uid = authUser.uid;
      const name = authUser.displayName || authUser.email || '';
      syncTimerRef.current = window.setTimeout(async () => {
        try {
          const res = await syncWorkspaceToCloud(uid, name, nextStore, syncedIndexRef.current);
          syncedIndexRef.current = res.index;
          syncedUidRef.current = uid;
          setSyncState('synced');
          setSyncErrorDetail(null);
          setLastSyncedAt(formatSyncTime());
        } catch (err) {
          reportCloudError(err);
        }
      }, 1200);
    },
    [authUser, reportCloudError]
  );

  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      notify('Không thể đăng nhập Google. Vui lòng cho phép cửa sổ bật lên (popup) và thử lại.');
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      await signOut(auth);
      notify('Đã đăng xuất Google. Dữ liệu vẫn được giữ lại cục bộ trên trình duyệt.');
    } catch {
      notify('Có lỗi khi đăng xuất tài khoản.');
    }
  };

  const handleManualCloudSync = async () => {
    if (!authUser || !workspaceRef.current) return;
    if (!authUser.emailVerified) {
      setSyncState('error');
      setSyncErrorDetail('Email chưa xác minh');
      notify('Tài khoản Google chưa xác minh email nên không thể đồng bộ Cloud.');
      return;
    }
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    setSyncState('syncing');
    setSyncErrorDetail(null);
    try {
      const res = await syncWorkspaceToCloud(
        authUser.uid,
        authUser.displayName || authUser.email || '',
        workspaceRef.current,
        syncedIndexRef.current
      );
      syncedIndexRef.current = res.index;
      syncedUidRef.current = authUser.uid;
      setSyncState('synced');
      setSyncErrorDetail(null);
      setLastSyncedAt(formatSyncTime());
      notify(
        res.writtenCount + res.deletedCount === 0
          ? 'Dữ liệu trên máy và Firebase Cloud đã khớp 100%.'
          : `Đã đồng bộ Cloud (${res.writtenCount} mục cập nhật, ${res.deletedCount} mục xóa).`
      );
    } catch (err) {
      reportCloudError(err);
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (showSettings) setShowSettings(false);
        if (mobileMenuOpen) setMobileMenuOpen(false);
        return;
      }

      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < NAV_ITEMS.length) {
        event.preventDefault();
        setActiveTab(NAV_ITEMS[idx].id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSettings, mobileMenuOpen]);

  const commitWorkspace = (next: WorkspaceStore) => {
    setWorkspace(next);
    void defaultStorageAdapter.saveWorkspace(next);
    scheduleCloudSync(next);
  };

  const handleUndo = () => {
    if (!undoSnapshotRef.current) return;
    const snapshot = undoSnapshotRef.current;
    undoSnapshotRef.current = null;
    commitWorkspace(snapshot);
    notify('Đã hoàn tác thao tác vừa thực hiện.');
  };

  if (!workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Đang tải dữ liệu XAYLAP-KHOAN PRO...
      </div>
    );
  }

  const activeCompany =
    workspace.companies.find((c) => c.id === workspace.activeCompanyId) ||
    workspace.companies[0];

  const activeWorkers = workspace.workersByCompany[activeCompany.id] || [];
  const activePlan: FiscalPlanSnapshot = workspace.plansByCompany[activeCompany.id] || {
    id: makeId('plan'),
    companyId: activeCompany.id,
    fiscalYear: activeCompany.fiscalYear,
    targetAnnualBudget: 500_000_000,
    defaultTaxMethod: 'CAM_KET_08',
    paymentMethod: 'CHUYEN_KHOAN_TO_TRUONG',
    isLocked: false,
    projects: [],
    risks: [],
  };

  const errorCount = activePlan.risks.filter((r) => r.severity === 'ERROR').length;

  const updateActiveCompanyData = (
    nextCompany: Company,
    nextWorkers: Worker[],
    nextPlanRaw: FiscalPlanSnapshot
  ) => {
    const recalculatedRisks = analyzeRisks(nextCompany, nextWorkers, nextPlanRaw);
    const nextPlan: FiscalPlanSnapshot = {
      ...nextPlanRaw,
      risks: recalculatedRisks,
    };

    const nextStore: WorkspaceStore = {
      ...workspace,
      companies: workspace.companies.map((c) => (c.id === nextCompany.id ? nextCompany : c)),
      workersByCompany: {
        ...workspace.workersByCompany,
        [nextCompany.id]: nextWorkers,
      },
      plansByCompany: {
        ...workspace.plansByCompany,
        [nextCompany.id]: nextPlan,
      },
      updatedAt: new Date().toISOString(),
    };
    commitWorkspace(nextStore);
  };

  const handleRunDistribute = (options: AutoDistributeOptions = { bhxhSafeMode: true, respectAnnualPitCap: true }) => {
    if (activePlan.isLocked) {
      notify('Kế hoạch năm đang chốt sổ. Vui lòng mở khóa trước khi rải lại chi phí.');
      return;
    }
    if (activeWorkers.filter((w) => w.isActive).length === 0) {
      notify('Cần ít nhất 1 công nhân đang hoạt động để chạy rải chi phí.');
      return;
    }
    if (activePlan.projects.length === 0) {
      notify('Cần ít nhất 1 công trình để chạy rải chi phí.');
      return;
    }

    const previous = workspace;
    const distributed = runDeterministicDistribution(
      activeCompany,
      activeWorkers,
      activePlan,
      options
    );
    updateActiveCompanyData(activeCompany, activeWorkers, distributed);
    notify('Đã rải chi phí & chấm công chống trùng lặp 100% khớp từng đồng.', previous);
  };

  const handleUpdatePlanConfig = (patch: Partial<FiscalPlanSnapshot>) => {
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      ...patch,
    });
  };

  const handleUpdateCompanyConfig = (patch: Partial<Company>) => {
    const nextCompany: Company = {
      ...activeCompany,
      ...patch,
    };
    updateActiveCompanyData(nextCompany, activeWorkers, activePlan);
    if (patch.industryMode) {
      notify(
        patch.industryMode === 'LAP_DAT'
          ? 'Đã chuyển sang chế độ Lắp đặt thiết bị / Cơ điện (Khung công 400k–850k, thư viện & mẫu Word lắp đặt).'
          : 'Đã chuyển sang chế độ Xây dựng & Thi công công trình (Khung công 300k–650k).'
      );
    } else if (patch.allocationStyle) {
      notify(
        patch.allocationStyle === 'DON_HANG_NGAN_NGAY'
          ? 'Đã chọn phân bổ theo Đơn hàng lắp đặt ngắn ngày (8–24 đơn/năm, kèm Hợp đồng nguyên tắc + Phiếu giao việc).'
          : 'Đã chọn phân bổ theo Công trình dài ngày (3–4 dự án/năm).'
      );
    }
  };

  const handleGenerateShortOrders = (orderCount: number) => {
    if (activePlan.isLocked) {
      notify('Kế hoạch năm đang chốt sổ. Vui lòng mở khóa trước khi khởi tạo đơn hàng.');
      return;
    }
    if (activeWorkers.filter((w) => w.isActive).length === 0) {
      notify('Cần ít nhất 1 kỹ thuật viên / công nhân đang hoạt động để phân bổ đơn hàng.');
      return;
    }
    const previous = workspace;
    const nextCompany: Company = {
      ...activeCompany,
      allocationStyle: 'DON_HANG_NGAN_NGAY',
    };
    const shortOrders = generateShortInstallationOrders(
      nextCompany,
      activeWorkers,
      activePlan.targetAnnualBudget,
      orderCount
    );
    const seedPlan: FiscalPlanSnapshot = {
      ...activePlan,
      projects: shortOrders,
    };
    const distributed = runDeterministicDistribution(nextCompany, activeWorkers, seedPlan, {
      preserveProjectBudgets: true,
      bhxhSafeMode: true,
      respectAnnualPitCap: true,
    });
    updateActiveCompanyData(nextCompany, activeWorkers, distributed);
    notify(
      `Đã khởi tạo ${shortOrders.length} đơn hàng lắp đặt ngắn ngày (2–7 công/đơn), khớp 100% quỹ năm và chống trùng ngày công theo CCCD.`,
      previous
    );
  };

  const handleToggleLock = () => {
    const nextLocked = !activePlan.isLocked;
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      isLocked: nextLocked,
      lockedAt: nextLocked ? new Date().toISOString() : undefined,
    });
    notify(nextLocked ? 'Đã chốt sổ kế hoạch năm tài chính.' : 'Đã mở khóa sổ để chỉnh sửa.');
  };

  const handleSaveWorker = (worker: Worker) => {
    const exists = activeWorkers.some((w) => w.id === worker.id);
    const nextWorkers = exists
      ? activeWorkers.map((w) => (w.id === worker.id ? worker : w))
      : [...activeWorkers, worker];
    updateActiveCompanyData(activeCompany, nextWorkers, activePlan);
    notify(exists ? `Đã cập nhật công nhân ${worker.fullName}.` : `Đã thêm công nhân ${worker.fullName}.`);
  };

  const handleAddWorkersBulk = (newWorkers: Worker[], mergeDuplicates = false) => {
    const previous = workspace;
    let nextWorkers: Worker[];
    if (mergeDuplicates) {
      nextWorkers = [...activeWorkers];
      let updatedCount = 0;
      let addedCount = 0;
      for (const incoming of newWorkers) {
        const matchIdx = nextWorkers.findIndex(
          (w) =>
            (incoming.cccd && w.cccd && w.cccd === incoming.cccd) ||
            (incoming.code && w.code.toLowerCase() === incoming.code.toLowerCase())
        );
        if (matchIdx >= 0) {
          nextWorkers[matchIdx] = {
            ...incoming,
            id: nextWorkers[matchIdx].id,
          };
          updatedCount++;
        } else {
          nextWorkers.push(incoming);
          addedCount++;
        }
      }
      updateActiveCompanyData(activeCompany, nextWorkers, activePlan);
      notify(`Nhập Excel thành công: thêm mới ${addedCount}, cập nhật ${updatedCount} công nhân.`, previous);
      return;
    }

    nextWorkers = [...activeWorkers, ...newWorkers];
    updateActiveCompanyData(activeCompany, nextWorkers, activePlan);
    notify(`Đã thêm ${newWorkers.length} công nhân vào danh sách tổ đội.`, previous);
  };

  const handleDeleteWorker = (workerId: string) => {
    const previous = workspace;
    const nextWorkers = activeWorkers.filter((w) => w.id !== workerId);
    updateActiveCompanyData(activeCompany, nextWorkers, activePlan);
    notify('Đã xóa công nhân khỏi danh sách.', previous);
  };

  const handleSaveProject = (project: ConstructionProject) => {
    const exists = activePlan.projects.some((p) => p.id === project.id);
    const nextProjects = exists
      ? activePlan.projects.map((p) => (p.id === project.id ? project : p))
      : [...activePlan.projects, project];
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
    notify(exists ? `Đã cập nhật công trình ${project.code}.` : `Đã thêm công trình ${project.code}.`);
  };

  const handleAddProjectsBulk = (
    newProjects: ConstructionProject[],
    workItemsByProjectCode: Record<string, Array<{ name: string; unit: string; unitPrice: number }>>,
    mergeByCode: boolean
  ) => {
    const previous = workspace;
    const prepareProjectWithWorkItems = (proj: ConstructionProject, existingBatches: ProjectBatch[]): ConstructionProject => {
      const seedItems = workItemsByProjectCode[proj.code];
      if (!seedItems || seedItems.length === 0) {
        return { ...proj, batches: existingBatches };
      }

      if (existingBatches.length > 0) {
        return {
          ...proj,
          batches: existingBatches.map((b, idx) => ({
            ...b,
            workItems: allocateWorkItemsToBudget(b.budgetAmount, seedItems, idx),
          })),
        };
      }

      const timeline = buildProjectBatchesTimeline(proj);
      const budgets = distributeExactInteger(
        proj.allocatedBudget,
        timeline.map(() => 1),
        10_000
      );
      const batches: ProjectBatch[] = timeline.map((seg, idx) => ({
        id: makeId('batch'),
        projectId: proj.id,
        batchNumber: seg.batchNumber,
        month: seg.month,
        startDate: seg.startDate,
        endDate: seg.endDate,
        acceptanceDate: seg.acceptanceDate,
        paymentDate: seg.paymentDate,
        description: seg.description,
        budgetAmount: budgets[idx],
        taxAmount: 0,
        netAmount: budgets[idx],
        workItems: allocateWorkItemsToBudget(budgets[idx], seedItems, idx),
        workerAllocations: [],
      }));
      return { ...proj, batches };
    };

    const nextProjects = [...activePlan.projects];
    let added = 0;
    let updated = 0;

    for (const incoming of newProjects) {
      const matchIdx = mergeByCode
        ? nextProjects.findIndex((p) => p.code.toUpperCase() === incoming.code.toUpperCase())
        : -1;
      if (matchIdx >= 0) {
        const existing = nextProjects[matchIdx];
        nextProjects[matchIdx] = prepareProjectWithWorkItems(
          { ...incoming, id: existing.id },
          existing.batches
        );
        updated++;
      } else {
        nextProjects.push(prepareProjectWithWorkItems(incoming, []));
        added++;
      }
    }

    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
    notify(
      `Nhập Excel công trình thành công: thêm ${added}, cập nhật ${updated} công trình. Nhấn "Rải chi phí tự động" để xếp chấm công.`,
      previous
    );
  };

  const handleDeleteProject = (projectId: string) => {
    const previous = workspace;
    const nextProjects = activePlan.projects.filter((p) => p.id !== projectId);
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
    notify('Đã xóa công trình.', previous);
  };

  const handleApplyTemplatesToProject = (
    projectId: string,
    templates: Array<{ name: string; unit: string; unitPrice: number }>
  ) => {
    const previous = workspace;
    const mode = resolveIndustryMode(activeCompany);
    const nextProjects = activePlan.projects.map((p) => {
      if (p.id !== projectId) return p;
      const nextBatches = p.batches.map((b, idx) => ({
        ...b,
        workItems: allocateWorkItemsToBudget(b.budgetAmount, templates, idx, mode),
      }));
      return { ...p, batches: nextBatches };
    });
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
    notify('Đã áp dụng danh mục hạng mục & cân bằng khớp 100% quỹ từng đợt.', previous);
  };

  const handleUpdateBatch = (projectId: string, updatedBatch: ProjectBatch) => {
    const nextProjects = activePlan.projects.map((p) => {
      if (p.id !== projectId) return p;
      const nextBatches = p.batches.map((b) => (b.id === updatedBatch.id ? updatedBatch : b));
      return { ...p, batches: nextBatches };
    });
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
  };

  const handleSwitchCompany = (companyId: string) => {
    commitWorkspace({
      ...workspace,
      activeCompanyId: companyId,
    });
    notify('Đã chuyển hồ sơ doanh nghiệp theo Mã số thuế.');
  };

  const handleUpdateCompany = (updated: Company) => {
    updateActiveCompanyData(updated, activeWorkers, {
      ...activePlan,
      fiscalYear: updated.fiscalYear,
    });
    notify(`Đã lưu thông tin doanh nghiệp MST ${updated.mst}.`);
  };

  const handleCreateCompany = (created: Company) => {
    const newPlan: FiscalPlanSnapshot = {
      id: makeId('plan'),
      companyId: created.id,
      fiscalYear: created.fiscalYear,
      targetAnnualBudget: 600_000_000,
      defaultTaxMethod: 'CAM_KET_08',
      paymentMethod: 'CHUYEN_KHOAN_TO_TRUONG',
      isLocked: false,
      projects: [],
      risks: [],
    };
    const nextStore: WorkspaceStore = {
      ...workspace,
      activeCompanyId: created.id,
      companies: [...workspace.companies, created],
      workersByCompany: {
        ...workspace.workersByCompany,
        [created.id]: [],
      },
      plansByCompany: {
        ...workspace.plansByCompany,
        [created.id]: newPlan,
      },
      updatedAt: new Date().toISOString(),
    };
    commitWorkspace(nextStore);
    setActiveTab('overview');
    notify(`Đã tạo không gian làm việc mới cho MST ${created.mst}.`);
  };

  const handleRestoreWorkspace = (restored: WorkspaceStore) => {
    const previous = workspace;
    const { cleanedStore } = sanitizeWorkspaceData(restored);
    commitWorkspace(cleanedStore);
    notify('Đã khôi phục và chuẩn hóa toàn bộ dữ liệu từ file sao lưu JSON.', previous);
  };

  const handleSanitizeWorkspace = (): CleanupReport => {
    const previous = workspace;
    const report = sanitizeWorkspaceData(workspace);
    commitWorkspace(report.cleanedStore);
    const totalFixed =
      report.removedOrphanRecords + report.deduplicatedDates + report.rebalancedBatches;
    notify(
      totalFixed === 0
        ? 'Sổ dữ liệu đang sạch 100%, không có bản ghi rác.'
        : `Đã dọn ${report.removedOrphanRecords} bản ghi thừa, ${report.deduplicatedDates} ngày trùng và cân đối ${report.rebalancedBatches} đợt.`,
      totalFixed > 0 ? previous : undefined
    );
    return report;
  };

  const handleDeleteCompany = (companyId: string) => {
    if (workspace.companies.length <= 1) return;
    const previous = workspace;
    const removed = workspace.companies.find((c) => c.id === companyId);
    const remainingCompanies = workspace.companies.filter((c) => c.id !== companyId);
    const nextWorkersByCompany = { ...workspace.workersByCompany };
    const nextPlansByCompany = { ...workspace.plansByCompany };
    delete nextWorkersByCompany[companyId];
    delete nextPlansByCompany[companyId];
    commitWorkspace({
      ...workspace,
      activeCompanyId:
        workspace.activeCompanyId === companyId
          ? remainingCompanies[0].id
          : workspace.activeCompanyId,
      companies: remainingCompanies,
      workersByCompany: nextWorkersByCompany,
      plansByCompany: nextPlansByCompany,
      updatedAt: new Date().toISOString(),
    });
    setActiveTab('overview');
    notify(`Đã xóa hồ sơ doanh nghiệp MST ${removed?.mst || ''}.`, previous);
  };

  const handleResetDemo = () => {
    const previous = workspace;
    const fresh = createInitialDemoWorkspace();
    commitWorkspace(fresh);
    setActiveTab('overview');
    notify('Đã khôi phục bộ dữ liệu mẫu năm 2026 cân bằng chuẩn 100%.', previous);
  };

  const activeIndustryLabels = getIndustryLabels(
    resolveIndustryMode(activeCompany),
    resolveAllocationStyle(activeCompany)
  );

  const getNavLabel = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.id === 'ai-access') return isSuperAdmin ? 'Phân quyền AI' : 'Quyền dùng AI';
    if (item.id === 'workers' && activeIndustryLabels.isInstallation) {
      return 'Kỹ thuật viên & Tổ lắp đặt';
    }
    if (item.id === 'projects' && activeIndustryLabels.isInstallation) {
      return activeIndustryLabels.isShortOrders
        ? 'Đơn hàng lắp đặt & Hạng mục'
        : 'Công trình lắp đặt & Hạng mục';
    }
    return item.label;
  };

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeTab);
  const currentNavLabel = currentNavItem ? getNavLabel(currentNavItem) : '';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar Rail (260px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-950 text-slate-200 border-r border-slate-800">
        {/* Brand */}
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800 shrink-0">
          <img
            src="./icon.svg"
            alt=""
            className="w-7 h-7 rounded-md shrink-0"
            aria-hidden="true"
          />
          <span className="text-base font-bold tracking-tight text-white whitespace-nowrap">
            XAYLAP-KHOAN PRO
          </span>
        </div>

        {/* Multi-company Switcher by MST */}
        <div className="p-4 border-b border-slate-800">
          <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
            Doanh nghiệp (MST) · Năm {activeCompany.fiscalYear}
          </label>
          <select
            value={activeCompany.id}
            onChange={(e) => handleSwitchCompany(e.target.value)}
            className="w-full px-2.5 py-2 text-xs font-medium bg-slate-900 text-white border border-slate-700 rounded-md focus:outline-none focus:border-blue-500"
          >
            {workspace.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.mst} — {c.name.slice(0, 26)}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const label = getNavLabel(item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                title={`${label} (Phím tắt: Alt+${idx + 1})`}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {item.id === 'risks' && errorCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-red-400 shrink-0">
                    {errorCount}
                  </span>
                )}
                {item.id === 'ai-access' && pendingAiRequestsCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-amber-400 shrink-0">
                    {pendingAiRequestsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Cloud Auth + PWA Install + Settings & Backup Trigger */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <CloudAuthControl
            user={authUser}
            authReady={authReady}
            syncState={syncState}
            lastSyncedAt={lastSyncedAt}
            errorDetail={syncErrorDetail}
            onSignIn={handleGoogleSignIn}
            onSignOut={handleGoogleSignOut}
            onSyncNow={handleManualCloudSync}
          />
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Cài đặt MST & Sao lưu JSON</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-full bg-slate-950 text-slate-200 flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <img src="./icon.svg" alt="" className="w-6 h-6 rounded-md shrink-0" aria-hidden="true" />
                <span className="text-base font-bold text-white">XAYLAP-KHOAN PRO</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-slate-400 hover:text-white"
                aria-label="Đóng menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-800">
              <select
                value={activeCompany.id}
                onChange={(e) => handleSwitchCompany(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-900 text-white border border-slate-700 rounded-md"
              >
                {workspace.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.mst} — {c.name.slice(0, 26)}
                  </option>
                ))}
              </select>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const label = getNavLabel(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium ${
                      active ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    {item.id === 'risks' && errorCount > 0 && (
                      <span className="text-xs font-mono font-semibold text-red-400 shrink-0">
                        {errorCount}
                      </span>
                    )}
                    {item.id === 'ai-access' && pendingAiRequestsCount > 0 && (
                      <span className="text-xs font-mono font-semibold text-amber-400 shrink-0">
                        {pendingAiRequestsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800 space-y-2">
              <CloudAuthControl
                user={authUser}
                authReady={authReady}
                syncState={syncState}
                lastSyncedAt={lastSyncedAt}
                errorDetail={syncErrorDetail}
                onSignIn={handleGoogleSignIn}
                onSignOut={handleGoogleSignOut}
                onSyncNow={handleManualCloudSync}
              />
              <PWAInstallButton variant="sidebar" />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowSettings(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium text-slate-300 hover:bg-slate-900"
              >
                <Settings className="w-4 h-4" />
                <span>Cài đặt MST & Sao lưu JSON</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb Left + Actions Right */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Mở menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="hidden sm:inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 truncate max-w-[260px]"
                title={activeCompany.name}
              >
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate font-mono text-xs">{activeCompany.mst}</span>
              </button>
              <ChevronRight className="w-4 h-4 text-slate-300 hidden sm:block shrink-0" />
              <h1 className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {currentNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              disabled={activePlan.isLocked}
              onClick={() => handleRunDistribute({ bhxhSafeMode: true, respectAnnualPitCap: true })}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Rải chi phí tự động
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileArchive className="w-3.5 h-3.5" />
              Xuất Hồ sơ ZIP
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              company={activeCompany}
              workers={activeWorkers}
              plan={activePlan}
              onUpdateCompanyConfig={handleUpdateCompanyConfig}
              onUpdatePlanConfig={handleUpdatePlanConfig}
              onGenerateShortOrders={handleGenerateShortOrders}
              onRunDistribute={handleRunDistribute}
              onToggleLock={handleToggleLock}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}

          {activeTab !== 'overview' && (
            <Suspense fallback={<ViewLoadingFallback />}>
              {activeTab === 'workers' && (
                <WorkersView
                  company={activeCompany}
                  workers={activeWorkers}
                  plan={activePlan}
                  isLocked={activePlan.isLocked}
                  canUseAi={canUseAi}
                  onOpenAiAccess={() => setActiveTab('ai-access')}
                  onSaveWorker={handleSaveWorker}
                  onAddWorkersBulk={handleAddWorkersBulk}
                  onDeleteWorker={handleDeleteWorker}
                />
              )}

              {activeTab === 'projects' && (
                <ProjectsView
                  company={activeCompany}
                  projects={activePlan.projects}
                  workers={activeWorkers}
                  isLocked={activePlan.isLocked}
                  canUseAi={canUseAi}
                  onOpenAiAccess={() => setActiveTab('ai-access')}
                  onSaveProject={handleSaveProject}
                  onAddProjectsBulk={handleAddProjectsBulk}
                  onDeleteProject={handleDeleteProject}
                  onApplyTemplatesToProject={handleApplyTemplatesToProject}
                  onGenerateShortOrders={handleGenerateShortOrders}
                />
              )}

              {activeTab === 'distribution' && (
                <DistributionView
                  company={activeCompany}
                  workers={activeWorkers}
                  plan={activePlan}
                  isLocked={activePlan.isLocked}
                  onUpdateBatch={handleUpdateBatch}
                  onRunAutoDistribute={() =>
                    handleRunDistribute({ bhxhSafeMode: true, respectAnnualPitCap: true })
                  }
                />
              )}

              {activeTab === 'risks' && (
                <RiskAuditView
                  company={activeCompany}
                  workers={activeWorkers}
                  plan={activePlan}
                  isLocked={activePlan.isLocked}
                  onAutoFixAll={() =>
                    handleRunDistribute({ bhxhSafeMode: true, respectAnnualPitCap: true })
                  }
                  onNavigate={(t) => setActiveTab(t)}
                />
              )}

              {activeTab === 'export' && (
                <ExportCenterView
                  company={activeCompany}
                  workers={activeWorkers}
                  plan={activePlan}
                  onChangeAccountingStandard={(standard: AccountingStandard) =>
                    updateActiveCompanyData(
                      { ...activeCompany, accountingStandard: standard },
                      activeWorkers,
                      activePlan
                    )
                  }
                  onChangeExpenseAccount={(expenseAccount: ExpenseAccount) =>
                    updateActiveCompanyData(
                      { ...activeCompany, expenseAccount },
                      activeWorkers,
                      activePlan
                    )
                  }
                  onOpenGuide={() => setActiveTab('guide')}
                />
              )}

              {activeTab === 'ai-access' && (
                <AiAccessView
                  user={authUser}
                  authReady={authReady}
                  isSuperAdmin={isSuperAdmin}
                  myRequest={myAiRequest}
                  allRequests={allAiRequests}
                  loading={aiAccessLoading}
                  onSignIn={handleGoogleSignIn}
                  onRefresh={refreshAiAccess}
                  onSubmitRequest={handleSubmitAiAccessRequest}
                  onReviewRequest={handleReviewAiAccessRequest}
                  onDeleteRequest={handleDeleteAiAccessRequest}
                />
              )}

              {activeTab === 'guide' && (
                <GuideView
                  company={activeCompany}
                  onNavigate={(t) => setActiveTab(t)}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng nhanh di động"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-14"
      >
        {MOBILE_BOTTOM_TABS.map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Company Settings & Backup Modal */}
      {showSettings && (
        <Suspense fallback={null}>
          <CompanySettingsModal
            workspace={workspace}
            activeCompany={activeCompany}
            onClose={() => setShowSettings(false)}
            onUpdateCompany={handleUpdateCompany}
            onCreateCompany={handleCreateCompany}
            onDeleteCompany={handleDeleteCompany}
            onSanitizeWorkspace={handleSanitizeWorkspace}
            onRestoreWorkspace={handleRestoreWorkspace}
            onResetDemo={handleResetDemo}
          />
        </Suspense>
      )}

      {/* Offline Status Banner */}
      <OfflineIndicator />

      {/* Non-blocking Toast with optional 1-click Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-5 right-4 lg:right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-lg border border-slate-700 max-w-md flex items-center gap-3"
        >
          <span className="leading-snug">{toast.text}</span>
          {toast.canUndo && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold shrink-0 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Hoàn tác
            </button>
          )}
        </div>
      )}
    </div>
  );
}
