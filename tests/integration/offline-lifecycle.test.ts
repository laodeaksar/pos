import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCartDraft, saveCartDraft } from '@/lib/db/cart.repo';
import {
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import {
  completeOfflineTransaction,
  getSyncStateSummary,
  listRecentTransactions,
} from '@/lib/db/transactions.repo';
import { generateId } from '@/lib/ids';

describe('Tahap 3 — Siklus penuh transaksi offline & buka ulang aplikasi PWA', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `pos_test_pwa_offline_${generateId()}`;
    db = createPosDatabase(dbName);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
  });

  afterEach(async () => {
    await db.delete();
  });

  it('mempertahankan 3 transaksi offline (Tunai, Transfer Manual, QRIS Manual), stok, antrean outbox berurutan, dan keranjang tertunda setelah browser ditutup dan dibuka kembali', async () => {
    const products = await listProducts({ includeInactive: false }, db);
    const beras = products.find((p) => p.sku === 'SMB-001')!; // Rp72.000, stok 24
    const teh = products.find((p) => p.sku === 'MNM-002')!; // Rp5.500, stok 20

    // 1. Transaksi offline Tunai
    const txCash = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
      },
      db,
    );

    // 2. Transaksi offline Transfer Manual
    const txTransfer = await completeOfflineTransaction(
      {
        items: [{ productId: teh.id, quantity: 4 }],
        paymentMethod: 'bank_transfer_manual',
        paymentProofChecked: true,
        paymentReference: 'BRI-4412',
      },
      db,
    );

    // 3. Transaksi offline QRIS Manual
    const txQris = await completeOfflineTransaction(
      {
        items: [
          { productId: beras.id, quantity: 2 },
          { productId: teh.id, quantity: 2 },
        ],
        paymentMethod: 'qris_manual',
        paymentProofChecked: true,
        paymentReference: 'QRIS-7789',
      },
      db,
    );

    // 4. Tinggalkan keranjang yang belum selesai sebelum browser ditutup
    await saveCartDraft(
      {
        items: [{ product_id: teh.id, quantity: 3, discount_type: 'none', discount_value: 0 }],
        transaction_discount_type: 'none',
        transaction_discount_value: 0,
        discount_reason: '',
      },
      db,
    );

    // Simulasi browser/PWA ditutup penuh dan dibuka kembali tanpa internet
    db.close();
    const reopened = createPosDatabase(dbName);
    await reopened.open();

    try {
      const recent = await listRecentTransactions(10, reopened);
      expect(recent).toHaveLength(3);
      expect(recent.every((t) => t.sync_status === 'pending')).toBe(true);

      // Verifikasi stok akhir kumulatif: Beras 24 - 1 - 2 = 21; Teh 20 - 4 - 2 = 14
      const berasAfter = await reopened.products.get(beras.id);
      const tehAfter = await reopened.products.get(teh.id);
      expect(berasAfter?.stock_on_hand).toBe(21);
      expect(tehAfter?.stock_on_hand).toBe(14);

      // Verifikasi outbox memiliki 3 entri transaksi unik berurutan dari yang paling lama
      const outboxRows = await reopened.outbox.orderBy('created_at').toArray();
      const txOutbox = outboxRows.filter((o) => o.entity_type === 'transaction');
      expect(txOutbox).toHaveLength(3);
      expect(txOutbox.map((o) => o.idempotency_key)).toEqual([
        txCash.transaction.id,
        txTransfer.transaction.id,
        txQris.transaction.id,
      ]);

      const syncSummary = await getSyncStateSummary(reopened);
      expect(syncSummary.pending_count).toBe(31); // 28 bootstrap + 3 transaksi

      // Verifikasi keranjang yang belum dibayar tetap aman setelah buka ulang PWA
      const restoredDraft = await loadCartDraft(reopened);
      expect(restoredDraft?.items).toHaveLength(1);
      expect(restoredDraft?.items[0]?.product_id).toBe(teh.id);
      expect(restoredDraft?.items[0]?.quantity).toBe(3);
    } finally {
      reopened.close();
      db = createPosDatabase(dbName);
    }
  });
});
