import ExcelJS from 'exceljs';
import {
  ConstructionProject,
  Worker,
  WorkerRole,
} from '../types/schema';
import { makeId } from '../engine/deterministicEngine';

const FONT_NAME = 'Times New Roman';
const MONEY_FMT = '#,##0';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF334155' } },
  left: { style: 'thin', color: { argb: 'FF334155' } },
  bottom: { style: 'thin', color: { argb: 'FF334155' } },
  right: { style: 'thin', color: { argb: 'FF334155' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E8F0' },
};

const ROLE_DEFAULTS: Record<WorkerRole, { rate: number; weight: number }> = {
  TO_TRUONG: { rate: 600_000, weight: 1.35 },
  THO_CHINH: { rate: 500_000, weight: 1.1 },
  THO_PHU: { rate: 380_000, weight: 0.85 },
};

function styleHeader(row: ExcelJS.Row) {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function styleDataRow(row: ExcelJS.Row, moneyCols: number[] = []) {
  row.height = 22;
  row.eachCell((cell, colNum) => {
    cell.font = { name: FONT_NAME, size: 11 };
    cell.border = THIN_BORDER;
    if (moneyCols.includes(colNum)) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    }
  });
}

async function toXlsxBlob(wb: ExcelJS.Workbook): Promise<Blob> {
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Normalize Excel cell value to plain string
 */
function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (val instanceof Date) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return cellToString(val.result as ExcelJS.CellValue);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
  }
  return String(val).trim();
}

/**
 * Parse Vietnamese date strings (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD) or Excel Date object -> YYYY-MM-DD
 */
function parseExcelDate(val: ExcelJS.CellValue, fallback: string): string {
  if (val instanceof Date && !isNaN(val.getTime())) {
    // Handle local vs UTC offset safely by adding 12 hours when hours near 0/23
    const d = new Date(val.getTime() + 12 * 3600 * 1000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = cellToString(val);
  if (!s) return fallback;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const vnMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vnMatch) {
    return `${vnMatch[3]}-${vnMatch[2].padStart(2, '0')}-${vnMatch[1].padStart(2, '0')}`;
  }
  return fallback;
}

function parseExcelNumber(val: ExcelJS.CellValue, fallback = 0): number {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (val && typeof val === 'object' && 'result' in val && typeof val.result === 'number') {
    return val.result;
  }
  const raw = cellToString(val);
  if (!raw) return fallback;
  // Support Vietnamese thousand separators (1.000.000 or 1,000,000) and decimals
  const cleaned = raw.replace(/\s+/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, '')) || fallback;
  }
  if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/,/g, '')) || fallback;
  }
  const normalized = cleaned.replace(/,/g, '');
  const n = Number(normalized);
  return isNaN(n) ? fallback : n;
}

function parseWorkerRole(raw: string): WorkerRole {
  const s = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .trim();
  if (s.includes('TRUONG') || s === 'TT') return 'TO_TRUONG';
  if (s.includes('PHU') || s === 'TP') return 'THO_PHU';
  return 'THO_CHINH';
}

function normalizeHeaderText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ============================================================================
// 1. TEMPLATE & PARSER: CÔNG NHÂN & TỔ ĐỘI
// ============================================================================

