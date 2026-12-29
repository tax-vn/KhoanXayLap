import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
} from 'lucide-react';
import { Company, FiscalPlanSnapshot, RiskAlert, Worker } from '../types/schema';
import { computeWorkerAnnualSummaries } from '../engine/deterministicEngine';
import { formatVND } from '../exporters/vietnameseMoney';

interface RiskAuditViewProps {
  company: Company;
  workers: Worker[];
  plan: FiscalPlanSnapshot;
  isLocked: boolean;
  onAutoFixAll: () => void;
  onNavigate: (tab: 'workers' | 'projects' | 'distribution') => void;
}

export const RiskAuditView: React.FC<RiskAuditViewProps> = ({
  company,
  workers,
  plan,
  isLocked,
  onAutoFixAll,
  onNavigate,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | RiskAlert['severity']>('ALL');

  const errorCount = plan.risks.filter((r) => r.severity === 'ERROR').length;
  const warningCount = plan.risks.filter((r) => r.severity === 'WARNING').length;
  const infoCount = plan.risks.filter((r) => r.severity === 'INFO').length;

  const filteredRisks = useMemo(() => {
    if (severityFilter === 'ALL') return plan.risks;
    return plan.risks.filter((r) => r.severity === severityFilter);
  }, [plan.risks, severityFilter]);

  const workerSummaries = useMemo(
    () => computeWorkerAnnualSummaries(company, workers, plan),
    [company, workers, plan]
  );

  return (
    <div className="space-y-8">
      {/* Audit Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-8">
          <div>
            <div className="text-xs text-slate-500">Lỗi nghiêm trọng (Rủi ro loại chi phí)</div>
            <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${errorCount > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
              {errorCount}
            </div>
          </div>
          <div className="h-10 w-px bg-slate-200 hidden sm:block" />
          <div>
            <div className="text-xs text-slate-500">Cảnh báo thuế / BHXH</div>
            <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${warningCount > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
              {warningCount}
            </div>
          </div>
          <div className="h-10 w-px bg-slate-200 hidden sm:block" />
          <div>
            <div className="text-xs text-slate-500">Ngưỡng giảm trừ gia cảnh {company.fiscalYear}</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
              {formatVND(company.pitDeductionAnnual)} đ/năm
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isLocked}
          onClick={onAutoFixAll}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Tự động cân bằng & Chống trùng toàn năm
        </button>
      </section>

      {/* Risk Findings List */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kết quả Kiểm tra Rủi ro Thanh tra Thuế & BHXH</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              10 bộ quy tắc kiểm soát tự động: Trùng công · Mốc hóa đơn đầu ra · Khớp 3 chiều · Ngưỡng CK08 · Rủi ro BHXH bắt buộc
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['ALL', `Tất cả (${plan.risks.length})`],
                ['ERROR', `Lỗi (${errorCount})`],
                ['WARNING', `Cảnh báo (${warningCount})`],
                ['INFO', `Lưu ý (${infoCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSeverityFilter(key)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  severityFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {filteredRisks.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
              <div className="mt-3 text-sm font-semibold text-slate-900">
                Hồ sơ khoán năm {company.fiscalYear} đạt chuẩn sạch rủi ro!
              </div>
              <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                Không phát hiện trùng ngày chấm công, sai lệch số học, nghiệm thu sau hóa đơn hay vượt ngưỡng Cam kết 08/CK-TNCN.
              </p>
            </div>
          ) : (
            filteredRisks.map((risk) => (
              <div key={risk.id} className="p-5 flex items-start gap-4 hover:bg-slate-50/70 transition-colors">
                <div className="mt-0.5 shrink-0">
                  {risk.severity === 'ERROR' ? (
                    <AlertCircle className="w-5 h-5 text-red-600" />
                  ) : risk.severity === 'WARNING' ? (
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  ) : (
                    <Info className="w-5 h-5 text-blue-600" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        risk.severity === 'ERROR'
                          ? 'text-red-700'
                          : risk.severity === 'WARNING'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                      }`}
                    >
                      {risk.severity === 'ERROR' ? 'Lỗi nghiêm trọng' : risk.severity === 'WARNING' ? 'Cảnh báo' : 'Lưu ý'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-mono text-slate-500">{risk.code}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900">{risk.title}</h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{risk.detail}</p>
                  <div className="mt-2 text-xs text-slate-700">
                    <strong className="font-semibold text-slate-900">Khuyến nghị xử lý:</strong> {risk.suggestion}
                  </div>
                </div>
                <div className="shrink-0">
                  {risk.workerId ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('workers')}
                      className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Xem công nhân →
                    </button>
                  ) : risk.batchId ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('distribution')}
                      className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Mở đợt →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('projects')}
                      className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Xem công trình →
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Annual 05-2BK-QTT-TNCN Preview Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Đối chiếu Tổng hợp Quyết toán Thuế TNCN (Phụ lục 05-2/BK-QTT-TNCN)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi tổng thu nhập lũy kế cả năm và số ngày công tối đa/tháng của từng công nhân
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Mã NV</th>
                <th className="py-3 px-4">Họ và tên · MST cá nhân</th>
                <th className="py-3 px-4">Công trình tham gia</th>
                <th className="py-3 px-4 text-right">Tổng công</th>
                <th className="py-3 px-4 text-right">Max/tháng (BHXH)</th>
                <th className="py-3 px-4 text-right">Tổng thu nhập (đ)</th>
                <th className="py-3 px-4 text-right">Thuế 10% (đ)</th>
                <th className="py-3 px-4 text-right">Trạng thái CK08</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {workerSummaries.map((st) => {
                const ck08Bad = st.usedCk08 && (st.exceedsPitCap || st.worker.mstCaNhan.trim().length < 10);
                return (
                  <tr key={st.worker.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-700">{st.worker.code}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{st.worker.fullName}</div>
                      <div className="text-xs font-mono text-slate-500">
                        MST: {st.worker.mstCaNhan || 'Thiếu'} · CCCD: {st.worker.cccd || 'Thiếu'}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-mono text-slate-600">
                      {st.projectCodes.length > 0 ? st.projectCodes.join(', ') : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {st.totalDays}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                        st.maxDaysInSingleMonth >= 14 ? 'text-amber-700 font-semibold' : 'text-slate-700'
                      }`}
                    >
                      {st.maxDaysInSingleMonth} ngày
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatVND(st.totalGross)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatVND(st.totalTax)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-xs font-medium whitespace-nowrap">
                      {ck08Bad ? (
                        <span className="text-red-600 font-semibold">Không hợp lệ</span>
                      ) : st.usedCk08 ? (
                        <span className="text-emerald-700">Đủ điều kiện CK08</span>
                      ) : (
                        <span className="text-slate-500">Khấu trừ 10%</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
