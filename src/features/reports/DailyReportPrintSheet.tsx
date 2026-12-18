import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import {
  formatDateOnlyId,
  formatDateTimeId,
  formatNumberId,
  formatPaymentMethodLabel,
  formatRupiah,
  formatTimeOnlyId,
  formatTransactionStatusLabel,
} from '@/lib/format';
import type { DailyReportSummary } from './reports.logic';

export interface DailyReportPrintSheetProps {
  summary: DailyReportSummary;
  settings?: StoreSettingsRecord;
}

/**
 * Lembar cetak / PDF laporan harian yang selalu terang (mengabaikan dark mode aplikasi)
 * agar hasil cetak dan ekspor PDF bersih dan mudah dibaca.
 */
export function DailyReportPrintSheet({ summary, settings }: DailyReportPrintSheetProps) {
  const storeName = settings?.store_name ?? 'POS Kasir Offline';
  const storeAddress = settings?.store_address ?? '';
  const storePhone = settings?.store_phone ?? '';
  const printedAt = formatDateTimeId(new Date().toISOString());

  return (
    <section
      id="daily-report-print-area"
      {...stylex.props(u.hidden, u.print_block, u.report_print_sheet, u.combo_hidden_print_block)}
      aria-hidden="true"
    >
      <div {...stylex.props()} data-sx="space-y-4">
        {/* Header Toko */}
        <div {...stylex.props(u.border_b, u.border_gray_300, u.pb_3, u.flex, u.items_start, u.justify_between, u.gap_4)}>
          <div>
            <h1 {...stylex.props(u.text_lg, u.font_bold, u.text_gray_900)}>{storeName}</h1>
            {storeAddress && <p {...stylex.props(u.text_xs, u.text_gray_600)}>{storeAddress}</p>}
            {storePhone && <p {...stylex.props(u.text_xs, u.text_gray_600)}>Telp: {storePhone}</p>}
          </div>
          <div {...stylex.props(u.text_right)}>
            <p {...stylex.props(u.text_sm, u.font_bold, u.text_gray_900)}>Laporan Penjualan Harian</p>
            <p {...stylex.props(u.text_xs, u.text_gray_700)}>{formatDateOnlyId(summary.dateKey)}</p>
            <p {...stylex.props(u.text_11px, u.text_gray_500, u.mt_0_5)}>Dicetak: {printedAt}</p>
          </div>
        </div>

        {/* Ringkasan KPI */}
        <div {...stylex.props(u.grid, u.grid_cols_4, u.gap_2)}>
          <div {...stylex.props(u.border, u.border_gray_300, u.rounded, u.p_2_5)}>
            <p {...stylex.props(u.text_11px, u.text_gray_600)}>Jumlah Transaksi</p>
            <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.text_gray_900)}>
              {formatNumberId(summary.transactionCount)}
            </p>
          </div>
          <div {...stylex.props(u.border, u.border_gray_300, u.rounded, u.p_2_5)}>
            <p {...stylex.props(u.text_11px, u.text_gray_600)}>Penjualan Kotor</p>
            <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.text_gray_900)}>
              {formatRupiah(summary.grossSales)}
            </p>
          </div>
          <div {...stylex.props(u.border, u.border_gray_300, u.rounded, u.p_2_5)}>
            <p {...stylex.props(u.text_11px, u.text_gray_600)}>Total Refund</p>
            <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.text_gray_900)}>
              {formatRupiah(summary.refundTotal)}
            </p>
          </div>
          <div {...stylex.props(u.border, u.border_gray_300, u.rounded, u.p_2_5)}>
            <p {...stylex.props(u.text_11px, u.text_gray_600)}>Penjualan Bersih</p>
            <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.text_gray_900)}>
              {formatRupiah(summary.netSales)}
            </p>
          </div>
        </div>

        {/* Ringkasan per Metode Pembayaran */}
        <div>
          <h2 {...stylex.props(u.text_xs, u.font_bold, u.text_gray_900, u.mb_1_5)}>
            Rincian per Metode Pembayaran
          </h2>
          <table {...stylex.props(u.w_full, u.text_xs, u.border_collapse, u.border, u.border_gray_300)}>
            <thead>
              <tr {...stylex.props(u.bg_gray_100)}>
                <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_left)}>Metode</th>
                <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right)}>Transaksi</th>
                <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right)}>Kotor</th>
                <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right)}>Refund</th>
                <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right)}>Bersih</th>
              </tr>
            </thead>
            <tbody>
              {summary.paymentBreakdown.map((pm) => (
                <tr key={pm.method}>
                  <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5)}>{pm.label}</td>
                  <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right, u.font_money)}>
                    {formatNumberId(pm.transactionCount)}
                  </td>
                  <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right, u.font_money)}>
                    {formatRupiah(pm.grossTotal)}
                  </td>
                  <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right, u.font_money)}>
                    {formatRupiah(pm.refundTotal)}
                  </td>
                  <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right, u.font_bold, u.font_money)}>
                    {formatRupiah(pm.netTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Daftar Transaksi */}
        <div>
          <h2 {...stylex.props(u.text_xs, u.font_bold, u.text_gray_900, u.mb_1_5)}>
            Daftar Transaksi ({summary.transactionCount})
          </h2>
          {summary.rows.length === 0 ? (
            <p {...stylex.props(u.text_xs, u.text_gray_600)}>Tidak ada transaksi pada tanggal ini.</p>
          ) : (
            <table {...stylex.props(u.w_full, u.text_xs, u.border_collapse, u.border, u.border_gray_300)}>
              <thead>
                <tr {...stylex.props(u.bg_gray_100)}>
                  <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_left)}>Struk</th>
                  <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_left)}>Jam</th>
                  <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_left)}>Pembayaran</th>
                  <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_left)}>Status</th>
                  <th {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1_5, u.text_right)}>Total Bersih</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((row) => (
                  <tr key={row.transaction.id}>
                    <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1, u.font_money)}>
                      {row.transaction.receipt_number}
                    </td>
                    <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1, u.font_money)}>
                      {formatTimeOnlyId(row.transaction.created_at)}
                    </td>
                    <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1)}>
                      {formatPaymentMethodLabel(row.transaction.payment_method)}
                    </td>
                    <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1)}>
                      {formatTransactionStatusLabel(row.transaction.status)}
                    </td>
                    <td {...stylex.props(u.border, u.border_gray_300, u.px_2, u.py_1, u.text_right, u.font_money)}>
                      {formatRupiah(row.netTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
