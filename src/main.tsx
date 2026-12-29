import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Ignore service worker registration errors inside restricted preview iframes
      },
    });
  } catch {
    // Ignore when SW registration is unavailable
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Lỗi không xác định khi khởi tạo giao diện.',
    };
  }

  handleResetLocalStorage = () => {
    try {
      window.localStorage.removeItem('xaylap_khoan_pro_workspace_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4">
            <h1 className="text-base font-semibold text-slate-900">
              Không thể khởi tạo XAYLAP-KHOAN PRO
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Trình duyệt gặp sự cố khi tải dữ liệu phiên làm việc: <span className="font-mono text-red-700">{this.state.message}</span>
            </p>
            <button
              type="button"
              onClick={this.handleResetLocalStorage}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              Khôi phục dữ liệu mặc định & Tải lại
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
