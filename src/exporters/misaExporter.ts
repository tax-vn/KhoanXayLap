import ExcelJS from 'exceljs';
import {
  Company,
  FiscalPlanSnapshot,
  Worker,
} from '../types/schema';
import { formatDateVN } from './vietnameseMoney';
import {
  buildMisaJournalEntries,
  MISA_PAYABLE_ACCOUNT_META,
  MisaExportOptions,
} from '../engine/misaJournalEngine';

export type {
  MisaDetailMode,
  MisaExportOptions,
  MisaJournalRow,
  MisaPayableAccount,
  MisaPreviewSummary,
} from '../engine/misaJournalEngine';
export {
  buildMisaJournalEntries,
  getDefaultMisaOptions,
  MISA_EXPENSE_ACCOUNT_META,
  MISA_PAYABLE_ACCOUNT_META,
} from '../engine/misaJournalEngine';

const FONT_NAME = 'Times New Roman';
const MONEY_FMT = '#,##0';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF334155' } },
  left: { style: 'thin', color: { argb: 'FF334155' } },
  bottom: { style: 'thin', color: { argb: 'FF334155' } },
  right: { style: 'thin', color: { argb: 'FF334155' } },
};

const MISA_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDBEAFE' },
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

function styleMisaHeader(row: ExcelJS.Row) {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = MISA_HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function setupA4Landscape(sheet: ExcelJS.Worksheet) {
  sheet.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
  };
}

/**
 * Generates a MISA SME / MISA AMIS Kế toán ready Excel workbook (.xlsx)
 * with pre-mapped columns on Row 1 for direct import + live SUMIF reconciliation sheet.
 */
