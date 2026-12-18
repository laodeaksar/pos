import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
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
      return <Banknote {...stylex.props(u.w_4, u.h_4, u.text_success, u.shrink_0)} aria-hidden="true" />;
    case 'bank_transfer_manual':
      return <Landmark {...stylex.props(u.w_4, u.h_4, u.text_info, u.shrink_0)} aria-hidden="true" />;
    case 'qris_manual':
      return <QrCode {...stylex.props(u.w_4, u.h_4, u.text_primary, u.shrink_0)} aria-hidden="true" />;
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
    <div {...stylex.props()} data-sx="space-y-5">
      <PageHeader
        title="Laporan Harian"
        description={`Rekap penjualan lokal untuk ${formatDateOnlyId(selectedDate)}. Dapat dibuat dan diekspor tanpa internet.`}
        actions={
          <>
            <Button
              variant="outline"
              leftIcon={<Download {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={handleExportCsv}
            >
              Ekspor CSV
            </Button>
            <Button
              variant="primary"
              leftIcon={<FileText {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={handleExportPdf}
            >
              Simpan PDF / Cetak
            </Button>
          </>
        }
      />

      {/* Navigasi Tanggal & Indikator Sinkronisasi Harian */}
      <div {...stylex.props(u.flex, u.flex_col, u.gap_3, u.sm_flex_row, u.sm_items_center, u.sm_justify_between, u.combo_flex_col_sm_flex_row)}>
        <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2)}>
          <div {...stylex.props(u.inline_flex, u.items_center, u.gap_1, u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_1)}>
            <IconButton
              size="sm"
              label="Hari sebelumnya"
              onClick={() => setSelectedDate((prev) => shiftLocalDateKey(prev, -1))}
              icon={<ChevronLeft {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            />
            <label {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.px_2, u.text_xs, u.sm_text_sm, u.font_medium, u.text_base_content, u.combo_text_xs_sm_text_sm)}>
              <Calendar {...stylex.props(u.w_3_5, u.h_3_5, u.text_base_content_60, u.shrink_0)} aria-hidden="true" />
              <input
                type="date"
                aria-label="Pilih tanggal laporan"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                {...stylex.props(u.bg_transparent, u.outline_none, u.text_xs, u.sm_text_sm, u.font_money, u.cursor_pointer, u.combo_text_xs_sm_text_sm)}
              />
            </label>
            <IconButton
              size="sm"
              label="Hari berikutnya"
              disabled={selectedDate >= todayKey}
              onClick={() => setSelectedDate((prev) => shiftLocalDateKey(prev, 1))}
              icon={<ChevronRight {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            />
          </div>

          {selectedDate !== todayKey && (
            <Button size="sm" variant="ghost" onClick={() => setSelectedDate(todayKey)}>
              Hari Ini
            </Button>
          )}
        </div>

        <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2, u.text_xs)}>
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
      <div {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Penjualan Bersih</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.sm_text_2xl, u.font_bold, u.text_primary, u.truncate, u.combo_text_xl_sm_text_2xl)}>
            <MoneyText amount={summary.netSales} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>
            Kotor: <MoneyText amount={summary.grossSales} />
          </p>
        </div>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Jumlah Transaksi</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_base_content)}>
            {formatNumberId(summary.transactionCount)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>
            {formatNumberId(summary.totalItemsSold)} item bersih terjual
          </p>
        </div>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total Diskon</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.sm_text_2xl, u.font_bold, u.text_warning, u.truncate, u.combo_text_xl_sm_text_2xl)}>
            <MoneyText amount={summary.discountTotal} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>
            Pajak: <MoneyText amount={summary.taxTotal} />
          </p>
        </div>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total Refund</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.sm_text_2xl, u.font_bold, u.text_error, u.truncate, u.combo_text_xl_sm_text_2xl)}>
            <MoneyText amount={summary.refundTotal} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>
            {summary.partiallyRefundedCount + summary.refundedCount} transaksi terdampak
          </p>
        </div>
      </div>

      {/* Grid: Rincian per Metode Pembayaran & Produk Terlaris */}
      <div {...stylex.props(u.grid, u.grid_cols_1, u.lg_grid_cols_12, u.gap_4, u.combo_grid_cols_1_lg_grid_cols_12)}>
        <div {...stylex.props(u.lg_col_span_7)}>
          <Card
            title="Total per Metode Pembayaran"
            subtitle="Rekap penerimaan Tunai, Transfer Bank Manual, dan QRIS Manual pada tanggal terpilih."
          >
            <div {...stylex.props()} data-sx="divide-y divide-base-300">
              {summary.paymentBreakdown.map((pm) => {
                const sharePercent =
                  summary.netSales > 0 ? Math.round((pm.netTotal / summary.netSales) * 100) : 0;
                return (
                  <div
                    key={pm.method}
                    {...stylex.props(u.py_3, u.first_pt_0, u.last_pb_0, u.flex, u.items_center, u.justify_between, u.gap_3)}
                  >
                    <div {...stylex.props(u.flex, u.items_center, u.gap_2_5, u.min_w_0)}>
                      <div {...stylex.props(u.w_9, u.h_9, u.rounded_lg, u.bg_base_200, u.flex, u.items_center, u.justify_center, u.shrink_0)}>
                        {getPaymentIcon(pm.method)}
                      </div>
                      <div {...stylex.props(u.min_w_0)}>
                        <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>
                          {pm.label}
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                          {formatNumberId(pm.transactionCount)} transaksi
                          {summary.netSales > 0 ? ` · ${sharePercent}%` : ''}
                        </p>
                      </div>
                    </div>

                    <div {...stylex.props(u.text_right, u.shrink_0)}>
                      <MoneyText amount={pm.netTotal} className={[u.text_base, u.font_bold, u.text_base_content]} />
                      {pm.refundTotal > 0 && (
                        <p {...stylex.props(u.text_11px, u.text_error, u.font_money)}>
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

        <div {...stylex.props(u.lg_col_span_5)}>
          <Card
            title="Produk Terlaris Hari Ini"
            subtitle="Berdasarkan jumlah satuan bersih yang terjual."
          >
            {summary.topProducts.length === 0 ? (
              <p {...stylex.props(u.text_sm, u.text_base_content_65, u.py_4, u.text_center)}>
                Belum ada penjualan produk pada tanggal ini.
              </p>
            ) : (
              <div {...stylex.props()} data-sx="divide-y divide-base-300">
                {summary.topProducts.map((item, idx) => (
                  <div
                    key={item.productId}
                    {...stylex.props(u.py_2_5, u.first_pt_0, u.last_pb_0, u.flex, u.items_center, u.justify_between, u.gap_3)}
                  >
                    <div {...stylex.props(u.flex, u.items_center, u.gap_2_5, u.min_w_0)}>
                      <span {...stylex.props(u.w_6, u.h_6, u.rounded_md, u.bg_base_200, u.text_xs, u.font_bold, u.font_money, u.flex, u.items_center, u.justify_center, u.shrink_0, u.text_base_content_75)}>
                        {idx + 1}
                      </span>
                      <div {...stylex.props(u.min_w_0)}>
                        <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content, u.truncate)}>
                          {item.productName}
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money)}>
                          {formatNumberId(item.quantitySold)} terjual
                        </p>
                      </div>
                    </div>
                    <MoneyText amount={item.revenueTotal} className={[u.text_sm, u.font_semibold, u.shrink_0]} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Daftar Transaksi Hari Ini */}
      <div {...stylex.props()} data-sx="space-y-2.5">
        <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
          <h2 {...stylex.props(u.text_base, u.font_semibold, u.text_base_content)}>
            Rincian Transaksi ({formatNumberId(summary.transactionCount)})
          </h2>
          <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
            Total bersih harus sama dengan penjumlahan seluruh transaksi hari ini
          </span>
        </div>

        <DataTable
          caption="Rincian transaksi laporan harian"
          rows={summary.rows}
          rowKey={(r) => r.transaction.id}
          emptyState={
            <EmptyState
              icon={<BarChart3 {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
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
                  <p {...stylex.props(u.font_semibold, u.font_money, u.text_base_content)}>
                    {r.transaction.receipt_number}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
                    {formatTimeOnlyId(r.transaction.created_at)} · {r.itemCount} item
                  </p>
                </div>
              ),
            },
            {
              key: 'method',
              header: 'Pembayaran',
              render: (r) => (
                <span {...stylex.props(u.text_sm)}>{formatPaymentMethodLabel(r.transaction.payment_method)}</span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <div {...stylex.props(u.flex, u.flex_wrap, u.gap_1)}>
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
                <div {...stylex.props(u.text_right)}>
                  <MoneyText amount={r.netTotal} className={[u.font_semibold]} />
                  {r.refundTotal > 0 && (
                    <p {...stylex.props(u.text_11px, u.text_error, u.font_money)}>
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
                  icon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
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
