import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { RotateCcw } from 'lucide-react';
import { Alert, Button, FormModal, MoneyText, NumberInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateProductDiscount } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { calculateProductDiscountedPrice } from '@/lib/money';
import { productDiscountSchema, type ProductDiscountFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const QUICK_DISCOUNT_PRESETS = [5, 10, 15, 20] as const;

const styles = stylex.create({
  originalPriceStrike: {
    textDecoration: 'line-through',
  },
});

export interface ProductDiscountModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onSaved: (product: ProductRecord) => void;
}

function buildDefaults(product: ProductRecord | null): ProductDiscountFormValues {
  const activePercent =
    product?.discount_percent != null && product.discount_percent > 0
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
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan diskon produk.');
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

  const rawPercent = values.discount_percent === '' ? 0 : values.discount_percent;
  const validPreviewPercent =
    Number.isSafeInteger(rawPercent) && rawPercent >= 0 && rawPercent <= 100 ? rawPercent : 0;
  const pricePreview = calculateProductDiscountedPrice(product.price, validPreviewPercent);
  const hasCurrentDiscount = (product.discount_percent ?? 0) > 0 || validPreviewPercent > 0;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Atur Diskon Produk"
      description={`${product.name} (${product.sku})`}
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_2,
            u.gap_3,
            u.rounded_box,
            u.border,
            u.border_base_300,
            u.bg_base_200_60,
            u.p_3,
            u.text_center,
          )}
        >
          <div>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Harga Normal</p>
            <p
              {...stylex.props(
                u.mt_0_5,
                u.text_base,
                u.font_bold,
                u.text_base_content,
                pricePreview.discountPercent > 0 && u.text_base_content_55,
                pricePreview.discountPercent > 0 && styles.originalPriceStrike,
              )}
            >
              <MoneyText amount={pricePreview.originalPrice} />
            </p>
          </div>
          <div>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              {pricePreview.discountPercent > 0
                ? `Setelah Diskon (${pricePreview.discountPercent}%)`
                : 'Harga Jual'}
            </p>
            <p
              {...stylex.props(
                u.mt_0_5,
                u.text_base,
                u.font_bold,
                pricePreview.discountPercent > 0 ? u.text_primary : u.text_base_content,
              )}
            >
              <MoneyText amount={pricePreview.finalPrice} />
            </p>
            {pricePreview.discountAmount > 0 && (
              <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_success)}>
                Hemat <MoneyText amount={pricePreview.discountAmount} />
              </p>
            )}
          </div>
        </div>

        <form.Field name="discount_percent">
          {(field) => (
            <div data-sx="space-y-2.5">
              <NumberInput
                label="Persentase Diskon"
                suffixText="%"
                placeholder="0 (tanpa diskon)"
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                data-autofocus
                validatorHint="Masukkan angka bulat antara 0 sampai 100 persen."
                helperText="Otomatis diterapkan saat produk dimasukkan ke keranjang kasir. Kosongkan atau isi 0 untuk menghapus diskon."
                error={getFieldError(field.state.meta.errors)}
              />

              <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1_5)}>
                {QUICK_DISCOUNT_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    size="xs"
                    variant={field.state.value === preset ? 'primary' : 'outline'}
                    onClick={() => field.handleChange(preset)}
                  >
                    {preset}%
                  </Button>
                ))}
                {hasCurrentDiscount && (
                  <Button
                    size="xs"
                    variant="ghost"
                    leftIcon={<RotateCcw {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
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
