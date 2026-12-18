import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  IceCream,
  PackageCheck,
  ShoppingBag,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { MenuAddon, MenuItem, Order } from '../types/mputpos';
import { formatRp, sanitizeNonNegNumber } from '../utils/format';
import {
  calculateTahuAndPongSummary,
  calculateTrackedMenuStockSummary,
  getMenuStockPerPortion,
  isMenuStockTracked,
  isPorsiPlusAddon,
  resolveMenuCategory,
  resolveMenuTahuRecipe,
  TAHU_PONG_PCS_PER_PACK,
  TAHU_PONG_PRICE_PER_PACK,
} from '../utils/tahuStock';

type AddonTahuMode = 'none' | 'aci' | 'walik' | 'seuhah' | 'mix';

function getAddonTahuMode(addon: MenuAddon): AddonTahuMode {
  const aci = Math.max(0, Number(addon.tahuAci || 0));
  const walik = Math.max(0, Number(addon.tahuWalik || 0));
  const seuhah = Math.max(0, Number(addon.tahuSeuhah || 0));
  if (aci > 0 && walik > 0) return 'mix';
  if (aci > 0) return 'aci';
  if (walik > 0) return 'walik';
  if (seuhah > 0) return 'seuhah';
  return 'none';
}

interface TahuStockPanelProps {
  orders: Order[];
  scopeLabel: string;
  defaultExpanded?: boolean;
}

