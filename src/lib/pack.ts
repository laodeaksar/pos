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