export async function generateWorkerImportTemplateXlsx(): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'XAYLAP-KHOAN PRO';

  const ws = wb.addWorksheet('Mau_Cong_Nhan');
  ws.mergeCells('A1:L1');
  ws.getCell('A1').value = 'MẪU NHẬP KHẨU DANH SÁCH CÔNG NHÂN & TỔ ĐỘI (XAYLAP-KHOAN PRO)';
  ws.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 26;

  ws.mergeCells('A2:L2');
  ws.getCell('A2').value = 'Lưu ý: Cột có dấu (*) là bắt buộc. Vai trò nhập: TO_TRUONG, THO_CHINH hoặc THO_PHU (hoặc gõ Tiếng Việt: Tổ trưởng, Thợ chính, Thợ phụ).';
  ws.getCell('A2').font = { name: FONT_NAME, size: 10, italic: true, color: { argb: 'FF475569' } };
  ws.getCell('A2').alignment = { horizontal: 'center' };

  const headerRow = ws.getRow(3);
  headerRow.values = [
    'Mã NV',
    'Họ và tên (*)',
    'Vai trò',
    'Số CCCD (12 số)',
    'Ngày cấp CCCD',
    'Nơi cấp CCCD',
    'MST cá nhân',
    'Địa chỉ thường trú',
    'Số tài khoản',
    'Ngân hàng',
    'Đơn giá ngày (đ)',
    'Hệ số khoán',
  ];
  styleHeader(headerRow);

  [10, 24, 14, 16, 15, 26, 15, 34, 18, 22, 16, 13].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  // Format CCCD, MST, Bank Account as text so Excel doesn't strip leading zeros
  ws.getColumn(4).numFmt = '@';
  ws.getColumn(7).numFmt = '@';
  ws.getColumn(9).numFmt = '@';

  const examples = [
    ['NV21', 'Nguyễn Văn Thành', 'TO_TRUONG', '034086005412', '15/08/2021', 'Cục Cảnh sát QLHC về TTXH', '8451209348', 'Xã Vũ Thư, Huyện Vũ Thư, Tỉnh Thái Bình', '190345678901', 'Techcombank - CN Thái Bình', 600000, 1.35],
    ['NV22', 'Trần Minh Đức', 'THO_CHINH', '036091008234', '20/03/2022', 'Cục Cảnh sát QLHC về TTXH', '8612390451', 'Xã Giao Thủy, Huyện Giao Thủy, Tỉnh Nam Định', '0021000881234', 'Vietcombank - CN Nam Định', 500000, 1.1],
    ['NV23', 'Lê Văn Hòa', 'THO_PHU', '038095011902', '10/06/2022', 'Cục Cảnh sát QLHC về TTXH', '8823410982', 'Xã Quảng Xương, Huyện Quảng Xương, Tỉnh Thanh Hóa', '', '', 380000, 0.85],
  ];

  examples.forEach((vals, idx) => {
    const r = ws.getRow(4 + idx);
    r.values = vals;
    styleDataRow(r, [11]);
    r.getCell(12).numFmt = '0.00';
    r.getCell(12).alignment = { horizontal: 'right', vertical: 'middle' };
  });

  const wsGuide = wb.addWorksheet('Huong_Dan');
  wsGuide.getColumn(1).width = 28;
  wsGuide.getColumn(2).width = 72;
  const gRows = [
    ['Cột dữ liệu', 'Hướng dẫn nhập chuẩn'],
    ['Mã NV', 'Để trống hệ thống tự sinh NV01, NV02... Nếu trùng Mã NV hoặc Số CCCD có thể chọn chế độ cập nhật.'],
    ['Họ và tên (*)', 'Bắt buộc nhập. Gõ tiếng Việt có dấu đầy đủ (VD: Nguyễn Văn An).'],
    ['Vai trò', 'Nhập TO_TRUONG (Tổ trưởng), THO_CHINH (Thợ chính), hoặc THO_PHU (Thợ phụ). Mặc định là Thợ chính.'],
    ['Số CCCD (12 số)', 'Nên định dạng ô dạng Text để không mất số 0 ở đầu (VD: 034085004129).'],
    ['Ngày cấp CCCD', 'Hỗ trợ cả DD/MM/YYYY (VD: 15/08/2021) hoặc YYYY-MM-DD (2021-08-15).'],
    ['MST cá nhân', '10 hoặc 12 chữ số. Bắt buộc phải có nếu công nhân làm Cam kết 08/CK-TNCN.'],
    ['Đơn giá ngày / Hệ số', 'Nếu để trống, hệ thống tự điền theo vai trò (Tổ trưởng 600k/1.35, Thợ chính 500k/1.10, Thợ phụ 380k/0.85).'],
  ];
  gRows.forEach((rowVals, idx) => {
    const r = wsGuide.getRow(idx + 1);
    r.values = rowVals;
    if (idx === 0) styleHeader(r);
    else styleDataRow(r);
  });

  return toXlsxBlob(wb);
}

export interface ParsedWorkersResult {
  workers: Worker[];
  warnings: string[];
}

