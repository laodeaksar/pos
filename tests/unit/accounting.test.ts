import { describe, expect, it } from 'vitest';
import {
  buildAccountBalances,
  buildAccountingCashFlow,
  buildAccountingDiagnostics,
  buildAccountingJournal,
  buildAccountingPeriodComparison,
  buildAccountingRatios,
  buildCogsCompleteness,
  buildBalanceSheet,
  buildProfitLoss,
  buildTrialBalance,
  buildYearEndClosingPreview,
  generateAccountingAnalysisCsv,
  generateBalanceSheetCsv,
  generateJournalCsv,
  generateProfitLossCsv,
  resolvePreviousAccountingPeriod,
  validateManualJournalInput,
  type AccountingInput,
} from '@/lib/accounting';
import { isFeatureEnabled, FEATURE_REGISTRY } from '@/lib/feature-flags';
import type {
  JournalEntryRecord,
  ProductRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { validateLaporanSearch } from '@/lib/route-search';

function localIso(day: number, hour = 10): string {
  return new Date(2026, 11, day, hour).toISOString();
}

function tx(partial: Partial<TransactionRecord> & Pick<TransactionRecord, 'id' | 'created_at'>): TransactionRecord {
  return {
    receipt_number: `POS-${partial.id}`,
    cashier_id: 'kasir-1',
    device_id: 'dev-1',
    status: 'completed',
    subtotal: partial.grand_total ?? 0,
    discount_total: 0,
    tax_total: 0,
    grand_total: 0,
    payment_method: 'cash',
    amount_received: partial.grand_total ?? 0,
    change_amount: 0,
    payment_reference: null,
    sync_status: 'pending',
    synced_at: null,
    ...partial,
  };
}

const product: ProductRecord = {
  id: 'p1',
  sku: 'SKU-1',
  barcode: null,
  name: 'Beras',
  category_id: null,
  price: 15_000,
  wholesale_price: null,
  last_purchase_cost: 10_000,
  stock_on_hand: 20,
  low_stock_threshold: 5,
  is_active: true,
  version: 1,
  created_at: localIso(1),
  updated_at: localIso(1),
  deleted_at: null,
};

function manual(partial: Partial<JournalEntryRecord> & Pick<JournalEntryRecord, 'id'>): JournalEntryRecord {
  return {
    entry_date: '2026-12-01',
    debit_account: 'cash',
    credit_account: 'capital',
    amount: 1_000,
    description: 'Jurnal manual',
    reversal_of_id: null,
    created_by: 'admin-1',
    created_at: localIso(1),
    sync_status: 'pending',
    ...partial,
  };
}

function completeScenario(): AccountingInput {
  return {
    products: [product],
    transactions: [
      tx({
        id: 'tx-cash',
        created_at: localIso(3),
        subtotal: 30_000,
        discount_total: 5_000,
        grand_total: 25_000,
        amount_received: 50_000,
        change_amount: 25_000,
      }),
      tx({
        id: 'tx-credit',
        created_at: localIso(3, 11),
        subtotal: 20_000,
        grand_total: 20_000,
        amount_received: 8_000,
        credit_customer_id: 'cust-1',
        credit_amount: 12_000,
      }),
    ],
    items: [
      {
        id: 'item-1',
        transaction_id: 'tx-cash',
        product_id: 'p1',
        product_name_snapshot: 'Beras',
        sku_snapshot: 'SKU-1',
        unit_price_snapshot: 15_000,
        quantity: 2,
        discount_amount: 5_000,
        line_total: 25_000,
      },
      {
        id: 'item-2',
        transaction_id: 'tx-credit',
        product_id: 'p1',
        product_name_snapshot: 'Beras',
        sku_snapshot: 'SKU-1',
        unit_price_snapshot: 20_000,
        quantity: 1,
        discount_amount: 0,
        line_total: 20_000,
      },
    ],
    refunds: [
      {
        id: 'refund-1',
        transaction_id: 'tx-cash',
        admin_id: 'admin-1',
        reason: 'Barang rusak',
        refund_total: 12_500,
        items: [
          {
            transaction_item_id: 'item-1',
            product_id: 'p1',
            product_name_snapshot: 'Beras',
            sku_snapshot: 'SKU-1',
            quantity: 1,
            refund_amount: 12_500,
          },
        ],
        created_at: localIso(5),
        sync_status: 'pending',
      },
    ],
    customerCredits: [
      {
        id: 'credit-1',
        customer_id: 'cust-1',
        customer_name_snapshot: 'Ibu Sari',
        transaction_id: 'tx-credit',
        source: 'transaction',
        principal_amount: 12_000,
        outstanding_amount: 7_000,
        status: 'partially_paid',
        note: null,
        created_by: 'kasir-1',
        version: 1,
        created_at: localIso(3, 11),
        updated_at: localIso(4),
        deleted_at: null,
      },
    ],
    creditPayments: [
      {
        id: 'credit-pay-1',
        credit_id: 'credit-1',
        customer_id: 'cust-1',
        kind: 'installment',
        amount: 5_000,
        excess_amount: 0,
        outstanding_after: 7_000,
        payment_method: 'cash',
        refund_id: null,
        actor_id: 'kasir-1',
        note: null,
        created_at: localIso(4),
        sync_status: 'pending',
      },
    ],
    supplierPurchases: [
      {
        id: 'purchase-1',
        supplier_id: 'supplier-1',
        supplier_name_snapshot: 'Supplier Berkah',
        purchase_date: '2026-12-02',
        total_amount: 60_000,
        paid_amount: 20_000,
        outstanding_amount: 40_000,
        status: 'partially_paid',
        note: null,
        created_by: 'admin-1',
        version: 1,
        created_at: localIso(2),
        updated_at: localIso(2),
        sync_status: 'pending',
      },
    ],
    supplierPayments: [
      {
        id: 'supplier-initial',
        purchase_id: 'purchase-1',
        supplier_id: 'supplier-1',
        kind: 'initial',
        amount: 20_000,
        outstanding_after: 40_000,
        payment_method: 'cash',
        actor_id: 'admin-1',
        note: null,
        created_at: localIso(2),
        sync_status: 'pending',
      },
      {
        id: 'supplier-installment',
        purchase_id: 'purchase-1',
        supplier_id: 'supplier-1',
        kind: 'installment',
        amount: 15_000,
        outstanding_after: 25_000,
        payment_method: 'bank_transfer_manual',
        actor_id: 'admin-1',
        note: null,
        created_at: localIso(4),
        sync_status: 'pending',
      },
    ],
    manualEntries: [
      manual({
        id: 'opening-inventory',
        debit_account: 'inventory',
        credit_account: 'capital',
        amount: 100_000,
        description: 'Persediaan awal',
      }),
      manual({
        id: 'opening-cash',
        debit_account: 'cash',
        credit_account: 'capital',
        amount: 50_000,
        description: 'Modal kas awal',
      }),
      manual({
        id: 'expense-1',
        entry_date: '2026-12-05',
        debit_account: 'operating_expense',
        credit_account: 'cash',
        amount: 7_000,
        description: 'Bayar listrik',
        created_at: localIso(5),
      }),
      manual({
        id: 'expense-1-reversal',
        entry_date: '2026-12-06',
        debit_account: 'cash',
        credit_account: 'operating_expense',
        amount: 7_000,
        description: 'Pembalik jurnal: salah catat',
        reversal_of_id: 'expense-1',
        created_at: localIso(6),
      }),
    ],
  };
}

describe('akuntansi lengkap (full_accounting)', () => {
  it('flag stabil mati bawaan dan tab akuntansi valid di URL laporan', () => {
    expect(FEATURE_REGISTRY.find((f) => f.key === 'full_accounting')?.status).toBe('stable');
    expect(isFeatureEnabled({ feature_flags: {} }, 'full_accounting')).toBe(false);
    expect(isFeatureEnabled({ feature_flags: { full_accounting: true } }, 'full_accounting')).toBe(true);
    expect(validateLaporanSearch({ tab: 'akuntansi' })).toEqual({ tab: 'akuntansi' });
    // Gelombang C lain tetap planned.
    for (const key of ['qris_connected', 'multi_branch', 'online_store']) {
      expect(FEATURE_REGISTRY.find((f) => f.key === key)?.status).toBe('planned');
    }
  });

  it('validasi jurnal manual menolak akun sama, nominal nol, dan tanggal mustahil', () => {
    const base = {
      entryDate: '2026-12-01',
      debitAccount: 'operating_expense',
      creditAccount: 'cash',
      amount: 1_000,
      description: 'Bayar listrik',
    };
    expect(validateManualJournalInput(base)).toEqual({ ok: true });
    expect(validateManualJournalInput({ ...base, creditAccount: 'operating_expense' }).ok).toBe(false);
    expect(validateManualJournalInput({ ...base, amount: 0 }).ok).toBe(false);
    expect(validateManualJournalInput({ ...base, amount: 1.5 }).ok).toBe(false);
    expect(validateManualJournalInput({ ...base, entryDate: '2026-02-31' }).ok).toBe(false);
    expect(validateManualJournalInput({ ...base, debitAccount: 'akun_ngawur' }).ok).toBe(false);
    expect(validateManualJournalInput({ ...base, description: 'x' }).ok).toBe(false);
  });

  it('jurnal otomatis per sumber seimbang dan tidak hitung ganda pembayaran awal/penyesuaian', () => {
    const { entries, warnings } = buildAccountingJournal(completeScenario());
    for (const entry of entries) {
      const debit = entry.lines.reduce((sum, row) => sum + row.debit, 0);
      const credit = entry.lines.reduce((sum, row) => sum + row.credit, 0);
      expect(debit, entry.id).toBe(credit);
    }
    const ids = entries.map((entry) => entry.id);
    expect(ids).toContain('auto:sale:tx-cash');
    expect(ids).toContain('auto:cogs:tx-cash');
    expect(ids).toContain('auto:refund:refund-1');
    expect(ids).toContain('auto:credit-payment:credit-pay-1');
    expect(ids).toContain('auto:supplier-purchase:purchase-1');
    expect(ids).toContain('auto:supplier-payment:supplier-installment');
    expect(ids).not.toContain('auto:supplier-payment:supplier-initial');
    expect(warnings.cogsIncomplete).toBe(false);

    const creditSale = entries.find((entry) => entry.id === 'auto:sale:tx-credit')!;
    expect(creditSale.lines).toContainEqual({ account: 'receivable', debit: 12_000, credit: 0 });
    expect(creditSale.lines).toContainEqual({ account: 'cash', debit: 8_000, credit: 0 });
    const cashSale = entries.find((entry) => entry.id === 'auto:sale:tx-cash')!;
    // Kembalian tidak dijurnal: kas masuk sebesar total bersih.
    expect(cashSale.lines).toContainEqual({ account: 'cash', debit: 25_000, credit: 0 });
    expect(cashSale.lines).toContainEqual({ account: 'sales_discount', debit: 5_000, credit: 0 });
  });

  it('neraca saldo, laba rugi, dan neraca seimbang pada skenario lengkap', () => {
    const { entries } = buildAccountingJournal(completeScenario());
    const period = { startDateKey: '2026-12-01', endDateKey: '2026-12-31' };
    const balances = buildAccountBalances(entries, period);
    const trial = buildTrialBalance(balances);
    expect(trial.balanced).toBe(true);
    expect(trial.totalDebit).toBe(trial.totalCredit);

    const profitLoss = buildProfitLoss(entries, period);
    expect(profitLoss).toMatchObject({
      sales: 37_500,
      salesDiscount: 5_000,
      totalIncome: 32_500,
      cogs: 20_000,
      grossProfit: 12_500,
      operatingExpense: 0,
      netProfit: 12_500,
    });

    const sheet = buildBalanceSheet(balances);
    expect(sheet).toMatchObject({
      cash: 55_500,
      bank: -15_000,
      receivable: 7_000,
      inventory: 140_000,
      totalAssets: 187_500,
      payable: 25_000,
      capital: 150_000,
      retainedEarnings: 12_500,
      totalLiabilitiesAndEquity: 187_500,
      balanced: true,
      difference: 0,
    });
  });

  it('buku besar memisahkan saldo awal dan mutasi periode', () => {
    const { entries } = buildAccountingJournal(completeScenario());
    const balances = buildAccountBalances(entries, {
      startDateKey: '2026-12-03',
      endDateKey: '2026-12-31',
    });
    const inventory = balances.find((row) => row.account.code === 'inventory')!;
    expect(inventory.openingBalance).toBe(160_000);
    expect(inventory.closingBalance).toBe(140_000);
    const cash = balances.find((row) => row.account.code === 'cash')!;
    expect(cash.openingBalance).toBe(30_000);
    expect(cash.closingBalance).toBe(55_500);
  });

  it('entri pembalik menandai jurnal asal dan menetralkan beban', () => {
    const { entries } = buildAccountingJournal(completeScenario());
    const original = entries.find((entry) => entry.manualEntryId === 'expense-1')!;
    const reversal = entries.find((entry) => entry.manualEntryId === 'expense-1-reversal')!;
    expect(original.reversedById).toBe('expense-1-reversal');
    expect(reversal.reversalOfId).toBe('expense-1');
    expect(reversal.sourceLabel).toBe('Jurnal Pembalik');
  });

  it('HPP tidak tersedia ditandai, bukan dikarang', () => {
    const input = completeScenario();
    input.products = [{ ...product, last_purchase_cost: null }];
    const { entries, warnings } = buildAccountingJournal(input);
    expect(warnings.cogsIncomplete).toBe(true);
    expect(warnings.cogsUnavailableQuantity).toBe(4);
    expect(entries.some((entry) => entry.id.startsWith('auto:cogs:'))).toBe(false);
    expect(entries.some((entry) => entry.id.startsWith('auto:refund-cogs:'))).toBe(false);
  });

  it('kelengkapan HPP: daftar produk tanpa harga beli dan tanda periode', () => {
    const input = completeScenario();
    const gula: ProductRecord = {
      ...product,
      id: 'p2',
      sku: 'SKU-2',
      name: 'Gula',
      last_purchase_cost: null,
    };
    const kopi: ProductRecord = {
      ...product,
      id: 'p3',
      sku: 'SKU-3',
      name: 'Kopi',
      last_purchase_cost: null,
      deleted_at: localIso(2),
    };
    input.products = [{ ...product, last_purchase_cost: null }, gula, kopi];
    const december = buildCogsCompleteness({
      products: input.products,
      transactions: input.transactions,
      items: input.items,
      refunds: input.refunds,
      period: { startDateKey: '2026-12-01', endDateKey: '2026-12-31' },
    });
    expect(december.periodIncomplete).toBe(true);
    expect(december.periodUnavailableQuantity).toBe(4);
    expect(december.periodProductCount).toBe(1);
    expect(december.productsWithoutCost.map((row) => row.product.name)).toEqual([
      'Beras',
      'Gula',
    ]);
    expect(december.productsWithoutCost[0]?.soldQuantityInPeriod).toBe(3);
    expect(december.productsWithoutCost[0]?.refundedQuantityInPeriod).toBe(1);
    expect(december.productsWithoutCost[1]?.soldQuantityInPeriod).toBe(0);

    const november = buildCogsCompleteness({
      products: input.products,
      transactions: input.transactions,
      items: input.items,
      refunds: input.refunds,
      period: { startDateKey: '2026-11-01', endDateKey: '2026-11-30' },
    });
    expect(november.periodIncomplete).toBe(false);
    expect(november.periodUnavailableQuantity).toBe(0);
    expect(november.productsWithoutCost).toHaveLength(2);

    const complete = buildCogsCompleteness({
      products: [product, { ...gula, last_purchase_cost: 8_000 }],
      transactions: input.transactions,
      items: input.items,
      refunds: input.refunds,
      period: { startDateKey: '2026-12-01', endDateKey: '2026-12-31' },
    });
    expect(complete.periodIncomplete).toBe(false);
    expect(complete.productsWithoutCost).toHaveLength(0);
  });

  it('pratinjau tutup buku: snapshot 31 Desember dan saldo awal tahun berikutnya seimbang', () => {
    const input = completeScenario();
    const { entries } = buildAccountingJournal(input);
    const preview = buildYearEndClosingPreview(entries, 2026);
    expect(preview.closingDateKey).toBe('2026-12-31');
    expect(preview.openingDateKey).toBe('2027-01-01');
    expect(preview.balanced).toBe(true);
    expect(preview.totalOpeningDebit).toBe(preview.totalOpeningCredit);
    const cash = preview.rows.find((row) => row.account.code === 'cash')!;
    expect(cash.openingBalance).toBe(cash.closingBalance);
    expect(cash.sourceEntryCount).toBeGreaterThan(0);
    expect(cash.sourceEntryIds.length).toBe(cash.sourceEntryCount);
    const sales = preview.rows.find((row) => row.account.code === 'sales')!;
    expect(sales.closingBalance).not.toBe(0);
    expect(sales.openingBalance).toBe(0);
    expect(preview.retainedEarnings).toBe(preview.balanceSheet.retainedEarnings);
    // Jurnal tahun berikutnya tidak masuk snapshot 2026.
    const nextYear = buildYearEndClosingPreview(
      [
        ...entries,
        {
          id: 'auto:sale:2027',
          dateKey: '2027-01-05',
          occurredAt: localIso(5),
          source: 'automatic' as const,
          sourceLabel: 'Penjualan',
          description: 'Penjualan 2027',
          lines: [
            { account: 'cash' as const, debit: 999_000, credit: 0 },
            { account: 'sales' as const, debit: 0, credit: 999_000 },
          ],
          manualEntryId: null,
          reversalOfId: null,
          reversedById: null,
        },
      ],
      2026,
    );
    expect(nextYear.rows.find((row) => row.account.code === 'cash')?.closingBalance).toBe(
      cash.closingBalance,
    );
  });

  it('utang manual dan cicilannya dikecualikan dari jurnal otomatis', () => {
    const input = completeScenario();
    input.customerCredits = [
      ...(input.customerCredits ?? []),
      {
        id: 'credit-manual',
        customer_id: 'cust-2',
        customer_name_snapshot: 'Pak Budi',
        transaction_id: null,
        source: 'manual',
        principal_amount: 9_000,
        outstanding_amount: 4_000,
        status: 'partially_paid',
        note: null,
        created_by: 'admin-1',
        version: 1,
        created_at: localIso(3),
        updated_at: localIso(4),
        deleted_at: null,
      },
    ];
    input.creditPayments = [
      ...(input.creditPayments ?? []),
      {
        id: 'credit-manual-pay',
        credit_id: 'credit-manual',
        customer_id: 'cust-2',
        kind: 'installment',
        amount: 5_000,
        excess_amount: 0,
        outstanding_after: 4_000,
        payment_method: 'cash',
        refund_id: null,
        actor_id: 'kasir-1',
        note: null,
        created_at: localIso(4),
        sync_status: 'pending',
      },
      {
        id: 'credit-refund-adjustment',
        credit_id: 'credit-1',
        customer_id: 'cust-1',
        kind: 'refund_adjustment',
        amount: 1_000,
        excess_amount: 0,
        outstanding_after: 6_000,
        payment_method: null,
        refund_id: 'refund-x',
        actor_id: 'admin-1',
        note: null,
        created_at: localIso(5),
        sync_status: 'pending',
      },
    ];
    const { entries, warnings } = buildAccountingJournal(input);
    expect(warnings.excludedManualCreditCount).toBe(1);
    expect(warnings.excludedManualCreditPaymentCount).toBe(1);
    expect(entries.some((entry) => entry.id === 'auto:credit-payment:credit-manual-pay')).toBe(false);
    expect(entries.some((entry) => entry.id === 'auto:credit-payment:credit-refund-adjustment')).toBe(false);
  });

  it('refund utang mengurangi piutang dan kelebihan kembali ke kas', () => {
    const input = completeScenario();
    input.refunds = [
      {
        id: 'refund-credit',
        transaction_id: 'tx-credit',
        admin_id: 'admin-1',
        reason: 'Barang kembali',
        refund_total: 20_000,
        credit_adjustment_amount: 12_000,
        credit_excess_amount: 8_000,
        items: [],
        created_at: localIso(5),
        sync_status: 'pending',
      },
    ];
    const { entries } = buildAccountingJournal(input);
    const refund = entries.find((entry) => entry.id === 'auto:refund:refund-credit')!;
    expect(refund.lines).toContainEqual({ account: 'sales', debit: 20_000, credit: 0 });
    expect(refund.lines).toContainEqual({ account: 'receivable', debit: 0, credit: 12_000 });
    expect(refund.lines).toContainEqual({ account: 'cash', debit: 0, credit: 8_000 });
  });

  it('ekspor CSV jurnal dan laba rugi berisi baris periode', () => {
    const { entries } = buildAccountingJournal(completeScenario());
    const period = { startDateKey: '2026-12-01', endDateKey: '2026-12-31' };
    const journalCsv = generateJournalCsv(entries, period);
    expect(journalCsv).toContain('Tanggal,Sumber,Keterangan,Kode Akun,Akun,Debit,Kredit');
    expect(journalCsv).toContain('Manual');
    expect(journalCsv).toContain('Otomatis');
    const profitLossCsv = generateProfitLossCsv(buildProfitLoss(entries, period), period);
    expect(profitLossCsv).toContain('Penjualan Bersih,32500');
    expect(profitLossCsv).toContain('Laba Usaha,12500');
    expect(profitLossCsv).toContain('Laba Bersih,12500');
  });

  it('memisahkan Pendapatan Lain dari Laba Kotor dan Laba Usaha sesuai standar SAK EMKM', () => {
    const input = completeScenario();
    input.manualEntries = [
      ...(input.manualEntries ?? []),
      manual({
        id: 'other-inc-1',
        entry_date: '2026-12-07',
        debit_account: 'cash',
        credit_account: 'other_income',
        amount: 10_000,
        description: 'Sewa lapak parkir',
        created_at: localIso(7),
      }),
      manual({
        id: 'opex-1',
        entry_date: '2026-12-08',
        debit_account: 'operating_expense',
        credit_account: 'cash',
        amount: 2_500,
        description: 'Biaya plastik kemasan',
        created_at: localIso(8),
      }),
      manual({
        id: 'other-exp-1',
        entry_date: '2026-12-09',
        debit_account: 'other_expense',
        credit_account: 'cash',
        amount: 1_500,
        description: 'Biaya administrasi bank',
        created_at: localIso(9),
      }),
    ];
    const { entries } = buildAccountingJournal(input);
    const period = { startDateKey: '2026-12-01', endDateKey: '2026-12-31' };
    const pl = buildProfitLoss(entries, period);
    expect(pl).toMatchObject({
      sales: 37_500,
      salesDiscount: 5_000,
      netSales: 32_500,
      cogs: 20_000,
      grossProfit: 12_500, // Tidak mencampur Pendapatan Lain 10_000
      operatingExpense: 2_500,
      operatingProfit: 10_000,
      otherIncome: 10_000,
      otherExpense: 1_500,
      netProfit: 18_500,
    });
    const sheet = buildBalanceSheet(buildAccountBalances(entries, period));
    expect(sheet.balanced).toBe(true);
    expect(sheet.retainedEarnings).toBe(18_500);
  });

  it('menghitung rasio keuangan, menangani pembagi nol, dan merekonsiliasi arus kas', () => {
    const { entries } = buildAccountingJournal(completeScenario());
    const period = { startDateKey: '2026-12-03', endDateKey: '2026-12-31' };
    const balances = buildAccountBalances(entries, period);
    const pl = buildProfitLoss(entries, period);
    const sheet = buildBalanceSheet(balances);

    const ratios = buildAccountingRatios(pl, sheet);
    expect(ratios.grossMarginPct).toBe(38.5);
    expect(ratios.operatingMarginPct).toBe(38.5);
    expect(ratios.netMarginPct).toBe(38.5);
    expect(ratios.discountRatioPct).toBe(13.3);
    expect(ratios.currentRatio).toBe(7.5);
    expect(ratios.quickRatio).toBe(1.9);
    expect(ratios.debtToEquityRatio).toBe(0.15);
    expect(ratios.workingCapital).toBe(162_500);
    expect(ratios.liquidCash).toBe(40_500);

    // Kasus pembagi nol (belum ada penjualan/utang/ekuitas)
    const emptyBalances = buildAccountBalances([], period);
    const emptyRatios = buildAccountingRatios(
      buildProfitLoss([], period),
      buildBalanceSheet(emptyBalances),
    );
    expect(emptyRatios.grossMarginPct).toBeNull();
    expect(emptyRatios.currentRatio).toBeNull();
    expect(emptyRatios.quickRatio).toBeNull();
    expect(emptyRatios.debtToEquityRatio).toBeNull();

    // Rekonsiliasi arus kas periode (opening 30_000 -> closing 40_500)
    const cashFlow = buildAccountingCashFlow(entries, balances, period);
    expect(cashFlow.openingCashAndBank).toBe(30_000);
    expect(cashFlow.salesInflow).toBe(33_000);
    expect(cashFlow.receivableInflow).toBe(5_000);
    expect(cashFlow.supplierPaymentOutflow).toBe(15_000);
    expect(cashFlow.refundOutflow).toBe(12_500);
    expect(cashFlow.netCashFlow).toBe(10_500);
    expect(cashFlow.closingCashAndBank).toBe(40_500);
    expect(cashFlow.reconciled).toBe(true);
  });

  it('membandingkan periode berjalan terhadap periode sebelumnya dan mendiagnosis anomali saldo', () => {
    const { entries, warnings } = buildAccountingJournal(completeScenario());
    const currentPeriod = { startDateKey: '2026-12-03', endDateKey: '2026-12-09' };
    const previousPeriod = resolvePreviousAccountingPeriod(currentPeriod, 7);
    expect(previousPeriod).toEqual({
      startDateKey: '2026-11-26',
      endDateKey: '2026-12-02',
    });

    const comparison = buildAccountingPeriodComparison(entries, currentPeriod, previousPeriod);
    const netSalesRow = comparison.metrics.find((m) => m.key === 'netSales')!;
    expect(netSalesRow.current).toBe(32_500);
    expect(netSalesRow.previous).toBe(0);
    expect(netSalesRow.delta).toBe(32_500);
    expect(netSalesRow.deltaPct).toBeNull();

    const balances = buildAccountBalances(entries, currentPeriod);
    const trialBalance = buildTrialBalance(balances);
    const balanceSheet = buildBalanceSheet(balances);
    const profitLoss = buildProfitLoss(entries, currentPeriod);
    const ratios = buildAccountingRatios(profitLoss, balanceSheet);
    const cashFlow = buildAccountingCashFlow(entries, balances, currentPeriod);

    const diagnostics = buildAccountingDiagnostics({
      trialBalance,
      balanceSheet,
      profitLoss,
      ratios,
      cashFlow,
      warnings,
      periodEntryCount: entries.length,
    });
    expect(diagnostics.some((d) => d.id === 'balance-ok' && d.severity === 'ok')).toBe(true);
    // Bank negatif (-15.000) di skenario karena cicilan transfer tanpa saldo bank awal
    expect(
      diagnostics.some(
        (d) =>
          d.id === 'negative-asset-balance' &&
          d.severity === 'warning' &&
          d.title.includes('Bank/QRIS/Transfer'),
      ),
    ).toBe(true);

    // Validasi URL section=analisa dan CSV Neraca + Analisa
    expect(validateLaporanSearch({ tab: 'akuntansi', section: 'analisa' })).toEqual({
      tab: 'akuntansi',
      section: 'analisa',
    });
    const balanceSheetCsv = generateBalanceSheetCsv(balanceSheet, currentPeriod.endDateKey);
    expect(balanceSheetCsv).toContain('Neraca Sederhana,Per 2026-12-09');
    expect(balanceSheetCsv).toContain('Aset,Total Aset,187500');

    const analysisCsv = generateAccountingAnalysisCsv({
      period: currentPeriod,
      ratios,
      cashFlow,
      comparison,
      diagnostics,
    });
    expect(analysisCsv).toContain('Analisa Keuangan,2026-12-03 s.d. 2026-12-09');
    expect(analysisCsv).toContain('Margin Laba Kotor,38.5%');
    expect(analysisCsv).toContain('Arus Kas Bersih Periode,10500');
  });
});
