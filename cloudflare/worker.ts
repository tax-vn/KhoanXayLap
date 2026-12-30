import { authorizeAiRequest } from '../server/aiAuthGuard';
import {
  getTierAvailability,
  runThreeTierJsonArray,
  type CloudflareEnv,
  type Env,
  type ImageInputBlock,
} from './aiPipeline';

export type { Env, CloudflareEnv };

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(extraHeaders || {}),
    },
  });
}

function normalizeOcrWorkers(items: unknown[]): Array<{
  fullName: string;
  cccd: string;
  cccdIssueDate: string;
  cccdIssuePlace: string;
  address: string;
}> {
  return items
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      fullName: typeof entry.fullName === 'string' ? entry.fullName.trim() : '',
      cccd: typeof entry.cccd === 'string' ? entry.cccd.replace(/\D/g, '').slice(0, 20) : '',
      cccdIssueDate: typeof entry.cccdIssueDate === 'string' ? entry.cccdIssueDate.trim() : '',
      cccdIssuePlace: typeof entry.cccdIssuePlace === 'string' ? entry.cccdIssuePlace.trim() : '',
      address: typeof entry.address === 'string' ? entry.address.trim() : '',
    }))
    .filter((w) => w.fullName.length > 0 || w.cccd.length > 0);
}

function normalizeSuggestedWorkItems(
  items: unknown[],
  defaultUnit: string
): Array<{ name: string; unit: string; unitPrice: number }> {
  return items
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => {
      const name = typeof entry.name === 'string' ? entry.name.trim() : '';
      const unit =
        typeof entry.unit === 'string' && entry.unit.trim().length > 0
          ? entry.unit.trim()
          : defaultUnit;
      const rawPrice =
        typeof entry.unitPrice === 'number'
          ? entry.unitPrice
          : Number(String(entry.unitPrice ?? '').replace(/[^\d.-]/g, ''));
      const unitPrice = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 150_000;
      return { name, unit, unitPrice };
    })
    .filter((item) => item.name.length > 0);
}

