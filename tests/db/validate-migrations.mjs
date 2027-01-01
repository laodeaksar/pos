/**
 * Validasi migrasi Supabase di Postgres lokal (PGlite) tanpa akun staging.
 * Membuktikan sintaks 0001+0002, RPC atomik, dan isolasi antar-toko.
 * Ini bukan pengganti uji staging Supabase sungguhan (Fase 8).
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const db = new PGlite({ extensions: { pg_trgm } });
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

const ALL_MIGRATIONS = [
  '0001_initial_pos_schema.sql',
  '0002_atomic_sync.sql',
  '0003_grants.sql',
  '0004_pull_history.sql',
  '0005_feature_flags.sql',
  '0006_receipt_width_80.sql',
  '0007_wholesale_price.sql',
  '0008_bundle_promo.sql',
  '0009_loyalty.sql',
  '0010_customer_credit.sql',
  '0011_supplier_purchases.sql',
  '0012_cashier_shift.sql',
  '0013_full_accounting.sql',
  '0014_login_rate_limit.sql',
  '0015_product_pack_size.sql',
  '0016_product_discount_percent.sql',
  '0017_product_pack_price_and_sale_unit.sql',
  '0018_product_base_unit.sql',
  '0019_product_wholesale_min_qty.sql',
  '0020_accounting_locked_through.sql',
  '0021_search_column_indexes.sql',
  '0022_decimal_quantities.sql',
  '0023_debt_due_dates.sql',
  '0024_query_performance_indexes.sql',
  '0025_core_pos_operations.sql',
  '0026_tahap2_pos_features.sql',
  '0027_product_sale_mode.sql',
  '0028_cash_rounding_sync.sql',
  '0029_query_optimization_indexes.sql',
];

for (const file of ALL_MIGRATIONS) {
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
// 0002 mengganti RPC versi lama; terapkan ulang migrasi lanjutan yang menyentuh RPC/kolom
// agar versi final (0007..0027) yang diuji.
const REPLAY_AFTER_0002 = [
  '0007_wholesale_price.sql',
  '0008_bundle_promo.sql',
  '0009_loyalty.sql',
  '0010_customer_credit.sql',
  '0011_supplier_purchases.sql',
  '0012_cashier_shift.sql',
  '0013_full_accounting.sql',
  '0017_product_pack_price_and_sale_unit.sql',
  '0018_product_base_unit.sql',
  '0022_decimal_quantities.sql',
  '0023_debt_due_dates.sql',
  '0027_product_sale_mode.sql',
  '0028_cash_rounding_sync.sql',
];
for (const file of REPLAY_AFTER_0002) {
  await db.exec(readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
}
console.log('ok - migrasi 0007..0028 (RPC, mode jual & pembulatan tunai) aman dijalankan ulang setelah 0002');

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

// --- Loyalitas (0009): member, tukar poin kasir, saldo, refund poin. ---
const memberId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const loyaltyTxId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
await db.exec(`
  insert into public.members (id, store_id, name, phone, points)
  values ('${memberId}', '${storeA}', 'Ibu Sari', '0812-3456-7890', 100);
`);
async function callLoyaltyTx({ txId: id, key, redeemed, discount, grand, entries }) {
  const { rows } = await db.query(
    `select public.save_transaction_atomic($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb) as result`,
    [
      storeA,
      cashierA,
      key,
      `hash-${key}`,
      JSON.stringify({
        id,
        receipt_number: `TRX-${key}`,
        cashier_id: cashierA,
        device_id: 'dev-db',
        status: 'completed',
        subtotal: 65000,
        discount_total: discount,
        tax_total: 0,
        grand_total: grand,
        payment_method: 'cash',
        amount_received: 100000,
        change_amount: 100000 - grand,
        payment_reference: null,
        member_id: memberId,
        member_name_snapshot: 'Ibu Sari',
        points_redeemed: redeemed,
        points_discount_amount: discount,
        points_earned: Math.floor(grand / 10000),
        created_at: new Date().toISOString(),
      }),
      JSON.stringify([
        {
          id: `${id.slice(0, 35)}1`,
          transaction_id: id,
          product_id: productA,
          product_name_snapshot: 'Beras A',
          sku_snapshot: 'SKU-A',
          unit_price_snapshot: 65000,
          quantity: 1,
          discount_amount: 0,
          line_total: 65000,
        },
      ]),
      '[]',
      JSON.stringify(entries),
    ],
  );
  return rows[0].result;
}
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
const loyaltyResult = await callLoyaltyTx({
  txId: loyaltyTxId,
  key: 'loyalty-1',
  redeemed: 10,
  discount: 1000,
  grand: 64000,
  entries: [
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      member_id: memberId,
      delta: -10,
      balance_after: 90,
      reason: 'redeem',
      transaction_id: loyaltyTxId,
      refund_id: null,
      actor_id: cashierA,
      note: 'Tukar poin',
      created_at: new Date().toISOString(),
    },
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
      member_id: memberId,
      delta: 6,
      balance_after: 96,
      reason: 'earn',
      transaction_id: loyaltyTxId,
      refund_id: null,
      actor_id: cashierA,
      note: 'Poin belanja',
      created_at: new Date().toISOString(),
    },
  ],
});
assert(loyaltyResult === 'accepted', 'RPC transaksi poin kasir diterima');
const saldo = await db.query(`select points from public.members where id = $1`, [memberId]);
assert(saldo.rows[0].points === 96, 'saldo poin server 100 - 10 + 6 = 96');
const ledgerCount = await db.query(
  `select count(*)::int as n from public.point_ledger where member_id = $1`,
  [memberId],
);
assert(ledgerCount.rows[0].n === 2, 'riwayat poin transaksi tersimpan atomik');

// Tukar poin melebihi saldo ditolak RPC dan tidak meninggalkan transaksi.
let redeemBlocked = false;
try {
  await callLoyaltyTx({
    txId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    key: 'loyalty-2',
    redeemed: 200,
    discount: 20000,
    grand: 45000,
    entries: [
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',
        member_id: memberId,
        delta: -200,
        balance_after: -104,
        reason: 'redeem',
        transaction_id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
        refund_id: null,
        actor_id: cashierA,
        note: 'Tukar poin',
        created_at: new Date().toISOString(),
      },
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4',
        member_id: memberId,
        delta: 4,
        balance_after: -100,
        reason: 'earn',
        transaction_id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
        refund_id: null,
        actor_id: cashierA,
        note: 'Poin belanja',
        created_at: new Date().toISOString(),
      },
    ],
  });
} catch {
  redeemBlocked = true;
}
assert(redeemBlocked, 'tukar poin melebihi saldo ditolak RPC');
const blockedTx = await db.query(
  `select count(*)::int as n from public.transactions where receipt_number = 'TRX-loyalty-2'`,
);
assert(blockedTx.rows[0].n === 0, 'transaksi poin ditolak tidak tersimpan sebagian');

// Refund penuh mengembalikan saldo: 96 - 6 (earn) + 10 (redeem) = 100.
await db.exec(`select set_config('test.uid', '${adminA}', false)`);
const loyaltyRefund = await db.query(
  `select public.save_refund_atomic($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb,$9::jsonb) as result`,
  [
    storeA,
    adminA,
    'refund:loyalty-1',
    'hash-refund-loyalty',
    JSON.stringify({
      id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
      transaction_id: loyaltyTxId,
      admin_id: adminA,
      reason: 'Barang rusak',
      refund_total: 64000,
      points_earned_reversed: 6,
      points_redeemed_returned: 10,
      items: [],
      created_at: new Date().toISOString(),
    }),
    loyaltyTxId,
    'refunded',
    '[]',
    JSON.stringify([
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5',
        member_id: memberId,
        delta: -6,
        balance_after: 90,
        reason: 'refund_earn_reversal',
        transaction_id: loyaltyTxId,
        refund_id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
        actor_id: adminA,
        note: 'Refund poin',
        created_at: new Date().toISOString(),
      },
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6',
        member_id: memberId,
        delta: 10,
        balance_after: 100,
        reason: 'refund_redeem_return',
        transaction_id: loyaltyTxId,
        refund_id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
        actor_id: adminA,
        note: 'Refund poin',
        created_at: new Date().toISOString(),
      },
    ]),
  ],
);
assert(loyaltyRefund.rows[0].result === 'accepted', 'RPC refund poin Admin diterima');
const saldoAfterRefund = await db.query(`select points from public.members where id = $1`, [
  memberId,
]);
assert(saldoAfterRefund.rows[0].points === 100, 'saldo poin kembali 100 setelah refund penuh');

// Penyesuaian manual Admin menerapkan delta sekali saja (anti-duplikat).
const manualEntry = JSON.stringify({
  id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee7',
  member_id: memberId,
  delta: 5,
  balance_after: 105,
  reason: 'manual_adjustment',
  transaction_id: null,
  refund_id: null,
  actor_id: adminA,
  note: 'Penyesuaian Admin',
  created_at: new Date().toISOString(),
});
const manual1 = await db.query(
  `select public.apply_manual_point_adjustment($1,$2::jsonb) as result`,
  [storeA, manualEntry],
);
assert(manual1.rows[0].result === 'accepted', 'penyesuaian poin manual Admin diterima');
const manual2 = await db.query(
  `select public.apply_manual_point_adjustment($1,$2::jsonb) as result`,
  [storeA, manualEntry],
);
assert(manual2.rows[0].result === 'duplicate', 'penyesuaian poin manual duplikat aman');
const saldoManual = await db.query(`select points from public.members where id = $1`, [memberId]);
assert(saldoManual.rows[0].points === 105, 'saldo poin 100 + 5 penyesuaian manual = 105');

// --- Utang pelanggan (0010): bayar sebagian kasir, cicilan, overpay, refund. ---
const creditCustomerId = '12121212-1212-4212-8212-121212121212';
const creditTxId = '34343434-3434-4343-8343-343434343434';
const creditId = '56565656-5656-4565-8565-565656565656';
await db.exec(`
  insert into public.credit_customers (id, store_id, name, phone)
  values ('${creditCustomerId}', '${storeA}', 'Ibu Sari', '0812-3456-7890');
`);
async function callCreditTx({ amountReceived, creditAmount, credit }) {
  const { rows } = await db.query(
    `select public.save_transaction_atomic($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb) as result`,
    [
      storeA,
      cashierA,
      `credit-tx-${amountReceived}-${creditAmount}`,
      `hash-credit-${amountReceived}-${creditAmount}`,
      JSON.stringify({
        id: creditTxId,
        receipt_number: 'TRX-credit-1',
        cashier_id: cashierA,
        device_id: 'dev-db',
        status: 'completed',
        subtotal: 65000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 65000,
        payment_method: 'cash',
        amount_received: amountReceived,
        change_amount: 0,
        payment_reference: null,
        credit_customer_id: credit ? creditCustomerId : null,
        credit_customer_name_snapshot: credit ? 'Ibu Sari' : null,
        credit_amount: creditAmount,
        created_at: new Date().toISOString(),
      }),
      JSON.stringify([
        {
          id: '78787878-7878-4787-8787-787878787878',
          transaction_id: creditTxId,
          product_id: productA,
          product_name_snapshot: 'Beras A',
          sku_snapshot: 'SKU-A',
          unit_price_snapshot: 65000,
          quantity: 1,
          discount_amount: 0,
          line_total: 65000,
        },
      ]),
      JSON.stringify([
        {
          id: '90909090-9090-4909-8909-909090909090',
          product_id: productA,
          delta: -1,
          balance_after: 8,
          reason: 'sale',
          transaction_id: creditTxId,
          actor_id: cashierA,
          note: null,
          created_at: new Date().toISOString(),
        },
      ]),
      '[]',
      credit ? JSON.stringify(credit) : null,
    ],
  );
  return rows[0].result;
}

// Pembayaran kurang tanpa utang resmi menggagalkan RPC.
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
let underpaidBlocked = false;
try {
  await callCreditTx({ amountReceived: 40000, creditAmount: 0, credit: null });
} catch {
  underpaidBlocked = true;
}
assert(underpaidBlocked, 'RPC pembayaran kurang tanpa utang resmi ditolak');

const creditPayload = {
  id: creditId,
  customer_id: creditCustomerId,
  customer_name_snapshot: 'Ibu Sari',
  transaction_id: creditTxId,
  source: 'transaction',
  principal_amount: 25000,
  outstanding_amount: 25000,
  status: 'unpaid',
  note: 'Utang transaksi TRX-credit-1',
  created_by: cashierA,
  version: 1,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  deleted_at: null,
};
assert(
  (await callCreditTx({ amountReceived: 40000, creditAmount: 25000, credit: creditPayload })) ===
    'accepted',
  'RPC transaksi bayar sebagian utang kasir diterima',
);
const creditRow = await db.query(
  `select outstanding_amount, status from public.customer_credits where id = $1`,
  [creditId],
);
assert(
  Number(creditRow.rows[0].outstanding_amount) === 25000 && creditRow.rows[0].status === 'unpaid',
  'sisa utang server tercatat 25000 belum dibayar',
);

// Cicilan kasir mengurangi sisa; overpay ditolak; duplikat aman.
const installment = (id, amount) =>
  JSON.stringify({
    id,
    credit_id: creditId,
    customer_id: creditCustomerId,
    kind: 'installment',
    amount,
    excess_amount: 0,
    outstanding_after: 0,
    payment_method: 'cash',
    refund_id: null,
    actor_id: cashierA,
    note: null,
    created_at: new Date().toISOString(),
  });
const pay1 = await db.query(`select public.apply_credit_payment($1,$2::jsonb) as result`, [
  storeA,
  installment('abababab-abab-4aba-8aba-abababababab', 10000),
]);
assert(pay1.rows[0].result === 'accepted', 'RPC cicilan kasir diterima');
let overpayBlocked = false;
try {
  await db.query(`select public.apply_credit_payment($1,$2::jsonb) as result`, [
    storeA,
    installment('cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd', 15001),
  ]);
} catch {
  overpayBlocked = true;
}
assert(overpayBlocked, 'RPC cicilan melebihi sisa ditolak');
const payDup = await db.query(`select public.apply_credit_payment($1,$2::jsonb) as result`, [
  storeA,
  installment('abababab-abab-4aba-8aba-abababababab', 10000),
]);
assert(payDup.rows[0].result === 'duplicate', 'RPC cicilan duplikat aman');
const afterPay = await db.query(
  `select outstanding_amount, status from public.customer_credits where id = $1`,
  [creditId],
);
assert(
  Number(afterPay.rows[0].outstanding_amount) === 15000 &&
    afterPay.rows[0].status === 'partially_paid',
  'sisa utang server 15000 dibayar sebagian',
);

// Refund penuh Admin: sisa 15000 berkurang habis, kelebihan 50000 tercatat.
await db.exec(`select set_config('test.uid', '${adminA}', false)`);
const creditRefund = await db.query(
  `select public.save_refund_atomic($1,$2,$3,$4,$5::jsonb,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb) as result`,
  [
    storeA,
    adminA,
    'refund:credit-1',
    'hash-refund-credit',
    JSON.stringify({
      id: 'efefefef-efef-4efe-8efe-efefefefefef',
      transaction_id: creditTxId,
      admin_id: adminA,
      reason: 'Barang dikembalikan',
      refund_total: 65000,
      credit_adjustment_amount: 15000,
      credit_excess_amount: 50000,
      items: [],
      created_at: new Date().toISOString(),
    }),
    creditTxId,
    'refunded',
    JSON.stringify([
      {
        id: '11111111-2222-4333-8444-555555555555',
        product_id: productA,
        delta: 1,
        balance_after: 9,
        reason: 'refund',
        transaction_id: creditTxId,
        actor_id: adminA,
        note: 'Barang dikembalikan',
        created_at: new Date().toISOString(),
      },
    ]),
    '[]',
    JSON.stringify([
      {
        id: '22222222-3333-4444-8555-666666666666',
        credit_id: creditId,
        customer_id: creditCustomerId,
        kind: 'refund_adjustment',
        amount: 15000,
        excess_amount: 50000,
        outstanding_after: 0,
        payment_method: null,
        refund_id: 'efefefef-efef-4efe-8efe-efefefefefef',
        actor_id: adminA,
        note: 'Refund: sisa utang berkurang; kelebihan dikembalikan tunai.',
        created_at: new Date().toISOString(),
      },
    ]),
  ],
);
assert(creditRefund.rows[0].result === 'accepted', 'RPC refund berutang Admin diterima');
const afterRefund = await db.query(
  `select outstanding_amount, status from public.customer_credits where id = $1`,
  [creditId],
);
assert(
  Number(afterRefund.rows[0].outstanding_amount) === 0 &&
    afterRefund.rows[0].status === 'settled',
  'sisa utang server 0 lunas setelah refund',
);
const excessRow = await db.query(
  `select excess_amount from public.credit_payments where kind = 'refund_adjustment'`,
);
assert(Number(excessRow.rows[0].excess_amount) === 50000, 'kelebihan refund tercatat 50000');



// --- Pembelian supplier (0011): stok bertambah, harga beli, utang, cicilan. ---
const supplierId = '12121212-3434-4343-8343-343434343434';
const purchaseId = '56565656-7878-4787-8787-787878787878';
const purchaseItemId = '90909090-1212-4121-8121-121212121212';
const purchaseMoveId = '34343434-5656-4565-8565-565656565656';
const initialPaymentId = '78787878-9090-4909-8909-909090909090';
const installmentId = 'abababab-cdcd-4cdc-8cdc-cdcdcdcdcdcd';
await db.exec(`
  insert into public.suppliers (id, store_id, name, phone, address)
  values ('${supplierId}', '${storeA}', 'CV Sembako Makmur', '0812-3456-7890', 'Jl. Pasar 1');
`);
const stockBefore = await db.query(
  `select stock_on_hand, last_purchase_cost from public.products where id = $1`,
  [productA],
);
async function callSupplierPurchase({ total, paid, outstanding, status, key, hash }) {
  const rows = await db.query(
    `select public.save_supplier_purchase_atomic($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb) as result`,
    [
      storeA,
      adminA,
      key,
      hash,
      JSON.stringify({
        id: purchaseId,
        supplier_id: supplierId,
        supplier_name_snapshot: 'CV Sembako Makmur',
        purchase_date: '2026-12-22',
        total_amount: total,
        paid_amount: paid,
        outstanding_amount: outstanding,
        status,
        note: null,
        created_by: adminA,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
      JSON.stringify([
        {
          id: purchaseItemId,
          purchase_id: purchaseId,
          product_id: productA,
          product_name_snapshot: 'Beras A',
          sku_snapshot: 'SKU-A',
          quantity: 10,
          unit_cost: 60000,
          line_total: 600000,
        },
      ]),
      JSON.stringify([
        {
          id: purchaseMoveId,
          product_id: productA,
          delta: 10,
          balance_after: Number(stockBefore.rows[0].stock_on_hand) + 10,
          reason: 'purchase',
          transaction_id: null,
          purchase_id: purchaseId,
          actor_id: adminA,
          note: 'Pembelian dari CV Sembako Makmur',
          created_at: new Date().toISOString(),
        },
      ]),
      paid > 0
        ? JSON.stringify({
            id: initialPaymentId,
            purchase_id: purchaseId,
            supplier_id: supplierId,
            kind: 'initial',
            amount: paid,
            outstanding_after: outstanding,
            payment_method: 'bank_transfer_manual',
            actor_id: adminA,
            note: null,
            created_at: new Date().toISOString(),
          })
        : null,
    ],
  );
  return rows.rows[0].result;
}
// Total tidak sesuai item ditolak dan tidak ada data sebagian.
let badTotalRejected = false;
try {
  await callSupplierPurchase({
    total: 500000, paid: 200000, outstanding: 300000, status: 'partially_paid',
    key: 'supplier-purchase-bad-total', hash: 'hash-bad-total',
  });
} catch {
  badTotalRejected = true;
}
assert(badTotalRejected, 'RPC pembelian supplier menolak total tidak sesuai item');
const purchaseCountAfterBad = await db.query(
  `select count(*)::int as n from public.supplier_purchases where id = $1`,
  [purchaseId],
);
assert(purchaseCountAfterBad.rows[0].n === 0, 'pembelian gagal tidak meninggalkan data sebagian');

const purchaseResult = await callSupplierPurchase({
  total: 600000, paid: 200000, outstanding: 400000, status: 'partially_paid',
  key: `supplier_purchase:create:${purchaseId}`, hash: 'hash-purchase-1',
});
assert(purchaseResult === 'accepted', 'RPC pembelian supplier Admin diterima');
const stockAfter = await db.query(
  `select stock_on_hand, last_purchase_cost from public.products where id = $1`,
  [productA],
);
assert(
  Number(stockAfter.rows[0].stock_on_hand) ===
    Number(stockBefore.rows[0].stock_on_hand) + 10 &&
    Number(stockAfter.rows[0].last_purchase_cost) === 60000,
  'stok bertambah 10 dan harga beli terakhir 60000 setelah pembelian',
);
const moveRow = await db.query(
  `select reason, delta from public.stock_movements where purchase_id = $1`,
  [purchaseId],
);
assert(
  moveRow.rows.length === 1 && moveRow.rows[0].reason === 'purchase' &&
    Number(moveRow.rows[0].delta) === 10,
  'movement pembelian tercatat alasan purchase delta +10',
);
// Pengiriman ulang payload sama duplikat; isi berbeda konflik; stok tidak ganda.
assert(
  (await callSupplierPurchase({
    total: 600000, paid: 200000, outstanding: 400000, status: 'partially_paid',
    key: `supplier_purchase:create:${purchaseId}`, hash: 'hash-purchase-1',
  })) === 'duplicate',
  'pembelian supplier sama duplikat aman',
);
assert(
  (await callSupplierPurchase({
    total: 600000, paid: 200000, outstanding: 400000, status: 'partially_paid',
    key: `supplier_purchase:create:${purchaseId}`, hash: 'hash-purchase-lain',
  })) === 'conflict',
  'kunci sama isi pembelian berbeda konflik',
);
const stockAfterDup = await db.query(
  `select stock_on_hand from public.products where id = $1`,
  [productA],
);
assert(
  Number(stockAfterDup.rows[0].stock_on_hand) === Number(stockAfter.rows[0].stock_on_hand),
  'stok tidak bertambah ganda pada duplikat/konflik pembelian',
);
// Cicilan melebihi sisa ditolak; cicilan sah sampai lunas.
async function callSupplierPayment(id, amount) {
  const rows = await db.query(`select public.apply_supplier_payment($1,$2::jsonb) as result`, [
    storeA,
    JSON.stringify({
      id,
      purchase_id: purchaseId,
      supplier_id: supplierId,
      kind: 'installment',
      amount,
      outstanding_after: Math.max(0, 400000 - amount),
      payment_method: 'cash',
      actor_id: adminA,
      note: null,
      created_at: new Date().toISOString(),
    }),
  ]);
  return rows.rows[0].result;
}
let overpayRejected = false;
try {
  await callSupplierPayment('cdcdcdcd-efef-4efe-8efe-efefefefefef', 400001);
} catch {
  overpayRejected = true;
}
assert(overpayRejected, 'cicilan utang supplier melebihi sisa ditolak server');
assert(
  (await callSupplierPayment(installmentId, 400000)) === 'accepted',
  'cicilan utang supplier sampai lunas diterima',
);
assert(
  (await callSupplierPayment(installmentId, 400000)) === 'duplicate',
  'cicilan utang supplier sama duplikat aman',
);
const settledRow = await db.query(
  `select paid_amount, outstanding_amount, status from public.supplier_purchases where id = $1`,
  [purchaseId],
);
assert(
  Number(settledRow.rows[0].paid_amount) === 600000 &&
    Number(settledRow.rows[0].outstanding_amount) === 0 &&
    settledRow.rows[0].status === 'settled',
  'utang supplier lunas setelah cicilan',
);
// Kasir (token pengguna) ditolak RPC pembelian maupun pembayaran.
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
let cashierPurchaseRejected = false;
try {
  await callSupplierPurchase({
    total: 600000, paid: 200000, outstanding: 400000, status: 'partially_paid',
    key: 'supplier-purchase-cashier', hash: 'hash-cashier',
  });
} catch {
  cashierPurchaseRejected = true;
}
let cashierPaymentRejected = false;
try {
  await callSupplierPayment('efefefef-1212-4121-8121-121212121212', 1000);
} catch {
  cashierPaymentRejected = true;
}
await db.exec(`select set_config('test.uid', '', false)`);
assert(cashierPurchaseRejected, 'RPC pembelian supplier menolak Kasir');
assert(cashierPaymentRejected, 'RPC pembayaran utang supplier menolak Kasir');


// --- Shift kasir (0012): satu terbuka per kasir, RLS, RPC shift_id. ---
const shiftId = '12121212-5656-4787-8787-787878787878';
const shift2Id = '34343434-7878-4909-8909-909090909090';
const shiftTxId = '56565656-9090-4aba-8aba-abababababab';
await db.exec(`
  insert into public.cashier_shifts (
    id, store_id, cashier_id, cashier_name_snapshot, status,
    opening_cash, opened_at, opened_by_id
  ) values (
    '${shiftId}', '${storeA}', '${cashierA}', 'Kasir A', 'open',
    100000, now(), '${cashierA}'
  );
`);
// Shift terbuka kedua untuk kasir yang sama ditolak indeks unik parsial.
let doubleOpenBlocked = false;
try {
  await db.exec(`
    insert into public.cashier_shifts (
      id, store_id, cashier_id, cashier_name_snapshot, status,
      opening_cash, opened_at, opened_by_id
    ) values (
      '${shift2Id}', '${storeA}', '${cashierA}', 'Kasir A', 'open',
      50000, now(), '${cashierA}'
    );
  `);
} catch {
  doubleOpenBlocked = true;
}
assert(doubleOpenBlocked, 'shift terbuka kedua per kasir ditolak database');
// Aritmetika penutupan yang salah ditolak check constraint.
let badCloseBlocked = false;
try {
  await db.exec(`
    update public.cashier_shifts
    set status = 'closed', closed_at = now(), closed_by_id = '${cashierA}',
        counted_cash = 999999, expected_cash = 100000, difference_amount = 0
    where id = '${shiftId}';
  `);
} catch {
  badCloseBlocked = true;
}
assert(badCloseBlocked, 'selisih kas yang tidak sesuai ditolak database');
// RLS aktif dan kebijakan pemilik/Admin terpasang.
const shiftRls = await db.query(`
  select relrowsecurity from pg_class where relname = 'cashier_shifts'
`);
assert(shiftRls.rows[0].relrowsecurity === true, 'RLS cashier_shifts aktif');
const shiftPolicies = await db.query(`
  select policyname from pg_policies
  where tablename = 'cashier_shifts' order by policyname
`);
assert(
  shiftPolicies.rows.length === 3,
  'kebijakan RLS shift: select pemilik/Admin, insert pemilik, update pemilik/Admin',
);
// Transaksi RPC terikat shift kasir yang sama diterima dan shift_id tersimpan.
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
async function callShiftTransaction({ txId: id, key, hash, cashierId, shift }) {
  const rows = await db.query(
    `select public.save_transaction_atomic($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb) as result`,
    [
      storeA,
      cashierA,
      key,
      hash,
      JSON.stringify({
        id,
        receipt_number: `TRX-SHIFT-${key}`,
        cashier_id: cashierId,
        device_id: 'dev-db',
        status: 'completed',
        subtotal: 65000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 65000,
        payment_method: 'cash',
        amount_received: 65000,
        change_amount: 0,
        payment_reference: null,
        shift_id: shift,
        created_at: new Date().toISOString(),
      }),
      JSON.stringify([
        {
          id: generateShiftUuid(),
          transaction_id: id,
          product_id: productA,
          product_name_snapshot: 'Beras A',
          sku_snapshot: 'SKU-A',
          unit_price_snapshot: 65000,
          quantity: 1,
          discount_amount: 0,
          line_total: 65000,
        },
      ]),
      JSON.stringify([
        {
          id: generateShiftUuid(),
          product_id: productA,
          delta: -1,
          balance_after: 0,
          reason: 'sale',
          transaction_id: id,
          actor_id: cashierId,
          note: null,
          created_at: new Date().toISOString(),
        },
      ]),
      '[]',
      null,
    ],
  );
  return rows.rows[0].result;
}
let shiftUuidCounter = 0;
function generateShiftUuid() {
  shiftUuidCounter += 1;
  return `99999999-8888-4777-8666-${String(shiftUuidCounter).padStart(12, '0')}`;
}
assert(
  (await callShiftTransaction({
    txId: shiftTxId, key: 'tx-shift-1', hash: 'hash-shift-1',
    cashierId: cashierA, shift: shiftId,
  })) === 'accepted',
  'RPC transaksi terikat shift pemilik diterima',
);
const shiftTxRow = await db.query(
  `select shift_id from public.transactions where id = $1`,
  [shiftTxId],
);
assert(shiftTxRow.rows[0].shift_id === shiftId, 'shift_id transaksi tersimpan di server');
// Transaksi kasir lain yang merujuk shift ini ditolak RPC.
let foreignShiftBlocked = false;
try {
  await callShiftTransaction({
    txId: '78787878-abab-4aba-8aba-abababababab', key: 'tx-shift-2',
    hash: 'hash-shift-2', cashierId: adminA, shift: shiftId,
  });
} catch {
  foreignShiftBlocked = true;
}
assert(foreignShiftBlocked, 'RPC transaksi merujuk shift kasir lain ditolak');
// Penutupan sah oleh Admin (menutupkan shift kasir) diterima.
await db.exec(`
  update public.cashier_shifts
  set status = 'closed', closed_at = now(), closed_by_id = '${adminA}',
      counted_cash = 165000, expected_cash = 165000, difference_amount = 0,
      cash_sales_total = 65000, cash_received_total = 65000,
      transaction_count = 1, version = 2, updated_at = now()
  where id = '${shiftId}';
`);
const closedShiftRow = await db.query(
  `select status, closed_by_id, difference_amount from public.cashier_shifts where id = $1`,
  [shiftId],
);
assert(
  closedShiftRow.rows[0].status === 'closed' &&
    closedShiftRow.rows[0].closed_by_id === adminA &&
    Number(closedShiftRow.rows[0].difference_amount) === 0,
  'shift ditutupkan Admin tercatat closed_by_id Admin',
);
await db.exec(`select set_config('test.uid', '', false)`);

// --- Akuntansi lengkap (0013): jurnal manual append-only, RLS Admin. ---
const journalId = 'abababab-1212-4343-8484-121212121212';
const journalReversalId = 'cdcdcdcd-3434-4545-8585-343434343434';
const journalDoubleReversalId = 'efefefef-5656-4767-8787-565656565656';
await db.exec(`
  insert into public.journal_entries (
    id, store_id, entry_date, debit_account, credit_account, amount,
    description, created_by
  ) values (
    '${journalId}', '${storeA}', '2026-12-01', 'operating_expense', 'cash',
    7000, 'Bayar listrik', '${adminA}'
  );
  insert into public.journal_entries (
    id, store_id, entry_date, debit_account, credit_account, amount,
    description, reversal_of_id, created_by
  ) values (
    '${journalReversalId}', '${storeA}', '2026-12-02', 'cash',
    'operating_expense', 7000, 'Pembalik jurnal: salah catat',
    '${journalId}', '${adminA}'
  );
`);
// Pembalik kedua untuk jurnal yang sama ditolak indeks unik parsial.
let doubleReversalBlocked = false;
try {
  await db.exec(`
    insert into public.journal_entries (
      id, store_id, entry_date, debit_account, credit_account, amount,
      description, reversal_of_id, created_by
    ) values (
      '${journalDoubleReversalId}', '${storeA}', '2026-12-03', 'cash',
      'operating_expense', 7000, 'Pembalik kedua', '${journalId}', '${adminA}'
    );
  `);
} catch {
  doubleReversalBlocked = true;
}
assert(doubleReversalBlocked, 'pembalik jurnal kedua ditolak database');
// Akun sama dan akun di luar bagan ditolak check constraint.
let sameAccountBlocked = false;
try {
  await db.exec(`
    insert into public.journal_entries (
      id, store_id, entry_date, debit_account, credit_account, amount,
      description, created_by
    ) values (
      '12121212-abab-4cdc-8efe-121212121212', '${storeA}', '2026-12-01',
      'cash', 'cash', 1000, 'Akun sama', '${adminA}'
    );
  `);
} catch {
  sameAccountBlocked = true;
}
assert(sameAccountBlocked, 'jurnal akun debit sama dengan kredit ditolak database');
let badAccountBlocked = false;
try {
  await db.exec(`
    insert into public.journal_entries (
      id, store_id, entry_date, debit_account, credit_account, amount,
      description, created_by
    ) values (
      '34343434-cdcd-4efe-8121-343434343434', '${storeA}', '2026-12-01',
      'akun_ngawur', 'cash', 1000, 'Akun ngawur', '${adminA}'
    );
  `);
} catch {
  badAccountBlocked = true;
}
assert(badAccountBlocked, 'jurnal akun di luar bagan ditolak database');
const journalRls = await db.query(`
  select relrowsecurity from pg_class where relname = 'journal_entries'
`);
assert(journalRls.rows[0].relrowsecurity === true, 'RLS journal_entries aktif');
const journalPolicies = await db.query(`
  select policyname from pg_policies
  where tablename = 'journal_entries' order by policyname
`);
assert(
  journalPolicies.rows.length === 2,
  'kebijakan RLS jurnal: select Admin dan insert Admin, tanpa update/delete',
);


// --- Validasi migrasi 0014..0027 (kemasan, satuan dasar, desimal, operasional, sale_mode). ---
const prodCols = await db.query(`
  select column_name, data_type, column_default
  from information_schema.columns
  where table_schema = 'public' and table_name = 'products'
    and column_name in (
      'pack_size', 'discount_percent', 'pack_price', 'base_unit',
      'wholesale_min_qty', 'stock_on_hand', 'expiry_date', 'sale_mode'
    )
  order by column_name
`);
assert(
  prodCols.rows.length === 8,
  'kolom kemasan, diskon, grosir, satuan dasar, kedaluwarsa, desimal, dan sale_mode tersedia di products',
);
const saleModeCol = prodCols.rows.find((row) => row.column_name === 'sale_mode');
assert(
  saleModeCol && String(saleModeCol.column_default).includes('both'),
  'default kolom sale_mode pada products adalah both',
);

// Nilai sale_mode valid diterima dan nilai di luar daftar ditolak check constraint.
await db.exec(`
  update public.products set sale_mode = 'pack_only' where id = '${productA}';
  update public.products set sale_mode = 'unit_only' where id = '${productA}';
  update public.products set sale_mode = 'both' where id = '${productA}';
`);
console.log('ok - sale_mode both/unit_only/pack_only diterima database');

let badSaleModeBlocked = false;
try {
  await db.exec(`update public.products set sale_mode = 'invalid_mode' where id = '${productA}';`);
} catch {
  badSaleModeBlocked = true;
}
assert(badSaleModeBlocked, 'nilai sale_mode tidak valid ditolak check constraint');

// Migrasi 0027 aman dijalankan ulang (idempoten).
await db.exec(
  readFileSync(new URL('../../supabase/migrations/0027_product_sale_mode.sql', import.meta.url), 'utf8'),
);
console.log('ok - migrasi 0027_product_sale_mode.sql aman dijalankan ulang');

// Pastikan kolom kuantitas desimal (0022) bertipe numeric.
const stockCol = prodCols.rows.find((row) => row.column_name === 'stock_on_hand');
assert(stockCol && stockCol.data_type === 'numeric', 'products.stock_on_hand mendukung desimal (numeric)');

// Pastikan tabel baru dari 0014, 0025, dan 0026 mengaktifkan RLS.
const newTablesRls = await db.query(`
  select relname, relrowsecurity
  from pg_class
  where relname in (
    'login_attempts',
    'stock_opname_sessions',
    'stock_opname_items',
    'cash_drawer_movements',
    'transaction_payments',
    'daily_expenses',
    'supplier_returns',
    'supplier_return_items'
  )
  order by relname
`);
assert(
  newTablesRls.rows.length === 8 && newTablesRls.rows.every((r) => r.relrowsecurity === true),
  'semua tabel baru migrasi 0014..0026 ada dan RLS aktif',
);

// --- Validasi migrasi 0028 (save_transaction_atomic dengan pembulatan tunai & catatan pesanan). ---
await db.exec(`select set_config('test.uid', '${cashierA}', false)`);
async function callRoundingTx({
  id,
  key,
  grandTotal,
  roundingAmount,
  amountReceived,
  changeAmount,
  paymentMethod = 'cash',
  orderNote = null,
}) {
  const rows = await db.query(
    `select public.save_transaction_atomic($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb) as result`,
    [
      storeA,
      cashierA,
      key,
      `hash-${key}`,
      JSON.stringify({
        id,
        receipt_number: `TRX-RND-${key}`,
        cashier_id: cashierA,
        device_id: 'dev-db',
        status: 'completed',
        subtotal: grandTotal,
        discount_total: 0,
        tax_total: 0,
        grand_total: grandTotal,
        payment_method: paymentMethod,
        amount_received: amountReceived,
        change_amount: changeAmount,
        rounding_amount: roundingAmount,
        order_note: orderNote,
        payment_reference: null,
        created_at: new Date().toISOString(),
      }),
      JSON.stringify([
        {
          id: generateShiftUuid(),
          transaction_id: id,
          product_id: productA,
          product_name_snapshot: 'Beras A',
          sku_snapshot: 'SKU-A',
          unit_price_snapshot: grandTotal,
          quantity: 1,
          discount_amount: 0,
          line_total: grandTotal,
        },
      ]),
      JSON.stringify([
        {
          id: generateShiftUuid(),
          product_id: productA,
          delta: -1,
          balance_after: 0,
          reason: 'sale',
          transaction_id: id,
          actor_id: cashierA,
          note: null,
          created_at: new Date().toISOString(),
        },
      ]),
      '[]',
      null,
    ],
  );
  return rows.rows[0].result;
}

const rndTxDownExactId = '28282828-1111-4111-8111-111111111111';
assert(
  (await callRoundingTx({
    id: rndTxDownExactId,
    key: 'tx-rnd-down-exact',
    grandTotal: 15040,
    roundingAmount: -40,
    amountReceived: 15000,
    changeAmount: 0,
    orderNote: 'Tanpa kantong',
  })) === 'accepted',
  'RPC 0028 menerima tunai pembulatan turun (-40) dengan uang pas 15.000',
);
const rndDownRow = await db.query(
  `select rounding_amount, order_note from public.transactions where id = $1`,
  [rndTxDownExactId],
);
assert(
  Number(rndDownRow.rows[0].rounding_amount) === -40 &&
    rndDownRow.rows[0].order_note === 'Tanpa kantong',
  'RPC 0028 menyimpan rounding_amount dan order_note secara atomik ke public.transactions',
);

const rndTxUpId = '28282828-2222-4222-8222-222222222222';
assert(
  (await callRoundingTx({
    id: rndTxUpId,
    key: 'tx-rnd-up',
    grandTotal: 15060,
    roundingAmount: 40,
    amountReceived: 20000,
    changeAmount: 4900,
  })) === 'accepted',
  'RPC 0028 menerima tunai pembulatan naik (+40) dengan kembalian 4.900',
);

let forgedRoundingBlocked = false;
try {
  await callRoundingTx({
    id: '28282828-3333-4333-8333-333333333333',
    key: 'tx-rnd-forged',
    grandTotal: 15040,
    roundingAmount: -540,
    amountReceived: 14500,
    changeAmount: 0,
  });
} catch {
  forgedRoundingBlocked = true;
}
assert(forgedRoundingBlocked, 'RPC 0028 menolak rounding_amount di luar aturan resmi Rp100');

let badChangeRoundingBlocked = false;
try {
  await callRoundingTx({
    id: '28282828-4444-4444-8444-444444444444',
    key: 'tx-rnd-bad-change',
    grandTotal: 15040,
    roundingAmount: -40,
    amountReceived: 20000,
    changeAmount: 4960,
  });
} catch {
  badChangeRoundingBlocked = true;
}
assert(badChangeRoundingBlocked, 'RPC 0028 menolak kembalian yang tidak memperhitungkan pembulatan');

let nonCashRoundingBlocked = false;
try {
  await callRoundingTx({
    id: '28282828-5555-4555-8555-555555555555',
    key: 'tx-rnd-qris',
    grandTotal: 15040,
    roundingAmount: -40,
    amountReceived: 15000,
    changeAmount: 0,
    paymentMethod: 'qris_manual',
  });
} catch {
  nonCashRoundingBlocked = true;
}
assert(nonCashRoundingBlocked, 'RPC 0028 menolak pembulatan pada metode non-tunai');

await db.exec(`select set_config('test.uid', '', false)`);
await db.exec(
  readFileSync(new URL('../../supabase/migrations/0028_cash_rounding_sync.sql', import.meta.url), 'utf8'),
);
console.log('ok - migrasi 0028_cash_rounding_sync.sql aman dijalankan ulang');

// --- Validasi migrasi 0029 (indeks optimasi kueri sinkronisasi & relasional). ---
await db.exec(
  readFileSync(
    new URL('../../supabase/migrations/0029_query_optimization_indexes.sql', import.meta.url),
    'utf8',
  ),
);
console.log('ok - migrasi 0029_query_optimization_indexes.sql aman dijalankan ulang');

const expectedOptIndexes = [
  'idx_supplier_returns_store_synced',
  'idx_tx_items_store_tx',
  'idx_supplier_purchase_items_store_purchase',
  'idx_supplier_payments_store_purchase',
  'idx_supplier_return_items_store_product',
  'idx_stock_movements_store_tx',
  'idx_stock_movements_store_return',
  'idx_customer_credits_store_tx',
  'idx_point_ledger_store_tx',
];
const optIndexes = await db.query(
  `select indexname from pg_indexes where schemaname = 'public' and indexname = any($1::text[]) order by indexname`,
  [expectedOptIndexes],
);
assert(
  optIndexes.rows.length === expectedOptIndexes.length,
  `seluruh ${expectedOptIndexes.length} indeks optimasi migrasi 0029 terpasang di Postgres`,
);

console.log('\nSemua validasi migrasi lokal lulus.');
await db.close();
