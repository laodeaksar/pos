export type DiscountType = 'none' | 'percent' | 'nominal';

export interface LineItemCalcInput {
  unitPrice: number;
  quantity: number;
  /** Jika dijual per pack, subtotal dihitung tepat dari packPrice × (quantity / packSize). */
  packSize?: number | null;
  packPrice?: number | null;
  discountType?: DiscountType;
  discountValue?: number;
}

export interface LineItemCalcResult {
  grossTotal: number;
  discountAmount: number;
  lineTotal: number;
}

export interface CartTotalsInput {
  items: LineItemCalcInput[];
  transactionDiscountType?: DiscountType;
  transactionDiscountValue?: number;
  taxEnabled?: boolean;
  taxRatePercent?: number;
}

export interface CartTotalsResult {
  grossSubtotal: number;
  itemDiscountTotal: number;
  subtotalAfterItemDiscount: number;
  transactionDiscountAmount: number;
  discountTotal: number;
  taxableBase: number;
  taxTotal: number;
  grandTotal: number;
  lineResults: LineItemCalcResult[];
}

export function assertIntegerRupiah(value: number, fieldName: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${fieldName} harus berupa bilangan bulat Rupiah.`);
  }
  return value;
}

export function assertNonNegativeRupiah(value: number, fieldName: string): number {
  assertIntegerRupiah(value, fieldName);
  if (value < 0) {
    throw new Error(`${fieldName} tidak boleh kurang dari 0.`);
  }
  return value;
}

export function calculateDiscountAmount(
  baseAmount: number,
  discountType: DiscountType = 'none',
  discountValue = 0,
): number {
  assertNonNegativeRupiah(baseAmount, 'Nominal dasar');
  if (discountType === 'none' || discountValue <= 0) {
    return 0;
  }
  if (discountType === 'percent') {
    if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > 100) {
      throw new Error('Persentase diskon harus antara 0 sampai 100.');
    }
    const raw = Math.round((baseAmount * discountValue) / 100);
    return Math.min(baseAmount, Math.max(0, raw));
  }
  assertNonNegativeRupiah(discountValue, 'Nominal diskon');
  return Math.min(baseAmount, discountValue);
}

export interface ProductDiscountPriceResult {
  originalPrice: number;
  discountPercent: number;
  discountAmount: number;
  finalPrice: number;
}

export function calculateProductDiscountedPrice(
  price: number,
  discountPercent: number | null | undefined,
): ProductDiscountPriceResult {
  const originalPrice = assertNonNegativeRupiah(price, 'Harga jual');
  const percent =
    typeof discountPercent === 'number' && Number.isFinite(discountPercent) && discountPercent > 0
      ? Math.min(100, Math.max(0, Math.trunc(discountPercent)))
      : 0;
  const discountAmount =
    percent > 0 ? calculateDiscountAmount(originalPrice, 'percent', percent) : 0;
  return {
    originalPrice,
    discountPercent: percent,
    discountAmount,
    finalPrice: originalPrice - discountAmount,
  };
}

export function calculateLineTotal(input: LineItemCalcInput): LineItemCalcResult {
  const unitPrice = assertNonNegativeRupiah(input.unitPrice, 'Harga satuan');
  // Jumlah boleh desimal (0,5 kg) dengan ketelitian 3 angka di belakang koma.
  if (
    !Number.isFinite(input.quantity) ||
    input.quantity <= 0 ||
    Math.abs(input.quantity - Math.round(input.quantity * 1000) / 1000) > 1e-9
  ) {
    throw new Error('Jumlah barang harus lebih dari 0 (maksimal 3 angka di belakang koma).');
  }
  let grossTotal: number;
  if (input.packSize != null && input.packSize > 1 && input.packPrice != null) {
    const packPrice = assertNonNegativeRupiah(input.packPrice, 'Harga per pack');
    const packCount = input.quantity / input.packSize;
    if (!Number.isFinite(input.packSize) || Math.abs(packCount - Math.round(packCount)) > 1e-9) {
      throw new Error('Jumlah penjualan pack harus kelipatan isi per pack.');
    }
    grossTotal = packPrice * Math.round(packCount);
  } else {
    // Uang tetap bilangan bulat Rupiah: hasil kali dibulatkan terdekat.
    grossTotal = Math.round(unitPrice * input.quantity);
  }
  const discountAmount = calculateDiscountAmount(
    grossTotal,
    input.discountType ?? 'none',
    input.discountValue ?? 0,
  );
  const lineTotal = grossTotal - discountAmount;
  return { grossTotal, discountAmount, lineTotal };
}

export function calculateCartTotals(input: CartTotalsInput): CartTotalsResult {
  const lineResults = input.items.map(calculateLineTotal);
  const grossSubtotal = lineResults.reduce((acc, item) => acc + item.grossTotal, 0);
  const itemDiscountTotal = lineResults.reduce((acc, item) => acc + item.discountAmount, 0);
  const subtotalAfterItemDiscount = grossSubtotal - itemDiscountTotal;

  const transactionDiscountAmount = calculateDiscountAmount(
    subtotalAfterItemDiscount,
    input.transactionDiscountType ?? 'none',
    input.transactionDiscountValue ?? 0,
  );

  const discountTotal = itemDiscountTotal + transactionDiscountAmount;
  const taxableBase = Math.max(0, subtotalAfterItemDiscount - transactionDiscountAmount);

  const taxRate = input.taxEnabled ? (input.taxRatePercent ?? 0) : 0;
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new Error('Persentase pajak harus antara 0 sampai 100.');
  }
  const taxTotal = taxRate > 0 ? Math.round((taxableBase * taxRate) / 100) : 0;
  const grandTotal = taxableBase + taxTotal;

  return {
    grossSubtotal,
    itemDiscountTotal,
    subtotalAfterItemDiscount,
    transactionDiscountAmount,
    discountTotal,
    taxableBase,
    taxTotal,
    grandTotal,
    lineResults,
  };
}

export function calculateCashChange(grandTotal: number, amountReceived: number): number {
  assertNonNegativeRupiah(grandTotal, 'Total belanja');
  assertNonNegativeRupiah(amountReceived, 'Uang diterima');
  if (amountReceived < grandTotal) {
    throw new Error('Uang diterima kurang dari total belanja.');
  }
  return amountReceived - grandTotal;
}

export function buildQuickCashSuggestions(grandTotal: number): number[] {
  if (grandTotal <= 0) return [0];
  const candidates = new Set<number>([grandTotal]);
  const bills = [5000, 10000, 20000, 50000, 100000];
  for (const step of [5000, 10000, 20000, 50000, 100000]) {
    const rounded = Math.ceil(grandTotal / step) * step;
    if (rounded >= grandTotal) candidates.add(rounded);
  }
  for (const bill of bills) {
    if (bill > grandTotal) candidates.add(bill);
  }
  return Array.from(candidates)
    .sort((a, b) => a - b)
    .slice(0, 5);
}
