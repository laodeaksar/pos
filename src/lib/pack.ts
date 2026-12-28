import type { BaseUnit, SaleUnit } from '@/lib/db/schema';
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

export function pcsToPack(quantityPcs: number, pcsPerPack: number): { packs: number; remainderPcs: number } {
  const size = Math.max(1, Math.floor(pcsPerPack));
  const qty = Math.max(0, Math.floor(quantityPcs));
  return { packs: Math.floor(qty / size), remainderPcs: qty % size };
}

export function formatPcsAsPack(
  quantityPcs: number,
  pcsPerPack: number | null | undefined,
  baseUnit?: BaseUnit | null,
): string {
  const unit = normalizeBaseUnit(baseUnit);
  if (!pcsPerPack || pcsPerPack <= 1) return `${quantityPcs} ${unit}`;
  const { packs, remainderPcs } = pcsToPack(quantityPcs, pcsPerPack);
  if (packs === 0) return `${remainderPcs} ${unit}`;
  return remainderPcs > 0 ? `${packs} pack + ${remainderPcs} ${unit}` : `${packs} pack`;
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

/**
 * Harga jual 1 pack (bilangan bulat Rupiah).
 * Jika Admin mengisi harga khusus per pack, pakai nilai tersebut;
 * selain itu otomatis memakai harga satuan × isi per pack.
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
 * Menghitung harga jual pack beserta diskon persen produk.
 * Diskon produk hanya berlaku saat dijual per pack (tidak berlaku untuk satuan pcs).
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
 * Format tampilan baris item transaksi untuk struk 58 mm dan teks bagikan struk.
 * Item mode pack tampil sebagai `2 pack (24 pcs)` / `1 pack (25 kg)` dengan harga per pack.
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
  if (
    item.sale_unit === 'pack' &&
    hasPackUnit(item.pack_size_snapshot) &&
    item.quantity > 0 &&
    item.quantity % item.pack_size_snapshot === 0
  ) {
    const packCount = item.quantity / item.pack_size_snapshot;
    const displayPrice = resolvePackSalePrice(
      item.unit_price_snapshot,
      item.pack_size_snapshot,
      item.pack_price_snapshot,
    );
    return {
      isPackSale: true,
      packCount,
      packSize: item.pack_size_snapshot,
      displayPrice,
      qtySummary: `${packCount} pack (${item.quantity} ${normalizeBaseUnit(item.base_unit_snapshot)})`,
    };
  }

  return {
    isPackSale: false,
    packCount: 0,
    packSize: null,
    displayPrice: item.unit_price_snapshot,
    qtySummary: `${item.quantity} ${normalizeBaseUnit(item.base_unit_snapshot)}`,
  };
}
