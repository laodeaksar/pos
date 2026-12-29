import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import {
  Alert,
  Calendar,
  FormModal,
  NumberInput,
  PhoneInput,
  Select,
  TextInput,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { createManualCredit } from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { CreditCustomerRecord } from '@/lib/db/schema';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { formatPhoneDisplay } from '@/lib/phone';
import { defaultCreditDueDate, formatDueDateId } from '@/lib/due-date';
import {
  manualCreditSchema,
  type ManualCreditFormValues,
} from './customer-credit.schemas';

export interface ManualCreditModalProps {
  open: boolean;
  onClose: () => void;
  customers: CreditCustomerRecord[];
}

const EMPTY_MANUAL: ManualCreditFormValues = {
  customerId: '',
  newName: '',
  newPhone: '',
  amount: '',
  dueDate: defaultCreditDueDate(),
  note: '',
};

export function ManualCreditModal({
  open,
  onClose,
  customers,
}: ManualCreditModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: EMPTY_MANUAL,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: manualCreditSchema },
    onSubmit: async ({ value }) => {
      setFormError(null);
      try {
        await createManualCredit(
          {
            customerId: value.customerId === '__new' ? null : value.customerId,
            newCustomer:
              value.customerId === '__new'
                ? { name: value.newName.trim(), phone: value.newPhone.trim() || null }
                : null,
            amount: toIntegerOrDefault(value.amount, 0),
            dueDate: value.dueDate,
            note: value.note.trim() || undefined,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Utang manual tercatat.', 'success');
        form.reset(EMPTY_MANUAL);
        onClose();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal mencatat utang manual.');
      }
    },
  });

  const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);
  const selectedCustomerId = useSelector(form.store, (s) => s.values.customerId);

  useEffect(() => {
    if (open) {
      setFormError(null);
      form.reset(EMPTY_MANUAL);
    }
  }, [open, form]);

  const activeCustomers = customers.filter(
    (customer) => customer.deleted_at === null && customer.is_active,
  );

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Catat Utang Manual (Admin)"
      description="Utang tanpa transaksi penjualan hanya dapat dicatat oleh Admin."
      submitLabel="Catat Utang"
      submitting={isSubmitting}
    >
      <div data-sx="space-y-3">
        {formError && <Alert variant="error">{formError}</Alert>}

        <form.Field name="customerId">
          {(field) => (
            <Select
              label="Pelanggan"
              required
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              options={[
                { value: '', label: 'Pilih pelanggan' },
                ...activeCustomers.map((customer) => ({
                  value: customer.id,
                  label: customer.phone
                    ? `${customer.name} · ${formatPhoneDisplay(customer.phone)}`
                    : customer.name,
                })),
                { value: '__new', label: '+ Pelanggan baru' },
              ]}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>

        {selectedCustomerId === '__new' && (
          <>
            <form.Field name="newName">
              {(field) => (
                <TextInput
                  label="Nama Pelanggan Baru"
                  required
                  placeholder="Contoh: Ibu Sari"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </form.Field>
            <form.Field name="newPhone">
              {(field) => (
                <PhoneInput
                  label="Telepon"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </form.Field>
          </>
        )}

        <form.Field name="amount">
          {(field) => (
            <NumberInput
              label="Nominal Utang"
              required
              prefixText="Rp"
              value={field.state.value}
              onBlur={field.handleBlur}
              onValueChange={field.handleChange}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>

        <form.Field name="dueDate">
          {(field) => (
            <div data-sx="space-y-1">
              <span>Jatuh Tempo</span>
              <Calendar
                value={field.state.value}
                onChange={field.handleChange}
                ariaLabel="Pilih jatuh tempo utang"
              />
              <span>{formatDueDateId(field.state.value)} (bawaan 7 hari)</span>
            </div>
          )}
        </form.Field>

        <form.Field name="note">
          {(field) => (
            <TextInput
              label="Catatan"
              placeholder="Mis. saldo utang lama sebelum pakai aplikasi"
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
