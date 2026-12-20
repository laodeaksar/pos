import { evaluateOfflineSession } from '@/features/auth/auth.logic';
import { generateId, generateReceiptNumber, getOrCreateDeviceId, nowUtcIso } from '@/lib/ids';
import {
  calculateCartTotals,
  calculateCashChange,
  type DiscountType,
} from '@/lib/money';
import {
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  getPosDatabase,
  type PosDatabase,
} from './database';
import type {
  PaymentMethod,
  ProductRecord,
  RefundRecord,
  StockMovementRecord,
  StoreSettingsRecord,
  SyncStateRecord,
  TransactionItemRecord,
  TransactionRecord,
} from './schema';

export interface CheckoutItemInput {
  productId: string;
  quantity: number;
  discountType?: DiscountType;
  discountValue?: number;
}

export interface CompleteOfflineTransactionInput {
  items: CheckoutItemInput[];
  transactionDiscountType?: DiscountType;
  transactionDiscountValue?: number;
  discountReason?: string;
  discountAuthorizedByAdmin?: boolean;
  stockOverrideApproved?: boolean;
  stockOverrideReason?: string;
  paymentMethod: PaymentMethod;
  amountReceived?: number;
  paymentProofChecked?: boolean;
  paymentReference?: string;
  cashierId?: string;
  deviceId?: string;
}

export interface CompletedTransactionDetail {
  transaction: TransactionRecord;
  items: TransactionItemRecord[];
  movements: StockMovementRecord[];
  refunds?: RefundRecord[];
}

