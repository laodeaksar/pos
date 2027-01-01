import { assertRolePermission } from '@/features/auth/auth.logic';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import {
  PHONE_ERROR_MESSAGE,
  isValidIndonesianPhone,
  normalizeStoredPhone,
} from '@/lib/phone';
import { supplierPurchaseStatusFor } from '@/lib/supplier-purchases';
import { getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type {
  PaymentMethod,
  ProductRecord,
  StockMovementRecord,
  SupplierPaymentRecord,
  SupplierPurchaseItemRecord,
  SupplierPurchaseRecord,
  SupplierRecord,
  UserRole,
} from './schema';

export interface SupplierInput {
  name: string;
  phone?: string | null;
  address?: string | null;
  is_active?: boolean;
  actor_role?: UserRole;
  actor_id?: string;
}

export interface SupplierPurchaseItemInput {
  productId: string;
  quantity: number;
  /** Harga beli per satuan, integer Rupiah (>= 0). */
  unitCost: number;
}

export interface SupplierPurchaseInput {
  supplierId: string;
  /** Tanggal nota `YYYY-MM-DD`. */
  purchaseDate: string;
  items: SupplierPurchaseItemInput[];
  /** Dibayar saat pembelian dicatat; sisanya menjadi utang supplier. */
  paidAmount?: number;
  /** Jatuh tempo pembayaran `YYYY-MM-DD`; kosong = tanpa tempo. */
  dueDate?: string | null;
  paymentMethod?: PaymentMethod;
  note?: string | null;
  actor_role?: UserRole;
  actor_id?: string;
}

export interface SupplierPaymentInput {
  purchaseId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  note?: string | null;
  actor_role?: UserRole;
  actor_id?: string;
}

async function resolveActor(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ role: UserRole; actorId: string }> {
  const session = await database.session_meta.get('current');
  return {
    role: input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier'),
    actorId: input.actor_id ?? session?.last_user_id ?? 'admin',
  };
}

/**
 * Seluruh fitur Pembelian Supplier khusus Admin dan hanya saat saklar
 * aktif. Selama saklar mati logika ditolak di repository (bukan hanya
 * UI disembunyikan); data supplier/pembelian lama tidak dihapus dan
 * stok/utang yang sudah tercatat tidak berubah.
 */
async function assertSupplierManageable(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ actorId: string }> {
  const { role, actorId } = await resolveActor(input, database);
  assertRolePermission(
    role,
    'suppliers:manage',
    'Hanya Admin yang dapat mengelola supplier, pembelian, dan utang supplier.',
  );
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'supplier_purchases')) {
    throw new Error('Fitur Pembelian Supplier belum aktif di Pengaturan > Fitur.');
  }
  return { actorId };
}

