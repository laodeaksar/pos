import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Pencil, Trash2 } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  Modal,
  MoneyText,
  NumberInput,
  Select,
  TextInput,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { recordCreditPayment, updateCreditDueDate } from '@/lib/db/credits.repo';
import { dueStatusLabel, evaluateDueStatus, formatDueDateId, isDueUrgent } from '@/lib/due-date';
import { getPosDatabase } from '@/lib/db/database';
import type {
  CreditPaymentRecord,
  CustomerCreditRecord,
  PaymentMethod,
} from '@/lib/db/schema';
import { formatDateTimeId } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { customerCreditDetailStyles as detailStyles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import {
  CREDIT_METHOD_LABELS,
  CREDIT_STATUS_BADGE_VARIANT,
  CREDIT_STATUS_LABELS,
  installmentSchema,
  type InstallmentFormValues,
} from './customer-credit.schemas';

export interface CustomerCreditDetailModalProps {
  open: boolean;
  onClose: () => void;
  credit: CustomerCreditRecord | null;
  payments: CreditPaymentRecord[];
  isAdmin: boolean;
  onRequestCorrect?: (credit: CustomerCreditRecord) => void;
  onRequestDelete?: (credit: CustomerCreditRecord) => void;
}

const EMPTY_INSTALLMENT: InstallmentFormValues = {
  amount: '',
  paymentMethod: 'cash',
  note: '',
};

export function CustomerCreditDetailModal({
  open,
  onClose,
  credit,
  payments,
  isAdmin,
  onRequestCorrect,
  onRequestDelete,
}: CustomerCreditDetailModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: EMPTY_INSTALLMENT,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: installmentSchema },
    onSubmit: async ({ value }) => {
      if (!credit) return;
      const numericAmount = toIntegerOrDefault(value.amount, 0);
      if (numericAmount > credit.outstanding_amount) {
        setFormError('Nominal cicilan tidak boleh melebihi sisa utang.');
        return;
      }
      setFormError(null);
      try {
        await recordCreditPayment(
          {
            creditId: credit.id,
            amount: numericAmount,
            paymentMethod: value.paymentMethod,
            note: value.note.trim() || undefined,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast(`Cicilan utang ${credit.customer_name_snapshot} tercatat.`, 'success');
        form.reset(EMPTY_INSTALLMENT);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal mencatat cicilan.');
      }
    },
  });

  const isSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (open) {
      setFormError(null);
      form.reset(EMPTY_INSTALLMENT);
    }
  }, [open, credit?.id, form]);

  const paidAmount = credit
    ? Math.max(0, credit.principal_amount - credit.outstanding_amount)
    : 0;

  return (
    <Modal
      open={open && credit !== null}
      onClose={onClose}
      size="lg"
      title={credit ? `Detail Utang · ${credit.customer_name_snapshot}` : 'Detail Utang'}
      description={
        credit
          ? `${credit.source === 'transaction' ? 'Dari transaksi kasir' : 'Utang manual Admin'} · ${formatDateTimeId(credit.created_at)}`
          : undefined
      }
      preventClose={isSubmitting}
      footer={
        <div {...stylex.props(detailStyles.footerRow)}>
          <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
            {isAdmin && credit && onRequestCorrect && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Pencil {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                onClick={() => onRequestCorrect(credit)}
                disabled={isSubmitting}
              >
                Koreksi Pokok
              </Button>
            )}
            {isAdmin && credit && onRequestDelete && (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 {...stylex.props(u.size_3_5, u.text_error)} aria-hidden="true" />}
                onClick={() => onRequestDelete(credit)}
                disabled={isSubmitting}
              >
                Hapus
              </Button>
            )}
          </div>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Tutup
          </Button>
        </div>
      }
    >
      {credit && (
        <div data-sx="space-y-4">
          <div {...stylex.props(detailStyles.summaryGrid)}>
            <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_40, u.p_3)}>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Pokok Utang</p>
              <MoneyText
                amount={credit.principal_amount}
                className={[u.text_base, u.font_bold, u.text_base_content, u.mt_0_5, u.block]}
              />
            </div>
            <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_40, u.p_3)}>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Sudah Dibayar</p>
              <MoneyText
                amount={paidAmount}
                className={[u.text_base, u.font_bold, u.text_success, u.mt_0_5, u.block]}
              />
            </div>
            <div
              {...stylex.props(
                u.rounded_box,
                u.border_default,
                u.bg_base_200_40,
                u.p_3,
                detailStyles.fullSpanOnMobile,
              )}
            >
              <div {...stylex.props(u.flex_between, u.gap_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Sisa Utang</p>
                <Badge variant={CREDIT_STATUS_BADGE_VARIANT[credit.status]} size="xs">
                  {CREDIT_STATUS_LABELS[credit.status]}
                </Badge>
              </div>
              <MoneyText
                amount={credit.outstanding_amount}
                className={[
                  u.text_base,
                  u.font_bold,
                  credit.outstanding_amount <= 0
                    ? u.text_success
                    : isDueUrgent(
                          evaluateDueStatus({
                            dueDate: credit.due_date,
                            outstandingAmount: credit.outstanding_amount,
                          }).status,
                        )
                      ? u.text_warning
                      : u.text_base_content,
                  u.mt_0_5,
                  u.block,
                ]}
              />
            </div>
          </div>

          {credit.note && (
            <p {...stylex.props(u.text_xs, u.text_base_content_75)}>
              Catatan: <strong {...stylex.props(u.text_base_content)}>{credit.note}</strong>
            </p>
          )}

          {formError && <Alert variant="error">{formError}</Alert>}

          {credit.outstanding_amount > 0 && (
            <div data-sx="space-y-1">
              <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>
                Jatuh Tempo
                {credit.due_date
                  ? ` · ${formatDueDateId(credit.due_date)} (${dueStatusLabel(
                      evaluateDueStatus({
                        dueDate: credit.due_date,
                        outstandingAmount: credit.outstanding_amount,
                      }).status,
                      evaluateDueStatus({
                        dueDate: credit.due_date,
                        outstandingAmount: credit.outstanding_amount,
                      }).days,
                    )})`
                  : ' · belum diatur'}
              </p>
              {isAdmin && (
                <Calendar
                  value={credit.due_date ?? new Date().toISOString().slice(0, 10)}
                  ariaLabel="Ubah jatuh tempo utang"
                  onChange={(next) => {
                    void updateCreditDueDate(
                      {
                        creditId: credit.id,
                        dueDate: next,
                        actor_role: user?.role,
                        actor_id: user?.id,
                      },
                      db,
                    )
                      .then(() => showToast('Jatuh tempo utang diperbarui.', 'success'))
                      .catch((err: unknown) =>
                        showToast(
                          err instanceof Error ? err.message : 'Gagal mengubah jatuh tempo.',
                          'error',
                        ),
                      );
                  }}
                />
              )}
            </div>
          )}

          {credit.outstanding_amount > 0 && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
              }}
              noValidate
              {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_3_5)}
              data-sx="space-y-3"
            >
              <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                <h3 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                  Catat Pembayaran Cicilan
                </h3>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFormError(null);
                    form.setFieldValue('amount', credit.outstanding_amount);
                  }}
                >
                  Lunasi Penuh
                </Button>
              </div>

              <form.Field name="amount">
                {(field) => (
                  <NumberInput
                    label="Nominal Cicilan"
                    required
                    prefixText="Rp"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onValueChange={(val) => {
                      setFormError(null);
                      field.handleChange(val);
                    }}
                    helperText="Tidak boleh melebihi sisa utang."
                    error={getFieldError(field.state.meta.errors)}
                  />
                )}
              </form.Field>

              <form.Field name="paymentMethod">
                {(field) => (
                  <Select
                    label="Metode Pembayaran"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value as PaymentMethod)}
                    options={[
                      { value: 'cash', label: 'Tunai' },
                      { value: 'bank_transfer_manual', label: 'Transfer Manual' },
                      { value: 'qris_manual', label: 'QRIS Manual' },
                    ]}
                  />
                )}
              </form.Field>

              <form.Field name="note">
                {(field) => (
                  <TextInput
                    label="Catatan"
                    placeholder="Mis. titip bayar di kasir pagi"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    error={getFieldError(field.state.meta.errors)}
                  />
                )}
              </form.Field>

              <div {...stylex.props(u.flex, u.justify_end)}>
                <Button type="submit" variant="primary" loading={isSubmitting}>
                  Catat Cicilan
                </Button>
              </div>
            </form>
          )}

          <div data-sx="space-y-2">
            <h3 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
              Riwayat Pembayaran ({payments.length})
            </h3>
            {payments.length === 0 ? (
              <p {...stylex.props(u.text_sm, u.text_base_content_65, u.py_2)}>
                Belum ada pembayaran cicilan tercatat.
              </p>
            ) : (
              <div
                {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.px_3_5)}
                data-sx="divide-y divide-base-300"
              >
                {payments.map((payment) => (
                  <div
                    key={payment.id}
                    {...stylex.props(
                      u.list_item_py_2_5_flush,
                      u.flex_between,
                      u.gap_3,
                    )}
                  >
                    <div {...stylex.props(u.min_w_0)}>
                      <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>
                        {payment.kind === 'installment'
                          ? `Cicilan ${payment.payment_method ? CREDIT_METHOD_LABELS[payment.payment_method] : ''}`
                          : 'Penyesuaian refund'}
                      </p>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        {formatDateTimeId(payment.created_at)}
                        {payment.note ? ` · ${payment.note}` : ''}
                        {payment.excess_amount > 0
                          ? ' · kelebihan refund dikembalikan tunai'
                          : ''}
                      </p>
                    </div>
                    <div {...stylex.props(u.text_right, u.shrink_0)}>
                      <MoneyText
                        amount={payment.amount}
                        className={[u.text_sm, u.font_semibold, u.text_success]}
                      />
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        Sisa <MoneyText amount={payment.outstanding_after} />
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