export async function parseWorkersExcel(
  file: File,
  companyId: string,
  existingCount: number
): Promise<ParsedWorkersResult> {
  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws =
    wb.getWorksheet('Mau_Cong_Nhan') ||
    wb.getWorksheet('Danh_Sach_Cong_Nhan') ||
    wb.worksheets[0];

  if (!ws) {
    throw new Error('File Excel không có trang tính (sheet) nào.');
  }

  // Locate header row (scan first 10 rows for "ho va ten" or "ho ten")
  let headerRowNum = -1;
  const colMap: Record<string, number> = {};

  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const found: Record<string, number> = {};
    row.eachCell((cell, colNum) => {
      const h = normalizeHeaderText(cellToString(cell.value));
      if (!h) return;
      if (h.includes('ma nv') || h === 'ma' || h.includes('ma nhan')) found.code = colNum;
      else if (h.includes('ho va ten') || h.includes('ho ten') || h === 'ten') found.fullName = colNum;
      else if (h.includes('vai tro') || h.includes('chuc vu')) found.role = colNum;
      else if (h.includes('so cccd') || h === 'cccd' || h.includes('cmnd')) found.cccd = colNum;
      else if (h.includes('ngay cap')) found.cccdIssueDate = colNum;
      else if (h.includes('noi cap')) found.cccdIssuePlace = colNum;
      else if (h.includes('mst') || h.includes('ma so thue')) found.mstCaNhan = colNum;
      else if (h.includes('dia chi') || h.includes('thuong tru')) found.address = colNum;
      else if (h.includes('so tai khoan') || h.includes('stk') || h === 'tai khoan') found.bankAccount = colNum;
      else if (h.includes('ngan hang')) found.bankName = colNum;
      else if (h.includes('don gia')) found.baseDailyRate = colNum;
      else if (h.includes('he so')) found.weightFactor = colNum;
    });
    if (found.fullName) {
      headerRowNum = r;
      Object.assign(colMap, found);
      break;
    }
  }

  if (headerRowNum === -1) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chứa cột "Họ và tên". Vui lòng tải file mẫu Excel chuẩn và nhập theo mẫu.'
    );
  }

  const workers: Worker[] = [];
  const warnings: string[] = [];

  for (let r = headerRowNum + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const fullName = cellToString(row.getCell(colMap.fullName).value);
    if (!fullName) continue;

    const rawRole = colMap.role ? cellToString(row.getCell(colMap.role).value) : '';
    const role = parseWorkerRole(rawRole);
    const def = ROLE_DEFAULTS[role];

    const rawCode = colMap.code ? cellToString(row.getCell(colMap.code).value) : '';
    const code = rawCode || `NV${String(existingCount + workers.length + 1).padStart(2, '0')}`;

    const cccd = colMap.cccd ? cellToString(row.getCell(colMap.cccd).value).replace(/\D/g, '') : '';
    const cccdIssueDate = colMap.cccdIssueDate
      ? parseExcelDate(row.getCell(colMap.cccdIssueDate).value, '2022-01-15')
      : '2022-01-15';
    const cccdIssuePlace =
      (colMap.cccdIssuePlace ? cellToString(row.getCell(colMap.cccdIssuePlace).value) : '') ||
      'Cục Cảnh sát QLHC về TTXH';
    const mstCaNhan = colMap.mstCaNhan
      ? cellToString(row.getCell(colMap.mstCaNhan).value).replace(/\D/g, '')
      : '';
    const address = colMap.address ? cellToString(row.getCell(colMap.address).value) : '';
    const bankAccount = colMap.bankAccount ? cellToString(row.getCell(colMap.bankAccount).value) : '';
    const bankName = colMap.bankName ? cellToString(row.getCell(colMap.bankName).value) : '';
    const baseDailyRate = colMap.baseDailyRate
      ? parseExcelNumber(row.getCell(colMap.baseDailyRate).value, def.rate) || def.rate
      : def.rate;
    const weightFactor = colMap.weightFactor
      ? parseExcelNumber(row.getCell(colMap.weightFactor).value, def.weight) || def.weight
      : def.weight;

    if (cccd && cccd.length !== 12) {
      warnings.push(`Dòng ${r} (${fullName}): Số CCCD "${cccd}" chưa đủ 12 chữ số.`);
    }

    workers.push({
      id: makeId('w'),
      companyId,
      code,
      fullName,
      role,
      cccd,
      cccdIssueDate,
      cccdIssuePlace,
      mstCaNhan,
      address,
      bankAccount,
      bankName,
      baseDailyRate: Math.round(baseDailyRate),
      weightFactor: Number(weightFactor.toFixed(2)),
      isActive: true,
    });
  }

  if (workers.length === 0) {
    throw new Error('Không đọc được dòng công nhân hợp lệ nào từ file Excel.');
  }

  return { workers, warnings };
}

// ============================================================================
// 2. TEMPLATE & PARSER: CÔNG TRÌNH & HẠNG MỤC THI CÔNG
// ============================================================================

