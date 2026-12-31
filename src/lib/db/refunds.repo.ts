import { assertRolePermission } from '@/features/auth/auth.logic';
import { generateId, nowUtcIso } from '@/lib/ids';
import { allocateSplitRefundByMethod, type SplitRefundAllocation } from '@/features/pos/split-payment.logic';
import { computeRefundCreditAdjustment, creditStatusFor } from '@/lib/customer-credit';
import { computeRefundPointAdjustment } from '@/lib/loyalty';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import type {
  CreditPaymentRecord,
  PointLedgerRecord,
  RefundItemRecord,
  RefundRecord,
  StockMovementRecord,
  TransactionItemRecord,
  TransactionRecord,
  TransactionStatus,
  UserRole,
} from './schema';

export interface RefundItemRequest {
  transactionItemId: string;
  quantity: number;
}

export interface CreateOfflineRefundInput {
  transactionId: string;
  items: RefundItemRequest[];
  reason: string;
  adminPinVerified: boolean;
  adminId?: string;
  actorRole?: UserRole;
}

export interface RefundPreviewItem {
  transactionItemId: string;
  productId: string;
  productName: string;
  sku: string;
  soldQty: number;
  alreadyRefundedQty: number;
  remainingQty: number;
  requestedQty: number;
  refundAmount: number;
}

export interface RefundPreviewResult {
  items: RefundPreviewItem[];
  alreadyRefundedTotal: number;
  remainingRefundableTotal: number;
  requestedTotalQty: number;
  refundTotal: number;
  willBeFullRefund: boolean;
}

export interface CreatedRefundResult {
  refund: RefundRecord;
  updatedTransaction: TransactionRecord;
  movements: StockMovementRecord[];
  pointEntries?: PointLedgerRecord[];
  creditAdjustments?: CreditPaymentRecord[];
  refundByMethod?: SplitRefundAllocation[];
}

/**
 * Fungsi murni untuk menghitung sisa item yang dapat direfund dan nominal Rupiah bulatnya.
 * Menjamin total seluruh refund tidak pernah melebihi `transaction.grand_total`.
 */
export function computeRefundPreview(
  transaction: TransactionRecord,
  txItems: TransactionItemRecord[],
  existingRefunds: RefundRecord[],
  requestedQtyByItemId: Record<string, number>,
): RefundPreviewResult {
  const refundedQtyMap = new Map<string, number>();
  let alreadyRefundedTotal = 0;

  for (const r of existingRefunds) {
    alreadyRefundedTotal += Math.max(0, Math.trunc(r.refund_total));
    if (r.items && r.items.length > 0) {
      for (const item of r.items) {
        refundedQtyMap.set(
          item.transaction_item_id,
          (refundedQtyMap.get(item.transaction_item_id) ?? 0) + item.quantity,
        );
      }
    }
  }

  const remainingRefundableTotal = Math.max(0, transaction.grand_total - alreadyRefundedTotal);
  const totalLineNetSum = txItems.reduce((acc, item) => acc + Math.max(0, item.line_total), 0);

  let requestedTotalQty = 0;
  let totalRemainingAfterRequest = 0;

  const draftItems = txItems.map((item) => {
    const alreadyRefundedQty = Math.min(item.quantity, refundedQtyMap.get(item.id) ?? 0);
    const remainingQty = Math.max(0, item.quantity - alreadyRefundedQty);
    const rawRequested = requestedQtyByItemId[item.id] ?? 0;
    const requestedQty =
      Number.isFinite(rawRequested) && rawRequested > 0
        ? Math.round(Math.max(0, Math.min(remainingQty, rawRequested)) * 1000) / 1000
        : 0;

    requestedTotalQty += requestedQty;
    totalRemainingAfterRequest += remainingQty - requestedQty;

    // Hitung nominal proporsional terhadap grand_total transaksi (mengakomodasi diskon/pajak transaksi)
    let rawItemRefund = 0;
    if (requestedQty > 0 && item.quantity > 0) {
      const baseLineShare = (item.line_total * requestedQty) / item.quantity;
      if (totalLineNetSum > 0 && totalLineNetSum !== transaction.grand_total) {
        rawItemRefund = Math.round((baseLineShare * transaction.grand_total) / totalLineNetSum);
      } else {
        rawItemRefund = Math.round(baseLineShare);
      }
    }

    return {
      transactionItemId: item.id,
      productId: item.product_id,
      productName: item.product_name_snapshot,
      sku: item.sku_snapshot,
      soldQty: item.quantity,
      alreadyRefundedQty,
      remainingQty,
      requestedQty,
      refundAmount: Math.max(0, rawItemRefund),
    };
  });

  const willBeFullRefund = requestedTotalQty > 0 && totalRemainingAfterRequest === 0;

  let refundTotal = draftItems.reduce((acc, item) => acc + item.refundAmount, 0);

  if (willBeFullRefund) {
    // Jika seluruh sisa item direfund, paskan ke exact remainingRefundableTotal agar tidak ada selisih pembulatan 1 Rupiah
    const diff = remainingRefundableTotal - refundTotal;
    if (diff !== 0) {
      const lastRequested = [...draftItems].reverse().find((i) => i.requestedQty > 0);
      if (lastRequested) {
        lastRequested.refundAmount = Math.max(0, lastRequested.refundAmount + diff);
      }
    }
    refundTotal = remainingRefundableTotal;
  } else if (refundTotal > remainingRefundableTotal) {
    const excess = refundTotal - remainingRefundableTotal;
    const lastRequested = [...draftItems].reverse().find((i) => i.requestedQty > 0);
    if (lastRequested) {
      lastRequested.refundAmount = Math.max(0, lastRequested.refundAmount - excess);
    }
    refundTotal = remainingRefundableTotal;
  }

  return {
    items: draftItems,
    alreadyRefundedTotal,
    remainingRefundableTotal,
    requestedTotalQty,
    refundTotal,
    willBeFullRefund,
  };
}

