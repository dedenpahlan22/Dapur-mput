import { DEFAULT_MENU_CATEGORIES } from '../data/defaults';
import type { MenuItem, Order, OrderItem } from '../types/mputpos';

export const TAHU_PONG_PRICE_PER_PACK = 5000;
export const TAHU_PONG_PCS_PER_PACK = 12;

export function isDessertNameHeuristic(name: string): boolean {
  return /\b(sago|mango|puding|pudding|dessert|es|minum|cendol|boba|klepon|salad|jelly|cake|kue)\b/i.test(
    name || ''
  );
}

export function resolveMenuCategory(
  menu: { name?: string; category?: string },
  categories: string[] = DEFAULT_MENU_CATEGORIES
): string {
  const explicit = (menu.category || '').trim();
  if (explicit) return explicit;
  if (isDessertNameHeuristic(menu.name || '')) {
    const matched = categories.find((c) => c.toLowerCase() === 'dessert');
    return matched || 'Dessert';
  }
  return categories[0] || 'Makanan';
}

export function getStoreMenuCategories(
  storeCategories?: string[],
  items: { name?: string; category?: string }[] = []
): string[] {
  const base =
    storeCategories && storeCategories.length > 0
      ? storeCategories
      : DEFAULT_MENU_CATEGORIES;
  const seen = new Set<string>();
  const result: string[] = [];

  for (const cat of base) {
    const trimmed = (cat || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }

  for (const item of items) {
    const resolved = resolveMenuCategory(item, result);
    const key = resolved.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(resolved);
    }
  }

  return result.length > 0 ? result : [...DEFAULT_MENU_CATEGORIES];
}

export function isMenuStockTracked(menu: Partial<MenuItem>): boolean {
  if (typeof menu.trackStock === 'boolean') return menu.trackStock;
  return resolveMenuCategory(menu) === 'Dessert';
}

export function getMenuStockPerPortion(menu: Partial<MenuItem>): number {
  if (typeof menu.stockPerPortion === 'number' && menu.stockPerPortion >= 0) {
    return menu.stockPerPortion;
  }
  return 1;
}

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

