import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarRange,
  ChevronRight,
  FileArchive,
  HardHat,
  LayoutDashboard,
  Menu,
  Play,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  AccountingStandard,
  Company,
  ConstructionProject,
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
  makeId,
  runDeterministicDistribution,
} from './engine/deterministicEngine';
import { createInitialDemoWorkspace } from './data/demoData';
import {
  CleanupReport,
  defaultStorageAdapter,
  sanitizeWorkspaceData,
} from './storage/storageAdapter';
import { OverviewView } from './components/OverviewView';
import { WorkersView } from './components/WorkersView';
import { ProjectsView } from './components/ProjectsView';
import { DistributionView } from './components/DistributionView';
import { RiskAuditView } from './components/RiskAuditView';
import { ExportCenterView } from './components/ExportCenterView';
import { GuideView } from './components/GuideView';
import { CompanySettingsModal } from './components/CompanySettingsModal';

type NavTab = 'overview' | 'workers' | 'projects' | 'distribution' | 'risks' | 'export' | 'guide';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Tổng quan & Kế hoạch', icon: LayoutDashboard },
  { id: 'workers', label: 'Công nhân & Tổ đội', icon: Users },
  { id: 'projects', label: 'Công trình & Hạng mục', icon: HardHat },
  { id: 'distribution', label: 'Rải chi phí & Chấm công', icon: CalendarRange },
  { id: 'risks', label: 'Kiểm tra Rủi ro', icon: ShieldAlert },
  { id: 'export', label: 'Xuất Hồ sơ ZIP', icon: FileArchive },
  { id: 'guide', label: 'Hướng dẫn & Định khoản', icon: BookOpen },
];

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceStore | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [showSettings, setShowSettings] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  useEffect(() => {
    defaultStorageAdapter.loadWorkspace().then((loaded) => {
      setWorkspace(loaded);
    });
  }, []);

  const commitWorkspace = (next: WorkspaceStore) => {
    setWorkspace(next);
    void defaultStorageAdapter.saveWorkspace(next);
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

    const distributed = runDeterministicDistribution(
      activeCompany,
      activeWorkers,
      activePlan,
      options
    );
    updateActiveCompanyData(activeCompany, activeWorkers, distributed);
    notify('Đã rải chi phí & chấm công chống trùng lặp 100% khớp từng đồng.');
  };

  const handleUpdatePlanConfig = (patch: Partial<FiscalPlanSnapshot>) => {
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      ...patch,
    });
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
      notify(`Nhập Excel thành công: thêm mới ${addedCount}, cập nhật ${updatedCount} công nhân.`);
      return;
    }

    nextWorkers = [...activeWorkers, ...newWorkers];
    updateActiveCompanyData(activeCompany, nextWorkers, activePlan);
    notify(`Đã thêm ${newWorkers.length} công nhân vào danh sách tổ đội.`);
  };

  const handleDeleteWorker = (workerId: string) => {
    const nextWorkers = activeWorkers.filter((w) => w.id !== workerId);
    updateActiveCompanyData(activeCompany, nextWorkers, activePlan);
    notify('Đã xóa công nhân khỏi danh sách.');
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

      // Create initial batch skeletons carrying the imported work items so they are visible & preserved on distribution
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
      `Nhập Excel công trình thành công: thêm ${added}, cập nhật ${updated} công trình. Nhấn "Rải chi phí tự động" để xếp chấm công.`
    );
  };

  const handleDeleteProject = (projectId: string) => {
    const nextProjects = activePlan.projects.filter((p) => p.id !== projectId);
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
    notify('Đã xóa công trình.');
  };

  const handleApplyTemplatesToProject = (
    projectId: string,
    templates: Array<{ name: string; unit: string; unitPrice: number }>
  ) => {
    const nextProjects = activePlan.projects.map((p) => {
      if (p.id !== projectId) return p;
      const nextBatches = p.batches.map((b, idx) => ({
        ...b,
        workItems: allocateWorkItemsToBudget(b.budgetAmount, templates, idx),
      }));
      return { ...p, batches: nextBatches };
    });
    updateActiveCompanyData(activeCompany, activeWorkers, {
      ...activePlan,
      projects: nextProjects,
    });
    notify('Đã áp dụng danh mục hạng mục & cân bằng khớp 100% quỹ từng đợt.');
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
    const { cleanedStore } = sanitizeWorkspaceData(restored);
    commitWorkspace(cleanedStore);
    notify('Đã khôi phục và chuẩn hóa toàn bộ dữ liệu từ file sao lưu JSON.');
  };

  const handleSanitizeWorkspace = (): CleanupReport => {
    const report = sanitizeWorkspaceData(workspace);
    commitWorkspace(report.cleanedStore);
    const totalFixed =
      report.removedOrphanRecords + report.deduplicatedDates + report.rebalancedBatches;
    notify(
      totalFixed === 0
        ? 'Sổ dữ liệu đang sạch 100%, không có bản ghi rác.'
        : `Đã dọn ${report.removedOrphanRecords} bản ghi thừa, ${report.deduplicatedDates} ngày trùng và cân đối ${report.rebalancedBatches} đợt.`
    );
    return report;
  };

  const handleDeleteCompany = (companyId: string) => {
    if (workspace.companies.length <= 1) return;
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
    notify(`Đã xóa hồ sơ doanh nghiệp MST ${removed?.mst || ''}.`);
  };

  const handleResetDemo = () => {
    const fresh = createInitialDemoWorkspace();
    commitWorkspace(fresh);
    setActiveTab('overview');
    notify('Đã khôi phục bộ dữ liệu mẫu năm 2026 cân bằng chuẩn 100%.');
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || '';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar Rail (260px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-950 text-slate-200 border-r border-slate-800">
        {/* Brand */}
        <div className="h-16 px-5 flex items-center border-b border-slate-800 shrink-0">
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
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'risks' && errorCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-red-400 shrink-0">
                    {errorCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Settings & Backup Trigger */}
        <div className="p-3 border-t border-slate-800">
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
              <span className="text-base font-bold text-white">XAYLAP-KHOAN PRO</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-slate-400 hover:text-white">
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
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium ${
                      active ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800">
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
        {/* Top Bar Contract: Breadcrumb Left + 1-2 Actions Right */}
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

          <div className="flex items-center gap-2.5 shrink-0">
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileArchive className="w-3.5 h-3.5" />
              Xuất Hồ sơ ZIP
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              company={activeCompany}
              workers={activeWorkers}
              plan={activePlan}
              onUpdatePlanConfig={handleUpdatePlanConfig}
              onRunDistribute={handleRunDistribute}
              onToggleLock={handleToggleLock}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}

          {activeTab === 'workers' && (
            <WorkersView
              company={activeCompany}
              workers={activeWorkers}
              plan={activePlan}
              isLocked={activePlan.isLocked}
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
              onSaveProject={handleSaveProject}
              onAddProjectsBulk={handleAddProjectsBulk}
              onDeleteProject={handleDeleteProject}
              onApplyTemplatesToProject={handleApplyTemplatesToProject}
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
              onOpenGuide={() => setActiveTab('guide')}
            />
          )}

          {activeTab === 'guide' && (
            <GuideView
              company={activeCompany}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}
        </main>
      </div>

      {/* Company Settings & Backup Modal */}
      {showSettings && (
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
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-md shadow-lg border border-slate-700 max-w-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
