import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccountingStandard,
  AllocationStyle,
  Company,
  ConstructionProject,
  ExpenseAccount,
  FiscalPlanSnapshot,
  IndustryMode,
  PaymentMethod,
  ProjectBatch,
  TaxMethod,
  Worker,
  WorkerRole,
  WorkspaceStore,
} from '../types/schema';
import { analyzeRisks } from '../engine/deterministicEngine';

// Verbatim constraints synchronized with firebase-blueprint.json & firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length > 0 && ID_PATTERN.test(cleaned) ? cleaned : fallback;
}

function sanitizeOptionalId(raw: string | undefined): string {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

function clampString(val: unknown, maxLen: number, minFallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : '';
  const sliced = s.slice(0, maxLen);
  return sliced.length > 0 ? sliced : minFallback;
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, num));
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(val, min, max, fallback));
}

function sanitizeAccountingStandard(val: unknown): AccountingStandard {
  return val === 'TT99' ? 'TT99' : 'TT133';
}

function sanitizeIndustryMode(val: unknown): IndustryMode {
  return val === 'LAP_DAT' ? 'LAP_DAT' : 'XAY_DUNG';
}

function sanitizeAllocationStyle(val: unknown): AllocationStyle {
  return val === 'DON_HANG_NGAN_NGAY' ? 'DON_HANG_NGAN_NGAY' : 'CONG_TRINH_DAI_NGAY';
}

function sanitizeExpenseAccount(val: unknown): ExpenseAccount {
  return val === '641' ? '641' : '154';
}

function sanitizeTaxMethod(val: unknown): TaxMethod {
  return val === 'KHAU_TRU_10' ? 'KHAU_TRU_10' : 'CAM_KET_08';
}

function sanitizePaymentMethod(val: unknown): PaymentMethod {
  if (val === 'CHUYEN_KHOAN_CA_NHAN' || val === 'TIEN_MAT') return val;
  return 'CHUYEN_KHOAN_TO_TRUONG';
}

function sanitizeWorkerRole(val: unknown): WorkerRole {
  if (val === 'TO_TRUONG' || val === 'THO_PHU') return val;
  return 'THO_CHINH';
}

function sanitizeBatches(batches: ProjectBatch[] | undefined): ProjectBatch[] {
  if (!Array.isArray(batches)) return [];
  return batches.slice(0, 24).map((b, idx) => ({
    id: sanitizeId(b.id, `batch_${idx + 1}`),
    projectId: sanitizeId(b.projectId, 'proj'),
    batchNumber: clampInt(b.batchNumber, 1, 99, idx + 1),
    month: clampInt(b.month, 1, 12, 1),
    startDate: clampString(b.startDate, 20),
    endDate: clampString(b.endDate, 20),
    acceptanceDate: clampString(b.acceptanceDate, 20),
    paymentDate: clampString(b.paymentDate, 20),
    description: clampString(b.description, 240),
    budgetAmount: clampNumber(b.budgetAmount, 0, 1_000_000_000_000, 0),
    taxAmount: clampNumber(b.taxAmount, 0, 1_000_000_000_000, 0),
    netAmount: clampNumber(b.netAmount, 0, 1_000_000_000_000, 0),
    workItems: Array.isArray(b.workItems)
      ? b.workItems.slice(0, 100).map((item, wIdx) => ({
          id: sanitizeId(item.id, `wi_${wIdx + 1}`),
          name: clampString(item.name, 240, 'Hạng mục nhân công'),
          unit: clampString(item.unit, 32, 'm2'),
          quantity: clampNumber(item.quantity, 0, 10_000_000, 0),
          unitPrice: clampNumber(item.unitPrice, 0, 10_000_000_000, 0),
          amount: clampNumber(item.amount, 0, 1_000_000_000_000, 0),
        }))
      : [],
    workerAllocations: Array.isArray(b.workerAllocations)
      ? b.workerAllocations.slice(0, 200).map((a) => ({
          workerId: sanitizeId(a.workerId, 'worker'),
          workDays: clampNumber(a.workDays, 0, 31, 0),
          workDates: Array.isArray(a.workDates)
            ? a.workDates.slice(0, 31).map((d) => clampString(d, 20))
            : [],
          grossAmount: clampNumber(a.grossAmount, 0, 1_000_000_000_000, 0),
          taxMethod: sanitizeTaxMethod(a.taxMethod),
          taxAmount: clampNumber(a.taxAmount, 0, 1_000_000_000_000, 0),
          netAmount: clampNumber(a.netAmount, 0, 1_000_000_000_000, 0),
        }))
      : [],
  }));
}

