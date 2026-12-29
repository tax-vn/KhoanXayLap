export type WorkerRole = 'TO_TRUONG' | 'THO_CHINH' | 'THO_PHU';
export type TaxMethod = 'KHAU_TRU_10' | 'CAM_KET_08';
export type PaymentMethod = 'CHUYEN_KHOAN_CA_NHAN' | 'CHUYEN_KHOAN_TO_TRUONG' | 'TIEN_MAT';
export type AccountingStandard = 'TT133' | 'TT99';
export type IndustryMode = 'XAY_DUNG' | 'LAP_DAT';
export type AllocationStyle = 'CONG_TRINH_DAI_NGAY' | 'DON_HANG_NGAN_NGAY';
export type ExpenseAccount = '154' | '641';

export interface Company {
  id: string;
  mst: string;
  name: string;
  address: string;
  representative: string;
  repTitle: string; // mặc định: "Giám đốc"
  bankAccount: string;
  bankName: string;
  fiscalYear: number; // VD: 2026
  pitDeductionAnnual: number; // Mặc định 186000000 cho 2026 (có thể chỉnh thành 132000000 cho năm cũ)
  accountingStandard?: AccountingStandard; // Mặc định: TT133 (SME) hoặc TT99 (thay thế TT200 từ 2026)
  industryMode?: IndustryMode; // Mặc định: XAY_DUNG | LAP_DAT (Lắp đặt thiết bị / Cơ điện / Hệ thống)
  allocationStyle?: AllocationStyle; // CONG_TRINH_DAI_NGAY (3-4 dự án) | DON_HANG_NGAN_NGAY (8-24 đơn hàng ngắn ngày)
  expenseAccount?: ExpenseAccount; // TK 154 (SXKD dở dang) | TK 641 (Chi phí bán hàng — lắp đặt kèm bán thiết bị)
}

export interface Worker {
  id: string;
  companyId: string;
  code: string; // NV01, NV02...
  fullName: string;
  role: WorkerRole;
  cccd: string;
  cccdIssueDate: string;
  cccdIssuePlace: string;
  mstCaNhan: string;
  address: string;
  bankAccount?: string;
  bankName?: string;
  baseDailyRate: number; // VD: Tổ trưởng 600k, Thợ chính 500k, Thợ phụ 380k
  weightFactor: number;  // Hệ số chia khoán: Tổ trưởng 1.35, Thợ chính 1.1, Thợ phụ 0.85
  isActive: boolean;
}

export interface WorkItem {
  id: string;
  name: string;        // VD: Xây tường gạch ống dày 100
  unit: string;        // m2, m3, md, gói
  quantity: number;
  unitPrice: number;
  amount: number;      // quantity * unitPrice
}

export interface WorkerBatchAllocation {
  workerId: string;
  workDays: number;
  workDates: string[];     // Danh sách ngày đi làm thực tế YYYY-MM-DD (không trùng)
  grossAmount: number;     // Thu nhập khoán trước thuế
  taxMethod: TaxMethod;
  taxAmount: number;       // 0 nếu Cam kết 08 hợp lệ hoặc < 2tr, ngược lại ROUND(gross * 0.1)
  netAmount: number;
}

export interface ProjectBatch {
  id: string;
  projectId: string;
  batchNumber: number;
  month: number;           // 1..12
  startDate: string;       // YYYY-MM-DD
  endDate: string;         // YYYY-MM-DD
  acceptanceDate: string;  // Ngày Biên bản nghiệm thu (<= invoiceDate)
  paymentDate: string;     // Ngày chi trả
  description: string;
  budgetAmount: number;    // Tổng chi phí khoán của đợt
  taxAmount: number;       // Tổng thuế TNCN 10% (nếu có)
  netAmount: number;       // Thực chi
  workItems: WorkItem[];
  workerAllocations: WorkerBatchAllocation[];
}

export interface ConstructionProject {
  id: string;
  companyId: string;
  code: string;            // CT01, CT02...
  name: string;
  location: string;
  contractNumber: string;  // VD: 01/2026/HĐGKNC-CT01
  contractDate: string;
  startDate: string;
  endDate: string;
  outputInvoiceDate: string; // Ngày xuất hóa đơn đầu ra cho Chủ đầu tư (mốc khóa nghiệm thu)
  allocatedBudget: number;   // Quỹ nhân công phân bổ cho công trình này
  siteManager: string;       // Chỉ huy trưởng công trường
  teamLeaderId: string;      // workerId của Tổ trưởng đại diện ký
  batches: ProjectBatch[];
}

export interface RiskAlert {
  id: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  code: string;
  title: string;
  detail: string;
  suggestion: string;
  projectId?: string;
  batchId?: string;
  workerId?: string;
}

export interface FiscalPlanSnapshot {
  id: string;
  companyId: string;
  fiscalYear: number;
  targetAnnualBudget: number;
  defaultTaxMethod: TaxMethod;
  paymentMethod: PaymentMethod;
  isLocked: boolean;
  lockedAt?: string;
  projects: ConstructionProject[];
  risks: RiskAlert[];
}

export interface WorkspaceStore {
  version: number;
  activeCompanyId: string;
  companies: Company[];
  workersByCompany: Record<string, Worker[]>;
  plansByCompany: Record<string, FiscalPlanSnapshot>;
  updatedAt: string;
}

export interface WorkItemTemplate {
  id: string;
  category:
    | 'PHAN_THO'
    | 'HOAN_THIEN'
    | 'MEP'
    | 'HA_TANG'
    | 'CAI_TAO'
    | 'CO_KHI'
    | 'TU_DIEN'
    | 'DAY_ONG'
    | 'CHAY_THU'
    | 'BAO_TRI';
  name: string;
  unit: string;
  unitPrice: number;
}
