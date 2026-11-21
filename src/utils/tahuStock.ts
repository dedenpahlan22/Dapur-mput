import type { MenuItem, Order, OrderItem } from '../types/mputpos';

export const TAHU_PONG_PRICE_PER_PACK = 5000;
export const TAHU_PONG_PCS_PER_PACK = 12;

export interface TahuUsage {
  aci: number;
  walik: number;
  seuhah: number;
}

export interface MenuTahuRecipe {
  aciPerPortion: number;
  walikPerPortion: number;
  seuhahPerPortion: number;
  extraAciPerAddon: number;
  extraWalikPerAddon: number;
}

/**
 * Resolves tahu piece counts per portion for a menu item.
 * Follows the exact user specification while respecting explicit menu overrides.
 */
export function resolveMenuTahuRecipe(
  menuName: string,
  menuItem?: Partial<MenuItem> | null
): MenuTahuRecipe {
  const hasExplicit =
    typeof menuItem?.tahuAciPerPortion === 'number' ||
    typeof menuItem?.tahuWalikPerPortion === 'number' ||
    typeof menuItem?.tahuSeuhahPerPortion === 'number' ||
    typeof menuItem?.extraAciPerAddon === 'number' ||
    typeof menuItem?.extraWalikPerAddon === 'number';

  if (hasExplicit && menuItem) {
    const aciPerPortion = Math.max(0, Number(menuItem.tahuAciPerPortion || 0));
    const walikPerPortion = Math.max(0, Number(menuItem.tahuWalikPerPortion || 0));
    const seuhahPerPortion = Math.max(0, Number(menuItem.tahuSeuhahPerPortion || 0));

    const isWalikOnly = walikPerPortion > 0 && aciPerPortion === 0;
    const isAciOnly = aciPerPortion > 0 && walikPerPortion === 0;

    return {
      aciPerPortion,
      walikPerPortion,
      seuhahPerPortion,
      extraAciPerAddon:
        typeof menuItem.extraAciPerAddon === 'number'
          ? Math.max(0, menuItem.extraAciPerAddon)
          : isAciOnly
            ? 2
            : 0,
      extraWalikPerAddon:
        typeof menuItem.extraWalikPerAddon === 'number'
          ? Math.max(0, menuItem.extraWalikPerAddon)
          : isWalikOnly
            ? 2
            : 0,
    };
  }

  const normalized = (menuName || '').trim().toLowerCase();

  if (
    normalized.includes('mix') ||
    (normalized.includes('kocek') && normalized.includes('walik'))
  ) {
    return {
      aciPerPortion: 3,
      walikPerPortion: 3,
      seuhahPerPortion: 0,
      extraAciPerAddon: 1,
      extraWalikPerAddon: 1,
    };
  }

  if (normalized.includes('mie') && normalized.includes('kocek')) {
    return {
      aciPerPortion: 6,
      walikPerPortion: 0,
      seuhahPerPortion: 0,
      extraAciPerAddon: 2,
      extraWalikPerAddon: 0,
    };
  }

  if (normalized.includes('kocek')) {
    return {
      aciPerPortion: 6,
      walikPerPortion: 0,
      seuhahPerPortion: 0,
      extraAciPerAddon: 2,
      extraWalikPerAddon: 0,
    };
  }

  if (normalized.includes('walik')) {
    return {
      aciPerPortion: 0,
      walikPerPortion: 6,
      seuhahPerPortion: 0,
      extraAciPerAddon: 0,
      extraWalikPerAddon: 2,
    };
  }

  if (normalized.includes('seuhah')) {
    return {
      aciPerPortion: 0,
      walikPerPortion: 0,
      seuhahPerPortion: 6,
      extraAciPerAddon: 0,
      extraWalikPerAddon: 0,
    };
  }

  return {
    aciPerPortion: 0,
    walikPerPortion: 0,
    seuhahPerPortion: 0,
    extraAciPerAddon: 0,
    extraWalikPerAddon: 0,
  };
}

function isPorsiPlusAddon(addonName: string): boolean {
  const n = (addonName || '').trim().toLowerCase();
  return /porsi\s*(\+|plus)/.test(n);
}

/**
 * Computes how many Tahu Aci, Tahu Walik, and Tahu Seuhah pieces are needed for one order line.
 */
