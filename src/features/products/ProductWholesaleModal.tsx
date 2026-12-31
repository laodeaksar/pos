import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { RotateCcw } from 'lucide-react';
import { Alert, Button, FormModal, MoneyText, NumberInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateProductWholesale } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { formatRupiah } from '@/lib/format';
import { hasPackUnit, resolvePackSalePrice, resolveProductSaleMode } from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { resolvePackPurchaseCost } from '@/lib/wholesale';
import {
  createProductWholesaleSchema,
  type ProductWholesaleFormValues,
} from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface ProductWholesaleModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onSaved: (product: ProductRecord) => void;
}

function buildDefaults(product: ProductRecord | null): ProductWholesaleFormValues {
  if (!product || !hasPackUnit(product.pack_size)) {
    return { wholesale_price: '', wholesale_min_qty: '' };
  }
  return {
    wholesale_price: product.wholesale_price ?? '',
    wholesale_min_qty: product.wholesale_min_qty ?? '',
  };
}

export function ProductWholesaleModal({
  open,
  onClose,
  product,
  onSaved,
}: ProductWholesaleModalProps) {
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const baseUnit = product ? productBaseUnit(product) : 'pcs';
  const packSize = product && hasPackUnit(product.pack_size) ? product.pack_size : null;
  const lastPurchaseCost = product?.last_purchase_cost ?? null;

  const schema = useMemo(
    () => createProductWholesaleSchema(packSize, lastPurchaseCost, baseUnit),
    [packSize, lastPurchaseCost, baseUnit],
  );

  const form = useForm({
    defaultValues: buildDefaults(product),
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      if (!product) return;
      setSubmitError(null);

      const wholesalePrice =
        value.wholesale_price === '' ? null : toIntegerOrDefault(value.wholesale_price, 0);
      const wholesaleMinQty =
        wholesalePrice !== null && value.wholesale_min_qty !== ''
          ? toIntegerOrDefault(value.wholesale_min_qty, 1)
          : null;

      try {
        const updated = await updateProductWholesale({
          product_id: product.id,
          wholesale_price: wholesalePrice,
          wholesale_min_qty: wholesaleMinQty,
          actor_id: user?.id,
          actor_role: user?.role,
        });
        onSaved(updated);
        onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan harga grosir.');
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

  const hasPack = packSize !== null;
  const containerLabel = packContainerLabel(baseUnit);
  const containerLabelLower = containerLabel.toLowerCase();
  const normalPackPrice = hasPack
    ? resolvePackSalePrice(product.price, packSize, product.pack_price)
    : null;
  const packPurchaseCost = hasPack ? resolvePackPurchaseCost(lastPurchaseCost, packSize) : null;
  const priceFilled = hasPack && values.wholesale_price !== '';
  const hasCurrentWholesale =
    (hasPack && product.wholesale_price != null) || priceFilled;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Atur Harga Grosir"
      description={
        hasPack
          ? `${product.name} (${product.sku}) · 1 ${containerLabelLower} = ${packSize} ${baseUnit}`
          : `${product.name} (${product.sku})`
      }
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
      submitDisabled={!hasPack}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        {!hasPack ? (
          <Alert variant="warning">
            Harga grosir hanya berlaku untuk penjualan per {containerLabelLower}. Atur Isi per{' '}
            {containerLabel} lebih dari 1 terlebih dahulu di menu Penjualan Unit / Satuan atau Ubah
            Produk.
          </Alert>
        ) : (
          <>
            {resolveProductSaleMode(product) === 'unit_only' && (
              <Alert variant="warning">
                Produk ini sedang diatur <strong>Satuan saja</strong>. Harga grosir tidak akan
                tampil atau diterapkan di Kasir sampai mode diubah ke{' '}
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
              <p {...stylex.props(u.mt_0_5, u.text_base, u.font_bold, u.text_base_content)}>
                <MoneyText amount={normalPackPrice ?? 0} />
              </p>
              <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_55)}>
                Satuan: <MoneyText amount={product.price} />/{baseUnit}
              </p>
            </div>
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                {packPurchaseCost !== null ? `Modal per ${containerLabel}` : `Min. Grosir Saat Ini`}
              </p>
              <p {...stylex.props(u.mt_0_5, u.text_base, u.font_bold, u.text_base_content)}>
                {packPurchaseCost !== null ? (
                  <MoneyText amount={packPurchaseCost} />
                ) : product.wholesale_min_qty != null ? (
                  `${product.wholesale_min_qty} ${containerLabelLower}`
                ) : (
                  'Belum diatur'
                )}
              </p>
              <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_55)}>
                {packPurchaseCost !== null
                  ? `${packSize} × ${formatRupiah(lastPurchaseCost!)}`
                  : 'Otomatis aktif di kasir'}
              </p>
            </div>
            </div>
          </>
        )}

        <div data-sx="space-y-3">
          <form.Field name="wholesale_price">
            {(field) => (
              <NumberInput
                label={`Harga Grosir per ${containerLabel}`}
                prefixText="Rp"
                placeholder={hasPack ? 'Kosongkan bila tidak ada' : `Isi ${containerLabelLower} > 1 dulu`}
                disabled={!hasPack}
                value={hasPack ? field.state.value : ''}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                data-autofocus
                error={hasPack ? getFieldError(field.state.meta.errors) : undefined}
                validatorHint={`Harga grosir per ${containerLabelLower} harus bilangan bulat Rupiah di atas harga beli kemasan.`}
                helperText={
                  !hasPack
                    ? `Aktif setelah Isi per ${containerLabel} diisi lebih dari 1.`
                    : packPurchaseCost !== null
                      ? `Wajib lebih besar dari modal per ${containerLabelLower} (${formatRupiah(packPurchaseCost)}).`
                      : `Otomatis aktif saat jual per ${containerLabelLower} mencapai batas minimum. Tidak digabung diskon ${containerLabelLower}.`
                }
              />
            )}
          </form.Field>

          <form.Field name="wholesale_min_qty">
            {(field) => (
              <NumberInput
                label={`Min. Grosir (${containerLabel})`}
                required={priceFilled}
                suffixText={containerLabelLower}
                placeholder={priceFilled ? 'Contoh: 3' : 'Isi harga grosir dulu'}
                disabled={!priceFilled}
                value={priceFilled ? field.state.value : ''}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={priceFilled ? getFieldError(field.state.meta.errors) : undefined}
                validatorHint={`Batas minimum grosir minimal 1 ${containerLabelLower}.`}
                helperText={
                  priceFilled
                    ? `Pembelian minimal sejumlah ${containerLabelLower} ini otomatis memakai harga grosir.`
                    : `Aktif setelah Harga Grosir per ${containerLabel} diisi.`
                }
              />
            )}
          </form.Field>

          {hasCurrentWholesale && hasPack && (
            <div {...stylex.props(u.flex_center_y, u.pt_1)}>
              <Button
                size="xs"
                variant="ghost"
                leftIcon={<RotateCcw {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                className={[u.text_error]}
                onClick={() => {
                  form.setFieldValue('wholesale_price', '');
                  form.setFieldValue('wholesale_min_qty', '');
                }}
              >
                Hapus Harga Grosir
              </Button>
            </div>
          )}
        </div>
      </div>
    </FormModal>
  );
}