function buildCompanyPayload(
  uid: string,
  company: Company,
  plan: FiscalPlanSnapshot | undefined
) {
  const safeCompanyId = sanitizeId(company.id, 'comp_default');
  return {
    id: safeCompanyId,
    ownerId: uid,
    mst: clampString(company.mst, 20, '0000000000'),
    name: clampString(company.name, 240, 'Doanh nghiệp xây dựng'),
    address: clampString(company.address, 360),
    representative: clampString(company.representative, 120),
    repTitle: clampString(company.repTitle, 80, 'Giám đốc'),
    bankAccount: clampString(company.bankAccount, 40),
    bankName: clampString(company.bankName, 160),
    fiscalYear: clampInt(company.fiscalYear, 2020, 2099, 2026),
    pitDeductionAnnual: clampNumber(company.pitDeductionAnnual, 0, 10_000_000_000, 186_000_000),
    accountingStandard: sanitizeAccountingStandard(company.accountingStandard),
    industryMode: sanitizeIndustryMode(company.industryMode),
    allocationStyle: sanitizeAllocationStyle(company.allocationStyle),
    expenseAccount: sanitizeExpenseAccount(company.expenseAccount),
    planId: sanitizeId(plan?.id || `plan_${safeCompanyId}`, `plan_${safeCompanyId}`),
    targetAnnualBudget: clampNumber(plan?.targetAnnualBudget, 0, 1_000_000_000_000, 500_000_000),
    defaultTaxMethod: sanitizeTaxMethod(plan?.defaultTaxMethod),
    paymentMethod: sanitizePaymentMethod(plan?.paymentMethod),
    isLocked: Boolean(plan?.isLocked),
    lockedAt: clampString(plan?.lockedAt, 64),
  };
}

function buildWorkerPayload(uid: string, companyId: string, worker: Worker) {
  const safeWorkerId = sanitizeId(worker.id, 'worker_1');
  return {
    id: safeWorkerId,
    ownerId: uid,
    companyId,
    code: clampString(worker.code, 32, 'NV01'),
    fullName: clampString(worker.fullName, 120, 'Công nhân'),
    role: sanitizeWorkerRole(worker.role),
    cccd: clampString(worker.cccd, 20),
    cccdIssueDate: clampString(worker.cccdIssueDate, 20),
    cccdIssuePlace: clampString(worker.cccdIssuePlace, 200),
    mstCaNhan: clampString(worker.mstCaNhan, 20),
    address: clampString(worker.address, 320),
    bankAccount: clampString(worker.bankAccount, 40),
    bankName: clampString(worker.bankName, 160),
    baseDailyRate: clampNumber(worker.baseDailyRate, 0, 50_000_000, 450_000),
    weightFactor: clampNumber(worker.weightFactor, 0.1, 10, 1),
    isActive: Boolean(worker.isActive),
  };
}

