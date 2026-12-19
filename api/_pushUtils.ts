import crypto from 'crypto';

// Current AI Studio Firebase project used ONLY to verify seller ID tokens (needs no IAM)
const AUTH_PROJECT_ID = 'just-yew-x5gvv';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const ALLOWED_ORIGINS = new Set<string>([
  'https://dapur-mput-orderlink.vercel.app',
  'https://dedenpahlan22.github.io',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'http://localhost:3000',
  'http://localhost:5173',
]);

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
  end: () => void;
}

export function applyCors(req: ApiRequest, res: ApiResponse): boolean {
  const originHeader = req.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;

  if (origin) {
    let isAllowed = ALLOWED_ORIGINS.has(origin);
    if (!isAllowed && host) {
      try {
        const parsed = new URL(origin);
        if (parsed.host === host && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
          isAllowed = true;
        }
      } catch {
        isAllowed = false;
      }
    }
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function readHeader(req: ApiRequest, name: string): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] || '' : v || '';
    }
  }
  return '';
}

export function parseJsonBody(req: ApiRequest): Record<string, unknown> | null {
  if (!req.body) return null;
  if (typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function isValidSafeId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 32);
}

function stripWrappingQuotes(value: string): string {
  return value
    .trim()
    .replace(/,$/, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function normalizePrivateKey(raw: string): string {
  return stripWrappingQuotes(raw)
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/BEGIN_PRIVATE_KEY/g, 'BEGIN PRIVATE KEY')
    .replace(/END_PRIVATE_KEY/g, 'END PRIVATE KEY')
    .trim();
}

export function getFcmConfigDiagnostics(): {
  hasProjectId: boolean;
  validProjectId: boolean;
  hasClientEmail: boolean;
  hasPrivateKey: boolean;
  privateKeyHasHeader: boolean;
} {
  const projectId = stripWrappingQuotes(process.env.FCM_PROJECT_ID || '').toLowerCase();
  const clientEmail = stripWrappingQuotes(process.env.FCM_CLIENT_EMAIL || '');
  const privateKey = normalizePrivateKey(process.env.FCM_PRIVATE_KEY || '');
  return {
    hasProjectId: Boolean(projectId),
    validProjectId: /^[a-z0-9-]+$/.test(projectId),
    hasClientEmail: Boolean(clientEmail),
    hasPrivateKey: Boolean(privateKey),
    privateKeyHasHeader:
      privateKey.includes('BEGIN PRIVATE KEY') &&
      privateKey.includes('END PRIVATE KEY'),
  };
}

export function getFcmConfig(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} | null {
  const projectId = stripWrappingQuotes(process.env.FCM_PROJECT_ID || '').toLowerCase();
  const clientEmail = stripWrappingQuotes(process.env.FCM_CLIENT_EMAIL || '');
  const privateKey = normalizePrivateKey(process.env.FCM_PRIVATE_KEY || '');

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }
  if (!/^[a-z0-9-]+$/.test(projectId)) {
    return null;
  }
  return { projectId, clientEmail, privateKey };
}

export async function diagnoseFcmConnection(): Promise<{
  ok: boolean;
  stage: string;
  httpStatus?: number;
}> {
  const cfg = getFcmConfig();
  if (!cfg) {
    return { ok: false, stage: 'config_missing_or_invalid' };
  }
  try {
    const testSigner = crypto.createSign('RSA-SHA256');
    testSigner.update('mputpos-health');
    testSigner.end();
    testSigner.sign(cfg.privateKey);
  } catch {
    return { ok: false, stage: 'private_key_parse_or_sign_failed' };
  }

  let accessToken = '';
  try {
    accessToken = await getPushProjectAccessToken();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const m = msg.match(/\((\d{3})\)/);
    return {
      ok: false,
      stage: 'oauth_exchange_failed',
      httpStatus: m ? Number(m[1]) : undefined,
    };
  }

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents:runQuery`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'pushDevices' }],
          limit: 1,
        },
      }),
    });
    if (!resp.ok) {
      return { ok: false, stage: 'firestore_query_failed', httpStatus: resp.status };
    }
    return { ok: true, stage: 'ok', httpStatus: resp.status };
  } catch {
    return { ok: false, stage: 'firestore_network_failed' };
  }
}

// --- Verify Firebase ID Token (RS256 against Google public certs, no IAM required) ---

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Failed to load Google public certs');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  certCache = { certs, expiresAt: now + ttlMs };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export async function verifySellerIdToken(
  req: ApiRequest
): Promise<{ uid: string; email: string } | null> {
  const authHeader = readHeader(req, 'authorization');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const token = match[1].trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigValid = verifier.verify(cert, base64UrlDecode(parts[2]));
    if (!sigValid) return null;

    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
      iss?: string;
      aud?: string;
      exp?: number;
      iat?: number;
      sub?: string;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== `https://securetoken.google.com/${AUTH_PROJECT_ID}`) return null;
    if (payload.aud !== AUTH_PROJECT_ID) return null;
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;
    if (!payload.sub || !isValidSafeId(payload.sub)) return null;
    if (payload.email_verified !== true) return null;

    return { uid: payload.sub, email: payload.email || '' };
  } catch {
    return null;
  }
}

