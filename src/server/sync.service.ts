import { z } from 'zod';
import type {
  CategoryRecord,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StoreSettingsRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  transactionPushPayloadSchema,
  verifyTransactionTotalsOnServer,
  type OutboxPushItem,
  type SyncPullResponse,
  type SyncPushItemResult,
  type SyncPushRequest,
  type SyncPushResponse,
} from '@/features/sync/sync.types';
import { normalizeFeatureFlags } from '@/lib/feature-flags';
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
  stock_on_hand: z.number().int(),
  low_stock_threshold: z.number().int().min(0),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

const stockMovementPayloadSchema = z.object({
  id: z.string().min(1),
  product_id: z.string().min(1),
  delta: z.number().int().refine((d) => d !== 0, 'Perubahan stok tidak boleh 0.'),
  balance_after: z.number().int(),
  reason: z.enum(['initial', 'sale', 'refund', 'adjustment', 'override_sale']),
  transaction_id: z.string().nullable(),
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
    items: z
      .array(
        z.object({
          transaction_item_id: z.string().min(1),
          product_id: z.string().min(1),
          product_name_snapshot: z.string().min(1),
          sku_snapshot: z.string().min(1),
          quantity: z.number().int().min(1),
          refund_amount: z.number().int().min(0),
        }),
      )
      .optional(),
    created_at: z.string().min(1),
  }),
  transaction_id: z.string().min(1),
  transaction_status: z.enum(['completed', 'refunded', 'partially_refunded']),
  stock_movements: z.array(stockMovementPayloadSchema).default([]),
});

const settingsPayloadSchema = z.object({
  id: z.literal('default'),
  store_name: z.string().trim().min(2).max(120),
  store_address: z.string().max(250),
  store_phone: z.string().max(50),
  receipt_footer: z.string().max(250),
  tax_enabled: z.boolean(),
  tax_rate_percent: z.number().min(0).max(100),
  receipt_width_mm: z.literal(58),
  default_low_stock_threshold: z.number().int().min(0),
  feature_flags: z.record(z.string(), z.boolean()).optional().default({}),
  version: z.number().int().min(1),
  updated_at: z.string().min(1),
});

function isAdminOnlyEntity(item: OutboxPushItem): boolean {
  if (
    item.entity_type === 'category' ||
    item.entity_type === 'product' ||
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
    const alreadyAccepted =
      item.entity_type === 'transaction' || item.entity_type === 'refund'
        ? false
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
        // dan wajib milik toko pengguna yang terautentikasi.
        let unknownProduct = false;
        const serverProducts = new Map<string, ProductRecord>();
        for (const itemRow of parsed.data.items) {
          const knownProduct = await store.getProduct(user.storeId, itemRow.product_id);
          if (knownProduct) serverProducts.set(itemRow.product_id, knownProduct);
          if (!knownProduct) {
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

        const hasDiscount =
          tx.discount_total > 0 || parsed.data.items.some((row) => row.discount_amount > 0);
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

        // Pajak diperiksa terhadap pengaturan toko di server.
        const serverSettings = await store.getSettings(user.storeId);
        if (serverSettings) {
          const taxableBase = tx.subtotal - tx.discount_total;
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
          .filter((row) => serverProducts.get(row.product_id)?.price !== row.unit_price_snapshot)
          .map((row) => ({
            product_id: row.product_id,
            snapshot_price: row.unit_price_snapshot,
            server_price: serverProducts.get(row.product_id)?.price ?? null,
          }));

        const txRecord: TransactionRecord = {
          ...parsed.data.transaction,
          payment_reference: parsed.data.transaction.payment_reference ?? null,
          sync_status: 'synced',
          synced_at: serverTime,
        };
        const movements: StockMovementRecord[] = parsed.data.stock_movements.map((m) => ({
          ...m,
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
          movements,
        });
        if (atomicResult === 'accepted' && (hasDiscount || hasOverride || priceDifferences.length > 0)) {
          try {
            await store.recordAuditLog({
              storeId: user.storeId,
              action: hasOverride ? 'stock_override' : 'discount_applied',
              actorId: user.id,
              entityType: 'transaction',
              entityId: tx.id,
              reason: hasDiscount || hasOverride
                ? 'Transaksi diskon/override disetujui Admin saat sinkronisasi'
                : 'Harga snapshot berbeda dari harga server terbaru',
              metadata: {
                cashier_id: tx.cashier_id,
                discount_total: tx.discount_total,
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

        const incoming: ProductRecord = {
          ...parsed.data,
          barcode: parsed.data.barcode ?? null,
        };

        const existing = await store.getProduct(user.storeId, incoming.id);
        // Konflik terdeteksi jika versi server >= versi masuk dan isi produk berbeda
        if (existing && existing.version >= incoming.version) {
          const sameContent =
            existing.name === incoming.name &&
            existing.sku === incoming.sku &&
            existing.price === incoming.price &&
            existing.low_stock_threshold === incoming.low_stock_threshold &&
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

        // Produk wajib milik toko pengguna; aktor Kasir wajib dirinya sendiri.
        const knownProduct = await store.getProduct(user.storeId, parsed.data.product_id);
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
          results.push({
            ...baseMeta,
            status: 'duplicate',
            message: 'Riwayat stok sudah tercatat di server.',
          });
          continue;
        }

        await store.appendStockMovement(user.storeId, {
          ...parsed.data,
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

        const refundRecord: RefundRecord = {
          ...parsed.data.refund,
          sync_status: 'synced',
        };
        const movements: StockMovementRecord[] = parsed.data.stock_movements.map((m) => ({
          ...m,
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
        const existing = await store.getSettings(user.storeId);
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
      }

      await store.recordReceipt({
        storeId: user.storeId,
        idempotencyKey: item.idempotency_key,
        entityType: item.entity_type,
        entityId: item.entity_id,
        actorId: user.id,
      });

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
): Promise<SyncPullResponse> {
  const serverTime = new Date().toISOString();
  const changes = await store.pullChangesSince(user.storeId, cursor);
  const { next_cursor, has_more, ...rest } = changes;

  return {
    ok: true,
    server_time: serverTime,
    next_cursor: has_more && next_cursor ? next_cursor : serverTime,
    has_more: Boolean(has_more),
    changes: rest,
  };
}