export async function listSuppliers(
  options?: { includeInactive?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierRecord[]> {
  const all = await database.suppliers.toArray();
  return all
    .filter((s) => s.deleted_at === null && (options?.includeInactive ? true : s.is_active))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function listSupplierPurchases(
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierPurchaseRecord[]> {
  const all = await database.supplier_purchases.toArray();
  return all.sort(
    (a, b) =>
      b.purchase_date.localeCompare(a.purchase_date) || b.created_at.localeCompare(a.created_at),
  );
}


export async function listAllSupplierPurchaseItems(
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierPurchaseItemRecord[]> {
  return database.supplier_purchase_items.toArray();
}

export async function listSupplierPaymentsForPurchase(
  purchaseId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierPaymentRecord[]> {
  const rows = await database.supplier_payments.where('purchase_id').equals(purchaseId).toArray();
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function listAllSupplierPayments(
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierPaymentRecord[]> {
  return database.supplier_payments.orderBy('created_at').toArray();
}

function validateSupplierInput(input: SupplierInput): {
  name: string;
  phone: string | null;
  address: string | null;
} {
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Nama supplier minimal 2 karakter.');
  if (name.length > 120) throw new Error('Nama supplier maksimal 120 karakter.');
  const rawPhone = input.phone?.trim() ?? '';
  if (rawPhone && !isValidIndonesianPhone(rawPhone)) {
    throw new Error(PHONE_ERROR_MESSAGE);
  }
  const phone = normalizeStoredPhone(rawPhone);
  const address = input.address?.trim() ? input.address.trim() : null;
  if (address && address.length > 250) throw new Error('Alamat supplier maksimal 250 karakter.');
  return { name, phone, address };
}

async function enqueueSupplierOutbox(
  database: PosDatabase,
  record: SupplierRecord,
  operation: 'create' | 'update' | 'delete',
  now: string,
): Promise<void> {
  const outboxId = generateId();
  const idempotencyKey = await resolveUniqueIdempotencyKey(
    database,
    `supplier:${operation}:${record.id}:v${record.version}`,
    outboxId,
  );
  await database.outbox.add({
    id: outboxId,
    entity_type: 'supplier',
    entity_id: record.id,
    operation,
    payload: { ...record },
    idempotency_key: idempotencyKey,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
}

async function refreshPendingCount(database: PosDatabase): Promise<void> {
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

export async function createSupplier(
  input: SupplierInput,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierRecord> {
  await assertSupplierManageable(input, database);
  const { name, phone, address } = validateSupplierInput(input);
  const now = nowUtcIso();
  const record: SupplierRecord = {
    id: generateId(),
    name,
    phone,
    address,
    is_active: input.is_active ?? true,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  await database.transaction(
    'rw',
    [database.suppliers, database.outbox, database.sync_state],
    async () => {
      await database.suppliers.add(record);
      await enqueueSupplierOutbox(database, record, 'create', now);
      await refreshPendingCount(database);
    },
  );
  return record;
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierRecord> {
  await assertSupplierManageable(input, database);
  const { name, phone, address } = validateSupplierInput(input);
  const now = nowUtcIso();
  let updated!: SupplierRecord;
  await database.transaction(
    'rw',
    [database.suppliers, database.outbox, database.sync_state],
    async () => {
      const current = await database.suppliers.get(id);
      if (!current || current.deleted_at !== null) throw new Error('Supplier tidak ditemukan.');
      const nextVersion = await resolveNextEntityVersion(
        database,
        'supplier',
        id,
        current.version,
      );
      updated = {
        ...current,
        name,
        phone,
        address,
        is_active: input.is_active ?? current.is_active,
        version: nextVersion,
        updated_at: now,
      };
      await database.suppliers.put(updated);
      await enqueueSupplierOutbox(database, updated, 'update', now);
      await refreshPendingCount(database);
    },
  );
  return updated;
}

export async function softDeleteSupplier(
  id: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<void> {
  await assertSupplierManageable({ actor_role: actorRole }, database);
  const now = nowUtcIso();
  await database.transaction(
    'rw',
    [database.suppliers, database.supplier_purchases, database.outbox, database.sync_state],
    async () => {
      const current = await database.suppliers.get(id);
      if (!current || current.deleted_at !== null) throw new Error('Supplier tidak ditemukan.');
      // Utang yang masih berjalan tidak boleh kehilangan kontak supplier:
      // lunasi dulu atau nonaktifkan supplier.
      const outstanding = (await database.supplier_purchases
        .where('supplier_id')
        .equals(id)
        .toArray()).reduce((sum, purchase) => sum + purchase.outstanding_amount, 0);
      if (outstanding > 0) {
        throw new Error(
          `Supplier "${current.name}" masih memiliki utang Rp${outstanding.toLocaleString('id-ID')}. Lunasi utangnya atau nonaktifkan supplier, jangan dihapus.`,
        );
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'supplier',
        id,
        current.version,
      );
      const next: SupplierRecord = {
        ...current,
        is_active: false,
        version: nextVersion,
        updated_at: now,
        deleted_at: now,
      };
      await database.suppliers.put(next);
      await enqueueSupplierOutbox(database, next, 'delete', now);
      await refreshPendingCount(database);
    },
  );
}

function assertPurchaseDate(value: string): string {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) throw new Error('Tanggal pembelian harus berformat YYYY-MM-DD.');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (
    date.getUTCFullYear() !== Number(match[1]) ||
    date.getUTCMonth() !== Number(match[2]) - 1 ||
    date.getUTCDate() !== Number(match[3])
  ) {
    throw new Error('Tanggal pembelian tidak valid.');
  }
  return trimmed;
}

/**
 * Mencatat pembelian supplier dalam satu transaksi IndexedDB: pembelian,
 * item (harga beli per item), penambahan stok + movement alasan
 * `purchase`, harga beli terakhir produk, pembayaran awal (bila ada),
 * sisa sebagai utang supplier, outbox, dan audit. Pembelian yang sudah
 * tercatat tidak dapat diubah/dihapus (lihat supplier-purchases.ts).
 */
export async function recordSupplierPurchase(
  input: SupplierPurchaseInput,
  database: PosDatabase = getPosDatabase(),
): Promise<{
  purchase: SupplierPurchaseRecord;
  items: SupplierPurchaseItemRecord[];
  movements: StockMovementRecord[];
  initialPayment: SupplierPaymentRecord | null;
}> {
  const { actorId } = await assertSupplierManageable(input, database);
  const purchaseDate = assertPurchaseDate(input.purchaseDate);
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Pembelian supplier wajib memiliki minimal satu item produk.');
  }
  const paidAmount = input.paidAmount ?? 0;
  if (!Number.isSafeInteger(paidAmount) || paidAmount < 0) {
    throw new Error('Nominal dibayar harus bilangan bulat Rupiah dan tidak boleh negatif.');
  }
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note && note.length > 400) throw new Error('Catatan pembelian maksimal 400 karakter.');

  const now = nowUtcIso();
  let result!: {
    purchase: SupplierPurchaseRecord;
    items: SupplierPurchaseItemRecord[];
    movements: StockMovementRecord[];
    initialPayment: SupplierPaymentRecord | null;
  };

  await database.transaction(
    'rw',
    [
      database.suppliers,
      database.products,
      database.stock_movements,
      database.supplier_purchases,
      database.supplier_purchase_items,
      database.supplier_payments,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const supplier = await database.suppliers.get(input.supplierId);
      if (!supplier || supplier.deleted_at !== null) {
        throw new Error('Supplier tidak ditemukan.');
      }
      if (!supplier.is_active) {
        throw new Error(`Supplier "${supplier.name}" nonaktif; aktifkan dulu untuk mencatat pembelian.`);
      }

      const uniqueProductIds = Array.from(new Set(input.items.map((line) => line.productId)));
      const fetchedProducts = await database.products.bulkGet(uniqueProductIds);
      const productById = new Map<string, ProductRecord>();
      for (const product of fetchedProducts) {
        if (product) productById.set(product.id, product);
      }

      const purchaseId = generateId();
      const items: SupplierPurchaseItemRecord[] = [];
      const qtyByProduct = new Map<string, number>();
      const lastCostByProduct = new Map<string, number>();
      let totalAmount = 0;
      for (const line of input.items) {
        if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
          throw new Error('Jumlah item pembelian harus lebih dari 0.');
        }
        if (!Number.isSafeInteger(line.unitCost) || line.unitCost < 0) {
          throw new Error('Harga beli item harus bilangan bulat Rupiah dan tidak boleh negatif.');
        }
        const product = productById.get(line.productId);
        if (!product || product.deleted_at !== null) {
          throw new Error('Produk item pembelian tidak ditemukan.');
        }
        const lineTotal = Math.round(line.quantity * line.unitCost);
        if (!Number.isSafeInteger(lineTotal)) {
          throw new Error('Total item pembelian terlalu besar.');
        }
        totalAmount += lineTotal;
        if (!Number.isSafeInteger(totalAmount)) {
          throw new Error('Total pembelian terlalu besar.');
        }
        items.push({
          id: generateId(),
          purchase_id: purchaseId,
          product_id: product.id,
          product_name_snapshot: product.name,
          sku_snapshot: product.sku,
          quantity: line.quantity,
          unit_cost: line.unitCost,
          line_total: lineTotal,
        });
        qtyByProduct.set(product.id, (qtyByProduct.get(product.id) ?? 0) + line.quantity);
        lastCostByProduct.set(product.id, line.unitCost);
      }
      if (paidAmount > totalAmount) {
        throw new Error(
          `Nominal dibayar melebihi total pembelian Rp${totalAmount.toLocaleString('id-ID')}.`,
        );
      }
      const outstandingAmount = totalAmount - paidAmount;

      const purchase: SupplierPurchaseRecord = {
        id: purchaseId,
        supplier_id: supplier.id,
        supplier_name_snapshot: supplier.name,
        purchase_date: purchaseDate,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        outstanding_amount: outstandingAmount,
        status: supplierPurchaseStatusFor(totalAmount, outstandingAmount),
        due_date: outstandingAmount > 0 ? (input.dueDate ?? null) : null,
        note,
        created_by: actorId,
        version: 1,
        created_at: now,
        updated_at: now,
        sync_status: 'pending',
      };

      const movements: StockMovementRecord[] = [];
      const productsToUpdate: ProductRecord[] = [];
      for (const [productId, quantity] of qtyByProduct.entries()) {
        const product = productById.get(productId);
        if (!product) throw new Error('Produk item pembelian tidak ditemukan.');
        const balanceAfter = Math.round((product.stock_on_hand + quantity) * 1000) / 1000;
        movements.push({
          id: generateId(),
          product_id: productId,
          delta: quantity,
          balance_after: balanceAfter,
          reason: 'purchase',
          transaction_id: null,
          purchase_id: purchaseId,
          actor_id: actorId,
          note: `Pembelian dari ${supplier.name}`,
          created_at: now,
          sync_status: 'pending',
        });
        // Stok dan harga beli terakhir berubah tanpa menaikkan version
        // produk (seperti penyesuaian stok manual): perubahan stok
        // tersinkron lewat movement pembelian, harga beli lewat RPC
        // pembelian; edit produk biasa tidak menimpa harga beli.
        productsToUpdate.push({
          ...product,
          stock_on_hand: balanceAfter,
          last_purchase_cost: lastCostByProduct.get(productId) ?? product.last_purchase_cost ?? null,
          updated_at: now,
        });
      }
      if (productsToUpdate.length > 0) {
        await database.products.bulkPut(productsToUpdate);
      }

      const initialPayment: SupplierPaymentRecord | null =
        paidAmount > 0
          ? {
              id: generateId(),
              purchase_id: purchaseId,
              supplier_id: supplier.id,
              kind: 'initial',
              amount: paidAmount,
              outstanding_after: outstandingAmount,
              payment_method: input.paymentMethod ?? 'cash',
              actor_id: actorId,
              note: 'Pembayaran saat pembelian dicatat',
              created_at: now,
              sync_status: 'pending',
            }
          : null;

      await database.supplier_purchases.add(purchase);
      await database.supplier_purchase_items.bulkAdd(items);
      await database.stock_movements.bulkAdd(movements);
      if (initialPayment) await database.supplier_payments.add(initialPayment);

      await database.outbox.add({
        id: generateId(),
        entity_type: 'supplier_purchase',
        entity_id: purchaseId,
        operation: 'create',
        payload: {
          purchase: { ...purchase },
          items: items.map((item) => ({ ...item })),
          stock_movements: movements.map((movement) => ({ ...movement })),
          initial_payment: initialPayment ? { ...initialPayment } : null,
        },
        idempotency_key: `supplier_purchase:create:${purchaseId}`,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'supplier_purchase_recorded',
        actor_id: actorId,
        entity_type: 'supplier_purchase',
        entity_id: purchaseId,
        reason: `Pembelian dari ${supplier.name} tanggal ${purchaseDate}`,
        metadata: {
          supplier_id: supplier.id,
          total_amount: totalAmount,
          paid_amount: paidAmount,
          outstanding_amount: outstandingAmount,
          item_count: items.length,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
      result = { purchase, items, movements, initialPayment };
    },
  );
  return result;
}

/**
 * Pembayaran cicilan utang supplier khusus Admin, append-only.
 * Pembayaran melebihi sisa ditolak; sisa nol berarti lunas.
 */
export async function recordSupplierPayment(
  input: SupplierPaymentInput,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierPaymentRecord> {
  const { actorId } = await assertSupplierManageable(input, database);
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error('Nominal pembayaran utang supplier harus bilangan bulat lebih dari 0.');
  }
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note && note.length > 400) throw new Error('Catatan pembayaran maksimal 400 karakter.');
  const now = nowUtcIso();
  let saved!: SupplierPaymentRecord;
  await database.transaction(
    'rw',
    [
      database.supplier_purchases,
      database.supplier_payments,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const purchase = await database.supplier_purchases.get(input.purchaseId);
      if (!purchase) throw new Error('Pembelian supplier tidak ditemukan.');
      if (purchase.outstanding_amount <= 0) {
        throw new Error('Utang supplier ini sudah lunas.');
      }
      if (input.amount > purchase.outstanding_amount) {
        throw new Error(
          `Pembayaran melebihi sisa utang supplier. Sisa utang ${purchase.supplier_name_snapshot} adalah Rp${purchase.outstanding_amount.toLocaleString('id-ID')}.`,
        );
      }
      const outstandingAfter = purchase.outstanding_amount - input.amount;
      saved = {
        id: generateId(),
        purchase_id: purchase.id,
        supplier_id: purchase.supplier_id,
        kind: 'installment',
        amount: input.amount,
        outstanding_after: outstandingAfter,
        payment_method: input.paymentMethod,
        actor_id: actorId,
        note,
        created_at: now,
        sync_status: 'pending',
      };
      await database.supplier_payments.add(saved);
      // Sisa berubah tanpa menaikkan version definisi pembelian
      // (pembelian tidak dapat diubah; version tetap 1).
      await database.supplier_purchases.update(purchase.id, {
        paid_amount: purchase.paid_amount + input.amount,
        outstanding_amount: outstandingAfter,
        status: supplierPurchaseStatusFor(purchase.total_amount, outstandingAfter),
        updated_at: now,
      });
      await database.outbox.add({
        id: generateId(),
        entity_type: 'supplier_payment',
        entity_id: saved.id,
        operation: 'create',
        payload: { ...saved },
        idempotency_key: saved.id,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'supplier_payment',
        actor_id: actorId,
        entity_type: 'supplier_purchase',
        entity_id: purchase.id,
        reason: `Pembayaran utang supplier ${purchase.supplier_name_snapshot}`,
        metadata: {
          payment_id: saved.id,
          amount: input.amount,
          outstanding_after: outstandingAfter,
          payment_method: input.paymentMethod,
        },
        created_at: now,
      });
      await refreshPendingCount(database);
    },
  );
  return saved;
}
