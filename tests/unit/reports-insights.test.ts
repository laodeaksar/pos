import { describe, expect, it } from 'vitest';
import {
  buildDailyReportSummary,
  buildReportInsights,
  buildSalesTrendSeries,
  formatCompactRupiah,
} from '@/features/reports/reports.logic';
import type { DailyExpenseRecord, TransactionRecord } from '@/lib/db/schema';

function makeTx(id: string, iso: string, grandTotal: number): TransactionRecord {
  return {
    id,
    receipt_number: `STR-${id}`,
    cashier_id: 'cashier-1',
    device_id: 'dev-1',
    status: 'completed',
    subtotal: grandTotal,
    discount_total: 0,
    tax_total: 0,
    grand_total: grandTotal,
    payment_method: 'cash',
    amount_received: grandTotal,
    change_amount: 0,
    payment_reference: null,
    created_at: iso,
    sync_status: 'synced',
    synced_at: iso,
  };
}

describe('Reports trend chart & quick insights helpers', () => {
  it('formatCompactRupiah memformat sumbu Rupiah ringkas secara tepat', () => {
    expect(formatCompactRupiah(0)).toBe('0');
    expect(formatCompactRupiah(750)).toBe('750');
    expect(formatCompactRupiah(50_000)).toBe('50rb');
    expect(formatCompactRupiah(150_000)).toBe('150rb');
    expect(formatCompactRupiah(1_250_000)).toBe('1,3jt');
    expect(formatCompactRupiah(2_000_000)).toBe('2jt');
    expect(formatCompactRupiah(1_500_000_000)).toBe('1,5M');
  });

  it('buildSalesTrendSeries mengisi hari kosong dan menjumlahkan penjualan serta pengeluaran', () => {
    const txs = [
      makeTx('1', '2026-12-28T05:00:00.000Z', 100_000),
      makeTx('2', '2026-12-28T06:00:00.000Z', 50_000),
      makeTx('3', '2026-12-30T05:00:00.000Z', 250_000),
    ];
    const summaryDay1 = buildDailyReportSummary('2026-12-28', txs, [], []);
    const summaryDay3 = buildDailyReportSummary('2026-12-30', txs, [], []);
    const combinedRows = [...summaryDay1.rows, ...summaryDay3.rows];
    const expenses: DailyExpenseRecord[] = [
      {
        id: 'exp-1',
        expense_date: '2026-12-29',
        category: 'Plastik & Kemasan',
        amount: 30_000,
        payment_method: 'cash',
        note: 'Plastik',
        drawer_movement_id: null,
        created_by: 'admin',
        created_by_name_snapshot: 'Admin',
        version: 1,
        created_at: '2026-12-29T04:00:00.000Z',
        updated_at: '2026-12-29T04:00:00.000Z',
        deleted_at: null,
        sync_status: 'synced',
      },
      {
        id: 'exp-del',
        expense_date: '2026-12-29',
        category: 'Lainnya',
        amount: 99_000,
        payment_method: 'cash',
        note: 'Dihapus',
        drawer_movement_id: null,
        created_by: 'admin',
        created_by_name_snapshot: 'Admin',
        version: 2,
        created_at: '2026-12-29T04:00:00.000Z',
        updated_at: '2026-12-29T04:05:00.000Z',
        deleted_at: '2026-12-29T04:05:00.000Z',
        sync_status: 'synced',
      },
    ];

    const series = buildSalesTrendSeries({
      startDateKey: '2026-12-28',
      endDateKey: '2026-12-30',
      rows: combinedRows,
      expenses,
    });

    expect(series).toHaveLength(3);
    expect(series[0]?.netSales).toBe(150_000);
    expect(series[0]?.transactionCount).toBe(2);
    expect(series[1]?.netSales).toBe(0);
    expect(series[1]?.expenses).toBe(30_000);
    expect(series[2]?.netSales).toBe(250_000);

    const insights = buildReportInsights(
      {
        ...summaryDay1,
        transactionCount: 3,
        grossSales: 400_000,
        refundTotal: 40_000,
        netSales: 360_000,
      },
      series,
      30_000,
    );

    expect(insights.dayCount).toBe(3);
    expect(insights.averageOrderValue).toBe(120_000);
    expect(insights.averageDailySales).toBe(120_000);
    expect(insights.refundRatePercent).toBe(10);
    expect(insights.expenseRatioPercent).toBe(8.3);
    expect(insights.peakDay?.dateKey).toBe('2026-12-30');
  });
});
