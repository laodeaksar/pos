import { useEffect, useMemo } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Banknote, Landmark, QrCode } from 'lucide-react';
import { Alert, FormModal, MoneyText, NumberInput, TextInput } from '@/components/ui';
import type { PaymentMethod } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { buildQuickCashSuggestions } from '@/lib/money';
import { createPaymentFormSchema, type PaymentFormValues } from './schemas';

export interface PaymentConfirmPayload {
  paymentMethod: PaymentMethod;
  amountReceived: number;
  paymentProofChecked: boolean;
  paymentReference: string;
}

export interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  grandTotal: number;
  itemCount: number;
  isOnline: boolean;
  submitting: boolean;
  errorMessage: string | null;
  onConfirmPayment: (payload: PaymentConfirmPayload) => Promise<void>;
}

const methodOptions: Array<{
  id: PaymentMethod;
  label: string;
  shortDesc: string;
  icon: typeof Banknote;
}> = [
  { id: 'cash', label: 'Tunai', shortDesc: 'Hitung kembalian', icon: Banknote },
  {
    id: 'bank_transfer_manual',
    label: 'Transfer Manual',
    shortDesc: 'Cek bukti transfer',
    icon: Landmark,
  },
  { id: 'qris_manual', label: 'QRIS Manual', shortDesc: 'Cek bukti QRIS', icon: QrCode },
];

