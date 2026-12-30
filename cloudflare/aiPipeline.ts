import { GoogleGenAI } from '@google/genai';

export interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WorkersAiBinding {
  run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
}

export interface Env {
  // Tầng 1: Cloudflare Workers AI (Binding nội bộ — 0 VNĐ, không cần API Key)
  AI?: WorkersAiBinding;
  CF_AI_MODELS?: string;        // Tùy chọn ghi đè danh sách model Workers AI (văn bản)
  CF_AI_VISION_MODELS?: string; // Tùy chọn ghi đè danh sách model Workers AI (đọc ảnh/OCR)

  // Tầng 2: Groq API (console.groq.com — 0 VNĐ, tốc độ siêu nhanh)
  GROQ_API_KEY?: string;        // 1 key đơn
  GROQ_API_KEYS?: string;       // Hoặc nhiều key dự phòng phân cách dấu phẩy
  GROQ_MODELS?: string;         // Tùy chọn ghi đè danh sách model Groq (văn bản)
  GROQ_VISION_MODELS?: string;  // Tùy chọn ghi đè danh sách model Groq (đọc ảnh/OCR)

  // Tầng 3: Google Gemini API (tương thích ngược)
  GEMINI_API_KEY?: string;      // 1 key đơn (giữ tương thích biến cũ)
  GEMINI_API_KEYS?: string;     // Hoặc nhiều key dự phòng phân cách dấu phẩy
  GEMINI_MODELS?: string;       // Tùy chọn ghi đè danh sách model Gemini

  ASSETS?: AssetsFetcher;
}

export type CloudflareEnv = Env;

export interface ImageInputBlock {
  mimeType: string;
  data: string;
  fileName?: string;
}

export type AiTierName = 'cloudflare-workers-ai' | 'groq' | 'gemini';

export interface ThreeTierRequest {
  systemInstruction: string;
  userPrompt: string;
  /** Optional base64 images for multimodal/OCR tasks */
  images?: ImageInputBlock[];
  /** Key expected when a model wraps an array inside an object (e.g. "items" or "workers") */
  arrayKeys: string[];
  /** JSON Schema for Gemini structured output (array schema) */
  geminiArraySchema: Record<string, unknown>;
  /** Maximum output tokens for Tier 1 / Tier 2 */
  maxTokens?: number;
}

export interface ThreeTierResult {
  items: unknown[];
  provider: AiTierName;
  model: string;
}

export interface TierAvailability {
  workersAi: boolean;
  groq: boolean;
  gemini: boolean;
  anyAvailable: boolean;
}

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

const DEFAULT_CF_AI_TEXT_MODELS = [
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/meta/llama-3.1-8b-instruct-fast',
];

const DEFAULT_CF_AI_VISION_MODELS = [
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/meta/llama-3.2-11b-vision-instruct',
];

const DEFAULT_GROQ_TEXT_MODELS = [
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'llama-3.1-8b-instant',
];

const DEFAULT_GROQ_VISION_MODELS = [
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
];

const DEFAULT_GEMINI_MODELS = ['gemini-helium'];

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'MY_GROQ_API_KEY',
  'YOUR_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'YOUR_GROQ_API_KEY',
]);

function parseCsvList(raw: string | undefined): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function collectApiKeys(singleKey?: string, multiKeys?: string): string[] {
  const combined = [...parseCsvList(singleKey), ...parseCsvList(multiKeys)];
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const key of combined) {
    if (PLACEHOLDER_KEYS.has(key) || seen.has(key)) continue;
    seen.add(key);
    valid.push(key);
  }
  return valid;
}

function resolveModels(overrideCsv: string | undefined, defaults: string[]): string[] {
  const custom = parseCsvList(overrideCsv);
  return custom.length > 0 ? custom : defaults;
}

export function getTierAvailability(env: Env): TierAvailability {
  const workersAi = Boolean(env.AI && typeof env.AI.run === 'function');
  const groq = collectApiKeys(env.GROQ_API_KEY, env.GROQ_API_KEYS).length > 0;
  const gemini = collectApiKeys(env.GEMINI_API_KEY, env.GEMINI_API_KEYS).length > 0;
  return {
    workersAi,
    groq,
    gemini,
    anyAvailable: workersAi || groq || gemini,
  };
}

