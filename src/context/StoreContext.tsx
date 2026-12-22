import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_AREAS,
  DEFAULT_INGREDIENT_TEMPLATES,
  DEFAULT_LOGO_URL,
  DEFAULT_MENU_CATEGORIES,
  DEFAULT_MENU_ITEMS,
  DEFAULT_SHEETS,
} from '../data/defaults';
import {
  auth,
  db,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
  registerWithEmail,
  reloadAuthUser,
  resendVerificationEmail,
  resetPasswordByEmail,
  resolvePendingRedirectAuth,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from '../lib/firebase';
import {
  getCapacitorPushNotifications,
  hasFcmSeenOrder,
  hasRegisteredFcmToken,
  registerFcmPush,
  sendServerTestPush,
  setFcmNotificationTapHandler,
  unregisterFcmPush,
  type FcmPushStatus,
} from '../lib/fcmPush';
import {
  BLUEPRINT_LIMITS,
  type Area,
  type BellOrderNotification,
  type Expense,
  type IncomingOrderNotification,
  type MenuAddon,
  type MenuItem,
  type MenuVariant,
  type OperationalExpense,
  type OperationalExpenseCategory,
  type Order,
  type OrderItem,
  type PaymentMethod,
  type PublicOrderSubmission,
  type Sheet,
  type UserStore,
} from '../types/mputpos';
import {
  createSafeId,
  formatRp,
  sanitizeNonNegNumber,
  sanitizeStr,
} from '../utils/format';
import {
  computeOrderMenuStockUsage,
  computeOrderTahuUsage,
  getStoreMenuCategories,
  isMenuStockTracked,
  resolveMenuCategory,
  type TahuUsage,
} from '../utils/tahuStock';

interface CapacitorLocalNotificationsPlugin {
  checkPermissions?: () => Promise<{ display?: string }>;
  requestPermissions?: () => Promise<{ display?: string }>;
  createChannel?: (channel: {
    id: string;
    name: string;
    description?: string;
    importance?: number;
    visibility?: number;
    vibration?: boolean;
  }) => Promise<void>;
  schedule?: (options: {
    notifications: {
      id: number;
      title: string;
      body: string;
      channelId?: string;
      schedule?: { at: Date };
      extra?: Record<string, unknown>;
    }[];
  }) => Promise<void>;
}

function getCapacitorLocalNotifications(): CapacitorLocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { LocalNotifications?: CapacitorLocalNotificationsPlugin };
      };
    }
  ).Capacitor;
  if (!cap?.Plugins?.LocalNotifications) return null;
  if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) {
    return null;
  }
  return cap.Plugins.LocalNotifications;
}

function playOrderChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.3);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore audio playback block before user interaction
  }
}

const POPUP_NOTIF_PREF_KEY = 'mputpos_popup_notif_pref';
const ORDERS_NOTIF_CHANNEL_ID = 'mputpos_orders_v2';

type PopupNotifPermission =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported'
  | 'blocked_iframe';

function readPopupNotifPref(): 'enabled' | 'disabled' | 'unset' {
  if (typeof window === 'undefined') return 'unset';
  try {
    const val = window.localStorage.getItem(POPUP_NOTIF_PREF_KEY);
    if (val === 'enabled' || val === 'disabled') return val;
  } catch {
    // Ignore storage errors
  }
  return 'unset';
}

function writePopupNotifPref(val: 'enabled' | 'disabled'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(POPUP_NOTIF_PREF_KEY, val);
  } catch {
    // Ignore storage errors
  }
}

let cachedSwRegistration: ServiceWorkerRegistration | null = null;
let nativeChannelInitialized = false;

async function ensureNativeNotificationChannel(): Promise<void> {
  if (nativeChannelInitialized) return;
  const nativeNotif = getCapacitorLocalNotifications();
  if (!nativeNotif?.createChannel) return;
  try {
    await nativeNotif.createChannel({
      id: ORDERS_NOTIF_CHANNEL_ID,
      name: 'Pesanan Masuk',
      description: 'Notifikasi pesanan baru dari link pelanggan MputPos',
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    nativeChannelInitialized = true;
  } catch {
    // Retry on next attempt if channel creation failed
  }
}

async function triggerDevicePopupNotification(
  title: string,
  body: string,
  tag: string,
  extraData?: Record<string, unknown>,
  options?: { bypassEnabledCheck?: boolean }
): Promise<void> {
  if (typeof window === 'undefined') return;

  // Respect explicit user preference (unless testing manually)
  if (!options?.bypassEnabledCheck && readPopupNotifPref() === 'disabled') {
    return;
  }

  // 1. Native Android APK via Capacitor LocalNotifications (instant notify without AlarmManager delay)
  const nativeNotif = getCapacitorLocalNotifications();
  if (nativeNotif?.schedule) {
    try {
      if (!nativeChannelInitialized) {
        void ensureNativeNotificationChannel();
      }
      // Omitting `schedule` dispatches immediately via NotificationManager.notify()
      await nativeNotif.schedule({
        notifications: [
          {
            id: Math.floor((Date.now() % 2000000000) + Math.random() * 1000),
            title,
            body,
            channelId: ORDERS_NOTIF_CHANNEL_ID,
            extra: extraData,
          },
        ],
      });
      return;
    } catch {
      // Fallback to Web Notification below
    }
  }

  // 2. Web / PWA Service Worker Notification (use cached registration for zero delay)
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }
    const notifOptions: NotificationOptions & {
      renotify?: boolean;
      vibrate?: number[];
    } = {
      body,
      icon: './pwa-192x192.png',
      badge: './pwa-192x192.png',
      tag,
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url: './?tab=orders', ...(extraData || {}) },
    };

    if (cachedSwRegistration && 'showNotification' in cachedSwRegistration) {
      await cachedSwRegistration.showNotification(title, notifOptions);
      return;
    }

    if ('serviceWorker' in navigator) {
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 250)),
        ]);
        if (reg && 'showNotification' in reg) {
          cachedSwRegistration = reg;
          await reg.showNotification(title, notifOptions);
          return;
        }
      } catch {
        // Fallback to standard Notification
      }
    }
    new Notification(title, notifOptions);
  } catch {
    // Ignore unsupported Notification contexts
  }
}

function sanitizeMenuAddons(addons: MenuAddon[]): MenuAddon[] {
  return (addons || []).slice(0, BLUEPRINT_LIMITS.ADDONS_MAX).map((a) => {
    const clean: MenuAddon = {
      id: a.id || createSafeId('add'),
      name: sanitizeStr(a.name || '', BLUEPRINT_LIMITS.MENU_NAME_MAX),
      price: sanitizeNonNegNumber(a.price),
    };
    if (typeof a.tahuAci === 'number') {
      clean.tahuAci = Math.min(1000, sanitizeNonNegNumber(a.tahuAci));
    }
    if (typeof a.tahuWalik === 'number') {
      clean.tahuWalik = Math.min(1000, sanitizeNonNegNumber(a.tahuWalik));
    }
    if (typeof a.tahuSeuhah === 'number') {
      clean.tahuSeuhah = Math.min(1000, sanitizeNonNegNumber(a.tahuSeuhah));
    }
    if (typeof a.showInCustomerLink === 'boolean') {
      clean.showInCustomerLink = a.showInCustomerLink;
    }
    return clean;
  });
}

interface OrderInput {
  sheetId: string;
  areaId: string;
  areaName: string;
  customerName: string;
  items: OrderItem[];
  notes: string;
  isPaid: boolean;
  paymentMethod?: PaymentMethod;
  isProcessed?: boolean;
}

interface MenuItemInput {
  name: string;
  category?: string;
  basePrice: number;
  imageUrl: string;
  variants: MenuVariant[];
  addons: MenuAddon[];
  tahuAciPerPortion?: number;
  tahuWalikPerPortion?: number;
  tahuSeuhahPerPortion?: number;
  extraAciPerAddon?: number;
  extraWalikPerAddon?: number;
  trackStock?: boolean;
  stockQty?: number;
  stockPerPortion?: number;
  isActive: boolean;
  showInCustomerLink?: boolean;
}

interface ExpenseInput {
  sheetId: string;
  name: string;
  unitNote: string;
  amount: number;
}

interface OperationalExpenseInput {
  sheetId: string;
  title: string;
  category: OperationalExpenseCategory;
  amount: number;
  expenseDate: string;
  notes: string;
}

interface PublicOrderSettingsInput {
  publicOrderEnabled?: boolean;
  publicOrderSheetId?: string;
  publicOrderAreaId?: string;
  publicWebUrl?: string;
}

