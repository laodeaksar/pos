import { useCallback } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Alert, Button, LoadingState, PageHeader } from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { listLocalHistorySnapshot } from '@/lib/db/transactions.repo';
import { AKUNTANSI_SECTION_VALUES } from '@/lib/route-search';
import { AccountingTab, type AccountingSection } from './AccountingTab';
import { FeatureRouteGuard } from './FeatureRouteGuard';
import { getLocalDateKey } from './reports.logic';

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

  const { data, error: dataError } = usePosLiveQueryState(async () => {
    const [snapshot, products, customerCredits, creditPayments, supplierPurchases, supplierPayments, manualEntries] =
      await Promise.all([
        listLocalHistorySnapshot(db),
        db.products.toArray(),
        db.customer_credits.toArray(),
        db.credit_payments.toArray(),
        db.supplier_purchases.toArray(),
        db.supplier_payments.toArray(),
        db.journal_entries.toArray(),
      ]);
    return {
      ...snapshot,
      products,
      customerCredits,
      creditPayments,
      supplierPurchases,
      supplierPayments,
      manualEntries,
    };
  }, []);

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
    <div data-sx="space-y-5">
      <PageHeader
        title="Akuntansi"
        description="Jurnal, buku besar, neraca saldo, laba rugi, dan neraca sederhana dari data lokal perangkat ini."
      />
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
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      />
    </div>
  );
}

export function AccountingPage() {
  return (
    <FeatureRouteGuard featureKey="full_accounting" featureLabel="Akuntansi Lengkap">
      <AccountingPageContent />
    </FeatureRouteGuard>
  );
}
