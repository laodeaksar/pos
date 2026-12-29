import { formatRupiah } from '@/lib/format';
import { hasPackUnit } from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import type { BaseUnit, SaleUnit } from '@/lib/db/schema';

export interface ProductWholesaleFields {
  pack_size?: number | null;
  wholesale_price?: number | null;
  wholesale_min_qty?: number | null;
  last_purchase_cost?: number | null;
  base_unit?: BaseUnit;
}

export interface ProductWholesaleEvaluation {
  /** Produk punya isi kemasan (> 1), harga grosir per kemasan, dan batas minimum (>= 1). */
  configured: boolean;
  packSize: number | null;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  /** Modal 1 kemasan = last_purchase_cost * pack_size; null bila harga beli belum tersedia. */
  packPurchaseCost: number | null;
  /** True bila harga beli terakhir tersedia dan harga grosir <= modal kemasan. */
  blockedByPurchaseCost: boolean;
  /** True bila siap berlaku otomatis di kasir (terkonfigurasi & di atas modal kemasan). */
  isActive: boolean;
}

export interface CartItemWholesaleEvaluation {
  config: ProductWholesaleEvaluation;
  isPackMode: boolean;
  packCount: number;
  meetsMinQty: boolean;
  /** True bila fitur aktif, mode kemasan, qty >= minimum, dan harga grosir > modal kemasan. */
  qualifies: boolean;
  /** True bila fitur aktif, mode kemasan, qty >= minimum, tetapi ditahan karena <= harga beli kemasan. */
  blockedByCostWarning: boolean;
  /** Sisa jumlah kemasan yang perlu ditambah untuk mencapai batas minimum grosir (0 jika tidak relevan). */
  remainingPacksForWholesale: number;
}

/**
 * Menghitung harga beli per kemasan dalam bilangan bulat Rupiah:
 * `last_purchase_cost (per satuan dasar) × pack_size`.
 * Mengembalikan null bila produk belum punya harga beli terakhir atau belum punya isi kemasan > 1.
 */
export function resolvePackPurchaseCost(
  lastPurchaseCost: number | null | undefined,
  packSize: number | null | undefined,
): number | null {
  if (
    !hasPackUnit(packSize) ||
    typeof lastPurchaseCost !== 'number' ||
    !Number.isSafeInteger(lastPurchaseCost) ||
    lastPurchaseCost < 0
  ) {
    return null;
  }
  return lastPurchaseCost * packSize;
}

/**
 * Harga grosir per kemasan wajib lebih besar dari (`>`) harga beli per kemasan
 * bila catatan harga beli tersedia. Jika harga beli belum ada, dianggap valid.
 */
export function isWholesalePriceAbovePurchaseCost(
  wholesalePrice: number,
  lastPurchaseCost: number | null | undefined,
  packSize: number | null | undefined,
): boolean {
  const packPurchaseCost = resolvePackPurchaseCost(lastPurchaseCost, packSize);
  if (packPurchaseCost === null) return true;
  return wholesalePrice > packPurchaseCost;
}

/**
 * Mengevaluasi konfigurasi harga grosir produk (per kemasan + batas minimum + validasi modal).
 */
export function evaluateProductWholesaleConfig(
  product: ProductWholesaleFields,
): ProductWholesaleEvaluation {
  const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
  const wholesalePrice =
    typeof product.wholesale_price === 'number' &&
    Number.isSafeInteger(product.wholesale_price) &&
    product.wholesale_price >= 0
      ? product.wholesale_price
      : null;
  const wholesaleMinQty =
    typeof product.wholesale_min_qty === 'number' &&
    Number.isSafeInteger(product.wholesale_min_qty) &&
    product.wholesale_min_qty >= 1
      ? product.wholesale_min_qty
      : null;

  const packPurchaseCost = resolvePackPurchaseCost(product.last_purchase_cost, packSize);
  const configured = packSize !== null && wholesalePrice !== null && wholesaleMinQty !== null;
  const blockedByPurchaseCost =
    configured && packPurchaseCost !== null && wholesalePrice <= packPurchaseCost;

  return {
    configured,
    packSize,
    wholesalePrice: configured ? wholesalePrice : null,
    wholesaleMinQty: configured ? wholesaleMinQty : null,
    packPurchaseCost,
    blockedByPurchaseCost,
    isActive: configured && !blockedByPurchaseCost,
  };
}

