import { describe, expect, it } from 'vitest';
import { columnHelperFor, dataTableFeatures } from '@/components/ui/DataTable';
import { createProductColumns } from '@/features/products/products.columns';
import { stockHistoryColumns } from '@/features/products/stock-history.columns';
import type { ProductRecord } from '@/lib/db/schema';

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
    const productHelper = columnHelperFor<ProductRecord>();
    const cols = productHelper.columns([productHelper.accessor('sku', { header: 'SKU' })]);
    expect(cols).toHaveLength(1);
  });
});
