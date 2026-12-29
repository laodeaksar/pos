import * as stylex from '@stylexjs/stylex';
import { useCallback, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Wallet } from 'lucide-react';
import { Button, GuideButton, PageHeader } from '@/components/ui';
import { AdminOnlyNotice } from '@/features/auth/AdminOnlyNotice';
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

const SUPPLIER_GUIDE_ITEMS = [
  'Pembelian tercatat otomatis menambah stok produk dan menyimpan harga beli per item (harga beli terakhir produk ikut diperbarui).',
  'Sisa pembelian yang belum dibayar menjadi utang supplier dan dilunasi melalui cicilan tercatat.',
  'Pembelian yang sudah tercatat bersifat permanen (tidak dapat diubah atau dihapus); koreksi stok dilakukan melalui penyesuaian stok manual beralasan.',
  'Seluruh pengelolaan supplier, pembelian, dan pembayaran utang hanya dapat diakses oleh Admin.',
] as const;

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
      <AdminOnlyNotice
        title="Halaman Supplier & Pembelian Khusus Admin"
        description="Akun Kasir tidak memiliki izin untuk mengelola supplier, pembelian stok, atau utang supplier. Hubungi Admin toko jika diperlukan perubahan."
      />
    );
  }

  const headerAction =
    activeSection === 'suppliers' ? (
      <Button
        type="button"
        variant="primary"
        leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
        onClick={() => triggerAction('suppliers')}
      >
        Tambah Supplier
      </Button>
    ) : activeSection === 'purchases' ? (
      <Button
        type="button"
        variant="primary"
        leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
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
        leftIcon={<Wallet {...stylex.props(u.size_4)} aria-hidden="true" />}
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
        actions={
          <>
            <GuideButton
              title="Panduan Pembelian & Utang Supplier"
              description="Aturan pencatatan pembelian stok, harga beli, dan cicilan utang supplier."
              items={SUPPLIER_GUIDE_ITEMS}
            />
            {headerAction}
          </>
        }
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
