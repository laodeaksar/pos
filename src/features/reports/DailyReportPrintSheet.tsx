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
      className="hidden print:block report-print-sheet"
      aria-hidden="true"
    >
      <div className="space-y-4">
        {/* Header Toko */}
        <div className="border-b border-gray-300 pb-3 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-gray-900">{storeName}</h1>
            {storeAddress && <p className="text-xs text-gray-600">{storeAddress}</p>}
            {storePhone && <p className="text-xs text-gray-600">Telp: {storePhone}</p>}
          </div>
          <div className="text-right">
            <p className="text-sm font-bold text-gray-900">Laporan Penjualan Harian</p>
            <p className="text-xs text-gray-700">{formatDateOnlyId(summary.dateKey)}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">Dicetak: {printedAt}</p>
          </div>
        </div>

        {/* Ringkasan KPI */}
        <div className="grid grid-cols-4 gap-2">
          <div className="border border-gray-300 rounded p-2.5">
            <p className="text-[11px] text-gray-600">Jumlah Transaksi</p>
            <p className="text-base font-bold font-money text-gray-900">
              {formatNumberId(summary.transactionCount)}
            </p>
          </div>
          <div className="border border-gray-300 rounded p-2.5">
            <p className="text-[11px] text-gray-600">Penjualan Kotor</p>
            <p className="text-base font-bold font-money text-gray-900">
              {formatRupiah(summary.grossSales)}
            </p>
          </div>
          <div className="border border-gray-300 rounded p-2.5">
            <p className="text-[11px] text-gray-600">Total Refund</p>
            <p className="text-base font-bold font-money text-gray-900">
              {formatRupiah(summary.refundTotal)}
            </p>
          </div>
          <div className="border border-gray-300 rounded p-2.5">
            <p className="text-[11px] text-gray-600">Penjualan Bersih</p>
            <p className="text-base font-bold font-money text-gray-900">
              {formatRupiah(summary.netSales)}
            </p>
          </div>
        </div>

        {/* Ringkasan per Metode Pembayaran */}
        <div>
          <h2 className="text-xs font-bold text-gray-900 mb-1.5">
            Rincian per Metode Pembayaran
          </h2>
          <table className="w-full text-xs border-collapse border border-gray-300">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-2 py-1.5 text-left">Metode</th>
                <th className="border border-gray-300 px-2 py-1.5 text-right">Transaksi</th>
                <th className="border border-gray-300 px-2 py-1.5 text-right">Kotor</th>
                <th className="border border-gray-300 px-2 py-1.5 text-right">Refund</th>
                <th className="border border-gray-300 px-2 py-1.5 text-right">Bersih</th>
              </tr>
            </thead>
            <tbody>
              {summary.paymentBreakdown.map((pm) => (
                <tr key={pm.method}>
                  <td className="border border-gray-300 px-2 py-1.5">{pm.label}</td>
                  <td className="border border-gray-300 px-2 py-1.5 text-right font-money">
                    {formatNumberId(pm.transactionCount)}
                  </td>
                  <td className="border border-gray-300 px-2 py-1.5 text-right font-money">
                    {formatRupiah(pm.grossTotal)}
                  </td>
                  <td className="border border-gray-300 px-2 py-1.5 text-right font-money">
                    {formatRupiah(pm.refundTotal)}
                  </td>
                  <td className="border border-gray-300 px-2 py-1.5 text-right font-bold font-money">
                    {formatRupiah(pm.netTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Daftar Transaksi */}
        <div>
          <h2 className="text-xs font-bold text-gray-900 mb-1.5">
            Daftar Transaksi ({summary.transactionCount})
          </h2>
          {summary.rows.length === 0 ? (
            <p className="text-xs text-gray-600">Tidak ada transaksi pada tanggal ini.</p>
          ) : (
            <table className="w-full text-xs border-collapse border border-gray-300">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-gray-300 px-2 py-1.5 text-left">Struk</th>
                  <th className="border border-gray-300 px-2 py-1.5 text-left">Jam</th>
                  <th className="border border-gray-300 px-2 py-1.5 text-left">Pembayaran</th>
                  <th className="border border-gray-300 px-2 py-1.5 text-left">Status</th>
                  <th className="border border-gray-300 px-2 py-1.5 text-right">Total Bersih</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((row) => (
                  <tr key={row.transaction.id}>
                    <td className="border border-gray-300 px-2 py-1 font-money">
                      {row.transaction.receipt_number}
                    </td>
                    <td className="border border-gray-300 px-2 py-1 font-money">
                      {formatTimeOnlyId(row.transaction.created_at)}
                    </td>
                    <td className="border border-gray-300 px-2 py-1">
                      {formatPaymentMethodLabel(row.transaction.payment_method)}
                    </td>
                    <td className="border border-gray-300 px-2 py-1">
                      {formatTransactionStatusLabel(row.transaction.status)}
                    </td>
                    <td className="border border-gray-300 px-2 py-1 text-right font-money">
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
