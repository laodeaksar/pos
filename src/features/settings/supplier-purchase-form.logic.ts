import { z } from 'zod';
import type { BaseUnit, PaymentMethod } from '@/lib/db/schema';
import type { SupplierPurchaseItemInput } from '@/lib/db/suppliers.repo';
import { formatRupiah } from '@/lib/format';
import { integerFieldSchema, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import { convertPackPurchase, hasPackUnit, resolvePackSalePrice } from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';

export interface PurchaseItemFormValues {
  productId: string;
  quantity: NumberFieldValue;
  unitCost: NumberFieldValue;
  mode: 'pcs' | 'pack';
  packCount: NumberFieldValue;
  packPrice: NumberFieldValue;
  pcsPerPack: NumberFieldValue;
}

export interface PurchaseFormValues {
  supplierId: string;
  purchaseDate: string;
  dueDate: string;
  items: PurchaseItemFormValues[];
  paidAmount: NumberFieldValue;
  paymentMethod: PaymentMethod;
  note: string;
}

/** Subset data produk yang dibutuhkan untuk logika form pembelian supplier. */
export interface PurchaseProductRef {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock_on_hand: number;
  base_unit?: BaseUnit | null;
  pack_size?: number | null;
  pack_price?: number | null;
  wholesale_price?: number | null;
  wholesale_min_qty?: number | null;
  last_purchase_cost?: number | null;
}

export interface PurchaseItemComputedTotals {
  /** Jumlah satuan dasar yang akan masuk ke stok & database. */
  quantityBase: number;
  /** Harga beli per satuan dasar (bilangan bulat Rupiah) atau null bila belum diisi. */
  unitCostBase: number | null;
  /**
   * Total baris yang benar-benar tercatat ke database (`quantityBase × unitCostBase`).
   * Selalu identik dengan perhitungan `recordSupplierPurchase`.
   */
  effectiveTotal: number;
  /** Total mentah `packCount × packPrice` pada mode kemasan (null pada mode satuan dasar). */
  rawPackTotal: number | null;
  /** True bila pembagian `packPrice / pcsPerPack` menghasilkan selisih pembulatan Rupiah. */
  hasRoundingDiff: boolean;
}

export interface PurchaseItemPriceWarning {
  kind: 'wholesale_blocked' | 'above_retail_price' | 'above_pack_price';
  message: string;
}

const optionalNumberField = z.union([z.number(), z.literal('')]);

export function createEmptyPurchaseItem(): PurchaseItemFormValues {
  return {
    productId: '',
    quantity: 1,
    unitCost: '',
    mode: 'pcs',
    packCount: 1,
    packPrice: '',
    pcsPerPack: '',
  };
}

export function createEmptyPurchaseForm(purchaseDate: string): PurchaseFormValues {
  return {
    supplierId: '',
    purchaseDate,
    dueDate: '',
    items: [createEmptyPurchaseItem()],
    paidAmount: 0,
    paymentMethod: 'cash',
    note: '',
  };
}

function resolveValidLastPurchaseCost(product: PurchaseProductRef | undefined): number | null {
  if (!product) return null;
  const cost = product.last_purchase_cost;
  if (typeof cost === 'number' && Number.isSafeInteger(cost) && cost >= 0) {
    return cost;
  }
  return null;
}

/**
 * Mengisi otomatis mode kemasan, isi per kemasan, dan harga beli terakhir
 * saat Admin memilih produk pada satu baris item pembelian.
 */
export function applyProductSelectionToPurchaseItem(
  current: PurchaseItemFormValues,
  product: PurchaseProductRef | undefined,
): PurchaseItemFormValues {
  if (!product) {
    return createEmptyPurchaseItem();
  }

  const lastCost = resolveValidLastPurchaseCost(product);
  const safeQuantity =
    current.quantity === '' || toIntegerOrDefault(current.quantity, 0) < 1 ? 1 : current.quantity;
  const safePackCount =
    current.packCount === '' || toIntegerOrDefault(current.packCount, 0) < 1
      ? 1
      : current.packCount;

  if (hasPackUnit(product.pack_size)) {
    return {
      productId: product.id,
      mode: 'pack',
      quantity: safeQuantity,
      unitCost: lastCost !== null ? lastCost : '',
      packCount: safePackCount,
      packPrice: lastCost !== null ? lastCost * product.pack_size : '',
      pcsPerPack: product.pack_size,
    };
  }

  return {
    productId: product.id,
    mode: 'pcs',
    quantity: safeQuantity,
    unitCost: lastCost !== null ? lastCost : '',
    packCount: 1,
    packPrice: '',
    pcsPerPack: '',
  };
}

/**
 * Mengonversi nilai harga dan isi kemasan secara cerdas saat Admin beralih
 * antara mode satuan dasar (`pcs`) dan mode kemasan (`pack`).
 */
export function applyModeChangeToPurchaseItem(
  current: PurchaseItemFormValues,
  nextMode: 'pcs' | 'pack',
  product: PurchaseProductRef | undefined,
): PurchaseItemFormValues {
  if (nextMode === current.mode) return current;

  if (nextMode === 'pack') {
    const currentPcsPerPack =
      typeof current.pcsPerPack === 'number' &&
      Number.isInteger(current.pcsPerPack) &&
      current.pcsPerPack >= 2
        ? current.pcsPerPack
        : null;
    const nextPcsPerPack: NumberFieldValue =
      currentPcsPerPack ?? (hasPackUnit(product?.pack_size) ? product.pack_size : '');
    const nextPackCount: NumberFieldValue =
      current.packCount === '' || toIntegerOrDefault(current.packCount, 0) < 1
        ? 1
        : current.packCount;

    let nextPackPrice: NumberFieldValue = current.packPrice;
    if (typeof nextPcsPerPack === 'number' && nextPcsPerPack >= 2) {
      if (current.unitCost !== '') {
        nextPackPrice = Math.max(0, toIntegerOrDefault(current.unitCost, 0)) * nextPcsPerPack;
      } else {
        const lastCost = resolveValidLastPurchaseCost(product);
        if (lastCost !== null && nextPackPrice === '') {
          nextPackPrice = lastCost * nextPcsPerPack;
        }
      }
    }

    return {
      ...current,
      mode: 'pack',
      packCount: nextPackCount,
      pcsPerPack: nextPcsPerPack,
      packPrice: nextPackPrice,
    };
  }

  // Beralih dari mode kemasan -> satuan dasar
  const nextQuantity: NumberFieldValue =
    current.quantity === '' || toIntegerOrDefault(current.quantity, 0) < 1 ? 1 : current.quantity;
  let nextUnitCost: NumberFieldValue = current.unitCost;
  if (
    current.packPrice !== '' &&
    typeof current.pcsPerPack === 'number' &&
    Number.isInteger(current.pcsPerPack) &&
    current.pcsPerPack >= 2
  ) {
    nextUnitCost = Math.round(
      Math.max(0, toIntegerOrDefault(current.packPrice, 0)) / current.pcsPerPack,
    );
  } else if (nextUnitCost === '') {
    const lastCost = resolveValidLastPurchaseCost(product);
    if (lastCost !== null) {
      nextUnitCost = lastCost;
    }
  }

  return {
    ...current,
    mode: 'pcs',
    quantity: nextQuantity,
    unitCost: nextUnitCost,
  };
}

/**
 * Menghitung jumlah satuan dasar, harga beli per satuan dasar, dan total baris
 * yang 100% konsisten dengan penyimpanan `recordSupplierPurchase`.
 */
export function computePurchaseItemTotals(
  item: PurchaseItemFormValues,
): PurchaseItemComputedTotals {
  if (item.mode === 'pack') {
    const packCount = Math.max(0, toIntegerOrDefault(item.packCount, 0));
    const pcsPerPack = Math.max(0, toIntegerOrDefault(item.pcsPerPack, 0));
    const hasPrice = item.packPrice !== '';
    const packPrice = hasPrice ? Math.max(0, toIntegerOrDefault(item.packPrice, 0)) : 0;

    if (pcsPerPack < 1) {
      return {
        quantityBase: 0,
        unitCostBase: null,
        effectiveTotal: 0,
        rawPackTotal: null,
        hasRoundingDiff: false,
      };
    }

    const converted = convertPackPurchase({
      packCount,
      packPrice,
      pcsPerPack,
    });
    const effectiveTotal = hasPrice ? converted.quantityPcs * converted.unitCostPcs : 0;
    const rawPackTotal = hasPrice ? converted.total : null;
    return {
      quantityBase: converted.quantityPcs,
      unitCostBase: hasPrice ? converted.unitCostPcs : null,
      effectiveTotal,
      rawPackTotal,
      hasRoundingDiff: hasPrice && packCount > 0 && rawPackTotal !== effectiveTotal,
    };
  }

  const quantityBase = Math.max(0, toIntegerOrDefault(item.quantity, 0));
  const unitCostBase =
    item.unitCost === '' ? null : Math.max(0, toIntegerOrDefault(item.unitCost, 0));
  return {
    quantityBase,
    unitCostBase,
    effectiveTotal: quantityBase * (unitCostBase ?? 0),
    rawPackTotal: null,
    hasRoundingDiff: false,
  };
}

export function computePurchaseTotal(items: ReadonlyArray<PurchaseItemFormValues>): number {
  return items.reduce((sum, item) => sum + computePurchaseItemTotals(item).effectiveTotal, 0);
}

/**
 * Mengonversi satu baris form menjadi payload input repository pembelian supplier.
 */
export function toSupplierPurchaseItemInput(
  item: PurchaseItemFormValues,
): SupplierPurchaseItemInput {
  const totals = computePurchaseItemTotals(item);
  return {
    productId: item.productId,
    quantity: totals.quantityBase,
    unitCost: totals.unitCostBase ?? 0,
  };
}

/**
 * Mengevaluasi peringatan harga beli baru terhadap harga grosir dan harga jual produk.
 * Peringatan bersifat informatif (pembelian tetap boleh disimpan).
 */
export function evaluatePurchaseItemPriceWarnings(params: {
  item: PurchaseItemFormValues;
  product: PurchaseProductRef | undefined;
  wholesaleEnabled: boolean;
}): PurchaseItemPriceWarning[] {
  const { item, product, wholesaleEnabled } = params;
  if (!product) return [];

  if (
    item.mode === 'pack' &&
    (item.packPrice === '' ||
      typeof item.pcsPerPack !== 'number' ||
      !Number.isInteger(item.pcsPerPack) ||
      item.pcsPerPack < 2)
  ) {
    return [];
  }
  if (item.mode === 'pcs' && item.unitCost === '') {
    return [];
  }

  const totals = computePurchaseItemTotals(item);
  if (totals.unitCostBase === null) return [];

  const unitCost = totals.unitCostBase;
  const baseUnit = productBaseUnit(product);
  const containerLower = packContainerLabel(baseUnit).toLowerCase();
  const warnings: PurchaseItemPriceWarning[] = [];

  if (wholesaleEnabled) {
    const wholesaleEval = evaluateProductWholesaleConfig({
      pack_size: product.pack_size,
      wholesale_price: product.wholesale_price,
      wholesale_min_qty: product.wholesale_min_qty,
      last_purchase_cost: unitCost,
      base_unit: baseUnit,
    });
    if (
      wholesaleEval.blockedByPurchaseCost &&
      wholesaleEval.wholesalePrice !== null &&
      wholesaleEval.packPurchaseCost !== null
    ) {
      warnings.push({
        kind: 'wholesale_blocked',
        message: `Harga beli baru per ${containerLower} (${formatRupiah(wholesaleEval.packPurchaseCost)}) sama atau melebihi harga grosir produk (${formatRupiah(wholesaleEval.wholesalePrice)}). Pembelian tetap bisa disimpan, tetapi harga grosir akan otomatis dinonaktifkan di kasir sampai harga produk diperbarui.`,
      });
    }
  }

  if (unitCost > 0 && unitCost >= product.price) {
    warnings.push({
      kind: 'above_retail_price',
      message: `Harga beli baru (${formatRupiah(unitCost)}/${baseUnit}) sama atau melebihi harga jual satuan saat ini (${formatRupiah(product.price)}/${baseUnit}).`,
    });
  } else if (unitCost > 0 && hasPackUnit(product.pack_size) && product.pack_price != null) {
    const packSalePrice = resolvePackSalePrice(
      product.price,
      product.pack_size,
      product.pack_price,
    );
    const newPackCost = unitCost * product.pack_size;
    if (newPackCost >= packSalePrice) {
      warnings.push({
        kind: 'above_pack_price',
        message: `Harga beli baru per ${containerLower} (${formatRupiah(newPackCost)}) sama atau melebihi harga jual per ${containerLower} (${formatRupiah(packSalePrice)}).`,
      });
    }
  }

  return warnings;
}

/**
 * Mengembalikan daftar nama produk yang harga grosirnya menjadi nonaktif setelah
 * harga beli terakhir diperbarui oleh pembelian ini (untuk notifikasi setelah simpan).
 */
export function findWholesaleAffectedProductNames(params: {
  items: ReadonlyArray<PurchaseItemFormValues>;
  products: ReadonlyArray<PurchaseProductRef>;
  wholesaleEnabled: boolean;
}): string[] {
  if (!params.wholesaleEnabled) return [];
  const productById = new Map(params.products.map((product) => [product.id, product]));
  // Bila satu produk muncul lebih dari sekali, harga beli terakhir mengikuti baris paling akhir.
  const latestCostByProductId = new Map<string, number>();
  for (const item of params.items) {
    const totals = computePurchaseItemTotals(item);
    if (item.productId && totals.unitCostBase !== null) {
      latestCostByProductId.set(item.productId, totals.unitCostBase);
    }
  }

  const affected: string[] = [];
  for (const [productId, nextUnitCost] of latestCostByProductId.entries()) {
    const product = productById.get(productId);
    if (!product) continue;
    const evalNext = evaluateProductWholesaleConfig({
      pack_size: product.pack_size,
      wholesale_price: product.wholesale_price,
      wholesale_min_qty: product.wholesale_min_qty,
      last_purchase_cost: nextUnitCost,
      base_unit: productBaseUnit(product),
    });
    if (evalNext.blockedByPurchaseCost) {
      affected.push(product.name);
    }
  }
  return affected;
}

export const purchaseItemSchema = z
  .object({
    productId: z.string().min(1, 'Pilih produk.'),
    mode: z.enum(['pcs', 'pack']),
    quantity: optionalNumberField,
    unitCost: optionalNumberField,
    packCount: optionalNumberField,
    packPrice: optionalNumberField,
    pcsPerPack: optionalNumberField,
  })
  .superRefine((item, ctx) => {
    if (item.mode === 'pcs') {
      if (item.quantity === '' || Number.isNaN(item.quantity)) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantity'],
          message: 'Jumlah wajib diisi.',
        });
      } else if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['quantity'],
          message: 'Jumlah harus lebih dari 0 (boleh desimal untuk kg/liter).',
        });
      }

      if (item.unitCost === '' || Number.isNaN(item.unitCost)) {
        ctx.addIssue({
          code: 'custom',
          path: ['unitCost'],
          message: 'Harga beli wajib diisi.',
        });
      } else if (!Number.isInteger(item.unitCost)) {
        ctx.addIssue({
          code: 'custom',
          path: ['unitCost'],
          message: 'Harga beli harus berupa bilangan bulat.',
        });
      } else if (item.unitCost < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['unitCost'],
          message: 'Harga beli tidak boleh negatif.',
        });
      }
      return;
    }

    if (item.packCount === '' || Number.isNaN(item.packCount)) {
      ctx.addIssue({
        code: 'custom',
        path: ['packCount'],
        message: 'Jumlah kemasan wajib diisi.',
      });
    } else if (!Number.isInteger(item.packCount)) {
      ctx.addIssue({
        code: 'custom',
        path: ['packCount'],
        message: 'Jumlah kemasan harus berupa bilangan bulat.',
      });
    } else if (item.packCount < 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['packCount'],
        message: 'Jumlah kemasan minimal 1.',
      });
    }

    if (item.packPrice === '' || Number.isNaN(item.packPrice)) {
      ctx.addIssue({
        code: 'custom',
        path: ['packPrice'],
        message: 'Harga per kemasan wajib diisi.',
      });
    } else if (!Number.isInteger(item.packPrice)) {
      ctx.addIssue({
        code: 'custom',
        path: ['packPrice'],
        message: 'Harga per kemasan harus berupa bilangan bulat.',
      });
    } else if (item.packPrice < 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['packPrice'],
        message: 'Harga per kemasan tidak boleh negatif.',
      });
    }

    if (item.pcsPerPack === '' || Number.isNaN(item.pcsPerPack)) {
      ctx.addIssue({
        code: 'custom',
        path: ['pcsPerPack'],
        message: 'Isi per kemasan wajib diisi.',
      });
    } else if (!Number.isFinite(item.pcsPerPack)) {
      ctx.addIssue({
        code: 'custom',
        path: ['pcsPerPack'],
        message: 'Isi per kemasan harus berupa angka.',
      });
    } else if (item.pcsPerPack <= 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['pcsPerPack'],
        message: 'Isi per kemasan harus lebih dari 1.',
      });
    }
  });

export const purchaseFormSchema = z
  .object({
    supplierId: z.string().min(1, 'Pilih supplier.'),
    purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal pembelian tidak valid.'),
    dueDate: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Jatuh tempo tidak valid.')]),
    items: z.array(purchaseItemSchema).min(1, 'Pembelian wajib memiliki minimal satu item.'),
    paidAmount: integerFieldSchema({
      requiredMessage: 'Nominal dibayar wajib diisi (0 bila utang penuh).',
      min: 0,
      minMessage: 'Nominal dibayar tidak boleh negatif.',
    }),
    paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
    note: z.string().trim().max(400, 'Catatan maksimal 400 karakter.'),
  })
  .superRefine((data, ctx) => {
    if (
      typeof data.paidAmount !== 'number' ||
      !Number.isInteger(data.paidAmount) ||
      data.paidAmount < 0
    ) {
      return;
    }
    const total = computePurchaseTotal(data.items);
    if (data.paidAmount > total) {
      ctx.addIssue({
        code: 'custom',
        path: ['paidAmount'],
        message: `Nominal dibayar tidak boleh melebihi total pembelian (${formatRupiah(total)}).`,
      });
    }
  });
