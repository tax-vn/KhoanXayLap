import { AllocationStyle, Company, ExpenseAccount, IndustryMode, WorkerRole } from '../types/schema';

export const DAILY_RATE_BOUNDS: Record<IndustryMode, { min: number; max: number }> = {
  XAY_DUNG: { min: 300_000, max: 650_000 },
  LAP_DAT: { min: 400_000, max: 850_000 },
};

export function resolveIndustryMode(company?: Pick<Company, 'industryMode'> | null): IndustryMode {
  return company?.industryMode === 'LAP_DAT' ? 'LAP_DAT' : 'XAY_DUNG';
}

export function resolveAllocationStyle(
  company?: Pick<Company, 'allocationStyle'> | null
): AllocationStyle {
  return company?.allocationStyle === 'DON_HANG_NGAN_NGAY'
    ? 'DON_HANG_NGAN_NGAY'
    : 'CONG_TRINH_DAI_NGAY';
}

export function resolveExpenseAccount(
  company?: Pick<Company, 'expenseAccount'> | null
): ExpenseAccount {
  return company?.expenseAccount === '641' ? '641' : '154';
}

export function getDailyRateRange(mode: IndustryMode = 'XAY_DUNG'): { min: number; max: number } {
  return DAILY_RATE_BOUNDS[mode] ?? DAILY_RATE_BOUNDS.XAY_DUNG;
}

export function getRoleLabel(role: WorkerRole, mode: IndustryMode = 'XAY_DUNG'): string {
  if (mode === 'LAP_DAT') {
    switch (role) {
      case 'TO_TRUONG':
        return 'Tổ trưởng kỹ thuật';
      case 'THO_CHINH':
        return 'Kỹ thuật viên chính';
      case 'THO_PHU':
        return 'Phụ kỹ thuật';
    }
  }
  switch (role) {
    case 'TO_TRUONG':
      return 'Tổ trưởng';
    case 'THO_CHINH':
      return 'Thợ chính';
    case 'THO_PHU':
      return 'Thợ phụ';
  }
}

export function getRoleShortLabel(role: WorkerRole, mode: IndustryMode = 'XAY_DUNG'): string {
  if (mode === 'LAP_DAT') {
    switch (role) {
      case 'TO_TRUONG':
        return 'Tổ trưởng KT';
      case 'THO_CHINH':
        return 'KTV chính';
      case 'THO_PHU':
        return 'Phụ KT';
    }
  }
  return getRoleLabel(role, 'XAY_DUNG');
}

export function getRoleDefaults(
  role: WorkerRole,
  mode: IndustryMode = 'XAY_DUNG'
): { rate: number; weight: number } {
  if (mode === 'LAP_DAT') {
    switch (role) {
      case 'TO_TRUONG':
        return { rate: 750_000, weight: 1.35 };
      case 'THO_CHINH':
        return { rate: 620_000, weight: 1.1 };
      case 'THO_PHU':
        return { rate: 450_000, weight: 0.85 };
    }
  }
  switch (role) {
    case 'TO_TRUONG':
      return { rate: 600_000, weight: 1.35 };
    case 'THO_CHINH':
      return { rate: 500_000, weight: 1.1 };
    case 'THO_PHU':
      return { rate: 380_000, weight: 0.85 };
  }
}

export interface IndustryLabels {
  mode: IndustryMode;
  allocationStyle: AllocationStyle;
  isInstallation: boolean;
  isShortOrders: boolean;
  modeName: string;
  entitySingular: string;
  entityPlural: string;
  entityCodePrefix: string;
  entityCodeLabel: string;
  entityLocationLabel: string;
  supervisorLabel: string;
  supervisorShort: string;
  leaderLabel: string;
  crewLabel: string;
  workerPlural: string;
  contractTitle: string;
  frameworkContractTitle: string;
  taskOrderTitle: string;
  acceptanceTitle: string;
  liquidationTitle: string;
  workVerb: string;
  invoiceDateLabel: string;
}

