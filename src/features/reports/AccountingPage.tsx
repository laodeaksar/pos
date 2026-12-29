import * as stylex from '@stylexjs/stylex';
import { useCallback, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { Alert, Button, GuideButton, LoadingState, PageHeader, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  generateAccountingAnalysisCsv,
  generateBalanceSheetCsv,
  generateJournalCsv,
  generateProfitLossCsv,
} from '@/lib/accounting';
import { getPosDatabase } from '@/lib/db/database';
import { loadLocalAccountingSnapshot } from '@/lib/db/journal.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  JournalEntryRecord,
  ProductRecord,
  RefundRecord,
  SupplierPaymentRecord,
  SupplierPurchaseRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import { AKUNTANSI_SECTION_VALUES } from '@/lib/route-search';
import { u } from '@/styles/utilities';
import { AccountingExportMenu } from './AccountingExportMenu';
import {
  AccountingTab,
  useAccountingReportModel,
  type AccountingPeriodPreset,
  type AccountingSection,
  type CogsModalScope,
} from './AccountingTab';
import { FeatureRouteGuard } from './FeatureRouteGuard';
import { getLocalDateKey } from './reports.logic';

const ACCOUNTING_GUIDE_ITEMS = [
  'Jurnal otomatis diturunkan dari penjualan, refund, utang pelanggan dari transaksi, dan pembelian supplier di perangkat ini.',
  'HPP memakai harga beli terakhir produk, bukan FIFO. Pembelian supplier berikutnya memperbarui harga beli secara otomatis.',
  'Persediaan awal dan modal awal tidak dicatat otomatis; catat lewat tombol Tambah Jurnal (khusus Admin).',
  'Pajak belum dijurnal terpisah. Fitur ini adalah alat bantu pencatatan harian, bukan pengganti akuntan.',
] as const;

function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

interface AccountingLoadedData {
  transactions: TransactionRecord[];
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  products: ProductRecord[];
  customerCredits: CustomerCreditRecord[];
  creditPayments: CreditPaymentRecord[];
  supplierPurchases: SupplierPurchaseRecord[];
  supplierPayments: SupplierPaymentRecord[];
  manualEntries: JournalEntryRecord[];
}

function AccountingLoadedView({
  data,
  selectedDate,
  todayKey,
  onSelectDate,
  activeSection,
  onSelectSection,
}: {
  data: AccountingLoadedData;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  activeSection: AccountingSection;
  onSelectSection: (section: AccountingSection) => void;
}) {
  const { isAdmin } = useAuth();
  const { showToast } = useToast();
  const [preset, setPreset] = useState<AccountingPeriodPreset>('30');
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [cogsModalScope, setCogsModalScope] = useState<CogsModalScope>(null);

  const reportModel = useAccountingReportModel({
    transactions: data.transactions,
    items: data.items,
    refunds: data.refunds,
    products: data.products,
    customerCredits: data.customerCredits,
    creditPayments: data.creditPayments,
    supplierPurchases: data.supplierPurchases,
    supplierPayments: data.supplierPayments,
    manualEntries: data.manualEntries,
    selectedDate,
    preset,
  });

  const {
    journal,
    period,
    profitLoss,
    balanceSheet,
    ratios,
    cashFlow,
    periodComparison,
    diagnostics,
    cogsCompleteness,
  } = reportModel;

  const handleExportJournal = useCallback(() => {
    downloadCsv(
      `jurnal-akuntansi-${period.startDateKey}-${period.endDateKey}.csv`,
      generateJournalCsv(journal.entries, period),
    );
    showToast('CSV jurnal berhasil diunduh.', 'success');
  }, [journal.entries, period, showToast]);

  const handleExportProfitLoss = useCallback(() => {
    downloadCsv(
      `laba-rugi-${period.startDateKey}-${period.endDateKey}.csv`,
      generateProfitLossCsv(profitLoss, period),
    );
    showToast('CSV laba rugi berhasil diunduh.', 'success');
  }, [period, profitLoss, showToast]);

  const handleExportBalanceSheet = useCallback(() => {
    downloadCsv(
      `neraca-sederhana-${period.endDateKey}.csv`,
      generateBalanceSheetCsv(balanceSheet, period.endDateKey),
    );
    showToast('CSV neraca sederhana berhasil diunduh.', 'success');
  }, [balanceSheet, period.endDateKey, showToast]);

  const handleExportAnalysis = useCallback(() => {
    downloadCsv(
      `analisa-keuangan-${period.startDateKey}-${period.endDateKey}.csv`,
      generateAccountingAnalysisCsv({
        period,
        ratios,
        cashFlow,
        comparison: periodComparison,
        diagnostics,
      }),
    );
    showToast('CSV analisa keuangan berhasil diunduh.', 'success');
  }, [cashFlow, diagnostics, period, periodComparison, ratios, showToast]);

  const catalogMissingCostCount = cogsCompleteness.productsWithoutCost.length;

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title="Akuntansi"
        description="Jurnal, buku besar, neraca saldo, laba rugi, dan neraca sederhana dari data lokal perangkat ini."
        actions={
          <>
            <GuideButton
              title="Panduan Akuntansi Lengkap"
              description="Ringkasan cara kerja pencatatan otomatis dan batasan fitur akuntansi lokal."
              items={ACCOUNTING_GUIDE_ITEMS}
              extraContent={
                catalogMissingCostCount > 0
                  ? (closeGuide) => (
                      <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                        <span>
                          Masih ada{' '}
                          <strong>{formatNumberId(catalogMissingCostCount)} produk</strong> di
                          katalog yang belum memiliki harga beli tercatat.
                        </span>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            closeGuide();
                            setCogsModalScope('period');
                          }}
                        >
                          {isAdmin ? 'Lengkapi HPP' : 'Lihat Daftar HPP'}
                        </Button>
                      </div>
                    )
                  : undefined
              }
            />
            <AccountingExportMenu
              onExportJournal={handleExportJournal}
              onExportProfitLoss={handleExportProfitLoss}
              onExportBalanceSheet={handleExportBalanceSheet}
              onExportAnalysis={handleExportAnalysis}
            />
            {isAdmin && (
              <Button
                type="button"
                variant="primary"
                leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={() => setJournalModalOpen(true)}
              >
                Tambah Jurnal
              </Button>
            )}
          </>
        }
      />
      <AccountingTab
        reportModel={reportModel}
        selectedDate={selectedDate}
        todayKey={todayKey}
        onSelectDate={onSelectDate}
        preset={preset}
        onSelectPreset={setPreset}
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        journalModalOpen={journalModalOpen}
        onJournalModalOpenChange={setJournalModalOpen}
        cogsModalScope={cogsModalScope}
        onCogsModalScopeChange={setCogsModalScope}
      />
    </div>
  );
}