function buildProjectPayload(uid: string, companyId: string, project: ConstructionProject) {
  const safeProjectId = sanitizeId(project.id, 'proj_1');
  return {
    id: safeProjectId,
    ownerId: uid,
    companyId,
    code: clampString(project.code, 32, 'CT01'),
    name: clampString(project.name, 240, 'Công trình xây dựng'),
    location: clampString(project.location, 320),
    contractNumber: clampString(project.contractNumber, 80),
    contractDate: clampString(project.contractDate, 20),
    startDate: clampString(project.startDate, 20),
    endDate: clampString(project.endDate, 20),
    outputInvoiceDate: clampString(project.outputInvoiceDate, 20),
    allocatedBudget: clampNumber(project.allocatedBudget, 0, 1_000_000_000_000, 0),
    siteManager: clampString(project.siteManager, 120),
    teamLeaderId: sanitizeOptionalId(project.teamLeaderId),
    batches: sanitizeBatches(project.batches),
  };
}

export interface SyncedIndex {
  hasRootDoc: boolean;
  metaHash: string;
  companyHashes: Record<string, string>;
  companyLockedState: Record<string, boolean>;
  workerHashes: Record<string, Record<string, string>>;
  projectHashes: Record<string, Record<string, string>>;
}

function hashPayload(obj: unknown): string {
  return JSON.stringify(obj);
}

