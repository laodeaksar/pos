import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateProductDiscountedPrice } from '@/lib/money';
import { productDiscountSchema } from '@/features/products/schemas';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Diskon produk cepat & interaksi klik badge stok pada Produk & Stok', () => {
  it('menghitung harga setelah diskon dengan bilangan bulat Rupiah konsisten dengan keranjang', () => {
    expect(calculateProductDiscountedPrice(20000, null)).toEqual({
      originalPrice: 20000,
      discountPercent: 0,
      discountAmount: 0,
      finalPrice: 20000,
    });

    expect(calculateProductDiscountedPrice(20000, 15)).toEqual({
      originalPrice: 20000,
      discountPercent: 15,
      discountAmount: 3000,
      finalPrice: 17000,
    });

    // Pembulatan Rupiah bulat: 15.500 * 10% = 1.550 -> 13.950
    expect(calculateProductDiscountedPrice(15500, 10)).toEqual({
      originalPrice: 15500,
      discountPercent: 10,
      discountAmount: 1550,
      finalPrice: 13950,
    });

    // Diskon 100% -> finalPrice 0
    expect(calculateProductDiscountedPrice(12000, 100)).toEqual({
      originalPrice: 12000,
      discountPercent: 100,
      discountAmount: 12000,
      finalPrice: 0,
    });
  });

  it('memvalidasi skema formulir diskon produk 0-100 persen atau kosong', () => {
    expect(productDiscountSchema.safeParse({ discount_percent: '' }).success).toBe(true);
    expect(productDiscountSchema.safeParse({ discount_percent: 0 }).success).toBe(true);
    expect(productDiscountSchema.safeParse({ discount_percent: 25 }).success).toBe(true);
    expect(productDiscountSchema.safeParse({ discount_percent: 100 }).success).toBe(true);

    expect(productDiscountSchema.safeParse({ discount_percent: -1 }).success).toBe(false);
    expect(productDiscountSchema.safeParse({ discount_percent: 101 }).success).toBe(false);
    expect(productDiscountSchema.safeParse({ discount_percent: 12.5 }).success).toBe(false);
  });

  it('badge stok mendukung klik untuk modal Sesuaikan Stok dan tombol Stok diganti Tambah Diskon / Diskon X%', () => {
    const stockBadgeSrc = readProjectFile('src/components/ui/StockBadge.tsx');
    const columnsSrc = readProjectFile('src/features/products/products.columns.tsx');
    const pageSrc = readProjectFile('src/features/products/ProductsPage.tsx');
    const modalSrc = readProjectFile('src/features/products/ProductDiscountModal.tsx');

    // StockBadge merender button aksesibel bila onClick diberikan
    expect(stockBadgeSrc).toContain('onClick?: () => void');
    expect(stockBadgeSrc).toContain('<button');
    expect(stockBadgeSrc).toContain('Klik untuk sesuaikan stok');

    // Tabel desktop: badge stok klik -> onAdjustStock, tombol diskon dinamis, harga coret + net
    expect(columnsSrc).toContain('onClick={deps.canAdjustStock ? () => deps.onAdjustStock(p) : undefined}');
    expect(columnsSrc).toContain('onClick={() => deps.onEditDiscount(p)}');
    expect(columnsSrc).toContain("activeDiscount > 0 ? `Diskon ${activeDiscount}%` : 'Tambah Diskon'");
    expect(columnsSrc).toContain('calculateProductDiscountedPrice');
    expect(columnsSrc).toContain('styles.originalPriceStrike');
    expect(columnsSrc).not.toContain('ArrowUpDown');

    // Kartu mobile & halaman: badge stok klik -> setAdjustingProduct, tombol diskon dinamis, modal diskon terpasang
    expect(pageSrc).toContain('onClick={canAdjustStock ? () => setAdjustingProduct(p) : undefined}');
    expect(pageSrc).toContain('onClick={() => setDiscountingProduct(p)}');
    expect(pageSrc).toContain("? `Diskon ${pricing.discountPercent}%`");
    expect(pageSrc).toContain(": 'Tambah Diskon'");
    expect(pageSrc).toContain('<ProductDiscountModal');
    expect(pageSrc).toContain('styles.originalPriceStrike');

    // Modal Atur Diskon Produk memakai FormModal + TanStack Form + useSelector (tanpa useStore)
    expect(modalSrc).toContain('<FormModal');
    expect(modalSrc).toContain('title="Atur Diskon Produk"');
    expect(modalSrc).toContain('revalidateLogic()');
    expect(modalSrc).toContain('useSelector');
    expect(modalSrc).not.toContain('useStore');
    expect(modalSrc).toContain('Hapus Diskon');
  });
});
