import React, { useMemo, useState } from 'react';
import {
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildMenuPrepSummary } from '../utils/exportSpreadsheet';
import { formatRp } from '../utils/format';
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

  const menuPrepSummary = useMemo(
    () => buildMenuPrepSummary(scopedOrders),
    [scopedOrders]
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
