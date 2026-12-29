import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProductRecord } from '@/lib/db/schema';
import {
  buildRestockCsv,
  buildRestockList,
  computeSuggestedRestockQty,
  formatRestockShareText,
  summarizeRestockList,
} from '@/features/products/restock.logic';

function makeProduct(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: overrides.id ?? 'prod-1',
    sku: overrides.sku ?? 'SKU-001',
    barcode: overrides.barcode ?? null,
    name: overrides.name ?? 'Beras Premium',
    category_id: 'category_id' in overrides ? (overrides.category_id ?? null) : 'cat-1',
    price: overrides.price ?? 15000,
    wholesale_price: overrides.wholesale_price ?? null,
    last_purchase_cost: overrides.last_purchase_cost ?? null,
    stock_on_hand: overrides.stock_on_hand ?? 2,
    low_stock_threshold: overrides.low_stock_threshold ?? 5,
    is_active: overrides.is_active ?? true,
    version: overrides.version ?? 1,
    created_at: overrides.created_at ?? '2026-12-20T00:00:00.000Z',
    updated_at: overrides.updated_at ?? '2026-12-20T00:00:00.000Z',
    deleted_at: overrides.deleted_at ?? null,
  };
}

describe('restock list logic', () => {
  it('computes suggested restock quantity based on 2x threshold target', () => {
    expect(computeSuggestedRestockQty({ stock_on_hand: 0, low_stock_threshold: 5 })).toBe(10);
    expect(computeSuggestedRestockQty({ stock_on_hand: -2, low_stock_threshold: 5 })).toBe(10);
    expect(computeSuggestedRestockQty({ stock_on_hand: 2, low_stock_threshold: 5 })).toBe(8);
    expect(computeSuggestedRestockQty({ stock_on_hand: 5, low_stock_threshold: 5 })).toBe(5);
    expect(computeSuggestedRestockQty({ stock_on_hand: 0, low_stock_threshold: 0 })).toBe(2);
  });

  it('filters active low/out products and sorts out-of-stock first, then lowest stock, then name', () => {
    const categories = new Map([
      ['cat-1', 'Sembako'],
      ['cat-2', 'Minuman'],
    ]);
    const products: ProductRecord[] = [
      makeProduct({ id: 'p-healthy', name: 'Minyak Goreng', stock_on_hand: 6, low_stock_threshold: 5 }),
      makeProduct({ id: 'p-inactive', name: 'Gula Nonaktif', stock_on_hand: 0, is_active: false }),
      makeProduct({ id: 'p-deleted', name: 'Kopi Dihapus', stock_on_hand: 1, deleted_at: '2026-12-21T00:00:00.000Z' }),
      makeProduct({ id: 'p-low-b', name: 'Teh Celup', category_id: 'cat-2', stock_on_hand: 2, low_stock_threshold: 5 }),
      makeProduct({ id: 'p-low-a', name: 'Air Mineral', category_id: 'cat-2', stock_on_hand: 2, low_stock_threshold: 5 }),
      makeProduct({ id: 'p-low-1', name: 'Garam Dapur', stock_on_hand: 1, low_stock_threshold: 5 }),
      makeProduct({ id: 'p-out-zero', name: 'Tepung Terigu', category_id: null, stock_on_hand: 0, low_stock_threshold: 4 }),
      makeProduct({ id: 'p-out-neg', name: 'Telur Ayam', stock_on_hand: -1, low_stock_threshold: 5 }),
    ];

    const list = buildRestockList(products, categories);
    expect(list.map((item) => item.product.id)).toEqual([
      'p-out-neg',
      'p-out-zero',
      'p-low-1',
      'p-low-a',
      'p-low-b',
    ]);
    expect(list[0]?.status).toBe('out');
    expect(list[1]?.categoryName).toBe('Umum');
    expect(list[1]?.suggestedQty).toBe(8);
    expect(list[2]?.status).toBe('low');

    expect(summarizeRestockList(list)).toEqual({
      totalItems: 5,
      outCount: 2,
      lowCount: 3,
      totalSuggestedUnits: 10 + 8 + 9 + 8 + 8,
    });
  });

  it('formats share text cleanly with store name, filter summary, statuses, and quantities', () => {
    const categories = new Map([['cat-1', 'Sembako']]);
    const list = buildRestockList(
      [
        makeProduct({ id: 'p1', sku: 'BRS-1', name: 'Beras 5kg', stock_on_hand: 0, low_stock_threshold: 3 }),
        makeProduct({ id: 'p2', sku: 'GL-1', name: 'Gula Pasir', stock_on_hand: 2, low_stock_threshold: 5 }),
      ],
      categories,
    );

    const text = formatRestockShareText(list, {
      storeName: 'Toko Sumber Rezeki',
      filterSummary: 'Kategori: Sembako · Status: Semua stok',
      dateLabel: '25 Des 2026',
    });

    expect(text).toContain('Daftar Restok Cepat — Toko Sumber Rezeki');
    expect(text).toContain('Tanggal: 25 Des 2026');
    expect(text).toContain('Filter: Kategori: Sembako · Status: Semua stok');
    expect(text).toContain('2 produk (1 habis, 1 menipis)');
    expect(text).toContain('[Habis] Beras 5kg (BRS-1)');
    expect(text).toContain('[Menipis] Gula Pasir (GL-1)');
    expect(text).toContain('Saran restok: 6 pcs');
    expect(text).toContain('Saran restok: 8 pcs');

    const emptyText = formatRestockShareText([], { storeName: 'Toko Sumber Rezeki' });
    expect(emptyText).toContain('Tidak ada produk dengan stok menipis atau habis pada filter ini.');
  });

  it('builds BOM-prefixed CSV with escaping and formula-injection neutralization', () => {
    const categories = new Map([['cat-1', 'Promo, Khusus']]);
    const list = buildRestockList(
      [
        makeProduct({
          id: 'p1',
          sku: '=SKU1',
          name: 'Kopi "Robusta", 250g',
          stock_on_hand: 1,
          low_stock_threshold: 4,
          last_purchase_cost: 22000,
        }),
        makeProduct({
          id: 'p2',
          sku: 'NORMAL-2',
          name: '+Teh Hijau',
          category_id: null,
          stock_on_hand: 0,
          low_stock_threshold: 5,
          last_purchase_cost: null,
        }),
      ],
      categories,
    );

    const csv = buildRestockCsv(list);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(
      'SKU,Nama Produk,Kategori,Status,Stok Saat Ini,Batas Menipis,Saran Restok,Satuan,Harga Beli Terakhir (Rp)',
    );
    expect(csv).toContain("NORMAL-2,'+Teh Hijau,Umum,Habis,0,5,10,");
    expect(csv).toContain('\'=SKU1,"Kopi ""Robusta"", 250g","Promo, Khusus",Menipis,1,4,7,pcs,22000');
  });

  it('wires Daftar Restok in ProductsPage for both Admin and Kasir using filteredProducts and safe offline export', () => {
    const productsPage = readFileSync(
      resolve(process.cwd(), 'src/features/products/ProductsPage.tsx'),
      'utf8',
    );
    const modalSource = readFileSync(
      resolve(process.cwd(), 'src/features/products/RestockListModal.tsx'),
      'utf8',
    );

    expect(productsPage).toContain('buildRestockList(filteredProducts, categoryNameById)');
    expect(productsPage).toContain("id: 'restock'");
    expect(productsPage).toContain("label: 'Daftar Restok'");
    expect(productsPage).toContain('canManageProducts ? (');
    expect(productsPage).toContain('Daftar Restok ({formatNumberId(restockItems.length)})');
    expect(productsPage).toContain('canAdjustStock={canAdjustStock}');

    const modalStylesSrc = readFileSync(
      resolve(process.cwd(), 'src/styles/controls/modal.ts'),
      'utf8',
    );

    expect(modalSource).not.toContain('window.open');
    expect(modalSource).not.toContain('window.alert');
    expect(modalSource).toContain('canAdjustStock && onAdjustStock');
    expect(modalSource).toContain('restockListModalStyles');
    expect(modalStylesSrc).toContain('repeat(3, minmax(0, 1fr))');
    expect(modalSource).toContain("copied ? 'Disalin' : 'Salin'");
    expect(modalSource).toContain('<Check');
    expect(modalSource).toContain('clearTimeout');
    expect(modalStylesSrc).toContain('prefers-reduced-motion: no-preference');
    expect(modalSource).toContain('CSV');
    expect(modalSource).toContain('Tutup');
    expect(modalSource).not.toContain('Salin Daftar');
    expect(modalSource).not.toContain('Unduh CSV');
  });
});
