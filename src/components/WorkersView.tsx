import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Company, FiscalPlanSnapshot, Worker, WorkerRole } from '../types/schema';
import { computeWorkerAnnualSummaries, makeId } from '../engine/deterministicEngine';
import type { ParsedWorkersResult } from '../exporters/excelImporter';
import { downloadBlob } from '../exporters/downloadBlob';
import { ocrCccdBatch, OcrWorkerCandidate } from '../services/aiService';
import { formatVND } from '../exporters/vietnameseMoney';
import {
  getDailyRateRange,
  getRoleDefaults,
  getRoleLabel,
  resolveIndustryMode,
} from '../utils/industryTerminology';

interface WorkersViewProps {
  company: Company;
  workers: Worker[];
  plan: FiscalPlanSnapshot;
  isLocked: boolean;
  canUseAi: boolean;
  onOpenAiAccess: () => void;
  onSaveWorker: (worker: Worker) => void;
  onAddWorkersBulk: (newWorkers: Worker[], mergeDuplicates?: boolean) => void;
  onDeleteWorker: (workerId: string) => void;
}

export const WorkersView: React.FC<WorkersViewProps> = ({
  company,
  workers,
  plan,
  isLocked,
  canUseAi,
  onOpenAiAccess,
  onSaveWorker,
  onAddWorkersBulk,
  onDeleteWorker,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | WorkerRole>('ALL');
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrCandidates, setOcrCandidates] = useState<OcrWorkerCandidate[] | null>(null);

  // Excel .xlsx template import & export state
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [excelParsing, setExcelParsing] = useState(false);
  const [excelExporting, setExcelExporting] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [excelParsed, setExcelParsed] = useState<ParsedWorkersResult | null>(null);
  const [mergeDuplicates, setMergeDuplicates] = useState(true);

  const industryMode = resolveIndustryMode(company);
  const isInstall = industryMode === 'LAP_DAT';
  const rateBounds = getDailyRateRange(industryMode);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const summaries = useMemo(() => {
    const list = computeWorkerAnnualSummaries(company, workers, plan);
    return new Map(list.map((s) => [s.worker.id, s]));
  }, [company, workers, plan]);

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workers.filter((w) => {
      if (roleFilter !== 'ALL' && w.role !== roleFilter) return false;
      if (!q) return true;
      return (
        w.fullName.toLowerCase().includes(q) ||
        w.code.toLowerCase().includes(q) ||
        w.cccd.includes(q) ||
        w.mstCaNhan.includes(q)
      );
    });
  }, [workers, search, roleFilter]);

  const nextWorkerCode = (offset = 1) => {
    const num = workers.length + offset;
    return `NV${String(num).padStart(2, '0')}`;
  };

  const openNewWorkerModal = () => {
    const def = getRoleDefaults('THO_CHINH', industryMode);
    setEditingWorker({
      id: makeId('w'),
      companyId: company.id,
      code: nextWorkerCode(),
      fullName: '',
      role: 'THO_CHINH',
      cccd: '',
      cccdIssueDate: '2022-01-15',
      cccdIssuePlace: 'Cục Cảnh sát QLHC về TTXH',
      mstCaNhan: '',
      address: '',
      bankAccount: '',
      bankName: '',
      baseDailyRate: def.rate,
      weightFactor: def.weight,
      isActive: true,
    });
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorker || !editingWorker.fullName.trim()) return;
    onSaveWorker({
      ...editingWorker,
      fullName: editingWorker.fullName.trim(),
      cccd: editingWorker.cccd.trim(),
      mstCaNhan: editingWorker.mstCaNhan.trim(),
    });
    setEditingWorker(null);
  };

  const handleOcrFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setOcrError(null);
    setOcrLoading(true);
    try {
      const results = await ocrCccdBatch(files);
      if (results.length === 0) {
        setOcrError('Không nhận diện được thông tin CCCD từ ảnh đã tải lên. Hãy chọn ảnh rõ nét hơn.');
      } else {
        setOcrCandidates(results);
      }
    } catch (err: unknown) {
      setOcrError(err instanceof Error ? err.message : 'Lỗi khi quét CCCD qua AI.');
    } finally {
      setOcrLoading(false);
    }
  };

  const confirmImportOcr = () => {
    if (!ocrCandidates) return;
    const created: Worker[] = ocrCandidates.map((c, idx) => ({
      id: makeId('w'),
      companyId: company.id,
      code: nextWorkerCode(idx + 1),
      fullName: c.fullName || `Công nhân mới ${idx + 1}`,
      role: 'THO_CHINH',
      cccd: (c.cccd || '').replace(/\D/g, ''),
      cccdIssueDate: c.cccdIssueDate || '2022-01-01',
      cccdIssuePlace: c.cccdIssuePlace || 'Cục Cảnh sát QLHC về TTXH',
      mstCaNhan: '',
      address: c.address || '',
      bankAccount: '',
      bankName: '',
      baseDailyRate: 500_000,
      weightFactor: 1.1,
      isActive: true,
    }));
    onAddWorkersBulk(created);
    setOcrCandidates(null);
  };

  const handleBulkPasteImport = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const created: Worker[] = [];
    lines.forEach((line, idx) => {
      // Support Tab-separated (pasted from Excel) or Comma/Semicolon-separated
      const cols = line.includes('\t')
        ? line.split('\t')
        : line.split(/[,;]/);
      const fullName = (cols[0] || '').trim();
      if (!fullName) return;
      const cccd = (cols[1] || '').trim().replace(/\D/g, '');
      const mstCaNhan = (cols[2] || '').trim().replace(/\D/g, '');
      const address = (cols[3] || '').trim();
      const rawRole = (cols[4] || '').trim().toUpperCase();
      let role: WorkerRole = 'THO_CHINH';
      if (rawRole.includes('TRUONG') || rawRole.includes('TRƯỞNG')) role = 'TO_TRUONG';
      else if (rawRole.includes('PHU') || rawRole.includes('PHỤ')) role = 'THO_PHU';

      const def = getRoleDefaults(role, industryMode);
      created.push({
        id: makeId('w'),
        companyId: company.id,
        code: nextWorkerCode(idx + 1),
        fullName,
        role,
        cccd,
        cccdIssueDate: '2022-01-15',
        cccdIssuePlace: 'Cục Cảnh sát QLHC về TTXH',
        mstCaNhan,
        address,
        bankAccount: (cols[5] || '').trim(),
        bankName: (cols[6] || '').trim(),
        baseDailyRate: def.rate,
        weightFactor: def.weight,
        isActive: true,
      });
    });

    if (created.length > 0) {
      onAddWorkersBulk(created);
      setPasteText('');
      setShowPasteModal(false);
    }
  };

  const handleExportRosterExcel = async () => {
    setExcelExporting(true);
    try {
      const { generateWorkerRosterXlsx } = await import('../exporters/excelExporter');
      const blob = await generateWorkerRosterXlsx(company, workers);
      downloadBlob(blob, `Danh_Sach_Nhan_Su_${company.mst}_${company.fiscalYear}.xlsx`);
    } finally {
      setExcelExporting(false);
    }
  };

  const handleDownloadWorkerTemplate = async () => {
    setExcelExporting(true);
    try {
      const { generateWorkerImportTemplateXlsx } = await import('../exporters/excelImporter');
      const blob = await generateWorkerImportTemplateXlsx();
      downloadBlob(blob, `Mau_Nhap_Cong_Nhan_XAYLAP_KHOAN.xlsx`);
    } finally {
      setExcelExporting(false);
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExcelError(null);
    setExcelParsing(true);
    try {
      const { parseWorkersExcel } = await import('../exporters/excelImporter');
      const parsed = await parseWorkersExcel(file, company.id, workers.length);
      setExcelParsed(parsed);
    } catch (err: unknown) {
      setExcelParsed(null);
      setExcelError(err instanceof Error ? err.message : 'Không thể đọc file Excel.');
    } finally {
      setExcelParsing(false);
    }
  };

  const handleConfirmExcelImport = () => {
    if (!excelParsed || excelParsed.workers.length === 0) return;
    onAddWorkersBulk(excelParsed.workers, mergeDuplicates);
    setExcelParsed(null);
    setExcelError(null);
    setShowExcelImportModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, mã NV, CCCD, MST..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['ALL', 'TO_TRUONG', 'THO_CHINH', 'THO_PHU'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  roleFilter === r
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r === 'ALL' ? `Tất cả (${workers.length})` : getRoleLabel(r, industryMode)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleOcrFilesSelected}
          />
          <button
            type="button"
            disabled={isLocked || ocrLoading}
            onClick={() => {
              if (!canUseAi) {
                setOcrError(
                  'Tài khoản chưa được cấp quyền sử dụng AI. Hãy gửi yêu cầu để quản trị chính phê duyệt trước khi quét ảnh CCCD.'
                );
                return;
              }
              fileInputRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {ocrLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            Quét ảnh CCCD (AI)
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={() => {
              setExcelError(null);
              setExcelParsed(null);
              setShowExcelImportModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Nhập mẫu Excel
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={() => setShowPasteModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Dán nhanh
          </button>

          <button
            type="button"
            disabled={excelExporting}
            onClick={handleExportRosterExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {excelExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Xuất Excel
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={openNewWorkerModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isInstall ? 'Thêm kỹ thuật viên' : 'Thêm công nhân'}
          </button>
        </div>
      </div>

      <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Chế độ ngành:{' '}
          <strong className="text-slate-900">
            {isInstall ? 'Lắp đặt thiết bị / Cơ điện / Hệ thống' : 'Xây dựng & Thi công công trình'}
          </strong>
        </span>
        <span className="font-mono tabular-nums text-slate-700">
          Khung đơn giá ngày công chuẩn: {formatVND(rateBounds.min)} đ – {formatVND(rateBounds.max)} đ/công
        </span>
      </div>

      {ocrError && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <span>{ocrError}</span>
          <div className="flex items-center gap-2 shrink-0">
            {!canUseAi && (
              <button
                type="button"
                onClick={onOpenAiAccess}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
              >
                Gửi yêu cầu quyền AI
              </button>
            )}
            <button type="button" onClick={() => setOcrError(null)} className="text-amber-700 hover:text-amber-950">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Workers Data Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Mã</th>
                <th className="py-3 px-4">Họ và tên · Vai trò</th>
                <th className="py-3 px-4">CCCD / MST cá nhân</th>
                <th className="py-3 px-4 text-right">Đơn giá / Hệ số</th>
                <th className="py-3 px-4 text-right">Công năm</th>
                <th className="py-3 px-4 text-right">Lũy kế năm (đ)</th>
                <th className="py-3 px-4 text-right">Ngưỡng CK08</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredWorkers.map((w) => {
                const st = summaries.get(w.id);
                const annualGross = st?.totalGross ?? 0;
                const capPct = Math.min(100, Math.round((annualGross / company.pitDeductionAnnual) * 100));
                const overCap = annualGross > company.pitDeductionAnnual;

                return (
                  <tr key={w.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {w.code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{w.fullName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {getRoleLabel(w.role, industryMode)} · {w.isActive ? 'Đang tham gia' : 'Tạm ngưng'}
                        {w.bankAccount ? ` · STK ${w.bankAccount}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      <div>CCCD: {w.cccd || '—'}</div>
                      <div className="text-slate-500 mt-0.5">MST: {w.mstCaNhan || 'Chưa có'}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      <div
                        className={`font-medium ${
                          w.baseDailyRate < rateBounds.min || w.baseDailyRate > rateBounds.max
                            ? 'text-amber-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {formatVND(w.baseDailyRate)} đ/công
                      </div>
                      <div className="text-slate-500 mt-0.5">Hệ số {w.weightFactor.toFixed(2)}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      <div>{st?.totalDays ?? 0} công</div>
                      <div className="text-[11px] text-slate-500">Max {st?.maxDaysInSingleMonth ?? 0}/th</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{formatVND(annualGross)}</div>
                      <div className="text-[11px] text-slate-500">Thuế: {formatVND(st?.totalTax ?? 0)} đ</div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className={`text-xs font-mono tabular-nums font-medium ${overCap ? 'text-red-600' : 'text-slate-700'}`}>
                        {capPct}% {overCap ? '· Vượt' : ''}
                      </div>
                      <div className="w-24 ml-auto mt-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${capPct}%` }}
                          className={`h-full ${overCap ? 'bg-red-600' : capPct > 85 ? 'bg-amber-500' : 'bg-blue-700'}`}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => setEditingWorker({ ...w })}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded disabled:opacity-40"
                          title="Chỉnh sửa"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => onDeleteWorker(w.id)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-slate-100 rounded disabled:opacity-40"
                          title="Xóa công nhân"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredWorkers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    Không tìm thấy công nhân phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit / Create Worker Modal */}
      {editingWorker && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveForm}
            className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Thông tin Công nhân ({editingWorker.code})
              </h3>
              <button type="button" onClick={() => setEditingWorker(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mã nhân viên</label>
                <input
                  required
                  value={editingWorker.code}
                  onChange={(e) => setEditingWorker({ ...editingWorker, code: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên đầy đủ *</label>
                <input
                  required
                  value={editingWorker.fullName}
                  onChange={(e) => setEditingWorker({ ...editingWorker, fullName: e.target.value })}
                  placeholder="Nguyễn Văn A"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vai trò trong {isInstall ? 'tổ kỹ thuật lắp đặt' : 'tổ đội'}
                </label>
                <select
                  value={editingWorker.role}
                  onChange={(e) => {
                    const role = e.target.value as WorkerRole;
                    const def = getRoleDefaults(role, industryMode);
                    setEditingWorker({
                      ...editingWorker,
                      role,
                      baseDailyRate: def.rate,
                      weightFactor: def.weight,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="TO_TRUONG">{getRoleLabel('TO_TRUONG', industryMode)}</option>
                  <option value="THO_CHINH">{getRoleLabel('THO_CHINH', industryMode)}</option>
                  <option value="THO_PHU">{getRoleLabel('THO_PHU', industryMode)}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số CCCD (12 chữ số)</label>
                <input
                  value={editingWorker.cccd}
                  onChange={(e) => setEditingWorker({ ...editingWorker, cccd: e.target.value })}
                  placeholder="034085004129"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày cấp CCCD</label>
                <input
                  type="date"
                  value={editingWorker.cccdIssueDate}
                  onChange={(e) => setEditingWorker({ ...editingWorker, cccdIssueDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nơi cấp CCCD</label>
                <input
                  value={editingWorker.cccdIssuePlace}
                  onChange={(e) => setEditingWorker({ ...editingWorker, cccdIssuePlace: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mã số thuế cá nhân (Bắt buộc nếu làm CK08)</label>
                <input
                  value={editingWorker.mstCaNhan}
                  onChange={(e) => setEditingWorker({ ...editingWorker, mstCaNhan: e.target.value })}
                  placeholder="8425190341"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Đơn giá ngày (đ)</label>
                  <input
                    type="number"
                    step={10000}
                    value={editingWorker.baseDailyRate}
                    onChange={(e) =>
                      setEditingWorker({ ...editingWorker, baseDailyRate: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hệ số khoán</label>
                  <input
                    type="number"
                    step={0.05}
                    value={editingWorker.weightFactor}
                    onChange={(e) =>
                      setEditingWorker({ ...editingWorker, weightFactor: Number(e.target.value) || 1 })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Địa chỉ thường trú</label>
                <input
                  value={editingWorker.address}
                  onChange={(e) => setEditingWorker({ ...editingWorker, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số tài khoản ngân hàng</label>
                <input
                  value={editingWorker.bankAccount || ''}
                  onChange={(e) => setEditingWorker({ ...editingWorker, bankAccount: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tên ngân hàng</label>
                <input
                  value={editingWorker.bankName || ''}
                  onChange={(e) => setEditingWorker({ ...editingWorker, bankName: e.target.value })}
                  placeholder="Vietcombank - CN Hà Nội"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingWorker.isActive}
                    onChange={(e) => setEditingWorker({ ...editingWorker, isActive: e.target.checked })}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Đang hoạt động (cho phép đưa vào thuật toán rải chi phí tự động)
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setEditingWorker(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Lưu công nhân
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Paste from Excel Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Nhập nhanh danh sách công nhân từ Excel / CSV</h3>
              <button type="button" onClick={() => setShowPasteModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs text-slate-600">
                Sao chép các dòng từ Excel hoặc nhập mỗi công nhân 1 dòng theo thứ tự cột (cách nhau bằng Tab hoặc dấu phẩy):
                <span className="block font-mono text-slate-800 mt-1">
                  Họ tên, Số CCCD, MST cá nhân, Địa chỉ, Vai trò (TO_TRUONG / THO_CHINH / THO_PHU), Số TK, Ngân hàng
                </span>
              </p>
              <textarea
                rows={8}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Nguyễn Văn Bảo, 034091002211, 8612340099, Thái Bình, THO_CHINH, 190312345678, Techcombank\nTrần Văn Thành, 036094008812, 8723450011, Nam Định, THO_PHU, , '}
                className="w-full p-3 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={handleBulkPasteImport}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Nhập vào danh sách
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI OCR Review Modal */}
      {ocrCandidates && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Kết quả đọc ảnh CCCD ({ocrCandidates.length} công nhân)
                </h3>
                <p className="text-xs text-slate-500">Kiểm tra lại thông tin trước khi lưu vào danh sách nhân sự</p>
              </div>
              <button type="button" onClick={() => setOcrCandidates(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="py-2 px-3">Họ và tên</th>
                    <th className="py-2 px-3">Số CCCD</th>
                    <th className="py-2 px-3">Ngày cấp</th>
                    <th className="py-2 px-3">Địa chỉ thường trú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ocrCandidates.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium text-slate-900">{c.fullName}</td>
                      <td className="py-2 px-3 font-mono tabular-nums">{c.cccd}</td>
                      <td className="py-2 px-3 font-mono tabular-nums">{c.cccdIssueDate || '—'}</td>
                      <td className="py-2 px-3 text-slate-700">{c.address}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setOcrCandidates(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmImportOcr}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Thêm {ocrCandidates.length} công nhân vào tổ đội
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel (.xlsx) Template Import Modal */}
      {showExcelImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Nhập khẩu Danh sách Công nhân & Tổ đội từ Excel (.xlsx)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tải file mẫu chuẩn, điền thông tin công nhân rồi tải lên để kiểm tra trước khi lưu
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExcelImportModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              {/* Step 1 & Step 2 controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 border border-slate-200 rounded-md bg-slate-50 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Bước 1. Tải file mẫu Excel chuẩn</div>
                    <p className="text-xs text-slate-600 mt-1">
                      Bao gồm đầy đủ cột Mã NV, Họ tên, Vai trò, CCCD 12 số, Ngày cấp, MST cá nhân, Tài khoản NH, Đơn giá và Hệ số khoán.
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={handleDownloadWorkerTemplate}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải file mẫu (.xlsx)
                    </button>
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-md bg-slate-50 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Bước 2. Chọn file Excel đã nhập</div>
                    <p className="text-xs text-slate-600 mt-1">
                      Hỗ trợ trực tiếp file mẫu chuẩn hoặc file xuất từ nút "Xuất Excel" của hệ thống (.xlsx).
                    </p>
                  </div>
                  <div>
                    <input
                      ref={excelInputRef}
                      type="file"
                      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      className="hidden"
                      onChange={handleExcelFileChange}
                    />
                    <button
                      type="button"
                      disabled={excelParsing}
                      onClick={() => excelInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                    >
                      {excelParsing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {excelParsing ? 'Đang đọc file...' : 'Chọn file Excel (.xlsx)'}
                    </button>
                  </div>
                </div>
              </div>

              {excelError && (
                <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  {excelError}
                </div>
              )}

              {excelParsed && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900">
                      Xem trước dữ liệu đọc được ({excelParsed.workers.length} công nhân)
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mergeDuplicates}
                        onChange={(e) => setMergeDuplicates(e.target.checked)}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      Cập nhật thông tin nếu trùng Số CCCD hoặc Mã NV
                    </label>
                  </div>

                  {excelParsed.warnings.length > 0 && (
                    <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800 space-y-1">
                      {excelParsed.warnings.slice(0, 5).map((w, i) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}

                  <div className="border border-slate-200 rounded-md overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                          <th className="py-2 px-3">Mã NV</th>
                          <th className="py-2 px-3">Họ và tên</th>
                          <th className="py-2 px-3">Vai trò</th>
                          <th className="py-2 px-3">Số CCCD</th>
                          <th className="py-2 px-3">MST cá nhân</th>
                          <th className="py-2 px-3 text-right">Đơn giá (đ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {excelParsed.workers.map((w, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-800">{w.code}</td>
                            <td className="py-2 px-3 font-medium text-slate-900">{w.fullName}</td>
                            <td className="py-2 px-3 text-slate-600">
                              {getRoleLabel(w.role, industryMode)}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums">{w.cccd || '—'}</td>
                            <td className="py-2 px-3 font-mono tabular-nums">{w.mstCaNhan || '—'}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{formatVND(w.baseDailyRate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowExcelImportModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={!excelParsed || excelParsed.workers.length === 0}
                onClick={handleConfirmExcelImport}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
              >
                Nhập {excelParsed?.workers.length ?? 0} công nhân vào tổ đội
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
