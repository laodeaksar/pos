import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GuideButton, PageHeader } from '@/components/ui';
import { AdminOnlyNotice } from '@/features/auth/AdminOnlyNotice';
import { useAuth } from '@/features/auth/AuthProvider';
import { FeatureRouteGuard } from '@/features/reports/FeatureRouteGuard';
import { u } from '@/styles/utilities';
import { MembersTab } from './MembersTab';

const MEMBER_POINTS_GUIDE_ITEMS = [
  'Poin bertambah otomatis 1 poin per Rp10.000 total bersih transaksi selesai yang terhubung ke member.',
  'Poin dapat ditukar kasir menjadi potongan transaksi dengan nilai 1 poin = Rp100.',
  'Penukaran poin maksimal sebesar total belanja dan saldo poin member yang tersedia.',
] as const;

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
              <>
                <GuideButton
                  label="Aturan Poin"
                  title="Aturan Poin Member"
                  description="Cara kerja perolehan dan penukaran poin loyalitas pelanggan."
                  items={MEMBER_POINTS_GUIDE_ITEMS}
                />
                <Button
                  type="button"
                  variant="primary"
                  leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                  onClick={() => setAddMemberSignal((n) => n + 1)}
                >
                  Tambah Member
                </Button>
              </>
            }
          />
          <MembersTab addMemberSignal={addMemberSignal} />
        </div>
      )}
    </FeatureRouteGuard>
  );
}
