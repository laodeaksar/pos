import { describe, expect, it } from 'vitest';
import { countTotalPulledRecords } from '@/features/sync/sync.engine';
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

function makeNoDiscountPayload(txId: string): VerifiedTransactionPushPayload {
  const payload = makeValidTransactionPayload(txId);
  payload.transaction.discount_total = 0;
  payload.transaction.grand_total = 40000;
  payload.transaction.change_amount = 10000;
  payload.items[0]!.discount_amount = 0;
  payload.items[0]!.line_total = 40000;
  return payload;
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

  it('menerima transaksi tunai dengan pembulatan Rp100 (turun, naik, maupun uang pas)', () => {
    // Pembulatan turun: grand_total = 15.040, rounding = -40, bayar = 15.000, terima = 20.000, kembalian = 5.000
    const roundDown = makeValidTransactionPayload();
    roundDown.items[0]!.unit_price_snapshot = 15040;
    roundDown.items[0]!.quantity = 1;
    roundDown.items[0]!.discount_amount = 0;
    roundDown.items[0]!.line_total = 15040;
    roundDown.transaction.subtotal = 15040;
    roundDown.transaction.discount_total = 0;
    roundDown.transaction.grand_total = 15040;
    roundDown.transaction.rounding_amount = -40;
    roundDown.transaction.amount_received = 20000;
    roundDown.transaction.change_amount = 5000;
    expect(verifyTransactionTotalsOnServer(roundDown)).toEqual({ ok: true });

    // Pembulatan turun dengan uang pas (amount_received = 15.000 < grand_total = 15.040)
    const roundDownExact = structuredClone(roundDown);
    roundDownExact.transaction.amount_received = 15000;
    roundDownExact.transaction.change_amount = 0;
    expect(verifyTransactionTotalsOnServer(roundDownExact)).toEqual({ ok: true });

    // Pembulatan naik: grand_total = 15.060, rounding = +40, bayar = 15.100, terima = 20.000, kembalian = 4.900
    const roundUp = structuredClone(roundDown);
    roundUp.items[0]!.unit_price_snapshot = 15060;
    roundUp.items[0]!.line_total = 15060;
    roundUp.transaction.subtotal = 15060;
    roundUp.transaction.grand_total = 15060;
    roundUp.transaction.rounding_amount = 40;
    roundUp.transaction.amount_received = 20000;
    roundUp.transaction.change_amount = 4900;
    expect(verifyTransactionTotalsOnServer(roundUp)).toEqual({ ok: true });

    // Pembulatan naik kurang bayar (terima 15.060 < payable 15.100) -> ditolak
    const roundUpUnderpaid = structuredClone(roundUp);
    roundUpUnderpaid.transaction.amount_received = 15060;
    roundUpUnderpaid.transaction.change_amount = 0;
    expect(verifyTransactionTotalsOnServer(roundUpUnderpaid).ok).toBe(false);
  });

  it('menolak pembulatan palsu atau pembulatan pada non-tunai, split, dan utang', () => {
    // Pembulatan tidak sesuai aturan kelipatan Rp100
    const forged = makeValidTransactionPayload();
    forged.items[0]!.unit_price_snapshot = 15040;
    forged.items[0]!.quantity = 1;
    forged.items[0]!.discount_amount = 0;
    forged.items[0]!.line_total = 15040;
    forged.transaction.subtotal = 15040;
    forged.transaction.discount_total = 0;
    forged.transaction.grand_total = 15040;
    forged.transaction.rounding_amount = -540;
    forged.transaction.amount_received = 15000;
    forged.transaction.change_amount = 500;
    expect(verifyTransactionTotalsOnServer(forged).ok).toBe(false);

    // Non-tunai (QRIS) dengan rounding != 0 ditolak
    const nonCash = structuredClone(forged);
    nonCash.transaction.payment_method = 'qris_manual';
    nonCash.transaction.rounding_amount = -40;
    nonCash.transaction.amount_received = 15040;
    nonCash.transaction.change_amount = 0;
    expect(verifyTransactionTotalsOnServer(nonCash).ok).toBe(false);

    // Split payment dengan rounding != 0 ditolak
    const splitRounded = structuredClone(forged);
    splitRounded.transaction.is_split_payment = true;
    splitRounded.transaction.rounding_amount = -40;
    splitRounded.payments = [
      {
        id: 'pay-1',
        transaction_id: splitRounded.transaction.id,
        payment_method: 'cash',
        amount_applied: 10040,
        amount_received: 10040,
        payment_reference: null,
        created_at: splitRounded.transaction.created_at,
      },
      {
        id: 'pay-2',
        transaction_id: splitRounded.transaction.id,
        payment_method: 'qris_manual',
        amount_applied: 5000,
        amount_received: 5000,
        payment_reference: 'QR-1',
        created_at: splitRounded.transaction.created_at,
      },
    ];
    expect(verifyTransactionTotalsOnServer(splitRounded).ok).toBe(false);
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
    await store.upsertProduct(CASHIER_USER.storeId, makeProduct());
    const txPayload = makeNoDiscountPayload('tx-cashier-1');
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
    expect(store.products.get(CASHIER_USER.storeId)?.size ?? 0).toBe(1);
  });

  it('mencegah duplikasi transaksi saat idempotency_key atau UUID dikirim ulang', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct(CASHIER_USER.storeId, makeProduct());
    const txPayload = makeNoDiscountPayload('tx-dup-1');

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
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.configured).toBe(true);
    expect(body).toEqual({ ok: true, configured: true });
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

describe('Fase 4: penyimpanan atomik & hash idempotency', () => {
  it('idempotency_key sama dengan isi berbeda menghasilkan conflict, bukan duplicate', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct(CASHIER_USER.storeId, makeProduct());
    const payload = makeNoDiscountPayload('tx-hash-1');
    const item: OutboxPushItem = {
      outbox_id: 'ob-hash-1',
      entity_type: 'transaction',
      entity_id: 'tx-hash-1',
      operation: 'create',
      idempotency_key: 'tx:create:tx-hash-1',
      created_at: '2026-12-17T08:00:00.000Z',
      payload: payload as unknown as Record<string, unknown>,
    };
    const first = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [item],
    });
    expect(first.results[0]!.status).toBe('accepted');

    const tampered = makeNoDiscountPayload('tx-hash-1');
    tampered.transaction.receipt_number = 'TRX-LAIN-9999';
    const second = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [
        {
          ...item,
          outbox_id: 'ob-hash-2',
          payload: tampered as unknown as Record<string, unknown>,
        },
      ],
    });
    expect(second.results[0]!.status).toBe('conflict');
    expect(store.transactions.get(CASHIER_USER.storeId)?.size).toBe(1);
  });

  it('kegagalan di tengah penyimpanan atomik tidak meninggalkan data sebagian', async () => {
    const store = new InMemorySyncStore();
    // Produk sengaja tidak didaftarkan: penyimpanan harus gagal seluruhnya.
    await expect(
      store.saveTransactionAtomic({
        storeId: CASHIER_USER.storeId,
        actorId: CASHIER_USER.id,
        idempotencyKey: 'tx:create:tx-gagal',
        payloadHash: 'hash-gagal',
        transaction: {
          id: 'tx-gagal',
          receipt_number: 'TRX-GAGAL-1',
          cashier_id: CASHIER_USER.id,
          device_id: 'dev-a',
          status: 'completed',
          subtotal: 20000,
          discount_total: 0,
          tax_total: 0,
          grand_total: 20000,
          payment_method: 'cash',
          amount_received: 20000,
          change_amount: 0,
          payment_reference: null,
          sync_status: 'synced',
          synced_at: null,
          created_at: '2026-12-17T08:00:00.000Z',
        },
        items: [
          {
            id: 'tx-gagal-item',
            transaction_id: 'tx-gagal',
            product_id: 'prod-tidak-ada',
            product_name_snapshot: 'Produk Hilang',
            sku_snapshot: 'XXX-001',
            unit_price_snapshot: 20000,
            quantity: 1,
            discount_amount: 0,
            line_total: 20000,
          },
        ],
        movements: [],
      }),
    ).rejects.toThrow(/belum dikenal/);
    expect(store.transactions.get(CASHIER_USER.storeId)?.size ?? 0).toBe(0);
    expect(await store.hasReceipt(CASHIER_USER.storeId, 'tx:create:tx-gagal')).toBe(false);
  });
});

