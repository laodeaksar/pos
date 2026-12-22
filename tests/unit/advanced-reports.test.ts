import { describe, expect, it } from 'vitest';
import {
  buildAdvancedReport,
  countAdvancedReportDays,
  resolveAdvancedReportPeriod,
  shiftAdvancedReportDateKey,
} from '@/lib/advanced-reports';
import type {
  ProductRecord,
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
  UserCacheRecord,
} from '@/lib/db/schema';
import { getLocalDateKey } from '@/features/reports/reports.logic';
import { validateLaporanSearch } from '@/lib/route-search';

/** ISO UTC dari waktu lokal perangkat, seperti data transaksi tersimpan. */
function localIso(year: number, month: number, day: number, hour = 10, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute).toISOString();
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

function item(
  partial: Partial<TransactionItemRecord> &
    Pick<TransactionItemRecord, 'id' | 'transaction_id' | 'product_id'>,
): TransactionItemRecord {
  return {
    product_name_snapshot: partial.product_id,
    sku_snapshot: `SKU-${partial.product_id}`,
    unit_price_snapshot: 10_000,
    quantity: 1,
    discount_amount: 0,
    line_total: 10_000,
    ...partial,
  };
}

function product(
  partial: Partial<ProductRecord> & Pick<ProductRecord, 'id' | 'name'>,
): ProductRecord {
  return {
    sku: `SKU-${partial.id}`,
    barcode: null,
    category_id: null,
    price: 10_000,
    wholesale_price: null,
    last_purchase_cost: null,
    stock_on_hand: 20,
    low_stock_threshold: 5,
    is_active: true,
    version: 1,
    created_at: localIso(2026, 12, 1),
    updated_at: localIso(2026, 12, 1),
    deleted_at: null,
    ...partial,
  };
}

const CASHIERS: UserCacheRecord[] = [
  {
    id: 'kasir-1',
    name: 'Sari Kasir',
    role: 'cashier',
    is_active: true,
    updated_at: localIso(2026, 12, 1),
  },
  {
    id: 'kasir-2',
    name: 'Budi Kasir',
    role: 'cashier',
    is_active: true,
    updated_at: localIso(2026, 12, 1),
  },
];

