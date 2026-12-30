import * as stylex from '@stylexjs/stylex';
import {
  baseUnitButtonLabel,
  packContainerLabel,
  packSizeExamplePlaceholder,
  productBaseUnit,
} from '@/lib/unit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useLiveQuery } from 'dexie-react-hooks';
import { Building2, CheckCircle2, History, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  Card,
  DataTable,
  EmptyState,
  FormModal,
  GuideButton,
  IconButton,
  Modal,
  MoneyText,
  NumberInput,
  PhoneInput,
  Select,
  StatCard,
  Tabs,
  TextInput,
  ToggleField,
  useConfirm,
  useToast,
} from '@/components/ui';
import { getLocalTodayDateKey } from '@/components/ui/Calendar';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import type {
  PaymentMethod,
  SupplierPurchaseRecord,
  SupplierRecord,
} from '@/lib/db/schema';
import {
  createSupplier,
  listAllSupplierPayments,
  listAllSupplierPurchaseItems,
  listSupplierPurchases,
  listSuppliers,
  recordSupplierPayment,
  recordSupplierPurchase,
  softDeleteSupplier,
  updateSupplier,
} from '@/lib/db/suppliers.repo';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  formatDateOnlyId,
  formatDateTimeId,
  formatNumberId,
  formatPaymentMethodLabel,
} from '@/lib/format';
import { dueStatusLabel, evaluateDueStatus, formatDueDateId } from '@/lib/due-date';
import {
  getFieldError,
  integerFieldSchema,
  toIntegerOrDefault,
  type NumberFieldValue,
} from '@/lib/form';
import {
  buildSupplierPurchaseSummary,
  formatSupplierPurchaseStatusLabel,
} from '@/lib/supplier-purchases';
import {
  PHONE_ERROR_MESSAGE,
  formatPhoneDisplay,
  isValidIndonesianPhone,
} from '@/lib/phone';
import { supplierPurchaseFormStyles as purchaseFormStyles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import {
  applyModeChangeToPurchaseItem,
  applyProductSelectionToPurchaseItem,
  computePurchaseItemTotals,
  computePurchaseTotal,
  createEmptyPurchaseForm,
  createEmptyPurchaseItem,
  evaluatePurchaseItemPriceWarnings,
  findWholesaleAffectedProductNames,
  purchaseFormSchema,
  toSupplierPurchaseItemInput,
} from './supplier-purchase-form.logic';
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

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Tunai' },
  { value: 'bank_transfer_manual', label: 'Transfer Bank (Manual)' },
  { value: 'qris_manual', label: 'QRIS (Manual)' },
];

const supplierFormSchema = z.object({
  name: z.string().trim().min(2, 'Nama supplier minimal 2 karakter.').max(120),
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((value) => isValidIndonesianPhone(value), {
      message: PHONE_ERROR_MESSAGE,
    }),
  address: z.string().trim().max(250),
  is_active: z.boolean(),
});

interface SupplierFormValues {
  name: string;
  phone: string;
  address: string;
  is_active: boolean;
}

const paymentFormSchema = z.object({
  purchaseId: z.string().min(1, 'Pilih pembelian yang belum lunas.'),
  amount: integerFieldSchema({
    requiredMessage: 'Nominal pembayaran wajib diisi.',
    min: 1,
    minMessage: 'Nominal pembayaran harus lebih dari 0.',
  }),
  paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  note: z.string().trim().max(400),
});

interface PaymentFormValues {
  purchaseId: string;
  amount: NumberFieldValue;
  paymentMethod: PaymentMethod;
  note: string;
}

const EMPTY_SUPPLIER_FORM: SupplierFormValues = {
  name: '',
  phone: '',
  address: '',
  is_active: true,
};

const EMPTY_PAYMENT_FORM: PaymentFormValues = {
  purchaseId: '',
  amount: 0,
  paymentMethod: 'cash',
  note: '',
};

function statusBadgeVariant(status: SupplierPurchaseRecord['status']) {
  return status === 'settled' ? 'success' : status === 'partially_paid' ? 'warning' : 'error';
}

