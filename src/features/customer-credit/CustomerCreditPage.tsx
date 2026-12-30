import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { u } from '@/styles/utilities';
import { CustomerCreditTab } from './CustomerCreditTab';
import { FeatureRouteGuard } from '@/components/layout/FeatureRouteGuard';

export function CustomerCreditPage() {
  const { isAdmin } = useAuth();
  const [manualModalOpen, setManualModalOpen] = useState(false);

  return (
    <FeatureRouteGuard featureKey="customer_credit" featureLabel="Utang Pelanggan">
      <div data-sx="space-y-5">
        <PageHeader
          title="Utang Pelanggan"
          description="Laporan utang terpisah dari penjualan: total sisa, per pelanggan, dan riwayat cicilan."
          actions={
            isAdmin ? (
              <Button
                type="button"
                variant="primary"
                leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={() => setManualModalOpen(true)}
              >
                Catat Utang Manual
              </Button>
            ) : undefined
          }
        />
        <CustomerCreditTab
          manualModalOpen={manualModalOpen}
          onManualModalOpenChange={setManualModalOpen}
        />
      </div>
    </FeatureRouteGuard>
  );
}
