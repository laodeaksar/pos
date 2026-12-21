import { z } from 'zod';
import type {
  CategoryRecord,
  OutboxRecord,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StoreSettingsRecord,
  TransactionItemRecord,
  TransactionRecord,
  SyncConflictEntityType,
} from '@/lib/db/schema';

export const outboxPushItemSchema = z.object({
  outbox_id: z.string().min(1),
  entity_type: z.enum([
    'category',
    'product',
    'stock_movement',
    'transaction',
    'refund',
    'settings',
  ]),
  entity_id: z.string().min(1),
  operation: z.enum(['create', 'update', 'delete']),
  idempotency_key: z.string().min(1).max(200),
  created_at: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export type OutboxPushItem = z.infer<typeof outboxPushItemSchema>;

export const syncPushRequestSchema = z.object({
  device_id: z.string().min(1).max(120),
  items: z.array(outboxPushItemSchema).min(1).max(50),
});

export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const syncPullQuerySchema = z.object({
  cursor: z.string().datetime({ offset: true }).optional(),
});

export interface SyncPushItemResult {
  outbox_id: string;
  idempotency_key: string;
  entity_type: OutboxPushItem['entity_type'];
  entity_id: string;
  status: 'accepted' | 'duplicate' | 'conflict' | 'rejected';
  message?: string;
  conflict?: {
    entity_type: SyncConflictEntityType;
    entity_id: string;
    entity_label: string;
    local_version: number;
    server_version: number;
    local_data: Record<string, unknown>;
    server_data: Record<string, unknown>;
  };
}

export interface SyncPushResponse {
  ok: boolean;
  server_time: string;
  results: SyncPushItemResult[];
  message?: string;
}

export interface SyncPullChanges {
  categories: CategoryRecord[];
  products: ProductRecord[];
  stock_movements: StockMovementRecord[];
  transactions: TransactionRecord[];
  transaction_items: TransactionItemRecord[];
  refunds: RefundRecord[];
  settings: StoreSettingsRecord | null;
  /** Penanda pagination internal server; dipindah ke respons oleh processSyncPull. */
  next_cursor?: string;
  has_more?: boolean;
}

export interface SyncPullResponse {
  ok: boolean;
  server_time: string;
  next_cursor: string;
  /** Masih ada halaman riwayat berikutnya; klien mengulang pull dari next_cursor. */
  has_more?: boolean;
  changes: SyncPullChanges;
  message?: string;
}

export interface SyncStatusResponse {
  ok: boolean;
  configured: boolean;
  mode: 'supabase' | 'local_only';
  message: string;
}

const txItemPayloadSchema = z.object({
  id: z.string().min(1),
  transaction_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1),
  sku_snapshot: z.string().min(1),
  unit_price_snapshot: z.number().int().min(0),
  quantity: z.number().int().min(1),
  discount_amount: z.number().int().min(0),
  line_total: z.number().int().min(0),
});

const txPayloadSchema = z.object({
  id: z.string().min(1),
  receipt_number: z.string().min(1),
  cashier_id: z.string().min(1),
  device_id: z.string().min(1),
  status: z.enum(['completed', 'refunded', 'partially_refunded']),
  subtotal: z.number().int().min(0),
  discount_total: z.number().int().min(0),
  tax_total: z.number().int().min(0),
  grand_total: z.number().int().min(0),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  amount_received: z.number().int().min(0),
  change_amount: z.number().int().min(0),
  payment_reference: z.string().nullable().optional(),
  created_at: z.string().min(1),
});

export const transactionPushPayloadSchema = z.object({
  transaction: txPayloadSchema,
  items: z.array(txItemPayloadSchema).min(1),
  stock_movements: z
    .array(
      z.object({
        id: z.string().min(1),
        product_id: z.string().min(1),
        delta: z.number().int().refine((d) => d !== 0, 'Delta stok tidak boleh nol.'),
        balance_after: z.number().int(),
        reason: z.enum(['initial', 'sale', 'refund', 'adjustment', 'override_sale']),
        transaction_id: z.string().nullable(),
        actor_id: z.string().min(1),
        note: z.string().nullable().optional(),
        created_at: z.string().min(1),
      }),
    )
    .default([]),
});

export type VerifiedTransactionPushPayload = z.infer<typeof transactionPushPayloadSchema>;

/**
 * Menghitung ulang dan memverifikasi total uang transaksi di sisi server.
 * Server TIDAK pernah mempercayai total dari klien begitu saja (ARCHITECTURE.md §15).
 */
export function verifyTransactionTotalsOnServer(payload: VerifiedTransactionPushPayload): {
  ok: true;
} | {
  ok: false;
  message: string;
} {
  const { transaction, items } = payload;

  let computedGrossSubtotal = 0;
  let computedItemDiscounts = 0;

  for (const item of items) {
    if (item.transaction_id !== transaction.id) {
      return { ok: false, message: 'ID transaksi pada item tidak cocok.' };
    }
    const grossLine = item.unit_price_snapshot * item.quantity;
    if (item.discount_amount > grossLine) {
      return { ok: false, message: 'Diskon item melebihi subtotal item.' };
    }
    const expectedLineTotal = grossLine - item.discount_amount;
    if (item.line_total !== expectedLineTotal) {
      return { ok: false, message: 'Total baris item transaksi tidak sesuai hasil perhitungan ulang.' };
    }
    computedGrossSubtotal += grossLine;
    computedItemDiscounts += item.discount_amount;
  }

  if (transaction.subtotal !== computedGrossSubtotal) {
    return { ok: false, message: 'Subtotal transaksi tidak sesuai dengan daftar item.' };
  }

  if (transaction.discount_total < computedItemDiscounts || transaction.discount_total > computedGrossSubtotal) {
    return { ok: false, message: 'Total diskon transaksi tidak valid.' };
  }

  const expectedGrandTotal =
    computedGrossSubtotal - transaction.discount_total + transaction.tax_total;
  if (expectedGrandTotal < 0 || transaction.grand_total !== expectedGrandTotal) {
    return { ok: false, message: 'Total akhir transaksi tidak sesuai hasil perhitungan ulang server.' };
  }

  if (transaction.payment_method === 'cash') {
    if (transaction.amount_received < transaction.grand_total) {
      return { ok: false, message: 'Nominal tunai diterima kurang dari total transaksi.' };
    }
    const expectedChange = transaction.amount_received - transaction.grand_total;
    if (transaction.change_amount !== expectedChange) {
      return { ok: false, message: 'Nominal kembalian tunai tidak sesuai hasil perhitungan ulang.' };
    }
  } else if (transaction.amount_received < transaction.grand_total) {
    return { ok: false, message: 'Nominal pembayaran manual tidak sesuai total transaksi.' };
  }

  return { ok: true };
}

/**
 * Menghitung jeda percobaan ulang bertahap (exponential backoff) untuk item outbox gagal.
 * Urutan jeda: 15 dtk, 30 dtk, 1 mnt, 2 mnt, 5 mnt (maks 10 menit).
 */
export function computeNextRetryAt(attemptCount: number, nowMs = Date.now()): string {
  const safeAttempt = Math.max(1, Math.trunc(attemptCount));
  const backoffSeconds = Math.min(600, 15 * Math.pow(2, safeAttempt - 1));
  return new Date(nowMs + backoffSeconds * 1000).toISOString();
}

export function isOutboxReadyForRetry(item: OutboxRecord, nowMs = Date.now()): boolean {
  if (item.status === 'pending') return true;
  if (item.status !== 'failed') return false;
  if (!item.next_retry_at) return true;
  const retryMs = new Date(item.next_retry_at).getTime();
  return !Number.isFinite(retryMs) || retryMs <= nowMs;
}
