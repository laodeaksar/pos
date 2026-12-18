import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Minus, Plus, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  Alert,
  Button,
  FormModal,
  MoneyText,
  PasswordInput,
  TextInput,
  useConfirm,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { verifyAdminPin } from '@/lib/db/pin.repo';
import {
  computeRefundPreview,
  createOfflineRefund,
  type CreatedRefundResult,
} from '@/lib/db/refunds.repo';
import type {
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { getFieldError } from '@/lib/form';
import { refundFormSchema, type RefundFormValues } from './schemas';

export interface RefundModalProps {
  open: boolean;
  onClose: () => void;
  transaction: TransactionRecord | null;
  items: TransactionItemRecord[];
  existingRefunds: RefundRecord[];
  onRefunded: (result: CreatedRefundResult) => void;
}

export function RefundModal({
  open,
  onClose,
  transaction,
  items,
  existingRefunds,
  onRefunded,
}: RefundModalProps) {
  const confirm = useConfirm();
  const { user } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const initialQtyByItemId = useMemo(() => {
    const initial: Record<string, number> = {};
    const refundedMap = new Map<string, number>();
    for (const r of existingRefunds) {
      for (const ri of r.items ?? []) {
        refundedMap.set(
          ri.transaction_item_id,
          (refundedMap.get(ri.transaction_item_id) ?? 0) + ri.quantity,
        );
      }
    }
    for (const item of items) {
      const remaining = Math.max(0, item.quantity - (refundedMap.get(item.id) ?? 0));
      initial[item.id] = remaining;
    }
    return initial;
  }, [items, existingRefunds]);

  const defaultValues = useMemo<RefundFormValues>(
    () => ({
      qtyByItemId: initialQtyByItemId,
      reason: '',
      pin: '',
    }),
    [initialQtyByItemId],
  );

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: refundFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (!transaction) return;
      setSubmitError(null);

      const currentPreview = computeRefundPreview(
        transaction,
        items,
        existingRefunds,
        value.qtyByItemId,
      );

      if (currentPreview.requestedTotalQty <= 0) {
        setSubmitError('Pilih minimal 1 item barang yang akan direfund.');
        return;
      }

      try {
        const pinCheck = await verifyAdminPin(value.pin);
        if (!pinCheck.valid) {
          setSubmitError(pinCheck.message ?? 'PIN Admin tidak sesuai.');
          return;
        }

        const confirmed = await confirm({
          title: currentPreview.willBeFullRefund
            ? 'Proses Refund Penuh?'
            : 'Proses Refund Sebagian?',
          message: (
            <div className="space-y-1.5 text-sm text-base-content/80">
              <p>
                Transaksi <strong className="font-money">{transaction.receipt_number}</strong> akan
                dicatat refund sebesar{' '}
                <strong className="font-money text-error">
                  {formatRupiah(currentPreview.refundTotal)}
                </strong>{' '}
                ({currentPreview.requestedTotalQty} item).
              </p>
              <p>
                Stok barang yang dikembalikan otomatis bertambah kembali dan riwayat transaksi asli
                tetap tersimpan utuh.
              </p>
            </div>
          ),
          confirmLabel: 'Ya, Proses Refund',
          cancelLabel: 'Batal',
          confirmVariant: 'error',
        });

        if (!confirmed) return;

        const result = await createOfflineRefund({
          transactionId: transaction.id,
          items: currentPreview.items
            .filter((i) => i.requestedQty > 0)
            .map((i) => ({
              transactionItemId: i.transactionItemId,
              quantity: i.requestedQty,
            })),
          reason: value.reason.trim(),
          adminPinVerified: true,
          adminId: user?.id,
          actorRole: user?.role,
        });

        onRefunded(result);
        onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan refund lokal.');
      }
    },
  });

  const qtyByItemId = useSelector(form.store, (s) => s.values.qtyByItemId);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (!open || !transaction) return;
    setSubmitError(null);
    form.reset(defaultValues);
  }, [open, transaction, defaultValues, form]);

  const preview = useMemo(() => {
    if (!transaction) return null;
    return computeRefundPreview(transaction, items, existingRefunds, qtyByItemId);
  }, [transaction, items, existingRefunds, qtyByItemId]);

  if (!transaction || !preview) return null;

  const handleSetQty = (itemId: string, nextQty: number, maxQty: number) => {
    const safe = Math.max(0, Math.min(maxQty, Math.trunc(nextQty)));
    form.setFieldValue('qtyByItemId', {
      ...qtyByItemId,
      [itemId]: safe,
    });
  };

  const handleSelectAllRemaining = () => {
    const all: Record<string, number> = {};
    for (const item of preview.items) {
      all[item.transactionItemId] = item.remainingQty;
    }
    form.setFieldValue('qtyByItemId', all);
  };

  const handleClearSelection = () => {
    const empty: Record<string, number> = {};
    for (const item of preview.items) {
      empty[item.transactionItemId] = 0;
    }
    form.setFieldValue('qtyByItemId', empty);
  };

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Refund / Pembatalan Transaksi"
      description={`Struk ${transaction.receipt_number} · Hanya Admin dengan PIN dan alasan wajib.`}
      size="md"
      submitLabel={
        preview.requestedTotalQty > 0
          ? `Proses Refund (${formatRupiah(preview.refundTotal)})`
          : 'Proses Refund'
      }
      submitVariant="error"
      submitting={submitting}
      submitDisabled={submitting}
    >
      <div className="space-y-4">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <Alert variant="warning">
          Transaksi asli tidak dihapus. Refund dicatat sebagai koreksi terpisah dan stok barang yang
          dikembalikan otomatis bertambah kembali.
        </Alert>

        {/* Pilih item dan jumlah refund */}
        <form.Field name="qtyByItemId">
          {(field) => {
            const qtyError = getFieldError(field.state.meta.errors);
            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-base-content">
                    Pilih Barang yang Dikembalikan
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={handleClearSelection}
                      disabled={submitting}
                    >
                      Nolkan
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      leftIcon={<RotateCcw className="w-3 h-3" aria-hidden="true" />}
                      onClick={handleSelectAllRemaining}
                      disabled={submitting}
                    >
                      Semua Sisa
                    </Button>
                  </div>
                </div>

                <div
                  className={`divide-y divide-base-300 rounded-box border bg-base-100 ${
                    qtyError ? 'border-error' : 'border-base-300'
                  }`}
                >
                  {preview.items.map((item) => {
                    const disabledRow = item.remainingQty <= 0 || submitting;
                    return (
                      <div
                        key={item.transactionItemId}
                        className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-base-content truncate">
                            {item.productName}
                          </p>
                          <p className="text-xs text-base-content/65 font-money">
                            Terjual {item.soldQty}
                            {item.alreadyRefundedQty > 0
                              ? ` · Sudah direfund ${item.alreadyRefundedQty}`
                              : ''}
                            {` · Sisa ${item.remainingQty}`}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center gap-1 rounded-lg border border-base-300 bg-base-200/60 p-0.5">
                            <button
                              type="button"
                              aria-label={`Kurangi refund ${item.productName}`}
                              disabled={disabledRow || item.requestedQty <= 0}
                              onClick={() =>
                                handleSetQty(
                                  item.transactionItemId,
                                  item.requestedQty - 1,
                                  item.remainingQty,
                                )
                              }
                              className="btn btn-ghost btn-xs btn-square min-h-8 min-w-8"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="min-w-8 text-center text-sm font-bold font-money tabular-nums">
                              {item.requestedQty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah refund ${item.productName}`}
                              disabled={disabledRow || item.requestedQty >= item.remainingQty}
                              onClick={() =>
                                handleSetQty(
                                  item.transactionItemId,
                                  item.requestedQty + 1,
                                  item.remainingQty,
                                )
                              }
                              className="btn btn-ghost btn-xs btn-square min-h-8 min-w-8"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <div className="w-24 text-right">
                            <MoneyText
                              amount={item.refundAmount}
                              className={`text-sm font-semibold ${
                                item.requestedQty > 0 ? 'text-error' : 'text-base-content/45'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {qtyError && (
                  <p className="text-xs text-error" role="alert">
                    {qtyError}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        {/* Ringkasan nominal refund */}
        <div className="rounded-box border border-base-300 bg-base-200/50 p-3.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-base-content/70">
              {preview.willBeFullRefund ? 'Refund Penuh' : 'Refund Sebagian'} ·{' '}
              {preview.requestedTotalQty} item kembali ke stok
            </p>
            <p className="text-xs text-base-content/60">
              Maksimal dapat direfund: <MoneyText amount={preview.remainingRefundableTotal} />
            </p>
          </div>
          <MoneyText amount={preview.refundTotal} className="text-xl font-bold text-error" />
        </div>

        {/* Alasan wajib */}
        <form.Field name="reason">
          {(field) => (
            <TextInput
              label="Alasan Refund"
              required
              requiredMark
              minLength={3}
              validatorHint="Alasan refund wajib diisi minimal 3 karakter."
              placeholder="Contoh: Pembeli salah beli barang / kemasan rusak"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
              disabled={submitting}
            />
          )}
        </form.Field>

        {/* Verifikasi PIN Admin */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-base-content/75">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>Persetujuan Admin diperlukan untuk mencatat refund</span>
          </div>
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
                placeholder="Masukkan 4–8 digit PIN Admin"
                helperText="Masukkan PIN Admin yang dibuat saat penyiapan perangkat."
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8));
                  setSubmitError(null);
                }}
                error={getFieldError(field.state.meta.errors)}
                disabled={submitting}
              />
            )}
          </form.Field>
        </div>
      </div>
    </FormModal>
  );
}
