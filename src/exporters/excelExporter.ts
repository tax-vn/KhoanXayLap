import ExcelJS from 'exceljs';
import {
  Company,
  ConstructionProject,
  FiscalPlanSnapshot,
  ProjectBatch,
  Worker,
} from '../types/schema';
import {
  formatDateVN,
  numberToVietnameseWords,
} from './vietnameseMoney';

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

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function setupA4Print(sheet: ExcelJS.Worksheet, landscape = true) {
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation: landscape ? 'landscape' : 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.5,
      bottom: 0.5,
      header: 0.2,
      footer: 0.2,
    },
  };
}

async function workbookToBlob(wb: ExcelJS.Workbook): Promise<Blob> {
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * 1. BẢNG CHẤM CÔNG + BẢNG THANH TOÁN KHOÁN + KHỐI LƯỢNG NGHIỆM THU (CHO TỪNG ĐỢT)
 * Có công thức Excel động: COUNTIF, SUM, IF, ROUND và liên kết giữa các Sheet!
 */
export async function generateBatchAttendanceAndPayrollXlsx(
  company: Company,
  project: ConstructionProject,
  batch: ProjectBatch,
  workers: Worker[],
  plan: FiscalPlanSnapshot
): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'XAYLAP-KHOAN PRO';
  wb.created = new Date();

  const workerMap = new Map(workers.map((w) => [w.id, w]));

  // =========================================================================
  // SHEET 1: CHAM_CONG (31-day grid with COUNTIF formula)
  // =========================================================================
  const wsAtt = wb.addWorksheet('Cham_Cong');
  setupA4Print(wsAtt, true);

  wsAtt.mergeCells('A1:AJ1');
  wsAtt.getCell('A1').value = `${company.name} — MST: ${company.mst}`;
  wsAtt.getCell('A1').font = { name: FONT_NAME, size: 11, bold: true };

  wsAtt.mergeCells('A2:AJ2');
  wsAtt.getCell('A2').value = `BẢNG CHẤM CÔNG NHÂN CÔNG KHOÁN — ĐỢT ${String(batch.batchNumber).padStart(2, '0')} (THÁNG ${String(batch.month).padStart(2, '0')}/${company.fiscalYear})`;
  wsAtt.getCell('A2').font = { name: FONT_NAME, size: 14, bold: true };
  wsAtt.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

  wsAtt.mergeCells('A3:AJ3');
  wsAtt.getCell('A3').value = `Công trình: ${project.code} - ${project.name} | Hợp đồng số: ${project.contractNumber} | Giai đoạn: ${formatDateVN(batch.startDate)} - ${formatDateVN(batch.endDate)}`;
  wsAtt.getCell('A3').font = { name: FONT_NAME, size: 10, italic: true };
  wsAtt.getCell('A3').alignment = { horizontal: 'center' };

  // Header row at row 5
  const attHeaders = ['STT', 'Mã NV', 'Họ và tên công nhân', 'Chức vụ'];
  for (let d = 1; d <= 31; d++) attHeaders.push(String(d).padStart(2, '0'));
  attHeaders.push('Tổng công');

  const attHeaderRow = wsAtt.getRow(5);
  attHeaderRow.values = attHeaders;
  styleHeaderRow(attHeaderRow);

  // Column widths
  wsAtt.getColumn(1).width = 5;
  wsAtt.getColumn(2).width = 8;
  wsAtt.getColumn(3).width = 24;
  wsAtt.getColumn(4).width = 13;
  for (let col = 5; col <= 35; col++) {
    wsAtt.getColumn(col).width = 3.6;
  }
  wsAtt.getColumn(36).width = 11; // AJ

  const roleLabels: Record<string, string> = {
    TO_TRUONG: 'Tổ trưởng',
    THO_CHINH: 'Thợ chính',
    THO_PHU: 'Thợ phụ',
  };

  const attStartRow = 6;
  batch.workerAllocations.forEach((alloc, idx) => {
    const rIdx = attStartRow + idx;
    const w = workerMap.get(alloc.workerId);
    const row = wsAtt.getRow(rIdx);
    row.height = 22;

    const daySet = new Set(alloc.workDates.map((iso) => Number(iso.slice(8, 10))));
    const values: (string | number | ExcelJS.CellFormulaValue)[] = [
      idx + 1,
      w?.code || '',
      w?.fullName || alloc.workerId,
      w ? roleLabels[w.role] || w.role : '',
    ];

    for (let d = 1; d <= 31; d++) {
      values.push(daySet.has(d) ? 'X' : '');
    }

    // Live Excel COUNTIF formula!
    values.push({
      formula: `COUNTIF(E${rIdx}:AI${rIdx},"X")`,
      result: alloc.workDays,
    });

    row.values = values;
    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10, bold: colNum === 36 };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNum === 3 ? 'left' : 'center',
      };
    });
  });

  const attEndRow = attStartRow + Math.max(batch.workerAllocations.length, 1) - 1;
  const attTotalRowIdx = attEndRow + 1;
  const attTotalRow = wsAtt.getRow(attTotalRowIdx);
  attTotalRow.height = 24;
  wsAtt.mergeCells(`A${attTotalRowIdx}:D${attTotalRowIdx}`);
  attTotalRow.getCell(1).value = 'TỔNG CỘNG NGÀY CÔNG';
  for (let col = 5; col <= 35; col++) {
    const colLetter = wsAtt.getColumn(col).letter;
    attTotalRow.getCell(col).value = {
      formula: `COUNTIF(${colLetter}${attStartRow}:${colLetter}${attEndRow},"X")`,
    };
  }
  attTotalRow.getCell(36).value = {
    formula: `SUM(AJ${attStartRow}:AJ${attEndRow})`,
    result: batch.workerAllocations.reduce((s, a) => s + a.workDays, 0),
  };
  attTotalRow.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true };
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // =========================================================================
  // SHEET 2: THANH_TOAN_KHOAN (Linked to Sheet 1 + live IF/ROUND/SUM formulas)
  // =========================================================================
  const wsPay = wb.addWorksheet('Thanh_Toan_Khoan');
  setupA4Print(wsPay, true);

  wsPay.mergeCells('A1:K1');
  wsPay.getCell('A1').value = `${company.name} — MST: ${company.mst}`;
  wsPay.getCell('A1').font = { name: FONT_NAME, size: 11, bold: true };

  wsPay.mergeCells('A2:K2');
  wsPay.getCell('A2').value = `BẢNG THANH TOÁN TIỀN KHOÁN NHÂN CÔNG — ĐỢT ${String(batch.batchNumber).padStart(2, '0')} (${project.code})`;
  wsPay.getCell('A2').font = { name: FONT_NAME, size: 14, bold: true };
  wsPay.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };

  wsPay.mergeCells('A3:K3');
  wsPay.getCell('A3').value = `Công trình: ${project.name} | Ngày nghiệm thu: ${formatDateVN(batch.acceptanceDate)} | Ngày chi trả: ${formatDateVN(batch.paymentDate)}`;
  wsPay.getCell('A3').font = { name: FONT_NAME, size: 10, italic: true };
  wsPay.getCell('A3').alignment = { horizontal: 'center' };

  const payHeaders = [
    'STT',
    'Họ và tên',
    'Số CCCD',
    'MST cá nhân',
    'Số công (Link)',
    'Thu nhập khoán (đ)',
    'Hình thức thuế',
    'Thuế TNCN 10% (đ)',
    'Thực lĩnh (đ)',
    'Số tài khoản NH',
    'Ký nhận',
  ];
  const payHeaderRow = wsPay.getRow(5);
  payHeaderRow.values = payHeaders;
  styleHeaderRow(payHeaderRow);

  const payWidths = [6, 24, 16, 14, 11, 18, 15, 16, 18, 18, 14];
  payWidths.forEach((w, i) => {
    wsPay.getColumn(i + 1).width = w;
  });

  const payStartRow = 6;
  batch.workerAllocations.forEach((alloc, idx) => {
    const rIdx = payStartRow + idx;
    const w = workerMap.get(alloc.workerId);
    const row = wsPay.getRow(rIdx);
    row.height = 24;

    row.values = [
      idx + 1,
      w?.fullName || alloc.workerId,
      w?.cccd || '',
      w?.mstCaNhan || '',
      { formula: `Cham_Cong!AJ${rIdx}`, result: alloc.workDays },
      alloc.grossAmount,
      alloc.taxMethod,
      {
        formula: `IF(F${rIdx}<2000000,0,IF(G${rIdx}="CAM_KET_08",0,ROUND(F${rIdx}*0.1,0)))`,
        result: alloc.taxAmount,
      },
      {
        formula: `F${rIdx}-H${rIdx}`,
        result: alloc.netAmount,
      },
      w?.bankAccount || '',
      '',
    ];

    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 11, bold: colNum === 9 };
      cell.border = THIN_BORDER;
      if (colNum === 6 || colNum === 8 || colNum === 9) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  const payEndRow = payStartRow + Math.max(batch.workerAllocations.length, 1) - 1;
  const payTotalRowIdx = payEndRow + 1;
  const payTotalRow = wsPay.getRow(payTotalRowIdx);
  payTotalRow.height = 26;
  wsPay.mergeCells(`A${payTotalRowIdx}:D${payTotalRowIdx}`);
  payTotalRow.getCell(1).value = 'TỔNG CỘNG THANH TOÁN ĐỢT NÀY';
  payTotalRow.getCell(5).value = {
    formula: `SUM(E${payStartRow}:E${payEndRow})`,
    result: batch.workerAllocations.reduce((s, a) => s + a.workDays, 0),
  };
  payTotalRow.getCell(6).value = {
    formula: `SUM(F${payStartRow}:F${payEndRow})`,
    result: batch.budgetAmount,
  };
  payTotalRow.getCell(8).value = {
    formula: `SUM(H${payStartRow}:H${payEndRow})`,
    result: batch.taxAmount,
  };
  payTotalRow.getCell(9).value = {
    formula: `SUM(I${payStartRow}:I${payEndRow})`,
    result: batch.netAmount,
  };

  payTotalRow.eachCell((cell, colNum) => {
    cell.font = { name: FONT_NAME, size: 11, bold: true };
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    if (colNum === 6 || colNum === 8 || colNum === 9) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });

  // Amount in words & signature lines
  const wordRowIdx = payTotalRowIdx + 2;
  wsPay.mergeCells(`A${wordRowIdx}:K${wordRowIdx}`);
  wsPay.getCell(`A${wordRowIdx}`).value = `Số tiền thực chi bằng chữ: ${numberToVietnameseWords(batch.netAmount)}  (Phương thức: ${plan.paymentMethod})`;
  wsPay.getCell(`A${wordRowIdx}`).font = { name: FONT_NAME, size: 11, italic: true, bold: true };

  const sigRowIdx = wordRowIdx + 2;
  wsPay.getCell(`B${sigRowIdx}`).value = 'NGƯỜI LẬP BIỂU';
  wsPay.getCell(`E${sigRowIdx}`).value = 'TỔ TRƯỞNG XÁC NHẬN';
  wsPay.getCell(`I${sigRowIdx}`).value = company.repTitle.toUpperCase();
  [2, 5, 9].forEach((c) => {
    wsPay.getRow(sigRowIdx).getCell(c).font = { name: FONT_NAME, size: 11, bold: true };
    wsPay.getRow(sigRowIdx).getCell(c).alignment = { horizontal: 'center' };
  });

  // =========================================================================
  // SHEET 3: KHOI_LUONG_NGHIEM_THU (Cross-check formula with Thanh_Toan_Khoan)
  // =========================================================================
  const wsWork = wb.addWorksheet('Khoi_Luong_Nghiem_Thu');
  setupA4Print(wsWork, false);

  wsWork.mergeCells('A1:F1');
  wsWork.getCell('A1').value = `PHỤ LỤC KHỐI LƯỢNG NGHIỆM THU — ${project.code} ĐỢT ${String(batch.batchNumber).padStart(2, '0')}`;
  wsWork.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  wsWork.getCell('A1').alignment = { horizontal: 'center' };

  const workHeaderRow = wsWork.getRow(3);
  workHeaderRow.values = ['STT', 'Tên hạng mục nhân công', 'ĐVT', 'Khối lượng', 'Đơn giá (đ)', 'Thành tiền (đ)'];
  styleHeaderRow(workHeaderRow);

  [6, 48, 10, 14, 16, 18].forEach((w, i) => {
    wsWork.getColumn(i + 1).width = w;
  });

  const wiStart = 4;
  batch.workItems.forEach((wi, idx) => {
    const rIdx = wiStart + idx;
    const row = wsWork.getRow(rIdx);
    row.height = 24;
    const computed = Math.round(wi.quantity * wi.unitPrice);
    row.values = [
      idx + 1,
      wi.name,
      wi.unit,
      wi.quantity,
      wi.unitPrice,
      computed === wi.amount ? { formula: `ROUND(D${rIdx}*E${rIdx},0)`, result: wi.amount } : wi.amount,
    ];
    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 11 };
      cell.border = THIN_BORDER;
      if (colNum === 5 || colNum === 6) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 4) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  const wiEnd = wiStart + Math.max(batch.workItems.length, 1) - 1;
  const wiTotalIdx = wiEnd + 1;
  const wiTotalRow = wsWork.getRow(wiTotalIdx);
  wiTotalRow.height = 26;
  wsWork.mergeCells(`A${wiTotalIdx}:E${wiTotalIdx}`);
  wiTotalRow.getCell(1).value = 'TỔNG GIÁ TRỊ KHỐI LƯỢNG NGHIỆM THU';
  wiTotalRow.getCell(6).value = {
    formula: `SUM(F${wiStart}:F${wiEnd})`,
    result: batch.budgetAmount,
  };
  wiTotalRow.eachCell((cell, colNum) => {
    cell.font = { name: FONT_NAME, size: 11, bold: true };
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    if (colNum === 6) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  });

  // Live Cross-check row vs Payroll Sheet
  const diffRowIdx = wiTotalIdx + 2;
  wsWork.mergeCells(`A${diffRowIdx}:E${diffRowIdx}`);
  wsWork.getCell(`A${diffRowIdx}`).value = 'ĐỐI CHIẾU CHÊNH LỆCH VỚI BẢNG THANH TOÁN KHOÁN (PHẢI BẰNG 0)';
  wsWork.getCell(`A${diffRowIdx}`).font = { name: FONT_NAME, size: 10, bold: true };
  wsWork.getCell(`F${diffRowIdx}`).value = {
    formula: `F${wiTotalIdx}-Thanh_Toan_Khoan!F${payTotalRowIdx}`,
    result: 0,
  };
  wsWork.getCell(`F${diffRowIdx}`).numFmt = MONEY_FMT;
  wsWork.getCell(`F${diffRowIdx}`).font = { name: FONT_NAME, size: 11, bold: true };

  return workbookToBlob(wb);
}

