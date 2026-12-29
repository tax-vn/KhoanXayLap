import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  Company,
  FiscalPlanSnapshot,
  ProjectBatch,
  TaxMethod,
  Worker,
  WorkItem,
} from '../types/schema';
import {
  allocateWorkItemsToBudget,
  calculateWorkerTax,
  makeId,
  recalculateBatchFromAllocations,
} from '../engine/deterministicEngine';
import { downloadBlob } from '../exporters/downloadBlob';
import { formatDateVN, formatVND } from '../exporters/vietnameseMoney';

interface DistributionViewProps {
  company: Company;
  workers: Worker[];
  plan: FiscalPlanSnapshot;
  isLocked: boolean;
  onUpdateBatch: (projectId: string, updatedBatch: ProjectBatch) => void;
  onRunAutoDistribute: () => void;
}

export const DistributionView: React.FC<DistributionViewProps> = ({
  company,
  workers,
  plan,
  isLocked,
  onUpdateBatch,
  onRunAutoDistribute,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(plan.projects[0]?.id || '');
  const selectedProject =
    plan.projects.find((p) => p.id === selectedProjectId) || plan.projects[0] || null;

  const [selectedBatchId, setSelectedBatchId] = useState<string>(
    selectedProject?.batches[0]?.id || ''
  );
  const selectedBatch =
    selectedProject?.batches.find((b) => b.id === selectedBatchId) ||
    selectedProject?.batches[0] ||
    null;

  const [subTab, setSubTab] = useState<'payroll' | 'attendance' | 'workitems'>('payroll');
  const [downloadingKey, setDownloadingKey] = useState<'word' | 'excel' | null>(null);

  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  // Build map of ALL dates used by each worker in OTHER batches (to flag overlaps instantly!)
  const otherBatchBusyDates = useMemo(() => {
    const map = new Map<string, Set<string>>();
    if (!selectedBatch) return map;
    for (const p of plan.projects) {
      for (const b of p.batches) {
        if (b.id === selectedBatch.id) continue;
        for (const a of b.workerAllocations) {
          if (!map.has(a.workerId)) map.set(a.workerId, new Set());
          const set = map.get(a.workerId)!;
          for (const d of a.workDates) set.add(d);
        }
      }
    }
    return map;
  }, [plan.projects, selectedBatch]);

  if (!selectedProject) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-600">
        Chưa có công trình nào để rải chi phí. Hãy thêm công trình và công nhân trước.
      </div>
    );
  }

  const handleToggleDate = (workerId: string, dayNum: number) => {
    if (isLocked || !selectedBatch) return;
    const yearStr = selectedBatch.startDate.slice(0, 4);
    const monthStr = String(selectedBatch.month).padStart(2, '0');
    const iso = `${yearStr}-${monthStr}-${String(dayNum).padStart(2, '0')}`;

    // Prevent clicking if worker already booked on another project that day
    if (otherBatchBusyDates.get(workerId)?.has(iso)) return;

    const updatedAllocs = selectedBatch.workerAllocations.map((alloc) => {
      if (alloc.workerId !== workerId) return alloc;
      const exists = alloc.workDates.includes(iso);
      const nextDates = exists
        ? alloc.workDates.filter((d) => d !== iso)
        : [...alloc.workDates, iso].sort();
      return {
        ...alloc,
        workDates: nextDates,
        workDays: nextDates.length,
      };
    });

    onUpdateBatch(
      selectedProject.id,
      recalculateBatchFromAllocations({
        ...selectedBatch,
        workerAllocations: updatedAllocs,
      })
    );
  };

  const handleUpdateWorkerTaxMethod = (workerId: string, taxMethod: TaxMethod) => {
    if (isLocked || !selectedBatch) return;
    const updatedAllocs = selectedBatch.workerAllocations.map((alloc) => {
      if (alloc.workerId !== workerId) return alloc;
      const { taxAmount, netAmount } = calculateWorkerTax(alloc.grossAmount, taxMethod);
      return { ...alloc, taxMethod, taxAmount, netAmount };
    });
    onUpdateBatch(
      selectedProject.id,
      recalculateBatchFromAllocations({
        ...selectedBatch,
        workerAllocations: updatedAllocs,
      })
    );
  };

  const handleUpdateWorkerGross = (workerId: string, grossAmount: number) => {
    if (isLocked || !selectedBatch) return;
    const cleanGross = Math.max(0, Math.round(grossAmount));
    const updatedAllocs = selectedBatch.workerAllocations.map((alloc) => {
      if (alloc.workerId !== workerId) return alloc;
      const { taxAmount, netAmount } = calculateWorkerTax(cleanGross, alloc.taxMethod);
      return { ...alloc, grossAmount: cleanGross, taxAmount, netAmount };
    });
    const nextBatch = recalculateBatchFromAllocations({
      ...selectedBatch,
      workerAllocations: updatedAllocs,
    });
    onUpdateBatch(selectedProject.id, nextBatch);
  };

  const handleSetAllTaxMethod = (taxMethod: TaxMethod) => {
    if (isLocked || !selectedBatch) return;
    const updatedAllocs = selectedBatch.workerAllocations.map((alloc) => {
      const { taxAmount, netAmount } = calculateWorkerTax(alloc.grossAmount, taxMethod);
      return { ...alloc, taxMethod, taxAmount, netAmount };
    });
    onUpdateBatch(
      selectedProject.id,
      recalculateBatchFromAllocations({
        ...selectedBatch,
        workerAllocations: updatedAllocs,
      })
    );
  };

  const handleUpdateAcceptanceDate = (acceptanceDate: string) => {
    if (isLocked || !selectedBatch) return;
    onUpdateBatch(selectedProject.id, {
      ...selectedBatch,
      acceptanceDate,
    });
  };

  const handleUpdatePaymentDate = (paymentDate: string) => {
    if (isLocked || !selectedBatch) return;
    onUpdateBatch(selectedProject.id, {
      ...selectedBatch,
      paymentDate,
    });
  };

  const handleUpdateWorkItem = (itemId: string, patch: Partial<WorkItem>) => {
    if (isLocked || !selectedBatch) return;
    const nextItems = selectedBatch.workItems.map((wi) => {
      if (wi.id !== itemId) return wi;
      const merged = { ...wi, ...patch };
      const cleanQty = Math.max(0, Number(merged.quantity) || 0);
      const cleanPrice = Math.max(0, Math.round(Number(merged.unitPrice) || 0));
      return {
        ...merged,
        quantity: cleanQty,
        unitPrice: cleanPrice,
        amount: Math.round(cleanQty * cleanPrice),
      };
    });
    onUpdateBatch(selectedProject.id, {
      ...selectedBatch,
      workItems: nextItems,
    });
  };

  const handleAddWorkItem = () => {
    if (isLocked || !selectedBatch) return;
    const newItem: WorkItem = {
      id: makeId('wi'),
      name: 'Nhân công hạng mục bổ sung',
      unit: 'm2',
      quantity: 10,
      unitPrice: 120_000,
      amount: 1_200_000,
    };
    onUpdateBatch(selectedProject.id, {
      ...selectedBatch,
      workItems: [...selectedBatch.workItems, newItem],
    });
  };

  const handleDeleteWorkItem = (itemId: string) => {
    if (isLocked || !selectedBatch) return;
    onUpdateBatch(selectedProject.id, {
      ...selectedBatch,
      workItems: selectedBatch.workItems.filter((wi) => wi.id !== itemId),
    });
  };

  const handleRebalanceWorkItems = () => {
    if (isLocked || !selectedBatch) return;
    const seed = selectedBatch.workItems.map((wi) => ({
      name: wi.name,
      unit: wi.unit,
      unitPrice: wi.unitPrice,
    }));
    const balanced = allocateWorkItemsToBudget(
      selectedBatch.budgetAmount,
      seed.length > 0 ? seed : undefined,
      selectedBatch.batchNumber
    );
    onUpdateBatch(selectedProject.id, {
      ...selectedBatch,
      workItems: balanced,
    });
  };

  const handleDownloadBatchExcel = async () => {
    if (!selectedBatch) return;
    setDownloadingKey('excel');
    try {
      const { generateBatchAttendanceAndPayrollXlsx } = await import('../exporters/excelExporter');
      const blob = await generateBatchAttendanceAndPayrollXlsx(
        company,
        selectedProject,
        selectedBatch,
        workers,
        plan
      );
      downloadBlob(
        blob,
        `Bang_Cham_Cong_Thanh_Toan_${selectedProject.code}_Dot${String(selectedBatch.batchNumber).padStart(2, '0')}.xlsx`
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadBatchAcceptanceWord = async () => {
    if (!selectedBatch) return;
    setDownloadingKey('word');
    try {
      const { generateAcceptanceReportDocx } = await import('../exporters/wordExporter');
      const leader = workerMap.get(selectedProject.teamLeaderId);
      const blob = await generateAcceptanceReportDocx(
        company,
        selectedProject,
        selectedBatch,
        leader
      );
      downloadBlob(
        blob,
        `Bien_Ban_Nghiem_Thu_${selectedProject.code}_Dot${String(selectedBatch.batchNumber).padStart(2, '0')}.docx`
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const workItemsTotal = selectedBatch
    ? selectedBatch.workItems.reduce((s, wi) => s + wi.amount, 0)
    : 0;
  const payrollTotal = selectedBatch
    ? selectedBatch.workerAllocations.reduce((s, a) => s + a.grossAmount, 0)
    : 0;
  const isThreeWayBalanced =
    selectedBatch !== null &&
    workItemsTotal === selectedBatch.budgetAmount &&
    payrollTotal === selectedBatch.budgetAmount;

  const daysInBatchMonth = selectedBatch
    ? new Date(Date.UTC(Number(selectedBatch.startDate.slice(0, 4)), selectedBatch.month, 0)).getUTCDate()
    : 31;

  return (
    <div className="space-y-6">
      {/* Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Công trình</label>
            <select
              value={selectedProject.id}
              onChange={(e) => {
                const nextP = plan.projects.find((p) => p.id === e.target.value);
                setSelectedProjectId(e.target.value);
                setSelectedBatchId(nextP?.batches[0]?.id || '');
              }}
              className="px-3 py-1.5 text-sm font-medium border border-slate-300 rounded-md bg-white min-w-[260px]"
            >
              {plan.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Đợt nghiệm thu & thanh toán</label>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {selectedProject.batches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBatchId(b.id)}
                  className={`px-3 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap ${
                    selectedBatch?.id === b.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Đợt {String(b.batchNumber).padStart(2, '0')} (T{String(b.month).padStart(2, '0')})
                </button>
              ))}
              {selectedProject.batches.length === 0 && (
                <span className="px-3 py-1 text-xs text-slate-500">Chưa tạo đợt</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedBatch && (
            <>
              <button
                type="button"
                disabled={downloadingKey !== null}
                onClick={handleDownloadBatchAcceptanceWord}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {downloadingKey === 'word' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                BB Nghiệm thu (.docx)
              </button>
              <button
                type="button"
                disabled={downloadingKey !== null}
                onClick={handleDownloadBatchExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {downloadingKey === 'excel' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
                Chấm công & Lương (.xlsx)
              </button>
            </>
          )}
          <button
            type="button"
            disabled={isLocked}
            onClick={onRunAutoDistribute}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Rải lại toàn năm
          </button>
        </div>
      </div>

      {!selectedBatch ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-600">
          Công trình {selectedProject.code} chưa có đợt thanh toán. Nhấn "Rải lại toàn năm" để thuật toán tự động chia đợt theo tiến độ thi công.
        </div>
      ) : (
        <>
          {/* 3-Way Reconciliation Header */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="text-xs text-slate-500">
                  {selectedProject.code} · Đợt {String(selectedBatch.batchNumber).padStart(2, '0')} · Giai đoạn{' '}
                  <span className="font-mono">{formatDateVN(selectedBatch.startDate)} – {formatDateVN(selectedBatch.endDate)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-sm font-semibold">
                  {isThreeWayBalanced ? (
                    <span className="text-emerald-700 inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Khớp 3 chiều: Quỹ đợt = Bảng lương = Nghiệm thu ({formatVND(selectedBatch.budgetAmount)} đ)
                    </span>
                  ) : (
                    <span className="text-red-600 inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      Đang lệch khối lượng nghiệm thu ({formatVND(workItemsTotal)} đ) so với bảng lương ({formatVND(payrollTotal)} đ)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Ngày nghiệm thu (≤ {formatDateVN(selectedProject.outputInvoiceDate)})</label>
                  <input
                    type="date"
                    disabled={isLocked}
                    value={selectedBatch.acceptanceDate}
                    onChange={(e) => handleUpdateAcceptanceDate(e.target.value)}
                    className={`px-2.5 py-1 border rounded font-mono ${
                      selectedProject.outputInvoiceDate && selectedBatch.acceptanceDate > selectedProject.outputInvoiceDate
                        ? 'border-red-500 text-red-700 bg-red-50'
                        : 'border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Ngày chi trả lương</label>
                  <input
                    type="date"
                    disabled={isLocked}
                    value={selectedBatch.paymentDate}
                    onChange={(e) => handleUpdatePaymentDate(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded font-mono text-slate-900"
                  />
                </div>
                {!isThreeWayBalanced && !isLocked && (
                  <button
                    type="button"
                    onClick={handleRebalanceWorkItems}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded whitespace-nowrap"
                  >
                    Cân bằng hạng mục ngay
                  </button>
                )}
              </div>
            </div>

            {/* Sub-view segmented control */}
            <div className="mt-4 flex items-center justify-between flex-wrap gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setSubTab('payroll')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    subTab === 'payroll' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Bảng thanh toán & Thuế TNCN ({selectedBatch.workerAllocations.length} CN)
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('attendance')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    subTab === 'attendance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Bảng chấm công 31 ngày (Chống trùng)
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('workitems')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    subTab === 'workitems' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Khối lượng nghiệm thu ({selectedBatch.workItems.length} hạng mục)
                </button>
              </div>

              <div className="text-xs font-mono tabular-nums text-slate-600">
                Thuế TNCN đợt: <strong className="text-slate-900">{formatVND(selectedBatch.taxAmount)} đ</strong> · Thực chi:{' '}
                <strong className="text-slate-900">{formatVND(selectedBatch.netAmount)} đ</strong>
              </div>
            </div>
          </div>

          {/* SUB-TAB 1: PAYROLL & PIT */}
          {subTab === 'payroll' && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {!isLocked && selectedBatch.workerAllocations.length > 0 && (
                <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    Chuyển nhanh chính sách thuế TNCN cho toàn bộ {selectedBatch.workerAllocations.length} công nhân trong đợt:
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetAllTaxMethod('CAM_KET_08')}
                      className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                    >
                      Đặt cả đợt: CK08 (0%)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllTaxMethod('KHAU_TRU_10')}
                      className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                    >
                      Đặt cả đợt: Khấu trừ 10%
                    </button>
                  </div>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">STT</th>
                      <th className="py-3 px-4">Công nhân</th>
                      <th className="py-3 px-4 text-center">Số công</th>
                      <th className="py-3 px-4 text-right">Thu nhập khoán (đ)</th>
                      <th className="py-3 px-4">Chính sách thuế TNCN</th>
                      <th className="py-3 px-4 text-right">Thuế 10% (đ)</th>
                      <th className="py-3 px-4 text-right">Thực lĩnh (đ)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {selectedBatch.workerAllocations.map((alloc, idx) => {
                      const w = workerMap.get(alloc.workerId);
                      return (
                        <tr key={alloc.workerId} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{w?.fullName || alloc.workerId}</div>
                            <div className="text-xs text-slate-500 font-mono">
                              {w?.code} · CCCD {w?.cccd || '—'} · MST {w?.mstCaNhan || 'Chưa có'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono tabular-nums font-medium text-slate-800">
                            {alloc.workDays}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <input
                              type="number"
                              step={10000}
                              disabled={isLocked}
                              value={alloc.grossAmount}
                              onChange={(e) =>
                                handleUpdateWorkerGross(alloc.workerId, Number(e.target.value) || 0)
                              }
                              className="w-36 text-right px-2 py-1 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded focus:outline-none focus:border-blue-600 disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2.5 px-4">
                            <select
                              disabled={isLocked}
                              value={alloc.taxMethod}
                              onChange={(e) =>
                                handleUpdateWorkerTaxMethod(alloc.workerId, e.target.value as TaxMethod)
                              }
                              className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white disabled:bg-slate-100"
                            >
                              <option value="CAM_KET_08">Cam kết 08/CK-TNCN (0%)</option>
                              <option value="KHAU_TRU_10">Khấu trừ 10%</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatVND(alloc.taxAmount)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatVND(alloc.netAmount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-300 font-semibold text-sm text-slate-900">
                      <td colSpan={2} className="py-3 px-4">Tổng cộng đợt {selectedBatch.batchNumber}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums">
                        {selectedBatch.workerAllocations.reduce((s, a) => s + a.workDays, 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatVND(selectedBatch.budgetAmount)}
                      </td>
                      <td className="py-3 px-4 text-xs font-normal text-slate-500">
                        HĐ: {selectedProject.contractNumber}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatVND(selectedBatch.taxAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatVND(selectedBatch.netAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* SUB-TAB 2: 31-DAY ANTI-OVERLAP ATTENDANCE MATRIX */}
          {subTab === 'attendance' && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50">
                <div className="inline-flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-slate-700" />
                  <span>
                    Nhấn vào ô ngày để chấm/bỏ công (X). Ô màu xám đậm bị khóa vì công nhân đã đi làm ở công trình khác trong ngày đó.
                  </span>
                </div>
                <div className="font-mono">
                  Tháng {String(selectedBatch.month).padStart(2, '0')}/{selectedBatch.startDate.slice(0, 4)}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-10 min-w-[180px] border-r border-slate-200">
                        Công nhân
                      </th>
                      {Array.from({ length: daysInBatchMonth }, (_, i) => i + 1).map((d) => (
                        <th key={d} className="py-2 px-1 text-center font-mono w-7">
                          {String(d).padStart(2, '0')}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-center font-mono border-l border-slate-200">Tổng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {selectedBatch.workerAllocations.map((alloc) => {
                      const w = workerMap.get(alloc.workerId);
                      const busyElsewhere = otherBatchBusyDates.get(alloc.workerId);
                      const yStr = selectedBatch.startDate.slice(0, 4);
                      const mStr = String(selectedBatch.month).padStart(2, '0');
                      const dateSet = new Set(alloc.workDates);

                      return (
                        <tr key={alloc.workerId} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 sticky left-0 bg-white z-10 border-r border-slate-200 font-medium text-slate-900 whitespace-nowrap">
                            {w?.code} · {w?.fullName}
                          </td>
                          {Array.from({ length: daysInBatchMonth }, (_, i) => i + 1).map((d) => {
                            const iso = `${yStr}-${mStr}-${String(d).padStart(2, '0')}`;
                            const isChecked = dateSet.has(iso);
                            const isBlocked = Boolean(busyElsewhere?.has(iso));
                            const isOutsideBatch = iso < selectedBatch.startDate || iso > selectedBatch.endDate;

                            return (
                              <td key={d} className="p-0.5 text-center">
                                <button
                                  type="button"
                                  disabled={isLocked || isBlocked}
                                  title={
                                    isBlocked
                                      ? `Đã chấm công ở công trình khác ngày ${formatDateVN(iso)}`
                                      : `${w?.fullName} - ${formatDateVN(iso)}`
                                  }
                                  onClick={() => handleToggleDate(alloc.workerId, d)}
                                  className={`w-6 h-6 rounded text-[11px] font-mono font-semibold transition-colors ${
                                    isBlocked
                                      ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                                      : isChecked
                                        ? 'bg-blue-700 text-white hover:bg-blue-800'
                                        : isOutsideBatch
                                          ? 'bg-slate-50 text-slate-300 hover:bg-slate-100'
                                          : 'bg-white text-slate-400 border border-slate-200 hover:border-blue-400'
                                  }`}
                                >
                                  {isBlocked ? '—' : isChecked ? 'X' : ''}
                                </button>
                              </td>
                            );
                          })}
                          <td className="py-2 px-3 text-center font-mono font-semibold text-slate-900 border-l border-slate-200">
                            {alloc.workDays}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* SUB-TAB 3: WORK ITEMS ACCEPTANCE TABLE (INLINE EDITABLE) */}
          {subTab === 'workitems' && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  Chỉnh sửa trực tiếp tên hạng mục, đơn vị tính, khối lượng hoặc đơn giá. Nhấn cân bằng để tự điều chỉnh khớp 100% quỹ đợt.
                </span>
                {!isLocked && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRebalanceWorkItems}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Cân bằng khớp quỹ đợt
                    </button>
                    <button
                      type="button"
                      onClick={handleAddWorkItem}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm hạng mục
                    </button>
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 w-12">STT</th>
                      <th className="py-3 px-4">Nội dung hạng mục nhân công nghiệm thu</th>
                      <th className="py-3 px-3 text-center w-24">ĐVT</th>
                      <th className="py-3 px-3 text-right w-32">Khối lượng</th>
                      <th className="py-3 px-3 text-right w-36">Đơn giá (đ)</th>
                      <th className="py-3 px-4 text-right w-40">Thành tiền (đ)</th>
                      {!isLocked && <th className="py-3 px-3 text-right w-12">Xóa</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {selectedBatch.workItems.map((wi, idx) => (
                      <tr key={wi.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            disabled={isLocked}
                            value={wi.name}
                            onChange={(e) => handleUpdateWorkItem(wi.id, { name: e.target.value })}
                            className="w-full min-w-[220px] px-2.5 py-1 text-sm font-medium text-slate-900 border border-slate-200 hover:border-slate-300 focus:border-blue-600 rounded focus:outline-none disabled:bg-slate-50 disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="text"
                            disabled={isLocked}
                            value={wi.unit}
                            onChange={(e) => handleUpdateWorkItem(wi.id, { unit: e.target.value })}
                            className="w-20 text-center px-2 py-1 text-xs text-slate-700 border border-slate-200 hover:border-slate-300 focus:border-blue-600 rounded focus:outline-none disabled:bg-slate-50 disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            step={0.01}
                            min={0}
                            disabled={isLocked}
                            value={wi.quantity}
                            onChange={(e) =>
                              handleUpdateWorkItem(wi.id, { quantity: Number(e.target.value) || 0 })
                            }
                            className="w-28 text-right px-2 py-1 text-sm font-mono tabular-nums text-slate-800 border border-slate-200 hover:border-slate-300 focus:border-blue-600 rounded focus:outline-none disabled:bg-slate-50 disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            step={5000}
                            min={0}
                            disabled={isLocked}
                            value={wi.unitPrice}
                            onChange={(e) =>
                              handleUpdateWorkItem(wi.id, { unitPrice: Number(e.target.value) || 0 })
                            }
                            className="w-32 text-right px-2 py-1 text-sm font-mono tabular-nums text-slate-700 border border-slate-200 hover:border-slate-300 focus:border-blue-600 rounded focus:outline-none disabled:bg-slate-50 disabled:border-transparent"
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatVND(wi.amount)}
                        </td>
                        {!isLocked && (
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteWorkItem(wi.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded"
                              title="Xóa hạng mục"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {selectedBatch.workItems.length === 0 && (
                      <tr>
                        <td colSpan={isLocked ? 6 : 7} className="py-8 text-center text-xs text-slate-500">
                          Chưa có hạng mục nghiệm thu nào trong đợt này. Nhấn "Thêm hạng mục" hoặc "Cân bằng khớp quỹ đợt".
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-slate-300 font-semibold text-sm text-slate-900">
                      <td colSpan={5} className="py-3 px-4">
                        Tổng giá trị nghiệm thu đợt {selectedBatch.batchNumber}
                        {workItemsTotal !== selectedBatch.budgetAmount && (
                          <span className="ml-2 text-xs font-normal text-red-600">
                            (Lệch {formatVND(workItemsTotal - selectedBatch.budgetAmount)} đ so với quỹ đợt)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatVND(workItemsTotal)}
                      </td>
                      {!isLocked && <td />}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
