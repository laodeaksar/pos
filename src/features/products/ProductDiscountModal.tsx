import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { RotateCcw } from 'lucide-react';
import { Alert, Button, FormModal, MoneyText, NumberInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { updateProductDiscount } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import {
  hasPackUnit,
  resolvePackDiscountedPricing,
  resolveProductSaleMode,
} from '@/lib/pack';
import { productDiscountSchema, type ProductDiscountFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const QUICK_DISCOUNT_PRESETS = [5, 10, 15, 20] as const;

export interface ProductDiscountModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onSaved: (product: ProductRecord) => void;
}

function buildDefaults(product: ProductRecord | null): ProductDiscountFormValues {
  const activePercent =
    product &&
    hasPackUnit(product.pack_size) &&
    product.discount_percent != null &&
    product.discount_percent > 0
      ? product.discount_percent
      : '';
  return { discount_percent: activePercent };
}

export function ProductDiscountModal({
  open,
  onClose,
  product,
  onSaved,
}: ProductDiscountModalProps) {
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: buildDefaults(product),
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: productDiscountSchema,
    },
    onSubmit: async ({ value }) => {
      if (!product) return;
      setSubmitError(null);
      const nextPercent =
        value.discount_percent === '' ? null : toIntegerOrDefault(value.discount_percent, 0);

      try {
        const updated = await updateProductDiscount({
          product_id: product.id,
          discount_percent: nextPercent === 0 ? null : nextPercent,
          actor_id: user?.id,
          actor_role: user?.role,
        });
        onSaved(updated);
        onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan diskon kemasan.');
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

  const baseUnit = productBaseUnit(product);
  const containerLabel = packContainerLabel(baseUnit);
  const containerLabelLower = containerLabel.toLowerCase();
  const rawPercent = values.discount_percent === '' ? 0 : values.discount_percent;
  const validPreviewPercent =
    Number.isSafeInteger(rawPercent) && rawPercent >= 0 && rawPercent <= 100 ? rawPercent : 0;
  const packPricing = resolvePackDiscountedPricing({
    price: product.price,
    pack_size: product.pack_size,
    pack_price: product.pack_price,
    discount_percent: validPreviewPercent,
  });
  const hasCurrentDiscount =
    (packPricing.hasPack && (product.discount_percent ?? 0) > 0) || validPreviewPercent > 0;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title={`Atur Diskon ${containerLabel}`}
      description={
        packPricing.hasPack
          ? `${product.name} (${product.sku}) · 1 ${containerLabelLower} = ${packPricing.packSize} ${baseUnit}`
          : `${product.name} (${product.sku})`
      }
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
      submitDisabled={!packPricing.hasPack}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        {!packPricing.hasPack ? (
          <Alert variant="warning">
            Diskon hanya berlaku untuk penjualan per {containerLabelLower} (tidak berlaku per satuan).
            Atur Isi per {containerLabel} lebih dari 1 terlebih dahulu di menu Penjualan Unit /
            Satuan atau Ubah Produk.
          </Alert>
        ) : (
          <>
            {resolveProductSaleMode(product) === 'unit_only' && (
              <Alert variant="warning">
                Produk ini sedang diatur <strong>Satuan saja</strong>. Diskon {containerLabelLower}{' '}
                tidak akan tampil atau diterapkan di Kasir sampai mode diubah ke{' '}
                <strong>Unit &amp; Satuan</strong> atau <strong>{containerLabel} saja</strong>.
              </Alert>
            )}
            <div
            {...stylex.props(
              u.grid,
              u.grid_cols_2,
              u.gap_3,
              u.rounded_box,
              u.border_default,
              u.bg_base_200_60,
              u.p_3,
              u.text_center,
            )}
          >
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                Harga {containerLabel} Normal
              </p>
              <p
                {...stylex.props(
                  u.mt_0_5,
                  u.text_base,
                  u.font_bold,
                  u.text_base_content,
                  packPricing.discountPercent > 0 && u.text_base_content_55,
                  packPricing.discountPercent > 0 && u.line_through,
                )}
              >
                <MoneyText amount={packPricing.originalPackPrice ?? 0} />
              </p>
              <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_55)}>
                Satuan: <MoneyText amount={product.price} />/{baseUnit}
              </p>
            </div>
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                {packPricing.discountPercent > 0
                  ? `${containerLabel} Setelah Diskon (${packPricing.discountPercent}%)`
                  : `Harga Jual ${containerLabel}`}
              </p>
              <p
                {...stylex.props(
                  u.mt_0_5,
                  u.text_base,
                  u.font_bold,
                  packPricing.discountPercent > 0 ? u.text_primary : u.text_base_content,
                )}
              >
                <MoneyText amount={packPricing.finalPackPrice ?? 0} />
              </p>
              {packPricing.discountAmount > 0 && (
                <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_success)}>
                  Hemat <MoneyText amount={packPricing.discountAmount} />/{containerLabelLower}
                </p>
              )}
            </div>
            </div>
          </>
        )}

        <form.Field name="discount_percent">
          {(field) => (
            <div data-sx="space-y-2.5">
              <NumberInput
                label={`Persentase Diskon ${containerLabel}`}
                suffixText="%"
                placeholder="0 (tanpa diskon)"
                disabled={!packPricing.hasPack}
                value={packPricing.hasPack ? field.state.value : ''}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                data-autofocus
                validatorHint="Masukkan angka bulat antara 0 sampai 100 persen."
                helperText={`Hanya berlaku otomatis saat dijual per ${containerLabel} di kasir (tidak berlaku untuk ${baseUnit}). Kosongkan atau isi 0 untuk menghapus diskon.`}
                error={packPricing.hasPack ? getFieldError(field.state.meta.errors) : undefined}
              />

              <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                {QUICK_DISCOUNT_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    size="xs"
                    variant={field.state.value === preset ? 'primary' : 'outline'}
                    disabled={!packPricing.hasPack}
                    onClick={() => field.handleChange(preset)}
                  >
                    {preset}%
                  </Button>
                ))}
                {hasCurrentDiscount && packPricing.hasPack && (
                  <Button
                    size="xs"
                    variant="ghost"
                    leftIcon={<RotateCcw {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    className={[u.text_error]}
                    onClick={() => field.handleChange('')}
                  >
                    Hapus Diskon
                  </Button>
                )}
              </div>
            </div>
          )}
        </form.Field>
      </div>
    </FormModal>
  );
}