export async function generateProjectImportTemplateXlsx(fiscalYear: number): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'XAYLAP-KHOAN PRO';

  // Sheet 1: Mau_Cong_Trinh
  const wsProj = wb.addWorksheet('Mau_Cong_Trinh');
  wsProj.mergeCells('A1:K1');
  wsProj.getCell('A1').value = `MẪU NHẬP KHẨU CÔNG TRÌNH GIAO KHOÁN NĂM ${fiscalYear} (XAYLAP-KHOAN PRO)`;
  wsProj.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  wsProj.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsProj.getRow(1).height = 26;

  wsProj.mergeCells('A2:K2');
  wsProj.getCell('A2').value = 'Lưu ý: Nhập công trình ở Sheet "Mau_Cong_Trinh" và (tùy chọn) chi tiết hạng mục thi công theo Mã CT ở Sheet "Mau_Hang_Muc".';
  wsProj.getCell('A2').font = { name: FONT_NAME, size: 10, italic: true, color: { argb: 'FF475569' } };
  wsProj.getCell('A2').alignment = { horizontal: 'center' };

  const pHeader = wsProj.getRow(3);
  pHeader.values = [
    'Mã CT (*)',
    'Tên công trình (*)',
    'Địa điểm thi công',
    'Số HĐ giao khoán',
    'Ngày ký HĐ',
    'Ngày bắt đầu (*)',
    'Ngày kết thúc (*)',
    'Ngày xuất HĐ đầu ra (*)',
    'Quỹ khoán (VNĐ) (*)',
    'Chỉ huy trưởng',
    'Mã/Tên Tổ trưởng',
  ];
  styleHeader(pHeader);
  [12, 38, 32, 24, 14, 15, 15, 18, 18, 22, 20].forEach((w, i) => {
    wsProj.getColumn(i + 1).width = w;
  });

  const pExamples = [
    [
      'CT04',
      'Thi công cải tạo văn phòng & nhà xưởng số 02 KCN Quang Minh',
      'Huyện Mê Linh, TP. Hà Nội',
      `04/${fiscalYear}/HĐGKNC-CT04`,
      `01/03/${fiscalYear}`,
      `05/03/${fiscalYear}`,
      `25/05/${fiscalYear}`,
      `30/05/${fiscalYear}`,
      320000000,
      'Kỹ sư Nguyễn Mạnh Cường',
      'NV01',
    ],
    [
      'CT05',
      'Xây dựng hệ thống thoát nước & sân đường nội bộ KCN Quế Võ',
      'Thị xã Quế Võ, Tỉnh Bắc Ninh',
      `05/${fiscalYear}/HĐGKNC-CT05`,
      `02/06/${fiscalYear}`,
      `05/06/${fiscalYear}`,
      `26/08/${fiscalYear}`,
      `31/08/${fiscalYear}`,
      290000000,
      'Kỹ sư Lê Hoàng Việt',
      'NV02',
    ],
  ];

  pExamples.forEach((vals, idx) => {
    const r = wsProj.getRow(4 + idx);
    r.values = vals;
    styleDataRow(r, [9]);
  });

  // Sheet 2: Mau_Hang_Muc
  const wsItems = wb.addWorksheet('Mau_Hang_Muc');
  wsItems.mergeCells('A1:D1');
  wsItems.getCell('A1').value = 'DANH MỤC HẠNG MỤC NHÂN CÔNG THEO MÃ CÔNG TRÌNH (TÙY CHỌN)';
  wsItems.getCell('A1').font = { name: FONT_NAME, size: 12, bold: true };
  wsItems.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsItems.getRow(1).height = 24;

  const iHeader = wsItems.getRow(3);
  iHeader.values = ['Mã CT (*)', 'Tên hạng mục nhân công (*)', 'ĐVT', 'Đơn giá (VNĐ)'];
  styleHeader(iHeader);
  [12, 54, 12, 18].forEach((w, i) => {
    wsItems.getColumn(i + 1).width = w;
  });

  const itemExamples = [
    ['CT04', 'Nhân công phá dỡ tường gạch cũ, thu gom phế thải ra điểm tập kết', 'm2', 105000],
    ['CT04', 'Nhân công xây tường gạch ống dày 100mm vữa xi măng M75', 'm2', 125000],
    ['CT04', 'Nhân công trát tường trong, ngoài dày 15mm vữa xi măng M75', 'm2', 95000],
    ['CT04', 'Nhân công lát gạch nền Granite 600x600 hoàn thiện', 'm2', 135000],
    ['CT05', 'Nhân công san gạt mặt bằng, đầm chặt nền đất K95', 'm2', 48000],
    ['CT05', 'Nhân công xây hố ga, lắp đặt cống thoát nước BTCT D400', 'md', 240000],
    ['CT05', 'Nhân công đổ bê tông sân đường nội bộ dày 15cm', 'm2', 135000],
  ];

  itemExamples.forEach((vals, idx) => {
    const r = wsItems.getRow(4 + idx);
    r.values = vals;
    styleDataRow(r, [4]);
  });

  // Sheet 3: Huong_Dan
  const wsGuide = wb.addWorksheet('Huong_Dan');
  wsGuide.getColumn(1).width = 28;
  wsGuide.getColumn(2).width = 74;
  const gRows = [
    ['Nội dung', 'Hướng dẫn'],
    ['Sheet Mau_Cong_Trinh', 'Mỗi dòng là 1 công trình. Định dạng ngày hỗ trợ DD/MM/YYYY hoặc YYYY-MM-DD.'],
    ['Ngày xuất HĐ đầu ra', 'Là mốc khóa ngày nghiệm thu. Phải >= Ngày kết thúc thi công để hợp lệ khi quyết toán thuế.'],
    ['Mã/Tên Tổ trưởng', 'Nhập mã nhân viên (VD: NV01) hoặc Họ tên đúng với danh sách Công nhân & Tổ đội.'],
    ['Sheet Mau_Hang_Muc', 'Gắn hạng mục thi công theo đúng cột Mã CT. Khi chạy rải chi phí, hệ thống tự động tính khối lượng khớp 100% quỹ từng đợt.'],
  ];
  gRows.forEach((vals, idx) => {
    const r = wsGuide.getRow(idx + 1);
    r.values = vals;
    if (idx === 0) styleHeader(r);
    else styleDataRow(r);
  });

  return toXlsxBlob(wb);
}

