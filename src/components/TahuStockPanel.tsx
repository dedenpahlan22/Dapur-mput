import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  ShoppingBag,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { Order } from '../types/mputpos';
import { formatRp, sanitizeNonNegNumber } from '../utils/format';
import {
  calculateTahuAndPongSummary,
  TAHU_PONG_PCS_PER_PACK,
  TAHU_PONG_PRICE_PER_PACK,
} from '../utils/tahuStock';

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
  const { store, menuItems, updateTahuStock } = useStore();

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [aciInput, setAciInput] = useState(String(store?.stockAci ?? 0));
  const [walikInput, setWalikInput] = useState(String(store?.stockWalik ?? 0));
  const [seuhahInput, setSeuhahInput] = useState(String(store?.stockSeuhah ?? 0));
  const [savingStock, setSavingStock] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setAciInput(String(store?.stockAci ?? 0));
    setWalikInput(String(store?.stockWalik ?? 0));
    setSeuhahInput(String(store?.stockSeuhah ?? 0));
  }, [store?.stockAci, store?.stockWalik, store?.stockSeuhah]);

  const currentStock = useMemo(
    () => ({
      aci: sanitizeNonNegNumber(store?.stockAci ?? 0),
      walik: sanitizeNonNegNumber(store?.stockWalik ?? 0),
      seuhah: sanitizeNonNegNumber(store?.stockSeuhah ?? 0),
    }),
    [store?.stockAci, store?.stockWalik, store?.stockSeuhah]
  );

  const summary = useMemo(
    () => calculateTahuAndPongSummary(orders, menuItems, currentStock),
    [orders, menuItems, currentStock]
  );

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
                Stok Tahu & Belanja Tahu Pong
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
                Mie Kocek = 6 Aci · Porsi + = +2 Aci · Seuhah = 6 Utuh.
              </p>
            </div>

            <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-orange-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Tahu Pong yang Harus Dibeli
                  </h3>
                </div>
                <span className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-orange-700 border border-orange-200">
                  {formatRp(TAHU_PONG_PRICE_PER_PACK)} / {TAHU_PONG_PCS_PER_PACK} pcs
                </span>
              </div>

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
                  Kelipatan 12 pcs:{' '}
                  <strong className="font-mono text-orange-700">
                    {summary.packsOf12Needed} bungkus ({formatRp(summary.packPurchaseCost)})
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Total Setiap Menu Tercatat (Belum Proses vs Sudah Proses) */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Total Setiap Menu Tercatat
              </h3>
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="text-amber-700">
                  Belum Proses: {summary.unprocessedPortionCount} porsi
                </span>
                <span className="text-emerald-700">
                  Sudah Proses: {summary.processedPortionCount} porsi
                </span>
                <span className="text-slate-900">
                  Total: {summary.totalPortionCount} porsi
                </span>
              </div>
            </div>

            {summary.perMenu.length === 0 ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">
                Belum ada pesanan menu tercatat pada cakupan ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Menu</th>
                      <th className="px-3 py-2.5 text-center">Belum Proses</th>
                      <th className="px-3 py-2.5 text-center">Sudah Proses</th>
                      <th className="px-4 py-2.5 text-center">Total Porsi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.perMenu.map((row) => (
                      <tr key={row.menuName} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-bold text-slate-900">
                          {row.menuName}
                          {(row.unprocessedPorsiPlusCount > 0 ||
                            row.processedPorsiPlusCount > 0) && (
                            <span className="block text-[11px] font-normal text-slate-500">
                              Termasuk Porsi +:{' '}
                              {row.unprocessedPorsiPlusCount +
                                row.processedPorsiPlusCount}{' '}
                              porsi
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-bold text-amber-700 tabular-nums">
                          {row.unprocessedPortions}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-bold text-emerald-700 tabular-nums">
                          {row.processedPortions}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-extrabold text-slate-900 tabular-nums">
                          {row.totalPortions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