/**
 * 2. SỔ TỔNG HỢP QUYẾT TOÁN NĂM & PHỤ LỤC 05-2BK-QTT-TNCN (CÔNG THỨC SUMIF / SUM / IF)
 */
export async function generateAnnualTaxSummaryXlsx(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot
): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'XAYLAP-KHOAN PRO';

  const workerMap = new Map(workers.map((w) => [w.id, w]));

  // =========================================================================
  // SHEET 1: TONG_HOP_CONG_TRINH
  // =========================================================================
  const wsProj = wb.addWorksheet('Tong_Hop_Cong_Trinh');
  setupA4Print(wsProj, true);

  wsProj.mergeCells('A1:I1');
  wsProj.getCell('A1').value = `${company.name} (MST: ${company.mst})`;
  wsProj.getCell('A1').font = { name: FONT_NAME, size: 11, bold: true };

  wsProj.mergeCells('A2:I2');
  wsProj.getCell('A2').value = `TỔNG HỢP QUỸ CHI PHÍ KHOÁN NHÂN CÔNG NĂM ${company.fiscalYear}`;
  wsProj.getCell('A2').font = { name: FONT_NAME, size: 14, bold: true };
  wsProj.getCell('A2').alignment = { horizontal: 'center' };

  const pHeader = wsProj.getRow(4);
  pHeader.values = [
    'Mã CT',
    'Tên công trình',
    'Đợt',
    'Ngày nghiệm thu',
    'Ngày HĐ đầu ra',
    'Số CN',
    'Chi phí khoán (đ)',
    'Thuế TNCN 10% (đ)',
    'Thực chi (đ)',
  ];
  styleHeaderRow(pHeader);
  [10, 38, 10, 15, 15, 9, 18, 16, 18].forEach((w, i) => {
    wsProj.getColumn(i + 1).width = w;
  });

  let pRowIdx = 5;
  const pStart = 5;
  for (const proj of plan.projects) {
    for (const batch of proj.batches) {
      const row = wsProj.getRow(pRowIdx);
      row.height = 22;
      row.values = [
        proj.code,
        proj.name,
        `Đợt ${String(batch.batchNumber).padStart(2, '0')}`,
        formatDateVN(batch.acceptanceDate),
        formatDateVN(proj.outputInvoiceDate),
        batch.workerAllocations.length,
        batch.budgetAmount,
        batch.taxAmount,
        { formula: `G${pRowIdx}-H${pRowIdx}`, result: batch.netAmount },
      ];
      row.eachCell((cell, colNum) => {
        cell.font = { name: FONT_NAME, size: 11 };
        cell.border = THIN_BORDER;
        if (colNum >= 7) {
          cell.numFmt = MONEY_FMT;
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNum === 2) {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        }
      });
      pRowIdx++;
    }
  }

  const pEnd = Math.max(pStart, pRowIdx - 1);
  const pTotal = wsProj.getRow(pRowIdx);
  pTotal.height = 26;
  wsProj.mergeCells(`A${pRowIdx}:E${pRowIdx}`);
  pTotal.getCell(1).value = 'TỔNG QUỸ KHOÁN TOÀN NĂM';
  pTotal.getCell(7).value = { formula: `SUM(G${pStart}:G${pEnd})` };
  pTotal.getCell(8).value = { formula: `SUM(H${pStart}:H${pEnd})` };
  pTotal.getCell(9).value = { formula: `SUM(I${pStart}:I${pEnd})` };
  pTotal.eachCell((cell, colNum) => {
    cell.font = { name: FONT_NAME, size: 11, bold: true };
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    if (colNum >= 7) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  });

  // =========================================================================
  // SHEET 3 FIRST (Ledger data for SUMIF formulas in Sheet 2)
  // =========================================================================
  const wsLedger = wb.addWorksheet('Chi_Tiet_Chi_Tra');
  setupA4Print(wsLedger, true);

  const lHeader = wsLedger.getRow(1);
  lHeader.values = [
    'Mã NV',
    'Họ và tên',
    'Số CCCD',
    'Công trình',
    'Đợt',
    'Ngày chi trả',
    'Số ngày công',
    'Thu nhập trước thuế (đ)',
    'Hình thức thuế',
    'Thuế TNCN (đ)',
    'Thực lĩnh (đ)',
  ];
  styleHeaderRow(lHeader);
  [10, 24, 15, 10, 9, 14, 12, 18, 14, 16, 18].forEach((w, i) => {
    wsLedger.getColumn(i + 1).width = w;
  });

  let lRowIdx = 2;
  for (const proj of plan.projects) {
    for (const batch of proj.batches) {
      for (const alloc of batch.workerAllocations) {
        const w = workerMap.get(alloc.workerId);
        const row = wsLedger.getRow(lRowIdx);
        row.values = [
          w?.code || alloc.workerId,
          w?.fullName || alloc.workerId,
          w?.cccd || '',
          proj.code,
          `Đợt ${batch.batchNumber}`,
          formatDateVN(batch.paymentDate),
          alloc.workDays,
          alloc.grossAmount,
          alloc.taxMethod,
          alloc.taxAmount,
          { formula: `H${lRowIdx}-J${lRowIdx}`, result: alloc.netAmount },
        ];
        row.eachCell((cell, colNum) => {
          cell.font = { name: FONT_NAME, size: 10 };
          cell.border = THIN_BORDER;
          if (colNum === 8 || colNum === 10 || colNum === 11) {
            cell.numFmt = MONEY_FMT;
            cell.alignment = { vertical: 'middle', horizontal: 'right' };
          } else if (colNum === 2) {
            cell.alignment = { vertical: 'middle', horizontal: 'left' };
          } else {
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          }
        });
        lRowIdx++;
      }
    }
  }
  const ledgerLastRow = Math.max(2, lRowIdx - 1);

  // =========================================================================
  // SHEET 2: QUYET_TOAN_05_2BK (Live SUMIF from Chi_Tiet_Chi_Tra!)
  // =========================================================================
  const wsQtt = wb.addWorksheet('Quyet_Toan_05_2BK');
  setupA4Print(wsQtt, true);

  wsQtt.mergeCells('A1:J1');
  wsQtt.getCell('A1').value = `PHỤ LỤC 05-2/BK-QTT-TNCN — BẢNG KÊ CHI TIẾT CÁ NHÂN THUỘC DIỆN TÍNH THUẾ THEO THUẾ SUẤT TOÀN PHẦN NĂM ${company.fiscalYear}`;
  wsQtt.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  wsQtt.getCell('A1').alignment = { horizontal: 'center' };

  wsQtt.mergeCells('A2:J2');
  wsQtt.getCell('A2').value = `Đơn vị trả thu nhập: ${company.name} — MST: ${company.mst} | Ngưỡng giảm trừ gia cảnh áp dụng: ${company.pitDeductionAnnual.toLocaleString('vi-VN')} đ/năm`;
  wsQtt.getCell('A2').font = { name: FONT_NAME, size: 10, italic: true };
  wsQtt.getCell('A2').alignment = { horizontal: 'center' };

  const qHeader = wsQtt.getRow(4);
  qHeader.values = [
    'STT',
    'Mã NV',
    'Họ và tên cá nhân',
    'Mã số thuế',
    'Số CCCD',
    'Tổng công năm (SUMIF)',
    'Tổng thu nhập chịu thuế (SUMIF)',
    'Thuế TNCN đã khấu trừ (SUMIF)',
    'Thực nhận năm (đ)',
    'Kiểm soát ngưỡng CK08',
  ];
  styleHeaderRow(qHeader);
  [6, 10, 24, 15, 16, 14, 20, 18, 18, 22].forEach((w, i) => {
    wsQtt.getColumn(i + 1).width = w;
  });

  const qStart = 5;
  workers.forEach((w, idx) => {
    const rIdx = qStart + idx;
    const row = wsQtt.getRow(rIdx);
    row.height = 23;
    row.values = [
      idx + 1,
      w.code,
      w.fullName,
      w.mstCaNhan,
      w.cccd,
      { formula: `SUMIF(Chi_Tiet_Chi_Tra!$A$2:$A$${ledgerLastRow},B${rIdx},Chi_Tiet_Chi_Tra!$G$2:$G$${ledgerLastRow})` },
      { formula: `SUMIF(Chi_Tiet_Chi_Tra!$A$2:$A$${ledgerLastRow},B${rIdx},Chi_Tiet_Chi_Tra!$H$2:$H$${ledgerLastRow})` },
      { formula: `SUMIF(Chi_Tiet_Chi_Tra!$A$2:$A$${ledgerLastRow},B${rIdx},Chi_Tiet_Chi_Tra!$J$2:$J$${ledgerLastRow})` },
      { formula: `G${rIdx}-H${rIdx}` },
      {
        formula: `IF(AND(H${rIdx}=0,G${rIdx}>${company.pitDeductionAnnual}),"VƯỢT NGƯỠNG CK08","HỢP LỆ")`,
      },
    ];
    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 11 };
      cell.border = THIN_BORDER;
      if (colNum >= 7 && colNum <= 9) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 3) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  const qEnd = qStart + Math.max(workers.length, 1) - 1;
  const qTotalIdx = qEnd + 1;
  const qTotal = wsQtt.getRow(qTotalIdx);
  qTotal.height = 26;
  wsQtt.mergeCells(`A${qTotalIdx}:E${qTotalIdx}`);
  qTotal.getCell(1).value = 'TỔNG CỘNG QUYẾT TOÁN NĂM';
  qTotal.getCell(6).value = { formula: `SUM(F${qStart}:F${qEnd})` };
  qTotal.getCell(7).value = { formula: `SUM(G${qStart}:G${qEnd})` };
  qTotal.getCell(8).value = { formula: `SUM(H${qStart}:H${qEnd})` };
  qTotal.getCell(9).value = { formula: `SUM(I${qStart}:I${qEnd})` };
  qTotal.eachCell((cell, colNum) => {
    cell.font = { name: FONT_NAME, size: 11, bold: true };
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    if (colNum >= 7 && colNum <= 9) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  });

  return workbookToBlob(wb);
}

