import {
  Company,
  ConstructionProject,
  FiscalPlanSnapshot,
  IndustryMode,
  ProjectBatch,
  RiskAlert,
  TaxMethod,
  Worker,
  WorkerBatchAllocation,
  WorkItem,
  WorkItemTemplate,
} from '../types/schema';
import { WORK_ITEM_LIBRARY } from '../data/workItemLibrary';
import {
  DEFAULT_INSTALLATION_ITEMS,
  InstallationWorkCategory,
} from '../data/defaultInstallationItems';
import {
  getDailyRateRange,
  getIndustryLabels,
  resolveAllocationStyle,
  resolveIndustryMode,
} from '../utils/industryTerminology';

/**
 * Deterministic ID helper
 */
export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Parse YYYY-MM-DD safely in UTC to avoid local timezone drift
 */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

export function toISODate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, delta: number): string {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + delta);
  return toISODate(d);
}

export function getMonthFromISO(iso: string): number {
  const parts = iso.split('-');
  return Number(parts[1]) || 1;
}

/**
 * Major Vietnamese fixed public holidays (skip by default in attendance)
 */
function isVietnamesePublicHoliday(iso: string): boolean {
  const mmdd = iso.slice(5);
  return mmdd === '01-01' || mmdd === '04-30' || mmdd === '05-01' || mmdd === '09-02';
}

/**
 * Enumerate calendar dates inclusive from startDate to endDate
 */
export function enumerateDates(startDate: string, endDate: string, skipSundays = true): string[] {
  const result: string[] = [];
  const start = parseISODate(startDate);
  const end = parseISODate(endDate);
  if (start > end) return result;

  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor <= end && guard < 400) {
    const iso = toISODate(cursor);
    const dow = cursor.getUTCDay(); // 0 = Sunday
    if ((!skipSundays || dow !== 0) && !isVietnamesePublicHoliday(iso)) {
      result.push(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }
  return result;
}

/**
 * Exact integer allocation using Largest Remainder Method (Số dư lớn nhất).
 * Guarantees: sum(output) === targetTotal to the exact 1 VND!
 */
export function distributeExactInteger(
  targetTotal: number,
  weights: number[],
  roundStep = 1000
): number[] {
  const cleanTarget = Math.round(targetTotal);
  if (weights.length === 0) return [];
  if (cleanTarget <= 0) return weights.map(() => 0);

  const safeWeights = weights.map((w) => (w > 0 ? w : 1));
  const sumW = safeWeights.reduce((a, b) => a + b, 0);

  // Use unit-step rounding (e.g., 1,000 VND) when target is divisible by step,
  // then reconcile exact remainder on the highest-weight entry for 100% precision.
  const canStep = roundStep > 1 && cleanTarget % roundStep === 0;
  const effectiveStep = canStep ? roundStep : 1;
  const totalUnits = Math.floor(cleanTarget / effectiveStep);

  const rawUnits = safeWeights.map((w) => (w / sumW) * totalUnits);
  const floors = rawUnits.map((v) => Math.floor(v));
  let remainder = totalUnits - floors.reduce((a, b) => a + b, 0);

  const indices = rawUnits
    .map((v, idx) => ({ idx, frac: v - floors[idx], weight: safeWeights[idx] }))
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight);

  for (let i = 0; i < remainder; i++) {
    floors[indices[i % indices.length].idx] += 1;
  }

  const amounts = floors.map((u) => u * effectiveStep);
  const finalDiff = cleanTarget - amounts.reduce((a, b) => a + b, 0);
  if (finalDiff !== 0) {
    // Add exact residual dong to largest weight item
    let maxIdx = 0;
    for (let i = 1; i < safeWeights.length; i++) {
      if (safeWeights[i] > safeWeights[maxIdx]) maxIdx = i;
    }
    amounts[maxIdx] += finalDiff;
  }
  return amounts;
}

/**
 * Calculate PIT (Thuế TNCN) per Vietnamese Circular 111/2013/TT-BTC (Art. 25)
 * - Payment < 2,000,000 VND per payout: 0% withholding
 * - Payment >= 2,000,000 VND:
 *     + CAM_KET_08 -> 0 VND (subject to annual audit check against pitDeductionAnnual & valid MST)
 *     + KHAU_TRU_10 -> ROUND(gross * 0.1)
 */
export function calculateWorkerTax(grossAmount: number, taxMethod: TaxMethod): {
  taxAmount: number;
  netAmount: number;
} {
  const gross = Math.round(grossAmount);
  if (gross < 2_000_000 || taxMethod === 'CAM_KET_08') {
    return { taxAmount: 0, netAmount: gross };
  }
  const taxAmount = Math.round(gross * 0.1);
  return { taxAmount, netAmount: gross - taxAmount };
}

/**
 * Build work items whose amounts sum EXACTLY to batchBudget.
 * Uses either existing work items (preserving names/units/prices) or templates from library.
 */
export function allocateWorkItemsToBudget(
  batchBudget: number,
  seedItems?: Array<{ name: string; unit: string; unitPrice: number }>,
  batchIndex = 0,
  industryMode: IndustryMode = 'XAY_DUNG'
): WorkItem[] {
  const cleanBudget = Math.round(batchBudget);
  if (cleanBudget <= 0) return [];

  let templates: Array<{ name: string; unit: string; unitPrice: number }>;
  if (seedItems && seedItems.length > 0) {
    templates = seedItems;
  } else if (industryMode === 'LAP_DAT') {
    const groups: InstallationWorkCategory[] = ['CO_KHI', 'TU_DIEN', 'DAY_ONG', 'CHAY_THU', 'BAO_TRI'];
    const cat = groups[batchIndex % groups.length];
    const nextCat = groups[(batchIndex + 3) % groups.length];
    const primaryPool = DEFAULT_INSTALLATION_ITEMS.filter((t) => t.category === cat);
    const secondaryPool = DEFAULT_INSTALLATION_ITEMS.filter((t) => t.category === nextCat);
    const combined = [...primaryPool.slice(0, 2), ...secondaryPool.slice(0, 2)];
    templates = combined.length > 0 ? combined : DEFAULT_INSTALLATION_ITEMS.slice(0, 3);
  } else {
    // Rotate realistic subsets of construction work items by batch index
    const groups: WorkItemTemplate['category'][] = ['PHAN_THO', 'HOAN_THIEN', 'MEP', 'HA_TANG'];
    const cat = groups[batchIndex % groups.length];
    const pool = WORK_ITEM_LIBRARY.filter((t) => t.category === cat);
    templates = pool.slice(0, Math.min(4, pool.length));
  }

  // Deterministic proportional weights so items look naturally varied
  const weights = templates.map((_, i) => 1.35 - i * 0.18 + ((batchIndex + i) % 2) * 0.12);
  const targetShares = distributeExactInteger(cleanBudget, weights, 1000);

  const items: WorkItem[] = [];
  let runningSum = 0;

  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    const price = Math.max(1000, Math.round(t.unitPrice));
    const isLast = i === templates.length - 1;

    if (!isLast) {
      const targetShare = targetShares[i];
      // Quantity rounded to 2 decimals so qty * price is realistic & auditable
      const qty = Math.max(1, Math.round((targetShare / price) * 100) / 100);
      const amount = Math.round(qty * price);
      runningSum += amount;
      items.push({
        id: makeId('wi'),
        name: t.name,
        unit: t.unit,
        quantity: qty,
        unitPrice: price,
        amount,
      });
    } else {
      // Last item absorbs exact residual so sum(items.amount) === cleanBudget!
      const remaining = cleanBudget - runningSum;
      if (remaining > 0) {
        // Compute exact quantity to 2 decimals; if exact price*qty has tiny rounding diff, adjust unitPrice or keep exact amount
        let qty = Math.max(1, Math.round((remaining / price) * 10) / 10);
        let adjustedPrice = Math.round(remaining / qty);
        let amount = Math.round(qty * adjustedPrice);
        if (amount !== remaining) {
          // Use unit "gói" or exact qty = remaining / price rounded cleanly, storing exact amount
          // Even better: if remaining >= price, pick integer qty or clean 2-decimal qty
          qty = Math.round((remaining / price) * 100) / 100;
          if (qty <= 0) qty = 1;
          adjustedPrice = price;
          amount = remaining;
        }
        items.push({
          id: makeId('wi'),
          name: t.name,
          unit: t.unit,
          quantity: qty,
          unitPrice: adjustedPrice,
          amount,
        });
      } else {
        // Scale down previous items proportionally to ensure strictly positive items summing exactly to cleanBudget
        const prevTotal = items.reduce((s, it) => s + it.amount, 0);
        const targetPrev = Math.max(1000, Math.round(cleanBudget * 0.8));
        const ratio = prevTotal > 0 ? targetPrev / prevTotal : 1;
        let newRunning = 0;
        for (const it of items) {
          it.quantity = Math.max(0.5, Math.round(it.quantity * ratio * 100) / 100);
          it.amount = Math.round(it.quantity * it.unitPrice);
          newRunning += it.amount;
        }
        const finalRem = cleanBudget - newRunning;
        const qty = Math.max(1, Math.round((finalRem / price) * 100) / 100);
        items.push({
          id: makeId('wi'),
          name: t.name,
          unit: t.unit,
          quantity: qty,
          unitPrice: price,
          amount: finalRem,
        });
      }
    }
  }

  // Final safety check: guarantee 0 VND drift
  const finalSum = items.reduce((s, x) => s + x.amount, 0);
  if (items.length > 0 && finalSum !== cleanBudget) {
    items[items.length - 1].amount += cleanBudget - finalSum;
  }

  return items;
}

