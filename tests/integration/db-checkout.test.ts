import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { saveCartDraft } from '@/lib/db/cart.repo';
import {
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { listProducts, updateProduct } from '@/lib/db/products.repo';
import {
  completeOfflineTransaction,
  getTransactionDetail,
} from '@/lib/db/transactions.repo';
import { verifyTransactionTotalsOnServer } from '@/features/sync/sync.types';
import { generateId } from '@/lib/ids';

describe('IndexedDB atomic offline checkout & browser reopen persistence', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `pos_test_checkout_${generateId()}`;
    db = createPosDatabase(dbName);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
  });

  afterEach(async () => {
    await db.delete();
  });

  it('menyimpan transaksi tunai, item snapshot, pengurangan stok, movement, dan outbox secara atomik lalu tetap ada setelah DB ditutup dan dibuka kembali', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const minyak = products.find((p) => p.sku === 'SMB-002')!; // Rp18.500, stok 18
    const mie = products.find((p) => p.sku === 'MKN-001')!; // Rp3.500, stok 48

    await saveCartDraft(
      {
        items: [
          { product_id: minyak.id, quantity: 2, discount_type: 'none', discount_value: 0 },
          { product_id: mie.id, quantity: 3, discount_type: 'none', discount_value: 0 },
        ],
        transaction_discount_type: 'none',
        transaction_discount_value: 0,
        discount_reason: '',
      },
      db,
    );

    // Total = (2 * 18.500) + (3 * 3.500) = 37.000 + 10.500 = 47.500
    const completed = await completeOfflineTransaction(
      {
        items: [
          { productId: minyak.id, quantity: 2 },
          { productId: mie.id, quantity: 3 },
        ],
        paymentMethod: 'cash',
        amountReceived: 50000,
      },
      db,
    );

    expect(completed.transaction.grand_total).toBe(47500);
    expect(completed.transaction.amount_received).toBe(50000);
    expect(completed.transaction.change_amount).toBe(2500);
    expect(completed.transaction.sync_status).toBe('pending');
    expect(completed.items).toHaveLength(2);
    expect(completed.movements).toHaveLength(2);

    // Ubah harga produk setelah transaksi — snapshot riwayat transaksi lama TIDAK boleh berubah
    await updateProduct(
      minyak.id,
      {
        sku: minyak.sku,
        barcode: minyak.barcode,
        name: 'Minyak Goreng 1 L (Harga Baru)',
        category_id: minyak.category_id,
        price: 22000,
        low_stock_threshold: minyak.low_stock_threshold,
        is_active: true,
      },
      db,
    );

    // Simulasi menutup dan membuka kembali browser / IndexedDB
    db.close();
    const reopenedDb = createPosDatabase(dbName);
    await reopenedDb.open();

    try {
      const persistedDetail = await getTransactionDetail(completed.transaction.id, reopenedDb);
      expect(persistedDetail).not.toBeNull();
      expect(persistedDetail!.transaction.grand_total).toBe(47500);
      expect(persistedDetail!.transaction.sync_status).toBe('pending');

      const minyakSnapshot = persistedDetail!.items.find((i) => i.product_id === minyak.id);
      expect(minyakSnapshot?.product_name_snapshot).toBe('Minyak Goreng 1 L');
      expect(minyakSnapshot?.unit_price_snapshot).toBe(18500);

      const persistedMinyak = await reopenedDb.products.get(minyak.id);
      const persistedMie = await reopenedDb.products.get(mie.id);
      expect(persistedMinyak?.stock_on_hand).toBe(16); // 18 - 2
      expect(persistedMie?.stock_on_hand).toBe(45); // 48 - 3

      const outboxEntry = await reopenedDb.outbox
        .where('idempotency_key')
        .equals(completed.transaction.id)
        .first();
      expect(outboxEntry?.status).toBe('pending');
      expect(outboxEntry?.entity_type).toBe('transaction');

      const draft = await reopenedDb.cart_draft.get('active');
      expect(draft).toBeUndefined();
    } finally {
      reopenedDb.close();
      db = createPosDatabase(dbName);
    }
  });

  it('mendukung pembayaran Transfer Bank Manual dan QRIS Manual dengan konfirmasi bukti wajib', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const gula = products.find((p) => p.sku === 'SMB-003')!; // Rp17.500, stok 15

    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: gula.id, quantity: 1 }],
          paymentMethod: 'qris_manual',
          paymentProofChecked: false,
        },
        db,
      ),
    ).rejects.toThrow(/bukti pembayaran/i);

    const qrisResult = await completeOfflineTransaction(
      {
        items: [{ productId: gula.id, quantity: 1 }],
        paymentMethod: 'qris_manual',
        paymentProofChecked: true,
        paymentReference: 'QRIS-9981',
      },
      db,
    );
    expect(qrisResult.transaction.payment_method).toBe('qris_manual');
    expect(qrisResult.transaction.amount_received).toBe(17500);
    expect(qrisResult.transaction.change_amount).toBe(0);
    expect(qrisResult.transaction.payment_reference).toBe('QRIS-9981');

    const transferResult = await completeOfflineTransaction(
      {
        items: [{ productId: gula.id, quantity: 2 }],
        paymentMethod: 'bank_transfer_manual',
        paymentProofChecked: true,
        paymentReference: 'BCA a.n. Siti',
      },
      db,
    );
    expect(transferResult.transaction.payment_method).toBe('bank_transfer_manual');
    expect(transferResult.transaction.grand_total).toBe(35000);
    expect(transferResult.transaction.change_amount).toBe(0);

    const updatedGula = await db.products.get(gula.id);
    expect(updatedGula?.stock_on_hand).toBe(12); // 15 - 1 - 2
  });

  it('membatalkan seluruh transaksi bila stok tidak cukup tanpa mengubah data apa pun', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const garam = products.find((p) => p.sku === 'SMB-005')!; // stok 0
    const air = products.find((p) => p.sku === 'MNM-001')!; // stok 30

    const txCountBefore = await db.transactions.count();
    const outboxCountBefore = await db.outbox.count();

    await expect(
      completeOfflineTransaction(
        {
          items: [
            { productId: air.id, quantity: 2 },
            { productId: garam.id, quantity: 1 },
          ],
          paymentMethod: 'cash',
          amountReceived: 20000,
        },
        db,
      ),
    ).rejects.toThrow(/stok tidak cukup/i);

    // Pastikan rollback sempurna: stok air TIDAK ikut berkurang, tidak ada transaksi atau outbox tersisa
    const airAfter = await db.products.get(air.id);
    expect(airAfter?.stock_on_hand).toBe(30);
    expect(await db.transactions.count()).toBe(txCountBefore);
    expect(await db.outbox.count()).toBe(outboxCountBefore);
  });

  it('mengizinkan override stok dengan persetujuan Admin dan alasan wajib serta mencatat audit log', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const garam = products.find((p) => p.sku === 'SMB-005')!; // stok 0

    const result = await completeOfflineTransaction(
      {
        items: [{ productId: garam.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 5000,
        stockOverrideApproved: true,
        stockOverrideReason: 'Barang baru datang dari agen belum sempat input',
        stockOverrideProductIds: [garam.id],
      },
      db,
    );

    expect(result.movements[0]?.reason).toBe('override_sale');
    expect(result.movements[0]?.balance_after).toBe(-1);

    const audits = await db.audit_logs.where('entity_id').equals(result.transaction.id).toArray();
    expect(audits.some((a) => a.action === 'stock_override')).toBe(true);
  });

  it('override satu produk tidak membuka produk lain yang juga melewati stok', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const garam = products.find((p) => p.sku === 'SMB-005')!; // stok 0
    const air = products.find((p) => p.sku === 'SMB-004')!;

    await expect(
      completeOfflineTransaction(
        {
          items: [
            { productId: garam.id, quantity: 1 },
            { productId: air.id, quantity: 999 },
          ],
          paymentMethod: 'cash',
          amountReceived: 9999999,
          stockOverrideApproved: true,
          stockOverrideReason: 'Hanya garam yang disetujui',
          stockOverrideProductIds: [garam.id],
        },
        db,
      ),
    ).rejects.toThrow(/stok tidak cukup/i);
  });

  it('menyimpan penjualan mode pack dengan harga khusus pack, mengurangi stok dalam pcs, dan lolos verifikasi total server', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const mie = products.find((p) => p.sku === 'MKN-001')!; // Rp3.500, stok 48

    await updateProduct(
      mie.id,
      {
        sku: mie.sku,
        barcode: mie.barcode,
        name: mie.name,
        category_id: mie.category_id,
        price: 3500,
        pack_size: 12,
        pack_price: 40000,
        low_stock_threshold: mie.low_stock_threshold,
        is_active: true,
      },
      db,
    );

    // 2 pack = 24 pcs, harga khusus Rp40.000/pack => total Rp80.000
    const completed = await completeOfflineTransaction(
      {
        items: [{ productId: mie.id, quantity: 24, saleUnit: 'pack' }],
        paymentMethod: 'cash',
        amountReceived: 100000,
      },
      db,
    );

    expect(completed.transaction.subtotal).toBe(80000);
    expect(completed.transaction.grand_total).toBe(80000);
    expect(completed.transaction.change_amount).toBe(20000);
    expect(completed.items[0]?.sale_unit).toBe('pack');
    expect(completed.items[0]?.pack_size_snapshot).toBe(12);
    expect(completed.items[0]?.pack_price_snapshot).toBe(40000);
    expect(completed.items[0]?.quantity).toBe(24);
    expect(completed.movements[0]?.delta).toBe(-24);

    const updatedMie = await db.products.get(mie.id);
    expect(updatedMie?.stock_on_hand).toBe(24); // 48 - 24

    // Lolos verifikasi total server untuk mode pack
    const serverCheck = verifyTransactionTotalsOnServer({
      transaction: completed.transaction,
      items: completed.items,
      stock_movements: completed.movements.map((m) => ({
        ...m,
        reason: m.reason as 'sale',
      })),
    });
    expect(serverCheck.ok).toBe(true);

    // Gagal jika jumlah mode pack bukan kelipatan isi pack
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: mie.id, quantity: 10, saleUnit: 'pack' }],
          paymentMethod: 'cash',
          amountReceived: 50000,
        },
        db,
      ),
    ).rejects.toThrow(/kelipatan isi per pack/i);
  });

  it('mengizinkan diskon pack resmi produk tanpa PIN Admin saat mode pack, tetapi menolak diskon pada mode pcs tanpa otorisasi Admin', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const mie = products.find((p) => p.sku === 'MKN-001')!; // Rp3.500, stok 48

    await updateProduct(
      mie.id,
      {
        sku: mie.sku,
        barcode: mie.barcode,
        name: mie.name,
        category_id: mie.category_id,
        price: 3500,
        pack_size: 12,
        pack_price: 40000,
        discount_percent: 10,
        low_stock_threshold: mie.low_stock_threshold,
        is_active: true,
      },
      db,
    );

    // Diskon pada mode pcs tetap ditolak tanpa otorisasi Admin
    await expect(
      completeOfflineTransaction(
        {
          items: [
            {
              productId: mie.id,
              quantity: 2,
              saleUnit: 'pcs',
              discountType: 'percent',
              discountValue: 10,
            },
          ],
          paymentMethod: 'cash',
          amountReceived: 10000,
          discountAuthorizedByAdmin: false,
        },
        db,
      ),
    ).rejects.toThrow(/hanya dapat diberikan oleh Admin/i);

    // Diskon pack resmi 10% pada mode pack berhasil tanpa PIN Admin (Rp40.000 - Rp4.000 = Rp36.000)
    const completed = await completeOfflineTransaction(
      {
        items: [
          {
            productId: mie.id,
            quantity: 12,
            saleUnit: 'pack',
            discountType: 'percent',
            discountValue: 10,
          },
        ],
        paymentMethod: 'cash',
        amountReceived: 50000,
        discountAuthorizedByAdmin: false,
      },
      db,
    );

    expect(completed.transaction.subtotal).toBe(40000);
    expect(completed.transaction.discount_total).toBe(4000);
    expect(completed.transaction.grand_total).toBe(36000);
    expect(completed.transaction.change_amount).toBe(14000);
  });
});
