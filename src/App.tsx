import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  Calculator,
  ChevronDown,
  ClipboardList,
  Package,
  Plus,
  Settings,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { CustomerOrderView } from './components/CustomerOrderView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpensesView } from './components/ExpensesView';
import { FoodImage } from './components/FoodImage';
import { IngredientsView } from './components/IngredientsView';
import { LoginScreen } from './components/LoginScreen';
import { MenuView } from './components/MenuView';
import { OrderFormModal } from './components/OrderFormModal';
import { OrdersView } from './components/OrdersView';
import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAInstallButton,
} from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { TahuStockView } from './components/TahuStockView';
import { StoreProvider, useStore } from './context/StoreContext';
import { DEFAULT_LOGO_URL } from './data/defaults';
import type { AppTab } from './types/mputpos';
import { formatRp } from './utils/format';

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'orders', label: 'Pesanan', icon: ClipboardList },
  { id: 'dashboard', label: 'Laporan', icon: BarChart3 },
  { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
];

const BRAND_MENU_ITEMS: {
  id: AppTab;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'orders',
    label: 'Pesanan',
    description: 'Daftar order & status bayar',
    icon: ClipboardList,
  },
  {
    id: 'expenses',
    label: 'Pengeluaran',
    description: 'Listrik, sewa, gaji & operasional',
    icon: Wallet,
  },
  {
    id: 'ingredients',
    label: 'Modal & Bahan',
    description: 'List harga terigu, sagu, tahu & ayam',
    icon: Package,
  },
  {
    id: 'tahu_stock',
    label: 'Stok & Tahu Pong',
    description: 'Stok tahu, belanja pong & stok dessert',
    icon: Calculator,
  },
  {
    id: 'dashboard',
    label: 'Laporan',
    description: 'Omset, modal, pengeluaran & laba',
    icon: BarChart3,
  },
  {
    id: 'menu',
    label: 'Menu',
    description: 'Daftar menu, harga & takaran',
    icon: UtensilsCrossed,
  },
  {
    id: 'settings',
    label: 'Pengaturan',
    description: 'Toko, sheet, area & akun',
    icon: Settings,
  },
];

