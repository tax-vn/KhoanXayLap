import firebaseConfig from '../firebase-applet-config.json';

export const SUPER_ADMIN_EMAIL = 'thongbao.khaithue@gmail.com';

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface JwkKey {
  kid?: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

interface JwksCache {
  keys: JwkKey[];
  expiresAt: number;
}

let cachedJwks: JwksCache | null = null;

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(segment);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function getFirebaseJwks(forceRefresh = false): Promise<JwkKey[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }

  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Không thể tải khóa xác thực Firebase (${res.status}).`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const body = (await res.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  cachedJwks = {
    keys,
    expiresAt: now + maxAgeSec * 1000,
  };
  return keys;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
  }>(payloadB64);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || !header.kid) return null;

  const projectId = firebaseConfig.projectId;
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) return null;
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;

  let keys = await getFirebaseJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await getFirebaseJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: jwk.kty,
      n: jwk.n,
      e: jwk.e,
      alg: 'RS256',
      ext: true,
    },
    {
      name: 'RSASSA-PKCS1-v1_5',
      hash: 'SHA-256',
    },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = base64UrlToUint8Array(signatureB64);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signingInput
  );

  if (!valid) return null;

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
  };
}

export type AiAuthResult =
  | {
      allowed: true;
      user: VerifiedFirebaseUser;
      isAdmin: boolean;
    }
  | {
      allowed: false;
      status: 401 | 403 | 500;
      error: string;
    };

/**
 * Verifies the caller's Firebase ID token and checks AI authorization:
 * - Super Admin (thongbao.khaithue@gmail.com, verified email) is always authorized.
 * - Sub-accounts MUST have an approved document at /aiAccessRequests/{uid} in Firestore.
 * Runs identically in Node.js (Express) and Cloudflare Workers via standard Web Crypto & fetch.
 */
export async function authorizeAiRequest(authHeader: string | null | undefined): Promise<AiAuthResult> {
  const rawHeader = typeof authHeader === 'string' ? authHeader.trim() : '';
  if (!rawHeader.toLowerCase().startsWith('bearer ')) {
    return {
      allowed: false,
      status: 401,
      error:
        'Vui lòng đăng nhập tài khoản Google (Cloud) và gửi yêu cầu cấp quyền để sử dụng tính năng AI.',
    };
  }

  const idToken = rawHeader.slice(7).trim();
  if (!idToken) {
    return {
      allowed: false,
      status: 401,
      error: 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại tài khoản Google.',
    };
  }

  let verifiedUser: VerifiedFirebaseUser | null = null;
  try {
    verifiedUser = await verifyFirebaseIdToken(idToken);
  } catch {
    return {
      allowed: false,
      status: 500,
      error: 'Không thể xác thực phiên đăng nhập Google lúc này. Vui lòng thử lại sau giây lát.',
    };
  }

  if (!verifiedUser) {
    return {
      allowed: false,
      status: 401,
      error: 'Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
    };
  }

  if (!verifiedUser.emailVerified) {
    return {
      allowed: false,
      status: 403,
      error: 'Tài khoản Google chưa xác minh email nên không thể sử dụng tính năng AI.',
    };
  }

  if (verifiedUser.email === SUPER_ADMIN_EMAIL) {
    return {
      allowed: true,
      user: verifiedUser,
      isAdmin: true,
    };
  }

  // Sub-account: verify approval state from Firestore using the caller's own verified ID token
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/aiAccessRequests/${encodeURIComponent(verifiedUser.uid)}`;

  try {
    const firestoreRes = await fetch(docUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (firestoreRes.status === 404) {
      return {
        allowed: false,
        status: 403,
        error: `Tài khoản con (${verifiedUser.email}) chưa được cấp quyền sử dụng AI. Hãy vào mục "Quyền dùng AI" để gửi yêu cầu tới quản trị viên (${SUPER_ADMIN_EMAIL}).`,
      };
    }

    if (!firestoreRes.ok) {
      return {
        allowed: false,
        status: 403,
        error: `Không thể xác minh quyền sử dụng AI của tài khoản (${verifiedUser.email}). Vui lòng kiểm tra mục "Quyền dùng AI".`,
      };
    }

    const docJson = (await firestoreRes.json()) as {
      fields?: {
        status?: { stringValue?: string };
      };
    };
    const status = docJson?.fields?.status?.stringValue;

    if (status === 'approved') {
      return {
        allowed: true,
        user: verifiedUser,
        isAdmin: false,
      };
    }

    if (status === 'pending') {
      return {
        allowed: false,
        status: 403,
        error: `Yêu cầu sử dụng AI của bạn đang chờ quản trị viên (${SUPER_ADMIN_EMAIL}) phê duyệt.`,
      };
    }

    return {
      allowed: false,
      status: 403,
      error: `Tài khoản của bạn chưa được duyệt hoặc đã bị thu hồi quyền dùng AI. Vào mục "Quyền dùng AI" để gửi lại yêu cầu cho quản trị viên.`,
    };
  } catch {
    return {
      allowed: false,
      status: 500,
      error: 'Không thể kết nối máy chủ kiểm tra phân quyền AI. Vui lòng thử lại sau.',
    };
  }
}
