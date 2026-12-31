import type { CartDraftItem, ProductRecord, SaleUnit } from '@/lib/db/schema';
import { calculateCartTotals, type CartTotalsResult, type DiscountType } from '@/lib/money';
import {
  canToggleCartSaleUnit,
  defaultCartSaleUnit,
  hasPackUnit,
  isPackMultiple,
  resolvePackSalePrice,
  resolveProductSaleMode,
} from '@/lib/pack';
import { evaluateCartItemWholesale } from '@/lib/wholesale';
import { normalizeQuantity, quantityStep } from '@/lib/quantity';
import { productBaseUnit } from '@/lib/unit';

export interface StockViolation {
  productId: string;
  productName: string;
  available: number;
  requested: number;
}

export interface AddToCartResult {
  items: CartDraftItem[];
  exceededStock: boolean;
  availableStock: number;
}

export interface CartItemPackPricing {
  isPackSale: boolean;
  packSize: number | null;
  packPrice: number | null;
  packCount: number;
  isCustomPackPrice: boolean;
  isWholesale: boolean;
  wholesaleBlockedByCost: boolean;
  packPurchaseCost: number | null;
  wholesaleMinQty: number | null;
  wholesalePrice: number | null;
  remainingPacksForWholesale: number;
}

export interface CartItemEffectiveDiscount {
  discountType: DiscountType;
  discountValue: number;
  suppressedByWholesale: boolean;
}

/** Harga satuan dasar produk (eceran). Harga grosir berlaku per kemasan via cartItemEffectivePackPricing. */
export function cartItemUnitPrice(
  _item: CartDraftItem,
  product: ProductRecord,
  _wholesaleEnabled: boolean,
): number {
  return product.price;
}

/** Resolusi mode jual kemasan dan harga grosir otomatis per kemasan (bilangan bulat Rupiah). */
export function cartItemEffectivePackPricing(
  item: CartDraftItem,
  product: ProductRecord,
  wholesaleEnabled: boolean,
): CartItemPackPricing {
  const wholesaleEval = evaluateCartItemWholesale({
    wholesaleEnabled,
    saleUnit: item.sale_unit,
    quantity: item.quantity,
    product,
  });

  if (wholesaleEval.isPackMode && wholesaleEval.config.packSize !== null) {
    const isWholesale = wholesaleEval.qualifies;
    const packPrice =
      isWholesale && wholesaleEval.config.wholesalePrice !== null
        ? wholesaleEval.config.wholesalePrice
        : resolvePackSalePrice(product.price, wholesaleEval.config.packSize, product.pack_price);
    return {
      isPackSale: true,
      packSize: wholesaleEval.config.packSize,
      packPrice,
      packCount: wholesaleEval.packCount,
      isCustomPackPrice: !isWholesale && product.pack_price != null,
      isWholesale,
      wholesaleBlockedByCost: wholesaleEval.blockedByCostWarning,
      packPurchaseCost: wholesaleEval.config.packPurchaseCost,
      wholesaleMinQty: wholesaleEval.config.wholesaleMinQty,
      wholesalePrice: wholesaleEval.config.wholesalePrice,
      remainingPacksForWholesale: wholesaleEval.remainingPacksForWholesale,
    };
  }

  return {
    isPackSale: false,
    packSize: null,
    packPrice: null,
    packCount: 0,
    isCustomPackPrice: false,
    isWholesale: false,
    wholesaleBlockedByCost: false,
    packPurchaseCost: wholesaleEval.config.packPurchaseCost,
    wholesaleMinQty: wholesaleEval.config.wholesaleMinQty,
    wholesalePrice: wholesaleEval.config.wholesalePrice,
    remainingPacksForWholesale: 0,
  };
}

/**
 * Menentukan diskon item efektif di keranjang.
 * Jika syarat grosir otomatis terpenuhi, diskon kemasan otomatis produk (`discount_percent`)
 * tidak digabung — baris memakai harga grosir saja.
 */
