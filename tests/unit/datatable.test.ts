import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  columnHelperFor,
  computePaginationRange,
  dataTableFeatures,
  normalizePageSize,
} from '@/components/ui/DataTable';
import { createProductColumns } from '@/features/products/products.columns';
import { stockHistoryColumns } from '@/features/products/stock-history.columns';
import type { ProductRecord } from '@/lib/db/schema';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

interface Row {
  id: string;
  name: string;
  price: number;
}

const helper = columnHelperFor<Row>();
const columns = helper.columns([
  helper.accessor('name', { header: 'Nama', sortFn: 'text' }),
  helper.accessor('price', { header: 'Harga', sortFn: 'basic' }),
  helper.display({ id: 'actions', header: 'Aksi' }),
]);

const rows: Row[] = [
  { id: '1', name: 'Beras', price: 12000 },
  { id: '2', name: 'Gula', price: 900 },
  { id: '3', name: 'Minyak', price: 10000 },
];

function sortedIds(columnId: 'name' | 'price', desc: boolean): string[] {
  const sortFn = columnId === 'price' ? dataTableFeatures.sortFns.basic : dataTableFeatures.sortFns.text;
  const fakeRow = (row: Row) => ({ getValue: (id: string) => row[id as keyof Row] });
  return [...rows]
    .sort((a, b) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = sortFn(fakeRow(a) as any, fakeRow(b) as any, columnId);
      return desc ? -result : result;
    })
    .map((row) => row.id);
}

