import {
  applyCors,
  getFcmConfig,
  isValidSafeId,
  parseJsonBody,
  readHeader,
  sanitizeText,
  sendHighPriorityFcmToStore,
  type ApiRequest,
  type ApiResponse,
} from './_pushUtils.js';

// Best-effort in-memory anti-spam & deduplication per serverless instance
const rateLimitByStore = new Map<string, number[]>();
const rateLimitByIp = new Map<string, number[]>();
const seenOrderIds = new Map<string, number>();

const WINDOW_MS = 60_000;
const MAX_PER_STORE_PER_MIN = 15;
const MAX_PER_IP_PER_MIN = 10;
const DEDUP_TTL_MS = 10 * 60_000;

function checkSlidingLimit(map: Map<string, number[]>, key: string, max: number): boolean {
  const now = Date.now();
  const prev = (map.get(key) || []).filter((ts) => now - ts < WINDOW_MS);
  if (prev.length >= max) {
    map.set(key, prev);
    return false;
  }
  prev.push(now);
  map.set(key, prev);
  if (map.size > 500) {
    for (const [k, vals] of map.entries()) {
      const fresh = vals.filter((ts) => now - ts < WINDOW_MS);
      if (fresh.length === 0) map.delete(k);
      else map.set(k, fresh);
    }
  }
  return true;
}

function isDuplicateOrder(dedupKey: string): boolean {
  const now = Date.now();
  const prevTs = seenOrderIds.get(dedupKey);
  if (prevTs && now - prevTs < DEDUP_TTL_MS) {
    return true;
  }
  seenOrderIds.set(dedupKey, now);
  if (seenOrderIds.size > 1000) {
    for (const [k, ts] of seenOrderIds.entries()) {
      if (now - ts >= DEDUP_TTL_MS) seenOrderIds.delete(k);
    }
  }
  return false;
}

function formatRupiah(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  return 'Rp ' + safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  if (!getFcmConfig()) {
    res.status(200).json({ ok: true, configured: false, sent: 0 });
    return;
  }

  const body = parseJsonBody(req);
  if (!body) {
    res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    return;
  }

  const storeId = body.storeId;
  const orderId = body.orderId;
  if (!isValidSafeId(storeId) || !isValidSafeId(orderId)) {
    res.status(400).json({ ok: false, error: 'Invalid order identifier' });
    return;
  }

  const forwardedFor = readHeader(req, 'x-forwarded-for');
  const clientIp = (forwardedFor.split(',')[0] || 'unknown').trim().slice(0, 64);

  if (
    !checkSlidingLimit(rateLimitByIp, clientIp, MAX_PER_IP_PER_MIN) ||
    !checkSlidingLimit(rateLimitByStore, storeId, MAX_PER_STORE_PER_MIN)
  ) {
    res.status(429).json({ ok: false, error: 'Too many requests' });
    return;
  }

  if (isDuplicateOrder(`${storeId}:${orderId}`)) {
    res.status(200).json({ ok: true, configured: true, duplicate: true, sent: 0 });
    return;
  }

  const customerName = sanitizeText(body.customerName, 80) || 'Pelanggan Online';
  const areaName = sanitizeText(body.areaName, 50) || 'Online';
  const itemSummary = sanitizeText(body.itemSummary, 120) || 'Pesanan baru';
  const sheetId = isValidSafeId(body.sheetId) ? body.sheetId : '';
  const rawTotal = Number(body.totalAmount);
  const totalAmount =
    Number.isFinite(rawTotal) && rawTotal >= 0 && rawTotal <= 100_000_000 ? rawTotal : 0;

  try {
    const result = await sendHighPriorityFcmToStore(storeId, {
      title: `Pesanan Baru: ${customerName}`,
      body: `${itemSummary} • ${formatRupiah(totalAmount)} (${areaName})`,
      orderId,
      sheetId,
    });
    res.status(200).json({ ok: true, configured: true, sent: result.sent });
  } catch {
    res.status(502).json({ ok: false, configured: true, error: 'Push dispatch failed' });
  }
}
