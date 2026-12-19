import {
  applyCors,
  deletePushDeviceToken,
  getFcmConfig,
  parseJsonBody,
  savePushDeviceToken,
  verifySellerIdToken,
  type ApiRequest,
  type ApiResponse,
} from './_pushUtils.js';

function isValidFcmToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 20 &&
    value.length <= 4096 &&
    !/\s/.test(value)
  );
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const seller = await verifySellerIdToken(req);
  if (!seller) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }

  if (!getFcmConfig()) {
    res.status(200).json({ ok: false, configured: false });
    return;
  }

  const body = parseJsonBody(req);
  const fcmToken = body?.token;
  if (!isValidFcmToken(fcmToken)) {
    res.status(400).json({ ok: false, error: 'Invalid device token' });
    return;
  }

  try {
    if (req.method === 'DELETE') {
      await deletePushDeviceToken(seller.uid, fcmToken);
      res.status(200).json({ ok: true, configured: true, registered: false });
      return;
    }

    const platform = body?.platform === 'web' ? 'web' : 'android';
    await savePushDeviceToken(seller.uid, fcmToken, platform);
    res.status(200).json({ ok: true, configured: true, registered: true });
  } catch {
    res.status(502).json({ ok: false, configured: true, error: 'Push registry unavailable' });
  }
}
