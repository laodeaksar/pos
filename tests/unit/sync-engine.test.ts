import { describe, expect, it } from 'vitest';
import {
  computeNextRetryAt,
  isOutboxReadyForRetry,
  verifyTransactionTotalsOnServer,
  type OutboxPushItem,
  type VerifiedTransactionPushPayload,
} from '@/features/sync/sync.types';
import type { OutboxRecord, ProductRecord } from '@/lib/db/schema';
import type { VerifiedServerUser } from '@/server/auth';
import { createApiApp } from '@/server/hono.app';
import { processSyncPull, processSyncPushBatch } from '@/server/sync.service';
import { InMemorySyncStore } from '@/server/sync.store';

const ADMIN_USER: VerifiedServerUser = {
  id: 'admin-1',
  email: 'admin@toko.id',
  name: 'Pemilik Toko',
  role: 'admin',
  storeId: 'store-001',
};

const CASHIER_USER: VerifiedServerUser = {
  id: 'cashier-1',
  email: 'kasir@toko.id',
  name: 'Kasir Utama',
  role: 'cashier',
  storeId: 'store-001',
};

function makeValidTransactionPayload(txId = 'tx-001'): VerifiedTransactionPushPayload {
  return {
    transaction: {
      id: txId,
      receipt_number: 'TRX-20261217-0001',
      cashier_id: CASHIER_USER.id,
      device_id: 'dev-a',
      status: 'completed',
      subtotal: 40000,
      discount_total: 2000,
      tax_total: 0,
      grand_total: 38000,
      payment_method: 'cash',
      amount_received: 50000,
      change_amount: 12000,
      payment_reference: null,
      created_at: '2026-12-17T08:00:00.000Z',
    },
    items: [
      {
        id: `${txId}-item-1`,
        transaction_id: txId,
        product_id: 'prod-1',
        product_name_snapshot: 'Minyak Goreng 1 L',
        sku_snapshot: 'SMB-002',
        unit_price_snapshot: 20000,
        quantity: 2,
        discount_amount: 2000,
        line_total: 38000,
      },
    ],
    stock_movements: [
      {
        id: `${txId}-move-1`,
        product_id: 'prod-1',
        delta: -2,
        balance_after: 16,
        reason: 'sale',
        transaction_id: txId,
        actor_id: CASHIER_USER.id,
        note: 'Penjualan TRX-20261217-0001',
        created_at: '2026-12-17T08:00:00.000Z',
      },
    ],
  };
}

function makeProduct(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    id: 'prod-1',
    sku: 'SMB-002',
    barcode: '8991001000028',
    name: 'Minyak Goreng 1 L',
    category_id: 'cat-1',
    price: 18500,
    stock_on_hand: 18,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: '2026-12-17T07:00:00.000Z',
    updated_at: '2026-12-17T07:00:00.000Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('Verifikasi total transaksi di server', () => {
  it('menerima transaksi valid dengan diskon item dan kembalian tunai tepat', () => {
    const res = verifyTransactionTotalsOnServer(makeValidTransactionPayload());
    expect(res.ok).toBe(true);
  });

  it('menolak transaksi dengan grand_total yang dimanipulasi', () => {
    const payload = makeValidTransactionPayload();
    payload.transaction.grand_total = 10000;
    const res = verifyTransactionTotalsOnServer(payload);
    expect(res.ok).toBe(false);
  });

  it('menolak transaksi dengan line_total tidak sesuai harga x qty - diskon', () => {
    const payload = makeValidTransactionPayload();
    payload.items[0]!.line_total = 30000;
    const res = verifyTransactionTotalsOnServer(payload);
    expect(res.ok).toBe(false);
  });

  it('menolak transaksi tunai jika uang diterima kurang atau kembalian salah', () => {
    const underpaid = makeValidTransactionPayload();
    underpaid.transaction.amount_received = 30000;
    underpaid.transaction.change_amount = 0;
    expect(verifyTransactionTotalsOnServer(underpaid).ok).toBe(false);

    const wrongChange = makeValidTransactionPayload();
    wrongChange.transaction.change_amount = 5000;
    expect(verifyTransactionTotalsOnServer(wrongChange).ok).toBe(false);
  });
});