export async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/ai/status' && request.method === 'GET') {
    const availability = getTierAvailability(env);
    return jsonResponse({
      configured: availability.anyAvailable,
      tiers: {
        workersAi: availability.workersAi,
        groq: availability.groq,
        gemini: availability.gemini,
      },
    });
  }

  if (path === '/api/ai/ocr-cccd' && request.method === 'POST') {
    const authCheck = await authorizeAiRequest(request.headers.get('authorization'));
    if (!authCheck.allowed) {
      return jsonResponse({ error: authCheck.error }, authCheck.status);
    }

    const availability = getTierAvailability(env);
    if (!availability.anyAvailable) {
      return jsonResponse(
        {
          error:
            'Chưa có tầng AI nào được cấu hình trên Cloudflare (Workers AI binding AI, GROQ_API_KEY, hoặc GEMINI_API_KEY). Bạn vẫn có thể dùng nút "Nhập mẫu Excel" hoặc nhập thủ công.',
        },
        503
      );
    }

    try {
      const body = (await request.json()) as {
        images?: Array<{ mimeType: string; data: string; fileName?: string }>;
      };
      const rawImages = body?.images;
      if (!Array.isArray(rawImages) || rawImages.length === 0) {
        return jsonResponse({ error: 'Vui lòng tải lên ít nhất 1 ảnh CCCD.' }, 400);
      }

      const images: ImageInputBlock[] = rawImages
        .slice(0, 10)
        .filter((img) => Boolean(img?.data && img?.mimeType))
        .map((img) => ({
          mimeType: img.mimeType,
          data: img.data,
          fileName: img.fileName,
        }));

      if (images.length === 0) {
        return jsonResponse({ error: 'Dữ liệu ảnh CCCD không hợp lệ.' }, 400);
      }

      const result = await runThreeTierJsonArray(env, {
        images,
        arrayKeys: ['workers', 'items', 'data'],
        systemInstruction:
          'Bạn là chuyên gia OCR giấy tờ tùy thân Việt Nam cho kế toán doanh nghiệp xây dựng. Luôn trả về đúng JSON theo cấu trúc yêu cầu, chính xác từng chữ số CCCD 12 số và dấu tiếng Việt.',
        userPrompt:
          'Trích xuất thông tin từ tất cả các ảnh Căn cước công dân (CCCD) Việt Nam trên thành mảng JSON gồm các phần tử có đủ 5 khóa: ' +
          '"fullName" (họ tên tiếng Việt có dấu viết hoa đầu từ, VD: Nguyễn Văn An), ' +
          '"cccd" (số CCCD 12 chữ số), ' +
          '"cccdIssueDate" (ngày cấp YYYY-MM-DD hoặc "" nếu chỉ có mặt trước), ' +
          '"cccdIssuePlace" (nơi cấp, mặc định "Cục Cảnh sát QLHC về TTXH" nếu thẻ gắn chip chỉ có mặt trước), ' +
          '"address" (nơi thường trú đầy đủ trên CCCD). Mỗi thẻ CCCD là 1 phần tử.',
        geminiArraySchema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              fullName: { type: 'string', description: 'Họ và tên đầy đủ có dấu tiếng Việt' },
              cccd: { type: 'string', description: 'Số CCCD 12 chữ số' },
              cccdIssueDate: {
                type: 'string',
                description: 'Ngày cấp định dạng YYYY-MM-DD hoặc chuỗi rỗng',
              },
              cccdIssuePlace: { type: 'string', description: 'Nơi cấp CCCD' },
              address: { type: 'string', description: 'Nơi thường trú đầy đủ trên CCCD' },
            },
            required: ['fullName', 'cccd', 'cccdIssueDate', 'cccdIssuePlace', 'address'],
          },
        },
      });

      const workers = normalizeOcrWorkers(result.items);
      return jsonResponse({ workers }, 200, {
        'X-AI-Provider': result.provider,
        'X-AI-Model': result.model,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi đọc CCCD.';
      return jsonResponse({ error: `Không thể đọc ảnh CCCD qua AI: ${message}` }, 500);
    }
  }

  if (path === '/api/ai/suggest-work-items' && request.method === 'POST') {
    const authCheck = await authorizeAiRequest(request.headers.get('authorization'));
    if (!authCheck.allowed) {
      return jsonResponse({ error: authCheck.error }, authCheck.status);
    }

    const availability = getTierAvailability(env);
    if (!availability.anyAvailable) {
      return jsonResponse(
        {
          error:
            'Chưa có tầng AI nào được cấu hình trên Cloudflare (Workers AI binding AI, GROQ_API_KEY, hoặc GEMINI_API_KEY). Hãy chọn trực tiếp từ Thư viện hạng mục có sẵn.',
        },
        503
      );
    }

    try {
      const body = (await request.json()) as {
        projectName?: string;
        location?: string;
        budget?: number;
        industryMode?: 'XAY_DUNG' | 'LAP_DAT';
      };
      if (!body?.projectName?.trim()) {
        return jsonResponse(
          { error: 'Vui lòng nhập tên công trình/đơn hàng trước khi gợi ý hạng mục.' },
          400
        );
      }

      const isInstall = body.industryMode === 'LAP_DAT';
      const promptInput = isInstall
        ? `Hãy gợi ý 6 hạng mục NHÂN CÔNG giao khoán LẮP ĐẶT thiết bị / cơ điện / hệ thống thực tế cho đơn hàng: "${body.projectName}" tại "${body.location || 'Việt Nam'}" với quy mô quỹ nhân công khoảng ${Number(body.budget || 50_000_000).toLocaleString('vi-VN')} đồng. Đơn giá chỉ tính phần NHÂN CÔNG lắp đặt, đấu nối, căn chỉnh chạy thử theo mặt bằng thị trường Việt Nam năm 2025-2026 (số nguyên VND, bội số 1.000). Mỗi phần tử có đúng 3 khóa: "name", "unit" (bộ, cụm thiết bị, hệ thống, điểm lắp, mét dài), "unitPrice" (số nguyên VND).`
        : `Hãy gợi ý 6 hạng mục NHÂN CÔNG giao khoán thi công thực tế cho công trình: "${body.projectName}" tại "${body.location || 'Việt Nam'}" với quy mô quỹ nhân công khoảng ${Number(body.budget || 200_000_000).toLocaleString('vi-VN')} đồng. Đơn giá chỉ tính phần NHÂN CÔNG khoán theo mặt bằng thị trường xây dựng Việt Nam năm 2025-2026 (số nguyên VND, bội số 1.000). Mỗi phần tử có đúng 3 khóa: "name", "unit" (m2, m3, md, kg, bộ, gói), "unitPrice" (số nguyên VND).`;

      const sysInstruction = isInstall
        ? 'Bạn là kỹ sư cơ điện - lắp đặt thiết bị và kế toán doanh nghiệp Việt Nam. Luôn trả về tên hạng mục chuẩn hồ sơ nghiệm thu thuế (bắt đầu bằng "Nhân công lắp đặt..." hoặc "Nhân công đấu nối/căn chỉnh..."), đơn vị tính chuẩn (bộ, cụm thiết bị, hệ thống, điểm lắp, mét dài) và đơn giá nhân công thực tế hợp lý.'
        : 'Bạn là kỹ sư dự toán và kế toán xây dựng Việt Nam. Luôn trả về tên hạng mục chuẩn hồ sơ nghiệm thu thuế (bắt đầu bằng "Nhân công..."), đơn vị tính chuẩn (m2, m3, md, kg, bộ, gói) và đơn giá nhân công thực tế hợp lý.';

      const result = await runThreeTierJsonArray(env, {
        arrayKeys: ['items', 'workItems', 'data'],
        systemInstruction: sysInstruction,
        userPrompt: promptInput,
        geminiArraySchema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Tên hạng mục nhân công chi tiết' },
              unit: {
                type: 'string',
                description: isInstall
                  ? 'Đơn vị tính (bộ, cụm thiết bị, hệ thống, điểm lắp, mét dài)'
                  : 'Đơn vị tính (m2, m3, md, kg, bộ, gói)',
              },
              unitPrice: { type: 'integer', description: 'Đơn giá nhân công thị trường (VND)' },
            },
            required: ['name', 'unit', 'unitPrice'],
          },
        },
      });

      const items = normalizeSuggestedWorkItems(result.items, isInstall ? 'bộ' : 'm2');
      return jsonResponse({ items }, 200, {
        'X-AI-Provider': result.provider,
        'X-AI-Model': result.model,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi gợi ý hạng mục.';
      return jsonResponse({ error: `Không thể gợi ý hạng mục qua AI: ${message}` }, 500);
    }
  }

  return jsonResponse({ error: 'API route not found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204 });
      }
      try {
        return await handleApiRequest(request, env);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Lỗi không xác định trên Worker.';
        return jsonResponse({ error: `Lỗi máy chủ AI (Worker): ${message}` }, 500);
      }
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  },
};