function AccountingPageContent() {
  const db = getPosDatabase();
  const todayKey = getLocalDateKey(new Date());
  const routeSearch = useSearch({ from: '/_app/akuntansi' });
  const navigate = useNavigate({ from: '/akuntansi' });
  const selectedDate =
    routeSearch.date && routeSearch.date <= todayKey ? routeSearch.date : todayKey;

  const setSelectedDate = useCallback(
    (nextDate: string) => {
      const clamped = nextDate > todayKey ? todayKey : nextDate;
      void navigate({
        search: {
          ...(clamped === todayKey ? {} : { date: clamped }),
          ...(routeSearch.section ? { section: routeSearch.section } : {}),
        },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, routeSearch.section, todayKey],
  );

  const activeSection: AccountingSection =
    routeSearch.section &&
    (AKUNTANSI_SECTION_VALUES as readonly string[]).includes(routeSearch.section)
      ? routeSearch.section
      : 'jurnal';

  const setActiveSection = useCallback(
    (next: AccountingSection) => {
      void navigate({
        search: {
          ...(selectedDate === todayKey ? {} : { date: selectedDate }),
          ...(next === 'jurnal' ? {} : { section: next }),
        },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, selectedDate, todayKey],
  );

  const { data, error: dataError } = usePosLiveQueryState(
    () => loadLocalAccountingSnapshot(db),
    [],
  );

  if (dataError && !data) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Data Akuntansi Lokal"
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

  if (!data) {
    return <LoadingState label="Menghitung akuntansi dari database lokal..." />;
  }

  return (
    <AccountingLoadedView
      data={data}
      selectedDate={selectedDate}
      todayKey={todayKey}
      onSelectDate={setSelectedDate}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
    />
  );
}

export function AccountingPage() {
  return (
    <FeatureRouteGuard featureKey="full_accounting" featureLabel="Akuntansi Lengkap">
      <AccountingPageContent />
    </FeatureRouteGuard>
  );
}