export async function completeOfflineTransaction(
  input: CompleteOfflineTransactionInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CompletedTransactionDetail> {
  if (!input.items.length) {
    throw new Error('Keranjang masih kosong. Tambahkan produk terlebih dahulu.');
  }

  const hasAnyDiscount =
    (input.transactionDiscountType &&
      input.transactionDiscountType !== 'none' &&
      (input.transactionDiscountValue ?? 0) > 0) ||
    input.items.some(
      (i) => i.discountType && i.discountType !== 'none' && (i.discountValue ?? 0) > 0,
    );

  if (hasAnyDiscount && !input.discountAuthorizedByAdmin) {
    throw new Error('Diskon hanya dapat diberikan oleh Admin atau dengan PIN Admin.');
  }

  if (input.paymentMethod === 'bank_transfer_manual' || input.paymentMethod === 'qris_manual') {
    if (!input.paymentProofChecked) {
      throw new Error('Pastikan bukti pembayaran manual sudah diperiksa dan dicentang lunas.');
    }
  }

  const deviceId = input.deviceId ?? getOrCreateDeviceId();
  const now = nowUtcIso();
  const transactionId = generateId();
  const receiptNumber = generateReceiptNumber(deviceId, new Date(now));

  let savedTransaction!: TransactionRecord;
  let savedItems: TransactionItemRecord[] = [];
  let savedMovements: StockMovementRecord[] = [];

  try {
    await database.transaction(
      'rw',
      [
        database.products,
        database.settings,
        database.session_meta,
        database.transactions,
        database.transaction_items,
        database.stock_movements,
        database.outbox,
        database.audit_logs,
        database.cart_draft,
        database.sync_state,
      ],
      async () => {
        const session = await database.session_meta.get('current');
        if (!session || session.is_authenticated === false) {
          throw new Error('Silakan masuk terlebih dahulu untuk mulai menggunakan layar kasir.');
        }
        {
          const sessionEval = evaluateOfflineSession(session);
          if (!sessionEval.canCreateTransactions) {
            throw new Error(
              sessionEval.message ??
                'Masa sesi offline telah berakhir. Silakan login ulang saat online sebelum membuat transaksi baru.',
            );
          }
        }

        const cashierId = input.cashierId ?? session?.last_user_id ?? DEFAULT_LOCAL_CASHIER_ID;
        const settings = await database.settings.get('default');
        const taxEnabled = settings?.tax_enabled ?? false;
        const taxRatePercent = settings?.tax_rate_percent ?? 0;

        // Gabungkan kuantitas per productId untuk validasi stok yang akurat
        const totalQtyByProduct = new Map<string, number>();
        for (const item of input.items) {
          if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
            throw new Error('Jumlah item harus minimal 1.');
          }
          totalQtyByProduct.set(
            item.productId,
            (totalQtyByProduct.get(item.productId) ?? 0) + item.quantity,
          );
        }

        const loadedProducts = new Map<string, ProductRecord>();
        const insufficientList: string[] = [];

        for (const [productId, requestedQty] of totalQtyByProduct.entries()) {
          const product = await database.products.get(productId);
          if (!product || product.deleted_at !== null || !product.is_active) {
            throw new Error('Ada produk di keranjang yang sudah tidak tersedia atau dinonaktifkan.');
          }
          loadedProducts.set(productId, product);
          if (requestedQty > product.stock_on_hand) {
            insufficientList.push(
              `${product.name} (stok ${product.stock_on_hand}, diminta ${requestedQty})`,
            );
          }
        }

        const isStockOverrideUsed = insufficientList.length > 0;
        if (isStockOverrideUsed) {
          if (!input.stockOverrideApproved || !input.stockOverrideReason?.trim()) {
            throw new Error(
              `Stok tidak cukup untuk: ${insufficientList.join(', ')}. Diperlukan PIN Admin dan alasan pengecualian stok.`,
            );
          }
        }

        const totals = calculateCartTotals({
          items: input.items.map((item) => {
            const prod = loadedProducts.get(item.productId)!;
            return {
              unitPrice: prod.price,
              quantity: item.quantity,
              discountType: item.discountType,
              discountValue: item.discountValue,
            };
          }),
          transactionDiscountType: input.transactionDiscountType,
          transactionDiscountValue: input.transactionDiscountValue,
          taxEnabled,
          taxRatePercent,
        });

        let amountReceived = totals.grandTotal;
        let changeAmount = 0;

        if (input.paymentMethod === 'cash') {
          if (input.amountReceived === undefined) {
            throw new Error('Masukkan nominal uang diterima untuk pembayaran tunai.');
          }
          amountReceived = input.amountReceived;
          changeAmount = calculateCashChange(totals.grandTotal, amountReceived);
        }

        savedTransaction = {
          id: transactionId,
          receipt_number: receiptNumber,
          cashier_id: cashierId,
          device_id: deviceId,
          status: 'completed',
          subtotal: totals.grossSubtotal,
          discount_total: totals.discountTotal,
          tax_total: totals.taxTotal,
          grand_total: totals.grandTotal,
          payment_method: input.paymentMethod,
          amount_received: amountReceived,
          change_amount: changeAmount,
          payment_reference: input.paymentReference?.trim() || null,
          sync_status: 'pending',
          created_at: now,
          synced_at: null,
        };

        savedItems = input.items.map((item, idx) => {
          const prod = loadedProducts.get(item.productId)!;
          const lineCalc = totals.lineResults[idx]!;
          return {
            id: generateId(),
            transaction_id: transactionId,
            product_id: prod.id,
            product_name_snapshot: prod.name,
            sku_snapshot: prod.sku,
            unit_price_snapshot: prod.price,
            quantity: item.quantity,
            discount_amount: lineCalc.discountAmount,
            line_total: lineCalc.lineTotal,
          };
        });

        savedMovements = [];
        for (const [productId, requestedQty] of totalQtyByProduct.entries()) {
          const prod = loadedProducts.get(productId)!;
          const nextStock = prod.stock_on_hand - requestedQty;
          const usedOverrideForThisProduct = nextStock < 0;

          await database.products.update(productId, {
            stock_on_hand: nextStock,
            updated_at: now,
          });

          const movement: StockMovementRecord = {
            id: generateId(),
            product_id: productId,
            delta: -requestedQty,
            balance_after: nextStock,
            reason: usedOverrideForThisProduct ? 'override_sale' : 'sale',
            transaction_id: transactionId,
            actor_id: usedOverrideForThisProduct ? DEFAULT_LOCAL_ADMIN_ID : cashierId,
            note: usedOverrideForThisProduct
              ? `Override stok: ${input.stockOverrideReason?.trim()}`
              : `Penjualan ${receiptNumber}`,
            created_at: now,
            sync_status: 'pending',
          };
          savedMovements.push(movement);
        }

        await database.transactions.add(savedTransaction);
        await database.transaction_items.bulkAdd(savedItems);
        await database.stock_movements.bulkAdd(savedMovements);

        if (hasAnyDiscount) {
          await database.audit_logs.add({
            id: generateId(),
            action: 'discount_applied',
            actor_id: DEFAULT_LOCAL_ADMIN_ID,
            entity_type: 'transaction',
            entity_id: transactionId,
            reason: input.discountReason?.trim() || 'Diskon disetujui Admin',
            metadata: {
              discount_total: totals.discountTotal,
              receipt_number: receiptNumber,
            },
            created_at: now,
          });
        }

        if (isStockOverrideUsed) {
          await database.audit_logs.add({
            id: generateId(),
            action: 'stock_override',
            actor_id: DEFAULT_LOCAL_ADMIN_ID,
            entity_type: 'transaction',
            entity_id: transactionId,
            reason: input.stockOverrideReason!.trim(),
            metadata: {
              affected_products: insufficientList,
              receipt_number: receiptNumber,
            },
            created_at: now,
          });
        }

        await database.outbox.add({
          id: generateId(),
          entity_type: 'transaction',
          entity_id: transactionId,
          operation: 'create',
          payload: {
            transaction: savedTransaction,
            items: savedItems,
            stock_movements: savedMovements,
          },
          idempotency_key: transactionId,
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: now,
          status: 'pending',
        });

        await database.cart_draft.delete('active');

        const pendingCount = await database.outbox.where('status').equals('pending').count();
        await database.sync_state.update('current', { pending_count: pendingCount });
      },
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'QuotaExceededError') {
        throw new Error(
          'Penyimpanan perangkat hampir penuh sehingga transaksi tidak dapat disimpan. Hubungi Admin untuk membuat cadangan data.',
        );
      }
      throw error;
    }
    throw new Error('Gagal menyimpan transaksi lokal. Transaksi dibatalkan agar data tetap aman.');
  }

  return {
    transaction: savedTransaction,
    items: savedItems,
    movements: savedMovements,
    refunds: [],
  };
}