describe('Laporan Lanjutan (advanced_reports, pure logic)', () => {
  it('periode rentang inklusif mengikuti tanggal akhir terpilih', () => {
    expect(resolveAdvancedReportPeriod('2026-12-22', 1)).toEqual({
      startDateKey: '2026-12-22',
      endDateKey: '2026-12-22',
    });
    expect(resolveAdvancedReportPeriod('2026-12-22', 7)).toEqual({
      startDateKey: '2026-12-16',
      endDateKey: '2026-12-22',
    });
    expect(resolveAdvancedReportPeriod('2027-01-05', 30)).toEqual({
      startDateKey: '2026-12-07',
      endDateKey: '2027-01-05',
    });
    expect(countAdvancedReportDays({ startDateKey: '2026-12-16', endDateKey: '2026-12-22' })).toBe(7);
    expect(countAdvancedReportDays({ startDateKey: '2026-12-22', endDateKey: '2026-12-16' })).toBe(1);
    expect(shiftAdvancedReportDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(validateLaporanSearch({ tab: 'lanjutan' })).toEqual({ tab: 'lanjutan' });
    expect(validateLaporanSearch({ tab: 'tidak-ada' })).toEqual({});
  });

  it('produk terlaris dan margin bersih setelah refund; tanpa harga beli margin tidak tersedia', () => {
    const transactions = [
      tx({ id: 'tx-1', created_at: localIso(2026, 12, 20, 9), grand_total: 75_000 }),
      tx({ id: 'tx-2', created_at: localIso(2026, 12, 21, 14), grand_total: 30_000, cashier_id: 'kasir-2' }),
      // Di luar periode: tidak ikut terhitung.
      tx({ id: 'tx-luar', created_at: localIso(2026, 12, 10, 9), grand_total: 999_000 }),
    ];
    const items = [
      item({
        id: 'ti-1',
        transaction_id: 'tx-1',
        product_id: 'beras',
        product_name_snapshot: 'Beras 5kg',
        unit_price_snapshot: 15_000,
        quantity: 5,
        line_total: 75_000,
      }),
      item({
        id: 'ti-2',
        transaction_id: 'tx-2',
        product_id: 'gula',
        product_name_snapshot: 'Gula 1kg',
        unit_price_snapshot: 15_000,
        quantity: 2,
        line_total: 30_000,
      }),
      item({
        id: 'ti-luar',
        transaction_id: 'tx-luar',
        product_id: 'beras',
        quantity: 99,
        line_total: 999_000,
      }),
    ];
    const refunds: RefundRecord[] = [
      {
        id: 'ref-1',
        transaction_id: 'tx-1',
        admin_id: 'admin-1',
        reason: 'Kemasan rusak',
        refund_total: 30_000,
        items: [
          {
            transaction_item_id: 'ti-1',
            product_id: 'beras',
            product_name_snapshot: 'Beras 5kg',
            sku_snapshot: 'SKU-beras',
            quantity: 2,
            refund_amount: 30_000,
          },
        ],
        // Refund dicatat sesudah periode berakhir: tetap mengurangi
        // penjualan asalnya, sama seperti laporan harian MVP.
        created_at: localIso(2026, 12, 25, 9),
        sync_status: 'pending',
      },
    ];
    const products = [
      product({ id: 'beras', name: 'Beras 5kg', last_purchase_cost: 10_000, stock_on_hand: 9 }),
      product({ id: 'gula', name: 'Gula 1kg', last_purchase_cost: null, stock_on_hand: 40 }),
    ];

    const report = buildAdvancedReport({
      period: { startDateKey: '2026-12-16', endDateKey: '2026-12-22' },
      transactions,
      items,
      refunds,
      products,
      cashiers: CASHIERS,
    });

    expect(report.dayCount).toBe(7);
    expect(report.transactionCount).toBe(2);
    expect(report.grossSales).toBe(105_000);
    expect(report.refundTotal).toBe(30_000);
    expect(report.netSales).toBe(75_000);

    const beras = report.products.find((row) => row.productId === 'beras')!;
    expect(beras.grossQuantity).toBe(5);
    expect(beras.refundedQuantity).toBe(2);
    expect(beras.quantitySold).toBe(3);
    expect(beras.netRevenue).toBe(45_000);
    expect(beras.averageUnitPrice).toBe(15_000);
    // Margin = omzet bersih - qty bersih x harga beli terakhir.
    expect(beras.margin).toBe(45_000 - 3 * 10_000);
    expect(beras.marginPercent).toBe(33.3);

    const gula = report.products.find((row) => row.productId === 'gula')!;
    expect(gula.quantitySold).toBe(2);
    expect(gula.lastPurchaseCost).toBeNull();
    expect(gula.margin).toBeNull();
    expect(gula.marginPercent).toBeNull();

    // Terlaris dulu berdasarkan qty bersih.
    expect(report.products[0]?.productId).toBe('beras');
  });

  it('penjualan per jam (zona perangkat) dan per kasir bersih setelah refund', () => {
    const transactions = [
      tx({ id: 'tx-pagi', created_at: localIso(2026, 12, 22, 8, 15), grand_total: 50_000 }),
      tx({ id: 'tx-pagi-2', created_at: localIso(2026, 12, 22, 8, 45), grand_total: 20_000 }),
      tx({
        id: 'tx-sore',
        created_at: localIso(2026, 12, 22, 17, 5),
        grand_total: 40_000,
        cashier_id: 'kasir-2',
      }),
      tx({
        id: 'tx-asing',
        created_at: localIso(2026, 12, 22, 17, 30),
        grand_total: 10_000,
        cashier_id: 'kasir-tidak-dikenal-123',
      }),
    ];
    const items = [
      item({ id: 'ti-1', transaction_id: 'tx-pagi', product_id: 'beras', quantity: 3, line_total: 50_000 }),
      item({ id: 'ti-2', transaction_id: 'tx-sore', product_id: 'beras', quantity: 2, line_total: 40_000 }),
    ];
    const refunds: RefundRecord[] = [
      {
        id: 'ref-1',
        transaction_id: 'tx-pagi',
        admin_id: 'admin-1',
        reason: 'Salah ambil',
        refund_total: 10_000,
        items: [
          {
            transaction_item_id: 'ti-1',
            product_id: 'beras',
            product_name_snapshot: 'Beras',
            sku_snapshot: 'SKU-beras',
            quantity: 1,
            refund_amount: 10_000,
          },
        ],
        created_at: localIso(2026, 12, 22, 9),
        sync_status: 'pending',
      },
    ];

    const report = buildAdvancedReport({
      period: { startDateKey: '2026-12-22', endDateKey: '2026-12-22' },
      transactions,
      items,
      refunds,
      products: [product({ id: 'beras', name: 'Beras' })],
      cashiers: CASHIERS,
    });

    expect(report.hourly).toHaveLength(24);
    const jam8 = report.hourly[8]!;
    expect(jam8.transactionCount).toBe(2);
    expect(jam8.grossTotal).toBe(70_000);
    expect(jam8.refundTotal).toBe(10_000);
    expect(jam8.netTotal).toBe(60_000);
    expect(report.hourly[17]?.netTotal).toBe(50_000);
    expect(report.hourly[3]?.transactionCount).toBe(0);
    expect(report.hourly.reduce((sum, row) => sum + row.netTotal, 0)).toBe(report.netSales);

    const sari = report.cashiers.find((row) => row.cashierId === 'kasir-1')!;
    expect(sari.cashierName).toBe('Sari Kasir');
    expect(sari.transactionCount).toBe(2);
    expect(sari.itemsSold).toBe(2); // 3 - 1 refund
    expect(sari.netTotal).toBe(60_000);
    const asing = report.cashiers.find((row) => row.cashierId === 'kasir-tidak-dikenal-123')!;
    expect(asing.cashierName).toContain('Kasir (');
    expect(report.cashiers.reduce((sum, row) => sum + row.netTotal, 0)).toBe(report.netSales);
  });

  it('prediksi stok: rata-rata harian periode, habis <= 7 hari, dan tanpa penjualan tidak ada data', () => {
    const transactions = [
      tx({ id: 'tx-1', created_at: localIso(2026, 12, 20), grand_total: 210_000 }),
    ];
    const items = [
      // 14 terjual bersih dalam 7 hari = 2/hari; stok 9 -> 4,5 hari.
      item({ id: 'ti-1', transaction_id: 'tx-1', product_id: 'beras', quantity: 14, line_total: 210_000 }),
      // Terjual tetapi direfund penuh: qty bersih 0 = tidak ada data.
      item({ id: 'ti-2', transaction_id: 'tx-1', product_id: 'kopi', quantity: 2, line_total: 20_000 }),
      // Stok habis dan masih terjual.
      item({ id: 'ti-3', transaction_id: 'tx-1', product_id: 'susu', quantity: 7, line_total: 70_000 }),
    ];
    const refunds: RefundRecord[] = [
      {
        id: 'ref-1',
        transaction_id: 'tx-1',
        admin_id: 'admin-1',
        reason: 'Batal',
        refund_total: 20_000,
        items: [
          {
            transaction_item_id: 'ti-2',
            product_id: 'kopi',
            product_name_snapshot: 'Kopi',
            sku_snapshot: 'SKU-kopi',
            quantity: 2,
            refund_amount: 20_000,
          },
        ],
        created_at: localIso(2026, 12, 20, 12),
        sync_status: 'pending',
      },
    ];
    const products = [
      product({ id: 'beras', name: 'Beras', stock_on_hand: 9 }),
      product({ id: 'gula', name: 'Gula', stock_on_hand: 100 }),
      product({ id: 'kopi', name: 'Kopi', stock_on_hand: 3 }),
      product({ id: 'susu', name: 'Susu', stock_on_hand: 0 }),
      product({ id: 'nonaktif', name: 'Produk Nonaktif', stock_on_hand: 1, is_active: false }),
      product({
        id: 'terhapus',
        name: 'Produk Terhapus',
        stock_on_hand: 1,
        deleted_at: localIso(2026, 12, 21),
      }),
    ];

    const report = buildAdvancedReport({
      period: resolveAdvancedReportPeriod('2026-12-22', 7),
      transactions,
      items,
      refunds,
      products,
      cashiers: CASHIERS,
    });

    const beras = report.stockForecast.find((row) => row.productId === 'beras')!;
    expect(beras.quantitySold).toBe(14);
    expect(beras.averageDailySales).toBe(2);
    expect(beras.estimatedDaysLeft).toBe(4.5);
    expect(beras.status).toBe('runs_out_soon');

    const susu = report.stockForecast.find((row) => row.productId === 'susu')!;
    expect(susu.estimatedDaysLeft).toBe(0);
    expect(susu.status).toBe('out_of_stock');

    for (const id of ['gula', 'kopi']) {
      const row = report.stockForecast.find((r) => r.productId === id)!;
      expect(row.status).toBe('no_sales_data');
      expect(row.estimatedDaysLeft).toBeNull();
    }

    // Produk nonaktif/terhapus tidak ikut prediksi; yang habis tercepat dulu,
    // tanpa data penjualan di akhir.
    expect(report.stockForecast.map((row) => row.productId)).toEqual([
      'susu',
      'beras',
      'kopi',
      'gula',
    ]);
    expect(report.runsOutSoonCount).toBe(2);
    // Produk refund penuh tidak tampil sebagai terlaris.
    expect(report.products.some((row) => row.productId === 'kopi')).toBe(false);
  });

  it('periode kosong: semua nol, jam lengkap, prediksi tanpa data', () => {
    const report = buildAdvancedReport({
      period: { startDateKey: '2026-12-22', endDateKey: '2026-12-22' },
      transactions: [],
      items: [],
      refunds: [],
      products: [product({ id: 'beras', name: 'Beras', stock_on_hand: 5 })],
      cashiers: [],
    });

    expect(report.transactionCount).toBe(0);
    expect(report.grossSales).toBe(0);
    expect(report.netSales).toBe(0);
    expect(report.products).toEqual([]);
    expect(report.cashiers).toEqual([]);
    expect(report.hourly).toHaveLength(24);
    expect(report.hourly.every((row) => row.netTotal === 0)).toBe(true);
    expect(report.stockForecast[0]?.status).toBe('no_sales_data');
    expect(report.runsOutSoonCount).toBe(0);
  });

  it('margin negatif dan harga beli nol tetap dihitung apa adanya', () => {
    const report = buildAdvancedReport({
      period: { startDateKey: getLocalDateKey(new Date(2026, 11, 22)), endDateKey: '2026-12-22' },
      transactions: [tx({ id: 'tx-1', created_at: localIso(2026, 12, 22), grand_total: 16_000 })],
      items: [
        item({ id: 'ti-1', transaction_id: 'tx-1', product_id: 'rugi', quantity: 2, line_total: 16_000 }),
        item({ id: 'ti-2', transaction_id: 'tx-1', product_id: 'gratis', quantity: 1, line_total: 0 }),
      ],
      refunds: [],
      products: [
        product({ id: 'rugi', name: 'Dijual Rugi', last_purchase_cost: 10_000 }),
        product({ id: 'gratis', name: 'Harga Beli Nol', last_purchase_cost: 0 }),
      ],
    });

    const rugi = report.products.find((row) => row.productId === 'rugi')!;
    expect(rugi.margin).toBe(-4_000);
    expect(rugi.marginPercent).toBe(-25);
    const gratis = report.products.find((row) => row.productId === 'gratis')!;
    expect(gratis.lastPurchaseCost).toBe(0);
    expect(gratis.margin).toBe(0);
    expect(gratis.marginPercent).toBeNull(); // omzet 0
  });
});
