import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPosDatabase, type PosDatabase } from '@/lib/db/database';
import { touchSessionUnlockedAt } from '@/lib/db/auth.repo';
import { getActiveCreditByTransactionId } from '@/lib/db/credits.repo';
import { loadLocalAccountingSnapshot } from '@/lib/db/journal.repo';
import { listProducts } from '@/lib/db/products.repo';
import { listOpenSyncConflicts } from '@/lib/db/sync.repo';
import { buildReceiptShareText } from '@/features/pos/receipt.logic';
import { formatAccountingDeltaSummary } from '@/features/accounting/accounting.columns';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Konsistensi lintas aplikasi', () => {
  const openDbs: PosDatabase[] = [];

  afterEach(async () => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) {
        db.close();
        await db.delete();
      }
    }
  });

  it('teks struk memakai label wadah kemasan dinamis (karung/rak/jerigen)', () => {
    const text = buildReceiptShareText(
      {
        transaction: {
          id: 'tx-1',
          receipt_number: 'STR-20261228-0001',
          cashier_id: 'user-1',
          device_id: 'dev-1',
          status: 'completed',
          subtotal: 700000,
          discount_total: 0,
          tax_total: 0,
          grand_total: 700000,
          payment_method: 'cash',
          payment_reference: null,
          amount_received: 700000,
          change_amount: 0,
          created_at: '2026-12-28T03:00:00.000Z',
          synced_at: null,
          sync_status: 'pending',
        },
        items: [
          {
            id: 'item-1',
            transaction_id: 'tx-1',
            product_id: 'prod-1',
            product_name_snapshot: 'Beras Pandan Wangi',
            sku_snapshot: 'BRS-01',
            unit_price_snapshot: 15000,
            quantity: 50,
            sale_unit: 'pack',
            base_unit_snapshot: 'kg',
            pack_size_snapshot: 25,
            pack_price_snapshot: 350000,
            price_type: 'wholesale',
            discount_amount: 0,
            line_total: 700000,
          },
        ],
        movements: [],
        refunds: [],
      },
      {
        id: 'default',
        store_name: 'Toko Sembako Jaya',
        store_address: 'Jl. Pasar No. 1',
        store_phone: '08123456789',
        receipt_footer: 'Terima kasih',
        tax_enabled: false,
        tax_rate_percent: 0,
        receipt_width_mm: 58,
        default_low_stock_threshold: 5,
        feature_flags: {},
        version: 1,
        updated_at: '2026-12-28T00:00:00.000Z',
      },
    );

    expect(text).toContain('2 karung (50 kg)');
    expect(text).not.toContain('2 pack (50 kg)');
  });

  it('formatAccountingDeltaSummary menghitung arah dan nada selisih secara konsisten', () => {
    expect(
      formatAccountingDeltaSummary({
        key: 'netSales',
        label: 'Penjualan Bersih',
        current: 150000,
        previous: 100000,
        delta: 50000,
        deltaPct: 50,
        favorableDirection: 'up',
      }),
    ).toEqual({ text: 'Naik (+50,0%)', tone: 'positive' });

    expect(
      formatAccountingDeltaSummary({
        key: 'cogs',
        label: 'HPP',
        current: 120000,
        previous: 100000,
        delta: 20000,
        deltaPct: 20,
        favorableDirection: 'down',
      }),
    ).toEqual({ text: 'Naik (+20,0%)', tone: 'negative' });

    expect(
      formatAccountingDeltaSummary({
        key: 'netProfit',
        label: 'Laba Bersih',
        current: 100000,
        previous: 100000,
        delta: 0,
        deltaPct: 0,
        favorableDirection: 'up',
      }),
    ).toEqual({ text: 'Tetap (0%)', tone: 'neutral' });
  });

  it('repository helper baru mendukung includeDeleted, accounting snapshot, conflict, credit, dan session touch', async () => {
    const db = createPosDatabase(`pos_consistency_${Date.now()}_${Math.random()}`);
    openDbs.push(db);
    await db.open();

    const now = '2026-12-28T05:00:00.000Z';
    await db.products.bulkPut([
      {
        id: 'p-active',
        sku: 'SKU-1',
        barcode: null,
        name: 'Gula Pasir',
        category_id: null,
        price: 16000,
        base_unit: 'kg',
        stock_on_hand: 10,
        low_stock_threshold: 5,
        is_active: true,
        deleted_at: null,
        version: 1,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'p-deleted',
        sku: 'SKU-2',
        barcode: null,
        name: 'Produk Lama',
        category_id: null,
        price: 10000,
        base_unit: 'pcs',
        stock_on_hand: 0,
        low_stock_threshold: 5,
        is_active: false,
        deleted_at: now,
        version: 1,
        created_at: now,
        updated_at: now,
      },
    ]);

    const activeOnly = await listProducts({ includeInactive: true }, db);
    expect(activeOnly.map((p) => p.id)).toEqual(['p-active']);

    const withDeleted = await listProducts({ includeInactive: true, includeDeleted: true }, db);
    expect(withDeleted.map((p) => p.id).sort()).toEqual(['p-active', 'p-deleted']);

    const accountingSnapshot = await loadLocalAccountingSnapshot(db);
    expect(accountingSnapshot.products).toHaveLength(2);
    expect(accountingSnapshot.manualEntries).toEqual([]);

    await db.sync_conflicts.bulkPut([
      {
        id: 'c-1',
        entity_type: 'product',
        entity_id: 'p-active',
        entity_label: 'Gula Pasir',
        local_version: 1,
        server_version: 2,
        local_data: {},
        server_data: {},
        status: 'open',
        resolution: null,
        detected_at: '2026-12-28T05:00:00.000Z',
        resolved_at: null,
        resolved_by: null,
      },
      {
        id: 'c-2',
        entity_type: 'product',
        entity_id: 'p-active',
        entity_label: 'Gula Pasir Lama',
        local_version: 1,
        server_version: 2,
        local_data: {},
        server_data: {},
        status: 'resolved',
        resolution: 'use_server',
        detected_at: '2026-12-28T04:00:00.000Z',
        resolved_at: now,
        resolved_by: 'u-1',
      },
    ]);
    const openConflicts = await listOpenSyncConflicts(db);
    expect(openConflicts.map((c) => c.id)).toEqual(['c-1']);

    await db.customer_credits.put({
      id: 'cred-1',
      customer_id: 'cust-1',
      customer_name_snapshot: 'Pak Budi',
      transaction_id: 'tx-credit',
      source: 'transaction',
      principal_amount: 50000,
      outstanding_amount: 50000,
      status: 'unpaid',
      note: null,
      created_by: 'u-1',
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    const activeCredit = await getActiveCreditByTransactionId('tx-credit', db);
    expect(activeCredit?.id).toBe('cred-1');

    await db.session_meta.put({
      id: 'current',
      last_user_id: 'u-1',
      last_user_role: 'admin',
      last_user_name: 'Admin',
      last_online_login_at: now,
      offline_session_max_days: 7,
      admin_pin_hash: 'hash',
      admin_pin_salt: 'salt',
      pin_failed_attempts: 0,
      pin_locked_until: null,
      last_unlocked_at: '2026-12-27T00:00:00.000Z',
      is_authenticated: true,
    });
    await touchSessionUnlockedAt(db);
    const updatedSession = await db.session_meta.get('current');
    expect(updatedSession?.last_unlocked_at).not.toBe('2026-12-27T00:00:00.000Z');
  });

  it('guard statis: layar AdminOnly seragam, tabel akuntansi pakai DataTable, dan Modal Bundle pakai combo grid', () => {
    expect(readProjectFile('src/features/members/MembersPage.tsx')).toContain('AdminOnlyNotice');
    expect(readProjectFile('src/features/suppliers/SuppliersPage.tsx')).toContain('AdminOnlyNotice');
    expect(readProjectFile('src/features/settings/SettingsPage.tsx')).toContain('AdminOnlyNotice');
    expect(readProjectFile('src/features/accounting/AccountingAnalysisPanel.tsx')).toContain(
      '<DataTable',
    );
    expect(readProjectFile('src/features/accounting/AccountingAnalysisPanel.tsx')).not.toContain(
      '<table',
    );
    expect(readProjectFile('src/features/products/BundleManagerModal.tsx')).toContain(
      'combo_grid_cols_1_sm_grid_cols_3',
    );
    expect(readProjectFile('src/features/pos/HeldCartsModal.tsx')).toContain('useForm');
    expect(readProjectFile('src/features/pos/HeldCartsModal.tsx')).not.toContain(
      '../../styles/tokens.stylex',
    );
  });
});