describe('DataTable TanStack Table', () => {
  it('mengurutkan angka sebagai angka, bukan teks', () => {
    expect(sortedIds('price', false)).toEqual(['2', '3', '1']);
    expect(sortedIds('price', true)).toEqual(['1', '3', '2']);
  });

  it('mengurutkan teks dan kembali ke urutan awal tanpa sorting', () => {
    expect(sortedIds('name', false)).toEqual(['1', '2', '3']);
    expect(sortedIds('name', true)).toEqual(['3', '2', '1']);
    expect(rows.map((row) => row.id)).toEqual(['1', '2', '3']);
  });

  it('kolom produk: nama/harga/stok sortable, kategori dan aksi tidak', () => {
    const productColumns = createProductColumns({
      categoryNameById: new Map(),
      canManageProducts: true,
      canAdjustStock: true,
      onAdjustStock: () => undefined,
      onEditBarcode: () => undefined,
      onEditUnitSale: () => undefined,
      onEditDiscount: () => undefined,
      onEditWholesale: () => undefined,
      onEditExpiry: () => undefined,
      onShowHistory: () => undefined,
      onEdit: () => undefined,
      onDelete: () => undefined,
    });
    const byId = new Map(
      productColumns.map((col) => [('accessorKey' in col ? String(col.accessorKey) : col.id) ?? col.header, col]),
    );
    expect(byId.get('name')?.enableSorting).not.toBe(false);
    expect(byId.get('price')?.enableSorting).not.toBe(false);
    expect(byId.get('stock_on_hand')?.enableSorting).not.toBe(false);
    expect(byId.get('category')?.enableSorting).toBe(false);
    // Kolom teks panjang dibatasi lebarnya agar terpotong tiga titik.
    expect(byId.get('name')?.meta?.maxWidth).toBeGreaterThan(0);
  });

  it('kolom riwayat stok: hanya waktu yang sortable', () => {
    const sortable = stockHistoryColumns.filter((col) => col.enableSorting !== false);
    expect(
      sortable.map((col) => ('accessorKey' in col ? String(col.accessorKey) : col.id) ?? col.header),
    ).toEqual(['created_at']);
  });

  it('tipe baris produk tetap terikat pada helper kolom', () => {
    expect(columns).toHaveLength(3);
    const productHelper = columnHelperFor<ProductRecord>();
    const cols = productHelper.columns([productHelper.accessor('sku', { header: 'SKU' })]);
    expect(cols).toHaveLength(1);
  });

  it('menyatukan footer pagination DataTable di dalam bingkai tabel dengan Select xs ringkas', () => {
    const tableSrc = readProjectFile('src/components/ui/DataTable.tsx');
    expect(tableSrc).toContain('u.overflow_hidden');
    expect(tableSrc).toContain('u.border_t');
    expect(tableSrc).toContain('u.bg_base_200_40');
    expect(tableSrc).toContain('size="xs"');
    expect(tableSrc).toContain('fullWidth={false}');
    expect(tableSrc).toContain('iconOnlyOnMobile');
  });

  it('menghitung rentang pagination tanpa pernah menghasilkan NaN', () => {
    expect(normalizePageSize(undefined)).toBe(Number.POSITIVE_INFINITY);
    expect(normalizePageSize(0)).toBe(Number.POSITIVE_INFINITY);
    expect(normalizePageSize(-5)).toBe(Number.POSITIVE_INFINITY);
    expect(normalizePageSize(Number.NaN)).toBe(Number.POSITIVE_INFINITY);
    expect(normalizePageSize(10.8)).toBe(10);

    // Kasus utama pemicu NaN–NaN sebelumnya: pageIndex 0 * Infinity
    expect(
      computePaginationRange({
        totalRows: 12,
        pageIndex: 0,
        pageSize: Number.POSITIVE_INFINITY,
        pageRowCount: 12,
      }),
    ).toEqual({ firstShown: 1, lastShown: 12 });

    // pageSize NaN / tidak valid juga tidak menghasilkan NaN
    expect(
      computePaginationRange({
        totalRows: 12,
        pageIndex: 0,
        pageSize: Number.NaN,
        pageRowCount: 12,
      }),
    ).toEqual({ firstShown: 1, lastShown: 12 });

    // Halaman normal & halaman terakhir parsial
    expect(
      computePaginationRange({ totalRows: 25, pageIndex: 0, pageSize: 10, pageRowCount: 10 }),
    ).toEqual({ firstShown: 1, lastShown: 10 });
    expect(
      computePaginationRange({ totalRows: 25, pageIndex: 2, pageSize: 10, pageRowCount: 5 }),
    ).toEqual({ firstShown: 21, lastShown: 25 });

    // Data kosong atau halaman melebihi batas tetap finite
    expect(
      computePaginationRange({ totalRows: 0, pageIndex: 0, pageSize: 10, pageRowCount: 0 }),
    ).toEqual({ firstShown: 0, lastShown: 0 });
    expect(
      computePaginationRange({ totalRows: 5, pageIndex: 4, pageSize: 10, pageRowCount: 5 }),
    ).toEqual({ firstShown: 1, lastShown: 5 });
  });

  it('menyinkronkan perubahan props pageSize dan mengisolasi key DataTable antar-tab laporan/akuntansi', () => {
    const tableSrc = readProjectFile('src/components/ui/DataTable.tsx');
    expect(tableSrc).toContain('syncedPropPageSize !== normalizedPropPageSize');
    expect(tableSrc).toContain('computePaginationRange');

    const accountingSrc = readProjectFile('src/features/accounting/AccountingStatementPanels.tsx');
    expect(accountingSrc).toContain('key="jurnal"');
    expect(accountingSrc).toContain('key="buku-besar"');
    expect(accountingSrc).toContain('key="neraca-saldo"');

    const advSrc = readProjectFile('src/features/reports/AdvancedReportsTab.tsx');
    expect(advSrc).toContain('key="produk"');
    expect(advSrc).toContain('key="jam"');
    expect(advSrc).toContain('key="kasir"');
    expect(advSrc).toContain('key="stok"');
  });

  it('mengizinkan bungkus baris pada Badge dan memakai tanggal ringkas pada badge Periode Laporan Lanjutan', () => {
    const badgeSrc = readProjectFile('src/components/ui/Badge.tsx');
    const badgeStylesSrc = readProjectFile('src/styles/controls/badge.ts');
    expect(badgeSrc).toContain('wrap?: boolean');
    expect(badgeSrc).toContain('badgeWrapStyles.wrap');
    expect(badgeStylesSrc).toContain('whiteSpace: "normal"');
    expect(badgeStylesSrc).toContain('maxWidth: "100%"');

    const advSrc = readProjectFile('src/features/reports/AdvancedReportsTab.tsx');
    expect(advSrc).toContain('formatShortDateId');
    expect(advSrc).toMatch(/<Badge[\s\S]*?wrap[\s\S]*?>[\s\S]*?Periode:/);
  });
});