function sanitizeErrorText(raw: string, secrets: string[]): string {
  let clean = raw.slice(0, 260);
  for (const secret of secrets) {
    if (secret.length >= 6) {
      clean = clean.split(secret).join('***');
    }
  }
  return clean;
}

/**
 * Extracts a JSON array from model text or already-parsed object/array.
 * Handles raw arrays `[...]`, markdown fenced JSON, leading/trailing prose,
 * and wrapped JSON objects like `{ "items": [...] }` or `{ "workers": [...] }`.
 */
export function extractJsonArray(raw: unknown, preferredKeys: string[]): unknown[] | null {
  if (Array.isArray(raw)) return raw;

  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const key of preferredKeys) {
      if (Array.isArray(obj[key])) return obj[key] as unknown[];
    }
    for (const val of Object.values(obj)) {
      if (Array.isArray(val)) return val;
    }
    return null;
  }

  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate: string): unknown[] | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        for (const key of preferredKeys) {
          if (Array.isArray(obj[key])) return obj[key] as unknown[];
        }
        for (const val of Object.values(obj)) {
          if (Array.isArray(val)) return val;
        }
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(unfenced);
  if (direct !== null) return direct;

  // Fallback: locate the outermost JSON array or object slice inside prose
  const firstBracket = unfenced.indexOf('[');
  const lastBracket = unfenced.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    const sliced = tryParse(unfenced.slice(firstBracket, lastBracket + 1));
    if (sliced !== null) return sliced;
  }

  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParse(unfenced.slice(firstBrace, lastBrace + 1));
    if (sliced !== null) return sliced;
  }

  return null;
}

function extractWorkersAiPayload(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  const obj = result as Record<string, unknown>;
  if ('response' in obj && obj.response !== undefined) {
    return obj.response;
  }
  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const first = obj.choices[0] as { message?: { content?: unknown } };
    if (first?.message?.content !== undefined) {
      return first.message.content;
    }
  }
  return result;
}

function buildOpenAiUserContent(
  prompt: string,
  images?: ImageInputBlock[]
): string | Array<Record<string, unknown>> {
  if (!images || images.length === 0) {
    return prompt;
  }
  const parts: Array<Record<string, unknown>> = images.map((img) => ({
    type: 'image_url',
    image_url: {
      url: `data:${img.mimeType};base64,${img.data}`,
    },
  }));
  parts.push({ type: 'text', text: prompt });
  return parts;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Tier 1: Cloudflare Workers AI (env.AI.run) — 0 VND, no API key required.
 */
async function tryCloudflareWorkersAi(
  env: Env,
  req: ThreeTierRequest,
  errors: string[]
): Promise<ThreeTierResult | null> {
  if (!env.AI || typeof env.AI.run !== 'function') return null;

  const isVision = Boolean(req.images && req.images.length > 0);
  const models = isVision
    ? resolveModels(env.CF_AI_VISION_MODELS, DEFAULT_CF_AI_VISION_MODELS)
    : resolveModels(env.CF_AI_MODELS, DEFAULT_CF_AI_TEXT_MODELS);

  const primaryKey = req.arrayKeys[0] || 'items';
  const strictJsonPrompt =
    `${req.userPrompt}\n\n` +
    `QUAN TRỌNG: Chỉ trả về duy nhất JSON hợp lệ (mảng JSON [...] hoặc object {"${primaryKey}": [...]}), tuyệt đối không giải thích thêm và không bọc markdown.`;

  for (const model of models) {
    try {
      if (isVision && req.images && req.images.length > 0) {
        // Process up to 3 images per call so Workers AI context limits are respected
        const batches = chunkArray(req.images, 3);
        const aggregated: unknown[] = [];

        for (const batch of batches) {
          const runOnce = async () =>
            env.AI!.run(model, {
              messages: [
                { role: 'system', content: req.systemInstruction },
                { role: 'user', content: buildOpenAiUserContent(strictJsonPrompt, batch) },
              ],
              max_tokens: req.maxTokens ?? 2048,
            });

          let rawResult: unknown;
          try {
            rawResult = await runOnce();
          } catch (firstErr: unknown) {
            const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
            // Some Llama vision models require a one-time license acknowledgment prompt
            if (/agree|license/i.test(firstMsg)) {
              await env.AI!.run(model, { prompt: 'agree' });
              rawResult = await runOnce();
            } else {
              throw firstErr;
            }
          }

          const payload = extractWorkersAiPayload(rawResult);
          const parsed = extractJsonArray(payload, req.arrayKeys);
          if (!parsed) {
            throw new Error('Workers AI không trả về mảng JSON hợp lệ.');
          }
          aggregated.push(...parsed);
        }

        return { items: aggregated, provider: 'cloudflare-workers-ai', model };
      }

      const rawResult = await env.AI.run(model, {
        messages: [
          { role: 'system', content: req.systemInstruction },
          { role: 'user', content: strictJsonPrompt },
        ],
        max_tokens: req.maxTokens ?? 2048,
      });

      const payload = extractWorkersAiPayload(rawResult);
      const parsed = extractJsonArray(payload, req.arrayKeys);
      if (!parsed || parsed.length === 0) {
        throw new Error('Workers AI trả về dữ liệu JSON rỗng hoặc sai định dạng.');
      }

      return { items: parsed, provider: 'cloudflare-workers-ai', model };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`Tầng 1 (Workers AI / ${model}): ${msg.slice(0, 160)}`);
    }
  }

  return null;
}

