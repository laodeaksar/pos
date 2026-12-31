import { describe, expect, it } from 'vitest';
import {
  aggregateSplitRefundsByMethod,
  allocateSplitRefundByMethod,
} from '@/features/pos/split-payment.logic';
import { buildReceiptShareText, computeReceiptRefundSummary } from '@/features/pos/receipt.logic';
import { formatAuditActionLabel } from '@/features/settings/audit-log.columns';
import {
  BACKUP_REMINDER_DAYS,
  getBackupReminderStatus,
} from '@/features/settings/backup-reminder';
import { buildAccountingJournal, type AccountingInput } from '@/lib/accounting';
import { computeShiftSummary } from '@/lib/cashier-shift';
import type {
  DailyExpenseRecord,
  RefundRecord,
  TransactionItemRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';

function baseAccountingInput(overrides: Partial<AccountingInput> = {}): AccountingInput {
  return {
    manualEntries: [],
    transactions: [],
    items: [],
    refunds: [],
    products: [],
    customerCredits: [],
    creditPayments: [],
    supplierPurchases: [],
    supplierPayments: [],
    ...overrides,
  };
}

function makeTx(overrides: Partial<TransactionRecord> = {}): TransactionRecord {
  return {
    id: 'tx-1',
    receipt_number: 'TRX-001',
    cashier_id: 'user-1',
    device_id: 'dev-1',
    subtotal: 100000,
    discount_total: 0,
    tax_total: 0,
    grand_total: 100000,
    payment_method: 'cash',
    payment_reference: null,
    amount_received: 100000,
    change_amount: 0,
    status: 'partially_refunded',
    is_split_payment: true,
    sync_status: 'pending',
    synced_at: null,
    created_at: '2026-12-30T03:00:00.000Z',
    ...overrides,
  };
}

function makeItem(overrides: Partial<TransactionItemRecord> = {}): TransactionItemRecord {
  return {
    id: 'item-1',
    transaction_id: 'tx-1',
    product_id: 'prod-1',
    product_name_snapshot: 'Beras 5kg',
    sku_snapshot: 'BRS-5',
    unit_price_snapshot: 50000,
    quantity: 2,
    discount_amount: 0,
    line_total: 100000,
    base_unit_snapshot: 'pcs',
    ...overrides,
  };
}

function makeSplitPayments(): TransactionPaymentRecord[] {
  return [
    {
      id: 'pay-1',
      transaction_id: 'tx-1',
      payment_method: 'cash',
      amount_applied: 40000,
      amount_received: 40000,
      payment_reference: null,
      created_at: '2026-12-30T03:00:00.000Z',
    },
    {
      id: 'pay-2',
      transaction_id: 'tx-1',
      payment_method: 'qris_manual',
      amount_applied: 60000,
      amount_received: 60000,
      payment_reference: 'QR-123',
      created_at: '2026-12-30T03:00:00.000Z',
    },
  ];
}

function makeRefund(overrides: Partial<RefundRecord> = {}): RefundRecord {
  return {
    id: 'ref-1',
    transaction_id: 'tx-1',
    admin_id: 'admin-1',
    reason: 'Barang rusak',
    refund_total: 50000,
    items: [
      {
        transaction_item_id: 'item-1',
        product_id: 'prod-1',
        product_name_snapshot: 'Beras 5kg',
        sku_snapshot: 'BRS-5',
        quantity: 1,
        refund_amount: 50000,
      },
    ],
    sync_status: 'pending',
    created_at: '2026-12-30T04:00:00.000Z',
    ...overrides,
  };
}

describe('alokasi refund pembayaran campuran proporsional', () => {
  it('membagi refund secara proporsional sesuai porsi metode bayar', () => {
    const payments = makeSplitPayments();
    expect(allocateSplitRefundByMethod(payments, 50000)).toEqual([
      { paymentMethod: 'cash', amount: 20000 },
      { paymentMethod: 'qris_manual', amount: 30000 },
    ]);
  });

  it('menjaga jumlah bulat tepat dengan sisa pembulatan di metode terakhir', () => {
    const payments = [
      { payment_method: 'cash' as const, amount_applied: 10000 },
      { payment_method: 'bank_transfer_manual' as const, amount_applied: 10000 },
      { payment_method: 'qris_manual' as const, amount_applied: 10000 },
    ];
    const result = allocateSplitRefundByMethod(payments, 10000);
    expect(result).toEqual([
      { paymentMethod: 'cash', amount: 3333 },
      { paymentMethod: 'bank_transfer_manual', amount: 3333 },
      { paymentMethod: 'qris_manual', amount: 3334 },
    ]);
    expect(result.reduce((s, r) => s + r.amount, 0)).toBe(10000);
  });

  it('mengagregasi beberapa refund bertahap dan membatasi maksimum porsi awal', () => {
    const payments = makeSplitPayments();
    expect(aggregateSplitRefundsByMethod(payments, [20000, 30000])).toEqual([
      { paymentMethod: 'cash', amount: 20000 },
      { paymentMethod: 'qris_manual', amount: 30000 },
    ]);
    expect(allocateSplitRefundByMethod(payments, 150000)).toEqual([
      { paymentMethod: 'cash', amount: 40000 },
      { paymentMethod: 'qris_manual', amount: 60000 },
    ]);
  });
});

describe('struk dan shift kasir untuk refund pembayaran campuran', () => {
  it('menyertakan refundByMethod di computeReceiptRefundSummary dan teks berbagi', () => {
    const tx = makeTx();
    const item = makeItem();
    const payments = makeSplitPayments();
    const refund = makeRefund();

    const summary = computeReceiptRefundSummary({
      transaction: tx,
      items: [item],
      refunds: [refund],
      payments,
    });
    expect(summary.refundByMethod).toEqual([
      { paymentMethod: 'cash', amount: 20000 },
      { paymentMethod: 'qris_manual', amount: 30000 },
    ]);

    const shareText = buildReceiptShareText({
      transaction: tx,
      items: [item],
      movements: [],
      refunds: [refund],
      payments,
    });
    expect(shareText).toContain('Refund (1 item): -Rp50.000');
    expect(shareText).toContain('  Tunai: -Rp20.000');
    expect(shareText).toContain('  QRIS (Manual): -Rp30.000');
  });

  it('menghitung refund tunai proporsional pada ringkasan shift kasir', () => {
    const tx = makeTx({ shift_id: 'shift-1' });
    const payments = makeSplitPayments();
    const refund = makeRefund();
    const shift = {
      id: 'shift-1',
      cashier_id: 'user-1',
      opening_cash: 100000,
      opened_at: '2026-12-30T01:00:00.000Z',
      closed_at: null,
    };

    const summary = computeShiftSummary(shift, [tx], [refund], [], payments);
    expect(summary.cashReceivedTotal).toBe(40000);
    expect(summary.cashRefundTotal).toBe(20000);
    expect(summary.expectedCash).toBe(120000);
  });
});

describe('jurnal akuntansi otomatis untuk pengeluaran harian dan split payment', () => {
  it('membuat jurnal beban operasional untuk pengeluaran aktif dan mengabaikan yang terhapus', () => {
    const expenses: DailyExpenseRecord[] = [
      {
        id: 'exp-1',
        expense_date: '2026-12-30',
        category: 'Listrik',
        amount: 75000,
        payment_method: 'cash',
        note: 'Token listrik toko',
        drawer_movement_id: null,
        created_by: 'admin-1',
        created_by_name_snapshot: 'Admin',
        version: 1,
        sync_status: 'pending',
        created_at: '2026-12-30T05:00:00.000Z',
        updated_at: '2026-12-30T05:00:00.000Z',
        deleted_at: null,
      },
      {
        id: 'exp-2',
        expense_date: '2026-12-30',
        category: 'Internet',
        amount: 150000,
        payment_method: 'bank_transfer_manual',
        note: 'WiFi toko',
        drawer_movement_id: null,
        created_by: 'admin-1',
        created_by_name_snapshot: 'Admin',
        version: 1,
        sync_status: 'pending',
        created_at: '2026-12-30T05:10:00.000Z',
        updated_at: '2026-12-30T05:10:00.000Z',
        deleted_at: null,
      },
      {
        id: 'exp-deleted',
        expense_date: '2026-12-30',
        category: 'Lainnya',
        amount: 25000,
        payment_method: 'cash',
        note: 'Salah input',
        drawer_movement_id: null,
        created_by: 'admin-1',
        created_by_name_snapshot: 'Admin',
        version: 2,
        sync_status: 'pending',
        created_at: '2026-12-30T05:20:00.000Z',
        updated_at: '2026-12-30T05:21:00.000Z',
        deleted_at: '2026-12-30T05:21:00.000Z',
      },
    ];

    const result = buildAccountingJournal(baseAccountingInput({ dailyExpenses: expenses }));
    const exp1 = result.entries.find((e) => e.id === 'auto:expense:exp-1');
    const exp2 = result.entries.find((e) => e.id === 'auto:expense:exp-2');
    expect(exp1?.lines).toEqual([
      { account: 'operating_expense', debit: 75000, credit: 0 },
      { account: 'cash', debit: 0, credit: 75000 },
    ]);
    expect(exp2?.lines).toEqual([
      { account: 'operating_expense', debit: 150000, credit: 0 },
      { account: 'bank', debit: 0, credit: 150000 },
    ]);
    expect(result.entries.find((e) => e.id === 'auto:expense:exp-deleted')).toBeUndefined();
  });

  it('mendebit dan mengkredit kas/bank proporsional pada penjualan dan refund split payment', () => {
    const tx = makeTx();
    const item = makeItem();
    const payments = makeSplitPayments();
    const refund = makeRefund();

    const result = buildAccountingJournal(
      baseAccountingInput({
        transactions: [tx],
        items: [item],
        refunds: [refund],
        transactionPayments: payments,
      }),
    );

    const saleEntry = result.entries.find((e) => e.id === 'auto:sale:tx-1');
    expect(saleEntry?.lines).toEqual(
      expect.arrayContaining([
        { account: 'cash', debit: 40000, credit: 0 },
        { account: 'bank', debit: 60000, credit: 0 },
        { account: 'sales', debit: 0, credit: 100000 },
      ]),
    );

    const refundEntry = result.entries.find((e) => e.id === 'auto:refund:ref-1');
    expect(refundEntry?.lines).toEqual(
      expect.arrayContaining([
        { account: 'sales', debit: 50000, credit: 0 },
        { account: 'cash', debit: 0, credit: 20000 },
        { account: 'bank', debit: 0, credit: 30000 },
      ]),
    );
  });
});

describe('pengingat cadangan rutin dan label audit baru', () => {
  it('menentukan status never, ok, dan overdue berdasarkan ambang 7 hari', () => {
    const now = Date.parse('2026-12-30T12:00:00.000Z');
    expect(BACKUP_REMINDER_DAYS).toBe(7);
    expect(getBackupReminderStatus(null, now)).toEqual({
      status: 'never',
      daysSince: null,
      lastBackupAt: null,
    });
    expect(getBackupReminderStatus('2026-12-27T12:00:00.000Z', now).status).toBe('ok');
    expect(getBackupReminderStatus('2026-12-23T12:00:00.000Z', now)).toEqual({
      status: 'overdue',
      daysSince: 7,
      lastBackupAt: '2026-12-23T12:00:00.000Z',
    });
  });

  it('memiliki label Bahasa Indonesia untuk seluruh kode audit baru', () => {
    const expected: Record<string, string> = {
      product_csv_imported: 'Impor Produk CSV',
      stock_opname_completed: 'Stock Opname Selesai',
      stock_opname_cancelled: 'Stock Opname Dibatalkan',
      cash_drawer_movement_recorded: 'Kas Masuk/Keluar Laci',
      expense_recorded: 'Pengeluaran Dicatat',
      expense_updated: 'Pengeluaran Diubah',
      expense_deleted: 'Pengeluaran Dihapus',
    };
    for (const [action, label] of Object.entries(expected)) {
      expect(formatAuditActionLabel(action as Parameters<typeof formatAuditActionLabel>[0])).toBe(
        label,
      );
    }
  });
});
