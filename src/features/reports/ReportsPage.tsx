import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Landmark,
  Printer,
  QrCode,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  IconButton,
  LoadingState,
  MoneyText,
  PageHeader,
  useToast,
} from '@/components/ui';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { getPosDatabase } from '@/lib/db/database';
import type { PaymentMethod } from '@/lib/db/schema';
import {
  getStoreSettings,
  getTransactionDetail,
  listLocalHistorySnapshot,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import {
  formatDateOnlyId,
  formatNumberId,
  formatPaymentMethodLabel,
  formatSyncStatusLabel,
  formatTimeOnlyId,
  formatTransactionStatusLabel,
} from '@/lib/format';
import { DailyReportPrintSheet } from './DailyReportPrintSheet';
import {
  buildDailyReportSummary,
  generateDailyReportCsv,
  getLocalDateKey,
  shiftLocalDateKey,
} from './reports.logic';

function getPaymentIcon(method: PaymentMethod) {
  switch (method) {
    case 'cash':
      return <Banknote className="w-4 h-4 text-success shrink-0" aria-hidden="true" />;
    case 'bank_transfer_manual':
      return <Landmark className="w-4 h-4 text-info shrink-0" aria-hidden="true" />;
    case 'qris_manual':
      return <QrCode className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />;
  }
}

export function ReportsPage() {
  const { showToast } = useToast();
  const db = getPosDatabase();

  const todayKey = getLocalDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);

  const data = useLiveQuery(async () => {
    const [snapshot, settings] = await Promise.all([
      listLocalHistorySnapshot(db),
      getStoreSettings(db),
    ]);
    return { ...snapshot, settings };
  }, []);

  const summary = useMemo(() => {
    if (!data) return null;
    return buildDailyReportSummary(
      selectedDate,
      data.transactions,
      data.items,
      data.refunds,
    );
  }, [data, selectedDate]);

  if (!data || !summary) {
    return <LoadingState label="Menghitung laporan harian dari database lokal..." />;
  }

  const storeName = data.settings?.store_name ?? 'POS Kasir Offline';

  const handleExportCsv = () => {
    try {
      const csvContent = generateDailyReportCsv(summary, storeName);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `laporan-harian-${summary.dateKey}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`Laporan CSV (${summary.dateKey}) berhasil diunduh.`, 'success');
    } catch {
      showToast('Gagal membuat file CSV laporan harian.', 'error');
    }
  };

  const handleExportPdf = () => {
    if (typeof window === 'undefined') return;
    document.body.dataset.printMode = 'report';
    const cleanup = () => {
      delete document.body.dataset.printMode;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Fallback cleanup jika browser tidak memicu event afterprint
    window.setTimeout(() => {
      if (document.body.dataset.printMode === 'report') {
        cleanup();
      }
    }, 1500);
  };

  const handleOpenReceipt = async (transactionId: string) => {
    const detail = await getTransactionDetail(transactionId, db);
    if (detail) {
      setReceiptDetail(detail);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Laporan Harian"
        description={`Rekap penjualan lokal untuk ${formatDateOnlyId(selectedDate)}. Dapat dibuat dan diekspor tanpa internet.`}
        actions={
          <>
            <Button
              variant="outline"
              leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
              onClick={handleExportCsv}
            >
              Ekspor CSV
            </Button>
            <Button
              variant="primary"
              leftIcon={<FileText className="w-4 h-4" aria-hidden="true" />}
              onClick={handleExportPdf}
            >
              Simpan PDF / Cetak
            </Button>
          </>
        }
      />

      {/* Navigasi Tanggal & Indikator Sinkronisasi Harian */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-box border border-base-300 bg-base-100 p-1">
            <IconButton
              size="sm"
              label="Hari sebelumnya"
              onClick={() => setSelectedDate((prev) => shiftLocalDateKey(prev, -1))}
              icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
            />
            <label className="inline-flex items-center gap-1.5 px-2 text-xs sm:text-sm font-medium text-base-content">
              <Calendar className="w-3.5 h-3.5 text-base-content/60 shrink-0" aria-hidden="true" />
              <input
                type="date"
                aria-label="Pilih tanggal laporan"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent outline-none text-xs sm:text-sm font-money cursor-pointer"
              />
            </label>
            <IconButton
              size="sm"
              label="Hari berikutnya"
              disabled={selectedDate >= todayKey}
              onClick={() => setSelectedDate((prev) => shiftLocalDateKey(prev, 1))}
              icon={<ChevronRight className="w-4 h-4" aria-hidden="true" />}
            />
          </div>

          {selectedDate !== todayKey && (
            <Button size="sm" variant="ghost" onClick={() => setSelectedDate(todayKey)}>
              Hari Ini
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={summary.syncSummary.pending > 0 ? 'warning' : 'success'} size="sm">
            {summary.syncSummary.pending > 0
              ? `${summary.syncSummary.pending} Menunggu Sinkronisasi`
              : 'Semua Transaksi Hari Ini Siap'}
          </Badge>
          {summary.syncSummary.synced > 0 && (
            <Badge variant="success" size="sm">
              {summary.syncSummary.synced} Tersinkron
            </Badge>
          )}
        </div>
      </div>

      {/* Ringkasan KPI Harian */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Penjualan Bersih</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-primary truncate">
            <MoneyText amount={summary.netSales} />
          </p>
          <p className="mt-0.5 text-[11px] text-base-content/60">
            Kotor: <MoneyText amount={summary.grossSales} />
          </p>
        </div>

        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Jumlah Transaksi</p>
          <p className="mt-1 text-2xl font-bold font-money tabular-nums text-base-content">
            {formatNumberId(summary.transactionCount)}
          </p>
          <p className="mt-0.5 text-[11px] text-base-content/60">
            {formatNumberId(summary.totalItemsSold)} item bersih terjual
          </p>
        </div>

        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Total Diskon</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-warning truncate">
            <MoneyText amount={summary.discountTotal} />
          </p>
          <p className="mt-0.5 text-[11px] text-base-content/60">
            Pajak: <MoneyText amount={summary.taxTotal} />
          </p>
        </div>

        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Total Refund</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-error truncate">
            <MoneyText amount={summary.refundTotal} />
          </p>
          <p className="mt-0.5 text-[11px] text-base-content/60">
            {summary.partiallyRefundedCount + summary.refundedCount} transaksi terdampak
          </p>
        </div>
      </div>

      {/* Grid: Rincian per Metode Pembayaran & Produk Terlaris */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <Card
            title="Total per Metode Pembayaran"
            subtitle="Rekap penerimaan Tunai, Transfer Bank Manual, dan QRIS Manual pada tanggal terpilih."
          >
            <div className="divide-y divide-base-300">
              {summary.paymentBreakdown.map((pm) => {
                const sharePercent =
                  summary.netSales > 0 ? Math.round((pm.netTotal / summary.netSales) * 100) : 0;
                return (
                  <div
                    key={pm.method}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-base-200 flex items-center justify-center shrink-0">
                        {getPaymentIcon(pm.method)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-base-content truncate">
                          {pm.label}
                        </p>
                        <p className="text-xs text-base-content/65 font-money">
                          {formatNumberId(pm.transactionCount)} transaksi
                          {summary.netSales > 0 ? ` · ${sharePercent}%` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <MoneyText amount={pm.netTotal} className="text-base font-bold text-base-content" />
                      {pm.refundTotal > 0 && (
                        <p className="text-[11px] text-error font-money">
                          Refund -<MoneyText amount={pm.refundTotal} />
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card
            title="Produk Terlaris Hari Ini"
            subtitle="Berdasarkan jumlah satuan bersih yang terjual."
          >
            {summary.topProducts.length === 0 ? (
              <p className="text-sm text-base-content/65 py-4 text-center">
                Belum ada penjualan produk pada tanggal ini.
              </p>
            ) : (
              <div className="divide-y divide-base-300">
                {summary.topProducts.map((item, idx) => (
                  <div
                    key={item.productId}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-md bg-base-200 text-xs font-bold font-money flex items-center justify-center shrink-0 text-base-content/75">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-base-content truncate">
                          {item.productName}
                        </p>
                        <p className="text-xs text-base-content/60 font-money">
                          {formatNumberId(item.quantitySold)} terjual
                        </p>
                      </div>
                    </div>
                    <MoneyText amount={item.revenueTotal} className="text-sm font-semibold shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Daftar Transaksi Hari Ini */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-base-content">
            Rincian Transaksi ({formatNumberId(summary.transactionCount)})
          </h2>
          <span className="text-xs text-base-content/65">
            Total bersih harus sama dengan penjumlahan seluruh transaksi hari ini
          </span>
        </div>

        <DataTable
          caption="Rincian transaksi laporan harian"
          rows={summary.rows}
          rowKey={(r) => r.transaction.id}
          emptyState={
            <EmptyState
              icon={<BarChart3 className="w-6 h-6" aria-hidden="true" />}
              title="Belum ada transaksi pada tanggal ini"
              description="Selesaikan transaksi di layar Kasir agar angka penjualan harian muncul di sini."
            />
          }
          columns={[
            {
              key: 'receipt',
              header: 'Nomor Struk',
              render: (r) => (
                <div>
                  <p className="font-semibold font-money text-base-content">
                    {r.transaction.receipt_number}
                  </p>
                  <p className="text-xs text-base-content/60">
                    {formatTimeOnlyId(r.transaction.created_at)} · {r.itemCount} item
                  </p>
                </div>
              ),
            },
            {
              key: 'method',
              header: 'Pembayaran',
              render: (r) => (
                <span className="text-sm">{formatPaymentMethodLabel(r.transaction.payment_method)}</span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <div className="flex flex-wrap gap-1">
                  <Badge
                    variant={
                      r.transaction.status === 'completed'
                        ? 'success'
                        : r.transaction.status === 'partially_refunded'
                          ? 'warning'
                          : 'error'
                    }
                    size="xs"
                  >
                    {formatTransactionStatusLabel(r.transaction.status)}
                  </Badge>
                  <Badge
                    variant={r.transaction.sync_status === 'synced' ? 'success' : 'warning'}
                    size="xs"
                  >
                    {formatSyncStatusLabel(r.transaction.sync_status)}
                  </Badge>
                </div>
              ),
            },
            {
              key: 'net',
              header: 'Total Bersih',
              align: 'right',
              render: (r) => (
                <div className="text-right">
                  <MoneyText amount={r.netTotal} className="font-semibold" />
                  {r.refundTotal > 0 && (
                    <p className="text-[11px] text-error font-money">
                      Refund -<MoneyText amount={r.refundTotal} />
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: 'receipt_btn',
              header: 'Struk',
              align: 'right',
              render: (r) => (
                <IconButton
                  size="sm"
                  label={`Lihat struk ${r.transaction.receipt_number}`}
                  onClick={() => void handleOpenReceipt(r.transaction.id)}
                  icon={<Printer className="w-4 h-4" aria-hidden="true" />}
                />
              ),
            },
          ]}
        />
      </div>

      {/* Lembar Cetak / PDF Laporan Harian (selalu terang) */}
      <DailyReportPrintSheet summary={summary} settings={data.settings} />

      {/* Struk 58 mm Modal */}
      <ReceiptModal
        open={receiptDetail !== null}
        onClose={() => setReceiptDetail(null)}
        detail={receiptDetail}
        settings={data.settings}
        isNewCheckout={false}
      />
    </div>
  );
}
