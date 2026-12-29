import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  LogIn,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AiAccessRequestRecord,
  AiAccessStatus,
  SUPER_ADMIN_EMAIL,
} from '../services/aiAccessService';

interface AiAccessViewProps {
  user: User | null;
  authReady: boolean;
  isSuperAdmin: boolean;
  myRequest: AiAccessRequestRecord | null;
  allRequests: AiAccessRequestRecord[];
  loading: boolean;
  onSignIn: () => void;
  onRefresh: () => Promise<void>;
  onSubmitRequest: (note: string) => Promise<void>;
  onReviewRequest: (
    targetUid: string,
    decision: 'approved' | 'rejected',
    adminNote: string
  ) => Promise<void>;
  onDeleteRequest: (targetUid: string) => Promise<void>;
}

function formatDateTimeVN(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AiAccessView: React.FC<AiAccessViewProps> = ({
  user,
  authReady,
  isSuperAdmin,
  myRequest,
  allRequests,
  loading,
  onSignIn,
  onRefresh,
  onSubmitRequest,
  onReviewRequest,
  onDeleteRequest,
}) => {
  const [noteInput, setNoteInput] = useState(myRequest?.note || '');
  const [submitting, setSubmitting] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | AiAccessStatus>('all');
  const [searchText, setSearchText] = useState('');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  useEffect(() => {
    setNoteInput(myRequest?.note || '');
  }, [myRequest?.note]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    setAdminNotes((prev) => {
      const next = { ...prev };
      for (const req of allRequests) {
        if (next[req.uid] === undefined) {
          next[req.uid] = req.adminNote || '';
        }
      }
      return next;
    });
  }, [isSuperAdmin, allRequests]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of allRequests) {
      if (r.status === 'pending') pending++;
      else if (r.status === 'approved') approved++;
      else rejected++;
    }
    return { pending, approved, rejected, total: allRequests.length };
  }, [allRequests]);

  const filteredRequests = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allRequests.filter((r) => {
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (!q) return true;
      return (
        r.email.toLowerCase().includes(q) ||
        r.displayName.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q)
      );
    });
  }, [allRequests, filterStatus, searchText]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmitRequest(noteInput);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (uid: string, decision: 'approved' | 'rejected') => {
    setBusyUid(uid);
    try {
      await onReviewRequest(uid, decision, adminNotes[uid] ?? '');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDelete = async (uid: string) => {
    setBusyUid(uid);
    try {
      await onDeleteRequest(uid);
      setConfirmDeleteUid(null);
    } finally {
      setBusyUid(null);
    }
  };

  if (!authReady) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Phân quyền sử dụng tính năng AI
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Các tính năng AI (Quét ảnh CCCD tự động & Gợi ý hạng mục nhân công AI) được quản lý tập
              trung bởi tài khoản quản trị chính{' '}
              <span className="font-mono font-medium text-slate-900">{SUPER_ADMIN_EMAIL}</span>.
              Tài khoản con cần đăng nhập Google và gửi yêu cầu phê duyệt trước khi sử dụng.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Các chức năng kế toán cốt lõi (nhập Excel, rải chi phí, xuất ZIP Word/Excel/MISA) vẫn hoạt
            động bình thường không cần quyền AI.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            Đăng nhập Google (Cloud)
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: SUPER ADMIN GOVERNANCE CONSOLE (thongbao.khaithue@gmail.com)
  // =========================================================================
  if (isSuperAdmin) {
    return (
      <div className="space-y-6">
        {/* Header Bar */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Quản trị chính · Phân quyền sử dụng AI
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Tài khoản <span className="font-mono font-medium text-slate-900">{user.email}</span> có
              toàn quyền sử dụng AI và duyệt / thu hồi quyền AI của các tài khoản con.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Tải lại danh sách
          </button>
        </div>

        {/* KPI Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Yêu cầu đang chờ duyệt</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600">
              {counts.pending}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Tài khoản con đã cấp quyền AI</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {counts.approved}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Đã từ chối / Thu hồi</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-700">
              {counts.rejected}
            </p>
          </div>
        </div>

        {/* Filter & Search Toolbar + Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Tất cả (${counts.total})` },
                  { id: 'pending', label: `Chờ duyệt (${counts.pending})` },
                  { id: 'approved', label: `Đã cấp quyền (${counts.approved})` },
                  { id: 'rejected', label: `Từ chối / Thu hồi (${counts.rejected})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterStatus === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tìm theo email, họ tên hoặc ghi chú..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700">
                {counts.total === 0
                  ? 'Chưa có tài khoản con nào gửi yêu cầu sử dụng AI.'
                  : 'Không tìm thấy yêu cầu phù hợp với bộ lọc hiện tại.'}
              </p>
              <p className="text-xs text-slate-500">
                Khi tài khoản con đăng nhập Google và bấm "Gửi yêu cầu cấp quyền AI", yêu cầu sẽ hiển
                thị tại đây để bạn phê duyệt hoặc thu hồi bất cứ lúc nào.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                    <th className="py-3 px-4">Tài khoản con</th>
                    <th className="py-3 px-4">Lý do / Ghi chú gửi lên</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trạng thái</th>
                    <th className="py-3 px-4">Ghi chú quản trị</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Phân quyền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredRequests.map((req) => {
                    const isBusy = busyUid === req.uid;
                    const isConfirmDelete = confirmDeleteUid === req.uid;
                    return (
                      <tr key={req.uid} className="hover:bg-slate-50/70 align-top">
                        <td className="py-3.5 px-4 min-w-[200px]">
                          <p className="font-semibold text-slate-900">
                            {req.displayName || 'Người dùng Google'}
                          </p>
                          <p className="font-mono text-[11px] text-slate-600 mt-0.5 break-all">
                            {req.email}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            Gửi lúc: {formatDateTimeVN(req.requestedAt)}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 min-w-[200px] max-w-[280px]">
                          <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                            {req.note || <span className="text-slate-400 italic">Không có ghi chú</span>}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {req.status === 'approved' && (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Đã cấp quyền AI
                            </span>
                          )}
                          {req.status === 'pending' && (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              Chờ duyệt
                            </span>
                          )}
                          {req.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-red-600">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              Từ chối / Thu hồi
                            </span>
                          )}
                          {req.updatedAt && req.reviewedBy && (
                            <p className="text-[11px] text-slate-400 mt-1">
                              Cập nhật: {formatDateTimeVN(req.updatedAt)}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4 min-w-[180px]">
                          <input
                            type="text"
                            maxLength={300}
                            value={adminNotes[req.uid] ?? ''}
                            onChange={(e) =>
                              setAdminNotes((prev) => ({ ...prev, [req.uid]: e.target.value }))
                            }
                            placeholder="Ghi chú duyệt / lý do..."
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 bg-white"
                          />
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {req.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(req.uid, 'approved')}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                Cấp quyền
                              </button>
                            )}
                            {req.status === 'approved' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(req.uid, 'rejected')}
                                className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                Thu hồi quyền
                              </button>
                            ) : req.status === 'pending' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(req.uid, 'rejected')}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                Từ chối
                              </button>
                            ) : null}

                            {isConfirmDelete ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(req.uid)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                Xác nhận xóa
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteUid(req.uid)}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-slate-100 transition-colors"
                                title="Xóa bản ghi yêu cầu"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: SUB-ACCOUNT AI ACCESS REQUEST SCREEN
  // =========================================================================
  const status = myRequest?.status ?? null;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Status Summary Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Quyền sử dụng tính năng AI (Tài khoản con)
            </h2>
            <p className="text-xs text-slate-600">
              Tài khoản đang đăng nhập:{' '}
              <span className="font-mono font-medium text-slate-900">{user.email}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Kiểm tra trạng thái
          </button>
        </div>

        <div className="border-t border-slate-100 pt-4">
          {status === 'approved' && (
            <div className="flex items-start gap-3 text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md p-4">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-emerald-900">
                  Tài khoản của bạn đã được cấp quyền sử dụng AI
                </p>
                <p className="text-emerald-800">
                  Bạn có thể sử dụng đầy đủ tính năng <strong>Quét ảnh CCCD (AI)</strong> tại mục Công
                  nhân và <strong>Gợi ý hạng mục nhân công (AI)</strong> tại mục Công trình.
                </p>
                {myRequest?.adminNote && (
                  <p className="text-emerald-900 pt-1">
                    Ghi chú từ quản trị: <span className="font-medium">{myRequest.adminNote}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {status === 'pending' && (
            <div className="flex items-start gap-3 text-amber-900 bg-amber-50 border border-amber-200 rounded-md p-4">
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold">Đang chờ quản trị chính phê duyệt</p>
                <p>
                  Yêu cầu của bạn đã được gửi tới tài khoản quản trị{' '}
                  <span className="font-mono font-medium">{SUPER_ADMIN_EMAIL}</span> lúc{' '}
                  {formatDateTimeVN(myRequest?.requestedAt ?? null)}. Sau khi quản trị phê duyệt, hãy
                  bấm "Kiểm tra trạng thái" để kích hoạt ngay.
                </p>
              </div>
            </div>
          )}

          {status === 'rejected' && (
            <div className="flex items-start gap-3 text-red-900 bg-red-50 border border-red-200 rounded-md p-4">
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold">Yêu cầu chưa được duyệt hoặc quyền AI đã bị thu hồi</p>
                {myRequest?.adminNote ? (
                  <p>
                    Ghi chú từ quản trị: <span className="font-medium">{myRequest.adminNote}</span>
                  </p>
                ) : (
                  <p>
                    Bạn có thể bổ sung thông tin lý do sử dụng và gửi lại yêu cầu cho quản trị chính{' '}
                    <span className="font-mono font-medium">{SUPER_ADMIN_EMAIL}</span>.
                  </p>
                )}
              </div>
            </div>
          )}

          {status === null && (
            <div className="flex items-start gap-3 text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-4">
              <KeyRound className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-slate-900">Tài khoản chưa có quyền sử dụng AI</p>
                <p className="text-slate-600">
                  Vui lòng nhập thông tin đơn vị / lý do sử dụng bên dưới để gửi yêu cầu tới quản trị
                  chính <span className="font-mono font-medium text-slate-900">{SUPER_ADMIN_EMAIL}</span>.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Request Form (shown when not approved yet) */}
      {status !== 'approved' && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="space-y-1">
            <label htmlFor="ai-request-note" className="block text-xs font-semibold text-slate-900">
              Thông tin bộ phận / Lý do xin cấp quyền sử dụng AI
            </label>
            <p className="text-[11px] text-slate-500">
              VD: Kế toán thuế Công ty TNHH Xây dựng ABC — cần dùng AI quét ảnh CCCD công nhân và gợi ý
              hạng mục nhân công.
            </p>
          </div>

          <textarea
            id="ai-request-note"
            rows={3}
            maxLength={300}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Nhập tên đơn vị, công việc phụ trách hoặc lý do sử dụng AI..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
          />

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-mono text-slate-400">
              {noteInput.trim().length}/300 ký tự
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting
                ? 'Đang gửi yêu cầu...'
                : status === 'pending'
                  ? 'Cập nhật nội dung yêu cầu'
                  : status === 'rejected'
                    ? 'Gửi lại yêu cầu cấp quyền AI'
                    : 'Gửi yêu cầu cấp quyền AI'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
