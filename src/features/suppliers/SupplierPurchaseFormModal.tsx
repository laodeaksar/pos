import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Plus, Trash2 } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  FormModal,
  IconButton,
  MoneyText,
  NumberInput,
  Select,
  TextInput,
  useToast,
} from '@/components/ui';
import { getLocalTodayDateKey } from '@/components/ui/Calendar';
import { getPosDatabase } from '@/lib/db/database';
import type { PaymentMethod, ProductRecord, SupplierRecord, UserRole } from '@/lib/db/schema';
import { recordSupplierPurchase } from '@/lib/db/suppliers.repo';
import { formatDueDateId } from '@/lib/due-date';
import { formatDateOnlyId } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import {
  baseUnitButtonLabel,
  packContainerLabel,
  packSizeExamplePlaceholder,
  productBaseUnit,
} from '@/lib/unit';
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

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Tunai' },
  { value: 'bank_transfer_manual', label: 'Transfer Bank (Manual)' },
  { value: 'qris_manual', label: 'QRIS (Manual)' },
];

export interface SupplierPurchaseFormModalProps {
  open: boolean;
  initialSupplierId?: string;
  suppliers: SupplierRecord[];
  products: ProductRecord[];
  wholesaleEnabled: boolean;
  onClose: () => void;
  actorRole?: UserRole;
  actorId?: string;
}

export function SupplierPurchaseFormModal({
  open,
  initialSupplierId,
  suppliers,
  products,
  wholesaleEnabled,
  onClose,
  actorRole,
  actorId,
}: SupplierPurchaseFormModalProps) {
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [modalError, setModalError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: createEmptyPurchaseForm(getLocalTodayDateKey()),
    validationLogic: revalidateLogic(),
    validators: { onDynamic: purchaseFormSchema },
    onSubmit: async ({ value }) => {
      setModalError(null);
      try {
        const affectedWholesaleNames = findWholesaleAffectedProductNames({
          items: value.items,
          products,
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
            actor_role: actorRole,
            actor_id: actorId,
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
        form.reset(createEmptyPurchaseForm(getLocalTodayDateKey()));
        onClose();
      } catch (err) {
        setModalError(
          err instanceof Error ? err.message : 'Gagal mencatat pembelian supplier.',
        );
      }
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);
  const purchaseValues = useSelector(form.store, (s) => s.values);
  const purchaseTotal = computePurchaseTotal(purchaseValues.items);
  const purchasePaidAmount = toIntegerOrDefault(purchaseValues.paidAmount, 0);
  const purchaseOutstanding = purchaseTotal - purchasePaidAmount;
  const isPurchasePaidZero = purchasePaidAmount <= 0;

  useEffect(() => {
    if (!open) return;
    setModalError(null);
    const initial = createEmptyPurchaseForm(getLocalTodayDateKey());
    if (initialSupplierId) {
      initial.supplierId = initialSupplierId;
    }
    form.reset(initial);
  }, [open, initialSupplierId, form]);

  const handleClose = () => {
    setModalError(null);
    onClose();
  };

  return (
    <FormModal
      open={open}
      onClose={handleClose}
      onSubmit={() => {
        void form.handleSubmit();
      }}
      title="Catat Pembelian Supplier"
      description="Stok produk dan harga beli terakhir langsung diperbarui; sisa belum dibayar dicatat sebagai utang supplier."
      size="lg"
      submitLabel="Catat Pembelian"
      submitting={submitting}
    >
      <div data-sx="space-y-4">
        {modalError && <Alert variant="error">{modalError}</Alert>}
        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_1,
            u.sm_grid_cols_2,
            u.gap_3,
            u.combo_grid_cols_1_sm_grid_cols_2,
          )}
        >
          <form.Field name="supplierId">
            {(field) => (
              <Select
                label="Supplier"
                required
                placeholder="Pilih supplier"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
                options={suppliers
                  .filter((supplier) => supplier.is_active)
                  .map((supplier) => ({ value: supplier.id, label: supplier.name }))}
              />
            )}
          </form.Field>
          <form.Field name="purchaseDate">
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
          </form.Field>
        </div>

        <form.Field name="dueDate">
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
        </form.Field>

        <form.Field name="items" mode="array">
          {(itemsField) => {
            const itemsError = getFieldError(itemsField.state.meta.errors);
            const productOptions = products.map((product) => ({
              value: product.id,
              label: `${product.name} (${product.sku}) · stok ${product.stock_on_hand} ${productBaseUnit(product)}`,
            }));
            return (
              <div data-sx="space-y-3">
                <div {...stylex.props(u.flex_between, u.gap_2)}>
                  <span {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>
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
                    <div key={index} {...stylex.props(purchaseFormStyles.itemCard)}>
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
                            {...stylex.props(u.text_xs, u.font_bold, u.text_base_content)}
                          >
                            Item {index + 1}
                          </span>
                          {itemProduct && (
                            <Badge variant="neutral" size="xs">
                              Stok {itemProduct.stock_on_hand} {itemUnit}
                            </Badge>
                          )}
                        </div>
                        <div {...stylex.props(u.flex_center_y, u.gap_2, u.shrink_0)}>
                          <MoneyText
                            amount={totals.effectiveTotal}
                            className={[u.text_sm, u.font_bold, u.text_base_content]}
                          />
                          {itemsField.state.value.length > 1 && (
                            <IconButton
                              size="sm"
                              variant="ghost"
                              className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
                              label={`Hapus item ${index + 1}`}
                              onClick={() => itemsField.removeValue(index)}
                              icon={
                                <Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />
                              }
                            />
                          )}
                        </div>
                      </div>

                      <div data-sx="space-y-3">
                        <div {...stylex.props(purchaseFormStyles.productModeGrid)}>
                          <form.Field name={`items[${index}].productId`}>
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
                          </form.Field>
                          <form.Field name={`items[${index}].mode`}>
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
                          </form.Field>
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
                            <form.Field name={`items[${index}].packCount`}>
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
                            </form.Field>
                            <form.Field name={`items[${index}].packPrice`}>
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
                            </form.Field>
                            <form.Field name={`items[${index}].pcsPerPack`}>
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
                            </form.Field>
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
                            <form.Field name={`items[${index}].quantity`}>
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
                            </form.Field>
                            <form.Field name={`items[${index}].unitCost`}>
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
                            </form.Field>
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
        </form.Field>

        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_1,
            u.sm_grid_cols_2,
            u.gap_3,
            u.combo_grid_cols_1_sm_grid_cols_2,
          )}
        >
          <form.Field name="paidAmount">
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
          </form.Field>
          <form.Field name="paymentMethod">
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
          </form.Field>
        </div>

        <form.Field name="note">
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
        </form.Field>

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
  );
}
