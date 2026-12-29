import * as stylex from '@stylexjs/stylex';
import { unitPopoverStyles } from '@/styles/controls/select';
import { u } from '@/styles/utilities';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ToggleEvent,
} from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import {
  Alert,
  Button,
  CameraBarcodeModal,
  FormModal,
  NumberInput,
  Select,
  TextInput,
  ToggleField,
} from '@/components/ui';
import { ScanBarcode } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthProvider';
import { createProduct, updateProduct } from '@/lib/db/products.repo';
import type { CategoryRecord, ProductRecord } from '@/lib/db/schema';
import { positionPopoverFallback, supportsCssAnchorPositioning } from '@/lib/floating-anchor';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { formatRupiah } from '@/lib/format';
import { hasPackUnit } from '@/lib/pack';
import {
  BASE_UNIT_OPTIONS,
  normalizeBaseUnit,
  packContainerLabel,
  packSizeExamplePlaceholder,
} from '@/lib/unit';
import { resolvePackPurchaseCost } from '@/lib/wholesale';
import { createProductFormSchema, type ProductFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryRecord[];
  editingProduct: ProductRecord | null;
  defaultLowStockThreshold?: number;
  wholesaleEnabled?: boolean;
  cameraBarcodeEnabled?: boolean;
  onSaved: (product: ProductRecord, isEdit: boolean) => void;
}

export function buildProductFormDefaults(
  editingProduct: ProductRecord | null,
  categories: ReadonlyArray<Pick<CategoryRecord, 'id'>>,
  defaultLowStockThreshold = 5,
): ProductFormValues {
  if (editingProduct) {
    return {
      name: editingProduct.name,
      sku: editingProduct.sku,
      barcode: editingProduct.barcode ?? '',
      category_id: editingProduct.category_id ?? '',
      price: editingProduct.price,
      wholesale_price: hasPackUnit(editingProduct.pack_size)
        ? (editingProduct.wholesale_price ?? '')
        : '',
      wholesale_min_qty: hasPackUnit(editingProduct.pack_size)
        ? (editingProduct.wholesale_min_qty ?? '')
        : '',
      base_unit: normalizeBaseUnit(editingProduct.base_unit),
      pack_size: editingProduct.pack_size ?? '',
      pack_price: editingProduct.pack_price ?? '',
      discount_percent: hasPackUnit(editingProduct.pack_size)
        ? (editingProduct.discount_percent ?? '')
        : '',
      initial_stock: editingProduct.stock_on_hand,
      low_stock_threshold: editingProduct.low_stock_threshold,
      is_active: editingProduct.is_active,
    };
  }
  return {
    name: '',
    sku: '',
    barcode: '',
    category_id: categories[0]?.id ?? '',
    price: '',
    wholesale_price: '',
    wholesale_min_qty: '',
    base_unit: 'pcs',
    pack_size: '',
    pack_price: '',
    discount_percent: '',
    initial_stock: '',
    low_stock_threshold: defaultLowStockThreshold,
    is_active: true,
  };
}

