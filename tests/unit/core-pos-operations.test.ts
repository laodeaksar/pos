import { describe, expect, it } from 'vitest';
import {
  generateProductCatalogCsv,
  parseCsvMatrix,
  previewProductCsvImport,
  sanitizeCsvFormulaCell,
} from '@/features/products/product-csv.logic';
import {
  computeOpnameVariance,
  summarizeOpnameEntries,
  validateOpnamePhysicalStock,
} from '@/features/products/stock-opname.logic';
import { validateAndNormalizeSplitPayments } from '@/features/pos/split-payment.logic';
import { buildRangeReportSummary, generateRangeReportCsv } from '@/features/reports/reports.logic';
import {
  computeShiftSummary,
  snapshotShiftSummary,
  validateShiftRecordConsistency,
} from '@/lib/cashier-shift';
import {
  transactionPushPayloadSchema,
  verifyTransactionTotalsOnServer,
} from '@/features/sync/sync.types';
import type {
  CashDrawerMovementRecord,
  CashierShiftRecord,
  CategoryRecord,
  DailyExpenseRecord,
  ProductRecord,
  TransactionPaymentRecord,
  TransactionRecord,
} from '@/lib/db/schema';

describe('Product CSV import/export logic', () => {
  it('escapes spreadsheet formula prefixes when exporting CSV', () => {
    expect(sanitizeCsvFormulaCell('=cmd|"/c calc"!A0')).toBe('"\'=cmd|""/c calc""!A0"');
    expect(sanitizeCsvFormulaCell('+123')).toBe("'+123");
    expect(sanitizeCsvFormulaCell('-50')).toBe("'-50");
    expect(sanitizeCsvFormulaCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvFormulaCell('Beras Premium')).toBe('Beras Premium');
  });

  it('parses RFC 4180 quoted CSV fields and handles preview create/update/error rows', () => {
    const matrix = parseCsvMatrix('sku,name,category,price\n"BRS-01","Beras, 5kg","Sembako",70000\n');
    expect(matrix).toHaveLength(2);
    expect(matrix[1]).toEqual(['BRS-01', 'Beras, 5kg', 'Sembako', '70000']);

    const categories: CategoryRecord[] = [
      {
        id: 'c-1',
        name: 'Sembako',
        is_active: true,
        version: 1,
        created_at: '2026-12-01T00:00:00.000Z',
        updated_at: '2026-12-01T00:00:00.000Z',
        deleted_at: null,
      },
    ];

    const existing: ProductRecord[] = [
      {
        id: 'p-1',
        sku: 'BRS-01',
        barcode: null,
        name: 'Beras Lama',
        category_id: 'c-1',
        price: 65000,
        stock_on_hand: 10,
        low_stock_threshold: 5,
        base_unit: 'kg',
        is_active: true,
        version: 1,
        created_at: '2026-12-01T00:00:00.000Z',
        updated_at: '2026-12-01T00:00:00.000Z',
        deleted_at: null,
      },
    ];

    const preview = previewProductCsvImport(
      [
        'sku,name,category,price,stock_on_hand,base_unit',
        'BRS-01,Beras Baru,Sembako,72000,99,kg',
        'GL-01,Gula Pasir,Sembako,17000,20,kg',
        'BAD-01,,Sembako,-100,1,pcs',
      ].join('\n'),
      existing,
      categories,
    );

    expect(preview.updateCount).toBe(1);
    expect(preview.createCount).toBe(1);
    expect(preview.errorCount).toBe(1);
    expect(preview.items[0]?.action).toBe('update');
    expect(preview.items[1]?.action).toBe('create');
    expect(preview.items[2]?.action).toBe('error');

    const exported = generateProductCatalogCsv(
      [{ ...existing[0]!, name: '=FORMULA_NAME' }],
      categories,
    );
    expect(exported).toContain("'=FORMULA_NAME");
    expect(exported).toContain('sale_mode');
    expect(exported).toContain('discount_percent');
  });

  it('validates sale_mode, discount_percent, integer pack_size, and wholesale pack rules in CSV', () => {
    const preview = previewProductCsvImport(
      [
        'sku,name,price,base_unit,pack_size,pack_price,sale_mode,discount_percent,wholesale_price,wholesale_min_qty',
        'OK-1,Beras Valid,15000,kg,10,145000,pack_only,5,140000,3',
        'DEC-1,Beras Desimal,15000,kg,2.5,35000,both,,,',
        'WH-1,Grosir Tanpa Pack,15000,pcs,,,,0,12000,3',
        'MD-1,Mode Tanpa Pack,15000,pcs,,,pack_only,,,',
        'DC-1,Diskon Tanpa Pack,15000,pcs,,,,10,,',
      ].join('\n'),
      [],
      [],
    );

    expect(preview.createCount).toBe(1);
    expect(preview.errorCount).toBe(4);
    expect(preview.items[0]?.saleMode).toBe('pack_only');
    expect(preview.items[0]?.discountPercent).toBe(5);
    expect(preview.items[0]?.wholesalePrice).toBe(140000);
    expect(preview.items[0]?.wholesaleMinQty).toBe(3);
    expect(preview.items[1]?.errors.some((e) => e.includes('bilangan bulat'))).toBe(true);
    expect(preview.items[2]?.errors.some((e) => e.includes('Harga grosir'))).toBe(true);
    expect(preview.items[3]?.errors.some((e) => e.includes('Mode jual'))).toBe(true);
    expect(preview.items[4]?.errors.some((e) => e.includes('Diskon kemasan'))).toBe(true);
  });
});

