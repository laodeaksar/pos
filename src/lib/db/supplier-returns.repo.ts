import { assertRolePermission } from '@/features/auth/auth.logic';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { isValidQuantity, normalizeQuantity } from '@/lib/quantity';
import { supplierPurchaseStatusFor } from '@/lib/supplier-purchases';
import { computeSupplierReturnSplit } from '@/lib/supplier-returns';
import { productBaseUnit } from '@/lib/unit';
import { getPosDatabase, type PosDatabase } from './database';
import type {
  PaymentMethod,
  StockMovementRecord,
  SupplierReturnItemRecord,
  SupplierReturnRecord,
  UserRole,
} from './schema';

export interface SupplierReturnItemInput {
  purchaseItemId: string;
  quantity: number;
}

export interface RecordSupplierReturnInput {
  purchaseId: string;
  returnDate: string;
  items: SupplierReturnItemInput[];
  reason: string;
  note?: string | null;
  refundMethod?: PaymentMethod | null;
  actor_role?: UserRole;
  actor_id?: string;
}

export interface SupplierReturnWithItems {
  record: SupplierReturnRecord;
  items: SupplierReturnItemRecord[];
  movements: StockMovementRecord[];
}

export async function listSupplierReturnsByPurchase(
  purchaseId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierReturnRecord[]> {
  const rows = await database.supplier_returns.where('purchase_id').equals(purchaseId).toArray();
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function listSupplierReturnItemsByPurchase(
  purchaseId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierReturnItemRecord[]> {
  return database.supplier_return_items.where('purchase_id').equals(purchaseId).toArray();
}

export async function listAllSupplierReturns(
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierReturnRecord[]> {
  const rows = await database.supplier_returns.toArray();
  return rows.sort(
    (a, b) => b.return_date.localeCompare(a.return_date) || b.created_at.localeCompare(a.created_at),
  );
}

/**
 * Mencatat retur barang ke supplier secara atomik:
 * - Khusus Admin & wajib fitur `supplier_purchases` + `supplier_returns` aktif.
 * - Mengurangi stok produk lewat `stock_movements` alasan `supplier_return`.
 * - Memotong sisa utang supplier terlebih dahulu; selisih menjadi pengembalian dana.
 * - Mencatat audit log dan mengantrekan outbox sinkronisasi.
 */
export async function recordSupplierReturn(
  input: RecordSupplierReturnInput,
  database: PosDatabase = getPosDatabase(),
): Promise<SupplierReturnWithItems> {
  const session = await database.session_meta.get('current');
  const role: UserRole =
    input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  const actorId = input.actor_id ?? session?.last_user_id ?? 'admin';
  assertRolePermission(
    role,
    'suppliers:manage',
    'Hanya Admin yang dapat mencatat retur barang ke supplier.',
  );

  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'supplier_purchases')) {
    throw new Error('Fitur Pembelian Supplier belum aktif di Pengaturan > Fitur.');
  }
  if (!isFeatureEnabled(settings, 'supplier_returns')) {
    throw new Error('Fitur Retur Barang ke Supplier belum aktif di Pengaturan > Fitur.');
  }

  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new Error('Alasan retur minimal 3 karakter.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.returnDate)) {
    throw new Error('Tanggal retur tidak valid.');
  }
  const activeInputs = input.items.filter((item) => item.quantity > 0);
  if (activeInputs.length === 0) {
    throw new Error('Pilih minimal 1 barang yang diretur dengan jumlah lebih dari 0.');
  }

  const now = nowUtcIso();
  const returnId = generateId();

  return database.transaction(
    'rw',
    [
      database.supplier_purchases,
      database.supplier_purchase_items,
      database.supplier_returns,
      database.supplier_return_items,
      database.products,
      database.stock_movements,
      database.audit_logs,
      database.outbox,
      database.sync_state,
    ],
    async () => {
      const purchase = await database.supplier_purchases.get(input.purchaseId);
      if (!purchase) {
        throw new Error('Nota pembelian supplier tidak ditemukan.');
      }

      const [purchaseItems, existingReturnItems] = await Promise.all([
        database.supplier_purchase_items.where('purchase_id').equals(purchase.id).toArray(),
        database.supplier_return_items.where('purchase_id').equals(purchase.id).toArray(),
      ]);

      const purchaseItemById = new Map(purchaseItems.map((i) => [i.id, i]));
      const alreadyReturnedByItemId = new Map<string, number>();
      for (const existing of existingReturnItems) {
        alreadyReturnedByItemId.set(
          existing.purchase_item_id,
          (alreadyReturnedByItemId.get(existing.purchase_item_id) ?? 0) + existing.quantity,
        );
      }

      const returnItems: SupplierReturnItemRecord[] = [];
      const movements: StockMovementRecord[] = [];
      let totalAmount = 0;

      for (const rowInput of activeInputs) {
        const purchaseItem = purchaseItemById.get(rowInput.purchaseItemId);
        if (!purchaseItem) {
          throw new Error('Item pembelian supplier tidak ditemukan.');
        }
        const product = await database.products.get(purchaseItem.product_id);
        if (!product) {
          throw new Error(`Produk ${purchaseItem.product_name_snapshot} tidak ditemukan.`);
        }
        const baseUnit = productBaseUnit(product);
        if (!isValidQuantity(rowInput.quantity, baseUnit)) {
          throw new Error(`Jumlah retur untuk ${product.name} tidak valid.`);
        }
        const qty = normalizeQuantity(rowInput.quantity, baseUnit);
        const alreadyReturned = alreadyReturnedByItemId.get(purchaseItem.id) ?? 0;
        const maxReturnable = normalizeQuantity(
          Math.max(0, purchaseItem.quantity - alreadyReturned),
          baseUnit,
        );
        if (qty > maxReturnable) {
          throw new Error(
            `Jumlah retur ${product.name} melebihi sisa yang dapat diretur (${maxReturnable} ${baseUnit}).`,
          );
        }
        if (qty > product.stock_on_hand) {
          throw new Error(
            `Stok ${product.name} saat ini (${product.stock_on_hand} ${baseUnit}) tidak cukup untuk diretur.`,
          );
        }

        const lineTotal = Math.round(qty * purchaseItem.unit_cost);
        totalAmount += lineTotal;

        const nextStock = normalizeQuantity(product.stock_on_hand - qty, baseUnit);
        await database.products.update(product.id, {
          stock_on_hand: nextStock,
          updated_at: now,
          version: product.version + 1,
        });

        const movement: StockMovementRecord = {
          id: generateId(),
          product_id: product.id,
          delta: -qty,
          balance_after: nextStock,
          reason: 'supplier_return',
          transaction_id: null,
          purchase_id: purchase.id,
          return_id: returnId,
          actor_id: actorId,
          note: `Retur ke ${purchase.supplier_name_snapshot}: ${trimmedReason}`,
          created_at: now,
          sync_status: 'pending',
        };
        movements.push(movement);

        returnItems.push({
          id: generateId(),
          return_id: returnId,
          purchase_id: purchase.id,
          purchase_item_id: purchaseItem.id,
          product_id: product.id,
          product_name_snapshot: purchaseItem.product_name_snapshot,
          sku_snapshot: purchaseItem.sku_snapshot,
          quantity: qty,
          unit_cost: purchaseItem.unit_cost,
          line_total: lineTotal,
        });
      }

      const { debtReductionAmount, refundAmount } = computeSupplierReturnSplit(
        totalAmount,
        purchase.outstanding_amount,
      );
      if (refundAmount > 0 && !input.refundMethod) {
        throw new Error('Pilih metode pengembalian dana dari supplier untuk selisih retur.');
      }

      const nextOutstanding = Math.max(0, purchase.outstanding_amount - debtReductionAmount);
      const nextStatus = supplierPurchaseStatusFor(purchase.total_amount, nextOutstanding);

      const record: SupplierReturnRecord = {
        id: returnId,
        purchase_id: purchase.id,
        supplier_id: purchase.supplier_id,
        supplier_name_snapshot: purchase.supplier_name_snapshot,
        return_date: input.returnDate,
        total_amount: totalAmount,
        debt_reduction_amount: debtReductionAmount,
        refund_amount: refundAmount,
        refund_method: refundAmount > 0 ? (input.refundMethod ?? 'cash') : null,
        reason: trimmedReason,
        note: input.note?.trim() || null,
        created_by: actorId,
        created_at: now,
        sync_status: 'pending',
      };

      await database.supplier_returns.add(record);
      await database.supplier_return_items.bulkAdd(returnItems);
      await database.stock_movements.bulkAdd(movements);

      if (debtReductionAmount > 0) {
        await database.supplier_purchases.update(purchase.id, {
          outstanding_amount: nextOutstanding,
          status: nextStatus,
          version: purchase.version + 1,
          updated_at: now,
        });
      }

      await database.audit_logs.add({
        id: generateId(),
        action: 'supplier_return_recorded',
        actor_id: actorId,
        entity_type: 'supplier_return',
        entity_id: record.id,
        reason: `Retur ke ${purchase.supplier_name_snapshot} sebesar Rp${totalAmount.toLocaleString('id-ID')} (${trimmedReason}).`,
        metadata: {
          purchase_id: purchase.id,
          total_amount: totalAmount,
          debt_reduction_amount: debtReductionAmount,
          refund_amount: refundAmount,
          item_count: returnItems.length,
        },
        created_at: now,
        sync_enqueued: false,
        sync_status: 'pending',
      });

      await database.outbox.add({
        id: generateId(),
        entity_type: 'supplier_return',
        entity_id: record.id,
        operation: 'create',
        payload: {
          record,
          items: returnItems,
          movements,
        },
        idempotency_key: `supplier_return:create:${record.id}`,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });

      return { record, items: returnItems, movements };
    },
  );
}