// --- Google OAuth2 Service Account Access Token for user's OWN FCM project ---

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getPushProjectAccessToken(): Promise<string> {
  const cfg = getFcmConfig();
  if (!cfg) {
    throw new Error('FCM_NOT_CONFIGURED');
  }
  const now = Date.now();
  if (cachedAccessToken && now < cachedAccessToken.expiresAt - 60_000) {
    return cachedAccessToken.token;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope:
        'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp,
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(cfg.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!resp.ok) {
    throw new Error(`OAuth token exchange failed (${resp.status})`);
  }
  const data = (await resp.json()) as { access_token: string; expires_in?: number };
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in || 3600) * 1000,
  };
  return data.access_token;
}

// --- Device token storage in the user's OWN FCM Firebase project Firestore ---

interface StoredDevice {
  docName: string;
  token: string;
}

export async function savePushDeviceToken(
  storeId: string,
  fcmToken: string,
  platform: string
): Promise<void> {
  const cfg = getFcmConfig();
  if (!cfg) throw new Error('FCM_NOT_CONFIGURED');
  const accessToken = await getPushProjectAccessToken();
  const docId = `${storeId}_${hashDeviceToken(fcmToken)}`;
  const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/pushDevices/${encodeURIComponent(docId)}`;

  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        storeId: { stringValue: storeId },
        token: { stringValue: fcmToken },
        platform: { stringValue: sanitizeText(platform || 'android', 20) },
        updatedAt: { timestampValue: new Date().toISOString() },
      },
    }),
  });

  if (!resp.ok) {
    throw new Error(`Failed to store push device (${resp.status})`);
  }
}

export async function deletePushDeviceToken(
  storeId: string,
  fcmToken: string
): Promise<void> {
  const cfg = getFcmConfig();
  if (!cfg) throw new Error('FCM_NOT_CONFIGURED');
  const accessToken = await getPushProjectAccessToken();
  const docId = `${storeId}_${hashDeviceToken(fcmToken)}`;
  const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/pushDevices/${encodeURIComponent(docId)}`;

  await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

async function deletePushDeviceByName(docName: string): Promise<void> {
  const accessToken = await getPushProjectAccessToken();
  await fetch(`https://firestore.googleapis.com/v1/${docName}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function listPushDeviceTokens(storeId: string): Promise<StoredDevice[]> {
  const cfg = getFcmConfig();
  if (!cfg) throw new Error('FCM_NOT_CONFIGURED');
  const accessToken = await getPushProjectAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents:runQuery`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'pushDevices' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'storeId' },
            op: 'EQUAL',
            value: { stringValue: storeId },
          },
        },
        limit: 20,
      },
    }),
  });

  if (!resp.ok) {
    throw new Error(`Failed to query push devices (${resp.status})`);
  }

  const rows = (await resp.json()) as Array<{
    document?: {
      name?: string;
      fields?: { token?: { stringValue?: string } };
    };
  }>;

  const devices: StoredDevice[] = [];
  for (const row of rows) {
    const token = row.document?.fields?.token?.stringValue;
    const docName = row.document?.name;
    if (token && docName) {
      devices.push({ docName, token });
    }
  }
  return devices;
}

export async function sendHighPriorityFcmToStore(
  storeId: string,
  payload: {
    title: string;
    body: string;
    orderId?: string;
    sheetId?: string;
  }
): Promise<{ sent: number; failed: number }> {
  const cfg = getFcmConfig();
  if (!cfg) throw new Error('FCM_NOT_CONFIGURED');

  const devices = await listPushDeviceTokens(storeId);
  if (devices.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const accessToken = await getPushProjectAccessToken();
  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${cfg.projectId}/messages:send`;

  let sent = 0;
  let failed = 0;

  await Promise.all(
    devices.map(async (dev) => {
      try {
        const resp = await fetch(fcmUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: dev.token,
              notification: {
                title: payload.title,
                body: payload.body,
              },
              data: {
                tab: 'orders',
                orderId: payload.orderId || '',
                sheetId: payload.sheetId || '',
              },
              android: {
                priority: 'HIGH',
                ttl: '3600s',
                notification: {
                  channel_id: 'mputpos_orders_v2',
                  sound: 'default',
                  notification_priority: 'PRIORITY_MAX',
                  default_vibrate_timings: true,
                  visibility: 'PUBLIC',
                  tag: payload.orderId ? `mputpos-order-${payload.orderId}` : 'mputpos-order',
                },
              },
            },
          }),
        });

        if (resp.ok) {
          sent += 1;
          return;
        }

        failed += 1;
        const errText = await resp.text();
        if (
          resp.status === 404 ||
          errText.includes('UNREGISTERED') ||
          errText.includes('INVALID_ARGUMENT')
        ) {
          await deletePushDeviceByName(dev.docName).catch(() => {});
        }
      } catch {
        failed += 1;
      }
    })
  );

  return { sent, failed };
}