export interface ParsedProjectsResult {
  projects: ConstructionProject[];
  workItemsByProjectCode: Record<string, Array<{ name: string; unit: string; unitPrice: number }>>;
  warnings: string[];
}

export async function parseProjectsExcel(
  file: File,
  companyId: string,
  fiscalYear: number,
  workers: Worker[],
  existingProjectCount: number
): Promise<ParsedProjectsResult> {
  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const wsProj = wb.getWorksheet('Mau_Cong_Trinh') || wb.worksheets[0];
  if (!wsProj) {
    throw new Error('File Excel không có trang tính (sheet) nào.');
  }

  let headerRowNum = -1;
  const colMap: Record<string, number> = {};

  for (let r = 1; r <= Math.min(10, wsProj.rowCount); r++) {
    const row = wsProj.getRow(r);
    const found: Record<string, number> = {};
    row.eachCell((cell, colNum) => {
      const h = normalizeHeaderText(cellToString(cell.value));
      if (!h) return;
      if (h.includes('ma ct') || h.includes('ma cong trinh')) found.code = colNum;
      else if (h.includes('ten cong trinh') || h === 'cong trinh') found.name = colNum;
      else if (h.includes('dia diem')) found.location = colNum;
      else if (h.includes('so hd') || h.includes('hop dong')) found.contractNumber = colNum;
      else if (h.includes('ngay ky')) found.contractDate = colNum;
      else if (h.includes('bat dau')) found.startDate = colNum;
      else if (h.includes('ket thuc') || h.includes('hoan thanh')) found.endDate = colNum;
      else if (h.includes('hoa don') || h.includes('hd dau ra')) found.outputInvoiceDate = colNum;
      else if (h.includes('quy') || h.includes('ngan sach') || h.includes('gia tri')) found.allocatedBudget = colNum;
      else if (h.includes('chi huy')) found.siteManager = colNum;
      else if (h.includes('to truong')) found.teamLeader = colNum;
    });
    if (found.name) {
      headerRowNum = r;
      Object.assign(colMap, found);
      break;
    }
  }

  if (headerRowNum === -1) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chứa cột "Tên công trình". Vui lòng tải file mẫu Excel chuẩn.'
    );
  }

  const defaultLeader = workers.find((w) => w.role === 'TO_TRUONG')?.id || workers[0]?.id || '';
  const projects: ConstructionProject[] = [];
  const warnings: string[] = [];

  for (let r = headerRowNum + 1; r <= wsProj.rowCount; r++) {
    const row = wsProj.getRow(r);
    const name = cellToString(row.getCell(colMap.name).value);
    if (!name) continue;

    const seq = existingProjectCount + projects.length + 1;
    const rawCode = colMap.code ? cellToString(row.getCell(colMap.code).value) : '';
    const code = (rawCode || `CT${String(seq).padStart(2, '0')}`).toUpperCase();
    const location = colMap.location ? cellToString(row.getCell(colMap.location).value) : '';
    const contractNumber =
      (colMap.contractNumber ? cellToString(row.getCell(colMap.contractNumber).value) : '') ||
      `${String(seq).padStart(2, '0')}/${fiscalYear}/HĐGKNC-${code}`;

    const startDate = colMap.startDate
      ? parseExcelDate(row.getCell(colMap.startDate).value, `${fiscalYear}-03-05`)
      : `${fiscalYear}-03-05`;
    const endDate = colMap.endDate
      ? parseExcelDate(row.getCell(colMap.endDate).value, `${fiscalYear}-05-25`)
      : `${fiscalYear}-05-25`;
    const contractDate = colMap.contractDate
      ? parseExcelDate(row.getCell(colMap.contractDate).value, startDate)
      : startDate;
    const outputInvoiceDate = colMap.outputInvoiceDate
      ? parseExcelDate(row.getCell(colMap.outputInvoiceDate).value, endDate)
      : endDate;
    const allocatedBudget = Math.max(
      0,
      Math.round(
        colMap.allocatedBudget
          ? parseExcelNumber(row.getCell(colMap.allocatedBudget).value, 200_000_000)
          : 200_000_000
      )
    );
    const siteManager = colMap.siteManager ? cellToString(row.getCell(colMap.siteManager).value) : '';

    // Match team leader by code or fullName
    let teamLeaderId = defaultLeader;
    const rawLeader = colMap.teamLeader ? cellToString(row.getCell(colMap.teamLeader).value) : '';
    if (rawLeader) {
      const norm = normalizeHeaderText(rawLeader);
      const matched = workers.find(
        (w) =>
          normalizeHeaderText(w.code) === norm ||
          normalizeHeaderText(w.fullName) === norm ||
          normalizeHeaderText(w.fullName).includes(norm)
      );
      if (matched) {
        teamLeaderId = matched.id;
      } else {
        warnings.push(
          `Công trình ${code}: Không tìm thấy Tổ trưởng "${rawLeader}" trong danh sách nhân sự, đã gán tạm Tổ trưởng mặc định.`
        );
      }
    }

    if (outputInvoiceDate < endDate) {
      warnings.push(
        `Công trình ${code}: Ngày hóa đơn đầu ra (${outputInvoiceDate}) đang sớm hơn ngày kết thúc (${endDate}).`
      );
    }

    projects.push({
      id: makeId('proj'),
      companyId,
      code,
      name,
      location,
      contractNumber,
      contractDate,
      startDate,
      endDate,
      outputInvoiceDate,
      allocatedBudget,
      siteManager,
      teamLeaderId,
      batches: [],
    });
  }

  if (projects.length === 0) {
    throw new Error('Không đọc được dòng công trình hợp lệ nào từ file Excel.');
  }

  // Optional Sheet 2: Mau_Hang_Muc
  const workItemsByProjectCode: Record<string, Array<{ name: string; unit: string; unitPrice: number }>> = {};
  const wsItems = wb.getWorksheet('Mau_Hang_Muc');
  if (wsItems) {
    let iHeaderRow = -1;
    const iCol: Record<string, number> = {};
    for (let r = 1; r <= Math.min(10, wsItems.rowCount); r++) {
      const row = wsItems.getRow(r);
      const found: Record<string, number> = {};
      row.eachCell((cell, colNum) => {
        const h = normalizeHeaderText(cellToString(cell.value));
        if (!h) return;
        if (h.includes('ma ct') || h.includes('ma cong trinh')) found.code = colNum;
        else if (h.includes('ten hang muc') || h.includes('noi dung') || h.includes('hang muc')) found.name = colNum;
        else if (h === 'dvt' || h.includes('don vi tinh') || h === 'don vi') found.unit = colNum;
        else if (h.includes('don gia')) found.unitPrice = colNum;
      });
      if (found.name) {
        iHeaderRow = r;
        Object.assign(iCol, found);
        break;
      }
    }

    if (iHeaderRow !== -1) {
      for (let r = iHeaderRow + 1; r <= wsItems.rowCount; r++) {
        const row = wsItems.getRow(r);
        const itemName = cellToString(row.getCell(iCol.name).value);
        if (!itemName) continue;
        const pCode = (iCol.code ? cellToString(row.getCell(iCol.code).value) : projects[0].code).toUpperCase();
        const unit = (iCol.unit ? cellToString(row.getCell(iCol.unit).value) : '') || 'm2';
        const unitPrice = Math.max(
          1000,
          Math.round(iCol.unitPrice ? parseExcelNumber(row.getCell(iCol.unitPrice).value, 100_000) : 100_000)
        );
        if (!workItemsByProjectCode[pCode]) workItemsByProjectCode[pCode] = [];
        workItemsByProjectCode[pCode].push({ name: itemName, unit, unitPrice });
      }
    }
  }

  return { projects, workItemsByProjectCode, warnings };
}