export function computeOrderItemTahuUsage(
  item: OrderItem,
  menuMap?: Map<string, MenuItem>
): TahuUsage {
  const qty = Math.max(0, Number(item.qty || 0));
  if (qty === 0) return { aci: 0, walik: 0, seuhah: 0 };

  const menuItem = menuMap?.get(item.menuItemId);
  const recipe = resolveMenuTahuRecipe(item.menuName, menuItem);

  let extraAciPerPortion = 0;
  let extraWalikPerPortion = 0;
  const addons = item.addonNames || [];
  for (const addon of addons) {
    if (isPorsiPlusAddon(addon)) {
      const lower = addon.toLowerCase();
      if (lower.includes('walik')) {
        extraWalikPerPortion +=
          recipe.extraWalikPerAddon > 0 ? recipe.extraWalikPerAddon : 2;
      } else if (lower.includes('aci') || lower.includes('kocek')) {
        extraAciPerPortion +=
          recipe.extraAciPerAddon > 0 ? recipe.extraAciPerAddon : 2;
      } else {
        extraAciPerPortion += recipe.extraAciPerAddon;
        extraWalikPerPortion += recipe.extraWalikPerAddon;
      }
    }
  }

  return {
    aci: (recipe.aciPerPortion + extraAciPerPortion) * qty,
    walik: (recipe.walikPerPortion + extraWalikPerPortion) * qty,
    seuhah: recipe.seuhahPerPortion * qty,
  };
}

/**
 * Computes total Tahu Aci, Tahu Walik, and Tahu Seuhah pieces needed for an entire order.
 */
export function computeOrderTahuUsage(
  order: Order,
  menuItems: MenuItem[] = []
): TahuUsage {
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  return order.items.reduce<TahuUsage>(
    (acc, item) => {
      const usage = computeOrderItemTahuUsage(item, menuMap);
      return {
        aci: acc.aci + usage.aci,
        walik: acc.walik + usage.walik,
        seuhah: acc.seuhah + usage.seuhah,
      };
    },
    { aci: 0, walik: 0, seuhah: 0 }
  );
}

export interface PerMenuStats {
  menuName: string;
  unprocessedPortions: number;
  processedPortions: number;
  totalPortions: number;
  unprocessedPorsiPlusCount: number;
  processedPorsiPlusCount: number;
  totalRevenue: number;
  unprocessedTahu: TahuUsage;
  totalTahu: TahuUsage;
}

export interface TahuPongCalculation {
  unprocessedOrderCount: number;
  processedOrderCount: number;
  unprocessedPortionCount: number;
  processedPortionCount: number;
  totalPortionCount: number;
  // Unprocessed orders tahu requirements (only unprocessed counts toward shopping)
  neededFromUnprocessed: TahuUsage;
  // Current stock in pcs
  stock: TahuUsage;
  // Shortage after subtracting current stock
  deficit: TahuUsage;
  // Whole tahu pong calculation:
  // Tahu Aci & Tahu Walik each use 1/2 tahu pong per pc (1 tahu pong divided by 2)
  // Tahu Seuhah uses 1 whole tahu pong per pc (not divided by 2)
  exactPongHalvedForAciWalik: number;
  pongNeededForAciWalik: number;
  pongNeededForSeuhah: number;
  totalPongToBuy: number;
  // Gross tahu pong if ignoring current stock (useful for reference)
  grossPongUnprocessed: number;
  // Cost formula: Rp 5.000 per 12 tahu pong
  packsOf12Needed: number;
  packPurchaseCost: number;
  exactProportionalCost: number;
  // Per-menu breakdown across all recorded orders in scope
  perMenu: PerMenuStats[];
}

