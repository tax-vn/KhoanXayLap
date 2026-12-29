import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
} from 'lucide-react';
import { Company, FiscalPlanSnapshot, Worker } from '../types/schema';
import type { ZipExportProgress } from '../exporters/zipExporter';
import { downloadBlob } from '../exporters/downloadBlob';
import { formatVND } from '../exporters/vietnameseMoney';

interface ExportCenterViewProps {
  company: Company;
  workers: Worker[];
  plan: FiscalPlanSnapshot;
}

export const ExportCenterView: React.FC<ExportCenterViewProps> = ({
  company,
  workers,
  plan,
}) => {
  const [exportingZip, setExportingZip] = useState(false);
  const [progress, setProgress] = useState<ZipExportProgress | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [lastExportMsg, setLastExportMsg] = useState<string | null>(null);

  const workerMap = new Map(workers.map((w) => [w.id, w]));
  const totalBatches = plan.projects.reduce((s, p) => s + p.batches.length, 0);
  const estimatedFileCount = 4 + plan.projects.length * 3 + totalBatches * 2;
  const errorCount = plan.risks.filter((r) => r.severity === 'ERROR').length;

  const handleExportZip = async () => {
    setExportingZip(true);
    setLastExportMsg(null);
    try {
      const { exportFullAuditZipBundle } = await import('../exporters/zipExporter');
      const res = await exportFullAuditZipBundle(company, workers, plan, setProgress);
      setLastExportMsg(`Đã xuất thành công ${res.fileName} (${res.fileCount} chứng từ Word & Excel công thức động).`);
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
              Sinh trực tiếp phía trình duyệt toàn bộ <strong>{estimatedFileCount} file</strong> gồm văn bản Word chuẩn Nghị định 30 (Times New Roman 13pt, Quốc hiệu Tiêu ngữ, chữ ký) và sổ Excel công thức động (<code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">SUM</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">COUNTIF</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">SUMIF</code>, <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">ROUND</code>), đóng gói theo cây thư mục giải trình thanh tra thuế.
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
          <h3 className="text-base font-semibold text-slate-900">Cây Thư mục Hồ sơ theo từng Công trình</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Hợp đồng giao khoán · Giấy ủy quyền tổ đội · Biên bản nghiệm thu từng đợt · Bảng chấm công & thanh toán · Thanh lý hợp đồng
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
                          const { generateLaborContractDocx } = await import('../exporters/wordExporter');
                          return {
                            blob: await generateLaborContractDocx(company, proj, leader, projWorkers, plan),
                            filename: `01_Hop_Dong_Giao_Khoan_${proj.code}.docx`,
                          };
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-slate-200 rounded disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyKey === `hd-${proj.id}` ? 'Đang tạo...' : 'HĐ Giao khoán (.docx)'}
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
                          <span>{b.workerAllocations.length} công nhân</span>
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
                                  filename: `03_Bien_Ban_Nghiem_Thu_${proj.code}_Dot${String(b.batchNumber).padStart(2, '0')}.docx`,
                                };
                              })
                            }
                            className="text-blue-700 hover:underline disabled:opacity-50 whitespace-nowrap"
                          >
                            {busyKey === `acc-${b.id}` ? 'Đang tạo...' : 'BB Nghiệm thu (.docx)'}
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
