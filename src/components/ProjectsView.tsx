import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Company,
  ConstructionProject,
  Worker,
  WorkItemTemplate,
} from '../types/schema';
import { CONSTRUCTION_CATEGORY_LABELS, WORK_ITEM_LIBRARY } from '../data/workItemLibrary';
import {
  DEFAULT_INSTALLATION_ITEMS,
  INSTALLATION_CATEGORY_LABELS,
} from '../data/defaultInstallationItems';
import { allocateWorkItemsToBudget, makeId } from '../engine/deterministicEngine';
import type { ParsedProjectsResult } from '../exporters/excelImporter';
import { downloadBlob } from '../exporters/downloadBlob';
import { suggestWorkItemsAI } from '../services/aiService';
import { formatDateVN, formatVND } from '../exporters/vietnameseMoney';
import {
  getIndustryLabels,
  getRoleLabel,
  resolveAllocationStyle,
  resolveIndustryMode,
} from '../utils/industryTerminology';

interface ProjectsViewProps {
  company: Company;
  projects: ConstructionProject[];
  workers: Worker[];
  isLocked: boolean;
  canUseAi: boolean;
  onOpenAiAccess: () => void;
  onSaveProject: (project: ConstructionProject) => void;
  onAddProjectsBulk: (
    newProjects: ConstructionProject[],
    workItemsByProjectCode: Record<string, Array<{ name: string; unit: string; unitPrice: number }>>,
    mergeByCode: boolean
  ) => void;
  onDeleteProject: (projectId: string) => void;
  onApplyTemplatesToProject: (
    projectId: string,
    templates: Array<{ name: string; unit: string; unitPrice: number }>
  ) => void;
  onGenerateShortOrders?: (orderCount: number) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  company,
  projects,
  workers,
  isLocked,
  canUseAi,
  onOpenAiAccess,
  onSaveProject,
  onAddProjectsBulk,
  onDeleteProject,
  onApplyTemplatesToProject,
  onGenerateShortOrders,
}) => {
  const industryMode = resolveIndustryMode(company);
  const allocationStyle = resolveAllocationStyle(company);
  const labels = getIndustryLabels(industryMode, allocationStyle);
  const isInstall = labels.isInstallation;

  const [editing, setEditing] = useState<ConstructionProject | null>(null);
  const [catalogProject, setCatalogProject] = useState<ConstructionProject | null>(null);
  const [catalogLibraryTab, setCatalogLibraryTab] = useState<'LAP_DAT' | 'XAY_DUNG'>(
    isInstall ? 'LAP_DAT' : 'XAY_DUNG'
  );
  const [selectedCategory, setSelectedCategory] = useState<WorkItemTemplate['category']>(
    isInstall ? 'CO_KHI' : 'PHAN_THO'
  );
  const [selectedTemplates, setSelectedTemplates] = useState<Array<{ name: string; unit: string; unitPrice: number }>>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [shortOrderCount, setShortOrderCount] = useState(12);

  // Excel import for Projects + Work items
  const [showProjectExcelModal, setShowProjectExcelModal] = useState(false);
  const [excelParsing, setExcelParsing] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [excelParsed, setExcelParsed] = useState<ParsedProjectsResult | null>(null);
  const [mergeByCode, setMergeByCode] = useState(true);

  const projectExcelInputRef = useRef<HTMLInputElement | null>(null);
  const workItemExcelInputRef = useRef<HTMLInputElement | null>(null);

  const workerMap = new Map(workers.map((w) => [w.id, w]));

  const openNewProject = () => {
    const idx = projects.length + 1;
    const seq = String(idx).padStart(2, '0');
    const code = `${labels.entityCodePrefix}${seq}`;
    const defaultLeader = workers.find((w) => w.role === 'TO_TRUONG')?.id || workers[0]?.id || '';
    const isShort = labels.isShortOrders;
    setEditing({
      id: makeId('proj'),
      companyId: company.id,
      code,
      name: '',
      location: '',
      contractNumber:
        isInstall && isShort
          ? `PL${seq}/${company.fiscalYear}/HĐNT-LĐ`
          : isInstall
            ? `${seq}/${company.fiscalYear}/HĐGK-LĐ-${code}`
            : `${seq}/${company.fiscalYear}/HĐGKNC-${code}`,
      contractDate: `${company.fiscalYear}-03-01`,
      startDate: `${company.fiscalYear}-03-03`,
      endDate: isShort ? `${company.fiscalYear}-03-07` : `${company.fiscalYear}-05-25`,
      outputInvoiceDate: isShort ? `${company.fiscalYear}-03-08` : `${company.fiscalYear}-05-30`,
      allocatedBudget: isShort ? 35_000_000 : 250_000_000,
      siteManager: '',
      teamLeaderId: defaultLeader,
      batches: [],
    });
  };

  const handleSubmitProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    onSaveProject({
      ...editing,
      code: editing.code.trim().toUpperCase(),
      name: editing.name.trim(),
      allocatedBudget: Math.max(0, Math.round(editing.allocatedBudget)),
    });
    setEditing(null);
  };

  const openWorkItemPicker = (p: ConstructionProject) => {
    setCatalogProject(p);
    setAiError(null);
    setCatalogLibraryTab(isInstall ? 'LAP_DAT' : 'XAY_DUNG');
    setSelectedCategory(isInstall ? 'CO_KHI' : 'PHAN_THO');
    const existing = p.batches[0]?.workItems || [];
    setSelectedTemplates(
      existing.map((wi) => ({
        name: wi.name,
        unit: wi.unit,
        unitPrice: wi.unitPrice,
      }))
    );
  };

  const toggleTemplate = (tpl: { name: string; unit: string; unitPrice: number }) => {
    const exists = selectedTemplates.some((t) => t.name === tpl.name);
    if (exists) {
      setSelectedTemplates(selectedTemplates.filter((t) => t.name !== tpl.name));
    } else {
      setSelectedTemplates([...selectedTemplates, tpl]);
    }
  };

  const handleAiSuggest = async () => {
    if (!catalogProject) return;
    if (!canUseAi) {
      setAiError(
        'Tài khoản chưa được cấp quyền sử dụng AI. Hãy gửi yêu cầu để quản trị chính phê duyệt trước khi dùng Gợi ý AI.'
      );
      return;
    }
    setAiError(null);
    setAiLoading(true);
    try {
      const items = await suggestWorkItemsAI(
        catalogProject.name,
        catalogProject.location,
        catalogProject.allocatedBudget,
        industryMode
      );
      if (items.length > 0) {
        setSelectedTemplates(items);
      }
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Không thể gọi gợi ý AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const applySelectedTemplates = () => {
    if (!catalogProject || selectedTemplates.length === 0) return;
    onApplyTemplatesToProject(catalogProject.id, selectedTemplates);
    setCatalogProject(null);
  };

  // Preview exact allocation for first batch
  const previewItems = catalogProject && selectedTemplates.length > 0
    ? allocateWorkItemsToBudget(
        catalogProject.batches[0]?.budgetAmount || catalogProject.allocatedBudget,
        selectedTemplates,
        0,
        industryMode
      )
    : [];

  const handleDownloadProjectTemplate = async () => {
    const { generateProjectImportTemplateXlsx } = await import('../exporters/excelImporter');
    const blob = await generateProjectImportTemplateXlsx(company.fiscalYear);
    downloadBlob(blob, `Mau_Nhap_Cong_Trinh_Hang_Muc_${company.fiscalYear}.xlsx`);
  };

  const handleProjectExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExcelError(null);
    setExcelParsing(true);
    try {
      const { parseProjectsExcel } = await import('../exporters/excelImporter');
      const parsed = await parseProjectsExcel(
        file,
        company.id,
        company.fiscalYear,
        workers,
        projects.length
      );
      setExcelParsed(parsed);
    } catch (err: unknown) {
      setExcelParsed(null);
      setExcelError(err instanceof Error ? err.message : 'Không thể đọc file Excel công trình.');
    } finally {
      setExcelParsing(false);
    }
  };

  const handleConfirmProjectExcelImport = () => {
    if (!excelParsed || excelParsed.projects.length === 0) return;
    onAddProjectsBulk(excelParsed.projects, excelParsed.workItemsByProjectCode, mergeByCode);
    setExcelParsed(null);
    setExcelError(null);
    setShowProjectExcelModal(false);
  };

  const handleDownloadWorkItemsTemplate = async () => {
    if (!catalogProject) return;
    const { generateWorkItemsImportTemplateXlsx } = await import('../exporters/excelImporter');
    const blob = await generateWorkItemsImportTemplateXlsx(catalogProject.code);
    downloadBlob(blob, `Mau_Nhap_Hang_Muc_${catalogProject.code}.xlsx`);
  };

  const handleWorkItemsExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAiError(null);
    try {
      const { parseWorkItemsExcel } = await import('../exporters/excelImporter');
      const items = await parseWorkItemsExcel(file);
      setSelectedTemplates(items);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Không thể đọc file Excel hạng mục.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Danh mục {labels.entityPlural} & {isInstall && labels.isShortOrders ? 'Phiếu giao việc lắp đặt' : 'Hợp đồng Giao khoán'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Mốc {labels.invoiceDateLabel.toLowerCase()} sẽ khóa cứng ngày Biên bản nghiệm thu để bảo vệ chi phí hợp lệ khi quyết toán thuế TNDN.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {labels.isShortOrders && onGenerateShortOrders && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-md">
              <input
                type="number"
                min={8}
                max={24}
                disabled={isLocked}
                value={shortOrderCount}
                onChange={(e) =>
                  setShortOrderCount(Math.max(8, Math.min(24, Number(e.target.value) || 12)))
                }
                className="w-12 px-1.5 py-1 text-xs font-mono font-semibold border border-slate-300 rounded bg-white"
              />
              <button
                type="button"
                disabled={isLocked}
                onClick={() => onGenerateShortOrders(shortOrderCount)}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap disabled:opacity-50"
              >
                Tạo {shortOrderCount} đơn ngắn ngày
              </button>
            </div>
          )}
          <button
            type="button"
            disabled={isLocked}
            onClick={() => {
              setExcelError(null);
              setExcelParsed(null);
              setShowProjectExcelModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Nhập mẫu Excel
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={openNewProject}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Thêm {labels.entitySingular.toLowerCase()}
          </button>
        </div>
      </div>

      {/* Project List */}
      <div className="space-y-4">
        {projects.map((p) => {
          const leader = workerMap.get(p.teamLeaderId);
          const batchSum = p.batches.reduce((s, b) => s + b.budgetAmount, 0);
          const uniqueItemsCount = new Set(p.batches.flatMap((b) => b.workItems.map((wi) => wi.name))).size;

          return (
            <div key={p.id} className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">{p.code}</span>
                    <span>·</span>
                    <span className="font-mono">{p.contractNumber}</span>
                    <span>·</span>
                    <span>Ngày ký {formatDateVN(p.contractDate)}</span>
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">{p.name}</h3>
                  <div className="mt-1 text-xs text-slate-600">
                    {labels.entityLocationLabel}: {p.location || '—'} · {labels.supervisorLabel}: {p.siteManager || '—'} · {labels.leaderLabel} ký:{' '}
                    <span className="font-medium text-slate-900">{leader?.fullName || 'Chưa chọn'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => openWorkItemPicker(p)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {isInstall ? 'Hạng mục lắp đặt' : 'Hạng mục thi công'} ({uniqueItemsCount})
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setEditing({ ...p })}
                    className="p-2 text-slate-500 hover:text-blue-700 hover:bg-slate-100 rounded-md disabled:opacity-40"
                    title="Chỉnh sửa công trình"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => onDeleteProject(p.id)}
                    className="p-2 text-slate-500 hover:text-red-600 hover:bg-slate-100 rounded-md disabled:opacity-40"
                    title="Xóa công trình"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Thời gian thi công</div>
                  <div className="mt-1 font-mono tabular-nums font-medium text-slate-900">
                    {formatDateVN(p.startDate)} → {formatDateVN(p.endDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Mốc hóa đơn đầu ra</div>
                  <div className="mt-1 font-mono tabular-nums font-semibold text-blue-700">
                    {formatDateVN(p.outputInvoiceDate)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Quỹ khoán công trình</div>
                  <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900">
                    {formatVND(p.allocatedBudget)} đ
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Đợt nghiệm thu đã rải</div>
                  <div className="mt-1 font-mono tabular-nums font-medium text-slate-900">
                    {p.batches.length} đợt · {formatVND(batchSum)} đ
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {projects.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
            <p className="text-sm text-slate-600">Chưa có công trình nào được khai báo.</p>
            <button
              type="button"
              disabled={isLocked}
              onClick={openNewProject}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" />
              Thêm công trình đầu tiên
            </button>
          </div>
        )}
      </div>

      {/* Create / Edit Project Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitProject}
            className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Thông tin Công trình ({editing.code})
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mã công trình *</label>
                <input
                  required
                  value={editing.code}
                  onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Số Hợp đồng giao khoán *</label>
                <input
                  required
                  value={editing.contractNumber}
                  onChange={(e) => setEditing({ ...editing, contractNumber: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Tên công trình *</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Thi công nhà xưởng sản xuất khu công nghiệp..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Địa điểm thi công</label>
                <input
                  value={editing.location}
                  onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày ký hợp đồng</label>
                <input
                  type="date"
                  value={editing.contractDate}
                  onChange={(e) => setEditing({ ...editing, contractDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ngày xuất hóa đơn đầu ra (Mốc khóa) *
                </label>
                <input
                  type="date"
                  required
                  value={editing.outputInvoiceDate}
                  onChange={(e) => setEditing({ ...editing, outputInvoiceDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày bắt đầu thi công *</label>
                <input
                  type="date"
                  required
                  value={editing.startDate}
                  onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày hoàn thành dự kiến *</label>
                <input
                  type="date"
                  required
                  value={editing.endDate}
                  onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Quỹ nhân công phân bổ (VNĐ) *</label>
                <input
                  type="number"
                  step={1000000}
                  required
                  value={editing.allocatedBudget}
                  onChange={(e) =>
                    setEditing({ ...editing, allocatedBudget: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.leaderLabel} đại diện ký
                </label>
                <select
                  value={editing.teamLeaderId}
                  onChange={(e) => setEditing({ ...editing, teamLeaderId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="">-- Chọn {labels.leaderLabel} --</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} - {w.fullName} ({getRoleLabel(w.role, industryMode)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.supervisorLabel}
                </label>
                <input
                  value={editing.siteManager}
                  onChange={(e) => setEditing({ ...editing, siteManager: e.target.value })}
                  placeholder={isInstall ? 'Kỹ sư Trần Minh Quân' : 'Kỹ sư Trần Đức Bình'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Lưu công trình
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Work Items Library + AI Suggestions Modal */}
      {catalogProject && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Hạng mục thi công & Đơn giá — {catalogProject.code}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate max-w-xl">{catalogProject.name}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadWorkItemsTemplate}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Mẫu HM (.xlsx)
                </button>
                <input
                  ref={workItemExcelInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={handleWorkItemsExcelFileChange}
                />
                <button
                  type="button"
                  onClick={() => workItemExcelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Nhập HM (.xlsx)
                </button>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={handleAiSuggest}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Gợi ý AI
                </button>
                <button type="button" onClick={() => setCatalogProject(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {aiError && (
              <div className="mx-6 mt-4 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>{aiError}</span>
                {!canUseAi && (
                  <button
                    type="button"
                    onClick={() => {
                      setCatalogProject(null);
                      onOpenAiAccess();
                    }}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
                  >
                    Gửi yêu cầu quyền AI
                  </button>
                )}
              </div>
            )}

            <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: Industry Work-Item Library (Installation & Construction) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    {catalogLibraryTab === 'LAP_DAT'
                      ? 'Thư viện Lắp đặt (bộ, cụm thiết bị, hệ thống, điểm lắp, mét dài)'
                      : 'Thư viện Xây dựng (m2, m3, kg, điểm, md)'}
                  </span>
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setCatalogLibraryTab('LAP_DAT');
                        setSelectedCategory('CO_KHI');
                      }}
                      className={`px-2 py-0.5 rounded font-medium ${
                        catalogLibraryTab === 'LAP_DAT'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Lắp đặt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCatalogLibraryTab('XAY_DUNG');
                        setSelectedCategory('PHAN_THO');
                      }}
                      className={`px-2 py-0.5 rounded font-medium ${
                        catalogLibraryTab === 'XAY_DUNG'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Xây dựng
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 mb-3">
                  {(
                    Object.keys(
                      catalogLibraryTab === 'LAP_DAT'
                        ? INSTALLATION_CATEGORY_LABELS
                        : CONSTRUCTION_CATEGORY_LABELS
                    ) as WorkItemTemplate['category'][]
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {catalogLibraryTab === 'LAP_DAT'
                        ? INSTALLATION_CATEGORY_LABELS[cat as keyof typeof INSTALLATION_CATEGORY_LABELS]
                        : CONSTRUCTION_CATEGORY_LABELS[cat as keyof typeof CONSTRUCTION_CATEGORY_LABELS]}
                    </button>
                  ))}
                </div>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-80 overflow-y-auto">
                  {(catalogLibraryTab === 'LAP_DAT'
                    ? DEFAULT_INSTALLATION_ITEMS
                    : WORK_ITEM_LIBRARY
                  )
                    .filter((t) => t.category === selectedCategory)
                    .map((t) => {
                      const checked = selectedTemplates.some((s) => s.name === t.name);
                      return (
                        <label
                          key={t.id}
                          className="flex items-start gap-2.5 p-2.5 hover:bg-slate-50 cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleTemplate({ name: t.name, unit: t.unit, unitPrice: t.unitPrice })
                            }
                            className="mt-0.5 rounded border-slate-300 text-blue-700"
                          />
                          <div className="flex-1">
                            <div className="text-slate-900 font-medium">{t.name}</div>
                            <div className="text-slate-500 font-mono mt-0.5">
                              {formatVND(t.unitPrice)} đ / {t.unit}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              {/* Right: Selected Items & Exact Allocation Preview */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Hạng mục đã chọn ({selectedTemplates.length})
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    Tự cân bằng khớp 100% quỹ từng đợt
                  </span>
                </div>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-80 overflow-y-auto">
                  {previewItems.map((wi, idx) => (
                    <div key={idx} className="p-2.5 text-xs flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-slate-900">{wi.name}</div>
                        <div className="text-slate-500 font-mono mt-0.5">
                          KL dự kiến Đợt 1: {wi.quantity} {wi.unit} × {formatVND(wi.unitPrice)} đ
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-semibold text-slate-900">{formatVND(wi.amount)} đ</div>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTemplates(selectedTemplates.filter((s) => s.name !== wi.name))
                          }
                          className="text-[11px] text-red-600 hover:underline mt-0.5"
                        >
                          Bỏ
                        </button>
                      </div>
                    </div>
                  ))}
                  {previewItems.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Chọn ít nhất 1 hạng mục bên trái hoặc nhấn "Gợi ý hạng mục bằng AI".
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="text-xs text-slate-600">
                Áp dụng sẽ tự động rải lại khối lượng khớp 100% cho tất cả {catalogProject.batches.length} đợt của {catalogProject.code}.
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCatalogProject(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={selectedTemplates.length === 0}
                  onClick={applySelectedTemplates}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                >
                  Áp dụng & Cân bằng khối lượng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Project & Work Items Excel (.xlsx) Import Modal */}
      {showProjectExcelModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Nhập khẩu Công trình & Hạng mục từ Excel (.xlsx)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hỗ trợ nhập đồng thời danh sách công trình (Sheet Mau_Cong_Trinh) và hạng mục thi công chi tiết (Sheet Mau_Hang_Muc)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProjectExcelModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 border border-slate-200 rounded-md bg-slate-50 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Bước 1. Tải file mẫu Excel chuẩn</div>
                    <p className="text-xs text-slate-600 mt-1">
                      Gồm 2 sheet liên kết theo Mã CT: danh mục công trình (tiến độ, ngày HĐ đầu ra, quỹ khoán, tổ trưởng) và danh mục hạng mục nhân công.
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={handleDownloadProjectTemplate}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải file mẫu (.xlsx)
                    </button>
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-md bg-slate-50 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Bước 2. Tải lên file Excel đã điền</div>
                    <p className="text-xs text-slate-600 mt-1">
                      Hệ thống tự khớp Mã/Tên Tổ trưởng với danh sách nhân sự và tự cân bằng khối lượng hạng mục theo quỹ công trình.
                    </p>
                  </div>
                  <div>
                    <input
                      ref={projectExcelInputRef}
                      type="file"
                      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      className="hidden"
                      onChange={handleProjectExcelFileChange}
                    />
                    <button
                      type="button"
                      disabled={excelParsing}
                      onClick={() => projectExcelInputRef.current?.click()}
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
                      Xem trước dữ liệu đọc được ({excelParsed.projects.length} công trình)
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mergeByCode}
                        onChange={(e) => setMergeByCode(e.target.checked)}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      Cập nhật công trình nếu trùng Mã CT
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
                          <th className="py-2 px-3">Mã CT</th>
                          <th className="py-2 px-3">Tên công trình</th>
                          <th className="py-2 px-3">Tiến độ · HĐ đầu ra</th>
                          <th className="py-2 px-3 text-right">Quỹ khoán (đ)</th>
                          <th className="py-2 px-3 text-center">Hạng mục</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {excelParsed.projects.map((p, idx) => {
                          const linkedCount = excelParsed.workItemsByProjectCode[p.code]?.length ?? 0;
                          return (
                            <tr key={idx}>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-900">{p.code}</td>
                              <td className="py-2 px-3">
                                <div className="font-medium text-slate-900">{p.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  HĐ {p.contractNumber} · Tổ trưởng: {workerMap.get(p.teamLeaderId)?.fullName || '—'}
                                </div>
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                <div>{formatDateVN(p.startDate)} → {formatDateVN(p.endDate)}</div>
                                <div className="text-blue-700">HĐ: {formatDateVN(p.outputInvoiceDate)}</div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {formatVND(p.allocatedBudget)}
                              </td>
                              <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-700">
                                {linkedCount > 0 ? `${linkedCount} mục` : 'Mặc định'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowProjectExcelModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={!excelParsed || excelParsed.projects.length === 0}
                onClick={handleConfirmProjectExcelImport}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
              >
                Nhập {excelParsed?.projects.length ?? 0} công trình
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
