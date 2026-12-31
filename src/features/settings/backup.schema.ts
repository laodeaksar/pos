import { z } from 'zod';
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
  wholesale_price: z.number().int().min(0).nullable().optional().default(null),
  wholesale_min_qty: z.number().int().min(1).nullable().optional().default(null),
  base_unit: z.enum(['pcs', 'kg', 'butir', 'liter']).optional().default('pcs'),
  pack_size: z.number().int().min(1).nullable().optional().default(null),
  pack_price: z.number().int().min(0).nullable().optional().default(null),
  sale_mode: z.enum(['both', 'unit_only', 'pack_only']).optional().default('both'),
  discount_percent: z.number().int().min(0).max(100).nullable().optional().default(null),
  last_purchase_cost: z.number().int().min(0).nullable().optional().default(null),
  stock_on_hand: z.number(),
  low_stock_threshold: z.number().int().min(0),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const bundleBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  items: z
    .array(z.object({ product_id: z.string().min(1), quantity: z.number().int().min(1) }))
    .min(1),
  package_price: z.number().int().min(0),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const memberBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  phone: z.string().max(20).nullable(),
  points: z.number().int(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const pointLedgerBackupSchema = z.object({
  id: z.string().min(1),
  member_id: z.string().min(1),
  delta: z.number().int().refine((n) => n !== 0, 'Perubahan poin tidak boleh 0.'),
  balance_after: z.number().int(),
  reason: z.enum([
    'earn',
    'redeem',
    'refund_earn_reversal',
    'refund_redeem_return',
    'manual_adjustment',
  ]),
  transaction_id: z.string().min(1).nullable(),
  refund_id: z.string().min(1).nullable(),
  actor_id: z.string().min(1),
  note: z.string().max(400).nullable(),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const creditCustomerBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  phone: z.string().max(20).nullable(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const customerCreditBackupSchema = z.object({
  id: z.string().min(1),
  customer_id: z.string().min(1),
  customer_name_snapshot: z.string().min(1).max(120),
  transaction_id: z.string().min(1).nullable(),
  source: z.enum(['transaction', 'manual']),
  principal_amount: z.number().int().min(0),
  outstanding_amount: z.number().int().min(0),
  status: z.enum(['unpaid', 'partially_paid', 'settled']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  note: z.string().max(400).nullable(),
  created_by: z.string().min(1),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const creditPaymentBackupSchema = z.object({
  id: z.string().min(1),
  credit_id: z.string().min(1),
  customer_id: z.string().min(1),
  kind: z.enum(['installment', 'refund_adjustment']),
  amount: z.number().int().min(0),
  excess_amount: z.number().int().min(0).optional().default(0),
  outstanding_after: z.number().int().min(0),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']).nullable(),
  refund_id: z.string().min(1).nullable(),
  actor_id: z.string().min(1),
  note: z.string().max(500).nullable(),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const supplierBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  phone: z.string().max(20).nullable(),
  address: z.string().max(250).nullable(),
  is_active: z.boolean(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
});

const supplierPurchaseBackupSchema = z.object({
  id: z.string().min(1),
  supplier_id: z.string().min(1),
  supplier_name_snapshot: z.string().min(1).max(120),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total_amount: z.number().int().min(0),
  paid_amount: z.number().int().min(0),
  outstanding_amount: z.number().int().min(0),
  status: z.enum(['unpaid', 'partially_paid', 'settled']),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  note: z.string().max(400).nullable(),
  created_by: z.string().min(1),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const supplierPurchaseItemBackupSchema = z.object({
  id: z.string().min(1),
  purchase_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1).max(200),
  sku_snapshot: z.string().min(1).max(80),
  quantity: z.number().positive(),
  unit_cost: z.number().int().min(0),
  line_total: z.number().int().min(0),
});

const supplierPaymentBackupSchema = z.object({
  id: z.string().min(1),
  purchase_id: z.string().min(1),
  supplier_id: z.string().min(1),
  kind: z.enum(['initial', 'installment']),
  amount: z.number().int().min(1),
  outstanding_after: z.number().int().min(0),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  actor_id: z.string().min(1),
  note: z.string().max(400).nullable(),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const supplierReturnBackupSchema = z.object({
  id: z.string().min(1),
  purchase_id: z.string().min(1),
  supplier_id: z.string().min(1),
  supplier_name_snapshot: z.string().min(1).max(120),
  return_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total_amount: z.number().int().min(0),
  debt_reduction_amount: z.number().int().min(0),
  refund_amount: z.number().int().min(0),
  refund_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']).nullable(),
  reason: z.string().min(1).max(500),
  note: z.string().max(400).nullable(),
  created_by: z.string().min(1),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const supplierReturnItemBackupSchema = z.object({
  id: z.string().min(1),
  return_id: z.string().min(1),
  purchase_id: z.string().min(1),
  purchase_item_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1).max(200),
  sku_snapshot: z.string().min(1).max(80),
  quantity: z.number().positive(),
  unit_cost: z.number().int().min(0),
  line_total: z.number().int().min(0),
});

const cashierShiftBackupSchema = z.object({
  id: z.string().min(1),
  cashier_id: z.string().min(1),
  cashier_name_snapshot: z.string().min(1).max(120),
  status: z.enum(['open', 'closed']),
  opening_cash: z.number().int().min(0),
  opened_at: isoStringSchema,
  opened_by_id: z.string().min(1),
  closed_at: isoStringSchema.nullable(),
  closed_by_id: z.string().min(1).nullable(),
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
  note: z.string().max(400).nullable(),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const stockOpnameSessionBackupSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['draft', 'completed', 'cancelled']),
  note: z.string().max(400).nullable(),
  category_id: z.string().nullable(),
  item_count: z.number().int().min(0),
  discrepancy_count: z.number().int().min(0),
  created_by: z.string().min(1),
  created_by_name_snapshot: z.string().min(1).max(120),
  completed_by: z.string().nullable(),
  completed_at: isoStringSchema.nullable(),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const stockOpnameItemBackupSchema = z.object({
  id: z.string().min(1),
  session_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1).max(200),
  sku_snapshot: z.string().min(1).max(80),
  base_unit_snapshot: z.enum(['pcs', 'kg', 'butir', 'liter']),
  system_stock: z.number(),
  physical_stock: z.number().min(0),
  variance: z.number(),
  note: z.string().max(400).nullable(),
});

const cashDrawerMovementBackupSchema = z.object({
  id: z.string().min(1),
  shift_id: z.string().min(1),
  cashier_id: z.string().min(1),
  type: z.enum(['cash_in', 'cash_out']),
  amount: z.number().int().min(1),
  category: z.string().min(1).max(80),
  note: z.string().max(400),
  expense_id: z.string().nullable(),
  actor_id: z.string().min(1),
  actor_name_snapshot: z.string().min(1).max(120),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const transactionPaymentBackupSchema = z.object({
  id: z.string().min(1),
  transaction_id: z.string().min(1),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  amount_applied: z.number().int().min(1),
  amount_received: z.number().int().min(0),
  payment_reference: z.string().max(200).nullable(),
  created_at: isoStringSchema,
});

const dailyExpenseBackupSchema = z.object({
  id: z.string().min(1),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().min(1).max(80),
  amount: z.number().int().min(1),
  payment_method: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  note: z.string().max(400),
  drawer_movement_id: z.string().nullable(),
  created_by: z.string().min(1),
  created_by_name_snapshot: z.string().min(1).max(120),
  version: z.number().int().min(1),
  created_at: isoStringSchema,
  updated_at: isoStringSchema,
  deleted_at: isoStringSchema.nullable(),
  sync_status: syncStatusSchema,
});

const journalEntryBackupSchema = z
  .object({
    id: z.string().min(1),
    entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    debit_account: z.string().min(1).max(40),
    credit_account: z.string().min(1).max(40),
    amount: z.number().int().min(1),
    description: z.string().min(3).max(500),
    reversal_of_id: z.string().min(1).nullable(),
    created_by: z.string().min(1),
    created_at: isoStringSchema,
    sync_status: syncStatusSchema,
  })
  .refine((row) => row.debit_account !== row.credit_account, {
    message: 'Akun debit dan kredit jurnal tidak boleh sama.',
  });

const stockMovementBackupSchema = z.object({
  id: z.string().min(1),
  product_id: z.string().min(1),
  delta: z.number().refine((n) => n !== 0, 'Delta stok tidak boleh 0.'),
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
  transaction_id: z.string().min(1).nullable(),
  purchase_id: z.string().min(1).nullable().optional().default(null),
  return_id: z.string().min(1).nullable().optional().default(null),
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
  member_id: z.string().nullable().optional().default(null),
  member_name_snapshot: z.string().max(120).nullable().optional().default(null),
  points_redeemed: z.number().int().min(0).optional().default(0),
  points_discount_amount: z.number().int().min(0).optional().default(0),
  points_earned: z.number().int().min(0).optional().default(0),
  credit_customer_id: z.string().nullable().optional().default(null),
  credit_customer_name_snapshot: z.string().max(120).nullable().optional().default(null),
  credit_amount: z.number().int().min(0).optional().default(0),
  shift_id: z.string().nullable().optional().default(null),
  is_split_payment: z.boolean().optional().default(false),
  rounding_amount: z.number().int().optional().default(0),
  order_note: z.string().max(500).nullable().optional().default(null),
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
  sale_unit: z.enum(['pcs', 'pack']).optional().default('pcs'),
  base_unit_snapshot: z.enum(['pcs', 'kg', 'butir', 'liter']).optional().default('pcs'),
  pack_size_snapshot: z.number().int().min(1).nullable().optional().default(null),
  pack_price_snapshot: z.number().int().min(0).nullable().optional().default(null),
  price_type: z.enum(['retail', 'wholesale']).optional().default('retail'),
  bundle_id: z.string().nullable().optional().default(null),
  quantity: z.number().positive(),
  discount_amount: z.number().int().min(0),
  line_total: z.number().int().min(0),
});

const refundItemBackupSchema = z.object({
  transaction_item_id: z.string().min(1),
  product_id: z.string().min(1),
  product_name_snapshot: z.string().min(1),
  sku_snapshot: z.string().min(1),
  quantity: z.number().positive(),
  refund_amount: z.number().int().min(0),
});

const refundBackupSchema = z.object({
  id: z.string().min(1),
  transaction_id: z.string().min(1),
  admin_id: z.string().min(1),
  reason: z.string().min(1).max(500),
  refund_total: z.number().int().min(0),
  points_earned_reversed: z.number().int().min(0).optional().default(0),
  points_redeemed_returned: z.number().int().min(0).optional().default(0),
  credit_adjustment_amount: z.number().int().min(0).optional().default(0),
  credit_excess_amount: z.number().int().min(0).optional().default(0),
  items: z.array(refundItemBackupSchema).optional(),
  created_at: isoStringSchema,
  sync_status: syncStatusSchema,
});

const outboxBackupSchema = z.object({
  id: z.string().min(1),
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
  receipt_width_mm: z.union([z.literal(58), z.literal(80)]).transform(() => 58 as const),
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
    'credit_recorded',
    'credit_payment',
    'credit_corrected',
    'credit_deleted',
    'supplier_purchase_recorded',
    'supplier_payment',
    'supplier_return_recorded',
    'shift_opened',
    'shift_closed',
    'journal_created',
    'journal_reversed',
    'member_created',
    'member_updated',
    'member_deleted',
    'member_points_adjusted',
    'product_csv_imported',
    'stock_opname_completed',
    'stock_opname_cancelled',
    'cash_drawer_movement_recorded',
    'expense_recorded',
    'expense_updated',
    'expense_deleted',
    'product_expiry_updated',
    'product_wholesale_updated',
    'product_sale_mode_updated',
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
    bundles: z.array(bundleBackupSchema).optional().default([]),
    members: z.array(memberBackupSchema).optional().default([]),
    point_ledger: z.array(pointLedgerBackupSchema).optional().default([]),
    credit_customers: z.array(creditCustomerBackupSchema).optional().default([]),
    customer_credits: z.array(customerCreditBackupSchema).optional().default([]),
    credit_payments: z.array(creditPaymentBackupSchema).optional().default([]),
    suppliers: z.array(supplierBackupSchema).optional().default([]),
    supplier_purchases: z.array(supplierPurchaseBackupSchema).optional().default([]),
    supplier_purchase_items: z
      .array(supplierPurchaseItemBackupSchema)
      .optional()
      .default([]),
    supplier_payments: z.array(supplierPaymentBackupSchema).optional().default([]),
    supplier_returns: z.array(supplierReturnBackupSchema).optional().default([]),
    supplier_return_items: z.array(supplierReturnItemBackupSchema).optional().default([]),
    cashier_shifts: z.array(cashierShiftBackupSchema).optional().default([]),
    stock_opname_sessions: z.array(stockOpnameSessionBackupSchema).optional().default([]),
    stock_opname_items: z.array(stockOpnameItemBackupSchema).optional().default([]),
    cash_drawer_movements: z.array(cashDrawerMovementBackupSchema).optional().default([]),
    transaction_payments: z.array(transactionPaymentBackupSchema).optional().default([]),
    daily_expenses: z.array(dailyExpenseBackupSchema).optional().default([]),
    journal_entries: z.array(journalEntryBackupSchema).optional().default([]),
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
    stock_opname_sessions?: StockOpnameSessionRecord[];
    stock_opname_items?: StockOpnameItemRecord[];
    cash_drawer_movements?: CashDrawerMovementRecord[];
    transaction_payments?: TransactionPaymentRecord[];
    daily_expenses?: DailyExpenseRecord[];
    journal_entries?: JournalEntryRecord[];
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
    [payload.data.members ?? [], 'member'],
    [payload.data.point_ledger ?? [], 'riwayat poin'],
    [payload.data.credit_customers ?? [], 'pelanggan utang'],
    [payload.data.customer_credits ?? [], 'utang pelanggan'],
    [payload.data.credit_payments ?? [], 'pembayaran utang'],
    [payload.data.suppliers ?? [], 'supplier'],
    [payload.data.supplier_purchases ?? [], 'pembelian supplier'],
    [payload.data.supplier_purchase_items ?? [], 'item pembelian supplier'],
    [payload.data.supplier_payments ?? [], 'pembayaran utang supplier'],
    [payload.data.supplier_returns ?? [], 'retur supplier'],
    [payload.data.supplier_return_items ?? [], 'item retur supplier'],
    [payload.data.cashier_shifts ?? [], 'shift kasir'],
    [payload.data.journal_entries ?? [], 'jurnal akuntansi'],
    [payload.data.outbox, 'antrean sinkronisasi'],
  ];

  for (const [rows, label] of dupChecks) {
    const dupErr = assertUniqueIds(rows, label);
    if (dupErr) {
      return { ok: false, message: dupErr };
    }
  }

  const purchaseIds = new Set((payload.data.supplier_purchases ?? []).map((row) => row.id));
  for (const item of payload.data.supplier_purchase_items ?? []) {
    if (!purchaseIds.has(item.purchase_id)) {
      return {
        ok: false,
        message:
          'Ada item pembelian supplier yang tidak memiliki pembelian induk di dalam file cadangan.',
      };
    }
  }

  const returnIds = new Set((payload.data.supplier_returns ?? []).map((row) => row.id));
  for (const item of payload.data.supplier_return_items ?? []) {
    if (!returnIds.has(item.return_id)) {
      return {
        ok: false,
        message:
          'Ada item retur supplier yang tidak memiliki nota retur induk di dalam file cadangan.',
      };
    }
  }

  const shiftIds = new Set((payload.data.cashier_shifts ?? []).map((row) => row.id));
  const openShiftCashiers = new Set<string>();
  for (const shift of payload.data.cashier_shifts ?? []) {
    if (shift.status !== 'open') continue;
    if (openShiftCashiers.has(shift.cashier_id)) {
      return {
        ok: false,
        message: 'Ada kasir dengan lebih dari satu shift terbuka di dalam file cadangan.',
      };
    }
    openShiftCashiers.add(shift.cashier_id);
  }
  for (const transaction of payload.data.transactions) {
    if (transaction.shift_id && !shiftIds.has(transaction.shift_id)) {
      return {
        ok: false,
        message: 'Ada transaksi yang merujuk shift kasir yang tidak ada di dalam file cadangan.',
      };
    }
  }

  const journalIds = new Set((payload.data.journal_entries ?? []).map((row) => row.id));
  const reversedJournalIds = new Set<string>();
  for (const entry of payload.data.journal_entries ?? []) {
    if (!entry.reversal_of_id) continue;
    if (!journalIds.has(entry.reversal_of_id) || reversedJournalIds.has(entry.reversal_of_id)) {
      return {
        ok: false,
        message:
          'Ada entri pembalik jurnal yang jurnal asalnya tidak ada atau sudah dibatalkan di dalam file cadangan.',
      };
    }
    reversedJournalIds.add(entry.reversal_of_id);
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
