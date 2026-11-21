import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Edit3,
  Plus,
  Receipt,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type {
  OperationalExpense,
  OperationalExpenseCategory,
} from '../types/mputpos';
import { formatRp, sanitizeNonNegNumber } from '../utils/format';
import { SheetSelectDropdown } from './SheetSelectDropdown';

interface ExpensesViewProps {
  onBack: () => void;
}

const EXPENSE_CATEGORIES: {
  id: OperationalExpenseCategory;
  label: string;
  emoji: string;
  badgeClass: string;
}[] = [
  {
    id: 'listrik_air',
    label: 'Listrik & Air',
    emoji: '💡',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'sewa',
    label: 'Sewa',
    emoji: '🏠',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    id: 'gaji',
    label: 'Gaji',
    emoji: '👤',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    id: 'transport',
    label: 'Transport',
    emoji: '🚚',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    id: 'operasional',
    label: 'Operasional',
    emoji: '💼',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    id: 'lainnya',
    label: 'Lainnya',
    emoji: '📦',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
];

function getTodayIso(): string {
  return new Date().toLocaleDateString('en-CA');
}

function formatDisplayDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({ onBack }) => {
  const {
    sheets,
    orders,
    expenses,
    operationalExpenses,
    activeSheetId,
    setActiveSheetId,
    createOperationalExpense,
    updateOperationalExpense,
    deleteOperationalExpense,
  } = useStore();

  const [scope, setScope] = useState<'sheet' | 'all'>('sheet');
  const [selectedCategory, setSelectedCategory] = useState<
    'ALL' | OperationalExpenseCategory
  >('ALL');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OperationalExpense | null>(null);
  const [sheetInput, setSheetInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [categoryInput, setCategoryInput] =
    useState<OperationalExpenseCategory>('operasional');
  const [amountInput, setAmountInput] = useState('');
  const [dateInput, setDateInput] = useState(getTodayIso());
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0] || null,
    [sheets, activeSheetId]
  );

  const scopedOpExpenses = useMemo(() => {
    if (scope === 'all') return operationalExpenses;
    return operationalExpenses.filter((item) => item.sheetId === activeSheet?.id);
  }, [operationalExpenses, scope, activeSheet]);

  const filteredExpenses = useMemo(() => {
    return scopedOpExpenses.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) {
        return false;
      }
      return true;
    });
  }, [scopedOpExpenses, selectedCategory]);

  const totalAmount = useMemo(
    () => filteredExpenses.reduce((sum, it) => sum + it.amount, 0),
    [filteredExpenses]
  );

  // Live revenue & profit connection for selected scope
  const financialImpact = useMemo(() => {
    const scopedOrders =
      scope === 'all'
        ? orders
        : orders.filter((o) => o.sheetId === activeSheet?.id);
    const scopedIngredientExpenses =
      scope === 'all'
        ? expenses
        : expenses.filter((e) => e.sheetId === activeSheet?.id);

    const grossRevenue = scopedOrders.reduce((s, o) => s + o.totalAmount, 0);
    const ingredientCost = scopedIngredientExpenses.reduce(
      (s, e) => s + e.amount,
      0
    );
    const operationalCost = scopedOpExpenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = grossRevenue - ingredientCost - operationalCost;

    return {
      grossRevenue,
      ingredientCost,
      operationalCost,
      netProfit,
    };
  }, [scope, activeSheet, orders, expenses, scopedOpExpenses]);

  const selectedCategoryMeta =
    selectedCategory === 'ALL'
      ? null
      : EXPENSE_CATEGORIES.find((c) => c.id === selectedCategory) || null;

  const openAddModal = () => {
    setEditingItem(null);
    setSheetInput(activeSheet?.id || sheets[0]?.id || '');
    setTitleInput('');
    setCategoryInput(selectedCategory === 'ALL' ? 'operasional' : selectedCategory);
    setAmountInput('');
    setDateInput(getTodayIso());
    setNotesInput('');
    setModalOpen(true);
  };

  const openEditModal = (item: OperationalExpense) => {
    setEditingItem(item);
    setSheetInput(item.sheetId || activeSheet?.id || sheets[0]?.id || '');
    setTitleInput(item.title);
    setCategoryInput(item.category);
    setAmountInput(String(item.amount));
    setDateInput(item.expenseDate || getTodayIso());
    setNotesInput(item.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim()) return;
    const targetSheetId = sheetInput || activeSheet?.id || sheets[0]?.id || '';
    if (!targetSheetId) return;
    setSaving(true);
    try {
      const payload = {
        sheetId: targetSheetId,
        title: titleInput.trim(),
        category: categoryInput,
        amount: sanitizeNonNegNumber(amountInput.replace(/\D/g, '') || 0),
        expenseDate: dateInput || getTodayIso(),
        notes: notesInput.trim(),
      };
      if (editingItem) {
        await updateOperationalExpense(editingItem.id, payload);
      } else {
        await createOperationalExpense(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Back + Wallet Icon + Pengeluaran + "+ Tambah" */}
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
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200/80 shrink-0">
              <Wallet className="h-5 w-5" />
            </span>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
              Pengeluaran
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs hover:bg-emerald-600 active:scale-[0.98] shrink-0 min-h-[42px]"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah</span>
        </button>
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

      {/* Total Summary Card + Live Omset Bersih Impact */}
      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 space-y-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Receipt className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
              TOTAL PENGELUARAN ({scope === 'all' ? 'SEMUA SHEET' : activeSheet?.name || 'SHEET'})
            </p>
            <p className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {formatRp(totalAmount)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {filteredExpenses.length} catatan pengeluaran selain modal bahan
            </p>
          </div>
        </div>

        {/* Connected Omset & Omset Bersih Strip */}
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/90 border border-amber-200/70 p-2.5 text-xs">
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

      {/* Category Filter Dropdown */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setCategoryMenuOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 min-h-[48px]"
        >
          <span className="flex items-center gap-2">
            {selectedCategoryMeta ? (
              <>
                <span>{selectedCategoryMeta.emoji}</span>
                <span>{selectedCategoryMeta.label}</span>
              </>
            ) : (
              <span>Semua kategori</span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${
              categoryMenuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {categoryMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setCategoryMenuOpen(false)}
            />
            <div className="relative z-30 mt-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setCategoryMenuOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'bg-emerald-500 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Check
                  className={`h-4 w-4 shrink-0 ${
                    selectedCategory === 'ALL' ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                <span>Semua kategori</span>
              </button>

              {EXPENSE_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setCategoryMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-emerald-500 text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Check
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                    <span>{cat.emoji}</span>
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <p className="font-display text-base font-bold text-slate-800">
            Belum ada catatan pengeluaran untuk{' '}
            {scope === 'all' ? 'semua sheet' : activeSheet?.name || 'sheet ini'}
          </p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Catat pengeluaran listrik, air, sewa, gaji, transport, atau operasional lainnya di sheet ini. Otomatis mengurangi Omset Bersih di Laporan.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-600 min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Pengeluaran</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredExpenses.map((item) => {
            const cat =
              EXPENSE_CATEGORIES.find((c) => c.id === item.category) ||
              EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
            const sheetName = item.sheetId
              ? sheets.find((s) => s.id === item.sheetId)?.name
              : 'Belum Terkait Sheet';

            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 hover:border-slate-300 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-base ${cat.badgeClass}`}
                  >
                    {cat.emoji}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {item.title}
                      </p>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${cat.badgeClass}`}
                      >
                        {cat.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDisplayDate(item.expenseDate)}
                      {scope === 'all' && sheetName ? ` · ${sheetName}` : ''}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatRp(item.amount)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`Edit ${item.title}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    {confirmDeleteId === item.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteOperationalExpense(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white"
                      >
                        Hapus
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Hapus ${item.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Operational Expense Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingItem ? 'Edit Pengeluaran' : 'Tambah Pengeluaran'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Masuk ke Sheet
                </label>
                <select
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none min-h-[44px]"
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
                  Kategori Pengeluaran
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {EXPENSE_CATEGORIES.map((cat) => {
                    const active = categoryInput === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryInput(cat.id)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors min-h-[40px] ${
                          active
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{cat.emoji}</span>
                        <span className="truncate">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama / Keterangan Pengeluaran
                </label>
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Contoh: Token Listrik, Sewa Lapak, Bensin"
                  maxLength={80}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nominal (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) =>
                      setAmountInput(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="Contoh: 50000"
                    required
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none min-h-[44px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Catatan Tambahan (opsional)
                </label>
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Contoh: Pembayaran bulan November"
                  maxLength={200}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none min-h-[44px]"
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
                  disabled={saving}
                  className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-60 min-h-[44px]"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Pengeluaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