/**
 * Pembelian supplier khusus Admin (tab Pengaturan > Supplier &
 * Pembelian, hanya dirender saat fitur supplier_purchases aktif).
 * Seluruh formulir (Supplier, Pembelian, Bayar Utang) dan Detail
 * Pembelian ditampilkan sebagai modal dengan pemicu utama di PageHeader.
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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [detailPurchaseId, setDetailPurchaseId] = useState<string | null>(null);

  const [pageError, setPageError] = useState<string | null>(null);
  const [supplierModalError, setSupplierModalError] = useState<string | null>(null);
  const [purchaseModalError, setPurchaseModalError] = useState<string | null>(null);
  const [paymentModalError, setPaymentModalError] = useState<string | null>(null);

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
  const summary = useMemo(
    () => buildSupplierPurchaseSummary(data?.purchases ?? []),
    [data?.purchases],
  );
  const unsettledPurchases = (data?.purchases ?? []).filter(
    (purchase) => purchase.outstanding_amount > 0,
  );

  const [supplierDefaults, setSupplierDefaults] = useState<SupplierFormValues>(EMPTY_SUPPLIER_FORM);
  const [paymentDefaults, setPaymentDefaults] = useState<PaymentFormValues>(EMPTY_PAYMENT_FORM);

  const supplierForm = useForm({
    defaultValues: supplierDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: supplierFormSchema },
    onSubmit: async ({ value }) => {
      setSupplierModalError(null);
      try {
        const input = {
          name: value.name.trim(),
          phone: value.phone.trim() || null,
          address: value.address.trim() || null,
          is_active: value.is_active,
          actor_role: user?.role,
          actor_id: user?.id,
        };
        if (editingId) {
          await updateSupplier(editingId, input, db);
          showToast(`Supplier "${input.name}" diperbarui.`, 'success');
        } else {
          await createSupplier(input, db);
          showToast(`Supplier "${input.name}" ditambahkan.`, 'success');
        }
        setEditingId(null);
        setSupplierDefaults(EMPTY_SUPPLIER_FORM);
        supplierForm.reset(EMPTY_SUPPLIER_FORM);
        setSupplierModalOpen(false);
      } catch (err) {
        setSupplierModalError(err instanceof Error ? err.message : 'Gagal menyimpan supplier.');
      }
    },
  });
  const supplierSubmitting = useSelector(supplierForm.store, (s) => s.isSubmitting);

  const purchaseForm = useForm({
    defaultValues: createEmptyPurchaseForm(getLocalTodayDateKey()),
    validationLogic: revalidateLogic(),
    validators: { onDynamic: purchaseFormSchema },
    onSubmit: async ({ value }) => {
      setPurchaseModalError(null);
      try {
        const affectedWholesaleNames = findWholesaleAffectedProductNames({
          items: value.items,
          products: data?.products ?? [],
          wholesaleEnabled,
        });
        const result = await recordSupplierPurchase(
          {
            supplierId: value.supplierId,
            purchaseDate: value.purchaseDate,
            dueDate: value.dueDate || null,
            items: value.items.map(toSupplierPurchaseItemInput),
            paidAmount: toIntegerOrDefault(value.paidAmount, 0),
            paymentMethod: value.paymentMethod,
            note: value.note.trim() || null,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        if (affectedWholesaleNames.length > 0) {
          showToast(
            `Pembelian ${result.purchase.supplier_name_snapshot} tercatat. Harga grosir ${affectedWholesaleNames.join(', ')} otomatis nonaktif di kasir karena harga beli naik — perbarui di menu Produk.`,
            'warning',
          );
        } else {
          showToast(
            result.purchase.outstanding_amount > 0
              ? `Pembelian ${result.purchase.supplier_name_snapshot} tercatat; sisa utang supplier belum lunas.`
              : `Pembelian ${result.purchase.supplier_name_snapshot} tercatat dan lunas.`,
            'success',
          );
        }
        purchaseForm.reset(createEmptyPurchaseForm(getLocalTodayDateKey()));
        setPurchaseModalOpen(false);
      } catch (err) {
        setPurchaseModalError(
          err instanceof Error ? err.message : 'Gagal mencatat pembelian supplier.',
        );
      }
    },
  });
  const purchaseSubmitting = useSelector(purchaseForm.store, (s) => s.isSubmitting);
  const purchaseValues = useSelector(purchaseForm.store, (s) => s.values);
  const purchaseTotal = computePurchaseTotal(purchaseValues.items);
  const purchasePaidAmount = toIntegerOrDefault(purchaseValues.paidAmount, 0);
  const purchaseOutstanding = purchaseTotal - purchasePaidAmount;
  const isPurchasePaidZero = purchasePaidAmount <= 0;

  const paymentForm = useForm({
    defaultValues: paymentDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: paymentFormSchema },
    onSubmit: async ({ value }) => {
      setPaymentModalError(null);
      try {
        await recordSupplierPayment(
          {
            purchaseId: value.purchaseId,
            amount: toIntegerOrDefault(value.amount, 0),
            paymentMethod: value.paymentMethod,
            note: value.note.trim() || null,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Pembayaran utang supplier tercatat.', 'success');
        setPaymentDefaults(EMPTY_PAYMENT_FORM);
        paymentForm.reset(EMPTY_PAYMENT_FORM);
        setPaymentModalOpen(false);
      } catch (err) {
        setPaymentModalError(
          err instanceof Error ? err.message : 'Gagal mencatat pembayaran utang supplier.',
        );
      }
    },
  });
  const paymentSubmitting = useSelector(paymentForm.store, (s) => s.isSubmitting);
  const paymentPurchaseId = useSelector(paymentForm.store, (s) => s.values.purchaseId);
  const selectedDebt = unsettledPurchases.find((purchase) => purchase.id === paymentPurchaseId);

  const openNewSupplierModal = useCallback(() => {
    setEditingId(null);
    setSupplierDefaults(EMPTY_SUPPLIER_FORM);
    setSupplierModalError(null);
    supplierForm.reset(EMPTY_SUPPLIER_FORM);
    setSupplierModalOpen(true);
  }, [supplierForm]);

  const startEditSupplier = (supplier: SupplierRecord) => {
    const nextDefaults: SupplierFormValues = {
      name: supplier.name,
      phone: supplier.phone ?? '',
      address: supplier.address ?? '',
      is_active: supplier.is_active,
    };
    setEditingId(supplier.id);
    setSupplierDefaults(nextDefaults);
    setSupplierModalError(null);
    supplierForm.reset(nextDefaults);
    setSupplierModalOpen(true);
  };

  const closeSupplierModal = () => {
    setSupplierModalOpen(false);
    setEditingId(null);
    setSupplierModalError(null);
    setSupplierDefaults(EMPTY_SUPPLIER_FORM);
    supplierForm.reset(EMPTY_SUPPLIER_FORM);
  };

  const openNewPurchaseModal = useCallback(() => {
    setPurchaseModalError(null);
    purchaseForm.reset(createEmptyPurchaseForm(getLocalTodayDateKey()));
    setPurchaseModalOpen(true);
  }, [purchaseForm]);

  const closePurchaseModal = () => {
    setPurchaseModalOpen(false);
    setPurchaseModalError(null);
  };

  const openNewPaymentModal = useCallback(() => {
    setPaymentDefaults(EMPTY_PAYMENT_FORM);
    setPaymentModalError(null);
    paymentForm.reset(EMPTY_PAYMENT_FORM);
    setPaymentModalOpen(true);
  }, [paymentForm]);

  const startPayment = (purchase: SupplierPurchaseRecord) => {
    const nextDefaults: PaymentFormValues = {
      purchaseId: purchase.id,
      amount: purchase.outstanding_amount,
      paymentMethod: 'cash',
      note: '',
    };
    setPaymentDefaults(nextDefaults);
    setPaymentModalError(null);
    paymentForm.reset(nextDefaults);
    setPaymentModalOpen(true);
  };

  const closePaymentModal = () => {
    setPaymentModalOpen(false);
    setPaymentModalError(null);
  };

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

  const handleDeleteSupplier = async (supplier: SupplierRecord) => {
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
      if (editingId === supplier.id) {
        closeSupplierModal();
      }
      showToast(`Supplier "${supplier.name}" dihapus.`, 'success');
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Gagal menghapus supplier.');
    }
  };

  const supplierRows = useMemo<SupplierRow[]>(() => {
    const debtBySupplier = new Map(
      summary.perSupplier.map((row) => [row.supplierId, row.outstandingTotal]),
    );
    return (data?.suppliers ?? []).map((supplier) => ({
      supplier,
      outstandingTotal: debtBySupplier.get(supplier.id) ?? 0,
    }));
  }, [data?.suppliers, summary.perSupplier]);

  const supplierColumns = useMemo(
    () =>
      createSupplierColumns({
        onEdit: (supplier) => startEditSupplier(supplier),
        onDelete: (supplier) => void handleDeleteSupplier(supplier),
      }),
    // startEditSupplier dan handleDeleteSupplier membaca state terbaru lewat closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const purchaseColumns = useMemo(
    () =>
      createSupplierPurchaseColumns({
        onShowDetail: (purchase) => setDetailPurchaseId(purchase.id),
        onStartPayment: (purchase) => startPayment(purchase),
      }),
    // startPayment membaca state terbaru lewat closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const detailPurchase = data?.purchases.find((purchase) => purchase.id === detailPurchaseId) ?? null;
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
                  columns={supplierColumns}
                />
              </div>

              <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                {supplierRows.map(({ supplier, outstandingTotal }) => (
                  <div
                    key={supplier.id}
                    {...stylex.props(
                      u.flex_between,
                      u.gap_2,
                      u.rounded_lg,
                      u.border_default,
                      u.px_3,
                      u.py_2,
                    )}
                  >
                    <div {...stylex.props(u.min_w_0)}>
                      <p
                        {...stylex.props(
                          u.flex_center_y,
                          u.gap_2,
                          u.font_semibold,
                          u.text_sm,
                          u.text_base_content,
                        )}
                      >
                        <span {...stylex.props(u.truncate)}>{supplier.name}</span>
                        {!supplier.is_active && (
                          <Badge variant="warning" size="xs">
                            Nonaktif
                          </Badge>
                        )}
                      </p>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        {formatPhoneDisplay(supplier.phone, 'Tanpa telepon')}
                        {supplier.address ? ` · ${supplier.address}` : ''}
                        {outstandingTotal > 0 ? (
                          <>
                            {' · Utang '}
                            <MoneyText amount={outstandingTotal} />
                          </>
                        ) : (
                          ' · Tidak ada utang'
                        )}
                      </p>
                    </div>
                    <span {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={`Ubah supplier ${supplier.name}`}
                        onClick={() => startEditSupplier(supplier)}
                        icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                      />
                      <IconButton
                        size="sm"
                        variant="ghost"
                        className={[u.text_error]}
                        label={`Hapus supplier ${supplier.name}`}
                        onClick={() => void handleDeleteSupplier(supplier)}
                        icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                      />
                    </span>
                  </div>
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
                  columns={purchaseColumns}
                />
              </div>

              <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                {data.purchases.map((purchase) => (
                  <div
                    key={purchase.id}
                    {...stylex.props(
                      u.flex_between,
                      u.gap_2,
                      u.rounded_lg,
                      u.border_default,
                      u.px_3,
                      u.py_2,
                    )}
                  >
                    <div {...stylex.props(u.min_w_0)}>
                      <p
                        {...stylex.props(
                          u.flex_center_y,
                          u.flex_wrap,
                          u.gap_1_5,
                          u.font_semibold,
                          u.text_sm,
                          u.text_base_content,
                        )}
                      >
                        <span {...stylex.props(u.truncate)}>
                          {purchase.supplier_name_snapshot}
                        </span>
                        <Badge variant={statusBadgeVariant(purchase.status)} size="xs">
                          {formatSupplierPurchaseStatusLabel(purchase.status)}
                        </Badge>
                        {(() => {
                          const due = evaluateDueStatus({
                            dueDate: purchase.due_date,
                            outstandingAmount: purchase.outstanding_amount,
                          });
                          return due.status === 'overdue' || due.status === 'due_soon' ? (
                            <Badge variant={due.status === 'overdue' ? 'error' : 'warning'} size="xs">
                              {dueStatusLabel(due.status, due.days)}
                              {purchase.due_date ? ` · ${formatDueDateId(purchase.due_date)}` : ''}
                            </Badge>
                          ) : null;
                        })()}
                        {purchase.sync_status !== 'synced' && (
                          <Badge variant="info" size="xs">
                            Menunggu Sinkronisasi
                          </Badge>
                        )}
                      </p>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        {formatDateOnlyId(purchase.purchase_date)} · Total{' '}
                        <MoneyText amount={purchase.total_amount} /> · Dibayar{' '}
                        <MoneyText amount={purchase.paid_amount} /> · Sisa{' '}
                        <MoneyText amount={purchase.outstanding_amount} />
                      </p>
                    </div>
                    <span {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={`Detail pembelian ${purchase.supplier_name_snapshot}`}
                        onClick={() => setDetailPurchaseId(purchase.id)}
                        icon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
                      />
                      {purchase.outstanding_amount > 0 && (
                        <Button size="xs" variant="outline" onClick={() => startPayment(purchase)}>
                          Bayar
                        </Button>
                      )}
                    </span>
                  </div>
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
                  .map((row) => (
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
                  ))}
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
                    columns={purchaseColumns}
                  />
                </div>

                <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
                  {unsettledPurchases.map((purchase) => (
                    <div
                      key={purchase.id}
                      {...stylex.props(
                        u.flex_between,
                        u.gap_2,
                        u.rounded_lg,
                        u.border_default,
                        u.px_3,
                        u.py_2,
                      )}
                    >
                      <div {...stylex.props(u.min_w_0)}>
                        <p
                          {...stylex.props(
                            u.flex_center_y,
                            u.gap_2,
                            u.font_semibold,
                            u.text_sm,
                            u.text_base_content,
                          )}
                        >
                          <span {...stylex.props(u.truncate)}>
                            {purchase.supplier_name_snapshot}
                          </span>
                          <Badge variant={statusBadgeVariant(purchase.status)} size="xs">
                            {formatSupplierPurchaseStatusLabel(purchase.status)}
                          </Badge>
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                          {formatDateOnlyId(purchase.purchase_date)} · Total{' '}
                          <MoneyText amount={purchase.total_amount} /> · Sisa{' '}
                          <MoneyText amount={purchase.outstanding_amount} />
                        </p>
                      </div>
                      <span {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={`Detail pembelian ${purchase.supplier_name_snapshot}`}
                          onClick={() => setDetailPurchaseId(purchase.id)}
                          icon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
                        />
                        <Button size="xs" variant="outline" onClick={() => startPayment(purchase)}>
                          Bayar
                        </Button>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </>
      )}

      {/* Modal 1: Tambah / Ubah Supplier */}
      <FormModal
        open={supplierModalOpen}
        onClose={closeSupplierModal}
        onSubmit={() => {
          void supplierForm.handleSubmit();
        }}
        title={editingId ? 'Ubah Supplier' : 'Tambah Supplier'}
        description="Simpan nama, kontak, alamat, dan status aktif supplier."
        size="md"
        submitLabel={editingId ? 'Simpan Supplier' : 'Tambah Supplier'}
        submitting={supplierSubmitting}
      >
        <div data-sx="space-y-3">
          {supplierModalError && <Alert variant="error">{supplierModalError}</Alert>}
          <supplierForm.Field name="name">
            {(field) => (
              <TextInput
                label="Nama Supplier"
                required
                placeholder="Contoh: CV Sembako Makmur"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </supplierForm.Field>
          <supplierForm.Field name="phone">
            {(field) => (
              <PhoneInput
                label="Telepon"
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </supplierForm.Field>
          <supplierForm.Field name="address">
            {(field) => (
              <TextInput
                label="Alamat"
                placeholder="Contoh: Jl. Pasar Baru No. 1"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </supplierForm.Field>
          <supplierForm.Field name="is_active">
            {(field) => (
              <ToggleField
                label="Supplier Aktif"
                description="Supplier nonaktif tidak dapat dipilih untuk pembelian baru; utangnya tetap dapat dibayar."
                checked={field.state.value}
                onCheckedChange={field.handleChange}
                onBlur={field.handleBlur}
              />
            )}
          </supplierForm.Field>
        </div>
      </FormModal>

      {/* Modal 2: Catat Pembelian Supplier */}
      <FormModal
        open={purchaseModalOpen}
        onClose={closePurchaseModal}
        onSubmit={() => {
          void purchaseForm.handleSubmit();
        }}
        title="Catat Pembelian Supplier"
        description="Stok produk dan harga beli terakhir langsung diperbarui; sisa belum dibayar dicatat sebagai utang supplier."
        size="lg"
        submitLabel="Catat Pembelian"
        submitting={purchaseSubmitting}
      >
        <div data-sx="space-y-4">
          {purchaseModalError && <Alert variant="error">{purchaseModalError}</Alert>}
          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_1,
              u.sm_grid_cols_2,
              u.gap_3,
              u.combo_grid_cols_1_sm_grid_cols_2,
            )}
          >
            <purchaseForm.Field name="supplierId">
              {(field) => (
                <Select
                  label="Supplier"
                  required
                  placeholder="Pilih supplier"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                  options={(data?.suppliers ?? [])
                    .filter((supplier) => supplier.is_active)
                    .map((supplier) => ({ value: supplier.id, label: supplier.name }))}
                />
              )}
            </purchaseForm.Field>
            <purchaseForm.Field name="purchaseDate">
              {(field) => {
                const dateError = getFieldError(field.state.meta.errors);
                return (
                  <div data-sx="space-y-1">
                    <span
                      {...stylex.props(
                        u.block,
                        u.text_sm,
                        u.font_medium,
                        u.text_base_content,
                      )}
                    >
                      Tanggal Pembelian
                    </span>
                    <Calendar
                      value={field.state.value}
                      onChange={field.handleChange}
                      ariaLabel="Pilih tanggal pembelian"
                    />
                    {dateError ? (
                      <p
                        data-field-error=""
                        {...stylex.props(u.text_xs, u.text_error)}
                        role="alert"
                      >
                        {dateError}
                      </p>
                    ) : (
                      <span {...stylex.props(u.block, u.text_xs, u.text_base_content_65)}>
                        {formatDateOnlyId(field.state.value)}
                      </span>
                    )}
                  </div>
                );
              }}
            </purchaseForm.Field>
          </div>

          <purchaseForm.Field name="dueDate">
            {(field) => (
              <div data-sx="space-y-1">
                <span
                  {...stylex.props(u.block, u.text_sm, u.font_medium, u.text_base_content)}
                >
                  Jatuh Tempo Pembayaran
                </span>
                <Calendar
                  value={field.state.value || getLocalTodayDateKey()}
                  onChange={field.handleChange}
                  ariaLabel="Pilih jatuh tempo pembayaran supplier"
                />
                <span {...stylex.props(u.block, u.text_xs, u.text_base_content_65)}>
                  {field.state.value
                    ? formatDueDateId(field.state.value)
                    : 'Belum diatur — ketuk tanggal untuk mengatur tempo sisa utang.'}
                </span>
              </div>
            )}
          </purchaseForm.Field>

          <purchaseForm.Field name="items" mode="array">
            {(itemsField) => {
              const itemsError = getFieldError(itemsField.state.meta.errors);
              const products = data?.products ?? [];
              const productOptions = products.map((product) => ({
                value: product.id,
                label: `${product.name} (${product.sku}) · stok ${product.stock_on_hand} ${productBaseUnit(product)}`,
              }));
              return (
                <div data-sx="space-y-3">
                  <div
                    {...stylex.props(
                      u.flex_between,
                      u.gap_2,
                    )}
                  >
                    <span
                      {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}
                    >
                      Item Pembelian ({itemsField.state.value.length})
                    </span>
                  </div>
                  {itemsError && <Alert variant="error">{itemsError}</Alert>}
                  {itemsField.state.value.map((item, index) => {
                    const itemProduct = products.find(
                      (candidate) => candidate.id === item.productId,
                    );
                    const itemUnit = itemProduct ? productBaseUnit(itemProduct) : 'pcs';
                    const baseLabel = baseUnitButtonLabel(itemUnit);
                    const containerLabel = packContainerLabel(itemUnit);
                    const totals = computePurchaseItemTotals(item);
                    const priceWarnings = evaluatePurchaseItemPriceWarnings({
                      item,
                      product: itemProduct,
                      wholesaleEnabled,
                    });

                    return (
                      <div
                        key={index}
                        {...stylex.props(purchaseFormStyles.itemCard)}
                      >
                        <div {...stylex.props(purchaseFormStyles.itemHeader)}>
                          <div
                            {...stylex.props(
                              u.flex_center_y,
                              u.flex_wrap,
                              u.gap_2,
                              u.min_w_0,
                            )}
                          >
                            <span
                              {...stylex.props(
                                u.text_xs,
                                u.font_bold,
                                u.text_base_content,
                              )}
                            >
                              Item {index + 1}
                            </span>
                            {itemProduct && (
                              <Badge variant="neutral" size="xs">
                                Stok {itemProduct.stock_on_hand} {itemUnit}
                              </Badge>
                            )}
                          </div>
                          <div
                            {...stylex.props(
                              u.flex_center_y,
                              u.gap_2,
                              u.shrink_0,
                            )}
                          >
                            <MoneyText
                              amount={totals.effectiveTotal}
                              className={[u.text_sm, u.font_bold, u.text_base_content]}
                            />
                            {itemsField.state.value.length > 1 && (
                              <IconButton
                                size="sm"
                                variant="ghost"
                                className={[u.text_error]}
                                label={`Hapus item ${index + 1}`}
                                onClick={() => itemsField.removeValue(index)}
                                icon={
                                  <Trash2
                                    {...stylex.props(u.size_4)}
                                    aria-hidden="true"
                                  />
                                }
                              />
                            )}
                          </div>
                        </div>

                        <div data-sx="space-y-3">
                          <div {...stylex.props(purchaseFormStyles.productModeGrid)}>
                            <purchaseForm.Field name={`items[${index}].productId`}>
                              {(field) => (
                                <Select
                                  label="Produk"
                                  required
                                  aria-label={`Produk item ${index + 1}`}
                                  placeholder="Pilih produk"
                                  value={field.state.value}
                                  onBlur={field.handleBlur}
                                  onChange={(e) => {
                                    const nextProduct = products.find(
                                      (candidate) => candidate.id === e.target.value,
                                    );
                                    itemsField.replaceValue(
                                      index,
                                      applyProductSelectionToPurchaseItem(item, nextProduct),
                                    );
                                  }}
                                  error={getFieldError(field.state.meta.errors)}
                                  options={productOptions}
                                />
                              )}
                            </purchaseForm.Field>
                            <purchaseForm.Field name={`items[${index}].mode`}>
                              {(field) => (
                                <Select
                                  label="Satuan Beli"
                                  aria-label={`Satuan item ${index + 1}`}
                                  value={field.state.value}
                                  onBlur={field.handleBlur}
                                  onChange={(e) => {
                                    const nextMode = e.target.value as 'pcs' | 'pack';
                                    itemsField.replaceValue(
                                      index,
                                      applyModeChangeToPurchaseItem(
                                        item,
                                        nextMode,
                                        itemProduct,
                                      ),
                                    );
                                  }}
                                  options={[
                                    { value: 'pcs', label: baseLabel },
                                    { value: 'pack', label: containerLabel },
                                  ]}
                                />
                              )}
                            </purchaseForm.Field>
                          </div>

                          {item.mode === 'pack' ? (
                            <div
                              {...stylex.props(
                                u.grid,
                                u.grid_cols_1,
                                u.sm_grid_cols_3,
                                u.gap_2_5,
                                u.combo_grid_cols_1_sm_grid_cols_3,
                              )}
                            >
                              <purchaseForm.Field name={`items[${index}].packCount`}>
                                {(field) => (
                                  <NumberInput
                                    label={`Jumlah ${containerLabel}`}
                                    required
                                    aria-label={`Jumlah ${containerLabel.toLowerCase()} item ${index + 1}`}
                                    placeholder="1"
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onValueChange={field.handleChange}
                                    error={getFieldError(field.state.meta.errors)}
                                  />
                                )}
                              </purchaseForm.Field>
                              <purchaseForm.Field name={`items[${index}].packPrice`}>
                                {(field) => (
                                  <NumberInput
                                    label={`Harga / ${containerLabel}`}
                                    required
                                    aria-label={`Harga ${containerLabel.toLowerCase()} item ${index + 1}`}
                                    prefixText="Rp"
                                    placeholder="0"
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onValueChange={field.handleChange}
                                    error={getFieldError(field.state.meta.errors)}
                                  />
                                )}
                              </purchaseForm.Field>
                              <purchaseForm.Field name={`items[${index}].pcsPerPack`}>
                                {(field) => (
                                  <NumberInput
                                    label={`Isi / ${containerLabel}`}
                                    required
                                    allowDecimal={itemUnit === 'kg' || itemUnit === 'liter'}
                                    aria-label={`Isi per ${containerLabel.toLowerCase()} item ${index + 1}`}
                                    suffixText={itemUnit}
                                    placeholder={packSizeExamplePlaceholder(itemUnit)}
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onValueChange={field.handleChange}
                                    error={getFieldError(field.state.meta.errors)}
                                  />
                                )}
                              </purchaseForm.Field>
                            </div>
                          ) : (
                            <div
                              {...stylex.props(
                                u.grid,
                                u.grid_cols_1,
                                u.sm_grid_cols_2,
                                u.gap_2_5,
                                u.combo_grid_cols_1_sm_grid_cols_2,
                              )}
                            >
                              <purchaseForm.Field name={`items[${index}].quantity`}>
                                {(field) => (
                                  <NumberInput
                                    label={`Jumlah (${itemUnit})`}
                                    required
                                    allowDecimal={itemUnit === 'kg' || itemUnit === 'liter'}
                                    aria-label={`Jumlah item ${index + 1}`}
                                    suffixText={itemUnit}
                                    placeholder="1"
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onValueChange={field.handleChange}
                                    error={getFieldError(field.state.meta.errors)}
                                  />
                                )}
                              </purchaseForm.Field>
                              <purchaseForm.Field name={`items[${index}].unitCost`}>
                                {(field) => (
                                  <NumberInput
                                    label={`Harga Beli / ${baseLabel}`}
                                    required
                                    aria-label={`Harga beli item ${index + 1}`}
                                    prefixText="Rp"
                                    placeholder="0"
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onValueChange={field.handleChange}
                                    error={getFieldError(field.state.meta.errors)}
                                  />
                                )}
                              </purchaseForm.Field>
                            </div>
                          )}

                          {item.mode === 'pack' &&
                            totals.quantityBase > 0 &&
                            totals.unitCostBase !== null && (
                              <p
                                {...stylex.props(
                                  u.text_xs,
                                  u.text_base_content_65,
                                  u.leading_relaxed,
                                )}
                              >
                                Konversi stok:{' '}
                                <span {...stylex.props(u.font_medium, u.text_base_content)}>
                                  {totals.quantityBase.toLocaleString('id-ID')} {itemUnit}
                                </span>{' '}
                                @{' '}
                                <MoneyText
                                  amount={totals.unitCostBase}
                                  className={[u.font_medium, u.text_base_content]}
                                />
                                /{itemUnit}
                                {totals.hasRoundingDiff && totals.rawPackTotal !== null && (
                                  <span>
                                    {' '}
                                    (dibulatkan dari{' '}
                                    <MoneyText amount={totals.rawPackTotal} /> ke Rupiah bulat per{' '}
                                    {itemUnit})
                                  </span>
                                )}
                              </p>
                            )}

                          {priceWarnings.length > 0 && (
                            <div data-sx="space-y-1.5">
                              {priceWarnings.map((warning) => (
                                <Alert
                                  key={warning.kind}
                                  variant="warning"
                                  className={[purchaseFormStyles.compactAlert]}
                                >
                                  {warning.message}
                                </Alert>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={() => itemsField.pushValue(createEmptyPurchaseItem())}
                  >
                    Tambah Item
                  </Button>
                </div>
              );
            }}
          </purchaseForm.Field>

          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_1,
              u.sm_grid_cols_2,
              u.gap_3,
              u.combo_grid_cols_1_sm_grid_cols_2,
            )}
          >
            <purchaseForm.Field name="paidAmount">
              {(field) => (
                <div data-sx="space-y-2">
                  <NumberInput
                    label="Dibayar Sekarang"
                    helperText="Isi 0 bila utang penuh; sisa menjadi utang supplier."
                    prefixText="Rp"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                    error={getFieldError(field.state.meta.errors)}
                  />
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={purchaseTotal <= 0 || purchasePaidAmount === purchaseTotal}
                      onClick={() => field.handleChange(purchaseTotal)}
                    >
                      Lunas
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={isPurchasePaidZero}
                      onClick={() => field.handleChange(0)}
                    >
                      Utang Penuh (Rp0)
                    </Button>
                  </div>
                </div>
              )}
            </purchaseForm.Field>
            <purchaseForm.Field name="paymentMethod">
              {(field) => (
                <Select
                  label="Metode Pembayaran Awal"
                  disabled={isPurchasePaidZero}
                  helperText={
                    isPurchasePaidZero
                      ? 'Aktif otomatis saat nominal dibayar lebih dari Rp0.'
                      : undefined
                  }
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value as PaymentMethod)}
                  options={PAYMENT_METHOD_OPTIONS}
                />
              )}
            </purchaseForm.Field>
          </div>

          <purchaseForm.Field name="note">
            {(field) => (
              <TextInput
                label="Catatan"
                placeholder="Contoh: Nota 123"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </purchaseForm.Field>

          <div
            {...stylex.props(
              u.rounded_lg,
              u.border_default,
              u.bg_base_200_40,
              u.p_3,
              u.flex_between,
              u.flex_wrap,
              u.gap_2,
              u.text_sm,
              u.text_base_content,
            )}
          >
            <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
              <span>
                Total <MoneyText amount={purchaseTotal} className={[u.font_bold]} />
              </span>
              <span {...stylex.props(u.text_base_content_60)}>·</span>
              <span>
                Dibayar <MoneyText amount={purchasePaidAmount} className={[u.font_semibold]} />
              </span>
              <span {...stylex.props(u.text_base_content_60)}>·</span>
              <span>
                Sisa utang{' '}
                <MoneyText
                  amount={Math.max(0, purchaseOutstanding)}
                  className={[u.font_bold]}
                />
              </span>
            </div>
            {purchaseOutstanding < 0 ? (
              <Badge variant="error" size="xs">
                Melebihi Total
              </Badge>
            ) : purchaseTotal === 0 ? (
              <Badge variant="neutral" size="xs">
                Belum Ada Nominal
              </Badge>
            ) : purchaseOutstanding === 0 ? (
              <Badge variant="success" size="xs">
                Lunas
              </Badge>
            ) : purchasePaidAmount > 0 ? (
              <Badge variant="warning" size="xs">
                Sebagian
              </Badge>
            ) : (
              <Badge variant="error" size="xs">
                Belum Lunas
              </Badge>
            )}
          </div>
        </div>
      </FormModal>

      {/* Modal 3: Bayar Utang Supplier */}
      <FormModal
        open={paymentModalOpen}
        onClose={closePaymentModal}
        onSubmit={() => {
          void paymentForm.handleSubmit();
        }}
        title="Bayar Utang Supplier"
        description="Catat cicilan atau pelunasan pembelian supplier."
        size="md"
        submitLabel="Catat Pembayaran"
        submitting={paymentSubmitting}
      >
        <div data-sx="space-y-3">
          {paymentModalError && <Alert variant="error">{paymentModalError}</Alert>}
          <paymentForm.Field name="purchaseId">
            {(field) => (
              <Select
                label="Pembelian Belum Lunas"
                required
                placeholder="Pilih pembelian"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
                options={unsettledPurchases.map((purchase) => ({
                  value: purchase.id,
                  label: `${purchase.supplier_name_snapshot} · ${purchase.purchase_date} · sisa Rp${purchase.outstanding_amount.toLocaleString('id-ID')}`,
                }))}
              />
            )}
          </paymentForm.Field>
          <paymentForm.Field name="amount">
            {(field) => (
              <NumberInput
                label="Nominal Pembayaran"
                helperText={
                  selectedDebt
                    ? `Sisa utang pembelian ini Rp${selectedDebt.outstanding_amount.toLocaleString('id-ID')}; pembayaran melebihi sisa ditolak.`
                    : 'Pembayaran melebihi sisa utang ditolak.'
                }
                prefixText="Rp"
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </paymentForm.Field>
          <paymentForm.Field name="paymentMethod">
            {(field) => (
              <Select
                label="Metode Pembayaran"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value as PaymentMethod)}
                options={PAYMENT_METHOD_OPTIONS}
              />
            )}
          </paymentForm.Field>
          <paymentForm.Field name="note">
            {(field) => (
              <TextInput
                label="Catatan"
                placeholder="Contoh: Transfer BCA"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </paymentForm.Field>
        </div>
      </FormModal>

      {/* Modal 4: Detail Pembelian & Riwayat Pembayaran */}
      <Modal
        open={detailPurchase !== null}
        onClose={() => setDetailPurchaseId(null)}
        title={
          detailPurchase
            ? `Detail Pembelian ${detailPurchase.supplier_name_snapshot}`
            : 'Detail Pembelian'
        }
        description={
          detailPurchase
            ? `${formatDateOnlyId(detailPurchase.purchase_date)}${detailPurchase.note ? ` · ${detailPurchase.note}` : ''}`
            : undefined
        }
        size="md"
        footer={
          <>
            {detailPurchase && detailPurchase.outstanding_amount > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  const target = detailPurchase;
                  setDetailPurchaseId(null);
                  startPayment(target);
                }}
              >
                Bayar Utang
              </Button>
            )}
            <Button variant="primary" onClick={() => setDetailPurchaseId(null)}>
              Tutup
            </Button>
          </>
        }
      >
        {detailPurchase && (
          <div data-sx="space-y-3">
            <div
              {...stylex.props(
                u.rounded_lg,
                u.border_default,
                u.bg_base_200_40,
                u.p_3,
                u.flex_between,
                u.flex_wrap,
                u.gap_2,
                u.text_xs,
              )}
            >
              <span>
                Total <MoneyText amount={detailPurchase.total_amount} className={[u.font_bold]} /> ·
                Dibayar{' '}
                <MoneyText amount={detailPurchase.paid_amount} className={[u.font_semibold]} /> ·
                Sisa{' '}
                <MoneyText
                  amount={detailPurchase.outstanding_amount}
                  className={[u.font_bold]}
                />
              </span>
              <Badge variant={statusBadgeVariant(detailPurchase.status)} size="xs">
                {formatSupplierPurchaseStatusLabel(detailPurchase.status)}
              </Badge>
            </div>

            <div data-sx="space-y-2">
              <h3 {...stylex.props(u.text_sm, u.font_bold, u.text_base_content)}>
                Daftar Item ({detailItems.length})
              </h3>
              {detailItems.map((item) => (
                <div
                  key={item.id}
                  {...stylex.props(
                    u.flex_between,
                    u.gap_2,
                    u.text_sm,
                    u.text_base_content,
                  )}
                >
                  <span {...stylex.props(u.min_w_0, u.truncate)}>
                    {item.product_name_snapshot} ({item.sku_snapshot}) · {item.quantity} ×{' '}
                    <MoneyText amount={item.unit_cost} />
                  </span>
                  <MoneyText amount={item.line_total} className={[u.font_semibold, u.shrink_0]} />
                </div>
              ))}
            </div>

            {detailPayments.length > 0 && (
              <div data-sx="space-y-2">
                <h3 {...stylex.props(u.text_sm, u.font_bold, u.text_base_content)}>
                  Riwayat Pembayaran ({detailPayments.length})
                </h3>
                {detailPayments.map((payment) => (
                  <div
                    key={payment.id}
                    {...stylex.props(
                      u.flex_between,
                      u.gap_2,
                      u.text_sm,
                      u.text_base_content,
                    )}
                  >
                    <span {...stylex.props(u.min_w_0, u.truncate)}>
                      {payment.kind === 'initial' ? 'Pembayaran awal' : 'Cicilan'} ·{' '}
                      {formatPaymentMethodLabel(payment.payment_method)} ·{' '}
                      {formatDateTimeId(payment.created_at)}
                    </span>
                    <span {...stylex.props(u.text_right, u.shrink_0)}>
                      <MoneyText amount={payment.amount} className={[u.font_semibold]} />
                      <span {...stylex.props(u.block, u.text_xs, u.text_base_content_65)}>
                        Sisa <MoneyText amount={payment.outstanding_after} />
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
