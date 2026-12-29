import type { BaseUnit } from './db/schema';

/**
 * Jumlah desimal untuk satuan timbang/takar (kg, liter): ketelitian
 * 3 angka di belakang koma (gram/mililiter). pcs dan butir tetap
 * bilangan bulat. Uang tetap bilangan bulat Rupiah; total baris
 * dibulatkan ke Rupiah terdekat di perhitungan uang.
 */
export function isDecimalUnit(unit: BaseUnit): boolean {
  return unit === 'kg' || unit === 'liter';
}

export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Normalisasi jumlah sesuai satuan: desimal dibulatkan 3 angka, bulat dibulatkan penuh. */
export function normalizeQuantity(value: number, unit: BaseUnit): number {
  if (!Number.isFinite(value)) return 0;
  return isDecimalUnit(unit) ? roundQuantity(value) : Math.round(value);
}

export function isValidQuantity(value: number, unit: BaseUnit): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  return isDecimalUnit(unit)
    ? Math.abs(value - roundQuantity(value)) < 1e-9
    : Number.isInteger(value);
}

/** Tampilan jumlah ala Indonesia: 0,5 / 1,25 / 25 (tanpa nol ekor). */
export function formatQuantity(value: number): string {
  const rounded = roundQuantity(value);
  return rounded.toLocaleString('id-ID', { maximumFractionDigits: 3 });
}

/** Langkah tombol +/- di kasir: seperempat satuan untuk kg/liter, 1 untuk lainnya. */
export function quantityStep(unit: BaseUnit): number {
  return isDecimalUnit(unit) ? 0.25 : 1;
}
