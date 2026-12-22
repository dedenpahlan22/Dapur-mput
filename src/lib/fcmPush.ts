import type { User } from 'firebase/auth';

const DEFAULT_API_BASE = 'https://dapur-mput-orderlink.vercel.app';
const FCM_TOKEN_STORAGE_KEY = 'mputpos_fcm_device_token';
const FCM_REGISTERED_UID_KEY = 'mputpos_fcm_registered_uid';
const FCM_SEEN_ORDERS_KEY = 'mputpos_fcm_seen_order_ids';

export type FcmPushStatus =
  | 'registered'
  | 'pending_server'
  | 'not_apk'
  | 'disabled'
  | 'permission_denied'
  | 'missing_google_services'
  | 'error';

interface CapacitorPushNotificationsPlugin {
  checkPermissions?: () => Promise<{ receive?: string }>;
  requestPermissions?: () => Promise<{ receive?: string }>;
  register?: () => Promise<void>;
  removeAllListeners?: () => Promise<void>;
  addListener?: (
    eventName: string,
    listenerFunc: (data: unknown) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

export function getCapacitorPushNotifications(): CapacitorPushNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { PushNotifications?: CapacitorPushNotificationsPlugin };
      };
    }
  ).Capacitor;
  if (!cap?.Plugins?.PushNotifications) return null;
  if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) {
    return null;
  }
  return cap.Plugins.PushNotifications;
}

export function hasRegisteredFcmToken(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      window.localStorage.getItem(FCM_TOKEN_STORAGE_KEY) &&
        getCapacitorPushNotifications()
    );
  } catch {
    return false;
  }
}

function readSeenFcmOrderIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FCM_SEEN_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markFcmSeenOrder(orderId?: string): void {
  if (!orderId || typeof window === 'undefined') return;
  try {
    const list = readSeenFcmOrderIds();
    if (list.includes(orderId)) return;
    const next = [orderId, ...list].slice(0, 80);
    window.localStorage.setItem(FCM_SEEN_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function hasFcmSeenOrder(orderId?: string): boolean {
  if (!orderId || typeof window === 'undefined') return false;
  return readSeenFcmOrderIds().includes(orderId);
}

export function resolvePushApiBase(publicWebUrl?: string): string {
  const cleaned = (publicWebUrl || '').trim().replace(/\/+$/, '');
  if (
    cleaned &&
    /^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(cleaned) &&
    !cleaned.includes('github.io')
  ) {
    return cleaned;
  }
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    if (
      origin.startsWith('https://') &&
      !origin.includes('localhost') &&
      !origin.includes('127.0.0.1') &&
      !origin.includes('github.io') &&
      !origin.includes('ais-dev-') &&
      !origin.includes('ais-pre-')
    ) {
      return origin;
    }
  }
  return DEFAULT_API_BASE;
}

function readStoredToken(): string {
  try {
    return window.localStorage.getItem(FCM_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredToken(token: string, uid: string): void {
  try {
    if (token) {
      window.localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
      window.localStorage.setItem(FCM_REGISTERED_UID_KEY, uid);
    } else {
      window.localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(FCM_REGISTERED_UID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

async function syncTokenToServer(
  user: User,
  token: string,
  apiBase: string
): Promise<FcmPushStatus> {
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch(`${apiBase}/api/register-push-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ token, platform: 'android' }),
    });
    if (!resp.ok) return 'error';
    const data = (await resp.json()) as {
      ok?: boolean;
      configured?: boolean;
      registered?: boolean;
    };
    if (data.configured === false) {
      return 'pending_server';
    }
    if (data.ok && data.registered) {
      writeStoredToken(token, user.uid);
      return 'registered';
    }
    return 'error';
  } catch {
    return 'error';
  }
}

let listenersAttached = false;
let activeUserRef: User | null = null;
let activeApiBaseRef = DEFAULT_API_BASE;
let onStatusChangeRef: ((status: FcmPushStatus) => void) | null = null;
let onNotificationTapRef: ((data: { orderId?: string; sheetId?: string }) => void) | null = null;

export function setFcmNotificationTapHandler(
  handler: (data: { orderId?: string; sheetId?: string }) => void
): void {
  onNotificationTapRef = handler;
}

export async function registerFcmPush(
  user: User,
  publicWebUrl?: string,
  onStatusChange?: (status: FcmPushStatus) => void
): Promise<FcmPushStatus> {
  const push = getCapacitorPushNotifications();
  if (!push || !push.register || !push.addListener) {
    onStatusChange?.('not_apk');
    return 'not_apk';
  }

  activeUserRef = user;
  activeApiBaseRef = resolvePushApiBase(publicWebUrl);
  if (onStatusChange) onStatusChangeRef = onStatusChange;

  try {
    let permStatus = await push.checkPermissions?.();
    if (permStatus?.receive !== 'granted') {
      permStatus = await push.requestPermissions?.();
    }
    if (permStatus?.receive !== 'granted') {
      onStatusChangeRef?.('permission_denied');
      return 'permission_denied';
    }

    if (!listenersAttached) {
      listenersAttached = true;

      await push.addListener('registration', async (raw) => {
        const token = (raw as { value?: string })?.value || '';
        if (!token || !activeUserRef) return;
        const status = await syncTokenToServer(activeUserRef, token, activeApiBaseRef);
        onStatusChangeRef?.(status);
      });

      await push.addListener('registrationError', () => {
        onStatusChangeRef?.('missing_google_services');
      });

      await push.addListener('pushNotificationReceived', (raw) => {
        const data = (raw as { data?: { orderId?: string } })?.data || {};
        markFcmSeenOrder(data.orderId);
      });

      await push.addListener('pushNotificationActionPerformed', (raw) => {
        const notification = (raw as {
          notification?: { data?: { orderId?: string; sheetId?: string } };
        })?.notification;
        const data = notification?.data || {};
        markFcmSeenOrder(data.orderId);
        onNotificationTapRef?.(data);
      });
    }

    // Re-sync cached token immediately if available while Capacitor refreshes
    const cachedToken = readStoredToken();
    if (cachedToken) {
      void syncTokenToServer(user, cachedToken, activeApiBaseRef).then((st) => {
        if (st === 'registered' || st === 'pending_server') {
          onStatusChangeRef?.(st);
        }
      });
    }

    await push.register();
    return cachedToken ? 'registered' : 'pending_server';
  } catch {
    onStatusChangeRef?.('missing_google_services');
    return 'missing_google_services';
  }
}

export async function unregisterFcmPush(
  user: User | null,
  publicWebUrl?: string
): Promise<void> {
  const token = readStoredToken();
  if (!token || !user) {
    writeStoredToken('', '');
    return;
  }
  const apiBase = resolvePushApiBase(publicWebUrl);
  try {
    const idToken = await user.getIdToken();
    await fetch(`${apiBase}/api/register-push-token`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ token }),
    });
  } catch {
    // Best-effort cleanup
  } finally {
    writeStoredToken('', '');
  }
}

export async function sendServerTestPush(
  user: User,
  publicWebUrl?: string
): Promise<{ ok: boolean; configured: boolean; sent: number }> {
  const apiBase = resolvePushApiBase(publicWebUrl);
  try {
    const idToken = await user.getIdToken();
    const resp = await fetch(`${apiBase}/api/test-push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!resp.ok) {
      return { ok: false, configured: true, sent: 0 };
    }
    const data = (await resp.json()) as {
      ok?: boolean;
      configured?: boolean;
      sent?: number;
    };
    return {
      ok: Boolean(data.ok),
      configured: data.configured !== false,
      sent: Number(data.sent || 0),
    };
  } catch {
    return { ok: false, configured: false, sent: 0 };
  }
}

export function triggerOrderPushNotification(params: {
  storeId: string;
  orderId: string;
  sheetId: string;
  customerName: string;
  areaName: string;
  itemSummary: string;
  totalAmount: number;
  publicWebUrl?: string;
}): void {
  const apiBase = resolvePushApiBase(params.publicWebUrl);
  try {
    void fetch(`${apiBase}/api/notify-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: params.storeId,
        orderId: params.orderId,
        sheetId: params.sheetId,
        customerName: params.customerName,
        areaName: params.areaName,
        itemSummary: params.itemSummary,
        totalAmount: params.totalAmount,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never block or fail customer order submission
  }
}
