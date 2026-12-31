import * as stylex from '@stylexjs/stylex';
import { colors, radii } from '@/styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Alert, FormModal, NumberInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateProductUnitSale } from '@/lib/db/products.repo';
import type { ProductRecord, ProductSaleMode } from '@/lib/db/schema';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { formatRupiah } from '@/lib/format';
import { hasPackUnit, normalizeProductSaleMode } from '@/lib/pack';
import { packContainerLabel, packSizeExamplePlaceholder, productBaseUnit } from '@/lib/unit';
import { createProductUnitSaleSchema, type ProductUnitSaleFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const optionStyles = stylex.create({
  group: {
    display: 'grid',
    gap: '0.5rem',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.125rem',
    width: '100%',
    paddingBlock: '0.625rem',
    paddingInline: '0.75rem',
    textAlign: 'left',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.base300,
    borderRadius: radii.box,
    backgroundColor: colors.base100,
    cursor: 'pointer',
    transitionProperty: 'border-color, background-color',
    transitionDuration: '150ms',
  },
  cardSelected: {
    borderColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, ${colors.base100})`,
  },
});

export interface ProductUnitSaleModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onSaved: (product: ProductRecord) => void;
}

function buildDefaults(product: ProductRecord | null): ProductUnitSaleFormValues {
  if (!product) {
    return { sale_mode: 'both', pack_size: '', pack_price: '' };
  }
  const hasPack = hasPackUnit(product.pack_size);
  return {
    sale_mode: hasPack ? normalizeProductSaleMode(product.sale_mode) : 'unit_only',
    pack_size: product.pack_size ?? '',
    pack_price: product.pack_price ?? '',
  };
}

export function ProductUnitSaleModal({
  open,
  onClose,
  product,
  onSaved,
}: ProductUnitSaleModalProps) {
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const baseUnit = product ? productBaseUnit(product) : 'pcs';
  const schema = useMemo(() => createProductUnitSaleSchema(baseUnit), [baseUnit]);

  const form = useForm({
    defaultValues: buildDefaults(product),
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      if (!product) return;
      setSubmitError(null);

      const packSize =
        value.pack_size === '' ? null : toIntegerOrDefault(value.pack_size, 0);
      const packPrice =
        hasPackUnit(packSize) && value.pack_price !== ''
          ? toIntegerOrDefault(value.pack_price, 0)
          : null;

      try {
        const updated = await updateProductUnitSale({
          product_id: product.id,
          sale_mode: value.sale_mode,
          pack_size: packSize,
          pack_price: packPrice,
          actor_id: user?.id,
          actor_role: user?.role,
        });
        onSaved(updated);
        onClose();
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : 'Gagal menyimpan pengaturan penjualan unit.',
        );
      }
    },
  });

  const values = useSelector(form.store, (s) => s.values);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    setSubmitError(null);
    form.reset(buildDefaults(product));
  }, [open, product?.id, form]);

  if (!product) return null;

  const containerLabel = packContainerLabel(baseUnit);
  const containerLower = containerLabel.toLowerCase();
  const packEnabled = typeof values.pack_size === 'number' && hasPackUnit(values.pack_size);
  const requiresPack = values.sale_mode !== 'unit_only';

  const modeOptions: Array<{ value: ProductSaleMode; title: string; description: string }> = [
    {
      value: 'both',
      title: 'Unit & Satuan',
      description: `Kasir dapat beralih antara jual per ${baseUnit} dan per ${containerLower}.`,
    },
    {
      value: 'unit_only',
      title: 'Satuan saja',
      description: `Hanya dijual eceran per ${baseUnit}. Tombol ganti satuan di kasir disembunyikan.`,
    },
    {
      value: 'pack_only',
      title: `${containerLabel} saja`,
      description: `Otomatis masuk keranjang per ${containerLower}. Tombol ganti satuan di kasir disembunyikan.`,
    },
  ];

  const autoPackPriceHint =
    packEnabled && typeof values.pack_size === 'number'
      ? `Kosongkan untuk otomatis ${formatRupiah(product.price * values.pack_size)} (${values.pack_size} × ${formatRupiah(product.price)}).`
      : `Kosongkan untuk otomatis memakai harga satuan × isi per ${containerLower}.`;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Penjualan Unit / Satuan"
      description={`${product.name} (${product.sku}) · Stok tercatat per ${baseUnit}`}
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <form.Field name="sale_mode">
          {(field) => (
            <div data-sx="space-y-2">
              <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_80)}>
                Mode Penjualan di Kasir
              </p>
              <div role="radiogroup" aria-label="Mode Penjualan di Kasir" {...stylex.props(optionStyles.group)}>
                {modeOptions.map((opt) => {
                  const selected = field.state.value === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => field.handleChange(opt.value)}
                      {...stylex.props(optionStyles.card, selected && optionStyles.cardSelected)}
                    >
                      <span
                        {...stylex.props(
                          u.text_sm,
                          u.font_semibold,
                          selected ? u.text_primary : u.text_base_content,
                        )}
                      >
                        {opt.title}
                      </span>
                      <span {...stylex.props(u.text_xs, u.text_base_content_65, u.leading_snug)}>
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form.Field>

        <div data-sx="space-y-3">
          <form.Field name="pack_size">
            {(field) => (
              <NumberInput
                label={`Isi per ${containerLabel}`}
                required={requiresPack}
                suffixText={baseUnit}
                placeholder={packSizeExamplePlaceholder(baseUnit)}
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
                validatorHint={`Isi per ${containerLower} harus bilangan bulat 2 atau lebih.`}
                helperText={
                  requiresPack
                    ? `Wajib diisi lebih dari 1 untuk mode ${values.sale_mode === 'pack_only' ? `${containerLabel} saja` : 'Unit & Satuan'}.`
                    : `Kosongkan bila produk tidak memiliki kemasan ${containerLower}.`
                }
              />
            )}
          </form.Field>

          <form.Field name="pack_price">
            {(field) => (
              <NumberInput
                label={`Harga per ${containerLabel}`}
                prefixText="Rp"
                placeholder={packEnabled ? 'Otomatis' : `Isi ${containerLower} > 1 dulu`}
                disabled={!packEnabled}
                value={packEnabled ? field.state.value : ''}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={packEnabled ? getFieldError(field.state.meta.errors) : undefined}
                validatorHint={`Harga per ${containerLower} harus bilangan bulat Rupiah 0 atau lebih, atau kosongkan.`}
                helperText={
                  packEnabled
                    ? autoPackPriceHint
                    : `Aktif setelah Isi per ${containerLabel} diisi lebih dari 1.`
                }
              />
            )}
          </form.Field>
        </div>

        {!packEnabled && (product.discount_percent ?? 0) > 0 && (
          <Alert variant="warning">
            Menghapus isi per {containerLower} akan ikut menghapus diskon kemasan yang aktif.
          </Alert>
        )}
      </div>
    </FormModal>
  );
}