export function ProductFormModal({
  open,
  onClose,
  categories,
  editingProduct,
  defaultLowStockThreshold = 5,
  wholesaleEnabled = false,
  cameraBarcodeEnabled = false,
  onSaved,
}: ProductFormModalProps) {
  const { user } = useAuth();
  const isEdit = editingProduct !== null;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const rawUnitId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const unitPopoverId = `product-unit-popover-${rawUnitId}`;
  const unitAnchorName = `--pu-${rawUnitId}`;
  const [cssAnchor, setCssAnchor] = useState(false);
  const [unitPopoverOpen, setUnitPopoverOpen] = useState(false);
  const unitHostRef = useRef<HTMLSpanElement | null>(null);
  const unitPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCssAnchor(supportsCssAnchorPositioning());
  }, []);

  const unitTriggerStyle: CSSProperties | undefined = cssAnchor
    ? ({ '--anchor-name': unitAnchorName } as CSSProperties)
    : undefined;
  const unitMenuStylex = stylex.props(
    unitPopoverStyles.menu,
    !cssAnchor && unitPopoverStyles.menuFallbackFixed,
  );
  const unitMenuStyle: CSSProperties | undefined = cssAnchor
    ? ({ ...unitMenuStylex.style, '--anchor-name': unitAnchorName } as CSSProperties)
    : unitMenuStylex.style;

  const lastPurchaseCost = editingProduct?.last_purchase_cost ?? null;
  const schema = useMemo(
    () => createProductFormSchema(isEdit, lastPurchaseCost),
    [isEdit, lastPurchaseCost],
  );

  const defaultValues = useMemo<ProductFormValues>(
    () => buildProductFormDefaults(editingProduct, categories, defaultLowStockThreshold),
    [editingProduct, categories, defaultLowStockThreshold],
  );

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        const price = toIntegerOrDefault(value.price, 0);
        const packSize =
          value.pack_size === '' ? null : toIntegerOrDefault(value.pack_size, 1);
        const packPrice =
          hasPackUnit(packSize) && value.pack_price !== ''
            ? toIntegerOrDefault(value.pack_price, 0)
            : null;
        const wholesalePrice =
          hasPackUnit(packSize) && value.wholesale_price !== ''
            ? toIntegerOrDefault(value.wholesale_price, 0)
            : null;
        const wholesaleMinQty =
          wholesalePrice !== null && value.wholesale_min_qty !== ''
            ? toIntegerOrDefault(value.wholesale_min_qty, 1)
            : null;
        const discountPercent =
          hasPackUnit(packSize) && value.discount_percent !== ''
            ? toIntegerOrDefault(value.discount_percent, 0)
            : null;
        const initialStock = toIntegerOrDefault(value.initial_stock, 0);
        const lowStockThreshold = toIntegerOrDefault(
          value.low_stock_threshold,
          defaultLowStockThreshold,
        );

        const saved = isEdit
          ? await updateProduct(editingProduct.id, {
              sku: value.sku.trim(),
              barcode: value.barcode.trim() || null,
              name: value.name.trim(),
              category_id: value.category_id || null,
              price,
              wholesale_price: wholesaleEnabled ? wholesalePrice : undefined,
              wholesale_min_qty: wholesaleEnabled ? wholesaleMinQty : undefined,
              base_unit: value.base_unit,
              pack_size: packSize,
              pack_price: packPrice,
              discount_percent: discountPercent,
              low_stock_threshold: lowStockThreshold,
              is_active: value.is_active,
              actor_id: user?.id,
              actor_role: user?.role,
            })
          : await createProduct({
              sku: value.sku.trim(),
              barcode: value.barcode.trim() || null,
              name: value.name.trim(),
              category_id: value.category_id || null,
              price,
              wholesale_price: wholesaleEnabled ? wholesalePrice : null,
              wholesale_min_qty: wholesaleEnabled ? wholesaleMinQty : null,
              base_unit: value.base_unit,
              pack_size: packSize,
              pack_price: packPrice,
              discount_percent: discountPercent,
              initial_stock: initialStock,
              low_stock_threshold: lowStockThreshold,
              is_active: value.is_active,
              actor_id: user?.id,
              actor_role: user?.role,
            });

        onSaved(saved, isEdit);
        onClose();
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : 'Gagal menyimpan produk ke penyimpanan lokal.',
        );
      }
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);
  const currentPackSize = useSelector(form.store, (s) => s.values.pack_size);
  const currentBaseUnit = useSelector(form.store, (s) => s.values.base_unit);
  const currentPrice = useSelector(form.store, (s) => s.values.price);
  const currentWholesalePrice = useSelector(form.store, (s) => s.values.wholesale_price);
  const containerLabel = packContainerLabel(currentBaseUnit);
  const containerLabelLower = containerLabel.toLowerCase();
  const packEnabled = typeof currentPackSize === 'number' && hasPackUnit(currentPackSize);
  const wholesalePriceFilled = packEnabled && currentWholesalePrice !== '';
  const packPurchaseCost = resolvePackPurchaseCost(
    lastPurchaseCost,
    typeof currentPackSize === 'number' ? currentPackSize : null,
  );
  const autoPackPriceHint =
    packEnabled && typeof currentPrice === 'number' && currentPrice >= 0
      ? `Kosongkan untuk otomatis ${formatRupiah(currentPrice * currentPackSize)} (${currentPackSize} × harga satuan).`
      : `Kosongkan untuk otomatis memakai harga satuan × isi per ${containerLabelLower}.`;

  // Reset form hanya saat modal dibuka (false -> true) atau target produk yang disunting berubah.
  // Jangan ikut mereset ketika referensi array `categories` dari useLiveQuery berubah saat pengguna mengetik.
  const latestDefaultsRef = useRef(defaultValues);
  latestDefaultsRef.current = defaultValues;
  const lastSessionRef = useRef<{ open: boolean; targetKey: string }>({
    open: false,
    targetKey: '__new__',
  });
  const targetKey = editingProduct?.id ?? '__new__';

  useIsomorphicLayoutEffect(() => {
    const prev = lastSessionRef.current;
    lastSessionRef.current = { open, targetKey };
    if (!open) return;
    if (!prev.open || prev.targetKey !== targetKey) {
      setSubmitError(null);
      form.reset(latestDefaultsRef.current);
    }
  }, [open, targetKey, form]);

  const lowStockField = (
    <form.Field name="low_stock_threshold">
      {(field) => (
        <NumberInput
          label="Batas Stok Menipis"
          required
          suffixText={currentBaseUnit}
          placeholder={String(defaultLowStockThreshold)}
          value={field.state.value}
          onBlur={field.handleBlur}
          onValueChange={field.handleChange}
          error={getFieldError(field.state.meta.errors)}
          validatorHint="Masukkan angka batas stok menipis (0 atau lebih)."
          helperText={`Hanya penanda peringatan stok menipis (bukan jumlah stok). Bawaan toko: ${defaultLowStockThreshold} ${currentBaseUnit}.`}
        />
      )}
    </form.Field>
  );

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title={isEdit ? 'Ubah Produk' : 'Tambah Produk Baru'}
      description={
        isEdit
          ? 'Perubahan langsung tersimpan lokal di perangkat. Untuk mengubah stok, klik badge stok pada daftar produk.'
          : 'Produk baru langsung tersimpan di perangkat dan siap dijual meski tanpa internet.'
      }
      submitLabel="Simpan"
      submitting={submitting}
    >
      <div data-sx="space-y-3.5">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <form.Field name="name">
          {(field) => (
            <TextInput
              label="Nama Produk"
              required
              minLength={2}
              validatorHint="Nama produk wajib diisi minimal 2 karakter."
              placeholder="Contoh: Beras Pandan Wangi 5 kg"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
              data-autofocus
            />
          )}
        </form.Field>

        <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_2)}>
          <form.Field name="sku">
            {(field) => (
              <TextInput
                label="Kode SKU"
                required
                minLength={2}
                validatorHint="Kode SKU wajib diisi minimal 2 karakter."
                placeholder="Contoh: SMB-006"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value.toUpperCase())}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>

          <form.Field name="barcode">
            {(field) => (
              <TextInput
                label="Barcode"
                placeholder="Pindai atau ketik barcode"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
                trailingAction={
                  cameraBarcodeEnabled ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      aria-label="Pindai barcode dengan kamera"
                      leftIcon={<ScanBarcode {...stylex.props(u.size_4)} aria-hidden="true" />}
                      onClick={() => setCameraOpen(true)}
                    >
                      Pindai
                    </Button>
                  ) : undefined
                }
              />
            )}
          </form.Field>
        </div>

        <form.Field name="category_id">
          {(field) => (
            <Select
              label="Kategori"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
              placeholder="Tanpa kategori"
              options={categories.map((cat) => ({ value: cat.id, label: cat.name }))}
            />
          )}
        </form.Field>

        <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_2)}>
          <form.Field name="price">
            {(field) => (
              <NumberInput
                label="Harga Jual"
                required
                prefixText="Rp"
                placeholder="0"
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
                validatorHint="Masukkan harga jual dalam angka bulat Rupiah."
                helperText="Masukkan angka bulat Rupiah tanpa desimal."
              />
            )}
          </form.Field>

          {!isEdit ? (
            <form.Field name="initial_stock">
              {(field) => (
                <NumberInput
                  label="Stok Awal"
                  required
                  suffixText={currentBaseUnit}
                  placeholder="0"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  error={getFieldError(field.state.meta.errors)}
                  validatorHint="Masukkan jumlah stok awal (0 atau lebih)."
                  helperText="Otomatis dicatat sebagai riwayat stok awal."
                />
              )}
            </form.Field>
          ) : (
            lowStockField
          )}
        </div>

        <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_2)}>
          <form.Field name="pack_size">
            {(field) => (
              <NumberInput
                label={`Isi per ${containerLabel}`}
                suffixAction={
                  <form.Field name="base_unit">
                    {(unitField) => {
                      const selectedUnitLabel =
                        BASE_UNIT_OPTIONS.find((opt) => opt.value === unitField.state.value)
                          ?.label ?? unitField.state.value;
                      return (
                        <span
                          ref={unitHostRef}
                          data-popover-host=""
                          {...stylex.props(unitPopoverStyles.wrapper)}
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            popoverTarget={unitPopoverId}
                            popoverTargetAction="toggle"
                            data-popover-trigger="ghost"
                            data-anchor-trigger={cssAnchor ? '' : undefined}
                            style={unitTriggerStyle}
                            aria-label="Satuan dasar produk"
                            aria-haspopup="listbox"
                            aria-expanded={unitPopoverOpen}
                            aria-controls={unitPopoverId}
                            onClick={(e) => e.stopPropagation()}
                            className={[unitPopoverStyles.trigger]}
                          >
                            {selectedUnitLabel}
                          </Button>
                          <div
                            ref={unitPopoverRef}
                            id={unitPopoverId}
                            role="listbox"
                            popover="auto"
                            aria-label="Satuan dasar produk"
                            data-popover-menu=""
                            data-anchor-menu={cssAnchor ? 'align-end' : undefined}
                            onClick={(e) => e.stopPropagation()}
                            onToggle={(e: ToggleEvent<HTMLDivElement>) => {
                              const nextOpen = e.newState === 'open';
                              setUnitPopoverOpen(nextOpen);
                              if (nextOpen) {
                                if (!cssAnchor && unitHostRef.current && unitPopoverRef.current) {
                                  positionPopoverFallback(
                                    unitHostRef.current,
                                    unitPopoverRef.current,
                                    { align: 'end' },
                                  );
                                }
                              } else {
                                unitField.handleBlur();
                              }
                            }}
                            {...unitMenuStylex}
                            style={unitMenuStyle}
                          >
                            <div {...stylex.props(unitPopoverStyles.optionList)}>
                              {BASE_UNIT_OPTIONS.map((opt) => {
                                const isSelected = opt.value === unitField.state.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    popoverTarget={unitPopoverId}
                                    popoverTargetAction="hide"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      unitField.handleChange(normalizeBaseUnit(opt.value));
                                    }}
                                    {...stylex.props(
                                      unitPopoverStyles.optionButton,
                                      isSelected && unitPopoverStyles.optionSelected,
                                    )}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </span>
                      );
                    }}
                  </form.Field>
                }
                placeholder={packSizeExamplePlaceholder(currentBaseUnit)}
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
                validatorHint={`Isi per ${containerLabelLower} harus bilangan bulat 1 atau lebih, atau kosongkan.`}
                helperText={`Ketuk satuan di kanan untuk memilih pcs/kg/butir/liter. Stok tetap tercatat per ${currentBaseUnit}.`}
              />
            )}
          </form.Field>

          <form.Field name="pack_price">
            {(field) => (
              <NumberInput
                label={`Harga per ${containerLabel}`}
                prefixText="Rp"
                placeholder={packEnabled ? 'Otomatis' : `Isi ${containerLabelLower} > 1 dulu`}
                disabled={!packEnabled}
                value={packEnabled ? field.state.value : ''}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={packEnabled ? getFieldError(field.state.meta.errors) : undefined}
                validatorHint={`Harga per ${containerLabelLower} harus bilangan bulat Rupiah 0 atau lebih, atau kosongkan.`}
                helperText={
                  packEnabled
                    ? autoPackPriceHint
                    : `Aktif setelah Isi per ${containerLabel} diisi lebih dari 1.`
                }
              />
            )}
          </form.Field>
        </div>

        {wholesaleEnabled && (
          <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_2)}>
            <form.Field name="wholesale_price">
              {(field) => (
                <NumberInput
                  label={`Harga Grosir per ${containerLabel}`}
                  prefixText="Rp"
                  placeholder={packEnabled ? 'Kosongkan bila tidak ada' : `Isi ${containerLabelLower} > 1 dulu`}
                  disabled={!packEnabled}
                  value={packEnabled ? field.state.value : ''}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  error={packEnabled ? getFieldError(field.state.meta.errors) : undefined}
                  validatorHint={`Harga grosir per ${containerLabelLower} harus bilangan bulat Rupiah di atas harga beli kemasan.`}
                  helperText={
                    !packEnabled
                      ? `Aktif setelah Isi per ${containerLabel} diisi lebih dari 1.`
                      : packPurchaseCost !== null
                        ? `Modal per ${containerLabelLower}: ${formatRupiah(packPurchaseCost)} (${currentPackSize} × ${formatRupiah(lastPurchaseCost!)}). Wajib lebih besar dari modal.`
                        : `Otomatis aktif saat jual per ${containerLabelLower} mencapai batas minimum. Tidak digabung diskon ${containerLabelLower}.`
                  }
                />
              )}
            </form.Field>

            <form.Field name="wholesale_min_qty">
              {(field) => (
                <NumberInput
                  label={`Min. Grosir (${containerLabel})`}
                  required={wholesalePriceFilled}
                  suffixText={containerLabelLower}
                  placeholder={wholesalePriceFilled ? 'Contoh: 3' : `Isi harga grosir dulu`}
                  disabled={!wholesalePriceFilled}
                  value={wholesalePriceFilled ? field.state.value : ''}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  error={wholesalePriceFilled ? getFieldError(field.state.meta.errors) : undefined}
                  validatorHint={`Batas minimum grosir minimal 1 ${containerLabelLower}.`}
                  helperText={
                    wholesalePriceFilled
                      ? `Pembelian minimal sejumlah ${containerLabelLower} ini otomatis memakai harga grosir.`
                      : `Aktif setelah Harga Grosir per ${containerLabel} diisi.`
                  }
                />
              )}
            </form.Field>
          </div>
        )}

        <form.Field name="discount_percent">
          {(field) => (
            <NumberInput
              label={`Diskon ${containerLabel} %`}
              suffixText="%"
              placeholder={packEnabled ? 'Contoh: 10' : `Isi ${containerLabelLower} > 1 dulu`}
              disabled={!packEnabled}
              value={packEnabled ? field.state.value : ''}
              onBlur={field.handleBlur}
              onValueChange={field.handleChange}
              error={packEnabled ? getFieldError(field.state.meta.errors) : undefined}
              validatorHint={`Diskon ${containerLabelLower} harus 0-100 persen, atau kosongkan.`}
              helperText={
                packEnabled
                  ? `Hanya berlaku otomatis saat dijual per ${containerLabel} di kasir (tidak berlaku untuk ${currentBaseUnit}).`
                  : `Aktif setelah Isi per ${containerLabel} diisi lebih dari 1.`
              }
            />
          )}
        </form.Field>

        {!isEdit && lowStockField}

        <form.Field name="is_active">
          {(field) => (
            <ToggleField
              label="Produk Aktif di Kasir"
              description="Jika nonaktif, produk disembunyikan dari layar kasir tanpa menghapus riwayat."
              checked={field.state.value}
              onBlur={field.handleBlur}
              onCheckedChange={field.handleChange}
              wrapperClassName={u.bg_base_200_50}
            />
          )}
        </form.Field>
      </div>

      {cameraBarcodeEnabled && (
        <CameraBarcodeModal
          open={cameraOpen}
          onClose={() => setCameraOpen(false)}
          description="Arahkan kamera ke barcode produk untuk mengisi kolom barcode secara otomatis."
          onDetected={(code) => {
            form.setFieldValue('barcode', code);
            setCameraOpen(false);
            return { ok: true, label: `Barcode ${code} diisikan` };
          }}
        />
      )}
    </FormModal>
  );
}
