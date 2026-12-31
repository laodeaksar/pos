import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Building2, CheckCircle2, ShoppingBag } from 'lucide-react';
import {
  Alert,
  Card,
  DataTable,
  EmptyState,
  GuideButton,
  MoneyText,
  StatCard,
  Tabs,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import type { SupplierPurchaseRecord, SupplierRecord } from '@/lib/db/schema';
import {
  listSupplierReturnItemsByPurchase,
  listSupplierReturnsByPurchase,
} from '@/lib/db/supplier-returns.repo';
import {
  listAllSupplierPayments,
  listAllSupplierPurchaseItems,
  listSupplierPurchases,
  listSuppliers,
  softDeleteSupplier,
} from '@/lib/db/suppliers.repo';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { formatNumberId } from '@/lib/format';
import { buildSupplierPurchaseSummary } from '@/lib/supplier-purchases';
import { detailModalStyles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import { SupplierDetailModal } from './SupplierDetailModal';
import { SupplierFormModal } from './SupplierFormModal';
import { SupplierMobileCard, SupplierPurchaseMobileCard } from './SupplierMobileCards';
import { SupplierPaymentModal } from './SupplierPaymentModal';
import { SupplierPurchaseDetailModal } from './SupplierPurchaseDetailModal';
import { SupplierPurchaseFormModal } from './SupplierPurchaseFormModal';
import { SupplierReturnModal } from './SupplierReturnModal';
import {
  createSupplierColumns,
  createSupplierPurchaseColumns,
  type SupplierRow,
} from './suppliers.columns';

export type SupplierSection = 'suppliers' | 'purchases' | 'debt';

export interface SupplierHeaderActionRequest {
  section: SupplierSection;
  seq: number;
}

export interface SuppliersTabProps {
  section?: SupplierSection;
  onSectionChange?: (section: SupplierSection) => void;
  actionRequest?: SupplierHeaderActionRequest | null;
}

const SUPPLIER_GUIDE_ITEMS = [
  'Pembelian tercatat otomatis menambah stok produk dan menyimpan harga beli per item (harga beli terakhir produk ikut diperbarui).',
  'Sisa pembelian yang belum dibayar menjadi utang supplier dan dilunasi melalui cicilan tercatat.',
  'Pembelian yang sudah tercatat bersifat permanen (tidak dapat diubah atau dihapus); koreksi stok dilakukan melalui penyesuaian stok manual beralasan.',
  'Seluruh pengelolaan supplier, pembelian, dan pembayaran utang hanya dapat diakses oleh Admin.',
] as const;

/**
 * Pembelian supplier khusus Admin (halaman /supplier,
 * hanya dirender saat fitur supplier_purchases aktif).
 * Seluruh formulir (Supplier, Pembelian, Bayar Utang) dan Detail
 * ditampilkan sebagai modal dengan pemicu utama di PageHeader.
 */
export function SuppliersTab({
  section: controlledSection,
  onSectionChange,
  actionRequest,
}: SuppliersTabProps = {}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const [internalSection, setInternalSection] = useState<SupplierSection>('suppliers');
  const section = controlledSection ?? internalSection;
  const setSection = (next: SupplierSection) => {
    setInternalSection(next);
    onSectionChange?.(next);
  };

  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [purchaseInitialSupplierId, setPurchaseInitialSupplierId] = useState<string | undefined>(
    undefined,
  );
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentInitialPurchase, setPaymentInitialPurchase] =
    useState<SupplierPurchaseRecord | null>(null);
  const [detailSupplierId, setDetailSupplierId] = useState<string | null>(null);
  const [detailPurchaseId, setDetailPurchaseId] = useState<string | null>(null);
  const [returnPurchase, setReturnPurchase] = useState<SupplierPurchaseRecord | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const data = useLiveQuery(async () => {
    const [suppliers, purchases, items, payments, products, settings] = await Promise.all([
      listSuppliers({ includeInactive: true }, db),
      listSupplierPurchases(db),
      listAllSupplierPurchaseItems(db),
      listAllSupplierPayments(db),
      listProducts({ includeInactive: true }, db),
      getStoreSettings(db),
    ]);
    return { suppliers, purchases, items, payments, products, settings };
  }, []);

  const wholesaleEnabled = isFeatureEnabled(data?.settings, 'wholesale_price');
  const supplierReturnsEnabled = isFeatureEnabled(data?.settings, 'supplier_returns');
  const activeReturnPurchaseId = returnPurchase?.id ?? detailPurchaseId;
  const activeReturnData = useLiveQuery(async () => {
    if (!supplierReturnsEnabled || !activeReturnPurchaseId) {
      return { returns: [], returnItems: [] };
    }
    const [returns, returnItems] = await Promise.all([
      listSupplierReturnsByPurchase(activeReturnPurchaseId, db),
      listSupplierReturnItemsByPurchase(activeReturnPurchaseId, db),
    ]);
    return { returns, returnItems };
  }, [supplierReturnsEnabled, activeReturnPurchaseId]);
  const summary = useMemo(
    () => buildSupplierPurchaseSummary(data?.purchases ?? []),
    [data?.purchases],
  );
  const unsettledPurchases = (data?.purchases ?? []).filter(
    (purchase) => purchase.outstanding_amount > 0,
  );

  const openNewSupplierModal = useCallback(() => {
    setEditingSupplier(null);
    setSupplierModalOpen(true);
  }, []);

  const startEditSupplier = useCallback((supplier: SupplierRecord) => {
    setEditingSupplier(supplier);
    setSupplierModalOpen(true);
  }, []);

  const closeSupplierModal = useCallback(() => {
    setSupplierModalOpen(false);
    setEditingSupplier(null);
  }, []);

  const openNewPurchaseModal = useCallback((preselectedSupplierId?: string) => {
    setPurchaseInitialSupplierId(preselectedSupplierId);
    setPurchaseModalOpen(true);
  }, []);

  const closePurchaseModal = useCallback(() => {
    setPurchaseModalOpen(false);
    setPurchaseInitialSupplierId(undefined);
  }, []);

  const openNewPaymentModal = useCallback(() => {
    setPaymentInitialPurchase(null);
    setPaymentModalOpen(true);
  }, []);

  const startPayment = useCallback((purchase: SupplierPurchaseRecord) => {
    setPaymentInitialPurchase(purchase);
    setPaymentModalOpen(true);
  }, []);

  const closePaymentModal = useCallback(() => {
    setPaymentModalOpen(false);
    setPaymentInitialPurchase(null);
  }, []);

  const lastHandledSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!actionRequest || actionRequest.seq === lastHandledSeqRef.current) return;
    lastHandledSeqRef.current = actionRequest.seq;
    if (actionRequest.section === 'suppliers') {
      openNewSupplierModal();
    } else if (actionRequest.section === 'purchases') {
      openNewPurchaseModal();
    } else {
      openNewPaymentModal();
    }
  }, [actionRequest, openNewPaymentModal, openNewPurchaseModal, openNewSupplierModal]);

  const handleDeleteSupplier = useCallback(
    async (supplier: SupplierRecord) => {
      const confirmed = await confirm({
        title: 'Hapus Supplier?',
        message: `Supplier "${supplier.name}" dihapus dari pilihan pembelian. Riwayat pembelian lama tetap utuh. Supplier yang masih memiliki utang tidak dapat dihapus.`,
        confirmLabel: 'Hapus',
        cancelLabel: 'Batal',
        confirmVariant: 'error',
      });
      if (!confirmed) return;
      setPageError(null);
      try {
        await softDeleteSupplier(supplier.id, db, user?.role);
        if (editingSupplier?.id === supplier.id) {
          closeSupplierModal();
        }
        showToast(`Supplier "${supplier.name}" dihapus.`, 'success');
      } catch (err) {
        setPageError(err instanceof Error ? err.message : 'Gagal menghapus supplier.');
      }
    },
    [closeSupplierModal, confirm, db, editingSupplier?.id, showToast, user?.role],
  );

  const supplierRows = useMemo<SupplierRow[]>(() => {
    const statsBySupplier = new Map<
      string,
      { outstandingTotal: number; purchaseCount: number; totalPurchased: number }
    >();
    for (const purchase of data?.purchases ?? []) {
      const prev = statsBySupplier.get(purchase.supplier_id) ?? {
        outstandingTotal: 0,
        purchaseCount: 0,
        totalPurchased: 0,
      };
      prev.outstandingTotal += Math.max(0, purchase.outstanding_amount);
      prev.purchaseCount += 1;
      prev.totalPurchased += Math.max(0, purchase.total_amount);
      statsBySupplier.set(purchase.supplier_id, prev);
    }
    return (data?.suppliers ?? []).map((supplier) => {
      const stats = statsBySupplier.get(supplier.id);
      return {
        supplier,
        outstandingTotal: stats?.outstandingTotal ?? 0,
        purchaseCount: stats?.purchaseCount ?? 0,
        totalPurchased: stats?.totalPurchased ?? 0,
      };
    });
  }, [data?.suppliers, data?.purchases]);

  const supplierColumns = useMemo(
    () =>
      createSupplierColumns({
        onShowDetail: (supplier) => setDetailSupplierId(supplier.id),
        onEdit: (supplier) => startEditSupplier(supplier),
        onDelete: (supplier) => void handleDeleteSupplier(supplier),
      }),
    [handleDeleteSupplier, startEditSupplier],
  );

  const purchaseColumns = useMemo(
    () =>
      createSupplierPurchaseColumns({
        onShowDetail: (purchase) => setDetailPurchaseId(purchase.id),
        onStartPayment: (purchase) => startPayment(purchase),
      }),
    [startPayment],
  );

  const detailSupplierRow =
    supplierRows.find((row) => row.supplier.id === detailSupplierId) ?? null;
  const detailSupplierPurchases = useMemo(
    () =>
      detailSupplierId
        ? (data?.purchases ?? []).filter((purchase) => purchase.supplier_id === detailSupplierId)
        : [],
    [data?.purchases, detailSupplierId],
  );

  const detailPurchase =
    data?.purchases.find((purchase) => purchase.id === detailPurchaseId) ?? null;
  const detailItems = (data?.items ?? []).filter((item) => item.purchase_id === detailPurchaseId);
  const detailPayments = (data?.payments ?? []).filter(
    (payment) => payment.purchase_id === detailPurchaseId,
  );

  return (
    <div data-sx="space-y-4">
      {pageError && <Alert variant="error">{pageError}</Alert>}

      <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
        <Tabs
          ariaLabel="Bagian supplier dan pembelian"
          size="sm"
          value={section}
          onChange={setSection}
          items={[
            { value: 'suppliers', label: 'Supplier', count: data?.suppliers.length ?? 0 },
            { value: 'purchases', label: 'Pembelian', count: data?.purchases.length ?? 0 },
            { value: 'debt', label: 'Utang Supplier', count: summary.unsettledCount },
          ]}
        />
        <GuideButton
          label="Info panduan pembelian dan utang supplier"
          title="Panduan Pembelian & Utang Supplier"
          description="Aturan pencatatan pembelian stok, harga beli, dan cicilan utang supplier."
          items={SUPPLIER_GUIDE_ITEMS}
        />
      </div>

      {section === 'suppliers' && (
        <Card
          title={`Daftar Supplier (${formatNumberId(supplierRows.length)})`}
          subtitle="Kelola kontak, alamat, status aktif, dan pantau utang per supplier."
        >
          {supplierRows.length === 0 ? (
            <EmptyState
              icon={<Building2 {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Belum ada supplier"
              description="Tekan tombol Tambah Supplier di bagian atas untuk menambahkan supplier pertama."
            />
          ) : (
            <>
              <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
                <DataTable
                  key="suppliers"
                  caption="Daftar supplier toko"
                  rows={supplierRows}
                  rowKey={(row) => row.supplier.id}
                  pageSize={15}
                  onRowClick={(row) => setDetailSupplierId(row.supplier.id)}
                  columns={supplierColumns}
                />
              </div>

              <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                {supplierRows.map((row) => (
                  <SupplierMobileCard
                    key={row.supplier.id}
                    row={row}
                    onShowDetail={setDetailSupplierId}
                    onEdit={startEditSupplier}
                    onDelete={(supplier) => void handleDeleteSupplier(supplier)}
                  />
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {section === 'purchases' && (
        <Card
          title={`Riwayat Pembelian (${formatNumberId(data?.purchases.length ?? 0)})`}
          subtitle="Catatan pembelian stok masuk dan status pelunasannya."
        >
          {!data || data.purchases.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Belum ada pembelian supplier"
              description="Tekan tombol Catat Pembelian di bagian atas untuk mencatat pembelian pertama; stok produk langsung bertambah."
            />
          ) : (
            <>
              <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
                <DataTable
                  key="purchases"
                  caption="Riwayat pembelian supplier"
                  rows={data.purchases}
                  rowKey={(purchase) => purchase.id}
                  pageSize={15}
                  onRowClick={(purchase) => setDetailPurchaseId(purchase.id)}
                  columns={purchaseColumns}
                />
              </div>

              <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                {data.purchases.map((purchase) => (
                  <SupplierPurchaseMobileCard
                    key={purchase.id}
                    purchase={purchase}
                    onShowDetail={setDetailPurchaseId}
                    onStartPayment={startPayment}
                  />
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {section === 'debt' && (
        <>
          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_1,
              u.sm_grid_cols_3,
              u.gap_3,
              u.combo_grid_cols_1_sm_grid_cols_3,
            )}
          >
            <StatCard
              label="Total Sisa Utang"
              tone={summary.totalOutstanding > 0 ? 'warning' : 'success'}
              value={<MoneyText amount={summary.totalOutstanding} />}
              sublabel={
                <>
                  dari total pembelian <MoneyText amount={summary.totalAmount} />
                </>
              }
            />
            <StatCard
              label="Pembelian Belum Lunas"
              tone={summary.unsettledCount > 0 ? 'warning' : 'default'}
              value={formatNumberId(summary.unsettledCount)}
              sublabel="masih menunggu pelunasan"
            />
            <StatCard
              label="Pembelian Lunas"
              tone="success"
              value={formatNumberId(summary.settledCount)}
              sublabel="sudah selesai dibayar"
            />
          </div>

          <Card
            title="Sisa Utang per Supplier"
            subtitle="Ringkasan akumulasi utang aktif untuk setiap supplier."
          >
            {summary.totalOutstanding === 0 ? (
              <EmptyState
                icon={<CheckCircle2 {...stylex.props(u.size_6)} aria-hidden="true" />}
                title="Tidak ada utang supplier"
                description="Semua pembelian supplier sudah lunas."
              />
            ) : (
              <div data-sx="divide-y divide-base-300">
                {summary.perSupplier
                  .filter((row) => row.outstandingTotal > 0)
                  .map((row) => {
                    const canOpenSupplier = supplierRows.some(
                      (item) => item.supplier.id === row.supplierId,
                    );
                    return canOpenSupplier ? (
                      <button
                        key={row.supplierId}
                        type="button"
                        onClick={() => setDetailSupplierId(row.supplierId)}
                        {...stylex.props(
                          detailModalStyles.cardTapArea,
                          u.list_item_py_2_5_flush,
                          u.flex_between,
                          u.gap_2,
                          u.text_sm,
                          u.text_base_content,
                          u.hover_bg_base_200_45,
                          u.transition_colors,
                        )}
                      >
                        <span {...stylex.props(u.min_w_0, u.truncate)}>
                          {row.supplierName} · {formatNumberId(row.unsettledCount)} pembelian belum
                          lunas
                        </span>
                        <MoneyText
                          amount={row.outstandingTotal}
                          className={[u.font_bold, u.text_warning, u.shrink_0]}
                        />
                      </button>
                    ) : (
                      <div
                        key={row.supplierId}
                        {...stylex.props(
                          u.list_item_py_2_5_flush,
                          u.flex_between,
                          u.gap_2,
                          u.text_sm,
                          u.text_base_content,
                        )}
                      >
                        <span {...stylex.props(u.min_w_0, u.truncate)}>
                          {row.supplierName} · {formatNumberId(row.unsettledCount)} pembelian belum
                          lunas
                        </span>
                        <MoneyText
                          amount={row.outstandingTotal}
                          className={[u.font_bold, u.text_warning, u.shrink_0]}
                        />
                      </div>
                    );
                  })}
              </div>
            )}
          </Card>

          <Card
            title={`Pembelian Belum Lunas (${formatNumberId(unsettledPurchases.length)})`}
            subtitle="Pilih pembelian yang ingin dicicil atau dilunasi."
          >
            {unsettledPurchases.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 {...stylex.props(u.size_6)} aria-hidden="true" />}
                title="Semua lunas"
                description="Tidak ada pembelian supplier yang masih berutang."
              />
            ) : (
              <>
                <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
                  <DataTable
                    key="unsettled-purchases"
                    caption="Daftar pembelian supplier belum lunas"
                    rows={unsettledPurchases}
                    rowKey={(purchase) => purchase.id}
                    pageSize={15}
                    onRowClick={(purchase) => setDetailPurchaseId(purchase.id)}
                    columns={purchaseColumns}
                  />
                </div>

                <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                  {unsettledPurchases.map((purchase) => (
                    <SupplierPurchaseMobileCard
                      key={purchase.id}
                      purchase={purchase}
                      onShowDetail={setDetailPurchaseId}
                      onStartPayment={startPayment}
                    />
                  ))}
                </div>
              </>
            )}
          </Card>
        </>
      )}

      <SupplierFormModal
        open={supplierModalOpen}
        editingSupplier={editingSupplier}
        onClose={closeSupplierModal}
        actorRole={user?.role}
        actorId={user?.id}
      />

      <SupplierPurchaseFormModal
        open={purchaseModalOpen}
        initialSupplierId={purchaseInitialSupplierId}
        suppliers={data?.suppliers ?? []}
        products={data?.products ?? []}
        wholesaleEnabled={wholesaleEnabled}
        onClose={closePurchaseModal}
        actorRole={user?.role}
        actorId={user?.id}
      />

      <SupplierPaymentModal
        open={paymentModalOpen}
        initialPurchase={paymentInitialPurchase}
        unsettledPurchases={unsettledPurchases}
        onClose={closePaymentModal}
        actorRole={user?.role}
        actorId={user?.id}
      />

      <SupplierPurchaseDetailModal
        purchase={detailPurchase}
        items={detailItems}
        payments={detailPayments}
        supplierReturnsEnabled={supplierReturnsEnabled}
        returns={activeReturnData?.returns ?? []}
        returnItems={activeReturnData?.returnItems ?? []}
        onClose={() => setDetailPurchaseId(null)}
        onStartPayment={startPayment}
        onStartReturn={(purchase) => setReturnPurchase(purchase)}
      />

      {supplierReturnsEnabled && (
        <SupplierReturnModal
          open={returnPurchase !== null}
          purchase={returnPurchase}
          items={(data?.items ?? []).filter((item) => item.purchase_id === returnPurchase?.id)}
          existingReturnItems={activeReturnData?.returnItems ?? []}
          products={data?.products ?? []}
          onClose={() => setReturnPurchase(null)}
          actorRole={user?.role}
          actorId={user?.id}
        />
      )}

      <SupplierDetailModal
        supplierRow={detailSupplierRow}
        purchases={detailSupplierPurchases}
        onClose={() => setDetailSupplierId(null)}
        onEdit={startEditSupplier}
        onDelete={(supplier) => void handleDeleteSupplier(supplier)}
        onCreatePurchase={openNewPurchaseModal}
        onSelectPurchase={setDetailPurchaseId}
      />
    </div>
  );
}
