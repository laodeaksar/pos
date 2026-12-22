import type { DiscountType } from '@/lib/money';

export type SyncStatus = 'pending' | 'synced' | 'failed';
export type OutboxStatus = 'pending' | 'sending' | 'failed' | 'done';
export type PaymentMethod = 'cash' | 'bank_transfer_manual' | 'qris_manual';
export type TransactionStatus = 'completed' | 'refunded' | 'partially_refunded';
export type StockMovementReason = 'initial' | 'sale' | 'refund' | 'adjustment' | 'override_sale';
export type UserRole = 'admin' | 'cashier';

export interface CategoryRecord {
  id: string;
  name: string;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProductRecord {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category_id: string | null;
  price: number;
  stock_on_hand: number;
  low_stock_threshold: number;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface StockMovementRecord {
  id: string;
  product_id: string;
  delta: number;
  balance_after: number;
  reason: StockMovementReason;
  transaction_id: string | null;
  actor_id: string;
  note: string | null;
  created_at: string;
  sync_status: SyncStatus;
}

export interface TransactionRecord {
  id: string;
  receipt_number: string;
  cashier_id: string;
  device_id: string;
  status: TransactionStatus;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  grand_total: number;
  payment_method: PaymentMethod;
  amount_received: number;
  change_amount: number;
  payment_reference: string | null;
  sync_status: SyncStatus;
  created_at: string;
  synced_at: string | null;
}

export interface TransactionItemRecord {
  id: string;
  transaction_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  unit_price_snapshot: number;
  quantity: number;
  discount_amount: number;
  line_total: number;
}

export interface RefundItemRecord {
  transaction_item_id: string;
  product_id: string;
  product_name_snapshot: string;
  sku_snapshot: string;
  quantity: number;
  refund_amount: number;
}

export interface RefundRecord {
  id: string;
  transaction_id: string;
  admin_id: string;
  reason: string;
  refund_total: number;
  items?: RefundItemRecord[];
  created_at: string;
  sync_status: SyncStatus;
}

export interface OutboxRecord {
  id: string;
  entity_type: 'category' | 'product' | 'stock_movement' | 'transaction' | 'refund' | 'settings';
  entity_id: string;
  operation: 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  idempotency_key: string;
  attempt_count: number;
  last_error: string | null;
  next_retry_at: string | null;
  created_at: string;
  status: OutboxStatus;
}

import type { FeatureFlags } from '@/lib/feature-flags';

export interface StoreSettingsRecord {
  id: 'default';
  store_name: string;
  store_address: string;
  store_phone: string;
  receipt_footer: string;
  tax_enabled: boolean;
  tax_rate_percent: number;
  receipt_width_mm: 58;
  default_low_stock_threshold: number;
  /** Saklar fitur masa depan; kosong/tiada berarti semua mati. */
  feature_flags?: FeatureFlags;
  version: number;
  updated_at: string;
}

export type AuthMode = 'supabase' | 'local_offline';

export interface UserCacheRecord {
  id: string;
  name: string;
  email?: string | null;
  role: UserRole;
  is_active: boolean;
  pin_hash?: string | null;
  pin_salt?: string | null;
  pin_failed_attempts?: number;
  pin_locked_until?: string | null;
  pin_must_change?: boolean;
  updated_at: string;
}

export interface SessionMetaRecord {
  id: 'current';
  last_user_id: string;
  last_user_name: string;
  last_user_role: UserRole;
  last_online_login_at: string | null;
  offline_session_max_days: number;
  admin_pin_hash: string;
  admin_pin_salt: string;
  pin_failed_attempts: number;
  pin_locked_until: string | null;
  pin_must_change?: boolean;
  is_authenticated?: boolean;
  auth_mode?: AuthMode;
  last_unlocked_at?: string | null;
}

export interface SyncStateRecord {
  id: 'current';
  last_synced_at: string | null;
  server_cursor: string | null;
  pending_count: number;
  last_error: string | null;
  /** Perbaikan antrean data awal database lama sudah dijalankan (Fase 3). */
  bootstrap_repair_done?: boolean;
}

export type SyncConflictEntityType = 'product' | 'category' | 'settings';
export type SyncConflictResolution = 'keep_local' | 'use_server';

export interface SyncConflictRecord {
  id: string;
  entity_type: SyncConflictEntityType;
  entity_id: string;
  entity_label: string;
  local_version: number;
  server_version: number;
  local_data: Record<string, unknown>;
  server_data: Record<string, unknown>;
  detected_at: string;
  status: 'open' | 'resolved';
  resolution: SyncConflictResolution | null;
  resolved_at: string | null;
  resolved_by: string | null;
}

export interface AuditLogRecord {
  id: string;
  action:
    | 'discount_applied'
    | 'stock_override'
    | 'manual_stock_adjustment'
    | 'price_changed'
    | 'refund'
    | 'backup_restored'
    | 'conflict_resolved'
    | 'settings_updated'
    | 'user_updated'
    | 'pin_changed'
    | 'login_success'
    | 'logout';
  actor_id: string;
  entity_type: string;
  entity_id: string;
  reason: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CartDraftItem {
  product_id: string;
  quantity: number;
  discount_type: DiscountType;
  discount_value: number;
  discount_reason?: string;
}

export interface CartDraftRecord {
  id: 'active';
  items: CartDraftItem[];
  transaction_discount_type: DiscountType;
  transaction_discount_value: number;
  discount_reason: string;
  updated_at: string;
}
