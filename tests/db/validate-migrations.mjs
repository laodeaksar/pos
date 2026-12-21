/**
 * Validasi migrasi Supabase di Postgres lokal (PGlite) tanpa akun staging.
 * Membuktikan sintaks 0001+0002, RPC atomik, dan isolasi antar-toko.
 * Ini bukan pengganti uji staging Supabase sungguhan (Fase 8).
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const assert = (cond, msg) => {
  if (!cond) throw new Error(`GAGAL: ${msg}`);
  console.log(`ok - ${msg}`);
};

// Stub skema auth Supabase + peran bawaan.
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  do $$ begin
    if not exists (select from pg_roles where rolname = 'authenticated') then
      create role authenticated;
    end if;
    if not exists (select from pg_roles where rolname = 'service_role') then
      create role service_role;
    end if;
    if not exists (select from pg_roles where rolname = 'anon') then
      create role anon;
    end if;
  end $$;
`);

for (const file of ['0001_initial_pos_schema.sql', '0002_atomic_sync.sql', '0003_grants.sql', '0004_pull_history.sql']) {
  // pgcrypto tidak tersedia di PGlite; gen_random_uuid() bawaan Postgres 13+.
  const sql = readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8')
    .replace('create extension if not exists "pgcrypto";', '-- pgcrypto (Supabase)');
  await db.exec(sql);
  console.log(`ok - migrasi ${file} berjalan dari kosong`);
}
// Migrasi 0002 harus aman dijalankan ulang (idempoten untuk FK/kolom).
await db.exec(
  readFileSync(new URL('../../supabase/migrations/0002_atomic_sync.sql', import.meta.url), 'utf8'),
);
console.log('ok - migrasi 0002 aman dijalankan ulang');

const storeA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const storeB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const adminA = '11111111-1111-4111-8111-111111111111';
const cashierA = '22222222-2222-4222-8222-222222222222';
const adminB = '33333333-3333-4333-8333-333333333333';
const productA = '44444444-4444-4444-8444-444444444444';
const txId = '55555555-5555-4555-8555-555555555555';

await db.exec(`
  insert into auth.users values ('${adminA}'), ('${cashierA}'), ('${adminB}');
  insert into public.stores (id, name) values ('${storeA}', 'Toko A'), ('${storeB}', 'Toko B');
  insert into public.profiles (id, store_id, name, email, role) values
    ('${adminA}', '${storeA}', 'Admin A', 'admin@a.id', 'admin'),
    ('${cashierA}', '${storeA}', 'Kasir A', 'kasir@a.id', 'cashier'),
    ('${adminB}', '${storeB}', 'Admin B', 'admin@b.id', 'admin');
  insert into public.products (id, store_id, sku, name, price, stock_on_hand)
    values ('${productA}', '${storeA}', 'SKU-A', 'Beras A', 65000, 10);
`);

const txPayload = {
  p_store_id: storeA,
  p_actor_id: cashierA,
  p_idempotency_key: `tx:create:${txId}`,
  p_payload_hash: 'hash-1',
  p_transaction: JSON.stringify({
    id: txId,
    receipt_number: 'TRX-DB-1',
    cashier_id: cashierA,
    device_id: 'dev-db',
    status: 'completed',
    subtotal: 65000,
    discount_total: 0,
    tax_total: 0,
    grand_total: 65000,
    payment_method: 'cash',
    amount_received: 100000,
    change_amount: 35000,
    payment_reference: null,
    created_at: new Date().toISOString(),
  }),
  p_items: JSON.stringify([
    {
      id: '66666666-6666-4666-8666-666666666666',
      transaction_id: txId,
      product_id: productA,
      product_name_snapshot: 'Beras A',
      sku_snapshot: 'SKU-A',
      unit_price_snapshot: 65000,
      quantity: 1,
      discount_amount: 0,
      line_total: 65000,
    },
  ]),
  p_movements: JSON.stringify([
    {
      id: '77777777-7777-4777-8777-777777777777',
      product_id: productA,
      delta: -1,
      balance_after: 9,
      reason: 'sale',
      transaction_id: txId,
      actor_id: cashierA,
      note: null,
      created_at: new Date().toISOString(),
    },
  ]),
};

async function callTx(overrides = {}) {
  const args = { ...txPayload, ...overrides };
  const { rows } = await db.query(
    `select public.save_transaction_atomic($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb) as result`,
    [
      args.p_store_id,
      args.p_actor_id,
      args.p_idempotency_key,
      args.p_payload_hash,
      args.p_transaction,
      args.p_items,
      args.p_movements,
    ],
  );
  return rows[0].result;
}

// Kasir toko A menyimpan transaksi atomik.
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
assert((await callTx()) === 'accepted', 'RPC transaksi atomik diterima');
const counts = await db.query(
  `select (select count(*)::int from public.transactions) as tx,
          (select count(*)::int from public.transaction_items) as items,
          (select count(*)::int from public.stock_movements) as moves,
          (select count(*)::int from public.sync_receipts) as receipts`,
);
assert(
  counts.rows[0].tx === 1 && counts.rows[0].items === 1 && counts.rows[0].moves === 1 && counts.rows[0].receipts === 1,
  'transaksi+item+movement+receipt tersimpan lengkap',
);
assert((await callTx()) === 'duplicate', 'pengiriman ulang payload sama = duplicate');
assert(
  (await callTx({ p_payload_hash: 'hash-lain' })) === 'conflict',
  'kunci sama isi berbeda = conflict',
);

// Pengguna toko B tidak boleh menulis ke toko A.
await db.exec(`select set_config('test.uid', '${adminB}', false)`);
let blocked = false;
try {
  await callTx({ p_idempotency_key: 'tx:create:lain' });
} catch {
  blocked = true;
}
assert(blocked, 'pengguna toko lain ditolak RPC');

// Kegagalan di tengah (produk tidak ada) membatalkan semuanya.
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
let failed = false;
try {
  await callTx({
    p_idempotency_key: 'tx:create:gagal',
    p_payload_hash: 'hash-gagal',
    p_transaction: JSON.stringify({
      ...JSON.parse(txPayload.p_transaction),
      id: '88888888-8888-4888-8888-888888888888',
      receipt_number: 'TRX-DB-GAGAL',
    }),
    p_items: JSON.stringify([
      {
        ...JSON.parse(txPayload.p_items)[0],
        id: '99999999-9999-4999-8999-999999999999',
        transaction_id: '88888888-8888-4888-8888-888888888888',
        product_id: '00000000-0000-4000-8000-000000000000',
      },
    ]),
    p_movements: '[]',
  });
} catch {
  failed = true;
}
assert(failed, 'item produk tidak dikenal menggagalkan RPC');
const after = await db.query(
  `select count(*)::int as tx from public.transactions where receipt_number = 'TRX-DB-GAGAL'`,
);
assert(after.rows[0].tx === 0, 'tidak ada transaksi sebagian setelah kegagalan');

// Refund hanya Admin.
const refundArgs = [
  storeA,
  adminA,
  'refund:create:r1',
  'hash-refund',
  JSON.stringify({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    transaction_id: txId,
    admin_id: adminA,
    reason: 'Barang rusak',
    refund_total: 65000,
    items: [],
    created_at: new Date().toISOString(),
  }),
  txId,
  'refunded',
  JSON.stringify([
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      product_id: productA,
      delta: 1,
      balance_after: 10,
      reason: 'refund',
      transaction_id: txId,
      actor_id: adminA,
      note: 'Barang rusak',
      created_at: new Date().toISOString(),
    },
  ]),
];
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
let cashierRefundBlocked = false;
try {
  await db.query(
    `select public.save_refund_atomic($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb)`,
    refundArgs,
  );
} catch {
  cashierRefundBlocked = true;
}
assert(cashierRefundBlocked, 'refund oleh Kasir ditolak RPC');

await db.exec(`select set_config('test.uid', '${adminA}', false)`);
const refund = await db.query(
  `select public.save_refund_atomic($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb) as result`,
  refundArgs,
);
assert(refund.rows[0].result === 'accepted', 'refund Admin atomik diterima');
const status = await db.query(`select status from public.transactions where id = $1`, [txId]);
assert(status.rows[0].status === 'refunded', 'status transaksi berubah bersama refund');

console.log('\nSemua validasi migrasi lokal lulus.');
await db.close();
