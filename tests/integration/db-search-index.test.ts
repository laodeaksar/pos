import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { exportLocalBackup } from '@/lib/db/backup.repo';
import { createPosDatabase, POS_DB_SCHEMA_VERSION, type PosDatabase } from '@/lib/db/database';
import {
  searchCustomerCreditsIndexed,
  searchJournalEntriesIndexed,
  searchMembersIndexed,
  searchProductsIndexed,
  searchSuppliersIndexed,
  searchTransactionIdsIndexed,
} from '@/lib/db/search.repo';

const openDbs: Array<{ close: () => void; delete: () => Promise<void> }> = [];

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop();
    if (!db) continue;
    db.close();
    await db.delete();
  }
});

function createIsolatedDb(suffix: string): PosDatabase {
  const db = createPosDatabase(`pos_search_idx_${suffix}_${Date.now()}_${Math.random()}`);
  openDbs.push(db);
  return db;
}

describe('Indeks kolom pencarian IndexedDB (Dexie v16) & query terindeks', () => {
  it('migrasi non-destruktif Dexie v15 -> v16 mengisi ulang search_terms tanpa menghapus transaksi/outbox lama', async () => {
    const dbName = `pos_upgrade_v15_v16_${Date.now()}_${Math.random()}`;
    const legacy = new Dexie(dbName);
    legacy.version(15).stores({
      categories: 'id, name, is_active, deleted_at, updated_at',
      products: 'id, &sku, barcode, name, category_id, is_active, deleted_at, updated_at',
      stock_movements:
        'id, product_id, transaction_id, purchase_id, reason, sync_status, created_at, [product_id+created_at]',
      transactions:
        'id, &receipt_number, cashier_id, status, payment_method, sync_status, created_at, member_id, credit_customer_id, shift_id, [sync_status+created_at], [cashier_id+created_at]',
      transaction_items: 'id, transaction_id, product_id',
      refunds: 'id, transaction_id, sync_status, created_at',
      outbox: 'id, &idempotency_key, entity_type, entity_id, status, created_at, [status+created_at]',
      settings: 'id',
      users_cache: 'id, role, is_active',
      session_meta: 'id',
      sync_state: 'id',
      sync_conflicts:
        'id, entity_type, entity_id, status, detected_at, [status+detected_at], [entity_type+entity_id+status]',
      audit_logs: 'id, action, entity_id, created_at',
      cart_draft: 'id',
      bundles: 'id, name, is_active, deleted_at, updated_at',
      members: 'id, name, phone, is_active, deleted_at, updated_at',
      point_ledger: 'id, member_id, transaction_id, refund_id, reason, sync_status, created_at',
      credit_customers: 'id, name, phone, is_active, deleted_at, updated_at',
      customer_credits:
        'id, customer_id, transaction_id, source, status, deleted_at, updated_at, created_at',
      credit_payments: 'id, credit_id, customer_id, kind, refund_id, sync_status, created_at',
      suppliers: 'id, name, phone, is_active, deleted_at, updated_at',
      supplier_purchases:
        'id, supplier_id, purchase_date, status, sync_status, updated_at, created_at',
      supplier_purchase_items: 'id, purchase_id, product_id',
      supplier_payments: 'id, purchase_id, supplier_id, kind, sync_status, created_at',
      cashier_shifts: 'id, cashier_id, status, sync_status, opened_at, updated_at, [cashier_id+status]',
      journal_entries:
        'id, entry_date, debit_account, credit_account, reversal_of_id, sync_status, created_at',
    });

    const now = '2026-12-28T08:00:00.000Z';
    await legacy.open();
    await legacy.table('products').put({
      id: 'prod-legacy-1',
      sku: 'SMB-099',
      barcode: '8991001000998',
      name: 'Minyak Goreng Kemasan 2L',
      category_id: null,
      price: 36000,
      stock_on_hand: 10,
      low_stock_threshold: 5,
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    await legacy.table('transactions').put({
      id: 'tx-legacy-1',
      receipt_number: 'POS-20261228-0001',
      cashier_id: 'admin-1',
      device_id: 'dev-1',
      status: 'completed',
      subtotal: 36000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 36000,
      payment_method: 'bank_transfer_manual',
      amount_received: 36000,
      change_amount: 0,
      payment_reference: 'BCA-778899',
      sync_status: 'pending',
      created_at: now,
      synced_at: null,
    });
    await legacy.table('outbox').put({
      id: 'outbox-legacy-1',
      entity_type: 'transaction',
      entity_id: 'tx-legacy-1',
      operation: 'create',
      payload: { id: 'tx-legacy-1' },
      idempotency_key: 'tx:tx-legacy-1',
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: now,
      status: 'pending',
    });
    legacy.close();

    const upgraded = createPosDatabase(dbName);
    openDbs.push(upgraded);
    await upgraded.open();

    expect(upgraded.verno).toBe(POS_DB_SCHEMA_VERSION);
    expect(await upgraded.outbox.count()).toBe(1);
    expect(await upgraded.transactions.count()).toBe(1);

    const legacyProd = await upgraded.products.get('prod-legacy-1');
    expect(legacyProd?.search_terms).toContain('gor');
    expect(legacyProd?.search_terms).toContain('998');

    // Pencarian terindeks langsung menemukan data hasil migrasi v15
    const foundProducts = await searchProductsIndexed('reng', {}, upgraded);
    expect(foundProducts.map((p) => p.id)).toEqual(['prod-legacy-1']);

    const foundTxIds = await searchTransactionIdsIndexed('778899', upgraded);
    expect(Array.from(foundTxIds)).toEqual(['tx-legacy-1']);
  });

  it('hook otomatis mengisi search_terms saat tulis/ubah dan tidak membocorkan search_terms ke outbox atau cadangan JSON', async () => {
    const db = createIsolatedDb('hooks_and_search');
    const now = '2026-12-28T09:00:00.000Z';

    await db.products.bulkPut([
      {
        id: 'p-1',
        sku: 'SMB-001',
        barcode: '8991001000011',
        name: 'Beras Ramos 5 kg',
        category_id: null,
        price: 72000,
        stock_on_hand: 20,
        low_stock_threshold: 5,
        is_active: true,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
      {
        id: 'p-2',
        sku: 'MNM-003',
        barcode: '8993001000039',
        name: 'Kopi Hitam Sachet',
        category_id: null,
        price: 2000,
        stock_on_hand: 30,
        low_stock_threshold: 5,
        is_active: true,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      },
    ]);

    // Update nama produk harus memperbarui indeks *search_terms otomatis
    await db.products.update('p-2', { name: 'Kopi Tubruk Robusta' });

    expect((await searchProductsIndexed('robusta', {}, db)).map((p) => p.id)).toEqual(['p-2']);
    expect((await searchProductsIndexed('sachet', {}, db))).toHaveLength(0);
    // Pencarian 2 huruf ("kg"), 1 huruf ("5"), dan akhir barcode ("0011")
    expect((await searchProductsIndexed('kg', {}, db)).map((p) => p.id)).toEqual(['p-1']);
    expect((await searchProductsIndexed('5', {}, db)).map((p) => p.id)).toEqual(['p-1']);
    expect((await searchProductsIndexed('0011', {}, db)).map((p) => p.id)).toEqual(['p-1']);

    // Transaksi + item transaksi
    await db.transactions.put({
      id: 'tx-1',
      receipt_number: 'TRX-20261228-0042',
      cashier_id: 'u-1',
      device_id: 'd-1',
      status: 'completed',
      subtotal: 72000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 72000,
      payment_method: 'qris_manual',
      amount_received: 72000,
      change_amount: 0,
      payment_reference: 'QRIS-REF-8812',
      sync_status: 'pending',
      created_at: now,
      synced_at: null,
    });
    await db.transaction_items.put({
      id: 'txi-1',
      transaction_id: 'tx-1',
      product_id: 'p-1',
      product_name_snapshot: 'Beras Ramos 5 kg',
      sku_snapshot: 'SMB-001',
      unit_price_snapshot: 72000,
      quantity: 1,
      discount_amount: 0,
      line_total: 72000,
    });

    expect(Array.from(await searchTransactionIdsIndexed('0042', db))).toEqual(['tx-1']);
    expect(Array.from(await searchTransactionIdsIndexed('8812', db))).toEqual(['tx-1']);
    expect(Array.from(await searchTransactionIdsIndexed('ramos', db))).toEqual(['tx-1']);
    expect(Array.from(await searchTransactionIdsIndexed('smb-001', db))).toEqual(['tx-1']);

    // Member, utang pelanggan, supplier, dan jurnal manual
    await db.members.put({
      id: 'm-1',
      name: 'Budi Santoso',
      phone: '0812-9876-5432',
      points: 120,
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    expect((await searchMembersIndexed('987654', {}, db)).map((m) => m.id)).toEqual(['m-1']);
    expect((await searchMembersIndexed('santoso', {}, db)).map((m) => m.id)).toEqual(['m-1']);

    await db.customer_credits.put({
      id: 'cr-1',
      customer_id: 'cc-1',
      customer_name_snapshot: 'Warung Pak Slamet',
      transaction_id: null,
      source: 'manual',
      principal_amount: 150000,
      outstanding_amount: 150000,
      status: 'unpaid',
      note: 'Ambil beras dan gula',
      created_by: 'u-1',
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    expect((await searchCustomerCreditsIndexed('slamet', db)).map((c) => c.id)).toEqual(['cr-1']);
    expect((await searchCustomerCreditsIndexed('gula', db)).map((c) => c.id)).toEqual(['cr-1']);

    await db.suppliers.put({
      id: 'sup-1',
      name: 'CV Sumber Pangan',
      phone: '0856-1122-3344',
      address: 'Pasar Induk Blok C',
      is_active: true,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    expect((await searchSuppliersIndexed('pangan', {}, db)).map((s) => s.id)).toEqual(['sup-1']);
    expect((await searchSuppliersIndexed('112233', {}, db)).map((s) => s.id)).toEqual(['sup-1']);

    await db.journal_entries.put({
      id: 'je-1',
      entry_date: '2026-12-28',
      debit_account: 'operating_expense',
      credit_account: 'cash',
      amount: 250000,
      description: 'Bayar tagihan listrik bulanan',
      reversal_of_id: null,
      created_by: 'u-1',
      created_at: now,
      sync_status: 'pending',
    });
    expect((await searchJournalEntriesIndexed('listrik', db)).map((j) => j.id)).toEqual(['je-1']);

    // Outbox tidak pernah menyimpan search_terms bahkan jika record yang dibaca dari DB dimasukkan ke payload
    const savedProd = await db.products.get('p-1');
    expect(savedProd?.search_terms?.length).toBeGreaterThan(0);
    await db.outbox.add({
      id: 'ob-1',
      entity_type: 'product',
      entity_id: 'p-1',
      operation: 'update',
      payload: { ...(savedProd as unknown as Record<string, unknown>) },
      idempotency_key: 'product:update:p-1:v1',
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: now,
      status: 'pending',
    });
    const storedOutbox = await db.outbox.get('ob-1');
    expect(storedOutbox).toBeDefined();
    expect('search_terms' in (storedOutbox?.payload ?? {})).toBe(false);

    // Ekspor cadangan JSON bersih dari field turunan lokal search_terms
    const backup = await exportLocalBackup({ actorRole: 'admin' }, db);
    expect(backup.jsonString).not.toContain('search_terms');
  });
});