// ============================================================================
// 3. TEMPLATE & PARSER: HẠNG MỤC THI CÔNG CHO 1 CÔNG TRÌNH CỤ THỂ
// ============================================================================

export async function generateWorkItemsImportTemplateXlsx(projectCode: string): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Mau_Hang_Muc');

  ws.mergeCells('A1:C1');
  ws.getCell('A1').value = `MẪU NHẬP KHẨU HẠNG MỤC NHÂN CÔNG — ${projectCode}`;
  ws.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 24;

  const h = ws.getRow(3);
  h.values = ['Tên hạng mục nhân công (*)', 'ĐVT', 'Đơn giá (VNĐ)'];
  styleHeader(h);
  ws.getColumn(1).width = 56;
  ws.getColumn(2).width = 14;
  ws.getColumn(3).width = 18;

  const rows = [
    ['Nhân công xây tường gạch ống dày 100mm vữa xi măng M75', 'm2', 125000],
    ['Nhân công trát tường trong, ngoài dày 15mm vữa xi măng M75', 'm2', 95000],
    ['Nhân công lát gạch nền Granite 600x600 hoàn thiện', 'm2', 135000],
    ['Nhân công bả matit 2 lớp, lăn sơn lót và 2 lớp sơn phủ', 'm2', 68000],
  ];
  rows.forEach((vals, idx) => {
    const r = ws.getRow(4 + idx);
    r.values = vals;
    styleDataRow(r, [3]);
  });

  return toXlsxBlob(wb);
}

