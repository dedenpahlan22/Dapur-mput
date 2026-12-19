import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Landmark,
  MapPin,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { DEFAULT_LOGO_URL, DEFAULT_PAYMENT_INFO } from '../data/defaults';
import { db, isQuotaExceededError } from '../lib/firebase';
import { triggerOrderPushNotification } from '../lib/fcmPush';
import {
  BLUEPRINT_LIMITS,
  type OrderItem,
  type PublicStorefront,
} from '../types/mputpos';
import {
  createSafeId,
  formatRp,
  sanitizeNonNegNumber,
  sanitizeStr,
} from '../utils/format';
import { FoodImage, resolvePublicAssetUrl } from './FoodImage';
import { getStoreMenuCategories, resolveMenuCategory } from '../utils/tahuStock';

interface CustomerPaymentCardProps {
  totalAmount?: number;
  defaultMethod?: 'bank' | 'qris' | null;
}

const CustomerPaymentCard: React.FC<CustomerPaymentCardProps> = ({
  totalAmount = 0,
  defaultMethod = null,
}) => {
  const [activeMethod, setActiveMethod] = useState<'bank' | 'qris' | null>(
    defaultMethod
  );
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [downloadingQris, setDownloadingQris] = useState(false);
  const [qrisDownloadMsg, setQrisDownloadMsg] = useState('');

  const qrisImageUrl = useMemo(
    () => resolvePublicAssetUrl(DEFAULT_PAYMENT_INFO.qrisImagePath) || '',
    []
  );

  const handleCopyAccount = async () => {
    const text = DEFAULT_PAYMENT_INFO.accountNumber;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2500);
    } catch {
      try {
        const input = document.createElement('textarea');
        input.value = text;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopiedAccount(true);
        window.setTimeout(() => setCopiedAccount(false), 2500);
      } catch {
        setCopiedAccount(false);
      }
    }
  };

  const handleDownloadQris = async () => {
    if (!qrisImageUrl || downloadingQris) return;
    setDownloadingQris(true);
    setQrisDownloadMsg('');
    try {
      const response = await fetch(qrisImageUrl);
      if (!response.ok) throw new Error('Gagal mengunduh gambar QRIS');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'QRIS-Dapur-Mput.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
      setQrisDownloadMsg('Barcode QRIS berhasil didownload!');
      window.setTimeout(() => setQrisDownloadMsg(''), 3000);
    } catch {
      const link = document.createElement('a');
      link.href = qrisImageUrl;
      link.download = 'QRIS-Dapur-Mput.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setQrisDownloadMsg('Silakan simpan / screenshot barcode QRIS.');
      window.setTimeout(() => setQrisDownloadMsg(''), 3500);
    } finally {
      setDownloadingQris(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
            Info Pembayaran
          </h2>
          <p className="text-xs text-slate-500">
            Klik metode pembayaran di bawah untuk melihat rekening atau barcode QRIS.
          </p>
        </div>
        {totalAmount > 0 && (
          <span className="rounded-lg bg-orange-50 px-2.5 py-1 font-mono text-xs font-extrabold text-orange-700 border border-orange-200 shrink-0">
            {formatRp(totalAmount)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() =>
            setActiveMethod((prev) => (prev === 'bank' ? null : 'bank'))
          }
          className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors min-h-[44px] ${
            activeMethod === 'bank'
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <Landmark className="h-4 w-4 shrink-0" />
          <span>Transfer Bank BCA</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveMethod((prev) => (prev === 'qris' ? null : 'qris'))
          }
          className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors min-h-[44px] ${
            activeMethod === 'qris'
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
          }`}
        >
          <QrCode className="h-4 w-4 shrink-0" />
          <span>Bayar pakai QRIS</span>
        </button>
      </div>

      {activeMethod === 'bank' && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                Transfer Bank {DEFAULT_PAYMENT_INFO.bankName}
              </p>
              <p className="font-mono text-xl font-extrabold text-slate-900 tracking-wide mt-0.5 tabular-nums">
                {DEFAULT_PAYMENT_INFO.accountNumber}
              </p>
              <p className="text-xs font-semibold text-slate-700 mt-0.5">
                a/n {DEFAULT_PAYMENT_INFO.accountHolder}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyAccount}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors min-h-[42px] ${
              copiedAccount
                ? 'bg-emerald-600 text-white'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {copiedAccount ? (
              <>
                <Check className="h-4 w-4" />
                <span>Nomor Rekening Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Salin Nomor Rekening</span>
              </>
            )}
          </button>
        </div>
      )}

      {activeMethod === 'qris' && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
          <div className="text-center space-y-1">
            <p className="text-xs font-extrabold text-slate-900">
              {DEFAULT_PAYMENT_INFO.qrisMerchantName}
            </p>
            <p className="text-[11px] text-slate-500">
              Bisa scan pakai GoPay, BCA, Mandiri, BNI, BRI, DANA, OVO &amp; semua e-wallet
            </p>
          </div>

          <div className="mx-auto max-w-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
            <img
              src={qrisImageUrl}
              alt={`QRIS ${DEFAULT_PAYMENT_INFO.qrisMerchantName}`}
              className="w-full h-auto rounded-xl object-contain"
            />
          </div>

          <button
            type="button"
            onClick={handleDownloadQris}
            disabled={downloadingQris}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 min-h-[42px]"
          >
            <Download className="h-4 w-4" />
            <span>
              {downloadingQris ? 'Menyiapkan Barcode...' : 'Download Barcode QRIS'}
            </span>
          </button>

          {qrisDownloadMsg && (
            <p className="text-center text-xs font-semibold text-emerald-700">
              {qrisDownloadMsg}
            </p>
          )}
        </div>
      )}
    </section>
  );
};

interface CustomerOrderViewProps {
  storeId: string;
  fixedAreaId?: string | null;
}

export const CustomerOrderView: React.FC<CustomerOrderViewProps> = ({
  storeId,
  fixedAreaId,
}) => {
  const [loading, setLoading] = useState(true);
  const [storefront, setStorefront] = useState<PublicStorefront | null>(null);
  const [loadError, setLoadError] = useState('');

  // Cart & selection
  const [items, setItems] = useState<OrderItem[]>([]);
  const [configuringMenuId, setConfiguringMenuId] = useState<string | null>(
    null
  );
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [pickerQty, setPickerQty] = useState(1);

  // Customer info
  const [customerName, setCustomerName] = useState('');
  const [areaId, setAreaId] = useState('');
  const [notes, setNotes] = useState('');

  const [selectedMenuCat, setSelectedMenuCat] = useState<string>('ALL');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedSummary, setSubmittedSummary] = useState<{
    customerName: string;
    totalAmount: number;
    items: OrderItem[];
    areaName: string;
  } | null>(null);

  useEffect(() => {
    const cleanId = storeId.trim();
    if (!BLUEPRINT_LIMITS.ID_REGEX.test(cleanId)) {
      setLoadError('Link pemesanan tidak valid.');
      setLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(db, 'storefronts', cleanId),
      (snap) => {
        if (!snap.exists()) {
          setStorefront(null);
          setLoadError('Toko belum mengaktifkan pemesanan online.');
        } else {
          const data = snap.data() as PublicStorefront;
          setStorefront(data);
          setAreaId((prev) => {
            if (fixedAreaId && data.areas?.some((a) => a.id === fixedAreaId)) {
              return fixedAreaId;
            }
            if (prev && data.areas?.some((a) => a.id === prev)) return prev;
            return data.areas?.[0]?.id || '';
          });
          setLoadError('');
        }
        setLoading(false);
      },
      () => {
        setStorefront(null);
        setLoadError('Pemesanan online sedang tutup atau link belum diaktifkan.');
        setLoading(false);
      }
    );

    return () => unsub();
  }, [storeId, fixedAreaId]);

  const lockedArea = useMemo(() => {
    if (!fixedAreaId || !storefront?.areas) return null;
    return storefront.areas.find((a) => a.id === fixedAreaId) || null;
  }, [fixedAreaId, storefront]);

  const activeMenus = useMemo(
    () =>
      (storefront?.menuItems || []).filter(
        (m) => m.isActive && m.showInCustomerLink !== false
      ),
    [storefront]
  );

  const menuCategories = useMemo(
    () => getStoreMenuCategories(storefront?.menuCategories, activeMenus),
    [storefront?.menuCategories, activeMenus]
  );

  const groupedActiveMenus = useMemo(() => {
    const map = new Map<string, PublicStorefront['menuItems']>();
    for (const cat of menuCategories) {
      map.set(cat, []);
    }
    for (const menu of activeMenus) {
      const cat = resolveMenuCategory(menu, menuCategories);
      const list = map.get(cat) || [];
      list.push(menu);
      map.set(cat, list);
    }
    return Array.from(map.entries()).filter(
      ([cat, list]) =>
        list.length > 0 &&
        (selectedMenuCat === 'ALL' || selectedMenuCat === cat)
    );
  }, [activeMenus, menuCategories, selectedMenuCat]);

  const configuringMenu = useMemo(
    () => activeMenus.find((m) => m.id === configuringMenuId) || null,
    [activeMenus, configuringMenuId]
  );

  const configuringVisibleAddons = useMemo(
    () =>
      (configuringMenu?.addons || []).filter(
        (a) => a.showInCustomerLink !== false
      ),
    [configuringMenu]
  );

  const totalAmount = useMemo(
    () => items.reduce((s, it) => s + it.subtotal, 0),
    [items]
  );

  const totalPortions = useMemo(
    () => items.reduce((s, it) => s + it.qty, 0),
    [items]
  );

  const handleTapMenu = (menu: PublicStorefront['menuItems'][number]) => {
    const hasVariants = (menu.variants || []).length > 0;
    const visibleAddons = (menu.addons || []).filter(
      (a) => a.showInCustomerLink !== false
    );
    const hasAddons = visibleAddons.length > 0;

    if (!hasVariants && !hasAddons) {
      setItems((prev) => {
        const idx = prev.findIndex(
          (p) =>
            p.menuItemId === menu.id &&
            !p.variantName &&
            (!p.addonNames || p.addonNames.length === 0)
        );
        if (idx >= 0) {
          const next = [...prev];
          const qty = next[idx].qty + 1;
          next[idx] = {
            ...next[idx],
            qty,
            subtotal: qty * next[idx].unitPrice,
          };
          return next;
        }
        return [
          ...prev,
          {
            lineId: createSafeId('line'),
            menuItemId: menu.id,
            menuName: menu.name,
            variantName: '',
            addonNames: [],
            qty: 1,
            unitPrice: menu.basePrice,
            subtotal: menu.basePrice,
          },
        ];
      });
      return;
    }

    setConfiguringMenuId(menu.id);
    setSelectedVariantIdx(0);
    setSelectedAddonIds([]);
    setPickerQty(1);
  };

  const handleConfirmConfigured = () => {
    if (!configuringMenu) return;
    const variant = configuringMenu.variants?.[selectedVariantIdx];
    const variantName = variant ? variant.name : '';
    const variantDelta = variant ? variant.priceDelta : 0;

    const chosenAddons = configuringVisibleAddons.filter((a) =>
      selectedAddonIds.includes(a.id)
    );
    const addonNames = chosenAddons.map((a) => a.name);
    const addonsTotal = chosenAddons.reduce((s, a) => s + a.price, 0);
    const unitPrice = Math.max(
      0,
      configuringMenu.basePrice + variantDelta + addonsTotal
    );

    setItems((prev) => {
      const addonKey = [...addonNames].sort().join('|');
      const idx = prev.findIndex(
        (p) =>
          p.menuItemId === configuringMenu.id &&
          p.variantName === variantName &&
          [...(p.addonNames || [])].sort().join('|') === addonKey
      );
      if (idx >= 0) {
        const next = [...prev];
        const qty = next[idx].qty + pickerQty;
        next[idx] = {
          ...next[idx],
          qty,
          subtotal: qty * next[idx].unitPrice,
        };
        return next;
      }
      return [
        ...prev,
        {
          lineId: createSafeId('line'),
          menuItemId: configuringMenu.id,
          menuName: configuringMenu.name,
          variantName,
          addonNames,
          qty: pickerQty,
          unitPrice,
          subtotal: pickerQty * unitPrice,
        },
      ];
    });

    setConfiguringMenuId(null);
  };

  const updateLineQty = (lineId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((it) => {
          if (it.lineId !== lineId) return it;
          const qty = it.qty + delta;
          if (qty <= 0) return null;
          return { ...it, qty, subtotal: qty * it.unitPrice };
        })
        .filter(Boolean) as OrderItem[]
    );
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storefront) return;
    setSubmitError('');

    if (!customerName.trim()) {
      setSubmitError('Nama Anda wajib diisi.');
      return;
    }
    if (items.length === 0) {
      setSubmitError('Silakan pilih minimal 1 menu terlebih dahulu.');
      return;
    }

    const chosenArea =
      lockedArea ||
      storefront.areas?.find((a) => a.id === areaId) ||
      storefront.areas?.[0] || { id: 'area_default', name: 'Umum' };

    const cleanItems = items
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
    const cleanTotal = cleanItems.reduce((s, it) => s + it.subtotal, 0);
    const cleanName =
      sanitizeStr(customerName, BLUEPRINT_LIMITS.CUSTOMER_NAME_MAX) ||
      'Pelanggan';

    setSubmitting(true);
    try {
      const publicOrderId = createSafeId('po');
      await setDoc(
        doc(db, 'storefronts', storefront.storeId, 'publicOrders', publicOrderId),
        {
          storeId: storefront.storeId,
          sheetId: storefront.targetSheetId,
          areaId: chosenArea.id,
          areaName: sanitizeStr(chosenArea.name, BLUEPRINT_LIMITS.AREA_NAME_MAX),
          customerName: cleanName,
          customerPhone: '',
          items: cleanItems,
          notes: sanitizeStr(notes, BLUEPRINT_LIMITS.NOTES_MAX),
          totalAmount: cleanTotal,
          createdAt: serverTimestamp(),
        }
      );

      const itemSummaryPart = cleanItems
        .slice(0, 2)
        .map((it) => `${it.qty}x ${it.menuName}`)
        .join(', ');
      const extraCount = cleanItems.length > 2 ? ` +${cleanItems.length - 2} menu` : '';
      triggerOrderPushNotification({
        storeId: storefront.storeId,
        orderId: publicOrderId,
        sheetId: storefront.targetSheetId,
        customerName: cleanName,
        areaName: sanitizeStr(chosenArea.name, BLUEPRINT_LIMITS.AREA_NAME_MAX),
        itemSummary: `${itemSummaryPart}${extraCount}` || 'Pesanan baru',
        totalAmount: cleanTotal,
      });

      setSubmittedSummary({
        customerName: cleanName,
        totalAmount: cleanTotal,
        items: cleanItems,
        areaName: chosenArea.name,
      });
      setItems([]);
      setNotes('');
    } catch (err) {
      setSubmitError(
        isQuotaExceededError(err)
          ? 'Kuota harian database toko sedang penuh. Silakan hubungi penjual via WhatsApp untuk mengirim pesanan.'
          : 'Gagal mengirim pesanan. Pastikan koneksi internet aktif dan toko masih buka.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-orange-100 animate-pulse" />
          <p className="text-sm font-semibold text-slate-600">
            Memuat daftar menu...
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !storefront || !storefront.isOpen) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 bg-white p-7 text-center space-y-3 shadow-sm">
          <ShoppingBag className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="font-display text-lg font-bold text-slate-900">
            Pemesanan Online Belum Dibuka
          </h1>
          <p className="text-sm text-slate-500">
            {loadError ||
              'Saat ini toko sedang menutup pemesanan melalui link. Silakan hubungi penjual secara langsung.'}
          </p>
        </div>
      </div>
    );
  }

  if (submittedSummary) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl border border-emerald-200 bg-white p-6 sm:p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 shrink-0">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold text-slate-900">
                Pesanan Terkirim!
              </h1>
              <p className="text-xs text-slate-500">
                Pesanan Anda otomatis masuk ke daftar pesanan {storefront.storeName}.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Pemesan</span>
              <strong className="text-slate-900">
                {submittedSummary.customerName}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Area</span>
              <strong className="text-slate-900">
                {submittedSummary.areaName}
              </strong>
            </div>
            <div className="border-t border-slate-200 pt-2 space-y-1">
              {submittedSummary.items.map((it) => (
                <div key={it.lineId} className="flex justify-between gap-2">
                  <span className="text-slate-700">
                    {it.qty}x {it.menuName}
                    {it.variantName ? ` (${it.variantName})` : ''}
                    {it.addonNames?.length
                      ? ` + ${it.addonNames.join(', ')}`
                      : ''}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatRp(it.subtotal)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
              <span>Total</span>
              <span className="font-mono text-orange-600">
                {formatRp(submittedSummary.totalAmount)}
              </span>
            </div>
          </div>

          <CustomerPaymentCard
            totalAmount={submittedSummary.totalAmount}
            defaultMethod="qris"
          />

          <button
            type="button"
            onClick={() => setSubmittedSummary(null)}
            className="w-full rounded-xl bg-orange-600 py-3 text-sm font-bold text-white hover:bg-orange-700 min-h-[46px]"
          >
            Pesan Lagi
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FoodImage
              src={storefront.logoUrl || DEFAULT_LOGO_URL}
              alt={storefront.storeName}
              className="h-9 w-9 rounded-xl border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-base font-extrabold text-slate-900 truncate">
                {storefront.storeName}
              </h1>
              <p className="text-[11px] font-semibold text-emerald-700">
                Buka · Pesan Menu Online
              </p>
            </div>
          </div>

          {totalPortions > 0 && (
            <span className="rounded-xl bg-orange-50 px-3 py-1.5 font-mono text-xs font-extrabold text-orange-700 border border-orange-200 shrink-0">
              {totalPortions} porsi · {formatRp(totalAmount)}
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5 space-y-5">
        {/* Cart & Checkout Form (Top) */}
        <form
          onSubmit={handleSubmitOrder}
          className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-slate-900">
            Ringkasan & Data Pemesan
          </h2>

          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
              Belum ada menu dipilih. Ketuk salah satu menu di bawah.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/50">
              {items.map((item) => {
                const detail = [
                  item.variantName,
                  ...(item.addonNames || []),
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div
                    key={item.lineId}
                    className="flex items-center justify-between gap-2 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {item.menuName}
                      </p>
                      {detail && (
                        <p className="text-xs text-slate-500 truncate">{detail}</p>
                      )}
                      <p className="font-mono text-xs font-semibold text-orange-600 mt-0.5">
                        {formatRp(item.subtotal)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => updateLineQty(item.lineId, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold text-slate-900">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateLineQty(item.lineId, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) =>
                            prev.filter((p) => p.lineId !== item.lineId)
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {submitError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nama Anda *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Contoh: Ibu Rina"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
              />
            </div>

            {lockedArea ? (
              <div className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5 text-xs">
                <MapPin className="h-4 w-4 text-orange-600 shrink-0" />
                <span className="text-slate-600">Area Pengiriman:</span>
                <strong className="font-bold text-slate-900">
                  {lockedArea.name}
                </strong>
              </div>
            ) : (
              storefront.areas &&
              storefront.areas.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Pilih Area Pengantaran / Ambil
                  </label>
                  <select
                    value={areaId}
                    onChange={(e) => setAreaId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                  >
                    {storefront.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Keterangan (opsional)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Cabe dipisah, tidak pedas, atau catatan pesanan"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                Total Pesanan
              </p>
              <p className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                {formatRp(totalAmount)}
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || items.length === 0}
              className="rounded-xl bg-orange-600 px-6 py-3 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60 min-h-[46px]"
            >
              {submitting ? 'Mengirim...' : 'Kirim Pesanan'}
            </button>
          </div>
        </form>

        {/* Payment Info Card (Transfer BCA / Downloadable QRIS) */}
        <CustomerPaymentCard totalAmount={totalAmount} />

        {/* Menu Catalog (Separated by Category: Makanan, Dessert, etc.) */}
        <div className="space-y-4">
          {menuCategories.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedMenuCat('ALL')}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors min-h-[36px] border ${
                  selectedMenuCat === 'ALL'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                Semua Menu
              </button>
              {menuCategories.map((cat) => {
                const count = activeMenus.filter(
                  (m) => resolveMenuCategory(m, menuCategories) === cat
                ).length;
                if (count === 0) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedMenuCat(cat)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors min-h-[36px] border ${
                      selectedMenuCat === cat
                        ? 'border-orange-600 bg-orange-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {groupedActiveMenus.map(([catName, catMenus]) => {
            return (
              <section
                key={catName}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900">
                      Menu {catName}
                    </h2>
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                      {catMenus.length} pilihan
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Ketuk untuk tambah
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-2 gap-2.5">
                  {catMenus.map((menu) => {
                    const countInCart = items
                      .filter((i) => i.menuItemId === menu.id)
                      .reduce((s, i) => s + i.qty, 0);
                    const hasVisibleAddons = (menu.addons || []).some(
                      (a) => a.showInCustomerLink !== false
                    );
                    return (
                      <button
                        key={menu.id}
                        type="button"
                        onClick={() => handleTapMenu(menu)}
                        className={`group flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all active:scale-[0.98] min-h-[64px] ${
                          countInCart > 0
                            ? 'border-orange-400 bg-orange-50/50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <FoodImage
                          src={menu.imageUrl}
                          alt={menu.name}
                          className="h-12 w-12 shrink-0 rounded-xl border border-slate-100"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {menu.name}
                          </p>
                          <p className="font-mono text-xs font-semibold text-orange-600 tabular-nums">
                            {formatRp(menu.basePrice)}
                          </p>
                          {(menu.variants.length > 0 || hasVisibleAddons) && (
                            <p className="text-[11px] text-slate-400 truncate">
                              Ada pilihan
                            </p>
                          )}
                        </div>
                        {countInCart > 0 && (
                          <span className="flex h-6 min-w-[24px] items-center justify-center rounded-lg bg-orange-600 px-1.5 font-mono text-xs font-bold text-white tabular-nums">
                            {countInCart}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </main>

      {/* Front Popup Modal for Menu Variants & Add-ons */}
      {configuringMenu && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={() => setConfiguringMenuId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Atur Pilihan ${configuringMenu.name}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-orange-200 bg-white p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <FoodImage
                  src={configuringMenu.imageUrl}
                  alt={configuringMenu.name}
                  className="h-12 w-12 shrink-0 rounded-xl border border-slate-100"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                    Pilih Tambahan / Opsi
                  </p>
                  <h3 className="font-display text-base font-extrabold text-slate-900 truncate">
                    {configuringMenu.name}
                  </h3>
                  <p className="font-mono text-xs font-semibold text-slate-500">
                    Harga dasar {formatRp(configuringMenu.basePrice)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfiguringMenuId(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
                aria-label="Tutup pilihan"
              >
                <span className="text-sm font-bold">✕</span>
              </button>
            </div>

            {configuringMenu.variants.length > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-700 mb-2">Pilihan</p>
                <div className="flex flex-wrap gap-2">
                  {configuringMenu.variants.map((v, idx) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantIdx(idx)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[42px] transition-colors ${
                        selectedVariantIdx === idx
                          ? 'bg-orange-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {v.name}
                      {v.priceDelta > 0 && ` (+${formatRp(v.priceDelta)})`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {configuringVisibleAddons.length > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-700 mb-2">
                  Tambahan (opsional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {configuringVisibleAddons.map((addon) => {
                    const checked = selectedAddonIds.includes(addon.id);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        onClick={() =>
                          setSelectedAddonIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== addon.id)
                              : [...prev, addon.id]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[42px] transition-colors ${
                          checked
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                        <span>{addon.name}</span>
                        {addon.price > 0 && (
                          <span className="font-mono opacity-80">
                            +{formatRp(addon.price)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setPickerQty((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs hover:bg-slate-100"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-7 text-center font-mono text-sm font-bold text-slate-900">
                  {pickerQty}
                </span>
                <button
                  type="button"
                  onClick={() => setPickerQty((q) => q + 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs hover:bg-slate-100"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleConfirmConfigured}
                className="flex-1 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-700 min-h-[44px]"
              >
                Tambahkan ·{' '}
                {formatRp(
                  Math.max(
                    0,
                    configuringMenu.basePrice +
                      (configuringMenu.variants?.[selectedVariantIdx]
                        ?.priceDelta || 0) +
                      configuringVisibleAddons
                        .filter((a) => selectedAddonIds.includes(a.id))
                        .reduce((s, a) => s + a.price, 0)
                  ) * pickerQty
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
