import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Eye,
  EyeOff,
  FolderCog,
  Globe,
  Link2Off,
  Package,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { DEFAULT_MENU_ITEMS } from '../data/defaults';
import type { MenuAddon, MenuItem, MenuVariant } from '../types/mputpos';
import {
  compressImageFromFile,
  createSafeId,
  formatRp,
  sanitizeNonNegNumber,
} from '../utils/format';
import {
  getMenuStockPerPortion,
  isMenuStockTracked,
  isPorsiPlusAddon,
  resolveMenuCategory,
  resolveMenuTahuRecipe,
  type MenuTahuRecipe,
} from '../utils/tahuStock';
import { FoodImage } from './FoodImage';

type AddonTahuMode = 'none' | 'aci' | 'walik' | 'seuhah' | 'mix';

function getAddonTahuMode(addon: MenuAddon): AddonTahuMode {
  const aci = Math.max(0, Number(addon.tahuAci || 0));
  const walik = Math.max(0, Number(addon.tahuWalik || 0));
  const seuhah = Math.max(0, Number(addon.tahuSeuhah || 0));
  if (aci > 0 && walik > 0) return 'mix';
  if (aci > 0) return 'aci';
  if (walik > 0) return 'walik';
  if (seuhah > 0) return 'seuhah';
  return 'none';
}

function resolveAddonPreviewTahu(
  addon: MenuAddon,
  recipe: MenuTahuRecipe
): { aci: number; walik: number; seuhah: number } {
  const hasExplicit =
    typeof addon.tahuAci === 'number' ||
    typeof addon.tahuWalik === 'number' ||
    typeof addon.tahuSeuhah === 'number';
  if (hasExplicit) {
    return {
      aci: Math.max(0, Number(addon.tahuAci || 0)),
      walik: Math.max(0, Number(addon.tahuWalik || 0)),
      seuhah: Math.max(0, Number(addon.tahuSeuhah || 0)),
    };
  }
  if (isPorsiPlusAddon(addon.name)) {
    const lower = (addon.name || '').trim().toLowerCase();
    const mult = lower.includes('++') ? 2 : 1;
    if (lower.includes('walik')) {
      return {
        aci: 0,
        walik: (recipe.extraWalikPerAddon > 0 ? recipe.extraWalikPerAddon : 2) * mult,
        seuhah: 0,
      };
    }
    if (lower.includes('aci') || lower.includes('kocek')) {
      return {
        aci: (recipe.extraAciPerAddon > 0 ? recipe.extraAciPerAddon : 2) * mult,
        walik: 0,
        seuhah: 0,
      };
    }
    if (lower.includes('seuhah')) {
      return { aci: 0, walik: 0, seuhah: 2 * mult };
    }
    if (recipe.extraAciPerAddon > 0 || recipe.extraWalikPerAddon > 0) {
      return {
        aci: recipe.extraAciPerAddon * mult,
        walik: recipe.extraWalikPerAddon * mult,
        seuhah: 0,
      };
    }
    if (recipe.aciPerPortion > 0 && recipe.walikPerPortion === 0) {
      return { aci: 2 * mult, walik: 0, seuhah: 0 };
    }
    if (recipe.walikPerPortion > 0 && recipe.aciPerPortion === 0) {
      return { aci: 0, walik: 2 * mult, seuhah: 0 };
    }
    if (recipe.aciPerPortion > 0 && recipe.walikPerPortion > 0) {
      return { aci: 1 * mult, walik: 1 * mult, seuhah: 0 };
    }
  }
  return { aci: 0, walik: 0, seuhah: 0 };
}

function formatAddonTahuBadge(
  addon: MenuAddon,
  recipe: MenuTahuRecipe
): string {
  const { aci, walik, seuhah } = resolveAddonPreviewTahu(addon, recipe);
  const parts: string[] = [];
  if (aci > 0) parts.push(`+${aci} Aci`);
  if (walik > 0) parts.push(`+${walik} Walik`);
  if (seuhah > 0) parts.push(`+${seuhah} Seuhah`);
  return parts.join(' ');
}

