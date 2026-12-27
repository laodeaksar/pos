import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Lock, Plus, ShieldAlert, Wallet } from 'lucide-react';
import { Alert, Badge, Button, LoadingState, PageHeader, Tabs } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { listAuditLogs, listCachedUsers } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listSupplierPurchases } from '@/lib/db/suppliers.repo';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { formatDateTimeId } from '@/lib/format';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { AuditLogTab } from './AuditLogTab';
import {
  SuppliersTab,
  type SupplierHeaderActionRequest,
  type SupplierSection,
} from './SuppliersTab';
import { BackupRestoreSection } from './BackupRestoreSection';
import { FeaturesTab } from './FeaturesTab';
import { StoreProfileTab } from './StoreProfileTab';
import { UsersPinTab } from './UsersPinTab';

type SettingsTab = 'store' | 'users' | 'supplier' | 'backup' | 'audit' | 'features';

export function SettingsPage() {
  const { user, isAdmin, offlineSession, session, lockScreen } = useAuth();
  const db = getPosDatabase();

  const routeSearch = useSearch({ from: '/_app/pengaturan' });
  const navigate = useNavigate({ from: '/pengaturan' });

  const activeTab: SettingsTab =
    routeSearch.tab && routeSearch.tab !== 'members' ? routeSearch.tab : 'store';

  // Tautan lama ?tab=members diarahkan ke route /member.
  useEffect(() => {
    if (routeSearch.tab === 'members') {
      void navigate({ to: '/member', replace: true });
    }
  }, [navigate, routeSearch.tab]);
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

  const [supplierSection, setSupplierSection] = useState<SupplierSection>('suppliers');
  const [supplierActionRequest, setSupplierActionRequest] =
    useState<SupplierHeaderActionRequest | null>(null);

  const triggerSupplierAction = useCallback((section: SupplierSection) => {
    setSupplierActionRequest((prev) => ({ section, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const { data: liveData, error: liveDataError } = usePosLiveQueryState(async () => {
    const [settings, users, auditLogs, supplierPurchases] = await Promise.all([
      getStoreSettings(db),
      listCachedUsers(db),
      listAuditLogs(50, db),
      listSupplierPurchases(db),
    ]);
    const unsettledSupplierCount = supplierPurchases.filter(
      (purchase) => purchase.outstanding_amount > 0,
    ).length;
    return { settings, users, auditLogs, unsettledSupplierCount };
  }, []);

  if (!isAdmin) {
    return (
      <div {...stylex.props(u.max_w_lg, u.mx_auto, u.py_10)}>
        <div
          {...stylex.props(
            u.rounded_2xl,
            u.border,
            u.border_base_300,
            u.bg_base_100,
            u.p_6,
            u.text_center,
          )}
          data-sx="space-y-4"
        >
          <div
            {...stylex.props(
              u.mx_auto,
              u.h_12,
              u.w_12,
              u.rounded_xl,
              u.bg_error_10,
              u.text_error,
              u.flex,
              u.items_center,
              u.justify_center,
            )}
          >
            <ShieldAlert {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />
          </div>
          <div data-sx="space-y-1">
            <h1 {...stylex.props(u.text_lg, u.font_bold, u.text_base_content)}>
              Halaman Pengaturan Khusus Admin
            </h1>
            <p {...stylex.props(u.text_sm, u.text_base_content_70)}>
              Akun Kasir tidak memiliki izin untuk mengubah profil toko, pajak, akun pengguna, atau
              PIN. Hubungi Admin toko jika diperlukan perubahan.
            </p>
          </div>
          <Link to="/kasir" {...stylex.props(u.btn, u.btn_primary, u.min_h_11)}>
            Kembali ke Layar Kasir
          </Link>
        </div>
      </div>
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

  // Tab Supplier & Pembelian hanya ada saat fiturnya aktif.
  // Member & Poin kini route tersendiri /member.
  const supplierEnabled = isFeatureEnabled(liveData.settings, 'supplier_purchases');
  const effectiveTab: SettingsTab =
    activeTab === 'supplier' && !supplierEnabled ? 'store' : activeTab;

  const supplierHeaderAction =
    supplierEnabled && effectiveTab === 'supplier' ? (
      supplierSection === 'suppliers' ? (
        <Button
          type="button"
          variant="primary"
          leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          onClick={() => triggerSupplierAction('suppliers')}
        >
          Tambah Supplier
        </Button>
      ) : supplierSection === 'purchases' ? (
        <Button
          type="button"
          variant="primary"
          leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          onClick={() => triggerSupplierAction('purchases')}
        >
          Catat Pembelian
        </Button>
      ) : (
        <Button
          type="button"
          variant="primary"
          disabled={liveData.unsettledSupplierCount === 0}
          title={
            liveData.unsettledSupplierCount === 0
              ? 'Semua pembelian supplier sudah lunas'
              : undefined
          }
          leftIcon={<Wallet {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          onClick={() => triggerSupplierAction('debt')}
        >
          Bayar Utang
        </Button>
      )
    ) : null;

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title="Pengaturan Toko"
        description="Atur identitas struk 58 mm, pajak opsional, akun Admin/Kasir, PIN perangkat, dan lihat riwayat aktivitas sensitif."
        actions={
          <>
            {supplierHeaderAction}
            <Button
              variant="outline"
              leftIcon={<Lock {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={lockScreen}
            >
              Kunci Layar
            </Button>
          </>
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
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Pengguna Aktif</p>
          <div {...stylex.props(u.mt_1, u.flex, u.items_center, u.gap_2)}>
            <span {...stylex.props(u.text_base, u.font_bold, u.text_base_content, u.truncate)}>
              {user?.name}
            </span>
            <Badge variant="primary" size="xs">
              Admin
            </Badge>
          </div>
          <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_60)}>
            Mode:{' '}
            {session?.auth_mode === 'supabase' ? 'Login Online (Supabase)' : 'PIN Lokal Perangkat'}
          </p>
        </div>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Sesi Offline (Maks. 7 Hari)
          </p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_base,
              u.font_bold,
              offlineSession.status === 'expired' && u.text_error,
              offlineSession.status === 'expiring_soon' && u.text_warning,
              offlineSession.status !== 'expired' &&
                offlineSession.status !== 'expiring_soon' &&
                u.text_success,
            )}
          >
            {offlineSession.status === 'expired'
              ? 'Berakhir — Perlu Login Online'
              : `Aktif · Sisa ${offlineSession.remainingDays} hari`}
          </p>
          <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_60)}>
            Login terakhir:{' '}
            {session?.last_online_login_at ? formatDateTimeId(session.last_online_login_at) : '-'}
          </p>
        </div>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Akun Perangkat</p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_base,
              u.font_bold,
              u.font_money,
              u.tabular_nums,
              u.text_base_content,
            )}
          >
            {liveData.users.filter((account) => account.is_active).length} aktif /{' '}
            {liveData.users.length} total
          </p>
          <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_60)}>
            PIN disimpan dalam hash aman + salt per pengguna
          </p>
        </div>
      </div>

      {/* Navigasi Tab Pengaturan */}
      <Tabs
        ariaLabel="Kategori pengaturan"
        size="sm"
        value={effectiveTab}
        onChange={setActiveTab}
        items={[
          { value: 'store', label: 'Profil Toko & Pajak' },
          { value: 'users', label: 'Pengguna & PIN', count: liveData.users.length },
          ...(supplierEnabled
            ? [{ value: 'supplier' as const, label: 'Supplier & Pembelian' }]
            : []),
          { value: 'backup', label: 'Cadangan & Sistem' },
          { value: 'audit', label: 'Riwayat Audit', count: liveData.auditLogs.length },
          { value: 'features', label: 'Fitur' },
        ]}
      />

      {effectiveTab === 'store' && <StoreProfileTab settings={liveData.settings} />}
      {effectiveTab === 'users' && <UsersPinTab users={liveData.users} />}
      {supplierEnabled && effectiveTab === 'supplier' && (
        <SuppliersTab
          section={supplierSection}
          onSectionChange={setSupplierSection}
          actionRequest={supplierActionRequest}
        />
      )}
      {effectiveTab === 'backup' && <BackupRestoreSection />}
      {effectiveTab === 'audit' && <AuditLogTab auditLogs={liveData.auditLogs} users={liveData.users} />}
      {effectiveTab === 'features' && <FeaturesTab settings={liveData.settings} />}
    </div>
  );
}
