import {
  applyCors,
  diagnoseFcmConnection,
  getFcmConfig,
  getFcmConfigDiagnostics,
  sendHighPriorityFcmToStore,
  verifySellerIdToken,
  type ApiRequest,
  type ApiResponse,
} from './_pushUtils.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method === 'GET') {
    const connection = await diagnoseFcmConnection();
    res.status(200).json({
      ok: true,
      configured: Boolean(getFcmConfig()),
      checks: getFcmConfigDiagnostics(),
      connection,
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const seller = await verifySellerIdToken(req);
  if (!seller) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }

  if (!getFcmConfig()) {
    res.status(200).json({ ok: false, configured: false, sent: 0 });
    return;
  }

  try {
    const result = await sendHighPriorityFcmToStore(seller.uid, {
      title: 'Tes Push Server MputPos',
      body: 'Notifikasi push FCM aktif! Pesanan tetap masuk walau aplikasi ditutup dari recent apps.',
      orderId: `test_${Date.now()}`,
    });
    res.status(200).json({ ok: true, configured: true, sent: result.sent });
  } catch {
    res.status(502).json({ ok: false, configured: true, error: 'Push test failed' });
  }
}
