import type { BaseUnit, ProductSaleMode, SaleUnit } from '@/lib/db/schema';
import { normalizeBaseUnit, packContainerLabel } from '@/lib/unit';
import { calculateProductDiscountedPrice } from '@/lib/money';

/** Konversi pack <-> satuan dasar. Stok dan transaksi selalu dalam satuan dasar. */
export interface PackPurchaseInput {
  packCount: number;
  packPrice: number;
  pcsPerPack: number;
}

export interface PackPurchaseResult {
  quantityPcs: number;
  unitCostPcs: number;
  total: number;
}

export function convertPackPurchase(input: PackPurchaseInput): PackPurchaseResult {
  const packCount = Math.max(0, Math.floor(input.packCount));
  const pcsPerPack = Math.max(1, Math.floor(input.pcsPerPack));
  const packPrice = Math.max(0, Math.round(input.packPrice));
  return {
    quantityPcs: packCount * pcsPerPack,
    unitCostPcs: Math.round(packPrice / pcsPerPack),
    total: packCount * packPrice,
  };
}

/** Jumlah merupakan kelipatan penuh isi kemasan (toleran desimal, mis. 37,5 = 1,5 × 25). */
export function isPackMultiple(quantity: number, packSize: number): boolean {
  if (!Number.isFinite(quantity) || !Number.isFinite(packSize) || packSize <= 0) return false;
  const count = quantity / packSize;
  return Math.abs(count - Math.round(count)) < 1e-9;
}

export function pcsToPack(quantityPcs: number, pcsPerPack: number): { packs: number; remainderPcs: number } {
  const size = Math.max(0.001, pcsPerPack);
  const qty = Math.max(0, quantityPcs);
  const packs = Math.floor(qty / size + 1e-9);
  const remainderPcs = Math.round((qty - packs * size) * 1000) / 1000;
  return { packs, remainderPcs };
}

export function formatPcsAsPack(
  quantityPcs: number,
  pcsPerPack: number | null | undefined,
  baseUnit?: BaseUnit | null,
): string {
  return formatQuantityAsContainer(quantityPcs, pcsPerPack, baseUnit);
}

/**
 * Format jumlah satuan dasar ke nama kemasan dinamis (pack/karung/rak/jerigen).
 * Contoh: (30, 25, 'kg') -> "1 karung + 5 kg", (30, 30, 'butir') -> "1 rak".
 */
export function formatQuantityAsContainer(
  quantity: number,
  packSize: number | null | undefined,
  baseUnit?: BaseUnit | null,
): string {
  const unit = normalizeBaseUnit(baseUnit);
  if (!packSize || packSize <= 1) return `${quantity} ${unit}`;
  const { packs, remainderPcs } = pcsToPack(quantity, packSize);
  if (packs === 0) return `${remainderPcs} ${unit}`;
  const container = packContainerLabel(unit).toLowerCase();
  return remainderPcs > 0 ? `${packs} ${container} + ${remainderPcs} ${unit}` : `${packs} ${container}`;
}

export function hasPackUnit(packSize: number | null | undefined): packSize is number {
  return typeof packSize === 'number' && Number.isSafeInteger(packSize) && packSize > 1;
}

export function normalizeProductSaleMode(value: unknown): ProductSaleMode {
  if (value === 'unit_only' || value === 'pack_only' || value === 'both') {
    return value;
  }
  return 'both';
}

/**
 * Mode penjualan efektif di kasir. Bila produk belum memiliki isi per kemasan > 1,
 * mode efektif selalu `'unit_only'` agar kasir tidak pernah menjual kemasan kosong.
 */
export function resolveProductSaleMode(product: {
  pack_size?: number | null;
  sale_mode?: ProductSaleMode | null;
}): ProductSaleMode {
  if (!hasPackUnit(product.pack_size)) {
    return 'unit_only';
  }
  return normalizeProductSaleMode(product.sale_mode);
}

/** Satuan awal saat produk ditambahkan ke keranjang Kasir. */
export function defaultCartSaleUnit(product: {
  pack_size?: number | null;
  sale_mode?: ProductSaleMode | null;
}): SaleUnit {
  return resolveProductSaleMode(product) === 'pack_only' ? 'pack' : 'pcs';
}

/** Apakah kasir boleh mengganti mode satuan <-> kemasan pada baris keranjang. */
export function canToggleCartSaleUnit(product: {
  pack_size?: number | null;
  sale_mode?: ProductSaleMode | null;
}): boolean {
  return resolveProductSaleMode(product) === 'both';
}

