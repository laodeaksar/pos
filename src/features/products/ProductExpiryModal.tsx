import * as stylex from '@stylexjs/stylex';
import { useEffect, useLayoutEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { RotateCcw } from 'lucide-react';
import { Alert, Badge, Button, FormModal, TextInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateProductExpiry } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { getExpiryStatus } from '@/lib/expiry';
import { getFieldError } from '@/lib/form';
import { formatDateOnlyId } from '@/lib/format';
import { u } from '@/styles/utilities';
import { productExpirySchema, type ProductExpiryFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface ProductExpiryModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onSaved: (product: ProductRecord) => void;
}

function buildDefaults(product: ProductRecord | null): ProductExpiryFormValues {
  return {
    expiry_date: product?.expiry_date ?? '',
  };
}

export function ProductExpiryModal({
  open,
  onClose,
  product,
  onSaved,
}: ProductExpiryModalProps) {
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: buildDefaults(product),
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: productExpirySchema,
    },
    onSubmit: async ({ value }) => {
      if (!product) return;
      setSubmitError(null);
      const nextExpiry = value.expiry_date.trim() || null;

      try {
        const updated = await updateProductExpiry({
          product_id: product.id,
          expiry_date: nextExpiry,
          actor_id: user?.id,
          actor_role: user?.role,
        });
        onSaved(updated);
        onClose();
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : 'Gagal menyimpan tanggal kedaluwarsa produk.',
        );
      }
    },
  });

  const expiryValue = useSelector(form.store, (s) => s.values.expiry_date);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    setSubmitError(null);
    form.reset(buildDefaults(product));
  }, [open, product?.id, form]);

  if (!product) return null;

  const previewStatus = getExpiryStatus(expiryValue.trim() || null);
  const hasAnyDate = Boolean(product.expiry_date || expiryValue.trim());

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Atur Kedaluwarsa"
      description={`${product.name} (${product.sku})`}
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        {previewStatus.state !== 'none' && (
          <div
            {...stylex.props(
              u.flex_between,
              u.gap_2,
              u.rounded_box,
              u.border_default,
              u.bg_base_200_60,
              u.p_3,
            )}
          >
            <span {...stylex.props(u.text_xs, u.text_base_content_70)}>
              Status: {formatDateOnlyId(expiryValue.trim())}
            </span>
            <Badge
              size="xs"
              variant={
                previewStatus.state === 'expired'
                  ? 'error'
                  : previewStatus.state === 'expiring_soon'
                    ? 'warning'
                    : 'success'
              }
            >
              {previewStatus.label ?? 'Aman (> 30 hari)'}
            </Badge>
          </div>
        )}

        <form.Field name="expiry_date">
          {(field) => (
            <div data-sx="space-y-2.5">
              <TextInput
                type="date"
                label="Tanggal Kedaluwarsa"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                data-autofocus
                helperText="Kasir menampilkan peringatan 30 hari sebelum tanggal kedaluwarsa tanpa memblokir transaksi."
                error={getFieldError(field.state.meta.errors)}
              />

              {hasAnyDate && (
                <div {...stylex.props(u.flex_center_y, u.gap_1_5)}>
                  <Button
                    size="xs"
                    variant="ghost"
                    leftIcon={<RotateCcw {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    className={[u.text_error]}
                    onClick={() => field.handleChange('')}
                  >
                    Hapus Tanggal
                  </Button>
                </div>
              )}
            </div>
          )}
        </form.Field>
      </div>
    </FormModal>
  );
}
