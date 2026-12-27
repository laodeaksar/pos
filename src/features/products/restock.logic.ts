import type { ProductRecord } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import { productBaseUnit } from '@/lib/unit';
import { escapeCsvCell } from '@/features/reports/reports.logic';

export type RestockStatus = 'out' | 'low';

export interface RestockItem {
  product: ProductRecord;
  categoryName: string;
  status: RestockStatus;
  suggestedQty: number;
}

export interface RestockSummary {
  totalItems: number;
  outCount: number;
  lowCount: number;
  totalSuggestedUnits: number;
}

export interface RestockShareOptions {
  storeName?: string;
  filterSummary?: string;
  dateLabel?: string;
}

/**
 * Saran jumlah restok sederhana berbasis batas stok menipis:
 * target aman = 2x batas menipis (minimal 2 satuan), dikurangi stok aktif (>= 0).
 */
export function computeSuggestedRestockQty(
  product: Pick<ProductRecord, 'stock_on_hand' | 'low_stock_threshold'>,
): number {
  const targetStock = Math.max(1, product.low_stock_threshold) * 2;
  return Math.max(1, targetStock - Math.max(0, product.stock_on_hand));
}

/**
 * Menyusun daftar restok dari kumpulan produk (mis. hasil filter aktif).
 * Hanya produk aktif yang stoknya <= batas menipis; stok habis selalu diurutkan paling atas.
 */
export function buildRestockList(
  products: readonly ProductRecord[],
  categoryNameById: ReadonlyMap<string, string>,
): RestockItem[] {
  const items: RestockItem[] = [];

  for (const product of products) {
    if (!product.is_active || product.deleted_at !== null) continue;
    if (product.stock_on_hand > product.low_stock_threshold) continue;

    const categoryName = product.category_id
      ? (categoryNameById.get(product.category_id) ?? 'Umum')
      : 'Umum';
    const status: RestockStatus = product.stock_on_hand <= 0 ? 'out' : 'low';

    items.push({
      product,
      categoryName,
      status,
      suggestedQty: computeSuggestedRestockQty(product),
    });
  }

  items.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'out' ? -1 : 1;
    if (a.product.stock_on_hand !== b.product.stock_on_hand) {
      return a.product.stock_on_hand - b.product.stock_on_hand;
    }
    return a.product.name.localeCompare(b.product.name, 'id');
  });

  return items;
}

export function summarizeRestockList(items: readonly RestockItem[]): RestockSummary {
  let outCount = 0;
  let lowCount = 0;
  let totalSuggestedUnits = 0;

  for (const item of items) {
    if (item.status === 'out') outCount += 1;
    else lowCount += 1;
    totalSuggestedUnits += item.suggestedQty;
  }

  return {
    totalItems: items.length,
    outCount,
    lowCount,
    totalSuggestedUnits,
  };
}

function neutralizeCsvValue(
  value: string | number | null | undefined,
): string | number | null | undefined {
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Menghasilkan teks daftar restok siap salin (mis. ke WhatsApp / catatan belanja) secara offline.
 */
export function formatRestockShareText(
  items: readonly RestockItem[],
  options: RestockShareOptions = {},
): string {
  const summary = summarizeRestockList(items);
  const storeTitle = options.storeName?.trim() || 'POS Kasir Offline';
  const lines: string[] = [`Daftar Restok Cepat — ${storeTitle}`];

  if (options.dateLabel?.trim()) {
    lines.push(`Tanggal: ${options.dateLabel.trim()}`);
  }
  if (options.filterSummary?.trim()) {
    lines.push(`Filter: ${options.filterSummary.trim()}`);
  }

  lines.push(
    `Ringkasan: ${formatNumberId(summary.totalItems)} produk (${formatNumberId(summary.outCount)} habis, ${formatNumberId(summary.lowCount)} menipis) · Saran total ${formatNumberId(summary.totalSuggestedUnits)} satuan`,
  );
  lines.push('');

  if (items.length === 0) {
    lines.push('Tidak ada produk dengan stok menipis atau habis pada filter ini.');
    return lines.join('\n');
  }

  items.forEach((item, index) => {
    const statusLabel = item.status === 'out' ? 'Habis' : 'Menipis';
    lines.push(
      `${index + 1}. [${statusLabel}] ${item.product.name} (${item.product.sku}) — Stok ${formatNumberId(item.product.stock_on_hand)}/${formatNumberId(item.product.low_stock_threshold)} · Saran restok: ${formatNumberId(item.suggestedQty)} ${productBaseUnit(item.product)}`,
    );
  });

  return lines.join('\n');
}

/**
 * Menghasilkan CSV UTF-8 dengan BOM dan perlindungan formula-injection untuk diunduh offline.
 */
export function buildRestockCsv(items: readonly RestockItem[]): string {
  const rows: string[] = [];
  const pushRow = (cells: Array<string | number | null | undefined>) => {
    rows.push(cells.map((cell) => escapeCsvCell(neutralizeCsvValue(cell))).join(','));
  };

  pushRow([
    'SKU',
    'Nama Produk',
    'Kategori',
    'Status',
    'Stok Saat Ini',
    'Batas Menipis',
    'Saran Restok',
    'Satuan',
    'Harga Beli Terakhir (Rp)',
  ]);

  for (const item of items) {
    pushRow([
      item.product.sku,
      item.product.name,
      item.categoryName,
      item.status === 'out' ? 'Habis' : 'Menipis',
      item.product.stock_on_hand,
      item.product.low_stock_threshold,
      item.suggestedQty,
      productBaseUnit(item.product),
      item.product.last_purchase_cost ?? '',
    ]);
  }

  return `\uFEFF${rows.join('\r\n')}`;
}