describe('Stock opname logic', () => {
  it('computes variance and summarizes discrepancies', () => {
    expect(computeOpnameVariance(10, 8, 'pcs')).toBe(-2);
    expect(computeOpnameVariance(1.5, 1.25, 'kg')).toBe(-0.25);
    expect(validateOpnamePhysicalStock(0, 'pcs')).toEqual({ ok: true, value: 0 });
    expect(validateOpnamePhysicalStock(1.25, 'kg')).toEqual({ ok: true, value: 1.25 });
    expect(validateOpnamePhysicalStock(1.25, 'pcs').ok).toBe(false);
    expect(validateOpnamePhysicalStock(-1, 'pcs').ok).toBe(false);

    const summary = summarizeOpnameEntries([
      { productId: 'p-1', systemStock: 10, physicalStock: 10, baseUnit: 'pcs' },
      { productId: 'p-2', systemStock: 10, physicalStock: 8, baseUnit: 'pcs' },
      { productId: 'p-3', systemStock: 5, physicalStock: 7.5, baseUnit: 'kg' },
    ]);
    expect(summary.itemCount).toBe(3);
    expect(summary.discrepancyCount).toBe(2);
    expect(summary.negativeVarianceCount).toBe(1);
    expect(summary.positiveVarianceCount).toBe(1);
    expect(summary.totalReducedQty).toBe(2);
    expect(summary.totalAddedQty).toBe(2.5);
  });
});