export function resolveCartItemEffectiveDiscount(
  item: CartDraftItem,
  product: ProductRecord,
  wholesaleEnabled: boolean,
): CartItemEffectiveDiscount {
  const packPricing = cartItemEffectivePackPricing(item, product, wholesaleEnabled);
  const productDiscountPercent =
    product.discount_percent != null && product.discount_percent > 0 ? product.discount_percent : 0;
  const isOfficialPackDiscount =
    productDiscountPercent > 0 &&
    item.discount_type === 'percent' &&
    item.discount_value === productDiscountPercent;

  if (packPricing.isWholesale && isOfficialPackDiscount) {
    return {
      discountType: 'none',
      discountValue: 0,
      suppressedByWholesale: true,
    };
  }

  return {
    discountType: item.discount_type,
    discountValue: item.discount_value,
    suppressedByWholesale: false,
  };
}

export function addProductToCart(
  currentItems: CartDraftItem[],
  product: ProductRecord,
  allowExceedStock = false,
): AddToCartResult {
  const existing = currentItems.find((i) => i.product_id === product.id);
  const initialSaleUnit = defaultCartSaleUnit(product);
  const baseUnit = productBaseUnit(product);
  const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
  const activeSaleUnit: SaleUnit = existing?.sale_unit ?? initialSaleUnit;
  const step =
    activeSaleUnit === 'pack' && packSize !== null
      ? packSize
      : quantityStep(baseUnit);
  const nextQty = existing
    ? normalizeQuantity(existing.quantity + step, baseUnit)
    : initialSaleUnit === 'pack' && packSize !== null
      ? packSize
      : product.stock_on_hand >= 1 || allowExceedStock
        ? 1
        : quantityStep(baseUnit);

  if (!allowExceedStock && nextQty > product.stock_on_hand) {
    return {
      items: currentItems,
      exceededStock: true,
      availableStock: product.stock_on_hand,
    };
  }

  if (existing) {
    return {
      items: currentItems.map((item) =>
        item.product_id === product.id ? { ...item, quantity: nextQty } : item,
      ),
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  const packDiscountPercent =
    initialSaleUnit === 'pack' &&
    product.discount_percent != null &&
    product.discount_percent > 0
      ? product.discount_percent
      : 0;

  return {
    items: [
      ...currentItems,
      {
        product_id: product.id,
        quantity: nextQty,
        sale_unit: initialSaleUnit,
        discount_type: packDiscountPercent > 0 ? ('percent' as const) : ('none' as const),
        discount_value: packDiscountPercent > 0 ? packDiscountPercent : 0,
      },
    ],
    exceededStock: false,
    availableStock: product.stock_on_hand,
  };
}

export function decrementProductInCart(
  currentItems: CartDraftItem[],
  product: ProductRecord,
  allowExceedStock = false,
): AddToCartResult {
  const existing = currentItems.find((i) => i.product_id === product.id);
  if (!existing) {
    return {
      items: currentItems,
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  const baseUnit = productBaseUnit(product);
  const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
  const isPackMode =
    (existing.sale_unit === 'pack' || resolveProductSaleMode(product) === 'pack_only') &&
    packSize !== null;
  const step = isPackMode ? packSize : quantityStep(baseUnit);
  return updateCartItemQuantity(
    currentItems,
    product,
    normalizeQuantity(existing.quantity - step, baseUnit),
    allowExceedStock,
  );
}

export function toggleCartItemSaleUnit(
  currentItems: CartDraftItem[],
  product: ProductRecord,
  nextUnit: SaleUnit,
  allowExceedStock = false,
): AddToCartResult {
  const existing = currentItems.find((i) => i.product_id === product.id);
  if (!existing) {
    return {
      items: currentItems,
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  if (!canToggleCartSaleUnit(product)) {
    return {
      items: currentItems,
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  if (nextUnit === 'pcs') {
    const productDiscountPercent =
      product.discount_percent != null && product.discount_percent > 0
        ? product.discount_percent
        : 0;
    return {
      items: currentItems.map((item) => {
        if (item.product_id !== product.id) return item;
        const isProductPackDiscount =
          productDiscountPercent > 0 &&
          item.discount_type === 'percent' &&
          item.discount_value === productDiscountPercent;
        return {
          ...item,
          sale_unit: 'pcs',
          ...(isProductPackDiscount
            ? { discount_type: 'none' as const, discount_value: 0 }
            : {}),
        };
      }),
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  if (!hasPackUnit(product.pack_size)) {
    return {
      items: currentItems,
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  const targetPacks = Math.max(1, Math.ceil(existing.quantity / product.pack_size));
  const targetQty = targetPacks * product.pack_size;

  if (!allowExceedStock && targetQty > product.stock_on_hand) {
    return {
      items: currentItems,
      exceededStock: true,
      availableStock: product.stock_on_hand,
    };
  }

  const packDiscountPercent =
    product.discount_percent != null && product.discount_percent > 0
      ? product.discount_percent
      : 0;

  return {
    items: currentItems.map((item) =>
      item.product_id === product.id
        ? {
            ...item,
            sale_unit: 'pack',
            quantity: targetQty,
            ...(packDiscountPercent > 0 && item.discount_type === 'none'
              ? { discount_type: 'percent' as const, discount_value: packDiscountPercent }
              : {}),
          }
        : item,
    ),
    exceededStock: false,
    availableStock: product.stock_on_hand,
  };
}

export function updateCartItemQuantity(
  currentItems: CartDraftItem[],
  product: ProductRecord,
  nextQuantity: number,
  allowExceedStock = false,
): AddToCartResult {
  const baseUnit = productBaseUnit(product);
  nextQuantity = normalizeQuantity(nextQuantity, baseUnit);
  if (nextQuantity <= 0) {
    return {
      items: currentItems.filter((item) => item.product_id !== product.id),
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
  }

  const saleMode = resolveProductSaleMode(product);
  const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
  if (saleMode === 'pack_only' && packSize !== null && !isPackMultiple(nextQuantity, packSize)) {
    nextQuantity = Math.max(1, Math.round(nextQuantity / packSize)) * packSize;
  }

  if (!allowExceedStock && nextQuantity > product.stock_on_hand) {
    return {
      items: currentItems,
      exceededStock: true,
      availableStock: product.stock_on_hand,
    };
  }

  return {
    items: currentItems.map((item) =>
      item.product_id === product.id
        ? {
            ...item,
            quantity: nextQuantity,
            ...(saleMode === 'pack_only' && packSize !== null ? { sale_unit: 'pack' as const } : {}),
          }
        : item,
    ),
    exceededStock: false,
    availableStock: product.stock_on_hand,
  };
}

export interface ReconcileCartSaleModesResult {
  items: CartDraftItem[];
  changedProductNames: string[];
}

/**
 * Menyelaraskan item keranjang/draf/keranjang tertunda terhadap mode penjualan produk terbaru.
 * Bersifat idempoten: mengembalikan referensi array asli bila tidak ada item yang berubah.
 */
export function reconcileCartItemsWithSaleModes(
  items: CartDraftItem[],
  productMap: Map<string, ProductRecord>,
): ReconcileCartSaleModesResult {
  let changed = false;
  const changedProductNames: string[] = [];

  const nextItems = items.map((item) => {
    const product = productMap.get(item.product_id);
    if (!product) return item;

    const saleMode = resolveProductSaleMode(product);
    const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
    const productDiscountPercent =
      product.discount_percent != null && product.discount_percent > 0
        ? product.discount_percent
        : 0;

    if (saleMode === 'unit_only' && item.sale_unit === 'pack') {
      changed = true;
      changedProductNames.push(product.name);
      const isOfficialPackDiscount =
        productDiscountPercent > 0 &&
        item.discount_type === 'percent' &&
        item.discount_value === productDiscountPercent;
      return {
        ...item,
        sale_unit: 'pcs' as const,
        ...(isOfficialPackDiscount
          ? { discount_type: 'none' as const, discount_value: 0 }
          : {}),
      };
    }

    if (saleMode === 'pack_only' && packSize !== null) {
      const needsUnitSwitch = item.sale_unit !== 'pack';
      const needsQtyRound = !isPackMultiple(item.quantity, packSize);
      if (needsUnitSwitch || needsQtyRound) {
        changed = true;
        changedProductNames.push(product.name);
        const targetPacks = Math.max(1, Math.ceil(item.quantity / packSize));
        const targetQty = targetPacks * packSize;
        const shouldApplyPackDiscount =
          productDiscountPercent > 0 && item.discount_type === 'none';
        return {
          ...item,
          sale_unit: 'pack' as const,
          quantity: targetQty,
          ...(shouldApplyPackDiscount
            ? { discount_type: 'percent' as const, discount_value: productDiscountPercent }
            : {}),
        };
      }
    }

    return item;
  });

  return {
    items: changed ? nextItems : items,
    changedProductNames,
  };
}

/**
 * Menghitung jumlah item ringkasan untuk subtotal dan tombol keranjang HP.
 * Baris kemasan penuh dihitung sebagai jumlah kemasan (mis. 1 karung = 1, bukan 25 kg).
 */
export function computeCartDisplayItemCount(
  items: CartDraftItem[],
  productMap: Map<string, ProductRecord>,
  bundleExpansions: ReadonlyArray<{ lines: ReadonlyArray<{ quantity: number }> }> = [],
): number {
  const itemSum = items.reduce((acc, item) => {
    const product = productMap.get(item.product_id);
    if (
      product &&
      item.sale_unit === 'pack' &&
      hasPackUnit(product.pack_size) &&
      isPackMultiple(item.quantity, product.pack_size)
    ) {
      return acc + Math.round(item.quantity / product.pack_size);
    }
    return acc + item.quantity;
  }, 0);

  const bundleSum = bundleExpansions.reduce(
    (acc, expansion) => acc + expansion.lines.reduce((sum, line) => sum + line.quantity, 0),
    0,
  );

  return Math.round((itemSum + bundleSum) * 1000) / 1000;
}

export function removeCartItem(
  currentItems: CartDraftItem[],
  productId: string,
): CartDraftItem[] {
  return currentItems.filter((item) => item.product_id !== productId);
}

export function evaluateStockViolations(
  items: CartDraftItem[],
  productMap: Map<string, ProductRecord>,
): StockViolation[] {
  const violations: StockViolation[] = [];
  for (const item of items) {
    const product = productMap.get(item.product_id);
    if (!product) continue;
    if (item.quantity > product.stock_on_hand) {
      violations.push({
        productId: product.id,
        productName: product.name,
        available: product.stock_on_hand,
        requested: item.quantity,
      });
    }
  }
  return violations;
}

export function computeLiveCartTotals(
  items: CartDraftItem[],
  productMap: Map<string, ProductRecord>,
  options: {
    transactionDiscountType: DiscountType;
    transactionDiscountValue: number;
    taxEnabled: boolean;
    taxRatePercent: number;
    wholesaleEnabled?: boolean;
    bundleLines?: Array<{ grossTotal: number; packageTotal: number }>;
  },
): CartTotalsResult {
  const wholesaleEnabled = options.wholesaleEnabled ?? false;
  const validItems = items
    .map((item) => {
      const product = productMap.get(item.product_id);
      if (!product) return null;
      const packPricing = cartItemEffectivePackPricing(item, product, wholesaleEnabled);
      const effectiveDiscount = resolveCartItemEffectiveDiscount(item, product, wholesaleEnabled);
      return {
        unitPrice: cartItemUnitPrice(item, product, wholesaleEnabled),
        quantity: item.quantity,
        discountType: effectiveDiscount.discountType,
        discountValue: effectiveDiscount.discountValue,
        packSize: packPricing.packSize,
        packPrice: packPricing.packPrice,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const bundleItems = (options.bundleLines ?? []).map((line) => ({
    unitPrice: line.grossTotal,
    quantity: 1,
    discountType: 'nominal' as const,
    discountValue: Math.max(0, line.grossTotal - line.packageTotal),
  }));
  return calculateCartTotals({
    items: [...validItems, ...bundleItems],
    transactionDiscountType: options.transactionDiscountType,
    transactionDiscountValue: options.transactionDiscountValue,
    taxEnabled: options.taxEnabled,
    taxRatePercent: options.taxRatePercent,
  });
}