interface StoreContextValue {
  user: User | null;
  isEmailVerified: boolean;
  authReady: boolean;
  dataReady: boolean;
  store: UserStore | null;
  sheets: Sheet[];
  areas: Area[];
  menuCategories: string[];
  menuItems: MenuItem[];
  orders: Order[];
  expenses: Expense[];
  operationalExpenses: OperationalExpense[];
  activeSheetId: string;
  setActiveSheetId: (id: string) => void;
  quotaError: string | null;
  dismissQuotaError: () => void;
  incomingNotifications: IncomingOrderNotification[];
  dismissIncomingNotification: (id: string) => void;
  clearIncomingNotifications: () => void;
  bellNotifications: BellOrderNotification[];
  unreadBellCount: number;
  markBellNotificationRead: (id: string) => void;
  markAllBellNotificationsRead: () => void;
  clearBellNotifications: () => void;
  popupNotifPermission: PopupNotifPermission;
  popupNotifEnabled: boolean;
  fcmPushStatus: FcmPushStatus;
  setPopupNotifEnabled: (enabled: boolean) => void;
  requestOrderNotificationPermission: () => Promise<PopupNotifPermission>;
  sendTestOrderNotification: () => Promise<{ serverSent?: number; serverConfigured?: boolean }>;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerEmailAccount: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<void>;
  resendEmailVerification: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateStoreBranding: (storeName: string, logoUrl: string) => Promise<void>;
  updateTahuStock: (stock: TahuUsage) => Promise<void>;
  updateTahuPongPackConfig: (
    pricePerPack: number,
    pcsPerPack: number
  ) => Promise<void>;
  batchUpdateMenuStocks: (
    updates: { menuItemId: string; stockQty: number }[]
  ) => Promise<void>;
  updateMenuCategories: (categories: string[]) => Promise<void>;
  renameMenuCategory: (oldName: string, newName: string) => Promise<void>;
  deleteMenuCategory: (
    categoryName: string,
    fallbackCategory?: string
  ) => Promise<void>;
  updatePublicOrderSettings: (input: PublicOrderSettingsInput) => Promise<void>;
  syncPublicStorefront: (
    overrideOpen?: boolean,
    overrideSheetId?: string
  ) => Promise<void>;
  createSheet: (name: string, dateLabel?: string) => Promise<string>;
  renameSheet: (
    sheetId: string,
    name: string,
    dateLabel?: string
  ) => Promise<void>;
  deleteSheet: (sheetId: string) => Promise<void>;
  createArea: (name: string) => Promise<string>;
  renameArea: (areaId: string, name: string) => Promise<void>;
  deleteArea: (areaId: string) => Promise<void>;
  createMenuItem: (input: MenuItemInput) => Promise<void>;
  updateMenuItem: (menuItemId: string, input: MenuItemInput) => Promise<void>;
  quickUpdateMenuVisibility: (
    menuItemId: string,
    patch: {
      isActive?: boolean;
      showInCustomerLink?: boolean;
      addons?: MenuAddon[];
    }
  ) => Promise<void>;
  toggleMenuCustomerLink: (
    menuItemId: string,
    showInCustomerLink: boolean
  ) => Promise<void>;
  deleteMenuItem: (menuItemId: string) => Promise<void>;
  seedMissingTahuMenus: () => Promise<number>;
  createOrder: (input: OrderInput) => Promise<void>;
  updateOrder: (orderId: string, input: OrderInput) => Promise<void>;
  toggleOrderPaid: (
    orderId: string,
    isPaid: boolean,
    paymentMethod?: PaymentMethod
  ) => Promise<void>;
  toggleOrderProcessed: (orderId: string, isProcessed: boolean) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  createExpense: (input: ExpenseInput) => Promise<void>;
  updateExpense: (
    expenseId: string,
    input: Omit<ExpenseInput, 'sheetId'>
  ) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  seedBasicIngredientsForSheet: (sheetId: string) => Promise<void>;
  copyExpensesFromSheet: (
    fromSheetId: string,
    toSheetId: string
  ) => Promise<void>;
  createOperationalExpense: (input: OperationalExpenseInput) => Promise<void>;
  updateOperationalExpense: (
    expenseId: string,
    input: OperationalExpenseInput
  ) => Promise<void>;
  deleteOperationalExpense: (expenseId: string) => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [store, setStore] = useState<UserStore | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [operationalExpenses, setOperationalExpenses] = useState<
    OperationalExpense[]
  >([]);
  const [activeSheetId, setActiveSheetId] = useState<string>('');
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [incomingNotifications, setIncomingNotifications] = useState<
    IncomingOrderNotification[]
  >([]);
  const [bellNotifications, setBellNotifications] = useState<
    BellOrderNotification[]
  >([]);
  const [popupNotifPermission, setPopupNotifPermission] =
    useState<PopupNotifPermission>(() => {
      if (typeof window === 'undefined') return 'unsupported';
      if (getCapacitorLocalNotifications()) return 'default';
      if (!('Notification' in window)) return 'unsupported';
      return Notification.permission as PopupNotifPermission;
    });
  const [popupNotifEnabled, setPopupNotifEnabledState] = useState<boolean>(
    () => readPopupNotifPref() === 'enabled'
  );
  const [fcmPushStatus, setFcmPushStatus] = useState<FcmPushStatus>(() =>
    getCapacitorPushNotifications() ? 'pending_server' : 'not_apk'
  );

  const popupNotifEnabledRef = useRef<boolean>(popupNotifEnabled);
  useEffect(() => {
    popupNotifEnabledRef.current = popupNotifEnabled;
  }, [popupNotifEnabled]);

  // On mount: check real OS permission (Capacitor Android or Web), cache SW, pre-create Android channel
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const nativeNotif = getCapacitorLocalNotifications();
    if (nativeNotif) {
      void ensureNativeNotificationChannel();
      if (nativeNotif.checkPermissions) {
        nativeNotif
          .checkPermissions()
          .then((res) => {
            if (cancelled) return;
            const perm: PopupNotifPermission =
              res?.display === 'granted'
                ? 'granted'
                : res?.display === 'denied'
                  ? 'denied'
                  : 'default';
            setPopupNotifPermission(perm);
            const savedPref = readPopupNotifPref();
            if (perm === 'granted' && savedPref !== 'disabled') {
              writePopupNotifPref('enabled');
              setPopupNotifEnabledState(true);
            } else if (savedPref === 'disabled') {
              setPopupNotifEnabledState(false);
            }
          })
          .catch(() => {
            // Keep existing pref safely
          });
      }
    } else if (window.self !== window.top) {
      setPopupNotifPermission('blocked_iframe');
      setPopupNotifEnabledState(false);
    } else if ('Notification' in window) {
      const perm = Notification.permission as PopupNotifPermission;
      setPopupNotifPermission(perm);
      const savedPref = readPopupNotifPref();
      if (perm === 'granted' && savedPref !== 'disabled') {
        writePopupNotifPref('enabled');
        setPopupNotifEnabledState(true);
      } else if (perm === 'denied' || savedPref === 'disabled') {
        setPopupNotifEnabledState(false);
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => {
            if (!cancelled) cachedSwRegistration = reg;
          })
          .catch(() => {
            // Ignore SW ready failure
          });
      }
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const importingRef = useRef<Set<string>>(new Set());
  const notifiedOrderIdsRef = useRef<Set<string>>(new Set());
  const ordersInitialLoadedRef = useRef<boolean>(false);
  const sheetsRef = useRef<Sheet[]>([]);
  const areasRef = useRef<Area[]>([]);
  const activeSheetIdRef = useRef<string>('');
  const lastSyncedStorefrontHashRef = useRef<string>('');
  const currentUidRef = useRef<string>('');

  useEffect(() => {
    sheetsRef.current = sheets;
  }, [sheets]);

  useEffect(() => {
    areasRef.current = areas;
  }, [areas]);

  useEffect(() => {
    activeSheetIdRef.current = activeSheetId;
  }, [activeSheetId]);