/** Label ringkas mode penjualan untuk menu popover, badge, dan audit. */
export function formatProductSaleModeLabel(
  mode: ProductSaleMode,
  baseUnit?: BaseUnit | null,
): string {
  const container = packContainerLabel(normalizeBaseUnit(baseUnit));
  if (mode === 'unit_only') return 'Satuan saja';
  if (mode === 'pack_only') return `${container} saja`;
  return 'Unit & Satuan';
}

/**
 * Format badge jumlah di keranjang pada kartu produk mode kemasan saja.
 * Contoh: (25, 25, 'kg') -> "1 karung", (30, 25, 'kg') -> "1 karung + 5 kg".
 */
export function formatPackOnlyCartBadge(
  quantity: number,
  packSize: number,
  baseUnit?: BaseUnit | null,
): string {
  return formatQuantityAsContainer(quantity, packSize, baseUnit);
}

/**
 * Harga jual 1 kemasan (bilangan bulat Rupiah).
 * Jika Admin mengisi harga khusus per kemasan, pakai nilai tersebut;
 * selain itu otomatis memakai harga satuan × isi per kemasan.
 */
export function resolvePackSalePrice(
  unitPrice: number,
  packSize: number,
  customPackPrice?: number | null,
): number {
  if (
    typeof customPackPrice === 'number' &&
    Number.isSafeInteger(customPackPrice) &&
    customPackPrice >= 0
  ) {
    return customPackPrice;
  }
  return unitPrice * packSize;
}

export interface PackDiscountedPricing {
  hasPack: boolean;
  packSize: number | null;
  originalPackPrice: number | null;
  discountPercent: number;
  discountAmount: number;
  finalPackPrice: number | null;
}

/**
 * Menghitung harga jual kemasan beserta diskon persen produk.
 * Diskon produk hanya berlaku saat dijual per kemasan (tidak berlaku untuk satuan eceran).
 */
export function resolvePackDiscountedPricing(product: {
  price: number;
  pack_size?: number | null;
  pack_price?: number | null;
  discount_percent?: number | null;
}): PackDiscountedPricing {
  if (!hasPackUnit(product.pack_size)) {
    return {
      hasPack: false,
      packSize: null,
      originalPackPrice: null,
      discountPercent: 0,
      discountAmount: 0,
      finalPackPrice: null,
    };
  }
  const originalPackPrice = resolvePackSalePrice(
    product.price,
    product.pack_size,
    product.pack_price,
  );
  const pricing = calculateProductDiscountedPrice(originalPackPrice, product.discount_percent);
  return {
    hasPack: true,
    packSize: product.pack_size,
    originalPackPrice,
    discountPercent: pricing.discountPercent,
    discountAmount: pricing.discountAmount,
    finalPackPrice: pricing.finalPrice,
  };
}

export interface PackItemDisplayInfo {
  isPackSale: boolean;
  packCount: number;
  packSize: number | null;
  displayPrice: number;
  qtySummary: string;
}

/**
 * Format tampilan baris item transaksi untuk struk 58 mm, teks bagikan struk, dan detail transaksi.
 * Item mode kemasan tampil sebagai `2 pack (24 pcs)` / `1 karung (25 kg)` / `1 rak (30 butir)` /
 * `1 jerigen (5 liter)` dengan harga per kemasan.
 * Item satuan tampil dengan label satuan dasarnya, mis. `3 kg`.
 */
export function resolveTransactionItemPackDisplay(item: {
  quantity: number;
  unit_price_snapshot: number;
  sale_unit?: SaleUnit;
  base_unit_snapshot?: BaseUnit;
  pack_size_snapshot?: number | null;
  pack_price_snapshot?: number | null;
}): PackItemDisplayInfo {
  const baseUnit = normalizeBaseUnit(item.base_unit_snapshot);
  if (
    item.sale_unit === 'pack' &&
    hasPackUnit(item.pack_size_snapshot) &&
    item.quantity > 0 &&
    isPackMultiple(item.quantity, item.pack_size_snapshot)
  ) {
    const packCount = item.quantity / item.pack_size_snapshot;
    const displayPrice = resolvePackSalePrice(
      item.unit_price_snapshot,
      item.pack_size_snapshot,
      item.pack_price_snapshot,
    );
    const container = packContainerLabel(baseUnit).toLowerCase();
    return {
      isPackSale: true,
      packCount,
      packSize: item.pack_size_snapshot,
      displayPrice,
      qtySummary: `${packCount} ${container} (${item.quantity} ${baseUnit})`,
    };
  }

  return {
    isPackSale: false,
    packCount: 0,
    packSize: null,
    displayPrice: item.unit_price_snapshot,
    qtySummary: `${item.quantity} ${baseUnit}`,
  };
}
