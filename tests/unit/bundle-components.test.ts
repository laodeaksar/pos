import { describe, expect, it } from 'vitest';
import { formatBundleComponents } from '@/lib/bundle-components';
import type { ProductRecord } from '@/lib/db/schema';

function product(id: string, name: string, price: number): ProductRecord {
  return { id, name, price } as ProductRecord;
}

describe('formatBundleComponents', () => {
  it('menampilkan nama, jumlah, dan harga satuan tiap komponen', () => {
    const map = new Map([
      ['a', product('a', 'Kopi', 5000)],
      ['b', product('b', 'Gula', 12000)],
    ]);
    expect(
      formatBundleComponents(
        [
          { product_id: 'a', quantity: 2 },
          { product_id: 'b', quantity: 1 },
        ],
        map,
      ),
    ).toBe('Kopi ×2 @ Rp5.000, Gula ×1 @ Rp12.000');
  });

  it('produk tidak ditemukan tampil ? tanpa harga', () => {
    expect(formatBundleComponents([{ product_id: 'x', quantity: 3 }], new Map())).toBe('? ×3');
  });
});