export const MenuView: React.FC = () => {
  const {
    menuCategories,
    menuItems,
    updateMenuCategories,
    renameMenuCategory,
    deleteMenuCategory,
    createMenuItem,
    updateMenuItem,
    toggleMenuCustomerLink,
    deleteMenuItem,
    seedMissingTahuMenus,
  } = useStore();

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatOld, setEditingCatOld] = useState<string | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Makanan');
  const [basePrice, setBasePrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [variants, setVariants] = useState<MenuVariant[]>([]);
  const [addons, setAddons] = useState<MenuAddon[]>([]);
  const [tahuAciPerPortion, setTahuAciPerPortion] = useState('0');
  const [tahuWalikPerPortion, setTahuWalikPerPortion] = useState('0');
  const [tahuSeuhahPerPortion, setTahuSeuhahPerPortion] = useState('0');
  const [trackStock, setTrackStock] = useState(false);
  const [stockQty, setStockQty] = useState('0');
  const [stockPerPortion, setStockPerPortion] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [showInCustomerLink, setShowInCustomerLink] = useState(true);

  const [uploadingImg, setUploadingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seedingMenus, setSeedingMenus] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const hasMissingDefaultMenus = useMemo(() => {
    const existingNames = new Set(
      menuItems.map((m) => m.name.trim().toLowerCase())
    );
    return DEFAULT_MENU_ITEMS.some(
      (d) => !existingNames.has(d.name.trim().toLowerCase())
    );
  }, [menuItems]);

  const groupedMenus = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const cat of menuCategories) {
      map.set(cat, []);
    }
    for (const item of menuItems) {
      const cat = resolveMenuCategory(item, menuCategories);
      const list = map.get(cat) || [];
      list.push(item);
      map.set(cat, list);
    }
    return Array.from(map.entries()).filter(
      ([cat, items]) =>
        items.length > 0 &&
        (selectedCategory === 'ALL' || selectedCategory === cat)
    );
  }, [menuItems, menuCategories, selectedCategory]);

  const openCreateMenu = () => {
    const defaultCat =
      selectedCategory !== 'ALL'
        ? selectedCategory
        : menuCategories[0] || 'Makanan';
    const isDessertDefault = defaultCat.toLowerCase() === 'dessert';
    setEditingItem(null);
    setName('');
    setCategory(defaultCat);
    setBasePrice('10000');
    setImageUrl('');
    setVariants([]);
    setAddons([]);
    setTahuAciPerPortion('0');
    setTahuWalikPerPortion('0');
    setTahuSeuhahPerPortion('0');
    setTrackStock(isDessertDefault);
    setStockQty('0');
    setStockPerPortion('1');
    setIsActive(true);
    setShowInCustomerLink(true);
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEditMenu = (item: MenuItem) => {
    const recipe = resolveMenuTahuRecipe(item.name, item);
    const resolvedCat = resolveMenuCategory(item, menuCategories);
    setEditingItem(item);
    setName(item.name);
    setCategory(resolvedCat);
    setBasePrice(String(item.basePrice));
    setImageUrl(item.imageUrl || '');
    setVariants((item.variants || []).map((v) => ({ ...v })));
    setAddons(
      (item.addons || []).map((a) => {
        const hasExplicit =
          typeof a.tahuAci === 'number' ||
          typeof a.tahuWalik === 'number' ||
          typeof a.tahuSeuhah === 'number';
        if (hasExplicit) {
          return {
            ...a,
            tahuAci: sanitizeNonNegNumber(a.tahuAci ?? 0),
            tahuWalik: sanitizeNonNegNumber(a.tahuWalik ?? 0),
            tahuSeuhah: sanitizeNonNegNumber(a.tahuSeuhah ?? 0),
          };
        }
        const inferred = resolveAddonPreviewTahu(a, recipe);
        return {
          ...a,
          tahuAci: inferred.aci,
          tahuWalik: inferred.walik,
          tahuSeuhah: inferred.seuhah,
        };
      })
    );
    setTahuAciPerPortion(String(recipe.aciPerPortion));
    setTahuWalikPerPortion(String(recipe.walikPerPortion));
    setTahuSeuhahPerPortion(String(recipe.seuhahPerPortion));
    setTrackStock(isMenuStockTracked(item));
    setStockQty(String(sanitizeNonNegNumber(item.stockQty ?? 0)));
    setStockPerPortion(String(getMenuStockPerPortion(item)));
    setIsActive(item.isActive);
    setShowInCustomerLink(item.showInCustomerLink !== false);
    setErrorMsg('');
    setModalOpen(true);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploadingImg(true);
    try {
      const compressed = await compressImageFromFile(file, 420, 180000);
      setImageUrl(compressed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses foto dari album.'
      );
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleQuickImageReplace = async (
    item: MenuItem,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const recipe = resolveMenuTahuRecipe(item.name, item);
    try {
      const compressed = await compressImageFromFile(file, 420, 180000);
      await updateMenuItem(item.id, {
        name: item.name,
        category: resolveMenuCategory(item, menuCategories),
        basePrice: item.basePrice,
        imageUrl: compressed,
        variants: item.variants,
        addons: item.addons,
        tahuAciPerPortion: recipe.aciPerPortion,
        tahuWalikPerPortion: recipe.walikPerPortion,
        tahuSeuhahPerPortion: recipe.seuhahPerPortion,
        extraAciPerAddon: recipe.extraAciPerAddon,
        extraWalikPerAddon: recipe.extraWalikPerAddon,
        trackStock: isMenuStockTracked(item),
        stockQty: sanitizeNonNegNumber(item.stockQty ?? 0),
        stockPerPortion: getMenuStockPerPortion(item),
        isActive: item.isActive,
        showInCustomerLink: item.showInCustomerLink !== false,
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleToggleActive = async (item: MenuItem) => {
    const recipe = resolveMenuTahuRecipe(item.name, item);
    await updateMenuItem(item.id, {
      name: item.name,
      category: resolveMenuCategory(item, menuCategories),
      basePrice: item.basePrice,
      imageUrl: item.imageUrl,
      variants: item.variants,
      addons: item.addons,
      tahuAciPerPortion: recipe.aciPerPortion,
      tahuWalikPerPortion: recipe.walikPerPortion,
      tahuSeuhahPerPortion: recipe.seuhahPerPortion,
      extraAciPerAddon: recipe.extraAciPerAddon,
      extraWalikPerAddon: recipe.extraWalikPerAddon,
      trackStock: isMenuStockTracked(item),
      stockQty: sanitizeNonNegNumber(item.stockQty ?? 0),
      stockPerPortion: getMenuStockPerPortion(item),
      isActive: !item.isActive,
      showInCustomerLink: item.showInCustomerLink !== false,
    });
  };

  const addVariantRow = () => {
    setVariants((prev) => [
      ...prev,
      { id: createSafeId('var'), name: '', priceDelta: 0 },
    ]);
  };

  const addAddonRow = () => {
    setAddons((prev) => [
      ...prev,
      {
        id: createSafeId('add'),
        name: '',
        price: 0,
        tahuAci: 0,
        tahuWalik: 0,
        tahuSeuhah: 0,
      },
    ]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim()) {
      setErrorMsg('Nama menu wajib diisi.');
      return;
    }

    const cleanVariants = variants
      .filter((v) => v.name.trim())
      .map((v) => ({
        id: v.id || createSafeId('var'),
        name: v.name.trim(),
        priceDelta: sanitizeNonNegNumber(v.priceDelta),
      }));

    const cleanAddons = addons
      .filter((a) => a.name.trim())
      .map((a) => ({
        id: a.id || createSafeId('add'),
        name: a.name.trim(),
        price: sanitizeNonNegNumber(a.price),
        tahuAci: sanitizeNonNegNumber(a.tahuAci ?? 0),
        tahuWalik: sanitizeNonNegNumber(a.tahuWalik ?? 0),
        tahuSeuhah: sanitizeNonNegNumber(a.tahuSeuhah ?? 0),
      }));

    const singlePorsiAddon = cleanAddons.find(
      (a) => isPorsiPlusAddon(a.name) && !a.name.includes('++')
    );

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category: category.trim() || menuCategories[0] || 'Makanan',
        basePrice: sanitizeNonNegNumber(basePrice.replace(/\D/g, '') || 0),
        imageUrl,
        variants: cleanVariants,
        addons: cleanAddons,
        tahuAciPerPortion: sanitizeNonNegNumber(
          tahuAciPerPortion.replace(/\D/g, '') || 0
        ),
        tahuWalikPerPortion: sanitizeNonNegNumber(
          tahuWalikPerPortion.replace(/\D/g, '') || 0
        ),
        tahuSeuhahPerPortion: sanitizeNonNegNumber(
          tahuSeuhahPerPortion.replace(/\D/g, '') || 0
        ),
        extraAciPerAddon: singlePorsiAddon
          ? sanitizeNonNegNumber(singlePorsiAddon.tahuAci ?? 0)
          : 0,
        extraWalikPerAddon: singlePorsiAddon
          ? sanitizeNonNegNumber(singlePorsiAddon.tahuWalik ?? 0)
          : 0,
        trackStock,
        stockQty: sanitizeNonNegNumber(stockQty.replace(/\D/g, '') || 0),
        stockPerPortion: Math.max(
          1,
          sanitizeNonNegNumber(stockPerPortion.replace(/\D/g, '') || 1)
        ),
        isActive,
        showInCustomerLink,
      };
      if (editingItem) {
        await updateMenuItem(editingItem.id, payload);
      } else {
        await createMenuItem(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan menu.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (
      menuCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase())
    ) {
      setNewCategoryName('');
      return;
    }
    setSavingCategory(true);
    try {
      await updateMenuCategories([...menuCategories, trimmed]);
      setNewCategoryName('');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleSaveRenameCategory = async (oldName: string) => {
    const trimmed = editingCatValue.trim();
    if (!trimmed || trimmed === oldName) {
      setEditingCatOld(null);
      return;
    }
    setSavingCategory(true);
    try {
      await renameMenuCategory(oldName, trimmed);
      if (selectedCategory === oldName) {
        setSelectedCategory(trimmed);
      }
      setEditingCatOld(null);
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (catName: string) => {
    if (menuCategories.length <= 1) return;
    setSavingCategory(true);
    try {
      await deleteMenuCategory(catName);
      if (selectedCategory === catName) {
        setSelectedCategory('ALL');
      }
    } finally {
      setSavingCategory(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Kelola Menu & Harga
          </h2>
          <p className="text-xs text-slate-500">
            Edit harga, takaran tahu per porsi, pilihan (Matang/Mentah),
            tambahan (Porsi +/Cabe ++), dan ganti foto menu dari album HP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasMissingDefaultMenus && (
            <button
              type="button"
              disabled={seedingMenus}
              onClick={async () => {
                setSeedingMenus(true);
                try {
                  await seedMissingTahuMenus();
                } finally {
                  setSeedingMenus(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs font-bold text-orange-700 hover:bg-orange-100 disabled:opacity-60 min-h-[42px]"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {seedingMenus
                  ? 'Menambahkan...'
                  : 'Lengkapi Menu Tahu Mix & Mie Kocek'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={openCreateMenu}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-700 min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Menu Baru</span>
          </button>
        </div>
      </div>

      {/* Category Filter Strip & Manage Categories Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              selectedCategory === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua ({menuItems.length})
          </button>
          {menuCategories.map((cat) => {
            const count = menuItems.filter(
              (m) => resolveMenuCategory(m, menuCategories) === cat
            ).length;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                  active
                    ? 'bg-orange-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCatOld(null);
            setCategoryModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 shrink-0 min-h-[36px]"
        >
          <FolderCog className="h-3.5 w-3.5 text-orange-600" />
          <span>Edit Kategori</span>
        </button>
      </div>

      {groupedMenus.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-bold text-slate-800">
            Belum ada menu di kategori ini
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tekan &quot;Tambah Menu Baru&quot; untuk menambahkan menu.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedMenus.map(([catName, catItems]) => (
            <section key={catName} className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-1.5">
                <h3 className="font-display text-sm font-extrabold uppercase tracking-wider text-slate-700">
                  {catName}
                </h3>
                <span className="text-xs font-semibold text-slate-500">
                  {catItems.length} menu
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {catItems.map((item) => {
                  const recipe = resolveMenuTahuRecipe(item.name, item);
                  const tahuParts: string[] = [];
                  if (recipe.aciPerPortion > 0) {
                    tahuParts.push(`${recipe.aciPerPortion} Tahu Aci`);
                  }
                  if (recipe.walikPerPortion > 0) {
                    tahuParts.push(`${recipe.walikPerPortion} Tahu Walik`);
                  }
                  if (recipe.seuhahPerPortion > 0) {
                    tahuParts.push(`${recipe.seuhahPerPortion} Tahu Seuhah`);
                  }
                  const tracked = isMenuStockTracked(item);
                  const itemStock = sanitizeNonNegNumber(item.stockQty ?? 0);
                  const itemPerPortion = getMenuStockPerPortion(item);

                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl border bg-white overflow-hidden transition-opacity ${
                        item.isActive
                          ? 'border-slate-200/90'
                          : 'border-slate-200 opacity-65'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full bg-slate-100">
                        <FoodImage
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-full w-full"
                        />
                        <span className="absolute top-3 left-3 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-bold text-slate-800 backdrop-blur-xs shadow-xs">
                          {catName}
                        </span>
                        <label
                          className="absolute bottom-3 right-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs hover:bg-slate-900 transition-colors min-h-[38px]"
                          title="Ganti foto dari album HP"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>Ganti Foto</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleQuickImageReplace(item, e)}
                            className="hidden"
                          />
                        </label>
                      </div>

                      <div className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-slate-900 truncate">
                              {item.name}
                            </h3>
                            <p className="font-mono text-base font-extrabold text-orange-600 tabular-nums mt-0.5">
                              {formatRp(item.basePrice)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleActive(item)}
                            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold min-h-[34px] shrink-0 ${
                              item.isActive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.isActive ? (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Tersedia</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                <span>Habis</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                          <span className="text-[11px] font-semibold text-slate-600">
                            Link Pelanggan
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              toggleMenuCustomerLink(
                                item.id,
                                item.showInCustomerLink === false
                              )
                            }
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors min-h-[30px] ${
                              item.showInCustomerLink !== false
                                ? 'bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100'
                                : 'bg-slate-200/80 text-slate-600 border border-slate-300/70 hover:bg-slate-200'
                            }`}
                          >
                            {item.showInCustomerLink !== false ? (
                              <>
                                <Globe className="h-3.5 w-3.5" />
                                <span>Ditampilkan</span>
                              </>
                            ) : (
                              <>
                                <Link2Off className="h-3.5 w-3.5" />
                                <span>Disembunyikan</span>
                              </>
                            )}
                          </button>
                        </div>

                        {(tracked ||
                          tahuParts.length > 0 ||
                          item.variants.length > 0 ||
                          item.addons.length > 0) && (
                          <div className="space-y-1 text-xs text-slate-500 border-t border-slate-100 pt-2.5">
                            {tracked && (
                              <p className="flex items-center gap-1.5 text-amber-800 font-semibold">
                                <Package className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                <span>
                                  Stok:{' '}
                                  <strong className="font-mono">
                                    {itemStock}
                                  </strong>{' '}
                                  (berkurang {itemPerPortion}/porsi saat proses)
                                </span>
                              </p>
                            )}
                            {tahuParts.length > 0 && (
                              <p>
                                <span className="font-semibold text-slate-700">
                                  Takaran 1 porsi:{' '}
                                </span>
                                {tahuParts.join(' + ')}
                              </p>
                            )}
                            {item.variants.length > 0 && (
                              <p>
                                <span className="font-semibold text-slate-700">
                                  Pilihan:{' '}
                                </span>
                                {item.variants
                                  .map(
                                    (v) =>
                                      `${v.name}${v.priceDelta > 0 ? ` (+${formatRp(v.priceDelta)})` : ''}`
                                  )
                                  .join(' · ')}
                              </p>
                            )}
                            {item.addons.length > 0 && (
                              <p>
                                <span className="font-semibold text-slate-700">
                                  Tambahan:{' '}
                                </span>
                                {item.addons
                                  .map((a) => {
                                    const tahuBadge = formatAddonTahuBadge(
                                      a,
                                      recipe
                                    );
                                    const priceLabel =
                                      a.price > 0
                                        ? `+${formatRp(a.price)}`
                                        : '';
                                    const details = [priceLabel, tahuBadge]
                                      .filter(Boolean)
                                      .join(', ');
                                    return `${a.name}${details ? ` (${details})` : ''}`;
                                  })
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                          <button
                            type="button"
                            onClick={() => openEditMenu(item)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 min-h-[40px]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit Menu & Harga</span>
                          </button>

                          {confirmDeleteId === item.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteMenuItem(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white min-h-[40px]"
                            >
                              Yakin Hapus
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Hapus ${item.name}`}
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
            </section>
          ))}
        </div>
      )}

      {/* Add / Edit Menu Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="flex max-h-[92vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden shrink-0" />
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 shrink-0">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingItem ? 'Edit Menu & Harga' : 'Tambah Menu Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
            >
              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {errorMsg}
                </div>
              )}

              {/* Image Picker from Album */}
              <div className="flex items-center gap-4">
                <FoodImage
                  src={imageUrl}
                  alt={name || 'Foto Menu'}
                  className="h-20 w-24 shrink-0 rounded-2xl border border-slate-200"
                />
                <div className="space-y-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 min-h-[40px]">
                    <Camera className="h-4 w-4 text-orange-600" />
                    <span>
                      {uploadingImg
                        ? 'Memproses foto...'
                        : 'Pilih Foto dari Album'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImagePick}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Otomatis dikompres agar sinkron cepat di semua perangkat.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Menu
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Mango Sago"
                    maxLength={80}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kategori Menu
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setCategory(nextCat);
                      if (!editingItem && nextCat.toLowerCase() === 'dessert') {
                        setTrackStock(true);
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                  >
                    {menuCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Harga Dasar (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={basePrice}
                  onChange={(e) =>
                    setBasePrice(e.target.value.replace(/\D/g, ''))
                  }
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-orange-500 focus:bg-white focus:outline-none min-h-[44px]"
                />
              </div>

              {/* Visibilitas Link Pelanggan */}
              <div className="rounded-2xl border border-sky-200/80 bg-sky-50/50 p-3.5">
                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Tampilkan di Link Pelanggan
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Jika dimatikan, menu tetap ada di aplikasi kasir tapi tidak
                      muncul di halaman link pemesanan pelanggan.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={showInCustomerLink}
                    onChange={(e) => setShowInCustomerLink(e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 shrink-0"
                  />
                </label>
              </div>

              {/* Hitungan Stok Menu Sendiri (Untuk Dessert & Menu Baru) */}
              <div className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5">
                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Hitung Stok Otomatis untuk Menu Ini
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Cocok untuk Dessert (Mango Sago, Puding) & menu baru.
                      Stok berkurang otomatis saat pesanan diklik Sudah Proses.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={trackStock}
                    onChange={(e) => setTrackStock(e.target.checked)}
                    className="mt-0.5 h-5 w-5 rounded border-slate-300 text-orange-600 focus:ring-orange-500 shrink-0"
                  />
                </label>

                {trackStock && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Stok Tersedia Sekarang
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={stockQty}
                        onChange={(e) =>
                          setStockQty(e.target.value.replace(/\D/g, ''))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[40px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Berkurang per 1 Porsi
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={stockPerPortion}
                        onChange={(e) =>
                          setStockPerPortion(e.target.value.replace(/\D/g, ''))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[40px]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Takaran Tahu per Porsi */}
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Takaran Tahu per 1 Porsi (Hitung Stok & Tahu Pong)
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Contoh: Kocek = 6 Aci, Walik = 6 Walik, Mix = 3 Aci + 3
                    Walik, Seuhah = 6 Utuh.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Tahu Aci
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={tahuAciPerPortion}
                      onChange={(e) =>
                        setTahuAciPerPortion(e.target.value.replace(/\D/g, ''))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Tahu Walik
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={tahuWalikPerPortion}
                      onChange={(e) =>
                        setTahuWalikPerPortion(
                          e.target.value.replace(/\D/g, '')
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Tahu Seuhah
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={tahuSeuhahPerPortion}
                      onChange={(e) =>
                        setTahuSeuhahPerPortion(
                          e.target.value.replace(/\D/g, '')
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[40px]"
                    />
                  </div>
                </div>
              </div>

              {/* Variants */}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      Pilihan Menu (opsional)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Contoh: Matang, Mentah, atau Normal
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addVariantRow}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Pilihan
                  </button>
                </div>

                {variants.map((v, idx) => (
                  <div key={v.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={v.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, name: val } : item
                          )
                        );
                      }}
                      placeholder="Nama pilihan"
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 min-h-[40px]"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={v.priceDelta}
                      onChange={(e) => {
                        const val = sanitizeNonNegNumber(
                          e.target.value.replace(/\D/g, '') || 0
                        );
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, priceDelta: val } : item
                          )
                        );
                      }}
                      placeholder="+Rp"
                      title="Tambahan harga"
                      className="w-24 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-900 tabular-nums min-h-[40px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Add-ons */}
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      Tambahan / Add-on &amp; Potong Stok Tahu
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Contoh: Porsi +, Porsi ++, atau Cabe ++ (bisa pilih pakai Tahu Aci / Walik / Seuhah)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addAddonRow}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Add-on
                  </button>
                </div>

                {addons.map((a, idx) => {
                  const mode = getAddonTahuMode(a);
                  const aciCount = sanitizeNonNegNumber(a.tahuAci ?? 0);
                  const walikCount = sanitizeNonNegNumber(a.tahuWalik ?? 0);
                  const seuhahCount = sanitizeNonNegNumber(a.tahuSeuhah ?? 0);
                  const defaultPcs = a.name.includes('++') ? 4 : 2;

                  const handleModeChange = (nextMode: AddonTahuMode) => {
                    const currentSingle =
                      aciCount || walikCount || seuhahCount || defaultPcs;
                    setAddons((prev) =>
                      prev.map((item, i) => {
                        if (i !== idx) return item;
                        if (nextMode === 'none') {
                          return {
                            ...item,
                            tahuAci: 0,
                            tahuWalik: 0,
                            tahuSeuhah: 0,
                          };
                        }
                        if (nextMode === 'aci') {
                          return {
                            ...item,
                            tahuAci: currentSingle,
                            tahuWalik: 0,
                            tahuSeuhah: 0,
                          };
                        }
                        if (nextMode === 'walik') {
                          return {
                            ...item,
                            tahuAci: 0,
                            tahuWalik: currentSingle,
                            tahuSeuhah: 0,
                          };
                        }
                        if (nextMode === 'seuhah') {
                          return {
                            ...item,
                            tahuAci: 0,
                            tahuWalik: 0,
                            tahuSeuhah: currentSingle,
                          };
                        }
                        return {
                          ...item,
                          tahuAci: aciCount > 0 ? aciCount : 1,
                          tahuWalik: walikCount > 0 ? walikCount : 1,
                          tahuSeuhah: 0,
                        };
                      })
                    );
                  };

                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={a.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAddons((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, name: val } : item
                              )
                            );
                          }}
                          placeholder="Nama tambahan (mis: Porsi ++)"
                          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 min-h-[40px]"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          value={a.price}
                          onChange={(e) => {
                            const val = sanitizeNonNegNumber(
                              e.target.value.replace(/\D/g, '') || 0
                            );
                            setAddons((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, price: val } : item
                              )
                            );
                          }}
                          placeholder="+Rp"
                          title="Harga tambahan"
                          className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 tabular-nums min-h-[40px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setAddons((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Pakai Tahu:
                        </span>
                        <select
                          value={mode}
                          onChange={(e) =>
                            handleModeChange(e.target.value as AddonTahuMode)
                          }
                          className="flex-1 min-w-[140px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 min-h-[36px]"
                        >
                          <option value="none">Tidak pakai tahu</option>
                          <option value="aci">Tahu Aci</option>
                          <option value="walik">Tahu Walik</option>
                          <option value="seuhah">Tahu Seuhah</option>
                          <option value="mix">Mix (Aci + Walik)</option>
                        </select>

                        {mode === 'aci' && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={aciCount}
                              onChange={(e) => {
                                const val = sanitizeNonNegNumber(
                                  e.target.value.replace(/\D/g, '') || 0
                                );
                                setAddons((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, tahuAci: val } : item
                                  )
                                );
                              }}
                              className="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[36px]"
                            />
                            <span className="text-[11px] text-slate-500">
                              pcs
                            </span>
                          </div>
                        )}

                        {mode === 'walik' && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={walikCount}
                              onChange={(e) => {
                                const val = sanitizeNonNegNumber(
                                  e.target.value.replace(/\D/g, '') || 0
                                );
                                setAddons((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, tahuWalik: val }
                                      : item
                                  )
                                );
                              }}
                              className="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[36px]"
                            />
                            <span className="text-[11px] text-slate-500">
                              pcs
                            </span>
                          </div>
                        )}

                        {mode === 'seuhah' && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={seuhahCount}
                              onChange={(e) => {
                                const val = sanitizeNonNegNumber(
                                  e.target.value.replace(/\D/g, '') || 0
                                );
                                setAddons((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, tahuSeuhah: val }
                                      : item
                                  )
                                );
                              }}
                              className="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[36px]"
                            />
                            <span className="text-[11px] text-slate-500">
                              pcs
                            </span>
                          </div>
                        )}

                        {mode === 'mix' && (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500">
                              Aci
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={aciCount}
                              onChange={(e) => {
                                const val = sanitizeNonNegNumber(
                                  e.target.value.replace(/\D/g, '') || 0
                                );
                                setAddons((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, tahuAci: val } : item
                                  )
                                );
                              }}
                              className="w-12 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[36px]"
                            />
                            <span className="text-[11px] text-slate-500">
                              Walik
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={walikCount}
                              onChange={(e) => {
                                const val = sanitizeNonNegNumber(
                                  e.target.value.replace(/\D/g, '') || 0
                                );
                                setAddons((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, tahuWalik: val }
                                      : item
                                  )
                                );
                              }}
                              className="w-12 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs font-bold text-slate-900 tabular-nums min-h-[36px]"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] text-slate-500">
                          Tampilan di Link Pelanggan:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextVal = !(a.showInCustomerLink !== false);
                            setAddons((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, showInCustomerLink: nextVal }
                                  : item
                              )
                            );
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition-colors ${
                            a.showInCustomerLink !== false
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {a.showInCustomerLink !== false ? (
                            <>
                              <Eye className="h-3 w-3" />
                              <span>Tampil</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3 w-3" />
                              <span>Sembunyi</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </form>

            <div className="border-t border-slate-100 px-5 py-3.5 flex gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || uploadingImg}
                className="flex-1 rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60 min-h-[44px]"
              >
                {saving ? 'Menyimpan...' : 'Simpan Menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Category Editor Modal */}
      {categoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setCategoryModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Kelola Kategori Menu
                </h3>
                <p className="text-xs text-slate-500">
                  Tambah, ubah nama, atau hapus kategori (ikut tampil di link pelanggan).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Kategori baru (mis. Minuman)"
                maxLength={50}
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none min-h-[42px]"
              />
              <button
                type="submit"
                disabled={savingCategory || !newCategoryName.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-60 min-h-[42px]"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 max-h-64 overflow-y-auto">
              {menuCategories.map((cat) => {
                const isEditing = editingCatOld === cat;
                const usedCount = menuItems.filter(
                  (m) => resolveMenuCategory(m, menuCategories) === cat
                ).length;

                return (
                  <div
                    key={cat}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={editingCatValue}
                          onChange={(e) => setEditingCatValue(e.target.value)}
                          maxLength={50}
                          autoFocus
                          className="flex-1 rounded-lg border border-orange-400 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingCategory}
                          onClick={() => handleSaveRenameCategory(cat)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                          aria-label="Simpan nama kategori"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatOld(null)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600"
                          aria-label="Batal"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {cat}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {usedCount} menu
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatOld(cat);
                              setEditingCatValue(cat);
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            aria-label={`Ubah kategori ${cat}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {menuCategories.length > 1 && (
                            <button
                              type="button"
                              disabled={savingCategory}
                              onClick={() => handleDeleteCategory(cat)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Hapus kategori ${cat}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
