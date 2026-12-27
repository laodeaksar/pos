import * as stylex from '@stylexjs/stylex';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, ShieldAlert, Wallet } from 'lucide-react';
import { Button, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { FeatureRouteGuard } from '@/features/reports/FeatureRouteGuard';
import { getPosDatabase } from '@/lib/db/database';
import { listSupplierPurchases } from '@/lib/db/suppliers.repo';
import { u } from '@/styles/utilities';
import {
  SuppliersTab,
  type SupplierHeaderActionRequest,
  type SupplierSection,
} from './SuppliersTab';

function SuppliersPageContent() {
  const { isAdmin } = useAuth();
  const db = getPosDatabase();
  const routeSearch = useSearch({ from: '/_app/supplier' });
  const navigate = useNavigate({ from: '/supplier' });

  const activeSection: SupplierSection = routeSearch.section ?? 'suppliers';

  const setActiveSection = useCallback(
    (next: SupplierSection) => {
      void navigate({
        search: next === 'suppliers' ? {} : { section: next },
        replace: true,
        resetScroll: false,
      });
    },
    [navigate],
  );

  const [actionRequest, setActionRequest] = useState<SupplierHeaderActionRequest | null>(null);

  const triggerAction = useCallback((section: SupplierSection) => {
    setActionRequest((prev) => ({ section, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const unsettledSupplierCount =
    useLiveQuery(async () => {
      if (!isAdmin) return 0;
      const purchases = await listSupplierPurchases(db);
      return purchases.filter((purchase) => purchase.outstanding_amount > 0).length;
    }, [isAdmin]) ?? 0;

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
              Halaman Supplier &amp; Pembelian Khusus Admin
            </h1>
            <p {...stylex.props(u.text_sm, u.text_base_content_70)}>
              Akun Kasir tidak memiliki izin untuk mengelola supplier, pembelian stok, atau utang
              supplier. Hubungi Admin toko jika diperlukan perubahan.
            </p>
          </div>
          <Link to="/kasir" {...stylex.props(u.btn, u.btn_primary, u.min_h_11)}>
            Kembali ke Layar Kasir
          </Link>
        </div>
      </div>
    );
  }

  const headerAction =
    activeSection === 'suppliers' ? (
      <Button
        type="button"
        variant="primary"
        leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        onClick={() => triggerAction('suppliers')}
      >
        Tambah Supplier
      </Button>
    ) : activeSection === 'purchases' ? (
      <Button
        type="button"
        variant="primary"
        leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        onClick={() => triggerAction('purchases')}
      >
        Catat Pembelian
      </Button>
    ) : (
      <Button
        type="button"
        variant="primary"
        disabled={unsettledSupplierCount === 0}
        title={
          unsettledSupplierCount === 0 ? 'Semua pembelian supplier sudah lunas' : undefined
        }
        leftIcon={<Wallet {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        onClick={() => triggerAction('debt')}
      >
        Bayar Utang
      </Button>
    );

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title="Supplier & Pembelian"
        description="Kelola daftar supplier, catat pembelian stok masuk, dan pantau pembayaran utang supplier."
        actions={headerAction}
      />
      <SuppliersTab
        section={activeSection}
        onSectionChange={setActiveSection}
        actionRequest={actionRequest}
      />
    </div>
  );
}

export function SuppliersPage() {
  return (
    <FeatureRouteGuard featureKey="supplier_purchases" featureLabel="Supplier & Pembelian">
      <SuppliersPageContent />
    </FeatureRouteGuard>
  );
}
