import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useEffect } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import { Alert, Badge, Button, LoadingState, PageHeader, StatCard, Tabs } from '@/components/ui';
import { AdminOnlyNotice } from '@/features/auth/AdminOnlyNotice';
import { useAuth } from '@/features/auth/AuthProvider';
import { listAuditLogs, listCachedUsers } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { formatDateTimeId } from '@/lib/format';
import { legacyPengaturanRedirect } from '@/lib/route-search';
import { AuditLogTab } from './AuditLogTab';
import { BackupRestoreSection } from './BackupRestoreSection';
import { FeaturesTab } from './FeaturesTab';
import { StoreProfileTab } from './StoreProfileTab';
import { UsersPinTab } from './UsersPinTab';

type SettingsTab = 'store' | 'users' | 'backup' | 'audit' | 'features';

export function SettingsPage() {
  const { user, isAdmin, offlineSession, session, lockScreen } = useAuth();
  const db = getPosDatabase();

  const routeSearch = useSearch({ from: '/_app/pengaturan' });
  const navigate = useNavigate({ from: '/pengaturan' });

  const activeTab: SettingsTab =
    routeSearch.tab && routeSearch.tab !== 'members' && routeSearch.tab !== 'supplier'
      ? routeSearch.tab
      : 'store';

  // Tautan lama ?tab=members -> /member dan ?tab=supplier -> /supplier.
  useEffect(() => {
    const target = legacyPengaturanRedirect(routeSearch);
    if (target) {
      void navigate({ to: target.to, search: target.search, replace: true });
    }
  }, [navigate, routeSearch]);

  const setActiveTab = useCallback(
    (next: SettingsTab) => {
      void navigate({
        search: next === 'store' ? {} : { tab: next },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate],
  );

  const { data: liveData, error: liveDataError } = usePosLiveQueryState(async () => {
    const [settings, users, auditLogs] = await Promise.all([
      getStoreSettings(db),
      listCachedUsers(db),
      listAuditLogs(50, db),
    ]);
    return { settings, users, auditLogs };
  }, []);

  if (!isAdmin) {
    return (
      <AdminOnlyNotice
        title="Halaman Pengaturan Khusus Admin"
        description="Akun Kasir tidak memiliki izin untuk mengubah profil toko, pajak, akun pengguna, atau PIN. Hubungi Admin toko jika diperlukan perubahan."
      />
    );
  }

  if (liveDataError && !liveData) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Pengaturan Lokal"
        action={
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Muat Ulang
          </Button>
        }
      >
        {liveDataError.message}
      </Alert>
    );
  }

  if (!liveData) {
    return <LoadingState label="Memuat pengaturan toko dan daftar pengguna..." />;
  }

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title="Pengaturan Toko"
        description="Atur identitas struk 58 mm, pajak opsional, akun Admin/Kasir, PIN perangkat, dan lihat riwayat aktivitas sensitif."
        actions={
          <Button
            variant="outline"
            leftIcon={<Lock {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={lockScreen}
          >
            Kunci Layar
          </Button>
        }
      />

      {/* Ringkasan Sesi & Keamanan Perangkat */}
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_1,
          u.md_grid_cols_3,
          u.gap_3,
          u.combo_grid_cols_1_md_grid_cols_3,
        )}
      >
        <StatCard
          label="Pengguna Aktif"
          size="compact"
          numeric={false}
          value={
            <div {...stylex.props(u.flex_center_y, u.gap_2)}>
              <span {...stylex.props(u.truncate)}>{user?.name}</span>
              <Badge variant="primary" size="xs">
                Admin
              </Badge>
            </div>
          }
          sublabel={`Mode: ${session?.auth_mode === 'supabase' ? 'Masuk online' : 'PIN lokal perangkat'}`}
        />

        <StatCard
          label="Sesi Offline (Maks. 7 Hari)"
          size="compact"
          numeric={false}
          tone={
            offlineSession.status === 'expired'
              ? 'error'
              : offlineSession.status === 'expiring_soon'
                ? 'warning'
                : 'success'
          }
          value={
            offlineSession.status === 'expired'
              ? 'Berakhir — Perlu Login Online'
              : `Aktif · Sisa ${offlineSession.remainingDays} hari`
          }
          sublabel={`Login terakhir: ${session?.last_online_login_at ? formatDateTimeId(session.last_online_login_at) : '-'}`}
        />

        <StatCard
          label="Akun Perangkat"
          size="compact"
          value={`${liveData.users.filter((account) => account.is_active).length} aktif / ${liveData.users.length} total`}
          sublabel="PIN tersimpan aman di perangkat"
        />
      </div>

      {/* Navigasi Tab Pengaturan */}
      <Tabs
        ariaLabel="Kategori pengaturan"
        size="sm"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { value: 'store', label: 'Profil Toko & Pajak' },
          { value: 'users', label: 'Pengguna & PIN', count: liveData.users.length },
          { value: 'backup', label: 'Cadangan & Sistem' },
          { value: 'audit', label: 'Riwayat Audit', count: liveData.auditLogs.length },
          { value: 'features', label: 'Fitur' },
        ]}
      />

      {activeTab === 'store' && <StoreProfileTab settings={liveData.settings} />}
      {activeTab === 'users' && <UsersPinTab users={liveData.users} />}
      {activeTab === 'backup' && <BackupRestoreSection />}
      {activeTab === 'audit' && <AuditLogTab auditLogs={liveData.auditLogs} users={liveData.users} />}
      {activeTab === 'features' && <FeaturesTab settings={liveData.settings} />}
    </div>
  );
}
