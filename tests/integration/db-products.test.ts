import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCategory, listActiveCategories, softDeleteCategory } from '@/lib/db/categories.repo';
import {
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { verifyAdminPin } from '@/lib/db/pin.repo';
import {
  adjustProductStock,
  createProduct,
  fillMissingPurchaseCost,
  fillMissingPurchaseCosts,
  listProducts,
  listStockMovementsByProduct,
  softDeleteProduct,
  updateProduct,
  updateProductBarcode,
  updateProductDiscount,
} from '@/lib/db/products.repo';
import { generateId } from '@/lib/ids';

const TEST_ADMIN_PIN = '246810';
const TEST_CASHIER_PIN = '135790';

describe('IndexedDB products, categories, stock ledger, and PIN security', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `pos_test_products_${generateId()}`;
    db = createPosDatabase(dbName);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: TEST_ADMIN_PIN,
      demoCashierPin: TEST_CASHIER_PIN,
    });
  });

  afterEach(async () => {
    await db.delete();
  });

  it('menyimpan produk baru, stok awal sebagai stock_movements, dan antrean outbox', async () => {
    const category = await createCategory('Bumbu Dapur', db);
    const product = await createProduct(
      {
        sku: 'BMB-001',
        barcode: '8999990001',
        name: 'Kecap Manis 275 ml',
        category_id: category.id,
        price: 14500,
        initial_stock: 10,
        low_stock_threshold: 5,
      },
      db,
    );

    const movements = await listStockMovementsByProduct(product.id, db);
    expect(movements).toHaveLength(1);
    expect(movements[0]?.reason).toBe('initial');
    expect(movements[0]?.delta).toBe(10);
    expect(movements[0]?.balance_after).toBe(10);

    const pendingOutbox = await db.outbox.where('status').equals('pending').toArray();
    expect(pendingOutbox.some((o) => o.entity_type === 'product' && o.entity_id === product.id)).toBe(
      true,
    );
    expect(pendingOutbox.some((o) => o.entity_type === 'stock_movement')).toBe(true);
  });

  it('mengisi harga beli yang masih kosong khusus Admin dan menolak menimpa yang sudah tercatat', async () => {
    const product = await createProduct(
      {
        sku: 'HPP-001',
        barcode: null,
        name: 'Tepung Terigu',
        category_id: null,
        price: 12_000,
        initial_stock: 7,
        low_stock_threshold: 5,
      },
      db,
    );
    expect(product.last_purchase_cost ?? null).toBeNull();

    await expect(
      fillMissingPurchaseCost(
        { product_id: product.id, purchase_cost: 9_000, actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/);

    const filled = await fillMissingPurchaseCost(
      { product_id: product.id, purchase_cost: 9_000, actor_role: 'admin' },
      db,
    );
    expect(filled.last_purchase_cost).toBe(9_000);
    expect(filled.stock_on_hand).toBe(7);
    expect(filled.version).toBe(product.version + 1);

    const audits = await db.audit_logs.where('entity_id').equals(product.id).toArray();
    expect(
      audits.some(
        (log) =>
          log.action === 'price_changed' &&
          log.metadata.kind === 'purchase_cost_filled' &&
          log.metadata.next_purchase_cost === 9_000,
      ),
    ).toBe(true);
    const pendingOutbox = await db.outbox.where('status').equals('pending').toArray();
    expect(
      pendingOutbox.some(
        (o) =>
          o.entity_type === 'product' &&
          o.entity_id === product.id &&
          o.idempotency_key === `product:update:${product.id}:v${filled.version}`,
      ),
    ).toBe(true);

    await expect(
      fillMissingPurchaseCost(
        { product_id: product.id, purchase_cost: 9_500, actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/sudah tercatat/);
  });

  it('mengisi banyak harga beli sekaligus secara atomik dan membatalkan seluruh batch bila satu produk gagal', async () => {
    const p1 = await createProduct(
      {
        sku: 'HPP-B1',
        barcode: null,
        name: 'Kopi Sachet',
        category_id: null,
        price: 2_500,
        initial_stock: 10,
        low_stock_threshold: 5,
      },
      db,
    );
    const p2 = await createProduct(
      {
        sku: 'HPP-B2',
        barcode: null,
        name: 'Teh Celup',
        category_id: null,
        price: 8_000,
        initial_stock: 6,
        low_stock_threshold: 5,
      },
      db,
    );
    const pAlreadyFilled = await createProduct(
      {
        sku: 'HPP-B3',
        barcode: null,
        name: 'Susu Kaleng',
        category_id: null,
        price: 15_000,
        initial_stock: 4,
        low_stock_threshold: 5,
      },
      db,
    );
    await fillMissingPurchaseCost(
      { product_id: pAlreadyFilled.id, purchase_cost: 11_000, actor_role: 'admin' },
      db,
    );

    // Kasir ditolak
    await expect(
      fillMissingPurchaseCosts(
        {
          items: [{ product_id: p1.id, purchase_cost: 1_800 }],
          actor_role: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/);

    // Batch berisi satu produk yang sudah terisi -> seluruh batch gagal (p1 tetap kosong)
    await expect(
      fillMissingPurchaseCosts(
        {
          items: [
            { product_id: p1.id, purchase_cost: 1_800 },
            { product_id: pAlreadyFilled.id, purchase_cost: 12_000 },
          ],
          actor_role: 'admin',
        },
        db,
      ),
    ).rejects.toThrow(/sudah tercatat/);

    const p1AfterRollback = await db.products.get(p1.id);
    expect(p1AfterRollback?.last_purchase_cost ?? null).toBeNull();

    // Batch valid menyimpan keduanya sekaligus dengan audit log + outbox masing-masing
    const saved = await fillMissingPurchaseCosts(
      {
        items: [
          { product_id: p1.id, purchase_cost: 1_800 },
          { product_id: p2.id, purchase_cost: 6_200 },
        ],
        actor_role: 'admin',
      },
      db,
    );
    expect(saved).toHaveLength(2);
    expect((await db.products.get(p1.id))?.last_purchase_cost).toBe(1_800);
    expect((await db.products.get(p2.id))?.last_purchase_cost).toBe(6_200);

    const auditsP1 = await db.audit_logs.where('entity_id').equals(p1.id).toArray();
    const auditsP2 = await db.audit_logs.where('entity_id').equals(p2.id).toArray();
    expect(auditsP1.some((a) => a.metadata.kind === 'purchase_cost_filled')).toBe(true);
    expect(auditsP2.some((a) => a.metadata.kind === 'purchase_cost_filled')).toBe(true);

    const pendingOutbox = await db.outbox.where('status').equals('pending').toArray();
    expect(pendingOutbox.some((o) => o.entity_id === p1.id && o.operation === 'update')).toBe(true);
    expect(pendingOutbox.some((o) => o.entity_id === p2.id && o.operation === 'update')).toBe(true);
  });

  it('mencatat penyesuaian stok manual ke stock_movements & audit_logs dan mencegah stok negatif', async () => {
    const products = await listProducts({ includeInactive: true }, db);
    const target = products.find((p) => p.sku === 'SMB-001')!;
    const beforeStock = target.stock_on_hand;

    const added = await adjustProductStock(
      { product_id: target.id, delta: 6, note: 'Barang masuk dari kulakan pagi' },
      db,
    );
    expect(added.product.stock_on_hand).toBe(beforeStock + 6);
    expect(added.movement.reason).toBe('adjustment');
    expect(added.movement.balance_after).toBe(beforeStock + 6);

    const audits = await db.audit_logs.where('entity_id').equals(target.id).toArray();
    expect(audits.some((a) => a.action === 'manual_stock_adjustment')).toBe(true);

    await expect(
      adjustProductStock(
        { product_id: target.id, delta: -(beforeStock + 20), note: 'Pengurangan berlebih' },
        db,
      ),
    ).rejects.toThrow(/negatif/i);
  });

  it('memakai soft delete untuk produk & kategori tanpa menghapus catatan lama', async () => {
    const cat = await createCategory('Kategori Sementara', db);
    const prod = await createProduct(
      {
        sku: 'TMP-001',
        name: 'Barang Sementara',
        category_id: cat.id,
        price: 5000,
        initial_stock: 2,
        low_stock_threshold: 5,
      },
      db,
    );

    await updateProduct(
      prod.id,
      {
        sku: prod.sku,
        name: 'Barang Diubah',
        category_id: cat.id,
        price: 6000,
        low_stock_threshold: 5,
        is_active: true,
      },
      db,
    );

    await softDeleteProduct(prod.id, db);
    await softDeleteCategory(cat.id, db);

    const activeProducts = await listProducts({ includeInactive: true }, db);
    expect(activeProducts.some((p) => p.id === prod.id)).toBe(false);

    const rawProduct = await db.products.get(prod.id);
    expect(rawProduct?.deleted_at).not.toBeNull();

    const activeCategories = await listActiveCategories(db);
    expect(activeCategories.some((c) => c.id === cat.id)).toBe(false);
  });

  it('tidak menyimpan PIN Admin sebagai teks biasa dan mengunci setelah 5 kali gagal', async () => {
    const session = await db.session_meta.get('current');
    expect(session).toBeDefined();
    expect(session?.admin_pin_hash).not.toBe(TEST_ADMIN_PIN);
    expect(session?.admin_pin_hash.includes(TEST_ADMIN_PIN)).toBe(false);

    const ok = await verifyAdminPin(TEST_ADMIN_PIN, db);
    expect(ok.valid).toBe(true);

    for (let i = 0; i < 4; i += 1) {
      const fail = await verifyAdminPin('000000', db);
      expect(fail.valid).toBe(false);
    }
    const fifth = await verifyAdminPin('000000', db);
    expect(fifth.valid).toBe(false);
    expect(fifth.lockedUntil).toBeTruthy();

    // Meski PIN benar, tetap terkunci sampai masa kunci selesai
    const lockedAttempt = await verifyAdminPin(TEST_ADMIN_PIN, db);
    expect(lockedAttempt.valid).toBe(false);
    expect(lockedAttempt.message).toMatch(/coba lagi/i);
  });

  it('mengatur & menghapus diskon pack secara atomik (audit log + outbox), menolak akun Kasir, dan menolak produk tanpa isi per pack > 1', async () => {
    const products = await listProducts({ includeInactive: true }, db);
    const target = products.find((p) => p.sku === 'SMB-001')!;

    // Kasir ditolak
    await expect(
      updateProductDiscount(
        { product_id: target.id, discount_percent: 10, actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/i);

    // Produk tanpa Isi per Pack > 1 ditolak
    await expect(
      updateProductDiscount(
        { product_id: target.id, discount_percent: 10, actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/Isi per Pack lebih dari 1/i);

    // Aktifkan isi per pack (12 pcs)
    const packedTarget = await updateProduct(
      target.id,
      {
        sku: target.sku,
        barcode: target.barcode,
        name: target.name,
        category_id: target.category_id,
        price: target.price,
        pack_size: 12,
        pack_price: 40000,
        low_stock_threshold: target.low_stock_threshold,
        is_active: target.is_active,
        actor_role: 'admin',
      },
      db,
    );
    const initialVersion = packedTarget.version;

    // Persentase di luar rentang 0-100 atau desimal ditolak
    await expect(
      updateProductDiscount(
        { product_id: target.id, discount_percent: 105, actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/0 sampai 100/i);
    await expect(
      updateProductDiscount(
        { product_id: target.id, discount_percent: 12.5, actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/0 sampai 100/i);

    // Admin mengatur diskon pack 15%
    const discounted = await updateProductDiscount(
      { product_id: target.id, discount_percent: 15, actor_role: 'admin' },
      db,
    );
    expect(discounted.discount_percent).toBe(15);
    expect(discounted.version).toBe(initialVersion + 1);

    const auditsAfterSet = await db.audit_logs.where('entity_id').equals(target.id).toArray();
    expect(
      auditsAfterSet.some(
        (a) => a.action === 'discount_applied' && a.metadata.next_discount_percent === 15,
      ),
    ).toBe(true);

    const outboxAfterSet = await db.outbox.where('entity_id').equals(target.id).toArray();
    expect(
      outboxAfterSet.some(
        (o) =>
          o.entity_type === 'product' &&
          o.operation === 'update' &&
          o.payload.discount_percent === 15,
      ),
    ).toBe(true);

    // Mengisi 0 menormalkan menjadi null (hapus diskon)
    const cleared = await updateProductDiscount(
      { product_id: target.id, discount_percent: 0, actor_role: 'admin' },
      db,
    );
    expect(cleared.discount_percent).toBeNull();
    expect(cleared.version).toBe(initialVersion + 2);

    // Menghapus pack_size saat diskon aktif otomatis mengosongkan discount_percent
    await updateProductDiscount(
      { product_id: target.id, discount_percent: 10, actor_role: 'admin' },
      db,
    );
    const unpacked = await updateProduct(
      target.id,
      {
        sku: target.sku,
        barcode: target.barcode,
        name: target.name,
        category_id: target.category_id,
        price: target.price,
        pack_size: null,
        pack_price: null,
        low_stock_threshold: target.low_stock_threshold,
        is_active: target.is_active,
        actor_role: 'admin',
      },
      db,
    );
    expect(unpacked.discount_percent).toBeNull();
  });

  it('menyimpan satuan dasar produk (beras kg) dan bawaan pcs untuk produk tanpa satuan', async () => {
    const beras = await createProduct(
      {
        sku: 'BRS-025',
        name: 'Beras Premium',
        category_id: null,
        price: 15000,
        base_unit: 'kg',
        pack_size: 25,
        pack_price: 350000,
        initial_stock: 100,
        low_stock_threshold: 25,
        actor_role: 'admin',
      },
      db,
    );
    expect(beras.base_unit).toBe('kg');
    expect(beras.pack_size).toBe(25);

    const pendingOutbox = await db.outbox.where('status').equals('pending').toArray();
    expect(
      pendingOutbox.some(
        (o) => o.entity_type === 'product' && o.entity_id === beras.id && o.payload.base_unit === 'kg',
      ),
    ).toBe(true);

    const telur = await createProduct(
      {
        sku: 'TLR-001',
        name: 'Telur Ayam',
        category_id: null,
        price: 2000,
        initial_stock: 30,
        low_stock_threshold: 10,
        actor_role: 'admin',
      },
      db,
    );
    expect(telur.base_unit).toBe('pcs');

    const updated = await updateProduct(
      telur.id,
      {
        sku: telur.sku,
        barcode: telur.barcode,
        name: telur.name,
        category_id: telur.category_id,
        price: telur.price,
        base_unit: 'butir',
        pack_size: 30,
        low_stock_threshold: telur.low_stock_threshold,
        is_active: telur.is_active,
        actor_role: 'admin',
      },
      db,
    );
    expect(updated.base_unit).toBe('butir');
  });

  it('mengatur dan menghapus barcode lewat updateProductBarcode serta mempertahankan barcode saat updateProduct tanpa field barcode', async () => {
    const prodA = await createProduct(
      {
        sku: 'BRC-001',
        barcode: null,
        name: 'Susu Kotak 250 ml',
        category_id: null,
        price: 6500,
        initial_stock: 15,
        low_stock_threshold: 5,
        actor_role: 'admin',
      },
      db,
    );
    const prodB = await createProduct(
      {
        sku: 'BRC-002',
        barcode: '8990000111222',
        name: 'Teh Botol 350 ml',
        category_id: null,
        price: 5000,
        initial_stock: 10,
        low_stock_threshold: 5,
        actor_role: 'admin',
      },
      db,
    );

    // Kasir ditolak
    await expect(
      updateProductBarcode(
        { product_id: prodA.id, barcode: '8990000999888', actor_role: 'cashier' },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/i);

    // Barcode duplikat milik produk aktif lain ditolak
    await expect(
      updateProductBarcode(
        { product_id: prodA.id, barcode: '8990000111222', actor_role: 'admin' },
        db,
      ),
    ).rejects.toThrow(/sudah digunakan/i);

    // Simpan barcode baru secara atomik beserta outbox
    const withBarcode = await updateProductBarcode(
      { product_id: prodA.id, barcode: ' 8990000999888 ', actor_role: 'admin' },
      db,
    );
    expect(withBarcode.barcode).toBe('8990000999888');
    expect(withBarcode.version).toBe(prodA.version + 1);

    const outboxAfterBarcode = await db.outbox.where('entity_id').equals(prodA.id).toArray();
    expect(
      outboxAfterBarcode.some(
        (o) =>
          o.entity_type === 'product' &&
          o.operation === 'update' &&
          o.payload.barcode === '8990000999888',
      ),
    ).toBe(true);

    // Mengubah data produk lewat updateProduct tanpa field barcode tidak menghapus barcode yang sudah tersimpan
    const updatedWithoutBarcode = await updateProduct(
      prodA.id,
      {
        sku: withBarcode.sku,
        name: 'Susu Kotak Cokelat 250 ml',
        category_id: withBarcode.category_id,
        price: 7000,
        low_stock_threshold: withBarcode.low_stock_threshold,
        is_active: withBarcode.is_active,
        actor_role: 'admin',
      },
      db,
    );
    expect(updatedWithoutBarcode.barcode).toBe('8990000999888');
    expect(updatedWithoutBarcode.name).toBe('Susu Kotak Cokelat 250 ml');

    // Mengosongkan barcode menyetelnya kembali menjadi null
    const cleared = await updateProductBarcode(
      { product_id: prodA.id, barcode: '   ', actor_role: 'admin' },
      db,
    );
    expect(cleared.barcode).toBeNull();
    expect(prodB.barcode).toBe('8990000111222');
  });
});
