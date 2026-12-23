import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import {
  Alert,
  FormModal,
  MoneyText,
  TextInput,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { softDeleteCustomerCredit } from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { CustomerCreditRecord } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { u } from '@/styles/utilities';
import {
  deleteCreditSchema,
  type DeleteCreditFormValues,
} from './customer-credit.schemas';

export interface DeleteCreditModalProps {
  open: boolean;
  onClose: () => void;
  credit: CustomerCreditRecord | null;
  onDeleted?: (deletedCreditId: string) => void;
}

const EMPTY_DELETE: DeleteCreditFormValues = {
  reason: '',
};

export function DeleteCreditModal({
  open,
  onClose,
  credit,
  onDeleted,
}: DeleteCreditModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: EMPTY_DELETE,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: deleteCreditSchema },
    onSubmit: async ({ value }) => {
      if (!credit) return;
      setFormError(null);
      try {
        await softDeleteCustomerCredit(
          credit.id,
          {
            reason: value.reason.trim(),
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Utang dihapus dan tercatat di audit log.', 'success');
        onDeleted?.(credit.id);
        form.reset(EMPTY_DELETE);
        onClose();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal menghapus utang.');
      }
    },
  });

  const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (open) {
      setFormError(null);
      form.reset(EMPTY_DELETE);
    }
  }, [open, credit?.id, form]);

  return (
    <FormModal
      open={open && credit !== null}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Hapus Utang Pelanggan?"
      description="Utang akan dihapus dari daftar aktif (soft delete). Riwayat pembayaran tetap tersimpan dan penghapusan tercatat di audit log."
      submitLabel="Hapus Utang"
      submitVariant="error"
      submitting={isSubmitting}
    >
      {credit && (
        <div data-sx="space-y-3">
          <div
            {...stylex.props(
              u.rounded_box,
              u.border,
              u.border_base_300,
              u.bg_base_200_40,
              u.p_3,
            )}
            data-sx="space-y-1"
          >
            <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
              {credit.customer_name_snapshot}
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Pokok <MoneyText amount={credit.principal_amount} /> · Sisa{' '}
              <MoneyText
                amount={credit.outstanding_amount}
                className={[u.font_semibold, u.text_base_content]}
              />
            </p>
          </div>

          {formError && <Alert variant="error">{formError}</Alert>}

          <form.Field name="reason">
            {(field) => (
              <TextInput
                label="Alasan Menghapus Utang"
                required
                requiredMark
                placeholder="Contoh: Pencatatan ganda / salah pelanggan"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                helperText="Minimal 3 karakter, akan tersimpan di audit log."
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
        </div>
      )}
    </FormModal>
  );
}
