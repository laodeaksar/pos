import { z } from 'zod';
import type {
  AuditLogRecord,
  BundleRecord,
  CashierShiftRecord,
  CategoryRecord,
  CreditCustomerRecord,
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  MemberRecord,
  PointLedgerRecord,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StoreSettingsRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  auditLogPayloadSchema,
  cashDrawerMovementPayloadSchema,
  cashierShiftPayloadSchema,
  creditCustomerPayloadSchema,
  creditPaymentPayloadSchema,
  customerCreditPayloadSchema,
  dailyExpensePayloadSchema,
  journalEntryPayloadSchema,
  pointLedgerPayloadSchema,
  stockOpnameSessionPushPayloadSchema,
  supplierPayloadSchema,
  supplierPaymentPayloadSchema,
  supplierPurchasePushPayloadSchema,
  supplierReturnPushPayloadSchema,
  transactionPushPayloadSchema,
  verifyTransactionTotalsOnServer,
  type OutboxPushItem,
  type SyncPullResponse,
  type SyncPushItemResult,
  type SyncPushRequest,
  type SyncPushResponse,
} from '@/features/sync/sync.types';
import { normalizeFeatureFlags } from '@/lib/feature-flags';
import {
  computeRefundCreditAdjustment,
  creditStatusFor,
} from '@/lib/customer-credit';
import { supplierPurchaseStatusFor } from '@/lib/supplier-purchases';
import { validateShiftRecordConsistency } from '@/lib/cashier-shift';
import { getAccount, isAccountCode, validateManualJournalInput } from '@/lib/accounting';
import {
  computePointsDiscountAmount,
  computePointsEarned,
  computeRefundPointAdjustment,
} from '@/lib/loyalty';
import {
  hasPackUnit,
  isPackMultiple,
  normalizeProductSaleMode,
  resolvePackSalePrice,
  resolveProductSaleMode,
} from '@/lib/pack';
import { normalizeBaseUnit, packContainerLabel } from '@/lib/unit';
import {
  isWholesalePriceAbovePurchaseCost,
  normalizeAndValidateProductWholesale,
} from '@/lib/wholesale';
import type { VerifiedServerUser } from './auth';
import type { SyncPersistenceStore } from './sync.store';

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => `${JSON.stringify(key)}:${stableStringify(val)}`);
  return `{${entries.join(',')}}`;
}

