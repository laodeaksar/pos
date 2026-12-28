import type { BaseUnit } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';

/** Satuan dasar produk: stok dan transaksi selalu tercatat dalam satuan ini. */
export const BASE_UNITS: readonly BaseUnit[] = ['pcs', 'kg', 'butir', 'liter'];

export const BASE_UNIT_OPTIONS: ReadonlyArray<{ value: BaseUnit; label: string }> = [
  { value: 'pcs', label: 'pcs' },
  { value: 'kg', label: 'kg' },
  { value: 'butir', label: 'butir' },
  { value: 'liter', label: 'liter' },
];

export function isBaseUnit(value: unknown): value is BaseUnit {
  return value === 'pcs' || value === 'kg' || value === 'butir' || value === 'liter';
}

/** Produk lama / data dari perangkat lama tanpa satuan dasar dianggap pcs. */
export function normalizeBaseUnit(value: unknown): BaseUnit {
  return isBaseUnit(value) ? value : 'pcs';
}

export function productBaseUnit(product: { base_unit?: BaseUnit | null }): BaseUnit {
  return normalizeBaseUnit(product.base_unit);
}

/** Contoh: formatQuantityWithUnit(25, 'kg') -> "25 kg". */
export function formatQuantityWithUnit(quantity: number, unit: BaseUnit | null | undefined): string {
  return `${formatNumberId(quantity)} ${normalizeBaseUnit(unit)}`;
}

const PACK_CONTAINER_LABELS: Record<BaseUnit, string> = {
  pcs: 'Pack',
  kg: 'Karung',
  butir: 'Rak',
  liter: 'Jerigen',
};

const PACK_SIZE_EXAMPLE_COUNTS: Record<BaseUnit, number> = {
  pcs: 12,
  kg: 25,
  butir: 30,
  liter: 5,
};

const BASE_UNIT_BUTTON_LABELS: Record<BaseUnit, string> = {
  pcs: 'Pcs',
  kg: 'Kg',
  butir: 'Butir',
  liter: 'Liter',
};

/** Label tombol satuan dasar berformat huruf kapital awal (Pcs, Kg, Butir, Liter). */
export function baseUnitButtonLabel(unit: BaseUnit | null | undefined): string {
  return BASE_UNIT_BUTTON_LABELS[normalizeBaseUnit(unit)];
}

/** Nama kemasan besar yang selaras dengan satuan dasar (pcs->Pack, kg->Karung, butir->Rak, liter->Jerigen). */
export function packContainerLabel(unit: BaseUnit | null | undefined): string {
  return PACK_CONTAINER_LABELS[normalizeBaseUnit(unit)];
}

/** Contoh placeholder jumlah isi kemasan sesuai satuan dasar. */
export function packSizeExamplePlaceholder(unit: BaseUnit | null | undefined): string {
  return `Contoh: ${PACK_SIZE_EXAMPLE_COUNTS[normalizeBaseUnit(unit)]}`;
}

