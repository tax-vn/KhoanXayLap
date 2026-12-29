import React, { useEffect, useMemo, useState } from 'react';
import {
  BookCheck,
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
} from 'lucide-react';
import {
  AccountingStandard,
  Company,
  ExpenseAccount,
  FiscalPlanSnapshot,
  Worker,
} from '../types/schema';
import type { ZipExportProgress } from '../exporters/zipExporter';
import {
  buildMisaJournalEntries,
  getDefaultMisaOptions,
  MISA_EXPENSE_ACCOUNT_META,
  MISA_PAYABLE_ACCOUNT_META,
  MisaDetailMode,
  MisaExportOptions,
  MisaPayableAccount,
} from '../engine/misaJournalEngine';
import { downloadBlob } from '../exporters/downloadBlob';
import { formatVND } from '../exporters/vietnameseMoney';
import {
  getIndustryLabels,
  resolveAllocationStyle,
  resolveExpenseAccount,
  resolveIndustryMode,
} from '../utils/industryTerminology';

interface ExportCenterViewProps {
  company: Company;
  workers: Worker[];
  plan: FiscalPlanSnapshot;
  onChangeAccountingStandard?: (standard: AccountingStandard) => void;
  onChangeExpenseAccount?: (expenseAccount: ExpenseAccount) => void;
  onOpenGuide?: () => void;
}

