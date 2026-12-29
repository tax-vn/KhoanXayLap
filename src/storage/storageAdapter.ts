import { WorkspaceStore } from '../types/schema';
import { createInitialDemoWorkspace } from '../data/demoData';
import { analyzeRisks, recalculateBatchFromAllocations } from '../engine/deterministicEngine';

const STORAGE_KEY = 'xaylap_khoan_pro_workspace_v1';

/**
 * Abstract StorageAdapter interface so the persistence layer can later be
 * swapped or synced with Firebase Cloud Firestore without touching UI or Engine code.
 */
export interface StorageAdapter {
  readonly driverName: string;
  loadWorkspace(): Promise<WorkspaceStore>;
  saveWorkspace(store: WorkspaceStore): Promise<void>;
  clearWorkspace(): Promise<void>;
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly driverName = 'localStorage';

  async loadWorkspace(): Promise<WorkspaceStore> {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const initial = createInitialDemoWorkspace();
        await this.saveWorkspace(initial);
        return initial;
      }
      const parsed = JSON.parse(raw) as WorkspaceStore;
      if (
        !parsed ||
        !Array.isArray(parsed.companies) ||
        parsed.companies.length === 0 ||
        !parsed.activeCompanyId
      ) {
        const initial = createInitialDemoWorkspace();
        await this.saveWorkspace(initial);
        return initial;
      }
      return parsed;
    } catch {
      const initial = createInitialDemoWorkspace();
      await this.saveWorkspace(initial);
      return initial;
    }
  }

  async saveWorkspace(store: WorkspaceStore): Promise<void> {
    const payload: WorkspaceStore = {
      ...store,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }

  async clearWorkspace(): Promise<void> {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

export const defaultStorageAdapter: StorageAdapter = new LocalStorageAdapter();

export function getWorkspaceStorageBytes(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return 0;
    return new Blob([raw]).size;
  } catch {
    return 0;
  }
}

export interface CleanupReport {
  cleanedStore: WorkspaceStore;
  removedOrphanRecords: number;
  deduplicatedDates: number;
  rebalancedBatches: number;
}

/**
 * Clean orphaned company keys, orphaned worker allocations, duplicate dates,
 * extra whitespace, and re-run deterministic totals & audit checks across all companies.
 */
export function sanitizeWorkspaceData(store: WorkspaceStore): CleanupReport {
  const validCompanyIds = new Set(store.companies.map((c) => c.id));
  let removedOrphanRecords = 0;
  let deduplicatedDates = 0;
  let rebalancedBatches = 0;

  // Count orphan top-level dictionary entries
  for (const key of Object.keys(store.workersByCompany)) {
    if (!validCompanyIds.has(key)) removedOrphanRecords++;
  }
  for (const key of Object.keys(store.plansByCompany)) {
    if (!validCompanyIds.has(key)) removedOrphanRecords++;
  }

  const nextWorkersByCompany: WorkspaceStore['workersByCompany'] = {};
  const nextPlansByCompany: WorkspaceStore['plansByCompany'] = {};

  for (const comp of store.companies) {
    const rawWorkers = store.workersByCompany[comp.id] || [];
    const seenWorkerIds = new Set<string>();
    const cleanWorkers = rawWorkers
      .filter((w) => {
        if (!w || !w.id || seenWorkerIds.has(w.id)) {
          removedOrphanRecords++;
          return false;
        }
        seenWorkerIds.add(w.id);
        return true;
      })
      .map((w) => ({
        ...w,
        companyId: comp.id,
        code: w.code.trim().toUpperCase(),
        fullName: w.fullName.trim(),
        cccd: w.cccd.replace(/\D/g, ''),
        mstCaNhan: w.mstCaNhan.replace(/\D/g, ''),
        address: w.address.trim(),
      }));

    const validWorkerIds = new Set(cleanWorkers.map((w) => w.id));
    nextWorkersByCompany[comp.id] = cleanWorkers;

    const rawPlan = store.plansByCompany[comp.id];
    if (rawPlan) {
      const cleanProjects = rawPlan.projects.map((proj) => {
        const cleanTeamLeader = validWorkerIds.has(proj.teamLeaderId)
          ? proj.teamLeaderId
          : cleanWorkers.find((w) => w.role === 'TO_TRUONG')?.id || cleanWorkers[0]?.id || '';

        const cleanBatches = proj.batches.map((batch) => {
          const filteredAllocs = batch.workerAllocations
            .filter((alloc) => {
              if (!validWorkerIds.has(alloc.workerId)) {
                removedOrphanRecords++;
                return false;
              }
              return true;
            })
            .map((alloc) => {
              const uniqueDates = Array.from(new Set(alloc.workDates)).sort();
              if (uniqueDates.length !== alloc.workDates.length) {
                deduplicatedDates += alloc.workDates.length - uniqueDates.length;
              }
              return {
                ...alloc,
                workDates: uniqueDates,
                workDays: uniqueDates.length > 0 ? uniqueDates.length : alloc.workDays,
              };
            });

          const recalculated = recalculateBatchFromAllocations({
            ...batch,
            workerAllocations: filteredAllocs,
          });
          if (
            recalculated.budgetAmount !== batch.budgetAmount ||
            recalculated.taxAmount !== batch.taxAmount ||
            recalculated.netAmount !== batch.netAmount
          ) {
            rebalancedBatches++;
          }
          return recalculated;
        });

        return {
          ...proj,
          code: proj.code.trim().toUpperCase(),
          name: proj.name.trim(),
          teamLeaderId: cleanTeamLeader,
          batches: cleanBatches,
        };
      });

      const cleanPlan = {
        ...rawPlan,
        projects: cleanProjects,
        risks: [] as typeof rawPlan.risks,
      };
      cleanPlan.risks = analyzeRisks(comp, cleanWorkers, cleanPlan);
      nextPlansByCompany[comp.id] = cleanPlan;
    }
  }

  const activeCompanyId = validCompanyIds.has(store.activeCompanyId)
    ? store.activeCompanyId
    : store.companies[0]?.id || '';

  return {
    cleanedStore: {
      ...store,
      activeCompanyId,
      workersByCompany: nextWorkersByCompany,
      plansByCompany: nextPlansByCompany,
      updatedAt: new Date().toISOString(),
    },
    removedOrphanRecords,
    deduplicatedDates,
    rebalancedBatches,
  };
}

export function serializeWorkspaceBackup(store: WorkspaceStore): string {
  return JSON.stringify(
    {
      app: 'XAYLAP-KHOAN PRO',
      exportedAt: new Date().toISOString(),
      data: store,
    },
    null,
    2
  );
}

export function parseWorkspaceBackup(rawJson: string): WorkspaceStore {
  const parsed = JSON.parse(rawJson);
  const candidate = parsed?.data ?? parsed;
  if (
    !candidate ||
    !Array.isArray(candidate.companies) ||
    candidate.companies.length === 0 ||
    typeof candidate.workersByCompany !== 'object' ||
    typeof candidate.plansByCompany !== 'object'
  ) {
    throw new Error('File sao lưu không đúng cấu trúc dữ liệu của XAYLAP-KHOAN PRO.');
  }
  return candidate as WorkspaceStore;
}