export function calculateTahuAndPongSummary(
  orders: Order[],
  menuItems: MenuItem[],
  stock: TahuUsage
): TahuPongCalculation {
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  const perMenuMap = new Map<string, PerMenuStats>();

  let unprocessedOrderCount = 0;
  let processedOrderCount = 0;
  let unprocessedPortionCount = 0;
  let processedPortionCount = 0;

  const neededFromUnprocessed: TahuUsage = { aci: 0, walik: 0, seuhah: 0 };

  for (const order of orders) {
    const isProc = Boolean(order.isProcessed);
    if (isProc) {
      processedOrderCount += 1;
    } else {
      unprocessedOrderCount += 1;
    }

    for (const item of order.items) {
      const qty = Math.max(0, Number(item.qty || 0));
      const usage = computeOrderItemTahuUsage(item, menuMap);
      const hasPorsiPlus = (item.addonNames || []).some(isPorsiPlusAddon) ? qty : 0;

      if (isProc) {
        processedPortionCount += qty;
      } else {
        unprocessedPortionCount += qty;
        neededFromUnprocessed.aci += usage.aci;
        neededFromUnprocessed.walik += usage.walik;
        neededFromUnprocessed.seuhah += usage.seuhah;
      }

      const key = (item.menuName || 'Menu').trim();
      const existing = perMenuMap.get(key) || {
        menuName: key,
        unprocessedPortions: 0,
        processedPortions: 0,
        totalPortions: 0,
        unprocessedPorsiPlusCount: 0,
        processedPorsiPlusCount: 0,
        totalRevenue: 0,
        unprocessedTahu: { aci: 0, walik: 0, seuhah: 0 },
        totalTahu: { aci: 0, walik: 0, seuhah: 0 },
      };

      existing.totalPortions += qty;
      existing.totalRevenue += Number(item.subtotal || 0);
      existing.totalTahu.aci += usage.aci;
      existing.totalTahu.walik += usage.walik;
      existing.totalTahu.seuhah += usage.seuhah;

      if (isProc) {
        existing.processedPortions += qty;
        existing.processedPorsiPlusCount += hasPorsiPlus;
      } else {
        existing.unprocessedPortions += qty;
        existing.unprocessedPorsiPlusCount += hasPorsiPlus;
        existing.unprocessedTahu.aci += usage.aci;
        existing.unprocessedTahu.walik += usage.walik;
        existing.unprocessedTahu.seuhah += usage.seuhah;
      }

      perMenuMap.set(key, existing);
    }
  }

  const safeStock: TahuUsage = {
    aci: Math.max(0, Math.round(stock.aci || 0)),
    walik: Math.max(0, Math.round(stock.walik || 0)),
    seuhah: Math.max(0, Math.round(stock.seuhah || 0)),
  };

  const deficit: TahuUsage = {
    aci: Math.max(0, neededFromUnprocessed.aci - safeStock.aci),
    walik: Math.max(0, neededFromUnprocessed.walik - safeStock.walik),
    seuhah: Math.max(0, neededFromUnprocessed.seuhah - safeStock.seuhah),
  };

  // 1 Tahu Pong is cut into 2 for Tahu Aci & Tahu Walik; NOT cut for Tahu Seuhah
  const exactPongHalvedForAciWalik = (deficit.aci + deficit.walik) / 2;
  const pongNeededForAciWalik = Math.ceil(exactPongHalvedForAciWalik);
  const pongNeededForSeuhah = deficit.seuhah;
  const totalPongToBuy = pongNeededForAciWalik + pongNeededForSeuhah;

  const grossPongUnprocessed =
    Math.ceil((neededFromUnprocessed.aci + neededFromUnprocessed.walik) / 2) +
    neededFromUnprocessed.seuhah;

  const packsOf12Needed =
    totalPongToBuy > 0 ? Math.ceil(totalPongToBuy / TAHU_PONG_PCS_PER_PACK) : 0;
  const packPurchaseCost = packsOf12Needed * TAHU_PONG_PRICE_PER_PACK;
  const exactProportionalCost = Math.round(
    (totalPongToBuy / TAHU_PONG_PCS_PER_PACK) * TAHU_PONG_PRICE_PER_PACK
  );

  const perMenu = Array.from(perMenuMap.values()).sort(
    (a, b) => b.totalPortions - a.totalPortions
  );

  return {
    unprocessedOrderCount,
    processedOrderCount,
    unprocessedPortionCount,
    processedPortionCount,
    totalPortionCount: unprocessedPortionCount + processedPortionCount,
    neededFromUnprocessed,
    stock: safeStock,
    deficit,
    exactPongHalvedForAciWalik,
    pongNeededForAciWalik,
    pongNeededForSeuhah,
    totalPongToBuy,
    grossPongUnprocessed,
    packsOf12Needed,
    packPurchaseCost,
    exactProportionalCost,
    perMenu,
  };
}