export function PaymentModal({
  open,
  onClose,
  grandTotal,
  itemCount,
  isOnline,
  submitting,
  errorMessage,
  onConfirmPayment,
}: PaymentModalProps) {
  const schema = useMemo(() => createPaymentFormSchema(grandTotal), [grandTotal]);

  const defaultValues = useMemo<PaymentFormValues>(
    () => ({
      paymentMethod: 'cash',
      cashReceived: grandTotal,
      proofChecked: false,
      reference: '',
    }),
    [grandTotal],
  );

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      const numericCash = toIntegerOrDefault(value.cashReceived, 0);
      await onConfirmPayment({
        paymentMethod: value.paymentMethod,
        amountReceived: value.paymentMethod === 'cash' ? numericCash : grandTotal,
        paymentProofChecked: value.paymentMethod === 'cash' ? true : value.proofChecked,
        paymentReference: value.reference.trim(),
      });
    },
  });

  const values = useSelector(form.store, (s) => s.values);
  const formSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (!open) return;
    form.reset(defaultValues);
  }, [open, defaultValues, form]);

  const quickCashValues = useMemo(() => buildQuickCashSuggestions(grandTotal), [grandTotal]);

  const numericCash = values.cashReceived === '' ? 0 : values.cashReceived;
  const changeAmount = values.paymentMethod === 'cash' ? numericCash - grandTotal : 0;
  const isCashInsufficient = values.paymentMethod === 'cash' && numericCash < grandTotal;
  const isBusy = submitting || formSubmitting;

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Pembayaran Transaksi"
      description={`${itemCount} item · ${
        isOnline ? 'Tersimpan lokal lalu siap sinkron' : 'Mode Offline — tersimpan aman di perangkat'
      }`}
      size="md"
      submitLabel="Selesaikan Transaksi"
      submitVariant="primary"
      submitting={isBusy}
      submitDisabled={isBusy}
    >
      <div className="space-y-4">
        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}

        {/* Total Tagihan */}
        <div className="rounded-box border border-base-300 bg-base-200/70 px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-base-content/65">Total yang Harus Dibayar</p>
            <p className="text-2xl sm:text-3xl font-bold text-primary mt-0.5">
              <MoneyText amount={grandTotal} />
            </p>
          </div>
          {!isOnline && (
            <span className="badge badge-warning badge-soft badge-sm font-medium shrink-0">
              Offline
            </span>
          )}
        </div>

        {/* Pilihan Metode Pembayaran */}
        <form.Field name="paymentMethod">
          {(field) => (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-base-content/75">Metode Pembayaran</p>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Metode pembayaran">
                {methodOptions.map((opt) => {
                  const Icon = opt.icon;
                  const selected = field.state.value === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => field.handleChange(opt.id)}
                      className={`flex flex-col items-center justify-center text-center rounded-box border p-2.5 min-h-[76px] transition-colors ${
                        selected
                          ? 'border-primary bg-primary/10 text-primary font-semibold'
                          : 'border-base-300 bg-base-100 text-base-content/80 hover:bg-base-200/60'
                      }`}
                    >
                      <Icon className="w-5 h-5 mb-1 shrink-0" aria-hidden="true" />
                      <span className="text-xs sm:text-sm leading-tight">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form.Field>

        {/* Detail Tunai */}
        {values.paymentMethod === 'cash' ? (
          <div className="space-y-3">
            <form.Field name="cashReceived">
              {(field) => (
                <NumberInput
                  label="Uang Diterima"
                  required
                  requiredMark
                  prefixText="Rp"
                  placeholder="0"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  data-autofocus
                  validatorHint="Masukkan nominal uang tunai yang diterima."
                  error={
                    getFieldError(field.state.meta.errors) ??
                    (isCashInsufficient
                      ? `Kurang ${formatRupiah(grandTotal - numericCash)}`
                      : undefined)
                  }
                />
              )}
            </form.Field>

            {/* Tombol nominal cepat */}
            <div className="flex flex-wrap gap-1.5">
              {quickCashValues.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => form.setFieldValue('cashReceived', val)}
                  className={`btn btn-xs min-h-9 font-money tabular-nums ${
                    numericCash === val
                      ? 'btn-primary'
                      : 'btn-outline border-base-300 text-base-content'
                  }`}
                >
                  {val === grandTotal ? `Pas (${formatRupiah(val)})` : formatRupiah(val)}
                </button>
              ))}
            </div>

            {/* Ringkasan Kembalian */}
            <div
              className={`rounded-box border px-4 py-3 flex items-center justify-between ${
                isCashInsufficient
                  ? 'border-error/40 bg-error/10 text-error'
                  : 'border-success/40 bg-success/10 text-base-content'
              }`}
            >
              <span className="text-sm font-medium">
                {isCashInsufficient ? 'Uang Kurang' : 'Kembalian'}
              </span>
              <span
                className={`text-xl font-bold font-money tabular-nums ${
                  isCashInsufficient ? 'text-error' : 'text-success'
                }`}
              >
                {formatRupiah(Math.abs(changeAmount))}
              </span>
            </div>
          </div>
        ) : (
          /* Detail Transfer Bank Manual / QRIS Manual */
          <div className="space-y-3">
            <Alert
              variant="info"
              title={values.paymentMethod === 'qris_manual' ? 'QRIS Manual' : 'Transfer Bank Manual'}
            >
              {values.paymentMethod === 'qris_manual'
                ? 'Tunjukkan kode QRIS toko ke pembeli. Periksa bukti pembayaran berhasil di ponsel pembeli atau notifikasi toko sebelum menandai lunas.'
                : 'Minta pembeli mentransfer sesuai nominal pas ke rekening toko, lalu periksa bukti transfer sebelum menandai lunas.'}
            </Alert>

            <form.Field name="reference">
              {(field) => (
                <TextInput
                  label="Catatan / Referensi Bukti (Opsional)"
                  placeholder={
                    values.paymentMethod === 'qris_manual'
                      ? 'Contoh: Nama akun / 4 digit terakhir referensi QRIS'
                      : 'Contoh: BCA a.n. Budi / referensi transfer'
                  }
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </form.Field>

            <form.Field name="proofChecked">
              {(field) => {
                const proofError = getFieldError(field.state.meta.errors);
                return (
                  <div>
                    <label
                      className={`flex items-start gap-3 rounded-box border p-3.5 cursor-pointer ${
                        proofError
                          ? 'border-error bg-error/5'
                          : 'border-base-300 bg-base-200/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="checkbox checkbox-primary mt-0.5 shrink-0"
                        checked={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.checked)}
                      />
                      <span className="text-sm leading-snug text-base-content">
                        Saya sudah memeriksa bukti pembayaran{' '}
                        <strong>
                          {values.paymentMethod === 'qris_manual' ? 'QRIS' : 'transfer bank'}
                        </strong>{' '}
                        dan nominal <strong className="font-money">{formatRupiah(grandTotal)}</strong>{' '}
                        sudah sesuai.
                      </span>
                    </label>
                    {proofError && (
                      <p className="mt-1 text-xs text-error" role="alert">
                        {proofError}
                      </p>
                    )}
                  </div>
                );
              }}
            </form.Field>
          </div>
        )}
      </div>
    </FormModal>
  );
}