/**
 * Tier 2: Groq API (OpenAI-compatible) — 0 VND, ultra-fast, supports multi-key & multi-model rotation.
 */
async function tryGroqApi(
  env: Env,
  req: ThreeTierRequest,
  errors: string[]
): Promise<ThreeTierResult | null> {
  const keys = collectApiKeys(env.GROQ_API_KEY, env.GROQ_API_KEYS);
  if (keys.length === 0) return null;

  const isVision = Boolean(req.images && req.images.length > 0);
  const models = isVision
    ? resolveModels(env.GROQ_VISION_MODELS, DEFAULT_GROQ_VISION_MODELS)
    : resolveModels(env.GROQ_MODELS, DEFAULT_GROQ_TEXT_MODELS);

  const primaryKey = req.arrayKeys[0] || 'items';
  const strictJsonPrompt =
    `${req.userPrompt}\n\n` +
    `QUAN TRỌNG: Trả về duy nhất JSON object có dạng {"${primaryKey}": [...]} chứa mảng kết quả hợp lệ, không thêm chữ giải thích ngoài JSON.`;

  for (let kIdx = 0; kIdx < keys.length; kIdx++) {
    const apiKey = keys[kIdx];
    let rotateKeyImmediately = false;

    for (const model of models) {
      if (rotateKeyImmediately) break;

      try {
        const imageBatches =
          isVision && req.images && req.images.length > 0 ? chunkArray(req.images, 4) : [[]];
        const aggregated: unknown[] = [];

        for (const batch of imageBatches) {
          const userContent =
            batch.length > 0
              ? buildOpenAiUserContent(strictJsonPrompt, batch)
              : strictJsonPrompt;

          const bodyPayload: Record<string, unknown> = {
            model,
            messages: [
              { role: 'system', content: req.systemInstruction },
              { role: 'user', content: userContent },
            ],
            temperature: 0.2,
            max_completion_tokens: req.maxTokens ?? 2048,
          };

          // Use JSON object mode for text requests (widely supported on Groq text models)
          if (batch.length === 0) {
            bodyPayload.response_format = { type: 'json_object' };
          }

          const res = await fetch(GROQ_ENDPOINT, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(bodyPayload),
            signal: AbortSignal.timeout(20_000),
          });

          if (!res.ok) {
            const errText = await res.text().catch(() => '');
            const safeMsg = sanitizeErrorText(errText, keys);
            errors.push(`Tầng 2 (Groq key#${kIdx + 1} / ${model}): HTTP ${res.status} ${safeMsg}`);
            // Auth failure or rate-limit on this key -> switch to next key immediately
            if (res.status === 401 || res.status === 403 || res.status === 429) {
              rotateKeyImmediately = true;
            }
            throw new Error(`HTTP ${res.status}`);
          }

          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: unknown } }>;
          };
          const content = json?.choices?.[0]?.message?.content;
          const parsed = extractJsonArray(content, req.arrayKeys);
          if (!parsed) {
            throw new Error('Groq không trả về mảng JSON hợp lệ.');
          }
          aggregated.push(...parsed);
        }

        if (!isVision && aggregated.length === 0) {
          throw new Error('Groq trả về mảng kết quả rỗng.');
        }

        return { items: aggregated, provider: 'groq', model };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.startsWith('HTTP ')) {
          errors.push(
            `Tầng 2 (Groq key#${kIdx + 1} / ${model}): ${sanitizeErrorText(msg, keys)}`
          );
        }
      }
    }
  }

  return null;
}