/**
 * Recompute batch totals (taxAmount, netAmount, budgetAmount) from workerAllocations
 */
export function recalculateBatchFromAllocations(batch: ProjectBatch): ProjectBatch {
  let grossSum = 0;
  let taxSum = 0;
  let netSum = 0;

  const updatedAllocations = batch.workerAllocations.map((alloc) => {
    const { taxAmount, netAmount } = calculateWorkerTax(alloc.grossAmount, alloc.taxMethod);
    grossSum += Math.round(alloc.grossAmount);
    taxSum += taxAmount;
    netSum += netAmount;
    return {
      ...alloc,
      grossAmount: Math.round(alloc.grossAmount),
      workDays: alloc.workDates.length > 0 ? alloc.workDates.length : alloc.workDays,
      taxAmount,
      netAmount,
    };
  });

  return {
    ...batch,
    budgetAmount: grossSum,
    taxAmount: taxSum,
    netAmount: netSum,
    workerAllocations: updatedAllocations,
  };
}

/**
 * Split a project's timeline (startDate -> min(endDate, outputInvoiceDate)) into monthly batches
 */
export function buildProjectBatchesTimeline(
  project: ConstructionProject,
  preferredBatchCount?: number
): Array<{
  batchNumber: number;
  month: number;
  startDate: string;
  endDate: string;
  acceptanceDate: string;
  paymentDate: string;
  description: string;
}> {
  const effectiveEnd =
    project.outputInvoiceDate && project.outputInvoiceDate < project.endDate
      ? project.outputInvoiceDate
      : project.endDate;

  const start = parseISODate(project.startDate);
  const end = parseISODate(effectiveEnd);
  if (start > end) {
    return [
      {
        batchNumber: 1,
        month: getMonthFromISO(project.startDate),
        startDate: project.startDate,
        endDate: project.startDate,
        acceptanceDate: project.startDate,
        paymentDate: addDays(project.startDate, 2),
        description: `Nghiệm thu & thanh toán khoán Đợt 1 - ${project.code}`,
      },
    ];
  }

  // Split by calendar months spanned between start and effectiveEnd
  const segments: Array<{ start: string; end: string; month: number }> = [];
  let cursor = new Date(start.getTime());

  while (cursor <= end) {
    const y = cursor.getUTCFullYear();
    const m = cursor.getUTCMonth(); // 0..11
    const lastOfMonth = new Date(Date.UTC(y, m + 1, 0));
    const segEnd = lastOfMonth < end ? lastOfMonth : end;

    segments.push({
      start: toISODate(cursor),
      end: toISODate(segEnd),
      month: m + 1,
    });

    cursor = new Date(Date.UTC(y, m + 1, 1));
  }

  // If user requested fewer batches (e.g., 1 or 2), merge adjacent segments
  let finalSegments = segments;
  if (preferredBatchCount && preferredBatchCount > 0 && preferredBatchCount < segments.length) {
    const merged: typeof segments = [];
    const chunkSize = Math.ceil(segments.length / preferredBatchCount);
    for (let i = 0; i < segments.length; i += chunkSize) {
      const slice = segments.slice(i, i + chunkSize);
      merged.push({
        start: slice[0].start,
        end: slice[slice.length - 1].end,
        month: slice[slice.length - 1].month,
      });
    }
    finalSegments = merged;
  }

  return finalSegments.map((seg, idx) => {
    // Acceptance date <= outputInvoiceDate & >= seg.end (same day as seg.end)
    let acceptance = seg.end;
    if (project.outputInvoiceDate && acceptance > project.outputInvoiceDate) {
      acceptance = project.outputInvoiceDate;
    }
    const payment = addDays(acceptance, 2);
    return {
      batchNumber: idx + 1,
      month: seg.month,
      startDate: seg.start,
      endDate: seg.end,
      acceptanceDate: acceptance,
      paymentDate: payment,
      description: `Nghiệm thu khối lượng khoán nhân công Đợt ${idx + 1} (Tháng ${String(seg.month).padStart(2, '0')}/${project.startDate.slice(0, 4)})`,
    };
  });
}

