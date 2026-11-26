import type { MenuAddon, MenuVariant } from '../types/mputpos';

export const DEFAULT_LOGO_URL = '/src/assets/images/mputpos_logo_1794996347197.jpg';

export const DEFAULT_PAYMENT_INFO = {
  bankName: 'BCA',
  accountNumber: '7370434292',
  accountHolder: 'Putri Aprilianti',
  qrisImagePath: '/assets/aistudio/Kode_QRIS_Dapur_Mput-1_45ced2bb.png',
  qrisMerchantName: 'DAPUR MPUT',
  qrisNmid: 'ID1026643339306',
} as const;

export const DEFAULT_MENU_CATEGORIES: string[] = ['Makanan', 'Dessert'];

export interface DefaultMenuSeed {
  id: string;
  name: string;
  category: string;
  basePrice: number;
  imageUrl: string;
  variants: MenuVariant[];
  addons: MenuAddon[];
  tahuAciPerPortion: number;
  tahuWalikPerPortion: number;
  tahuSeuhahPerPortion: number;
  extraAciPerAddon: number;
  extraWalikPerAddon: number;
  trackStock: boolean;
  stockQty: number;
  stockPerPortion: number;
  sortOrder: number;
}

export const DEFAULT_MENU_ITEMS: DefaultMenuSeed[] = [
  {
    id: 'menu_tahu_walik',
    name: 'Tahu Walik',
    category: 'Makanan',
    basePrice: 12000,
    imageUrl: '/src/assets/images/menu_tahu_walik_1794996347559.jpg',
    variants: [
      { id: 'var_matang', name: 'Matang', priceDelta: 0 },
      { id: 'var_mentah', name: 'Mentah', priceDelta: 0 },
    ],
    addons: [{ id: 'add_porsi_plus', name: 'Porsi +', price: 3000 }],
    tahuAciPerPortion: 0,
    tahuWalikPerPortion: 6,
    tahuSeuhahPerPortion: 0,
    extraAciPerAddon: 0,
    extraWalikPerAddon: 2,
    trackStock: false,
    stockQty: 0,
    stockPerPortion: 1,
    sortOrder: 1,
  },
  {
    id: 'menu_tahu_kocek',
    name: 'Tahu Kocek',
    category: 'Makanan',
    basePrice: 10000,
    imageUrl: '/src/assets/images/menu_tahu_kocek_1794996348676.jpg',
    variants: [{ id: 'var_normal', name: 'Normal', priceDelta: 0 }],
    addons: [
      { id: 'add_porsi_plus', name: 'Porsi +', price: 3000 },
      { id: 'add_cabe_plus', name: 'Cabe ++', price: 1000 },
    ],
    tahuAciPerPortion: 6,
    tahuWalikPerPortion: 0,
    tahuSeuhahPerPortion: 0,
    extraAciPerAddon: 2,
    extraWalikPerAddon: 0,
    trackStock: false,
    stockQty: 0,
    stockPerPortion: 1,
    sortOrder: 2,
  },
  {
    id: 'menu_tahu_kocek_mix_walik',
    name: 'Tahu Kocek Mix Walik',
    category: 'Makanan',
    basePrice: 12000,
    imageUrl: '/src/assets/images/menu_tahu_kocek_1794996348676.jpg',
    variants: [
      { id: 'var_matang', name: 'Matang', priceDelta: 0 },
      { id: 'var_mentah', name: 'Mentah', priceDelta: 0 },
    ],
    addons: [
      { id: 'add_porsi_plus', name: 'Porsi +', price: 3000 },
      { id: 'add_cabe_plus', name: 'Cabe ++', price: 1000 },
    ],
    tahuAciPerPortion: 3,
    tahuWalikPerPortion: 3,
    tahuSeuhahPerPortion: 0,
    extraAciPerAddon: 1,
    extraWalikPerAddon: 1,
    trackStock: false,
    stockQty: 0,
    stockPerPortion: 1,
    sortOrder: 3,
  },
  {
    id: 'menu_tahu_mie_kocek',
    name: 'Tahu Mie Kocek',
    category: 'Makanan',
    basePrice: 12000,
    imageUrl: '/src/assets/images/menu_tahu_kocek_1794996348676.jpg',
    variants: [{ id: 'var_normal', name: 'Normal', priceDelta: 0 }],
    addons: [
      { id: 'add_porsi_plus', name: 'Porsi +', price: 3000 },
      { id: 'add_cabe_plus', name: 'Cabe ++', price: 1000 },
    ],
    tahuAciPerPortion: 6,
    tahuWalikPerPortion: 0,
    tahuSeuhahPerPortion: 0,
    extraAciPerAddon: 2,
    extraWalikPerAddon: 0,
    trackStock: false,
    stockQty: 0,
    stockPerPortion: 1,
    sortOrder: 4,
  },
  {
    id: 'menu_tahu_seuhah',
    name: 'Tahu Seuhah',
    category: 'Makanan',
    basePrice: 12000,
    imageUrl: '/src/assets/images/menu_tahu_seuhah_1794996349128.jpg',
    variants: [],
    addons: [],
    tahuAciPerPortion: 0,
    tahuWalikPerPortion: 0,
    tahuSeuhahPerPortion: 6,
    extraAciPerAddon: 0,
    extraWalikPerAddon: 0,
    trackStock: false,
    stockQty: 0,
    stockPerPortion: 1,
    sortOrder: 5,
  },
  {
    id: 'menu_mango_sago',
    name: 'Mango Sago',
    category: 'Dessert',
    basePrice: 15000,
    imageUrl: '/src/assets/images/menu_mango_sago_1794996350860.jpg',
    variants: [],
    addons: [],
    tahuAciPerPortion: 0,
    tahuWalikPerPortion: 0,
    tahuSeuhahPerPortion: 0,
    extraAciPerAddon: 0,
    extraWalikPerAddon: 0,
    trackStock: true,
    stockQty: 0,
    stockPerPortion: 1,
    sortOrder: 6,
  },
];

export const DEFAULT_SHEETS = [
  { id: 'sheet_tgl_11', name: 'Tanggal 11', dateLabel: '11 Nov', sortOrder: 1 },
  { id: 'sheet_tgl_12', name: 'Tanggal 12', dateLabel: '12 Nov', sortOrder: 2 },
];

export const DEFAULT_AREAS = [
  { id: 'area_a', name: 'Area A', sortOrder: 1 },
  { id: 'area_b', name: 'Area B', sortOrder: 2 },
  { id: 'area_c', name: 'Area C', sortOrder: 3 },
  { id: 'area_pickup', name: 'Ambil Sendiri', sortOrder: 4 },
];

export const DEFAULT_INGREDIENT_TEMPLATES = [
  { name: 'Terigu', unitNote: '1 kg', amount: 13000 },
  { name: 'Sagu', unitNote: '1 kg', amount: 14000 },
  { name: 'Tahu Pong', unitNote: 'Rp 5.000 / 12 pcs', amount: 25000 },
  { name: 'Ayam', unitNote: '1/2 kg', amount: 20000 },
];