/** Hash isi payload untuk mendeteksi idempotency_key sama dengan isi berbeda (Fase 4). */
export async function hashSyncPayload(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(stableStringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

const categoryPayloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

const productPayloadSchema = z.object({
  id: z.string().min(1),
  sku: z.string().trim().min(1).max(60),
  barcode: z.string().nullable().optional(),
  name: z.string().trim().min(1).max(160),
  category_id: z.string().nullable(),
  price: z.number().int().min(0),
  wholesale_price: z.number().int().min(0).nullable().optional(),
  wholesale_min_qty: z.number().int().min(1).max(10000).nullable().optional(),
  base_unit: z.enum(['pcs', 'kg', 'butir', 'liter']).optional(),
  pack_size: z.number().positive().max(10000).nullable().optional(),
  pack_price: z.number().int().min(0).nullable().optional(),
  sale_mode: z.enum(['both', 'unit_only', 'pack_only']).optional(),
  discount_percent: z.number().int().min(0).max(100).nullable().optional(),
  last_purchase_cost: z.number().int().min(0).nullable().optional(),
  stock_on_hand: z.number(),
  low_stock_threshold: z.number().int().min(0),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

const stockMovementPayloadSchema = z.object({
  id: z.string().min(1),
  product_id: z.string().min(1),
  delta: z.number().refine((d) => d !== 0, 'Perubahan stok tidak boleh 0.'),
  balance_after: z.number(),
  reason: z.enum([
    'initial',
    'sale',
    'refund',
    'adjustment',
    'override_sale',
    'purchase',
    'supplier_return',
  ]),
  transaction_id: z.string().nullable(),
  purchase_id: z.string().nullable().optional(),
  return_id: z.string().nullable().optional(),
  actor_id: z.string().min(1),
  note: z.string().nullable().optional(),
  created_at: z.string().min(1),
});

const refundPushPayloadSchema = z.object({
  refund: z.object({
    id: z.string().min(1),
    transaction_id: z.string().min(1),
    admin_id: z.string().min(1),
    reason: z.string().trim().min(3),
    refund_total: z.number().int().min(0),
    points_earned_reversed: z.number().int().min(0).optional().default(0),
    points_redeemed_returned: z.number().int().min(0).optional().default(0),
    credit_adjustment_amount: z.number().int().min(0).optional().default(0),
    credit_excess_amount: z.number().int().min(0).optional().default(0),
    items: z
      .array(
        z.object({
          transaction_item_id: z.string().min(1),
          product_id: z.string().min(1),
          product_name_snapshot: z.string().min(1),
          sku_snapshot: z.string().min(1),
          quantity: z.number().positive(),
          refund_amount: z.number().int().min(0),
        }),
      )
      .optional(),
    created_at: z.string().min(1),
  }),
  transaction_id: z.string().min(1),
  transaction_status: z.enum(['completed', 'refunded', 'partially_refunded']),
  stock_movements: z.array(stockMovementPayloadSchema).default([]),
  point_entries: z.array(pointLedgerPayloadSchema).optional(),
  credit_adjustments: z.array(creditPaymentPayloadSchema).optional(),
});

const memberPayloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  phone: z.string().max(20).nullable(),
  points: z.number().int(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

const bundlePayloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  items: z
    .array(
      z.object({
        product_id: z.string().min(1),
        quantity: z.number().int().min(1),
      }),
    )
    .min(1),
  package_price: z.number().int().min(0),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

const settingsPayloadSchema = z.object({
  id: z.literal('default'),
  store_name: z.string().trim().min(2).max(120),
  store_address: z.string().max(250),
  store_phone: z.string().max(50),
  receipt_footer: z.string().max(250),
  tax_enabled: z.boolean(),
  tax_rate_percent: z.number().min(0).max(100),
  receipt_width_mm: z.union([z.literal(58), z.literal(80)]).transform(() => 58 as const),
  default_low_stock_threshold: z.number().int().min(0),
  feature_flags: z.record(z.string(), z.boolean()).optional().default({}),
  accounting_locked_through: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  version: z.number().int().min(1),
  updated_at: z.string().min(1),
});

function isAdminOnlyEntity(item: OutboxPushItem): boolean {
  // Pelanggan utang boleh dibuat Kasir (di pembayaran Kasir); mengubah/
  // menghapus pelanggan, utang manual/koreksi/hapus khusus Admin. Cicilan
  // boleh Kasir; penyesuaian refund masuk atomik bersama refund Admin.
  if (item.entity_type === 'credit_customer') return item.operation !== 'create';
  if (item.entity_type === 'customer_credit') return true;
  if (item.entity_type === 'credit_payment') {
    return item.payload.kind !== 'installment';
  }
  if (
    item.entity_type === 'category' ||
    item.entity_type === 'product' ||
    item.entity_type === 'bundle' ||
    item.entity_type === 'member' ||
    item.entity_type === 'supplier' ||
    item.entity_type === 'supplier_purchase' ||
    item.entity_type === 'supplier_payment' ||
    item.entity_type === 'supplier_return' ||
    item.entity_type === 'stock_opname_session' ||
    item.entity_type === 'daily_expense' ||
    item.entity_type === 'journal_entry' ||
    item.entity_type === 'point_ledger' ||
    item.entity_type === 'refund' ||
    item.entity_type === 'settings'
  ) {
    return true;
  }
  if (item.entity_type === 'stock_movement') {
    const reason = item.payload.reason;
    return reason !== 'sale';
  }
  return false;
}

/**
 * Memproses batch outbox dari perangkat kasir di sisi server secara berurutan:
 * - Memeriksa peran Admin vs Kasir per jenis entitas.
 * - Mencegah duplikasi menggunakan `sync_receipts` + kunci unik entitas.
 * - Menghitung ulang total transaksi di server.
 * - Mendeteksi konflik versi produk/kategori/pengaturan tanpa menimpa diam-diam.
 */
export async function processSyncPushBatch(
  store: SyncPersistenceStore,
  user: VerifiedServerUser,
  request: SyncPushRequest,
): Promise<SyncPushResponse> {
  const serverTime = new Date().toISOString();
  const results: SyncPushItemResult[] = [];

  // Cache khusus satu batch permintaan ini (terisolasi per user.storeId) untuk menghilangkan N+1.
  const productCache = new Map<string, ProductRecord | null>();
  const bundleCache = new Map<string, BundleRecord | null>();
  let settingsLoaded = false;
  let cachedSettings: StoreSettingsRecord | null = null;

  const getProductsBatch = async (ids: string[]): Promise<Map<string, ProductRecord>> => {
    const missing = Array.from(new Set(ids)).filter((id) => !productCache.has(id));
    if (missing.length > 0) {
      if (store.getProductsByIds) {
        const fetched = await store.getProductsByIds(user.storeId, missing);
        for (const id of missing) {
          productCache.set(id, fetched.get(id) ?? null);
        }
      } else {
        const fetched = await Promise.all(
          missing.map((id) => store.getProduct(user.storeId, id)),
        );
        missing.forEach((id, idx) => {
          productCache.set(id, fetched[idx] ?? null);
        });
      }
    }
    const resolved = new Map<string, ProductRecord>();
    for (const id of ids) {
      const product = productCache.get(id);
      if (product) resolved.set(id, product);
    }
    return resolved;
  };

  const getProductCached = async (id: string): Promise<ProductRecord | null> => {
    if (!productCache.has(id)) {
      await getProductsBatch([id]);
    }
    return productCache.get(id) ?? null;
  };

  const getBundlesBatch = async (ids: string[]): Promise<Map<string, BundleRecord>> => {
    const missing = Array.from(new Set(ids)).filter((id) => !bundleCache.has(id));
    if (missing.length > 0) {
      if (store.getBundlesByIds) {
        const fetched = await store.getBundlesByIds(user.storeId, missing);
        for (const id of missing) {
          bundleCache.set(id, fetched.get(id) ?? null);
        }
      } else {
        const fetched = await Promise.all(
          missing.map((id) => store.getBundle(user.storeId, id)),
        );
        missing.forEach((id, idx) => {
          bundleCache.set(id, fetched[idx] ?? null);
        });
      }
    }
    const resolved = new Map<string, BundleRecord>();
    for (const id of ids) {
      const bundle = bundleCache.get(id);
      if (bundle) resolved.set(id, bundle);
    }
    return resolved;
  };

  const getBundleCached = async (id: string): Promise<BundleRecord | null> => {
    if (!bundleCache.has(id)) {
      await getBundlesBatch([id]);
    }
    return bundleCache.get(id) ?? null;
  };

  const getSettingsCached = async (): Promise<StoreSettingsRecord | null> => {
    if (!settingsLoaded) {
      cachedSettings = await store.getSettings(user.storeId);
      settingsLoaded = true;
    }
    return cachedSettings;
  };

  // Prefetch sync_receipts sekali untuk seluruh item non-atomik yang lolos cek peran.
  let knownReceipts: Set<string> | null = null;
  if (store.getExistingReceipts) {
    const receiptKeys = request.items
      .filter(
        (item) =>
          !(isAdminOnlyEntity(item) && user.role !== 'admin') &&
          item.entity_type !== 'transaction' &&
          item.entity_type !== 'refund' &&
          item.entity_type !== 'supplier_purchase',
      )
      .map((item) => item.idempotency_key);
    knownReceipts =
      receiptKeys.length > 0
        ? await store.getExistingReceipts(user.storeId, receiptKeys)
        : new Set<string>();
  }

  for (const item of request.items) {
    const baseMeta = {
      outbox_id: item.outbox_id,
      idempotency_key: item.idempotency_key,
      entity_type: item.entity_type,
      entity_id: item.entity_id,
    };

    // 1. Pemeriksaan peran otoritatif di server
    if (isAdminOnlyEntity(item) && user.role !== 'admin') {
      results.push({
        ...baseMeta,
        status: 'rejected',
        message: 'Akses ditolak: perubahan ini hanya diizinkan untuk akun Admin.',
      });
      continue;
    }

    // 2. Cek anti-duplikat melalui sync_receipts.
    // Transaksi/refund dicek di dalam transaksi database atomik (Fase 4).
    const isAtomicEntity =
      item.entity_type === 'transaction' ||
      item.entity_type === 'refund' ||
      item.entity_type === 'supplier_purchase';
    const alreadyAccepted = isAtomicEntity
      ? false
      : knownReceipts
        ? knownReceipts.has(item.idempotency_key)
        : await store.hasReceipt(user.storeId, item.idempotency_key);
    if (alreadyAccepted) {
      results.push({
        ...baseMeta,
        status: 'duplicate',
        message: 'Data sudah pernah diterima server sebelumnya.',
      });
      continue;
    }

    try {
      if (item.entity_type === 'transaction') {
        const parsed = transactionPushPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data transaksi tidak valid.',
          });
          continue;
        }

        const totalCheck = verifyTransactionTotalsOnServer(parsed.data);
        if (!totalCheck.ok) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: totalCheck.message,
          });
          continue;
        }

        // Produk terkait wajib sudah diterima server lebih dulu (urutan bootstrap Fase 3),
        // dan wajib milik toko pengguna yang terautentikasi. Diambil sekali secara batch.
        const uniqueProductIds = Array.from(
          new Set(parsed.data.items.map((itemRow) => itemRow.product_id)),
        );
        const serverProducts = await getProductsBatch(uniqueProductIds);
        let unknownProduct = false;
        for (const itemRow of parsed.data.items) {
          if (!serverProducts.has(itemRow.product_id)) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message:
                'Produk pada transaksi ini belum diterima server. Sinkronkan data produk terlebih dahulu, lalu coba lagi.',
            });
            unknownProduct = true;
            break;
          }
        }
        if (unknownProduct) {
          continue;
        }

        // --- Otorisasi transaksi di server (Fase 5) ---
        // Identitas kasir diambil dari sesi terautentikasi, bukan klaim payload.
        const tx = parsed.data.transaction;
        const rejectTx = (message: string) => {
          results.push({ ...baseMeta, status: 'rejected', message });
        };

        if (user.role === 'cashier' && tx.cashier_id !== user.id) {
          rejectTx('Identitas kasir pada transaksi tidak sesuai dengan akun yang masuk.');
          continue;
        }

        // Diskon paket resmi diverifikasi terhadap definisi paket Admin di
        // server; hanya diskon di luar paket yang menunggu persetujuan Admin.
        let bundleDiscountTotal = 0;
        let bundleInvalid: string | null = null;
        const bundleLines = new Map<string, typeof parsed.data.items>();
        for (const row of parsed.data.items) {
          if (!row.bundle_id) continue;
          const lines = bundleLines.get(row.bundle_id) ?? [];
          lines.push(row);
          bundleLines.set(row.bundle_id, lines);
        }
        const serverBundles =
          bundleLines.size > 0
            ? await getBundlesBatch(Array.from(bundleLines.keys()))
            : new Map<string, BundleRecord>();
        for (const [bundleId, lines] of bundleLines.entries()) {
          const bundle = serverBundles.get(bundleId) ?? null;
          if (!bundle) {
            bundleInvalid =
              'Paket promo pada transaksi ini belum diterima server. Sinkronkan paket terlebih dahulu, lalu coba lagi.';
            break;
          }
          const componentQty = new Map(bundle.items.map((i) => [i.product_id, i.quantity]));
          let bundleQty: number | null = null;
          let gross = 0;
          let discount = 0;
          let valid = lines.length === bundle.items.length;
          for (const line of lines) {
            const perBundle = componentQty.get(line.product_id);
            if (!perBundle || line.quantity % perBundle !== 0) {
              valid = false;
              break;
            }
            const qty = line.quantity / perBundle;
            if (bundleQty === null) bundleQty = qty;
            else if (bundleQty !== qty) {
              valid = false;
              break;
            }
            gross += line.unit_price_snapshot * line.quantity;
            discount += line.discount_amount;
          }
          const expectedDiscount =
            valid && bundleQty !== null
              ? Math.max(0, gross - bundle.package_price * bundleQty)
              : -1;
          if (!valid || discount !== expectedDiscount) {
            bundleInvalid = 'Diskon paket transaksi tidak sesuai definisi paket resmi.';
            break;
          }
          bundleDiscountTotal += discount;
        }
        if (bundleInvalid) {
          rejectTx(bundleInvalid);
          continue;
        }
        let txAlreadyOnServerCached: boolean | null = null;
        const isTxAlreadyOnServer = async (): Promise<boolean> => {
          if (txAlreadyOnServerCached === null) {
            txAlreadyOnServerCached = await store.hasTransaction(user.storeId, tx.id);
          }
          return txAlreadyOnServerCached;
        };

        // Potongan poin resmi diverifikasi server terhadap saldo member
        // dan aturan 1 poin = Rp100; ini pengecualian terdefinisi dari
        // aturan diskon Admin (seperti paket bundle), sehingga transaksi
        // kasir dengan potongan poin sah tidak tertahan. Potongan yang
        // melebihi saldo poin atau total transaksi ditolak.
        const pointsRedeemed = tx.points_redeemed ?? 0;
        const pointsDiscountAmount = tx.points_discount_amount ?? 0;
        const pointsEarned = tx.points_earned ?? 0;
        const pointEntries = parsed.data.point_entries ?? [];
        let loyaltyInvalid: string | null = null;
        if (!tx.member_id) {
          if (
            pointsRedeemed !== 0 ||
            pointsDiscountAmount !== 0 ||
            pointsEarned !== 0 ||
            pointEntries.length !== 0
          ) {
            loyaltyInvalid = 'Data poin transaksi tanpa member tidak valid.';
          }
        } else {
          const [member, txAlreadyOnServer] = await Promise.all([
            store.getMember(user.storeId, tx.member_id),
            isTxAlreadyOnServer(),
          ]);
          if (!member && !txAlreadyOnServer) {
            loyaltyInvalid =
              'Member pada transaksi ini belum diterima server. Sinkronkan data member terlebih dahulu, lalu coba lagi.';
          } else if (pointsDiscountAmount !== computePointsDiscountAmount(pointsRedeemed)) {
            loyaltyInvalid = 'Potongan poin tidak sesuai aturan 1 poin = Rp100.';
          } else if (pointsEarned !== computePointsEarned(tx.grand_total)) {
            loyaltyInvalid =
              'Poin yang didapat tidak sesuai aturan 1 poin per Rp10.000 total bersih.';
          } else if (member && !txAlreadyOnServer && pointsRedeemed > member.points) {
            loyaltyInvalid = 'Poin yang ditukar melebihi saldo poin member di server.';
          } else {
            const expectedEntries: Array<{ reason: string; delta: number }> = [
              ...(pointsRedeemed > 0
                ? [{ reason: 'redeem', delta: -pointsRedeemed }]
                : []),
              ...(pointsEarned > 0 ? [{ reason: 'earn', delta: pointsEarned }] : []),
            ];
            const entriesMatch =
              pointEntries.length === expectedEntries.length &&
              expectedEntries.every((expected) =>
                pointEntries.some(
                  (entry) =>
                    entry.reason === expected.reason &&
                    entry.delta === expected.delta &&
                    entry.member_id === tx.member_id &&
                    entry.transaction_id === tx.id &&
                    entry.refund_id === null &&
                    entry.actor_id === tx.cashier_id,
                ),
              );
            if (!entriesMatch) {
              loyaltyInvalid = 'Riwayat poin transaksi tidak sesuai data poin transaksi.';
            }
          }
        }
        if (loyaltyInvalid) {
          rejectTx(loyaltyInvalid);
          continue;
        }

        // Utang resmi diverifikasi server: catatan utang persis menutup
        // kekurangan pembayaran dan pelanggan dikenal server, sehingga
        // transaksi kasir bayar-sebagian tidak tertahan. Pembayaran kurang
        // tanpa utang resmi sudah ditolak verifyTransactionTotalsOnServer.
        const creditAmount = tx.credit_amount ?? 0;
        const creditPayload = parsed.data.credit ?? null;
        let creditInvalid: string | null = null;
        if (!creditPayload) {
          if (creditAmount !== 0 || tx.credit_customer_id) {
            creditInvalid = 'Data utang transaksi tidak lengkap.';
          }
        } else {
          const [creditCustomer, txAlreadyOnServer] = await Promise.all([
            store.getCreditCustomer(user.storeId, creditPayload.customer_id),
            isTxAlreadyOnServer(),
          ]);
          if (!creditCustomer && !txAlreadyOnServer) {
            creditInvalid =
              'Pelanggan utang pada transaksi ini belum diterima server. Sinkronkan data pelanggan terlebih dahulu, lalu coba lagi.';
          } else if (creditPayload.created_by !== tx.cashier_id) {
            creditInvalid = 'Pencatat utang transaksi tidak sesuai kasir transaksi.';
          } else if (
            creditPayload.customer_name_snapshot !== tx.credit_customer_name_snapshot
          ) {
            creditInvalid = 'Nama pelanggan utang tidak sesuai snapshot transaksi.';
          }
        }
        if (creditInvalid) {
          rejectTx(creditInvalid);
          continue;
        }

        // Shift transaksi (bila terikat) wajib dikenal server dan milik
        // kasir transaksi; buka shift disinkronkan mendahului transaksi.
        const shiftId = tx.shift_id ?? null;
        if (shiftId) {
          const [shift, txAlreadyOnServer] = await Promise.all([
            store.getCashierShift(user.storeId, shiftId),
            isTxAlreadyOnServer(),
          ]);
          if (!shift && !txAlreadyOnServer) {
            rejectTx(
              'Shift pada transaksi ini belum diterima server. Sinkronkan shift terlebih dahulu, lalu coba lagi.',
            );
            continue;
          }
          if (shift && shift.cashier_id !== tx.cashier_id) {
            rejectTx('Shift pada transaksi ini bukan milik kasir transaksi.');
            continue;
          }
        }

        // Verifikasi item mode kemasan & grosir terhadap pengaturan produk di server
        // agar harga per kemasan/grosir tidak dapat dimanipulasi kasir.
        let packInvalid: string | null = null;
        for (const row of parsed.data.items) {
          if (row.price_type === 'wholesale' && row.sale_unit !== 'pack') {
            packInvalid =
              'Harga grosir hanya berlaku untuk penjualan dalam bentuk kemasan (pack/karung).';
            break;
          }
          const serverProduct = serverProducts.get(row.product_id);
          const isBundleItem = Boolean(row.bundle_id);
          if (!isBundleItem && serverProduct) {
            const effectiveSaleMode = resolveProductSaleMode(serverProduct);
            const baseUnit = normalizeBaseUnit(serverProduct.base_unit);
            const containerLower = packContainerLabel(baseUnit).toLowerCase();
            if (effectiveSaleMode === 'unit_only' && row.sale_unit === 'pack') {
              packInvalid = `Produk ini hanya dijual per ${baseUnit} (Satuan saja).`;
              break;
            }
            if (
              effectiveSaleMode === 'pack_only' &&
              hasPackUnit(serverProduct.pack_size) &&
              (row.sale_unit !== 'pack' || !isPackMultiple(row.quantity, serverProduct.pack_size))
            ) {
              packInvalid = `Produk ini hanya dijual per ${containerLower} (${serverProduct.pack_size} ${baseUnit}).`;
              break;
            }
          }
          if (row.sale_unit !== 'pack') {
            continue;
          }
          if (
            !serverProduct ||
            !hasPackUnit(serverProduct.pack_size) ||
            row.pack_size_snapshot !== serverProduct.pack_size
          ) {
            if (user.role !== 'admin') {
              packInvalid = 'Satuan pack pada transaksi tidak sesuai pengaturan produk di server.';
              break;
            }
            continue;
          }
          if (row.price_type === 'wholesale') {
            const packCount = row.quantity / row.pack_size_snapshot;
            const minQty = serverProduct.wholesale_min_qty ?? null;
            if (serverProduct.wholesale_price == null || minQty == null || minQty < 1) {
              if (user.role !== 'admin') {
                packInvalid = 'Harga grosir atau batas minimum produk belum diatur di server.';
                break;
              }
              continue;
            }
            if (packCount < minQty && user.role !== 'admin') {
              packInvalid =
                'Jumlah kemasan pada item grosir belum mencapai batas minimum di server.';
              break;
            }
            if (
              !isWholesalePriceAbovePurchaseCost(
                serverProduct.wholesale_price,
                serverProduct.last_purchase_cost,
                serverProduct.pack_size,
              ) &&
              user.role !== 'admin'
            ) {
              packInvalid =
                'Harga grosir produk nonaktif di server karena kurang atau sama dengan harga beli kemasan.';
              break;
            }
            if (
              row.pack_price_snapshot !== serverProduct.wholesale_price &&
              user.role !== 'admin'
            ) {
              packInvalid = 'Harga grosir kemasan transaksi tidak sesuai pengaturan produk di server.';
              break;
            }
            continue;
          }
          const expectedPackPrice = resolvePackSalePrice(
            row.unit_price_snapshot,
            row.pack_size_snapshot,
            serverProduct.pack_price ?? null,
          );
          if (row.pack_price_snapshot !== expectedPackPrice && user.role !== 'admin') {
            packInvalid = 'Harga pack transaksi tidak sesuai pengaturan produk di server.';
            break;
          }
        }
        if (packInvalid) {
          rejectTx(packInvalid);
          continue;
        }

        // Diskon tetap produk resmi hanya berlaku untuk penjualan per pack non-grosir
        // dan diverifikasi terhadap discount_percent produk di server.
        let productDiscountTotal = 0;
        for (const row of parsed.data.items) {
          if (row.bundle_id) continue;
          if (row.price_type === 'wholesale') continue;
          if (
            row.sale_unit !== 'pack' ||
            !hasPackUnit(row.pack_size_snapshot) ||
            row.pack_price_snapshot == null
          ) {
            continue;
          }
          const serverProduct = serverProducts.get(row.product_id);
          if (!hasPackUnit(serverProduct?.pack_size)) continue;
          const percent = serverProduct?.discount_percent ?? 0;
          if (percent > 0) {
            const grossLine = row.pack_price_snapshot * (row.quantity / row.pack_size_snapshot);
            productDiscountTotal += Math.round((grossLine * percent) / 100);
          }
        }
        const nonBundleDiscount =
          tx.discount_total - bundleDiscountTotal - pointsDiscountAmount - productDiscountTotal;
        if (nonBundleDiscount < 0) {
          rejectTx('Total diskon transaksi tidak sesuai diskon paket dan potongan poin.');
          continue;
        }
        const hasDiscount = nonBundleDiscount > 0;
        const hasOverride = parsed.data.stock_movements.some(
          (move) => move.reason === 'override_sale' || move.balance_after < 0,
        );
        if ((hasDiscount || hasOverride) && user.role !== 'admin') {
          rejectTx(
            'Transaksi dengan diskon atau override stok menunggu persetujuan Admin untuk sinkronisasi. Data tetap aman di perangkat.',
          );
          continue;
        }

        // Riwayat stok wajib cocok dengan item transaksi dan aktornya.
        const qtyByProduct = new Map<string, number>();
        for (const row of parsed.data.items) {
          qtyByProduct.set(row.product_id, (qtyByProduct.get(row.product_id) ?? 0) + row.quantity);
        }
        let movementMismatch = false;
        const deltaByProduct = new Map<string, number>();
        for (const move of parsed.data.stock_movements) {
          if (
            move.transaction_id !== tx.id ||
            (move.reason !== 'sale' && move.reason !== 'override_sale') ||
            !serverProducts.has(move.product_id) ||
            (user.role === 'cashier' && move.actor_id !== user.id)
          ) {
            movementMismatch = true;
            break;
          }
          deltaByProduct.set(move.product_id, (deltaByProduct.get(move.product_id) ?? 0) + move.delta);
        }
        if (!movementMismatch) {
          for (const [productId, qty] of qtyByProduct) {
            if ((deltaByProduct.get(productId) ?? 0) !== -qty) {
              movementMismatch = true;
              break;
            }
          }
        }
        if (movementMismatch) {
          rejectTx('Riwayat stok transaksi tidak sesuai dengan item penjualan.');
          continue;
        }

        // Pajak diperiksa terhadap pengaturan toko di server (di-cache per batch).
        const serverSettings = await getSettingsCached();
        if (serverSettings) {
          const taxableBase = tx.subtotal - (tx.discount_total - pointsDiscountAmount);
          const expectedTax =
            serverSettings.tax_enabled && serverSettings.tax_rate_percent > 0
              ? Math.round((taxableBase * serverSettings.tax_rate_percent) / 100)
              : 0;
          if (Math.abs(tx.tax_total - expectedTax) > 1) {
            rejectTx('Nominal pajak transaksi tidak sesuai pengaturan toko.');
            continue;
          }
        }

        // Harga snapshot boleh berbeda dari harga server terbaru (perubahan
        // harga offline), tetapi perbedaan dicatat untuk audit.
        const priceDifferences = parsed.data.items
          .filter((row) => {
            const serverProduct = serverProducts.get(row.product_id);
            if (!serverProduct) return true;
            if (row.price_type === 'wholesale') {
              return (
                serverProduct.price !== row.unit_price_snapshot ||
                (serverProduct.wholesale_price ?? null) !== (row.pack_price_snapshot ?? null)
              );
            }
            return serverProduct.price !== row.unit_price_snapshot;
          })
          .map((row) => ({
            product_id: row.product_id,
            snapshot_price: row.unit_price_snapshot,
            server_price: serverProducts.get(row.product_id)?.price ?? null,
          }));

        const txRecord: TransactionRecord = {
          ...parsed.data.transaction,
          payment_reference: parsed.data.transaction.payment_reference ?? null,
          member_id: parsed.data.transaction.member_id ?? null,
          member_name_snapshot: parsed.data.transaction.member_name_snapshot ?? null,
          points_redeemed: pointsRedeemed,
          points_discount_amount: pointsDiscountAmount,
          points_earned: pointsEarned,
          credit_customer_id: tx.credit_customer_id ?? null,
          credit_customer_name_snapshot: tx.credit_customer_name_snapshot ?? null,
          credit_amount: creditAmount,
          shift_id: shiftId,
          is_split_payment: Boolean(tx.is_split_payment),
          sync_status: 'synced',
          synced_at: serverTime,
        };
        const movements: StockMovementRecord[] = parsed.data.stock_movements.map((m) => ({
          ...m,
          purchase_id: m.purchase_id ?? null,
          note: m.note ?? null,
          sync_status: 'synced',
        }));

        const atomicResult = await store.saveTransactionAtomic({
          storeId: user.storeId,
          actorId: user.id,
          idempotencyKey: item.idempotency_key,
          payloadHash: await hashSyncPayload(item.payload),
          transaction: txRecord,
          items: parsed.data.items,
          payments: parsed.data.payments?.map((leg) => ({
            ...leg,
            payment_reference: leg.payment_reference ?? null,
          })),
          movements,
          pointEntries: pointEntries.map((entry) => ({
            ...entry,
            note: entry.note ?? null,
            sync_status: 'synced' as const,
          })),
          credit: creditPayload
            ? {
                ...creditPayload,
                note: creditPayload.note ?? null,
              }
            : null,
        });
        if (atomicResult === 'accepted' && (hasDiscount || hasOverride || pointsDiscountAmount > 0 || creditAmount > 0 || priceDifferences.length > 0)) {
          try {
            await store.recordAuditLog({
              storeId: user.storeId,
              action: hasOverride
                ? 'stock_override'
                : creditAmount > 0 && !hasDiscount && pointsDiscountAmount === 0
                  ? 'credit_recorded'
                  : 'discount_applied',
              actorId: user.id,
              entityType: 'transaction',
              entityId: tx.id,
              reason: hasDiscount || hasOverride
                ? 'Transaksi diskon/override disetujui Admin saat sinkronisasi'
                : pointsDiscountAmount > 0
                  ? 'Potongan poin resmi diverifikasi server saat sinkronisasi'
                  : creditAmount > 0
                    ? 'Utang pelanggan resmi diverifikasi server saat sinkronisasi'
                    : 'Harga snapshot berbeda dari harga server terbaru',
              metadata: {
                cashier_id: tx.cashier_id,
                discount_total: tx.discount_total,
                member_id: tx.member_id ?? null,
                points_redeemed: pointsRedeemed,
                points_discount_amount: pointsDiscountAmount,
                credit_customer_id: tx.credit_customer_id ?? null,
                credit_amount: creditAmount,
                override: hasOverride,
                price_differences: priceDifferences,
              },
            });
          } catch {
            // Audit gagal tidak membatalkan transaksi yang sudah tersimpan atomik.
          }
        }
        results.push({
          ...baseMeta,
          status: atomicResult,
          message:
            atomicResult === 'duplicate'
              ? 'Transaksi sudah tercatat di server (anti-duplikat).'
              : atomicResult === 'conflict'
                ? 'Kunci sinkronisasi sama tetapi isi transaksi berbeda. Hubungi Admin.'
                : undefined,
        });
        continue;
      } else if (item.entity_type === 'product') {
        const parsed = productPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data produk tidak valid.',
          });
          continue;
        }

        const existing = await getProductCached(parsed.data.id);
        const normalizedPackSize = parsed.data.pack_size ?? null;
        const normalizedBaseUnit = parsed.data.base_unit ?? existing?.base_unit ?? 'pcs';
        // Harga beli terakhir hanya berubah lewat pembelian supplier
        // tercatat; edit produk dari perangkat lama tidak menimpanya.
        const effectivePurchaseCost =
          existing?.last_purchase_cost ?? parsed.data.last_purchase_cost ?? null;
        let normalizedWholesale: {
          wholesale_price: number | null;
          wholesale_min_qty: number | null;
        };
        try {
          normalizedWholesale = normalizeAndValidateProductWholesale({
            packSize: normalizedPackSize,
            wholesalePrice: parsed.data.wholesale_price ?? null,
            wholesaleMinQty: parsed.data.wholesale_min_qty ?? null,
            lastPurchaseCost: effectivePurchaseCost,
            baseUnit: normalizedBaseUnit,
          });
        } catch (err) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message:
              err instanceof Error ? err.message : 'Pengaturan harga grosir produk tidak valid.',
          });
          continue;
        }
        const incoming: ProductRecord = {
          ...parsed.data,
          barcode: parsed.data.barcode ?? null,
          wholesale_price: normalizedWholesale.wholesale_price,
          wholesale_min_qty: normalizedWholesale.wholesale_min_qty,
          // Perangkat lama tidak mengirim base_unit: pertahankan satuan
          // server yang ada, produk baru bawaan pcs.
          base_unit: normalizedBaseUnit,
          pack_size: normalizedPackSize,
          pack_price: hasPackUnit(normalizedPackSize) ? (parsed.data.pack_price ?? null) : null,
          sale_mode: hasPackUnit(normalizedPackSize)
            ? normalizeProductSaleMode(parsed.data.sale_mode ?? existing?.sale_mode)
            : 'unit_only',
          discount_percent: hasPackUnit(normalizedPackSize)
            ? (parsed.data.discount_percent ?? null)
            : null,
          last_purchase_cost: effectivePurchaseCost,
        };

        // Konflik terdeteksi jika versi server >= versi masuk dan isi produk berbeda
        if (existing && existing.version >= incoming.version) {
          const sameContent =
            existing.name === incoming.name &&
            existing.sku === incoming.sku &&
            existing.price === incoming.price &&
            (existing.wholesale_price ?? null) === (incoming.wholesale_price ?? null) &&
            (existing.wholesale_min_qty ?? null) === (incoming.wholesale_min_qty ?? null) &&
            (existing.base_unit ?? 'pcs') === (incoming.base_unit ?? 'pcs') &&
            (existing.pack_size ?? null) === (incoming.pack_size ?? null) &&
            (existing.pack_price ?? null) === (incoming.pack_price ?? null) &&
            normalizeProductSaleMode(existing.sale_mode) ===
              normalizeProductSaleMode(incoming.sale_mode) &&
            (existing.discount_percent ?? null) === (incoming.discount_percent ?? null) &&
            existing.low_stock_threshold === incoming.low_stock_threshold &&
            (existing.expiry_date ?? null) === (incoming.expiry_date ?? null) &&
            existing.category_id === incoming.category_id &&
            existing.is_active === incoming.is_active &&
            existing.deleted_at === incoming.deleted_at;

          if (!sameContent) {
            results.push({
              ...baseMeta,
              status: 'conflict',
              message: `Produk "${incoming.name}" telah diubah di perangkat lain. Pilih versi yang dipakai.`,
              conflict: {
                entity_type: 'product',
                entity_id: incoming.id,
                entity_label: `${incoming.name} (${incoming.sku})`,
                local_version: incoming.version,
                server_version: existing.version,
                local_data: { ...incoming },
                server_data: { ...existing },
              },
            });
            continue;
          }
        }

        await store.upsertProduct(user.storeId, incoming);
        productCache.set(incoming.id, { ...incoming });
      } else if (item.entity_type === 'category') {
        const parsed = categoryPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data kategori tidak valid.',
          });
          continue;
        }

        const incoming: CategoryRecord = parsed.data;
        const existing = await store.getCategory(user.storeId, incoming.id);
        if (existing && existing.version >= incoming.version && existing.name !== incoming.name) {
          results.push({
            ...baseMeta,
            status: 'conflict',
            message: `Kategori "${incoming.name}" bentrok dengan perubahan server.`,
            conflict: {
              entity_type: 'category',
              entity_id: incoming.id,
              entity_label: incoming.name,
              local_version: incoming.version,
              server_version: existing.version,
              local_data: { ...incoming },
              server_data: { ...existing },
            },
          });
          continue;
        }

        await store.upsertCategory(user.storeId, incoming);
      } else if (item.entity_type === 'bundle') {
        const parsed = bundlePayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data paket tidak valid.',
          });
          continue;
        }
        const incoming: BundleRecord = parsed.data;
        // Komponen paket wajib produk milik toko ini (diambil sekali secara batch).
        const componentProducts = await getProductsBatch(
          incoming.items.map((component) => component.product_id),
        );
        const unknownComponent = incoming.items.some(
          (component) => !componentProducts.has(component.product_id),
        );
        if (unknownComponent) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Komponen paket belum diterima server atau bukan milik toko ini.',
          });
          continue;
        }
        const existing = await getBundleCached(incoming.id);
        if (
          existing &&
          existing.version >= incoming.version &&
          (existing.name !== incoming.name ||
            existing.package_price !== incoming.package_price ||
            JSON.stringify(existing.items) !== JSON.stringify(incoming.items) ||
            existing.is_active !== incoming.is_active ||
            existing.deleted_at !== incoming.deleted_at)
        ) {
          results.push({
            ...baseMeta,
            status: 'conflict',
            message: `Paket "${incoming.name}" bentrok dengan perubahan server.`,
            conflict: {
              entity_type: 'bundle',
              entity_id: incoming.id,
              entity_label: incoming.name,
              local_version: incoming.version,
              server_version: existing.version,
              local_data: { ...incoming },
              server_data: { ...existing },
            },
          });
          continue;
        }
        await store.upsertBundle(user.storeId, incoming);
        bundleCache.set(incoming.id, { ...incoming });
      } else if (item.entity_type === 'member') {
        // CRUD member khusus Admin (pemeriksaan peran di atas).
        const parsed = memberPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data member tidak valid.',
          });
          continue;
        }
        const incoming: MemberRecord = parsed.data;
        const existing = await store.getMember(user.storeId, incoming.id);
        if (
          existing &&
          existing.version >= incoming.version &&
          (existing.name !== incoming.name ||
            existing.phone !== incoming.phone ||
            existing.is_active !== incoming.is_active ||
            existing.deleted_at !== incoming.deleted_at)
        ) {
          results.push({
            ...baseMeta,
            status: 'conflict',
            message: `Member "${incoming.name}" bentrok dengan perubahan server.`,
            conflict: {
              entity_type: 'member',
              entity_id: incoming.id,
              entity_label: incoming.name,
              local_version: incoming.version,
              server_version: existing.version,
              local_data: { ...incoming },
              server_data: { ...existing },
            },
          });
          continue;
        }
        await store.upsertMember(user.storeId, incoming);
      } else if (item.entity_type === 'point_ledger') {
        // Hanya penyesuaian manual Admin yang dikirim sebagai entitas
        // tersendiri; poin transaksi/refund masuk atomik bersama
        // transaksi/refund-nya. Entri inilah yang mengubah saldo server.
        const parsed = pointLedgerPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format riwayat poin tidak valid.',
          });
          continue;
        }
        if (
          parsed.data.reason !== 'manual_adjustment' ||
          parsed.data.transaction_id !== null ||
          parsed.data.refund_id !== null
        ) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Riwayat poin ini hanya boleh penyesuaian manual Admin.',
          });
          continue;
        }
        const member = await store.getMember(user.storeId, parsed.data.member_id);
        if (!member) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Member riwayat poin belum diterima server atau bukan milik toko ini.',
          });
          continue;
        }
        const entry: PointLedgerRecord = {
          ...parsed.data,
          note: parsed.data.note ?? null,
          sync_status: 'synced',
        };
        await store.appendPointLedger(user.storeId, entry);
      } else if (item.entity_type === 'credit_customer') {
        // Buat pelanggan boleh Kasir; ubah/hapus khusus Admin (di atas).
        const parsed = creditCustomerPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data pelanggan utang tidak valid.',
          });
          continue;
        }
        const incoming: CreditCustomerRecord = parsed.data;
        const existing = await store.getCreditCustomer(user.storeId, incoming.id);
        if (
          existing &&
          existing.version >= incoming.version &&
          (existing.name !== incoming.name ||
            existing.phone !== incoming.phone ||
            existing.is_active !== incoming.is_active ||
            existing.deleted_at !== incoming.deleted_at)
        ) {
          results.push({
            ...baseMeta,
            status: 'conflict',
            message: `Pelanggan utang "${incoming.name}" bentrok dengan perubahan server.`,
            conflict: {
              entity_type: 'credit_customer',
              entity_id: incoming.id,
              entity_label: incoming.name,
              local_version: incoming.version,
              server_version: existing.version,
              local_data: { ...incoming },
              server_data: { ...existing },
            },
          });
          continue;
        }
        await store.upsertCreditCustomer(user.storeId, incoming);
      } else if (item.entity_type === 'customer_credit') {
        // Utang manual/koreksi/hapus khusus Admin (pemeriksaan peran di
        // atas); utang dari transaksi masuk atomik bersama transaksinya.
        const parsed = customerCreditPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data utang tidak valid.',
          });
          continue;
        }
        const incoming: CustomerCreditRecord = {
          ...parsed.data,
          note: parsed.data.note ?? null,
        };
        const customer = await store.getCreditCustomer(user.storeId, incoming.customer_id);
        if (!customer) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pelanggan utang belum diterima server atau bukan milik toko ini.',
          });
          continue;
        }
        const existing = await store.getCustomerCredit(user.storeId, incoming.id);
        if (!existing) {
          if (
            item.operation !== 'create' ||
            incoming.source !== 'manual' ||
            incoming.transaction_id !== null ||
            incoming.principal_amount <= 0 ||
            incoming.outstanding_amount !== incoming.principal_amount ||
            incoming.status !== 'unpaid' ||
            incoming.deleted_at !== null
          ) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message: 'Utang baru yang dikirim terpisah hanya boleh utang manual Admin.',
            });
            continue;
          }
          await store.upsertCustomerCredit(user.storeId, incoming);
        } else {
          if (
            existing.customer_id !== incoming.customer_id ||
            existing.source !== incoming.source ||
            existing.transaction_id !== incoming.transaction_id
          ) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message: 'Koreksi utang tidak boleh mengubah pelanggan, sumber, atau transaksi utang.',
            });
            continue;
          }
          if (
            existing.version >= incoming.version &&
            (existing.principal_amount !== incoming.principal_amount ||
              existing.deleted_at !== incoming.deleted_at)
          ) {
            results.push({
              ...baseMeta,
              status: 'conflict',
              message: `Utang "${incoming.customer_name_snapshot}" bentrok dengan perubahan server.`,
              conflict: {
                entity_type: 'customer_credit',
                entity_id: incoming.id,
                entity_label: `Utang ${incoming.customer_name_snapshot}`,
                local_version: incoming.version,
                server_version: existing.version,
                local_data: { ...incoming },
                server_data: { ...existing },
              },
            });
            continue;
          }
          // Sisa dihitung ulang server dari pembayaran tercatat; pokok
          // koreksi tidak boleh lebih kecil dari yang sudah dibayar.
          const payments = await store.listCreditPayments(user.storeId, incoming.id);
          const alreadyApplied = payments.reduce((sum, payment) => sum + payment.amount, 0);
          if (incoming.principal_amount < alreadyApplied) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message: 'Pokok koreksi utang lebih kecil dari pembayaran yang sudah tercatat di server.',
            });
            continue;
          }
          const outstanding = incoming.principal_amount - alreadyApplied;
          await store.upsertCustomerCredit(user.storeId, {
            ...incoming,
            outstanding_amount: outstanding,
            status: creditStatusFor(incoming.principal_amount, outstanding),
          });
        }
      } else if (item.entity_type === 'credit_payment') {
        // Cicilan boleh Kasir; server memverifikasi sisa agar pembayaran
        // melebihi sisa (termasuk dari perangkat lain) ditolak.
        const parsed = creditPaymentPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format pembayaran utang tidak valid.',
          });
          continue;
        }
        const payment = parsed.data;
        if (
          payment.kind !== 'installment' ||
          payment.amount <= 0 ||
          payment.excess_amount !== 0 ||
          payment.payment_method === null ||
          payment.refund_id !== null
        ) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pembayaran utang ini hanya boleh cicilan pelanggan.',
          });
          continue;
        }
        if (user.role === 'cashier' && payment.actor_id !== user.id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pelaku pembayaran utang tidak sesuai dengan akun yang masuk.',
          });
          continue;
        }
        const credit = await store.getCustomerCredit(user.storeId, payment.credit_id);
        if (!credit || credit.deleted_at !== null) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Utang pembayaran ini belum diterima server atau sudah dihapus Admin.',
          });
          continue;
        }
        if (credit.customer_id !== payment.customer_id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pelanggan pembayaran utang tidak sesuai catatan utang.',
          });
          continue;
        }
        const alreadyRecorded = (await store.listCreditPayments(user.storeId, credit.id)).some(
          (row) => row.id === payment.id,
        );
        if (!alreadyRecorded && payment.amount > credit.outstanding_amount) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pembayaran cicilan melebihi sisa utang di server.',
          });
          continue;
        }
        const entry: CreditPaymentRecord = {
          ...payment,
          note: payment.note ?? null,
          sync_status: 'synced',
        };
        await store.appendCreditPayment(user.storeId, entry);
      } else if (item.entity_type === 'supplier') {
        // CRUD supplier khusus Admin (pemeriksaan peran di atas).
        const parsed = supplierPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data supplier tidak valid.',
          });
          continue;
        }
        const incoming: SupplierRecord = parsed.data;
        const existing = await store.getSupplier(user.storeId, incoming.id);
        if (
          existing &&
          existing.version >= incoming.version &&
          (existing.name !== incoming.name ||
            existing.phone !== incoming.phone ||
            existing.address !== incoming.address ||
            existing.is_active !== incoming.is_active ||
            existing.deleted_at !== incoming.deleted_at)
        ) {
          results.push({
            ...baseMeta,
            status: 'conflict',
            message: `Supplier "${incoming.name}" bentrok dengan perubahan server.`,
            conflict: {
              entity_type: 'supplier',
              entity_id: incoming.id,
              entity_label: incoming.name,
              local_version: incoming.version,
              server_version: existing.version,
              local_data: { ...incoming },
              server_data: { ...existing },
            },
          });
          continue;
        }
        await store.upsertSupplier(user.storeId, incoming);
      } else if (item.entity_type === 'supplier_purchase') {
        // Pembelian khusus Admin, atomik bersama item, movement stok
        // alasan purchase, dan pembayaran awal. Server menghitung ulang
        // total dan memverifikasi movement persis menutup item.
        const parsed = supplierPurchasePushPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message:
              parsed.error.issues[0]?.message ?? 'Format data pembelian supplier tidak valid.',
          });
          continue;
        }
        const { purchase, items, stock_movements: movements } = parsed.data;
        const initialPayment = parsed.data.initial_payment ?? null;
        const rejectPurchase = (message: string) => {
          results.push({ ...baseMeta, status: 'rejected', message });
        };
        if (item.operation !== 'create' || purchase.id !== item.entity_id) {
          rejectPurchase('Pembelian supplier yang sudah tercatat tidak dapat diubah atau dihapus.');
          continue;
        }
        const supplier = await store.getSupplier(user.storeId, purchase.supplier_id);
        if (!supplier || supplier.deleted_at !== null) {
          rejectPurchase(
            'Supplier pembelian ini belum diterima server atau sudah dihapus. Sinkronkan data supplier terlebih dahulu, lalu coba lagi.',
          );
          continue;
        }
        let computedTotal = 0;
        const qtyByProduct = new Map<string, number>();
        let itemsValid = true;
        for (const line of items) {
          if (
            line.purchase_id !== purchase.id ||
            line.line_total !== line.quantity * line.unit_cost
          ) {
            itemsValid = false;
            break;
          }
          computedTotal += line.line_total;
          qtyByProduct.set(line.product_id, (qtyByProduct.get(line.product_id) ?? 0) + line.quantity);
        }
        if (!itemsValid || computedTotal !== purchase.total_amount) {
          rejectPurchase('Total pembelian supplier tidak sesuai hasil perhitungan ulang server.');
          continue;
        }
        const paidAmount = initialPayment?.amount ?? 0;
        if (
          purchase.paid_amount !== paidAmount ||
          purchase.outstanding_amount !== purchase.total_amount - paidAmount ||
          purchase.status !==
            supplierPurchaseStatusFor(purchase.total_amount, purchase.outstanding_amount) ||
          paidAmount > purchase.total_amount ||
          (initialPayment !== null &&
            (initialPayment.kind !== 'initial' ||
              initialPayment.purchase_id !== purchase.id ||
              initialPayment.supplier_id !== purchase.supplier_id ||
              initialPayment.outstanding_after !== purchase.outstanding_amount ||
              initialPayment.actor_id !== purchase.created_by))
        ) {
          rejectPurchase('Pembayaran awal dan sisa utang pembelian supplier tidak sesuai.');
          continue;
        }
        let movementsValid = movements.length === qtyByProduct.size;
        const seenMovementProducts = new Set<string>();
        if (movementsValid) {
          const purchaseProducts = await getProductsBatch(
            movements.map((movement) => movement.product_id),
          );
          for (const movement of movements) {
            const knownProduct = purchaseProducts.get(movement.product_id);
            if (
              !knownProduct ||
              movement.purchase_id !== purchase.id ||
              movement.transaction_id !== null ||
              movement.actor_id !== purchase.created_by ||
              movement.delta !== qtyByProduct.get(movement.product_id) ||
              seenMovementProducts.has(movement.product_id)
            ) {
              movementsValid = false;
              break;
            }
            seenMovementProducts.add(movement.product_id);
          }
        }
        if (!movementsValid) {
          rejectPurchase('Riwayat stok pembelian tidak sesuai dengan item pembelian supplier.');
          continue;
        }
        const purchaseRecord: SupplierPurchaseRecord = {
          ...purchase,
          note: purchase.note ?? null,
          sync_status: 'synced',
        };
        const atomicResult = await store.saveSupplierPurchaseAtomic({
          storeId: user.storeId,
          actorId: user.id,
          idempotencyKey: item.idempotency_key,
          payloadHash: await hashSyncPayload(item.payload),
          purchase: purchaseRecord,
          items,
          movements: movements.map((movement) => ({
            ...movement,
            note: movement.note ?? null,
            sync_status: 'synced' as const,
          })),
          initialPayment: initialPayment
            ? {
                ...initialPayment,
                note: initialPayment.note ?? null,
                sync_status: 'synced' as const,
              }
            : null,
        });
        if (atomicResult === 'accepted') {
          // Pembelian memperbarui stok & harga beli terakhir produk di server; kosongkan cache terkait.
          for (const movement of movements) {
            productCache.delete(movement.product_id);
          }
          await store.recordAuditLog({
            storeId: user.storeId,
            action: 'supplier_purchase_recorded',
            actorId: user.id,
            entityType: 'supplier_purchase',
            entityId: purchase.id,
            reason: `Pembelian dari ${purchase.supplier_name_snapshot} tanggal ${purchase.purchase_date}`,
            metadata: {
              supplier_id: purchase.supplier_id,
              total_amount: purchase.total_amount,
              paid_amount: purchase.paid_amount,
              outstanding_amount: purchase.outstanding_amount,
            },
          });
        }
        results.push({
          ...baseMeta,
          status: atomicResult,
          message:
            atomicResult === 'duplicate'
              ? 'Pembelian supplier sudah tercatat di server.'
              : atomicResult === 'conflict'
                ? 'Kunci sinkronisasi sama tetapi isi pembelian supplier berbeda. Hubungi Admin.'
                : undefined,
        });
        continue;
      } else if (item.entity_type === 'supplier_payment') {
        // Cicilan utang supplier khusus Admin; server memverifikasi sisa
        // agar pembayaran melebihi sisa (termasuk dari perangkat lain)
        // ditolak.
        const parsed = supplierPaymentPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message:
              parsed.error.issues[0]?.message ?? 'Format pembayaran utang supplier tidak valid.',
          });
          continue;
        }
        const payment = parsed.data;
        if (payment.kind !== 'installment') {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pembayaran awal hanya boleh masuk atomik bersama pembelian supplier.',
          });
          continue;
        }
        const purchase = await store.getSupplierPurchase(user.storeId, payment.purchase_id);
        if (!purchase) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pembelian pembayaran ini belum diterima server atau bukan milik toko ini.',
          });
          continue;
        }
        if (purchase.supplier_id !== payment.supplier_id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Supplier pembayaran tidak sesuai catatan pembelian.',
          });
          continue;
        }
        const alreadyRecorded = (await store.listSupplierPayments(user.storeId, purchase.id)).some(
          (row) => row.id === payment.id,
        );
        if (!alreadyRecorded && payment.amount > purchase.outstanding_amount) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pembayaran melebihi sisa utang supplier di server.',
          });
          continue;
        }
        const entry: SupplierPaymentRecord = {
          ...payment,
          note: payment.note ?? null,
          sync_status: 'synced',
        };
        await store.appendSupplierPayment(user.storeId, entry);
        if (!alreadyRecorded) {
          await store.recordAuditLog({
            storeId: user.storeId,
            action: 'supplier_payment',
            actorId: user.id,
            entityType: 'supplier_purchase',
            entityId: purchase.id,
            reason: `Pembayaran utang supplier ${purchase.supplier_name_snapshot}`,
            metadata: {
              payment_id: payment.id,
              amount: payment.amount,
              outstanding_after: purchase.outstanding_amount - payment.amount,
            },
          });
        }
      } else if (item.entity_type === 'cashier_shift') {
        // Shift kasir: dibuka pemiliknya sendiri, ditutup pemilik atau
        // Admin (menutupkan shift kasir). Server memverifikasi pemilik,
        // satu shift terbuka per kasir, transisi buka->tutup, dan
        // aritmetika kas; ringkasan penjualan adalah snapshot perangkat.
        const parsed = cashierShiftPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data shift kasir tidak valid.',
          });
          continue;
        }
        const incoming: CashierShiftRecord = {
          ...parsed.data,
          note: parsed.data.note ?? null,
          sync_status: 'synced',
        };
        const rejectShift = (message: string) => {
          results.push({ ...baseMeta, status: 'rejected', message });
        };
        if (incoming.id !== item.entity_id || item.operation === 'delete') {
          rejectShift('Shift kasir tidak dapat dihapus.');
          continue;
        }
        const consistency = validateShiftRecordConsistency(incoming);
        if (!consistency.ok) {
          rejectShift(consistency.message);
          continue;
        }
        if (item.operation === 'create') {
          if (incoming.status !== 'open') {
            rejectShift('Shift baru wajib berstatus terbuka.');
            continue;
          }
          if (incoming.cashier_id !== user.id) {
            rejectShift('Shift hanya dapat dibuka oleh pemiliknya sendiri.');
            continue;
          }
        } else if (user.role !== 'admin') {
          // Kasir hanya memperbarui shift miliknya, dan pencatat
          // penutupan wajib dirinya sendiri.
          if (incoming.cashier_id !== user.id) {
            rejectShift('Kasir hanya dapat menutup shift miliknya sendiri.');
            continue;
          }
          if (incoming.status === 'closed' && incoming.closed_by_id !== user.id) {
            rejectShift('Pencatat penutupan shift tidak sesuai akun yang masuk.');
            continue;
          }
        } else if (
          incoming.status === 'closed' &&
          incoming.closed_by_id !== user.id &&
          incoming.closed_by_id !== incoming.cashier_id
        ) {
          // Admin menutupkan shift kasir tercatat dirinya; Admin yang
          // menyelesaikan konflik keep_local boleh meneruskan penutupan
          // yang dicatat pemilik shift. Penutup pihak ketiga ditolak.
          rejectShift('Pencatat penutupan shift tidak sesuai pemilik atau Admin.');
          continue;
        }
        const existing = await store.getCashierShift(user.storeId, incoming.id);
        if (item.operation === 'update' && !existing) {
          rejectShift(
            'Shift ini belum diterima server. Sinkronkan pembukaan shift terlebih dahulu, lalu coba lagi.',
          );
          continue;
        }
        if (existing) {
          const immutableDiffers =
            existing.cashier_id !== incoming.cashier_id ||
            existing.opening_cash !== incoming.opening_cash ||
            existing.opened_at !== incoming.opened_at ||
            existing.opened_by_id !== incoming.opened_by_id;
          if (immutableDiffers) {
            rejectShift('Data pembukaan shift tidak dapat diubah.');
            continue;
          }
          if (existing.status === 'closed') {
            const sameClose =
              incoming.status === 'closed' &&
              existing.closed_at === incoming.closed_at &&
              existing.closed_by_id === incoming.closed_by_id &&
              existing.counted_cash === incoming.counted_cash &&
              existing.expected_cash === incoming.expected_cash &&
              existing.difference_amount === incoming.difference_amount;
            // Pengecualian: Admin menyelesaikan konflik keep_local
            // dengan versi lebih tinggi dari server; selain itu shift
            // tertutup tidak dapat ditimpa diam-diam.
            const adminResolution =
              user.role === 'admin' && incoming.version > existing.version;
            if (!sameClose && !adminResolution) {
              results.push({
                ...baseMeta,
                status: 'conflict',
                message: `Shift ${incoming.cashier_name_snapshot} sudah ditutup di server dengan data berbeda.`,
                conflict: {
                  entity_type: 'cashier_shift',
                  entity_id: incoming.id,
                  entity_label: `Shift ${incoming.cashier_name_snapshot}`,
                  local_version: incoming.version,
                  server_version: existing.version,
                  local_data: { ...incoming },
                  server_data: { ...existing },
                },
              });
              continue;
            }
          } else if (
            existing.version >= incoming.version &&
            (existing.status !== incoming.status ||
              existing.counted_cash !== incoming.counted_cash ||
              existing.closed_by_id !== incoming.closed_by_id)
          ) {
            results.push({
              ...baseMeta,
              status: 'conflict',
              message: `Shift ${incoming.cashier_name_snapshot} bentrok dengan perubahan server.`,
              conflict: {
                entity_type: 'cashier_shift',
                entity_id: incoming.id,
                entity_label: `Shift ${incoming.cashier_name_snapshot}`,
                local_version: incoming.version,
                server_version: existing.version,
                local_data: { ...incoming },
                server_data: { ...existing },
              },
            });
            continue;
          }
        }
        if (incoming.status === 'open') {
          const otherOpen = await store.getOpenCashierShift(
            user.storeId,
            incoming.cashier_id,
            incoming.id,
          );
          if (otherOpen) {
            rejectShift(
              'Kasir ini masih memiliki shift terbuka lain di server. Tutup shift tersebut terlebih dahulu.',
            );
            continue;
          }
        }
        await store.upsertCashierShift(user.storeId, incoming);
        try {
          await store.recordAuditLog({
            storeId: user.storeId,
            action: incoming.status === 'open' ? 'shift_opened' : 'shift_closed',
            actorId: user.id,
            entityType: 'cashier_shift',
            entityId: incoming.id,
            reason:
              incoming.status === 'open'
                ? `Shift dibuka ${incoming.cashier_name_snapshot}`
                : incoming.cashier_id === user.id
                  ? `Shift ditutup ${incoming.cashier_name_snapshot}`
                  : `Shift ${incoming.cashier_name_snapshot} ditutupkan Admin`,
            metadata: {
              cashier_id: incoming.cashier_id,
              opening_cash: incoming.opening_cash,
              counted_cash: incoming.counted_cash,
              expected_cash: incoming.expected_cash,
              difference_amount: incoming.difference_amount,
              transaction_count: incoming.transaction_count,
            },
          });
        } catch {
          // Audit gagal tidak membatalkan shift yang sudah tersimpan.
        }
      } else if (item.entity_type === 'cash_drawer_movement') {
        const parsed = cashDrawerMovementPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format kas laci tidak valid.',
          });
          continue;
        }
        const movement = { ...parsed.data, sync_status: 'synced' as const };
        if (movement.id !== item.entity_id || item.operation !== 'create') {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Riwayat kas laci tidak dapat diubah atau dihapus.',
          });
          continue;
        }
        if (user.role !== 'admin' && (movement.cashier_id !== user.id || movement.actor_id !== user.id)) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Kasir hanya dapat mencatat kas laci pada shift miliknya sendiri.',
          });
          continue;
        }
        const shift = await store.getCashierShift(user.storeId, movement.shift_id);
        if (!shift) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Shift asal kas laci belum diterima server. Sinkronkan shift terlebih dahulu.',
          });
          continue;
        }
        await store.appendCashDrawerMovement(user.storeId, movement);
      } else if (item.entity_type === 'stock_opname_session') {
        const parsed = stockOpnameSessionPushPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format sesi stock opname tidak valid.',
          });
          continue;
        }
        if (parsed.data.session.id !== item.entity_id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'ID sesi stock opname tidak cocok.',
          });
          continue;
        }
        await store.upsertStockOpnameSession(
          user.storeId,
          { ...parsed.data.session, sync_status: 'synced' },
          parsed.data.items,
        );
      } else if (item.entity_type === 'daily_expense') {
        const parsed = dailyExpensePayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format pengeluaran harian tidak valid.',
          });
          continue;
        }
        if (parsed.data.id !== item.entity_id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'ID pengeluaran harian tidak cocok.',
          });
          continue;
        }
        await store.upsertDailyExpense(user.storeId, { ...parsed.data, sync_status: 'synced' });
      } else if (item.entity_type === 'supplier_return') {
        const parsed = supplierReturnPushPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format retur supplier tidak valid.',
          });
          continue;
        }
        const { record, items: returnItems, movements } = parsed.data;
        if (record.id !== item.entity_id || item.operation !== 'create') {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'ID atau operasi retur supplier tidak valid.',
          });
          continue;
        }
        if (record.debt_reduction_amount + record.refund_amount !== record.total_amount) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Total potongan utang dan pengembalian dana tidak sesuai nilai retur.',
          });
          continue;
        }
        let computedReturnTotal = 0;
        let returnItemMismatch: string | null = null;
        for (const returnItem of returnItems) {
          if (
            returnItem.return_id !== record.id ||
            returnItem.purchase_id !== record.purchase_id
          ) {
            returnItemMismatch = 'Item retur tidak sesuai dengan dokumen retur atau pembelian asal.';
            break;
          }
          const expectedLineTotal = Math.round(returnItem.quantity * returnItem.unit_cost);
          if (returnItem.line_total !== expectedLineTotal) {
            returnItemMismatch = 'Total baris item retur tidak sesuai hasil perhitungan ulang server.';
            break;
          }
          computedReturnTotal += expectedLineTotal;
        }
        if (returnItemMismatch) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: returnItemMismatch,
          });
          continue;
        }
        if (computedReturnTotal !== record.total_amount) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Total nilai retur tidak sesuai dengan jumlah nilai item retur.',
          });
          continue;
        }
        const purchase = await store.getSupplierPurchase(user.storeId, record.purchase_id);
        if (!purchase || purchase.supplier_id !== record.supplier_id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pembelian asal retur belum diterima server atau tidak cocok.',
          });
          continue;
        }
        if (record.debt_reduction_amount > purchase.outstanding_amount) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Potongan utang retur melebihi sisa utang pembelian saat ini.',
          });
          continue;
        }
        const retResult = await store.appendSupplierReturn({
          storeId: user.storeId,
          record: {
            ...record,
            refund_method: record.refund_method ?? null,
            note: record.note ?? null,
            sync_status: 'synced',
          },
          items: returnItems,
          movements: movements.map((m) => ({
            ...m,
            purchase_id: m.purchase_id ?? null,
            return_id: m.return_id,
            note: m.note ?? null,
            sync_status: 'synced' as const,
          })),
        });
        if (retResult === 'duplicate') {
          await store.recordReceipt({
            storeId: user.storeId,
            idempotencyKey: item.idempotency_key,
            entityType: item.entity_type,
            entityId: item.entity_id,
            actorId: user.id,
          });
          knownReceipts?.add(item.idempotency_key);
          results.push({
            ...baseMeta,
            status: 'duplicate',
            message: 'Retur supplier sudah tercatat di server.',
          });
          continue;
        }
        await store.recordAuditLog({
          storeId: user.storeId,
          action: 'supplier_return_recorded',
          actorId: user.id,
          entityType: 'supplier_return',
          entityId: record.id,
          reason: `Retur ke ${record.supplier_name_snapshot}: ${record.reason}`,
          metadata: {
            purchase_id: record.purchase_id,
            total_amount: record.total_amount,
            debt_reduction_amount: record.debt_reduction_amount,
            refund_amount: record.refund_amount,
          },
        });
      } else if (item.entity_type === 'journal_entry') {
        // Jurnal manual khusus Admin, append-only. Server memvalidasi
        // bagan akun dan entri pembalik: jurnal asal wajib ada di toko
        // ini, akun tertukar, nominal sama, dan belum pernah dibatalkan.
        const parsed = journalEntryPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format jurnal manual tidak valid.',
          });
          continue;
        }
        const entry: JournalEntryRecord = { ...parsed.data, sync_status: 'synced' };
        const validation = validateManualJournalInput({
          entryDate: entry.entry_date,
          debitAccount: entry.debit_account,
          creditAccount: entry.credit_account,
          amount: entry.amount,
          description: entry.description,
        });
        if (
          entry.id !== item.entity_id ||
          item.operation !== 'create' ||
          !validation.ok ||
          !isAccountCode(entry.debit_account) ||
          !isAccountCode(entry.credit_account)
        ) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: validation.ok
              ? 'Jurnal manual tidak dapat diubah atau dihapus.'
              : validation.message,
          });
          continue;
        }
        if (entry.created_by !== user.id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Pencatat jurnal tidak sesuai akun Admin yang masuk.',
          });
          continue;
        }
        const alreadyRecorded = await store.getJournalEntry(user.storeId, entry.id);
        if (entry.reversal_of_id && !alreadyRecorded) {
          const original = await store.getJournalEntry(user.storeId, entry.reversal_of_id);
          if (!original) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message:
                'Jurnal asal pembalik ini belum diterima server. Sinkronkan jurnal asal terlebih dahulu, lalu coba lagi.',
            });
            continue;
          }
          const existingReversal = await store.getJournalReversal(
            user.storeId,
            entry.reversal_of_id,
          );
          if (
            original.reversal_of_id !== null ||
            existingReversal !== null ||
            entry.debit_account !== original.credit_account ||
            entry.credit_account !== original.debit_account ||
            entry.amount !== original.amount
          ) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message: 'Entri pembalik tidak sesuai jurnal asal atau jurnal sudah dibatalkan.',
            });
            continue;
          }
        }
        await store.appendJournalEntry(user.storeId, entry);
        if (!alreadyRecorded) {
          try {
            await store.recordAuditLog({
              storeId: user.storeId,
              action: entry.reversal_of_id ? 'journal_reversed' : 'journal_created',
              actorId: user.id,
              entityType: 'journal_entry',
              entityId: entry.reversal_of_id ?? entry.id,
              reason: entry.reversal_of_id
                ? `Jurnal manual dibatalkan dengan entri pembalik: ${entry.description}`
                : `Jurnal manual ${entry.entry_date}: Debit ${getAccount(entry.debit_account)?.label ?? entry.debit_account}, Kredit ${getAccount(entry.credit_account)?.label ?? entry.credit_account}`,
              metadata: {
                entry_id: entry.id,
                reversal_of_id: entry.reversal_of_id,
                entry_date: entry.entry_date,
                debit_account: entry.debit_account,
                credit_account: entry.credit_account,
                amount: entry.amount,
              },
            });
          } catch {
            // Audit gagal tidak membatalkan jurnal yang sudah tersimpan.
          }
        }
      } else if (item.entity_type === 'audit_log') {
        // Audit log perangkat append-only; Kasir maupun Admin boleh
        // mengirim jejak tindakannya sendiri. ID sama tidak digandakan.
        const parsed = auditLogPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format audit log tidak valid.',
          });
          continue;
        }
        if (parsed.data.id !== item.entity_id || item.operation !== 'create') {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Audit log tidak dapat diubah atau dihapus.',
          });
          continue;
        }
        const entry: AuditLogRecord = {
          ...parsed.data,
          action: parsed.data.action as AuditLogRecord['action'],
        };
        await store.appendAuditLogRecord(user.storeId, entry);
      } else if (item.entity_type === 'stock_movement') {
        const parsed = stockMovementPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format perubahan stok tidak valid.',
          });
          continue;
        }

        if (parsed.data.reason === 'purchase' || parsed.data.reason === 'supplier_return') {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message:
              'Riwayat stok pembelian atau retur supplier hanya boleh masuk atomik bersama dokumen induknya.',
          });
          continue;
        }

        // Produk wajib milik toko pengguna; aktor Kasir wajib dirinya sendiri.
        const knownProduct = await getProductCached(parsed.data.product_id);
        if (!knownProduct) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Produk riwayat stok belum diterima server atau bukan milik toko ini.',
          });
          continue;
        }
        if (user.role === 'cashier' && parsed.data.actor_id !== user.id) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Aktor riwayat stok tidak sesuai dengan akun yang masuk.',
          });
          continue;
        }

        const dupMove = await store.hasStockMovement(user.storeId, parsed.data.id);
        if (dupMove) {
          await store.recordReceipt({
            storeId: user.storeId,
            idempotencyKey: item.idempotency_key,
            entityType: item.entity_type,
            entityId: item.entity_id,
            actorId: user.id,
          });
          knownReceipts?.add(item.idempotency_key);
          results.push({
            ...baseMeta,
            status: 'duplicate',
            message: 'Riwayat stok sudah tercatat di server.',
          });
          continue;
        }

        await store.appendStockMovement(user.storeId, {
          ...parsed.data,
          purchase_id: parsed.data.purchase_id ?? null,
          note: parsed.data.note ?? null,
          sync_status: 'synced',
        });
      } else if (item.entity_type === 'refund') {
        const parsed = refundPushPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format data refund tidak valid.',
          });
          continue;
        }

        if (
          parsed.data.stock_movements.some(
            (move) => move.reason === 'purchase' || move.reason === 'supplier_return',
          )
        ) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Riwayat stok refund tidak boleh beralasan pembelian atau retur supplier.',
          });
          continue;
        }

        // Penyesuaian poin refund diverifikasi terhadap snapshot poin
        // transaksi asli dan refund sebelumnya (kumulatif proporsional).
        const refundTx = await store.getTransaction(user.storeId, parsed.data.transaction_id);
        if (!refundTx) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message:
              'Transaksi refund belum diterima server. Sinkronkan transaksi terlebih dahulu, lalu coba lagi.',
          });
          continue;
        }
        const priorRefunds = (
          await store.listRefundsForTransaction(user.storeId, parsed.data.transaction_id)
        ).filter((prior) => prior.id !== parsed.data.refund.id);
        const expectedAdjustment = refundTx.member_id
          ? computeRefundPointAdjustment({
              grandTotal: refundTx.grand_total,
              pointsEarned: refundTx.points_earned ?? 0,
              pointsRedeemed: refundTx.points_redeemed ?? 0,
              priorRefundTotal: priorRefunds.reduce((sum, r) => sum + r.refund_total, 0),
              priorEarnedReversed: priorRefunds.reduce(
                (sum, r) => sum + (r.points_earned_reversed ?? 0),
                0,
              ),
              priorRedeemedReturned: priorRefunds.reduce(
                (sum, r) => sum + (r.points_redeemed_returned ?? 0),
                0,
              ),
              thisRefundTotal: parsed.data.refund.refund_total,
              isFullRefund: parsed.data.transaction_status === 'refunded',
            })
          : { pointsEarnedReversed: 0, pointsRedeemedReturned: 0 };
        const refundPointEntries = parsed.data.point_entries ?? [];
        const expectedRefundEntries: Array<{ reason: string; delta: number }> = [
          ...(expectedAdjustment.pointsEarnedReversed > 0
            ? [
                {
                  reason: 'refund_earn_reversal',
                  delta: -expectedAdjustment.pointsEarnedReversed,
                },
              ]
            : []),
          ...(expectedAdjustment.pointsRedeemedReturned > 0
            ? [
                {
                  reason: 'refund_redeem_return',
                  delta: expectedAdjustment.pointsRedeemedReturned,
                },
              ]
            : []),
        ];
        const refundEntriesMatch =
          refundPointEntries.length === expectedRefundEntries.length &&
          expectedRefundEntries.every((expected) =>
            refundPointEntries.some(
              (entry) =>
                entry.reason === expected.reason &&
                entry.delta === expected.delta &&
                entry.member_id === refundTx.member_id &&
                entry.transaction_id === refundTx.id &&
                entry.refund_id === parsed.data.refund.id,
            ),
          );
        if (
          parsed.data.refund.points_earned_reversed !== expectedAdjustment.pointsEarnedReversed ||
          parsed.data.refund.points_redeemed_returned !==
            expectedAdjustment.pointsRedeemedReturned ||
          !refundEntriesMatch
        ) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: 'Penyesuaian poin refund tidak sesuai data poin transaksi asli.',
          });
          continue;
        }
        if (refundPointEntries.length > 0 && refundTx.member_id) {
          const member = await store.getMember(user.storeId, refundTx.member_id);
          if (!member) {
            results.push({
              ...baseMeta,
              status: 'rejected',
              message: 'Member pada refund ini belum diterima server.',
            });
            continue;
          }
        }

        // Penyesuaian utang refund diverifikasi terhadap sisa utang
        // transaksi asli di server: sisa berkurang sebesar refund (tidak
        // negatif), kelebihan tercatat jelas. Pengiriman ulang refund yang
        // sama dihitung dari sisa sebelum penyesuaian refund ini.
        const refundCreditAdjustments = parsed.data.credit_adjustments ?? [];
        const linkedCredit = await store.getCreditByTransaction(
          user.storeId,
          parsed.data.transaction_id,
        );
        let creditAdjustmentInvalid: string | null = null;
        if (!linkedCredit) {
          if (
            parsed.data.refund.credit_adjustment_amount !== 0 ||
            parsed.data.refund.credit_excess_amount !== 0 ||
            refundCreditAdjustments.length !== 0
          ) {
            creditAdjustmentInvalid =
              'Penyesuaian utang refund tanpa utang transaksi tidak valid.';
          }
        } else {
          const creditPayments = await store.listCreditPayments(
            user.storeId,
            linkedCredit.id,
          );
          const alreadyAppliedForThisRefund = creditPayments
            .filter((payment) => payment.refund_id === parsed.data.refund.id)
            .reduce((sum, payment) => sum + payment.amount, 0);
          const expected = computeRefundCreditAdjustment({
            outstandingBefore: linkedCredit.outstanding_amount + alreadyAppliedForThisRefund,
            refundTotal: parsed.data.refund.refund_total,
          });
          const entry = refundCreditAdjustments[0];
          const entryMatches =
            refundCreditAdjustments.length === 1 &&
            entry !== undefined &&
            entry.kind === 'refund_adjustment' &&
            entry.credit_id === linkedCredit.id &&
            entry.customer_id === linkedCredit.customer_id &&
            entry.refund_id === parsed.data.refund.id &&
            entry.amount === expected.adjustmentAmount &&
            entry.excess_amount === expected.excessAmount &&
            entry.payment_method === null;
          if (
            parsed.data.refund.credit_adjustment_amount !== expected.adjustmentAmount ||
            parsed.data.refund.credit_excess_amount !== expected.excessAmount ||
            !entryMatches
          ) {
            creditAdjustmentInvalid =
              'Penyesuaian utang refund tidak sesuai sisa utang transaksi asli.';
          }
        }
        if (creditAdjustmentInvalid) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: creditAdjustmentInvalid,
          });
          continue;
        }

        const refundRecord: RefundRecord = {
          ...parsed.data.refund,
          sync_status: 'synced',
        };
        const movements: StockMovementRecord[] = parsed.data.stock_movements.map((m) => ({
          ...m,
          purchase_id: m.purchase_id ?? null,
          note: m.note ?? null,
          sync_status: 'synced',
        }));

        const atomicResult = await store.saveRefundAtomic({
          storeId: user.storeId,
          actorId: user.id,
          idempotencyKey: item.idempotency_key,
          payloadHash: await hashSyncPayload(item.payload),
          refund: refundRecord,
          transactionId: parsed.data.transaction_id,
          transactionStatus: parsed.data.transaction_status,
          movements,
          pointEntries: refundPointEntries.map((entry) => ({
            ...entry,
            note: entry.note ?? null,
            sync_status: 'synced' as const,
          })),
          creditAdjustments: refundCreditAdjustments.map((entry) => ({
            ...entry,
            note: entry.note ?? null,
            sync_status: 'synced' as const,
          })),
        });
        results.push({
          ...baseMeta,
          status: atomicResult,
          message:
            atomicResult === 'duplicate'
              ? 'Refund sudah tercatat di server.'
              : atomicResult === 'conflict'
                ? 'Kunci sinkronisasi sama tetapi isi refund berbeda. Hubungi Admin.'
                : undefined,
        });
        continue;
      } else if (item.entity_type === 'settings') {
        const parsed = settingsPayloadSchema.safeParse(item.payload);
        if (!parsed.success) {
          results.push({
            ...baseMeta,
            status: 'rejected',
            message: parsed.error.issues[0]?.message ?? 'Format pengaturan toko tidak valid.',
          });
          continue;
        }

        const incoming: StoreSettingsRecord = {
          ...parsed.data,
          feature_flags: normalizeFeatureFlags(parsed.data.feature_flags),
        };
        const existing = await getSettingsCached();
        // Kunci tutup buku hanya bergerak maju: pengaturan lama dari
        // perangkat lain tidak boleh membuka periode yang sudah dikunci.
        const lockedThrough = [existing?.accounting_locked_through, incoming.accounting_locked_through]
          .filter((value): value is string => Boolean(value))
          .sort()
          .at(-1) ?? null;
        incoming.accounting_locked_through = lockedThrough;
        if (
          existing &&
          existing.version >= incoming.version &&
          (existing.store_name !== incoming.store_name ||
            existing.tax_enabled !== incoming.tax_enabled ||
            existing.tax_rate_percent !== incoming.tax_rate_percent ||
            JSON.stringify(existing.feature_flags ?? {}) !==
              JSON.stringify(incoming.feature_flags ?? {}))
        ) {
          results.push({
            ...baseMeta,
            status: 'conflict',
            message: 'Pengaturan toko bentrok dengan versi server terbaru.',
            conflict: {
              entity_type: 'settings',
              entity_id: 'default',
              entity_label: 'Pengaturan Toko',
              local_version: incoming.version,
              server_version: existing.version,
              local_data: { ...incoming },
              server_data: { ...existing },
            },
          });
          continue;
        }

        await store.upsertSettings(user.storeId, incoming);
        cachedSettings = { ...incoming };
        settingsLoaded = true;
      }

      await store.recordReceipt({
        storeId: user.storeId,
        idempotencyKey: item.idempotency_key,
        entityType: item.entity_type,
        entityId: item.entity_id,
        actorId: user.id,
      });
      knownReceipts?.add(item.idempotency_key);

      results.push({
        ...baseMeta,
        status: 'accepted',
      });
    } catch {
      results.push({
        ...baseMeta,
        status: 'rejected',
        message: 'Server gagal menyimpan perubahan sementara ini. Silakan coba sinkron lagi.',
      });
    }
  }

  return {
    ok: true,
    server_time: serverTime,
    results,
  };
}

export async function processSyncPull(
  store: SyncPersistenceStore,
  user: VerifiedServerUser,
  cursor: string | null,
  options?: { historyOnly?: boolean },
): Promise<SyncPullResponse> {
  const serverTime = new Date().toISOString();
  const changes = await store.pullChangesSince(user.storeId, cursor, options);
  const { next_cursor, has_more, ...rest } = changes;

  return {
    ok: true,
    server_time: serverTime,
    next_cursor: has_more && next_cursor ? next_cursor : serverTime,
    has_more: Boolean(has_more),
    changes: rest,
  };
}
