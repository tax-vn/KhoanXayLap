import { auth } from '../firebase';
import type { IndustryMode } from '../types/schema';

export interface OcrWorkerCandidate {
  fullName: string;
  cccd: string;
  cccdIssueDate: string;
  cccdIssuePlace: string;
  address: string;
}

export interface SuggestedWorkItem {
  name: string;
  unit: string;
  unitPrice: number;
}

async function getAiAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      'Vui lòng đăng nhập tài khoản Google (Cloud) và gửi yêu cầu cấp quyền AI trước khi sử dụng tính năng này.'
    );
  }
  const idToken = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function buildNonJsonErrorMessage(res: Response, fallbackHint: string): string {
  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (host.endsWith('.github.io')) {
    return `Bạn đang mở bản tĩnh GitHub Pages (${origin}) nên không có máy chủ API cho AI. Hãy mở đúng đường link Cloudflare Workers hoặc AI Studio để dùng AI, hoặc ${fallbackHint}.`;
  }
  if (res.status === 404 || res.status === 405) {
    return `Máy chủ tại ${origin} từ chối yêu cầu API AI (HTTP ${res.status} — máy chủ đang trả về chế độ tệp tĩnh, chưa chạy Worker cho /api/*). Hãy kiểm tra bạn đang mở đúng link Cloudflare Workers (không phải tên miền trỏ GitHub Pages), đồng bộ bản cập nhật mới nhất lên GitHub để Cloudflare build lại với cấu hình run_worker_first: true; hoặc ${fallbackHint}.`;
  }
  if (res.status === 504 || res.status === 502 || res.status === 524) {
    return `Máy chủ AI tại ${origin} phản hồi quá thời gian chờ (HTTP ${res.status}). Vui lòng nhấn thử lại sau vài giây.`;
  }
  return `Máy chủ AI tại ${origin} trả về định dạng không hợp lệ (HTTP ${res.status}). Vui lòng tải lại trang (Ctrl+F5) và thử lại, hoặc ${fallbackHint}.`;
}

function fileToBase64(file: File): Promise<{ mimeType: string; data: string; fileName: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        mimeType: file.type || 'image/jpeg',
        data: base64,
        fileName: file.name,
      });
    };
    reader.onerror = () => reject(new Error(`Không thể đọc file ảnh ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export async function ocrCccdBatch(files: File[]): Promise<OcrWorkerCandidate[]> {
  const headers = await getAiAuthHeaders();
  const images = await Promise.all(files.map(fileToBase64));
  const res = await fetch('/api/ai/ocr-cccd', {
    method: 'POST',
    headers,
    body: JSON.stringify({ images }),
  });
  const data = await parseJsonSafe(res);
  if (!data) {
    throw new Error(buildNonJsonErrorMessage(res, 'dùng nút "Nhập mẫu Excel" hoặc nhập thủ công'));
  }
  if (!res.ok) {
    throw new Error(String(data.error || 'Lỗi khi quét CCCD qua AI.'));
  }
  return Array.isArray(data.workers) ? (data.workers as OcrWorkerCandidate[]) : [];
}

export async function suggestWorkItemsAI(
  projectName: string,
  location: string,
  budget: number,
  industryMode: IndustryMode = 'XAY_DUNG'
): Promise<SuggestedWorkItem[]> {
  const headers = await getAiAuthHeaders();
  const res = await fetch('/api/ai/suggest-work-items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ projectName, location, budget, industryMode }),
  });
  const data = await parseJsonSafe(res);
  if (!data) {
    throw new Error(
      buildNonJsonErrorMessage(res, 'chọn trực tiếp từ Thư viện hạng mục hoặc dùng nút "Nhập HM (.xlsx)"')
    );
  }
  if (!res.ok) {
    throw new Error(String(data.error || 'Lỗi khi gợi ý hạng mục qua AI.'));
  }
  return Array.isArray(data.items) ? (data.items as SuggestedWorkItem[]) : [];
}