export async function generateMisaAccountingXlsx(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot,
  options: MisaExportOptions
): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'XAYLAP-KHOAN PRO';
  wb.created = new Date();

  const summary = buildMisaJournalEntries(company, workers, plan, options);
  const stdLabel =
    options.standard === 'TT133'
      ? 'Thông tư 133/2016/TT-BTC (DNNVV)'
      : 'Thông tư 99/2025/TT-BTC (thay thế TT 200)';

  // =========================================================================
  // SHEET 1: NVK_Hach_Toan_Khoan (Import: Tổng hợp -> Chứng từ nghiệp vụ khác)
  // Row 1 MUST be pure MISA header row (no merged title above) for direct import!
  // =========================================================================
  const wsNvk = wb.addWorksheet('NVK_Hach_Toan_Khoan');
  setupA4Landscape(wsNvk);

  const nvkHeaders = [
    'Ngày hạch toán (*)',
    'Ngày chứng từ (*)',
    'Số chứng từ (*)',
    'Diễn giải chung',
    'Diễn giải chi tiết',
    'TK Nợ (*)',
    'TK Có (*)',
    'Số tiền (*)',
    'Mã đối tượng',
    'Tên đối tượng',
    'Mã công trình',
    'Mã ĐTTHCP',
    'Mã khoản mục CP',
    'Số hợp đồng',
  ];
  wsNvk.getRow(1).values = nvkHeaders;
  styleMisaHeader(wsNvk.getRow(1));
  wsNvk.views = [{ state: 'frozen', ySplit: 1 }];

  [14, 14, 17, 36, 42, 10, 10, 16, 13, 24, 13, 13, 15, 22].forEach((w, i) => {
    wsNvk.getColumn(i + 1).width = w;
  });

  summary.nvkRows.forEach((entry, idx) => {
    const r = wsNvk.getRow(2 + idx);
    r.height = 21;
    r.values = [
      entry.postingDate,
      entry.voucherDate,
      entry.voucherNo,
      entry.headerDescription,
      entry.lineDescription,
      entry.debitAccount,
      entry.creditAccount,
      entry.amount,
      entry.objectCode,
      entry.objectName,
      entry.projectCode,
      entry.costObjectCode,
      entry.costItemCode,
      entry.contractNumber,
    ];
    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10 };
      cell.border = THIN_BORDER;
      if (colNum === 8) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 4 || colNum === 5 || colNum === 10) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
      // Force account numbers & dates as text format so Excel/MISA preserves leading characters cleanly
      if (colNum === 6 || colNum === 7) {
        cell.numFmt = '@';
      }
    });
  });

  const nvkLastRow = Math.max(2, summary.nvkRows.length + 1);

  // =========================================================================
  // SHEET 2: PC_Chi_Tien_Mat OR UNC_Chi_Tien_Gui (Import: Quỹ / Ngân hàng)
  // =========================================================================
  const isCash = summary.paymentVoucherType === 'PC';
  const paySheetName = isCash ? 'PC_Chi_Tien_Mat' : 'UNC_Chi_Tien_Gui';
  const wsPay = wb.addWorksheet(paySheetName);
  setupA4Landscape(wsPay);

  const payHeaders = isCash
    ? [
        'Ngày hạch toán (*)',
        'Ngày chứng từ (*)',
        'Số chứng từ (*)',
        'Mã đối tượng',
        'Tên đối tượng',
        'Người nhận',
        'Địa chỉ',
        'Lý do chi',
        'Diễn giải chi tiết',
        'TK Nợ (*)',
        'TK Có (*)',
        'Số tiền (*)',
        'Mã công trình',
        'Số hợp đồng',
      ]
    : [
        'Ngày hạch toán (*)',
        'Ngày chứng từ (*)',
        'Số chứng từ (*)',
        'Tài khoản chi',
        'Ngân hàng chi',
        'Mã đối tượng',
        'Tên đối tượng',
        'Tài khoản nhận',
        'Ngân hàng nhận',
        'Nội dung thanh toán',
        'Diễn giải chi tiết',
        'TK Nợ (*)',
        'TK Có (*)',
        'Số tiền (*)',
        'Mã công trình',
        'Số hợp đồng',
      ];

  wsPay.getRow(1).values = payHeaders;
  styleMisaHeader(wsPay.getRow(1));
  wsPay.views = [{ state: 'frozen', ySplit: 1 }];

  const payWidths = isCash
    ? [14, 14, 17, 13, 24, 22, 28, 36, 40, 10, 10, 16, 13, 22]
    : [14, 14, 17, 18, 24, 13, 24, 18, 24, 34, 40, 10, 10, 16, 13, 22];
  payWidths.forEach((w, i) => {
    wsPay.getColumn(i + 1).width = w;
  });

  const payDebitColLetter = isCash ? 'J' : 'L';
  const payCreditColLetter = isCash ? 'K' : 'M';
  const payAmountColLetter = isCash ? 'L' : 'N';
  const payAmountColNum = isCash ? 12 : 14;
  const payDebitColNum = isCash ? 10 : 12;
  const payCreditColNum = isCash ? 11 : 13;

  summary.paymentRows.forEach((entry, idx) => {
    const r = wsPay.getRow(2 + idx);
    r.height = 21;
    r.values = isCash
      ? [
          entry.postingDate,
          entry.voucherDate,
          entry.voucherNo,
          entry.objectCode,
          entry.objectName,
          entry.objectName,
          entry.objectAddress,
          entry.headerDescription,
          entry.lineDescription,
          entry.debitAccount,
          entry.creditAccount,
          entry.amount,
          entry.projectCode,
          entry.contractNumber,
        ]
      : [
          entry.postingDate,
          entry.voucherDate,
          entry.voucherNo,
          company.bankAccount || '',
          company.bankName || '',
          entry.objectCode,
          entry.objectName,
          entry.receiverBankAccount,
          entry.receiverBankName,
          entry.headerDescription,
          entry.lineDescription,
          entry.debitAccount,
          entry.creditAccount,
          entry.amount,
          entry.projectCode,
          entry.contractNumber,
        ];

    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10 };
      cell.border = THIN_BORDER;
      if (colNum === payAmountColNum) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === payDebitColNum || colNum === payCreditColNum) {
        cell.numFmt = '@';
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (
        (isCash && (colNum === 5 || colNum === 6 || colNum === 7 || colNum === 8 || colNum === 9)) ||
        (!isCash && (colNum === 5 || colNum === 7 || colNum === 9 || colNum === 10 || colNum === 11))
      ) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  const payLastRow = Math.max(2, summary.paymentRows.length + 1);

  // =========================================================================
  // SHEET 3: DM_Doi_Tuong_Cong_Trinh (Master Data to import into MISA first)
  // =========================================================================
  const wsMaster = wb.addWorksheet('DM_Doi_Tuong_Cong_Trinh');
  setupA4Landscape(wsMaster);

  wsMaster.mergeCells('A1:G1');
  wsMaster.getCell('A1').value = `DANH MỤC CÔNG TRÌNH / ĐTTHCP & ĐỐI TƯỢNG NHÂN SỰ (KHAI BÁO TRƯỚC KHI IMPORT CHỨNG TỪ MISA)`;
  wsMaster.getCell('A1').font = { name: FONT_NAME, size: 12, bold: true };

  wsMaster.getRow(3).values = [
    'Mã công trình (*)',
    'Tên công trình (*)',
    'Số hợp đồng giao khoán',
    'Ngày bắt đầu',
    'Ngày kết thúc',
    'Quỹ khoán năm (đ)',
    'Khoản mục CP mặc định',
  ];
  styleMisaHeader(wsMaster.getRow(3));
  [16, 40, 24, 14, 14, 18, 20].forEach((w, i) => {
    wsMaster.getColumn(i + 1).width = w;
  });

  plan.projects.forEach((p, idx) => {
    const r = wsMaster.getRow(4 + idx);
    r.height = 20;
    r.values = [
      p.code,
      p.name,
      p.contractNumber,
      formatDateVN(p.startDate),
      formatDateVN(p.endDate),
      p.allocatedBudget,
      options.costItemCode.trim() || 'NCTT',
    ];
    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10 };
      cell.border = THIN_BORDER;
      if (colNum === 6) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  const workerTitleRow = 6 + plan.projects.length;
  wsMaster.mergeCells(`A${workerTitleRow}:G${workerTitleRow}`);
  wsMaster.getCell(`A${workerTitleRow}`).value = 'DANH MỤC ĐỐI TƯỢNG / NHÂN VIÊN KHOÁN (IMPORT PHÂN HỆ DANH MỤC -> NHÂN VIÊN / ĐỐI TƯỢNG)';
  wsMaster.getCell(`A${workerTitleRow}`).font = { name: FONT_NAME, size: 11, bold: true };

  const workerHeaderRow = workerTitleRow + 1;
  wsMaster.getRow(workerHeaderRow).values = [
    'Mã đối tượng (*)',
    'Tên đối tượng (*)',
    'Số CCCD',
    'MST cá nhân',
    'Địa chỉ',
    'Số tài khoản NH',
    'Tên ngân hàng',
  ];
  styleMisaHeader(wsMaster.getRow(workerHeaderRow));

  workers.forEach((w, idx) => {
    const r = wsMaster.getRow(workerHeaderRow + 1 + idx);
    r.height = 20;
    r.values = [
      w.code,
      w.fullName,
      w.cccd,
      w.mstCaNhan,
      w.address,
      w.bankAccount || '',
      w.bankName || '',
    ];
    r.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10 };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNum === 2 || colNum === 5 || colNum === 7 ? 'left' : 'center',
      };
    });
  });

  // =========================================================================
  // SHEET 4: Tong_Hop_Doi_Chieu_So (Live SUMIF Trial Balance + MISA Guide)
  // =========================================================================
  const wsCheck = wb.addWorksheet('Tong_Hop_Doi_Chieu_So');
  setupA4Landscape(wsCheck);

  wsCheck.mergeCells('A1:F1');
  wsCheck.getCell('A1').value = `BẢNG ĐỐI CHIẾU SỐ LIỆU ĐỊNH KHOẢN IMPORT MISA SME / AMIS — NĂM ${company.fiscalYear}`;
  wsCheck.getCell('A1').font = { name: FONT_NAME, size: 13, bold: true };
  wsCheck.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

  wsCheck.mergeCells('A2:F2');
  wsCheck.getCell('A2').value = `Đơn vị: ${company.name} (MST: ${company.mst}) | Chế độ kế toán: ${stdLabel}`;
  wsCheck.getCell('A2').font = { name: FONT_NAME, size: 10, italic: true };
  wsCheck.getCell('A2').alignment = { horizontal: 'center' };

  wsCheck.getRow(4).values = [
    'Số hiệu TK',
    'Tên tài khoản kế toán',
    'Tổng phát sinh Nợ (SUMIF)',
    'Tổng phát sinh Có (SUMIF)',
    'Chênh lệch Nợ - Có',
    'Ý nghĩa kiểm soát sổ sách',
  ];
  styleMisaHeader(wsCheck.getRow(4));
  [14, 34, 22, 22, 20, 42].forEach((w, i) => {
    wsCheck.getColumn(i + 1).width = w;
  });

  const payableMeta = MISA_PAYABLE_ACCOUNT_META[options.payableAccount];

  const accountRows: Array<{ acc: string; name: string; note: string }> =
    summary.costDebitAccount === '641'
      ? [
          {
            acc: '641',
            name: 'Chi phí bán hàng (Nhân công lắp đặt kèm bán thiết bị/hàng hóa)',
            note: 'Ghi nhận trực tiếp vào Chi phí bán hàng theo từng đơn hàng/công trình lắp đặt',
          },
          {
            acc: options.payableAccount,
            name: payableMeta.name,
            note: payableMeta.note,
          },
          {
            acc: '3335',
            name: 'Thuế thu nhập cá nhân phải nộp',
            note: 'Khớp Tổng thuế TNCN 10% trên Phụ lục 05-2/BK-QTT-TNCN',
          },
          {
            acc: summary.cashAccount,
            name: summary.cashAccount === '1111' ? 'Tiền mặt (VND)' : 'Tiền gửi ngân hàng (VND)',
            note: 'Khớp Tổng thực lĩnh đã thanh toán trên bảng lương khoán',
          },
        ]
      : options.standard === 'TT99'
        ? [
            {
              acc: '622',
              name: 'Chi phí nhân công trực tiếp',
              note: options.includeClosingEntryTT99
                ? 'Phải bằng 0 sau khi kết chuyển sang TK 154'
                : 'Chưa kết chuyển (kết chuyển cuối kỳ trên MISA)',
            },
            {
              acc: '154',
              name: 'Chi phí sản xuất, kinh doanh dở dang',
              note: 'Tập hợp giá thành nhân công theo từng Mã công trình / đơn hàng',
            },
            {
              acc: options.payableAccount,
              name: payableMeta.name,
              note: payableMeta.note,
            },
            {
              acc: '3335',
              name: 'Thuế thu nhập cá nhân phải nộp',
              note: 'Khớp Tổng thuế TNCN 10% trên Phụ lục 05-2/BK-QTT-TNCN',
            },
            {
              acc: summary.cashAccount,
              name: summary.cashAccount === '1111' ? 'Tiền mặt (VND)' : 'Tiền gửi ngân hàng (VND)',
              note: 'Khớp Tổng thực lĩnh đã thanh toán trên bảng lương khoán',
            },
          ]
        : [
            {
              acc: '154',
              name: 'Chi phí sản xuất, kinh doanh dở dang (TT 133)',
              note: 'Tập hợp thẳng CP nhân công theo Mã công trình / đơn hàng & KMCP NCTT',
            },
            {
              acc: options.payableAccount,
              name: payableMeta.name,
              note: payableMeta.note,
            },
            {
              acc: '3335',
              name: 'Thuế thu nhập cá nhân phải nộp',
              note: 'Khớp Tổng thuế TNCN 10% trên Phụ lục 05-2/BK-QTT-TNCN',
            },
            {
              acc: summary.cashAccount,
              name: summary.cashAccount === '1111' ? 'Tiền mặt (VND)' : 'Tiền gửi ngân hàng (VND)',
              note: 'Khớp Tổng thực lĩnh đã thanh toán trên bảng lương khoán',
            },
          ];

  const checkStart = 5;
  accountRows.forEach((item, idx) => {
    const rIdx = checkStart + idx;
    const row = wsCheck.getRow(rIdx);
    row.height = 22;

    const debitFormula = `SUMIF(NVK_Hach_Toan_Khoan!$F$2:$F$${nvkLastRow},A${rIdx},NVK_Hach_Toan_Khoan!$H$2:$H$${nvkLastRow})+SUMIF(${paySheetName}!$${payDebitColLetter}$2:$${payDebitColLetter}$${payLastRow},A${rIdx},${paySheetName}!$${payAmountColLetter}$2:$${payAmountColLetter}$${payLastRow})`;
    const creditFormula = `SUMIF(NVK_Hach_Toan_Khoan!$G$2:$G$${nvkLastRow},A${rIdx},NVK_Hach_Toan_Khoan!$H$2:$H$${nvkLastRow})+SUMIF(${paySheetName}!$${payCreditColLetter}$2:$${payCreditColLetter}$${payLastRow},A${rIdx},${paySheetName}!$${payAmountColLetter}$2:$${payAmountColLetter}$${payLastRow})`;

    row.values = [
      item.acc,
      item.name,
      { formula: debitFormula },
      { formula: creditFormula },
      { formula: `C${rIdx}-D${rIdx}` },
      item.note,
    ];
    row.eachCell((cell, colNum) => {
      cell.font = { name: FONT_NAME, size: 10, bold: colNum === 1 };
      cell.border = THIN_BORDER;
      if (colNum === 1) {
        cell.numFmt = '@';
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNum >= 3 && colNum <= 5) {
        cell.numFmt = MONEY_FMT;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  const checkEnd = checkStart + accountRows.length - 1;
  const totalCheckIdx = checkEnd + 1;
  const totalCheckRow = wsCheck.getRow(totalCheckIdx);
  totalCheckRow.height = 24;
  wsCheck.mergeCells(`A${totalCheckIdx}:B${totalCheckIdx}`);
  totalCheckRow.getCell(1).value = 'TỔNG CỘNG PHÁT SINH CÂN ĐỐI (NỢ = CÓ)';
  totalCheckRow.getCell(3).value = { formula: `SUM(C${checkStart}:C${checkEnd})` };
  totalCheckRow.getCell(4).value = { formula: `SUM(D${checkStart}:D${checkEnd})` };
  totalCheckRow.getCell(5).value = { formula: `C${totalCheckIdx}-D${totalCheckIdx}` };
  totalCheckRow.getCell(6).value = 'Chênh lệch Nợ - Có toàn sổ phải luôn bằng 0';
  totalCheckRow.eachCell((cell, colNum) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true };
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    if (colNum >= 3 && colNum <= 5) {
      cell.numFmt = MONEY_FMT;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });

  // Practical 4-step import guide for MISA SME / AMIS
  const guideStart = totalCheckIdx + 2;
  const objectHint =
    options.payableAccount === '331'
      ? 'Danh mục Nhà cung cấp (vì đang chọn TK 331)'
      : 'Danh mục Nhân viên / Đối tượng';
  const guideLines = [
    'HƯỚNG DẪN 4 BƯỚC NHẬP KHẨU VÀO MISA SME / MISA AMIS KẾ TOÁN:',
    `Bước 1: Khai báo hoặc Import trước Danh mục Công trình / ĐTTHCP và ${objectHint} từ Sheet [DM_Doi_Tuong_Cong_Trinh], và tạo Khoản mục chi phí "${options.costItemCode.trim() || 'NCTT'}".`,
    'Bước 2: Mở Phân hệ Tổng hợp → Chứng từ nghiệp vụ khác → Nhập từ Excel → Chọn Sheet [NVK_Hach_Toan_Khoan] (Dòng tiêu đề = 1). MISA sẽ tự ghép cột Ngày hạch toán, Số chứng từ, TK Nợ, TK Có, Số tiền, Mã công trình.',
    `Bước 3: Mở Phân hệ ${isCash ? 'Quỹ → Phiếu chi' : 'Ngân hàng → Chi tiền gửi (Ủy nhiệm chi)'} → Nhập từ Excel → Chọn Sheet [${paySheetName}] (Dòng tiêu đề = 1) để ghi nhận thanh toán thực lĩnh cho công nhân/tổ đội.`,
    `Bước 4: Kiểm tra lại Bảng cân đối tài khoản trên MISA: TK ${options.payableAccount} (${payableMeta.name}) dư cuối kỳ = 0; ${
      summary.costDebitAccount === '641'
        ? 'TK 641 ghi nhận đủ chi phí bán hàng (nhân công lắp đặt kèm bán thiết bị/hàng hóa) theo từng đơn hàng.'
        : `${options.standard === 'TT99' ? 'TK 622 dư cuối kỳ = 0; ' : ''}TK 154 tập hợp đủ chi phí nhân công theo từng Mã công trình / đơn hàng.`
    }`,
  ];

  guideLines.forEach((line, i) => {
    const rIdx = guideStart + i;
    wsCheck.mergeCells(`A${rIdx}:F${rIdx}`);
    const cell = wsCheck.getCell(`A${rIdx}`);
    cell.value = line;
    cell.font = { name: FONT_NAME, size: 10, bold: i === 0 };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    wsCheck.getRow(rIdx).height = i === 0 ? 22 : 28;
  });

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
