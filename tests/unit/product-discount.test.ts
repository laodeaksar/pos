import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateProductDiscountedPrice } from '@/lib/money';
import { resolvePackDiscountedPricing } from '@/lib/pack';
import { productBarcodeSchema, productDiscountSchema } from '@/features/products/schemas';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Diskon pack, barcode di menu titik 3, & judul produk -> riwayat stok pada Produk & Stok', () => {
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

  it('memvalidasi skema formulir diskon produk 0-100 persen atau kosong serta skema barcode produk', () => {
    expect(productDiscountSchema.safeParse({ discount_percent: '' }).success).toBe(true);
    expect(productDiscountSchema.safeParse({ discount_percent: 0 }).success).toBe(true);
    expect(productDiscountSchema.safeParse({ discount_percent: 25 }).success).toBe(true);
    expect(productDiscountSchema.safeParse({ discount_percent: 100 }).success).toBe(true);

    expect(productDiscountSchema.safeParse({ discount_percent: -1 }).success).toBe(false);
    expect(productDiscountSchema.safeParse({ discount_percent: 101 }).success).toBe(false);
    expect(productDiscountSchema.safeParse({ discount_percent: 12.5 }).success).toBe(false);

    expect(productBarcodeSchema.safeParse({ barcode: '' }).success).toBe(true);
    expect(productBarcodeSchema.safeParse({ barcode: '8991234567890' }).success).toBe(true);
    expect(productBarcodeSchema.safeParse({ barcode: 'A'.repeat(64) }).success).toBe(true);
    expect(productBarcodeSchema.safeParse({ barcode: 'A'.repeat(65) }).success).toBe(false);
  });

  it('memindahkan input barcode dari formulir produk ke menu titik 3 bersama diskon pada kartu HP dan tabel desktop', () => {
    const stockBadgeSrc = readProjectFile('src/components/ui/StockBadge.tsx');
    const columnsSrc = readProjectFile('src/features/products/products.columns.tsx');
    const pageSrc = readProjectFile('src/features/products/ProductsPage.tsx');
    const mobileCardSrc = readProjectFile('src/features/products/ProductMobileCardList.tsx');
    const productFormSrc = readProjectFile('src/features/products/ProductFormModal.tsx');
    const barcodeModalSrc = readProjectFile('src/features/products/ProductBarcodeModal.tsx');
    const discountModalSrc = readProjectFile('src/features/products/ProductDiscountModal.tsx');
    const productCardSrc = readProjectFile('src/features/pos/ProductCard.tsx');

    // StockBadge merender button aksesibel bila onClick diberikan
    expect(stockBadgeSrc).toContain('onClick?: () => void');
    expect(stockBadgeSrc).toContain('<button');
    expect(stockBadgeSrc).toContain('Klik untuk sesuaikan stok');

    // Formulir tambah/ubah produk tidak lagi memuat input barcode
    expect(productFormSrc).not.toContain('name="barcode"');
    expect(productFormSrc).not.toContain('Barcode (opsional)');
    expect(productFormSrc).not.toContain('CameraBarcodeModal');

    // Tabel desktop: menu titik 3 ghost (Atur Barcode & Atur Diskon + badge), Ubah & Hapus tetap di luar
    expect(columnsSrc).toContain('onClick={() => deps.onShowHistory(p)}');
    expect(columnsSrc).not.toContain('<History');
    expect(columnsSrc).toContain('onClick={deps.canAdjustStock ? () => deps.onAdjustStock(p) : undefined}');
    expect(columnsSrc).toContain('<ActionMenu');
    expect(columnsSrc).toContain('variant="ghost"');
    expect(columnsSrc).toContain('size="sm"');
    expect(columnsSrc).toContain('MoreVertical');
    expect(columnsSrc).toContain("label: 'Atur Barcode'");
    expect(columnsSrc).toContain('onSelect: () => deps.onEditBarcode(p)');
    expect(columnsSrc).toContain('onSelect: () => deps.onEditDiscount(p)');
    expect(columnsSrc).toContain('disabled: !packPricing.hasPack');
    expect(columnsSrc).toContain('-{packPricing.discountPercent}%');
    expect(columnsSrc).not.toContain('Tambah Diskon');
    expect(columnsSrc).toContain('resolvePackDiscountedPricing');
    expect(columnsSrc).toContain('u.line_through');
    expect(columnsSrc).not.toContain('ArrowUpDown');

    // Kartu mobile & halaman: menu titik 3 ghost (Atur Barcode & Atur Diskon + badge), info kartu memuat barcode & badge diskon
    expect(mobileCardSrc).toContain('onClick={() => onShowHistory(p)}');
    expect(mobileCardSrc).not.toContain('<History');
    expect(mobileCardSrc).toContain('onClick={canAdjustStock ? () => onAdjustStock(p) : undefined}');
    expect(mobileCardSrc).toContain('<ActionMenu');
    expect(mobileCardSrc).toContain('variant="ghost"');
    expect(mobileCardSrc).toContain('size="sm"');
    expect(mobileCardSrc).toContain('MoreVertical');
    expect(mobileCardSrc).toContain("label: 'Atur Barcode'");
    expect(mobileCardSrc).toContain('onSelect: () => onEditBarcode(p)');
    expect(mobileCardSrc).toContain('onSelect: () => onEditDiscount(p)');
    expect(mobileCardSrc).toContain('disabled: !packPricing.hasPack');
    expect(mobileCardSrc).toContain('-{packPricing.discountPercent}%');
    expect(mobileCardSrc).toContain("p.barcode ? ` · ${p.barcode}` : ''");
    expect(mobileCardSrc).not.toContain('Tambah Diskon');
    expect(mobileCardSrc).toContain('resolvePackDiscountedPricing');
    expect(mobileCardSrc).toContain('u.line_through');
    expect(pageSrc).toContain('<ProductMobileCardList');
    expect(pageSrc).toContain('<ProductBarcodeModal');
    expect(pageSrc).toContain('<ProductDiscountModal');

    // Modal Atur Barcode memakai FormModal + TanStack Form + useSelector + opsi Pindai kamera & Hapus Barcode
    expect(barcodeModalSrc).toContain('<FormModal');
    expect(barcodeModalSrc).toContain('title="Atur Barcode Produk"');
    expect(barcodeModalSrc).toContain('revalidateLogic()');
    expect(barcodeModalSrc).toContain('useSelector');
    expect(barcodeModalSrc).not.toContain('useStore');
    expect(barcodeModalSrc).toContain('Hapus Barcode');
    expect(barcodeModalSrc).toContain('CameraBarcodeModal');

    // Modal Atur Diskon Pack memakai FormModal + TanStack Form + useSelector (tanpa useStore)
    expect(discountModalSrc).toContain('<FormModal');
    expect(discountModalSrc).toContain('title={`Atur Diskon ${containerLabel}`}');
    expect(discountModalSrc).toContain('submitDisabled={!packPricing.hasPack}');
    expect(discountModalSrc).toContain('resolvePackDiscountedPricing');
    expect(discountModalSrc).toContain('revalidateLogic()');
    expect(discountModalSrc).toContain('useSelector');
    expect(discountModalSrc).not.toContain('useStore');
    expect(discountModalSrc).toContain('Hapus Diskon');

    // Kartu katalog kasir menampilkan diskon pada baris Pack (bukan mencoret harga pcs)
    expect(productCardSrc).toContain('resolvePackDiscountedPricing');
    expect(productCardSrc).toContain('u.line_through');

    // Label harga cetak memakai harga akhir setelah diskon kemasan yang sama
    // dengan Kasir: Rp100.000/pack diskon 10% -> Rp90.000, harga awal dicoret.
    expect(
      resolvePackDiscountedPricing({
        price: 10000,
        pack_size: 10,
        pack_price: 100000,
        discount_percent: 10,
      }),
    ).toMatchObject({ originalPackPrice: 100000, discountPercent: 10, finalPackPrice: 90000 });
    const priceLabelsSrc = readProjectFile('src/features/products/PriceLabelsModal.tsx');
    expect(priceLabelsSrc).toContain('resolvePackDiscountedPricing');
    expect(priceLabelsSrc).toContain('packPricing.finalPackPrice');
    expect(priceLabelsSrc).toContain('u.line_through');
    expect(priceLabelsSrc).toContain('-{packPricing.discountPercent}%');
    expect(priceLabelsSrc).not.toContain('resolvePackSalePrice');
  });
});
