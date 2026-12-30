import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { z } from 'zod';
import { Alert, FormModal, NumberInput, Select, TextInput, useToast } from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import type { PaymentMethod, SupplierPurchaseRecord, UserRole } from '@/lib/db/schema';
import { recordSupplierPayment } from '@/lib/db/suppliers.repo';
import {
  getFieldError,
  integerFieldSchema,
  toIntegerOrDefault,
  type NumberFieldValue,
} from '@/lib/form';

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Tunai' },
  { value: 'bank_transfer_manual', label: 'Transfer Bank (Manual)' },
  { value: 'qris_manual', label: 'QRIS (Manual)' },
];

const paymentFormSchema = z.object({
  purchaseId: z.string().min(1, 'Pilih pembelian yang belum lunas.'),
  amount: integerFieldSchema({
    requiredMessage: 'Nominal pembayaran wajib diisi.',
    min: 1,
    minMessage: 'Nominal pembayaran harus lebih dari 0.',
  }),
  paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  note: z.string().trim().max(400),
});

interface PaymentFormValues {
  purchaseId: string;
  amount: NumberFieldValue;
  paymentMethod: PaymentMethod;
  note: string;
}

const EMPTY_PAYMENT_FORM: PaymentFormValues = {
  purchaseId: '',
  amount: 0,
  paymentMethod: 'cash',
  note: '',
};

export interface SupplierPaymentModalProps {
  open: boolean;
  initialPurchase: SupplierPurchaseRecord | null;
  unsettledPurchases: SupplierPurchaseRecord[];
  onClose: () => void;
  actorRole?: UserRole;
  actorId?: string;
}

export function SupplierPaymentModal({
  open,
  initialPurchase,
  unsettledPurchases,
  onClose,
  actorRole,
  actorId,
}: SupplierPaymentModalProps) {
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [modalError, setModalError] = useState<string | null>(null);
  const [paymentDefaults, setPaymentDefaults] = useState<PaymentFormValues>(EMPTY_PAYMENT_FORM);

  const form = useForm({
    defaultValues: paymentDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: paymentFormSchema },
    onSubmit: async ({ value }) => {
      setModalError(null);
      try {
        await recordSupplierPayment(
          {
            purchaseId: value.purchaseId,
            amount: toIntegerOrDefault(value.amount, 0),
            paymentMethod: value.paymentMethod,
            note: value.note.trim() || null,
            actor_role: actorRole,
            actor_id: actorId,
          },
          db,
        );
        showToast('Pembayaran utang supplier tercatat.', 'success');
        setPaymentDefaults(EMPTY_PAYMENT_FORM);
        form.reset(EMPTY_PAYMENT_FORM);
        onClose();
      } catch (err) {
        setModalError(
          err instanceof Error ? err.message : 'Gagal mencatat pembayaran utang supplier.',
        );
      }
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);
  const paymentPurchaseId = useSelector(form.store, (s) => s.values.purchaseId);
  const selectedDebt = unsettledPurchases.find((purchase) => purchase.id === paymentPurchaseId);

  useEffect(() => {
    if (!open) return;
    setModalError(null);
    const nextDefaults: PaymentFormValues = initialPurchase
      ? {
          purchaseId: initialPurchase.id,
          amount: initialPurchase.outstanding_amount,
          paymentMethod: 'cash',
          note: '',
        }
      : EMPTY_PAYMENT_FORM;
    setPaymentDefaults(nextDefaults);
    form.reset(nextDefaults);
  }, [open, initialPurchase, form]);

  const handleClose = () => {
    setModalError(null);
    setPaymentDefaults(EMPTY_PAYMENT_FORM);
    form.reset(EMPTY_PAYMENT_FORM);
    onClose();
  };

  return (
    <FormModal
      open={open}
      onClose={handleClose}
      onSubmit={() => {
        void form.handleSubmit();
      }}
      title="Bayar Utang Supplier"
      description="Catat cicilan atau pelunasan pembelian supplier."
      size="md"
      submitLabel="Catat Pembayaran"
      submitting={submitting}
    >
      <div data-sx="space-y-3">
        {modalError && <Alert variant="error">{modalError}</Alert>}
        <form.Field name="purchaseId">
          {(field) => (
            <Select
              label="Pembelian Belum Lunas"
              required
              placeholder="Pilih pembelian"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
              options={unsettledPurchases.map((purchase) => ({
                value: purchase.id,
                label: `${purchase.supplier_name_snapshot} · ${purchase.purchase_date} · sisa Rp${purchase.outstanding_amount.toLocaleString('id-ID')}`,
              }))}
            />
          )}
        </form.Field>
        <form.Field name="amount">
          {(field) => (
            <NumberInput
              label="Nominal Pembayaran"
              helperText={
                selectedDebt
                  ? `Sisa utang pembelian ini Rp${selectedDebt.outstanding_amount.toLocaleString('id-ID')}; pembayaran melebihi sisa ditolak.`
                  : 'Pembayaran melebihi sisa utang ditolak.'
              }
              prefixText="Rp"
              value={field.state.value}
              onBlur={field.handleBlur}
              onValueChange={field.handleChange}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>
        <form.Field name="paymentMethod">
          {(field) => (
            <Select
              label="Metode Pembayaran"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value as PaymentMethod)}
              options={PAYMENT_METHOD_OPTIONS}
            />
          )}
        </form.Field>
        <form.Field name="note">
          {(field) => (
            <TextInput
              label="Catatan"
              placeholder="Contoh: Transfer BCA"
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
