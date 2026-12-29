import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { RotateCcw, ScanBarcode } from 'lucide-react';
import { Alert, Button, CameraBarcodeModal, FormModal, TextInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateProductBarcode } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { productBarcodeSchema, type ProductBarcodeFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface ProductBarcodeModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  cameraBarcodeEnabled?: boolean;
  onSaved: (product: ProductRecord) => void;
}

function buildDefaults(product: ProductRecord | null): ProductBarcodeFormValues {
  return {
    barcode: product?.barcode ?? '',
  };
}

export function ProductBarcodeModal({
  open,
  onClose,
  product,
  cameraBarcodeEnabled = false,
  onSaved,
}: ProductBarcodeModalProps) {
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const form = useForm({
    defaultValues: buildDefaults(product),
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: productBarcodeSchema,
    },
    onSubmit: async ({ value }) => {
      if (!product) return;
      setSubmitError(null);
      const nextBarcode = value.barcode.trim() || null;

      try {
        const updated = await updateProductBarcode({
          product_id: product.id,
          barcode: nextBarcode,
          actor_id: user?.id,
          actor_role: user?.role,
        });
        onSaved(updated);
        onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan barcode produk.');
      }
    },
  });

  const barcodeValue = useSelector(form.store, (s) => s.values.barcode);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setCameraOpen(false);
    form.reset(buildDefaults(product));
  }, [open, product?.id, form]);

  if (!product) return null;

  const hasCurrentBarcode = Boolean(product.barcode) || barcodeValue.trim().length > 0;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Atur Barcode Produk"
      description={`${product.name} (${product.sku})`}
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <form.Field name="barcode">
          {(field) => (
            <div data-sx="space-y-2.5">
              <TextInput
                label="Barcode"
                placeholder="Pindai atau ketik barcode"
                maxLength={64}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
                validatorHint="Barcode maksimal 64 karakter, atau kosongkan untuk menghapus."
                helperText="Mendukung pemindai barcode USB/Bluetooth atau ketik manual. Kosongkan lalu simpan untuk menghapus barcode."
                data-autofocus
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

              {hasCurrentBarcode && (
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    leftIcon={<RotateCcw {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    className={[u.text_error]}
                    onClick={() => field.handleChange('')}
                  >
                    Hapus Barcode
                  </Button>
                </div>
              )}
            </div>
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
