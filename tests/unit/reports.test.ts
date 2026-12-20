import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDailyReportSummary,
  escapeCsvCell,
  generateDailyReportCsv,
  getLocalDateKey,
  shiftLocalDateKey,
} from '@/features/reports/reports.logic';
import type {
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';

describe('Laporan Harian & Ekspor CSV (pure logic)', () => {
  it('menggeser dan memformat kunci tanggal lokal dengan benar', () => {
    expect(shiftLocalDateKey('2026-12-16', -1)).toBe('2026-12-15');
    expect(shiftLocalDateKey('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('menghitung total penjualan harian, per metode pembayaran, refund, dan produk terlaris secara akurat', () => {
    const targetDay = new Date(2026, 11, 16, 10, 15, 0); // 16 Des 2026 waktu lokal
    const otherDay = new Date(2026, 11, 15, 19, 0, 0);
    const targetKey = getLocalDateKey(targetDay);

    const transactions: TransactionRecord[] = [
      {
        id: 'tx-1',
        receipt_number: 'POS-20261216-001',
        cashier_id: 'cashier-1',
        device_id: 'dev-1',
        status: 'completed',
        subtotal: 30_000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 30_000,
        payment_method: 'cash',
        amount_received: 50_000,
        change_amount: 20_000,
        payment_reference: null,
        sync_status: 'pending',
        created_at: targetDay.toISOString(),
        synced_at: null,
      },
      {
        id: 'tx-2',
        receipt_number: 'POS-20261216-002',
        cashier_id: 'cashier-1',
        device_id: 'dev-1',
        status: 'partially_refunded',
        subtotal: 50_000,
        discount_total: 5_000,
        tax_total: 0,
        grand_total: 45_000,
        payment_method: 'qris_manual',
        amount_received: 45_000,
        change_amount: 0,
        payment_reference: 'QR-9988',
        sync_status: 'synced',
        created_at: new Date(2026, 11, 16, 14, 30, 0).toISOString(),
        synced_at: new Date(2026, 11, 16, 14, 35, 0).toISOString(),
      },
      {
        id: 'tx-3',
        receipt_number: 'POS-20261216-003',
        cashier_id: 'cashier-1',
        device_id: 'dev-1',
        status: 'completed',
        subtotal: 25_000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 25_000,
        payment_method: 'bank_transfer_manual',
        amount_received: 25_000,
        change_amount: 0,
        payment_reference: 'TRF-1122',
        sync_status: 'pending',
        created_at: new Date(2026, 11, 16, 16, 0, 0).toISOString(),
        synced_at: null,
      },
      {
        id: 'tx-kemarin',
        receipt_number: 'POS-20261215-999',
        cashier_id: 'cashier-1',
        device_id: 'dev-1',
        status: 'completed',
        subtotal: 99_000,
        discount_total: 0,
        tax_total: 0,
        grand_total: 99_000,
        payment_method: 'cash',
        amount_received: 100_000,
        change_amount: 1_000,
        payment_reference: null,
        sync_status: 'synced',
        created_at: otherDay.toISOString(),
        synced_at: otherDay.toISOString(),
      },
    ];

    const items: TransactionItemRecord[] = [
      {
        id: 'ti-1',
        transaction_id: 'tx-1',
        product_id: 'prod-beras',
        product_name_snapshot: 'Beras 5kg',
        sku_snapshot: 'SMB-001',
        unit_price_snapshot: 15_000,
        quantity: 2,
        discount_amount: 0,
        line_total: 30_000,
      },
      {
        id: 'ti-2',
        transaction_id: 'tx-2',
        product_id: 'prod-minyak',
        product_name_snapshot: 'Minyak 1L',
        sku_snapshot: 'SMB-002',
        unit_price_snapshot: 25_000,
        quantity: 2,
        discount_amount: 0,
        line_total: 50_000,
      },
      {
        id: 'ti-3',
        transaction_id: 'tx-3',
        product_id: 'prod-beras',
        product_name_snapshot: 'Beras 5kg',
        sku_snapshot: 'SMB-001',
        unit_price_snapshot: 25_000,
        quantity: 1,
        discount_amount: 0,
        line_total: 25_000,
      },
    ];

    const refunds: RefundRecord[] = [
      {
        id: 'ref-1',
        transaction_id: 'tx-2',
        admin_id: 'admin-1',
        reason: 'Kemasan penyok',
        refund_total: 22_500,
        items: [
          {
            transaction_item_id: 'ti-2',
            product_id: 'prod-minyak',
            product_name_snapshot: 'Minyak 1L',
            sku_snapshot: 'SMB-002',
            quantity: 1,
            refund_amount: 22_500,
          },
        ],
        created_at: new Date(2026, 11, 16, 15, 0, 0).toISOString(),
        sync_status: 'pending',
      },
    ];

    const summary = buildDailyReportSummary(targetKey, transactions, items, refunds);

    expect(summary.transactionCount).toBe(3);
    expect(summary.grossSales).toBe(100_000);
    expect(summary.refundTotal).toBe(22_500);
    expect(summary.netSales).toBe(77_500);
    expect(summary.discountTotal).toBe(5_000);
    expect(summary.totalItemsSold).toBe(4); // 2 beras + (2-1) minyak + 1 beras

    const cashRow = summary.paymentBreakdown.find((p) => p.method === 'cash')!;
    const transferRow = summary.paymentBreakdown.find((p) => p.method === 'bank_transfer_manual')!;
    const qrisRow = summary.paymentBreakdown.find((p) => p.method === 'qris_manual')!;

    expect(cashRow.netTotal).toBe(30_000);
    expect(transferRow.netTotal).toBe(25_000);
    expect(qrisRow.grossTotal).toBe(45_000);
    expect(qrisRow.refundTotal).toBe(22_500);
    expect(qrisRow.netTotal).toBe(22_500);

    expect(cashRow.netTotal + transferRow.netTotal + qrisRow.netTotal).toBe(summary.netSales);

    expect(summary.syncSummary).toEqual({
      total: 3,
      pending: 2,
      synced: 1,
      failed: 0,
    });

    expect(summary.topProducts[0]?.productName).toBe('Beras 5kg');
    expect(summary.topProducts[0]?.quantitySold).toBe(3);

    // Uji ekspor CSV lokal
    const csv = generateDailyReportCsv(summary, 'Toko "Sembako", Makmur');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Toko ""Sembako"", Makmur"');
    expect(csv).toContain('POS-20261216-001');
    expect(csv).toContain('POS-20261216-002');
    expect(csv).not.toContain('POS-20261215-999');
  });

  it('meng-escape karakter khusus CSV sesuai RFC 4180', () => {
    expect(escapeCsvCell('Biasa')).toBe('Biasa');
    expect(escapeCsvCell('A, B')).toBe('"A, B"');
    expect(escapeCsvCell('Toko "A"')).toBe('"Toko ""A"""');
  });

  it('menyusun header Rincian Transaksi menjadi dua baris rata kiri rapat di mobile dan sejajar di layar lebar', () => {
    const reportsPageSource = readFileSync(
      resolve(process.cwd(), 'src/features/reports/ReportsPage.tsx'),
      'utf8',
    );
    const responsiveSource = readFileSync(
      resolve(process.cwd(), 'src/styles/responsive.ts'),
      'utf8',
    );

    expect(reportsPageSource).toContain('u.combo_flex_col_sm_flex_row_items_start_sm_items_center');
    expect(reportsPageSource).toContain('u.sm_justify_between');
    expect(reportsPageSource).toContain('u.combo_gap_1_sm_gap_3');
    expect(responsiveSource).toContain('combo_flex_col_sm_flex_row_items_start_sm_items_center');
    expect(responsiveSource).toContain('combo_gap_1_sm_gap_3');
  });
});