const SHORT_INSTALLATION_ORDER_TEMPLATES = [
  {
    name: 'Lắp đặt cụm máy nén khí, bình tích áp & tuyến ống khí nén nhà xưởng',
    location: 'KCN VSIP I, Thuận An, Bình Dương',
    categories: ['CO_KHI', 'DAY_ONG', 'CHAY_THU'] as InstallationWorkCategory[],
  },
  {
    name: 'Lắp đặt, đấu nối tủ điện phân phối MSB & hệ thống cáp động lực',
    location: 'KCN Tân Bình, Quận Tân Phú, TP. Hồ Chí Minh',
    categories: ['TU_DIEN', 'DAY_ONG', 'CHAY_THU'] as InstallationWorkCategory[],
  },
  {
    name: 'Lắp đặt cụm điều hòa trung tâm Chiller / AHU & căn chỉnh chạy thử',
    location: 'Tòa nhà văn phòng Khu đô thị Sala, TP. Thủ Đức',
    categories: ['CO_KHI', 'DAY_ONG', 'CHAY_THU'] as InstallationWorkCategory[],
  },
  {
    name: 'Lắp đặt dây chuyền băng tải cơ khí, biến tần & tủ điều khiển PLC',
    location: 'KCN Long Hậu, Cần Giuộc, Long An',
    categories: ['CO_KHI', 'TU_DIEN', 'CHAY_THU'] as InstallationWorkCategory[],
  },
  {
    name: 'Lắp đặt hệ thống bơm công nghiệp, van điều khiển & cảm biến áp suất',
    location: 'KCN Amata, Biên Hòa, Đồng Nai',
    categories: ['CO_KHI', 'TU_DIEN', 'BAO_TRI'] as InstallationWorkCategory[],
  },
  {
    name: 'Thi công thang máng cáp, kéo cáp điều khiển & đấu nối điểm thiết bị',
    location: 'KCN Hiệp Phước, Nhà Bè, TP. Hồ Chí Minh',
    categories: ['DAY_ONG', 'TU_DIEN', 'CHAY_THU'] as InstallationWorkCategory[],
  },
  {
    name: 'Lắp đặt hệ thống tủ điện điều khiển chiếu sáng, tiếp địa & đo kiểm',
    location: 'Nhà máy thực phẩm KCN Mỹ Phước 3, Bến Cát, Bình Dương',
    categories: ['TU_DIEN', 'CHAY_THU', 'BAO_TRI'] as InstallationWorkCategory[],
  },
  {
    name: 'Lắp đặt bệ máy, cân bằng đồng tâm cụm thiết bị sản xuất & bàn giao',
    location: 'KCN Nhơn Trạch 2, Nhơn Trạch, Đồng Nai',
    categories: ['CO_KHI', 'CHAY_THU', 'BAO_TRI'] as InstallationWorkCategory[],
  },
];

/**
 * Generates 8..24 short-term installation orders (each 2..7 workdays) spread cleanly across the fiscal year
 * along output delivery/invoice dates, with exact 100% budget reconciliation and zero initial overlap.
 */
export function generateShortInstallationOrders(
  company: Company,
  workers: Worker[],
  targetAnnualBudget: number,
  orderCount = 12,
  defaultSupervisor = 'Kỹ sư Trần Minh Quân'
): ConstructionProject[] {
  const count = Math.max(8, Math.min(24, Math.round(orderCount)));
  const year = company.fiscalYear || 2026;
  const activeWorkers = workers.filter((w) => w.isActive);
  const leader =
    activeWorkers.find((w) => w.role === 'TO_TRUONG') ||
    activeWorkers[0] ||
    workers[0];

  // Spread orders evenly from Jan 12 to Dec 18 (~340 calendar days)
  const yearStart = `${year}-01-12`;
  const spanDays = 338;
  const stepDays = Math.max(9, Math.floor(spanDays / count));
  const durationCycle = [4, 5, 3, 6, 4, 5, 7, 3, 5, 4, 6, 3, 5, 4, 3, 6, 4, 5, 3, 4, 5, 6, 3, 4];

  // Natural deterministic weights so order values vary realistically yet sum exactly to targetAnnualBudget
  const weights = Array.from({ length: count }, (_, idx) => {
    const dur = durationCycle[idx % durationCycle.length];
    return dur * (0.9 + ((idx * 7) % 5) * 0.08);
  });
  const budgets = distributeExactInteger(targetAnnualBudget, weights, 100_000);

  const projects: ConstructionProject[] = [];
  for (let i = 0; i < count; i++) {
    const tpl = SHORT_INSTALLATION_ORDER_TEMPLATES[i % SHORT_INSTALLATION_ORDER_TEMPLATES.length];
    const startOffset = Math.min(330, i * stepDays + (i % 2));
    const startDate = addDays(yearStart, startOffset);
    const workSpan = Math.min(7, Math.max(2, durationCycle[i % durationCycle.length]));
    // Calendar span ~ workSpan days (capped inside fiscal year)
    const rawEnd = addDays(startDate, workSpan);
    const maxYearEnd = `${year}-12-26`;
    const endDate = rawEnd > maxYearEnd ? maxYearEnd : rawEnd;
    const rawInv = addDays(endDate, 1);
    const maxInvEnd = `${year}-12-29`;
    const outputInvoiceDate = rawInv > maxInvEnd ? maxInvEnd : rawInv;
    const rawContract = addDays(startDate, -2);
    const minContract = `${year}-01-02`;
    const contractDate = rawContract < minContract ? minContract : rawContract;

    const seq = String(i + 1).padStart(2, '0');
    const code = `DH${seq}`;
    const cycleNum = Math.floor(i / SHORT_INSTALLATION_ORDER_TEMPLATES.length) + 1;
    const nameSuffix = cycleNum > 1 ? ` (Đợt giao #${seq})` : '';

    // Pre-seed relevant installation work items
    const seedItems = tpl.categories
      .map((cat) => DEFAULT_INSTALLATION_ITEMS.find((it) => it.category === cat))
      .filter((it): it is WorkItemTemplate => Boolean(it));

    const batchBudget = budgets[i];
    const workItems = allocateWorkItemsToBudget(batchBudget, seedItems, i, 'LAP_DAT');

    const projectId = makeId('proj');
    const month = getMonthFromISO(endDate);

    projects.push({
      id: projectId,
      companyId: company.id,
      code,
      name: `${tpl.name}${nameSuffix}`,
      location: tpl.location,
      contractNumber: `PL${seq}/${year}/HĐNT-LĐ`,
      contractDate,
      startDate,
      endDate,
      outputInvoiceDate,
      allocatedBudget: batchBudget,
      siteManager: defaultSupervisor,
      teamLeaderId: leader?.id || '',
      batches: [
        {
          id: makeId('batch'),
          projectId,
          batchNumber: 1,
          month,
          startDate,
          endDate,
          acceptanceDate: endDate,
          paymentDate: addDays(endDate, 2),
          description: `Nghiệm thu lắp đặt, chạy thử & bàn giao ${code} (Tháng ${String(month).padStart(2, '0')}/${year})`,
          budgetAmount: batchBudget,
          taxAmount: 0,
          netAmount: batchBudget,
          workItems,
          workerAllocations: [],
        },
      ],
    });
  }

  return projects;
}

export interface AutoDistributeOptions {
  preserveProjectBudgets?: boolean;
  maxWorkDaysPerMonthPerWorker?: number; // default 24 (safe under 26, or <= 13 for BHXH strict mode)
  bhxhSafeMode?: boolean; // limit each worker to <= 13 days/month so never triggers 14-day BHXH threshold
  respectAnnualPitCap?: boolean; // prioritize workers with headroom under pitDeductionAnnual when CAM_KET_08
}

