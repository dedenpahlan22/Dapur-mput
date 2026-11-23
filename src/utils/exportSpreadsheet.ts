import * as XLSX from 'xlsx';
import type { Timestamp } from 'firebase/firestore';
import type {
  Area,
  Expense,
  MenuItem,
  OperationalExpense,
  Order,
  Sheet,
} from '../types/mputpos';
import { formatRp } from './format';

function getTimestampMillis(ts?: Timestamp | null): number {
  if (!ts) return 0;
  try {
    return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
  } catch {
    return 0;
  }
}

function formatOrderItemsSummary(order: Order): string {
  return order.items
    .map((item) => {
      const details: string[] = [];
      if (item.variantName) details.push(item.variantName);
      if (item.addonNames && item.addonNames.length > 0) {
        details.push(item.addonNames.join(', '));
      }
      const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
      return `${item.qty}x ${item.menuName}${suffix}`;
    })
    .join('; ');
}

export function buildMenuPrepSummary(orders: Order[]) {
  const map = new Map<
    string,
    { menuName: string; detail: string; totalQty: number; totalRevenue: number }
  >();

  for (const order of orders) {
    for (const item of order.items) {
      const detailParts: string[] = [];
      if (item.variantName) detailParts.push(item.variantName);
      if (item.addonNames && item.addonNames.length > 0) {
        detailParts.push(item.addonNames.join(', '));
      }
      const detail = detailParts.join(' + ') || 'Standar';
      const key = `${item.menuName}__${detail}`;
      const existing = map.get(key);
      if (existing) {
        existing.totalQty += item.qty;
        existing.totalRevenue += item.subtotal;
      } else {
        map.set(key, {
          menuName: item.menuName,
          detail,
          totalQty: item.qty,
          totalRevenue: item.subtotal,
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
}

interface CapacitorPlugins {
  Filesystem?: {
    writeFile: (options: {
      path: string;
      data: string;
      directory: string;
    }) => Promise<{ uri: string }>;
    getUri: (options: {
      path: string;
      directory: string;
    }) => Promise<{ uri: string }>;
  };
  Share?: {
    share: (options: {
      title?: string;
      text?: string;
      url?: string;
      dialogTitle?: string;
    }) => Promise<unknown>;
  };
}

function getCapacitor() {
  if (typeof window === 'undefined') return null;
  return (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: CapacitorPlugins;
      };
    }
  ).Capacitor ?? null;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function shareNativeFile(
  fileName: string,
  base64Data: string,
  dialogTitle: string
): Promise<boolean> {
  const cap = getCapacitor();
  if (!cap?.isNativePlatform?.()) return false;

  const fs = cap.Plugins?.Filesystem;
  const share = cap.Plugins?.Share;
  if (!fs || !share) {
    throw new Error(
      'Plugin penyimpanan APK belum terpasang. Update & build ulang APK terbaru dari GitHub.'
    );
  }

  const pureBase64 = base64Data.includes(';base64,')
    ? base64Data.split(';base64,')[1]
    : base64Data;

  await fs.writeFile({
    path: fileName,
    data: pureBase64,
    directory: 'CACHE',
  });

  const { uri } = await fs.getUri({
    path: fileName,
    directory: 'CACHE',
  });

  await share.share({
    title: fileName,
    text: `Ekspor ${fileName}`,
    url: uri,
    dialogTitle,
  });

  return true;
}

export interface SpreadsheetExportOptions {
  menuItems?: MenuItem[];
  areas?: Area[];
  sheets?: Sheet[];
}

interface MenuColumnGroup {
  menuKey: string;
  menuName: string;
  isMultiVariant: boolean;
  subCols: {
    colIndex: number;
    variantName: string; // '' when single column
  }[];
  startCol: number;
  endCol: number;
}

function sanitizeSheetTabName(rawName: string, usedNames: Set<string>): string {
  const cleaned = rawName
    .replace(/[:\\/?*[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = (cleaned || 'Sheet').slice(0, 31).trim() || 'Sheet';
  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }
  let counter = 2;
  while (counter < 100) {
    const suffix = ` (${counter})`;
    const candidate = `${base.slice(0, 31 - suffix.length).trim()}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    counter += 1;
  }
  return base;
}

function buildMatrixLayout(
  sheetTitle: string,
  orders: Order[],
  menuItems: MenuItem[],
  areas: Area[],
  storeName: string
): {
  aoa: (string | number)[][];
  merges: XLSX.Range[];
  colWidths: XLSX.ColInfo[];
  currencyCellAddrs: string[];
} {
  // 1. Build menu column groups: first follow configured menuItems (in order),
  //    then append any unlisted menu items referenced in orders so totals never drop items.
  const orderedMenus: MenuItem[] = [...menuItems].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
  );
  const knownIds = new Set(orderedMenus.map((m) => m.id));
  const extraMenus = new Map<string, { name: string; variants: Set<string> }>();

  for (const order of orders) {
    for (const item of order.items) {
      if (!knownIds.has(item.menuItemId)) {
        const key = item.menuItemId || item.menuName;
        const existing = extraMenus.get(key);
        if (existing) {
          if (item.variantName) existing.variants.add(item.variantName);
        } else {
          extraMenus.set(key, {
            name: item.menuName,
            variants: new Set(item.variantName ? [item.variantName] : []),
          });
        }
      }
    }
  }

  const groups: MenuColumnGroup[] = [];
  let currentCol = 2; // 0 = No, 1 = Nama

  for (const menu of orderedMenus) {
    const variants = menu.variants || [];
    if (variants.length > 1) {
      const startCol = currentCol;
      const subCols = variants.map((v) => ({
        colIndex: currentCol++,
        variantName: v.name,
      }));
      groups.push({
        menuKey: menu.id,
        menuName: menu.name,
        isMultiVariant: true,
        subCols,
        startCol,
        endCol: currentCol - 1,
      });
    } else {
      const startCol = currentCol;
      groups.push({
        menuKey: menu.id,
        menuName: menu.name,
        isMultiVariant: false,
        subCols: [{ colIndex: currentCol++, variantName: '' }],
        startCol,
        endCol: startCol,
      });
    }
  }

  for (const [key, extra] of extraMenus.entries()) {
    const variants = Array.from(extra.variants);
    if (variants.length > 1) {
      const startCol = currentCol;
      const subCols = variants.map((vName) => ({
        colIndex: currentCol++,
        variantName: vName,
      }));
      groups.push({
        menuKey: key,
        menuName: extra.name,
        isMultiVariant: true,
        subCols,
        startCol,
        endCol: currentCol - 1,
      });
    } else {
      const startCol = currentCol;
      groups.push({
        menuKey: key,
        menuName: extra.name,
        isMultiVariant: false,
        subCols: [{ colIndex: currentCol++, variantName: '' }],
        startCol,
        endCol: startCol,
      });
    }
  }

  const hargaCol = currentCol++;
  const progressCol = currentCol++;
  const bayarCol = currentCol++;
  const catatanCol = currentCol++;
  const totalCols = currentCol;

  const hasAnyMultiVariant = groups.some((g) => g.isMultiVariant);
  const aoa: (string | number)[][] = [];
  const merges: XLSX.Range[] = [];
  const currencyCellAddrs: string[] = [];

  const blankRow = (): (string | number)[] => Array(totalCols).fill('');

  // Row 0: Main Title (`ORDERAN DAPUR MPUT`)
  const titleRow = blankRow();
  titleRow[0] = `ORDERAN ${storeName.toUpperCase()}`;
  aoa.push(titleRow);
  if (totalCols > 1) {
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } });
  }

  // Row 1: Sheet / Tanggal info row
  const subtitleRow = blankRow();
  subtitleRow[0] = sheetTitle;
  aoa.push(subtitleRow);
  if (totalCols > 1) {
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: totalCols - 1 } });
  }

  // Row 2 & Row 3: Two-row Table Header
  const headerTopRow = blankRow();
  const headerSubRow = blankRow();
  const headerTopRowIdx = aoa.length;
  const headerSubRowIdx = headerTopRowIdx + 1;

  headerTopRow[0] = 'No';
  headerTopRow[1] = 'Nama';
  merges.push({ s: { r: headerTopRowIdx, c: 0 }, e: { r: headerSubRowIdx, c: 0 } });
  merges.push({ s: { r: headerTopRowIdx, c: 1 }, e: { r: headerSubRowIdx, c: 1 } });

  for (const g of groups) {
    headerTopRow[g.startCol] = g.menuName;
    if (g.isMultiVariant) {
      for (const sc of g.subCols) {
        headerSubRow[sc.colIndex] = sc.variantName;
      }
      if (g.endCol > g.startCol) {
        merges.push({
          s: { r: headerTopRowIdx, c: g.startCol },
          e: { r: headerTopRowIdx, c: g.endCol },
        });
      }
    } else {
      merges.push({
        s: { r: headerTopRowIdx, c: g.startCol },
        e: { r: headerSubRowIdx, c: g.startCol },
      });
    }
  }

  headerTopRow[hargaCol] = 'Harga';
  headerTopRow[progressCol] = 'Progress';
  headerTopRow[bayarCol] = 'Bayar';
  headerTopRow[catatanCol] = 'Catatan';
  merges.push(
    { s: { r: headerTopRowIdx, c: hargaCol }, e: { r: headerSubRowIdx, c: hargaCol } },
    { s: { r: headerTopRowIdx, c: progressCol }, e: { r: headerSubRowIdx, c: progressCol } },
    { s: { r: headerTopRowIdx, c: bayarCol }, e: { r: headerSubRowIdx, c: bayarCol } },
    { s: { r: headerTopRowIdx, c: catatanCol }, e: { r: headerSubRowIdx, c: catatanCol } }
  );

  aoa.push(headerTopRow, headerSubRow);

  // Build quick lookup from menuKey/menuName -> MenuColumnGroup
  const groupByKey = new Map<string, MenuColumnGroup>();
  const groupByNameLower = new Map<string, MenuColumnGroup>();
  for (const g of groups) {
    groupByKey.set(g.menuKey, g);
    groupByNameLower.set(g.menuName.trim().toLowerCase(), g);
  }

  // Group orders by Area in configured area sortOrder, then any unlisted areas
  const sortedAreas = [...areas].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
  );
  const buckets: { label: string; orders: Order[] }[] = [];
  const usedOrderIds = new Set<string>();

  for (const area of sortedAreas) {
    const matched = orders
      .filter(
        (o) =>
          o.areaId === area.id ||
          o.areaName.trim().toLowerCase() === area.name.trim().toLowerCase()
      )
      .sort(
        (a, b) =>
          getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt)
      );
    if (matched.length > 0) {
      matched.forEach((o) => usedOrderIds.add(o.id));
      buckets.push({ label: area.name, orders: matched });
    }
  }

  const remaining = orders
    .filter((o) => !usedOrderIds.has(o.id))
    .sort(
      (a, b) =>
        getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt)
    );
  if (remaining.length > 0) {
    const extraAreaMap = new Map<string, Order[]>();
    for (const o of remaining) {
      const areaLabel = (o.areaName || 'Lainnya').trim() || 'Lainnya';
      const arr = extraAreaMap.get(areaLabel) || [];
      arr.push(o);
      extraAreaMap.set(areaLabel, arr);
    }
    for (const [label, arr] of extraAreaMap.entries()) {
      buckets.push({ label, orders: arr });
    }
  }

  const grandMenuTotals = new Map<number, number>();
  let grandHarga = 0;
  let grandProgressRp = 0;
  let grandBayarRp = 0;

  if (buckets.length === 0) {
    const emptyRow = blankRow();
    emptyRow[1] = 'Belum ada pesanan pada sheet ini';
    aoa.push(emptyRow);
  } else {
    for (const bucket of buckets) {
      // Area banner row (e.g., Botani, Jambu, Online, Informa, Sentul)
      const areaRow = blankRow();
      areaRow[0] = bucket.label;
      aoa.push(areaRow);

      const areaMenuTotals = new Map<number, number>();
      let areaHarga = 0;
      let areaProgressRp = 0;
      let areaBayarRp = 0;

      bucket.orders.forEach((order, idx) => {
        const rowIdx = aoa.length;
        const row = blankRow();
        row[0] = idx + 1;
        row[1] = order.customerName;

        const rowCounts = new Map<number, number>();
        for (const item of order.items) {
          const group =
            groupByKey.get(item.menuItemId) ||
            groupByNameLower.get(item.menuName.trim().toLowerCase());
          if (!group) continue;

          let targetCol = group.subCols[0].colIndex;
          if (group.isMultiVariant && item.variantName) {
            const vLower = item.variantName.trim().toLowerCase();
            const foundSub = group.subCols.find(
              (sc) => sc.variantName.trim().toLowerCase() === vLower
            );
            if (foundSub) {
              targetCol = foundSub.colIndex;
            }
          }
          rowCounts.set(targetCol, (rowCounts.get(targetCol) || 0) + item.qty);
        }

        for (const [colIdx, qty] of rowCounts.entries()) {
          if (qty > 0) {
            row[colIdx] = qty;
            areaMenuTotals.set(colIdx, (areaMenuTotals.get(colIdx) || 0) + qty);
            grandMenuTotals.set(colIdx, (grandMenuTotals.get(colIdx) || 0) + qty);
          }
        }

        row[hargaCol] = order.totalAmount;
        currencyCellAddrs.push(XLSX.utils.encode_cell({ r: rowIdx, c: hargaCol }));

        row[progressCol] = order.isProcessed ? '☑' : '☐';
        row[bayarCol] = order.isPaid ? '☑' : '☐';
        row[catatanCol] = order.notes || '';

        areaHarga += order.totalAmount;
        if (order.isProcessed) areaProgressRp += order.totalAmount;
        if (order.isPaid) areaBayarRp += order.totalAmount;

        aoa.push(row);
      });

      grandHarga += areaHarga;
      grandProgressRp += areaProgressRp;
      grandBayarRp += areaBayarRp;

      // Area total row (subcolumn totals + Harga + Progress Rp + Bayar Rp)
      const areaTotalRowIdx = aoa.length;
      const areaTotalRow = blankRow();
      for (const g of groups) {
        for (const sc of g.subCols) {
          areaTotalRow[sc.colIndex] = areaMenuTotals.get(sc.colIndex) || 0;
        }
      }
      areaTotalRow[hargaCol] = areaHarga;
      areaTotalRow[progressCol] = areaProgressRp;
      areaTotalRow[bayarCol] = areaBayarRp;
      currencyCellAddrs.push(
        XLSX.utils.encode_cell({ r: areaTotalRowIdx, c: hargaCol }),
        XLSX.utils.encode_cell({ r: areaTotalRowIdx, c: progressCol }),
        XLSX.utils.encode_cell({ r: areaTotalRowIdx, c: bayarCol })
      );
      aoa.push(areaTotalRow);

      // Merged variant subtotal row right below (e.g., Tahu Walik: 4 | 3 -> 7)
      if (hasAnyMultiVariant) {
        const areaComboRowIdx = aoa.length;
        const areaComboRow = blankRow();
        for (const g of groups) {
          if (g.isMultiVariant) {
            const combined = g.subCols.reduce(
              (sum, sc) => sum + (areaMenuTotals.get(sc.colIndex) || 0),
              0
            );
            areaComboRow[g.startCol] = combined;
            if (g.endCol > g.startCol) {
              merges.push({
                s: { r: areaComboRowIdx, c: g.startCol },
                e: { r: areaComboRowIdx, c: g.endCol },
              });
            }
          }
        }
        aoa.push(areaComboRow);
      }

      // Blank separator row between areas
      aoa.push(blankRow());
    }

    // Grand Total row at bottom
    const grandTotalRowIdx = aoa.length;
    const grandTotalRow = blankRow();
    grandTotalRow[1] = 'TOTAL SEMUA AREA';
    for (const g of groups) {
      for (const sc of g.subCols) {
        grandTotalRow[sc.colIndex] = grandMenuTotals.get(sc.colIndex) || 0;
      }
    }
    grandTotalRow[hargaCol] = grandHarga;
    grandTotalRow[progressCol] = grandProgressRp;
    grandTotalRow[bayarCol] = grandBayarRp;
    currencyCellAddrs.push(
      XLSX.utils.encode_cell({ r: grandTotalRowIdx, c: hargaCol }),
      XLSX.utils.encode_cell({ r: grandTotalRowIdx, c: progressCol }),
      XLSX.utils.encode_cell({ r: grandTotalRowIdx, c: bayarCol })
    );
    aoa.push(grandTotalRow);

    if (hasAnyMultiVariant) {
      const grandComboRowIdx = aoa.length;
      const grandComboRow = blankRow();
      for (const g of groups) {
        if (g.isMultiVariant) {
          const combined = g.subCols.reduce(
            (sum, sc) => sum + (grandMenuTotals.get(sc.colIndex) || 0),
            0
          );
          grandComboRow[g.startCol] = combined;
          if (g.endCol > g.startCol) {
            merges.push({
              s: { r: grandComboRowIdx, c: g.startCol },
              e: { r: grandComboRowIdx, c: g.endCol },
            });
          }
        }
      }
      aoa.push(grandComboRow);
    }
  }

  const colWidths: XLSX.ColInfo[] = [
    { wch: 11 }, // No / Area name
    { wch: 22 }, // Nama
  ];
  for (const g of groups) {
    if (g.isMultiVariant) {
      for (const sc of g.subCols) {
        colWidths.push({ wch: Math.max(9, sc.variantName.length + 2) });
      }
    } else {
      colWidths.push({ wch: Math.max(12, Math.min(18, g.menuName.length + 2)) });
    }
  }
  colWidths.push(
    { wch: 13 }, // Harga
    { wch: 13 }, // Progress
    { wch: 13 }, // Bayar
    { wch: 24 } // Catatan
  );

  return { aoa, merges, colWidths, currencyCellAddrs };
}

function buildOrderMatrixWorksheet(
  sheetTitle: string,
  orders: Order[],
  menuItems: MenuItem[],
  areas: Area[],
  storeName: string
): XLSX.WorkSheet {
  const { aoa, merges, colWidths, currencyCellAddrs } = buildMatrixLayout(
    sheetTitle,
    orders,
    menuItems,
    areas,
    storeName
  );
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = merges;
  ws['!cols'] = colWidths;

  for (const addr of currencyCellAddrs) {
    const cell = ws[addr] as XLSX.CellObject | undefined;
    if (cell) {
      cell.z = '"Rp"#,##0';
    }
  }

  return ws;
}

export async function exportSheetToExcel(
  sheet: Sheet,
  orders: Order[],
  expenses: Expense[],
  storeName = 'MputPos',
  operationalExpenses: OperationalExpense[] = [],
  options: SpreadsheetExportOptions = {}
): Promise<'native-shared' | 'downloaded'> {
  const wb = XLSX.utils.book_new();
  const menuItems = options.menuItems || [];
  const areas = options.areas || [];
  const usedTabNames = new Set<string>(['Rekap Menu', 'Modal & Omset']);

  // Separate tabs per sheet (e.g., 5 Nov, 12 Nov, 19 Nov) when multiple sheets provided
  if (options.sheets && options.sheets.length > 0) {
    const ordersBySheetId = new Map<string, Order[]>();
    for (const order of orders) {
      const arr = ordersBySheetId.get(order.sheetId) || [];
      arr.push(order);
      ordersBySheetId.set(order.sheetId, arr);
    }

    for (const s of options.sheets) {
      const sheetOrders = ordersBySheetId.get(s.id) || [];
      // Skip completely empty sheets only if there are other populated sheets?
      // Better: include all sheets so user sees every sheet tab cleanly separated,
      // or include any sheet that exists in the export scope.
      const title = s.dateLabel ? `${s.name} (${s.dateLabel})` : s.name;
      const ws = buildOrderMatrixWorksheet(
        title,
        sheetOrders,
        menuItems,
        areas,
        storeName
      );
      const tabName = sanitizeSheetTabName(s.name, usedTabNames);
      XLSX.utils.book_append_sheet(wb, ws, tabName);
    }
  } else {
    const title = sheet.dateLabel ? `${sheet.name} (${sheet.dateLabel})` : sheet.name;
    const wsOrders = buildOrderMatrixWorksheet(
      title,
      orders,
      menuItems,
      areas,
      storeName
    );
    const tabName = sanitizeSheetTabName(sheet.name || 'Pesanan', usedTabNames);
    XLSX.utils.book_append_sheet(wb, wsOrders, tabName);
  }

  // Rekap Menu tab
  const prepSummary = buildMenuPrepSummary(orders);
  const prepRows = prepSummary.map((row, idx) => ({
    No: idx + 1,
    Menu: row.menuName,
    'Pilihan / Tambahan': row.detail,
    'Jumlah Porsi': row.totalQty,
    'Total Penjualan (Rp)': row.totalRevenue,
  }));
  const wsPrep = XLSX.utils.json_to_sheet(
    prepRows.length > 0
      ? prepRows
      : [
          {
            No: '-',
            Menu: 'Belum ada pesanan',
            'Pilihan / Tambahan': '-',
            'Jumlah Porsi': 0,
            'Total Penjualan (Rp)': 0,
          },
        ]
  );
  wsPrep['!cols'] = [
    { wch: 5 },
    { wch: 22 },
    { wch: 24 },
    { wch: 14 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsPrep, 'Rekap Menu');

  // Modal & Omset tab
  const grossRevenue = orders.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalIngredientCost = expenses.reduce((sum, e) => sum + e.amount, 0);
  const totalOperationalCost = operationalExpenses.reduce(
    (sum, e) => sum + e.amount,
    0
  );
  const totalCost = totalIngredientCost + totalOperationalCost;
  const netProfit = grossRevenue - totalCost;
  const financeRows = [
    ...expenses.map((exp, idx) => ({
      No: idx + 1,
      'Nama Bahan / Pengeluaran': exp.name,
      'Takaran / Catatan': exp.unitNote || '-',
      'Biaya Modal (Rp)': exp.amount,
    })),
    ...operationalExpenses.map((op, idx) => ({
      No: expenses.length + idx + 1,
      'Nama Bahan / Pengeluaran': `[Pengeluaran] ${op.title}`,
      'Takaran / Catatan': `${op.expenseDate}${op.notes ? ` · ${op.notes}` : ''}`,
      'Biaya Modal (Rp)': op.amount,
    })),
    {
      No: '',
      'Nama Bahan / Pengeluaran': '',
      'Takaran / Catatan': '',
      'Biaya Modal (Rp)': '',
    },
    {
      No: '',
      'Nama Bahan / Pengeluaran': 'TOTAL MODAL BAHAN',
      'Takaran / Catatan': '',
      'Biaya Modal (Rp)': totalIngredientCost,
    },
    {
      No: '',
      'Nama Bahan / Pengeluaran': 'TOTAL PENGELUARAN LAINNYA',
      'Takaran / Catatan': '',
      'Biaya Modal (Rp)': totalOperationalCost,
    },
    {
      No: '',
      'Nama Bahan / Pengeluaran': 'OMSET KOTOR (PENJUALAN)',
      'Takaran / Catatan': '',
      'Biaya Modal (Rp)': grossRevenue,
    },
    {
      No: '',
      'Nama Bahan / Pengeluaran': 'OMSET BERSIH (LABA)',
      'Takaran / Catatan': netProfit >= 0 ? 'Untung' : 'Rugi',
      'Biaya Modal (Rp)': netProfit,
    },
  ];
  const wsFinance = XLSX.utils.json_to_sheet(financeRows);
  wsFinance['!cols'] = [
    { wch: 5 },
    { wch: 28 },
    { wch: 20 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsFinance, 'Modal & Omset');

  const safeSheetName = sheet.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeStore = storeName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeStore}_${safeSheetName}.xlsx`;

  if (getCapacitor()?.isNativePlatform?.()) {
    const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
    await shareNativeFile(fileName, base64, 'Simpan / Buka File Excel');
    return 'native-shared';
  }

  XLSX.writeFile(wb, fileName);
  return 'downloaded';
}

export async function exportSheetToCSV(
  sheet: Sheet,
  orders: Order[],
  storeName = 'MputPos',
  options: SpreadsheetExportOptions = {}
): Promise<'native-shared' | 'downloaded'> {
  const menuItems = options.menuItems || [];
  const areas = options.areas || [];

  const escapeCsv = (val: string | number) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };

  const lines: string[] = [];

  if (options.sheets && options.sheets.length > 0) {
    const ordersBySheetId = new Map<string, Order[]>();
    for (const order of orders) {
      const arr = ordersBySheetId.get(order.sheetId) || [];
      arr.push(order);
      ordersBySheetId.set(order.sheetId, arr);
    }

    options.sheets.forEach((s, index) => {
      if (index > 0) lines.push('');
      const title = s.dateLabel ? `${s.name} (${s.dateLabel})` : s.name;
      const { aoa } = buildMatrixLayout(
        title,
        ordersBySheetId.get(s.id) || [],
        menuItems,
        areas,
        storeName
      );
      for (const row of aoa) {
        lines.push(row.map(escapeCsv).join(','));
      }
    });
  } else {
    const title = sheet.dateLabel ? `${sheet.name} (${sheet.dateLabel})` : sheet.name;
    const { aoa } = buildMatrixLayout(
      title,
      orders,
      menuItems,
      areas,
      storeName
    );
    for (const row of aoa) {
      lines.push(row.map(escapeCsv).join(','));
    }
  }

  const csvContent = '\uFEFF' + lines.join('\n');
  const safeSheetName = sheet.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeStore = storeName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeStore}_${safeSheetName}.csv`;

  if (getCapacitor()?.isNativePlatform?.()) {
    const base64 = utf8ToBase64(csvContent);
    await shareNativeFile(fileName, base64, 'Buka di Google Sheets / Simpan CSV');
    return 'native-shared';
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export function buildWhatsAppSummary(
  sheet: Sheet,
  orders: Order[],
  storeName = 'MputPos'
): string {
  const total = orders.reduce((s, o) => s + o.totalAmount, 0);
  const paidCount = orders.filter((o) => o.isPaid).length;
  const processedCount = orders.filter((o) => Boolean(o.isProcessed)).length;
  const prep = buildMenuPrepSummary(orders);

  const lines: string[] = [
    `*${storeName} — ${sheet.name}*`,
    `Total Pesanan: ${orders.length} (${paidCount} Lunas, ${processedCount} Sudah Proses)`,
    `Total Omset: ${formatRp(total)}`,
    '',
    '*Rekap Menu:*',
    ...prep.map((p) => `- ${p.menuName} (${p.detail}): ${p.totalQty} porsi`),
    '',
    '*Daftar Pemesan:*',
    ...orders.map(
      (o, i) =>
        `${i + 1}. ${o.customerName} [${o.areaName}] - ${formatOrderItemsSummary(o)} (${formatRp(o.totalAmount)}) [${o.isPaid ? 'LUNAS' : 'BELUM BAYAR'} | ${o.isProcessed ? 'PROSES' : 'BELUM PROSES'}]${o.notes ? ` | Cat: ${o.notes}` : ''}`
    ),
  ];

  return lines.join('\n');
}
