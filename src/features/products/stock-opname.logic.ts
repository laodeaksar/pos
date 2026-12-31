import type { BaseUnit } from '@/lib/db/schema';
import { isValidQuantity, normalizeQuantity } from '@/lib/quantity';

export interface OpnameDraftEntry {
  productId: string;
  systemStock: number;
  physicalStock: number;
  baseUnit: BaseUnit;
  note?: string | null;
}

export interface OpnameVarianceSummary {
  itemCount: number;
  discrepancyCount: number;
  positiveVarianceCount: number;
  negativeVarianceCount: number;
  totalAddedQty: number;
  totalReducedQty: number;
}

export function computeOpnameVariance(
  systemStock: number,
  physicalStock: number,
  baseUnit: BaseUnit,
): number {
  return normalizeQuantity(physicalStock - systemStock, baseUnit);
}

export function summarizeOpnameEntries(entries: ReadonlyArray<OpnameDraftEntry>): OpnameVarianceSummary {
  let discrepancyCount = 0;
  let positiveVarianceCount = 0;
  let negativeVarianceCount = 0;
  let totalAddedQty = 0;
  let totalReducedQty = 0;

  for (const entry of entries) {
    const variance = computeOpnameVariance(entry.systemStock, entry.physicalStock, entry.baseUnit);
    if (variance === 0) continue;
    discrepancyCount++;
    if (variance > 0) {
      positiveVarianceCount++;
      totalAddedQty = normalizeQuantity(totalAddedQty + variance, entry.baseUnit);
    } else {
      negativeVarianceCount++;
      totalReducedQty = normalizeQuantity(totalReducedQty + Math.abs(variance), entry.baseUnit);
    }
  }

  return {
    itemCount: entries.length,
    discrepancyCount,
    positiveVarianceCount,
    negativeVarianceCount,
    totalAddedQty,
    totalReducedQty,
  };
}

export function validateOpnamePhysicalStock(
  value: number,
  baseUnit: BaseUnit,
): { ok: true; value: number } | { ok: false; message: string } {
  if (!Number.isFinite(value) || value < 0) {
    return { ok: false, message: 'Stok fisik harus berupa angka 0 atau lebih.' };
  }
  if (value !== 0 && !isValidQuantity(value, baseUnit)) {
    return {
      ok: false,
      message:
        baseUnit === 'kg' || baseUnit === 'liter'
          ? `Stok fisik (${baseUnit}) maksimal 3 angka di belakang koma.`
          : `Stok fisik (${baseUnit}) harus bilangan bulat.`,
    };
  }
  return { ok: true, value: normalizeQuantity(value, baseUnit) };
}
