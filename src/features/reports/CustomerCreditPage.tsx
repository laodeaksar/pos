import { PageHeader } from '@/components/ui';
import { CustomerCreditTab } from './CustomerCreditTab';
import { FeatureRouteGuard } from './FeatureRouteGuard';

export function CustomerCreditPage() {
  return (
    <FeatureRouteGuard featureKey="customer_credit" featureLabel="Utang Pelanggan">
      <div data-sx="space-y-5">
        <PageHeader
          title="Utang Pelanggan"
          description="Laporan utang terpisah dari penjualan: total sisa, per pelanggan, dan riwayat cicilan."
        />
        <CustomerCreditTab />
      </div>
    </FeatureRouteGuard>
  );
}