  useEffect(() => {
    const uid = user?.uid || '';
    currentUidRef.current = uid;
    if (!uid || typeof window === 'undefined') {
      setBellNotifications([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(`mputpos_bell_notifs_${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as BellOrderNotification[];
        if (Array.isArray(parsed)) {
          setBellNotifications(parsed.slice(0, 30));
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    setBellNotifications([]);
  }, [user?.uid]);

  const persistBellList = useCallback((list: BellOrderNotification[]) => {
    const uid = currentUidRef.current;
    if (!uid || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        `mputpos_bell_notifs_${uid}`,
        JSON.stringify(list.slice(0, 30))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const unreadBellCount = useMemo(
    () => bellNotifications.filter((n) => !n.isRead).length,
    [bellNotifications]
  );

  const markBellNotificationRead = useCallback(
    (id: string) => {
      setBellNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        persistBellList(next);
        return next;
      });
    },
    [persistBellList]
  );

  const markAllBellNotificationsRead = useCallback(() => {
    setBellNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, isRead: true }));
      persistBellList(next);
      return next;
    });
  }, [persistBellList]);

  const clearBellNotifications = useCallback(() => {
    setBellNotifications([]);
    persistBellList([]);
  }, [persistBellList]);

  const dismissQuotaError = useCallback(() => setQuotaError(null), []);

  const dismissIncomingNotification = useCallback((id: string) => {
    setIncomingNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearIncomingNotifications = useCallback(() => {
    setIncomingNotifications([]);
  }, []);

  const setPopupNotifEnabled = useCallback(
    (enabled: boolean) => {
      writePopupNotifPref(enabled ? 'enabled' : 'disabled');
      setPopupNotifEnabledState(enabled);
      if (!enabled) {
        if (getCapacitorPushNotifications()) {
          setFcmPushStatus('disabled');
        }
        void unregisterFcmPush(user, store?.publicWebUrl);
      } else if (user && isEmailVerified && getCapacitorPushNotifications()) {
        void registerFcmPush(user, store?.publicWebUrl, setFcmPushStatus);
      }
    },
    [user, isEmailVerified, store?.publicWebUrl]
  );

  // Keep FCM background push registered automatically while user is logged in and notifications are enabled
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified) return;
    setFcmNotificationTapHandler((data) => {
      if (data.sheetId && sheetsRef.current.some((s) => s.id === data.sheetId)) {
        setActiveSheetId(data.sheetId);
      }
    });
    if (!getCapacitorPushNotifications()) {
      setFcmPushStatus('not_apk');
      return;
    }
    if (!popupNotifEnabled) {
      setFcmPushStatus('disabled');
      return;
    }
    if (popupNotifPermission === 'granted') {
      void registerFcmPush(user, store?.publicWebUrl, setFcmPushStatus);
    }
  }, [
    authReady,
    user,
    isEmailVerified,
    popupNotifEnabled,
    popupNotifPermission,
    store?.publicWebUrl,
  ]);

  const requestOrderNotificationPermission = useCallback(async (): Promise<PopupNotifPermission> => {
    if (typeof window === 'undefined') {
      setPopupNotifPermission('unsupported');
      return 'unsupported';
    }
    const nativeNotif = getCapacitorLocalNotifications();
    if (nativeNotif?.requestPermissions) {
      try {
        const res = await nativeNotif.requestPermissions();
        const granted = res?.display === 'granted';
        const status: PopupNotifPermission = granted ? 'granted' : 'denied';
        setPopupNotifPermission(status);
        if (granted) {
          writePopupNotifPref('enabled');
          setPopupNotifEnabledState(true);
          void ensureNativeNotificationChannel();
          if (user && isEmailVerified && getCapacitorPushNotifications()) {
            void registerFcmPush(user, store?.publicWebUrl, setFcmPushStatus);
          }
        }
        return status;
      } catch {
        setPopupNotifPermission('denied');
        return 'denied';
      }
    }
    if (window.self !== window.top) {
      setPopupNotifPermission('blocked_iframe');
      return 'blocked_iframe';
    }
    if (!('Notification' in window)) {
      setPopupNotifPermission('unsupported');
      return 'unsupported';
    }
    if (Notification.permission === 'granted') {
      setPopupNotifPermission('granted');
      writePopupNotifPref('enabled');
      setPopupNotifEnabledState(true);
      return 'granted';
    }
    try {
      const result = (await Notification.requestPermission()) as PopupNotifPermission;
      setPopupNotifPermission(result);
      if (result === 'granted') {
        writePopupNotifPref('enabled');
        setPopupNotifEnabledState(true);
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.ready
            .then((reg) => {
              cachedSwRegistration = reg;
            })
            .catch(() => {});
        }
      }
      return result;
    } catch {
      setPopupNotifPermission('denied');
      return 'denied';
    }
  }, [user, isEmailVerified, store?.publicWebUrl]);

  const sendTestOrderNotification = useCallback(async () => {
    playOrderChime();
    await triggerDevicePopupNotification(
      'Tes Notifikasi Pesanan MputPos',
      'Notifikasi pesanan masuk dari link pelanggan sudah aktif di HP Anda!',
      `mputpos-test-${Date.now()}`,
      undefined,
      { bypassEnabledCheck: true }
    );
    if (user && isEmailVerified && getCapacitorPushNotifications()) {
      const serverRes = await sendServerTestPush(user, store?.publicWebUrl);
      return {
        serverSent: serverRes.sent,
        serverConfigured: serverRes.configured,
      };
    }
    return {};
  }, [user, isEmailVerified, store?.publicWebUrl]);

  const pushIncomingNotification = useCallback(
    (
      payload: Omit<IncomingOrderNotification, 'id' | 'createdAtMs'>,
      options?: { skipDevicePopup?: boolean }
    ) => {
      if (notifiedOrderIdsRef.current.has(payload.orderId)) return;
      notifiedOrderIdsRef.current.add(payload.orderId);

      // Fire device popup & chime only when this order was NOT already pushed via FCM
      if (!options?.skipDevicePopup) {
        if (popupNotifEnabledRef.current) {
          const title = `Pesanan Baru: ${payload.customerName}`;
          const body = `${payload.itemSummary} • ${formatRp(payload.totalAmount)} (${payload.areaName})`;
          void triggerDevicePopupNotification(
            title,
            body,
            `mputpos-order-${payload.orderId}`,
            { orderId: payload.orderId, sheetId: payload.sheetId }
          );
        }
        playOrderChime();
      }

      const notif: IncomingOrderNotification = {
        ...payload,
        id: payload.orderId,
        createdAtMs: Date.now(),
      };
      setIncomingNotifications((prev) => [notif, ...prev].slice(0, 5));

      setBellNotifications((prev) => {
        if (prev.some((existing) => existing.orderId === notif.orderId)) {
          return prev;
        }
        const next: BellOrderNotification[] = [
          { ...notif, isRead: false },
          ...prev,
        ].slice(0, 30);
        persistBellList(next);
        return next;
      });
    },
    [persistBellList]
  );

  const reportFirestoreError: (
    err: unknown,
    op: OperationType,
    path: string | null
  ) => never = useCallback((err, op, path) => {
    if (isQuotaExceededError(err)) {
      setQuotaError(
        'Kuota tulis harian gratis Firestore sudah tercapai hari ini. Kuota akan otomatis reset besok.'
      );
    }
    return handleFirestoreError(err, op, path);
  }, []);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    testConnection();
    resolvePendingRedirectAuth();
  }, []);

  const ensureUserInitialized = useCallback(async (firebaseUser: User) => {
    const uid = firebaseUser.uid;
    const userRef = doc(db, 'users', uid);

    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          ownerId: uid,
          storeName: 'MputPos',
          logoUrl: DEFAULT_LOGO_URL,
          ownerName: sanitizeStr(
            firebaseUser.displayName || 'Penjual MputPos',
            BLUEPRINT_LIMITS.OWNER_NAME_MAX
          ),
          ownerEmail: sanitizeStr(
            firebaseUser.email || '',
            BLUEPRINT_LIMITS.OWNER_EMAIL_MAX
          ),
          stockAci: 0,
          stockWalik: 0,
          stockSeuhah: 0,
          menuCategories: DEFAULT_MENU_CATEGORIES,
          publicOrderEnabled: false,
          publicOrderSheetId: DEFAULT_SHEETS[0].id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const batch = writeBatch(db);

        for (const s of DEFAULT_SHEETS) {
          batch.set(doc(db, 'users', uid, 'sheets', s.id), {
            ownerId: uid,
            name: s.name,
            dateLabel: s.dateLabel,
            sortOrder: s.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        for (const a of DEFAULT_AREAS) {
          batch.set(doc(db, 'users', uid, 'areas', a.id), {
            ownerId: uid,
            name: a.name,
            sortOrder: a.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        for (const m of DEFAULT_MENU_ITEMS) {
          batch.set(doc(db, 'users', uid, 'menuItems', m.id), {
            ownerId: uid,
            name: m.name,
            category: m.category,
            basePrice: m.basePrice,
            imageUrl: m.imageUrl,
            variants: m.variants,
            addons: m.addons,
            tahuAciPerPortion: m.tahuAciPerPortion,
            tahuWalikPerPortion: m.tahuWalikPerPortion,
            tahuSeuhahPerPortion: m.tahuSeuhahPerPortion,
            extraAciPerAddon: m.extraAciPerAddon,
            extraWalikPerAddon: m.extraWalikPerAddon,
            trackStock: m.trackStock,
            stockQty: m.stockQty,
            stockPerPortion: m.stockPerPortion,
            isActive: true,
            showInCustomerLink: true,
            sortOrder: m.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        for (const ing of DEFAULT_INGREDIENT_TEMPLATES) {
          const expId = createSafeId('exp');
          batch.set(doc(db, 'users', uid, 'expenses', expId), {
            ownerId: uid,
            sheetId: DEFAULT_SHEETS[0].id,
            name: ing.name,
            unitNote: ing.unitNote,
            amount: ing.amount,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        if (firebaseUser.emailVerified) {
          try {
            await ensureUserInitialized(firebaseUser);
            setIsEmailVerified(true);
          } catch (err) {
            setFatalError(
              err instanceof Error ? err : new Error(String(err))
            );
          }
        } else {
          setIsEmailVerified(false);
          setStore(null);
          setSheets([]);
          setAreas([]);
          setMenuItems([]);
          setOrders([]);
          setExpenses([]);
          setOperationalExpenses([]);
          setActiveSheetId('');
          setDataReady(false);
        }
      } else {
        setUser(null);
        setIsEmailVerified(false);
        setStore(null);
        setSheets([]);
        setAreas([]);
        setMenuItems([]);
        setOrders([]);
        setExpenses([]);
        setOperationalExpenses([]);
        setActiveSheetId('');
        setDataReady(false);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, [ensureUserInitialized]);

  useEffect(() => {
    if (!authReady || !user || !isEmailVerified) return;
    const uid = user.uid;

    const loadedFlags = {
      store: false,
      sheets: false,
      areas: false,
      menu: false,
      orders: false,
      expenses: false,
      operationalExpenses: false,
    };

    const checkAllLoaded = () => {
      if (
        loadedFlags.store &&
        loadedFlags.sheets &&
        loadedFlags.areas &&
        loadedFlags.menu &&
        loadedFlags.orders &&
        loadedFlags.expenses &&
        loadedFlags.operationalExpenses
      ) {
        setDataReady(true);
      }
    };

    const captureSnapshotError = (
      error: unknown,
      op: OperationType,
      path: string
    ) => {
      try {
        handleFirestoreError(error, op, path);
      } catch (wrapped) {
        setFatalError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped))
        );
      }
    };

    const unsubStore = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setStore({ id: snap.id, ...(snap.data() as Omit<UserStore, 'id'>) });
        }
        loadedFlags.store = true;
        checkAllLoaded();
      },
      (err) => captureSnapshotError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubSheets = onSnapshot(
      query(
        collection(db, 'users', uid, 'sheets'),
        where('ownerId', '==', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Sheet, 'id'>) }))
          .sort((a, b) => {
            if (b.sortOrder !== a.sortOrder) return b.sortOrder - a.sortOrder;
            const ta = a.createdAt?.toMillis?.() ?? 0;
            const tb = b.createdAt?.toMillis?.() ?? 0;
            return tb - ta;
          });
        setSheets(list);
        setActiveSheetId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev;
          return list[0]?.id || '';
        });
        loadedFlags.sheets = true;
        checkAllLoaded();
      },
      (err) =>
        captureSnapshotError(err, OperationType.LIST, `users/${uid}/sheets`)
    );

    const unsubAreas = onSnapshot(
      query(
        collection(db, 'users', uid, 'areas'),
        where('ownerId', '==', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Area, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setAreas(list);
        loadedFlags.areas = true;
        checkAllLoaded();
      },
      (err) =>
        captureSnapshotError(err, OperationType.LIST, `users/${uid}/areas`)
    );

    const unsubMenu = onSnapshot(
      query(
        collection(db, 'users', uid, 'menuItems'),
        where('ownerId', '==', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MenuItem, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setMenuItems(list);
        loadedFlags.menu = true;
        checkAllLoaded();
      },
      (err) =>
        captureSnapshotError(err, OperationType.LIST, `users/${uid}/menuItems`)
    );

    ordersInitialLoadedRef.current = false;
    notifiedOrderIdsRef.current.clear();

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'users', uid, 'orders'),
        where('ownerId', '==', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() ?? Date.now();
            const tb = b.createdAt?.toMillis?.() ?? Date.now();
            return tb - ta;
          });

        if (!ordersInitialLoadedRef.current) {
          const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
          const recentCustomerNotifs: BellOrderNotification[] = [];
          for (const ord of list) {
            notifiedOrderIdsRef.current.add(ord.id);
            if (ord.source === 'customer') {
              const ordMs = ord.createdAt?.toMillis?.() ?? 0;
              if (ordMs >= cutoffMs) {
                const summary = (ord.items || [])
                  .slice(0, 2)
                  .map((it) => `${it.qty}x ${it.menuName}`)
                  .join(', ');
                const extra =
                  (ord.items || []).length > 2
                    ? ` +${ord.items.length - 2} menu`
                    : '';
                recentCustomerNotifs.push({
                  id: ord.id,
                  orderId: ord.id,
                  sheetId: ord.sheetId,
                  customerName: ord.customerName || 'Pelanggan Online',
                  areaName: ord.areaName || 'Online',
                  totalAmount: Number(ord.totalAmount || 0),
                  itemSummary: `${summary}${extra}` || 'Pesanan baru',
                  createdAtMs: ordMs,
                  isRead: false,
                });
              }
            }
          }
          if (recentCustomerNotifs.length > 0) {
            setBellNotifications((prev) => {
              const seenIds = new Set(prev.map((n) => n.orderId));
              const missing = recentCustomerNotifs.filter(
                (n) => !seenIds.has(n.orderId)
              );
              if (missing.length === 0) return prev;
              const next = [...missing, ...prev]
                .sort((a, b) => b.createdAtMs - a.createdAtMs)
                .slice(0, 30);
              persistBellList(next);
              return next;
            });
          }
          ordersInitialLoadedRef.current = true;
        } else {
          for (const change of snap.docChanges()) {
            if (change.type === 'added') {
              const data = change.doc.data() as Omit<Order, 'id'>;
              if (data.source === 'customer') {
                const summary = (data.items || [])
                  .slice(0, 2)
                  .map((it) => `${it.qty}x ${it.menuName}`)
                  .join(', ');
                const extra =
                  (data.items || []).length > 2
                    ? ` +${data.items.length - 2} menu`
                    : '';
                const rawOrderId = change.doc.id.replace(/^cust_/, '');
                const alreadyPushedByFcm =
                  hasFcmSeenOrder(change.doc.id) || hasFcmSeenOrder(rawOrderId);
                pushIncomingNotification(
                  {
                    orderId: change.doc.id,
                    sheetId: data.sheetId,
                    customerName: data.customerName || 'Pelanggan Online',
                    areaName: data.areaName || 'Online',
                    totalAmount: Number(data.totalAmount || 0),
                    itemSummary: `${summary}${extra}` || 'Pesanan baru',
                  },
                  { skipDevicePopup: alreadyPushedByFcm }
                );
              }
            }
          }
        }

        setOrders(list);
        loadedFlags.orders = true;
        checkAllLoaded();
      },
      (err) =>
        captureSnapshotError(err, OperationType.LIST, `users/${uid}/orders`)
    );

    const unsubExpenses = onSnapshot(
      query(
        collection(db, 'users', uid, 'expenses'),
        where('ownerId', '==', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() ?? Date.now();
            const tb = b.createdAt?.toMillis?.() ?? Date.now();
            return ta - tb;
          });
        setExpenses(list);
        loadedFlags.expenses = true;
        checkAllLoaded();
      },
      (err) =>
        captureSnapshotError(err, OperationType.LIST, `users/${uid}/expenses`)
    );

    const unsubOpExpenses = onSnapshot(
      query(
        collection(db, 'users', uid, 'operationalExpenses'),
        where('ownerId', '==', uid)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OperationalExpense, 'id'>),
          }))
          .sort((a, b) => {
            if (b.expenseDate !== a.expenseDate) {
              return b.expenseDate.localeCompare(a.expenseDate);
            }
            const ta = a.createdAt?.toMillis?.() ?? 0;
            const tb = b.createdAt?.toMillis?.() ?? 0;
            return tb - ta;
          });
        setOperationalExpenses(list);
        loadedFlags.operationalExpenses = true;
        checkAllLoaded();
      },
      (err) =>
        captureSnapshotError(
          err,
          OperationType.LIST,
          `users/${uid}/operationalExpenses`
        )
    );

    return () => {
      unsubStore();
      unsubSheets();
      unsubAreas();
      unsubMenu();
      unsubOrders();
      unsubExpenses();
      unsubOpExpenses();
    };
  }, [authReady, user, isEmailVerified]);

  const syncPublicStorefront = useCallback(
    async (overrideOpen?: boolean, overrideSheetId?: string, force = false) => {
      if (!user || !store || sheets.length === 0) return;
      const uid = user.uid;
      const isOpen =
        overrideOpen !== undefined
          ? overrideOpen
          : Boolean(store.publicOrderEnabled);
      const preferredSheetId =
        overrideSheetId ||
        store.publicOrderSheetId ||
        activeSheetIdRef.current ||
        sheets[0]?.id ||
        '';
      const targetSheetId = sheets.some((s) => s.id === preferredSheetId)
        ? preferredSheetId
        : sheets[0].id;

      const resolvedCategories = getStoreMenuCategories(
        store.menuCategories,
        menuItems
      );

      const payloadWithoutTimestamp = {
        storeId: uid,
        storeName:
          sanitizeStr(
            store.storeName || 'MputPos',
            BLUEPRINT_LIMITS.STORE_NAME_MAX
          ) || 'MputPos',
        logoUrl: (store.logoUrl || DEFAULT_LOGO_URL).slice(
          0,
          BLUEPRINT_LIMITS.LOGO_URL_MAX
        ),
        isOpen,
        targetSheetId,
        areas: areas.slice(0, 50).map((a) => ({
          id: a.id,
          name: sanitizeStr(a.name, BLUEPRINT_LIMITS.AREA_NAME_MAX),
        })),
        menuCategories: resolvedCategories.slice(
          0,
          BLUEPRINT_LIMITS.MENU_CATEGORIES_MAX
        ),
        menuItems: menuItems
          .filter((m) => m.showInCustomerLink !== false)
          .slice(0, 100)
          .map((m) => ({
            id: m.id,
            name: sanitizeStr(m.name, BLUEPRINT_LIMITS.MENU_NAME_MAX),
            category: sanitizeStr(
              resolveMenuCategory(m, resolvedCategories),
              BLUEPRINT_LIMITS.CATEGORY_NAME_MAX
            ),
            basePrice: sanitizeNonNegNumber(m.basePrice),
            imageUrl: (m.imageUrl || '').slice(0, BLUEPRINT_LIMITS.IMAGE_URL_MAX),
            variants: (m.variants || []).slice(0, BLUEPRINT_LIMITS.VARIANTS_MAX),
            addons: (m.addons || [])
              .filter((a) => a.showInCustomerLink !== false)
              .slice(0, BLUEPRINT_LIMITS.ADDONS_MAX)
              .map((a) => ({
                id: a.id,
                name: a.name,
                price: sanitizeNonNegNumber(a.price),
              })),
            isActive: Boolean(m.isActive),
          })),
      };

      const payloadHash = JSON.stringify(payloadWithoutTimestamp);
      const storageKey = `mputpos_sf_hash_${uid}`;
      let cachedHash = lastSyncedStorefrontHashRef.current;
      if (!cachedHash && typeof window !== 'undefined') {
        try {
          cachedHash = window.localStorage.getItem(storageKey) || '';
          lastSyncedStorefrontHashRef.current = cachedHash;
        } catch {
          cachedHash = '';
        }
      }

      if (!force && cachedHash === payloadHash) {
        return;
      }

      const path = `storefronts/${uid}`;
      try {
        await setDoc(doc(db, 'storefronts', uid), {
          ...payloadWithoutTimestamp,
          updatedAt: serverTimestamp(),
        });
        lastSyncedStorefrontHashRef.current = payloadHash;
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(storageKey, payloadHash);
          } catch {
            // ignore storage quota errors
          }
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaError(
            'Kuota tulis harian gratis Firestore sudah tercapai hari ini. Kuota akan otomatis reset besok.'
          );
          return;
        }
        reportFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [
      user,
      store?.storeName,
      store?.logoUrl,
      store?.publicOrderEnabled,
      store?.publicOrderSheetId,
      store?.menuCategories,
      sheets,
      areas,
      menuItems,
      reportFirestoreError,
    ]
  );

  // Keep public storefront synced (debounced & fingerprint-checked) only when menu/area/branding/open status changes
  useEffect(() => {
    if (!dataReady || !store?.publicOrderEnabled) return;
    const timer = window.setTimeout(() => {
      syncPublicStorefront().catch(() => {
        // Errors handled safely inside syncPublicStorefront
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    dataReady,
    store?.publicOrderEnabled,
    store?.storeName,
    store?.logoUrl,
    store?.publicOrderSheetId,
    store?.menuCategories,
    areas,
    menuItems,
    sheets,
    syncPublicStorefront,
  ]);

  // Listen to incoming customer self-orders and import them automatically into private orders
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified || !dataReady) return;
    const uid = user.uid;

    let isFirstPublicSnap = true;
    const unsubPublicOrders = onSnapshot(
      query(
        collection(db, 'storefronts', uid, 'publicOrders'),
        where('storeId', '==', uid)
      ),
      async (snap) => {
        const wasFirstSnap = isFirstPublicSnap;
        isFirstPublicSnap = false;
        if (snap.empty) return;
        const currentSheets = sheetsRef.current;
        const currentAreas = areasRef.current;
        if (currentSheets.length === 0 || currentAreas.length === 0) return;

        for (const d of snap.docs) {
          if (importingRef.current.has(d.id)) continue;
          importingRef.current.add(d.id);

          try {
            const po = d.data() as Omit<PublicOrderSubmission, 'id'>;
            const targetSheet =
              currentSheets.find((s) => s.id === po.sheetId) ||
              currentSheets.find((s) => s.id === activeSheetIdRef.current) ||
              currentSheets[0];
            const targetArea =
              currentAreas.find((a) => a.id === po.areaId) || currentAreas[0];
            if (!targetSheet || !targetArea) continue;

            const cleanItems = (po.items || [])
              .slice(0, BLUEPRINT_LIMITS.ORDER_ITEMS_MAX)
              .map((it) => {
                const qty = Math.max(1, sanitizeNonNegNumber(it.qty));
                const unitPrice = sanitizeNonNegNumber(it.unitPrice);
                return {
                  ...it,
                  qty,
                  unitPrice,
                  subtotal: qty * unitPrice,
                };
              });

            if (cleanItems.length === 0) {
              await deleteDoc(d.ref);
              continue;
            }

            const totalAmount = cleanItems.reduce(
              (sum, it) => sum + it.subtotal,
              0
            );
            const phoneNote = po.customerPhone
              ? `WA/HP: ${po.customerPhone}`
              : '';
            const combinedNotes = [phoneNote, po.notes || '']
              .filter(Boolean)
              .join(' | ');

            const newOrderId = `cust_${d.id}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
            const customerDisplayName =
              sanitizeStr(
                po.customerName,
                BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX
              ) || 'Pelanggan Online';
            const areaDisplayName = sanitizeStr(
              targetArea.name,
              BLUEPRINT_LIMITS.AREA_NAME_MAX
            );

            // Notify IMMEDIATELY upon receiving publicOrder (before Firestore batch round-trip)
            const summary = cleanItems
              .slice(0, 2)
              .map((it) => `${it.qty}x ${it.menuName}`)
              .join(', ');
            const extra =
              cleanItems.length > 2 ? ` +${cleanItems.length - 2} menu` : '';
            const poCreatedMs = po.createdAt?.toMillis?.() ?? 0;
            const orderAgeMs = poCreatedMs > 0 ? Date.now() - poCreatedMs : 0;
            const alreadySeenViaFcm =
              hasFcmSeenOrder(d.id) || hasFcmSeenOrder(newOrderId);
            const likelyPushedWhileClosed =
              hasRegisteredFcmToken() && (wasFirstSnap || orderAgeMs > 12_000);
            pushIncomingNotification(
              {
                orderId: newOrderId,
                sheetId: targetSheet.id,
                customerName: customerDisplayName,
                areaName: areaDisplayName,
                totalAmount,
                itemSummary: `${summary}${extra}` || 'Pesanan baru',
              },
              { skipDevicePopup: alreadySeenViaFcm || likelyPushedWhileClosed }
            );

            const batch = writeBatch(db);
            batch.set(doc(db, 'users', uid, 'orders', newOrderId), {
              ownerId: uid,
              sheetId: targetSheet.id,
              areaId: targetArea.id,
              areaName: areaDisplayName,
              customerName: customerDisplayName,
              customerPhone: sanitizeStr(
                po.customerPhone || '',
                BLUEPRINT_LIMITS.CUSTOMER_PHONE_MAX
              ),
              items: cleanItems,
              notes: sanitizeStr(combinedNotes, BLUEPRINT_LIMITS.NOTES_MAX),
              isPaid: false,
              isProcessed: false,
              source: 'customer',
              totalAmount,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.delete(d.ref);
            await batch.commit();
          } catch (err) {
            if (isQuotaExceededError(err)) {
              setQuotaError(
                'Kuota tulis harian gratis Firestore sudah tercapai hari ini. Kuota akan otomatis reset besok.'
              );
              break;
            }
            console.error('Gagal mengimpor pesanan pelanggan:', err);
          } finally {
            importingRef.current.delete(d.id);
          }
        }
      },
      (err) => {
        if (isQuotaExceededError(err)) {
          setQuotaError(
            'Kuota harian gratis Firestore sudah tercapai hari ini. Kuota akan otomatis reset besok.'
          );
          return;
        }
        console.warn('Public orders listener error:', err);
      }
    );

    return () => unsubPublicOrders();
  }, [authReady, user, isEmailVerified, dataReady]);

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmail(email, password);
      if (cred.user.emailVerified) {
        await cred.user.getIdToken(true);
        await ensureUserInitialized(cred.user);
        setIsEmailVerified(true);
      }
    },
    [ensureUserInitialized]
  );