describe('Fase 5: otorisasi transaksi Kasir di server', () => {
  async function pushTx(
    store: InMemorySyncStore,
    user: typeof CASHIER_USER,
    payload: VerifiedTransactionPushPayload,
  ) {
    return processSyncPushBatch(store, user, {
      device_id: 'dev-a',
      items: [
        {
          outbox_id: `ob-${payload.transaction.id}`,
          entity_type: 'transaction',
          entity_id: payload.transaction.id,
          operation: 'create',
          idempotency_key: `tx:create:${payload.transaction.id}`,
          created_at: '2026-12-17T08:00:00.000Z',
          payload: payload as unknown as Record<string, unknown>,
        },
      ],
    });
  }

  it('Kasir tidak dapat memalsukan diskon; Admin menyetujui dengan audit log', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct(CASHIER_USER.storeId, makeProduct());
    const payload = makeValidTransactionPayload('tx-diskon-1');

    const cashierRes = await pushTx(store, CASHIER_USER, payload);
    expect(cashierRes.results[0]!.status).toBe('rejected');
    expect(cashierRes.results[0]!.message).toMatch(/menunggu persetujuan Admin/);
    expect(store.transactions.get(CASHIER_USER.storeId)?.size ?? 0).toBe(0);

    const adminRes = await pushTx(store, ADMIN_USER, payload);
    expect(adminRes.results[0]!.status).toBe('accepted');
    expect(store.auditLogs).toHaveLength(1);
    expect(store.auditLogs[0]!.actorId).toBe(ADMIN_USER.id);
  });

  it('Kasir tidak dapat override stok atau memakai identitas kasir lain', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct(CASHIER_USER.storeId, makeProduct());

    const override = makeNoDiscountPayload('tx-override-1');
    override.stock_movements[0]!.reason = 'override_sale';
    override.stock_movements[0]!.balance_after = -2;
    const overrideRes = await pushTx(store, CASHIER_USER, override);
    expect(overrideRes.results[0]!.status).toBe('rejected');

    const impersonate = makeNoDiscountPayload('tx-impersonate-1');
    impersonate.transaction.cashier_id = 'kasir-lain';
    const impersonateRes = await pushTx(store, CASHIER_USER, impersonate);
    expect(impersonateRes.results[0]!.status).toBe('rejected');
    expect(impersonateRes.results[0]!.message).toMatch(/Identitas kasir/);
  });

  it('produk toko lain dan riwayat stok tidak cocok ditolak', async () => {
    const store = new InMemorySyncStore();
    await store.upsertProduct('toko-lain', makeProduct());
    const foreign = makeNoDiscountPayload('tx-foreign-1');
    const foreignRes = await pushTx(store, CASHIER_USER, foreign);
    expect(foreignRes.results[0]!.status).toBe('rejected');

    await store.upsertProduct(CASHIER_USER.storeId, makeProduct());
    const mismatch = makeNoDiscountPayload('tx-mismatch-1');
    mismatch.stock_movements[0]!.delta = -1;
    const mismatchRes = await pushTx(store, CASHIER_USER, mismatch);
    expect(mismatchRes.results[0]!.status).toBe('rejected');
    expect(mismatchRes.results[0]!.message).toMatch(/Riwayat stok/);
  });
});

