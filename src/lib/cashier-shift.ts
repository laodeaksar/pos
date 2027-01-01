import type {
  CashDrawerMovementRecord,
  CashierShiftRecord,
  CashierShiftStatus,
  RefundRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { allocateSplitRefundByMethod } from '@/features/pos/split-payment.logic';

/**
 * Aturan shift kasir (fitur `cashier_shift`, status stabil, mati secara bawaan):
 *
 * - Satu shift terbuka per kasir. Kasir hanya membuka/menutup shift
 *   miliknya sendiri; Admin melihat semua shift dan dapat menutup shift
 *   kasir bila perlu (mis. kasir pulang tanpa menutup shift), tercatat
 *   di `closed_by_id`. Admin tidak membuka shift atas nama kasir lain.
 * - Selama saklar mati, UI shift tidak dirender, logika shift ditolak
 *   repository, transaksi tidak dikaitkan ke shift (`shift_id` null),
 *   dan kasir tetap dapat bertransaksi tanpa shift seperti MVP. Saat
 *   saklar aktif pun transaksi tanpa shift terbuka tetap boleh (tidak
 *   memblokir kasir); transaksi hanya dikaitkan `shift_id` bila kasir
 *   punya shift terbuka saat transaksi dibuat.
 * - Atribusi transaksi ke shift: transaksi dengan `shift_id` shift ini
 *   (snapshot saat checkout, akurat walau jam perangkat bergeser), atau
 *   transaksi tanpa `shift_id` milik kasir yang sama yang dibuat dalam
 *   rentang waktu shift (dibuka s.d. ditutup; selama terbuka s.d.
 *   sekarang). Transaksi yang terikat shift lain tidak dihitung.
 * - Atribusi refund: refund yang dibuat dalam rentang waktu shift atas
 *   transaksi milik kasir yang sama (termasuk transaksi shift sebelumnya
 *   yang uangnya keluar dari laci pada shift ini). Refund atas transaksi
 *   kasir lain tidak dihitung.
 * - Definisi kas: kas seharusnya = modal awal + tunai masuk bersih -
 *   refund tunai selama shift. Tunai masuk bersih per transaksi tunai
 *   adalah nominal yang benar-benar masuk laci: `grand_total` untuk
 *   transaksi lunas (kembalian sudah keluar), atau `amount_received`
 *   bila dibayar sebagian sebagai utang pelanggan resmi. Refund tunai
 *   adalah `refund_total` refund atas transaksi tunai; untuk transaksi
 *   tunai berutang, yang keluar tunai hanya kelebihan refund di atas
 *   sisa utang (`credit_excess_amount`), sisanya mengurangi utang.
 *   Refund atas transaksi non-tunai tidak mengurangi laci (dikembalikan
 *   lewat metode asal). Selisih = kas dihitung - kas seharusnya
 *   (positif berarti kas lebih, negatif berarti kas kurang).
 * - Ringkasan penjualan tunai/non-tunai adalah jumlah `grand_total`
 *   per metode pembayaran dari transaksi teratribusi.
 */

export interface CashierShiftSummary {
  cashSalesTotal: number;
  cashReceivedTotal: number;
  nonCashSalesTotal: number;
  transactionCount: number;
  refundTotal: number;
  cashRefundTotal: number;
  /** Kas masuk laci non-penjualan selama shift. */
  cashInTotal: number;
  /** Kas keluar laci non-refund selama shift. */
  cashOutTotal: number;
  /** Modal awal + tunai masuk bersih - refund tunai + kas masuk - kas keluar. */
  expectedCash: number;
}

type ShiftWindow = Pick<
  CashierShiftRecord,
  'id' | 'cashier_id' | 'opening_cash' | 'opened_at' | 'closed_at'
>;

function inWindow(iso: string, startIso: string, endIso: string | null): boolean {
  if (iso < startIso) return false;
  if (endIso !== null && iso > endIso) return false;
  return true;
}

/** Transaksi teratribusi ke shift ini (lihat definisi di atas). */
export function transactionBelongsToShift(
  shift: ShiftWindow,
  transaction: Pick<TransactionRecord, 'cashier_id' | 'shift_id' | 'created_at'>,
): boolean {
  if (transaction.shift_id) {
    return transaction.shift_id === shift.id && transaction.cashier_id === shift.cashier_id;
  }
  return (
    transaction.cashier_id === shift.cashier_id &&
    inWindow(transaction.created_at, shift.opened_at, shift.closed_at)
  );
}

/** Tunai yang benar-benar masuk laci dari satu transaksi tunai. */
export function cashReceivedFromTransaction(
  transaction: Pick<
    TransactionRecord,
    'payment_method' | 'amount_received' | 'grand_total' | 'rounding_amount' | 'credit_amount'
  >,
): number {
  if (transaction.payment_method !== 'cash') return 0;
  const received = Math.max(0, Math.trunc(transaction.amount_received));
  const grandTotal = Math.max(0, Math.trunc(transaction.grand_total));
  if ((transaction.credit_amount ?? 0) > 0) {
    return Math.min(received, grandTotal);
  }
  const rounding = Math.trunc(transaction.rounding_amount ?? 0);
  const payableTotal = Math.max(0, grandTotal + rounding);
  return Math.min(received, payableTotal);
}

/** Tunai yang keluar dari laci untuk satu refund. */
export function cashRefundAmount(
  refund: Pick<RefundRecord, 'refund_total' | 'credit_excess_amount'>,
  transaction: Pick<TransactionRecord, 'payment_method' | 'credit_amount'>,
): number {
  if (transaction.payment_method !== 'cash') return 0;
  if ((transaction.credit_amount ?? 0) > 0) {
    // Transaksi tunai berutang: refund mengurangi sisa utang dulu;
    // hanya kelebihan di atas sisa utang yang dikembalikan tunai.
    return Math.max(0, Math.trunc(refund.credit_excess_amount ?? 0));
  }
  return Math.max(0, Math.trunc(refund.refund_total));
}

/**
 * Ringkasan berjalan/snapshot shift dari transaksi dan refund yang ada.
 * Fungsi murni: pemanggil menyediakan seluruh transaksi/refund lokal
 * (atau server) dan atribusi dilakukan di sini.
 */
export function computeShiftSummary(
  shift: ShiftWindow,
  transactions: TransactionRecord[],
  refunds: RefundRecord[],
  drawerMovements: CashDrawerMovementRecord[] = [],
  splitPayments: TransactionPaymentRecord[] = [],
): CashierShiftSummary {
  let cashSalesTotal = 0;
  let cashReceivedTotal = 0;
  let nonCashSalesTotal = 0;
  let transactionCount = 0;

  const paymentsByTx = new Map<string, TransactionPaymentRecord[]>();
  for (const pay of splitPayments) {
    const list = paymentsByTx.get(pay.transaction_id) ?? [];
    list.push(pay);
    paymentsByTx.set(pay.transaction_id, list);
  }

  for (const transaction of transactions) {
    if (!transactionBelongsToShift(shift, transaction)) continue;
    transactionCount += 1;
    const txPayments = paymentsByTx.get(transaction.id);
    if (transaction.is_split_payment && txPayments && txPayments.length > 0) {
      for (const pay of txPayments) {
        const applied = Math.max(0, Math.trunc(pay.amount_applied));
        if (pay.payment_method === 'cash') {
          cashSalesTotal += applied;
          cashReceivedTotal += applied;
        } else {
          nonCashSalesTotal += applied;
        }
      }
      continue;
    }

    if (transaction.payment_method === 'cash') {
      cashSalesTotal += Math.max(0, Math.trunc(transaction.grand_total));
      cashReceivedTotal += cashReceivedFromTransaction(transaction);
    } else {
      nonCashSalesTotal += Math.max(0, Math.trunc(transaction.grand_total));
    }
  }

  const transactionById = new Map(transactions.map((tx) => [tx.id, tx]));
  let refundTotal = 0;
  let cashRefundTotal = 0;
  for (const refund of refunds) {
    if (!inWindow(refund.created_at, shift.opened_at, shift.closed_at)) continue;
    const transaction = transactionById.get(refund.transaction_id);
    if (!transaction || transaction.cashier_id !== shift.cashier_id) continue;
    const txRefundTotal = Math.max(0, Math.trunc(refund.refund_total));
    refundTotal += txRefundTotal;
    const txPayments = paymentsByTx.get(transaction.id);
    if (transaction.is_split_payment && txPayments && txPayments.length > 0) {
      const allocs = allocateSplitRefundByMethod(txPayments, txRefundTotal);
      cashRefundTotal += allocs
        .filter((a) => a.paymentMethod === 'cash')
        .reduce((sum, a) => sum + a.amount, 0);
    } else {
      cashRefundTotal += cashRefundAmount(refund, transaction);
    }
  }

  let cashInTotal = 0;
  let cashOutTotal = 0;
  for (const move of drawerMovements) {
    if (move.shift_id !== shift.id) continue;
    const amt = Math.max(0, Math.trunc(move.amount));
    if (move.type === 'cash_in') cashInTotal += amt;
    else cashOutTotal += amt;
  }

  return {
    cashSalesTotal,
    cashReceivedTotal,
    nonCashSalesTotal,
    transactionCount,
    refundTotal,
    cashRefundTotal,
    cashInTotal,
    cashOutTotal,
    expectedCash:
      shift.opening_cash + cashReceivedTotal - cashRefundTotal + cashInTotal - cashOutTotal,
  };
}

/** Ringkasan snapshot resmi shift tertutup (tidak dihitung ulang). */
export function snapshotShiftSummary(shift: CashierShiftRecord): CashierShiftSummary {
  return {
    cashSalesTotal: shift.cash_sales_total,
    cashReceivedTotal: shift.cash_received_total,
    nonCashSalesTotal: shift.non_cash_sales_total,
    transactionCount: shift.transaction_count,
    refundTotal: shift.refund_total,
    cashRefundTotal: shift.cash_refund_total,
    cashInTotal: shift.cash_in_total ?? 0,
    cashOutTotal: shift.cash_out_total ?? 0,
    expectedCash: shift.expected_cash ?? shift.opening_cash,
  };
}

/**
 * Pemeriksaan konsistensi record shift (dipakai server sebelum menerima
 * sinkronisasi; ringkasan penjualan sendiri adalah snapshot perangkat
 * karena transaksi shift bisa belum seluruhnya tersinkron saat shift
 * ditutup, jadi server memeriksa aritmetika kas dan statusnya).
 */
export function validateShiftRecordConsistency(
  shift: CashierShiftRecord,
): { ok: true } | { ok: false; message: string } {
  const moneyFields = [
    shift.opening_cash,
    shift.cash_sales_total,
    shift.cash_received_total,
    shift.non_cash_sales_total,
    shift.refund_total,
    shift.cash_refund_total,
    shift.cash_in_total ?? 0,
    shift.cash_out_total ?? 0,
  ];
  if (moneyFields.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    return { ok: false, message: 'Nominal shift kasir tidak valid.' };
  }
  if (!Number.isSafeInteger(shift.transaction_count) || shift.transaction_count < 0) {
    return { ok: false, message: 'Jumlah transaksi shift tidak valid.' };
  }
  if (shift.opened_by_id !== shift.cashier_id) {
    return { ok: false, message: 'Shift hanya dapat dibuka oleh pemiliknya sendiri.' };
  }
  if (shift.status === 'open') {
    if (
      shift.closed_at !== null ||
      shift.closed_by_id !== null ||
      shift.counted_cash !== null ||
      shift.expected_cash !== null ||
      shift.difference_amount !== null
    ) {
      return { ok: false, message: 'Shift terbuka tidak boleh memiliki data penutupan.' };
    }
    return { ok: true };
  }
  if (
    !shift.closed_at ||
    !shift.closed_by_id ||
    shift.counted_cash === null ||
    shift.expected_cash === null ||
    shift.difference_amount === null
  ) {
    return { ok: false, message: 'Data penutupan shift belum lengkap.' };
  }
  if (shift.closed_at < shift.opened_at) {
    return { ok: false, message: 'Waktu tutup shift sebelum waktu buka.' };
  }
  if (!Number.isSafeInteger(shift.counted_cash) || shift.counted_cash < 0) {
    return { ok: false, message: 'Kas dihitung tidak valid.' };
  }
  const cashInTotal = shift.cash_in_total ?? 0;
  const cashOutTotal = shift.cash_out_total ?? 0;
  const expectedCash =
    shift.opening_cash +
    shift.cash_received_total -
    shift.cash_refund_total +
    cashInTotal -
    cashOutTotal;
  if (shift.expected_cash !== expectedCash) {
    return {
      ok: false,
      message:
        'Kas seharusnya tidak sesuai modal awal ditambah tunai masuk dikurangi refund tunai serta arus kas laci.',
    };
  }
  if (shift.difference_amount !== shift.counted_cash - shift.expected_cash) {
    return { ok: false, message: 'Selisih kas tidak sesuai kas dihitung dikurangi kas seharusnya.' };
  }
  return { ok: true };
}

export function formatShiftStatusLabel(status: CashierShiftStatus): string {
  return status === 'open' ? 'Terbuka' : 'Ditutup';
}