const AppShell: React.FC = () => {
  const {
    user,
    isEmailVerified,
    authReady,
    dataReady,
    store,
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
    requestOrderNotificationPermission,
    setActiveSheetId,
  } = useStore();
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window === 'undefined') return 'orders';
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (
      tab === 'orders' ||
      tab === 'dashboard' ||
      tab === 'menu' ||
      tab === 'settings' ||
      tab === 'expenses' ||
      tab === 'tahu_stock' ||
      tab === 'ingredients'
    ) {
      return tab;
    }
    return 'orders';
  });
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [quickOrderModalOpen, setQuickOrderModalOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const handleRequestBrowserNotifications = async () => {
    const result = await requestOrderNotificationPermission();
    setNotifPermission(result);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-orange-100 animate-pulse" />
          <p className="text-sm font-semibold text-slate-600">
            Menyiapkan MputPos...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !isEmailVerified) {
    return <LoginScreen />;
  }

  const brandName = store?.storeName || 'MputPos';
  const brandLogo = store?.logoUrl || DEFAULT_LOGO_URL;

  const leftMobileNav = NAV_ITEMS.slice(0, 2);
  const rightMobileNav = NAV_ITEMS.slice(2, 4);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <OfflineIndicator />

      {/* Compact Sticky Top Bar (56px) */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="relative mx-auto flex h-full max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          {/* Zone 1: Brand Logo & Dropdown Menu Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setBrandMenuOpen((v) => !v)}
              aria-expanded={brandMenuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 min-h-[40px] rounded-xl pr-1.5 hover:bg-slate-50 transition-colors"
            >
              <FoodImage
                src={brandLogo}
                alt={brandName}
                className="h-8 w-8 rounded-xl border border-slate-200"
              />
              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
                {brandName}
              </span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${
                  brandMenuOpen ? 'rotate-180 text-orange-600' : ''
                }`}
              />
            </button>

            {brandMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setBrandMenuOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute left-0 top-12 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                >
                  <div className="flex items-center gap-2.5 border-b border-slate-100 px-3 py-2.5 mb-1.5">
                    <FoodImage
                      src={brandLogo}
                      alt={brandName}
                      className="h-9 w-9 rounded-xl border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-extrabold text-slate-900 truncate">
                        {brandName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {user.email || 'Menu Aplikasi'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    {BRAND_MENU_ITEMS.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      const isExpense = item.id === 'expenses';
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActiveTab(item.id);
                            setBrandMenuOpen(false);
                          }}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            active
                              ? isExpense
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-orange-50 text-orange-700'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              active
                                ? isExpense
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-orange-600 text-white'
                                : isExpense
                                  ? 'bg-amber-50 text-amber-600'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold leading-tight">
                              {item.label}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {item.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Zone 2: Desktop Navigation Links */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center gap-7"
          >
            {BRAND_MENU_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-orange-600'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-orange-600" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Notification Bell + PWA + Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />

            {/* Notification Bell Inbox for Customer-Link Orders */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setBellOpen((v) => !v);
                  setBrandMenuOpen(false);
                }}
                aria-expanded={bellOpen}
                aria-label="Pesanan dari Link Pelanggan"
                title="Notifikasi Pesanan Link Pelanggan"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                  unreadBellCount > 0
                    ? 'border-orange-300 bg-orange-50 text-orange-600 hover:bg-orange-100'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Bell className="h-4 w-4" />
                {unreadBellCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-extrabold text-white ring-2 ring-white">
                    {unreadBellCount > 9 ? '9+' : unreadBellCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setBellOpen(false)}
                  />
                  <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-11 z-50 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 bg-slate-50/70">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-extrabold text-slate-900">
                          Pesanan Link Pelanggan
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {unreadBellCount > 0
                            ? `${unreadBellCount} pesanan belum dibuka`
                            : 'Semua pesanan masuk sudah dilihat'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {unreadBellCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllBellNotificationsRead}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                          >
                            Tandai Dibaca
                          </button>
                        )}
                        {bellNotifications.length > 0 && (
                          <button
                            type="button"
                            onClick={clearBellNotifications}
                            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {bellNotifications.length === 0 ? (
                        <div className="px-4 py-8 text-center space-y-1.5">
                          <Bell className="mx-auto h-6 w-6 text-slate-300" />
                          <p className="text-xs font-semibold text-slate-600">
                            Belum ada pesanan masuk dari link pelanggan
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Pesanan baru dari link pelanggan otomatis muncul di sini.
                          </p>
                        </div>
                      ) : (
                        bellNotifications.map((notif) => {
                          const timeStr = new Date(
                            notif.createdAtMs
                          ).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          });
                          return (
                            <button
                              key={notif.id}
                              type="button"
                              onClick={() => {
                                if (notif.sheetId) {
                                  setActiveSheetId(notif.sheetId);
                                }
                                setActiveTab('orders');
                                markBellNotificationRead(notif.id);
                                dismissIncomingNotification(notif.id);
                                setBellOpen(false);
                              }}
                              className={`w-full px-4 py-3 text-left transition-colors hover:bg-orange-50/50 flex items-start gap-2.5 ${
                                !notif.isRead ? 'bg-orange-50/40' : 'bg-white'
                              }`}
                            >
                              <span
                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                  !notif.isRead
                                    ? 'bg-orange-600'
                                    : 'bg-slate-300'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-extrabold text-slate-900 truncate">
                                    {notif.customerName}
                                  </p>
                                  <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0">
                                    {timeStr}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 truncate mt-0.5">
                                  {notif.itemSummary}
                                </p>
                                <div className="mt-1 flex items-center justify-between gap-2">
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                    {notif.areaName}
                                  </span>
                                  <span className="font-mono text-xs font-extrabold text-orange-600 tabular-nums">
                                    {formatRp(notif.totalAmount)}
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {notifPermission !== 'granted' && (
                      <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600">
                          Ingin muncul popup di layar HP?
                        </span>
                        <button
                          type="button"
                          onClick={handleRequestBrowserNotifications}
                          className="rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-700 shrink-0"
                        >
                          Aktifkan
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100"
              title="Akun & Pengaturan"
              aria-label="Akun & Pengaturan"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Profil'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xs font-bold text-slate-700">
                  {(user.displayName || 'M')[0]}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Incoming Customer Order Notifications */}
      {incomingNotifications.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-16 left-3 right-3 sm:left-auto sm:right-5 sm:w-[390px] z-50 space-y-2"
        >
          {incomingNotifications.map((notif) => (
            <div
              key={notif.id}
              className="rounded-2xl border-2 border-orange-500 bg-white p-3.5 shadow-2xl shadow-orange-900/15 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white animate-pulse">
                    <BellRing className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-orange-700">
                        Pesanan Masuk!
                      </span>
                      <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 border border-orange-200">
                        {notif.areaName}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                      {notif.customerName}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      {notif.itemSummary}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissIncomingNotification(notif.id)}
                  aria-label="Tutup notifikasi pesanan"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                  {formatRp(notif.totalAmount)}
                </span>
                <div className="flex items-center gap-1.5">
                  {notifPermission === 'default' && (
                    <button
                      type="button"
                      onClick={handleRequestBrowserNotifications}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 min-h-[34px]"
                    >
                      Izinkan Notif HP
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (notif.sheetId) setActiveSheetId(notif.sheetId);
                      setActiveTab('orders');
                      markBellNotificationRead(notif.id);
                      dismissIncomingNotification(notif.id);
                    }}
                    className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-700 min-h-[34px]"
                  >
                    Lihat Pesanan
                  </button>
                </div>
              </div>
            </div>
          ))}

          {incomingNotifications.length > 1 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearIncomingNotifications}
                className="rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-600 shadow-sm hover:bg-slate-50"
              >
                Tutup Semua ({incomingNotifications.length})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Scrollable Content */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-4 pb-28 md:pb-10">
        <PWAInstallBanner />
        {quotaError && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Kuota Tulis Harian Database Penuh</p>
                <p className="text-amber-900 leading-relaxed">
                  {quotaError} Data yang sudah tersimpan tetap bisa dilihat,
                  namun penambahan/perubahan data baru sementara tertahan hingga
                  kuota reset keesokan harinya.{' '}
                  <a
                    href="https://firebase.google.com/pricing#cloud-firestore"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold underline"
                  >
                    Info Kuota Firestore
                  </a>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissQuotaError}
              aria-label="Tutup peringatan kuota"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {!dataReady ? (
          <div className="space-y-4">
            <div className="h-12 w-full rounded-2xl bg-slate-200/70 animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
              <div className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
              <div className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'orders' && <OrdersView />}
            {activeTab === 'dashboard' && (
              <DashboardView
                onOpenExpenses={() => setActiveTab('expenses')}
                onOpenIngredients={() => setActiveTab('ingredients')}
              />
            )}
            {activeTab === 'expenses' && (
              <ExpensesView onBack={() => setActiveTab('orders')} />
            )}
            {activeTab === 'ingredients' && (
              <IngredientsView onBack={() => setActiveTab('orders')} />
            )}
            {activeTab === 'tahu_stock' && (
              <TahuStockView onBack={() => setActiveTab('orders')} />
            )}
            {activeTab === 'menu' && <MenuView />}
            {activeTab === 'settings' && <SettingsView />}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar with Center Floating "+ Tambah Pesanan" Button */}
      <nav
        aria-label="Navigasi HP"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-[62px] items-center">
          {leftMobileNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] transition-colors ${
                  active ? 'text-orange-600' : 'text-slate-500'
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
                />
                <span className="text-[10px] font-bold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}

          {/* Center Raised Add Order Button */}
          <div className="flex flex-col items-center justify-center h-full">
            <button
              type="button"
              onClick={() => setQuickOrderModalOpen(true)}
              disabled={!dataReady}
              aria-label="Catat Pesanan Baru"
              className="-mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-orange-600 text-white shadow-lg shadow-orange-600/30 ring-4 ring-white hover:bg-orange-700 active:scale-95 transition-all disabled:opacity-60"
            >
              <Plus className="h-6 w-6 stroke-[2.6]" />
            </button>
            <span className="mt-0.5 text-[10px] font-bold tracking-tight text-orange-600 whitespace-nowrap">
              Tambah
            </span>
          </div>

          {rightMobileNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] transition-colors ${
                  active ? 'text-orange-600' : 'text-slate-500'
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
                />
                <span className="text-[10px] font-bold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Global Order Form Modal triggered by Center Bottom Button */}
      {dataReady && (
        <OrderFormModal
          isOpen={quickOrderModalOpen}
          editingOrder={null}
          onClose={() => setQuickOrderModalOpen(false)}
        />
      )}
    </div>
  );
};

function getPublicOrderParams(): {
  storeId: string | null;
  areaId: string | null;
} {
  if (typeof window === 'undefined') return { storeId: null, areaId: null };
  const params = new URLSearchParams(window.location.search);
  const storeId = params.get('pesan') || params.get('order');
  const areaId = params.get('area');
  return {
    storeId: storeId && storeId.trim() ? storeId.trim() : null,
    areaId: areaId && areaId.trim() ? areaId.trim() : null,
  };
}

export default function App() {
  const { storeId: publicStoreId, areaId: publicAreaId } =
    getPublicOrderParams();

  if (publicStoreId) {
    return (
      <ErrorBoundary>
        <CustomerOrderView
          storeId={publicStoreId}
          fixedAreaId={publicAreaId}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
