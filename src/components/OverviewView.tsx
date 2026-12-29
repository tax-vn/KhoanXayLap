import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Play,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import {
  AllocationStyle,
  Company,
  FiscalPlanSnapshot,
  IndustryMode,
  PaymentMethod,
  TaxMethod,
  Worker,
} from '../types/schema';
import { AutoDistributeOptions } from '../engine/deterministicEngine';
import { formatDateVN, formatVND } from '../exporters/vietnameseMoney';
import {
  getDailyRateRange,
  getIndustryLabels,
  resolveAllocationStyle,
  resolveIndustryMode,
} from '../utils/industryTerminology';

interface OverviewViewProps {
  company: Company;
  workers: Worker[];
  plan: FiscalPlanSnapshot;
  onUpdateCompanyConfig: (patch: Partial<Company>) => void;
  onUpdatePlanConfig: (patch: Partial<FiscalPlanSnapshot>) => void;
  onGenerateShortOrders: (orderCount: number) => void;
  onRunDistribute: (options: AutoDistributeOptions) => void;
  onToggleLock: () => void;
  onNavigate: (tab: 'projects' | 'distribution' | 'risks' | 'export') => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  company,
  workers,
  plan,
  onUpdateCompanyConfig,
  onUpdatePlanConfig,
  onGenerateShortOrders,
  onRunDistribute,
  onToggleLock,
  onNavigate,
}) => {
  const [bhxhSafeMode, setBhxhSafeMode] = useState(true);
  const [respectAnnualPitCap, setRespectAnnualPitCap] = useState(true);
  const [preserveProjectBudgets, setPreserveProjectBudgets] = useState(false);
  const [shortOrderCount, setShortOrderCount] = useState(12);

  const industryMode: IndustryMode = resolveIndustryMode(company);
  const allocationStyle: AllocationStyle = resolveAllocationStyle(company);
  const labels = getIndustryLabels(industryMode, allocationStyle);
  const rateBounds = getDailyRateRange(industryMode);

  const metrics = useMemo(() => {
    const totalAllocated = plan.projects.reduce((s, p) => s + p.allocatedBudget, 0);
    const totalBatches = plan.projects.reduce((s, p) => s + p.batches.length, 0);
    const totalBatchBudget = plan.projects.reduce(
      (s, p) => s + p.batches.reduce((sb, b) => sb + b.budgetAmount, 0),
      0
    );
    const totalTax = plan.projects.reduce(
      (s, p) => s + p.batches.reduce((sb, b) => sb + b.taxAmount, 0),
      0
    );
    const totalNet = totalBatchBudget - totalTax;
    const diff = totalBatchBudget - plan.targetAnnualBudget;
    const errorCount = plan.risks.filter((r) => r.severity === 'ERROR').length;
    const warningCount = plan.risks.filter((r) => r.severity === 'WARNING').length;

    const monthly = Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      budget: 0,
      tax: 0,
      batches: 0,
    }));
    for (const p of plan.projects) {
      for (const b of p.batches) {
        const mIdx = Math.max(0, Math.min(11, (b.month || 1) - 1));
        monthly[mIdx].budget += b.budgetAmount;
        monthly[mIdx].tax += b.taxAmount;
        monthly[mIdx].batches += 1;
      }
    }
    const maxMonthBudget = Math.max(...monthly.map((m) => m.budget), 1);

    return {
      totalAllocated,
      totalBatches,
      totalBatchBudget,
      totalTax,
      totalNet,
      diff,
      errorCount,
      warningCount,
      monthly,
      maxMonthBudget,
    };
  }, [plan]);

  return (
    <div className="space-y-8">
      {/* KPI Strip — flat surface with subtle hairline dividers (no nested cards) */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Mục tiêu quỹ khoán năm {company.fiscalYear}</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatVND(plan.targetAnnualBudget)}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1">đ</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {plan.projects.length} {labels.entityPlural.toLowerCase()} · {metrics.totalBatches} đợt nghiệm thu
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Tổng đã phân bổ & hạch toán</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatVND(metrics.totalBatchBudget)}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1">đ</span>
          </div>
          <div className={`mt-1.5 text-xs font-medium flex items-center gap-1.5 ${metrics.diff === 0 ? 'text-emerald-700' : 'text-red-600'}`}>
            {metrics.diff === 0 ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Khớp chính xác 100% (chênh lệch 0 đ)</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Chênh lệch {formatVND(metrics.diff)} đ</span>
              </>
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Thuế TNCN khấu trừ / Thực chi</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatVND(metrics.totalTax)}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1">đ</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Thực chi: {formatVND(metrics.totalNet)} đ
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Kiểm soát rủi ro Thanh tra</div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className={`text-2xl font-bold font-mono tabular-nums ${metrics.errorCount > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
              {metrics.errorCount} lỗi
            </span>
            <span className="text-sm font-mono tabular-nums text-amber-700">
              {metrics.warningCount} cảnh báo
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('risks')}
            className="mt-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline whitespace-nowrap"
          >
            Xem chi tiết báo cáo kiểm toán →
          </button>
        </div>
      </section>

      {/* Main Split: Plan Configuration + 12-Month Distribution Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Plan Control Panel */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Tham số Kế hoạch Quỹ Khoán</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Thuật toán tính toán số nguyên tuyệt đối · Ngưỡng giảm trừ {formatVND(company.pitDeductionAnnual)} đ/năm
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleLock}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  plan.isLocked
                    ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {plan.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {plan.isLocked ? 'Đã chốt sổ' : 'Chốt sổ năm'}
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {/* Step 1: Quick Multi-Industry & Allocation Style Selector */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Bước 1 · Ngành nghề & Kiểu phân bổ
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    Khung công: {formatVND(rateBounds.min)}–{formatVND(rateBounds.max)} đ
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-md text-xs">
                  <button
                    type="button"
                    disabled={plan.isLocked}
                    onClick={() => onUpdateCompanyConfig({ industryMode: 'XAY_DUNG' })}
                    className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap disabled:opacity-50 ${
                      industryMode === 'XAY_DUNG'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Xây dựng
                  </button>
                  <button
                    type="button"
                    disabled={plan.isLocked}
                    onClick={() => onUpdateCompanyConfig({ industryMode: 'LAP_DAT' })}
                    className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap disabled:opacity-50 ${
                      industryMode === 'LAP_DAT'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Lắp đặt thiết bị / Cơ điện
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-md text-xs">
                  <button
                    type="button"
                    disabled={plan.isLocked}
                    onClick={() =>
                      onUpdateCompanyConfig({ allocationStyle: 'CONG_TRINH_DAI_NGAY' })
                    }
                    className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap disabled:opacity-50 ${
                      allocationStyle === 'CONG_TRINH_DAI_NGAY'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Công trình dài ngày (3–4 DA)
                  </button>
                  <button
                    type="button"
                    disabled={plan.isLocked}
                    onClick={() =>
                      onUpdateCompanyConfig({ allocationStyle: 'DON_HANG_NGAN_NGAY' })
                    }
                    className={`py-1.5 px-2 font-medium rounded transition-colors whitespace-nowrap disabled:opacity-50 ${
                      allocationStyle === 'DON_HANG_NGAN_NGAY'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Đơn hàng ngắn ngày (8–24 ĐH)
                  </button>
                </div>

                {allocationStyle === 'DON_HANG_NGAN_NGAY' && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-700">
                      <label htmlFor="short-order-count" className="font-medium whitespace-nowrap">
                        Số đơn hàng/năm:
                      </label>
                      <input
                        id="short-order-count"
                        type="number"
                        min={8}
                        max={24}
                        disabled={plan.isLocked}
                        value={shortOrderCount}
                        onChange={(e) =>
                          setShortOrderCount(Math.max(8, Math.min(24, Number(e.target.value) || 12)))
                        }
                        className="w-16 px-2 py-1 text-xs font-mono font-semibold border border-slate-300 rounded bg-white text-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={plan.isLocked}
                      onClick={() => onGenerateShortOrders(shortOrderCount)}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-300 hover:bg-blue-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      Khởi tạo {shortOrderCount} đơn ngắn ngày (2–7 công)
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Mục tiêu tổng chi phí khoán nhân công cả năm (VNĐ)
                </label>
                <input
                  type="number"
                  step={1000000}
                  disabled={plan.isLocked}
                  value={plan.targetAnnualBudget}
                  onChange={(e) =>
                    onUpdatePlanConfig({
                      targetAnnualBudget: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Chính sách Thuế TNCN mặc định
                  </label>
                  <select
                    disabled={plan.isLocked}
                    value={plan.defaultTaxMethod}
                    onChange={(e) =>
                      onUpdatePlanConfig({ defaultTaxMethod: e.target.value as TaxMethod })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-100"
                  >
                    <option value="CAM_KET_08">Cam kết 08/CK-TNCN (0%)</option>
                    <option value="KHAU_TRU_10">Khấu trừ tại nguồn 10%</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Phương thức chi trả
                  </label>
                  <select
                    disabled={plan.isLocked}
                    value={plan.paymentMethod}
                    onChange={(e) =>
                      onUpdatePlanConfig({ paymentMethod: e.target.value as PaymentMethod })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-100"
                  >
                    <option value="CHUYEN_KHOAN_TO_TRUONG">
                      Chuyển khoản {labels.leaderLabel} (có GUQ)
                    </option>
                    <option value="CHUYEN_KHOAN_CA_NHAN">Chuyển khoản từng cá nhân</option>
                    <option value="TIEN_MAT">Tiền mặt tại quỹ</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 space-y-2.5 border-t border-slate-100">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={bhxhSafeMode}
                    disabled={plan.isLocked}
                    onChange={(e) => setBhxhSafeMode(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">Chế độ an toàn BHXH (≤ 13 công/tháng)</strong>
                    <span className="block text-slate-500">Hạn chế chấm công liên tục ≥ 14 ngày/tháng gây rủi ro ấn định BHXH bắt buộc.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={respectAnnualPitCap}
                    disabled={plan.isLocked}
                    onChange={(e) => setRespectAnnualPitCap(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">Tự động chuyển khấu trừ 10% nếu vượt ngưỡng CK08</strong>
                    <span className="block text-slate-500">Bảo vệ Cam kết 08 khi thu nhập lũy kế công nhân vượt {formatVND(company.pitDeductionAnnual)} đ/năm.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={preserveProjectBudgets}
                    disabled={plan.isLocked}
                    onChange={(e) => setPreserveProjectBudgets(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    <strong className="font-semibold text-slate-900">Giữ nguyên quỹ từng công trình đã nhập</strong>
                    <span className="block text-slate-500">Chỉ rải lại đợt, chấm công và hạng mục bên trong từng công trình.</span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {workers.filter((w) => w.isActive).length}{' '}
              {labels.isInstallation ? 'kỹ thuật viên' : 'công nhân'} sẵn sàng
            </div>
            <button
              type="button"
              disabled={plan.isLocked}
              onClick={() =>
                onRunDistribute({
                  bhxhSafeMode,
                  respectAnnualPitCap,
                  preserveProjectBudgets,
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              Chạy rải chi phí & Chấm công
            </button>
          </div>
        </section>

        {/* Right: 12-Month Budget Flow Chart */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Phân bổ Quỹ nhân công 12 Tháng ({company.fiscalYear})</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Phân bổ tự động theo tiến độ thi công & mốc hóa đơn đầu ra từng công trình
              </p>
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              Đơn vị: Triệu đồng
            </div>
          </div>

          <div className="mt-6 flex-1 flex items-end gap-2 sm:gap-3 min-h-[220px] pt-6">
            {metrics.monthly.map((m) => {
              const heightPct = m.budget > 0 ? Math.max(8, Math.round((m.budget / metrics.maxMonthBudget) * 100)) : 2;
              const millionLabel = m.budget > 0 ? (m.budget / 1_000_000).toFixed(0) : '';
              return (
                <div key={m.month} className="flex-1 flex flex-col items-center h-full justify-end group">
                  <div className="text-[11px] font-mono tabular-nums text-slate-600 mb-1 h-4">
                    {millionLabel}
                  </div>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      title={`Tháng ${m.month}: ${formatVND(m.budget)} đ (${m.batches} đợt)`}
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t transition-colors ${
                        m.budget > 0
                          ? 'bg-slate-800 group-hover:bg-blue-700'
                          : 'bg-slate-100'
                      }`}
                    />
                  </div>
                  <div className="mt-2 text-xs font-mono tabular-nums text-slate-500">
                    T{String(m.month).padStart(2, '0')}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Chống trùng ngày chấm công toàn hệ thống: kích hoạt mặc định trên 100% công trình.</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('distribution')}
              className="font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Mở bảng chấm công chi tiết →
            </button>
          </div>
        </section>
      </div>

      {/* Projects Reconciliation Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tổng hợp {labels.entityPlural} & Đối chiếu Quỹ khoán
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kiểm soát mốc {labels.invoiceDateLabel.toLowerCase()} và đối chiếu tổng giá trị các đợt nghiệm thu
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline whitespace-nowrap"
          >
            Quản lý {labels.entityPlural.toLowerCase()} →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">{labels.entityCodeLabel}</th>
                <th className="py-3 px-4">Tên {labels.entitySingular.toLowerCase()} & Số HĐ/PL</th>
                <th className="py-3 px-4">Thời gian thực hiện</th>
                <th className="py-3 px-4">Hóa đơn đầu ra</th>
                <th className="py-3 px-4 text-center">Số đợt</th>
                <th className="py-3 px-4 text-right">Quỹ phân bổ (đ)</th>
                <th className="py-3 px-4 text-right">Thuế TNCN (đ)</th>
                <th className="py-3 px-4 text-right">Thực chi (đ)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {plan.projects.map((p) => {
                const pTax = p.batches.reduce((s, b) => s + b.taxAmount, 0);
                const pNet = p.batches.reduce((s, b) => s + b.netAmount, 0);
                const lastAcc = p.batches.length > 0 ? p.batches[p.batches.length - 1].acceptanceDate : '';
                const dateOk = !lastAcc || !p.outputInvoiceDate || lastAcc <= p.outputInvoiceDate;

                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {p.code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        HĐ/PL {p.contractNumber} · {labels.supervisorShort}: {p.siteManager}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatDateVN(p.startDate)} – {formatDateVN(p.endDate)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                      <span className={dateOk ? 'text-slate-700' : 'text-red-600 font-semibold'}>
                        {formatDateVN(p.outputInvoiceDate)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums text-slate-700">
                      {p.batches.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatVND(p.allocatedBudget)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatVND(pTax)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatVND(pNet)}
                    </td>
                  </tr>
                );
              })}
              {plan.projects.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    Chưa có công trình nào trong năm {company.fiscalYear}. Vào mục Công trình để thêm công trình đầu tiên.
                  </td>
                </tr>
              )}
            </tbody>
            {plan.projects.length > 0 && (
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-300 font-semibold text-sm text-slate-900">
                  <td colSpan={4} className="py-3 px-4">
                    Tổng cộng toàn năm {company.fiscalYear}
                  </td>
                  <td className="py-3 px-4 text-center font-mono tabular-nums">
                    {metrics.totalBatches}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatVND(metrics.totalAllocated)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatVND(metrics.totalTax)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatVND(metrics.totalNet)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
};
