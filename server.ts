import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { authorizeAiRequest } from './server/aiAuthGuard';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Check if Gemini AI backend is configured (never exposes key)
  app.get('/api/ai/status', (_req, res) => {
    const ready = Boolean(getGeminiClient());
    res.json({ configured: ready });
  });

  // Auxiliary AI Task 1: Batch OCR Vietnamese CCCD images into worker records
  app.post('/api/ai/ocr-cccd', async (req, res) => {
    const authCheck = await authorizeAiRequest(req.headers.authorization);
    if (!authCheck.allowed) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chưa cấu hình khóa AI trên máy chủ. Bạn vẫn có thể nhập thủ công hoặc nhập CSV/Excel danh sách công nhân.',
      });
      return;
    }

    try {
      const { images } = req.body as {
        images?: Array<{ mimeType: string; data: string; fileName?: string }>;
      };
      if (!Array.isArray(images) || images.length === 0) {
        res.status(400).json({ error: 'Vui lòng tải lên ít nhất 1 ảnh CCCD.' });
        return;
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
                cccdIssueDate: { type: 'string', description: 'Ngày cấp định dạng YYYY-MM-DD hoặc chuỗi rỗng' },
                cccdIssuePlace: { type: 'string', description: 'Nơi cấp CCCD' },
                address: { type: 'string', description: 'Nơi thường trú đầy đủ trên CCCD' },
              },
              required: ['fullName', 'cccd', 'cccdIssueDate', 'cccdIssuePlace', 'address'],
            },
          },
        },
      });

      const workers = parseJsonArraySafe(interaction.output_text);
      res.json({ workers });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi đọc CCCD.';
      res.status(500).json({ error: `Không thể đọc ảnh CCCD qua AI: ${message}` });
    }
  });

  // Auxiliary AI Task 2: Suggest construction work items & Vietnamese market labor unit prices
  app.post('/api/ai/suggest-work-items', async (req, res) => {
    const authCheck = await authorizeAiRequest(req.headers.authorization);
    if (!authCheck.allowed) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chưa cấu hình khóa AI trên máy chủ. Hãy chọn trực tiếp từ Thư viện hạng mục xây dựng có sẵn.',
      });
      return;
    }

    try {
      const { projectName, location, budget, industryMode } = req.body as {
        projectName?: string;
        location?: string;
        budget?: number;
        industryMode?: 'XAY_DUNG' | 'LAP_DAT';
      };
      if (!projectName?.trim()) {
        res.status(400).json({ error: 'Vui lòng nhập tên công trình/đơn hàng trước khi gợi ý hạng mục.' });
        return;
      }

      const isInstall = industryMode === 'LAP_DAT';
      const promptInput = isInstall
        ? `Hãy gợi ý 6 hạng mục NHÂN CÔNG giao khoán LẮP ĐẶT thiết bị / cơ điện / hệ thống thực tế cho đơn hàng: "${projectName}" tại "${location || 'Việt Nam'}" với quy mô quỹ nhân công khoảng ${Number(budget || 50_000_000).toLocaleString('vi-VN')} đồng. Đơn giá chỉ tính phần NHÂN CÔNG lắp đặt, đấu nối, căn chỉnh chạy thử theo mặt bằng thị trường Việt Nam năm 2025-2026 (đồng/đơn vị, bội số 1.000 đ).`
        : `Hãy gợi ý 6 hạng mục NHÂN CÔNG giao khoán thi công thực tế cho công trình: "${projectName}" tại "${location || 'Việt Nam'}" với quy mô quỹ nhân công khoảng ${Number(budget || 200_000_000).toLocaleString('vi-VN')} đồng. Đơn giá chỉ tính phần NHÂN CÔNG khoán theo mặt bằng thị trường xây dựng Việt Nam năm 2025-2026 (đồng/đơn vị, bội số 1.000 đ).`;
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
      res.json({ items });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi gợi ý hạng mục.';
      res.status(500).json({ error: `Không thể gợi ý hạng mục qua AI: ${message}` });
    }
  });

  if (!isProduction) {
    // HMR is disabled in the Cloud Run preview environment. Serve a minimal
    // zero-WebSocket /@vite/client module so CSS/ESM imports work cleanly
    // without @vite/client attempting to connect to an unreachable HMR socket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
export class ErrorOverlay extends HTMLElement {}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, content) {
  let style = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (style) style.remove();
}
export function injectQuery(url) {
  return url;
}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XAYLAP-KHOAN PRO server listening on http://localhost:${PORT}`);
  });
}

startServer();