export async function loadCloudWorkspace(
  uid: string
): Promise<{ store: WorkspaceStore; index: SyncedIndex } | null> {
  const safeUid = sanitizeId(uid, '');
  if (!safeUid) return null;

  const rootPath = `users/${safeUid}`;
  let rootSnap;
  try {
    rootSnap = await getDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rootPath);
  }

  if (!rootSnap.exists()) {
    return null;
  }

  const rootData = rootSnap.data();
  const companiesPath = `users/${safeUid}/companies`;
  let companiesSnap;
  try {
    const companiesQuery = query(
      collection(db, 'users', safeUid, 'companies'),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    companiesSnap = await getDocs(companiesQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, companiesPath);
  }

  if (companiesSnap.empty) {
    return null;
  }

  const companies: Company[] = [];
  const workersByCompany: Record<string, Worker[]> = {};
  const plansByCompany: Record<string, FiscalPlanSnapshot> = {};

  const index: SyncedIndex = {
    hasRootDoc: true,
    metaHash: hashPayload({
      ownerId: safeUid,
      displayName: clampString(rootData.displayName, 120),
      activeCompanyId: sanitizeOptionalId(rootData.activeCompanyId),
      version: clampInt(rootData.version, 1, 100, 1),
    }),
    companyHashes: {},
    companyLockedState: {},
    workerHashes: {},
    projectHashes: {},
  };

  for (const compDoc of companiesSnap.docs) {
    const c = compDoc.data();
    const companyId = compDoc.id;

    const company: Company = {
      id: companyId,
      mst: String(c.mst || ''),
      name: String(c.name || ''),
      address: String(c.address || ''),
      representative: String(c.representative || ''),
      repTitle: String(c.repTitle || 'Giám đốc'),
      bankAccount: String(c.bankAccount || ''),
      bankName: String(c.bankName || ''),
      fiscalYear: Number(c.fiscalYear || 2026),
      pitDeductionAnnual: Number(c.pitDeductionAnnual ?? 186_000_000),
      accountingStandard: sanitizeAccountingStandard(c.accountingStandard),
      industryMode: sanitizeIndustryMode(c.industryMode),
      allocationStyle: sanitizeAllocationStyle(c.allocationStyle),
      expenseAccount: sanitizeExpenseAccount(c.expenseAccount),
    };
    companies.push(company);

    // Load workers for this company
    const workersPath = `users/${safeUid}/companies/${companyId}/workers`;
    let workersSnap;
    try {
      const workersQuery = query(
        collection(db, 'users', safeUid, 'companies', companyId, 'workers'),
        where('ownerId', '==', safeUid),
        limit(200)
      );
      workersSnap = await getDocs(workersQuery);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, workersPath);
    }

    const workers: Worker[] = workersSnap.docs.map((wDoc) => {
      const w = wDoc.data();
      return {
        id: wDoc.id,
        companyId,
        code: String(w.code || ''),
        fullName: String(w.fullName || ''),
        role: sanitizeWorkerRole(w.role),
        cccd: String(w.cccd || ''),
        cccdIssueDate: String(w.cccdIssueDate || ''),
        cccdIssuePlace: String(w.cccdIssuePlace || ''),
        mstCaNhan: String(w.mstCaNhan || ''),
        address: String(w.address || ''),
        bankAccount: String(w.bankAccount || ''),
        bankName: String(w.bankName || ''),
        baseDailyRate: Number(w.baseDailyRate || 0),
        weightFactor: Number(w.weightFactor || 1),
        isActive: Boolean(w.isActive),
      };
    });
    workers.sort((a, b) => a.code.localeCompare(b.code, 'vi'));
    workersByCompany[companyId] = workers;

    // Load projects for this company
    const projectsPath = `users/${safeUid}/companies/${companyId}/projects`;
    let projectsSnap;
    try {
      const projectsQuery = query(
        collection(db, 'users', safeUid, 'companies', companyId, 'projects'),
        where('ownerId', '==', safeUid),
        limit(100)
      );
      projectsSnap = await getDocs(projectsQuery);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, projectsPath);
    }

    const projects: ConstructionProject[] = projectsSnap.docs.map((pDoc) => {
      const p = pDoc.data();
      return {
        id: pDoc.id,
        companyId,
        code: String(p.code || ''),
        name: String(p.name || ''),
        location: String(p.location || ''),
        contractNumber: String(p.contractNumber || ''),
        contractDate: String(p.contractDate || ''),
        startDate: String(p.startDate || ''),
        endDate: String(p.endDate || ''),
        outputInvoiceDate: String(p.outputInvoiceDate || ''),
        allocatedBudget: Number(p.allocatedBudget || 0),
        siteManager: String(p.siteManager || ''),
        teamLeaderId: String(p.teamLeaderId || ''),
        batches: Array.isArray(p.batches) ? (p.batches as ProjectBatch[]) : [],
      };
    });
    projects.sort((a, b) => a.code.localeCompare(b.code, 'vi'));

    const plan: FiscalPlanSnapshot = {
      id: String(c.planId || `plan_${companyId}`),
      companyId,
      fiscalYear: company.fiscalYear,
      targetAnnualBudget: Number(c.targetAnnualBudget ?? 500_000_000),
      defaultTaxMethod: sanitizeTaxMethod(c.defaultTaxMethod),
      paymentMethod: sanitizePaymentMethod(c.paymentMethod),
      isLocked: Boolean(c.isLocked),
      lockedAt: c.lockedAt ? String(c.lockedAt) : undefined,
      projects,
      risks: [],
    };
    plan.risks = analyzeRisks(company, workers, plan);
    plansByCompany[companyId] = plan;

    index.companyHashes[companyId] = hashPayload(buildCompanyPayload(safeUid, company, plan));
    index.companyLockedState[companyId] = Boolean(plan.isLocked);
    index.workerHashes[companyId] = {};
    for (const w of workers) {
      index.workerHashes[companyId][w.id] = hashPayload(buildWorkerPayload(safeUid, companyId, w));
    }
    index.projectHashes[companyId] = {};
    for (const p of projects) {
      index.projectHashes[companyId][p.id] = hashPayload(buildProjectPayload(safeUid, companyId, p));
    }
  }

  const activeCompanyId = companies.some((c) => c.id === rootData.activeCompanyId)
    ? String(rootData.activeCompanyId)
    : companies[0].id;

  return {
    store: {
      version: Number(rootData.version || 1),
      activeCompanyId,
      companies,
      workersByCompany,
      plansByCompany,
      updatedAt: new Date().toISOString(),
    },
    index,
  };
}

