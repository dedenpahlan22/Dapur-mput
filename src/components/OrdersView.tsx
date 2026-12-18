import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Landmark,
  Link2,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { Order, PaymentMethod } from '../types/mputpos';
import {
  buildWhatsAppSummary,
  exportSheetToCSV,
  exportSheetToExcel,
} from '../utils/exportSpreadsheet';
import { formatRp, formatTimeShort } from '../utils/format';
import { OrderFormModal } from './OrderFormModal';
import { ShareOrderLinkModal } from './ShareOrderLinkModal';
import { SheetSelectDropdown } from './SheetSelectDropdown';

export const OrdersView: React.FC = () => {
  const {
    store,
    sheets,
    areas,
    menuItems,
    orders,
    expenses,
    operationalExpenses,
    activeSheetId,
    setActiveSheetId,
    createSheet,
    renameSheet,
    toggleOrderPaid,
    toggleOrderProcessed,
    deleteOrder,
  } = useStore();

  const [sheetScope, setSheetScope] = useState<'active' | 'all'>('active');
  const [selectedAreaId, setSelectedAreaId] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [processFilter, setProcessFilter] = useState<'all' | 'unprocessed' | 'processed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showControls, setShowControls] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('mputpos_orders_controls_visible');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const toggleControlsVisible = () => {
    setShowControls((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('mputpos_orders_controls_visible', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Order form modal
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);

  // Share link modal
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Sheet create / rename modal
  const [sheetModalMode, setSheetModalMode] = useState<'create' | 'rename' | null>(null);
  const [sheetNameInput, setSheetNameInput] = useState('');
  const [sheetDateInput, setSheetDateInput] = useState('');
  const [savingSheet, setSavingSheet] = useState(false);

  // Export modal
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [exportingType, setExportingType] = useState<'xlsx' | 'csv' | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Inline delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Payment method picker modal
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(null);
  const [updatingPayment, setUpdatingPayment] = useState(false);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0] || null,
    [sheets, activeSheetId]
  );

  const sheetNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sheets) {
      map.set(s.id, s.name);
    }
    return map;
  }, [sheets]);

  const orderCountBySheet = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of orders) {
      counts[o.sheetId] = (counts[o.sheetId] || 0) + 1;
    }
    return counts;
  }, [orders]);

  const sheetOrders = useMemo(() => {
    if (sheetScope === 'all') return orders;
    return orders.filter((o) => o.sheetId === activeSheet?.id);
  }, [orders, sheetScope, activeSheet]);

  const sheetExpenses = useMemo(() => {
    if (sheetScope === 'all') return expenses;
    return expenses.filter((e) => e.sheetId === activeSheet?.id);
  }, [expenses, sheetScope, activeSheet]);

  const sheetOpExpenses = useMemo(() => {
    if (sheetScope === 'all') return operationalExpenses;
    return operationalExpenses.filter((e) => e.sheetId === activeSheet?.id);
  }, [operationalExpenses, sheetScope, activeSheet]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sheetOrders.filter((o) => {
      if (selectedAreaId !== 'ALL' && o.areaId !== selectedAreaId) return false;
      if (paymentFilter === 'paid' && !o.isPaid) return false;
      if (paymentFilter === 'paid' && paymentMethodFilter !== 'all' && o.paymentMethod !== paymentMethodFilter) {
        return false;
      }
      if (paymentFilter === 'unpaid' && o.isPaid) return false;
      const isProc = Boolean(o.isProcessed);
      if (processFilter === 'processed' && !isProc) return false;
      if (processFilter === 'unprocessed' && isProc) return false;
      if (q) {
        const matchName = o.customerName.toLowerCase().includes(q);
        const matchNotes = (o.notes || '').toLowerCase().includes(q);
        const matchItem = o.items.some((it) =>
          it.menuName.toLowerCase().includes(q)
        );
        if (!matchName && !matchNotes && !matchItem) return false;
      }
      return true;
    });
  }, [sheetOrders, selectedAreaId, paymentFilter, paymentMethodFilter, processFilter, searchQuery]);

  const sheetStats = useMemo(() => {
    const target = filteredOrders;
    const total = target.reduce((s, o) => s + o.totalAmount, 0);
    const paidOrders = target.filter((o) => o.isPaid);
    const paidTotal = paidOrders.reduce((s, o) => s + o.totalAmount, 0);
    const paidCount = paidOrders.length;
    const unpaidCount = target.length - paidCount;
    const unprocessedOrders = target.filter((o) => !o.isProcessed);
    const processedOrders = target.filter((o) => Boolean(o.isProcessed));
    const unprocessedPortions = unprocessedOrders.reduce(
      (sum, o) => sum + o.items.reduce((s, it) => s + it.qty, 0),
      0
    );
    const processedPortions = processedOrders.reduce(
      (sum, o) => sum + o.items.reduce((s, it) => s + it.qty, 0),
      0
    );
    return {
      count: target.length,
      total,
      paidCount,
      paidTotal,
      unpaidTotal: total - paidTotal,
      unpaidCount,
      unprocessedCount: unprocessedOrders.length,
      processedCount: processedOrders.length,
      unprocessedPortions,
      processedPortions,
    };
  }, [filteredOrders]);

  const openCreateOrder = () => {
    setEditingOrder(null);
    setOrderModalOpen(true);
  };

  const openEditOrder = (order: Order) => {
    setEditingOrder(order);
    setOrderModalOpen(true);
  };

  const openNewSheetModal = () => {
    setSheetModalMode('create');
    setSheetNameInput('');
    setSheetDateInput('');
  };

  const openRenameSheetModal = () => {
    if (!activeSheet) return;
    setSheetModalMode('rename');
    setSheetNameInput(activeSheet.name);
    setSheetDateInput(activeSheet.dateLabel || '');
  };

  const handleSaveSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetNameInput.trim()) return;
    setSavingSheet(true);
    try {
      if (sheetModalMode === 'create') {
        await createSheet(sheetNameInput.trim(), sheetDateInput.trim());
        setSheetScope('active');
      } else if (sheetModalMode === 'rename' && activeSheet) {
        await renameSheet(
          activeSheet.id,
          sheetNameInput.trim(),
          sheetDateInput.trim()
        );
      }
      setSheetModalMode(null);
    } finally {
      setSavingSheet(false);
    }
  };

  const exportTargetSheet = useMemo(() => {
    if (!activeSheet) return null;
    if (sheetScope === 'all') {
      return { ...activeSheet, name: 'Semua Sheet', dateLabel: '' };
    }
    return activeSheet;
  }, [activeSheet, sheetScope]);

  const handleCopySummary = async () => {
    if (!exportTargetSheet) return;
    const text = buildWhatsAppSummary(
      exportTargetSheet,
      filteredOrders,
      store?.storeName || 'MputPos'
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setCopiedSummary(false);
    }
  };

  const activeFilterCount =
    (sheetScope === 'all' ? 1 : 0) +
    (selectedAreaId !== 'ALL' ? 1 : 0) +
    (paymentFilter !== 'all' ? 1 : 0) +
    (paymentFilter === 'paid' && paymentMethodFilter !== 'all' ? 1 : 0) +
    (processFilter !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const handleSelectOrderPayment = async (
    isPaid: boolean,
    method?: PaymentMethod
  ) => {
    if (!paymentModalOrder || updatingPayment) return;
    setUpdatingPayment(true);
    try {
      await toggleOrderPaid(paymentModalOrder.id, isPaid, method);
      setPaymentModalOrder(null);
    } catch {
      // handled by StoreContext
    } finally {
      setUpdatingPayment(false);
    }
  };

  const formatPaymentMethodLabel = (method?: PaymentMethod) => {
    if (method === 'cash') return 'Cash';
    if (method === 'qris') return 'QRIS';
    if (method === 'transfer') return 'Transfer';
    return '';
  };

  return (
    <div className="space-y-4">
      {/* Compact Show / Hide Bar for Sheet Switcher, Actions & Filters */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <SheetSelectDropdown
            sheets={sheets}
            selectedSheetId={
              sheetScope === 'all' ? 'ALL' : activeSheet?.id || ''
            }
            onSelectSheet={(id) => {
              if (id === 'ALL') {
                setSheetScope('all');
              } else {
                setSheetScope('active');
                setActiveSheetId(id);
              }
            }}
            allowAll
            allLabel="Semua Sheet"
            variant="dark"
            countBySheet={orderCountBySheet}
            totalAllCount={orders.length}
            countSuffix="pesanan"
          />
          {activeFilterCount > 0 && (
            <span className="rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700 border border-orange-200 shrink-0">
              {activeFilterCount} filter
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={toggleControlsVisible}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors shrink-0 min-h-[34px]"
        >
          {showControls ? (
            <>
              <EyeOff className="h-3.5 w-3.5" />
              <span>Sembunyikan</span>
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5" />
              <span>Tampilkan Sheet & Filter</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {showControls && (
        <div className="space-y-4">
          {/* Top Toolbar: Sheet Switcher + Share Link + Export + New Order */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setSheetScope('all')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              sheetScope === 'all'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span>Semua Sheet</span>
          </button>

          {sheets.map((sheet) => {
            const isActive =
              sheetScope === 'active' && sheet.id === activeSheet?.id;
            return (
              <button
                key={sheet.id}
                type="button"
                onClick={() => {
                  setSheetScope('active');
                  setActiveSheetId(sheet.id);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span>{sheet.name}</span>
              </button>
            );
          })}

          {activeSheet && sheetScope === 'active' && (
            <button
              type="button"
              onClick={openRenameSheetModal}
              title="Ubah nama sheet ini"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ubah Nama</span>
            </button>
          )}

          <button
            type="button"
            onClick={openNewSheetModal}
            className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-orange-400 hover:text-orange-600 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Sheet Baru</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-700 hover:bg-orange-100 whitespace-nowrap min-h-[42px]"
          >
            <Link2 className="h-4 w-4 shrink-0" />
            <span>Link Pelanggan</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[42px]"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>Ekspor</span>
          </button>

          <button
            type="button"
            onClick={openCreateOrder}
            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 active:scale-[0.98] whitespace-nowrap min-h-[42px]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Catat Pesanan</span>
          </button>
        </div>
      </div>

      {/* Filters Row: Search + Payment Filter + Process Filter + Area Filter */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama pemesan, menu, atau keterangan..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Payment Filter */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPaymentFilter('all');
                  setPaymentMethodFilter('all');
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  paymentFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Bayar
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentFilter('unpaid');
                  setPaymentMethodFilter('all');
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  paymentFilter === 'unpaid'
                    ? 'bg-white text-rose-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Belum Bayar
              </button>
              <button
                type="button"
                onClick={() => setPaymentFilter('paid')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  paymentFilter === 'paid'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lunas
              </button>
            </div>

            {/* Process Status Filter */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
              <button
                type="button"
                onClick={() => setProcessFilter('all')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  processFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Proses
              </button>
              <button
                type="button"
                onClick={() => setProcessFilter('unprocessed')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  processFilter === 'unprocessed'
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Belum Proses
              </button>
              <button
                type="button"
                onClick={() => setProcessFilter('processed')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  processFilter === 'processed'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sudah Proses
              </button>
            </div>
          </div>
        </div>

        {paymentFilter === 'paid' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-semibold text-slate-400 pr-1">
              Metode:
            </span>
            {(
              [
                { id: 'all', label: 'Semua Metode' },
                { id: 'cash', label: 'Cash' },
                { id: 'qris', label: 'QRIS' },
                { id: 'transfer', label: 'Transfer' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaymentMethodFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors min-h-[32px] ${
                  paymentMethodFilter === opt.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Area Filter Buttons */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 pr-1 shrink-0">
            <MapPin className="h-3.5 w-3.5" />
            Area:
          </span>
          <button
            type="button"
            onClick={() => setSelectedAreaId('ALL')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              selectedAreaId === 'ALL'
                ? 'bg-orange-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua Area
          </button>
          {areas.map((area) => (
            <button
              key={area.id}
              type="button"
              onClick={() => setSelectedAreaId(area.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                selectedAreaId === area.id
                  ? 'bg-orange-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {area.name}
            </button>
          ))}
        </div>
      </div>
        </div>
      )}

      {/* Compact Sheet Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Pesanan</p>
          <p className="mt-0.5 font-mono text-base sm:text-lg font-bold text-slate-900 tabular-nums">
            {sheetStats.count}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Total Omset</p>
          <p className="mt-0.5 font-mono text-base sm:text-lg font-bold text-slate-900 tabular-nums truncate">
            {formatRp(sheetStats.total)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Sudah Bayar</p>
          <p className="mt-0.5 font-mono text-base sm:text-lg font-bold text-emerald-600 tabular-nums truncate">
            {sheetStats.paidCount} ({formatRp(sheetStats.paidTotal)})
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Belum Bayar</p>
          <p className="mt-0.5 font-mono text-base sm:text-lg font-bold text-rose-600 tabular-nums truncate">
            {sheetStats.unpaidCount} ({formatRp(sheetStats.unpaidTotal)})
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">
            Status Proses
          </p>
          <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-slate-900 tabular-nums truncate">
            <span className="text-amber-700">
              {sheetStats.unprocessedPortions} blm
            </span>{' '}
            ·{' '}
            <span className="text-sky-700">
              {sheetStats.processedPortions} sdh
            </span>
          </p>
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 sm:p-12 text-center">
          <p className="font-display text-base font-bold text-slate-800">
            Belum ada pesanan di{' '}
            {sheetScope === 'all'
              ? 'semua sheet'
              : activeSheet?.name || 'sheet ini'}
          </p>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            {searchQuery ||
            selectedAreaId !== 'ALL' ||
            paymentFilter !== 'all' ||
            processFilter !== 'all'
              ? 'Tidak ada pesanan yang cocok dengan filter saat ini.'
              : 'Tekan tombol Catat Pesanan untuk mulai mencatat order pelanggan.'}
          </p>
          <button
            type="button"
            onClick={openCreateOrder}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-700 min-h-[44px]"
          >
            <Plus className="h-4 w-4" />
            Catat Pesanan Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredOrders.map((order) => {
            const isProcessed = Boolean(order.isProcessed);
            return (
              <article
                key={order.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-4 transition-colors ${
                  isProcessed
                    ? 'border-sky-200/90 hover:border-sky-300'
                    : 'border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <div>
                  {/* Header: Customer Name + Unboxed Metadata */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display text-base font-bold text-slate-900 truncate">
                          {order.customerName}
                        </h3>
                        {order.source === 'customer' && (
                          <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 shrink-0">
                            Link
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {sheetScope === 'all' && (
                          <>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              {sheetNameMap.get(order.sheetId) || 'Sheet'}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-medium text-slate-700">
                          {order.areaName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {order.items.reduce((s, i) => s + i.qty, 0)} porsi
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimeShort(order.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Two Quick Status Toggles: Bayar & Proses */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentModalOrder(order)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                        order.isPaid
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                      }`}
                      title="Ketuk untuk pilih metode pembayaran atau ubah status bayar"
                    >
                      {order.isPaid ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Sudah Bayar
                            {order.paymentMethod
                              ? ` · ${formatPaymentMethodLabel(order.paymentMethod)}`
                              : ''}
                          </span>
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span>Belum Bayar</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        toggleOrderProcessed(order.id, !isProcessed).catch(() => {});
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[36px] ${
                        isProcessed
                          ? 'bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100'
                          : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                      }`}
                      title="Ketuk untuk tandai sudah diproses (otomatis potong stok tahu)"
                    >
                      {isProcessed ? (
                        <>
                          <ChefHat className="h-3.5 w-3.5 shrink-0" />
                          <span>Sudah Proses</span>
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span>Belum Proses</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Ordered Items */}
                  <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                    {order.items.map((item, idx) => {
                      const optionText = [
                        item.variantName,
                        ...(item.addonNames || []),
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <li
                          key={item.lineId || idx}
                          className="flex items-start justify-between gap-2 py-2 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-800">
                              <span className="font-mono font-bold text-orange-600 tabular-nums mr-1.5">
                                {item.qty}x
                              </span>
                              {item.menuName}
                            </p>
                            {optionText && (
                              <p className="text-xs text-slate-500 pl-6">
                                {optionText}
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums shrink-0 pt-0.5">
                            {formatRp(item.subtotal)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Order Notes */}
                  {order.notes && (
                    <p className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">
                        Catatan:{' '}
                      </span>
                      {order.notes}
                    </p>
                  )}
                </div>

                {/* Footer: Total + Actions */}
                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      Total
                    </span>
                    <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                      {formatRp(order.totalAmount)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditOrder(order)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[38px]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit / Tambah</span>
                    </button>

                    {confirmDeleteId === order.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteOrder(order.id);
                              setConfirmDeleteId(null);
                            } catch {
                              setConfirmDeleteId(null);
                            }
                          }}
                          className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 min-h-[38px]"
                        >
                          Yakin Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 min-h-[38px]"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(order.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Hapus pesanan"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Order Form Modal */}
      <OrderFormModal
        isOpen={orderModalOpen}
        editingOrder={editingOrder}
        onClose={() => setOrderModalOpen(false)}
      />

      {/* Share Order Link Modal */}
      <ShareOrderLinkModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />

      {/* Sheet Create / Rename Modal */}
      {sheetModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setSheetModalMode(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {sheetModalMode === 'create'
                  ? 'Buat Sheet Tanggal Baru'
                  : 'Ubah Nama Sheet'}
              </h3>
              <button
                type="button"
                onClick={() => setSheetModalMode(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSheet} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Sheet
                </label>
                <input
                  type="text"
                  value={sheetNameInput}
                  onChange={(e) => setSheetNameInput(e.target.value)}
                  placeholder="Contoh: Tanggal 13 atau Batch Sabtu"
                  maxLength={60}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Keterangan Tanggal (opsional)
                </label>
                <input
                  type="text"
                  value={sheetDateInput}
                  onChange={(e) => setSheetDateInput(e.target.value)}
                  placeholder="Contoh: 13 Nov 2026"
                  maxLength={30}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSheetModalMode(null)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingSheet}
                  className="flex-1 rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60 min-h-[44px]"
                >
                  {savingSheet ? 'Menyimpan...' : 'Simpan Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Export Spreadsheet Modal */}
      {exportModalOpen && exportTargetSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setExportModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Ekspor ke Spreadsheet
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Sheet:{' '}
                  <strong className="text-slate-700">
                    {exportTargetSheet.name}
                  </strong>{' '}
                  ({filteredOrders.length} pesanan)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {exportFeedback && (
              <div
                className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  exportFeedback.type === 'err'
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {exportFeedback.text}
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={async () => {
                  setExportFeedback(null);
                  setExportingType('xlsx');
                  try {
                    const exportSheetsList =
                      sheetScope === 'all'
                        ? [...sheets].sort(
                            (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
                          )
                        : undefined;
                    const res = await exportSheetToExcel(
                      exportTargetSheet,
                      filteredOrders,
                      sheetExpenses,
                      store?.storeName || 'MputPos',
                      sheetOpExpenses,
                      {
                        menuItems,
                        areas,
                        sheets: exportSheetsList,
                      }
                    );
                    setExportFeedback({
                      type: 'ok',
                      text:
                        res === 'native-shared'
                          ? 'File Excel siap! Pilih Google Sheets, Drive, atau File untuk menyimpan.'
                          : 'File Excel (.xlsx) berhasil diunduh.',
                    });
                  } catch (err) {
                    setExportFeedback({
                      type: 'err',
                      text:
                        err instanceof Error
                          ? err.message
                          : 'Gagal mengekspor Excel.',
                    });
                  } finally {
                    setExportingType(null);
                  }
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-left hover:bg-emerald-50 disabled:opacity-60 transition-colors min-h-[60px]"
              >
                <div>
                  <p className="text-sm font-bold text-emerald-950">
                    {exportingType === 'xlsx'
                      ? 'Menyiapkan File Excel...'
                      : 'Download Excel (.xlsx)'}
                  </p>
                  <p className="text-xs text-emerald-700">
                    {sheetScope === 'all'
                      ? `Tab terpisah per sheet (${sheets.length} sheet) + Rekap Menu & Modal/Omset`
                      : 'Format tabel per Area (Google Sheets) + Rekap Menu & Modal/Omset'}
                  </p>
                </div>
                <Download className="h-5 w-5 text-emerald-700 shrink-0" />
              </button>

              <button
                type="button"
                disabled={exportingType !== null}
                onClick={async () => {
                  setExportFeedback(null);
                  setExportingType('csv');
                  try {
                    const exportSheetsList =
                      sheetScope === 'all'
                        ? [...sheets].sort(
                            (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
                          )
                        : undefined;
                    const res = await exportSheetToCSV(
                      exportTargetSheet,
                      filteredOrders,
                      store?.storeName || 'MputPos',
                      {
                        menuItems,
                        areas,
                        sheets: exportSheetsList,
                      }
                    );
                    setExportFeedback({
                      type: 'ok',
                      text:
                        res === 'native-shared'
                          ? 'File CSV siap! Pilih Google Sheets atau Simpan ke Perangkat.'
                          : 'File CSV berhasil diunduh.',
                    });
                  } catch (err) {
                    setExportFeedback({
                      type: 'err',
                      text:
                        err instanceof Error
                          ? err.message
                          : 'Gagal mengekspor CSV.',
                    });
                  } finally {
                    setExportingType(null);
                  }
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 disabled:opacity-60 transition-colors min-h-[60px]"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {exportingType === 'csv'
                      ? 'Menyiapkan File CSV...'
                      : 'Download CSV (Google Sheets)'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Format kolom menu & rekap per Area siap impor Google Sheets
                  </p>
                </div>
                <FileSpreadsheet className="h-5 w-5 text-slate-600 shrink-0" />
              </button>

              <button
                type="button"
                onClick={handleCopySummary}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 transition-colors min-h-[60px]"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {copiedSummary
                      ? 'Tersalin ke Clipboard!'
                      : 'Salin Rekap WhatsApp'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Rekap jumlah porsi & daftar pesanan siap kirim
                  </p>
                </div>
                <Copy className="h-5 w-5 text-orange-600 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Method Selection Modal */}
      {paymentModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => !updatingPayment && setPaymentModalOrder(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pilih Metode Pembayaran"
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Pilih Metode Pembayaran
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 truncate">
                  {paymentModalOrder.customerName} ·{' '}
                  <strong className="font-mono text-slate-800">
                    {formatRp(paymentModalOrder.totalAmount)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                disabled={updatingPayment}
                onClick={() => setPaymentModalOrder(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {(
                [
                  {
                    id: 'cash',
                    label: 'Cash',
                    desc: 'Pembayaran tunai langsung',
                    Icon: Banknote,
                    accent: 'text-emerald-700 bg-emerald-50',
                  },
                  {
                    id: 'qris',
                    label: 'QRIS',
                    desc: 'Pembayaran via scan QRIS',
                    Icon: QrCode,
                    accent: 'text-sky-700 bg-sky-50',
                  },
                  {
                    id: 'transfer',
                    label: 'Transfer',
                    desc: 'Transfer rekening bank (BCA)',
                    Icon: Landmark,
                    accent: 'text-indigo-700 bg-indigo-50',
                  },
                ] as const
              ).map(({ id, label, desc, Icon, accent }) => {
                const isSelected =
                  paymentModalOrder.isPaid &&
                  paymentModalOrder.paymentMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={updatingPayment}
                    onClick={() => handleSelectOrderPayment(true, id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.99] disabled:opacity-60 min-h-[60px] ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-200'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {label}
                        </p>
                        <p className="text-xs text-slate-500">{desc}</p>
                      </div>
                    </div>
                    {isSelected && (
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white shrink-0">
                        <Check className="h-4 w-4" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {paymentModalOrder.isPaid && (
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={updatingPayment}
                  onClick={() => handleSelectOrderPayment(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60 min-h-[42px]"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Ubah ke Belum Bayar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
