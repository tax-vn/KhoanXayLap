import React, { useState } from 'react';
import { Download, Share, PlusSquare, MonitorSmartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;
  if (variant === 'header' && !isInstallable && !isIOS) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-blue-500/30 bg-blue-600/15 text-blue-200 hover:bg-blue-600/25 hover:text-white transition-colors whitespace-nowrap ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isInstallable ? 'Cài ứng dụng lên máy' : 'Cài đặt ứng dụng (PWA)'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap ${className}`}
          title="Cài đặt XAYLAP-KHOAN PRO như ứng dụng độc lập"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Cài ứng dụng</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl text-slate-900 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <MonitorSmartphone className="w-5 h-5 text-blue-700 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Cài đặt XAYLAP-KHOAN PRO lên thiết bị
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/70 transition-colors"
                aria-label="Đóng hướng dẫn"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-600">
              <p className="text-xs leading-relaxed text-slate-600">
                Cài ứng dụng giúp mở nhanh từ màn hình chính toàn màn hình như phần mềm desktop/mobile và tiếp tục tra cứu, rải chi phí, xuất Word/Excel/ZIP ngay cả khi mất kết nối mạng.
              </p>

              {isIOS ? (
                <ol className="space-y-3 text-xs text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                      1
                    </span>
                    <span className="leading-relaxed">
                      Mở ứng dụng bằng trình duyệt <strong>Safari</strong>, nhấn biểu tượng{' '}
                      <Share className="inline w-3.5 h-3.5 text-blue-700 -mt-0.5" /> <strong>Chia sẻ</strong> ở thanh dưới cùng.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                      2
                    </span>
                    <span className="leading-relaxed">
                      Cuộn xuống chọn <PlusSquare className="inline w-3.5 h-3.5 text-blue-700 -mt-0.5" />{' '}
                      <strong>Thêm vào Màn hình chính</strong> (Add to Home Screen).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                      3
                    </span>
                    <span className="leading-relaxed">
                      Nhấn <strong>Thêm</strong> ở góc trên bên phải để hoàn tất.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-3 text-xs text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                      1
                    </span>
                    <span className="leading-relaxed">
                      Trên <strong>Chrome / Edge (Windows, macOS, Android)</strong>, nhìn bên phải thanh địa chỉ web và nhấn biểu tượng <strong>Cài đặt ứng dụng</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                      2
                    </span>
                    <span className="leading-relaxed">
                      Hoặc mở menu trình duyệt (<strong>⋮</strong>) → <strong>Truyền, lưu và chia sẻ</strong> → <strong>Cài đặt XAYLAP-KHOAN PRO</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-800">
                      3
                    </span>
                    <span className="leading-relaxed">
                      Nhấn <strong>Cài đặt</strong> để tạo biểu tượng mở nhanh ngoài màn hình chính.
                    </span>
                  </li>
                </ol>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