describe('Jadwal retry bertahap (exponential backoff)', () => {
  it('menghitung jeda bertahap 15 dtk, 30 dtk, 60 dtk hingga maks 600 dtk', () => {
    const base = Date.parse('2026-12-17T08:00:00.000Z');
    expect(Date.parse(computeNextRetryAt(1, base)) - base).toBe(15_000);
    expect(Date.parse(computeNextRetryAt(2, base)) - base).toBe(30_000);
    expect(Date.parse(computeNextRetryAt(3, base)) - base).toBe(60_000);
    expect(Date.parse(computeNextRetryAt(10, base)) - base).toBe(600_000);
  });

  it('memeriksa kesiapan retry berdasarkan status dan next_retry_at', () => {
    const now = Date.parse('2026-12-17T08:01:00.000Z');
    const baseOutbox: OutboxRecord = {
      id: 'o1',
      entity_type: 'transaction',
      entity_id: 'tx-1',
      operation: 'create',
      payload: {},
      idempotency_key: 'tx:create:tx-1',
      attempt_count: 1,
      last_error: 'Timeout',
      next_retry_at: '2026-12-17T08:02:00.000Z',
      created_at: '2026-12-17T08:00:00.000Z',
      status: 'failed',
    };

    expect(isOutboxReadyForRetry(baseOutbox, now)).toBe(false);
    expect(
      isOutboxReadyForRetry(
        { ...baseOutbox, next_retry_at: '2026-12-17T08:00:30.000Z' },
        now,
      ),
    ).toBe(true);
    expect(isOutboxReadyForRetry({ ...baseOutbox, status: 'pending' }, now)).toBe(true);
    expect(isOutboxReadyForRetry({ ...baseOutbox, status: 'done' }, now)).toBe(false);
  });
});

