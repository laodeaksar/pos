import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateFeatureFlag, updateStoreSettings } from '@/lib/db/auth.repo';
import {
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { resolveUniqueIdempotencyKey } from '@/lib/db/outbox.helper';
import { createProduct, updateProductExpiry } from '@/lib/db/products.repo';
import { enqueueUnsyncedAuditLogs } from '@/lib/db/sync.repo';
import { generateId, nowUtcIso } from '@/lib/ids';

const TEST_ADMIN_PIN = '246810';
const TEST_CASHIER_PIN = '135790';

describe('Outbox idempotency_key uniqueness & version safety', () => {
  let db: PosDatabase;
  let dbName: string;

  beforeEach(async () => {
    dbName = `pos_test_outbox_idem_${generateId()}`;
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

  it('updateFeatureFlag melompati versi outbox lama tanpa ConstraintError', async () => {
    const settingsBefore = await db.settings.get('default');
    expect(settingsBefore?.version).toBe(1);

    await db.outbox.add({
      id: generateId(),
      entity_type: 'settings',
      entity_id: 'default',
      operation: 'update',
      payload: { id: 'default', version: 2 },
      idempotency_key: 'settings:update:default:v2',
      attempt_count: 1,
      last_error: null,
      next_retry_at: null,
      created_at: nowUtcIso(),
      status: 'done',
    });

    const updated = await updateFeatureFlag(
      { key: 'expiry_tracking', enabled: true, actorRole: 'admin' },
      db,
    );

    expect(updated.version).toBe(3);
    expect(updated.feature_flags?.expiry_tracking).toBe(true);

    const outboxRow = await db.outbox
      .where('idempotency_key')
      .equals('settings:update:default:v3')
      .first();
    expect(outboxRow).toBeDefined();
    expect(outboxRow?.status).toBe('pending');
    expect(outboxRow?.entity_type).toBe('settings');
  });

  it('updateStoreSettings membaca versi tertinggi dari idempotency_key meski payload tanpa version', async () => {
    const current = await db.settings.get('default');
    expect(current).toBeDefined();
    expect(current?.version).toBe(1);

    await db.outbox.add({
      id: generateId(),
      entity_type: 'settings',
      entity_id: 'default',
      operation: 'update',
      payload: { id: 'default' },
      idempotency_key: 'settings:update:default:v5',
      attempt_count: 1,
      last_error: null,
      next_retry_at: null,
      created_at: nowUtcIso(),
      status: 'done',
    });

    const updated = await updateStoreSettings(
      {
        store_name: 'Toko Sumber Rejeki',
        store_address: current!.store_address,
        store_phone: current!.store_phone,
        receipt_footer: current!.receipt_footer,
        tax_enabled: current!.tax_enabled,
        tax_rate_percent: current!.tax_rate_percent,
        default_low_stock_threshold: current!.default_low_stock_threshold,
        actorRole: 'admin',
      },
      db,
    );

    expect(updated.version).toBe(6);
    const outboxRow = await db.outbox
      .where('idempotency_key')
      .equals('settings:update:default:v6')
      .first();
    expect(outboxRow).toBeDefined();
    expect(outboxRow?.status).toBe('pending');
  });

  it('resolveUniqueIdempotencyKey mengembalikan kunci asli saat kosong dan menambah suffix outboxId saat bentrok', async () => {
    const freeKey = 'settings:update:default:v99';
    expect(await resolveUniqueIdempotencyKey(db, freeKey, 'outbox-a')).toBe(freeKey);

    await db.outbox.add({
      id: 'outbox-existing',
      entity_type: 'settings',
      entity_id: 'default',
      operation: 'update',
      payload: { version: 99 },
      idempotency_key: freeKey,
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: nowUtcIso(),
      status: 'done',
    });

    expect(await resolveUniqueIdempotencyKey(db, freeKey, 'outbox-b')).toBe(
      `${freeKey}:outbox-b`,
    );
  });

  it('updateProductExpiry melompati versi outbox produk lama tanpa ConstraintError', async () => {
    const product = await createProduct(
      {
        sku: 'EXP-IDEM-01',
        name: 'Susu UHT 1 Liter',
        category_id: null,
        price: 18_000,
        initial_stock: 10,
        low_stock_threshold: 3,
        actor_role: 'admin',
      },
      db,
    );
    expect(product.version).toBe(1);

    await db.outbox.add({
      id: generateId(),
      entity_type: 'product',
      entity_id: product.id,
      operation: 'update',
      payload: { id: product.id, version: 2 },
      idempotency_key: `product:update:${product.id}:v2`,
      attempt_count: 1,
      last_error: null,
      next_retry_at: null,
      created_at: nowUtcIso(),
      status: 'done',
    });

    const updated = await updateProductExpiry(
      {
        product_id: product.id,
        expiry_date: '2027-06-30',
        actor_role: 'admin',
      },
      db,
    );

    expect(updated.version).toBe(3);
    expect(updated.expiry_date).toBe('2027-06-30');

    const outboxRow = await db.outbox
      .where('idempotency_key')
      .equals(`product:update:${product.id}:v3`)
      .first();
    expect(outboxRow).toBeDefined();
    expect(outboxRow?.status).toBe('pending');
  });

  it('enqueueUnsyncedAuditLogs aman dijalankan paralel tanpa duplikat atau ConstraintError', async () => {
    const now = nowUtcIso();
    const logIds = [generateId(), generateId(), generateId()];

    await db.audit_logs.bulkAdd(
      logIds.map((id, idx) => ({
        id,
        action: 'settings_updated',
        actor_id: 'admin-local',
        entity_type: 'settings',
        entity_id: 'default',
        reason: `Uji paralel ${idx + 1}`,
        metadata: { idx },
        created_at: now,
        sync_status: 'pending' as const,
      })),
    );

    const results = await Promise.all([
      enqueueUnsyncedAuditLogs(db),
      enqueueUnsyncedAuditLogs(db),
      enqueueUnsyncedAuditLogs(db),
    ]);

    const totalEnqueued = results.reduce((sum, count) => sum + count, 0);
    expect(totalEnqueued).toBe(logIds.length);

    for (const id of logIds) {
      const matchingOutbox = await db.outbox
        .where('idempotency_key')
        .equals(`audit_log:create:${id}`)
        .toArray();
      expect(matchingOutbox).toHaveLength(1);

      const savedLog = await db.audit_logs.get(id);
      expect(savedLog?.sync_status).toBe('synced');
      expect(savedLog?.sync_enqueued).toBe(true);
    }
  });
});
