import { z } from 'zod';
import { computeCashRounding } from '@/lib/cash-rounding';
import type {
  AuditLogRecord,
  BundleRecord,
  CashDrawerMovementRecord,
  CashierShiftRecord,
  CategoryRecord,
  CreditCustomerRecord,
  CreditPaymentRecord,
  CustomerCreditRecord,
  DailyExpenseRecord,
  JournalEntryRecord,
  MemberRecord,
  PointLedgerRecord,
  OutboxRecord,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StockOpnameItemRecord,
  StockOpnameSessionRecord,
  StoreSettingsRecord,
  SupplierPaymentRecord,
  SupplierPurchaseItemRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  SupplierReturnItemRecord,
  SupplierReturnRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
  SyncConflictEntityType,
} from '@/lib/db/schema';

export const outboxPushItemSchema = z.object({
  outbox_id: z.string().min(1),
  entity_type: z.enum([
    'category',
    'product',
    'bundle',
    'member',
    'point_ledger',
    'credit_customer',
    'customer_credit',
    'credit_payment',
    'supplier',
    'supplier_purchase',
    'supplier_payment',
    'supplier_return',
    'cashier_shift',
    'cash_drawer_movement',
    'stock_opname_session',
    'daily_expense',
    'journal_entry',
    'audit_log',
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
  history_only: z.enum(['0', '1', 'true', 'false']).optional(),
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
  bundles?: BundleRecord[];
  members?: MemberRecord[];
  point_ledger?: PointLedgerRecord[];
  credit_customers?: CreditCustomerRecord[];
  customer_credits?: CustomerCreditRecord[];
  credit_payments?: CreditPaymentRecord[];
  suppliers?: SupplierRecord[];
  supplier_purchases?: SupplierPurchaseRecord[];
  supplier_purchase_items?: SupplierPurchaseItemRecord[];
  supplier_payments?: SupplierPaymentRecord[];
  supplier_returns?: SupplierReturnRecord[];
  supplier_return_items?: SupplierReturnItemRecord[];
  cashier_shifts?: CashierShiftRecord[];
  cash_drawer_movements?: CashDrawerMovementRecord[];
  stock_opname_sessions?: StockOpnameSessionRecord[];
  stock_opname_items?: StockOpnameItemRecord[];
  daily_expenses?: DailyExpenseRecord[];
  journal_entries?: JournalEntryRecord[];
  audit_logs?: AuditLogRecord[];
  stock_movements: StockMovementRecord[];
  transactions: TransactionRecord[];
  transaction_items: TransactionItemRecord[];
  transaction_payments?: TransactionPaymentRecord[];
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
  sale_unit: z.enum(['pcs', 'pack']).optional(),
  base_unit_snapshot: z.enum(['pcs', 'kg', 'butir', 'liter']).optional(),
  pack_size_snapshot: z.number().gt(1).max(10000).nullable().optional(),
  pack_price_snapshot: z.number().int().min(0).nullable().optional(),
  price_type: z.enum(['retail', 'wholesale']).optional(),
  bundle_id: z.string().nullable().optional(),
  quantity: z.number().positive(),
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
  member_id: z.string().nullable().optional(),
  member_name_snapshot: z.string().nullable().optional(),
  points_redeemed: z.number().int().min(0).optional(),
  points_discount_amount: z.number().int().min(0).optional(),
  points_earned: z.number().int().min(0).optional(),
  credit_customer_id: z.string().nullable().optional(),
  credit_customer_name_snapshot: z.string().nullable().optional(),
  credit_amount: z.number().int().min(0).optional(),
  shift_id: z.string().nullable().optional(),
  is_split_payment: z.boolean().optional(),
  rounding_amount: z.number().int().optional(),
  order_note: z.string().max(300).nullable().optional(),
  created_at: z.string().min(1),
});

export const creditCustomerPayloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  phone: z.string().max(20).nullable(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

export const customerCreditPayloadSchema = z.object({
  id: z.string().min(1),
  customer_id: z.string().min(1),
  customer_name_snapshot: z.string().min(1).max(120),
  transaction_id: z.string().nullable(),
  source: z.enum(['transaction', 'manual']),
  principal_amount: z.number().int().min(0),
  outstanding_amount: z.number().int().min(0),
  status: z.enum(['unpaid', 'partially_paid', 'settled']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  note: z.string().max(400).nullable().optional(),
  created_by: z.string().min(1),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

export const creditPaymentPayloadSchema = z.object({
  id: z.string().min(1),
  credit_id: z.string().min(1),
  customer_id: z.string().min(1),
  kind: z.enum(['installment', 'refund_adjustment']),
  amount: z.number().int().min(0),
  excess_amount: z.number().int().min(0).optional().default(0),
  outstanding_after: z.number().int().min(0),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']).nullable(),
  refund_id: z.string().nullable(),
  actor_id: z.string().min(1),
  note: z.string().max(500).nullable().optional(),
  created_at: z.string().min(1),
});

export const supplierPayloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  phone: z.string().max(20).nullable(),
  address: z.string().max(250).nullable(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable(),
});

export const supplierPurchasePayloadSchema = z.object({
  id: z.string().min(1),
  supplier_id: z.string().min(1),
  supplier_name_snapshot: z.string().min(1).max(120),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total_amount: z.number().int().min(0),
  paid_amount: z.number().int().min(0),
  outstanding_amount: z.number().int().min(0),
  status: z.enum(['unpaid', 'partially_paid', 'settled']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  note: z.string().max(400).nullable().optional(),
  created_by: z.string().min(1),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

export const supplierPurchaseItemPayloadSchema = z.object({
  id: z.string().min(1),
  purchase_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1).max(200),
  sku_snapshot: z.string().min(1).max(80),
  quantity: z.number().positive(),
  unit_cost: z.number().int().min(0),
  line_total: z.number().int().min(0),
});

export const supplierPaymentPayloadSchema = z.object({
  id: z.string().min(1),
  purchase_id: z.string().min(1),
  supplier_id: z.string().min(1),
  kind: z.enum(['initial', 'installment']),
  amount: z.number().int().min(1),
  outstanding_after: z.number().int().min(0),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  actor_id: z.string().min(1),
  note: z.string().max(400).nullable().optional(),
  created_at: z.string().min(1),
});

/** Pembelian supplier atomik: pembelian + item + movement stok + pembayaran awal. */
export const supplierPurchasePushPayloadSchema = z.object({
  purchase: supplierPurchasePayloadSchema,
  items: z.array(supplierPurchaseItemPayloadSchema).min(1),
  stock_movements: z
    .array(
      z.object({
        id: z.string().min(1),
        product_id: z.string().min(1),
        delta: z.number().positive(),
        balance_after: z.number(),
        reason: z.literal('purchase'),
        transaction_id: z.string().nullable(),
        purchase_id: z.string().min(1),
        actor_id: z.string().min(1),
        note: z.string().nullable().optional(),
        created_at: z.string().min(1),
      }),
    )
    .min(1),
  initial_payment: supplierPaymentPayloadSchema.nullable().optional(),
});

export const supplierReturnPushPayloadSchema = z.object({
  record: z.object({
    id: z.string().min(1),
    purchase_id: z.string().min(1),
    supplier_id: z.string().min(1),
    supplier_name_snapshot: z.string().min(1).max(160),
    return_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    total_amount: z.number().int().min(1),
    debt_reduction_amount: z.number().int().min(0),
    refund_amount: z.number().int().min(0),
    refund_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']).nullable().optional(),
    reason: z.string().trim().min(3).max(200),
    note: z.string().max(400).nullable().optional(),
    created_by: z.string().min(1),
    created_at: z.string().min(1),
  }),
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        return_id: z.string().min(1),
        purchase_id: z.string().min(1),
        purchase_item_id: z.string().min(1),
        product_id: z.string().min(1),
        product_name_snapshot: z.string().min(1).max(160),
        sku_snapshot: z.string().min(1).max(60),
        quantity: z.number().positive(),
        unit_cost: z.number().int().min(0),
        line_total: z.number().int().min(0),
      }),
    )
    .min(1),
  movements: z
    .array(
      z.object({
        id: z.string().min(1),
        product_id: z.string().min(1),
        delta: z.number().negative(),
        balance_after: z.number(),
        reason: z.literal('supplier_return'),
        transaction_id: z.string().nullable(),
        purchase_id: z.string().nullable().optional(),
        return_id: z.string().min(1),
        actor_id: z.string().min(1),
        note: z.string().nullable().optional(),
        created_at: z.string().min(1),
      }),
    )
    .min(1),
});


export const cashierShiftPayloadSchema = z.object({
  id: z.string().min(1),
  cashier_id: z.string().min(1),
  cashier_name_snapshot: z.string().min(1).max(120),
  status: z.enum(['open', 'closed']),
  opening_cash: z.number().int().min(0),
  opened_at: z.string().min(1),
  opened_by_id: z.string().min(1),
  closed_at: z.string().nullable(),
  closed_by_id: z.string().nullable(),
  counted_cash: z.number().int().min(0).nullable(),
  expected_cash: z.number().int().nullable(),
  difference_amount: z.number().int().nullable(),
  cash_sales_total: z.number().int().min(0),
  cash_received_total: z.number().int().min(0),
  non_cash_sales_total: z.number().int().min(0),
  transaction_count: z.number().int().min(0),
  refund_total: z.number().int().min(0),
  cash_refund_total: z.number().int().min(0),
  cash_in_total: z.number().int().min(0).optional().default(0),
  cash_out_total: z.number().int().min(0).optional().default(0),
  note: z.string().max(400).nullable().optional(),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

export const pointLedgerPayloadSchema = z.object({
  id: z.string().min(1),
  member_id: z.string().min(1),
  delta: z.number().int().refine((d) => d !== 0, 'Perubahan poin tidak boleh nol.'),
  balance_after: z.number().int(),
  reason: z.enum([
    'earn',
    'redeem',
    'refund_earn_reversal',
    'refund_redeem_return',
    'manual_adjustment',
  ]),
  transaction_id: z.string().nullable(),
  refund_id: z.string().nullable(),
  actor_id: z.string().min(1),
  note: z.string().nullable().optional(),
  created_at: z.string().min(1),
});

export const transactionPaymentPayloadSchema = z.object({
  id: z.string().min(1),
  transaction_id: z.string().min(1),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  amount_applied: z.number().int().min(1),
  amount_received: z.number().int().min(0),
  payment_reference: z.string().max(200).nullable().optional(),
  created_at: z.string().min(1),
});

export const cashDrawerMovementPayloadSchema = z.object({
  id: z.string().min(1),
  shift_id: z.string().min(1),
  cashier_id: z.string().min(1),
  type: z.enum(['cash_in', 'cash_out']),
  amount: z.number().int().min(1),
  category: z.string().trim().min(1).max(80),
  note: z.string().trim().min(2).max(400),
  expense_id: z.string().nullable().optional().default(null),
  actor_id: z.string().min(1),
  actor_name_snapshot: z.string().min(1).max(120),
  created_at: z.string().min(1),
});

export const stockOpnameSessionPayloadSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['draft', 'completed', 'cancelled']),
  note: z.string().max(400).nullable().optional().default(null),
  category_id: z.string().nullable().optional().default(null),
  item_count: z.number().int().min(0),
  discrepancy_count: z.number().int().min(0),
  created_by: z.string().min(1),
  created_by_name_snapshot: z.string().min(1).max(120),
  completed_by: z.string().nullable().optional().default(null),
  completed_at: z.string().nullable().optional().default(null),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

export const stockOpnameItemPayloadSchema = z.object({
  id: z.string().min(1),
  session_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1).max(200),
  sku_snapshot: z.string().min(1).max(80),
  base_unit_snapshot: z.enum(['pcs', 'kg', 'butir', 'liter']),
  system_stock: z.number(),
  physical_stock: z.number().min(0),
  variance: z.number(),
  note: z.string().max(400).nullable().optional().default(null),
});

export const stockOpnameSessionPushPayloadSchema = z.object({
  session: stockOpnameSessionPayloadSchema,
  items: z.array(stockOpnameItemPayloadSchema).default([]),
});

export const dailyExpensePayloadSchema = z.object({
  id: z.string().min(1),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().trim().min(1).max(80),
  amount: z.number().int().min(1),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  note: z.string().trim().min(2).max(400),
  drawer_movement_id: z.string().nullable().optional().default(null),
  created_by: z.string().min(1),
  created_by_name_snapshot: z.string().min(1).max(120),
  version: z.number().int().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  deleted_at: z.string().nullable().optional().default(null),
});

export const transactionPushPayloadSchema = z.object({
  transaction: txPayloadSchema,
  items: z.array(txItemPayloadSchema).min(1),
  payments: z.array(transactionPaymentPayloadSchema).optional(),
  stock_movements: z
    .array(
      z.object({
        id: z.string().min(1),
        product_id: z.string().min(1),
        delta: z.number().refine((d) => d !== 0, 'Delta stok tidak boleh nol.'),
        balance_after: z.number(),
        reason: z.enum(['initial', 'sale', 'refund', 'adjustment', 'override_sale']),
        transaction_id: z.string().nullable(),
        purchase_id: z.string().nullable().optional(),
        actor_id: z.string().min(1),
        note: z.string().nullable().optional(),
        created_at: z.string().min(1),
      }),
    )
    .default([]),
  point_entries: z.array(pointLedgerPayloadSchema).optional(),
  credit: customerCreditPayloadSchema.nullable().optional(),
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
    let grossLine: number;
    if (item.price_type === 'wholesale' && item.sale_unit !== 'pack') {
      return {
        ok: false,
        message: 'Harga grosir hanya berlaku untuk penjualan dalam bentuk kemasan (pack/karung).',
      };
    }
    if (item.sale_unit === 'pack') {
      if (
        item.pack_size_snapshot == null ||
        !Number.isFinite(item.pack_size_snapshot) ||
        item.pack_size_snapshot <= 1
      ) {
        return { ok: false, message: 'Isi per kemasan pada item transaksi tidak valid.' };
      }
      if (Math.abs(item.quantity / item.pack_size_snapshot - Math.round(item.quantity / item.pack_size_snapshot)) > 1e-9) {
        return { ok: false, message: 'Jumlah item mode kemasan harus kelipatan isi per kemasan.' };
      }
      if (
        item.pack_price_snapshot == null ||
        !Number.isSafeInteger(item.pack_price_snapshot) ||
        item.pack_price_snapshot < 0
      ) {
        return { ok: false, message: 'Harga per kemasan pada item transaksi tidak valid.' };
      }
      grossLine = item.pack_price_snapshot * Math.round(item.quantity / item.pack_size_snapshot);
    } else {
      grossLine = Math.round(item.unit_price_snapshot * item.quantity);
    }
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

  const creditAmount = transaction.credit_amount ?? 0;
  const credit = payload.credit ?? null;
  const splitPayments = payload.payments ?? [];
  const roundingAmount = transaction.rounding_amount ?? 0;
  if (transaction.is_split_payment || splitPayments.length > 0) {
    if (roundingAmount !== 0) {
      return { ok: false, message: 'Pembulatan tunai tidak berlaku untuk pembayaran campuran.' };
    }
    if (splitPayments.length < 2) {
      return { ok: false, message: 'Pembayaran campuran membutuhkan minimal 2 metode.' };
    }
    const seen = new Set<string>();
    let sumApplied = 0;
    let sumReceived = 0;
    let expectedChange = 0;
    for (const leg of splitPayments) {
      if (leg.transaction_id !== transaction.id) {
        return { ok: false, message: 'ID transaksi pada rincian pembayaran campuran tidak cocok.' };
      }
      if (seen.has(leg.payment_method)) {
        return { ok: false, message: 'Metode pada pembayaran campuran tidak boleh duplikat.' };
      }
      seen.add(leg.payment_method);
      if (leg.payment_method === 'cash') {
        if (leg.amount_received < leg.amount_applied) {
          return { ok: false, message: 'Uang tunai pada pembayaran campuran kurang dari nominalnya.' };
        }
        expectedChange += leg.amount_received - leg.amount_applied;
      }
      sumApplied += leg.amount_applied;
      sumReceived += leg.amount_received;
    }
    if (sumApplied + creditAmount !== transaction.grand_total) {
      return { ok: false, message: 'Total pembayaran campuran tidak sesuai tagihan transaksi.' };
    }
    if (transaction.amount_received !== sumReceived || transaction.change_amount !== expectedChange) {
      return { ok: false, message: 'Nominal diterima atau kembalian pembayaran campuran tidak valid.' };
    }
  } else if (creditAmount > 0 || credit) {
    if (roundingAmount !== 0) {
      return { ok: false, message: 'Pembulatan tunai tidak berlaku untuk transaksi utang pelanggan.' };
    }
    // Pembayaran sebagian resmi: hanya sah bila ada catatan utang yang
    // persis menutup kekurangan dan merujuk transaksi/pelanggan ini.
    if (!credit || creditAmount <= 0) {
      return { ok: false, message: 'Data utang transaksi tidak lengkap.' };
    }
    if (
      credit.source !== 'transaction' ||
      credit.transaction_id !== transaction.id ||
      credit.customer_id !== transaction.credit_customer_id ||
      credit.principal_amount !== creditAmount ||
      credit.outstanding_amount !== creditAmount ||
      credit.deleted_at !== null
    ) {
      return { ok: false, message: 'Catatan utang tidak sesuai transaksi ini.' };
    }
    if (transaction.amount_received >= transaction.grand_total) {
      return {
        ok: false,
        message: 'Transaksi utang harus dibayar sebagian; uang diterima mencapai total.',
      };
    }
    if (transaction.amount_received + creditAmount !== transaction.grand_total) {
      return {
        ok: false,
        message: 'Uang diterima ditambah sisa utang tidak sama dengan total transaksi.',
      };
    }
    if (transaction.change_amount !== 0) {
      return { ok: false, message: 'Transaksi utang tidak boleh memiliki kembalian.' };
    }
  } else if (transaction.payment_method === 'cash') {
    if (roundingAmount !== 0) {
      const officialRounding = computeCashRounding(transaction.grand_total, {
        enabled: true,
        paymentMethod: 'cash',
      });
      if (roundingAmount !== officialRounding.roundingAmount) {
        return {
          ok: false,
          message: 'Nominal pembulatan tunai tidak sesuai aturan kelipatan Rp100.',
        };
      }
    }
    const payableTotal = transaction.grand_total + roundingAmount;
    if (transaction.amount_received < payableTotal) {
      return { ok: false, message: 'Nominal tunai diterima kurang dari total transaksi.' };
    }
    const expectedChange = transaction.amount_received - payableTotal;
    if (transaction.change_amount !== expectedChange) {
      return { ok: false, message: 'Nominal kembalian tunai tidak sesuai hasil perhitungan ulang.' };
    }
  } else {
    if (roundingAmount !== 0) {
      return { ok: false, message: 'Pembulatan tunai hanya berlaku untuk pembayaran tunai.' };
    }
    if (transaction.amount_received < transaction.grand_total) {
      return { ok: false, message: 'Nominal pembayaran manual tidak sesuai total transaksi.' };
    }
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


export const auditLogPayloadSchema = z.object({
  id: z.string().min(1),
  action: z.string().min(1).max(60),
  actor_id: z.string().min(1).max(120),
  entity_type: z.string().min(1).max(60),
  entity_id: z.string().min(1).max(120),
  reason: z.string().max(500),
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().min(1),
});

export const journalEntryPayloadSchema = z
  .object({
    id: z.string().min(1),
    entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    debit_account: z.string().min(1).max(40),
    credit_account: z.string().min(1).max(40),
    amount: z.number().int().min(1),
    description: z.string().trim().min(3).max(500),
    reversal_of_id: z.string().nullable(),
    created_by: z.string().min(1),
    created_at: z.string().min(1),
  })
  .refine((row) => row.debit_account !== row.credit_account, {
    message: 'Akun debit dan kredit jurnal tidak boleh sama.',
  });
