import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { z } from 'zod';
import {
  Alert,
  Calendar,
  FormModal,
  NumberInput,
  Select,
  TextInput,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { ACCOUNT_CHART } from '@/lib/accounting';
import { getPosDatabase } from '@/lib/db/database';
import { createJournalEntry } from '@/lib/db/journal.repo';
import {
  getFieldError,
  integerFieldSchema,
  toIntegerOrDefault,
  type NumberFieldValue,
} from '@/lib/form';
import { getLocalDateKey } from './reports.logic';

const manualJournalSchema = z
  .object({
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal jurnal tidak valid.'),
    debitAccount: z.string().min(1, 'Akun debit wajib dipilih.'),
    creditAccount: z.string().min(1, 'Akun kredit wajib dipilih.'),
    amount: integerFieldSchema({
      requiredMessage: 'Nominal jurnal wajib diisi.',
      integerMessage: 'Nominal jurnal harus bilangan bulat.',
    }).refine((val) => toIntegerOrDefault(val, 0) > 0, {
      message: 'Nominal jurnal harus lebih dari 0.',
    }),
    description: z
      .string()
      .trim()
      .min(3, 'Keterangan wajib diisi (minimal 3 karakter).')
      .max(400, 'Keterangan maksimal 400 karakter.'),
  })
  .refine((value) => value.debitAccount !== value.creditAccount, {
    message: 'Akun debit dan kredit tidak boleh sama.',
    path: ['creditAccount'],
  });

interface ManualJournalFormValues {
  entryDate: string;
  debitAccount: string;
  creditAccount: string;
  amount: NumberFieldValue;
  description: string;
}

function emptyValues(): ManualJournalFormValues {
  return {
    entryDate: getLocalDateKey(new Date()),
    debitAccount: 'operating_expense',
    creditAccount: 'cash',
    amount: '',
    description: '',
  };
}

export interface ManualJournalModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Modal jurnal manual Admin. Jurnal tersimpan append-only; koreksi
 * memakai tombol Batalkan (entri pembalik) lalu jurnal baru.
 */
export function ManualJournalModal({ open, onClose }: ManualJournalModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: emptyValues(),
    validationLogic: revalidateLogic(),
    validators: { onDynamic: manualJournalSchema },
    onSubmit: async ({ value }) => {
      setFormError(null);
      try {
        await createJournalEntry(
          {
            entryDate: value.entryDate,
            debitAccount: value.debitAccount,
            creditAccount: value.creditAccount,
            amount: toIntegerOrDefault(value.amount, 0),
            description: value.description,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Jurnal manual tercatat.', 'success');
        form.reset(emptyValues());
        onClose();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal mencatat jurnal manual.');
      }
    },
  });

  const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (open) {
      setFormError(null);
      form.reset(emptyValues());
    }
  }, [open, form]);

  const accountOptions = ACCOUNT_CHART.map((account) => ({
    value: account.code,
    label: `${account.number} · ${account.label}`,
  }));

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Tambah Jurnal Manual (Admin)"
      description="Untuk beban, modal awal, persediaan awal, dan penyesuaian lain. Jurnal tidak dapat diedit; pembatalan memakai entri pembalik."
      submitLabel="Catat Jurnal"
      submitting={isSubmitting}
    >
      <div data-sx="space-y-3">
        {formError && <Alert variant="error">{formError}</Alert>}

        <form.Field name="entryDate">
          {(field) => (
            <div>
              <p>Tanggal Jurnal</p>
              <Calendar
                value={field.state.value}
                onChange={(next) => field.handleChange(next)}
                todayKey={getLocalDateKey(new Date())}
                ariaLabel="Pilih tanggal jurnal"
              />
            </div>
          )}
        </form.Field>

        <form.Field name="debitAccount">
          {(field) => (
            <Select
              label="Akun Debit"
              required
              requiredMark
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              options={accountOptions}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>

        <form.Field name="creditAccount">
          {(field) => (
            <Select
              label="Akun Kredit"
              required
              requiredMark
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              options={accountOptions}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>

        <form.Field name="amount">
          {(field) => (
            <NumberInput
              label="Nominal"
              required
              requiredMark
              prefixText="Rp"
              min={1}
              value={field.state.value}
              onBlur={field.handleBlur}
              onValueChange={(next) => field.handleChange(next)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </form.Field>

        <form.Field name="description">
          {(field) => (
            <TextInput
              label="Keterangan"
              required
              requiredMark
              placeholder="Contoh: Bayar listrik bulan ini"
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
