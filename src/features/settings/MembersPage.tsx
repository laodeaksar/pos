import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { FeatureRouteGuard } from '@/features/reports/FeatureRouteGuard';
import { u } from '@/styles/utilities';
import { MembersTab } from './MembersTab';

export function MembersPage() {
  const { isAdmin } = useAuth();
  const [addMemberSignal, setAddMemberSignal] = useState(0);
  return (
    <FeatureRouteGuard featureKey="loyalty" featureLabel="Member & Poin">
      <div data-sx="space-y-5">
        <PageHeader
          title="Member & Poin"
          description="Kelola member, saldo poin, dan riwayat poin pelanggan."
          actions={
            isAdmin ? (
              <Button
                type="button"
                variant="primary"
                leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                onClick={() => setAddMemberSignal((n) => n + 1)}
              >
                Tambah Member
              </Button>
            ) : undefined
          }
        />
        {isAdmin ? (
          <MembersTab addMemberSignal={addMemberSignal} />
        ) : (
          <p>
            Halaman Member &amp; Poin khusus Admin. <Link to="/kasir">Kembali ke Kasir</Link>
          </p>
        )}
      </div>
    </FeatureRouteGuard>
  );
}
