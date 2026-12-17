import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { Alert, FormModal, NumberInput, TextInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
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

  useEffect(() => {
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
      submitLabel="Simpan Penyesuaian"
      submitting={submitting}
      submitDisabled={projectedStock < 0}
    >
      <div className="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <div className="grid grid-cols-2 gap-3 rounded-box border border-base-300 bg-base-200/60 p-3 text-center">
          <div>
            <p className="text-xs text-base-content/65">Stok Saat Ini</p>
            <p className="mt-0.5 text-lg font-bold font-money tabular-nums">
              {formatNumberId(product.stock_on_hand)}
            </p>
          </div>
          <div>
            <p className="text-xs text-base-content/65">Stok Setelah Diubah</p>
            <p
              className={`mt-0.5 text-lg font-bold font-money tabular-nums ${
                projectedStock < 0 ? 'text-error' : 'text-primary'
              }`}
            >
              {formatNumberId(projectedStock)}
            </p>
          </div>
        </div>

        <form.Field name="direction">
          {(field) => (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Arah penyesuaian stok">
              <button
                type="button"
                onClick={() => field.handleChange('in')}
                className={`btn min-h-11 gap-2 ${
                  field.state.value === 'in' ? 'btn-success' : 'btn-outline border-base-300'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4" aria-hidden="true" />
                <span>Tambah Stok</span>
              </button>
              <button
                type="button"
                onClick={() => field.handleChange('out')}
                className={`btn min-h-11 gap-2 ${
                  field.state.value === 'out' ? 'btn-error' : 'btn-outline border-base-300'
                }`}
              >
                <ArrowDownCircle className="w-4 h-4" aria-hidden="true" />
                <span>Kurangi Stok</span>
              </button>
            </div>
          )}
        </form.Field>

        <form.Field name="quantity">
          {(field) => (
            <NumberInput
              label="Jumlah Satuan"
              required
              requiredMark
              suffixText="pcs"
              placeholder="Contoh: 10"
              value={field.state.value}
              onBlur={field.handleBlur}
              onValueChange={field.handleChange}
              data-autofocus
              validatorHint="Masukkan jumlah satuan minimal 1."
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
              requiredMark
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
