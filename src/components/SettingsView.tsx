import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Camera,
  Check,
  ChevronDown,
  Cloud,
  Eye,
  EyeOff,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sheet as SheetIcon,
  SlidersHorizontal,
  Smartphone,
  Store,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { DEFAULT_LOGO_URL } from '../data/defaults';
import type { MenuAddon, MenuItem } from '../types/mputpos';
import { compressImageFromFile, formatRp } from '../utils/format';
import { resolveMenuCategory } from '../utils/tahuStock';
import { FoodImage } from './FoodImage';
import { PWAInstallCard } from './PWAInstallButton';

export const SettingsView: React.FC = () => {
  const {
    user,
    store,
    sheets,
    areas,
    menuCategories,
    menuItems,
    updateStoreBranding,
    quickUpdateMenuVisibility,
    popupNotifPermission,
    popupNotifEnabled,
    fcmPushStatus,
    setPopupNotifEnabled,
    requestOrderNotificationPermission,
    sendTestOrderNotification,
    createSheet,
    renameSheet,
    deleteSheet,
    createArea,
    renameArea,
    deleteArea,
    logout,
  } = useStore();

  const [storeName, setStoreName] = useState(store?.storeName || 'MputPos');
  const [logoUrl, setLogoUrl] = useState(store?.logoUrl || DEFAULT_LOGO_URL);
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandSavedMsg, setBrandSavedMsg] = useState('');

  // Sheets management
  const [newSheetName, setNewSheetName] = useState('');
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [editSheetName, setEditSheetName] = useState('');
  const [confirmDeleteSheetId, setConfirmDeleteSheetId] = useState<string | null>(null);

  // Areas management
  const [newAreaName, setNewAreaName] = useState('');
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [editAreaName, setEditAreaName] = useState('');
  const [confirmDeleteAreaId, setConfirmDeleteAreaId] = useState<string | null>(null);

  // Photo-free quick menu & add-on manager
  const [quickMenuSearch, setQuickMenuSearch] = useState('');
  const [quickMenuCategory, setQuickMenuCategory] = useState('ALL');
  const [updatingMenuId, setUpdatingMenuId] = useState<string | null>(null);

  // Filter-style collapsible sections (all closed by default)
  const [openSections, setOpenSections] = useState<{
    sheets: boolean;
    areas: boolean;
    quickMenu: boolean;
    branding: boolean;
    notifications: boolean;
    appAccount: boolean;
  }>({
    sheets: false,
    areas: false,
    quickMenu: false,
    branding: false,
    notifications: false,
    appAccount: false,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Notification feedback state (permission & enabled state persisted in StoreContext)
  const [notifFeedback, setNotifFeedback] = useState('');

  useEffect(() => {
    if (store) {
      setStoreName(store.storeName || 'MputPos');
      setLogoUrl(store.logoUrl || DEFAULT_LOGO_URL);
    }
  }, [store]);

  const filteredQuickMenus = useMemo(() => {
    const q = quickMenuSearch.trim().toLowerCase();
    return menuItems.filter((m) => {
      const cat = resolveMenuCategory(m, menuCategories);
      if (quickMenuCategory !== 'ALL' && cat !== quickMenuCategory) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (m.addons || []).some((a) => a.name.toLowerCase().includes(q))
      );
    });
  }, [menuItems, menuCategories, quickMenuCategory, quickMenuSearch]);

  const handleToggleMenuActive = async (menu: MenuItem) => {
    setUpdatingMenuId(menu.id);
    try {
      await quickUpdateMenuVisibility(menu.id, {
        isActive: !menu.isActive,
      });
    } finally {
      setUpdatingMenuId(null);
    }
  };

  const handleToggleMenuLink = async (menu: MenuItem) => {
    setUpdatingMenuId(menu.id);
    try {
      const currentlyShown = menu.showInCustomerLink !== false;
      await quickUpdateMenuVisibility(menu.id, {
        showInCustomerLink: !currentlyShown,
      });
    } finally {
      setUpdatingMenuId(null);
    }
  };

  const handleToggleAddonLink = async (menu: MenuItem, addon: MenuAddon) => {
    setUpdatingMenuId(menu.id);
    try {
      const nextAddons = (menu.addons || []).map((a) =>
        a.id === addon.id
          ? { ...a, showInCustomerLink: !(a.showInCustomerLink !== false) }
          : a
      );
      await quickUpdateMenuVisibility(menu.id, {
        addons: nextAddons,
      });
    } finally {
      setUpdatingMenuId(null);
    }
  };

  const handleToggleNotifications = async () => {
    const isCurrentlyActive =
      popupNotifEnabled && popupNotifPermission === 'granted';
    if (isCurrentlyActive) {
      setPopupNotifEnabled(false);
      setNotifFeedback(
        'Notifikasi popup HP dimatikan. Pesanan tetap tercatat di ikon Lonceng.'
      );
      setTimeout(() => setNotifFeedback(''), 4000);
      return;
    }

    if (popupNotifPermission === 'granted') {
      setPopupNotifEnabled(true);
      setNotifFeedback('Notifikasi popup HP diaktifkan!');
      setTimeout(() => setNotifFeedback(''), 3500);
      return;
    }

    const res = await requestOrderNotificationPermission();
    if (res === 'granted') {
      setPopupNotifEnabled(true);
      setNotifFeedback('Notifikasi popup HP diaktifkan!');
      await sendTestOrderNotification();
    } else if (res === 'blocked_iframe') {
      setNotifFeedback(
        'Tidak bisa diaktifkan di tampilan preview. Buka langsung di aplikasi MputPos (APK / Chrome).'
      );
    } else if (res === 'denied') {
      setNotifFeedback(
        'Izin diblokir oleh HP. Buka Pengaturan HP → Aplikasi → MputPos → Notifikasi → Izinkan.'
      );
    } else {
      setNotifFeedback('Perangkat ini tidak mendukung popup notifikasi browser.');
    }
    setTimeout(() => setNotifFeedback(''), 5000);
  };

  const handleTestNotification = async () => {
    const res = await sendTestOrderNotification();
    if (res.serverConfigured && (res.serverSent || 0) > 0) {
      setNotifFeedback(
        'Tes popup lokal & push server (FCM) berhasil dikirim! Notif tetap masuk walau aplikasi ditutup.'
      );
    } else if (res.serverConfigured === false) {
      setNotifFeedback(
        'Tes popup lokal terkirim, tapi server push di Vercel belum siap/terhubung.'
      );
    } else if (res.serverConfigured === true && (res.serverSent || 0) === 0) {
      setNotifFeedback(
        'Tes popup lokal terkirim, tapi HP ini belum terdaftar di server push. Pastikan pakai APK terbaru & coba matikan lalu nyalakan sakelar.'
      );
    } else {
      setNotifFeedback('Tes suara & popup notifikasi telah dikirim.');
    }
    setTimeout(() => setNotifFeedback(''), 5500);
  };

  const handlePickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSavingBrand(true);
    try {
      const compressed = await compressImageFromFile(file, 320, 160000);
      setLogoUrl(compressed);
      await updateStoreBranding(storeName || 'MputPos', compressed);
      setBrandSavedMsg('Logo berhasil diperbarui');
      setTimeout(() => setBrandSavedMsg(''), 2500);
    } finally {
      setSavingBrand(false);
      e.target.value = '';
    }
  };

  const handleSaveBrandName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) return;
    setSavingBrand(true);
    try {
      await updateStoreBranding(storeName.trim(), logoUrl);
      setBrandSavedMsg('Pengaturan toko tersimpan');
      setTimeout(() => setBrandSavedMsg(''), 2500);
    } finally {
      setSavingBrand(false);
    }
  };

  const handleResetLogo = async () => {
    setSavingBrand(true);
    try {
      setLogoUrl(DEFAULT_LOGO_URL);
      await updateStoreBranding(storeName || 'MputPos', DEFAULT_LOGO_URL);
      setBrandSavedMsg('Logo dikembalikan ke bawaan');
      setTimeout(() => setBrandSavedMsg(''), 2500);
    } finally {
      setSavingBrand(false);
    }
  };

  const handleAddSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSheetName.trim()) return;
    await createSheet(newSheetName.trim());
    setNewSheetName('');
  };

  const handleSaveSheetRename = async (sheetId: string) => {
    if (!editSheetName.trim()) return;
    await renameSheet(sheetId, editSheetName.trim());
    setEditingSheetId(null);
  };

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    await createArea(newAreaName.trim());
    setNewAreaName('');
  };

  const handleSaveAreaRename = async (areaId: string) => {
    if (!editAreaName.trim()) return;
    await renameArea(areaId, editAreaName.trim());
    setEditingAreaId(null);
  };

  const isPopupActive = popupNotifEnabled && popupNotifPermission === 'granted';

  const notifBadgeLabel = isPopupActive
    ? 'Aktif'
    : popupNotifPermission === 'blocked_iframe'
      ? 'Preview'
      : popupNotifPermission === 'denied'
        ? 'Diblokir'
        : popupNotifPermission === 'unsupported'
          ? 'Tidak Didukung'
          : 'Nonaktif';

  const notifBadgeClass = isPopupActive
    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
    : popupNotifPermission === 'blocked_iframe'
      ? 'bg-amber-50 text-amber-700 border border-amber-200'
      : popupNotifPermission === 'denied'
        ? 'bg-rose-50 text-rose-700 border border-rose-200'
        : 'bg-slate-100 text-slate-600 border border-slate-200';

  const shownMenuCount = useMemo(
    () => menuItems.filter((m) => m.showInCustomerLink !== false).length,
    [menuItems]
  );

  return (
    <div className="space-y-3">
      <div className="px-1 pb-1">
        <p className="text-xs text-slate-500">
          Ketuk salah satu menu pengaturan di bawah untuk membuka atau menutup pengaturannya.
        </p>
      </div>

      {/* 1. Kelola Sheet Tanggal (Collapsible Filter Style) */}
      <section
        className={`rounded-2xl border bg-white overflow-hidden transition-colors ${
          openSections.sheets
            ? 'border-orange-300 ring-1 ring-orange-100'
            : 'border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSection('sheets')}
          aria-expanded={openSections.sheets}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <SheetIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Kelola Sheet Tanggal
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Pisahkan pesanan berdasarkan tanggal dan ubah namanya kapan saja.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              {sheets.length} sheet
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                openSections.sheets ? 'rotate-180 text-orange-600' : ''
              }`}
            />
          </div>
        </button>

        {openSections.sheets && (
          <div className="border-t border-slate-100">
            <form
              onSubmit={handleAddSheet}
              className="flex gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3"
            >
              <input
                type="text"
                value={newSheetName}
                onChange={(e) => setNewSheetName(e.target.value)}
                placeholder="Tambah sheet baru (misal: Tanggal 13)"
                maxLength={60}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none min-h-[42px]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 min-h-[42px] shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {sheets.map((sheet) => (
                <div
                  key={sheet.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  {editingSheetId === sheet.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="text"
                        value={editSheetName}
                        onChange={(e) => setEditSheetName(e.target.value)}
                        maxLength={60}
                        className="flex-1 rounded-xl border border-orange-400 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:outline-none min-h-[40px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveSheetRename(sheet.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white min-h-[40px]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Simpan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSheetId(null)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 min-h-[40px]"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {sheet.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSheetId(sheet.id);
                            setEditSheetName(sheet.name);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Ubah Nama</span>
                        </button>

                        {sheets.length > 1 &&
                          (confirmDeleteSheetId === sheet.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteSheet(sheet.id);
                                setConfirmDeleteSheetId(null);
                              }}
                              className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white min-h-[36px]"
                            >
                              Yakin Hapus?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSheetId(sheet.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Hapus ${sheet.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ))}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Kelola Filter Area (Collapsible Filter Style) */}
      <section
        className={`rounded-2xl border bg-white overflow-hidden transition-colors ${
          openSections.areas
            ? 'border-orange-300 ring-1 ring-orange-100'
            : 'border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSection('areas')}
          aria-expanded={openSections.areas}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <MapPin className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Kelola Filter Area
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Ubah atau tambah nama area sesuai rute pengiriman Anda.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              {areas.length} area
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                openSections.areas ? 'rotate-180 text-orange-600' : ''
              }`}
            />
          </div>
        </button>

        {openSections.areas && (
          <div className="border-t border-slate-100">
            <form
              onSubmit={handleAddArea}
              className="flex gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3"
            >
              <input
                type="text"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                placeholder="Tambah area baru (misal: Area D / Perumahan)"
                maxLength={50}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none min-h-[42px]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 min-h-[42px] shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {areas.map((area) => (
                <div
                  key={area.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  {editingAreaId === area.id ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="text"
                        value={editAreaName}
                        onChange={(e) => setEditAreaName(e.target.value)}
                        maxLength={50}
                        className="flex-1 rounded-xl border border-orange-400 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:outline-none min-h-[40px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveAreaRename(area.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white min-h-[40px]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Simpan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAreaId(null)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 min-h-[40px]"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {area.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAreaId(area.id);
                            setEditAreaName(area.name);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Ubah Nama</span>
                        </button>

                        {areas.length > 1 &&
                          (confirmDeleteAreaId === area.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteArea(area.id);
                                setConfirmDeleteAreaId(null);
                              }}
                              className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white min-h-[36px]"
                            >
                              Hapus
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAreaId(area.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Hapus ${area.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ))}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Pengaturan Cepat Menu & Add-on (Tanpa Foto) */}
      <section
        className={`rounded-2xl border bg-white overflow-hidden transition-colors ${
          openSections.quickMenu
            ? 'border-orange-300 ring-1 ring-orange-100'
            : 'border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSection('quickMenu')}
          aria-expanded={openSections.quickMenu}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Pengaturan Cepat Menu &amp; Add-on (Tanpa Foto)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Atur ketersediaan menu serta tampil/sembunyi menu &amp; add-on di link pelanggan.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              {shownMenuCount}/{menuItems.length} link
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                openSections.quickMenu ? 'rotate-180 text-orange-600' : ''
              }`}
            />
          </div>
        </button>

        {openSections.quickMenu && (
          <div className="border-t border-slate-100">
            <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={quickMenuSearch}
                  onChange={(e) => setQuickMenuSearch(e.target.value)}
                  placeholder="Cari nama menu atau add-on..."
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-medium text-slate-900 focus:border-orange-500 focus:outline-none min-h-[38px]"
                />
              </div>

              {menuCategories.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setQuickMenuCategory('ALL')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      quickMenuCategory === 'ALL'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Semua ({menuItems.length})
                  </button>
                  {menuCategories.map((cat) => {
                    const count = menuItems.filter(
                      (m) => resolveMenuCategory(m, menuCategories) === cat
                    ).length;
                    if (count === 0) return null;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setQuickMenuCategory(cat)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                          quickMenuCategory === cat
                            ? 'bg-orange-600 text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {cat} ({count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {filteredQuickMenus.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada menu yang cocok dengan filter ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredQuickMenus.map((menu) => {
                  const category = resolveMenuCategory(menu, menuCategories);
                  const shownInLink = menu.showInCustomerLink !== false;
                  const isBusy = updatingMenuId === menu.id;
                  const addons = menu.addons || [];

                  return (
                    <div
                      key={menu.id}
                      className={`px-5 py-3.5 space-y-2.5 transition-colors ${
                        !menu.isActive ? 'bg-slate-50/70' : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900">
                              {menu.name}
                            </p>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {category}
                            </span>
                            <span className="font-mono text-xs font-semibold text-orange-600 tabular-nums">
                              {formatRp(menu.basePrice)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleMenuActive(menu)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition-colors min-h-[36px] disabled:opacity-60 ${
                              menu.isActive
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                menu.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                            />
                            <span>{menu.isActive ? 'Tersedia' : 'Habis'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleMenuLink(menu)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition-colors min-h-[36px] disabled:opacity-60 ${
                              shownInLink
                                ? 'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100'
                                : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {shownInLink ? (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Tampil di Link</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                <span>Sembunyi di Link</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {addons.length > 0 && (
                        <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 space-y-1.5">
                          <p className="text-[11px] font-bold text-slate-500">
                            Add-on di Link Pelanggan ({addons.filter((a) => a.showInCustomerLink !== false).length}/{addons.length} tampil):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {addons.map((addon) => {
                              const addonShown = addon.showInCustomerLink !== false;
                              return (
                                <button
                                  key={addon.id}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleToggleAddonLink(menu, addon)}
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition-colors min-h-[32px] disabled:opacity-60 ${
                                    addonShown
                                      ? 'border-emerald-200 bg-white text-slate-800 hover:bg-emerald-50'
                                      : 'border-slate-200 bg-slate-100 text-slate-400 line-through hover:bg-slate-200'
                                  }`}
                                  title={
                                    addonShown
                                      ? 'Klik untuk sembunyikan add-on ini di link pelanggan'
                                      : 'Klik untuk tampilkan add-on ini di link pelanggan'
                                  }
                                >
                                  {addonShown ? (
                                    <Eye className="h-3 w-3 text-emerald-600 shrink-0" />
                                  ) : (
                                    <EyeOff className="h-3 w-3 text-slate-400 shrink-0" />
                                  )}
                                  <span>{addon.name}</span>
                                  {addon.price > 0 && (
                                    <span className="font-mono text-[10px] opacity-75">
                                      +{formatRp(addon.price)}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Logo & Nama Aplikasi */}
      <section
        className={`rounded-2xl border bg-white overflow-hidden transition-colors ${
          openSections.branding
            ? 'border-orange-300 ring-1 ring-orange-100'
            : 'border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSection('branding')}
          aria-expanded={openSections.branding}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Store className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Logo &amp; Nama Aplikasi
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Ganti logo dan nama toko MputPos dari album foto di HP Anda.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 max-w-[120px] truncate">
              {storeName || 'MputPos'}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                openSections.branding ? 'rotate-180 text-orange-600' : ''
              }`}
            />
          </div>
        </button>

        {openSections.branding && (
          <div className="border-t border-slate-100 p-5 space-y-4">
            <div className="flex items-center gap-4">
              <FoodImage
                src={logoUrl}
                alt="Logo MputPos"
                className="h-16 w-16 shrink-0 rounded-2xl border border-slate-200"
              />
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 min-h-[40px]">
                  <Camera className="h-4 w-4" />
                  <span>Pilih Logo dari Album</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePickLogo}
                    className="hidden"
                  />
                </label>

                {logoUrl !== DEFAULT_LOGO_URL && (
                  <button
                    type="button"
                    onClick={handleResetLogo}
                    disabled={savingBrand}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[40px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveBrandName} className="space-y-2.5 pt-1">
              <label className="block text-xs font-semibold text-slate-700">
                Nama Aplikasi / Usaha
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  maxLength={80}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
                />
                <button
                  type="submit"
                  disabled={savingBrand}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 min-h-[42px]"
                >
                  Simpan
                </button>
              </div>
              {brandSavedMsg && (
                <p className="text-xs font-semibold text-emerald-600">
                  {brandSavedMsg}
                </p>
              )}
            </form>
          </div>
        )}
      </section>

      {/* 5. Notifikasi Pesanan Link Pelanggan (Popup HP & Suara) */}
      <section
        className={`rounded-2xl border bg-white overflow-hidden transition-colors ${
          openSections.notifications
            ? 'border-orange-300 ring-1 ring-orange-100'
            : 'border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSection('notifications')}
          aria-expanded={openSections.notifications}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <BellRing className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Notifikasi Popup HP &amp; Suara
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Munculkan popup di layar HP saat ada pesanan baru dari link pelanggan.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold shrink-0 ${notifBadgeClass}`}
            >
              {notifBadgeLabel}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                openSections.notifications ? 'rotate-180 text-orange-600' : ''
              }`}
            />
          </div>
        </button>

        {openSections.notifications && (
          <div className="border-t border-slate-100 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900">
                  Notifikasi Popup HP
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isPopupActive
                    ? 'Aktif — HP berbunyi & muncul popup saat pesanan masuk.'
                    : 'Nonaktif — hanya tercatat di ikon Lonceng.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPopupActive}
                aria-label="Aktifkan atau nonaktifkan notifikasi popup HP"
                onClick={handleToggleNotifications}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-1 ${
                  isPopupActive ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    isPopupActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={handleTestNotification}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 min-h-[42px]"
            >
              <Volume2 className="h-3.5 w-3.5 text-orange-600" />
              <span>Tes Popup Notifikasi HP</span>
            </button>

            {popupNotifPermission === 'blocked_iframe' && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11px] font-semibold text-amber-900 leading-relaxed">
                Sakelar tidak bisa dinyalakan di layar <strong>preview</strong> ini (dibatasi otomatis oleh Chrome). Buka langsung lewat <strong>APK MputPos</strong> atau link web Vercel Anda di Chrome untuk mengaktifkannya.
              </p>
            )}

            {popupNotifPermission === 'denied' && (
              <p className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-[11px] font-semibold text-rose-800 leading-relaxed">
                Izin notifikasi diblokir oleh HP. Buka <strong>Pengaturan HP → Aplikasi → MputPos / Chrome → Notifikasi → Izinkan</strong>, lalu kembali ke sini.
              </p>
            )}

            {popupNotifPermission === 'unsupported' && (
              <p className="rounded-xl bg-slate-100 border border-slate-200 px-3.5 py-2.5 text-[11px] font-semibold text-slate-700 leading-relaxed">
                Browser ini belum mendukung popup notifikasi. Gunakan APK MputPos atau Google Chrome.
              </p>
            )}

            {notifFeedback && (
              <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-700">
                {notifFeedback}
              </p>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed space-y-1">
              {fcmPushStatus === 'registered' && (
                <p className="font-bold text-emerald-700">
                  Notifikasi server aktif — pesanan tetap masuk walau aplikasi ditutup total.
                </p>
              )}
              {fcmPushStatus === 'missing_google_services' && (
                <p className="font-bold text-amber-700">
                  APK ini belum terhubung ke Firebase Push. Pastikan secret GitHub benar lalu unduh &amp; install APK terbaru.
                </p>
              )}
              {fcmPushStatus === 'error' && (
                <p className="font-bold text-rose-700">
                  Gagal menghubungi server push. Pastikan deployment Vercel terbaru sudah Ready lalu coba nyalakan ulang sakelar.
                </p>
              )}
              {fcmPushStatus === 'pending_server' && (
                <p className="font-bold text-amber-700">
                  Menghubungkan ke server push... pastikan aplikasi terbuka dengan internet aktif.
                </p>
              )}
              <p>
                Pilihan Aktif/Nonaktif tersimpan otomatis di HP Anda, jadi tidak akan berubah sendiri saat aplikasi ditutup.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 6. Aplikasi & Akun Sinkronisasi */}
      <section
        className={`rounded-2xl border bg-white overflow-hidden transition-colors ${
          openSections.appAccount
            ? 'border-orange-300 ring-1 ring-orange-100'
            : 'border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSection('appAccount')}
          aria-expanded={openSections.appAccount}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Smartphone className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Aplikasi &amp; Akun Sinkronisasi
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Kelola pemasangan aplikasi HP &amp; akun penyimpanan cloud Anda.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
              Sinkron
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                openSections.appAccount ? 'rotate-180 text-orange-600' : ''
              }`}
            />
          </div>
        </button>

        {openSections.appAccount && (
          <div className="border-t border-slate-100 p-5 space-y-4">
            <PWAInstallCard variant="settings" />

            {user && (
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Akun'}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-full border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-100 text-sm font-bold text-orange-700">
                      {(user.displayName || user.email || 'M')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {user.displayName || 'Penjual MputPos'}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{user.email}</p>
                  </div>
                  <Cloud className="h-4 w-4 text-emerald-600 shrink-0" />
                </div>

                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors min-h-[42px]"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Keluar dari Akun</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
