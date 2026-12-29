import { WorkspaceStore } from '../types/schema';
import { createInitialDemoWorkspace } from '../data/demoData';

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