describe('Split payment validation & server verification', () => {
  it('normalizes valid split payment with cash change and non-cash leg', () => {
    const normalized = validateAndNormalizeSplitPayments(
      [
        { paymentMethod: 'cash', amountApplied: 40000, amountReceived: 50000 },
        {
          paymentMethod: 'qris_manual',
          amountApplied: 60000,
          proofChecked: true,
          paymentReference: 'QRIS-1234',
        },
      ],
      100000,
    );

    expect(normalized.primaryPaymentMethod).toBe('qris_manual');
    expect(normalized.totalApplied).toBe(100000);
    expect(normalized.totalReceived).toBe(110000);
    expect(normalized.changeAmount).toBe(10000);
    expect(normalized.creditAmount).toBe(0);
  });

  it('rejects duplicate methods, mismatched total, and unchecked non-cash proof', () => {
    expect(() =>
      validateAndNormalizeSplitPayments(
        [
          { paymentMethod: 'cash', amountApplied: 50000 },
          { paymentMethod: 'cash', amountApplied: 50000 },
        ],
        100000,
      ),
    ).toThrow(/berbeda/);

    expect(() =>
      validateAndNormalizeSplitPayments(
        [
          { paymentMethod: 'cash', amountApplied: 30000 },
          { paymentMethod: 'qris_manual', amountApplied: 50000, proofChecked: true },
        ],
        100000,
      ),
    ).toThrow(/kurang/);

    expect(() =>
      validateAndNormalizeSplitPayments(
        [
          { paymentMethod: 'cash', amountApplied: 50000 },
          { paymentMethod: 'bank_transfer_manual', amountApplied: 50000, proofChecked: false },
        ],
        100000,
      ),
    ).toThrow(/diperiksa/);
  });

  it('verifies split payment totals on server', () => {
    const parsed = transactionPushPayloadSchema.parse({
      transaction: {
        id: 'tx-split-1',
        receipt_number: 'TRX-SPLIT-01',
        cashier_id: 'u-1',
        device_id: 'd-1',
        status: 'completed',
        subtotal: 100000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 100000,
        payment_method: 'qris_manual',
        amount_received: 110000,
        change_amount: 10000,
        is_split_payment: true,
        created_at: '2026-12-30T10:00:00.000Z',
      },
      items: [
        {
          id: 'it-1',
          transaction_id: 'tx-split-1',
          product_id: 'p-1',
          product_name_snapshot: 'Beras',
          sku_snapshot: 'BRS-1',
          unit_price_snapshot: 100000,
          quantity: 1,
          discount_amount: 0,
          line_total: 100000,
        },
      ],
      payments: [
        {
          id: 'pay-1',
          transaction_id: 'tx-split-1',
          payment_method: 'cash',
          amount_applied: 40000,
          amount_received: 50000,
          created_at: '2026-12-30T10:00:00.000Z',
        },
        {
          id: 'pay-2',
          transaction_id: 'tx-split-1',
          payment_method: 'qris_manual',
          amount_applied: 60000,
          amount_received: 60000,
          created_at: '2026-12-30T10:00:00.000Z',
        },
      ],
    });
    expect(verifyTransactionTotalsOnServer(parsed)).toEqual({ ok: true });
  });
});

