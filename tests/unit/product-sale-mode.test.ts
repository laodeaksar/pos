import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addProductToCart,
  computeCartDisplayItemCount,
  reconcileCartItemsWithSaleModes,
  toggleCartItemSaleUnit,
  updateCartItemQuantity,
} from '@/features/pos/cart.logic';
import {
  createProductUnitSaleSchema,
  createProductWholesaleSchema,
} from '@/features/products/schemas';
import { createPosDatabase, type PosDatabase } from '@/lib/db/database';
import {
  createProduct,
  updateProduct,
  updateProductUnitSale,
  updateProductWholesale,
} from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';
import {
  canToggleCartSaleUnit,
  defaultCartSaleUnit,
  formatPackOnlyCartBadge,
  formatProductSaleModeLabel,
  resolveProductSaleMode,
} from '@/lib/pack';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf-8');
}

describe('Mode penjualan produk (unit/satuan) dan popover grosir', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`pos-sale-mode-${crypto.randomUUID()}`);
    await db.open();
  });

  it('menghitung helper sale_mode dengan fallback aman saat pack_size kosong', () => {
    expect(resolveProductSaleMode({ pack_size: null, sale_mode: 'pack_only' })).toBe('unit_only');
    expect(resolveProductSaleMode({ pack_size: 25, sale_mode: undefined })).toBe('both');
    expect(resolveProductSaleMode({ pack_size: 25, sale_mode: 'pack_only' })).toBe('pack_only');
    expect(defaultCartSaleUnit({ pack_size: 25, sale_mode: 'pack_only' })).toBe('pack');
    expect(defaultCartSaleUnit({ pack_size: 25, sale_mode: 'unit_only' })).toBe('pcs');
    expect(defaultCartSaleUnit({ pack_size: 25, sale_mode: 'both' })).toBe('pcs');
    expect(canToggleCartSaleUnit({ pack_size: 25, sale_mode: 'both' })).toBe(true);
    expect(canToggleCartSaleUnit({ pack_size: 25, sale_mode: 'pack_only' })).toBe(false);
    expect(canToggleCartSaleUnit({ pack_size: 25, sale_mode: 'unit_only' })).toBe(false);
    expect(formatProductSaleModeLabel('pack_only', 'kg')).toBe('Karung saja');
    expect(formatProductSaleModeLabel('unit_only', 'kg')).toBe('Satuan saja');
    expect(formatProductSaleModeLabel('both', 'kg')).toBe('Unit & Satuan');
  });

  it('memvalidasi skema harga grosir dan skema penjualan unit/satuan', () => {
    const wholesaleSchema = createProductWholesaleSchema(25, 12000, 'kg');
    expect(
      wholesaleSchema.safeParse({ wholesale_price: 300000, wholesale_min_qty: 2 }).success,
    ).toBe(false);
    expect(
      wholesaleSchema.safeParse({ wholesale_price: 320000, wholesale_min_qty: '' }).success,
    ).toBe(false);
    expect(
      wholesaleSchema.safeParse({ wholesale_price: 320000, wholesale_min_qty: 2 }).success,
    ).toBe(true);

    const unitSaleSchema = createProductUnitSaleSchema('kg');
    expect(
      unitSaleSchema.safeParse({ sale_mode: 'pack_only', pack_size: '', pack_price: '' }).success,
    ).toBe(false);
    expect(
      unitSaleSchema.safeParse({ sale_mode: 'both', pack_size: 1, pack_price: '' }).success,
    ).toBe(false);
    expect(
      unitSaleSchema.safeParse({ sale_mode: 'pack_only', pack_size: 25, pack_price: 350000 })
        .success,
    ).toBe(true);
    expect(
      unitSaleSchema.safeParse({ sale_mode: 'unit_only', pack_size: '', pack_price: '' }).success,
    ).toBe(true);
  });

  it('menyimpan updateProductWholesale dan updateProductUnitSale ke Dexie beserta audit dan outbox, serta mempertahankan nilai saat updateProduct', async () => {
    const created = await createProduct(
      {
        sku: 'BRS-01',
        barcode: null,
        name: 'Beras Premium',
        category_id: null,
        price: 15000,
        base_unit: 'kg',
        pack_size: 25,
        pack_price: 360000,
        initial_stock: 100,
        low_stock_threshold: 10,
        is_active: true,
        actor_role: 'admin',
      },
      db,
    );

    const withWholesale = await updateProductWholesale(
      {
        product_id: created.id,
        wholesale_price: 340000,
        wholesale_min_qty: 3,
        actor_role: 'admin',
      },
      db,
    );
    expect(withWholesale.wholesale_price).toBe(340000);
    expect(withWholesale.wholesale_min_qty).toBe(3);

    const withMode = await updateProductUnitSale(
      {
        product_id: created.id,
        sale_mode: 'pack_only',
        pack_size: 25,
        pack_price: 355000,
        actor_role: 'admin',
      },
      db,
    );
    expect(withMode.sale_mode).toBe('pack_only');
    expect(withMode.pack_price).toBe(355000);
    expect(withMode.wholesale_price).toBe(340000);

    // Simulasi harga beli naik sehingga harga grosir menjadi <= modal kemasan
    await db.products.update(created.id, { last_purchase_cost: 14000 });

    // Edit nama lewat ProductFormModal (tanpa mengubah pack_size / grosir / sale_mode) tetap berhasil dan menjaga konfigurasi popover
    const edited = await updateProduct(
      created.id,
      {
        sku: 'BRS-01',
        name: 'Beras Premium Pulen',
        category_id: null,
        price: 15500,
        base_unit: 'kg',
        pack_size: 25,
        pack_price: 355000,
        low_stock_threshold: 10,
        is_active: true,
        actor_role: 'admin',
      },
      db,
    );
    expect(edited.name).toBe('Beras Premium Pulen');
    expect(edited.wholesale_price).toBe(340000);
    expect(edited.wholesale_min_qty).toBe(3);
    expect(edited.sale_mode).toBe('pack_only');

    // Kasir tidak boleh mengubah grosir atau mode jual
    await expect(
      updateProductWholesale(
        {
          product_id: created.id,
          wholesale_price: 360000,
          wholesale_min_qty: 2,
          actor_role: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Admin/);
    await expect(
      updateProductUnitSale(
        {
          product_id: created.id,
          sale_mode: 'both',
          pack_size: 25,
          pack_price: 355000,
          actor_role: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Admin/);

    const audits = await db.audit_logs.toArray();
    expect(audits.some((a) => a.action === 'product_wholesale_updated')).toBe(true);
    expect(audits.some((a) => a.action === 'product_sale_mode_updated')).toBe(true);

    // Menghapus isi kemasan otomatis mengembalikan mode ke unit_only dan menghapus grosir
    const cleared = await updateProductUnitSale(
      {
        product_id: created.id,
        sale_mode: 'unit_only',
        pack_size: null,
        pack_price: null,
        actor_role: 'admin',
      },
      db,
    );
    expect(cleared.sale_mode).toBe('unit_only');
    expect(cleared.pack_size).toBeNull();
    expect(cleared.wholesale_price).toBeNull();
  });

  it('menerapkan perilaku otomatis pack_only dan unit_only di keranjang kasir', () => {
    const baseProduct: ProductRecord = {
      id: 'prod-beras',
      sku: 'BRS-25',
      barcode: null,
      name: 'Beras 25 kg',
      category_id: null,
      price: 15000,
      base_unit: 'kg',
      pack_size: 25,
      pack_price: 350000,
      discount_percent: 5,
      sale_mode: 'pack_only',
      stock_on_hand: 60,
      low_stock_threshold: 10,
      is_active: true,
      version: 1,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      deleted_at: null,
    };

    const first = addProductToCart([], baseProduct);
    expect(first.exceededStock).toBe(false);
    expect(first.items[0]?.sale_unit).toBe('pack');
    expect(first.items[0]?.quantity).toBe(25);
    expect(first.items[0]?.discount_type).toBe('percent');
    expect(first.items[0]?.discount_value).toBe(5);

    const second = addProductToCart(first.items, baseProduct);
    expect(second.items[0]?.quantity).toBe(50);

    const third = addProductToCart(second.items, baseProduct);
    expect(third.exceededStock).toBe(true);

    const blockedToggle = toggleCartItemSaleUnit(first.items, baseProduct, 'pcs');
    expect(blockedToggle.items[0]?.sale_unit).toBe('pack');

    const unitOnlyProduct: ProductRecord = { ...baseProduct, sale_mode: 'unit_only' };
    const unitFirst = addProductToCart([], unitOnlyProduct);
    expect(unitFirst.items[0]?.sale_unit).toBe('pcs');
    expect(unitFirst.items[0]?.quantity).toBe(1);
    const blockedPackToggle = toggleCartItemSaleUnit(unitFirst.items, unitOnlyProduct, 'pack');
    expect(blockedPackToggle.items[0]?.sale_unit).toBe('pcs');
  });

  it('memastikan UI Produk & Stok dan Kasir mengikuti arsitektur popover tanpa input grosir di form utama', () => {
    const productFormSrc = readProjectFile('src/features/products/ProductFormModal.tsx');
    expect(productFormSrc).not.toContain('name="wholesale_price"');
    expect(productFormSrc).not.toContain('name="wholesale_min_qty"');
    expect(productFormSrc).toContain('name="pack_size"');
    expect(productFormSrc).toContain('name="pack_price"');

    const mobileCardSrc = readProjectFile('src/features/products/ProductMobileCardList.tsx');
    const columnsSrc = readProjectFile('src/features/products/products.columns.tsx');
    for (const src of [mobileCardSrc, columnsSrc]) {
      expect(src).toContain("label: 'Penjualan Unit / Satuan'");
      expect(src).toContain("label: 'Atur Harga Grosir'");
    }

    const cartRowSrc = readProjectFile('src/features/pos/CartItemRow.tsx');
    expect(cartRowSrc).toContain('canToggleCartSaleUnit(product)');
    expect(cartRowSrc).toContain('showLockedModeBadge');
    expect(cartRowSrc).toContain('!isUnitOnly && packSize !== null && item.quantity >= packSize');

    const productCardSrc = readProjectFile('src/features/pos/ProductCard.tsx');
    expect(productCardSrc).toContain('isUnitOnly');
    expect(productCardSrc).toContain('!isUnitOnly && wholesaleEnabled');
    expect(productCardSrc).toContain('formatPackOnlyCartBadge');
  });

  it('menyelaraskan badge kemasan, jumlah item keranjang, rekonsiliasi draf, dan penguncian kelipatan kemasan', () => {
    expect(formatPackOnlyCartBadge(25, 25, 'kg')).toBe('1 karung');
    expect(formatPackOnlyCartBadge(50, 25, 'kg')).toBe('2 karung');
    expect(formatPackOnlyCartBadge(30, 25, 'kg')).toBe('1 karung + 5 kg');

    const packOnlyProduct: ProductRecord = {
      id: 'prod-beras-pack',
      sku: 'BRS-P',
      barcode: null,
      name: 'Beras Karung',
      category_id: null,
      price: 15000,
      base_unit: 'kg',
      pack_size: 25,
      pack_price: 350000,
      discount_percent: 5,
      sale_mode: 'pack_only',
      stock_on_hand: 100,
      low_stock_threshold: 10,
      is_active: true,
      version: 1,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      deleted_at: null,
    };

    const unitOnlyProduct: ProductRecord = {
      ...packOnlyProduct,
      id: 'prod-beras-unit',
      sku: 'BRS-U',
      name: 'Beras Ecer',
      sale_mode: 'unit_only',
    };

    const productMap = new Map<string, ProductRecord>([
      [packOnlyProduct.id, packOnlyProduct],
      [unitOnlyProduct.id, unitOnlyProduct],
    ]);

    // 1. Rekonsiliasi item usang: pcs -> pack_only (bulat ke atas kelipatan kemasan + diskon kemasan otomatis)
    //    dan pack -> unit_only (kembali ke pcs + lepas diskon kemasan otomatis produk)
    const staleItems = [
      {
        product_id: packOnlyProduct.id,
        quantity: 10,
        sale_unit: 'pcs' as const,
        discount_type: 'none' as const,
        discount_value: 0,
      },
      {
        product_id: unitOnlyProduct.id,
        quantity: 25,
        sale_unit: 'pack' as const,
        discount_type: 'percent' as const,
        discount_value: 5,
      },
    ];

    const reconciled = reconcileCartItemsWithSaleModes(staleItems, productMap);
    expect(reconciled.changedProductNames).toEqual(['Beras Karung', 'Beras Ecer']);
    expect(reconciled.items[0]).toMatchObject({
      sale_unit: 'pack',
      quantity: 25,
      discount_type: 'percent',
      discount_value: 5,
    });
    expect(reconciled.items[1]).toMatchObject({
      sale_unit: 'pcs',
      quantity: 25,
      discount_type: 'none',
      discount_value: 0,
    });

    // Idempoten: pemanggilan kedua tidak mengubah referensi array
    const secondPass = reconcileCartItemsWithSaleModes(reconciled.items, productMap);
    expect(secondPass.changedProductNames).toEqual([]);
    expect(secondPass.items).toBe(reconciled.items);

    // 2. Diskon manual Admin tetap terjaga saat beralih pack -> unit_only
    const manualDiscountPass = reconcileCartItemsWithSaleModes(
      [
        {
          product_id: unitOnlyProduct.id,
          quantity: 25,
          sale_unit: 'pack',
          discount_type: 'nominal',
          discount_value: 10000,
        },
      ],
      productMap,
    );
    expect(manualDiscountPass.items[0]).toMatchObject({
      sale_unit: 'pcs',
      discount_type: 'nominal',
      discount_value: 10000,
    });

    // 3. Penguncian input manual kelipatan kemasan untuk mode pack_only
    const lockedQty = updateCartItemQuantity(
      [{ product_id: packOnlyProduct.id, quantity: 25, sale_unit: 'pack', discount_type: 'none', discount_value: 0 }],
      packOnlyProduct,
      40,
    );
    expect(lockedQty.items[0]?.quantity).toBe(50);

    // 4. Hitung jumlah item ringkasan: 1 karung (25 kg) dihitung 1, bukan 25
    expect(
      computeCartDisplayItemCount(
        [
          { product_id: packOnlyProduct.id, quantity: 25, sale_unit: 'pack', discount_type: 'none', discount_value: 0 },
          { product_id: unitOnlyProduct.id, quantity: 2, sale_unit: 'pcs', discount_type: 'none', discount_value: 0 },
        ],
        productMap,
      ),
    ).toBe(3);
  });

  it('menolak transaksi offline yang melanggar sale_mode produk untuk item non-bundle', async () => {
    await db.session_meta.put({
      id: 'current',
      is_authenticated: true,
      last_user_id: 'admin-test',
      last_user_name: 'Admin Uji',
      last_user_role: 'admin',
      last_online_login_at: new Date().toISOString(),
      offline_session_max_days: 7,
      admin_pin_hash: '',
      admin_pin_salt: '',
      pin_failed_attempts: 0,
      pin_locked_until: null,
    });

    const packOnly = await createProduct(
      {
        sku: 'PCK-ONLY',
        barcode: null,
        name: 'Gula Karung',
        category_id: null,
        price: 16000,
        base_unit: 'kg',
        pack_size: 25,
        pack_price: 380000,
        initial_stock: 100,
        low_stock_threshold: 5,
        is_active: true,
        sale_mode: 'pack_only',
        actor_role: 'admin',
      },
      db,
    );

    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: packOnly.id, quantity: 5, saleUnit: 'pcs' }],
          paymentMethod: 'cash',
          amountReceived: 100000,
        },
        db,
      ),
    ).rejects.toThrow(/hanya dijual per karung/i);

    const unitOnly = await createProduct(
      {
        sku: 'UNT-ONLY',
        barcode: null,
        name: 'Gula Ecer',
        category_id: null,
        price: 16000,
        base_unit: 'kg',
        pack_size: 25,
        pack_price: 380000,
        initial_stock: 100,
        low_stock_threshold: 5,
        is_active: true,
        sale_mode: 'unit_only',
        actor_role: 'admin',
      },
      db,
    );

    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: unitOnly.id, quantity: 25, saleUnit: 'pack' }],
          paymentMethod: 'cash',
          amountReceived: 400000,
        },
        db,
      ),
    ).rejects.toThrow(/Satuan saja/i);

    const validPackTx = await completeOfflineTransaction(
      {
        items: [{ productId: packOnly.id, quantity: 25, saleUnit: 'pack' }],
        paymentMethod: 'cash',
        amountReceived: 400000,
      },
      db,
    );
    expect(validPackTx.transaction.grand_total).toBe(380000);
  });
});
