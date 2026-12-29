import React from 'react';
import { Cloud, CloudOff, LogIn, LogOut, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';

export type CloudSyncState = 'idle' | 'loading' | 'syncing' | 'synced' | 'error';

interface CloudAuthControlProps {
  user: User | null;
  authReady: boolean;
  syncState: CloudSyncState;
  lastSyncedAt: string | null;
  errorDetail?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
}

export const CloudAuthControl: React.FC<CloudAuthControlProps> = ({
  user,
  authReady,
  syncState,
  lastSyncedAt,
  errorDetail,
  onSignIn,
  onSignOut,
  onSyncNow,
}) => {
  if (!authReady) {
    return (
      <div className="px-3 py-2 text-[11px] text-slate-400">
        Đang kết nối tài khoản...
      </div>
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
      >
        <LogIn className="w-3.5 h-3.5 text-blue-400 shrink-0" />
        <span>Đăng nhập Google (Cloud)</span>
      </button>
    );
  }

  const displayLabel = user.displayName || user.email || 'Tài khoản Google';
  const initials = displayLabel.slice(0, 1).toUpperCase();
  const isBusy = syncState === 'loading' || syncState === 'syncing';

  const statusText =
    syncState === 'loading'
      ? 'Đang tải từ Cloud...'
      : syncState === 'syncing'
        ? 'Đang đồng bộ Cloud...'
        : syncState === 'error'
          ? errorDetail || 'Lỗi đồng bộ Cloud'
          : lastSyncedAt
            ? `Đã lưu Cloud · ${lastSyncedAt}`
            : 'Đã kết nối Cloud';

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-2">
      <div className="flex items-center gap-2.5 min-w-0">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-cover shrink-0 border border-slate-700"
          />
        ) : (
          <div className="w-7 h-7 rounded-md bg-blue-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-white truncate">{displayLabel}</p>
          <p
            className="text-[11px] text-slate-400 truncate flex items-center gap-1"
            title={statusText}
          >
            {syncState === 'error' ? (
              <CloudOff className="w-3 h-3 text-amber-400 shrink-0" />
            ) : (
              <Cloud className="w-3 h-3 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{statusText}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onSyncNow}
          disabled={isBusy}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap"
          title="Đồng bộ dữ liệu với Firebase Cloud Firestore"
        >
          <RefreshCw className={`w-3 h-3 shrink-0 ${isBusy ? 'animate-spin' : ''}`} />
          <span>Đồng bộ</span>
        </button>
        <button
          type="button"
          onClick={onSignOut}
          disabled={isBusy}
          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap"
          title="Đăng xuất tài khoản Google"
        >
          <LogOut className="w-3 h-3 shrink-0" />
          <span>Thoát</span>
        </button>
      </div>
    </div>
  );
};
