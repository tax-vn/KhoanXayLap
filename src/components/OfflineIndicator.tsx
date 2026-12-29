import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWA';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-5 left-4 z-40 max-w-md flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-slate-900 px-3.5 py-2.5 text-xs text-slate-100 shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span className="leading-snug">
        <strong className="font-semibold text-white">Chế độ ngoại tuyến:</strong> Dữ liệu lưu cục bộ và xuất Word/Excel/ZIP vẫn hoạt động bình thường.
      </span>
    </div>
  );
};
