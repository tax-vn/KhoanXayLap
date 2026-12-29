import { auth } from '../firebase';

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
    throw new Error(
      'Tính năng quét ảnh CCCD bằng AI chỉ hoạt động khi có máy chủ API (không hỗ trợ trên trang tĩnh GitHub Pages). Vui lòng dùng nút "Nhập mẫu Excel" hoặc nhập thủ công.'
    );
  }
  if (!res.ok) {
    throw new Error(String(data.error || 'Lỗi khi quét CCCD qua AI.'));
  }
  return Array.isArray(data.workers) ? (data.workers as OcrWorkerCandidate[]) : [];
}

export async function suggestWorkItemsAI(
  projectName: string,
  location: string,
  budget: number
): Promise<SuggestedWorkItem[]> {
  const headers = await getAiAuthHeaders();
  const res = await fetch('/api/ai/suggest-work-items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ projectName, location, budget }),
  });
  const data = await parseJsonSafe(res);
  if (!data) {
    throw new Error(
      'Tính năng gợi ý hạng mục bằng AI chỉ hoạt động khi có máy chủ API (không hỗ trợ trên trang tĩnh GitHub Pages). Hãy chọn trực tiếp từ Thư viện hạng mục xây dựng hoặc dùng nút "Nhập HM (.xlsx)".'
    );
  }
  if (!res.ok) {
    throw new Error(String(data.error || 'Lỗi khi gợi ý hạng mục qua AI.'));
  }
  return Array.isArray(data.items) ? (data.items as SuggestedWorkItem[]) : [];
}
