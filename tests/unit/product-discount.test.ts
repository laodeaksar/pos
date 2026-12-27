import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateProductDiscountedPrice } from '@/lib/money';
import { resolvePackDiscountedPricing } from '@/lib/pack';
import { productDiscountSchema } from '@/features/products/schemas';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Diskon pack, judul produk -> riwayat stok, & tombol diskon ringkas pada Produk & Stok', () => {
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

  it('hanya menerapkan diskon produk untuk penjualan per pack (bukan per pcs)', () => {
    // Produk tanpa isi per pack (> 1) tidak pernah mendapat diskon produk
    expect(
      resolvePackDiscountedPricing({
        price: 10000,
        pack_size: null,
        pack_price: null,
        discount_percent: 15,
      }),
    ).toEqual({
      hasPack: false,
      packSize: null,
      originalPackPrice: null,
      discountPercent: 0,
      discountAmount: 0,
      finalPackPrice: null,
    });

    // Produk pack dengan harga khusus pack Rp40.000 dan diskon 10% -> Rp36.000 (hemat Rp4.000)
    expect(
      resolvePackDiscountedPricing({
        price: 3500,
        pack_size: 12,
        pack_price: 40000,
        discount_percent: 10,
      }),
    ).toEqual({
      hasPack: true,
      packSize: 12,
      originalPackPrice: 40000,
      discountPercent: 10,
      discountAmount: 4000,
      finalPackPrice: 36000,
    });

    // Produk pack tanpa harga khusus pack memakai satuan × isi pack (12 × 3.500 = 42.000), diskon 5% -> 39.900
    expect(
      resolvePackDiscountedPricing({
        price: 3500,
        pack_size: 12,
        pack_price: null,
        discount_percent: 5,
      }),
    ).toEqual({
      hasPack: true,
      packSize: 12,
      originalPackPrice: 42000,
      discountPercent: 5,
      discountAmount: 2100,
      finalPackPrice: 39900,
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

  it('judul produk membuka riwayat stok, tombol ikon Riwayat dihapus, badge stok dapat diklik, dan tombol diskon ringkas (% / X%) khusus pack', () => {
    const stockBadgeSrc = readProjectFile('src/components/ui/StockBadge.tsx');
    const columnsSrc = readProjectFile('src/features/products/products.columns.tsx');
    const pageSrc = readProjectFile('src/features/products/ProductsPage.tsx');
    const modalSrc = readProjectFile('src/features/products/ProductDiscountModal.tsx');
    const productCardSrc = readProjectFile('src/features/pos/ProductCard.tsx');

    // StockBadge merender button aksesibel bila onClick diberikan
    expect(stockBadgeSrc).toContain('onClick?: () => void');
    expect(stockBadgeSrc).toContain('<button');
    expect(stockBadgeSrc).toContain('Klik untuk sesuaikan stok');

    // Tabel desktop: judul produk tombol -> onShowHistory, tanpa ikon History, tombol diskon ringkas (% / X%), harga pack dicoret
    expect(columnsSrc).toContain('onClick={() => deps.onShowHistory(p)}');
    expect(columnsSrc).not.toContain('<History');
    expect(columnsSrc).toContain('onClick={deps.canAdjustStock ? () => deps.onAdjustStock(p) : undefined}');
    expect(columnsSrc).toContain('onClick={() => deps.onEditDiscount(p)}');
    expect(columnsSrc).toContain('{packPricing.discountPercent}%');
    expect(columnsSrc).toContain('disabled={!packPricing.hasPack}');
    expect(columnsSrc).not.toContain('Tambah Diskon');
    expect(columnsSrc).toContain('resolvePackDiscountedPricing');
    expect(columnsSrc).toContain('styles.originalPriceStrike');
    expect(columnsSrc).not.toContain('ArrowUpDown');

    // Kartu mobile & halaman: judul produk tombol -> setHistoryProduct, tanpa ikon History, tombol diskon ringkas
    expect(pageSrc).toContain('onClick={() => setHistoryProduct(p)}');
    expect(pageSrc).not.toContain('<History');
    expect(pageSrc).toContain('onClick={canAdjustStock ? () => setAdjustingProduct(p) : undefined}');
    expect(pageSrc).toContain('onClick={() => setDiscountingProduct(p)}');
    expect(pageSrc).toContain('{packPricing.discountPercent}%');
    expect(pageSrc).toContain('disabled={!packPricing.hasPack}');
    expect(pageSrc).not.toContain('Tambah Diskon');
    expect(pageSrc).toContain('<ProductDiscountModal');
    expect(pageSrc).toContain('resolvePackDiscountedPricing');
    expect(pageSrc).toContain('styles.originalPriceStrike');

    // Modal Atur Diskon Pack memakai FormModal + TanStack Form + useSelector (tanpa useStore)
    expect(modalSrc).toContain('<FormModal');
    expect(modalSrc).toContain('title={`Atur Diskon ${containerLabel}`}');
    expect(modalSrc).toContain('submitDisabled={!packPricing.hasPack}');
    expect(modalSrc).toContain('resolvePackDiscountedPricing');
    expect(modalSrc).toContain('revalidateLogic()');
    expect(modalSrc).toContain('useSelector');
    expect(modalSrc).not.toContain('useStore');
    expect(modalSrc).toContain('Hapus Diskon');

    // Kartu katalog kasir menampilkan diskon pada baris Pack (bukan mencoret harga pcs)
    expect(productCardSrc).toContain('resolvePackDiscountedPricing');
    expect(productCardSrc).toContain('styles.originalPriceStrike');
  });
});