  const registerEmailAccount = useCallback(
    async (email: string, password: string, displayName?: string) => {
      await registerWithEmail(email, password, displayName);
    },
    []
  );

  const resendEmailVerification = useCallback(async () => {
    await resendVerificationEmail();
  }, []);

  const refreshEmailVerification = useCallback(async () => {
    const refreshed = await reloadAuthUser();
    if (refreshed && refreshed.emailVerified) {
      await ensureUserInitialized(refreshed);
      setUser(refreshed);
      setIsEmailVerified(true);
      return true;
    }
    return false;
  }, [ensureUserInitialized]);

  const sendPasswordReset = useCallback(async (email: string) => {
    await resetPasswordByEmail(email);
  }, []);

  const logout = useCallback(async () => {
    await unregisterFcmPush(user, store?.publicWebUrl);
    await signOutUser();
  }, [user, store?.publicWebUrl]);

  const updateStoreBranding = useCallback(
    async (storeName: string, logoUrl: string) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          storeName:
            sanitizeStr(storeName, BLUEPRINT_LIMITS.STORE_NAME_MAX) ||
            'MputPos',
          logoUrl: logoUrl.slice(0, BLUEPRINT_LIMITS.LOGO_URL_MAX),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const menuCategories = useMemo(
    () => getStoreMenuCategories(store?.menuCategories, menuItems),
    [store?.menuCategories, menuItems]
  );

  const updateTahuStock = useCallback(
    async (stock: TahuUsage) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          stockAci: Math.min(1000000, sanitizeNonNegNumber(stock.aci)),
          stockWalik: Math.min(1000000, sanitizeNonNegNumber(stock.walik)),
          stockSeuhah: Math.min(1000000, sanitizeNonNegNumber(stock.seuhah)),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const updateTahuPongPackConfig = useCallback(
    async (pricePerPack: number, pcsPerPack: number) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      const cleanPrice = Math.min(10000000, sanitizeNonNegNumber(pricePerPack));
      const cleanQty = Math.max(
        1,
        Math.min(10000, Math.round(sanitizeNonNegNumber(pcsPerPack) || 1))
      );
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          tahuPongPackPrice: cleanPrice,
          tahuPongPackQty: cleanQty,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const batchUpdateMenuStocks = useCallback(
    async (updates: { menuItemId: string; stockQty: number }[]) => {
      if (!user || updates.length === 0) return;
      const path = `users/${user.uid}/menuItems`;
      const batch = writeBatch(db);
      let count = 0;

      for (const upd of updates) {
        const existing = menuItems.find((m) => m.id === upd.menuItemId);
        if (!existing) continue;
        const cleanQty = Math.min(1000000, sanitizeNonNegNumber(upd.stockQty));
        if (Math.round(Number(existing.stockQty ?? 0)) === cleanQty) continue;
        batch.update(doc(db, 'users', user.uid, 'menuItems', upd.menuItemId), {
          stockQty: cleanQty,
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }

      if (count === 0) return;

      try {
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, menuItems]
  );

  const updateMenuCategories = useCallback(
    async (categories: string[]) => {
      if (!user) return;
      const clean = categories
        .map((c) => sanitizeStr(c, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX))
        .filter(Boolean);
      const unique: string[] = [];
      const seen = new Set<string>();
      for (const c of clean) {
        const k = c.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          unique.push(c);
        }
      }
      const finalCategories =
        unique.length > 0
          ? unique.slice(0, BLUEPRINT_LIMITS.MENU_CATEGORIES_MAX)
          : [...DEFAULT_MENU_CATEGORIES];

      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          menuCategories: finalCategories,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const renameMenuCategory = useCallback(
    async (oldName: string, newName: string) => {
      if (!user) return;
      const cleanOld = oldName.trim();
      const cleanNew = sanitizeStr(newName, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX);
      if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

      const updatedList = menuCategories.map((c) =>
        c.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : c
      );
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const c of updatedList) {
        const k = c.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          deduped.push(c);
        }
      }

      const path = `users/${user.uid}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', user.uid), {
          menuCategories: deduped,
          updatedAt: serverTimestamp(),
        });
        for (const m of menuItems) {
          const resolved = resolveMenuCategory(m, menuCategories);
          if (resolved.toLowerCase() === cleanOld.toLowerCase()) {
            batch.update(doc(db, 'users', user.uid, 'menuItems', m.id), {
              category: cleanNew,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, menuCategories, menuItems]
  );

  const deleteMenuCategory = useCallback(
    async (categoryName: string, fallbackCategory?: string) => {
      if (!user) return;
      const target = categoryName.trim();
      const remaining = menuCategories.filter(
        (c) => c.toLowerCase() !== target.toLowerCase()
      );
      if (remaining.length === 0) return;

      const fallback =
        (fallbackCategory &&
        remaining.some((c) => c.toLowerCase() === fallbackCategory.toLowerCase())
          ? fallbackCategory
          : remaining[0]) || 'Makanan';

      const path = `users/${user.uid}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', user.uid), {
          menuCategories: remaining,
          updatedAt: serverTimestamp(),
        });
        for (const m of menuItems) {
          const resolved = resolveMenuCategory(m, menuCategories);
          if (resolved.toLowerCase() === target.toLowerCase()) {
            batch.update(doc(db, 'users', user.uid, 'menuItems', m.id), {
              category: fallback,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, menuCategories, menuItems]
  );

  const updatePublicOrderSettings = useCallback(
    async (input: PublicOrderSettingsInput) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (input.publicOrderEnabled !== undefined) {
        payload.publicOrderEnabled = Boolean(input.publicOrderEnabled);
      }
      if (input.publicOrderSheetId !== undefined) {
        payload.publicOrderSheetId = sanitizeStr(
          input.publicOrderSheetId,
          BLUEPRINT_LIMITS.ID_MAX
        );
      }
      if (input.publicOrderAreaId !== undefined) {
        payload.publicOrderAreaId = sanitizeStr(
          input.publicOrderAreaId,
          BLUEPRINT_LIMITS.ID_MAX
        );
      }
      if (input.publicWebUrl !== undefined) {
        payload.publicWebUrl = sanitizeStr(
          input.publicWebUrl,
          BLUEPRINT_LIMITS.PUBLIC_WEB_URL_MAX
        );
      }
      try {
        await updateDoc(doc(db, 'users', user.uid), payload);
        if (input.publicOrderEnabled !== undefined || input.publicOrderSheetId !== undefined) {
          await syncPublicStorefront(
            input.publicOrderEnabled,
            input.publicOrderSheetId
          );
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, syncPublicStorefront]
  );

  const createSheet = useCallback(
    async (name: string, dateLabel = '') => {
      if (!user) return '';
      const id = createSafeId('sheet');
      const path = `users/${user.uid}/sheets/${id}`;
      const nextSort =
        sheets.reduce((max, s) => Math.max(max, s.sortOrder), 0) + 1;
      try {
        await setDoc(doc(db, 'users', user.uid, 'sheets', id), {
          ownerId: user.uid,
          name:
            sanitizeStr(name, BLUEPRINT_LIMITS.SHEET_NAME_MAX) || 'Sheet Baru',
          dateLabel: sanitizeStr(dateLabel, BLUEPRINT_LIMITS.DATE_LABEL_MAX),
          sortOrder: nextSort,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setActiveSheetId(id);
        return id;
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, sheets]
  );

  const renameSheet = useCallback(
    async (sheetId: string, name: string, dateLabel = '') => {
      if (!user) return;
      const path = `users/${user.uid}/sheets/${sheetId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'sheets', sheetId), {
          name:
            sanitizeStr(name, BLUEPRINT_LIMITS.SHEET_NAME_MAX) || 'Sheet',
          dateLabel: sanitizeStr(dateLabel, BLUEPRINT_LIMITS.DATE_LABEL_MAX),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteSheet = useCallback(
    async (sheetId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/sheets/${sheetId}`;
      try {
        const batch = writeBatch(db);
        for (const o of orders.filter((ord) => ord.sheetId === sheetId)) {
          batch.delete(doc(db, 'users', user.uid, 'orders', o.id));
        }
        for (const e of expenses.filter((exp) => exp.sheetId === sheetId)) {
          batch.delete(doc(db, 'users', user.uid, 'expenses', e.id));
        }
        for (const oe of operationalExpenses.filter((exp) => exp.sheetId === sheetId)) {
          batch.delete(doc(db, 'users', user.uid, 'operationalExpenses', oe.id));
        }
        batch.delete(doc(db, 'users', user.uid, 'sheets', sheetId));
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, orders, expenses, operationalExpenses]
  );

  const createArea = useCallback(
    async (name: string) => {
      if (!user) return '';
      const id = createSafeId('area');
      const path = `users/${user.uid}/areas/${id}`;
      const nextSort =
        areas.reduce((max, a) => Math.max(max, a.sortOrder), 0) + 1;
      try {
        await setDoc(doc(db, 'users', user.uid, 'areas', id), {
          ownerId: user.uid,
          name:
            sanitizeStr(name, BLUEPRINT_LIMITS.AREA_NAME_MAX) || 'Area Baru',
          sortOrder: nextSort,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, areas]
  );

  const renameArea = useCallback(
    async (areaId: string, name: string) => {
      if (!user) return;
      const cleanName =
        sanitizeStr(name, BLUEPRINT_LIMITS.AREA_NAME_MAX) || 'Area';
      const path = `users/${user.uid}/areas/${areaId}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', user.uid, 'areas', areaId), {
          name: cleanName,
          updatedAt: serverTimestamp(),
        });
        for (const ord of orders.filter((o) => o.areaId === areaId)) {
          batch.update(doc(db, 'users', user.uid, 'orders', ord.id), {
            areaName: cleanName,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, orders]
  );

  const deleteArea = useCallback(
    async (areaId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/areas/${areaId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'areas', areaId));
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const createMenuItem = useCallback(
    async (input: MenuItemInput) => {
      if (!user) return;
      const id = createSafeId('menu');
      const path = `users/${user.uid}/menuItems/${id}`;
      const nextSort =
        menuItems.reduce((max, m) => Math.max(max, m.sortOrder), 0) + 1;
      const category =
        sanitizeStr(
          input.category || resolveMenuCategory({ name: input.name }, menuCategories),
          BLUEPRINT_LIMITS.CATEGORY_NAME_MAX
        ) || 'Makanan';
      const trackStock =
        typeof input.trackStock === 'boolean'
          ? input.trackStock
          : category.toLowerCase() === 'dessert';
      try {
        await setDoc(doc(db, 'users', user.uid, 'menuItems', id), {
          ownerId: user.uid,
          name:
            sanitizeStr(input.name, BLUEPRINT_LIMITS.MENU_NAME_MAX) ||
            'Menu Baru',
          category,
          basePrice: sanitizeNonNegNumber(input.basePrice),
          imageUrl: (input.imageUrl || '').slice(
            0,
            BLUEPRINT_LIMITS.IMAGE_URL_MAX
          ),
          variants: input.variants.slice(0, BLUEPRINT_LIMITS.VARIANTS_MAX),
          addons: sanitizeMenuAddons(input.addons),
          tahuAciPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.tahuAciPerPortion ?? 0)
          ),
          tahuWalikPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.tahuWalikPerPortion ?? 0)
          ),
          tahuSeuhahPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.tahuSeuhahPerPortion ?? 0)
          ),
          extraAciPerAddon: Math.min(
            1000,
            sanitizeNonNegNumber(input.extraAciPerAddon ?? 0)
          ),
          extraWalikPerAddon: Math.min(
            1000,
            sanitizeNonNegNumber(input.extraWalikPerAddon ?? 0)
          ),
          trackStock,
          stockQty: Math.min(
            1000000,
            sanitizeNonNegNumber(input.stockQty ?? 0)
          ),
          stockPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.stockPerPortion ?? 1)
          ),
          isActive: Boolean(input.isActive),
          showInCustomerLink: input.showInCustomerLink !== false,
          sortOrder: nextSort,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, menuItems, menuCategories]
  );

  const updateMenuItem = useCallback(
    async (menuItemId: string, input: MenuItemInput) => {
      if (!user) return;
      const path = `users/${user.uid}/menuItems/${menuItemId}`;
      const existing = menuItems.find((m) => m.id === menuItemId);
      const category =
        sanitizeStr(
          input.category ||
            existing?.category ||
            resolveMenuCategory({ name: input.name }, menuCategories),
          BLUEPRINT_LIMITS.CATEGORY_NAME_MAX
        ) || 'Makanan';
      const trackStock =
        typeof input.trackStock === 'boolean'
          ? input.trackStock
          : existing
            ? isMenuStockTracked(existing)
            : category.toLowerCase() === 'dessert';
      try {
        await updateDoc(doc(db, 'users', user.uid, 'menuItems', menuItemId), {
          name:
            sanitizeStr(input.name, BLUEPRINT_LIMITS.MENU_NAME_MAX) || 'Menu',
          category,
          basePrice: sanitizeNonNegNumber(input.basePrice),
          imageUrl: (input.imageUrl || '').slice(
            0,
            BLUEPRINT_LIMITS.IMAGE_URL_MAX
          ),
          variants: input.variants.slice(0, BLUEPRINT_LIMITS.VARIANTS_MAX),
          addons: sanitizeMenuAddons(input.addons),
          tahuAciPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.tahuAciPerPortion ?? 0)
          ),
          tahuWalikPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.tahuWalikPerPortion ?? 0)
          ),
          tahuSeuhahPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(input.tahuSeuhahPerPortion ?? 0)
          ),
          extraAciPerAddon: Math.min(
            1000,
            sanitizeNonNegNumber(input.extraAciPerAddon ?? 0)
          ),
          extraWalikPerAddon: Math.min(
            1000,
            sanitizeNonNegNumber(input.extraWalikPerAddon ?? 0)
          ),
          trackStock,
          stockQty: Math.min(
            1000000,
            sanitizeNonNegNumber(input.stockQty ?? existing?.stockQty ?? 0)
          ),
          stockPerPortion: Math.min(
            1000,
            sanitizeNonNegNumber(
              input.stockPerPortion ?? existing?.stockPerPortion ?? 1
            )
          ),
          isActive: Boolean(input.isActive),
          showInCustomerLink:
            typeof input.showInCustomerLink === 'boolean'
              ? input.showInCustomerLink
              : existing?.showInCustomerLink !== false,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, menuItems, menuCategories]
  );

  const quickUpdateMenuVisibility = useCallback(
    async (
      menuItemId: string,
      patch: {
        isActive?: boolean;
        showInCustomerLink?: boolean;
        addons?: MenuAddon[];
      }
    ) => {
      if (!user) return;
      const path = `users/${user.uid}/menuItems/${menuItemId}`;
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (typeof patch.isActive === 'boolean') {
        payload.isActive = patch.isActive;
      }
      if (typeof patch.showInCustomerLink === 'boolean') {
        payload.showInCustomerLink = patch.showInCustomerLink;
      }
      if (patch.addons !== undefined) {
        payload.addons = sanitizeMenuAddons(patch.addons);
      }
      try {
        await updateDoc(
          doc(db, 'users', user.uid, 'menuItems', menuItemId),
          payload
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const toggleMenuCustomerLink = useCallback(
    async (menuItemId: string, showInCustomerLink: boolean) => {
      if (!user) return;
      const path = `users/${user.uid}/menuItems/${menuItemId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'menuItems', menuItemId), {
          showInCustomerLink: Boolean(showInCustomerLink),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteMenuItem = useCallback(
    async (menuItemId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/menuItems/${menuItemId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'menuItems', menuItemId));
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const seedMissingTahuMenus = useCallback(async () => {
    if (!user) return 0;
    const existingNames = new Set(
      menuItems.map((m) => m.name.trim().toLowerCase())
    );
    const missing = DEFAULT_MENU_ITEMS.filter(
      (d) => !existingNames.has(d.name.trim().toLowerCase())
    );
    if (missing.length === 0) return 0;

    const path = `users/${user.uid}/menuItems`;
    try {
      const batch = writeBatch(db);
      let nextSort =
        menuItems.reduce((max, m) => Math.max(max, m.sortOrder), 0) + 1;

      for (const m of missing) {
        const docId = menuItems.some((existing) => existing.id === m.id)
          ? createSafeId('menu')
          : m.id;
        batch.set(doc(db, 'users', user.uid, 'menuItems', docId), {
          ownerId: user.uid,
          name: m.name,
          category: m.category,
          basePrice: m.basePrice,
          imageUrl: m.imageUrl,
          variants: m.variants,
          addons: m.addons,
          tahuAciPerPortion: m.tahuAciPerPortion,
          tahuWalikPerPortion: m.tahuWalikPerPortion,
          tahuSeuhahPerPortion: m.tahuSeuhahPerPortion,
          extraAciPerAddon: m.extraAciPerAddon,
          extraWalikPerAddon: m.extraWalikPerAddon,
          trackStock: m.trackStock,
          stockQty: m.stockQty,
          stockPerPortion: m.stockPerPortion,
          isActive: true,
          showInCustomerLink: true,
          sortOrder: nextSort++,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return missing.length;
    } catch (err) {
      reportFirestoreError(err, OperationType.CREATE, path);
    }
  }, [user, menuItems]);

  const createOrder = useCallback(
    async (input: OrderInput) => {
      if (!user) return;
      const id = createSafeId('ord');
      const path = `users/${user.uid}/orders/${id}`;
      const cleanItems = input.items
        .slice(0, BLUEPRINT_LIMITS.ORDER_ITEMS_MAX)
        .map((it) => {
          const qty = Math.max(1, sanitizeNonNegNumber(it.qty));
          const unitPrice = sanitizeNonNegNumber(it.unitPrice);
          return {
            ...it,
            qty,
            unitPrice,
            subtotal: qty * unitPrice,
          };
        });
      const totalAmount = cleanItems.reduce((sum, it) => sum + it.subtotal, 0);

      const isValidMethod =
        input.paymentMethod === 'cash' ||
        input.paymentMethod === 'qris' ||
        input.paymentMethod === 'transfer';

      try {
        const docPayload: Record<string, unknown> = {
          ownerId: user.uid,
          sheetId: input.sheetId,
          areaId: input.areaId,
          areaName: sanitizeStr(input.areaName, BLUEPRINT_LIMITS.AREA_NAME_MAX),
          customerName:
            sanitizeStr(
              input.customerName,
              BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX
            ) || 'Pelanggan',
          items: cleanItems,
          notes: sanitizeStr(input.notes, BLUEPRINT_LIMITS.NOTES_MAX),
          isPaid: Boolean(input.isPaid),
          isProcessed: Boolean(input.isProcessed ?? false),
          source: 'manual',
          totalAmount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (input.isPaid && isValidMethod && input.paymentMethod) {
          docPayload.paymentMethod = input.paymentMethod;
        }
        await setDoc(doc(db, 'users', user.uid, 'orders', id), docPayload);
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const updateOrder = useCallback(
    async (orderId: string, input: OrderInput) => {
      if (!user) return;
      const path = `users/${user.uid}/orders/${orderId}`;
      const cleanItems = input.items
        .slice(0, BLUEPRINT_LIMITS.ORDER_ITEMS_MAX)
        .map((it) => {
          const qty = Math.max(1, sanitizeNonNegNumber(it.qty));
          const unitPrice = sanitizeNonNegNumber(it.unitPrice);
          return {
            ...it,
            qty,
            unitPrice,
            subtotal: qty * unitPrice,
          };
        });
      const totalAmount = cleanItems.reduce((sum, it) => sum + it.subtotal, 0);
      const isValidMethod =
        input.paymentMethod === 'cash' ||
        input.paymentMethod === 'qris' ||
        input.paymentMethod === 'transfer';

      try {
        const updatePayload: Record<string, unknown> = {
          sheetId: input.sheetId,
          areaId: input.areaId,
          areaName: sanitizeStr(input.areaName, BLUEPRINT_LIMITS.AREA_NAME_MAX),
          customerName:
            sanitizeStr(
              input.customerName,
              BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX
            ) || 'Pelanggan',
          items: cleanItems,
          notes: sanitizeStr(input.notes, BLUEPRINT_LIMITS.NOTES_MAX),
          isPaid: Boolean(input.isPaid),
          totalAmount,
          updatedAt: serverTimestamp(),
        };
        if (input.isPaid && isValidMethod && input.paymentMethod) {
          updatePayload.paymentMethod = input.paymentMethod;
        }
        if (input.isProcessed !== undefined) {
          updatePayload.isProcessed = Boolean(input.isProcessed);
        }
        await updateDoc(doc(db, 'users', user.uid, 'orders', orderId), updatePayload);
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const toggleOrderPaid = useCallback(
    async (
      orderId: string,
      isPaid: boolean,
      paymentMethod?: PaymentMethod
    ) => {
      if (!user) return;
      const path = `users/${user.uid}/orders/${orderId}`;
      const isValidMethod =
        paymentMethod === 'cash' ||
        paymentMethod === 'qris' ||
        paymentMethod === 'transfer';
      const payload: Record<string, unknown> = {
        isPaid: Boolean(isPaid),
        updatedAt: serverTimestamp(),
      };
      if (isPaid && isValidMethod && paymentMethod) {
        payload.paymentMethod = paymentMethod;
      }
      try {
        await updateDoc(doc(db, 'users', user.uid, 'orders', orderId), payload);
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const toggleOrderProcessed = useCallback(
    async (orderId: string, nextProcessed: boolean) => {
      if (!user) return;
      const targetOrder = orders.find((o) => o.id === orderId);
      if (!targetOrder) return;
      const currentlyProcessed = Boolean(targetOrder.isProcessed);
      if (currentlyProcessed === nextProcessed) return;

      const curStockAci = sanitizeNonNegNumber(store?.stockAci ?? 0);
      const curStockWalik = sanitizeNonNegNumber(store?.stockWalik ?? 0);
      const curStockSeuhah = sanitizeNonNegNumber(store?.stockSeuhah ?? 0);

      const batch = writeBatch(db);
      const orderRef = doc(db, 'users', user.uid, 'orders', orderId);
      const userRef = doc(db, 'users', user.uid);

      if (nextProcessed) {
        const usage = computeOrderTahuUsage(targetOrder, menuItems);
        const deductedAci = Math.min(curStockAci, usage.aci);
        const deductedWalik = Math.min(curStockWalik, usage.walik);
        const deductedSeuhah = Math.min(curStockSeuhah, usage.seuhah);

        const menuUsage = computeOrderMenuStockUsage(targetOrder, menuItems);
        const deductedMenuStocks: Record<string, number> = {};

        for (const [menuId, needed] of Object.entries(menuUsage)) {
          const targetMenu = menuItems.find((m) => m.id === menuId);
          if (!targetMenu || needed <= 0) continue;
          const curQty = sanitizeNonNegNumber(targetMenu.stockQty ?? 0);
          const deductedQty = Math.min(curQty, needed);
          if (deductedQty > 0) {
            deductedMenuStocks[menuId] = deductedQty;
            batch.update(doc(db, 'users', user.uid, 'menuItems', menuId), {
              stockQty: Math.max(0, curQty - deductedQty),
              updatedAt: serverTimestamp(),
            });
          }
        }

        batch.update(orderRef, {
          isProcessed: true,
          deductedAci,
          deductedWalik,
          deductedSeuhah,
          deductedMenuStocks,
          updatedAt: serverTimestamp(),
        });

        batch.update(userRef, {
          stockAci: Math.max(0, curStockAci - deductedAci),
          stockWalik: Math.max(0, curStockWalik - deductedWalik),
          stockSeuhah: Math.max(0, curStockSeuhah - deductedSeuhah),
          updatedAt: serverTimestamp(),
        });
      } else {
        const restoreAci = sanitizeNonNegNumber(targetOrder.deductedAci ?? 0);
        const restoreWalik = sanitizeNonNegNumber(targetOrder.deductedWalik ?? 0);
        const restoreSeuhah = sanitizeNonNegNumber(targetOrder.deductedSeuhah ?? 0);

        const prevDeductedMenus = targetOrder.deductedMenuStocks || {};
        for (const [menuId, restoreQty] of Object.entries(prevDeductedMenus)) {
          const targetMenu = menuItems.find((m) => m.id === menuId);
          const safeRestore = sanitizeNonNegNumber(restoreQty ?? 0);
          if (!targetMenu || safeRestore <= 0) continue;
          const curQty = sanitizeNonNegNumber(targetMenu.stockQty ?? 0);
          batch.update(doc(db, 'users', user.uid, 'menuItems', menuId), {
            stockQty: Math.min(1000000, curQty + safeRestore),
            updatedAt: serverTimestamp(),
          });
        }

        batch.update(orderRef, {
          isProcessed: false,
          deductedAci: 0,
          deductedWalik: 0,
          deductedSeuhah: 0,
          deductedMenuStocks: {},
          updatedAt: serverTimestamp(),
        });

        batch.update(userRef, {
          stockAci: Math.min(1000000, curStockAci + restoreAci),
          stockWalik: Math.min(1000000, curStockWalik + restoreWalik),
          stockSeuhah: Math.min(1000000, curStockSeuhah + restoreSeuhah),
          updatedAt: serverTimestamp(),
        });
      }

      const path = `users/${user.uid}/orders/${orderId}`;
      try {
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, orders, store, menuItems]
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/orders/${orderId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'orders', orderId));
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const createExpense = useCallback(
    async (input: ExpenseInput) => {
      if (!user) return;
      const id = createSafeId('exp');
      const path = `users/${user.uid}/expenses/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'expenses', id), {
          ownerId: user.uid,
          sheetId: input.sheetId,
          name:
            sanitizeStr(input.name, BLUEPRINT_LIMITS.EXPENSE_NAME_MAX) ||
            'Bahan',
          unitNote: sanitizeStr(input.unitNote, BLUEPRINT_LIMITS.UNIT_NOTE_MAX),
          amount: sanitizeNonNegNumber(input.amount),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const updateExpense = useCallback(
    async (expenseId: string, input: Omit<ExpenseInput, 'sheetId'>) => {
      if (!user) return;
      const path = `users/${user.uid}/expenses/${expenseId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'expenses', expenseId), {
          name:
            sanitizeStr(input.name, BLUEPRINT_LIMITS.EXPENSE_NAME_MAX) ||
            'Bahan',
          unitNote: sanitizeStr(input.unitNote, BLUEPRINT_LIMITS.UNIT_NOTE_MAX),
          amount: sanitizeNonNegNumber(input.amount),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/expenses/${expenseId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'expenses', expenseId));
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const seedBasicIngredientsForSheet = useCallback(
    async (sheetId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/expenses`;
      try {
        const batch = writeBatch(db);
        for (const ing of DEFAULT_INGREDIENT_TEMPLATES) {
          const id = createSafeId('exp');
          batch.set(doc(db, 'users', user.uid, 'expenses', id), {
            ownerId: user.uid,
            sheetId,
            name: ing.name,
            unitNote: ing.unitNote,
            amount: ing.amount,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const copyExpensesFromSheet = useCallback(
    async (fromSheetId: string, toSheetId: string) => {
      if (!user) return;
      const source = expenses.filter((e) => e.sheetId === fromSheetId);
      if (source.length === 0) return;
      const path = `users/${user.uid}/expenses`;
      try {
        const batch = writeBatch(db);
        for (const exp of source) {
          const id = createSafeId('exp');
          batch.set(doc(db, 'users', user.uid, 'expenses', id), {
            ownerId: user.uid,
            sheetId: toSheetId,
            name: sanitizeStr(exp.name, BLUEPRINT_LIMITS.EXPENSE_NAME_MAX),
            unitNote: sanitizeStr(exp.unitNote, BLUEPRINT_LIMITS.UNIT_NOTE_MAX),
            amount: sanitizeNonNegNumber(exp.amount),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, expenses]
  );

  const createOperationalExpense = useCallback(
    async (input: OperationalExpenseInput) => {
      if (!user) return;
      const id = createSafeId('opex');
      const path = `users/${user.uid}/operationalExpenses/${id}`;
      const validCategories: OperationalExpenseCategory[] = [
        'listrik_air',
        'sewa',
        'gaji',
        'transport',
        'operasional',
        'lainnya',
      ];
      const safeCategory = validCategories.includes(input.category)
        ? input.category
        : 'lainnya';
      const todayIso = new Date().toLocaleDateString('en-CA');
      const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)
        ? input.expenseDate
        : todayIso;
      const safeSheetId =
        (input.sheetId && sheets.some((s) => s.id === input.sheetId)
          ? input.sheetId
          : activeSheetId || sheets[0]?.id) || '';
      if (!safeSheetId) return;

      try {
        await setDoc(doc(db, 'users', user.uid, 'operationalExpenses', id), {
          ownerId: user.uid,
          sheetId: safeSheetId,
          title:
            sanitizeStr(input.title, BLUEPRINT_LIMITS.EXPENSE_NAME_MAX) ||
            'Pengeluaran',
          category: safeCategory,
          amount: Math.min(1000000000, sanitizeNonNegNumber(input.amount)),
          expenseDate: safeDate,
          notes: sanitizeStr(input.notes, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        reportFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, sheets, activeSheetId]
  );

  const updateOperationalExpense = useCallback(
    async (expenseId: string, input: OperationalExpenseInput) => {
      if (!user) return;
      const path = `users/${user.uid}/operationalExpenses/${expenseId}`;
      const validCategories: OperationalExpenseCategory[] = [
        'listrik_air',
        'sewa',
        'gaji',
        'transport',
        'operasional',
        'lainnya',
      ];
      const safeCategory = validCategories.includes(input.category)
        ? input.category
        : 'lainnya';
      const todayIso = new Date().toLocaleDateString('en-CA');
      const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)
        ? input.expenseDate
        : todayIso;
      const safeSheetId =
        (input.sheetId && sheets.some((s) => s.id === input.sheetId)
          ? input.sheetId
          : activeSheetId || sheets[0]?.id) || '';
      if (!safeSheetId) return;

      try {
        await updateDoc(
          doc(db, 'users', user.uid, 'operationalExpenses', expenseId),
          {
            sheetId: safeSheetId,
            title:
              sanitizeStr(input.title, BLUEPRINT_LIMITS.EXPENSE_NAME_MAX) ||
              'Pengeluaran',
            category: safeCategory,
            amount: Math.min(1000000000, sanitizeNonNegNumber(input.amount)),
            expenseDate: safeDate,
            notes: sanitizeStr(input.notes, 200),
            updatedAt: serverTimestamp(),
          }
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, sheets, activeSheetId]
  );

  const deleteOperationalExpense = useCallback(
    async (expenseId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/operationalExpenses/${expenseId}`;
      try {
        await deleteDoc(
          doc(db, 'users', user.uid, 'operationalExpenses', expenseId)
        );
      } catch (err) {
        reportFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      isEmailVerified,
      authReady,
      dataReady,
      store,
      sheets,
      areas,
      menuCategories,
      menuItems,
      orders,
      expenses,
      operationalExpenses,
      activeSheetId,
      setActiveSheetId,
      quotaError,
      dismissQuotaError,
      incomingNotifications,
      dismissIncomingNotification,
      clearIncomingNotifications,
      bellNotifications,
      unreadBellCount,
      markBellNotificationRead,
      markAllBellNotificationsRead,
      clearBellNotifications,
      popupNotifPermission,
      popupNotifEnabled,
      fcmPushStatus,
      setPopupNotifEnabled,
      requestOrderNotificationPermission,
      sendTestOrderNotification,
      loginWithGoogle,
      loginWithEmail,
      registerEmailAccount,
      resendEmailVerification,
      refreshEmailVerification,
      sendPasswordReset,
      logout,
      updateStoreBranding,
      updateTahuStock,
      updateTahuPongPackConfig,
      batchUpdateMenuStocks,
      updateMenuCategories,
      renameMenuCategory,
      deleteMenuCategory,
      updatePublicOrderSettings,
      syncPublicStorefront,
      createSheet,
      renameSheet,
      deleteSheet,
      createArea,
      renameArea,
      deleteArea,
      createMenuItem,
      updateMenuItem,
      quickUpdateMenuVisibility,
      toggleMenuCustomerLink,
      deleteMenuItem,
      seedMissingTahuMenus,
      createOrder,
      updateOrder,
      toggleOrderPaid,
      toggleOrderProcessed,
      deleteOrder,
      createExpense,
      updateExpense,
      deleteExpense,
      seedBasicIngredientsForSheet,
      copyExpensesFromSheet,
      createOperationalExpense,
      updateOperationalExpense,
      deleteOperationalExpense,
    }),
    [
      user,
      isEmailVerified,
      authReady,
      dataReady,
      store,
      sheets,
      areas,
      menuCategories,
      menuItems,
      orders,
      expenses,
      operationalExpenses,
      activeSheetId,
      quotaError,
      dismissQuotaError,
      incomingNotifications,
      dismissIncomingNotification,
      clearIncomingNotifications,
      bellNotifications,
      unreadBellCount,
      markBellNotificationRead,
      markAllBellNotificationsRead,
      clearBellNotifications,
      popupNotifPermission,
      popupNotifEnabled,
      fcmPushStatus,
      setPopupNotifEnabled,
      requestOrderNotificationPermission,
      sendTestOrderNotification,
      loginWithGoogle,
      loginWithEmail,
      registerEmailAccount,
      resendEmailVerification,
      refreshEmailVerification,
      sendPasswordReset,
      logout,
      updateStoreBranding,
      updateTahuStock,
      updateTahuPongPackConfig,
      batchUpdateMenuStocks,
      updateMenuCategories,
      renameMenuCategory,
      deleteMenuCategory,
      updatePublicOrderSettings,
      syncPublicStorefront,
      createSheet,
      renameSheet,
      deleteSheet,
      createArea,
      renameArea,
      deleteArea,
      createMenuItem,
      updateMenuItem,
      quickUpdateMenuVisibility,
      toggleMenuCustomerLink,
      deleteMenuItem,
      seedMissingTahuMenus,
      createOrder,
      updateOrder,
      toggleOrderPaid,
      toggleOrderProcessed,
      deleteOrder,
      createExpense,
      updateExpense,
      deleteExpense,
      seedBasicIngredientsForSheet,
      copyExpensesFromSheet,
      createOperationalExpense,
      updateOperationalExpense,
      deleteOperationalExpense,
    ]
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within StoreProvider');
  }
  return ctx;
}