export function getIndustryLabels(
  mode: IndustryMode = 'XAY_DUNG',
  allocationStyle: AllocationStyle = 'CONG_TRINH_DAI_NGAY'
): IndustryLabels {
  const isInstallation = mode === 'LAP_DAT';
  const isShortOrders = allocationStyle === 'DON_HANG_NGAN_NGAY';

  if (isInstallation) {
    return {
      mode,
      allocationStyle,
      isInstallation: true,
      isShortOrders,
      modeName: 'Lắp đặt thiết bị / Cơ điện / Hệ thống',
      entitySingular: isShortOrders ? 'Đơn hàng lắp đặt' : 'Công trình lắp đặt',
      entityPlural: isShortOrders ? 'Đơn hàng lắp đặt' : 'Công trình lắp đặt',
      entityCodePrefix: isShortOrders ? 'DH' : 'LD',
      entityCodeLabel: isShortOrders ? 'Mã ĐH' : 'Mã CT',
      entityLocationLabel: 'Địa điểm lắp đặt / Khách hàng',
      supervisorLabel: 'Phụ trách kỹ thuật / Giám sát lắp đặt',
      supervisorShort: 'PTKT',
      leaderLabel: 'Tổ trưởng kỹ thuật',
      crewLabel: 'tổ kỹ thuật lắp đặt',
      workerPlural: 'Kỹ thuật viên & Tổ lắp đặt',
      contractTitle: isShortOrders
        ? 'HỢP ĐỒNG NGUYÊN TẮC GIAO KHOÁN LẮP ĐẶT'
        : 'HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG LẮP ĐẶT',
      frameworkContractTitle: 'HỢP ĐỒNG NGUYÊN TẮC GIAO KHOÁN LẮP ĐẶT',
      taskOrderTitle: 'PHỤ LỤC HỢP ĐỒNG / PHIẾU GIAO VIỆC LẮP ĐẶT',
      acceptanceTitle: 'BIÊN BẢN NGHIỆM THU LẮP ĐẶT, CHẠY THỬ VÀ BÀN GIAO',
      liquidationTitle: isShortOrders
        ? 'BIÊN BẢN THANH LÝ PHIẾU GIAO VIỆC & XÁC NHẬN CÔNG NỢ LẮP ĐẶT'
        : 'BIÊN BẢN THANH LÝ HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG LẮP ĐẶT',
      workVerb: 'lắp đặt, đấu nối và chạy thử',
      invoiceDateLabel: isShortOrders
        ? 'Ngày giao hàng / xuất HĐ đầu ra'
        : 'Ngày xuất hóa đơn đầu ra',
    };
  }

  return {
    mode,
    allocationStyle,
    isInstallation: false,
    isShortOrders,
    modeName: 'Xây dựng & Thi công công trình',
    entitySingular: isShortOrders ? 'Đơn hàng thi công' : 'Công trình',
    entityPlural: isShortOrders ? 'Đơn hàng thi công' : 'Công trình',
    entityCodePrefix: isShortOrders ? 'DH' : 'CT',
    entityCodeLabel: isShortOrders ? 'Mã ĐH' : 'Mã CT',
    entityLocationLabel: 'Địa điểm thi công',
    supervisorLabel: 'Chỉ huy trưởng công trường',
    supervisorShort: 'CHT',
    leaderLabel: 'Tổ trưởng',
    crewLabel: 'tổ đội nhân công',
    workerPlural: 'Công nhân & Tổ đội',
    contractTitle: 'HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG XÂY DỰNG',
    frameworkContractTitle: 'HỢP ĐỒNG NGUYÊN TẮC GIAO KHOÁN NHÂN CÔNG',
    taskOrderTitle: 'PHỤ LỤC HỢP ĐỒNG / PHIẾU GIAO VIỆC',
    acceptanceTitle: 'BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG HOÀN THÀNH',
    liquidationTitle: 'BIÊN BẢN THANH LÝ HỢP ĐỒNG GIAO KHOÁN NHÂN CÔNG',
    workVerb: 'thi công xây lắp',
    invoiceDateLabel: 'Ngày xuất hóa đơn đầu ra',
  };
}