export async function syncWorkspaceToCloud(
  uid: string,
  displayName: string,
  store: WorkspaceStore,
  prevIndex: SyncedIndex | null
): Promise<{ index: SyncedIndex; writtenCount: number; deletedCount: number }> {
  const safeUid = sanitizeId(uid, '');
  if (!safeUid) {
    throw new Error('UID người dùng không hợp lệ.');
  }

  const nextIndex: SyncedIndex = prevIndex
    ? {
        hasRootDoc: prevIndex.hasRootDoc,
        metaHash: prevIndex.metaHash,
        companyHashes: { ...prevIndex.companyHashes },
        companyLockedState: { ...prevIndex.companyLockedState },
        workerHashes: Object.fromEntries(
          Object.entries(prevIndex.workerHashes).map(([k, v]) => [k, { ...v }])
        ),
        projectHashes: Object.fromEntries(
          Object.entries(prevIndex.projectHashes).map(([k, v]) => [k, { ...v }])
        ),
      }
    : {
        hasRootDoc: false,
        metaHash: '',
        companyHashes: {},
        companyLockedState: {},
        workerHashes: {},
        projectHashes: {},
      };

  let writtenCount = 0;
  let deletedCount = 0;

  // Step 1: Ensure root /users/{uid} exists BEFORE subcollection writes (Master Gate)
  const metaCore = {
    ownerId: safeUid,
    displayName: clampString(displayName, 120),
    activeCompanyId: sanitizeOptionalId(store.activeCompanyId),
    version: clampInt(store.version, 1, 100, 1),
  };
  const metaHash = hashPayload(metaCore);
  const rootRef = doc(db, 'users', safeUid);
  const rootPath = `users/${safeUid}`;

  if (!nextIndex.hasRootDoc) {
    try {
      const existingRoot = await getDoc(rootRef);
      if (existingRoot.exists()) {
        await updateDoc(rootRef, {
          displayName: metaCore.displayName,
          activeCompanyId: metaCore.activeCompanyId,
          version: metaCore.version,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(rootRef, {
          ...metaCore,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      nextIndex.hasRootDoc = true;
      nextIndex.metaHash = metaHash;
      writtenCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, rootPath);
    }
  } else if (nextIndex.metaHash !== metaHash) {
    try {
      await updateDoc(rootRef, {
        displayName: metaCore.displayName,
        activeCompanyId: metaCore.activeCompanyId,
        version: metaCore.version,
        updatedAt: serverTimestamp(),
      });
      nextIndex.metaHash = metaHash;
      writtenCount++;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, rootPath);
    }
  }

  const isNotFoundError = (err: unknown): boolean => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    return code === 'not-found' || msg.includes('No document to update');
  };

  const updateCompanyRespectingLock = async (
    compRef: ReturnType<typeof doc>,
    companyPayload: ReturnType<typeof buildCompanyPayload>,
    serverIsLocked: boolean
  ) => {
    const { id: _id, ownerId: _ownerId, ...mutableCompanyFields } = companyPayload;
    if (serverIsLocked && !companyPayload.isLocked) {
      await updateDoc(compRef, {
        isLocked: false,
        lockedAt: '',
        industryMode: mutableCompanyFields.industryMode,
        allocationStyle: mutableCompanyFields.allocationStyle,
        expenseAccount: mutableCompanyFields.expenseAccount,
        updatedAt: serverTimestamp(),
      });
    }
    if (serverIsLocked && companyPayload.isLocked) {
      await updateDoc(compRef, {
        mst: mutableCompanyFields.mst,
        name: mutableCompanyFields.name,
        address: mutableCompanyFields.address,
        representative: mutableCompanyFields.representative,
        repTitle: mutableCompanyFields.repTitle,
        bankAccount: mutableCompanyFields.bankAccount,
        bankName: mutableCompanyFields.bankName,
        accountingStandard: mutableCompanyFields.accountingStandard,
        industryMode: mutableCompanyFields.industryMode,
        allocationStyle: mutableCompanyFields.allocationStyle,
        expenseAccount: mutableCompanyFields.expenseAccount,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(compRef, {
        ...mutableCompanyFields,
        updatedAt: serverTimestamp(),
      });
    }
  };

  // Step 2: Sync companies (create/update before their workers & projects)
  const currentCompanyIds = new Set<string>();

  for (const company of store.companies) {
    const companyId = sanitizeId(company.id, 'comp_default');
    currentCompanyIds.add(companyId);

    const plan = store.plansByCompany[company.id];
    const companyPayload = buildCompanyPayload(safeUid, { ...company, id: companyId }, plan);
    const compHash = hashPayload(companyPayload);
    const compRef = doc(db, 'users', safeUid, 'companies', companyId);
    const compPath = `users/${safeUid}/companies/${companyId}`;

    const existedInIndex = Boolean(nextIndex.companyHashes[companyId]);
    if (!existedInIndex) {
      try {
        const existingComp = await getDoc(compRef);
        if (existingComp.exists()) {
          const serverIsLocked = Boolean(existingComp.data()?.isLocked);
          await updateCompanyRespectingLock(compRef, companyPayload, serverIsLocked);
        } else {
          await setDoc(compRef, {
            ...companyPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        nextIndex.companyHashes[companyId] = compHash;
        nextIndex.companyLockedState[companyId] = companyPayload.isLocked;
        writtenCount++;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, compPath);
      }
    } else if (nextIndex.companyHashes[companyId] !== compHash) {
      const wasLocked = Boolean(nextIndex.companyLockedState[companyId]);
      try {
        try {
          await updateCompanyRespectingLock(compRef, companyPayload, wasLocked);
        } catch (err) {
          if (isNotFoundError(err)) {
            await setDoc(compRef, {
              ...companyPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            throw err;
          }
        }
        nextIndex.companyHashes[companyId] = compHash;
        nextIndex.companyLockedState[companyId] = companyPayload.isLocked;
        writtenCount++;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, compPath);
      }
    }

    // Step 3a: Sync workers under this company
    const prevWorkers = nextIndex.workerHashes[companyId] || {};
    const nextWorkers: Record<string, string> = { ...prevWorkers };
    const currentWorkerIds = new Set<string>();

    for (const worker of store.workersByCompany[company.id] || []) {
      const workerId = sanitizeId(worker.id, 'worker_1');
      currentWorkerIds.add(workerId);
      const workerPayload = buildWorkerPayload(safeUid, companyId, { ...worker, id: workerId });
      const wHash = hashPayload(workerPayload);
      const wRef = doc(db, 'users', safeUid, 'companies', companyId, 'workers', workerId);
      const wPath = `users/${safeUid}/companies/${companyId}/workers/${workerId}`;
      const { id: _wId, ownerId: _wOwner, companyId: _wComp, ...mutableWorker } = workerPayload;

      if (!prevWorkers[workerId]) {
        try {
          const existingWorker = await getDoc(wRef);
          if (existingWorker.exists()) {
            await updateDoc(wRef, {
              ...mutableWorker,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(wRef, {
              ...workerPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          nextWorkers[workerId] = wHash;
          writtenCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, wPath);
        }
      } else if (prevWorkers[workerId] !== wHash) {
        try {
          try {
            await updateDoc(wRef, {
              ...mutableWorker,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            if (isNotFoundError(err)) {
              await setDoc(wRef, {
                ...workerPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              throw err;
            }
          }
          nextWorkers[workerId] = wHash;
          writtenCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, wPath);
        }
      }
    }

    // Delete removed workers
    for (const oldWorkerId of Object.keys(prevWorkers)) {
      if (!currentWorkerIds.has(oldWorkerId)) {
        const wPath = `users/${safeUid}/companies/${companyId}/workers/${oldWorkerId}`;
        try {
          await deleteDoc(doc(db, 'users', safeUid, 'companies', companyId, 'workers', oldWorkerId));
          delete nextWorkers[oldWorkerId];
          deletedCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, wPath);
        }
      }
    }
    nextIndex.workerHashes[companyId] = nextWorkers;

    // Step 3b: Sync projects under this company
    const prevProjects = nextIndex.projectHashes[companyId] || {};
    const nextProjects: Record<string, string> = { ...prevProjects };
    const currentProjectIds = new Set<string>();

    for (const project of plan?.projects || []) {
      const projectId = sanitizeId(project.id, 'proj_1');
      currentProjectIds.add(projectId);
      const projectPayload = buildProjectPayload(safeUid, companyId, { ...project, id: projectId });
      const pHash = hashPayload(projectPayload);
      const pRef = doc(db, 'users', safeUid, 'companies', companyId, 'projects', projectId);
      const pPath = `users/${safeUid}/companies/${companyId}/projects/${projectId}`;
      const { id: _pId, ownerId: _pOwner, companyId: _pComp, ...mutableProject } = projectPayload;

      if (!prevProjects[projectId]) {
        try {
          const existingProject = await getDoc(pRef);
          if (existingProject.exists()) {
            await updateDoc(pRef, {
              ...mutableProject,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(pRef, {
              ...projectPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          nextProjects[projectId] = pHash;
          writtenCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, pPath);
        }
      } else if (prevProjects[projectId] !== pHash) {
        try {
          try {
            await updateDoc(pRef, {
              ...mutableProject,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            if (isNotFoundError(err)) {
              await setDoc(pRef, {
                ...projectPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              throw err;
            }
          }
          nextProjects[projectId] = pHash;
          writtenCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, pPath);
        }
      }
    }

    // Delete removed projects
    for (const oldProjectId of Object.keys(prevProjects)) {
      if (!currentProjectIds.has(oldProjectId)) {
        const pPath = `users/${safeUid}/companies/${companyId}/projects/${oldProjectId}`;
        try {
          await deleteDoc(doc(db, 'users', safeUid, 'companies', companyId, 'projects', oldProjectId));
          delete nextProjects[oldProjectId];
          deletedCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, pPath);
        }
      }
    }
    nextIndex.projectHashes[companyId] = nextProjects;
  }

  // Step 4: Delete removed companies (clean up subcollections first while parent exists!)
  for (const oldCompanyId of Object.keys(nextIndex.companyHashes)) {
    if (!currentCompanyIds.has(oldCompanyId)) {
      for (const oldWorkerId of Object.keys(nextIndex.workerHashes[oldCompanyId] || {})) {
        const wPath = `users/${safeUid}/companies/${oldCompanyId}/workers/${oldWorkerId}`;
        try {
          await deleteDoc(doc(db, 'users', safeUid, 'companies', oldCompanyId, 'workers', oldWorkerId));
          deletedCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, wPath);
        }
      }
      for (const oldProjectId of Object.keys(nextIndex.projectHashes[oldCompanyId] || {})) {
        const pPath = `users/${safeUid}/companies/${oldCompanyId}/projects/${oldProjectId}`;
        try {
          await deleteDoc(doc(db, 'users', safeUid, 'companies', oldCompanyId, 'projects', oldProjectId));
          deletedCount++;
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, pPath);
        }
      }
      const cPath = `users/${safeUid}/companies/${oldCompanyId}`;
      try {
        await deleteDoc(doc(db, 'users', safeUid, 'companies', oldCompanyId));
        delete nextIndex.companyHashes[oldCompanyId];
        delete nextIndex.companyLockedState[oldCompanyId];
        delete nextIndex.workerHashes[oldCompanyId];
        delete nextIndex.projectHashes[oldCompanyId];
        deletedCount++;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, cPath);
      }
    }
  }

  return { index: nextIndex, writtenCount, deletedCount };
}
