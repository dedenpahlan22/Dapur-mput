import type { Timestamp } from 'firebase/firestore';

export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  STORE_NAME_MAX: 80,
  LOGO_URL_MAX: 220000,
  OWNER_NAME_MAX: 100,
  OWNER_EMAIL_MAX: 150,
  PUBLIC_WEB_URL_MAX: 300,
  SHEET_NAME_MAX: 60,
  DATE_LABEL_MAX: 30,
  AREA_NAME_MAX: 50,
  MENU_NAME_MAX: 80,
  IMAGE_URL_MAX: 220000,
  VARIANTS_MAX: 20,
  ADDONS_MAX: 20,
  CUSTOMER_NAME_MAX: 100,
  CUSTOMER_PHONE_MAX: 30,
  ORDER_ITEMS_MAX: 50,
  NOTES_MAX: 500,
  EXPENSE_NAME_MAX: 80,
  UNIT_NOTE_MAX: 40,
  CATEGORY_NAME_MAX: 50,
  MENU_CATEGORIES_MAX: 30,
} as const;

export interface MenuVariant {
  id: string;
  name: string;
  priceDelta: number;
}

export interface MenuAddon {
  id: string;
  name: string;
  price: number;
  tahuAci?: number;
  tahuWalik?: number;
  tahuSeuhah?: number;
  showInCustomerLink?: boolean;
}

export interface UserStore {
  id: string;
  ownerId: string;
  storeName: string;
  logoUrl: string;
  ownerName: string;
  ownerEmail: string;
  stockAci?: number;
  stockWalik?: number;
  stockSeuhah?: number;
  tahuPongPackPrice?: number;
  tahuPongPackQty?: number;
  publicWebUrl?: string;
  publicOrderEnabled?: boolean;
  publicOrderSheetId?: string;
  publicOrderAreaId?: string;
  menuCategories?: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Sheet {
  id: string;
  ownerId: string;
  name: string;
  dateLabel: string;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Area {
  id: string;
  ownerId: string;
  name: string;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MenuItem {
  id: string;
  ownerId: string;
  name: string;
  category?: string;
  basePrice: number;
  imageUrl: string;
  variants: MenuVariant[];
  addons: MenuAddon[];
  tahuAciPerPortion?: number;
  tahuWalikPerPortion?: number;
  tahuSeuhahPerPortion?: number;
  extraAciPerAddon?: number;
  extraWalikPerAddon?: number;
  trackStock?: boolean;
  stockQty?: number;
  stockPerPortion?: number;
  isActive: boolean;
  showInCustomerLink?: boolean;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderItem {
  lineId: string;
  menuItemId: string;
  menuName: string;
  variantName: string;
  addonNames: string[];
  qty: number;
  unitPrice: number;
  subtotal: number;
}

export type PaymentMethod = 'cash' | 'qris' | 'transfer';

export interface Order {
  id: string;
  ownerId: string;
  sheetId: string;
  areaId: string;
  areaName: string;
  customerName: string;
  customerPhone?: string;
  items: OrderItem[];
  notes: string;
  isPaid: boolean;
  paymentMethod?: PaymentMethod;
  isProcessed?: boolean;
  deductedAci?: number;
  deductedWalik?: number;
  deductedSeuhah?: number;
  deductedMenuStocks?: Record<string, number>;
  source?: 'manual' | 'customer';
  totalAmount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicStorefront {
  storeId: string;
  storeName: string;
  logoUrl: string;
  isOpen: boolean;
  targetSheetId: string;
  areas: { id: string; name: string }[];
  menuCategories?: string[];
  menuItems: {
    id: string;
    name: string;
    category?: string;
    basePrice: number;
    imageUrl: string;
    variants: MenuVariant[];
    addons: MenuAddon[];
    isActive: boolean;
    showInCustomerLink?: boolean;
  }[];
  updatedAt?: Timestamp;
}

export interface IncomingOrderNotification {
  id: string;
  orderId: string;
  sheetId: string;
  customerName: string;
  areaName: string;
  totalAmount: number;
  itemSummary: string;
  createdAtMs: number;
}

export interface BellOrderNotification extends IncomingOrderNotification {
  isRead: boolean;
}

export interface PublicOrderSubmission {
  id: string;
  storeId: string;
  sheetId: string;
  areaId: string;
  areaName: string;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  notes: string;
  totalAmount: number;
  createdAt?: Timestamp;
}

export interface Expense {
  id: string;
  ownerId: string;
  sheetId: string;
  name: string;
  unitNote: string;
  amount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type OperationalExpenseCategory =
  | 'listrik_air'
  | 'sewa'
  | 'gaji'
  | 'transport'
  | 'operasional'
  | 'lainnya';

export interface OperationalExpense {
  id: string;
  ownerId: string;
  sheetId?: string;
  title: string;
  category: OperationalExpenseCategory;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppTab =
  | 'orders'
  | 'dashboard'
  | 'menu'
  | 'settings'
  | 'expenses'
  | 'tahu_stock'
  | 'ingredients';