export const ExportCenterView: React.FC<ExportCenterViewProps> = ({
  company,
  workers,
  plan,
  onChangeAccountingStandard,
  onChangeExpenseAccount,
  onOpenGuide,
}) => {
  const [exportingZip, setExportingZip] = useState(false);
  const [progress, setProgress] = useState<ZipExportProgress | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [lastExportMsg, setLastExportMsg] = useState<string | null>(null);

  const industryMode = resolveIndustryMode(company);
  const allocationStyle = resolveAllocationStyle(company);
  const labels = getIndustryLabels(industryMode, allocationStyle);
  const isInstallFrameworkMode =
    industryMode === 'LAP_DAT' && allocationStyle === 'DON_HANG_NGAN_NGAY';

  const [misaOptions, setMisaOptions] = useState<MisaExportOptions>(() =>
    getDefaultMisaOptions(
      company.accountingStandard || 'TT133',
      resolveExpenseAccount(company)
    )
  );
  const [previewSheet, setPreviewSheet] = useState<'NVK' | 'PAY'>('NVK');

  useEffect(() => {
    const std = company.accountingStandard || 'TT133';
    const expAcc = resolveExpenseAccount(company);
    setMisaOptions((prev) =>
      prev.standard === std && prev.expenseAccount === expAcc
        ? prev
        : {
            ...prev,
            standard: std,
            expenseAccount: expAcc,
            payableAccount: prev.standard === std ? prev.payableAccount : std === 'TT133' ? '334' : '3348',
          }
    );
  }, [company.id, company.accountingStandard, company.expenseAccount]);

  const workerMap = new Map(workers.map((w) => [w.id, w]));
  const totalBatches = plan.projects.reduce((s, p) => s + p.batches.length, 0);
  const estimatedFileCount =
    (isInstallFrameworkMode ? 6 : 5) + plan.projects.length * 3 + totalBatches * 2;
  const errorCount = plan.risks.filter((r) => r.severity === 'ERROR').length;

  const misaSummary = useMemo(
    () => buildMisaJournalEntries(company, workers, plan, misaOptions),
    [company, workers, plan, misaOptions]
  );

  const handleSelectStandard = (standard: AccountingStandard) => {
    setMisaOptions((prev) => ({
      ...prev,
      standard,
      payableAccount: standard === 'TT133' ? '334' : '3348',
    }));
    onChangeAccountingStandard?.(standard);
  };

  const handleSelectExpenseAccount = (expenseAccount: ExpenseAccount) => {
    setMisaOptions((prev) => ({
      ...prev,
      expenseAccount,
    }));
    onChangeExpenseAccount?.(expenseAccount);
  };

  const handleExportZip = async () => {
    setExportingZip(true);
    setLastExportMsg(null);
    try {
      const { exportFullAuditZipBundle } = await import('../exporters/zipExporter');
      const res = await exportFullAuditZipBundle(company, workers, plan, setProgress, misaOptions);
      setLastExportMsg(
        `Đã xuất thành công ${res.fileName} (${res.fileCount} chứng từ Word, Excel công thức động & file định khoản MISA ${misaOptions.standard}).`
      );
    } finally {
      setExportingZip(false);
    }
  };

  const runSingleDownload = async (key: string, fn: () => Promise<{ blob: Blob; filename: string }>) => {
    setBusyKey(key);
    try {
      const { blob, filename } = await fn();
      downloadBlob(blob, filename);
    } finally {
      setBusyKey(null);
    }
  };

  const previewRows = previewSheet === 'NVK' ? misaSummary.nvkRows : misaSummary.paymentRows;

  return (
    <div className="space-y-6">
      {/* Primary 1-Click ZIP Export Banner */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">
              Xuất trọn bộ Hồ sơ Khoán Nhân công Năm {company.fiscalYear} (.ZIP)
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Sinh trực tiếp phía trình duyệt toàn bộ <strong>{estimatedFileCount} file</strong> gồm văn bản Word chuẩn Nghị định 30 (Times New Roman 13pt, Quốc hiệu Tiêu ngữ, chữ ký), sổ Excel công thức động (<code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">SUM</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">COUNTIF</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">SUMIF</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">ROUND</code>) và file định khoản import MISA SME/AMIS theo {misaOptions.standard === 'TT133' ? 'Thông tư 133' : 'Thông tư 99'}.
            </p>
            <div className="mt-3 text-xs text-slate-500">
              MST {company.mst} · {plan.projects.length} công trình · {totalBatches} đợt nghiệm thu ·{' '}
              <span className={errorCount > 0 ? 'text-red-600 font-semibold' : 'text-emerald-700 font-semibold'}>
                {errorCount === 0 ? '0 lỗi nghiêm trọng — Sẵn sàng in ký' : `Đang còn ${errorCount} lỗi cần rà soát`}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={exportingZip || plan.projects.length === 0}
            onClick={handleExportZip}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {exportingZip ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileArchive className="w-4 h-4" />
            )}
            {exportingZip ? 'Đang tạo bộ hồ sơ ZIP...' : 'Tải trọn bộ hồ sơ (.ZIP)'}
          </button>
        </div>

        {progress && (
          <div className="mt-5 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
              <span>{progress.currentFile}</span>
              <span className="font-mono tabular-nums font-semibold">
                {progress.completedFiles}/{progress.totalFiles} ({progress.percent}%)
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                style={{ width: `${progress.percent}%` }}
                className="h-full bg-blue-700 transition-all duration-150"
              />
            </div>
          </div>
        )}

        {lastExportMsg && (
          <div className="mt-4 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{lastExportMsg}</span>
          </div>
        )}
      </section>

      {/* MISA SME / AMIS Accounting Import Section (TT 133/2016 & TT 99/2025) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <BookCheck className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Xuất Excel Định khoản Ghi sổ MISA SME / MISA AMIS Kế toán
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tự động định khoản sẵn theo Thông tư 133/2016 hoặc Thông tư 99/2025 (thay thế TT 200), gồm 4 sheet: NVK hạch toán chi phí & thuế TNCN, {misaSummary.paymentVoucherType === 'PC' ? 'Phiếu chi (TK 1111)' : 'Ủy nhiệm chi (TK 1121)'}, Danh mục Công trình/Đối tượng và Bảng đối chiếu SUMIF.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busyKey !== null || misaSummary.nvkRows.length === 0}
            onClick={() =>
              runSingleDownload('misa-xlsx', async () => {
                const { generateMisaAccountingXlsx } = await import('../exporters/misaExporter');
                return {
                  blob: await generateMisaAccountingXlsx(company, workers, plan, misaOptions),
                  filename: `Hach_Toan_MISA_${misaOptions.standard}_${company.mst}_${company.fiscalYear}.xlsx`,
                };
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {busyKey === 'misa-xlsx' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Tải Excel Import MISA ({misaOptions.standard})
          </button>
        </div>

        {/* Accounting Configuration Controls */}
        <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Chế độ kế toán áp dụng</label>
            <div className="inline-flex w-full p-0.5 bg-slate-200/80 rounded-md">
              <button
                type="button"
                onClick={() => handleSelectStandard('TT133')}
                className={`flex-1 py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                  misaOptions.standard === 'TT133'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TT 133
              </button>
              <button
                type="button"
                onClick={() => handleSelectStandard('TT99')}
                className={`flex-1 py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                  misaOptions.standard === 'TT99'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TT 99
              </button>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              TK Chi phí đầu ra (154 / 641)
            </label>
            <div className="inline-flex w-full p-0.5 bg-slate-200/80 rounded-md">
              <button
                type="button"
                onClick={() => handleSelectExpenseAccount('154')}
                className={`flex-1 py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                  misaOptions.expenseAccount === '154'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TK 154
              </button>
              <button
                type="button"
                onClick={() => handleSelectExpenseAccount('641')}
                className={`flex-1 py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap ${
                  misaOptions.expenseAccount === '641'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TK 641
              </button>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">TK Công nợ / Phải trả đối ứng</label>
            <select
              value={misaOptions.payableAccount}
              onChange={(e) =>
                setMisaOptions((prev) => ({
                  ...prev,
                  payableAccount: e.target.value as MisaPayableAccount,
                }))
              }
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono text-slate-900"
            >
              {(Object.keys(MISA_PAYABLE_ACCOUNT_META) as MisaPayableAccount[]).map((acc) => (
                <option key={acc} value={acc}>
                  {MISA_PAYABLE_ACCOUNT_META[acc].shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Chi tiết đối tượng hạch toán</label>
            <select
              value={misaOptions.detailMode}
              onChange={(e) =>
                setMisaOptions((prev) => ({
                  ...prev,
                  detailMode: e.target.value as MisaDetailMode,
                }))
              }
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-slate-900"
            >
              <option value="BY_WORKER">Chi tiết từng công nhân (khuyến nghị)</option>
              <option value="BY_LEADER">Gộp theo Tổ trưởng từng đợt</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">Mã khoản mục chi phí (KMCP)</label>
            <input
              type="text"
              value={misaOptions.costItemCode}
              onChange={(e) =>
                setMisaOptions((prev) => ({ ...prev, costItemCode: e.target.value.toUpperCase() }))
              }
              placeholder="NCTT"
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono text-slate-900"
            />
          </div>

          <div className="md:col-span-2 lg:col-span-5 pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70">
            <div className="space-y-0.5 text-xs text-slate-600">
              <div>
                <strong className="font-mono text-slate-900">TK {misaOptions.expenseAccount}:</strong>{' '}
                {MISA_EXPENSE_ACCOUNT_META[misaOptions.expenseAccount].note}
              </div>
              <div>
                <strong className="font-mono text-slate-900">TK {misaOptions.payableAccount}:</strong>{' '}
                {MISA_PAYABLE_ACCOUNT_META[misaOptions.payableAccount].note}
              </div>
            </div>
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                Xem hướng dẫn chi tiết định khoản & nhập MISA →
              </button>
            )}
          </div>

          {misaOptions.standard === 'TT99' && misaOptions.expenseAccount === '154' && (
            <div className="md:col-span-2 lg:col-span-5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={misaOptions.includeClosingEntryTT99}
                  onChange={(e) =>
                    setMisaOptions((prev) => ({
                      ...prev,
                      includeClosingEntryTT99: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>
                  Tự động kèm bút toán kết chuyển cuối đợt <strong className="font-mono text-slate-900">Nợ TK 154 / Có TK 622</strong> theo Thông tư 99/2025/TT-BTC (đảm bảo TK 622 không có số dư cuối kỳ)
                </span>
              </label>
            </div>
          )}
        </div>

        {/* 4 Accounting Summary Figures */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-b border-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">
              Ghi nhận chi phí (Nợ {misaSummary.costDebitAccount} / Có {misaSummary.payableAccount})
            </div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900">
              {formatVND(misaSummary.totalCost)} đ
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">
              Khấu trừ TNCN (Nợ {misaSummary.payableAccount} / Có 3335)
            </div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900">
              {formatVND(misaSummary.totalTax)} đ
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">
              Chi trả thực lĩnh (Nợ {misaSummary.payableAccount} / Có {misaSummary.cashAccount})
            </div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-emerald-700">
              {formatVND(misaSummary.totalNetPaid)} đ
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Tổng dòng định khoản xuất MISA</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900">
              {misaSummary.nvkRows.length} NVK · {misaSummary.paymentRows.length} {misaSummary.paymentVoucherType}
            </div>
          </div>
        </div>

        {/* Live Journal Entries Preview */}
        <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setPreviewSheet('NVK')}
              className={`px-3 py-1 font-medium rounded transition-colors ${
                previewSheet === 'NVK' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sheet 1: NVK Hạch toán ({misaSummary.nvkRows.length} dòng)
            </button>
            <button
              type="button"
              onClick={() => setPreviewSheet('PAY')}
              className={`px-3 py-1 font-medium rounded transition-colors ${
                previewSheet === 'PAY' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sheet 2: {misaSummary.paymentVoucherType === 'PC' ? 'Phiếu chi (PC)' : 'Ủy nhiệm chi (UNC)'} ({misaSummary.paymentRows.length} dòng)
            </button>
          </div>
          <span className="text-xs text-slate-500">
            Hiển thị trước {Math.min(8, previewRows.length)}/{previewRows.length} dòng bút toán đầu tiên
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Ngày HT</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Số CT</th>
                <th className="py-2.5 px-3">Diễn giải chi tiết</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">TK Nợ</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">TK Có</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Số tiền (đ)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Đối tượng</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Mã CT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {previewRows.slice(0, 8).map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  <td className="py-2 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {row.postingDate}
                  </td>
                  <td className="py-2 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {row.voucherNo}
                  </td>
                  <td className="py-2 px-3 text-slate-800 max-w-md truncate" title={row.lineDescription}>
                    {row.lineDescription}
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-semibold text-blue-700 whitespace-nowrap">
                    {row.debitAccount}
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {row.creditAccount}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                    {formatVND(row.amount)}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                    {row.objectCode || '—'}
                  </td>
                  <td className="py-2 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {row.projectCode}
                  </td>
                </tr>
              ))}
              {previewRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    Chưa có đợt nghiệm thu nào được phân bổ. Hãy chạy "Rải chi phí tự động" để sinh định khoản MISA.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Master Annual Documents */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">Hồ sơ Tổng hợp Năm & Cam kết 08/CK-TNCN</h3>
          <p className="text-xs text-slate-500 mt-0.5">Tải lẻ từng file Word / Excel để kiểm tra nhanh trước khi đóng gói</p>
        </div>
        <div className="divide-y divide-slate-200 text-sm">
          <div className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">
                  Sổ Tổng hợp Quyết toán Năm & Phụ lục 05-2/BK-QTT-TNCN (.xlsx)
                </div>
                <div className="text-xs text-slate-500">
                  3 sheet liên kết công thức động SUM, SUMIF, kiểm tra ngưỡng giảm trừ {formatVND(company.pitDeductionAnnual)} đ/năm
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                runSingleDownload('annual-xlsx', async () => {
                  const { generateAnnualTaxSummaryXlsx } = await import('../exporters/excelExporter');
                  return {
                    blob: await generateAnnualTaxSummaryXlsx(company, workers, plan),
                    filename: `Tong_Hop_Quyet_Toan_Nam_TNCN_${company.fiscalYear}.xlsx`,
                  };
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {busyKey === 'annual-xlsx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Tải Excel
            </button>
          </div>

          <div className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70">
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-blue-700 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">
                  Bản Cam kết Mẫu 08/CK-TNCN — Toàn bộ công nhân (.docx)
                </div>
                <div className="text-xs text-slate-500">
                  Chuẩn Thông tư 80/2021/TT-BTC · Mỗi công nhân 1 trang A4 riêng biệt sẵn sàng in ký sống
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                runSingleDownload('ck08-docx', async () => {
                  const { generateCommitment08Docx } = await import('../exporters/wordExporter');
                  return {
                    blob: await generateCommitment08Docx(company, workers, plan),
                    filename: `Cam_Ket_08_CK_TNCN_${company.fiscalYear}.docx`,
                  };
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {busyKey === 'ck08-docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Tải Word
            </button>
          </div>

          {isInstallFrameworkMode && (
            <div className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 bg-blue-50/40">
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-blue-700 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">
                    Hợp đồng Nguyên tắc Giao khoán Lắp đặt Năm {company.fiscalYear} (.docx)
                  </div>
                  <div className="text-xs text-slate-500">
                    Ký 01 bộ hợp đồng khung cho cả năm kèm đơn giá · Từng đơn hàng ngắn ngày dùng Phụ lục / Phiếu giao việc lắp đặt
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  runSingleDownload('framework-docx', async () => {
                    const { generateMasterFrameworkContractDocx } = await import('../exporters/wordExporter');
                    return {
                      blob: await generateMasterFrameworkContractDocx(
                        company,
                        plan.projects,
                        workers,
                        plan
                      ),
                      filename: `01_Hop_Dong_Nguyen_Tac_Lap_Dat_${company.fiscalYear}.docx`,
                    };
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-300 hover:bg-blue-50 rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {busyKey === 'framework-docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                Tải HĐ Nguyên tắc
              </button>
            </div>
          )}

          <div className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70">
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-blue-700 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">
                  Mục lục & Bìa Hồ sơ Giải trình Thanh tra Thuế (.docx)
                </div>
                <div className="text-xs text-slate-500">
                  Danh mục chứng từ kẹp lưu và tổng hợp đối chiếu toàn năm {company.fiscalYear}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                runSingleDownload('checklist-docx', async () => {
                  const { generateAuditChecklistDocx } = await import('../exporters/wordExporter');
                  return {
                    blob: await generateAuditChecklistDocx(company, workers, plan),
                    filename: `Muc_Luc_Ho_So_Giai_Trinh_Thue_${company.fiscalYear}.docx`,
                  };
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {busyKey === 'checklist-docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Tải Word
            </button>
          </div>
        </div>
      </section>

      {/* Per-Project & Per-Batch Directory */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Cây Thư mục Hồ sơ theo từng {labels.entitySingular}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {isInstallFrameworkMode
              ? 'Phiếu giao việc / Phụ lục lắp đặt · Giấy ủy quyền tổ kỹ thuật · BB Nghiệm thu lắp đặt, chạy thử & bàn giao · Bảng chấm công & thanh toán · Thanh lý'
              : labels.isInstallation
                ? 'HĐ Giao khoán lắp đặt · Giấy ủy quyền tổ kỹ thuật · BB Nghiệm thu lắp đặt, chạy thử & bàn giao · Bảng chấm công & thanh toán · Thanh lý'
                : 'Hợp đồng giao khoán · Giấy ủy quyền tổ đội · Biên bản nghiệm thu từng đợt · Bảng chấm công & thanh toán · Thanh lý hợp đồng'}
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {plan.projects.map((proj) => {
            const leader = workerMap.get(proj.teamLeaderId);
            const workerIds = new Set<string>();
            if (proj.teamLeaderId) workerIds.add(proj.teamLeaderId);
            proj.batches.forEach((b) => b.workerAllocations.forEach((a) => workerIds.add(a.workerId)));
            const projWorkers = workers.filter((w) => workerIds.has(w.id));

            return (
              <div key={proj.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="font-mono font-semibold text-sm text-slate-900">{proj.code}</span>
                    <span className="text-sm font-medium text-slate-800">{proj.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        runSingleDownload(`hd-${proj.id}`, async () => {
                          if (isInstallFrameworkMode) {
                            const { generateInstallationTaskOrderDocx } = await import(
                              '../exporters/wordExporter'
                            );
                            return {
                              blob: await generateInstallationTaskOrderDocx(
                                company,
                                proj,
                                leader,
                                projWorkers,
                                plan
                              ),
                              filename: `01_Phieu_Giao_Viec_Lap_Dat_${proj.code}.docx`,
                            };
                          }
                          const { generateLaborContractDocx } = await import(
                            '../exporters/wordExporter'
                          );
                          return {
                            blob: await generateLaborContractDocx(
                              company,
                              proj,
                              leader,
                              projWorkers,
                              plan
                            ),
                            filename: `01_Hop_Dong_Giao_Khoan_${proj.code}.docx`,
                          };
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-slate-200 rounded disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyKey === `hd-${proj.id}`
                        ? 'Đang tạo...'
                        : isInstallFrameworkMode
                          ? 'Phiếu giao việc / Phụ lục (.docx)'
                          : labels.isInstallation
                            ? 'HĐ Giao khoán lắp đặt (.docx)'
                            : 'HĐ Giao khoán (.docx)'}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        runSingleDownload(`guq-${proj.id}`, async () => {
                          const { generateAuthorizationDocx } = await import('../exporters/wordExporter');
                          return {
                            blob: await generateAuthorizationDocx(company, proj, leader, projWorkers),
                            filename: `02_Giay_Uy_Quyen_${proj.code}.docx`,
                          };
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-slate-200 rounded disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyKey === `guq-${proj.id}` ? 'Đang tạo...' : 'Giấy ủy quyền (.docx)'}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        runSingleDownload(`tl-${proj.id}`, async () => {
                          const { generateContractLiquidationDocx } = await import('../exporters/wordExporter');
                          return {
                            blob: await generateContractLiquidationDocx(company, proj, leader, plan),
                            filename: `04_Bien_Ban_Thanh_Ly_${proj.code}.docx`,
                          };
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-slate-200 rounded disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyKey === `tl-${proj.id}` ? 'Đang tạo...' : 'BB Thanh lý (.docx)'}
                    </button>
                  </div>
                </div>

                {proj.batches.length > 0 && (
                  <div className="pl-6 divide-y divide-slate-100 border-t border-slate-100">
                    {proj.batches.map((b) => (
                      <div
                        key={b.id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="text-slate-600">
                          <span className="font-mono font-semibold text-slate-800">
                            Đợt {String(b.batchNumber).padStart(2, '0')} (T{String(b.month).padStart(2, '0')})
                          </span>
                          <span className="mx-2 text-slate-300">·</span>
                          <span className="font-mono tabular-nums">{formatVND(b.budgetAmount)} đ</span>
                          <span className="mx-2 text-slate-300">·</span>
                          <span>
                            {b.workerAllocations.length}{' '}
                            {labels.isInstallation ? 'kỹ thuật viên' : 'công nhân'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              runSingleDownload(`acc-${b.id}`, async () => {
                                const { generateAcceptanceReportDocx } = await import('../exporters/wordExporter');
                                return {
                                  blob: await generateAcceptanceReportDocx(company, proj, b, leader),
                                  filename: labels.isInstallation
                                    ? `03_BB_Nghiem_Thu_Lap_Dat_Chay_Thu_${proj.code}_Dot${String(b.batchNumber).padStart(2, '0')}.docx`
                                    : `03_Bien_Ban_Nghiem_Thu_${proj.code}_Dot${String(b.batchNumber).padStart(2, '0')}.docx`,
                                };
                              })
                            }
                            className="text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap"
                          >
                            {busyKey === `acc-${b.id}`
                              ? 'Đang tạo...'
                              : labels.isInstallation
                                ? 'BB Nghiệm thu lắp đặt & chạy thử (.docx)'
                                : 'BB Nghiệm thu (.docx)'}
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              runSingleDownload(`xl-${b.id}`, async () => {
                                const { generateBatchAttendanceAndPayrollXlsx } = await import('../exporters/excelExporter');
                                return {
                                  blob: await generateBatchAttendanceAndPayrollXlsx(company, proj, b, workers, plan),
                                  filename: `Bang_Cham_Cong_Thanh_Toan_${proj.code}_Dot${String(b.batchNumber).padStart(2, '0')}.xlsx`,
                                };
                              })
                            }
                            className="text-emerald-700 hover:underline disabled:opacity-50 whitespace-nowrap"
                          >
                            {busyKey === `xl-${b.id}` ? 'Đang tạo...' : 'Chấm công & Lương (.xlsx)'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
