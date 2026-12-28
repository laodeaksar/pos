import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { AdminOnlyNotice } from '@/features/auth/AdminOnlyNotice';
import { useAuth } from '@/features/auth/AuthProvider';
import { FeatureRouteGuard } from '@/features/reports/FeatureRouteGuard';
import { u } from '@/styles/utilities';
import { MembersTab } from './MembersTab';

export function MembersPage() {
  const { isAdmin } = useAuth();
  const [addMemberSignal, setAddMemberSignal] = useState(0);

  return (
    <FeatureRouteGuard featureKey="loyalty" featureLabel="Member & Poin">
      {!isAdmin ? (
        <AdminOnlyNotice
          title="Halaman Member & Poin Khusus Admin"
          description="Akun Kasir tidak memiliki izin untuk mengelola data member atau menyesuaikan saldo poin. Hubungi Admin toko jika diperlukan perubahan."
        />
      ) : (
        <div data-sx="space-y-5">
          <PageHeader
            title="Member & Poin"
            description="Kelola member, saldo poin, dan riwayat poin pelanggan."
            actions={
              <Button
                type="button"
                variant="primary"
                leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                onClick={() => setAddMemberSignal((n) => n + 1)}
              >
                Tambah Member
              </Button>
            }
          />
          <MembersTab addMemberSignal={addMemberSignal} />
        </div>
      )}
    </FeatureRouteGuard>
  );
}