export function isPorsiPlusAddon(addonName: string): boolean {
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
  let extraSeuhahPerPortion = 0;
  const addons = item.addonNames || [];

  for (const addonName of addons) {
    const lower = (addonName || '').trim().toLowerCase();
    const matchedAddon = (menuItem?.addons || []).find(
      (a) => (a.name || '').trim().toLowerCase() === lower
    );

    const hasExplicitAddonTahu =
      matchedAddon &&
      (typeof matchedAddon.tahuAci === 'number' ||
        typeof matchedAddon.tahuWalik === 'number' ||
        typeof matchedAddon.tahuSeuhah === 'number');

    if (hasExplicitAddonTahu && matchedAddon) {
      extraAciPerPortion += Math.max(0, Number(matchedAddon.tahuAci || 0));
      extraWalikPerPortion += Math.max(0, Number(matchedAddon.tahuWalik || 0));
      extraSeuhahPerPortion += Math.max(0, Number(matchedAddon.tahuSeuhah || 0));
      continue;
    }

    if (isPorsiPlusAddon(addonName)) {
      const multiplier = lower.includes('++') ? 2 : 1;
      if (lower.includes('walik')) {
        const baseExtra =
          recipe.extraWalikPerAddon > 0 ? recipe.extraWalikPerAddon : 2;
        extraWalikPerPortion += baseExtra * multiplier;
      } else if (lower.includes('aci') || lower.includes('kocek')) {
        const baseExtra =
          recipe.extraAciPerAddon > 0 ? recipe.extraAciPerAddon : 2;
        extraAciPerPortion += baseExtra * multiplier;
      } else if (lower.includes('seuhah')) {
        extraSeuhahPerPortion += 2 * multiplier;
      } else if (
        recipe.extraAciPerAddon > 0 ||
        recipe.extraWalikPerAddon > 0
      ) {
        extraAciPerPortion += recipe.extraAciPerAddon * multiplier;
        extraWalikPerPortion += recipe.extraWalikPerAddon * multiplier;
      } else if (recipe.aciPerPortion > 0 && recipe.walikPerPortion === 0) {
        extraAciPerPortion += 2 * multiplier;
      } else if (recipe.walikPerPortion > 0 && recipe.aciPerPortion === 0) {
        extraWalikPerPortion += 2 * multiplier;
      } else if (recipe.aciPerPortion > 0 && recipe.walikPerPortion > 0) {
        extraAciPerPortion += 1 * multiplier;
        extraWalikPerPortion += 1 * multiplier;
      }
    }
  }

  return {
    aci: (recipe.aciPerPortion + extraAciPerPortion) * qty,
    walik: (recipe.walikPerPortion + extraWalikPerPortion) * qty,
    seuhah: (recipe.seuhahPerPortion + extraSeuhahPerPortion) * qty,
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
  // Cost formula: configurable pricePerPack per pcsPerPack tahu pong (defaults Rp 5.000 / 12 pcs)
  packPrice: number;
  pcsPerPack: number;
  packsOf12Needed: number;
  packPurchaseCost: number;
  exactProportionalCost: number;
  // Per-menu breakdown across all recorded orders in scope
  perMenu: PerMenuStats[];
}

export function calculateTahuAndPongSummary(
  orders: Order[],
  menuItems: MenuItem[],
  stock: TahuUsage,
  packConfig?: { pricePerPack?: number; pcsPerPack?: number }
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
      const menuItem = menuMap.get(item.menuItemId);
      const hasExtraTahuAddon = (item.addonNames || []).some((addonName) => {
        if (isPorsiPlusAddon(addonName)) return true;
        const lower = (addonName || '').trim().toLowerCase();
        const matched = (menuItem?.addons || []).find(
          (a) => (a.name || '').trim().toLowerCase() === lower
        );
        return (
          Boolean(matched) &&
          Number(matched?.tahuAci || 0) +
            Number(matched?.tahuWalik || 0) +
            Number(matched?.tahuSeuhah || 0) >
            0
        );
      });
      const hasPorsiPlus = hasExtraTahuAddon ? qty : 0;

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

  const packPrice =
    typeof packConfig?.pricePerPack === 'number' && packConfig.pricePerPack >= 0
      ? Math.round(packConfig.pricePerPack)
      : TAHU_PONG_PRICE_PER_PACK;
  const pcsPerPack =
    typeof packConfig?.pcsPerPack === 'number' && packConfig.pcsPerPack >= 1
      ? Math.round(packConfig.pcsPerPack)
      : TAHU_PONG_PCS_PER_PACK;

  const packsOf12Needed =
    totalPongToBuy > 0 ? Math.ceil(totalPongToBuy / pcsPerPack) : 0;
  const packPurchaseCost = packsOf12Needed * packPrice;
  const exactProportionalCost = Math.round(
    (totalPongToBuy / pcsPerPack) * packPrice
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
    packPrice,
    pcsPerPack,
    packsOf12Needed,
    packPurchaseCost,
    exactProportionalCost,
    perMenu,
  };
}

export function computeOrderMenuStockUsage(
  order: Order,
  menuItems: MenuItem[] = []
): Record<string, number> {
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  const usageByMenu: Record<string, number> = {};

  for (const item of order.items) {
    const menu = menuMap.get(item.menuItemId);
    if (!menu || !isMenuStockTracked(menu)) continue;
    const perPortion = getMenuStockPerPortion(menu);
    if (perPortion <= 0) continue;
    const qty = Math.max(0, Number(item.qty || 0));
    if (qty <= 0) continue;
    usageByMenu[menu.id] = (usageByMenu[menu.id] || 0) + perPortion * qty;
  }

  return usageByMenu;
}

export interface TrackedMenuStockRow {
  menuItem: MenuItem;
  category: string;
  currentStock: number;
  stockPerPortion: number;
  unprocessedPortions: number;
  processedPortions: number;
  neededUnprocessed: number;
  deficit: number;
}

export function calculateTrackedMenuStockSummary(
  orders: Order[],
  menuItems: MenuItem[],
  categories: string[] = DEFAULT_MENU_CATEGORIES
): TrackedMenuStockRow[] {
  const trackedMenus = menuItems.filter((m) => isMenuStockTracked(m));
  if (trackedMenus.length === 0) return [];

  const unprocessedByMenu = new Map<string, number>();
  const processedByMenu = new Map<string, number>();

  for (const order of orders) {
    const isProc = Boolean(order.isProcessed);
    for (const item of order.items) {
      const qty = Math.max(0, Number(item.qty || 0));
      if (qty <= 0) continue;
      if (isProc) {
        processedByMenu.set(
          item.menuItemId,
          (processedByMenu.get(item.menuItemId) || 0) + qty
        );
      } else {
        unprocessedByMenu.set(
          item.menuItemId,
          (unprocessedByMenu.get(item.menuItemId) || 0) + qty
        );
      }
    }
  }

  return trackedMenus.map((menuItem) => {
    const stockPerPortion = getMenuStockPerPortion(menuItem);
    const currentStock = Math.max(0, Math.round(Number(menuItem.stockQty ?? 0)));
    const unprocessedPortions = unprocessedByMenu.get(menuItem.id) || 0;
    const processedPortions = processedByMenu.get(menuItem.id) || 0;
    const neededUnprocessed = unprocessedPortions * stockPerPortion;
    const deficit = Math.max(0, neededUnprocessed - currentStock);

    return {
      menuItem,
      category: resolveMenuCategory(menuItem, categories),
      currentStock,
      stockPerPortion,
      unprocessedPortions,
      processedPortions,
      neededUnprocessed,
      deficit,
    };
  });
}