/**
 * MASTER DETERMINISTIC DISTRIBUTION ENGINE
 * - Distributes targetAnnualBudget across all projects (or keeps explicit project budgets if requested)
 * - Splits each project into batches (preserving custom batch dates/work item templates if present)
 * - Schedules workers with ZERO overlapping dates globally across the entire fiscal year
 * - Balances individual gross amounts using Largest Remainder Method so:
 *     sum(workerAllocations.grossAmount) === batch.budgetAmount (0 VND diff)
 *     sum(workItems.amount) === batch.budgetAmount (0 VND diff)
 *     sum(batches.budgetAmount) === project.allocatedBudget (0 VND diff)
 *     sum(projects.allocatedBudget) === plan.targetAnnualBudget (0 VND diff, when !preserveProjectBudgets)
 */
export function runDeterministicDistribution(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot,
  options: AutoDistributeOptions = {}
): FiscalPlanSnapshot {
  const activeWorkers = workers.filter((w) => w.isActive);
  if (plan.projects.length === 0 || activeWorkers.length === 0) {
    return {
      ...plan,
      risks: analyzeRisks(company, workers, plan),
    };
  }

  const maxDaysPerMonth = options.bhxhSafeMode
    ? 13
    : options.maxWorkDaysPerMonthPerWorker ?? 24;

  // Step 1: Project budget allocation (exact to 1 VND)
  let projectBudgets: number[];
  if (options.preserveProjectBudgets) {
    projectBudgets = plan.projects.map((p) => Math.round(p.allocatedBudget));
  } else {
    const existingSum = plan.projects.reduce((s, p) => s + (p.allocatedBudget > 0 ? p.allocatedBudget : 0), 0);
    const weights =
      existingSum > 0
        ? plan.projects.map((p) => (p.allocatedBudget > 0 ? p.allocatedBudget : 1))
        : plan.projects.map((p) => {
            const days = Math.max(1, enumerateDates(p.startDate, p.endDate).length);
            return days;
          });
    projectBudgets = distributeExactInteger(plan.targetAnnualBudget, weights, 100_000);
  }

  // Global non-overlap attendance tracker across ALL projects & batches
  const globalWorkerDates = new Map<string, Set<string>>();
  // Track days per worker per YYYY-MM to respect monthly cap
  const workerMonthlyDays = new Map<string, Map<string, number>>();
  // Track cumulative annual income per worker to avoid breaching CK08 threshold
  const workerAnnualGross = new Map<string, number>();

  for (const w of activeWorkers) {
    globalWorkerDates.set(w.id, new Set<string>());
    workerMonthlyDays.set(w.id, new Map<string, number>());
    workerAnnualGross.set(w.id, 0);
  }

  const getWorkerMonthCount = (workerId: string, ym: string) =>
    workerMonthlyDays.get(workerId)?.get(ym) ?? 0;

  const markWorkerDate = (workerId: string, iso: string) => {
    globalWorkerDates.get(workerId)!.add(iso);
    const ym = iso.slice(0, 7);
    const map = workerMonthlyDays.get(workerId)!;
    map.set(ym, (map.get(ym) ?? 0) + 1);
  };

  // Sort projects chronologically for clean sequential scheduling, keeping original order for output
  const indexedProjects = plan.projects.map((project, originalIndex) => ({
    project,
    originalIndex,
    budget: projectBudgets[originalIndex],
  }));

  const sortedForScheduling = [...indexedProjects].sort((a, b) =>
    a.project.startDate.localeCompare(b.project.startDate)
  );

  const updatedProjects: ConstructionProject[] = new Array(plan.projects.length);

  for (const entry of sortedForScheduling) {
    const { project, originalIndex, budget } = entry;

    // Build or reuse batch timeline
    const timeline =
      project.batches.length > 0
        ? project.batches.map((b, idx) => ({
            batchNumber: idx + 1,
            month: b.month || getMonthFromISO(b.startDate),
            startDate: b.startDate,
            endDate: b.endDate,
            acceptanceDate:
              project.outputInvoiceDate && b.acceptanceDate > project.outputInvoiceDate
                ? project.outputInvoiceDate
                : b.acceptanceDate,
            paymentDate: b.paymentDate,
            description: b.description,
            existingWorkItems: b.workItems,
          }))
        : buildProjectBatchesTimeline(project).map((t) => ({
            ...t,
            existingWorkItems: [] as WorkItem[],
          }));

    // Allocate project budget across batches proportional to working days in each batch
    const batchDayWeights = timeline.map((seg) =>
      Math.max(1, enumerateDates(seg.startDate, seg.endDate).length)
    );
    const batchBudgets = distributeExactInteger(budget, batchDayWeights, 10_000);

    const newBatches: ProjectBatch[] = [];

    for (let bIdx = 0; bIdx < timeline.length; bIdx++) {
      const seg = timeline[bIdx];
      const batchBudget = batchBudgets[bIdx];

      // Candidate dates in this batch (skip Sundays + holidays; fallback to include Sundays if very tight)
      let candidateDates = enumerateDates(seg.startDate, seg.endDate, true);
      if (candidateDates.length < 3) {
        candidateDates = enumerateDates(seg.startDate, seg.endDate, false);
      }

      // Rank workers: prioritize teamLeader first, then workers with highest remaining PIT headroom & lowest days used
      const leaderId = project.teamLeaderId;
      const rankedWorkers = [...activeWorkers].sort((a, b) => {
        if (a.id === leaderId && b.id !== leaderId) return -1;
        if (b.id === leaderId && a.id !== leaderId) return 1;
        const usedA = workerAnnualGross.get(a.id) ?? 0;
        const usedB = workerAnnualGross.get(b.id) ?? 0;
        return usedA - usedB;
      });

      const industryMode = resolveIndustryMode(company);
      const rateBounds = getDailyRateRange(industryMode);
      const isShortBatch = candidateDates.length <= 7;

      // Estimate how many worker-days are needed for this batchBudget
      const avgDaily =
        activeWorkers.reduce((s, w) => s + w.baseDailyRate, 0) / activeWorkers.length ||
        (industryMode === 'LAP_DAT' ? 600_000 : 480_000);
      const idealTotalManDays = Math.max(
        isShortBatch ? 2 : rankedWorkers.length,
        Math.round(batchBudget / (avgDaily * 1.1))
      );

      // Select team size appropriate for batch budget (short installation orders allow 2..N techs)
      const minTeamSize = Math.min(rankedWorkers.length, isShortBatch ? 2 : 3);
      const desiredTeamSize = Math.min(
        rankedWorkers.length,
        Math.max(
          minTeamSize,
          Math.min(
            rankedWorkers.length,
            Math.ceil(idealTotalManDays / Math.min(12, Math.max(isShortBatch ? 2 : 5, candidateDates.length)))
          )
        )
      );

      // Filter workers who actually have available non-overlapping dates in this batch
      const selectedAllocSeed: Array<{ worker: Worker; dates: string[] }> = [];

      for (const worker of rankedWorkers) {
        if (selectedAllocSeed.length >= desiredTeamSize && selectedAllocSeed.length >= minTeamSize) {
          // Check if we already have enough capacity to keep effective daily rate inside industry ceiling
          const currentCapacity = selectedAllocSeed.reduce(
            (s, x) => s + x.dates.length * Math.min(rateBounds.max * 0.95, x.worker.baseDailyRate * 1.35),
            0
          );
          if (currentCapacity >= batchBudget) break;
        }

        // Skip worker if CAM_KET_08 & respectAnnualPitCap & already near annual limit (unless no one else)
        const currentAnnual = workerAnnualGross.get(worker.id) ?? 0;
        if (
          options.respectAnnualPitCap &&
          plan.defaultTaxMethod === 'CAM_KET_08' &&
          currentAnnual > company.pitDeductionAnnual * 0.92 &&
          selectedAllocSeed.length >= minTeamSize
        ) {
          continue;
        }

        const busySet = globalWorkerDates.get(worker.id)!;
        const freeDates = candidateDates.filter((iso) => {
          if (busySet.has(iso)) return false;
          const ym = iso.slice(0, 7);
          return getWorkerMonthCount(worker.id, ym) < maxDaysPerMonth;
        });

        if (freeDates.length === 0) continue;

        // Pick realistic number of days for this worker in this batch (respecting monthly cap)
        const targetDaysForWorker = Math.min(
          freeDates.length,
          options.bhxhSafeMode
            ? Math.min(12, freeDates.length)
            : Math.min(
                maxDaysPerMonth,
                Math.max(isShortBatch ? Math.min(freeDates.length, 4) : 6, Math.round(idealTotalManDays / desiredTeamSize))
              )
        );

        // Spread selected dates evenly across freeDates for realistic attendance sheet
        const pickedDates: string[] = [];
        for (let i = 0; i < freeDates.length && pickedDates.length < targetDaysForWorker; i++) {
          const iso = freeDates[i];
          const ym = iso.slice(0, 7);
          const alreadyInMonth = getWorkerMonthCount(worker.id, ym);
          const pickedInSameMonth = pickedDates.filter((d) => d.slice(0, 7) === ym).length;
          if (alreadyInMonth + pickedInSameMonth < maxDaysPerMonth) {
            pickedDates.push(iso);
          }
        }

        if (pickedDates.length > 0) {
          selectedAllocSeed.push({ worker, dates: pickedDates });
        }
      }

      // Fallback: if all workers were fully booked on non-Sunday days, check any free calendar date in range
      if (selectedAllocSeed.length === 0) {
        const allCalendarDates = enumerateDates(seg.startDate, seg.endDate, false);
        for (const worker of rankedWorkers.slice(0, Math.min(4, rankedWorkers.length))) {
          const busySet = globalWorkerDates.get(worker.id)!;
          const free = allCalendarDates.filter((d) => !busySet.has(d)).slice(0, 10);
          if (free.length > 0) {
            selectedAllocSeed.push({ worker, dates: free });
          }
        }
      }

      // Lock chosen dates into global tracker
      for (const item of selectedAllocSeed) {
        for (const iso of item.dates) {
          markWorkerDate(item.worker.id, iso);
        }
      }

      // Distribute exact batchBudget across selected workers by (workDays * baseDailyRate * weightFactor)
      const workerWeights = selectedAllocSeed.map(
        (item) => item.dates.length * item.worker.baseDailyRate * item.worker.weightFactor
      );
      const workerGrossAmounts = distributeExactInteger(batchBudget, workerWeights, 1000);

      let batchTax = 0;
      let batchNet = 0;

      const workerAllocations: WorkerBatchAllocation[] = selectedAllocSeed.map((item, idx) => {
        const gross = workerGrossAmounts[idx];
        const prevAnnual = workerAnnualGross.get(item.worker.id) ?? 0;

        // Auto-select tax method: if default is CAM_KET_08, verify MST exists and won't exceed annual threshold
        let method: TaxMethod = plan.defaultTaxMethod;
        if (method === 'CAM_KET_08') {
          const hasMst = item.worker.mstCaNhan.trim().length >= 10;
          const wouldExceed = prevAnnual + gross > company.pitDeductionAnnual;
          if (!hasMst || wouldExceed) {
            method = 'KHAU_TRU_10';
          }
        }

        const { taxAmount, netAmount } = calculateWorkerTax(gross, method);
        batchTax += taxAmount;
        batchNet += netAmount;
        workerAnnualGross.set(item.worker.id, prevAnnual + gross);

        return {
          workerId: item.worker.id,
          workDays: item.dates.length,
          workDates: item.dates,
          grossAmount: gross,
          taxMethod: method,
          taxAmount,
          netAmount,
        };
      });

      // Match work items to exact batchBudget
      const seedWorkItems =
        seg.existingWorkItems && seg.existingWorkItems.length > 0
          ? seg.existingWorkItems.map((wi) => ({
              name: wi.name,
              unit: wi.unit,
              unitPrice: wi.unitPrice,
            }))
          : undefined;
      const workItems = allocateWorkItemsToBudget(
        batchBudget,
        seedWorkItems,
        bIdx + originalIndex,
        resolveIndustryMode(company)
      );

      newBatches.push({
        id: makeId('batch'),
        projectId: project.id,
        batchNumber: seg.batchNumber,
        month: seg.month,
        startDate: seg.startDate,
        endDate: seg.endDate,
        acceptanceDate: seg.acceptanceDate,
        paymentDate: seg.paymentDate,
        description: seg.description,
        budgetAmount: batchBudget,
        taxAmount: batchTax,
        netAmount: batchNet,
        workItems,
        workerAllocations,
      });
    }

    updatedProjects[originalIndex] = {
      ...project,
      allocatedBudget: budget,
      batches: newBatches,
    };
  }

  const nextPlan: FiscalPlanSnapshot = {
    ...plan,
    projects: updatedProjects,
    risks: [],
  };
  nextPlan.risks = analyzeRisks(company, workers, nextPlan);
  return nextPlan;
}

