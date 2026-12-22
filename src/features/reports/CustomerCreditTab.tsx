import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useLiveQuery } from 'dexie-react-hooks';
import { HandCoins, History, Pencil, Trash2 } from 'lucide-react';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  LoadingState,
  MoneyText,
  NumberInput,
  Select,
  TextInput,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { buildCreditReportSummary } from '@/lib/customer-credit';
import {
  correctCustomerCredit,
  createManualCredit,
  listAllCreditPayments,
  listCreditCustomers,
  listCustomerCredits,
  recordCreditPayment,
  softDeleteCustomerCredit,
} from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import type {
  CustomerCreditRecord,
  CustomerCreditStatus,
  PaymentMethod,
} from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { getFieldError, integerFieldSchema, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import { u } from '@/styles/utilities';

const STATUS_LABELS: Record<CustomerCreditStatus, string> = {
  unpaid: 'Belum dibayar',
  partially_paid: 'Dibayar sebagian',
  settled: 'Lunas',
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  bank_transfer_manual: 'Transfer Manual',
  qris_manual: 'QRIS Manual',
};

const installmentSchema = z.object({
  amount: integerFieldSchema({
    requiredMessage: 'Nominal cicilan wajib diisi.',
    integerMessage: 'Nominal cicilan harus bilangan bulat.',
  }),
  paymentMethod: z.enum(['cash', 'bank_transfer_manual', 'qris_manual']),
  note: z.string().trim().max(200),
});

const manualSchema = z
  .object({
    customerId: z.string(),
    newName: z.string().trim().max(120),
    newPhone: z.string().trim().max(20),
    amount: integerFieldSchema({
      requiredMessage: 'Nominal utang wajib diisi.',
      integerMessage: 'Nominal utang harus bilangan bulat.',
    }),
    note: z.string().trim().max(200),
  })
  .superRefine((data, ctx) => {
    if (!data.customerId) {
      ctx.addIssue({
        code: 'custom',
        path: ['customerId'],
        message: 'Pilih pelanggan atau buat pelanggan baru.',
      });
    }
    if (data.customerId === '__new' && data.newName.length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['newName'],
        message: 'Nama pelanggan baru minimal 2 karakter.',
      });
    }
    if (
      data.customerId === '__new' &&
      data.newPhone !== '' &&
      !/^[0-9+\-\s()]{6,20}$/.test(data.newPhone)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPhone'],
        message: 'Nomor telepon pelanggan tidak valid.',
      });
    }
  });

const correctionSchema = z.object({
  principalAmount: integerFieldSchema({
    requiredMessage: 'Pokok utang hasil koreksi wajib diisi.',
    integerMessage: 'Pokok utang harus bilangan bulat.',
  }),
  reason: z.string().trim().min(3, 'Alasan koreksi wajib diisi (minimal 3 karakter).').max(200),
});

interface InstallmentValues {
  amount: NumberFieldValue;
  paymentMethod: PaymentMethod;
  note: string;
}

interface ManualValues {
  customerId: string;
  newName: string;
  newPhone: string;
  amount: NumberFieldValue;
  note: string;
}

interface CorrectionValues {
  principalAmount: NumberFieldValue;
  reason: string;
}

/**
 * Laporan + daftar Utang Pelanggan (tab Laporan > Utang Pelanggan, hanya
 * dirender saat saklar fitur aktif). Terpisah dari laporan penjualan:
 * total sisa, per pelanggan, lunas/belum, riwayat pembayaran cicilan.
 * Kasir boleh mencatat cicilan; utang manual/koreksi/hapus khusus Admin.
 */
