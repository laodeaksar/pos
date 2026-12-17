import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useStore } from '@tanstack/react-form';
import { ShieldCheck } from 'lucide-react';
import { Alert, FormModal, NumberInput, PasswordInput, Select, TextInput } from '@/components/ui';
import { DEFAULT_ADMIN_PIN_FOR_MVP_DEV } from '@/lib/db/database';
import { verifyAdminPin } from '@/lib/db/pin.repo';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import type { DiscountType } from '@/lib/money';
import { createAdminPinFormSchema, type AdminPinFormValues } from './schemas';

export type AdminPinModalMode =
  | {
      kind: 'stock_override';
      productName: string;
      availableStock: number;
      requestedQty: number;
      onApproved: (reason: string) => void;
    }
  | {
      kind: 'transaction_discount';
      currentType: DiscountType;
      currentValue: number;
      currentReason: string;
      onApproved: (type: DiscountType, value: number, reason: string) => void;
    }
  | {
      kind: 'item_discount';
      productName: string;
      currentType: DiscountType;
      currentValue: number;
      onApproved: (type: DiscountType, value: number, reason: string) => void;
    };

export interface AdminPinModalProps {
  mode: AdminPinModalMode | null;
  onClose: () => void;
}

export function AdminPinModal({ mode, onClose }: AdminPinModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const kind = mode?.kind ?? 'stock_override';
  const schema = useMemo(() => createAdminPinFormSchema(kind), [kind]);

  const defaultValues = useMemo<AdminPinFormValues>(() => {
    if (!mode || mode.kind === 'stock_override') {
      return {
        discountType: 'none',
        discountValue: '',
        reason: '',
        pin: '',
      };
    }
    if (mode.kind === 'transaction_discount') {
      return {
        discountType: mode.currentType === 'none' ? 'nominal' : mode.currentType,
        discountValue: mode.currentValue > 0 ? mode.currentValue : '',
        reason: mode.currentReason,
        pin: '',
      };
    }
    return {
      discountType: mode.currentType === 'none' ? 'nominal' : mode.currentType,
      discountValue: mode.currentValue > 0 ? mode.currentValue : '',
      reason: '',
      pin: '',
    };
  }, [mode]);

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      if (!mode) return;
      setSubmitError(null);

      const result = await verifyAdminPin(value.pin);
      if (!result.valid) {
        setSubmitError(result.message ?? 'PIN Admin tidak sesuai.');
        return;
      }

      if (mode.kind === 'stock_override') {
        mode.onApproved(value.reason.trim());
      } else {
        const finalValue =
          value.discountType === 'none' ? 0 : toIntegerOrDefault(value.discountValue, 0);
        const finalType: DiscountType = finalValue === 0 ? 'none' : value.discountType;
        mode.onApproved(finalType, finalValue, value.reason.trim());
      }
      onClose();
    },
  });

  const discountType = useStore(form.store, (s) => s.values.discountType);
  const verifying = useStore(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (!mode) return;
    setSubmitError(null);
    form.reset(defaultValues);
  }, [mode, defaultValues, form]);

  if (!mode) return null;

  const isDiscount = mode.kind === 'transaction_discount' || mode.kind === 'item_discount';

  const title =
    mode.kind === 'stock_override'
      ? 'Otorisasi PIN Admin — Override Stok'
      : mode.kind === 'item_discount'
        ? `Diskon Item — ${mode.productName}`
        : 'Diskon Transaksi (PIN Admin)';

  const description =
    mode.kind === 'stock_override'
      ? `Stok tercatat ${mode.productName} hanya ${mode.availableStock}, diminta ${mode.requestedQty}. Hanya Admin yang dapat menyetujui pengecualian stok.`
      : 'Sesuai aturan toko, pemberian diskon memerlukan persetujuan PIN Admin.';

  return (
    <FormModal
      open={Boolean(mode)}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title={title}
      description={description}
      size="sm"
      submitLabel="Setujui dengan PIN"
      submitting={verifying}
    >
      <div className="space-y-3.5">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        {isDiscount && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <form.Field name="discountType">
              {(field) => (
                <Select
                  label="Jenis Diskon"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value as DiscountType)}
                  error={getFieldError(field.state.meta.errors)}
                  options={[
                    { value: 'nominal', label: 'Nominal (Rp)' },
                    { value: 'percent', label: 'Persen (%)' },
                    { value: 'none', label: 'Hapus Diskon' },
                  ]}
                />
              )}
            </form.Field>

            {discountType !== 'none' && (
              <form.Field name="discountValue">
                {(field) => (
                  <NumberInput
                    label="Nilai Diskon"
                    required
                    prefixText={discountType === 'nominal' ? 'Rp' : undefined}
                    suffixText={discountType === 'percent' ? '%' : undefined}
                    placeholder="0"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                    error={getFieldError(field.state.meta.errors)}
                    validatorHint={
                      discountType === 'percent'
                        ? 'Masukkan persentase diskon (0–100%).'
                        : 'Masukkan nominal diskon dalam Rupiah.'
                    }
                  />
                )}
              </form.Field>
            )}
          </div>
        )}

        <form.Field name="reason">
          {(field) => (
            <TextInput
              label={mode.kind === 'stock_override' ? 'Alasan Override Stok' : 'Alasan Diskon'}
              required={mode.kind === 'stock_override' || discountType !== 'none'}
              requiredMark={mode.kind === 'stock_override' || discountType !== 'none'}
              minLength={3}
              validatorHint="Alasan wajib diisi minimal 3 karakter."
              placeholder={
                mode.kind === 'stock_override'
                  ? 'Contoh: Barang fisik baru datang belum sempat input stok'
                  : 'Contoh: Pembelian grosir / pelanggan tetap'
              }
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>

        <form.Field name="pin">
          {(field) => (
            <PasswordInput
              label="PIN Admin"
              required
              requiredMark
              monospace
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={4}
              maxLength={8}
              pattern="[0-9]{4,8}"
              validatorHint="PIN Admin harus 4 sampai 8 digit angka."
              placeholder="Masukkan 6 digit PIN Admin"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => {
                field.handleChange(e.target.value.replace(/[^\d]/g, '').slice(0, 8));
                setSubmitError(null);
              }}
              error={getFieldError(field.state.meta.errors)}
              helperText={`PIN disimpan terenkripsi hash+salt di perangkat. (PIN uji lokal MVP: ${DEFAULT_ADMIN_PIN_FOR_MVP_DEV})`}
              data-autofocus
            />
          )}
        </form.Field>

        <div className="flex items-center gap-2 text-xs text-base-content/65">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>Tindakan ini otomatis dicatat ke riwayat audit lokal.</span>
        </div>
      </div>
    </FormModal>
  );
}
