import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Copy,
  Edit3,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { Expense } from '../types/mputpos';
import { formatRp, sanitizeNonNegNumber } from '../utils/format';
import { SheetSelectDropdown } from './SheetSelectDropdown';

interface IngredientsViewProps {
  onBack: () => void;
}

export const IngredientsView: React.FC<IngredientsViewProps> = ({ onBack }) => {
  const {
    sheets,
    orders,
    expenses,
    operationalExpenses,
    activeSheetId,
    setActiveSheetId,
    createExpense,
    updateExpense,
    deleteExpense,
    seedBasicIngredientsForSheet,
    copyExpensesFromSheet,
  } = useStore();

  const [scope, setScope] = useState<'sheet' | 'all'>('sheet');

  // Add / Edit Ingredient Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expName, setExpName] = useState('');
  const [expUnit, setExpUnit] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0] || null,
    [sheets, activeSheetId]
  );

  const scopedExpenses = useMemo(() => {
    if (scope === 'all') return expenses;
    return expenses.filter((e) => e.sheetId === activeSheet?.id);
  }, [expenses, scope, activeSheet]);

  const financialImpact = useMemo(() => {
    const scopedOrders =
      scope === 'all'
        ? orders
        : orders.filter((o) => o.sheetId === activeSheet?.id);
    const scopedOpExpenses =
      scope === 'all'
        ? operationalExpenses
        : operationalExpenses.filter((e) => e.sheetId === activeSheet?.id);

    const grossRevenue = scopedOrders.reduce((s, o) => s + o.totalAmount, 0);
    const ingredientCost = scopedExpenses.reduce((s, e) => s + e.amount, 0);
    const operationalCost = scopedOpExpenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = grossRevenue - ingredientCost - operationalCost;

    return {
      grossRevenue,
      ingredientCost,
      operationalCost,
      netProfit,
    };
  }, [scope, activeSheet, orders, scopedExpenses, operationalExpenses]);

  const otherSheetsWithExpenses = useMemo(
    () =>
      sheets.filter(
        (s) =>
          s.id !== activeSheet?.id &&
          expenses.some((e) => e.sheetId === s.id)
      ),
    [sheets, activeSheet, expenses]
  );

  const openAddExpense = () => {
    setEditingExpense(null);
    setExpName('');
    setExpUnit('');
    setExpAmount('');
    setModalOpen(true);
  };

  const openEditExpense = (exp: Expense) => {
    setEditingExpense(exp);
    setExpName(exp.name);
    setExpUnit(exp.unitNote || '');
    setExpAmount(String(exp.amount));
    setModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expName.trim() || !activeSheet) return;
    setSavingExp(true);
    try {
      const amountNum = sanitizeNonNegNumber(expAmount.replace(/\D/g, '') || 0);
      if (editingExpense) {
        await updateExpense(editingExpense.id, {
          name: expName.trim(),
          unitNote: expUnit.trim(),
          amount: amountNum,
        });
      } else {
        await createExpense({
          sheetId: activeSheet.id,
          name: expName.trim(),
          unitNote: expUnit.trim(),
          amount: amountNum,
        });
      }
      setModalOpen(false);
    } finally {
      setSavingExp(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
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
              <Package className="h-5 w-5" />
            </span>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
              Modal & List Harga Bahan
            </h1>
          </div>
        </div>

        {scope === 'sheet' && activeSheet && (
          <button
            type="button"
            onClick={openAddExpense}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs hover:bg-orange-700 active:scale-[0.98] shrink-0 min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </button>
        )}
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
            Semua Sheet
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

      {/* Summary Card + Omset Bersih Impact */}
      <div className="rounded-2xl border border-orange-200/80 bg-orange-50/50 p-4 space-y-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
            <Package className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
              TOTAL MODAL BAHAN ({scope === 'all' ? 'SEMUA SHEET' : activeSheet?.name || 'SHEET'})
            </p>
            <p className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {formatRp(financialImpact.ingredientCost)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {scopedExpenses.length} item bahan tercatat
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/90 border border-orange-200/70 p-2.5 text-xs">
          <div>
            <p className="text-[10px] font-semibold text-slate-500">Omset Kotor</p>
            <p className="font-mono font-bold text-slate-900 tabular-nums truncate">
              {formatRp(financialImpact.grossRevenue)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-slate-500">Modal + Keluar</p>
            <p className="font-mono font-bold text-amber-700 tabular-nums truncate">
              {formatRp(
                financialImpact.ingredientCost + financialImpact.operationalCost
              )}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-slate-500">Omset Bersih</p>
            <p
              className={`font-mono font-extrabold tabular-nums truncate ${
                financialImpact.netProfit >= 0
                  ? 'text-emerald-600'
                  : 'text-rose-600'
              }`}
            >
              {formatRp(financialImpact.netProfit)}
            </p>
          </div>
        </div>
      </div>

      {/* Modal & List Harga Bahan Card */}
      <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        {scopedExpenses.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-700">
              Belum ada list modal bahan untuk{' '}
              {scope === 'all' ? 'semua sheet' : activeSheet?.name || 'sheet ini'}.
            </p>
            {scope === 'sheet' && activeSheet && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => seedBasicIngredientsForSheet(activeSheet.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 min-h-[40px]"
                >
                  <Check className="h-3.5 w-3.5 text-orange-600" />
                  <span>Isi Bahan Dasar (Terigu, Sagu, Tahu, Ayam)</span>
                </button>

                {otherSheetsWithExpenses[0] && (
                  <button
                    type="button"
                    onClick={() =>
                      copyExpensesFromSheet(
                        otherSheetsWithExpenses[0].id,
                        activeSheet.id
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 min-h-[40px]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin dari {otherSheetsWithExpenses[0].name}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {scopedExpenses.map((exp) => {
              const sheetName =
                scope === 'all'
                  ? sheets.find((s) => s.id === exp.sheetId)?.name
                  : '';
              return (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {exp.name}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <span>{exp.unitNote || 'Tanpa keterangan takaran'}</span>
                      {sheetName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{sheetName}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {formatRp(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditExpense(exp)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`Edit ${exp.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    {confirmDeleteId === exp.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteExpense(exp.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        Hapus
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(exp.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Hapus ${exp.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between bg-slate-50 px-5 py-3.5">
              <span className="text-xs font-bold text-slate-600">
                Total Modal Bahan Tercatat
              </span>
              <span className="font-mono text-base font-extrabold text-amber-700 tabular-nums">
                {formatRp(financialImpact.ingredientCost)}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Modal Tambah / Edit Bahan Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingExpense ? 'Edit Bahan Modal' : 'Tambah Bahan Modal'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Bahan
                </label>
                <input
                  type="text"
                  value={expName}
                  onChange={(e) => setExpName(e.target.value)}
                  placeholder="Contoh: Terigu, Sagu, Tahu, Ayam, Minyak"
                  maxLength={80}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Takaran / Catatan (opsional)
                </label>
                <input
                  type="text"
                  value={expUnit}
                  onChange={(e) => setExpUnit(e.target.value)}
                  placeholder="Contoh: 2 kg / 1 papan / 1 liter"
                  maxLength={40}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Harga Modal (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value.replace(/\D/g, ''))}
                  placeholder="Contoh: 25000"
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingExp}
                  className="flex-1 rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60 min-h-[44px]"
                >
                  {savingExp ? 'Menyimpan...' : 'Simpan Modal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