describe('Cashier shift drawer movements & range reports', () => {
  it('computes expected cash including cash_in, cash_out, and split cash leg', () => {
    const shiftWindow = {
      id: 'shift-1',
      cashier_id: 'cashier-1',
      opening_cash: 200000,
      opened_at: '2026-12-30T08:00:00.000Z',
      closed_at: '2026-12-30T16:00:00.000Z',
    };
    const splitTx: TransactionRecord = {
      id: 'tx-s1',
      receipt_number: 'TRX-S1',
      cashier_id: 'cashier-1',
      device_id: 'dev-1',
      status: 'completed',
      subtotal: 100000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 100000,
      payment_method: 'qris_manual',
      amount_received: 100000,
      change_amount: 0,
      payment_reference: null,
      shift_id: 'shift-1',
      is_split_payment: true,
      sync_status: 'pending',
      created_at: '2026-12-30T10:00:00.000Z',
      synced_at: null,
    };
    const splitPayments: TransactionPaymentRecord[] = [
      {
        id: 'p1',
        transaction_id: 'tx-s1',
        payment_method: 'cash',
        amount_applied: 40000,
        amount_received: 40000,
        payment_reference: null,
        created_at: '2026-12-30T10:00:00.000Z',
      },
      {
        id: 'p2',
        transaction_id: 'tx-s1',
        payment_method: 'qris_manual',
        amount_applied: 60000,
        amount_received: 60000,
        payment_reference: null,
        created_at: '2026-12-30T10:00:00.000Z',
      },
    ];
    const drawerMovements: CashDrawerMovementRecord[] = [
      {
        id: 'dm-1',
        shift_id: 'shift-1',
        cashier_id: 'cashier-1',
        type: 'cash_in',
        amount: 50000,
        category: 'modal_tambahan',
        note: 'Uang receh tambahan',
        expense_id: null,
        actor_id: 'cashier-1',
        actor_name_snapshot: 'Siti',
        created_at: '2026-12-30T09:00:00.000Z',
        sync_status: 'pending',
      },
      {
        id: 'dm-2',
        shift_id: 'shift-1',
        cashier_id: 'cashier-1',
        type: 'cash_out',
        amount: 20000,
        category: 'operasional',
        note: 'Beli kantong plastik',
        expense_id: null,
        actor_id: 'cashier-1',
        actor_name_snapshot: 'Siti',
        created_at: '2026-12-30T11:00:00.000Z',
        sync_status: 'pending',
      },
    ];

    const summary = computeShiftSummary(shiftWindow, [splitTx], [], drawerMovements, splitPayments);
    expect(summary.cashSalesTotal).toBe(40000);
    expect(summary.nonCashSalesTotal).toBe(60000);
    expect(summary.cashInTotal).toBe(50000);
    expect(summary.cashOutTotal).toBe(20000);
    expect(summary.expectedCash).toBe(270000);

    const closedShift: CashierShiftRecord = {
      id: 'shift-1',
      cashier_id: 'cashier-1',
      cashier_name_snapshot: 'Siti',
      status: 'closed',
      opening_cash: 200000,
      opened_at: '2026-12-30T08:00:00.000Z',
      opened_by_id: 'cashier-1',
      closed_at: '2026-12-30T16:00:00.000Z',
      closed_by_id: 'cashier-1',
      counted_cash: 270000,
      expected_cash: summary.expectedCash,
      difference_amount: 0,
      cash_sales_total: summary.cashSalesTotal,
      cash_received_total: summary.cashReceivedTotal,
      non_cash_sales_total: summary.nonCashSalesTotal,
      transaction_count: summary.transactionCount,
      refund_total: summary.refundTotal,
      cash_refund_total: summary.cashRefundTotal,
      cash_in_total: summary.cashInTotal,
      cash_out_total: summary.cashOutTotal,
      note: null,
      version: 2,
      created_at: '2026-12-30T08:00:00.000Z',
      updated_at: '2026-12-30T16:00:00.000Z',
      sync_status: 'pending',
    };
    expect(validateShiftRecordConsistency(closedShift).ok).toBe(true);
    expect(snapshotShiftSummary(closedShift)).toEqual(summary);
  });

  it('builds flexible range report with split payment breakdown, expenses, and safe CSV export', () => {
    const tx: TransactionRecord = {
      id: 'tx-r1',
      receipt_number: '=EVIL',
      cashier_id: 'u-1',
      device_id: 'd-1',
      status: 'completed',
      subtotal: 100000,
      discount_total: 0,
      tax_total: 0,
      grand_total: 100000,
      payment_method: 'qris_manual',
      amount_received: 100000,
      change_amount: 0,
      payment_reference: null,
      is_split_payment: true,
      sync_status: 'pending',
      created_at: '2026-12-30T10:00:00.000Z',
      synced_at: null,
    };
    const payments: TransactionPaymentRecord[] = [
      {
        id: 'rp-1',
        transaction_id: 'tx-r1',
        payment_method: 'cash',
        amount_applied: 30000,
        amount_received: 30000,
        payment_reference: null,
        created_at: '2026-12-30T10:00:00.000Z',
      },
      {
        id: 'rp-2',
        transaction_id: 'tx-r1',
        payment_method: 'qris_manual',
        amount_applied: 70000,
        amount_received: 70000,
        payment_reference: null,
        created_at: '2026-12-30T10:00:00.000Z',
      },
    ];
    const expenses: DailyExpenseRecord[] = [
      {
        id: 'exp-1',
        expense_date: '2026-12-30',
        category: 'listrik',
        amount: 25000,
        payment_method: 'cash',
        note: 'Token listrik',
        drawer_movement_id: null,
        created_by: 'admin-1',
        created_by_name_snapshot: 'Admin',
        version: 1,
        created_at: '2026-12-30T09:00:00.000Z',
        updated_at: '2026-12-30T09:00:00.000Z',
        deleted_at: null,
        sync_status: 'pending',
      },
    ];

    const report = buildRangeReportSummary(
      '2026-12-30',
      '2026-12-30',
      [tx],
      [],
      [],
      payments,
      expenses,
    );

    expect(report.grossSales).toBe(100000);
    expect(report.totalExpenses).toBe(25000);
    expect(report.simpleNetProfit).toBe(75000);
    expect(report.paymentBreakdown.find((p) => p.method === 'cash')?.netTotal).toBe(30000);
    expect(report.paymentBreakdown.find((p) => p.method === 'qris_manual')?.netTotal).toBe(70000);

    const csv = generateRangeReportCsv(report, 'Toko Test', expenses);
    expect(csv).toContain("'=EVIL");
    expect(csv).toContain('Total Pengeluaran Operasional');
  });
});