/**
 * AUDIT & COMPLIANCE RISK ENGINE (Thanh tra Thuế & BHXH Việt Nam)
 */
export function analyzeRisks(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot
): RiskAlert[] {
  const alerts: RiskAlert[] = [];
  const workerMap = new Map(workers.map((w) => [w.id, w]));
  const industryMode = resolveIndustryMode(company);
  const allocationStyle = resolveAllocationStyle(company);
  const labels = getIndustryLabels(industryMode, allocationStyle);
  const rateBounds = getDailyRateRange(industryMode);

  // 1. Annual budget reconciliation check
  const totalProjectBudget = plan.projects.reduce((s, p) => s + Math.round(p.allocatedBudget), 0);
  if (Math.abs(totalProjectBudget - Math.round(plan.targetAnnualBudget)) > 0) {
    alerts.push({
      id: 'risk-annual-mismatch',
      severity: 'ERROR',
      code: 'ERR_BUDGET_MISMATCH',
      title: `Tổng quỹ ${labels.entityPlural.toLowerCase()} chưa khớp Kế hoạch năm`,
      detail: `Tổng phân bổ các ${labels.entityPlural.toLowerCase()} là ${totalProjectBudget.toLocaleString('vi-VN')} đ, lệch ${(totalProjectBudget - plan.targetAnnualBudget).toLocaleString('vi-VN')} đ so với mục tiêu năm (${plan.targetAnnualBudget.toLocaleString('vi-VN')} đ).`,
      suggestion: 'Nhấn "Tự động rải chi phí" hoặc điều chỉnh ngân sách để khớp chính xác 0 đ chênh lệch.',
    });
  }

  // Track global attendance dates per worker for overlap detection
  // Map<workerId, Map<YYYY-MM-DD, Array<{ projectCode, batchNumber, projectId, batchId }>>>
  const dateTracker = new Map<
    string,
    Map<string, Array<{ projectCode: string; batchNumber: number; projectId: string; batchId: string }>>
  >();

  // Track annual gross & CK08 usage & daily rate anomalies per worker
  const annualStats = new Map<
    string,
    {
      grossTotal: number;
      taxTotal: number;
      usedCk08: boolean;
      monthlyDays: Map<string, number>;
      rateOutliers: Array<{ projectCode: string; batchNumber: number; avgRate: number }>;
    }
  >();

  for (const project of plan.projects) {
    // Check team leader exists
    const leader = workerMap.get(project.teamLeaderId);
    if (!leader) {
      alerts.push({
        id: `risk-leader-${project.id}`,
        severity: 'ERROR',
        code: 'ERR_NO_TEAM_LEADER',
        title: `${labels.entitySingular} ${project.code} chưa chọn ${labels.leaderLabel} đại diện ký`,
        detail: `Hồ sơ giao khoán ${project.contractNumber} không có thông tin ${labels.leaderLabel} đứng tên đại diện ${labels.crewLabel}.`,
        suggestion: `Vào mục ${labels.entityPlural} và chọn một nhân sự làm ${labels.leaderLabel} đại diện ký hợp đồng.`,
        projectId: project.id,
      });
    }

    // Check contract date <= startDate
    if (project.contractDate && project.startDate && project.contractDate > project.startDate) {
      alerts.push({
        id: `risk-contract-date-${project.id}`,
        severity: 'WARNING',
        code: 'WARN_CONTRACT_AFTER_START',
        title: `Ngày ký HĐ công trình ${project.code} sau ngày khởi công`,
        detail: `Hợp đồng ký ngày ${project.contractDate} nhưng thời gian thi công bắt đầu từ ${project.startDate}.`,
        suggestion: 'Điều chỉnh ngày ký Hợp đồng giao khoán trước hoặc trùng ngày bắt đầu thi công.',
        projectId: project.id,
      });
    }

    // Sum batches vs project budget
    const batchSum = project.batches.reduce((s, b) => s + Math.round(b.budgetAmount), 0);
    if (project.batches.length === 0) {
      alerts.push({
        id: `risk-no-batch-${project.id}`,
        severity: 'WARNING',
        code: 'WARN_NO_BATCHES',
        title: `Công trình ${project.code} chưa có đợt nghiệm thu & bảng công`,
        detail: `Công trình đã phân bổ ${project.allocatedBudget.toLocaleString('vi-VN')} đ nhưng chưa tạo đợt rải chi phí nào.`,
        suggestion: 'Chạy Tự động rải chi phí hoặc thêm đợt nghiệm thu trong mục Rải chi phí & Chấm công.',
        projectId: project.id,
      });
    } else if (batchSum !== Math.round(project.allocatedBudget)) {
      alerts.push({
        id: `risk-proj-batch-sum-${project.id}`,
        severity: 'ERROR',
        code: 'ERR_PROJECT_BATCH_MISMATCH',
        title: `Tổng các đợt thanh toán của ${project.code} lệch quỹ công trình`,
        detail: `Tổng các đợt là ${batchSum.toLocaleString('vi-VN')} đ, khác quỹ công trình ${project.allocatedBudget.toLocaleString('vi-VN')} đ.`,
        suggestion: 'Chạy lại Rải chi phí cho công trình hoặc cập nhật quỹ công trình khớp tổng các đợt.',
        projectId: project.id,
      });
    }

    for (const batch of project.batches) {
      // Critical tax audit rule: Acceptance date MUST be <= output invoice date
      if (project.outputInvoiceDate && batch.acceptanceDate > project.outputInvoiceDate) {
        alerts.push({
          id: `risk-acc-inv-${batch.id}`,
          severity: 'ERROR',
          code: 'ERR_ACCEPTANCE_AFTER_INVOICE',
          title: `Nghiệm thu sau ngày xuất hóa đơn đầu ra (${project.code} - Đợt ${batch.batchNumber})`,
          detail: `Ngày Biên bản nghiệm thu (${batch.acceptanceDate}) muộn hơn ngày xuất hóa đơn cho Chủ đầu tư (${project.outputInvoiceDate}). Cơ quan thuế sẽ loại chi phí này do nghiệm thu sau thời điểm ghi nhận doanh thu.`,
          suggestion: `Chỉnh ngày nghiệm thu đợt ${batch.batchNumber} nhỏ hơn hoặc bằng ${project.outputInvoiceDate}.`,
          projectId: project.id,
          batchId: batch.id,
        });
      }

      // Check work items sum vs batch budget
      const workItemsSum = batch.workItems.reduce((s, wi) => s + Math.round(wi.amount), 0);
      if (workItemsSum !== Math.round(batch.budgetAmount)) {
        alerts.push({
          id: `risk-wi-sum-${batch.id}`,
          severity: 'ERROR',
          code: 'ERR_WORKITEM_MISMATCH',
          title: `Khối lượng nghiệm thu lệch bảng lương (${project.code} - Đợt ${batch.batchNumber})`,
          detail: `Tổng bảng khối lượng nghiệm thu là ${workItemsSum.toLocaleString('vi-VN')} đ, lệch ${Math.abs(workItemsSum - batch.budgetAmount).toLocaleString('vi-VN')} đ so với bảng thanh toán khoán (${batch.budgetAmount.toLocaleString('vi-VN')} đ).`,
          suggestion: 'Mở chi tiết đợt thanh toán và nhấn "Cân bằng hạng mục theo quỹ đợt" để khớp 100%.',
          projectId: project.id,
          batchId: batch.id,
        });
      }

      // Check allocations sum vs batch budget
      const allocSum = batch.workerAllocations.reduce((s, a) => s + Math.round(a.grossAmount), 0);
      if (allocSum !== Math.round(batch.budgetAmount)) {
        alerts.push({
          id: `risk-alloc-sum-${batch.id}`,
          severity: 'ERROR',
          code: 'ERR_ALLOCATION_MISMATCH',
          title: `Tổng bảng thanh toán công nhân lệch quỹ đợt (${project.code} - Đợt ${batch.batchNumber})`,
          detail: `Tổng cột thu nhập công nhân (${allocSum.toLocaleString('vi-VN')} đ) không khớp quỹ đợt (${batch.budgetAmount.toLocaleString('vi-VN')} đ).`,
          suggestion: 'Cập nhật lại phân bổ công nhân hoặc chạy tự động rải chi phí.',
          projectId: project.id,
          batchId: batch.id,
        });
      }

      // Payment method & >= 20M VND transfer rule
      if (plan.paymentMethod === 'TIEN_MAT' && batch.netAmount >= 20_000_000) {
        alerts.push({
          id: `risk-cash-20m-${batch.id}`,
          severity: 'WARNING',
          code: 'WARN_CASH_PAYMENT_HIGH',
          title: `Chi tiền mặt đợt lớn ≥ 20 triệu (${project.code} - Đợt ${batch.batchNumber})`,
          detail: `Thực chi đợt này là ${batch.netAmount.toLocaleString('vi-VN')} đ bằng tiền mặt. Thanh tra thuế thường kiểm tra gắt gao tính có thực của chứng từ chi tiền mặt giá trị lớn.`,
          suggestion: 'Nên chuyển sang "Chuyển khoản Tổ trưởng" (kèm Giấy ủy quyền) hoặc "Chuyển khoản từng cá nhân" để có ủy nhiệm chi ngân hàng.',
          projectId: project.id,
          batchId: batch.id,
        });
      }

      if (
        plan.paymentMethod === 'CHUYEN_KHOAN_TO_TRUONG' &&
        leader &&
        (!leader.bankAccount || leader.bankAccount.trim().length < 6)
      ) {
        alerts.push({
          id: `risk-leader-bank-${batch.id}`,
          severity: 'WARNING',
          code: 'WARN_MISSING_LEADER_BANK',
          title: `Tổ trưởng ${leader.fullName} thiếu số tài khoản ngân hàng`,
          detail: `Phương thức chi trả đang chọn Chuyển khoản Tổ trưởng nhưng ${leader.fullName} (${project.code}) chưa khai báo số tài khoản.`,
          suggestion: 'Bổ sung số tài khoản và tên ngân hàng của Tổ trưởng trong mục Công nhân & Tổ đội.',
          workerId: leader.id,
        });
      }

      // Iterate worker allocations
      for (const alloc of batch.workerAllocations) {
        const w = workerMap.get(alloc.workerId);
        if (!w) continue;

        // Track dates for overlap
        if (!dateTracker.has(w.id)) dateTracker.set(w.id, new Map());
        const wDates = dateTracker.get(w.id)!;
        for (const iso of alloc.workDates) {
          if (!wDates.has(iso)) wDates.set(iso, []);
          wDates.get(iso)!.push({
            projectCode: project.code,
            batchNumber: batch.batchNumber,
            projectId: project.id,
            batchId: batch.id,
          });
        }

        // Accumulate annual stats
        if (!annualStats.has(w.id)) {
          annualStats.set(w.id, {
            grossTotal: 0,
            taxTotal: 0,
            usedCk08: false,
            monthlyDays: new Map(),
            rateOutliers: [],
          });
        }
        const st = annualStats.get(w.id)!;
        st.grossTotal += Math.round(alloc.grossAmount);
        st.taxTotal += Math.round(alloc.taxAmount);
        if (alloc.taxMethod === 'CAM_KET_08' && alloc.grossAmount >= 2_000_000) {
          st.usedCk08 = true;
        }
        for (const iso of alloc.workDates) {
          const ym = iso.slice(0, 7);
          st.monthlyDays.set(ym, (st.monthlyDays.get(ym) ?? 0) + 1);
        }
        const effectiveDays = alloc.workDates.length > 0 ? alloc.workDates.length : alloc.workDays;
        if (effectiveDays > 0 && alloc.grossAmount > 0) {
          const avgRate = Math.round(alloc.grossAmount / effectiveDays);
          if (avgRate < rateBounds.min || avgRate > rateBounds.max) {
            st.rateOutliers.push({
              projectCode: project.code,
              batchNumber: batch.batchNumber,
              avgRate,
            });
          }
        }

        // Check CK08 requires personal MST
        if (alloc.taxMethod === 'CAM_KET_08' && alloc.grossAmount >= 2_000_000 && w.mstCaNhan.trim().length < 10) {
          alerts.push({
            id: `risk-ck08-mst-${w.id}-${batch.id}`,
            severity: 'ERROR',
            code: 'ERR_CK08_NO_MST',
            title: `Công nhân ${w.fullName} làm Cam kết 08 nhưng thiếu MST cá nhân`,
            detail: `Theo TT 111/2013/TT-BTC, cá nhân chỉ được làm Cam kết 08/CK-TNCN khi ĐÃ CÓ mã số thuế tại thời điểm làm cam kết (${project.code} - Đợt ${batch.batchNumber}).`,
            suggestion: 'Bổ sung Mã số thuế cá nhân (10 hoặc 12 số) hoặc chuyển sang Khấu trừ 10% thuế TNCN.',
            workerId: w.id,
            batchId: batch.id,
          });
        }
      }
    }
  }

  // 2. Overlap date audit across all projects/batches
  for (const [workerId, dMap] of dateTracker.entries()) {
    const w = workerMap.get(workerId);
    const overlaps: string[] = [];
    for (const [iso, entries] of dMap.entries()) {
      if (entries.length > 1) {
        const where = entries.map((e) => `${e.projectCode}-Đ${e.batchNumber}`).join(' & ');
        overlaps.push(`${iso} (${where})`);
      }
    }
    if (overlaps.length > 0 && w) {
      alerts.push({
        id: `risk-overlap-${workerId}`,
        severity: 'ERROR',
        code: 'ERR_OVERLAP_DATE',
        title: `Trùng ngày chấm công: ${w.fullName} (${overlaps.length} ngày)`,
        detail: `Công nhân ${w.code} - ${w.fullName} xuất hiện đồng thời trên nhiều công trình/đợt trong cùng ngày: ${overlaps.slice(0, 4).join(', ')}${overlaps.length > 4 ? '...' : ''}. Đây là lỗi thanh tra thuế phát hiện đầu tiên khi lọc bảng công bằng Excel.`,
        suggestion: 'Nhấn "Tự động rải chi phí" để thuật toán xếp lịch chấm công tự động chống trùng 100% toàn năm.',
        workerId,
      });
    }
  }

  // 3. Annual PIT threshold (CK08) & BHXH continuous workdays check & CCCD validation
  for (const w of workers) {
    // CCCD validation
    if (w.isActive && !/^\d{12}$/.test(w.cccd.trim())) {
      alerts.push({
        id: `risk-cccd-${w.id}`,
        severity: 'WARNING',
        code: 'WARN_INVALID_CCCD',
        title: `Số CCCD chưa đúng chuẩn 12 số: ${w.fullName}`,
        detail: `Công nhân ${w.code} - ${w.fullName} đang có số CCCD "${w.cccd || '(trống)'}". Hồ sơ quyết toán TNCN 05-2BK yêu cầu CCCD 12 số chính xác.`,
        suggestion: 'Cập nhật lại số CCCD 12 số hoặc dùng tính năng Quét ảnh CCCD tự động.',
        workerId: w.id,
      });
    }

    // Base daily rate benchmark check per industry mode
    if (
      w.isActive &&
      (w.baseDailyRate < rateBounds.min || w.baseDailyRate > rateBounds.max)
    ) {
      alerts.push({
        id: `risk-base-rate-${w.id}`,
        severity: 'WARNING',
        code: 'WARN_DAILY_RATE_OUT_OF_RANGE',
        title: `Đơn giá ngày công nền ngoài khung ${labels.isInstallation ? 'lắp đặt' : 'xây dựng'}: ${w.fullName}`,
        detail: `${w.code} - ${w.fullName} có đơn giá công nền ${w.baseDailyRate.toLocaleString('vi-VN')} đ/công, nằm ngoài khung tham chiếu ngành ${labels.modeName} (${rateBounds.min.toLocaleString('vi-VN')} đ – ${rateBounds.max.toLocaleString('vi-VN')} đ/công).`,
        suggestion: `Điều chỉnh đơn giá ngày công về khung ${rateBounds.min.toLocaleString('vi-VN')} – ${rateBounds.max.toLocaleString('vi-VN')} đ/công hoặc lưu giải trình tay nghề kỹ thuật cao.`,
        workerId: w.id,
      });
    }

    const st = annualStats.get(w.id);
    if (!st) continue;

    // Effective average daily rate in batches outside industry benchmark
    if (st.rateOutliers.length > 0) {
      const sample = st.rateOutliers
        .slice(0, 3)
        .map((o) => `${o.projectCode}-Đ${o.batchNumber}: ${o.avgRate.toLocaleString('vi-VN')} đ/công`)
        .join('; ');
      alerts.push({
        id: `risk-eff-rate-${w.id}`,
        severity: 'WARNING',
        code: 'WARN_DAILY_RATE_OUT_OF_RANGE',
        title: `Đơn giá bình quân/công ngoài khung chuẩn (${st.rateOutliers.length} đợt): ${w.fullName}`,
        detail: `Thu nhập chia số ngày công thực tế của ${w.fullName} nằm ngoài ngưỡng hợp lý ${rateBounds.min.toLocaleString('vi-VN')} đ – ${rateBounds.max.toLocaleString('vi-VN')} đ/công (${sample}${st.rateOutliers.length > 3 ? '...' : ''}).`,
        suggestion: 'Bổ sung thêm nhân sự tham gia hoặc tăng/giảm số ngày công trong đợt để đơn giá bình quân nằm trong khung tham chiếu ngành.',
        workerId: w.id,
      });
    }

    // CK08 over annual pit deduction threshold
    if (st.usedCk08 && st.grossTotal > company.pitDeductionAnnual) {
      alerts.push({
        id: `risk-ck08-cap-${w.id}`,
        severity: 'ERROR',
        code: 'ERR_CK08_OVER_THRESHOLD',
        title: `${w.fullName} vượt ngưỡng miễn thuế Cam kết 08 (${company.fiscalYear})`,
        detail: `Tổng thu nhập năm ${company.fiscalYear} của ${w.fullName} là ${st.grossTotal.toLocaleString('vi-VN')} đ, vượt mức giảm trừ gia cảnh bản thân ${company.pitDeductionAnnual.toLocaleString('vi-VN')} đ/năm. Cam kết 08/CK-TNCN sẽ bị vô hiệu và truy thu 10% thuế TNCN.`,
        suggestion: 'Chuyển các đợt chi trả của công nhân này sang Khấu trừ 10% hoặc bổ sung thêm nhân sự để chia giãn quỹ khoán.',
        workerId: w.id,
      });
    }

    // BHXH continuous workdays warning (>= 14 days/month for >= 2 consecutive months)
    const highMonths = Array.from(st.monthlyDays.entries())
      .filter(([, days]) => days >= 14)
      .map(([ym]) => ym)
      .sort();

    let consecutiveHigh = 0;
    let maxConsecutive = 0;
    for (let i = 0; i < highMonths.length; i++) {
      if (i === 0) {
        consecutiveHigh = 1;
      } else {
        const [py, pm] = highMonths[i - 1].split('-').map(Number);
        const [cy, cm] = highMonths[i].split('-').map(Number);
        const diffMonths = (cy - py) * 12 + (cm - pm);
        consecutiveHigh = diffMonths === 1 ? consecutiveHigh + 1 : 1;
      }
      if (consecutiveHigh > maxConsecutive) maxConsecutive = consecutiveHigh;
    }

    if (maxConsecutive >= 2) {
      alerts.push({
        id: `risk-bhxh-${w.id}`,
        severity: 'WARNING',
        code: 'WARN_BHXH_CONTINUOUS',
        title: `Cảnh báo rủi ro BHXH bắt buộc: ${w.fullName}`,
        detail: `${w.code} - ${w.fullName} có ${maxConsecutive} tháng liên tiếp chấm công ≥ 14 ngày/tháng (${highMonths.join(', ')}). Cơ quan BHXH có thể đánh giá bản chất là hợp đồng lao động thường xuyên từ 1 tháng trở lên và truy thu BHXH.`,
        suggestion: 'Bật chế độ "An toàn BHXH (≤ 13 công/tháng)" khi rải chi phí hoặc luân phiên nhân sự giữa các đợt thi công.',
        workerId: w.id,
      });
    }

    // Over 26 days/month check
    for (const [ym, days] of st.monthlyDays.entries()) {
      if (days > 26) {
        alerts.push({
          id: `risk-over26-${w.id}-${ym}`,
          severity: 'WARNING',
          code: 'WARN_OVER_26_DAYS',
          title: `Chấm công vượt 26 ngày/tháng: ${w.fullName} (${ym})`,
          detail: `${w.fullName} đang được chấm ${days} công trong tháng ${ym}, vượt chuẩn 26 ngày công/tháng theo Bộ luật Lao động (cần hồ sơ tăng ca nếu làm thêm).`,
          suggestion: 'Giảm số ngày công trong tháng hoặc rải lại chi phí với giới hạn tối đa 24 ngày/tháng.',
          workerId: w.id,
        });
      }
    }
  }

  // Sort: ERROR first, then WARNING, then INFO
  const order = { ERROR: 0, WARNING: 1, INFO: 2 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);
  return alerts;
}