describe('Ringkasan total data hasil pull sinkronisasi', () => {
  it('menjumlahkan seluruh 16 entitas termasuk promo, member, kasbon, supplier, shift, dan pengaturan', () => {
    const total = countTotalPulledRecords({
      pulledCategories: 1,
      pulledProducts: 2,
      pulledMovements: 3,
      pulledTransactions: 4,
      pulledRefunds: 1,
      pulledBundles: 2,
      pulledMembers: 3,
      pulledPointEntries: 5,
      pulledCreditCustomers: 1,
      pulledCredits: 2,
      pulledCreditPayments: 1,
      pulledSuppliers: 2,
      pulledSupplierPurchases: 1,
      pulledSupplierPayments: 1,
      pulledCashierShifts: 2,
      pulledSettings: 1,
    });
    expect(total).toBe(32);
  });
});

describe('Audit log tersinkron', () => {
  it('kasir dapat mengirim audit log, tidak digandakan, dan ikut pull', async () => {
    const store = new InMemorySyncStore();
    const item: OutboxPushItem = {
      outbox_id: 'ob-audit-1',
      entity_type: 'audit_log',
      entity_id: 'audit-1',
      operation: 'create',
      idempotency_key: 'audit_log:create:audit-1',
      created_at: '2026-12-30T01:00:00.000Z',
      payload: {
        id: 'audit-1',
        action: 'stock_override',
        actor_id: 'admin-local',
        entity_type: 'transaction',
        entity_id: 'tx-1',
        reason: 'Stok fisik ada, belum diinput',
        metadata: { affected_product_ids: ['prod-1'] },
        created_at: '2026-12-30T01:00:00.000Z',
      },
    };
    const first = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [item],
    });
    expect(first.results[0]!.status).toBe('accepted');
    const second = await processSyncPushBatch(store, CASHIER_USER, {
      device_id: 'dev-a',
      items: [{ ...item, outbox_id: 'ob-audit-2', idempotency_key: 'audit_log:retry:audit-1' }],
    });
    expect(second.results[0]!.status).toBe('accepted');
    expect(store.auditLogRecords.get(CASHIER_USER.storeId)?.size).toBe(1);

    const pull = await processSyncPull(store, CASHIER_USER, null);
    expect(pull.changes.audit_logs).toHaveLength(1);
    expect(pull.changes.audit_logs?.[0]?.reason).toContain('Stok fisik');
  });
});