/**
 * Mengevaluasi apakah satu baris keranjang/item transaksi memenuhi syarat harga grosir otomatis.
 * Grosir HANYA berlaku saat:
 * 1. Fitur `wholesale_price` aktif,
 * 2. Mode jual kemasan (`sale_unit === 'pack'`) dengan `pack_size > 1` & kelipatan penuh,
 * 3. Jumlah kemasan >= `wholesale_min_qty`,
 * 4. Harga grosir per kemasan tersedia dan (bila harga beli ada) lebih besar dari harga beli kemasan.
 */
export function evaluateCartItemWholesale(params: {
  wholesaleEnabled: boolean;
  saleUnit?: SaleUnit;
  quantity: number;
  product: ProductWholesaleFields;
}): CartItemWholesaleEvaluation {
  const config = evaluateProductWholesaleConfig(params.product);
  const isPackMode =
    params.saleUnit === 'pack' &&
    config.packSize !== null &&
    params.quantity > 0 &&
    Math.abs(params.quantity / config.packSize - Math.round(params.quantity / config.packSize)) < 1e-9;
  const packCount = isPackMode && config.packSize !== null ? params.quantity / config.packSize : 0;
  const meetsMinQty =
    isPackMode && config.configured && config.wholesaleMinQty !== null && packCount >= config.wholesaleMinQty;

  const qualifies = params.wholesaleEnabled && meetsMinQty && !config.blockedByPurchaseCost;
  const blockedByCostWarning = params.wholesaleEnabled && meetsMinQty && config.blockedByPurchaseCost;
  const remainingPacksForWholesale =
    params.wholesaleEnabled &&
    isPackMode &&
    config.isActive &&
    config.wholesaleMinQty !== null &&
    packCount < config.wholesaleMinQty
      ? config.wholesaleMinQty - packCount
      : 0;

  return {
    config,
    isPackMode,
    packCount,
    meetsMinQty,
    qualifies,
    blockedByCostWarning,
    remainingPacksForWholesale,
  };
}

/**
 * Menormalisasi sekaligus memvalidasi pengaturan grosir saat menyimpan/sinkronisasi produk.
 * - Jika `pack_size <= 1` / kosong: `wholesale_price` dan `wholesale_min_qty` dibersihkan ke `null`.
 * - Jika `wholesale_price` diisi: `wholesale_min_qty` wajib bilangan bulat >= 1.
 * - Jika `last_purchase_cost` tersedia: `wholesale_price` wajib > `last_purchase_cost * pack_size`.
 */
export function normalizeAndValidateProductWholesale(params: {
  packSize: number | null | undefined;
  wholesalePrice: number | null | undefined;
  wholesaleMinQty: number | null | undefined;
  lastPurchaseCost: number | null | undefined;
  baseUnit?: BaseUnit;
}): { wholesale_price: number | null; wholesale_min_qty: number | null } {
  const containerLabel = packContainerLabel(productBaseUnit({ base_unit: params.baseUnit }));
  const containerLower = containerLabel.toLowerCase();

  if (!hasPackUnit(params.packSize)) {
    return { wholesale_price: null, wholesale_min_qty: null };
  }

  const price = params.wholesalePrice ?? null;
  if (price === null) {
    return { wholesale_price: null, wholesale_min_qty: null };
  }

  if (!Number.isSafeInteger(price) || price < 0) {
    throw new Error(`Harga grosir per ${containerLower} harus bilangan bulat Rupiah 0 atau lebih.`);
  }

  const minQty = params.wholesaleMinQty ?? null;
  if (minQty === null || !Number.isSafeInteger(minQty) || minQty < 1 || minQty > 10000) {
    throw new Error(
      `Batas minimum grosir wajib diisi (minimal 1 ${containerLower}) saat harga grosir diatur.`,
    );
  }

  const packPurchaseCost = resolvePackPurchaseCost(params.lastPurchaseCost, params.packSize);
  if (packPurchaseCost !== null && price <= packPurchaseCost) {
    throw new Error(
      `Harga grosir per ${containerLower} (${formatRupiah(price)}) harus lebih besar dari harga beli per ${containerLower} (${formatRupiah(packPurchaseCost)}).`,
    );
  }

  return {
    wholesale_price: price,
    wholesale_min_qty: minQty,
  };
}