/**
 * Mencatat refund secara atomik ke IndexedDB:
 * - Hanya Admin (verifikasi PIN Admin) & wajib alasan.
 * - Transaksi asli TIDAK pernah diedit nilainya atau dihapus; hanya statusnya diperbarui.
 * - Menambah stok produk kembali melalui `stock_movements` baru (reason = 'refund').
 * - Mencatat `refunds`, `outbox`, `audit_logs`, dan memperbarui `sync_state.pending_count`.
 */
export async function createOfflineRefund(
  input: CreateOfflineRefundInput,
  database: PosDatabase = getPosDatabase(),
): Promise<CreatedRefundResult> {
  const session = await database.session_meta.get('current');
  const effectiveRole: UserRole = input.actorRole ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    effectiveRole,
    'transactions:refund',
    'Akses ditolak: refund transaksi hanya dapat dilakukan oleh akun Admin.',
  );

  if (!input.adminPinVerified) {
    throw new Error('Refund hanya dapat dilakukan oleh Admin dengan verifikasi PIN Admin.');
  }

  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new Error('Alasan refund wajib diisi (minimal 3 karakter).');
  }

  const requestedQtyMap: Record<string, number> = {};
  for (const item of input.items) {
    if (!Number.isFinite(item.quantity) || item.quantity < 0) {
      throw new Error('Jumlah barang yang direfund harus berupa angka yang valid.');
    }
    if (item.quantity > 0) {
      requestedQtyMap[item.transactionItemId] =
        (requestedQtyMap[item.transactionItemId] ?? 0) + item.quantity;
    }
  }

  if (Object.keys(requestedQtyMap).length === 0) {
    throw new Error('Pilih minimal 1 item untuk direfund.');
  }

  const now = nowUtcIso();
  const refundId = generateId();
  const adminId = input.adminId ?? DEFAULT_LOCAL_ADMIN_ID;

  let savedRefund!: RefundRecord;
  let updatedTransaction!: TransactionRecord;
  let savedMovements: StockMovementRecord[] = [];
  let savedPointEntries: PointLedgerRecord[] = [];
  let savedCreditAdjustments: CreditPaymentRecord[] = [];
  let refundByMethod: SplitRefundAllocation[] = [];

  await database.transaction(
    'rw',
    [
      database.transactions,
      database.transaction_items,
      database.transaction_payments,
      database.refunds,
      database.products,
      database.members,
      database.point_ledger,
      database.customer_credits,
      database.credit_payments,
      database.stock_movements,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const transaction = await database.transactions.get(input.transactionId);
      if (!transaction) {
        throw new Error('Transaksi tidak ditemukan di penyimpanan lokal.');
      }

      if (transaction.status === 'refunded') {
        throw new Error('Transaksi ini sudah direfund penuh sebelumnya.');
      }

      const txItems = await database.transaction_items
        .where('transaction_id')
        .equals(input.transactionId)
        .toArray();

      if (txItems.length === 0) {
        throw new Error('Detail item transaksi tidak ditemukan.');
      }

      const existingRefunds = await database.refunds
        .where('transaction_id')
        .equals(input.transactionId)
        .toArray();

      // Validasi eksplisit agar tidak melebihi sisa qty yang bisa direfund
      const alreadyRefundedByItem = new Map<string, number>();
      for (const r of existingRefunds) {
        for (const ri of r.items ?? []) {
          alreadyRefundedByItem.set(
            ri.transaction_item_id,
            (alreadyRefundedByItem.get(ri.transaction_item_id) ?? 0) + ri.quantity,
          );
        }
      }

      const txItemById = new Map(txItems.map((i) => [i.id, i]));
      for (const [txItemId, reqQty] of Object.entries(requestedQtyMap)) {
        const txItem = txItemById.get(txItemId);
        if (!txItem) {
          throw new Error('Item yang dipilih tidak termasuk dalam transaksi ini.');
        }
        const already = alreadyRefundedByItem.get(txItemId) ?? 0;
        const remaining = txItem.quantity - already;
        if (reqQty > remaining) {
          throw new Error(
            `Jumlah refund untuk "${txItem.product_name_snapshot}" melebihi sisa yang dapat dikembalikan (maksimal ${remaining}).`,
          );
        }
      }

      const preview = computeRefundPreview(transaction, txItems, existingRefunds, requestedQtyMap);
      if (preview.requestedTotalQty <= 0) {
        throw new Error('Tidak ada item valid yang dapat direfund.');
      }

      const refundItems: RefundItemRecord[] = preview.items
        .filter((i) => i.requestedQty > 0)
        .map((i) => ({
          transaction_item_id: i.transactionItemId,
          product_id: i.productId,
          product_name_snapshot: i.productName,
          sku_snapshot: i.sku,
          quantity: i.requestedQty,
          refund_amount: i.refundAmount,
        }));

      // Penyesuaian poin tercatat mengikuti snapshot transaksi asli,
      // walau saklar loyalitas kini mati: riwayat poin tidak boleh
      // tertinggal. Poin hasil transaksi dikurangi proporsional dan
      // poin yang ditukar dikembalikan proporsional (penuh bila refund
      // penuh); transaksi asli tidak diubah.
      const pointAdjustment = transaction.member_id
        ? computeRefundPointAdjustment({
            grandTotal: transaction.grand_total,
            pointsEarned: transaction.points_earned ?? 0,
            pointsRedeemed: transaction.points_redeemed ?? 0,
            priorRefundTotal: existingRefunds.reduce((sum, r) => sum + r.refund_total, 0),
            priorEarnedReversed: existingRefunds.reduce(
              (sum, r) => sum + (r.points_earned_reversed ?? 0),
              0,
            ),
            priorRedeemedReturned: existingRefunds.reduce(
              (sum, r) => sum + (r.points_redeemed_returned ?? 0),
              0,
            ),
            thisRefundTotal: preview.refundTotal,
            isFullRefund: preview.willBeFullRefund,
          })
        : { pointsEarnedReversed: 0, pointsRedeemedReturned: 0 };

      // Penyesuaian utang tercatat mengikuti utang transaksi asli, walau
      // saklar utang kini mati: riwayat utang tidak boleh tertinggal.
      // Sisa berkurang sebesar refund (tidak negatif); kelebihan refund
      // dicatat jelas sebagai bagian yang dikembalikan tunai.
      const linkedCredits = (
        await database.customer_credits
          .where('transaction_id')
          .equals(transaction.id)
          .toArray()
      ).filter((credit) => credit.deleted_at === null);
      const linkedCredit = linkedCredits[0] ?? null;
      const creditAdjustment = linkedCredit
        ? computeRefundCreditAdjustment({
            outstandingBefore: linkedCredit.outstanding_amount,
            refundTotal: preview.refundTotal,
          })
        : { adjustmentAmount: 0, excessAmount: 0, outstandingAfter: 0 };

      savedRefund = {
        id: refundId,
        transaction_id: transaction.id,
        admin_id: adminId,
        reason: trimmedReason,
        refund_total: preview.refundTotal,
        points_earned_reversed: pointAdjustment.pointsEarnedReversed,
        points_redeemed_returned: pointAdjustment.pointsRedeemedReturned,
        credit_adjustment_amount: creditAdjustment.adjustmentAmount,
        credit_excess_amount: creditAdjustment.excessAmount,
        items: refundItems,
        created_at: now,
        sync_status: 'pending',
      };

      // Gabungkan pengembalian stok per product_id
      const qtyByProduct = new Map<string, number>();
      for (const ri of refundItems) {
        qtyByProduct.set(ri.product_id, (qtyByProduct.get(ri.product_id) ?? 0) + ri.quantity);
      }

      savedMovements = [];
      for (const [productId, restoreQty] of qtyByProduct.entries()) {
        const product = await database.products.get(productId);
        const currentStock = product?.stock_on_hand ?? 0;
        const nextStock = Math.round((currentStock + restoreQty) * 1000) / 1000;

        if (product) {
          await database.products.update(productId, {
            stock_on_hand: nextStock,
            updated_at: now,
          });
        }

        savedMovements.push({
          id: generateId(),
          product_id: productId,
          delta: restoreQty,
          balance_after: nextStock,
          reason: 'refund',
          transaction_id: transaction.id,
          actor_id: adminId,
          note: `Refund ${transaction.receipt_number}: ${trimmedReason}`,
          created_at: now,
          sync_status: 'pending',
        });
      }

      const nextStatus: TransactionStatus = preview.willBeFullRefund
        ? 'refunded'
        : 'partially_refunded';

      await database.transactions.update(transaction.id, {
        status: nextStatus,
      });

      updatedTransaction = {
        ...transaction,
        status: nextStatus,
      };

      await database.refunds.add(savedRefund);
      await database.stock_movements.bulkAdd(savedMovements);

      savedPointEntries = [];
      if (
        transaction.member_id &&
        (pointAdjustment.pointsEarnedReversed > 0 || pointAdjustment.pointsRedeemedReturned > 0)
      ) {
        const member = await database.members.get(transaction.member_id);
        let balance = member?.points ?? 0;
        if (pointAdjustment.pointsEarnedReversed > 0) {
          balance -= pointAdjustment.pointsEarnedReversed;
          savedPointEntries.push({
            id: generateId(),
            member_id: transaction.member_id,
            delta: -pointAdjustment.pointsEarnedReversed,
            balance_after: balance,
            reason: 'refund_earn_reversal',
            transaction_id: transaction.id,
            refund_id: refundId,
            actor_id: adminId,
            note: `Refund ${transaction.receipt_number}: poin belanja dikurangi`,
            created_at: now,
            sync_status: 'pending',
          });
        }
        if (pointAdjustment.pointsRedeemedReturned > 0) {
          balance += pointAdjustment.pointsRedeemedReturned;
          savedPointEntries.push({
            id: generateId(),
            member_id: transaction.member_id,
            delta: pointAdjustment.pointsRedeemedReturned,
            balance_after: balance,
            reason: 'refund_redeem_return',
            transaction_id: transaction.id,
            refund_id: refundId,
            actor_id: adminId,
            note: `Refund ${transaction.receipt_number}: poin tukar dikembalikan`,
            created_at: now,
            sync_status: 'pending',
          });
        }
        await database.point_ledger.bulkAdd(savedPointEntries);
        if (member) {
          await database.members.update(member.id, { points: balance, updated_at: now });
        }
      }

      savedCreditAdjustments = [];
      if (linkedCredit) {
        const entry: CreditPaymentRecord = {
          id: generateId(),
          credit_id: linkedCredit.id,
          customer_id: linkedCredit.customer_id,
          kind: 'refund_adjustment',
          amount: creditAdjustment.adjustmentAmount,
          excess_amount: creditAdjustment.excessAmount,
          outstanding_after: creditAdjustment.outstandingAfter,
          payment_method: null,
          refund_id: refundId,
          actor_id: adminId,
          note:
            creditAdjustment.excessAmount > 0
              ? `Refund ${transaction.receipt_number}: sisa utang berkurang Rp${creditAdjustment.adjustmentAmount.toLocaleString('id-ID')}; kelebihan Rp${creditAdjustment.excessAmount.toLocaleString('id-ID')} dikembalikan tunai ke pelanggan.`
              : `Refund ${transaction.receipt_number}: sisa utang berkurang Rp${creditAdjustment.adjustmentAmount.toLocaleString('id-ID')}.`,
          created_at: now,
          sync_status: 'pending',
        };
        savedCreditAdjustments.push(entry);
        await database.credit_payments.add(entry);
        await database.customer_credits.update(linkedCredit.id, {
          outstanding_amount: creditAdjustment.outstandingAfter,
          status: creditStatusFor(
            linkedCredit.principal_amount,
            creditAdjustment.outstandingAfter,
          ),
          updated_at: now,
        });
      }

      if (transaction.is_split_payment && preview.refundTotal > 0) {
        const txPayments = await database.transaction_payments
          .where('transaction_id')
          .equals(transaction.id)
          .toArray();
        if (txPayments.length > 0) {
          const nonCreditRefund = Math.max(0, preview.refundTotal - creditAdjustment.adjustmentAmount);
          refundByMethod =
            nonCreditRefund > 0
              ? allocateSplitRefundByMethod(txPayments, nonCreditRefund)
              : [];
        }
      }

      await database.audit_logs.add({
        id: generateId(),
        action: 'refund',
        actor_id: adminId,
        entity_type: 'transaction',
        entity_id: transaction.id,
        reason: trimmedReason,
        metadata: {
          refund_id: refundId,
          receipt_number: transaction.receipt_number,
          refund_total: preview.refundTotal,
          points_earned_reversed: pointAdjustment.pointsEarnedReversed,
          points_redeemed_returned: pointAdjustment.pointsRedeemedReturned,
          credit_adjustment_amount: creditAdjustment.adjustmentAmount,
          credit_excess_amount: creditAdjustment.excessAmount,
          ...(refundByMethod.length > 0
            ? {
                refund_by_method: refundByMethod.map((entry) => ({
                  payment_method: entry.paymentMethod,
                  amount: entry.amount,
                })),
              }
            : {}),
          full_refund: preview.willBeFullRefund,
          items_count: refundItems.reduce((sum, i) => sum + i.quantity, 0),
        },
        created_at: now,
      });

      await database.outbox.add({
        id: generateId(),
        entity_type: 'refund',
        entity_id: refundId,
        operation: 'create',
        payload: {
          refund: savedRefund,
          transaction_id: transaction.id,
          transaction_status: nextStatus,
          stock_movements: savedMovements,
          point_entries: savedPointEntries,
          credit_adjustments: savedCreditAdjustments,
        },
        idempotency_key: refundId,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return {
    refund: savedRefund,
    updatedTransaction,
    movements: savedMovements,
    pointEntries: savedPointEntries,
    creditAdjustments: savedCreditAdjustments,
    ...(refundByMethod.length > 0 ? { refundByMethod } : {}),
  };
}

export async function listRefundsForTransaction(
  transactionId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<RefundRecord[]> {
  const rows = await database.refunds
    .where('transaction_id')
    .equals(transactionId)
    .toArray();
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