/**
 * 3. DANH SÁCH NHÂN SỰ TỔ ĐỘI (MASTER ROSTER)
 */
export async function generateWorkerRosterXlsx(company: Company, workers: Worker[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Danh_Sach_Cong_Nhan');
  setupA4Print(ws, true);

  ws.mergeCells('A1:K1');
  ws.getCell('A1').value = `DANH SÁCH NHÂN SỰ TỔ ĐỘI KHOÁN — ${company.name} (MST: ${company.mst})`;
  ws.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  ws.getCell('A1').alignment = { horizontal: 'center' };

  const header = ws.getRow(3);
  header.values = [
    'Mã NV',
    'Họ và tên',
    'Vai trò',
    'Số CCCD',
    'Ngày cấp',
    'Nơi cấp',
    'MST cá nhân',
    'Địa chỉ thường trú',
    'Số tài khoản',
    'Ngân hàng',
    'Đơn giá ngày (đ)',
  ];
  styleHeaderRow(header);
  [9, 22, 13, 15, 13, 24, 14, 34, 16, 22, 15].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  workers.forEach((w, idx) => {
    const row = ws.getRow(4 + idx);
    row.values = [
      w.code,
      w.fullName,
      w.role,
      w.cccd,
      formatDateVN(w.cccdIssueDate),
      w.cccdIssuePlace,
      w.mstCaNhan,
      w.address,
      w.bankAccount || '',
      w.bankName || '',
      w.baseDailyRate,
    ];
    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10 };
      cell.border = THIN_BORDER;
      if (colNum === 11) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: colNum === 2 || colNum === 8 ? 'left' : 'center', vertical: 'middle' };
      }
    });
  });

  return workbookToBlob(wb);
}