describe('Server Sync Service — RBAC, Anti-Duplikat & Deteksi Konflik', () => {
  it('mengizinkan Kasir mengirim transaksi penjualan namun menolak ubah produk/pengaturan/refund', async () => {
    const store = new InMemorySyncStore();
    const txPayload = makeValidTransactionPayload('tx-cashier-1');
    const prod = makeProduct();

    const items: OutboxPushItem[] = [
      {
        outbox_id: 'ob-1',
        entity_type: 'transaction',
        entity_id: txPayload.transaction.id,
        operation: 'create',
        idempotency_key: 'tx:create:tx-cashier-1',
        created_at: '2026-12-17T08:00:00.000Z',
        payload: txPayload as unknown as Record<string, unknown>,
      },
      {
        outbox_id: 'ob-2',
        entity_type: 'product',
        entity_id: prod.id,
        operation: 'update',
        idempotency_key: 'prod:update:prod-1:v2',
        created_at: '2026-12-17T08:01:00.000Z',
        payload: { ...prod, version: 2, price: 99000 },
      },
    ];

    const res = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items,
    });

    expect(res.results[0]!.status).toBe('accepted');
    expect(res.results[1]!.status).toBe('rejected');
    expect(res.results[1]!.message).toContain('Admin');
    expect(store.transactions.get(CASHIER_USER.storeId)?.size).toBe(1);
    expect(store.products.get(CASHIER_USER.storeId)?.size ?? 0).toBe(0);
  });

  it('mencegah duplikasi transaksi saat idempotency_key atau UUID dikirim ulang', async () => {
    const store = new InMemorySyncStore();
    const txPayload = makeValidTransactionPayload('tx-dup-1');

    const first = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [
        {
          outbox_id: 'ob-1',
          entity_type: 'transaction',
          entity_id: 'tx-dup-1',
          operation: 'create',
          idempotency_key: 'tx:create:tx-dup-1',
          created_at: '2026-12-17T08:00:00.000Z',
          payload: txPayload as unknown as Record<string, unknown>,
        },
      ],
    });
    expect(first.results[0]!.status).toBe('accepted');

    // Kirim ulang dengan idempotency_key yang sama (ACK hilang)
    const second = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [
        {
          outbox_id: 'ob-1',
          entity_type: 'transaction',
          entity_id: 'tx-dup-1',
          operation: 'create',
          idempotency_key: 'tx:create:tx-dup-1',
          created_at: '2026-12-17T08:00:00.000Z',
          payload: txPayload as unknown as Record<string, unknown>,
        },
      ],
    });
    expect(second.results[0]!.status).toBe('duplicate');

    // Kirim ulang dengan idempotency_key berbeda tapi UUID transaksi sama
    const third = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [
        {
          outbox_id: 'ob-2',
          entity_type: 'transaction',
          entity_id: 'tx-dup-1',
          operation: 'create',
          idempotency_key: 'tx:retry:tx-dup-1',
          created_at: '2026-12-17T08:00:05.000Z',
          payload: txPayload as unknown as Record<string, unknown>,
        },
      ],
    });
    expect(third.results[0]!.status).toBe('duplicate');
    expect(store.transactions.get(CASHIER_USER.storeId)?.size).toBe(1);
    expect(store.stockMovements.get(CASHIER_USER.storeId)?.size).toBe(1);
  });

  it('mendeteksi konflik versi produk tanpa menimpa data server diam-diam', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct(
      ADMIN_USER.storeId,
      makeProduct({ version: 2, price: 21000, updated_at: '2026-12-17T08:05:00.000Z' }),
    );

    const res = await processSyncPushBatch(store, ADMIN_USER, {
      device_id: 'dev-a',
      items: [
        {
          outbox_id: 'ob-prod-1',
          entity_type: 'product',
          entity_id: 'prod-1',
          operation: 'update',
          idempotency_key: 'prod:update:prod-1:v2',
          created_at: '2026-12-17T08:06:00.000Z',
          payload: makeProduct({
            version: 2,
            price: 19500,
            updated_at: '2026-12-17T08:06:00.000Z',
          }) as unknown as Record<string, unknown>,
        },
      ],
    });

    expect(res.results[0]!.status).toBe('conflict');
    expect(res.results[0]!.conflict?.local_version).toBe(2);
    expect(res.results[0]!.conflict?.server_version).toBe(2);
    // Harga server tetap 21000 (tidak tertimpa)
    const serverProd = await store.getProduct(ADMIN_USER.storeId, 'prod-1');
    expect(serverProd?.price).toBe(21000);
  });

  it('mengembalikan perubahan sejak kursor melalui processSyncPull', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct(
      ADMIN_USER.storeId,
      makeProduct({ id: 'prod-old', updated_at: '2026-12-17T07:00:00.000Z' }),
    );
    await store.upsertProduct(
      ADMIN_USER.storeId,
      makeProduct({ id: 'prod-new', sku: 'SMB-099', updated_at: '2026-12-17T09:00:00.000Z' }),
    );

    const pull = await processSyncPull(store, ADMIN_USER, '2026-12-17T08:00:00.000Z');
    expect(pull.ok).toBe(true);
    expect(pull.changes.products.map((p) => p.id)).toEqual(['prod-new']);
  });
});

describe('Hono Sync Endpoints (/api/sync/*)', () => {
  it('mengembalikan status sinkronisasi dengan Cache-Control no-store', async () => {
    const appWithStore = createApiApp({ syncStore: new InMemorySyncStore() });
    const res = await appWithStore.request('/api/sync/status');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const body = (await res.json()) as { ok: boolean; configured: boolean; mode: string };
    expect(body.ok).toBe(true);
    expect(body.configured).toBe(true);
    expect(body.mode).toBe('supabase');
  });

  it('menolak POST /api/sync/push dan GET /api/sync/pull tanpa Bearer token (401)', async () => {
    const app = createApiApp({ syncStore: new InMemorySyncStore() });

    const pushRes = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: 'dev-1', items: [] }),
    });
    expect(pushRes.status).toBe(401);

    const pullRes = await app.request('/api/sync/pull');
    expect(pullRes.status).toBe(401);
  });
});
