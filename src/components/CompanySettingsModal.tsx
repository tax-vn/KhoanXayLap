import React, { useRef, useState } from 'react';
import {
  Building2,
  Download,
  Plus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { Company, WorkspaceStore } from '../types/schema';
import { makeId } from '../engine/deterministicEngine';
import { parseWorkspaceBackup, serializeWorkspaceBackup } from '../storage/storageAdapter';

interface CompanySettingsModalProps {
  workspace: WorkspaceStore;
  activeCompany: Company;
  onClose: () => void;
  onUpdateCompany: (company: Company) => void;
  onCreateCompany: (company: Company) => void;
  onRestoreWorkspace: (store: WorkspaceStore) => void;
  onResetDemo: () => void;
}

export const CompanySettingsModal: React.FC<CompanySettingsModalProps> = ({
  workspace,
  activeCompany,
  onClose,
  onUpdateCompany,
  onCreateCompany,
  onRestoreWorkspace,
  onResetDemo,
}) => {
  const [mode, setMode] = useState<'edit' | 'create'>('edit');
  const [form, setForm] = useState<Company>({ ...activeCompany });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const switchToCreate = () => {
    setMode('create');
    setForm({
      id: makeId('comp'),
      mst: '',
      name: '',
      address: '',
      representative: '',
      repTitle: 'Giám đốc',
      bankAccount: '',
      bankName: '',
      fiscalYear: 2026,
      pitDeductionAnnual: 186_000_000,
    });
  };

  const switchToEdit = () => {
    setMode('edit');
    setForm({ ...activeCompany });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.mst.trim() || !form.name.trim()) return;
    if (mode === 'create') {
      onCreateCompany({ ...form, mst: form.mst.trim(), name: form.name.trim() });
    } else {
      onUpdateCompany({ ...form, mst: form.mst.trim(), name: form.name.trim() });
    }
    onClose();
  };

  const handleBackupJson = () => {
    const content = serializeWorkspaceBackup(workspace);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const stamp = new Date().toISOString().slice(0, 10);
    saveAs(blob, `XAYLAP_KHOAN_Backup_${activeCompany.mst}_${stamp}.json`);
    setStatusMsg('Đã xuất file sao lưu toàn bộ dữ liệu đa công ty (.json).');
    setErrorMsg(null);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseWorkspaceBackup(text);
      onRestoreWorkspace(restored);
      setStatusMsg('Khôi phục dữ liệu từ file sao lưu thành công.');
      setErrorMsg(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'File sao lưu không hợp lệ.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-slate-700" />
            <h3 className="text-base font-semibold text-slate-900">
              Cài đặt Doanh nghiệp (MST) & Sao lưu Dữ liệu
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Mode Switcher */}
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={switchToEdit}
                className={`px-3 py-1.5 text-xs font-medium rounded ${
                  mode === 'edit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sửa công ty hiện tại ({activeCompany.mst})
              </button>
              <button
                type="button"
                onClick={switchToCreate}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded ${
                  mode === 'create' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm công ty mới (MST khác)
              </button>
            </div>
          </div>

          <form id="company-settings-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mã số thuế (MST) *</label>
              <input
                required
                value={form.mst}
                onChange={(e) => setForm({ ...form, mst: e.target.value })}
                placeholder="0108924671"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Năm tài chính *</label>
              <input
                type="number"
                required
                value={form.fiscalYear}
                onChange={(e) => {
                  const yr = Number(e.target.value) || 2026;
                  setForm({
                    ...form,
                    fiscalYear: yr,
                    pitDeductionAnnual: yr >= 2026 ? 186_000_000 : 132_000_000,
                  });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Tên đầy đủ doanh nghiệp *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Địa chỉ trụ sở chính</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Người đại diện pháp luật</label>
              <input
                value={form.representative}
                onChange={(e) => setForm({ ...form, representative: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chức vụ đại diện</label>
              <input
                value={form.repTitle}
                onChange={(e) => setForm({ ...form, repTitle: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tài khoản ngân hàng công ty</label>
              <input
                value={form.bankAccount}
                onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ngân hàng mở tài khoản</label>
              <input
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ngưỡng giảm trừ gia cảnh bản thân năm (VNĐ) — Kiểm soát Cam kết 08
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  step={1000000}
                  value={form.pitDeductionAnnual}
                  onChange={(e) =>
                    setForm({ ...form, pitDeductionAnnual: Number(e.target.value) || 0 })
                  }
                  className="flex-1 min-w-[180px] px-3 py-2 border border-slate-300 rounded-md font-mono font-semibold"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, pitDeductionAnnual: 186_000_000 })}
                  className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  2026: 186tr
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, pitDeductionAnnual: 132_000_000 })}
                  className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Năm cũ: 132tr
                </button>
              </div>
            </div>
          </form>

          {/* Backup & Restore Section */}
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">Lưu trữ cục bộ (LocalStorage) & Sao lưu JSON</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Dữ liệu được tự động lưu ngay trên trình duyệt theo từng Mã số thuế. Xuất file .json để chuyển máy hoặc lưu trữ dài hạn.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleBackupJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Sao lưu toàn bộ (.json)
              </button>

              <input
                ref={restoreInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleRestoreFile}
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                <Upload className="w-3.5 h-3.5" />
                Khôi phục từ file (.json)
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:text-red-700 hover:border-red-200 rounded-md ml-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Khôi phục dữ liệu mẫu
              </button>
            </div>
            {statusMsg && <div className="text-xs text-emerald-700 font-medium">{statusMsg}</div>}
            {errorMsg && <div className="text-xs text-red-600 font-medium">{errorMsg}</div>}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
          >
            Đóng
          </button>
          <button
            type="submit"
            form="company-settings-form"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
          >
            {mode === 'create' ? 'Tạo doanh nghiệp mới' : 'Lưu thay đổi'}
          </button>
        </div>
      </div>
    </div>
  );
};
