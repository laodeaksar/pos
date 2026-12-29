import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { Alert, Button, FormModal, NumberInput, TextInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { productBaseUnit } from '@/lib/unit';
import { adjustProductStock } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { createStockAdjustmentSchema, type StockAdjustmentFormValues } from './schemas';

export interface StockAdjustmentModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onAdjusted: (product: ProductRecord, delta: number) => void;
}

const initialValues: StockAdjustmentFormValues = {
  direction: 'in',
  quantity: '',
  note: '',
};

export function StockAdjustmentModal({
  open,
  onClose,
  product,
  onAdjusted,
}: StockAdjustmentModalProps) {
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const currentStock = product?.stock_on_hand ?? 0;
  const schema = useMemo(() => createStockAdjustmentSchema(currentStock), [currentStock]);

  const form = useForm({
    defaultValues: initialValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      if (!product) return;
      setSubmitError(null);
      const qty = toIntegerOrDefault(value.quantity, 0);
      const signedDelta = value.direction === 'in' ? qty : -qty;

      try {
        const result = await adjustProductStock({
          product_id: product.id,
          delta: signedDelta,
          note: value.note.trim(),
          actor_id: user?.id,
          actor_role: user?.role,
        });
        onAdjusted(result.product, signedDelta);
        onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan penyesuaian stok.');
      }
    },
  });

  const values = useSelector(form.store, (s) => s.values);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    setSubmitError(null);
    form.reset(initialValues);
  }, [open, product?.id, form]);

  if (!product) return null;

  const numericQty = values.quantity === '' ? 0 : values.quantity;
  const delta = values.direction === 'in' ? numericQty : -numericQty;
  const projectedStock = product.stock_on_hand + delta;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Sesuaikan Stok"
      description={`${product.name} (${product.sku})`}
      size="sm"
      submitLabel="Simpan"
      submitting={submitting}
      submitDisabled={projectedStock < 0}
    >
      <div data-sx="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <div {...stylex.props(u.grid, u.grid_cols_2, u.gap_3, u.rounded_box, u.border_default, u.bg_base_200_60, u.p_3, u.text_center)}>
          <div>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Stok Saat Ini</p>
            <p {...stylex.props(u.mt_0_5, u.text_lg, u.font_bold, u.font_money, u.tabular_nums)}>
              {formatNumberId(product.stock_on_hand)}
            </p>
          </div>
          <div>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Stok Setelah Diubah</p>
            <p
              {...stylex.props(u.mt_0_5, u.text_lg, u.font_bold, u.font_money, u.tabular_nums, (projectedStock < 0) && u.text_error, !(projectedStock < 0) && u.text_primary)}
            >
              {formatNumberId(projectedStock)}
            </p>
          </div>
        </div>

        <form.Field name="direction">
          {(field) => (
            <div {...stylex.props(u.grid, u.grid_cols_2, u.gap_2)} role="group" aria-label="Arah penyesuaian stok">
              <Button
                variant={field.state.value === 'in' ? 'success' : 'outline'}
                size="md"
                onClick={() => field.handleChange('in')}
                leftIcon={<ArrowUpCircle {...stylex.props(u.size_4)} aria-hidden="true" />}
                className={[u.gap_2, !(field.state.value === 'in') && u.border_base_300]}
              >
                Tambah Stok
              </Button>
              <Button
                variant={field.state.value === 'out' ? 'error' : 'outline'}
                size="md"
                onClick={() => field.handleChange('out')}
                leftIcon={<ArrowDownCircle {...stylex.props(u.size_4)} aria-hidden="true" />}
                className={[u.gap_2, !(field.state.value === 'out') && u.border_base_300]}
              >
                Kurangi Stok
              </Button>
            </div>
          )}
        </form.Field>

        <form.Field name="quantity">
          {(field) => (
            <NumberInput
              label="Jumlah Satuan"
              required
              allowDecimal={
                product !== null &&
                (productBaseUnit(product) === 'kg' || productBaseUnit(product) === 'liter')
              }
              suffixText={product ? productBaseUnit(product) : 'pcs'}
              placeholder="Contoh: 10"
              value={field.state.value}
              onBlur={field.handleBlur}
              onValueChange={field.handleChange}
              data-autofocus
              validatorHint="Masukkan jumlah satuan lebih dari 0."
              error={
                getFieldError(field.state.meta.errors) ??
                (projectedStock < 0 ? 'Pengurangan melebihi stok yang tersedia.' : undefined)
              }
            />
          )}
        </form.Field>

        <form.Field name="note">
          {(field) => (
            <TextInput
              label="Alasan Penyesuaian"
              required
              minLength={3}
              validatorHint="Alasan penyesuaian wajib diisi minimal 3 karakter."
              placeholder={
                values.direction === 'in'
                  ? 'Contoh: Barang datang dari belanja kulakan'
                  : 'Contoh: Barang rusak / selisih stok opname'
              }
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
      </div>
    </FormModal>
  );
}