/**
 * Helper summary metrics for Dashboard & 05-2BK-QTT report
 */
export interface WorkerAnnualSummary {
  worker: Worker;
  totalDays: number;
  totalGross: number;
  totalTax: number;
  totalNet: number;
  batchesCount: number;
  usedCk08: boolean;
  exceedsPitCap: boolean;
  maxDaysInSingleMonth: number;
  projectCodes: string[];
}

export function computeWorkerAnnualSummaries(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot
): WorkerAnnualSummary[] {
  const map = new Map<
    string,
    {
      days: number;
      gross: number;
      tax: number;
      net: number;
      batches: number;
      usedCk08: boolean;
      monthly: Map<string, number>;
      projects: Set<string>;
    }
  >();

  for (const w of workers) {
    map.set(w.id, {
      days: 0,
      gross: 0,
      tax: 0,
      net: 0,
      batches: 0,
      usedCk08: false,
      monthly: new Map(),
      projects: new Set(),
    });
  }

  for (const p of plan.projects) {
    for (const b of p.batches) {
      for (const a of b.workerAllocations) {
        const entry = map.get(a.workerId);
        if (!entry) continue;
        entry.days += a.workDays;
        entry.gross += Math.round(a.grossAmount);
        entry.tax += Math.round(a.taxAmount);
        entry.net += Math.round(a.netAmount);
        entry.batches += 1;
        if (a.taxMethod === 'CAM_KET_08' && a.grossAmount >= 2_000_000) {
          entry.usedCk08 = true;
        }
        entry.projects.add(p.code);
        for (const iso of a.workDates) {
          const ym = iso.slice(0, 7);
          entry.monthly.set(ym, (entry.monthly.get(ym) ?? 0) + 1);
        }
      }
    }
  }

  return workers.map((w) => {
    const st = map.get(w.id)!;
    let maxMonth = 0;
    for (const v of st.monthly.values()) {
      if (v > maxMonth) maxMonth = v;
    }
    return {
      worker: w,
      totalDays: st.days,
      totalGross: st.gross,
      totalTax: st.tax,
      totalNet: st.net,
      batchesCount: st.batches,
      usedCk08: st.usedCk08,
      exceedsPitCap: st.gross > company.pitDeductionAnnual,
      maxDaysInSingleMonth: maxMonth,
      projectCodes: Array.from(st.projects),
    };
  });
}
