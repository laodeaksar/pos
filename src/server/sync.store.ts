import type {
  CategoryRecord,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StoreSettingsRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import type { SyncPullChanges } from '@/features/sync/sync.types';
import { getSupabaseServerConfig, type SupabaseServerConfig } from './supabase.server';

export interface SyncPersistenceStore {
  hasReceipt(storeId: string, idempotencyKey: string): Promise<boolean>;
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
  upsertProduct(storeId: string, product: ProductRecord): Promise<void>;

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
    movements: StockMovementRecord[];
  }): Promise<'accepted' | 'duplicate' | 'conflict'>;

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
  }): Promise<'accepted' | 'duplicate' | 'conflict'>;

  pullChangesSince(storeId: string, cursor: string | null): Promise<SyncPullChanges>;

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

  async getProduct(storeId: string, id: string): Promise<ProductRecord | null> {
    const rows = await this.getJson<ProductRecord[]>(
      `products?store_id=eq.${encodeURIComponent(storeId)}&id=eq.${encodeURIComponent(id)}&select=id,sku,barcode,name,category_id,price,stock_on_hand,low_stock_threshold,is_active,version,created_at,updated_at,deleted_at&limit=1`,
    );
    return rows[0] ?? null;
  }

  async upsertProduct(storeId: string, product: ProductRecord): Promise<void> {
    await this.postJson(
      'products',
      { ...product, store_id: storeId },
      'resolution=merge-duplicates,return=minimal',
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
        receipt_width_mm: 58;
        default_low_stock_threshold: number;
        version: number;
        updated_at: string;
      }>
    >(
      `stores?id=eq.${encodeURIComponent(storeId)}&select=name,address,phone,receipt_footer,tax_enabled,tax_rate_percent,receipt_width_mm,default_low_stock_threshold,version,updated_at&limit=1`,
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
      default_low_stock_threshold: settings.default_low_stock_threshold,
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
    movements: StockMovementRecord[];
  }): Promise<'accepted' | 'duplicate' | 'conflict'> {
    const { storeId, transaction, items, movements } = input;
    return (await this.callRpc('save_transaction_atomic', {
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
        actor_id: m.actor_id,
        note: m.note,
        created_at: m.created_at,
      })),
    })) as 'accepted' | 'duplicate' | 'conflict';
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
        actor_id: m.actor_id,
        note: m.note,
        created_at: m.created_at,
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

  async pullChangesSince(storeId: string, cursor: string | null): Promise<SyncPullChanges> {
    const storeFilter = `store_id=eq.${encodeURIComponent(storeId)}`;
    const updatedFilter = cursor ? `&updated_at=gt.${encodeURIComponent(cursor)}` : '';
    const syncedFilter = cursor ? `&synced_at=gt.${encodeURIComponent(cursor)}` : '';

    const [categories, products, rawMovements, settings] = await Promise.all([
      this.getJson<CategoryRecord[]>(
        `categories?${storeFilter}${updatedFilter}&select=id,name,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
      ),
      this.getJson<ProductRecord[]>(
        `products?${storeFilter}${updatedFilter}&select=id,sku,barcode,name,category_id,price,stock_on_hand,low_stock_threshold,is_active,version,created_at,updated_at,deleted_at&order=updated_at.asc`,
      ),
      this.getJson<Array<Omit<StockMovementRecord, 'sync_status'>>>(
        `stock_movements?${storeFilter}${syncedFilter}&select=id,product_id,delta,balance_after,reason,transaction_id,actor_id,note,created_at&order=synced_at.asc`,
      ),
      this.getSettings(storeId),
    ]);

    const stock_movements: StockMovementRecord[] = rawMovements.map((m) => ({
      ...m,
      sync_status: 'synced',
    }));

    return {
      categories,
      products: products.map((p) => ({ ...p, price: Number(p.price) })),
      stock_movements,
      settings: settings && (!cursor || settings.updated_at > cursor) ? settings : null,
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
  public readonly settings = new Map<string, StoreSettingsRecord>();
  public readonly stockMovements = new Map<string, Map<string, StockMovementRecord>>();
  public readonly stockMovementReceivedAt = new Map<string, string>();
  public readonly transactions = new Map<string, Map<string, TransactionRecord>>();
  public readonly transactionItems = new Map<string, TransactionItemRecord[]>();
  public readonly refunds = new Map<string, Map<string, RefundRecord>>();
  public readonly auditLogs: Array<Record<string, unknown>> = [];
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

  async upsertProduct(storeId: string, product: ProductRecord): Promise<void> {
    this.getMap(this.products, storeId).set(product.id, { ...product });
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
    movements: StockMovementRecord[];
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

    const txMap = this.getMap(this.transactions, input.storeId);
    const alreadyExisted = txMap.has(input.transaction.id);
    if (!alreadyExisted) {
      txMap.set(input.transaction.id, {
        ...input.transaction,
        sync_status: 'synced',
        synced_at: new Date().toISOString(),
      });
      this.transactionItems.set(input.transaction.id, [...input.items]);
    }
    for (const m of input.movements) {
      await this.appendStockMovement(input.storeId, m);
    }
    await this.recordReceiptWithHash(input.storeId, input.idempotencyKey, input.payloadHash);
    return alreadyExisted ? 'duplicate' : 'accepted';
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
    }
    txMap.set(input.transactionId, { ...existingTx, status: input.transactionStatus });
    for (const m of input.movements) {
      await this.appendStockMovement(input.storeId, m);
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

  async pullChangesSince(storeId: string, cursor: string | null): Promise<SyncPullChanges> {
    this.lastTickMs = Math.max(this.lastTickMs, Date.now());
    const cats = Array.from(this.getMap(this.categories, storeId).values()).filter(
      (c) => !cursor || c.updated_at > cursor,
    );
    const prods = Array.from(this.getMap(this.products, storeId).values()).filter(
      (p) => !cursor || p.updated_at > cursor,
    );
    const moves = Array.from(this.getMap(this.stockMovements, storeId).values()).filter((m) => {
      const receivedAt = this.stockMovementReceivedAt.get(m.id) ?? m.created_at;
      return !cursor || receivedAt > cursor;
    });
    const setting = this.settings.get(storeId) ?? null;

    return {
      categories: cats.sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      products: prods.sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
      stock_movements: moves.sort((a, b) => {
        const ra = this.stockMovementReceivedAt.get(a.id) ?? a.created_at;
        const rb = this.stockMovementReceivedAt.get(b.id) ?? b.created_at;
        return ra.localeCompare(rb);
      }),
      settings: setting && (!cursor || setting.updated_at > cursor) ? setting : null,
    };
  }
}
