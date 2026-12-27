import type { SaleUnit } from '@/lib/db/schema';

/** Konversi pack <-> pcs. Stok dan transaksi selalu dalam pcs. */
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

export function formatPcsAsPack(quantityPcs: number, pcsPerPack: number | null | undefined): string {
  if (!pcsPerPack || pcsPerPack <= 1) return `${quantityPcs} pcs`;
  const { packs, remainderPcs } = pcsToPack(quantityPcs, pcsPerPack);
  if (packs === 0) return `${remainderPcs} pcs`;
  return remainderPcs > 0 ? `${packs} pack + ${remainderPcs} pcs` : `${packs} pack`;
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

export interface PackItemDisplayInfo {
  isPackSale: boolean;
  packCount: number;
  packSize: number | null;
  displayPrice: number;
  qtySummary: string;
}

/**
 * Format tampilan baris item transaksi untuk struk 58 mm dan teks bagikan struk.
 * Item mode pack tampil sebagai `2 pack (24 pcs)` dengan harga per pack.
 */
export function resolveTransactionItemPackDisplay(item: {
  quantity: number;
  unit_price_snapshot: number;
  sale_unit?: SaleUnit;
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
      qtySummary: `${packCount} pack (${item.quantity} pcs)`,
    };
  }

  return {
    isPackSale: false,
    packCount: 0,
    packSize: null,
    displayPrice: item.unit_price_snapshot,
    qtySummary: String(item.quantity),
  };
}