export async function getTransactionDetail(
  transactionId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<CompletedTransactionDetail | null> {
  const transaction = await database.transactions.get(transactionId);
  if (!transaction) return null;
  const [items, movements, refundsRaw] = await Promise.all([
    database.transaction_items.where('transaction_id').equals(transactionId).toArray(),
    database.stock_movements.where('transaction_id').equals(transactionId).toArray(),
    database.refunds.where('transaction_id').equals(transactionId).toArray(),
  ]);
  const refunds = refundsRaw.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return { transaction, items, movements, refunds };
}

export async function listRecentTransactions(
  limit = 20,
  database: PosDatabase = getPosDatabase(),
): Promise<TransactionRecord[]> {
  const rows = await database.transactions.orderBy('created_at').reverse().limit(limit).toArray();
  return rows;
}

export async function getStoreSettings(
  database: PosDatabase = getPosDatabase(),
): Promise<StoreSettingsRecord | undefined> {
  return database.settings.get('default');
}

export async function getSyncStateSummary(
  database: PosDatabase = getPosDatabase(),
): Promise<SyncStateRecord> {
  const allOutbox = await database.outbox.toArray();
  const pendingCount = allOutbox.filter((item) => item.status !== 'done').length;
  const existing = await database.sync_state.get('current');
  return {
    id: 'current',
    last_synced_at: existing?.last_synced_at ?? null,
    server_cursor: existing?.server_cursor ?? null,
    pending_count: pendingCount,
    last_error: existing?.last_error ?? null,
  };
}

export interface LocalHistorySnapshot {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: import('./schema').RefundRecord[];
}

export async function listLocalHistorySnapshot(
  database: PosDatabase = getPosDatabase(),
): Promise<LocalHistorySnapshot> {
  const [transactions, items, refunds] = await Promise.all([
    database.transactions.orderBy('created_at').reverse().toArray(),
    database.transaction_items.toArray(),
    database.refunds.orderBy('created_at').reverse().toArray(),
  ]);
  return { transactions, items, refunds };
}
