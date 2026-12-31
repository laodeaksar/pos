import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { parseAndValidateBackupJson, type BackupPayload } from '@/features/settings/backup.schema';
import { exportLocalBackup, restoreLocalBackup } from '@/lib/db/backup.repo';
import {
  createPosDatabase,
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  ensureInitialLocalData,
} from '@/lib/db/database';
import { updateProduct } from '@/lib/db/products.repo';
import { completeOfflineTransaction, getSyncStateSummary } from '@/lib/db/transactions.repo';

describe('Integrasi Cadangan & Pemulihan Lokal JSON (Tahap 7)', () => {
  it('mengekspor seluruh data usaha Admin tanpa menyertakan PIN hash, salt, kata sandi, atau token', async () => {
    const db = createPosDatabase(`test-backup-export-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });

    const product = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 2 }],
        paymentMethod: 'cash',
        amountReceived: 150000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
        deviceId: 'dev-backup-1',
      },
      db,
    );

    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);

    expect(exported.payload.format).toBe('pos-kasir-offline-backup');
    expect(exported.payload.schema_version).toBe(1);
    expect(exported.summary.transactionsCount).toBe(1);
    expect(exported.summary.unsyncedOutboxCount).toBe(29); // 28 antrean bootstrap Fase 3 + 1 transaksi
    expect(exported.summary.productsCount).toBeGreaterThanOrEqual(10);

    // Pastikan tidak ada rahasia / PIN hash / salt / token bocor ke JSON
    expect(exported.jsonString).not.toContain('pin_hash');
    expect(exported.jsonString).not.toContain('pin_salt');
    expect(exported.jsonString).not.toContain('admin_pin_hash');
    expect(exported.jsonString).not.toContain('service_role');
    expect(exported.jsonString).not.toContain('accessToken');

    // File JSON hasil ekspor lulus validasi ketat
    const reparsed = parseAndValidateBackupJson(exported.jsonString);
    expect(reparsed.ok).toBe(true);

    await db.delete();
  });

  it('menolak Kasir yang mencoba mengunduh atau memulihkan cadangan data', async () => {
    const db = createPosDatabase(`test-backup-rbac-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });

    await expect(exportLocalBackup({ actorRole: 'cashier' }, db)).rejects.toThrow(/Akses ditolak/i);

    const adminExport = await exportLocalBackup({ actorRole: 'admin' }, db);
    await expect(
      restoreLocalBackup(
        {
          payload: adminExport.payload,
          actorId: DEFAULT_LOCAL_CASHIER_ID,
          actorRole: 'cashier',
        },
        db,
      ),
    ).rejects.toThrow(/Akses ditolak/i);

    await db.delete();
  });

  it('memulihkan data secara atomik, menjaga akun & PIN tetap utuh, mereset kursor sync, dan mencatat audit log', async () => {
    const db = createPosDatabase(`test-backup-restore-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });

    const beras = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    const originalPrice = beras.price;

    // Buat 1 transaksi sebelum backup
    const firstTx = await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: 100000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
        deviceId: 'dev-restore',
      },
      db,
    );

    const snapshot = await exportLocalBackup({ actorRole: 'admin' }, db);
    const originalUsersCount = await db.users_cache.count();
    const originalSession = await db.session_meta.get('current');

    // Ubah data setelah backup: ubah harga, buat transaksi ke-2, dan isi server_cursor
    await updateProduct(
      beras.id,
      {
        sku: beras.sku,
        barcode: beras.barcode,
        name: beras.name,
        category_id: beras.category_id,
        price: 99000,
        low_stock_threshold: beras.low_stock_threshold,
        is_active: true,
      },
      db,
    );
    await completeOfflineTransaction(
      {
        items: [{ productId: beras.id, quantity: 3 }],
        paymentMethod: 'cash',
        amountReceived: 300000,
        cashierId: DEFAULT_LOCAL_CASHIER_ID,
        deviceId: 'dev-restore',
      },
      db,
    );
    await db.sync_state.update('current', { server_cursor: '2026-12-17T10:00:00.000Z' });

    expect(await db.transactions.count()).toBe(2);
    expect((await db.products.get(beras.id))?.price).toBe(99000);

    // Pulihkan dari snapshot awal
    const restoreRes = await restoreLocalBackup(
      {
        payload: snapshot.payload,
        actorId: DEFAULT_LOCAL_ADMIN_ID,
        actorRole: 'admin',
        sourceFilename: snapshot.filename,
      },
      db,
    );

    expect(restoreRes.summary.transactionsCount).toBe(1);
    expect(restoreRes.pendingSyncCount).toBe(29);

    // Data usaha kembali persis seperti saat snapshot dibuat
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.get(firstTx.transaction.id))?.receipt_number).toBe(
      firstTx.transaction.receipt_number,
    );
    expect((await db.products.get(beras.id))?.price).toBe(originalPrice);
    expect((await db.products.get(beras.id))?.stock_on_hand).toBe(23); // 24 - 1

    // Akun & PIN perangkat tetap aman tidak terhapus
    expect(await db.users_cache.count()).toBe(originalUsersCount);
    expect((await db.session_meta.get('current'))?.admin_pin_hash).toBe(
      originalSession?.admin_pin_hash,
    );

    // Kursor sinkronisasi direset dan jumlah pending akurat
    const syncState = await getSyncStateSummary(db);
    expect(syncState.server_cursor).toBeNull();
    expect(syncState.pending_count).toBe(29); // antrean bootstrap + transaksi ikut dipulihkan

    // Audit log backup_restored tercatat
    const restoreLogs = await db.audit_logs.where('action').equals('backup_restored').toArray();
    expect(restoreLogs).toHaveLength(1);
    expect(restoreLogs[0]?.actor_id).toBe(DEFAULT_LOCAL_ADMIN_ID);

    await db.delete();
  });

  it('tidak merusak data lokal bila payload pemulihan tidak valid', async () => {
    const db = createPosDatabase(`test-backup-invalid-guard-${Math.random()}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
    const initialCount = await db.products.count();

    await expect(
      restoreLocalBackup(
        {
          payload: { format: 'wrong' } as unknown as BackupPayload,
          actorRole: 'admin',
        },
        db,
      ),
    ).rejects.toThrow();

    expect(await db.products.count()).toBe(initialCount);
    await db.delete();
  });

  it('mempertahankan kemasan, diskon, mode jual produk dan snapshot satuan/kemasan item transaksi saat backup-restore', async () => {
    const db = createPosDatabase(`test-backup-pack-snapshots-${Math.random()}`);
    await ensureInitialLocalData(db, {
      seedDemoData: true,
      demoAdminPin: '246810',
      demoCashierPin: '135790',
    });

    const beras = (await db.products.toArray()).find((p) => p.sku === 'SMB-001')!;
    const configured = {
      ...beras,
      base_unit: 'kg' as const,
      pack_size: 10,
      pack_price: 600000,
      sale_mode: 'pack_only' as const,
      discount_percent: 5,
      stock_on_hand: 30,
      version: beras.version + 1,
    };
    await db.products.put(configured);

    const tx = await completeOfflineTransaction(
      {
        items: [{ productId: configured.id, quantity: 10, saleUnit: 'pack' }],
        paymentMethod: 'cash',
        amountReceived: 600000,
        deviceId: 'device-backup-test',
        cashierId: DEFAULT_LOCAL_ADMIN_ID,
      },
      db,
    );

    const exported = await exportLocalBackup({ actorRole: 'admin' }, db);
    await db.products.put({
      ...configured,
      pack_size: null,
      pack_price: null,
      sale_mode: 'unit_only',
      discount_percent: null,
    });
    await db.transaction_items.clear();

    await restoreLocalBackup(
      {
        payload: exported.payload,
        sourceFilename: exported.filename,
        actorId: DEFAULT_LOCAL_ADMIN_ID,
        actorRole: 'admin',
      },
      db,
    );

    const restoredProduct = await db.products.get(configured.id);
    expect(restoredProduct?.base_unit).toBe('kg');
    expect(restoredProduct?.pack_size).toBe(10);
    expect(restoredProduct?.pack_price).toBe(600000);
    expect(restoredProduct?.sale_mode).toBe('pack_only');
    expect(restoredProduct?.discount_percent).toBe(5);

    const restoredItems = await db.transaction_items
      .where('transaction_id')
      .equals(tx.transaction.id)
      .toArray();
    expect(restoredItems).toHaveLength(1);
    expect(restoredItems[0]?.sale_unit).toBe('pack');
    expect(restoredItems[0]?.base_unit_snapshot).toBe('kg');
    expect(restoredItems[0]?.pack_size_snapshot).toBe(10);
    expect(restoredItems[0]?.pack_price_snapshot).toBe(600000);

    await db.delete();
  });
});