export const TahuStockPanel: React.FC<TahuStockPanelProps> = ({
  orders,
  scopeLabel,
  defaultExpanded = false,
}) => {
  const {
    store,
    menuCategories,
    menuItems,
    updateTahuStock,
    updateTahuPongPackConfig,
    batchUpdateMenuStocks,
    updateMenuItem,
  } = useStore();

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [aciInput, setAciInput] = useState(String(store?.stockAci ?? 0));
  const [walikInput, setWalikInput] = useState(String(store?.stockWalik ?? 0));
  const [seuhahInput, setSeuhahInput] = useState(String(store?.stockSeuhah ?? 0));
  const [savingStock, setSavingStock] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Editable Tahu Pong pack price & pcs per pack
  const [editingPackConfig, setEditingPackConfig] = useState(false);
  const [packPriceInput, setPackPriceInput] = useState(
    String(store?.tahuPongPackPrice ?? TAHU_PONG_PRICE_PER_PACK)
  );
  const [packQtyInput, setPackQtyInput] = useState(
    String(store?.tahuPongPackQty ?? TAHU_PONG_PCS_PER_PACK)
  );
  const [savingPackConfig, setSavingPackConfig] = useState(false);
  const [savedPackNotice, setSavedPackNotice] = useState(false);

  const [menuStockInputs, setMenuStockInputs] = useState<Record<string, string>>({});
  const [savingMenuStock, setSavingMenuStock] = useState(false);
  const [savedMenuNotice, setSavedMenuNotice] = useState(false);

  // Inline recipe / addon tahu editor per menu
  const [editingRecipeMenuId, setEditingRecipeMenuId] = useState<string | null>(null);
  const [recipeAci, setRecipeAci] = useState('0');
  const [recipeWalik, setRecipeWalik] = useState('0');
  const [recipeSeuhah, setRecipeSeuhah] = useState('0');
  const [recipeAddons, setRecipeAddons] = useState<MenuAddon[]>([]);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [savedRecipeNotice, setSavedRecipeNotice] = useState('');

  useEffect(() => {
    setAciInput(String(store?.stockAci ?? 0));
    setWalikInput(String(store?.stockWalik ?? 0));
    setSeuhahInput(String(store?.stockSeuhah ?? 0));
  }, [store?.stockAci, store?.stockWalik, store?.stockSeuhah]);

  useEffect(() => {
    setPackPriceInput(
      String(store?.tahuPongPackPrice ?? TAHU_PONG_PRICE_PER_PACK)
    );
    setPackQtyInput(
      String(store?.tahuPongPackQty ?? TAHU_PONG_PCS_PER_PACK)
    );
  }, [store?.tahuPongPackPrice, store?.tahuPongPackQty]);

  const currentStock = useMemo(
    () => ({
      aci: sanitizeNonNegNumber(store?.stockAci ?? 0),
      walik: sanitizeNonNegNumber(store?.stockWalik ?? 0),
      seuhah: sanitizeNonNegNumber(store?.stockSeuhah ?? 0),
    }),
    [store?.stockAci, store?.stockWalik, store?.stockSeuhah]
  );

  const effectivePackPrice = useMemo(() => {
    if (editingPackConfig) {
      return sanitizeNonNegNumber(packPriceInput.replace(/\D/g, '') || 0);
    }
    return typeof store?.tahuPongPackPrice === 'number'
      ? sanitizeNonNegNumber(store.tahuPongPackPrice)
      : TAHU_PONG_PRICE_PER_PACK;
  }, [editingPackConfig, packPriceInput, store?.tahuPongPackPrice]);

  const effectivePackQty = useMemo(() => {
    if (editingPackConfig) {
      return Math.max(
        1,
        sanitizeNonNegNumber(packQtyInput.replace(/\D/g, '') || 1)
      );
    }
    return typeof store?.tahuPongPackQty === 'number' && store.tahuPongPackQty >= 1
      ? Math.round(store.tahuPongPackQty)
      : TAHU_PONG_PCS_PER_PACK;
  }, [editingPackConfig, packQtyInput, store?.tahuPongPackQty]);

  const summary = useMemo(
    () =>
      calculateTahuAndPongSummary(orders, menuItems, currentStock, {
        pricePerPack: effectivePackPrice,
        pcsPerPack: effectivePackQty,
      }),
    [orders, menuItems, currentStock, effectivePackPrice, effectivePackQty]
  );

  const trackedMenuRows = useMemo(
    () => calculateTrackedMenuStockSummary(orders, menuItems, menuCategories),
    [orders, menuItems, menuCategories]
  );

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const row of trackedMenuRows) {
      next[row.menuItem.id] = String(row.currentStock);
    }
    setMenuStockInputs(next);
  }, [trackedMenuRows]);

  const handleSaveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStock(true);
    try {
      await updateTahuStock({
        aci: sanitizeNonNegNumber(aciInput.replace(/\D/g, '') || 0),
        walik: sanitizeNonNegNumber(walikInput.replace(/\D/g, '') || 0),
        seuhah: sanitizeNonNegNumber(seuhahInput.replace(/\D/g, '') || 0),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2200);
    } finally {
      setSavingStock(false);
    }
  };

  const handleSavePackConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPackConfig(true);
    try {
      const cleanPrice = sanitizeNonNegNumber(
        packPriceInput.replace(/\D/g, '') || 0
      );
      const cleanQty = Math.max(
        1,
        sanitizeNonNegNumber(packQtyInput.replace(/\D/g, '') || 1)
      );
      await updateTahuPongPackConfig(cleanPrice, cleanQty);
      setEditingPackConfig(false);
      setSavedPackNotice(true);
      setTimeout(() => setSavedPackNotice(false), 2200);
    } finally {
      setSavingPackConfig(false);
    }
  };

  const handleSaveMenuStocks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trackedMenuRows.length === 0) return;
    setSavingMenuStock(true);
    try {
      const updates = trackedMenuRows.map((row) => ({
        menuItemId: row.menuItem.id,
        stockQty: sanitizeNonNegNumber(
          (menuStockInputs[row.menuItem.id] ?? String(row.currentStock)).replace(
            /\D/g,
            ''
          ) || 0
        ),
      }));
      await batchUpdateMenuStocks(updates);
      setSavedMenuNotice(true);
      setTimeout(() => setSavedMenuNotice(false), 2200);
    } finally {
      setSavingMenuStock(false);
    }
  };

  const openRecipeEditor = (item: MenuItem) => {
    const recipe = resolveMenuTahuRecipe(item.name, item);
    setEditingRecipeMenuId(item.id);
    setRecipeAci(String(recipe.aciPerPortion));
    setRecipeWalik(String(recipe.walikPerPortion));
    setRecipeSeuhah(String(recipe.seuhahPerPortion));
    setRecipeAddons(
      (item.addons || []).map((a) => {
        const hasExplicit =
          typeof a.tahuAci === 'number' ||
          typeof a.tahuWalik === 'number' ||
          typeof a.tahuSeuhah === 'number';
        if (hasExplicit) {
          return {
            ...a,
            tahuAci: sanitizeNonNegNumber(a.tahuAci ?? 0),
            tahuWalik: sanitizeNonNegNumber(a.tahuWalik ?? 0),
            tahuSeuhah: sanitizeNonNegNumber(a.tahuSeuhah ?? 0),
          };
        }
        if (isPorsiPlusAddon(a.name)) {
          const lower = a.name.toLowerCase();
          const mult = lower.includes('++') ? 2 : 1;
          if (lower.includes('walik')) {
            return {
              ...a,
              tahuAci: 0,
              tahuWalik: (recipe.extraWalikPerAddon || 2) * mult,
              tahuSeuhah: 0,
            };
          }
          if (lower.includes('aci') || lower.includes('kocek')) {
            return {
              ...a,
              tahuAci: (recipe.extraAciPerAddon || 2) * mult,
              tahuWalik: 0,
              tahuSeuhah: 0,
            };
          }
          return {
            ...a,
            tahuAci: recipe.extraAciPerAddon * mult,
            tahuWalik: recipe.extraWalikPerAddon * mult,
            tahuSeuhah: 0,
          };
        }
        return { ...a, tahuAci: 0, tahuWalik: 0, tahuSeuhah: 0 };
      })
    );
  };

  const handleSaveRecipe = async (item: MenuItem) => {
    setSavingRecipe(true);
    try {
      const recipe = resolveMenuTahuRecipe(item.name, item);
      await updateMenuItem(item.id, {
        name: item.name,
        category: resolveMenuCategory(item, menuCategories),
        basePrice: item.basePrice,
        imageUrl: item.imageUrl,
        variants: item.variants,
        addons: recipeAddons.map((a) => ({
          ...a,
          tahuAci: sanitizeNonNegNumber(a.tahuAci ?? 0),
          tahuWalik: sanitizeNonNegNumber(a.tahuWalik ?? 0),
          tahuSeuhah: sanitizeNonNegNumber(a.tahuSeuhah ?? 0),
        })),
        tahuAciPerPortion: sanitizeNonNegNumber(recipeAci.replace(/\D/g, '') || 0),
        tahuWalikPerPortion: sanitizeNonNegNumber(recipeWalik.replace(/\D/g, '') || 0),
        tahuSeuhahPerPortion: sanitizeNonNegNumber(recipeSeuhah.replace(/\D/g, '') || 0),
        extraAciPerAddon: recipe.extraAciPerAddon,
        extraWalikPerAddon: recipe.extraWalikPerAddon,
        trackStock: isMenuStockTracked(item),
        stockQty: sanitizeNonNegNumber(item.stockQty ?? 0),
        stockPerPortion: getMenuStockPerPortion(item),
        isActive: item.isActive,
      });
      setEditingRecipeMenuId(null);
      setSavedRecipeNotice(item.name);
      setTimeout(() => setSavedRecipeNotice(''), 2500);
    } finally {
      setSavingRecipe(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
      {/* Compact Header Summary Always Visible */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
            <Calculator className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Stok Tahu, Belanja Pong & Stok Dessert
              </h2>
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {scopeLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Belum proses:{' '}
              <strong className="text-amber-700">
                {summary.unprocessedPortionCount} porsi
              </strong>{' '}
              ({summary.unprocessedOrderCount} pesanan) · Sudah proses:{' '}
              <strong className="text-emerald-700">
                {summary.processedPortionCount} porsi
              </strong>{' '}
              ({summary.processedOrderCount} pesanan)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 ml-auto shrink-0">
          <div className="text-right">
            <p className="text-[11px] font-medium text-slate-500">
              Beli Tahu Pong (Belum Proses)
            </p>
            <p className="font-mono text-sm font-extrabold text-orange-600 tabular-nums">
              {summary.totalPongToBuy} tahu pong
              {summary.totalPongToBuy > 0 && (
                <span className="text-slate-600 font-semibold">
                  {' '}
                  (≈ {formatRp(summary.exactProportionalCost)})
                </span>
              )}
            </p>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 p-4 sm:p-5 space-y-5 bg-slate-50/40">
          {/* 1. Update Stok Tahu Siap Pakai */}
          <form
            onSubmit={handleSaveStock}
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Update Stok Tahu (pcs)
                </h3>
                <p className="text-[11px] text-slate-500">
                  1 Tahu Pong = <strong>2 pcs</strong> Tahu Aci / Tahu Walik (dibagi 2) ·{' '}
                  1 Tahu Pong = <strong>1 pc</strong> Tahu Seuhah (utuh). Stok otomatis berkurang saat pesanan diklik <strong>Proses</strong>.
                </p>
              </div>
              {savedNotice && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  Stok Tersimpan
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Stok Tahu Aci (pcs)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={aciInput}
                  onChange={(e) => setAciInput(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Stok Tahu Walik (pcs)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={walikInput}
                  onChange={(e) => setWalikInput(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Stok Tahu Seuhah (pcs utuh)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={seuhahInput}
                  onChange={(e) => setSeuhahInput(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
                />
              </div>

              <button
                type="submit"
                disabled={savingStock}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 min-h-[42px]"
              >
                {savingStock ? 'Menyimpan...' : 'Simpan Stok'}
              </button>
            </div>
          </form>

          {/* 2. Rincian Kebutuhan Tahu & Pembelian Tahu Pong (Hanya Belum Terproses) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-orange-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Kebutuhan Tahu (Khusus Pesanan Belum Proses)
                </h3>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                  <p className="text-[11px] font-medium text-slate-500">
                    Tahu Aci
                  </p>
                  <p className="font-mono text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {summary.neededFromUnprocessed.aci} pcs
                  </p>
                  <p className="text-[11px] font-semibold mt-0.5 text-rose-600">
                    {summary.deficit.aci > 0
                      ? `Kurang ${summary.deficit.aci}`
                      : 'Stok Cukup'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                  <p className="text-[11px] font-medium text-slate-500">
                    Tahu Walik
                  </p>
                  <p className="font-mono text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {summary.neededFromUnprocessed.walik} pcs
                  </p>
                  <p className="text-[11px] font-semibold mt-0.5 text-rose-600">
                    {summary.deficit.walik > 0
                      ? `Kurang ${summary.deficit.walik}`
                      : 'Stok Cukup'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                  <p className="text-[11px] font-medium text-slate-500">
                    Tahu Seuhah
                  </p>
                  <p className="font-mono text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {summary.neededFromUnprocessed.seuhah} pcs
                  </p>
                  <p className="text-[11px] font-semibold mt-0.5 text-rose-600">
                    {summary.deficit.seuhah > 0
                      ? `Kurang ${summary.deficit.seuhah}`
                      : 'Stok Cukup'}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Rumus: Kocek = 6 Aci · Walik = 6 Walik · Mix = 3 Aci + 3 Walik ·
                Mie Kocek = 6 Aci · Porsi + = +2 Aci/Walik · Seuhah = 6 Utuh.
              </p>
            </div>

            <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-orange-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Tahu Pong yang Harus Dibeli
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  {savedPackNotice && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                      <Check className="h-3 w-3" />
                      Tersimpan
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingPackConfig((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-orange-700 border border-orange-200 hover:bg-orange-50 transition-colors"
                    title="Ubah harga dan jumlah isi tahu pong per bungkus"
                  >
                    <span>
                      {formatRp(summary.packPrice)} / {summary.pcsPerPack} pcs
                    </span>
                    <Edit3 className="h-3 w-3 text-orange-500" />
                  </button>
                </div>
              </div>

              {editingPackConfig && (
                <form
                  onSubmit={handleSavePackConfig}
                  className="rounded-xl border border-orange-200 bg-white p-3 space-y-2.5"
                >
                  <p className="text-[11px] font-bold text-slate-800">
                    Atur Harga &amp; Isi Tahu Pong per Bungkus
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Harga / Bungkus (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={packPriceInput}
                        onChange={(e) =>
                          setPackPriceInput(e.target.value.replace(/\D/g, ''))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[38px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Isi / Bungkus (pcs)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={packQtyInput}
                        onChange={(e) =>
                          setPackQtyInput(e.target.value.replace(/\D/g, ''))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[38px]"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPackPriceInput(
                          String(
                            store?.tahuPongPackPrice ?? TAHU_PONG_PRICE_PER_PACK
                          )
                        );
                        setPackQtyInput(
                          String(
                            store?.tahuPongPackQty ?? TAHU_PONG_PCS_PER_PACK
                          )
                        );
                        setEditingPackConfig(false);
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 min-h-[34px]"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingPackConfig}
                      className="rounded-lg bg-orange-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-orange-700 disabled:opacity-60 min-h-[34px]"
                    >
                      {savingPackConfig ? 'Menyimpan...' : 'Simpan Harga'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5 text-xs text-slate-700">
                <div className="flex justify-between">
                  <span>
                    Untuk Aci & Walik ({summary.deficit.aci + summary.deficit.walik}{' '}
                    pcs ÷ 2):
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {summary.pongNeededForAciWalik} tahu pong
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Untuk Seuhah (tidak dibagi 2):</span>
                  <span className="font-mono font-bold tabular-nums">
                    {summary.pongNeededForSeuhah} tahu pong
                  </span>
                </div>
                <div className="flex justify-between border-t border-orange-200/80 pt-1.5 text-sm font-extrabold text-slate-900">
                  <span>Total Belanja Tahu Pong (Kurang Stok):</span>
                  <span className="font-mono text-orange-700 tabular-nums">
                    {summary.totalPongToBuy} tahu pong
                  </span>
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>
                    Total Kotor Belum Proses (tanpa potong stok):
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {summary.grossPongUnprocessed} tahu pong
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-orange-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500">Perhitungan Harga: </span>
                  <strong className="font-mono text-slate-900">
                    {formatRp(summary.exactProportionalCost)}
                  </strong>
                </div>
                <div className="text-slate-600">
                  Kelipatan {summary.pcsPerPack} pcs:{' '}
                  <strong className="font-mono text-orange-700">
                    {summary.packsOf12Needed} bungkus ({formatRp(summary.packPurchaseCost)})
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Stok Menu Dessert & Menu Lainnya (Otomatis Berkurang Saat Proses) */}
          <form
            onSubmit={handleSaveMenuStocks}
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200/80">
                  <IceCream className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Stok Menu Dessert & Menu Lainnya
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Stok otomatis berkurang sesuai takaran saat pesanan diklik{' '}
                    <strong>Sudah Proses</strong>, dan kembali jika dibatalkan.
                    Aktifkan lacak stok di tab <strong>Menu</strong> untuk menu baru.
                  </p>
                </div>
              </div>
              {savedMenuNotice && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  Stok Menu Tersimpan
                </span>
              )}
            </div>

            {trackedMenuRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                Belum ada menu yang mengaktifkan hitungan stok otomatis. Buka tab{' '}
                <strong>Menu</strong> lalu aktifkan opsi{' '}
                <strong>Hitung Stok Otomatis</strong> pada menu Dessert atau menu baru.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {trackedMenuRows.map((row) => {
                    const inputVal =
                      menuStockInputs[row.menuItem.id] ?? String(row.currentStock);
                    const hasDeficit = row.deficit > 0;
                    const remainingAfterPending = Math.max(
                      0,
                      row.currentStock - row.neededUnprocessed
                    );

                    return (
                      <div
                        key={row.menuItem.id}
                        className={`rounded-xl border p-3 space-y-2.5 ${
                          hasDeficit
                            ? 'border-rose-200 bg-rose-50/40'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-block rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                              {row.category}
                            </span>
                            <p className="text-sm font-bold text-slate-900 truncate mt-1">
                              {row.menuItem.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Berkurang {row.stockPerPortion} / porsi
                            </p>
                          </div>

                          <span
                            className={`rounded-lg px-2 py-1 text-[11px] font-bold shrink-0 ${
                              hasDeficit
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {hasDeficit
                              ? `Kurang ${row.deficit}`
                              : `Sisa ${remainingAfterPending}`}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>
                            Belum proses:{' '}
                            <strong className="text-amber-700">
                              {row.unprocessedPortions} porsi
                            </strong>{' '}
                            ({row.neededUnprocessed} stok)
                          </span>
                          <span>
                            Selesai: <strong>{row.processedPortions}</strong>
                          </span>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Stok Tersedia Saat Ini
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={inputVal}
                            onChange={(e) =>
                              setMenuStockInputs((prev) => ({
                                ...prev,
                                [row.menuItem.id]: e.target.value.replace(
                                  /\D/g,
                                  ''
                                ),
                              }))
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:outline-none min-h-[40px]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingMenuStock}
                    className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 min-h-[42px]"
                  >
                    {savingMenuStock ? 'Menyimpan...' : 'Simpan Stok Menu'}
                  </button>
                </div>
              </>
            )}
          </form>

          {/* 4. Edit Takaran Tahu & Add-on per Menu */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Takaran Tahu per Menu &amp; Add-on
                </h3>
                <p className="text-[11px] text-slate-500">
                  Edit berapa tahu yang terpotong per 1 porsi maupun per tambahan (misalnya Porsi ++ pakai Tahu Aci atau Tahu Walik).
                </p>
              </div>
              {savedRecipeNotice && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  Takaran {savedRecipeNotice} Tersimpan
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {menuItems.map((item) => {
                const recipe = resolveMenuTahuRecipe(item.name, item);
                const isEditing = editingRecipeMenuId === item.id;
                const portionParts: string[] = [];
                if (recipe.aciPerPortion > 0) portionParts.push(`${recipe.aciPerPortion} Aci`);
                if (recipe.walikPerPortion > 0) portionParts.push(`${recipe.walikPerPortion} Walik`);
                if (recipe.seuhahPerPortion > 0) portionParts.push(`${recipe.seuhahPerPortion} Seuhah`);

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          1 porsi:{' '}
                          <strong className="text-slate-700">
                            {portionParts.length > 0
                              ? portionParts.join(' + ')
                              : 'Tidak pakai tahu'}
                          </strong>
                        </p>
                        {(item.addons || []).length > 0 && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Add-on:{' '}
                            {item.addons
                              .map((a) => {
                                const aci = a.tahuAci ?? 0;
                                const walik = a.tahuWalik ?? 0;
                                const seuhah = a.tahuSeuhah ?? 0;
                                const bits: string[] = [];
                                if (aci > 0) bits.push(`+${aci} Aci`);
                                if (walik > 0) bits.push(`+${walik} Walik`);
                                if (seuhah > 0) bits.push(`+${seuhah} Seuhah`);
                                return `${a.name}${bits.length > 0 ? ` (${bits.join(' ')})` : ''}`;
                              })
                              .join(' · ')}
                          </p>
                        )}
                      </div>

                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => openRecipeEditor(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 shrink-0"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                      )}
                    </div>

                    {isEditing && (
                      <div className="border-t border-slate-200 pt-2.5 space-y-2.5">
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                              Tahu Aci
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={recipeAci}
                              onChange={(e) =>
                                setRecipeAci(e.target.value.replace(/\D/g, ''))
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                              Tahu Walik
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={recipeWalik}
                              onChange={(e) =>
                                setRecipeWalik(e.target.value.replace(/\D/g, ''))
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                              Tahu Seuhah
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={recipeSeuhah}
                              onChange={(e) =>
                                setRecipeSeuhah(e.target.value.replace(/\D/g, ''))
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums"
                            />
                          </div>
                        </div>

                        {recipeAddons.length > 0 && (
                          <div className="space-y-2">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Takaran Add-on Menu Ini
                            </p>
                            {recipeAddons.map((a, idx) => {
                              const mode = getAddonTahuMode(a);
                              const aciVal = sanitizeNonNegNumber(a.tahuAci ?? 0);
                              const walikVal = sanitizeNonNegNumber(a.tahuWalik ?? 0);
                              const seuhahVal = sanitizeNonNegNumber(a.tahuSeuhah ?? 0);
                              const defPcs = a.name.includes('++') ? 4 : 2;
                              return (
                                <div
                                  key={a.id}
                                  className="rounded-lg border border-slate-200 bg-white p-2 space-y-1.5"
                                >
                                  <p className="text-[11px] font-bold text-slate-800">
                                    {a.name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <select
                                      value={mode}
                                      onChange={(e) => {
                                        const nextMode = e.target.value as AddonTahuMode;
                                        const single = aciVal || walikVal || seuhahVal || defPcs;
                                        setRecipeAddons((prev) =>
                                          prev.map((row, i) => {
                                            if (i !== idx) return row;
                                            if (nextMode === 'none') {
                                              return { ...row, tahuAci: 0, tahuWalik: 0, tahuSeuhah: 0 };
                                            }
                                            if (nextMode === 'aci') {
                                              return { ...row, tahuAci: single, tahuWalik: 0, tahuSeuhah: 0 };
                                            }
                                            if (nextMode === 'walik') {
                                              return { ...row, tahuAci: 0, tahuWalik: single, tahuSeuhah: 0 };
                                            }
                                            if (nextMode === 'seuhah') {
                                              return { ...row, tahuAci: 0, tahuWalik: 0, tahuSeuhah: single };
                                            }
                                            return {
                                              ...row,
                                              tahuAci: aciVal > 0 ? aciVal : 1,
                                              tahuWalik: walikVal > 0 ? walikVal : 1,
                                              tahuSeuhah: 0,
                                            };
                                          })
                                        );
                                      }}
                                      className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800"
                                    >
                                      <option value="none">Tidak pakai tahu</option>
                                      <option value="aci">Tahu Aci</option>
                                      <option value="walik">Tahu Walik</option>
                                      <option value="seuhah">Tahu Seuhah</option>
                                      <option value="mix">Mix (Aci + Walik)</option>
                                    </select>

                                    {(mode === 'aci' || mode === 'mix') && (
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        title="Pcs Tahu Aci"
                                        value={aciVal}
                                        onChange={(e) => {
                                          const v = sanitizeNonNegNumber(
                                            e.target.value.replace(/\D/g, '') || 0
                                          );
                                          setRecipeAddons((prev) =>
                                            prev.map((row, i) =>
                                              i === idx ? { ...row, tahuAci: v } : row
                                            )
                                          );
                                        }}
                                        className="w-12 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs font-bold text-slate-900"
                                      />
                                    )}
                                    {(mode === 'walik' || mode === 'mix') && (
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        title="Pcs Tahu Walik"
                                        value={walikVal}
                                        onChange={(e) => {
                                          const v = sanitizeNonNegNumber(
                                            e.target.value.replace(/\D/g, '') || 0
                                          );
                                          setRecipeAddons((prev) =>
                                            prev.map((row, i) =>
                                              i === idx ? { ...row, tahuWalik: v } : row
                                            )
                                          );
                                        }}
                                        className="w-12 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs font-bold text-slate-900"
                                      />
                                    )}
                                    {mode === 'seuhah' && (
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        title="Pcs Tahu Seuhah"
                                        value={seuhahVal}
                                        onChange={(e) => {
                                          const v = sanitizeNonNegNumber(
                                            e.target.value.replace(/\D/g, '') || 0
                                          );
                                          setRecipeAddons((prev) =>
                                            prev.map((row, i) =>
                                              i === idx ? { ...row, tahuSeuhah: v } : row
                                            )
                                          );
                                        }}
                                        className="w-12 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs font-bold text-slate-900"
                                      />
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingRecipeMenuId(null)}
                            className="flex-1 rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-semibold text-slate-600"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={savingRecipe}
                            onClick={() => handleSaveRecipe(item)}
                            className="flex-1 rounded-lg bg-orange-600 py-1.5 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-60"
                          >
                            {savingRecipe ? 'Menyimpan...' : 'Simpan Takaran'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

