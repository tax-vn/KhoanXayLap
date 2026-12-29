import {
  AccountingStandard,
  Company,
  ExpenseAccount,
  FiscalPlanSnapshot,
  Worker,
} from '../types/schema';
import { formatDateVN } from '../exporters/vietnameseMoney';
import { resolveExpenseAccount, resolveIndustryMode } from '../utils/industryTerminology';

export type MisaDetailMode = 'BY_WORKER' | 'BY_LEADER';
export type MisaPayableAccount = '334' | '3348' | '3341' | '331' | '3388';

export const MISA_EXPENSE_ACCOUNT_META: Record<
  ExpenseAccount,
  { name: string; shortLabel: string; note: string }
> = {
  '154': {
    name: 'Chi phí SXKD dở dang — Dịch vụ lắp đặt / xây lắp',
    shortLabel: 'TK 154 — Chi phí SXKD dở dang (Dịch vụ lắp đặt / xây lắp)',
    note: 'Tập hợp giá thành nhân công theo từng công trình/đơn hàng dịch vụ (TT 133: Nợ 154; TT 99: Nợ 622 rồi kết chuyển Nợ 154 / Có 622).',
  },
  '641': {
    name: 'Chi phí bán hàng — Lắp đặt đi kèm bán thiết bị/hàng hóa',
    shortLabel: 'TK 641 — Chi phí bán hàng (Lắp đặt kèm bán thiết bị)',
    note: 'Ghi nhận thẳng vào Chi phí bán hàng (Nợ 641 / Có TK phải trả) khi nhân công lắp đặt phục vụ bán máy móc, thiết bị, hàng hóa.',
  },
};

export const MISA_PAYABLE_ACCOUNT_META: Record<
  MisaPayableAccount,
  { name: string; shortLabel: string; note: string }
> = {
  '334': {
    name: 'Phải trả người lao động (cấp 1)',
    shortLabel: '334 — Phải trả NLĐ (TT 133 chuẩn)',
    note: 'Khớp trực tiếp Sổ cái 334 với tờ khai quyết toán 05-2/BK-QTT-TNCN; dư cuối kỳ = 0 khi chi trả đủ.',
  },
  '3348': {
    name: 'Phải trả người lao động khác (nhân công khoán/thời vụ)',
    shortLabel: '3348 — Phải trả NLĐ khác (Khuyến nghị tách BHXH)',
    note: 'Tách bạch với TK 3341 (nhân viên đóng BHXH) nhưng vẫn khớp tổng 334 với 05/QTT-TNCN; dư cuối = 0.',
  },
  '3341': {
    name: 'Phải trả công nhân viên',
    shortLabel: '3341 — Phải trả công nhân viên',
    note: 'Dùng khi đơn vị hạch toán chung nhân công khoán vào TK 3341; cần giải trình tách quỹ đóng BHXH.',
  },
  '331': {
    name: 'Phải trả cho người bán / Tổ đội nhận khoán',
    shortLabel: '331 — Phải trả người bán / Đội khoán (Công nợ)',
    note: 'Thuận tiện theo dõi công nợ tạm ứng – thanh toán từng tổ đội trên MISA; cuối năm lập bảng đối chiếu sang 05-2/BK-QTT-TNCN.',
  },
  '3388': {
    name: 'Phải trả, phải nộp khác (Khoán nhân công ngoài quỹ lương)',
    shortLabel: '3388 — Phải trả, phải nộp khác',
    note: 'Tách hoàn toàn khỏi quỹ lương 334; cuối năm nhớ cộng phần tiền công trên 3388 khi đối chiếu tờ khai 05-2BK.',
  },
};

export interface MisaExportOptions {
  standard: AccountingStandard;
  expenseAccount: ExpenseAccount; // '154' (SXKD dở dang) | '641' (Chi phí bán hàng — lắp đặt kèm bán thiết bị)
  payableAccount: MisaPayableAccount;
  detailMode: MisaDetailMode;
  includeClosingEntryTT99: boolean; // Nợ 154 / Có 622 cuối mỗi đợt theo TT 99/2025 (khi chọn TK 154)
  costItemCode: string; // Mặc định: NCTT
}

