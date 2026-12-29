import { GoogleGenAI } from '@google/genai';
import { authorizeAiRequest } from '../server/aiAuthGuard';

export interface CloudflareEnv {
  GEMINI_API_KEY?: string;
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function getGeminiClient(env: CloudflareEnv): GoogleGenAI | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseJsonArraySafe(raw: string | undefined): unknown[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(unfenced);
  return Array.isArray(parsed) ? parsed : [];
}

export async function handleApiRequest(request: Request, env: CloudflareEnv): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/ai/status' && request.method === 'GET') {
    return jsonResponse({ configured: Boolean(getGeminiClient(env)) });
  }

  if (path === '/api/ai/ocr-cccd' && request.method === 'POST') {
    const authCheck = await authorizeAiRequest(request.headers.get('authorization'));
    if (!authCheck.allowed) {
      return jsonResponse({ error: authCheck.error }, authCheck.status);
    }

    const ai = getGeminiClient(env);
    if (!ai) {
      return jsonResponse(
        {
          error:
            'Chưa cấu hình biến môi trường GEMINI_API_KEY trên Cloudflare. Vào Settings → Variables and Secrets để thêm GEMINI_API_KEY.',
        },
        503
      );
    }

    try {
      const body = (await request.json()) as {
        images?: Array<{ mimeType: string; data: string; fileName?: string }>;
      };
      const images = body?.images;
      if (!Array.isArray(images) || images.length === 0) {
        return jsonResponse({ error: 'Vui lòng tải lên ít nhất 1 ảnh CCCD.' }, 400);
      }

      const contentBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      for (const img of images.slice(0, 10)) {
        if (!img?.data || !img?.mimeType) continue;
        contentBlocks.push({
          type: 'image',
          mime_type: img.mimeType,
          data: img.data,
        });
      }

      contentBlocks.push({
        type: 'text',
        text:
          'Trích xuất thông tin từ tất cả các ảnh Căn cước công dân (CCCD) Việt Nam trên thành mảng JSON. ' +
          'Mỗi thẻ CCCD là 1 phần tử. Chuyển ngày cấp sang định dạng YYYY-MM-DD (nếu không thấy trên mặt trước để chuỗi rỗng ""). ' +
          'Nơi cấp mặc định nếu là thẻ gắn chip mà chỉ có mặt trước thì ghi "Cục Cảnh sát QLHC về TTXH". ' +
          'Giữ nguyên họ tên tiếng Việt có dấu chuẩn viết hoa đầu từ (VD: Nguyễn Văn An).',
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: contentBlocks,
        system_instruction:
          'Bạn là chuyên gia OCR giấy tờ tùy thân Việt Nam cho kế toán doanh nghiệp xây dựng. Luôn trả về đúng JSON theo schema, chính xác từng chữ số CCCD 12 số và dấu tiếng Việt.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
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
        },
      });

      const workers = parseJsonArraySafe(interaction.output_text);
      return jsonResponse({ workers });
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

    const ai = getGeminiClient(env);
    if (!ai) {
      return jsonResponse(
        {
          error:
            'Chưa cấu hình biến môi trường GEMINI_API_KEY trên Cloudflare. Vào Settings → Variables and Secrets để thêm GEMINI_API_KEY.',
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
        ? `Hãy gợi ý 6 hạng mục NHÂN CÔNG giao khoán LẮP ĐẶT thiết bị / cơ điện / hệ thống thực tế cho đơn hàng: "${body.projectName}" tại "${body.location || 'Việt Nam'}" với quy mô quỹ nhân công khoảng ${Number(body.budget || 50_000_000).toLocaleString('vi-VN')} đồng. Đơn giá chỉ tính phần NHÂN CÔNG lắp đặt, đấu nối, căn chỉnh chạy thử theo mặt bằng thị trường Việt Nam năm 2025-2026 (đồng/đơn vị, bội số 1.000 đ).`
        : `Hãy gợi ý 6 hạng mục NHÂN CÔNG giao khoán thi công thực tế cho công trình: "${body.projectName}" tại "${body.location || 'Việt Nam'}" với quy mô quỹ nhân công khoảng ${Number(body.budget || 200_000_000).toLocaleString('vi-VN')} đồng. Đơn giá chỉ tính phần NHÂN CÔNG khoán theo mặt bằng thị trường xây dựng Việt Nam năm 2025-2026 (đồng/đơn vị, bội số 1.000 đ).`;
      const sysInstruction = isInstall
        ? 'Bạn là kỹ sư cơ điện - lắp đặt thiết bị và kế toán doanh nghiệp Việt Nam. Luôn trả về tên hạng mục chuẩn hồ sơ nghiệm thu thuế (bắt đầu bằng "Nhân công lắp đặt..." hoặc "Nhân công đấu nối/căn chỉnh..."), đơn vị tính chuẩn (bộ, cụm thiết bị, hệ thống, điểm lắp, mét dài) và đơn giá nhân công thực tế hợp lý.'
        : 'Bạn là kỹ sư dự toán và kế toán xây dựng Việt Nam. Luôn trả về tên hạng mục chuẩn hồ sơ nghiệm thu thuế (bắt đầu bằng "Nhân công..."), đơn vị tính chuẩn (m2, m3, md, kg, bộ, gói) và đơn giá nhân công thực tế hợp lý.';

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: promptInput,
        system_instruction: sysInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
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
        },
      });

      const items = parseJsonArraySafe(interaction.output_text);
      return jsonResponse({ items });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi gợi ý hạng mục.';
      return jsonResponse({ error: `Không thể gợi ý hạng mục qua AI: ${message}` }, 500);
    }
  }

  return jsonResponse({ error: 'API route not found' }, 404);
}

export default {
  async fetch(request: Request, env: CloudflareEnv): Promise<Response> {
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
