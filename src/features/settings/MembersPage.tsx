import { Link } from '@tanstack/react-router';
import { PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { FeatureRouteGuard } from '@/features/reports/FeatureRouteGuard';
import { MembersTab } from './MembersTab';

export function MembersPage() {
  const { isAdmin } = useAuth();
  return (
    <FeatureRouteGuard featureKey="loyalty" featureLabel="Member & Poin">
      <div data-sx="space-y-5">
        <PageHeader
          title="Member & Poin"
          description="Kelola member, saldo poin, dan riwayat poin pelanggan."
        />
        {isAdmin ? (
          <MembersTab />
        ) : (
          <p>
            Halaman Member &amp; Poin khusus Admin. <Link to="/kasir">Kembali ke Kasir</Link>
          </p>
        )}
      </div>
    </FeatureRouteGuard>
  );
}