export interface MisaJournalRow {
  voucherType: 'NVK' | 'PC' | 'UNC';
  postingDate: string; // DD/MM/YYYY
  voucherDate: string; // DD/MM/YYYY
  voucherNo: string;
  headerDescription: string;
  lineDescription: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  objectCode: string;
  objectName: string;
  objectAddress: string;
  receiverBankAccount: string;
  receiverBankName: string;
  projectCode: string;
  costObjectCode: string;
  costItemCode: string;
  contractNumber: string;
  entryKind: 'COST' | 'PIT' | 'CLOSING' | 'PAYMENT';
}

export interface MisaPreviewSummary {
  nvkRows: MisaJournalRow[];
  paymentRows: MisaJournalRow[];
  paymentVoucherType: 'PC' | 'UNC';
  cashAccount: '1111' | '1121';
  costDebitAccount: '154' | '622' | '641';
  expenseAccount: ExpenseAccount;
  payableAccount: string;
  totalCost: number;
  totalTax: number;
  totalNetPaid: number;
  totalClosing: number;
}

export function getDefaultMisaOptions(
  standard: AccountingStandard = 'TT133',
  expenseAccount: ExpenseAccount = '154'
): MisaExportOptions {
  return {
    standard,
    expenseAccount,
    payableAccount: standard === 'TT133' ? '334' : '3348',
    detailMode: 'BY_WORKER',
    includeClosingEntryTT99: true,
    costItemCode: 'NCTT',
  };
}

/**
 * Pure deterministic Vietnamese accounting journal engine (TT 133/2016 & TT 99/2025)
 * with zero external dependencies so live previews stay lightweight in the main bundle.
 */
