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
import type { VerifiedServerUser } from './auth';
import type { SyncPersistenceStore } from './sync.store';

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

    // 2. Cek anti-duplikat melalui sync_receipts
    const alreadyAccepted = await store.hasReceipt(user.storeId, item.idempotency_key);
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

        const duplicateTx = await store.hasTransaction(user.storeId, parsed.data.transaction.id);
        if (duplicateTx) {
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
            message: 'Transaksi sudah tercatat di server (anti-duplikat).',
          });
          continue;
        }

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

        await store.saveTransactionWithItemsAndMovements({
          storeId: user.storeId,
          transaction: txRecord,
          items: parsed.data.items,
          movements,
        });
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

        const dupRefund = await store.hasRefund(user.storeId, parsed.data.refund.id);
        if (dupRefund) {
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
            message: 'Refund sudah tercatat di server.',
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

        await store.saveRefundWithMovements({
          storeId: user.storeId,
          refund: refundRecord,
          transactionId: parsed.data.transaction_id,
          transactionStatus: parsed.data.transaction_status,
          movements,
        });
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

        const incoming: StoreSettingsRecord = parsed.data;
        const existing = await store.getSettings(user.storeId);
        if (
          existing &&
          existing.version >= incoming.version &&
          (existing.store_name !== incoming.store_name ||
            existing.tax_enabled !== incoming.tax_enabled ||
            existing.tax_rate_percent !== incoming.tax_rate_percent)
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

  return {
    ok: true,
    server_time: serverTime,
    next_cursor: serverTime,
    changes,
  };
}
