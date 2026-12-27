import type { CartDraftItem, ProductRecord } from '@/lib/db/schema';
import { calculateCartTotals, type CartTotalsResult, type DiscountType } from '@/lib/money';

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

export function addProductToCart(
  currentItems: CartDraftItem[],
  product: ProductRecord,
  allowExceedStock = false,
): AddToCartResult {
  const existing = currentItems.find((i) => i.product_id === product.id);
  const nextQty = (existing?.quantity ?? 0) + 1;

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

  return {
    items: [
      ...currentItems,
      {
        product_id: product.id,
        quantity: 1,
        discount_type: product.discount_percent ? ('percent' as const) : ('none' as const),
        discount_value: product.discount_percent ?? 0,
      },
    ],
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
  if (nextQuantity <= 0) {
    return {
      items: currentItems.filter((item) => item.product_id !== product.id),
      exceededStock: false,
      availableStock: product.stock_on_hand,
    };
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
      item.product_id === product.id ? { ...item, quantity: nextQuantity } : item,
    ),
    exceededStock: false,
    availableStock: product.stock_on_hand,
  };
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

/** Harga satuan terpilih: grosir hanya bila fitur aktif dan produk punya harga grosir. */
export function cartItemUnitPrice(
  item: CartDraftItem,
  product: ProductRecord,
  wholesaleEnabled: boolean,
): number {
  return wholesaleEnabled && item.price_type === 'wholesale' && product.wholesale_price != null
    ? product.wholesale_price
    : product.price;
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
  const validItems = items
    .map((item) => {
      const product = productMap.get(item.product_id);
      if (!product) return null;
      return {
        unitPrice: cartItemUnitPrice(item, product, options.wholesaleEnabled ?? false),
        quantity: item.quantity,
        discountType: item.discount_type,
        discountValue: item.discount_value,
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
