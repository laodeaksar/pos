import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  Banknote,
  BarChart3,
  Download,
  FileText,
  Landmark,
  QrCode,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  Card,
  DataTable,
  EmptyState,
  LoadingState,
  MoneyText,
  PageHeader,
  Tabs,
  useToast,
} from '@/components/ui';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { getPosDatabase } from '@/lib/db/database';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  PaymentMethod,
  ProductRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  UserCacheRecord,
} from '@/lib/db/schema';
import {
  getStoreSettings,
  getTransactionDetail,
  listLocalHistorySnapshot,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import {
  formatDateOnlyId,
  formatNumberId,
} from '@/lib/format';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  LAPORAN_AKUNTANSI_SECTION_VALUES,
  LAPORAN_LANJUTAN_SECTION_VALUES,
} from '@/lib/route-search';
import { AccountingTab, type AccountingSection } from './AccountingTab';
import { AdvancedReportsTab, type AdvancedReportSection } from './AdvancedReportsTab';
import { CustomerCreditTab } from './CustomerCreditTab';
import { DailyReportPrintSheet } from './DailyReportPrintSheet';
import { createReportColumns } from './reports.columns';
import {
  buildDailyReportSummary,
  generateDailyReportCsv,
  getLocalDateKey,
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
  const routeSearch = useSearch({ from: '/_app/laporan' });
  const navigate = useNavigate({ from: '/laporan' });
  const selectedDate =
    routeSearch.date && routeSearch.date <= todayKey ? routeSearch.date : todayKey;
  const setSelectedDate = useCallback(
    (nextDate: string) => {
      const clamped = nextDate > todayKey ? todayKey : nextDate;
      void navigate({
        search: {
          ...(clamped === todayKey ? {} : { date: clamped }),
          ...(routeSearch.tab ? { tab: routeSearch.tab } : {}),
          ...(routeSearch.section ? { section: routeSearch.section } : {}),
        },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, routeSearch.section, routeSearch.tab, todayKey],
  );
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);

  const { data, error: dataError } = usePosLiveQueryState(async () => {
    const [snapshot, settings] = await Promise.all([
      listLocalHistorySnapshot(db),
      getStoreSettings(db),
    ]);
    // Data tambahan hanya dibaca bila fiturnya aktif; selama saklar
    // mati jalur data halaman persis seperti MVP.
    let products: ProductRecord[] = [];
    let cashiers: UserCacheRecord[] = [];
    let customerCredits: CustomerCreditRecord[] = [];
    let creditPayments: CreditPaymentRecord[] = [];
    let supplierPurchases: SupplierPurchaseRecord[] = [];
    let supplierPayments: SupplierPaymentRecord[] = [];
    let manualEntries: JournalEntryRecord[] = [];
    const advancedEnabled = isFeatureEnabled(settings, 'advanced_reports');
    const accountingEnabled = isFeatureEnabled(settings, 'full_accounting');
    if (advancedEnabled || accountingEnabled) {
      products = await db.products.toArray();
    }
    if (advancedEnabled) {
      cashiers = await db.users_cache.toArray();
    }
    if (accountingEnabled) {
      [customerCredits, creditPayments, supplierPurchases, supplierPayments, manualEntries] =
        await Promise.all([
          db.customer_credits.toArray(),
          db.credit_payments.toArray(),
          db.supplier_purchases.toArray(),
          db.supplier_payments.toArray(),
          db.journal_entries.toArray(),
        ]);
    }
    return {
      ...snapshot,
      settings,
      products,
      cashiers,
      customerCredits,
      creditPayments,
      supplierPurchases,
      supplierPayments,
      manualEntries,
    };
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

  // Didefinisikan sebelum return awal LoadingState: closure kolom di bawah
  // dibuat pada render pertama, jadi handler tidak boleh berada setelah
  // return awal (binding-nya belum terinisialisasi -> ReferenceError saat klik).
  const handleOpenReceipt = useCallback(
    async (transactionId: string) => {
      const detail = await getTransactionDetail(transactionId, db);
      if (detail) {
        setReceiptDetail(detail);
      }
    },
    [db],
  );

  const reportColumns = useMemo(
    () =>
      createReportColumns({
        onOpenReceipt: (transactionId) => void handleOpenReceipt(transactionId),
      }),
    [handleOpenReceipt],
  );

  if (dataError && !data) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Data Laporan Lokal"
        action={
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Muat Ulang
          </Button>
        }
      >
        {dataError.message}
      </Alert>
    );
  }

  if (!data || !summary) {
    return <LoadingState label="Menghitung laporan harian dari database lokal..." />;
  }

  const storeName = data.settings?.store_name ?? 'POS Kasir Offline';
  // Tab Utang Pelanggan dan Laporan Lanjutan hanya ada saat saklar
  // fiturnya aktif; selama keduanya mati halaman Laporan persis seperti
  // MVP (tanpa tab, tanpa UI fitur).
  const creditEnabled = isFeatureEnabled(data.settings, 'customer_credit');
  const advancedEnabled = isFeatureEnabled(data.settings, 'advanced_reports');
  const accountingEnabled = isFeatureEnabled(data.settings, 'full_accounting');
  type LaporanTab = 'penjualan' | 'utang' | 'lanjutan' | 'akuntansi';
  const activeTab: LaporanTab =
    creditEnabled && routeSearch.tab === 'utang'
      ? 'utang'
      : advancedEnabled && routeSearch.tab === 'lanjutan'
        ? 'lanjutan'
        : accountingEnabled && routeSearch.tab === 'akuntansi'
          ? 'akuntansi'
          : 'penjualan';
  const setActiveTab = (next: LaporanTab) => {
    void navigate({
      search: {
        ...(selectedDate === todayKey ? {} : { date: selectedDate }),
        ...(next === 'penjualan' ? {} : { tab: next }),
      },
      replace: true,
      resetScroll: false,
    });
  };

  const activeAdvancedSection: AdvancedReportSection =
    activeTab === 'lanjutan' &&
    routeSearch.section &&
    (LAPORAN_LANJUTAN_SECTION_VALUES as readonly string[]).includes(routeSearch.section)
      ? (routeSearch.section as AdvancedReportSection)
      : 'produk';

  const setAdvancedSection = (next: AdvancedReportSection) => {
    void navigate({
      search: {
        ...(selectedDate === todayKey ? {} : { date: selectedDate }),
        tab: 'lanjutan',
        ...(next === 'produk' ? {} : { section: next }),
      },
      replace: true,
      resetScroll: false,
    });
  };

  const activeAccountingSection: AccountingSection =
    activeTab === 'akuntansi' &&
    routeSearch.section &&
    (LAPORAN_AKUNTANSI_SECTION_VALUES as readonly string[]).includes(routeSearch.section)
      ? (routeSearch.section as AccountingSection)
      : 'jurnal';

  const setAccountingSection = (next: AccountingSection) => {
    void navigate({
      search: {
        ...(selectedDate === todayKey ? {} : { date: selectedDate }),
        tab: 'akuntansi',
        ...(next === 'jurnal' ? {} : { section: next }),
      },
      replace: true,
      resetScroll: false,
    });
  };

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

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title={
          activeTab === 'utang'
            ? 'Utang Pelanggan'
            : activeTab === 'lanjutan'
              ? 'Laporan Lanjutan'
              : activeTab === 'akuntansi'
                ? 'Akuntansi'
                : 'Laporan Harian'
        }
        description={
          activeTab === 'utang'
            ? 'Laporan utang terpisah dari penjualan: total sisa, per pelanggan, dan riwayat cicilan.'
            : activeTab === 'lanjutan'
              ? 'Produk terlaris dan margin, penjualan per jam/kasir, dan prediksi stok dari data lokal perangkat ini.'
              : activeTab === 'akuntansi'
                ? 'Jurnal, buku besar, neraca saldo, laba rugi, dan neraca sederhana dari data lokal perangkat ini.'
                : `Rekap penjualan lokal untuk ${formatDateOnlyId(selectedDate)}. Dapat dibuat dan diekspor tanpa internet.`
        }
        actions={
          activeTab !== 'penjualan' ? undefined : (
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
          )
        }
      />

      {(creditEnabled || advancedEnabled || accountingEnabled) && (
        <Tabs
          ariaLabel="Jenis laporan"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { value: 'penjualan', label: 'Penjualan Harian' },
            ...(creditEnabled ? [{ value: 'utang' as const, label: 'Utang Pelanggan' }] : []),
            ...(advancedEnabled
              ? [{ value: 'lanjutan' as const, label: 'Laporan Lanjutan' }]
              : []),
            ...(accountingEnabled
              ? [{ value: 'akuntansi' as const, label: 'Akuntansi' }]
              : []),
          ]}
        />
      )}

      {activeTab === 'utang' ? (
        <CustomerCreditTab />
      ) : activeTab === 'akuntansi' ? (
        <AccountingTab
          transactions={data.transactions}
          items={data.items}
          refunds={data.refunds}
          products={data.products}
          customerCredits={data.customerCredits}
          creditPayments={data.creditPayments}
          supplierPurchases={data.supplierPurchases}
          supplierPayments={data.supplierPayments}
          manualEntries={data.manualEntries}
          selectedDate={selectedDate}
          todayKey={todayKey}
          onSelectDate={setSelectedDate}
          activeSection={activeAccountingSection}
          onSelectSection={setAccountingSection}
        />
      ) : activeTab === 'lanjutan' ? (
        <AdvancedReportsTab
          transactions={data.transactions}
          items={data.items}
          refunds={data.refunds}
          products={data.products}
          cashiers={data.cashiers}
          selectedDate={selectedDate}
          todayKey={todayKey}
          onSelectDate={setSelectedDate}
          activeSection={activeAdvancedSection}
          onSelectSection={setAdvancedSection}
        />
      ) : (
        <>

      {/* Navigasi Tanggal & Indikator Sinkronisasi Harian */}
      <div {...stylex.props(u.flex, u.flex_col, u.gap_3, u.sm_flex_row, u.sm_items_center, u.sm_justify_between, u.combo_flex_col_sm_flex_row)}>
        <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2)}>
          <Calendar
            value={selectedDate}
            onChange={setSelectedDate}
            maxDate={todayKey}
            todayKey={todayKey}
            showDayNavigation
            ariaLabel="Pilih tanggal laporan"
          />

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
            <div data-sx="divide-y divide-base-300">
              {summary.paymentBreakdown.map((pm) => {
                const sharePercent =
                  summary.netSales > 0 ? Math.round((pm.netTotal / summary.netSales) * 100) : 0;
                return (
                  <div
                    key={pm.method}
                    {...stylex.props(u.list_item_py_3_flush, u.flex, u.items_center, u.justify_between, u.gap_3)}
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
              <div data-sx="divide-y divide-base-300">
                {summary.topProducts.map((item, idx) => (
                  <div
                    key={item.productId}
                    {...stylex.props(u.list_item_py_2_5_flush, u.flex, u.items_center, u.justify_between, u.gap_3)}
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
      <div data-sx="space-y-2.5">
        <div
          {...stylex.props(
            u.flex,
            u.combo_flex_col_sm_flex_row_items_start_sm_items_center,
            u.sm_justify_between,
            u.combo_gap_1_sm_gap_3,
          )}
        >
          <h2 {...stylex.props(u.text_base, u.font_semibold, u.text_base_content, u.shrink_0)}>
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
          columns={reportColumns}
        />
      </div>

        </>
      )}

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
