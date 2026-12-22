import { z } from 'zod';
import type {
  AuditLogRecord,
  CategoryRecord,
  OutboxRecord,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StoreSettingsRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';

export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const isoStringSchema = z.string().min(1).max(64);
const syncStatusSchema = z.enum(['pending', 'synced', 'failed']);

const categoryBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const productBackupSchema = z.object({
  id: z.string().min(1),
  sku: z.string().min(1).max(80),
  barcode: z.string().max(120).nullable(),
  name: z.string().min(1).max(200),
  category_id: z.string().min(1).nullable(),
  price: z.number().int().min(0),
  stock_on_hand: z.number().int(),
  low_stock_threshold: z.number().int().min(0),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const stockMovementBackupSchema = z.object({
  id: z.string().min(1),
  product_id: z.string().min(1),
  delta: z.number().int().refine((n) => n !== 0, 'Delta stok tidak boleh 0.'),
  balance_after: z.number().int(),
  reason: z.enum(['initial', 'sale', 'refund', 'adjustment', 'override_sale']),
  transaction_id: z.string().min(1).nullable(),
  actor_id: z.string().min(1),
  note: z.string().max(400).nullable(),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const transactionBackupSchema = z.object({
  id: z.string().min(1),
  receipt_number: z.string().min(1).max(80),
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
  payment_reference: z.string().max(200).nullable(),
  sync_status: syncStatusSchema,
  created_at: isoStringSchema,
  synced_at: isoStringSchema.nullable(),
});

const transactionItemBackupSchema = z.object({
  id: z.string().min(1),
  transaction_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1).max(200),
  sku_snapshot: z.string().min(1).max(80),
  unit_price_snapshot: z.number().int().min(0),
  quantity: z.number().int().min(1),
  discount_amount: z.number().int().min(0),
  line_total: z.number().int().min(0),
});

const refundItemBackupSchema = z.object({
  transaction_item_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1),
  sku_snapshot: z.string().min(1),
  quantity: z.number().int().min(1),
  refund_amount: z.number().int().min(0),
});

const refundBackupSchema = z.object({
  id: z.string().min(1),
  transaction_id: z.string().min(1),
  admin_id: z.string().min(1),
  reason: z.string().min(1).max(500),
  refund_total: z.number().int().min(0),
  items: z.array(refundItemBackupSchema).optional(),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const outboxBackupSchema = z.object({
  id: z.string().min(1),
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
  payload: z.record(z.string(), z.unknown()),
  idempotency_key: z.string().min(1).max(200),
  attempt_count: z.number().int().min(0),
  last_error: z.string().max(500).nullable(),
  next_retry_at: isoStringSchema.nullable(),
  created_at: isoStringSchema,
  status: z.enum(['pending', 'sending', 'failed', 'done']),
});

const settingsBackupSchema = z.object({
  id: z.literal('default'),
  store_name: z.string().min(1).max(120),
  store_address: z.string().max(250),
  store_phone: z.string().max(60),
  receipt_footer: z.string().max(300),
  tax_enabled: z.boolean(),
  tax_rate_percent: z.number().min(0).max(100),
  receipt_width_mm: z.literal(58),
  default_low_stock_threshold: z.number().int().min(0),
  feature_flags: z.record(z.string(), z.boolean()).optional().default({}),
  version: z.number().int().min(1),
  updated_at: isoStringSchema,
});

const auditLogBackupSchema = z.object({
  id: z.string().min(1),
  action: z.enum([
    'discount_applied',
    'stock_override',
    'manual_stock_adjustment',
    'price_changed',
    'refund',
    'backup_restored',
    'conflict_resolved',
    'settings_updated',
    'user_updated',
    'pin_changed',
    'login_success',
    'logout',
  ]),
  actor_id: z.string().min(1),
  entity_type: z.string().min(1).max(80),
  entity_id: z.string().min(1).max(120),
  reason: z.string().max(500),
  metadata: z.record(z.string(), z.unknown()),
  created_at: isoStringSchema,
});

export const backupFileSchema = z.object({
  format: z.literal('pos-kasir-offline-backup'),
  schema_version: z.number().int().min(1),
  app_version: z.string().min(1).max(40),
  db_version: z.number().int().min(1),
  exported_at: isoStringSchema,
  store_name: z.string().max(120),
  data: z.object({
    categories: z.array(categoryBackupSchema),
    products: z.array(productBackupSchema),
    stock_movements: z.array(stockMovementBackupSchema),
    transactions: z.array(transactionBackupSchema),
    transaction_items: z.array(transactionItemBackupSchema),
    refunds: z.array(refundBackupSchema),
    settings: settingsBackupSchema.nullable(),
    outbox: z.array(outboxBackupSchema),
    audit_logs: z.array(auditLogBackupSchema).default([]),
  }),
});

export interface BackupPayload {
  format: 'pos-kasir-offline-backup';
  schema_version: number;
  app_version: string;
  db_version: number;
  exported_at: string;
  store_name: string;
  data: {
    categories: CategoryRecord[];
    products: ProductRecord[];
    stock_movements: StockMovementRecord[];
    transactions: TransactionRecord[];
    transaction_items: TransactionItemRecord[];
    refunds: RefundRecord[];
    settings: StoreSettingsRecord | null;
    outbox: OutboxRecord[];
    audit_logs: AuditLogRecord[];
  };
}

export interface BackupPreviewSummary {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  storeName: string;
  categoriesCount: number;
  productsCount: number;
  stockMovementsCount: number;
  transactionsCount: number;
  transactionItemsCount: number;
  refundsCount: number;
  unsyncedOutboxCount: number;
  auditLogsCount: number;
}

export function summarizeBackupPayload(payload: BackupPayload): BackupPreviewSummary {
  return {
    schemaVersion: payload.schema_version,
    appVersion: payload.app_version,
    exportedAt: payload.exported_at,
    storeName: payload.store_name || payload.data.settings?.store_name || 'Toko',
    categoriesCount: payload.data.categories.length,
    productsCount: payload.data.products.length,
    stockMovementsCount: payload.data.stock_movements.length,
    transactionsCount: payload.data.transactions.length,
    transactionItemsCount: payload.data.transaction_items.length,
    refundsCount: payload.data.refunds.length,
    unsyncedOutboxCount: payload.data.outbox.filter((o) => o.status !== 'done').length,
    auditLogsCount: payload.data.audit_logs.length,
  };
}

function assertUniqueIds(rows: Array<{ id: string }>, tableLabel: string): string | null {
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) {
      return `Terdapat ID ganda di data ${tableLabel}. File cadangan tidak valid.`;
    }
    seen.add(row.id);
  }
  return null;
}

export type ParseBackupResult =
  | { ok: true; payload: BackupPayload; summary: BackupPreviewSummary }
  | { ok: false; message: string };

/**
 * Memvalidasi isi file cadangan JSON secara ketat sebelum menyentuh IndexedDB.
 * Menolak file rusak, terlalu besar, versi skema tidak didukung, atau struktur tidak valid.
 */
export function parseAndValidateBackupJson(rawText: string): ParseBackupResult {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize === 0) {
    return { ok: false, message: 'File cadangan kosong.' };
  }
  if (byteSize > MAX_BACKUP_FILE_BYTES) {
    return {
      ok: false,
      message: 'Ukuran file cadangan melebihi batas maksimum 25 MB.',
    };
  }

  let rawObj: unknown;
  try {
    rawObj = JSON.parse(rawText, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    });
  } catch {
    return {
      ok: false,
      message: 'File bukan format JSON yang valid. Pastikan memilih file cadangan dari POS Kasir Offline.',
    };
  }

  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return {
      ok: false,
      message: 'Struktur file cadangan tidak dikenali.',
    };
  }

  const candidateVersion = (rawObj as Record<string, unknown>).schema_version;
  if (typeof candidateVersion === 'number' && candidateVersion > BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      message: `Versi skema cadangan (v${candidateVersion}) lebih baru dari versi yang didukung aplikasi ini (v${BACKUP_SCHEMA_VERSION}). Perbarui aplikasi terlebih dahulu.`,
    };
  }

  const parsed = backupFileSchema.safeParse(rawObj);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const fieldPath = firstIssue?.path?.length ? ` (${firstIssue.path.join('.')})` : '';
    return {
      ok: false,
      message: `Isi file cadangan tidak valid${fieldPath}: ${firstIssue?.message ?? 'format tidak sesuai'}.`,
    };
  }

  if (parsed.data.schema_version !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      message: `Versi skema cadangan (v${parsed.data.schema_version}) tidak didukung.`,
    };
  }

  const payload = parsed.data as BackupPayload;

  // Pemeriksaan integritas dasar (ID unik dan referensi item transaksi)
  const dupChecks: Array<[Array<{ id: string }>, string]> = [
    [payload.data.categories, 'kategori'],
    [payload.data.products, 'produk'],
    [payload.data.stock_movements, 'riwayat stok'],
    [payload.data.transactions, 'transaksi'],
    [payload.data.transaction_items, 'item transaksi'],
    [payload.data.refunds, 'refund'],
    [payload.data.outbox, 'antrean sinkronisasi'],
  ];

  for (const [rows, label] of dupChecks) {
    const dupErr = assertUniqueIds(rows, label);
    if (dupErr) {
      return { ok: false, message: dupErr };
    }
  }

  const txIds = new Set(payload.data.transactions.map((t) => t.id));
  for (const item of payload.data.transaction_items) {
    if (!txIds.has(item.transaction_id)) {
      return {
        ok: false,
        message: 'Ada item transaksi yang tidak memiliki transaksi induk di dalam file cadangan.',
      };
    }
  }

  return {
    ok: true,
    payload,
    summary: summarizeBackupPayload(payload),
  };
}

export function buildBackupFilename(storeName: string, exportedAtIso: string): string {
  const safeSlug = storeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'toko';

  const d = new Date(exportedAtIso);
  const stamp = Number.isNaN(d.getTime())
    ? 'cadangan'
    : `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;

  return `cadangan-pos-${safeSlug}-${stamp}.json`;
}
