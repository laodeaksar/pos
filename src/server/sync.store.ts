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
import type { SyncPullChanges } from '@/features/sync/sync.types';
import { getSupabaseServerConfig, type SupabaseServerConfig } from './supabase.server';
import { normalizeProductSaleMode } from '@/lib/pack';
import { normalizeBaseUnit } from '@/lib/unit';

export const PULL_HISTORY_PAGE_SIZE = 500;

/** Kursor halaman berikutnya bila transaksi/refund melebihi satu halaman. */
export function pullHistoryPage<T extends { pull_at: string }>(
  rows: T[],
): { page: T[]; hasMore: boolean; lastAt: string | null } {
  const hasMore = rows.length > PULL_HISTORY_PAGE_SIZE;
  const page = hasMore ? rows.slice(0, PULL_HISTORY_PAGE_SIZE) : rows;
  return { page, hasMore, lastAt: page.at(-1)?.pull_at ?? null };
}

function chunkIds(values: string[], size = 100): string[][] {
  const unique = Array.from(new Set(values));
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += size) {
    chunks.push(unique.slice(i, i + size));
  }
  return chunks;
}

/**
 * Membangun filter PostgREST `in.(...)` secara aman dengan mengutip dan
 * meng-escape setiap nilai (termasuk karakter koma, tanda kurung, titik dua,
 * backslash, dan kutip) sebelum URL-encoding.
 */
function toPostgrestInFilter(values: string[]): string {
  const encoded = values.map((value) => {
    const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return encodeURIComponent(`"${escaped}"`);
  });
  return `in.(${encoded.join(',')})`;
}

export interface SyncPersistenceStore {
  hasReceipt(storeId: string, idempotencyKey: string): Promise<boolean>;
  getExistingReceipts?(storeId: string, idempotencyKeys: string[]): Promise<Set<string>>;
  recordReceipt(input: {
    storeId: string;
    idempotencyKey: string;
    entityType: string;
    entityId: string;
    actorId: string;
  }): Promise<void>;

  getCategory(storeId: string, id: string): Promise<CategoryRecord | null>;
  upsertCategory(storeId: string, category: CategoryRecord): Promise<void>;

  getProduct(storeId: string, id: string): Promise<ProductRecord | null>;
  getProductsByIds?(storeId: string, ids: string[]): Promise<Map<string, ProductRecord>>;
  upsertProduct(storeId: string, product: ProductRecord): Promise<void>;

  getBundle(storeId: string, id: string): Promise<BundleRecord | null>;
  getBundlesByIds?(storeId: string, ids: string[]): Promise<Map<string, BundleRecord>>;
  upsertBundle(storeId: string, bundle: BundleRecord): Promise<void>;

  getMember(storeId: string, id: string): Promise<MemberRecord | null>;
  upsertMember(storeId: string, member: MemberRecord): Promise<void>;
  /** Catat riwayat poin penyesuaian manual Admin dan terapkan deltanya ke saldo. */
  appendPointLedger(storeId: string, entry: PointLedgerRecord): Promise<void>;

  getCreditCustomer(storeId: string, id: string): Promise<CreditCustomerRecord | null>;
  upsertCreditCustomer(storeId: string, customer: CreditCustomerRecord): Promise<void>;
  getCustomerCredit(storeId: string, id: string): Promise<CustomerCreditRecord | null>;
  getCreditByTransaction(
    storeId: string,
    transactionId: string,
  ): Promise<CustomerCreditRecord | null>;
  /** Simpan definisi utang manual/koreksi/hapus (sisa sudah diverifikasi service). */
  upsertCustomerCredit(storeId: string, credit: CustomerCreditRecord): Promise<void>;
  listCreditPayments(storeId: string, creditId: string): Promise<CreditPaymentRecord[]>;
  /** Catat cicilan dan kurangi sisa atomik; melebihi sisa menggagalkan. */
  appendCreditPayment(storeId: string, payment: CreditPaymentRecord): Promise<void>;

