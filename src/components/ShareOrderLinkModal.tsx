import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Check, Copy, ExternalLink, Link2, Share2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';

interface ShareOrderLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const GITHUB_PAGES_DEFAULT_URL = 'https://dedenpahlan22.github.io/Dapur-mput';
const DEFAULT_PUBLIC_HOST_SUGGESTION = GITHUB_PAGES_DEFAULT_URL;

function detectDefaultPublicWebUrl(savedUrl?: string): string {
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    const isLocalOrPreview =
      origin.includes('localhost') ||
      origin.includes('127.0.0.1') ||
      origin.includes('ais-dev-') ||
      origin.includes('run.app') ||
      origin.startsWith('capacitor://');
    if (!isLocalOrPreview && origin.startsWith('http')) {
      const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
      return `${origin.replace(/\/+$/, '')}${base}`;
    }
  }
  if (savedUrl && savedUrl.trim()) {
    const clean = savedUrl.trim().replace(/\/+$/, '');
    if (
      !clean.includes('ais-dev-') &&
      !clean.includes('localhost') &&
      !clean.includes('run.app')
    ) {
      return clean;
    }
  }
  return DEFAULT_PUBLIC_HOST_SUGGESTION;
}

export const ShareOrderLinkModal: React.FC<ShareOrderLinkModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    user,
    store,
    sheets,
    areas,
    activeSheetId,
    updatePublicOrderSettings,
  } = useStore();

  const [isOpenOrder, setIsOpenOrder] = useState(true);
  const [targetSheetId, setTargetSheetId] = useState('');
  const [targetAreaId, setTargetAreaId] = useState('');
  const [webUrlInput, setWebUrlInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [notifPermission, setNotifPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  useEffect(() => {
    if (!isOpen) return;
    setIsOpenOrder(store?.publicOrderEnabled ?? true);
    setTargetSheetId(
      store?.publicOrderSheetId || activeSheetId || sheets[0]?.id || ''
    );
    const savedArea = store?.publicOrderAreaId;
    if (
      savedArea &&
      (savedArea === 'CUSTOMER_PICK' || areas.some((a) => a.id === savedArea))
    ) {
      setTargetAreaId(savedArea);
    } else {
      setTargetAreaId(areas[0]?.id || 'CUSTOMER_PICK');
    }
    setWebUrlInput(detectDefaultPublicWebUrl(store?.publicWebUrl));
    setStatusMsg('');
    setCopied(false);
  }, [isOpen, store, activeSheetId, sheets, areas]);

  // Automatically enable and sync storefront the first time seller opens the share modal
  useEffect(() => {
    if (!isOpen || !user || !store) return;
    if (store.publicOrderEnabled === undefined) {
      updatePublicOrderSettings({
        publicOrderEnabled: true,
        publicOrderSheetId: activeSheetId || sheets[0]?.id || '',
        publicOrderAreaId: areas[0]?.id || 'CUSTOMER_PICK',
      }).catch(() => {});
    }
  }, [isOpen, user, store, activeSheetId, sheets, areas, updatePublicOrderSettings]);

  const cleanBaseUrl = useMemo(() => {
    const raw = (webUrlInput || '').trim().replace(/\/+$/, '');
    return raw || DEFAULT_PUBLIC_HOST_SUGGESTION;
  }, [webUrlInput]);

  const areaQuerySuffix = useMemo(() => {
    if (!targetAreaId || targetAreaId === 'CUSTOMER_PICK') return '';
    return `&area=${encodeURIComponent(targetAreaId)}`;
  }, [targetAreaId]);

  const customerOrderLink = useMemo(() => {
    if (!user) return '';
    return `${cleanBaseUrl}/?pesan=${encodeURIComponent(user.uid)}${areaQuerySuffix}`;
  }, [cleanBaseUrl, user, areaQuerySuffix]);

  const selectedAreaName = useMemo(() => {
    if (!targetAreaId || targetAreaId === 'CUSTOMER_PICK') {
      return 'Bebas (Pelanggan Pilih Sendiri)';
    }
    return areas.find((a) => a.id === targetAreaId)?.name || 'Area Terpilih';
  }, [targetAreaId, areas]);

  const isLocalHostWarning =
    cleanBaseUrl.includes('localhost') || cleanBaseUrl.includes('127.0.0.1');
  const isRunAppWarning = cleanBaseUrl.includes('run.app');

  if (!isOpen || !user) return null;

  const handleSaveSettings = async (
    nextEnabled = isOpenOrder,
    nextSheet = targetSheetId,
    nextArea = targetAreaId
  ) => {
    setSaving(true);
    setStatusMsg('');
    try {
      await updatePublicOrderSettings({
        publicOrderEnabled: nextEnabled,
        publicOrderSheetId: nextSheet,
        publicOrderAreaId: nextArea,
        publicWebUrl: cleanBaseUrl,
      });
      setStatusMsg(
        nextEnabled
          ? 'Link pemesanan pelanggan aktif & menu terbaru tersinkron.'
          : 'Penerimaan pesanan online sementara ditutup.'
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan link.'
      );
    } finally {
      setSaving(false);
    }
  };

  const hasSettingsChanged = () => {
    const savedEnabled = store?.publicOrderEnabled ?? true;
    const savedSheet = store?.publicOrderSheetId || '';
    const savedArea = store?.publicOrderAreaId || '';
    const savedUrl = (store?.publicWebUrl || '').trim().replace(/\/+$/, '');
    return (
      savedEnabled !== isOpenOrder ||
      savedSheet !== targetSheetId ||
      savedArea !== targetAreaId ||
      savedUrl !== cleanBaseUrl
    );
  };

  const handleCopyLink = async () => {
    if (!customerOrderLink) return;
    if (hasSettingsChanged()) {
      await handleSaveSettings(isOpenOrder, targetSheetId, targetAreaId);
    }
    try {
      await navigator.clipboard.writeText(customerOrderLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleShareNative = async () => {
    if (!customerOrderLink) return;
    if (hasSettingsChanged()) {
      await handleSaveSettings(isOpenOrder, targetSheetId, targetAreaId);
    }
    const storeName = store?.storeName || 'MputPos';
    const areaLine =
      targetAreaId && targetAreaId !== 'CUSTOMER_PICK'
        ? ` (Area: ${selectedAreaName})`
        : '';
    const message = `Halo! Silakan pilih & pesan menu ${storeName}${areaLine} langsung melalui link ini:\n${customerOrderLink}`;

    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            Share?: {
              share: (opts: {
                title?: string;
                text?: string;
                url?: string;
                dialogTitle?: string;
              }) => Promise<unknown>;
            };
          };
        };
      }
    ).Capacitor;

    try {
      if (cap?.isNativePlatform?.() && cap.Plugins?.Share) {
        await cap.Plugins.Share.share({
          title: `Pesan Menu ${storeName}`,
          text: message,
          url: customerOrderLink,
          dialogTitle: 'Bagikan Link Menu ke Pelanggan',
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: `Pesan Menu ${storeName}`,
          text: `Pilih menu ${storeName}${areaLine} langsung dari link ini:`,
          url: customerOrderLink,
        });
        return;
      }
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden shrink-0" />
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-orange-600" />
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Link Menu Pelanggan
              </h3>
              <p className="text-xs text-slate-500">
                Pelanggan klik link, pilih menu, pesanan otomatis masuk aplikasi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Toggle Open/Closed */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">
                Buka Pemesanan via Link
              </p>
              <p className="text-xs text-slate-500">
                Pelanggan dapat melihat menu & kirim pesanan
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !isOpenOrder;
                setIsOpenOrder(next);
                handleSaveSettings(next, targetSheetId, targetAreaId);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors min-h-[38px] ${
                isOpenOrder
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {isOpenOrder ? 'Aktif (Buka)' : 'Nonaktif (Tutup)'}
            </button>
          </div>

          {/* Target Sheet & Target Area */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Masuk ke Sheet Tanggal
              </label>
              <select
                value={targetSheetId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetSheetId(nextId);
                  handleSaveSettings(isOpenOrder, nextId, targetAreaId);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
              >
                {sheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tentukan Area (Otomatis)
              </label>
              <select
                value={targetAreaId}
                onChange={(e) => {
                  const nextArea = e.target.value;
                  setTargetAreaId(nextArea);
                  handleSaveSettings(isOpenOrder, targetSheetId, nextArea);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
              >
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
                <option value="CUSTOMER_PICK">
                  Bebas (Pelanggan Pilih Sendiri)
                </option>
              </select>
            </div>
          </div>

          {/* Base Web Hosting URL */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Alamat Web Online (Domain Aplikasi)
              </label>
              {cleanBaseUrl !== GITHUB_PAGES_DEFAULT_URL && (
                <button
                  type="button"
                  onClick={() => setWebUrlInput(GITHUB_PAGES_DEFAULT_URL)}
                  className="text-[11px] font-bold text-orange-600 hover:text-orange-700"
                >
                  Pakai GitHub Pages
                </button>
              )}
            </div>
            <input
              type="url"
              value={webUrlInput}
              onChange={(e) => setWebUrlInput(e.target.value)}
              placeholder="https://dedenpahlan22.github.io/Dapur-mput"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
            />
            {isRunAppWarning && (
              <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
                <strong>Perhatian:</strong> Link <code>run.app</code> bawaan AI
                Studio sering diblokir cookie-nya di iPhone / Safari. Pakai{' '}
                <strong>GitHub Pages</strong> (<code>{GITHUB_PAGES_DEFAULT_URL}</code>)
                atau domain Vercel/Firebase agar semua HP bisa langsung buka tanpa login.
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
              Pelanggan iPhone &amp; Android bisa langsung memesan dari link ini tanpa
              login Google selama memakai alamat web publik (seperti GitHub Pages
              atau Vercel).
            </p>
            {isLocalHostWarning && (
              <p className="mt-1 text-[11px] font-semibold text-rose-600">
                Ganti alamat web di atas dari localhost menjadi link web publik agar
                bisa dibuka dari HP pelanggan.
              </p>
            )}
          </div>

          {/* Generated Link Preview */}
          <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                Link Siap Dibagikan ke Pelanggan:
              </p>
              <span className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-orange-700 border border-orange-200">
                Area: {selectedAreaName}
              </span>
            </div>
            <div className="rounded-xl bg-white border border-orange-200 px-3 py-2 font-mono text-[11px] text-slate-700 break-all select-all">
              {customerOrderLink}
            </div>
          </div>

          {/* Notifikasi Pesanan Masuk */}
          {notifPermission !== 'unsupported' && (() => {
            const inIframe =
              typeof window !== 'undefined' && window.self !== window.top;
            return (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <BellRing
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      notifPermission === 'granted'
                        ? 'text-emerald-600'
                        : 'text-orange-600'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      Notifikasi Pesanan Masuk
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {notifPermission === 'granted'
                        ? 'Aktif! Bunyi & notifikasi muncul saat pesanan masuk.'
                        : notifPermission === 'denied'
                          ? inIframe
                            ? 'Notif di dalam aplikasi & bunyi tetap aktif. Untuk notif popup HP, buka lewat link Vercel/APK.'
                            : 'Izin notif popup HP nonaktif di browser (buka ikon gembok/setelan situs Chrome → Notifikasi → Izinkan). Notif di dalam aplikasi tetap aktif.'
                          : 'Aktifkan agar bunyi & notif HP muncul saat pelanggan kirim pesanan.'}
                    </p>
                  </div>
                </div>
                {notifPermission === 'default' && !inIframe && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await Notification.requestPermission();
                        setNotifPermission(res);
                      } catch {
                        // ignore
                      }
                    }}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 shrink-0 min-h-[34px]"
                  >
                    Aktifkan
                  </button>
                )}
                {notifPermission === 'granted' && (
                  <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 shrink-0">
                    Aktif
                  </span>
                )}
              </div>
            );
          })()}

          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              {statusMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCopyLink}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-800 hover:bg-slate-50 min-h-[44px]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  <span>Link Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-orange-600" />
                  <span>Simpan & Salin Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleShareNative}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-xs font-bold text-white hover:bg-orange-700 min-h-[44px]"
            >
              <Share2 className="h-4 w-4" />
              <span>Bagikan ke WhatsApp</span>
            </button>
          </div>

          <div className="pt-1 text-center">
            <a
              href={`${import.meta.env.BASE_URL}?pesan=${encodeURIComponent(user.uid)}${areaQuerySuffix}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-orange-600"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Lihat Tampilan Halaman Pemesanan Pelanggan</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