export function CustomerCreditTab() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();
  const [selectedCreditId, setSelectedCreditId] = useState<string | null>(null);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const data = useLiveQuery(async () => {
    const [credits, customers, payments] = await Promise.all([
      listCustomerCredits({}, db),
      listCreditCustomers({ includeInactive: true }, db),
      listAllCreditPayments(db),
    ]);
    return { credits, customers, payments };
  }, []);

  const summary = useMemo(
    () => (data ? buildCreditReportSummary(data.credits) : null),
    [data],
  );
  const selectedCredit = data?.credits.find((credit) => credit.id === selectedCreditId) ?? null;
  const selectedPayments = useMemo(
    () =>
      selectedCredit
        ? (data?.payments.filter((payment) => payment.credit_id === selectedCredit.id) ?? [])
        : [],
    [data, selectedCredit],
  );

  const installmentForm = useForm({
    defaultValues: { amount: '', paymentMethod: 'cash', note: '' } as InstallmentValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: installmentSchema },
    onSubmit: async ({ value }) => {
      if (!selectedCredit) return;
      setError(null);
      try {
        await recordCreditPayment(
          {
            creditId: selectedCredit.id,
            amount: toIntegerOrDefault(value.amount, 0),
            paymentMethod: value.paymentMethod,
            note: value.note.trim() || undefined,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast(`Cicilan utang ${selectedCredit.customer_name_snapshot} tercatat.`, 'success');
        installmentForm.reset({ amount: '', paymentMethod: 'cash', note: '' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mencatat cicilan.');
      }
    },
  });
  const installmentSubmitting = useSelector(installmentForm.store, (s) => s.isSubmitting);

  const manualForm = useForm({
    defaultValues: {
      customerId: '',
      newName: '',
      newPhone: '',
      amount: '',
      note: '',
    } as ManualValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: manualSchema },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        await createManualCredit(
          {
            customerId: value.customerId === '__new' ? null : value.customerId,
            newCustomer:
              value.customerId === '__new'
                ? { name: value.newName.trim(), phone: value.newPhone.trim() || null }
                : null,
            amount: toIntegerOrDefault(value.amount, 0),
            note: value.note.trim() || undefined,
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Utang manual tercatat.', 'success');
        manualForm.reset({ customerId: '', newName: '', newPhone: '', amount: '', note: '' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mencatat utang manual.');
      }
    },
  });
  const manualSubmitting = useSelector(manualForm.store, (s) => s.isSubmitting);
  const manualCustomerId = useSelector(manualForm.store, (s) => s.values.customerId);

  const correctionForm = useForm({
    defaultValues: { principalAmount: '', reason: '' } as CorrectionValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: correctionSchema },
    onSubmit: async ({ value }) => {
      if (!correctingId) return;
      setError(null);
      try {
        await correctCustomerCredit(
          {
            creditId: correctingId,
            principalAmount: toIntegerOrDefault(value.principalAmount, 0),
            reason: value.reason.trim(),
            actor_role: user?.role,
            actor_id: user?.id,
          },
          db,
        );
        showToast('Koreksi utang tercatat.', 'success');
        setCorrectingId(null);
        correctionForm.reset({ principalAmount: '', reason: '' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengoreksi utang.');
      }
    },
  });
  const correctionSubmitting = useSelector(correctionForm.store, (s) => s.isSubmitting);

  if (!data || !summary) {
    return <LoadingState label="Memuat data utang pelanggan dari database lokal..." />;
  }

  const handleDelete = async (credit: CustomerCreditRecord) => {
    const reason = deleteReason.trim();
    if (reason.length < 3) {
      setError('Isi alasan menghapus utang (minimal 3 karakter) pada panel detail utang.');
      setSelectedCreditId(credit.id);
      return;
    }
    const confirmed = await confirm({
      title: 'Hapus Utang Pelanggan?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Utang {credit.customer_name_snapshot} akan dihapus dari daftar (soft delete).
          Riwayat pembayaran tetap tersimpan dan penghapusan tercatat di audit log.
        </p>
      ),
      confirmLabel: 'Hapus Utang',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;
    setError(null);
    try {
      await softDeleteCustomerCredit(
        credit.id,
        { reason, actor_role: user?.role, actor_id: user?.id },
        db,
      );
      showToast('Utang dihapus dan tercatat di audit log.', 'success');
      setDeleteReason('');
      if (selectedCreditId === credit.id) setSelectedCreditId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus utang.');
    }
  };

  return (
    <div data-sx="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}

      <div {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total Sisa Utang</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.font_bold, u.text_warning)}>
            <MoneyText amount={summary.totalOutstanding} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>
            dari pokok <MoneyText amount={summary.totalPrincipal} />
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Belum Lunas</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums)}>
            {formatNumberId(summary.unsettledCount)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>catatan utang</p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Sudah Lunas</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_success)}>
            {formatNumberId(summary.settledCount)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>catatan utang</p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Pelanggan Berutang</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums)}>
            {formatNumberId(summary.perCustomer.filter((row) => row.outstandingTotal > 0).length)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_11px, u.text_base_content_60)}>masih punya sisa</p>
        </div>
      </div>

      <Card
        title="Sisa Utang per Pelanggan"
        subtitle="Laporan utang terpisah dari laporan penjualan."
      >
        {summary.perCustomer.length === 0 ? (
          <p {...stylex.props(u.text_sm, u.text_base_content_65, u.py_4, u.text_center)}>
            Belum ada utang pelanggan tercatat.
          </p>
        ) : (
          <div data-sx="divide-y divide-base-300">
            {summary.perCustomer.map((row) => (
              <div
                key={row.customerId}
                {...stylex.props(u.list_item_py_3_flush, u.flex, u.items_center, u.justify_between, u.gap_3)}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.text_sm, u.font_semibold, u.truncate)}>{row.customerName}</p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    {row.unsettledCount} belum lunas · {row.settledCount} lunas
                  </p>
                </div>
                <MoneyText
                  amount={row.outstandingTotal}
                  className={[u.text_base, u.font_bold, u.shrink_0]}
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      {isAdmin && (
        <Card
          title="Catat Utang Manual (Admin)"
          subtitle="Utang tanpa transaksi penjualan hanya dapat dicatat Admin."
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void manualForm.handleSubmit();
            }}
            data-sx="space-y-3"
          >
            <manualForm.Field name="customerId">
              {(field) => (
                <Select
                  label="Pelanggan"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  options={[
                    { value: '', label: 'Pilih pelanggan' },
                    ...data.customers
                      .filter((customer) => customer.deleted_at === null && customer.is_active)
                      .map((customer) => ({
                        value: customer.id,
                        label: customer.phone
                          ? `${customer.name} · ${customer.phone}`
                          : customer.name,
                      })),
                    { value: '__new', label: '+ Pelanggan baru' },
                  ]}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </manualForm.Field>
            {manualCustomerId === '__new' && (
              <>
                <manualForm.Field name="newName">
                  {(field) => (
                    <TextInput
                      label="Nama Pelanggan Baru"
                      required
                      requiredMark
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      error={getFieldError(field.state.meta.errors)}
                    />
                  )}
                </manualForm.Field>
                <manualForm.Field name="newPhone">
                  {(field) => (
                    <TextInput
                      label="Telepon (Opsional)"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      error={getFieldError(field.state.meta.errors)}
                    />
                  )}
                </manualForm.Field>
              </>
            )}
            <manualForm.Field name="amount">
              {(field) => (
                <NumberInput
                  label="Nominal Utang"
                  required
                  requiredMark
                  prefixText="Rp"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </manualForm.Field>
            <manualForm.Field name="note">
              {(field) => (
                <TextInput
                  label="Catatan (Opsional)"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </manualForm.Field>
            <Button type="submit" variant="primary" disabled={manualSubmitting}>
              Catat Utang Manual
            </Button>
          </form>
        </Card>
      )}

      <Card title="Daftar Utang" subtitle="Pilih utang untuk melihat riwayat dan mencatat cicilan.">
        {data.credits.length === 0 ? (
          <EmptyState
            icon={<HandCoins {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
            title="Belum ada utang pelanggan"
            description="Utang muncul dari transaksi bayar sebagian di Kasir atau catatan manual Admin."
          />
        ) : (
          <div data-sx="divide-y divide-base-300">
            {data.credits.map((credit) => (
              <div
                key={credit.id}
                {...stylex.props(u.list_item_py_3_flush, u.flex, u.items_center, u.justify_between, u.gap_3)}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.text_sm, u.font_semibold, u.truncate)}>
                    {credit.customer_name_snapshot}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    {credit.source === 'transaction' ? 'Dari transaksi' : 'Manual Admin'} ·{' '}
                    {formatDateTimeId(credit.created_at)} · Pokok{' '}
                    <MoneyText amount={credit.principal_amount} />
                  </p>
                  <Badge
                    variant={credit.status === 'settled' ? 'success' : 'warning'}
                    size="sm"
                  >
                    {STATUS_LABELS[credit.status]}
                  </Badge>
                </div>
                <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.shrink_0)}>
                  <div {...stylex.props(u.text_right)}>
                    <p {...stylex.props(u.text_11px, u.text_base_content_60)}>Sisa</p>
                    <MoneyText amount={credit.outstanding_amount} className={[u.font_bold]} />
                  </div>
                  <IconButton
                    label={`Riwayat utang ${credit.customer_name_snapshot}`}
                    icon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                    onClick={() =>
                      setSelectedCreditId(selectedCreditId === credit.id ? null : credit.id)
                    }
                  />
                  {isAdmin && (
                    <>
                      <IconButton
                        label={`Koreksi utang ${credit.customer_name_snapshot}`}
                        icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                        onClick={() => {
                          setSelectedCreditId(credit.id);
                          setCorrectingId(credit.id);
                          correctionForm.reset({
                            principalAmount: credit.principal_amount,
                            reason: '',
                          });
                        }}
                      />
                      <IconButton
                        label={`Hapus utang ${credit.customer_name_snapshot}`}
                        icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                        onClick={() => void handleDelete(credit)}
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {selectedCredit && (
        <Card
          title={`Utang ${selectedCredit.customer_name_snapshot}`}
          subtitle={`Pokok ${formatNumberId(selectedCredit.principal_amount)} · sisa ${formatNumberId(selectedCredit.outstanding_amount)} · ${STATUS_LABELS[selectedCredit.status]}${selectedCredit.note ? ` · ${selectedCredit.note}` : ''}`}
        >
          <div data-sx="space-y-4">
            <div>
              <h3 {...stylex.props(u.text_sm, u.font_semibold)}>Riwayat Pembayaran</h3>
              {selectedPayments.length === 0 ? (
                <p {...stylex.props(u.text_sm, u.text_base_content_65)}>
                  Belum ada pembayaran cicilan tercatat.
                </p>
              ) : (
                <div data-sx="divide-y divide-base-300">
                  {selectedPayments.map((payment) => (
                    <div
                      key={payment.id}
                      {...stylex.props(u.list_item_py_2_5_flush, u.flex, u.items_center, u.justify_between, u.gap_3)}
                    >
                      <div {...stylex.props(u.min_w_0)}>
                        <p {...stylex.props(u.text_sm, u.font_medium)}>
                          {payment.kind === 'installment'
                            ? `Cicilan ${payment.payment_method ? METHOD_LABELS[payment.payment_method] : ''}`
                            : 'Penyesuaian refund'}
                        </p>
                        <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                          {formatDateTimeId(payment.created_at)} · oleh {payment.actor_id}
                          {payment.note ? ` · ${payment.note}` : ''}
                          {payment.excess_amount > 0
                            ? ` · kelebihan refund dikembalikan tunai`
                            : ''}
                        </p>
                      </div>
                      <div {...stylex.props(u.text_right, u.shrink_0)}>
                        <MoneyText amount={payment.amount} className={[u.font_semibold]} />
                        <p {...stylex.props(u.text_11px, u.text_base_content_60)}>
                          Sisa <MoneyText amount={payment.outstanding_after} />
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedCredit.outstanding_amount > 0 && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void installmentForm.handleSubmit();
                }}
                data-sx="space-y-3"
              >
                <h3 {...stylex.props(u.text_sm, u.font_semibold)}>Catat Pembayaran Cicilan</h3>
                <installmentForm.Field name="amount">
                  {(field) => (
                    <NumberInput
                      label="Nominal Cicilan"
                      required
                      requiredMark
                      prefixText="Rp"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onValueChange={field.handleChange}
                      helperText={`Tidak boleh melebihi sisa utang.`}
                      error={getFieldError(field.state.meta.errors)}
                    />
                  )}
                </installmentForm.Field>
                <installmentForm.Field name="paymentMethod">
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
                </installmentForm.Field>
                <installmentForm.Field name="note">
                  {(field) => (
                    <TextInput
                      label="Catatan (Opsional)"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      error={getFieldError(field.state.meta.errors)}
                    />
                  )}
                </installmentForm.Field>
                <Button type="submit" variant="primary" disabled={installmentSubmitting}>
                  Catat Cicilan
                </Button>
              </form>
            )}

            {isAdmin && correctingId === selectedCredit.id && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void correctionForm.handleSubmit();
                }}
                data-sx="space-y-3"
              >
                <h3 {...stylex.props(u.text_sm, u.font_semibold)}>Koreksi Utang (Admin)</h3>
                <correctionForm.Field name="principalAmount">
                  {(field) => (
                    <NumberInput
                      label="Pokok Utang Hasil Koreksi"
                      required
                      requiredMark
                      prefixText="Rp"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onValueChange={field.handleChange}
                      helperText="Sisa dihitung ulang dari pembayaran yang sudah tercatat."
                      error={getFieldError(field.state.meta.errors)}
                    />
                  )}
                </correctionForm.Field>
                <correctionForm.Field name="reason">
                  {(field) => (
                    <TextInput
                      label="Alasan Koreksi"
                      required
                      requiredMark
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      error={getFieldError(field.state.meta.errors)}
                    />
                  )}
                </correctionForm.Field>
                <div {...stylex.props(u.flex, u.gap_2)}>
                  <Button type="submit" variant="primary" disabled={correctionSubmitting}>
                    Simpan Koreksi
                  </Button>
                  <Button variant="ghost" onClick={() => setCorrectingId(null)}>
                    Batal
                  </Button>
                </div>
              </form>
            )}

            {isAdmin && (
              <div data-sx="space-y-2">
                <TextInput
                  label="Alasan Menghapus Utang (Admin)"
                  placeholder="Wajib diisi sebelum menekan ikon hapus"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                />
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