  getSupplier(storeId: string, id: string): Promise<SupplierRecord | null>;
  upsertSupplier(storeId: string, supplier: SupplierRecord): Promise<void>;
  getSupplierPurchase(
    storeId: string,
    id: string,
  ): Promise<SupplierPurchaseRecord | null>;
  listSupplierPayments(
    storeId: string,
    purchaseId: string,
  ): Promise<SupplierPaymentRecord[]>;
  /**
   * Simpan pembelian+item+movement stok+pembayaran awal+receipt dalam
   * satu transaksi database; stok produk dan harga beli terakhir
   * diperbarui atomik bersama movement pembelian.
   */
  saveSupplierPurchaseAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    purchase: SupplierPurchaseRecord;
    items: SupplierPurchaseItemRecord[];
    movements: StockMovementRecord[];
    initialPayment?: SupplierPaymentRecord | null;
  }): Promise<'accepted' | 'duplicate' | 'conflict'>;
  /** Catat cicilan utang supplier dan kurangi sisa atomik; overpay menggagalkan. */
  appendSupplierPayment(storeId: string, payment: SupplierPaymentRecord): Promise<void>;
  /** Catat retur barang ke supplier secara idempoten (item, movement, potong utang). */
  appendSupplierReturn(input: {
    storeId: string;
    record: SupplierReturnRecord;
    items: SupplierReturnItemRecord[];
    movements: StockMovementRecord[];
  }): Promise<'accepted' | 'duplicate'>;

  getCashierShift(storeId: string, id: string): Promise<CashierShiftRecord | null>;
  /** Shift terbuka lain milik kasir ini (selain excludeId), bila ada. */
  getOpenCashierShift(
    storeId: string,
    cashierId: string,
    excludeId?: string,
  ): Promise<CashierShiftRecord | null>;
  /**
   * Simpan shift; satu shift terbuka per kasir ditegakkan juga di sini
   * (indeks unik parsial di Postgres, pemeriksaan di in-memory).
   */
  upsertCashierShift(storeId: string, shift: CashierShiftRecord): Promise<void>;

  appendCashDrawerMovement(storeId: string, movement: CashDrawerMovementRecord): Promise<void>;
  upsertStockOpnameSession(
    storeId: string,
    session: StockOpnameSessionRecord,
    items: StockOpnameItemRecord[],
  ): Promise<void>;
  getDailyExpense(storeId: string, id: string): Promise<DailyExpenseRecord | null>;
  upsertDailyExpense(storeId: string, expense: DailyExpenseRecord): Promise<void>;

  getJournalEntry(storeId: string, id: string): Promise<JournalEntryRecord | null>;
  /** Entri pembalik yang sudah tercatat untuk jurnal asal ini, bila ada. */
  getJournalReversal(storeId: string, originalId: string): Promise<JournalEntryRecord | null>;
  /** Catat jurnal manual append-only; ID yang sama tidak digandakan. */
  appendJournalEntry(storeId: string, entry: JournalEntryRecord): Promise<void>;
  /** Catat audit log perangkat append-only; ID yang sama tidak digandakan. */
  appendAuditLogRecord(storeId: string, entry: AuditLogRecord): Promise<void>;

  getSettings(storeId: string): Promise<StoreSettingsRecord | null>;
  upsertSettings(storeId: string, settings: StoreSettingsRecord): Promise<void>;

  hasStockMovement(storeId: string, id: string): Promise<boolean>;
  appendStockMovement(storeId: string, movement: StockMovementRecord): Promise<void>;

  hasTransaction(storeId: string, id: string): Promise<boolean>;
  /** Simpan transaksi+item+movement+receipt dalam satu transaksi database (Fase 4). */
  saveTransactionAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    transaction: TransactionRecord;
    items: TransactionItemRecord[];
    payments?: TransactionPaymentRecord[];
    movements: StockMovementRecord[];
    pointEntries?: PointLedgerRecord[];
    credit?: CustomerCreditRecord | null;
  }): Promise<'accepted' | 'duplicate' | 'conflict'>;

  getTransaction(storeId: string, id: string): Promise<TransactionRecord | null>;
  listRefundsForTransaction(storeId: string, transactionId: string): Promise<RefundRecord[]>;
  hasRefund(storeId: string, id: string): Promise<boolean>;
  /** Simpan refund+status transaksi+movement+receipt dalam satu transaksi database (Fase 4). */
  saveRefundAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    refund: RefundRecord;
    transactionId: string;
    transactionStatus: TransactionRecord['status'];
    movements: StockMovementRecord[];
    pointEntries?: PointLedgerRecord[];
    creditAdjustments?: CreditPaymentRecord[];
  }): Promise<'accepted' | 'duplicate' | 'conflict'>;

  pullChangesSince(
    storeId: string,
    cursor: string | null,
    options?: { historyOnly?: boolean },
  ): Promise<SyncPullChanges>;

  recordAuditLog(input: {
    storeId: string;
    action: string;
    actorId: string;
    entityType: string;
    entityId: string;
    reason: string;
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

/**
 * Adapter sinkronisasi ke Supabase Postgres melalui PostgREST khusus sisi server.
 * Menggunakan kunci server (`SUPABASE_SERVICE_ROLE_KEY` atau access token pengguna),
 * semua parameter query di-encode dengan `encodeURIComponent` dan dibatasi ke `store_id`.
 */
export class SupabaseSyncStore implements SyncPersistenceStore {
  private readonly config: SupabaseServerConfig;
  private readonly bearerToken: string;

  constructor(config: SupabaseServerConfig, userAccessToken?: string) {
    this.config = config;
    this.bearerToken = config.serviceRoleKey ?? userAccessToken ?? config.anonKey;
  }

  private headers(prefer?: string): Record<string, string> {
    const apiKey = this.config.serviceRoleKey ?? this.config.anonKey;
    return {
      apikey: apiKey,
      Authorization: `Bearer ${this.bearerToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    };
  }

  private async getJson<T>(pathAndQuery: string): Promise<T> {
    const resp = await fetch(`${this.config.url}/rest/v1/${pathAndQuery}`, {
      method: 'GET',
      headers: this.headers(),
    });
    if (!resp.ok) {
      throw new Error(`Gagal membaca data server (${resp.status}).`);
    }
    return (await resp.json()) as T;
  }

  private async postJson(
    table: string,
    body: unknown,
    prefer = 'return=minimal',
  ): Promise<void> {
    const resp = await fetch(`${this.config.url}/rest/v1/${table}`, {
      method: 'POST',
      headers: this.headers(prefer),
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`Gagal menulis data ke server (${resp.status}).`);
    }
  }

  private async patchJson(pathAndQuery: string, body: unknown): Promise<void> {
    const resp = await fetch(`${this.config.url}/rest/v1/${pathAndQuery}`, {
      method: 'PATCH',
      headers: this.headers('return=minimal'),
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`Gagal memperbarui data server (${resp.status}).`);
    }
  }

  async hasReceipt(storeId: string, idempotencyKey: string): Promise<boolean> {
    const rows = await this.getJson<Array<{ id: string }>>(
      `sync_receipts?store_id=eq.${encodeURIComponent(storeId)}&idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=id&limit=1`,
    );
    return rows.length > 0;
  }

  async getExistingReceipts(storeId: string, idempotencyKeys: string[]): Promise<Set<string>> {
    const chunks = chunkIds(idempotencyKeys, 100);
    if (chunks.length === 0) return new Set();
    const storeFilter = `store_id=eq.${encodeURIComponent(storeId)}`;
    const results = await Promise.all(
      chunks.map((keys) =>
        this.getJson<Array<{ idempotency_key: string }>>(
          `sync_receipts?${storeFilter}&idempotency_key=${toPostgrestInFilter(keys)}&select=idempotency_key`,
        ),
      ),
    );
    const found = new Set<string>();
    for (const rows of results) {
      for (const row of rows) found.add(row.idempotency_key);
    }
    return found;
  }

  async recordReceipt(input: {
    storeId: string;
    idempotencyKey: string;
    entityType: string;
    entityId: string;
    actorId: string;
  }): Promise<void> {
    await this.postJson(
      'sync_receipts',
      {
        store_id: input.storeId,
        idempotency_key: input.idempotencyKey,
        entity_type: input.entityType,
        entity_id: input.entityId,
        actor_id: input.actorId,
      },
      'resolution=ignore-duplicates,return=minimal',
    );
  }

  async getCategory(storeId: string, id: string): Promise<CategoryRecord | null> {
    const rows = await this.getJson<CategoryRecord[]>(
      `categories?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,name,is_active,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ?? null;
  }

  async upsertCategory(storeId: string, category: CategoryRecord): Promise<void> {
    await this.postJson(
      'categories',
      { ...category, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  private readonly productSelect =
    'id,sku,barcode,name,category_id,price,wholesale_price,wholesale_min_qty,base_unit,pack_size,pack_price,sale_mode,discount_percent,last_purchase_cost,stock_on_hand,low_stock_threshold,expiry_date,is_active,version,created_at,updated_at,deleted_at';

  private mapProductRow(row: ProductRecord): ProductRecord {
    return {
      ...row,
      price: Number(row.price),
      wholesale_price: row.wholesale_price == null ? null : Number(row.wholesale_price),
      wholesale_min_qty: row.wholesale_min_qty == null ? null : Number(row.wholesale_min_qty),
      base_unit: normalizeBaseUnit(row.base_unit),
      pack_size: row.pack_size == null ? null : Number(row.pack_size),
      pack_price: row.pack_price == null ? null : Number(row.pack_price),
      sale_mode: normalizeProductSaleMode(row.sale_mode),
      discount_percent: row.discount_percent == null ? null : Number(row.discount_percent),
      last_purchase_cost: row.last_purchase_cost == null ? null : Number(row.last_purchase_cost),
    };
  }

  async getProduct(storeId: string, id: string): Promise<ProductRecord | null> {
    const rows = await this.getJson<ProductRecord[]>(
      `products?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=${this.productSelect}&limit=1`,
    );
    const row = rows[0];
    return row ? this.mapProductRow(row) : null;
  }

  async getProductsByIds(storeId: string, ids: string[]): Promise<Map<string, ProductRecord>> {
    const chunks = chunkIds(ids, 100);
    if (chunks.length === 0) return new Map();
    const storeFilter = `store_id=eq.${encodeURIComponent(storeId)}`;
    const results = await Promise.all(
      chunks.map((chunk) =>
        this.getJson<ProductRecord[]>(
          `products?${storeFilter}&id=${toPostgrestInFilter(chunk)}&select=${this.productSelect}`,
        ),
      ),
    );
    const map = new Map<string, ProductRecord>();
    for (const rows of results) {
      for (const row of rows) map.set(row.id, this.mapProductRow(row));
    }
    return map;
  }

  async upsertProduct(storeId: string, product: ProductRecord): Promise<void> {
    await this.postJson(
      'products',
      { ...product, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  async getBundle(storeId: string, id: string): Promise<BundleRecord | null> {
    const rows = await this.getJson<BundleRecord[]>(
      `bundles?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,name,items,package_price,is_active,version,created_at,updated_at,deleted_at&limit=1`,
    );
    const row = rows[0];
    return row ? { ...row, package_price: Number(row.package_price) } : null;
  }

  async getBundlesByIds(storeId: string, ids: string[]): Promise<Map<string, BundleRecord>> {
    const chunks = chunkIds(ids, 100);
    if (chunks.length === 0) return new Map();
    const storeFilter = `store_id=eq.${encodeURIComponent(storeId)}`;
    const results = await Promise.all(
      chunks.map((chunk) =>
        this.getJson<BundleRecord[]>(
          `bundles?${storeFilter}&id=${toPostgrestInFilter(chunk)}&select=id,name,items,package_price,is_active,version,created_at,updated_at,deleted_at`,
        ),
      ),
    );
    const map = new Map<string, BundleRecord>();
    for (const rows of results) {
      for (const row of rows) {
        map.set(row.id, { ...row, package_price: Number(row.package_price) });
      }
    }
    return map;
  }

  async upsertBundle(storeId: string, bundle: BundleRecord): Promise<void> {
    await this.postJson(
      'bundles',
      { ...bundle, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  async getMember(storeId: string, id: string): Promise<MemberRecord | null> {
    const rows = await this.getJson<MemberRecord[]>(
      `members?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,name,phone,points,is_active,version,created_at,updated_at,deleted_at&limit=1`,
    );
    const row = rows[0];
    return row ? { ...row, points: Number(row.points) } : null;
  }

  async upsertMember(storeId: string, member: MemberRecord): Promise<void> {
    // Saldo poin server hanya berubah lewat point_ledger; pembaruan
    // record member (nama/telepon/status) tidak menimpa saldo.
    const existing = await this.getMember(storeId, member.id);
    if (!existing) {
      await this.postJson('members', { ...member, store_id: storeId });
      return;
    }
    await this.patchJson(
      `members?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(member.id)}`,
      {
        name: member.name,
        phone: member.phone,
        is_active: member.is_active,
        version: member.version,
        updated_at: member.updated_at,
        deleted_at: member.deleted_at,
      },
    );
  }

  async appendPointLedger(storeId: string, entry: PointLedgerRecord): Promise<void> {
    const resp = await fetch(`${this.config.url}/rest/v1/rpc/apply_manual_point_adjustment`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        p_store_id: storeId,
        p_entry: {
          id: entry.id,
          member_id: entry.member_id,
          delta: entry.delta,
          balance_after: entry.balance_after,
          reason: entry.reason,
          transaction_id: entry.transaction_id,
          refund_id: entry.refund_id,
          actor_id: entry.actor_id,
          note: entry.note,
          created_at: entry.created_at,
        },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Gagal mencatat riwayat poin ke server (${resp.status}).`);
    }
  }

  async getCreditCustomer(
    storeId: string,
    id: string,
  ): Promise<CreditCustomerRecord | null> {
    const rows = await this.getJson<CreditCustomerRecord[]>(
      `credit_customers?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,name,phone,is_active,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ?? null;
  }

  async upsertCreditCustomer(storeId: string, customer: CreditCustomerRecord): Promise<void> {
    await this.postJson(
      'credit_customers',
      { ...customer, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  private mapCreditRow(
    row: Omit<CustomerCreditRecord, never>,
  ): CustomerCreditRecord {
    return {
      ...row,
      principal_amount: Number(row.principal_amount),
      outstanding_amount: Number(row.outstanding_amount),
    };
  }

  async getCustomerCredit(
    storeId: string,
    id: string,
  ): Promise<CustomerCreditRecord | null> {
    const rows = await this.getJson<CustomerCreditRecord[]>(
      `customer_credits?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,customer_id,customer_name_snapshot,transaction_id,source,principal_amount,outstanding_amount,status,due_date,note,created_by,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ? this.mapCreditRow(rows[0]) : null;
  }

  async getCreditByTransaction(
    storeId: string,
    transactionId: string,
  ): Promise<CustomerCreditRecord | null> {
    const rows = await this.getJson<CustomerCreditRecord[]>(
      `customer_credits?store_id=eq.${encodeURIComponent(storeId)}&transaction_id=eq.${encodeURIComponent(transactionId)}&deleted_at=is.null&select=id,customer_id,customer_name_snapshot,transaction_id,source,principal_amount,outstanding_amount,status,due_date,note,created_by,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ? this.mapCreditRow(rows[0]) : null;
  }

  async upsertCustomerCredit(storeId: string, credit: CustomerCreditRecord): Promise<void> {
    await this.postJson(
      'customer_credits',
      { ...credit, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  async listCreditPayments(
    storeId: string,
    creditId: string,
  ): Promise<CreditPaymentRecord[]> {
    const rows = await this.getJson<Array<Omit<CreditPaymentRecord, 'sync_status'>>>(
      `credit_payments?store_id=eq.${encodeURIComponent(storeId)}&credit_id=eq.${encodeURIComponent(creditId)}&select=id,credit_id,customer_id,kind,amount,excess_amount,outstanding_after,payment_method,refund_id,actor_id,note,created_at&order=created_at.asc`,
    );
    return rows.map((row) => ({
      ...row,
      amount: Number(row.amount),
      excess_amount: Number(row.excess_amount ?? 0),
      outstanding_after: Number(row.outstanding_after),
      sync_status: 'synced' as const,
    }));
  }

  async appendCreditPayment(storeId: string, payment: CreditPaymentRecord): Promise<void> {
    const resp = await fetch(`${this.config.url}/rest/v1/rpc/apply_credit_payment`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        p_store_id: storeId,
        p_payment: {
          id: payment.id,
          credit_id: payment.credit_id,
          customer_id: payment.customer_id,
          kind: payment.kind,
          amount: payment.amount,
          excess_amount: payment.excess_amount,
          outstanding_after: payment.outstanding_after,
          payment_method: payment.payment_method,
          refund_id: payment.refund_id,
          actor_id: payment.actor_id,
          note: payment.note,
          created_at: payment.created_at,
        },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Gagal mencatat pembayaran utang ke server (${resp.status}).`);
    }
  }

  async getSupplier(storeId: string, id: string): Promise<SupplierRecord | null> {
    const rows = await this.getJson<SupplierRecord[]>(
      `suppliers?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,name,phone,address,is_active,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ?? null;
  }

  async upsertSupplier(storeId: string, supplier: SupplierRecord): Promise<void> {
    await this.postJson(
      'suppliers',
      { ...supplier, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  private mapSupplierPurchaseRow(row: SupplierPurchaseRecord): SupplierPurchaseRecord {
    return {
      ...row,
      total_amount: Number(row.total_amount),
      paid_amount: Number(row.paid_amount),
      outstanding_amount: Number(row.outstanding_amount),
      sync_status: 'synced' as const,
    };
  }

  async getSupplierPurchase(
    storeId: string,
    id: string,
  ): Promise<SupplierPurchaseRecord | null> {
    const rows = await this.getJson<SupplierPurchaseRecord[]>(
      `supplier_purchases?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,supplier_id,supplier_name_snapshot,purchase_date,total_amount,paid_amount,outstanding_amount,status,due_date,note,created_by,version,created_at,updated_at&limit=1`,
    );
    return rows[0] ? this.mapSupplierPurchaseRow(rows[0]) : null;
  }

  async listSupplierPayments(
    storeId: string,
    purchaseId: string,
  ): Promise<SupplierPaymentRecord[]> {
    const rows = await this.getJson<Array<Omit<SupplierPaymentRecord, 'sync_status'>>>(
      `supplier_payments?store_id=eq.${encodeURIComponent(storeId)}&purchase_id=eq.${encodeURIComponent(purchaseId)}&select=id,purchase_id,supplier_id,kind,amount,outstanding_after,payment_method,actor_id,note,created_at&order=created_at.asc`,
    );
    return rows.map((row) => ({
      ...row,
      amount: Number(row.amount),
      outstanding_after: Number(row.outstanding_after),
      sync_status: 'synced' as const,
    }));
  }

  async saveSupplierPurchaseAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    purchase: SupplierPurchaseRecord;
    items: SupplierPurchaseItemRecord[];
    movements: StockMovementRecord[];
    initialPayment?: SupplierPaymentRecord | null;
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const { purchase, items, movements, initialPayment } = input;
    return (await this.callRpc('save_supplier_purchase_atomic', {
      p_store_id: input.storeId,
      p_actor_id: input.actorId,
      p_idempotency_key: input.idempotencyKey,
      p_payload_hash: input.payloadHash,
      p_purchase: {
        id: purchase.id,
        supplier_id: purchase.supplier_id,
        supplier_name_snapshot: purchase.supplier_name_snapshot,
        purchase_date: purchase.purchase_date,
        total_amount: purchase.total_amount,
        paid_amount: purchase.paid_amount,
        outstanding_amount: purchase.outstanding_amount,
        status: purchase.status,
        due_date: purchase.due_date ?? null,
        note: purchase.note,
        created_by: purchase.created_by,
        version: purchase.version,
        created_at: purchase.created_at,
        updated_at: purchase.updated_at,
      },
      p_items: items.map((item) => ({
        id: item.id,
        purchase_id: item.purchase_id,
        product_id: item.product_id,
        product_name_snapshot: item.product_name_snapshot,
        sku_snapshot: item.sku_snapshot,
        quantity: item.quantity,
        unit_cost: item.unit_cost,
        line_total: item.line_total,
      })),
      p_movements: movements.map((m) => ({
        id: m.id,
        product_id: m.product_id,
        delta: m.delta,
        balance_after: m.balance_after,
        reason: m.reason,
        transaction_id: m.transaction_id,
        purchase_id: m.purchase_id ?? null,
        actor_id: m.actor_id,
        note: m.note,
        created_at: m.created_at,
      })),
      p_initial_payment: initialPayment
        ? {
            id: initialPayment.id,
            purchase_id: initialPayment.purchase_id,
            supplier_id: initialPayment.supplier_id,
            kind: initialPayment.kind,
            amount: initialPayment.amount,
            outstanding_after: initialPayment.outstanding_after,
            payment_method: initialPayment.payment_method,
            actor_id: initialPayment.actor_id,
            note: initialPayment.note,
            created_at: initialPayment.created_at,
          }
        : null,
    })) as 'accepted' | 'duplicate' | 'conflict';
  }

  async appendSupplierPayment(
    storeId: string,
    payment: SupplierPaymentRecord,
  ): Promise<void> {
    const resp = await fetch(`${this.config.url}/rest/v1/rpc/apply_supplier_payment`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        p_store_id: storeId,
        p_payment: {
          id: payment.id,
          purchase_id: payment.purchase_id,
          supplier_id: payment.supplier_id,
          kind: payment.kind,
          amount: payment.amount,
          outstanding_after: payment.outstanding_after,
          payment_method: payment.payment_method,
          actor_id: payment.actor_id,
          note: payment.note,
          created_at: payment.created_at,
        },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Gagal mencatat pembayaran utang supplier ke server (${resp.status}).`);
    }
  }

  async appendSupplierReturn(input: {
    storeId: string;
    record: SupplierReturnRecord;
    items: SupplierReturnItemRecord[];
    movements: StockMovementRecord[];
  }): Promise<'accepted' | 'duplicate'> {
    const existing = await this.getJson<Array<{ id: string }>>(
      `supplier_returns?store_id=eq.${encodeURIComponent(input.storeId)}&id=eq.${encodeURIComponent(input.record.id)}&select=id&limit=1`,
    );
    if (existing.length > 0) return 'duplicate';
    const { sync_status: _syncStatus, ...row } = input.record;
    await this.postJson(
      'supplier_returns',
      { ...row, store_id: input.storeId, synced_at: new Date().toISOString() },
      'resolution=ignore-duplicates,return=minimal',
    );
    if (input.items.length > 0) {
      await this.postJson(
        'supplier_return_items',
        input.items.map((item) => ({ ...item, store_id: input.storeId })),
        'resolution=ignore-duplicates,return=minimal',
      );
    }
    for (const movement of input.movements) {
      await this.appendStockMovement(input.storeId, movement);
    }
    if (input.record.debt_reduction_amount > 0) {
      const purchase = await this.getSupplierPurchase(input.storeId, input.record.purchase_id);
      if (purchase) {
        const nextOutstanding = Math.max(
          0,
          purchase.outstanding_amount - input.record.debt_reduction_amount,
        );
        const nextStatus =
          nextOutstanding <= 0
            ? 'settled'
            : purchase.paid_amount > 0
              ? 'partially_paid'
              : 'unpaid';
        const patchResp = await fetch(
          `${this.config.url}/rest/v1/supplier_purchases?store_id=eq.${encodeURIComponent(input.storeId)}&id=eq.${encodeURIComponent(purchase.id)}`,
          {
            method: 'PATCH',
            headers: { ...this.headers(), Prefer: 'return=minimal' },
            body: JSON.stringify({
              outstanding_amount: nextOutstanding,
              status: nextStatus,
              version: purchase.version + 1,
              updated_at: new Date().toISOString(),
            }),
          },
        );
        if (!patchResp.ok) {
          throw new Error(`Gagal memperbarui utang supplier pasca retur (${patchResp.status}).`);
        }
      }
    }
    return 'accepted';
  }


  private mapCashierShiftRow(row: CashierShiftRecord): CashierShiftRecord {
    return {
      ...row,
      opening_cash: Number(row.opening_cash),
      counted_cash: row.counted_cash == null ? null : Number(row.counted_cash),
      expected_cash: row.expected_cash == null ? null : Number(row.expected_cash),
      difference_amount:
        row.difference_amount == null ? null : Number(row.difference_amount),
      cash_sales_total: Number(row.cash_sales_total),
      cash_received_total: Number(row.cash_received_total),
      non_cash_sales_total: Number(row.non_cash_sales_total),
      transaction_count: Number(row.transaction_count),
      refund_total: Number(row.refund_total),
      cash_refund_total: Number(row.cash_refund_total),
      cash_in_total: Number(row.cash_in_total ?? 0),
      cash_out_total: Number(row.cash_out_total ?? 0),
      sync_status: 'synced' as const,
    };
  }

  private cashierShiftSelect =
    'id,cashier_id,cashier_name_snapshot,status,opening_cash,opened_at,opened_by_id,closed_at,closed_by_id,counted_cash,expected_cash,difference_amount,cash_sales_total,cash_received_total,non_cash_sales_total,transaction_count,refund_total,cash_refund_total,cash_in_total,cash_out_total,note,version,created_at,updated_at';

  async getCashierShift(storeId: string, id: string): Promise<CashierShiftRecord | null> {
    const rows = await this.getJson<CashierShiftRecord[]>(
      `cashier_shifts?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=${this.cashierShiftSelect}&limit=1`,
    );
    return rows[0] ? this.mapCashierShiftRow(rows[0]) : null;
  }

  async getOpenCashierShift(
    storeId: string,
    cashierId: string,
    excludeId?: string,
  ): Promise<CashierShiftRecord | null> {
    const rows = await this.getJson<CashierShiftRecord[]>(
      `cashier_shifts?store_id=eq.${encodeURIComponent(storeId)}&cashier_id=eq.${encodeURIComponent(cashierId)}&status=eq.open&select=${this.cashierShiftSelect}&order=opened_at.asc`,
    );
    const found = rows.find((row) => row.id !== excludeId);
    return found ? this.mapCashierShiftRow(found) : null;
  }

  async upsertCashierShift(storeId: string, shift: CashierShiftRecord): Promise<void> {
    const { sync_status: _syncStatus, ...row } = shift;
    await this.postJson(
      'cashier_shifts',
      // updated_at waktu server agar penutupan selalu terunduh pull
      // berikutnya walau jam perangkat kasir bergeser.
      {
        ...row,
        cash_in_total: row.cash_in_total ?? 0,
        cash_out_total: row.cash_out_total ?? 0,
        store_id: storeId,
        updated_at: new Date().toISOString(),
      },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  async appendCashDrawerMovement(
    storeId: string,
    movement: CashDrawerMovementRecord,
  ): Promise<void> {
    const { sync_status: _syncStatus, ...row } = movement;
    await this.postJson(
      'cash_drawer_movements',
      { ...row, store_id: storeId },
      'resolution=ignore-duplicates,return=minimal',
    );
  }

  async upsertStockOpnameSession(
    storeId: string,
    session: StockOpnameSessionRecord,
    items: StockOpnameItemRecord[],
  ): Promise<void> {
    const { sync_status: _syncStatus, ...row } = session;
    await this.postJson(
      'stock_opname_sessions',
      { ...row, store_id: storeId, updated_at: new Date().toISOString() },
      'resolution=merge-duplicates,return=minimal',
    );
    if (items.length > 0) {
      await this.postJson(
        'stock_opname_items',
        items.map((item) => ({ ...item, store_id: storeId })),
        'resolution=ignore-duplicates,return=minimal',
      );
    }
  }

  async getDailyExpense(storeId: string, id: string): Promise<DailyExpenseRecord | null> {
    const rows = await this.getJson<DailyExpenseRecord[]>(
      `daily_expenses?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,expense_date,category,amount,payment_method,note,drawer_movement_id,created_by,created_by_name_snapshot,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ? { ...rows[0], amount: Number(rows[0].amount), sync_status: 'synced' } : null;
  }

  async upsertDailyExpense(storeId: string, expense: DailyExpenseRecord): Promise<void> {
    const { sync_status: _syncStatus, ...row } = expense;
    await this.postJson(
      'daily_expenses',
      { ...row, store_id: storeId, updated_at: new Date().toISOString() },
      'resolution=merge-duplicates,return=minimal',
    );
  }

  private journalEntrySelect =
    'id,entry_date,debit_account,credit_account,amount,description,reversal_of_id,created_by,created_at';

  private mapJournalEntryRow(row: JournalEntryRecord): JournalEntryRecord {
    return { ...row, amount: Number(row.amount), sync_status: 'synced' as const };
  }

  async getJournalEntry(storeId: string, id: string): Promise<JournalEntryRecord | null> {
    const rows = await this.getJson<JournalEntryRecord[]>(
      `journal_entries?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=${this.journalEntrySelect}&limit=1`,
    );
    return rows[0] ? this.mapJournalEntryRow(rows[0]) : null;
  }

  async getJournalReversal(
    storeId: string,
    originalId: string,
  ): Promise<JournalEntryRecord | null> {
    const rows = await this.getJson<JournalEntryRecord[]>(
      `journal_entries?store_id=eq.${encodeURIComponent(storeId)}&reversal_of_id=eq.${encodeURIComponent(originalId)}&select=${this.journalEntrySelect}&limit=1`,
    );
    return rows[0] ? this.mapJournalEntryRow(rows[0]) : null;
  }

  async appendJournalEntry(storeId: string, entry: JournalEntryRecord): Promise<void> {
    const { sync_status: _syncStatus, ...row } = entry;
    await this.postJson(
      'journal_entries',
      { ...row, store_id: storeId },
      'resolution=ignore-duplicates,return=minimal',
    );
  }

  async appendAuditLogRecord(storeId: string, entry: AuditLogRecord): Promise<void> {
    const { sync_enqueued: _enqueued, sync_status: _syncStatus, ...row } = entry;
    await this.postJson(
      'audit_logs',
      { ...row, store_id: storeId },
      'resolution=ignore-duplicates,return=minimal',
    );
  }

  async getSettings(storeId: string): Promise<StoreSettingsRecord | null> {
    const rows = await this.getJson<
      Array<{
        name: string;
        address: string;
        phone: string;
        receipt_footer: string;
        tax_enabled: boolean;
        tax_rate_percent: number;
        receipt_width_mm: number;
        default_low_stock_threshold: number;
        feature_flags: Record<string, boolean> | null;
        accounting_locked_through: string | null;
        version: number;
        updated_at: string;
      }>
    >(
      `stores?id=eq.${encodeURIComponent(storeId)}&select=name,address,phone,receipt_footer,tax_enabled,tax_rate_percent,receipt_width_mm,default_low_stock_threshold,feature_flags,accounting_locked_through,version,updated_at&limit=1`,
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: 'default',
      store_name: row.name,
      store_address: row.address,
      store_phone: row.phone,
      receipt_footer: row.receipt_footer,
      tax_enabled: row.tax_enabled,
      tax_rate_percent: Number(row.tax_rate_percent),
      receipt_width_mm: 58,
      default_low_stock_threshold: row.default_low_stock_threshold,
      feature_flags: row.feature_flags ?? {},
      accounting_locked_through: row.accounting_locked_through ?? null,
      version: row.version,
      updated_at: row.updated_at,
    };
  }

  async upsertSettings(storeId: string, settings: StoreSettingsRecord): Promise<void> {
    await this.patchJson(`stores?id=eq.${encodeURIComponent(storeId)}`, {
      name: settings.store_name,
      address: settings.store_address,
      phone: settings.store_phone,
      receipt_footer: settings.receipt_footer,
      tax_enabled: settings.tax_enabled,
      tax_rate_percent: settings.tax_rate_percent,
      receipt_width_mm: 58,
      default_low_stock_threshold: settings.default_low_stock_threshold,
      feature_flags: settings.feature_flags ?? {},
      accounting_locked_through: settings.accounting_locked_through ?? null,
      version: settings.version,
      updated_at: settings.updated_at,
    });
  }

  async hasStockMovement(storeId: string, id: string): Promise<boolean> {
    const rows = await this.getJson<Array<{ id: string }>>(
      `stock_movements?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id&limit=1`,
    );
    return rows.length > 0;
  }

  async appendStockMovement(storeId: string, movement: StockMovementRecord): Promise<void> {
    await this.postJson(
      'stock_movements',
      {
        id: movement.id,
        store_id: storeId,
        product_id: movement.product_id,
        delta: movement.delta,
        balance_after: movement.balance_after,
        reason: movement.reason,
        transaction_id: movement.transaction_id,
        purchase_id: movement.purchase_id ?? null,
        return_id: movement.return_id ?? null,
        actor_id: movement.actor_id,
        note: movement.note,
        created_at: movement.created_at,
        synced_at: new Date().toISOString(),
      },
      'resolution=ignore-duplicates,return=minimal',
    );
  }

  async hasTransaction(storeId: string, id: string): Promise<boolean> {
    const rows = await this.getJson<Array<{ id: string }>>(
      `transactions?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id&limit=1`,
    );
    return rows.length > 0;
  }

  private async callRpc(functionName: string, body: unknown): Promise<string> {
    const resp = await fetch(`${this.config.url}/rest/v1/rpc/${functionName}`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`Gagal menyimpan data atomik ke server (${resp.status}).`);
    }
    const result = (await resp.json().catch(() => null)) as unknown;
    if (result !== 'accepted' && result !== 'duplicate' && result !== 'conflict') {
      throw new Error('Respons server sinkronisasi atomik tidak dikenal.');
    }
    return result;
  }

  async saveTransactionAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    transaction: TransactionRecord;
    items: TransactionItemRecord[];
    payments?: TransactionPaymentRecord[];
    movements: StockMovementRecord[];
    pointEntries?: PointLedgerRecord[];
    credit?: CustomerCreditRecord | null;
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const { storeId, transaction, items, movements } = input;
    const atomicResult = (await this.callRpc('save_transaction_atomic', {
      p_store_id: storeId,
      p_actor_id: input.actorId,
      p_idempotency_key: input.idempotencyKey,
      p_payload_hash: input.payloadHash,
      p_transaction: {
        id: transaction.id,
        receipt_number: transaction.receipt_number,
        cashier_id: transaction.cashier_id,
        device_id: transaction.device_id,
        status: transaction.status,
        subtotal: transaction.subtotal,
        discount_total: transaction.discount_total,
        tax_total: transaction.tax_total,
        grand_total: transaction.grand_total,
        payment_method: transaction.payment_method,
        amount_received: transaction.amount_received,
        change_amount: transaction.change_amount,
        payment_reference: transaction.payment_reference,
        member_id: transaction.member_id ?? null,
        member_name_snapshot: transaction.member_name_snapshot ?? null,
        points_redeemed: transaction.points_redeemed ?? 0,
        points_discount_amount: transaction.points_discount_amount ?? 0,
        points_earned: transaction.points_earned ?? 0,
        credit_customer_id: transaction.credit_customer_id ?? null,
        credit_customer_name_snapshot: transaction.credit_customer_name_snapshot ?? null,
        credit_amount: transaction.credit_amount ?? 0,
        shift_id: transaction.shift_id ?? null,
        is_split_payment: Boolean(transaction.is_split_payment),
        rounding_amount: transaction.rounding_amount ?? 0,
        order_note: transaction.order_note ?? null,
        created_at: transaction.created_at,
      },
      p_items: items,
      p_movements: movements.map((m) => ({
        id: m.id,
        product_id: m.product_id,
        delta: m.delta,
        balance_after: m.balance_after,
        reason: m.reason,
        transaction_id: m.transaction_id,
        purchase_id: m.purchase_id ?? null,
        return_id: m.return_id ?? null,
        actor_id: m.actor_id,
        note: m.note,
        created_at: m.created_at,
      })),
      p_point_entries: (input.pointEntries ?? []).map((entry) => ({
        id: entry.id,
        member_id: entry.member_id,
        delta: entry.delta,
        balance_after: entry.balance_after,
        reason: entry.reason,
        transaction_id: entry.transaction_id,
        refund_id: entry.refund_id,
        actor_id: entry.actor_id,
        note: entry.note,
        created_at: entry.created_at,
      })),
      p_credit: input.credit
        ? {
            id: input.credit.id,
            customer_id: input.credit.customer_id,
            customer_name_snapshot: input.credit.customer_name_snapshot,
            transaction_id: input.credit.transaction_id,
            source: input.credit.source,
            principal_amount: input.credit.principal_amount,
            outstanding_amount: input.credit.outstanding_amount,
            status: input.credit.status,
            note: input.credit.note,
            created_by: input.credit.created_by,
            version: input.credit.version,
            created_at: input.credit.created_at,
            updated_at: input.credit.updated_at,
            deleted_at: input.credit.deleted_at,
          }
        : null,
    })) as 'accepted' | 'duplicate' | 'conflict';

    if (atomicResult === 'accepted') {
      const hasSplit = Boolean(input.payments && input.payments.length > 0);
      const roundingAmount = transaction.rounding_amount ?? 0;
      const orderNote = transaction.order_note ?? null;
      const extraPatch: Record<string, unknown> = {};
      if (hasSplit) extraPatch.is_split_payment = true;
      if (roundingAmount !== 0) extraPatch.rounding_amount = roundingAmount;
      if (orderNote) extraPatch.order_note = orderNote;
      if (Object.keys(extraPatch).length > 0) {
        await this.patchJson(
          `transactions?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(transaction.id)}`,
          extraPatch,
        );
      }
      if (hasSplit && input.payments) {
        await this.postJson(
          'transaction_payments',
          input.payments.map((leg) => ({ ...leg, store_id: storeId })),
          'resolution=ignore-duplicates,return=minimal',
        );
      }
    }

    return atomicResult;
  }

  async getTransaction(storeId: string, id: string): Promise<TransactionRecord | null> {
    const rows = await this.getJson<Array<Omit<TransactionRecord, 'sync_status'>>>(
      `transactions?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,receipt_number,cashier_id,device_id,status,subtotal,discount_total,tax_total,grand_total,payment_method,amount_received,change_amount,payment_reference,member_id,member_name_snapshot,points_redeemed,points_discount_amount,points_earned,credit_customer_id,credit_customer_name_snapshot,credit_amount,shift_id,is_split_payment,rounding_amount,order_note,created_at,synced_at&limit=1`,
    );
    const row = rows[0];
    if (!row) return null;
    return {
      ...row,
      subtotal: Number(row.subtotal),
      discount_total: Number(row.discount_total),
      tax_total: Number(row.tax_total),
      grand_total: Number(row.grand_total),
      amount_received: Number(row.amount_received),
      change_amount: Number(row.change_amount),
      points_redeemed: Number(row.points_redeemed ?? 0),
      points_discount_amount: Number(row.points_discount_amount ?? 0),
      points_earned: Number(row.points_earned ?? 0),
      credit_amount: Number(row.credit_amount ?? 0),
      rounding_amount: Number(row.rounding_amount ?? 0),
      order_note: row.order_note ?? null,
      shift_id: row.shift_id ?? null,
      sync_status: 'synced',
    };
  }

  async listRefundsForTransaction(
    storeId: string,
    transactionId: string,
  ): Promise<RefundRecord[]> {
    const rows = await this.getJson<Array<Omit<RefundRecord, 'sync_status'>>>(
      `refunds?store_id=eq.${encodeURIComponent(storeId)}&transaction_id=eq.${encodeURIComponent(transactionId)}&select=id,transaction_id,admin_id,reason,refund_total,points_earned_reversed,points_redeemed_returned,credit_adjustment_amount,credit_excess_amount,items,created_at`,
    );
    return rows.map((row) => ({
      ...row,
      refund_total: Number(row.refund_total),
      points_earned_reversed: Number(row.points_earned_reversed ?? 0),
      points_redeemed_returned: Number(row.points_redeemed_returned ?? 0),
      credit_adjustment_amount: Number(row.credit_adjustment_amount ?? 0),
      credit_excess_amount: Number(row.credit_excess_amount ?? 0),
      sync_status: 'synced' as const,
    }));
  }

  async hasRefund(storeId: string, id: string): Promise<boolean> {
    const rows = await this.getJson<Array<{ id: string }>>(
      `refunds?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id&limit=1`,
    );
    return rows.length > 0;
  }

  async saveRefundAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    refund: RefundRecord;
    transactionId: string;
    transactionStatus: TransactionRecord['status'];
    movements: StockMovementRecord[];
    pointEntries?: PointLedgerRecord[];
    creditAdjustments?: CreditPaymentRecord[];
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const { storeId, refund, movements } = input;
    return (await this.callRpc('save_refund_atomic', {
      p_store_id: storeId,
      p_actor_id: input.actorId,
      p_idempotency_key: input.idempotencyKey,
      p_payload_hash: input.payloadHash,
      p_refund: {
        id: refund.id,
        transaction_id: refund.transaction_id,
        admin_id: refund.admin_id,
        reason: refund.reason,
        refund_total: refund.refund_total,
        points_earned_reversed: refund.points_earned_reversed ?? 0,
        points_redeemed_returned: refund.points_redeemed_returned ?? 0,
        credit_adjustment_amount: refund.credit_adjustment_amount ?? 0,
        credit_excess_amount: refund.credit_excess_amount ?? 0,
        items: refund.items ?? [],
        created_at: refund.created_at,
      },
      p_transaction_id: input.transactionId,
      p_transaction_status: input.transactionStatus,
      p_movements: movements.map((m) => ({
        id: m.id,
        product_id: m.product_id,
        delta: m.delta,
        balance_after: m.balance_after,
        reason: m.reason,
        transaction_id: m.transaction_id,
        purchase_id: m.purchase_id ?? null,
        actor_id: m.actor_id,
        note: m.note,
        created_at: m.created_at,
      })),
      p_point_entries: (input.pointEntries ?? []).map((entry) => ({
        id: entry.id,
        member_id: entry.member_id,
        delta: entry.delta,
        balance_after: entry.balance_after,
        reason: entry.reason,
        transaction_id: entry.transaction_id,
        refund_id: entry.refund_id,
        actor_id: entry.actor_id,
        note: entry.note,
        created_at: entry.created_at,
      })),
      p_credit_adjustments: (input.creditAdjustments ?? []).map((entry) => ({
        id: entry.id,
        credit_id: entry.credit_id,
        customer_id: entry.customer_id,
        kind: entry.kind,
        amount: entry.amount,
        excess_amount: entry.excess_amount,
        outstanding_after: entry.outstanding_after,
        payment_method: entry.payment_method,
        refund_id: entry.refund_id,
        actor_id: entry.actor_id,
        note: entry.note,
        created_at: entry.created_at,
      })),
    })) as 'accepted' | 'duplicate' | 'conflict';
  }

  async recordAuditLog(input: {
    storeId: string;
    action: string;
    actorId: string;
    entityType: string;
    entityId: string;
    reason: string;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    await this.postJson('audit_logs', {
      store_id: input.storeId,
      action: input.action,
      actor_id: input.actorId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      reason: input.reason,
      metadata: input.metadata,
    });
  }

  async pullChangesSince(
    storeId: string,
    cursor: string | null,
    options?: { historyOnly?: boolean },
  ): Promise<SyncPullChanges> {
    const storeFilter = `store_id=eq.${encodeURIComponent(storeId)}`;
    const updatedFilter = cursor ? `&updated_at=gt.${encodeURIComponent(cursor)}` : '';
    const syncedFilter = cursor ? `&synced_at=gt.${encodeURIComponent(cursor)}` : '';
    const createdFilter = cursor ? `&created_at=gt.${encodeURIComponent(cursor)}` : '';
    const pageLimit = PULL_HISTORY_PAGE_SIZE + 1;
    const txSelect =
      'id,receipt_number,cashier_id,device_id,status,subtotal,discount_total,tax_total,grand_total,payment_method,amount_received,change_amount,payment_reference,member_id,member_name_snapshot,points_redeemed,points_discount_amount,points_earned,credit_customer_id,credit_customer_name_snapshot,credit_amount,shift_id,is_split_payment,rounding_amount,order_note,created_at,synced_at,updated_at';
    const refundSelect =
      'id,transaction_id,admin_id,reason,refund_total,points_earned_reversed,points_redeemed_returned,credit_adjustment_amount,credit_excess_amount,items,created_at,synced_at';

    // Halaman lanjutan (page > 0): cukup unduh transaksi & refund beserta anak-anaknya
    // tanpa mengulang kueri ~20 tabel master/pengaturan yang sudah diambil di halaman pertama.
    if (options?.historyOnly) {
      const [rawTransactions, rawRefunds] = await Promise.all([
        this.getJson<Array<Omit<TransactionRecord, 'sync_status'> & { updated_at: string }>>(
          `transactions?${storeFilter}${updatedFilter}&select=${txSelect}&order=updated_at.asc&limit=${pageLimit}`,
        ),
        this.getJson<Array<Omit<RefundRecord, 'sync_status'> & { synced_at: string }>>(
          `refunds?${storeFilter}${syncedFilter}&select=${refundSelect}&order=synced_at.asc&limit=${pageLimit}`,
        ),
      ]);

      const txPage = pullHistoryPage(
        rawTransactions.map((tx) => ({ ...tx, pull_at: tx.updated_at })),
      );
      const refundPage = pullHistoryPage(
        rawRefunds.map((r) => ({ ...r, pull_at: r.synced_at })),
      );
      const hasMore = txPage.hasMore || refundPage.hasMore;
      const cursorCandidates = [
        txPage.hasMore ? txPage.lastAt : null,
        refundPage.hasMore ? refundPage.lastAt : null,
      ].filter((v): v is string => Boolean(v));
      const nextCursor = cursorCandidates.length ? cursorCandidates.sort()[0] : undefined;

      const transactions: TransactionRecord[] = txPage.page.map(
        ({ updated_at: _updatedAt, pull_at: _pullAt, ...tx }) => ({
          ...tx,
          subtotal: Number(tx.subtotal),
          discount_total: Number(tx.discount_total),
          tax_total: Number(tx.tax_total),
          grand_total: Number(tx.grand_total),
          amount_received: Number(tx.amount_received),
          change_amount: Number(tx.change_amount),
          points_redeemed: Number(tx.points_redeemed ?? 0),
          points_discount_amount: Number(tx.points_discount_amount ?? 0),
          points_earned: Number(tx.points_earned ?? 0),
          credit_amount: Number(tx.credit_amount ?? 0),
          rounding_amount: Number(tx.rounding_amount ?? 0),
          order_note: tx.order_note ?? null,
          shift_id: tx.shift_id ?? null,
          sync_status: 'synced' as const,
        }),
      );

      const txIdChunks = chunkIds(
        transactions.map((tx) => tx.id),
        100,
      );
      const splitTxChunks = chunkIds(
        transactions.filter((tx) => tx.is_split_payment).map((tx) => tx.id),
        100,
      );

      const [txItemChunks, txPaymentChunks] = await Promise.all([
        Promise.all(
          txIdChunks.map((ids) =>
            this.getJson<TransactionItemRecord[]>(
              `transaction_items?${storeFilter}&transaction_id=${toPostgrestInFilter(ids)}&select=id,transaction_id,product_id,product_name_snapshot,sku_snapshot,unit_price_snapshot,sale_unit,base_unit_snapshot,pack_size_snapshot,pack_price_snapshot,price_type,bundle_id,quantity,discount_amount,line_total`,
            ),
          ),
        ),
        Promise.all(
          splitTxChunks.map((ids) =>
            this.getJson<TransactionPaymentRecord[]>(
              `transaction_payments?${storeFilter}&transaction_id=${toPostgrestInFilter(ids)}&select=id,transaction_id,payment_method,amount_applied,amount_received,payment_reference,created_at`,
            ),
          ),
        ),
      ]);

      const transaction_items: TransactionItemRecord[] = txItemChunks.flatMap((rows) =>
        rows.map((item) => ({
          ...item,
          unit_price_snapshot: Number(item.unit_price_snapshot),
          sale_unit: (item.sale_unit === 'pack' ? 'pack' : 'pcs') as 'pcs' | 'pack',
          base_unit_snapshot: normalizeBaseUnit(item.base_unit_snapshot),
          pack_size_snapshot:
            item.pack_size_snapshot == null ? null : Number(item.pack_size_snapshot),
          pack_price_snapshot:
            item.pack_price_snapshot == null ? null : Number(item.pack_price_snapshot),
          discount_amount: Number(item.discount_amount),
          line_total: Number(item.line_total),
        })),
      );
      const transaction_payments: TransactionPaymentRecord[] = txPaymentChunks.flatMap((rows) =>
        rows.map((p) => ({
          ...p,
          amount_applied: Number(p.amount_applied),
          amount_received: Number(p.amount_received),
        })),
      );

      return {
        categories: [],
        products: [],
        bundles: [],
        members: [],
        point_ledger: [],
        credit_customers: [],
        customer_credits: [],
        credit_payments: [],
        suppliers: [],
        supplier_purchases: [],
        supplier_purchase_items: [],
        supplier_payments: [],
        supplier_returns: [],
        supplier_return_items: [],
        cashier_shifts: [],
        cash_drawer_movements: [],
        stock_opname_sessions: [],
        stock_opname_items: [],
        daily_expenses: [],
        journal_entries: [],
        audit_logs: [],
        stock_movements: [],
        transactions,
        transaction_items,
        transaction_payments,
        refunds: refundPage.page.map(({ synced_at: _syncedAt, pull_at: _pullAt, ...r }) => ({
          ...r,
          refund_total: Number(r.refund_total),
          points_earned_reversed: Number(r.points_earned_reversed ?? 0),
          points_redeemed_returned: Number(r.points_redeemed_returned ?? 0),
          credit_adjustment_amount: Number(r.credit_adjustment_amount ?? 0),
          credit_excess_amount: Number(r.credit_excess_amount ?? 0),
          sync_status: 'synced' as const,
        })),
        settings: null,
        has_more: hasMore,
        next_cursor: nextCursor,
      };
    }

    const [categories, products, bundles, members, rawPointLedger, creditCustomers, customerCredits, rawCreditPayments, suppliers, supplierPurchases, rawSupplierPayments, rawSupplierReturns, cashierShifts, rawDrawerMovements, stockOpnameSessions, dailyExpenses, rawJournalEntries, rawAuditLogs, rawMovements, settings, rawTransactions, rawRefunds] =
      await Promise.all([
        this.getJson<CategoryRecord[]>(
          `categories?${storeFilter}${updatedFilter}&select=id,name,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<ProductRecord[]>(
          `products?${storeFilter}${updatedFilter}&select=${this.productSelect}&order=updated_at.asc`,
        ),
        this.getJson<BundleRecord[]>(
          `bundles?${storeFilter}${updatedFilter}&select=id,name,items,package_price,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<MemberRecord[]>(
          `members?${storeFilter}${updatedFilter}&select=id,name,phone,points,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<Array<Omit<PointLedgerRecord, 'sync_status'> & { synced_at: string }>>(
          `point_ledger?${storeFilter}${syncedFilter}&select=id,member_id,delta,balance_after,reason,transaction_id,refund_id,actor_id,note,created_at,synced_at&order=synced_at.asc`,
        ),
        this.getJson<CreditCustomerRecord[]>(
          `credit_customers?${storeFilter}${updatedFilter}&select=id,name,phone,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<CustomerCreditRecord[]>(
          `customer_credits?${storeFilter}${updatedFilter}&select=id,customer_id,customer_name_snapshot,transaction_id,source,principal_amount,outstanding_amount,status,due_date,note,created_by,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<Array<Omit<CreditPaymentRecord, 'sync_status'> & { synced_at: string }>>(
          `credit_payments?${storeFilter}${syncedFilter}&select=id,credit_id,customer_id,kind,amount,excess_amount,outstanding_after,payment_method,refund_id,actor_id,note,created_at,synced_at&order=synced_at.asc`,
        ),
        this.getJson<SupplierRecord[]>(
          `suppliers?${storeFilter}${updatedFilter}&select=id,name,phone,address,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<SupplierPurchaseRecord[]>(
          `supplier_purchases?${storeFilter}${updatedFilter}&select=id,supplier_id,supplier_name_snapshot,purchase_date,total_amount,paid_amount,outstanding_amount,status,due_date,note,created_by,version,created_at,updated_at&order=updated_at.asc`,
        ),
        this.getJson<
          Array<Omit<SupplierPaymentRecord, 'sync_status'> & { synced_at: string }>
        >(
          `supplier_payments?${storeFilter}${syncedFilter}&select=id,purchase_id,supplier_id,kind,amount,outstanding_after,payment_method,actor_id,note,created_at,synced_at&order=synced_at.asc`,
        ),
        this.getJson<
          Array<Omit<SupplierReturnRecord, 'sync_status'> & { synced_at: string }>
        >(
          `supplier_returns?${storeFilter}${syncedFilter}&select=id,purchase_id,supplier_id,supplier_name_snapshot,return_date,total_amount,debt_reduction_amount,refund_amount,refund_method,reason,note,created_by,created_at,synced_at&order=synced_at.asc`,
        ),
        this.getJson<CashierShiftRecord[]>(
          `cashier_shifts?${storeFilter}${updatedFilter}&select=${this.cashierShiftSelect}&order=updated_at.asc`,
        ),
        this.getJson<Array<Omit<CashDrawerMovementRecord, 'sync_status'>>>(
          `cash_drawer_movements?${storeFilter}${createdFilter}&select=id,shift_id,cashier_id,type,amount,category,note,expense_id,actor_id,actor_name_snapshot,created_at&order=created_at.asc`,
        ),
        this.getJson<Array<Omit<StockOpnameSessionRecord, 'sync_status'>>>(
          `stock_opname_sessions?${storeFilter}${updatedFilter}&select=id,status,note,category_id,item_count,discrepancy_count,created_by,created_by_name_snapshot,completed_by,completed_at,created_at,updated_at&order=updated_at.asc`,
        ),
        this.getJson<Array<Omit<DailyExpenseRecord, 'sync_status'>>>(
          `daily_expenses?${storeFilter}${updatedFilter}&select=id,expense_date,category,amount,payment_method,note,drawer_movement_id,created_by,created_by_name_snapshot,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
        ),
        this.getJson<Array<Omit<JournalEntryRecord, 'sync_status'> & { synced_at: string }>>(
          `journal_entries?${storeFilter}${syncedFilter}&select=${this.journalEntrySelect},synced_at&order=synced_at.asc`,
        ),
        this.getJson<AuditLogRecord[]>(
          `audit_logs?${storeFilter}${createdFilter}&select=id,action,actor_id,entity_type,entity_id,reason,metadata,created_at&order=created_at.desc&limit=500`,
        ),
        this.getJson<Array<Omit<StockMovementRecord, 'sync_status'>>>(
          `stock_movements?${storeFilter}${syncedFilter}&select=id,product_id,delta,balance_after,reason,transaction_id,purchase_id,return_id,actor_id,note,created_at&order=synced_at.asc`,
        ),
        this.getSettings(storeId),
        this.getJson<Array<Omit<TransactionRecord, 'sync_status'> & { updated_at: string }>>(
          `transactions?${storeFilter}${updatedFilter}&select=${txSelect}&order=updated_at.asc&limit=${pageLimit}`,
        ),
        this.getJson<Array<Omit<RefundRecord, 'sync_status'> & { synced_at: string }>>(
          `refunds?${storeFilter}${syncedFilter}&select=${refundSelect}&order=synced_at.asc&limit=${pageLimit}`,
        ),
      ]);

    const txPage = pullHistoryPage(
      rawTransactions.map((tx) => ({ ...tx, pull_at: tx.updated_at })),
    );
    const refundPage = pullHistoryPage(
      rawRefunds.map((r) => ({ ...r, pull_at: r.synced_at })),
    );
    const hasMore = txPage.hasMore || refundPage.hasMore;
    const cursorCandidates = [
      txPage.hasMore ? txPage.lastAt : null,
      refundPage.hasMore ? refundPage.lastAt : null,
    ].filter((v): v is string => Boolean(v));
    const nextCursor = cursorCandidates.length
      ? cursorCandidates.sort()[0]
      : undefined;

    const transactions: TransactionRecord[] = txPage.page.map(
      ({ updated_at: _updatedAt, pull_at: _pullAt, ...tx }) => ({
        ...tx,
        subtotal: Number(tx.subtotal),
        discount_total: Number(tx.discount_total),
        tax_total: Number(tx.tax_total),
        grand_total: Number(tx.grand_total),
        amount_received: Number(tx.amount_received),
        change_amount: Number(tx.change_amount),
        points_redeemed: Number(tx.points_redeemed ?? 0),
        points_discount_amount: Number(tx.points_discount_amount ?? 0),
        points_earned: Number(tx.points_earned ?? 0),
        credit_amount: Number(tx.credit_amount ?? 0),
        rounding_amount: Number(tx.rounding_amount ?? 0),
        order_note: tx.order_note ?? null,
        shift_id: tx.shift_id ?? null,
        sync_status: 'synced' as const,
      }),
    );

    // Seluruh tabel anak (item transaksi, pembayaran campuran, item pembelian, item opname,
    // dan item retur supplier) diambil paralel dalam satu tahap untuk menghilangkan waterfall.
    const txIdChunks = chunkIds(
      transactions.map((tx) => tx.id),
      100,
    );
    const splitTxChunks = chunkIds(
      transactions.filter((tx) => tx.is_split_payment).map((tx) => tx.id),
      100,
    );
    const purchaseIdChunks = chunkIds(
      supplierPurchases.map((purchase) => purchase.id),
      100,
    );
    const opnameSessionChunks = chunkIds(
      stockOpnameSessions.map((s) => s.id),
      100,
    );
    const returnIdChunks = chunkIds(
      rawSupplierReturns.map((ret) => ret.id),
      100,
    );

    const [
      txItemChunks,
      txPaymentChunks,
      purchaseItemChunks,
      opnameItemChunks,
      returnItemChunks,
    ] = await Promise.all([
      Promise.all(
        txIdChunks.map((ids) =>
          this.getJson<TransactionItemRecord[]>(
            `transaction_items?${storeFilter}&transaction_id=${toPostgrestInFilter(ids)}&select=id,transaction_id,product_id,product_name_snapshot,sku_snapshot,unit_price_snapshot,sale_unit,base_unit_snapshot,pack_size_snapshot,pack_price_snapshot,price_type,bundle_id,quantity,discount_amount,line_total`,
          ),
        ),
      ),
      Promise.all(
        splitTxChunks.map((ids) =>
          this.getJson<TransactionPaymentRecord[]>(
            `transaction_payments?${storeFilter}&transaction_id=${toPostgrestInFilter(ids)}&select=id,transaction_id,payment_method,amount_applied,amount_received,payment_reference,created_at`,
          ),
        ),
      ),
      Promise.all(
        purchaseIdChunks.map((ids) =>
          this.getJson<SupplierPurchaseItemRecord[]>(
            `supplier_purchase_items?${storeFilter}&purchase_id=${toPostgrestInFilter(ids)}&select=id,purchase_id,product_id,product_name_snapshot,sku_snapshot,quantity,unit_cost,line_total`,
          ),
        ),
      ),
      Promise.all(
        opnameSessionChunks.map((ids) =>
          this.getJson<StockOpnameItemRecord[]>(
            `stock_opname_items?${storeFilter}&session_id=${toPostgrestInFilter(ids)}&select=id,session_id,product_id,product_name_snapshot,sku_snapshot,base_unit_snapshot,system_stock,physical_stock,variance,note`,
          ),
        ),
      ),
      Promise.all(
        returnIdChunks.map((ids) =>
          this.getJson<SupplierReturnItemRecord[]>(
            `supplier_return_items?${storeFilter}&return_id=${toPostgrestInFilter(ids)}&select=id,return_id,purchase_id,purchase_item_id,product_id,product_name_snapshot,sku_snapshot,quantity,unit_cost,line_total`,
          ),
        ),
      ),
    ]);

    const transaction_items: TransactionItemRecord[] = txItemChunks.flatMap((rows) =>
      rows.map((item) => ({
        ...item,
        unit_price_snapshot: Number(item.unit_price_snapshot),
        sale_unit: (item.sale_unit === 'pack' ? 'pack' : 'pcs') as 'pcs' | 'pack',
        base_unit_snapshot: normalizeBaseUnit(item.base_unit_snapshot),
        pack_size_snapshot:
          item.pack_size_snapshot == null ? null : Number(item.pack_size_snapshot),
        pack_price_snapshot:
          item.pack_price_snapshot == null ? null : Number(item.pack_price_snapshot),
        discount_amount: Number(item.discount_amount),
        line_total: Number(item.line_total),
      })),
    );
    const transaction_payments: TransactionPaymentRecord[] = txPaymentChunks.flatMap((rows) =>
      rows.map((p) => ({
        ...p,
        amount_applied: Number(p.amount_applied),
        amount_received: Number(p.amount_received),
      })),
    );
    const stock_opname_items: StockOpnameItemRecord[] = opnameItemChunks.flatMap((rows) =>
      rows.map((it) => ({
        ...it,
        base_unit_snapshot: normalizeBaseUnit(it.base_unit_snapshot),
        system_stock: Number(it.system_stock),
        physical_stock: Number(it.physical_stock),
        variance: Number(it.variance),
      })),
    );
    const supplier_purchase_items: SupplierPurchaseItemRecord[] = purchaseItemChunks.flatMap((rows) =>
      rows.map((item) => ({
        ...item,
        unit_cost: Number(item.unit_cost),
        line_total: Number(item.line_total),
      })),
    );
    const supplier_return_items: SupplierReturnItemRecord[] = returnItemChunks.flatMap((rows) =>
      rows.map((item) => ({
        ...item,
        quantity: Number(item.quantity),
        unit_cost: Number(item.unit_cost),
        line_total: Number(item.line_total),
      })),
    );

    const stock_movements: StockMovementRecord[] = rawMovements.map((m) => ({
      ...m,
      sync_status: 'synced',
    }));

    return {
      categories,
      bundles: bundles.map((bundle) => ({
        ...bundle,
        package_price: Number(bundle.package_price),
      })),
      members: members.map((member) => ({ ...member, points: Number(member.points) })),
      point_ledger: rawPointLedger.map(({ synced_at: _syncedAt, ...entry }) => ({
        ...entry,
        delta: Number(entry.delta),
        balance_after: Number(entry.balance_after),
        sync_status: 'synced' as const,
      })),
      credit_customers: creditCustomers,
      customer_credits: customerCredits.map((credit) => this.mapCreditRow(credit)),
      credit_payments: rawCreditPayments.map(({ synced_at: _syncedAt, ...payment }) => ({
        ...payment,
        amount: Number(payment.amount),
        excess_amount: Number(payment.excess_amount ?? 0),
        outstanding_after: Number(payment.outstanding_after),
        sync_status: 'synced' as const,
      })),
      suppliers,
      supplier_purchases: supplierPurchases.map((purchase) =>
        this.mapSupplierPurchaseRow(purchase),
      ),
      supplier_purchase_items,
      supplier_payments: rawSupplierPayments.map(({ synced_at: _syncedAt, ...payment }) => ({
        ...payment,
        amount: Number(payment.amount),
        outstanding_after: Number(payment.outstanding_after),
        sync_status: 'synced' as const,
      })),
      supplier_returns: rawSupplierReturns.map(({ synced_at: _syncedAt, ...ret }) => ({
        ...ret,
        total_amount: Number(ret.total_amount),
        debt_reduction_amount: Number(ret.debt_reduction_amount),
        refund_amount: Number(ret.refund_amount),
        sync_status: 'synced' as const,
      })),
      supplier_return_items,
      cashier_shifts: cashierShifts.map((shift) => this.mapCashierShiftRow(shift)),
      cash_drawer_movements: rawDrawerMovements.map((row) => ({
        ...row,
        amount: Number(row.amount),
        sync_status: 'synced' as const,
      })),
      stock_opname_sessions: stockOpnameSessions.map((session) => ({
        ...session,
        item_count: Number(session.item_count),
        discrepancy_count: Number(session.discrepancy_count),
        sync_status: 'synced' as const,
      })),
      stock_opname_items,
      daily_expenses: dailyExpenses.map((expense) => ({
        ...expense,
        amount: Number(expense.amount),
        sync_status: 'synced' as const,
      })),
      journal_entries: rawJournalEntries.map(({ synced_at: _syncedAt, ...entry }) =>
        this.mapJournalEntryRow(entry as JournalEntryRecord),
      ),
      audit_logs: rawAuditLogs,
      products: products.map((prod) => this.mapProductRow(prod)),
      stock_movements,
      transactions,
      transaction_items,
      transaction_payments,
      refunds: refundPage.page.map(({ synced_at: _syncedAt, pull_at: _pullAt, ...r }) => ({
        ...r,
        refund_total: Number(r.refund_total),
        points_earned_reversed: Number(r.points_earned_reversed ?? 0),
        points_redeemed_returned: Number(r.points_redeemed_returned ?? 0),
        credit_adjustment_amount: Number(r.credit_adjustment_amount ?? 0),
        credit_excess_amount: Number(r.credit_excess_amount ?? 0),
        sync_status: 'synced' as const,
      })),
      settings: settings && (!cursor || settings.updated_at > cursor) ? settings : null,
      has_more: hasMore,
      next_cursor: nextCursor,
    };
  }
}

export function createSupabaseSyncStore(userAccessToken?: string): SupabaseSyncStore | null {
  const config = getSupabaseServerConfig();
  if (!config) return null;
  return new SupabaseSyncStore(config, userAccessToken);
}

/**
 * Store in-memory deterministik untuk pengujian unit & integrasi sinkronisasi tanpa layanan berbayar.
 */
export class InMemorySyncStore implements SyncPersistenceStore {
  public readonly receipts = new Map<string, Set<string>>();
  public readonly receiptPayloadHashes = new Map<string, string>();
  public readonly categories = new Map<string, Map<string, CategoryRecord>>();
  public readonly products = new Map<string, Map<string, ProductRecord>>();
  public readonly bundles = new Map<string, Map<string, BundleRecord>>();
  public readonly members = new Map<string, Map<string, MemberRecord>>();
  public readonly pointLedger = new Map<string, Map<string, PointLedgerRecord>>();
  public readonly pointLedgerReceivedAt = new Map<string, string>();
  public readonly creditCustomers = new Map<string, Map<string, CreditCustomerRecord>>();
  public readonly customerCredits = new Map<string, Map<string, CustomerCreditRecord>>();
  public readonly creditPayments = new Map<string, Map<string, CreditPaymentRecord>>();
  public readonly creditPaymentReceivedAt = new Map<string, string>();
  public readonly suppliers = new Map<string, Map<string, SupplierRecord>>();
  public readonly supplierPurchases = new Map<string, Map<string, SupplierPurchaseRecord>>();
  public readonly supplierPurchaseItems = new Map<string, SupplierPurchaseItemRecord[]>();
  public readonly supplierPayments = new Map<string, Map<string, SupplierPaymentRecord>>();
  public readonly supplierPaymentReceivedAt = new Map<string, string>();
  public readonly supplierReturns = new Map<string, Map<string, SupplierReturnRecord>>();
  public readonly supplierReturnItems = new Map<string, SupplierReturnItemRecord[]>();
  public readonly supplierReturnReceivedAt = new Map<string, string>();
  public readonly cashierShifts = new Map<string, Map<string, CashierShiftRecord>>();
  public readonly cashDrawerMovements = new Map<string, Map<string, CashDrawerMovementRecord>>();
  public readonly stockOpnameSessions = new Map<string, Map<string, StockOpnameSessionRecord>>();
  public readonly stockOpnameItems = new Map<string, StockOpnameItemRecord[]>();
  public readonly dailyExpenses = new Map<string, Map<string, DailyExpenseRecord>>();
  public readonly journalEntries = new Map<string, Map<string, JournalEntryRecord>>();
  public readonly journalEntryReceivedAt = new Map<string, string>();
  public readonly settings = new Map<string, StoreSettingsRecord>();
  public readonly stockMovements = new Map<string, Map<string, StockMovementRecord>>();
  public readonly stockMovementReceivedAt = new Map<string, string>();
  public readonly transactionReceivedAt = new Map<string, string>();
  public readonly refundReceivedAt = new Map<string, string>();
  public readonly transactions = new Map<string, Map<string, TransactionRecord>>();
  public readonly transactionItems = new Map<string, TransactionItemRecord[]>();
  public readonly transactionPayments = new Map<string, TransactionPaymentRecord[]>();
  public readonly refunds = new Map<string, Map<string, RefundRecord>>();
  public readonly auditLogs: Array<Record<string, unknown>> = [];
  public readonly auditLogRecords = new Map<string, Map<string, AuditLogRecord>>();
  private lastTickMs = 0;

  private nextMonotonicIso(): string {
    const now = Date.now();
    this.lastTickMs = now > this.lastTickMs ? now : this.lastTickMs + 1;
    return new Date(this.lastTickMs).toISOString();
  }

  private getMap<T>(root: Map<string, Map<string, T>>, storeId: string): Map<string, T> {
    let map = root.get(storeId);
    if (!map) {
      map = new Map();
      root.set(storeId, map);
    }
    return map;
  }

  async hasReceipt(storeId: string, idempotencyKey: string): Promise<boolean> {
    return this.receipts.get(storeId)?.has(idempotencyKey) ?? false;
  }

  async getExistingReceipts(storeId: string, idempotencyKeys: string[]): Promise<Set<string>> {
    const storeSet = this.receipts.get(storeId);
    const found = new Set<string>();
    if (!storeSet) return found;
    for (const key of idempotencyKeys) {
      if (storeSet.has(key)) found.add(key);
    }
    return found;
  }

  async recordReceipt(input: { storeId: string; idempotencyKey: string }): Promise<void> {
    let set = this.receipts.get(input.storeId);
    if (!set) {
      set = new Set();
      this.receipts.set(input.storeId, set);
    }
    set.add(input.idempotencyKey);
  }

  async getCategory(storeId: string, id: string): Promise<CategoryRecord | null> {
    return this.getMap(this.categories, storeId).get(id) ?? null;
  }

  async upsertCategory(storeId: string, category: CategoryRecord): Promise<void> {
    this.getMap(this.categories, storeId).set(category.id, { ...category });
  }

  async getProduct(storeId: string, id: string): Promise<ProductRecord | null> {
    return this.getMap(this.products, storeId).get(id) ?? null;
  }

  async getProductsByIds(storeId: string, ids: string[]): Promise<Map<string, ProductRecord>> {
    const storeMap = this.getMap(this.products, storeId);
    const found = new Map<string, ProductRecord>();
    for (const id of ids) {
      const product = storeMap.get(id);
      if (product) found.set(id, { ...product });
    }
    return found;
  }

  async upsertProduct(storeId: string, product: ProductRecord): Promise<void> {
    this.getMap(this.products, storeId).set(product.id, { ...product });
  }

  async getBundle(storeId: string, id: string): Promise<BundleRecord | null> {
    return this.getMap(this.bundles, storeId).get(id) ?? null;
  }

  async getBundlesByIds(storeId: string, ids: string[]): Promise<Map<string, BundleRecord>> {
    const storeMap = this.getMap(this.bundles, storeId);
    const found = new Map<string, BundleRecord>();
    for (const id of ids) {
      const bundle = storeMap.get(id);
      if (bundle) found.set(id, { ...bundle });
    }
    return found;
  }

  async upsertBundle(storeId: string, bundle: BundleRecord): Promise<void> {
    this.getMap(this.bundles, storeId).set(bundle.id, { ...bundle });
  }

  async getMember(storeId: string, id: string): Promise<MemberRecord | null> {
    const member = this.getMap(this.members, storeId).get(id);
    return member ? { ...member } : null;
  }

  async upsertMember(storeId: string, member: MemberRecord): Promise<void> {
    const map = this.getMap(this.members, storeId);
    const existing = map.get(member.id);
    // Saldo hanya berubah lewat point_ledger (lihat SupabaseSyncStore).
    map.set(member.id, existing ? { ...member, points: existing.points } : { ...member });
  }

  async appendPointLedger(storeId: string, entry: PointLedgerRecord): Promise<void> {
    const map = this.getMap(this.pointLedger, storeId);
    if (!map.has(entry.id)) {
      const memberMap = this.getMap(this.members, storeId);
      const member = memberMap.get(entry.member_id);
      if (!member) throw new Error(`Member ${entry.member_id} belum dikenal server.`);
      const balance = member.points + entry.delta;
      map.set(entry.id, { ...entry, balance_after: balance, sync_status: 'synced' });
      this.pointLedgerReceivedAt.set(entry.id, this.nextMonotonicIso());
      memberMap.set(entry.member_id, {
        ...member,
        points: balance,
        updated_at: this.nextMonotonicIso(),
      });
    }
  }

  /** Terapkan entri poin transaksi/refund ke saldo member server secara atomik. */
  private applyPointEntries(storeId: string, entries: PointLedgerRecord[]): void {
    if (entries.length === 0) return;
    const memberMap = this.getMap(this.members, storeId);
    const memberId = entries[0]!.member_id;
    const member = memberMap.get(memberId);
    if (!member) {
      throw new Error(`Member ${memberId} belum dikenal server.`);
    }
    let balance = member.points;
    for (const entry of entries) {
      balance += entry.delta;
      const map = this.getMap(this.pointLedger, storeId);
      if (!map.has(entry.id)) {
        map.set(entry.id, { ...entry, balance_after: balance, sync_status: 'synced' });
        this.pointLedgerReceivedAt.set(entry.id, this.nextMonotonicIso());
      }
    }
    memberMap.set(memberId, {
      ...member,
      points: balance,
      updated_at: this.nextMonotonicIso(),
    });
  }

  async getCreditCustomer(
    storeId: string,
    id: string,
  ): Promise<CreditCustomerRecord | null> {
    const customer = this.getMap(this.creditCustomers, storeId).get(id);
    return customer ? { ...customer } : null;
  }

  async upsertCreditCustomer(storeId: string, customer: CreditCustomerRecord): Promise<void> {
    this.getMap(this.creditCustomers, storeId).set(customer.id, { ...customer });
  }

  async getCustomerCredit(
    storeId: string,
    id: string,
  ): Promise<CustomerCreditRecord | null> {
    const credit = this.getMap(this.customerCredits, storeId).get(id);
    return credit ? { ...credit } : null;
  }

  async getCreditByTransaction(
    storeId: string,
    transactionId: string,
  ): Promise<CustomerCreditRecord | null> {
    const credit = Array.from(this.getMap(this.customerCredits, storeId).values()).find(
      (row) => row.transaction_id === transactionId && row.deleted_at === null,
    );
    return credit ? { ...credit } : null;
  }

  async upsertCustomerCredit(storeId: string, credit: CustomerCreditRecord): Promise<void> {
    this.getMap(this.customerCredits, storeId).set(credit.id, { ...credit });
  }

  async listCreditPayments(
    storeId: string,
    creditId: string,
  ): Promise<CreditPaymentRecord[]> {
    return Array.from(this.getMap(this.creditPayments, storeId).values())
      .filter((payment) => payment.credit_id === creditId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((payment) => ({ ...payment }));
  }

  async appendCreditPayment(storeId: string, payment: CreditPaymentRecord): Promise<void> {
    const map = this.getMap(this.creditPayments, storeId);
    if (map.has(payment.id)) return;
    const creditMap = this.getMap(this.customerCredits, storeId);
    const credit = creditMap.get(payment.credit_id);
    if (!credit || credit.deleted_at !== null) {
      throw new Error('Utang pembayaran ini belum dikenal server atau sudah dihapus.');
    }
    if (payment.amount > credit.outstanding_amount) {
      throw new Error('Pembayaran cicilan melebihi sisa utang di server.');
    }
    const outstanding = credit.outstanding_amount - payment.amount;
    map.set(payment.id, {
      ...payment,
      outstanding_after: outstanding,
      sync_status: 'synced',
    });
    this.creditPaymentReceivedAt.set(payment.id, this.nextMonotonicIso());
    creditMap.set(credit.id, {
      ...credit,
      outstanding_amount: outstanding,
      status:
        outstanding <= 0
          ? 'settled'
          : outstanding < credit.principal_amount
            ? 'partially_paid'
            : 'unpaid',
      updated_at: this.nextMonotonicIso(),
    });
  }

  async getSupplier(storeId: string, id: string): Promise<SupplierRecord | null> {
    const supplier = this.getMap(this.suppliers, storeId).get(id);
    return supplier ? { ...supplier } : null;
  }

  async upsertSupplier(storeId: string, supplier: SupplierRecord): Promise<void> {
    this.getMap(this.suppliers, storeId).set(supplier.id, { ...supplier });
  }

  async getSupplierPurchase(
    storeId: string,
    id: string,
  ): Promise<SupplierPurchaseRecord | null> {
    const purchase = this.getMap(this.supplierPurchases, storeId).get(id);
    return purchase ? { ...purchase } : null;
  }

  async listSupplierPayments(
    storeId: string,
    purchaseId: string,
  ): Promise<SupplierPaymentRecord[]> {
    return Array.from(this.getMap(this.supplierPayments, storeId).values())
      .filter((payment) => payment.purchase_id === purchaseId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((payment) => ({ ...payment }));
  }

  async saveSupplierPurchaseAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    purchase: SupplierPurchaseRecord;
    items: SupplierPurchaseItemRecord[];
    movements: StockMovementRecord[];
    initialPayment?: SupplierPaymentRecord | null;
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const receiptState = this.checkReceiptHash(
      input.storeId,
      input.idempotencyKey,
      input.payloadHash,
    );
    if (receiptState !== 'new') return receiptState;

    // Validasi seluruh bagian sebelum mengubah apa pun (atomik).
    if (!this.getMap(this.suppliers, input.storeId).has(input.purchase.supplier_id)) {
      throw new Error('Supplier pembelian ini belum dikenal server.');
    }
    const productMap = this.getMap(this.products, input.storeId);
    for (const item of input.items) {
      if (!productMap.has(item.product_id)) {
        throw new Error(`Produk ${item.product_id} belum dikenal server.`);
      }
    }
    for (const movement of input.movements) {
      if (!productMap.has(movement.product_id)) {
        throw new Error(`Produk ${movement.product_id} belum dikenal server.`);
      }
    }

    const purchaseMap = this.getMap(this.supplierPurchases, input.storeId);
    const alreadyExisted = purchaseMap.has(input.purchase.id);
    if (!alreadyExisted) {
      purchaseMap.set(input.purchase.id, {
        ...input.purchase,
        sync_status: 'synced',
        updated_at: this.nextMonotonicIso(),
      });
      this.supplierPurchaseItems.set(input.purchase.id, [...input.items]);
      for (const movement of input.movements) {
        await this.appendStockMovement(input.storeId, movement);
        const product = productMap.get(movement.product_id)!;
        const lastItem = [...input.items]
          .reverse()
          .find((item) => item.product_id === movement.product_id);
        productMap.set(movement.product_id, {
          ...product,
          stock_on_hand: product.stock_on_hand + movement.delta,
          last_purchase_cost: lastItem?.unit_cost ?? product.last_purchase_cost ?? null,
          updated_at: this.nextMonotonicIso(),
        });
      }
      if (input.initialPayment) {
        const paymentMap = this.getMap(this.supplierPayments, input.storeId);
        if (!paymentMap.has(input.initialPayment.id)) {
          paymentMap.set(input.initialPayment.id, {
            ...input.initialPayment,
            sync_status: 'synced',
          });
          this.supplierPaymentReceivedAt.set(
            input.initialPayment.id,
            this.nextMonotonicIso(),
          );
        }
      }
    }
    await this.recordReceiptWithHash(input.storeId, input.idempotencyKey, input.payloadHash);
    return alreadyExisted ? 'duplicate' : 'accepted';
  }

  async appendSupplierPayment(
    storeId: string,
    payment: SupplierPaymentRecord,
  ): Promise<void> {
    const map = this.getMap(this.supplierPayments, storeId);
    if (map.has(payment.id)) return;
    const purchaseMap = this.getMap(this.supplierPurchases, storeId);
    const purchase = purchaseMap.get(payment.purchase_id);
    if (!purchase) {
      throw new Error('Pembelian pembayaran ini belum dikenal server.');
    }
    if (payment.amount > purchase.outstanding_amount) {
      throw new Error('Pembayaran melebihi sisa utang supplier di server.');
    }
    const outstanding = purchase.outstanding_amount - payment.amount;
    map.set(payment.id, {
      ...payment,
      outstanding_after: outstanding,
      sync_status: 'synced',
    });
    this.supplierPaymentReceivedAt.set(payment.id, this.nextMonotonicIso());
    purchaseMap.set(purchase.id, {
      ...purchase,
      paid_amount: purchase.paid_amount + payment.amount,
      outstanding_amount: outstanding,
      status:
        outstanding <= 0
          ? 'settled'
          : outstanding < purchase.total_amount
            ? 'partially_paid'
            : 'unpaid',
      updated_at: this.nextMonotonicIso(),
    });
  }

  async appendSupplierReturn(input: {
    storeId: string;
    record: SupplierReturnRecord;
    items: SupplierReturnItemRecord[];
    movements: StockMovementRecord[];
  }): Promise<'accepted' | 'duplicate'> {
    const map = this.getMap(this.supplierReturns, input.storeId);
    if (map.has(input.record.id)) return 'duplicate';
    const purchaseMap = this.getMap(this.supplierPurchases, input.storeId);
    const purchase = purchaseMap.get(input.record.purchase_id);
    if (!purchase) {
      throw new Error('Pembelian retur ini belum dikenal server.');
    }
    map.set(input.record.id, { ...input.record, sync_status: 'synced' });
    this.supplierReturnItems.set(
      input.record.id,
      input.items.map((item) => ({ ...item })),
    );
    this.supplierReturnReceivedAt.set(input.record.id, this.nextMonotonicIso());
    const moveMap = this.getMap(this.stockMovements, input.storeId);
    for (const movement of input.movements) {
      if (!moveMap.has(movement.id)) {
        moveMap.set(movement.id, { ...movement, sync_status: 'synced' });
        this.stockMovementReceivedAt.set(movement.id, this.nextMonotonicIso());
      }
    }
    if (input.record.debt_reduction_amount > 0) {
      const nextOutstanding = Math.max(
        0,
        purchase.outstanding_amount - input.record.debt_reduction_amount,
      );
      purchaseMap.set(purchase.id, {
        ...purchase,
        outstanding_amount: nextOutstanding,
        status:
          nextOutstanding <= 0
            ? 'settled'
            : purchase.paid_amount > 0
              ? 'partially_paid'
              : 'unpaid',
        version: purchase.version + 1,
        updated_at: this.nextMonotonicIso(),
      });
    }
    return 'accepted';
  }


  async getCashierShift(storeId: string, id: string): Promise<CashierShiftRecord | null> {
    const shift = this.getMap(this.cashierShifts, storeId).get(id);
    return shift ? { ...shift } : null;
  }

  async getOpenCashierShift(
    storeId: string,
    cashierId: string,
    excludeId?: string,
  ): Promise<CashierShiftRecord | null> {
    const found = Array.from(this.getMap(this.cashierShifts, storeId).values()).find(
      (shift) =>
        shift.cashier_id === cashierId && shift.status === 'open' && shift.id !== excludeId,
    );
    return found ? { ...found } : null;
  }

  async upsertCashierShift(storeId: string, shift: CashierShiftRecord): Promise<void> {
    if (shift.status === 'open') {
      const otherOpen = await this.getOpenCashierShift(storeId, shift.cashier_id, shift.id);
      if (otherOpen) {
        throw new Error('Kasir ini masih memiliki shift terbuka lain di server.');
      }
    }
    this.getMap(this.cashierShifts, storeId).set(shift.id, {
      ...shift,
      sync_status: 'synced',
      updated_at: this.nextMonotonicIso(),
    });
  }

  async appendCashDrawerMovement(
    storeId: string,
    movement: CashDrawerMovementRecord,
  ): Promise<void> {
    const map = this.getMap(this.cashDrawerMovements, storeId);
    if (!map.has(movement.id)) {
      map.set(movement.id, { ...movement, sync_status: 'synced' });
    }
  }

  async upsertStockOpnameSession(
    storeId: string,
    session: StockOpnameSessionRecord,
    items: StockOpnameItemRecord[],
  ): Promise<void> {
    const map = this.getMap(this.stockOpnameSessions, storeId);
    map.set(session.id, {
      ...session,
      sync_status: 'synced',
      updated_at: this.nextMonotonicIso(),
    });
    this.stockOpnameItems.set(
      session.id,
      items.map((item) => ({ ...item })),
    );
  }

  async getDailyExpense(storeId: string, id: string): Promise<DailyExpenseRecord | null> {
    const expense = this.getMap(this.dailyExpenses, storeId).get(id);
    return expense ? { ...expense } : null;
  }

  async upsertDailyExpense(storeId: string, expense: DailyExpenseRecord): Promise<void> {
    const map = this.getMap(this.dailyExpenses, storeId);
    map.set(expense.id, {
      ...expense,
      sync_status: 'synced',
      updated_at: this.nextMonotonicIso(),
    });
  }

  async getJournalEntry(storeId: string, id: string): Promise<JournalEntryRecord | null> {
    const entry = this.getMap(this.journalEntries, storeId).get(id);
    return entry ? { ...entry } : null;
  }

  async getJournalReversal(
    storeId: string,
    originalId: string,
  ): Promise<JournalEntryRecord | null> {
    const found = Array.from(this.getMap(this.journalEntries, storeId).values()).find(
      (entry) => entry.reversal_of_id === originalId,
    );
    return found ? { ...found } : null;
  }

  async appendJournalEntry(storeId: string, entry: JournalEntryRecord): Promise<void> {
    const map = this.getMap(this.journalEntries, storeId);
    if (map.has(entry.id)) return;
    if (
      entry.reversal_of_id &&
      Array.from(map.values()).some((row) => row.reversal_of_id === entry.reversal_of_id)
    ) {
      throw new Error('Jurnal ini sudah dibatalkan dengan entri pembalik di server.');
    }
    map.set(entry.id, { ...entry, sync_status: 'synced' });
    this.journalEntryReceivedAt.set(entry.id, this.nextMonotonicIso());
  }

  async getSettings(storeId: string): Promise<StoreSettingsRecord | null> {
    return this.settings.get(storeId) ?? null;
  }

  async upsertSettings(storeId: string, settings: StoreSettingsRecord): Promise<void> {
    this.settings.set(storeId, { ...settings });
  }

  async hasStockMovement(storeId: string, id: string): Promise<boolean> {
    return this.getMap(this.stockMovements, storeId).has(id);
  }

  async appendStockMovement(storeId: string, movement: StockMovementRecord): Promise<void> {
    const map = this.getMap(this.stockMovements, storeId);
    if (!map.has(movement.id)) {
      map.set(movement.id, { ...movement, sync_status: 'synced' });
      this.stockMovementReceivedAt.set(movement.id, this.nextMonotonicIso());
    }
  }

  async hasTransaction(storeId: string, id: string): Promise<boolean> {
    return this.getMap(this.transactions, storeId).has(id);
  }

  private checkReceiptHash(
    storeId: string,
    idempotencyKey: string,
    payloadHash: string,
  ): 'new' | 'duplicate' | 'conflict' {
    const key = `${storeId}:${idempotencyKey}`;
    const existing = this.receiptPayloadHashes.get(key);
    if (existing === undefined) return 'new';
    return existing === payloadHash ? 'duplicate' : 'conflict';
  }

  private async recordReceiptWithHash(
    storeId: string,
    idempotencyKey: string,
    payloadHash: string,
  ): Promise<void> {
    this.receiptPayloadHashes.set(`${storeId}:${idempotencyKey}`, payloadHash);
    await this.recordReceipt({ storeId, idempotencyKey });
  }

  async saveTransactionAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    transaction: TransactionRecord;
    items: TransactionItemRecord[];
    payments?: TransactionPaymentRecord[];
    movements: StockMovementRecord[];
    pointEntries?: PointLedgerRecord[];
    credit?: CustomerCreditRecord | null;
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const receiptState = this.checkReceiptHash(
      input.storeId,
      input.idempotencyKey,
      input.payloadHash,
    );
    if (receiptState !== 'new') return receiptState;

    // Validasi seluruh bagian sebelum mengubah apa pun (atomik).
    const productMap = this.getMap(this.products, input.storeId);
    for (const item of input.items) {
      if (!productMap.has(item.product_id)) {
        throw new Error(`Produk ${item.product_id} belum dikenal server.`);
      }
    }
    for (const movement of input.movements) {
      if (!productMap.has(movement.product_id)) {
        throw new Error(`Produk ${movement.product_id} belum dikenal server.`);
      }
    }
    if (
      (input.pointEntries ?? []).length > 0 &&
      !this.getMap(this.members, input.storeId).has(input.pointEntries![0]!.member_id)
    ) {
      throw new Error('Member pada transaksi ini belum dikenal server.');
    }
    if (
      input.credit &&
      !this.getMap(this.creditCustomers, input.storeId).has(input.credit.customer_id)
    ) {
      throw new Error('Pelanggan utang pada transaksi ini belum dikenal server.');
    }

    const txMap = this.getMap(this.transactions, input.storeId);
    const alreadyExisted = txMap.has(input.transaction.id);
    if (!alreadyExisted) {
      txMap.set(input.transaction.id, {
        ...input.transaction,
        sync_status: 'synced',
        synced_at: new Date().toISOString(),
      });
      this.transactionItems.set(input.transaction.id, [...input.items]);
      if (input.payments && input.payments.length > 0) {
        this.transactionPayments.set(input.transaction.id, [...input.payments]);
      }
      this.transactionReceivedAt.set(input.transaction.id, this.nextMonotonicIso());
    }
    for (const m of input.movements) {
      await this.appendStockMovement(input.storeId, m);
    }
    if (!alreadyExisted) {
      this.applyPointEntries(input.storeId, input.pointEntries ?? []);
      if (input.credit) {
        const creditMap = this.getMap(this.customerCredits, input.storeId);
        if (!creditMap.has(input.credit.id)) {
          creditMap.set(input.credit.id, {
            ...input.credit,
            updated_at: this.nextMonotonicIso(),
          });
        }
      }
    }
    await this.recordReceiptWithHash(input.storeId, input.idempotencyKey, input.payloadHash);
    return alreadyExisted ? 'duplicate' : 'accepted';
  }

  async getTransaction(storeId: string, id: string): Promise<TransactionRecord | null> {
    const tx = this.getMap(this.transactions, storeId).get(id);
    return tx ? { ...tx } : null;
  }

  async listRefundsForTransaction(
    storeId: string,
    transactionId: string,
  ): Promise<RefundRecord[]> {
    return Array.from(this.getMap(this.refunds, storeId).values())
      .filter((refund) => refund.transaction_id === transactionId)
      .map((refund) => ({ ...refund }));
  }

  async hasRefund(storeId: string, id: string): Promise<boolean> {
    return this.getMap(this.refunds, storeId).has(id);
  }

  async saveRefundAtomic(input: {
    storeId: string;
    actorId: string;
    idempotencyKey: string;
    payloadHash: string;
    refund: RefundRecord;
    transactionId: string;
    transactionStatus: TransactionRecord['status'];
    movements: StockMovementRecord[];
    pointEntries?: PointLedgerRecord[];
    creditAdjustments?: CreditPaymentRecord[];
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const receiptState = this.checkReceiptHash(
      input.storeId,
      input.idempotencyKey,
      input.payloadHash,
    );
    if (receiptState !== 'new') return receiptState;

    const txMap = this.getMap(this.transactions, input.storeId);
    const existingTx = txMap.get(input.transactionId);
    if (!existingTx) {
      throw new Error('Transaksi refund tidak ditemukan di server.');
    }
    const productMap = this.getMap(this.products, input.storeId);
    for (const movement of input.movements) {
      if (!productMap.has(movement.product_id)) {
        throw new Error(`Produk ${movement.product_id} belum dikenal server.`);
      }
    }

    const refundMap = this.getMap(this.refunds, input.storeId);
    const refundAlreadyExisted = refundMap.has(input.refund.id);
    if (!refundAlreadyExisted) {
      refundMap.set(input.refund.id, { ...input.refund, sync_status: 'synced' });
      this.refundReceivedAt.set(input.refund.id, this.nextMonotonicIso());
    }
    txMap.set(input.transactionId, { ...existingTx, status: input.transactionStatus });
    // Status berubah: transaksi harus terunduh lagi pada pull berikutnya.
    this.transactionReceivedAt.set(input.transactionId, this.nextMonotonicIso());
    for (const m of input.movements) {
      await this.appendStockMovement(input.storeId, m);
    }
    if (!refundAlreadyExisted) {
      this.applyPointEntries(input.storeId, input.pointEntries ?? []);
      for (const adjustment of input.creditAdjustments ?? []) {
        await this.appendCreditPayment(input.storeId, adjustment);
      }
    }
    await this.recordReceiptWithHash(input.storeId, input.idempotencyKey, input.payloadHash);
    return refundAlreadyExisted ? 'duplicate' : 'accepted';
  }

  async recordAuditLog(input: {
    storeId: string;
    action: string;
    actorId: string;
    entityType: string;
    entityId: string;
    reason: string;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    this.auditLogs.push({ ...input, created_at: new Date().toISOString() });
  }

  async appendAuditLogRecord(storeId: string, entry: AuditLogRecord): Promise<void> {
    const map = this.getMap(this.auditLogRecords, storeId);
    if (!map.has(entry.id)) map.set(entry.id, { ...entry });
  }

  async pullChangesSince(
    storeId: string,
    cursor: string | null,
    options?: { historyOnly?: boolean },
  ): Promise<SyncPullChanges> {
    this.lastTickMs = Math.max(this.lastTickMs, Date.now());
    const txRows = Array.from(this.getMap(this.transactions, storeId).values())
      .map((tx) => ({
        ...tx,
        pull_at: this.transactionReceivedAt.get(tx.id) ?? tx.synced_at ?? tx.created_at,
      }))
      .filter((tx) => !cursor || tx.pull_at > cursor)
      .sort((a, b) => a.pull_at.localeCompare(b.pull_at));
    const refundRows = Array.from(this.getMap(this.refunds, storeId).values())
      .map((r) => ({ ...r, pull_at: this.refundReceivedAt.get(r.id) ?? r.created_at }))
      .filter((r) => !cursor || r.pull_at > cursor)
      .sort((a, b) => a.pull_at.localeCompare(b.pull_at));

    const txPage = pullHistoryPage(txRows);
    const refundPage = pullHistoryPage(refundRows);
    const hasMore = txPage.hasMore || refundPage.hasMore;
    const cursorCandidates = [
      txPage.hasMore ? txPage.lastAt : null,
      refundPage.hasMore ? refundPage.lastAt : null,
    ].filter((v): v is string => Boolean(v));

    const transactions = txPage.page.map(({ pull_at: _pullAt, ...tx }) => ({
      ...tx,
      sync_status: 'synced' as const,
    }));
    const transaction_items = transactions.flatMap(
      (tx) => this.transactionItems.get(tx.id) ?? [],
    );
    const transaction_payments = transactions.flatMap(
      (tx) => this.transactionPayments.get(tx.id) ?? [],
    );

    if (options?.historyOnly) {
      return {
        categories: [],
        products: [],
        bundles: [],
        members: [],
        point_ledger: [],
        credit_customers: [],
        customer_credits: [],
        credit_payments: [],
        suppliers: [],
        supplier_purchases: [],
        supplier_purchase_items: [],
        supplier_payments: [],
        supplier_returns: [],
        supplier_return_items: [],
        cashier_shifts: [],
        cash_drawer_movements: [],
        stock_opname_sessions: [],
        stock_opname_items: [],
        daily_expenses: [],
        journal_entries: [],
        audit_logs: [],
        stock_movements: [],
        transactions,
        transaction_items,
        transaction_payments,
        refunds: refundPage.page.map(({ pull_at: _pullAt, ...r }) => ({
          ...r,
          sync_status: 'synced' as const,
        })),
        settings: null,
        has_more: hasMore,
        next_cursor: cursorCandidates.length ? cursorCandidates.sort()[0] : undefined,
      };
    }

    const cats = Array.from(this.getMap(this.categories, storeId).values()).filter(
      (c) => !cursor || c.updated_at > cursor,
    );
    const prods = Array.from(this.getMap(this.products, storeId).values()).filter(
      (p) => !cursor || p.updated_at > cursor,
    );
    const bundleRows = Array.from(this.getMap(this.bundles, storeId).values()).filter(
      (b) => !cursor || b.updated_at > cursor,
    );
    const memberRows = Array.from(this.getMap(this.members, storeId).values()).filter(
      (m) => !cursor || m.updated_at > cursor,
    );
    const pointLedgerRows = Array.from(this.getMap(this.pointLedger, storeId).values())
      .filter((entry) => {
        const receivedAt = this.pointLedgerReceivedAt.get(entry.id) ?? entry.created_at;
        return !cursor || receivedAt > cursor;
      })
      .sort((a, b) => {
        const ra = this.pointLedgerReceivedAt.get(a.id) ?? a.created_at;
        const rb = this.pointLedgerReceivedAt.get(b.id) ?? b.created_at;
        return ra.localeCompare(rb);
      });
    const creditCustomerRows = Array.from(
      this.getMap(this.creditCustomers, storeId).values(),
    ).filter((c) => !cursor || c.updated_at > cursor);
    const customerCreditRows = Array.from(
      this.getMap(this.customerCredits, storeId).values(),
    ).filter((c) => !cursor || c.updated_at > cursor);
    const creditPaymentRows = Array.from(this.getMap(this.creditPayments, storeId).values())
      .filter((payment) => {
        const receivedAt = this.creditPaymentReceivedAt.get(payment.id) ?? payment.created_at;
        return !cursor || receivedAt > cursor;
      })
      .sort((a, b) => {
        const ra = this.creditPaymentReceivedAt.get(a.id) ?? a.created_at;
        const rb = this.creditPaymentReceivedAt.get(b.id) ?? b.created_at;
        return ra.localeCompare(rb);
      });
    const supplierRows = Array.from(this.getMap(this.suppliers, storeId).values()).filter(
      (supplier) => !cursor || supplier.updated_at > cursor,
    );
    const supplierPurchaseRows = Array.from(
      this.getMap(this.supplierPurchases, storeId).values(),
    ).filter((purchase) => !cursor || purchase.updated_at > cursor);
    const supplierPaymentRows = Array.from(
      this.getMap(this.supplierPayments, storeId).values(),
    )
      .filter((payment) => {
        const receivedAt = this.supplierPaymentReceivedAt.get(payment.id) ?? payment.created_at;
        return !cursor || receivedAt > cursor;
      })
      .sort((a, b) => {
        const ra = this.supplierPaymentReceivedAt.get(a.id) ?? a.created_at;
        const rb = this.supplierPaymentReceivedAt.get(b.id) ?? b.created_at;
        return ra.localeCompare(rb);
      });
    const cashierShiftRows = Array.from(
      this.getMap(this.cashierShifts, storeId).values(),
    ).filter((shift) => !cursor || shift.updated_at > cursor);
    const journalEntryRows = Array.from(
      this.getMap(this.journalEntries, storeId).values(),
    )
      .filter((entry) => {
        const receivedAt = this.journalEntryReceivedAt.get(entry.id) ?? entry.created_at;
        return !cursor || receivedAt > cursor;
      })
      .sort((a, b) => {
        const ra = this.journalEntryReceivedAt.get(a.id) ?? a.created_at;
        const rb = this.journalEntryReceivedAt.get(b.id) ?? b.created_at;
        return ra.localeCompare(rb);
      });
    const moves = Array.from(this.getMap(this.stockMovements, storeId).values()).filter((m) => {
      const receivedAt = this.stockMovementReceivedAt.get(m.id) ?? m.created_at;
      return !cursor || receivedAt > cursor;
    });
    const setting = this.settings.get(storeId) ?? null;

    const cash_drawer_movements = Array.from(
      this.getMap(this.cashDrawerMovements, storeId).values(),
    ).filter((row) => !cursor || row.created_at > cursor);
    const stock_opname_sessions = Array.from(
      this.getMap(this.stockOpnameSessions, storeId).values(),
    ).filter((row) => !cursor || row.updated_at > cursor);
    const stock_opname_items = stock_opname_sessions.flatMap(
      (session) => this.stockOpnameItems.get(session.id) ?? [],
    );
    const daily_expenses = Array.from(
      this.getMap(this.dailyExpenses, storeId).values(),
    ).filter((row) => !cursor || row.updated_at > cursor);

    return {
      categories: cats.sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      products: prods.sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      bundles: bundleRows.sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      members: memberRows
        .map((member) => ({ ...member }))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      point_ledger: pointLedgerRows.map((entry) => ({ ...entry, sync_status: 'synced' as const })),
      credit_customers: creditCustomerRows
        .map((customer) => ({ ...customer }))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      customer_credits: customerCreditRows
        .map((credit) => ({ ...credit }))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      credit_payments: creditPaymentRows.map((payment) => ({
        ...payment,
        sync_status: 'synced' as const,
      })),
      suppliers: supplierRows
        .map((supplier) => ({ ...supplier }))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      supplier_purchases: supplierPurchaseRows
        .map((purchase) => ({ ...purchase, sync_status: 'synced' as const }))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      supplier_purchase_items: supplierPurchaseRows.flatMap(
        (purchase) => this.supplierPurchaseItems.get(purchase.id) ?? [],
      ),
      supplier_payments: supplierPaymentRows.map((payment) => ({
        ...payment,
        sync_status: 'synced' as const,
      })),
      supplier_returns: Array.from(this.getMap(this.supplierReturns, storeId).values())
        .filter((ret) => {
          const recv = this.supplierReturnReceivedAt.get(ret.id) ?? ret.created_at;
          return !cursor || recv > cursor;
        })
        .map((ret) => ({ ...ret, sync_status: 'synced' as const })),
      supplier_return_items: Array.from(this.getMap(this.supplierReturns, storeId).values())
        .filter((ret) => {
          const recv = this.supplierReturnReceivedAt.get(ret.id) ?? ret.created_at;
          return !cursor || recv > cursor;
        })
        .flatMap((ret) => this.supplierReturnItems.get(ret.id) ?? []),
      cashier_shifts: cashierShiftRows
        .map((shift) => ({ ...shift, sync_status: 'synced' as const }))
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      cash_drawer_movements,
      stock_opname_sessions,
      stock_opname_items,
      daily_expenses,
      journal_entries: journalEntryRows.map((entry) => ({
        ...entry,
        sync_status: 'synced' as const,
      })),
      audit_logs: Array.from(this.getMap(this.auditLogRecords, storeId).values())
        .filter((log) => !cursor || log.created_at > cursor)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 500),
      stock_movements: moves.sort((a, b) => {
        const ra = this.stockMovementReceivedAt.get(a.id) ?? a.created_at;
        const rb = this.stockMovementReceivedAt.get(b.id) ?? b.created_at;
        return ra.localeCompare(rb);
      }),
      transactions,
      transaction_items,
      transaction_payments,
      refunds: refundPage.page.map(({ pull_at: _pullAt, ...r }) => ({
        ...r,
        sync_status: 'synced' as const,
      })),
      settings: setting && (!cursor || setting.updated_at > cursor) ? setting : null,
      has_more: hasMore,
      next_cursor: cursorCandidates.length ? cursorCandidates.sort()[0] : undefined,
    };
  }
}