/**
 * Tier 3: Google Gemini API (@google/genai Interactions API) — backward compatible, multi-key & multi-model.
 */
async function tryGeminiApi(
  env: Env,
  req: ThreeTierRequest,
  errors: string[]
): Promise<ThreeTierResult | null> {
  const keys = collectApiKeys(env.GEMINI_API_KEY, env.GEMINI_API_KEYS);
  if (keys.length === 0) return null;

  const models = resolveModels(env.GEMINI_MODELS, DEFAULT_GEMINI_MODELS);

  for (let kIdx = 0; kIdx < keys.length; kIdx++) {
    const apiKey = keys[kIdx];
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    for (const model of models) {
      try {
        const input:
          | string
          | Array<
              | { type: 'image'; mime_type: string; data: string }
              | { type: 'text'; text: string }
            > =
          req.images && req.images.length > 0
            ? [
                ...req.images.map((img) => ({
                  type: 'image' as const,
                  mime_type: img.mimeType,
                  data: img.data,
                })),
                { type: 'text' as const, text: req.userPrompt },
              ]
            : req.userPrompt;

        const interaction = await ai.interactions.create({
          model,
          input,
          system_instruction: req.systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: req.geminiArraySchema,
          },
        });

        const parsed = extractJsonArray(interaction.output_text, req.arrayKeys);
        if (!parsed) {
          throw new Error('Gemini không trả về mảng JSON hợp lệ.');
        }

        return { items: parsed, provider: 'gemini', model };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(
          `Tầng 3 (Gemini key#${kIdx + 1} / ${model}): ${sanitizeErrorText(msg, keys)}`
        );
      }
    }
  }

  return null;
}

/**
 * Executes the 3-Tier AI Fallback Pipeline in strict priority order:
 * 1. Cloudflare Workers AI (env.AI.run)
 * 2. Groq API (GROQ_API_KEY / GROQ_API_KEYS)
 * 3. Google Gemini API (GEMINI_API_KEY / GEMINI_API_KEYS)
 */
export async function runThreeTierJsonArray(
  env: Env,
  req: ThreeTierRequest
): Promise<ThreeTierResult> {
  const errors: string[] = [];

  // Tier 1: Cloudflare Workers AI
  const tier1 = await tryCloudflareWorkersAi(env, req, errors);
  if (tier1) return tier1;

  // Tier 2: Groq API
  const tier2 = await tryGroqApi(env, req, errors);
  if (tier2) return tier2;

  // Tier 3: Google Gemini API
  const tier3 = await tryGeminiApi(env, req, errors);
  if (tier3) return tier3;

  const summary =
    errors.length > 0
      ? errors.slice(0, 3).join(' | ')
      : 'Chưa có tầng AI nào khả dụng (Workers AI binding, GROQ_API_KEY, hoặc GEMINI_API_KEY).';

  throw new Error(summary);
}