export async function parseWorkItemsExcel(
  file: File
): Promise<Array<{ name: string; unit: string; unitPrice: number }>> {
  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.getWorksheet('Mau_Hang_Muc') || wb.worksheets[0];
  if (!ws) throw new Error('File Excel không có trang tính nào.');

  let headerRowNum = -1;
  const colMap: Record<string, number> = {};

  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const found: Record<string, number> = {};
    row.eachCell((cell, colNum) => {
      const h = normalizeHeaderText(cellToString(cell.value));
      if (!h) return;
      if (h.includes('ten hang muc') || h.includes('noi dung') || h.includes('hang muc') || h.includes('cong viec')) {
        found.name = colNum;
      } else if (h === 'dvt' || h.includes('don vi')) {
        found.unit = colNum;
      } else if (h.includes('don gia')) {
        found.unitPrice = colNum;
      }
    });
    if (found.name) {
      headerRowNum = r;
      Object.assign(colMap, found);
      break;
    }
  }

  if (headerRowNum === -1) {
    throw new Error('Không tìm thấy cột "Tên hạng mục nhân công". Vui lòng dùng đúng file mẫu Excel.');
  }

  const items: Array<{ name: string; unit: string; unitPrice: number }> = [];
  for (let r = headerRowNum + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const name = cellToString(row.getCell(colMap.name).value);
    if (!name) continue;
    const unit = (colMap.unit ? cellToString(row.getCell(colMap.unit).value) : '') || 'm2';
    const unitPrice = Math.max(
      1000,
      Math.round(colMap.unitPrice ? parseExcelNumber(row.getCell(colMap.unitPrice).value, 100_000) : 100_000)
    );
    items.push({ name, unit, unitPrice });
  }

  if (items.length === 0) {
    throw new Error('Không tìm thấy dòng hạng mục hợp lệ nào trong file Excel.');
  }

  return items;
}
