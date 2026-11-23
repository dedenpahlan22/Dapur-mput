import React, { useMemo, useState } from 'react';
import { Calculator, ChevronLeft } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { SheetSelectDropdown } from './SheetSelectDropdown';
import { TahuStockPanel } from './TahuStockPanel';

interface TahuStockViewProps {
  onBack: () => void;
}

export const TahuStockView: React.FC<TahuStockViewProps> = ({ onBack }) => {
  const { sheets, orders, activeSheetId, setActiveSheetId } = useStore();
  const [scope, setScope] = useState<'sheet' | 'all'>('sheet');

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0] || null,
    [sheets, activeSheetId]
  );

  const scopedOrders = useMemo(() => {
    if (scope === 'all') return orders;
    return orders.filter((o) => o.sheetId === activeSheet?.id);
  }, [orders, scope, activeSheet]);

  return (
    <div className="space-y-4">
      {/* Top Bar matching Pengeluaran dedicated view */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shrink-0"
            aria-label="Kembali ke Pesanan"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 border border-orange-200/80 shrink-0">
              <Calculator className="h-5 w-5" />
            </span>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
              Stok Tahu, Pong & Dessert
            </h1>
          </div>
        </div>
      </div>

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

      <TahuStockPanel
        orders={scopedOrders}
        scopeLabel={
          scope === 'all' ? 'Semua Sheet' : activeSheet?.name || 'Sheet Aktif'
        }
        defaultExpanded
      />
    </div>
  );
};
