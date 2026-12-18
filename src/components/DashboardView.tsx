import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Clock,
  Landmark,
  QrCode,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildMenuPrepSummary } from '../utils/exportSpreadsheet';
import { formatRp } from '../utils/format';
import { calculateTahuAndPongSummary } from '../utils/tahuStock';
import { DashboardCharts } from './DashboardCharts';
import { SheetSelectDropdown } from './SheetSelectDropdown';

interface DashboardViewProps {
  onOpenExpenses?: () => void;
  onOpenIngredients?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onOpenExpenses,
  onOpenIngredients,
}) => {
  const {
    sheets,
    menuItems,
    orders,
    expenses,
    operationalExpenses,
    activeSheetId,
    setActiveSheetId,
  } = useStore();

  const [scope, setScope] = useState<'sheet' | 'all'>('sheet');

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0] || null,
    [sheets, activeSheetId]
  );

  const scopedOrders = useMemo(() => {
    if (scope === 'all') return orders;
    return orders.filter((o) => o.sheetId === activeSheet?.id);
  }, [orders, scope, activeSheet]);

  const scopedExpenses = useMemo(() => {
    if (scope === 'all') return expenses;
    return expenses.filter((e) => e.sheetId === activeSheet?.id);
  }, [expenses, scope, activeSheet]);

  const scopedOpExpenses = useMemo(() => {
    if (scope === 'all') return operationalExpenses;
    return operationalExpenses.filter((e) => e.sheetId === activeSheet?.id);
  }, [operationalExpenses, scope, activeSheet]);

  const financial = useMemo(() => {
    const grossRevenue = scopedOrders.reduce((s, o) => s + o.totalAmount, 0);
    const paidRevenue = scopedOrders
      .filter((o) => o.isPaid)
      .reduce((s, o) => s + o.totalAmount, 0);
    const unpaidRevenue = grossRevenue - paidRevenue;
    const ingredientCost = scopedExpenses.reduce((s, e) => s + e.amount, 0);
    const operationalCost = scopedOpExpenses.reduce((s, e) => s + e.amount, 0);
    const totalCost = ingredientCost + operationalCost;
    const netProfit = grossRevenue - totalCost;
    return {
      grossRevenue,
      paidRevenue,
      unpaidRevenue,
      ingredientCost,
      operationalCost,
      totalCost,
      netProfit,
      orderCount: scopedOrders.length,
    };
  }, [scopedOrders, scopedExpenses, scopedOpExpenses]);

  const paymentBreakdown = useMemo(() => {
    let cashAmount = 0;
    let cashCount = 0;
    let qrisAmount = 0;
    let qrisCount = 0;
    let transferAmount = 0;
    let transferCount = 0;
    let unspecifiedAmount = 0;
    let unspecifiedCount = 0;
    let unpaidAmount = 0;
    let unpaidCount = 0;

    for (const o of scopedOrders) {
      if (!o.isPaid) {
        unpaidAmount += o.totalAmount;
        unpaidCount += 1;
        continue;
      }
      if (o.paymentMethod === 'cash') {
        cashAmount += o.totalAmount;
        cashCount += 1;
      } else if (o.paymentMethod === 'qris') {
        qrisAmount += o.totalAmount;
        qrisCount += 1;
      } else if (o.paymentMethod === 'transfer') {
        transferAmount += o.totalAmount;
        transferCount += 1;
      } else {
        unspecifiedAmount += o.totalAmount;
        unspecifiedCount += 1;
      }
    }

    return {
      cash: { amount: cashAmount, count: cashCount },
      qris: { amount: qrisAmount, count: qrisCount },
      transfer: { amount: transferAmount, count: transferCount },
      unspecified: { amount: unspecifiedAmount, count: unspecifiedCount },
      unpaid: { amount: unpaidAmount, count: unpaidCount },
    };
  }, [scopedOrders]);

  const menuPrepSummary = useMemo(
    () => buildMenuPrepSummary(scopedOrders),
    [scopedOrders]
  );

  const perMenuStatusSummary = useMemo(
    () =>
      calculateTahuAndPongSummary(scopedOrders, menuItems, {
        aci: 0,
        walik: 0,
        seuhah: 0,
      }),
    [scopedOrders, menuItems]
  );

  return (
    <div className="space-y-5">
      {/* Scope & Sheet Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setScope('sheet')}
            className={`flex-1 sm:flex-initial rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
              scope === 'sheet'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Per Sheet ({activeSheet?.name || 'Aktif'})
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`flex-1 sm:flex-initial rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[38px] ${
              scope === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Total Semua Sheet
          </button>
        </div>

        {scope === 'sheet' && (
          <div className="flex items-center">
            <SheetSelectDropdown
              sheets={sheets}
              selectedSheetId={activeSheet?.id || ''}
              onSelectSheet={setActiveSheetId}
              variant="light"
            />
          </div>
        )}
      </div>

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Omset Kotor
            </span>
            <Wallet className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatRp(financial.grossRevenue)}
          </p>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <span>Lunas: {formatRp(financial.paidRevenue)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-600">
              Belum: {formatRp(financial.unpaidRevenue)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Total Modal Bahan
            </span>
            <TrendingDown className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-amber-700 tabular-nums">
            {formatRp(financial.ingredientCost)}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>{scopedExpenses.length} item bahan</span>
            {onOpenIngredients && (
              <button
                type="button"
                onClick={onOpenIngredients}
                className="font-bold text-orange-600 hover:underline"
              >
                Kelola →
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Pengeluaran Lainnya
            </span>
            <Receipt className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-rose-700 tabular-nums">
            {formatRp(financial.operationalCost)}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>{scopedOpExpenses.length} catatan</span>
            {onOpenExpenses && (
              <button
                type="button"
                onClick={onOpenExpenses}
                className="font-bold text-emerald-700 hover:underline"
              >
                Kelola →
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Omset Bersih (Laba)
            </span>
            <TrendingUp
              className={`h-4 w-4 ${
                financial.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
              }`}
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-extrabold tabular-nums ${
              financial.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {formatRp(financial.netProfit)}
          </p>
          <p className="mt-2 text-xs font-medium text-slate-500">
            Status:{' '}
            <span
              className={
                financial.netProfit >= 0
                  ? 'font-bold text-emerald-700'
                  : 'font-bold text-rose-700'
              }
            >
              {financial.netProfit >= 0 ? 'Untung' : 'Rugi'}
            </span>{' '}
            · {financial.orderCount} pesanan
          </p>
        </div>
      </div>

      {/* Rincian Metode Pembayaran (Cash, QRIS, Transfer) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Rincian Metode Pembayaran
            </h2>
            <p className="text-xs text-slate-500">
              Total pemasukan lunas per metode pembayaran ({scope === 'all' ? 'semua sheet' : activeSheet?.name || 'sheet aktif'})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-bold text-emerald-700 tabular-nums">
              Total Lunas: {formatRp(financial.paidRevenue)}
            </span>
            {paymentBreakdown.unpaid.count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 font-bold text-rose-700 tabular-nums">
                <Clock className="h-3 w-3" />
                Belum Bayar ({paymentBreakdown.unpaid.count}):{' '}
                {formatRp(paymentBreakdown.unpaid.amount)}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          {(
            [
              {
                key: 'cash',
                label: 'Cash (Tunai)',
                data: paymentBreakdown.cash,
                Icon: Banknote,
                iconClass: 'bg-emerald-50 text-emerald-700',
                barClass: 'bg-emerald-500',
                textClass: 'text-emerald-700',
              },
              {
                key: 'qris',
                label: 'QRIS',
                data: paymentBreakdown.qris,
                Icon: QrCode,
                iconClass: 'bg-sky-50 text-sky-700',
                barClass: 'bg-sky-500',
                textClass: 'text-sky-700',
              },
              {
                key: 'transfer',
                label: 'Transfer Bank',
                data: paymentBreakdown.transfer,
                Icon: Landmark,
                iconClass: 'bg-indigo-50 text-indigo-700',
                barClass: 'bg-indigo-500',
                textClass: 'text-indigo-700',
              },
            ] as const
          ).map(({ key, label, data, Icon, iconClass, barClass, textClass }) => {
            const pct =
              financial.paidRevenue > 0
                ? Math.round((data.amount / financial.paidRevenue) * 100)
                : 0;
            return (
              <div key={key} className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-slate-900">{label}</p>
                      <p className="text-[11px] text-slate-500">
                        {data.count} pesanan
                      </p>
                    </div>
                  </div>
                  <span className={`font-mono text-xs font-bold ${textClass} tabular-nums`}>
                    {pct}%
                  </span>
                </div>

                <p className="font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                  {formatRp(data.amount)}
                </p>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${barClass} transition-all duration-300`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {paymentBreakdown.unspecified.count > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Pesanan lunas sebelumnya (belum pilih metode):{' '}
              <strong className="text-slate-800">
                {paymentBreakdown.unspecified.count} pesanan
              </strong>
            </span>
            <span className="font-mono font-bold text-slate-800 tabular-nums">
              {formatRp(paymentBreakdown.unspecified.amount)}
            </span>
          </div>
        )}
      </section>

      {/* Interactive Charts & Diagrams */}
      <DashboardCharts
        scope={scope}
        activeSheet={activeSheet}
        sheets={sheets}
        allOrders={orders}
        allExpenses={expenses}
        allOperationalExpenses={operationalExpenses}
        scopedOrders={scopedOrders}
        scopedExpenses={scopedExpenses}
        scopedOperationalExpenses={scopedOpExpenses}
      />

      {/* Total Setiap Menu Tercatat (Belum Proses vs Sudah Proses) — Moved from Stok */}
      <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Total Setiap Menu Tercatat
            </h2>
            <p className="text-xs text-slate-500">
              Rincian porsi belum diproses dan sudah diproses
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span className="text-amber-700">
              Belum Proses: {perMenuStatusSummary.unprocessedPortionCount} porsi
            </span>
            <span className="text-emerald-700">
              Sudah Proses: {perMenuStatusSummary.processedPortionCount} porsi
            </span>
            <span className="text-slate-900">
              Total: {perMenuStatusSummary.totalPortionCount} porsi
            </span>
          </div>
        </div>

        {perMenuStatusSummary.perMenu.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada pesanan menu tercatat pada cakupan ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-2.5">Menu</th>
                  <th className="px-3 py-2.5 text-center">Belum Proses</th>
                  <th className="px-3 py-2.5 text-center">Sudah Proses</th>
                  <th className="px-5 py-2.5 text-center">Total Porsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {perMenuStatusSummary.perMenu.map((row) => (
                  <tr key={row.menuName} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-bold text-slate-900">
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
                    <td className="px-5 py-2.5 text-center font-mono font-extrabold text-slate-900 tabular-nums">
                      {row.totalPortions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Rekap Porsi Menu Terjual */}
      <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Rekap Porsi Menu Terjual
          </h2>
          <p className="text-xs text-slate-500">
            Ringkasan jumlah masak & penjualan per varian
          </p>
        </div>

        {menuPrepSummary.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Belum ada pesanan masuk pada cakupan ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {menuPrepSummary.map((row, idx) => (
              <div
                key={`${row.menuName}-${row.detail}-${idx}`}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {row.menuName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{row.detail}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-extrabold text-orange-600 tabular-nums">
                    {row.totalQty} porsi
                  </p>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    {formatRp(row.totalRevenue)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
