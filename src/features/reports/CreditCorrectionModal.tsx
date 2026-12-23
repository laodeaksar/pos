import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import {
  Alert,
  FormModal,
  MoneyText,
  NumberInput,
  TextInput,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { correctCustomerCredit } from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { CustomerCreditRecord } from '@/lib/db/schema';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { u } from '@/styles/utilities';
import {
  correctionCreditSchema,
  type CorrectionCreditFormValues,
} from './customer-credit.schemas';

export interface CreditCorrectionModalProps {
  open: boolean;
  onClose: () => void;
  credit: CustomerCreditRecord | null;
}

export function CreditCorrectionModal({
  open,
  onClose,
  credit,
}: CreditCorrectionModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [formError, setFormError] = useState<string | null>(null);

  const defaultValues = useMemo<CorrectionCreditFormValues>(
    () => ({
      principalAmount: credit ? credit.principal_amount : '',
      reason: '',
    }),
    [credit],
  );

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: correctionCreditSchema },
    onSubmit: async ({ value }) => {
      if (!credit) return;
      setFormError(null);
      try {
        await correctCustomerCredit(
          {
            creditId: credit.id,
            principalAmount: toIntegerOrDefault(value.principalAmount, 0),
            reason: value.reason.trim(),
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Koreksi pokok utang tercatat.', 'success');
        onClose();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal mengoreksi utang.');
      }
    },
  });

  const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (open) {
      setFormError(null);
      form.reset(defaultValues);
    }
  }, [open, defaultValues, form]);

  const paidAmount = credit
    ? Math.max(0, credit.principal_amount - credit.outstanding_amount)
    : 0;

  return (
    <FormModal
      open={open && credit !== null}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Koreksi Pokok Utang (Admin)"
      description={
        credit
          ? `Ubah pokok utang ${credit.customer_name_snapshot}. Sisa dihitung ulang otomatis dari pembayaran yang sudah tercatat.`
          : undefined
      }
      submitLabel="Simpan Koreksi"
      submitting={isSubmitting}
    >
      {credit && (
        <div data-sx="space-y-3">
          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_2,
              u.gap_2,
              u.rounded_box,
              u.border,
              u.border_base_300,
              u.bg_base_200_40,
              u.p_3,
            )}
          >
            <div>
              <p {...stylex.props(u.text_11px, u.text_base_content_60)}>Pokok Saat Ini</p>
              <MoneyText
                amount={credit.principal_amount}
                className={[u.text_sm, u.font_bold, u.text_base_content]}
              />
            </div>
            <div>
              <p {...stylex.props(u.text_11px, u.text_base_content_60)}>Sudah Terbayar</p>
              <MoneyText
                amount={paidAmount}
                className={[u.text_sm, u.font_bold, u.text_success]}
              />
            </div>
          </div>

          {formError && <Alert variant="error">{formError}</Alert>}

          <form.Field name="principalAmount">
            {(field) => (
              <NumberInput
                label="Pokok Utang Hasil Koreksi"
                required
                requiredMark
                prefixText="Rp"
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                helperText="Tidak boleh lebih kecil dari total pembayaran yang sudah tercatat."
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>

          <form.Field name="reason">
            {(field) => (
              <TextInput
                label="Alasan Koreksi"
                required
                requiredMark
                placeholder="Contoh: Salah input nominal awal"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
        </div>
      )}
    </FormModal>
  );
}