export function buildMisaJournalEntries(
  company: Company,
  workers: Worker[],
  plan: FiscalPlanSnapshot,
  options: MisaExportOptions
): MisaPreviewSummary {
  const workerMap = new Map(workers.map((w) => [w.id, w]));
  const isCash = plan.paymentMethod === 'TIEN_MAT';
  const isPayToLeader = plan.paymentMethod === 'CHUYEN_KHOAN_TO_TRUONG';
  const isInstall = resolveIndustryMode(company) === 'LAP_DAT';
  const expenseAccount: ExpenseAccount = options.expenseAccount || resolveExpenseAccount(company);
  const paymentVoucherType: 'PC' | 'UNC' = isCash ? 'PC' : 'UNC';
  const cashAccount: '1111' | '1121' = isCash ? '1111' : '1121';
  const costDebitAccount: '154' | '622' | '641' =
    expenseAccount === '641'
      ? '641'
      : options.standard === 'TT99'
        ? '622'
        : '154';
  const payable = options.payableAccount;
  const costItemCode = options.costItemCode.trim() || 'NCTT';
  const laborLabel = isInstall ? 'nhân công lắp đặt' : 'nhân công khoán';
  const leaderRoleLabel = isInstall ? 'Tổ trưởng KT' : 'Tổ trưởng';

  const nvkRows: MisaJournalRow[] = [];
  const paymentRows: MisaJournalRow[] = [];

  let totalCost = 0;
  let totalTax = 0;
  let totalNetPaid = 0;
  let totalClosing = 0;

  let nvkSeq = 0;
  let paySeq = 0;

  for (const proj of plan.projects) {
    const leader = workerMap.get(proj.teamLeaderId);
    const leaderCode = leader?.code || 'TT_DOI';
    const leaderName = leader?.fullName || `${leaderRoleLabel} nhận khoán`;
    const leaderAddress = leader?.address || proj.location || '';
    const leaderBankAcc = leader?.bankAccount || '';
    const leaderBankName = leader?.bankName || '';

    for (const batch of proj.batches) {
      if (batch.budgetAmount <= 0 || batch.workerAllocations.length === 0) continue;

      nvkSeq++;
      paySeq++;
      const batchTag = `Đợt ${String(batch.batchNumber).padStart(2, '0')} (T${String(batch.month).padStart(2, '0')}/${company.fiscalYear})`;
      const accDate = formatDateVN(batch.acceptanceDate);
      const payDate = formatDateVN(batch.paymentDate);
      const nvkNo = `NVK${String(nvkSeq).padStart(3, '0')}-${proj.code}`;
      const payPrefix = isCash ? 'PC' : 'UNC';
      const payNo = `${payPrefix}${String(paySeq).padStart(3, '0')}-${proj.code}`;
      const nvkHeaderDesc = `Hạch toán chi phí ${laborLabel} ${proj.code} ${batchTag} theo HĐ ${proj.contractNumber}`;
      const payHeaderDesc = `${isCash ? 'Chi tiền mặt' : 'Chuyển khoản'} thanh toán tiền ${laborLabel} ${proj.code} ${batchTag}`;

      if (options.detailMode === 'BY_WORKER') {
        for (const alloc of batch.workerAllocations) {
          const w = workerMap.get(alloc.workerId);
          const wCode = w?.code || alloc.workerId;
          const wName = w?.fullName || alloc.workerId;
          const wAddress = w?.address || '';

          if (alloc.grossAmount > 0) {
            nvkRows.push({
              voucherType: 'NVK',
              postingDate: accDate,
              voucherDate: accDate,
              voucherNo: nvkNo,
              headerDescription: nvkHeaderDesc,
              lineDescription: `CP nhân công khoán ${proj.code} ${batchTag} - ${wName} (${alloc.workDays} công)`,
              debitAccount: costDebitAccount,
              creditAccount: payable,
              amount: alloc.grossAmount,
              objectCode: wCode,
              objectName: wName,
              objectAddress: wAddress,
              receiverBankAccount: w?.bankAccount || '',
              receiverBankName: w?.bankName || '',
              projectCode: proj.code,
              costObjectCode: proj.code,
              costItemCode,
              contractNumber: proj.contractNumber,
              entryKind: 'COST',
            });
            totalCost += alloc.grossAmount;
          }

          if (alloc.taxAmount > 0) {
            nvkRows.push({
              voucherType: 'NVK',
              postingDate: accDate,
              voucherDate: accDate,
              voucherNo: nvkNo,
              headerDescription: nvkHeaderDesc,
              lineDescription: `Khấu trừ thuế TNCN 10% khoán ${proj.code} ${batchTag} - ${wName}`,
              debitAccount: payable,
              creditAccount: '3335',
              amount: alloc.taxAmount,
              objectCode: wCode,
              objectName: wName,
              objectAddress: wAddress,
              receiverBankAccount: '',
              receiverBankName: '',
              projectCode: proj.code,
              costObjectCode: proj.code,
              costItemCode: '',
              contractNumber: proj.contractNumber,
              entryKind: 'PIT',
            });
            totalTax += alloc.taxAmount;
          }

          if (alloc.netAmount > 0 && !isPayToLeader) {
            paymentRows.push({
              voucherType: paymentVoucherType,
              postingDate: payDate,
              voucherDate: payDate,
              voucherNo: payNo,
              headerDescription: payHeaderDesc,
              lineDescription: `Thanh toán thực lĩnh khoán ${proj.code} ${batchTag} - ${wName}`,
              debitAccount: payable,
              creditAccount: cashAccount,
              amount: alloc.netAmount,
              objectCode: wCode,
              objectName: wName,
              objectAddress: wAddress,
              receiverBankAccount: w?.bankAccount || '',
              receiverBankName: w?.bankName || '',
              projectCode: proj.code,
              costObjectCode: proj.code,
              costItemCode: '',
              contractNumber: proj.contractNumber,
              entryKind: 'PAYMENT',
            });
            totalNetPaid += alloc.netAmount;
          }
        }

        if (isPayToLeader) {
          for (const alloc of batch.workerAllocations) {
            if (alloc.netAmount <= 0) continue;
            const w = workerMap.get(alloc.workerId);
            paymentRows.push({
              voucherType: 'UNC',
              postingDate: payDate,
              voucherDate: payDate,
              voucherNo: payNo,
              headerDescription: `${payHeaderDesc} (Chi hộ qua Tổ trưởng ${leaderName} theo GUQ)`,
              lineDescription: `Thanh toán thực lĩnh ${proj.code} ${batchTag} - ${w?.fullName || alloc.workerId} (nhận qua TT ${leaderName})`,
              debitAccount: payable,
              creditAccount: '1121',
              amount: alloc.netAmount,
              objectCode: w?.code || alloc.workerId,
              objectName: w?.fullName || alloc.workerId,
              objectAddress: leaderAddress,
              receiverBankAccount: leaderBankAcc,
              receiverBankName: leaderBankName,
              projectCode: proj.code,
              costObjectCode: proj.code,
              costItemCode: '',
              contractNumber: proj.contractNumber,
              entryKind: 'PAYMENT',
            });
            totalNetPaid += alloc.netAmount;
          }
        }
      } else {
        nvkRows.push({
          voucherType: 'NVK',
          postingDate: accDate,
          voucherDate: accDate,
          voucherNo: nvkNo,
          headerDescription: nvkHeaderDesc,
          lineDescription: `Chi phí nhân công khoán ${proj.code} ${batchTag} (${batch.workerAllocations.length} CN - Tổ trưởng ${leaderName})`,
          debitAccount: costDebitAccount,
          creditAccount: payable,
          amount: batch.budgetAmount,
          objectCode: leaderCode,
          objectName: leaderName,
          objectAddress: leaderAddress,
          receiverBankAccount: leaderBankAcc,
          receiverBankName: leaderBankName,
          projectCode: proj.code,
          costObjectCode: proj.code,
          costItemCode,
          contractNumber: proj.contractNumber,
          entryKind: 'COST',
        });
        totalCost += batch.budgetAmount;

        if (batch.taxAmount > 0) {
          nvkRows.push({
            voucherType: 'NVK',
            postingDate: accDate,
            voucherDate: accDate,
            voucherNo: nvkNo,
            headerDescription: nvkHeaderDesc,
            lineDescription: `Khấu trừ thuế TNCN 10% tổ khoán ${proj.code} ${batchTag} (Tổ trưởng ${leaderName})`,
            debitAccount: payable,
            creditAccount: '3335',
            amount: batch.taxAmount,
            objectCode: leaderCode,
            objectName: leaderName,
            objectAddress: leaderAddress,
            receiverBankAccount: '',
            receiverBankName: '',
            projectCode: proj.code,
            costObjectCode: proj.code,
            costItemCode: '',
            contractNumber: proj.contractNumber,
            entryKind: 'PIT',
          });
          totalTax += batch.taxAmount;
        }

        if (batch.netAmount > 0) {
          paymentRows.push({
            voucherType: paymentVoucherType,
            postingDate: payDate,
            voucherDate: payDate,
            voucherNo: payNo,
            headerDescription: payHeaderDesc,
            lineDescription: `Thanh toán thực lĩnh tổ khoán ${proj.code} ${batchTag} cho Tổ trưởng ${leaderName}`,
            debitAccount: payable,
            creditAccount: cashAccount,
            amount: batch.netAmount,
            objectCode: leaderCode,
            objectName: leaderName,
            objectAddress: leaderAddress,
            receiverBankAccount: leaderBankAcc,
            receiverBankName: leaderBankName,
            projectCode: proj.code,
            costObjectCode: proj.code,
            costItemCode: '',
            contractNumber: proj.contractNumber,
            entryKind: 'PAYMENT',
          });
          totalNetPaid += batch.netAmount;
        }
      }

      if (
        expenseAccount === '154' &&
        options.standard === 'TT99' &&
        options.includeClosingEntryTT99
      ) {
        const kcNo = `KC${String(nvkSeq).padStart(3, '0')}-${proj.code}`;
        nvkRows.push({
          voucherType: 'NVK',
          postingDate: accDate,
          voucherDate: accDate,
          voucherNo: kcNo,
          headerDescription: `Kết chuyển chi phí nhân công trực tiếp sang SXKD dở dang ${proj.code} ${batchTag}`,
          lineDescription: `Kết chuyển CP nhân công trực tiếp ${proj.code} ${batchTag} sang TK 154 (TT 99/2025)`,
          debitAccount: '154',
          creditAccount: '622',
          amount: batch.budgetAmount,
          objectCode: '',
          objectName: '',
          objectAddress: '',
          receiverBankAccount: '',
          receiverBankName: '',
          projectCode: proj.code,
          costObjectCode: proj.code,
          costItemCode,
          contractNumber: proj.contractNumber,
          entryKind: 'CLOSING',
        });
        totalClosing += batch.budgetAmount;
      }
    }
  }

  return {
    nvkRows,
    paymentRows,
    paymentVoucherType,
    cashAccount,
    costDebitAccount,
    expenseAccount,
    payableAccount: payable,
    totalCost,
    totalTax,
    totalNetPaid,
    totalClosing,
  };
}
