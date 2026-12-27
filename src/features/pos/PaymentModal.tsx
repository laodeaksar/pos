import * as stylex from '@stylexjs/stylex';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Banknote, Landmark, QrCode } from 'lucide-react';
import {
  Alert,
  Button,
  Checkbox,
  FormModal,
  MoneyText,
  NumberInput,
  PhoneInput,
  Select,
  TextInput,
} from '@/components/ui';
import type { CreditCustomerRecord, MemberRecord, PaymentMethod } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { buildQuickCashSuggestions } from '@/lib/money';
import { formatPhoneDisplay } from '@/lib/phone';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { createPaymentFormSchema, type PaymentFormValues } from './schemas';

const styles = stylex.create({
  methodSelected: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
    color: colors.primary,
    fontWeight: '600',
  },
  methodIdle: {
    borderTopColor: colors.base300,
    borderRightColor: colors.base300,
    borderBottomColor: colors.base300,
    borderLeftColor: colors.base300,
    backgroundColor: {
      default: colors.base100,
      ':hover': `color-mix(in oklab, ${colors.base200} 60%, transparent)`,
    },
    color: `color-mix(in oklab, ${colors.baseContent} 80%, transparent)`,
  },
});

export interface PaymentConfirmPayload {
  paymentMethod: PaymentMethod;
  amountReceived: number;
  paymentProofChecked: boolean;
  paymentReference: string;
  credit?: {
    customerId?: string | null;
    newCustomer?: { name: string; phone?: string | null } | null;
  } | null;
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
  /** Fitur Utang Pelanggan aktif: tampilkan mode bayar sebagian. */
  creditEnabled?: boolean;
  creditCustomers?: CreditCustomerRecord[];
  loyaltyEnabled?: boolean;
  members?: MemberRecord[];
  selectedMemberId?: string;
  selectedMember?: MemberRecord | null;
  pointsRedeemedInput?: number | '';
  maxRedeemable?: number;
  requestedPoints?: number;
  effectivePointsRedeemed?: number;
  pointsDiscountAmount?: number;
  pointsEarnedPreview?: number;
  onSelectMember?: (memberId: string) => void;
  onChangePointsRedeemed?: (value: number | '') => void;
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
  creditEnabled = false,
  creditCustomers = [],
  loyaltyEnabled = false,
  members = [],
  selectedMemberId = '',
  selectedMember = null,
  pointsRedeemedInput = 0,
  maxRedeemable = 0,
  requestedPoints = 0,
  effectivePointsRedeemed = 0,
  pointsDiscountAmount = 0,
  pointsEarnedPreview = 0,
  onSelectMember,
  onChangePointsRedeemed,
}: PaymentModalProps) {
  const schema = useMemo(() => createPaymentFormSchema(grandTotal), [grandTotal]);

  const defaultValues = useMemo<PaymentFormValues>(
    () => ({
      paymentMethod: 'cash',
      cashReceived: grandTotal,
      proofChecked: false,
      reference: '',
      creditMode: false,
      creditCustomerId: '',
      newCreditCustomerName: '',
      newCreditCustomerPhone: '',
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
      const creditMode = creditEnabled && value.creditMode;
      await onConfirmPayment({
        paymentMethod: value.paymentMethod,
        amountReceived:
          creditMode || value.paymentMethod === 'cash' ? numericCash : grandTotal,
        paymentProofChecked:
          value.paymentMethod === 'cash' || numericCash === 0 ? true : value.proofChecked,
        paymentReference: value.reference.trim(),
        credit: creditMode
          ? value.creditCustomerId === '__new'
            ? {
                newCustomer: {
                  name: (value.newCreditCustomerName ?? '').trim(),
                  phone: (value.newCreditCustomerPhone ?? '').trim() || null,
                },
              }
            : { customerId: value.creditCustomerId ?? '' }
          : null,
      });
    },
  });

  const values = useSelector(form.store, (s) => s.values);
  const formSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    form.reset(defaultValues);
  }, [open, defaultValues, form]);

  const quickCashValues = useMemo(() => buildQuickCashSuggestions(grandTotal), [grandTotal]);

  const numericCash = values.cashReceived === '' ? 0 : values.cashReceived;
  const creditMode = creditEnabled && values.creditMode;
  const creditRemaining = Math.max(0, grandTotal - numericCash);
  const changeAmount = values.paymentMethod === 'cash' ? numericCash - grandTotal : 0;
  const isCashInsufficient =
    !creditMode && values.paymentMethod === 'cash' && numericCash < grandTotal;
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
      submitLabel="Bayar"
      cancelLabel="Kembali ke Keranjang"
      submitVariant="primary"
      submitting={isBusy}
      submitDisabled={isBusy}
    >
      <div data-sx="space-y-4">
        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}

        {/* Total Tagihan */}
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_70, u.px_4, u.py_3, u.flex, u.items_center, u.justify_between, u.gap_3)}>
          <div>
            <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total yang Harus Dibayar</p>
            <p {...stylex.props(u.text_2xl, u.sm_text_3xl, u.font_bold, u.text_primary, u.mt_0_5, u.combo_text_2xl_sm_text_3xl)}>
              <MoneyText variant="large" amount={grandTotal} />
            </p>
          </div>
          {!isOnline && (
            <span {...stylex.props(u.badge, u.badge_warning, u.badge_soft, u.badge_sm, u.font_medium, u.shrink_0)}>
              Offline
            </span>
          )}
        </div>

        {loyaltyEnabled && (
          <div
            {...stylex.props(u.rounded_lg, u.border, u.border_base_300, u.px_3, u.py_2)}
            data-sx="space-y-2"
          >
            <Select
              label="Member"
              value={selectedMemberId}
              onChange={(e) => onSelectMember?.(e.target.value)}
              options={[
                { value: '', label: 'Tanpa member' },
                ...members.map((member) => ({
                  value: member.id,
                  label: `${member.name} · ${member.points.toLocaleString('id-ID')} poin`,
                })),
              ]}
              helperText="1 poin per Rp10.000 total bersih; 1 poin = potongan Rp100."
            />
            {selectedMember && (
              <>
                <NumberInput
                  label="Tukar Poin"
                  suffixText="poin"
                  value={pointsRedeemedInput}
                  onValueChange={(value) => onChangePointsRedeemed?.(value)}
                  helperText={`Saldo ${selectedMember.points.toLocaleString('id-ID')} poin · maksimal tukar ${maxRedeemable.toLocaleString('id-ID')} poin untuk transaksi ini.`}
                  error={
                    requestedPoints > maxRedeemable
                      ? `Melebihi batas; yang dipakai ${effectivePointsRedeemed.toLocaleString('id-ID')} poin.`
                      : undefined
                  }
                />
                {pointsDiscountAmount > 0 && (
                  <div
                    {...stylex.props(
                      u.flex,
                      u.justify_between,
                      u.text_success,
                      u.font_semibold,
                    )}
                  >
                    <span>
                      Potongan poin ({effectivePointsRedeemed.toLocaleString('id-ID')} poin)
                    </span>
                    <MoneyText amount={-pointsDiscountAmount} />
                  </div>
                )}
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  Poin didapat dari transaksi ini: +{pointsEarnedPreview.toLocaleString('id-ID')}{' '}
                  poin
                </p>
              </>
            )}
          </div>
        )}


        {/* Pilihan Metode Pembayaran */}
        <form.Field name="paymentMethod">
          {(field) => (
            <div data-sx="space-y-1.5">
              <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_75)}>Metode Pembayaran</p>
              <div {...stylex.props(u.grid, u.grid_cols_3, u.gap_2)} role="radiogroup" aria-label="Metode pembayaran">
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
                      {...stylex.props(u.flex, u.flex_col, u.items_center, u.justify_center, u.text_center, u.rounded_box, u.border, u.p_2_5, u.min_h_76px, u.transition_colors, u.cursor_pointer, u.focus_visible_outline_2, u.focus_visible_outline_offset_2, u.focus_visible_outline_primary, selected ? styles.methodSelected : styles.methodIdle)}
                    >
                      <Icon {...stylex.props(u.w_5, u.h_5, u.mb_1, u.shrink_0)} aria-hidden="true" />
                      <span {...stylex.props(u.combo_text_xs_sm_text_sm_leading_tight)}>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form.Field>

        {/* Mode utang pelanggan: hanya dirender saat saklar fitur aktif */}
        {creditEnabled && (
          <div
            {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.p_3)}
            data-sx="space-y-3"
          >
            <form.Field name="creditMode">
              {(field) => (
                <label
                  {...stylex.props(u.flex, u.items_start, u.gap_3, u.cursor_pointer)}
                >
                  <Checkbox
                    className={[u.mt_0_5, u.shrink_0]}
                    checked={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.checked)}
                  />
                  <span {...stylex.props(u.text_sm, u.leading_snug, u.text_base_content)}>
                    Bayar sebagian, sisa jadi <strong>utang pelanggan</strong>
                  </span>
                </label>
              )}
            </form.Field>
            {creditMode && (
              <>
                <form.Field name="creditCustomerId">
                  {(field) => (
                    <Select
                      label="Pelanggan Utang"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      options={[
                        { value: '', label: 'Pilih pelanggan' },
                        ...creditCustomers.map((customer) => ({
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
                {values.creditCustomerId === '__new' && (
                  <>
                    <form.Field name="newCreditCustomerName">
                      {(field) => (
                        <TextInput
                          label="Nama Pelanggan Baru"
                          required
                          requiredMark
                          placeholder="Contoh: Ibu Sari"
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          error={getFieldError(field.state.meta.errors)}
                        />
                      )}
                    </form.Field>
                    <form.Field name="newCreditCustomerPhone">
                      {(field) => (
                        <PhoneInput
                          label="Telepon (Opsional)"
                          value={field.state.value ?? ''}
                          onBlur={field.handleBlur}
                          onValueChange={field.handleChange}
                          error={getFieldError(field.state.meta.errors)}
                        />
                      )}
                    </form.Field>
                  </>
                )}
                {values.paymentMethod !== 'cash' && (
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
                        helperText="Nominal yang benar-benar diterima sekarang; sisanya menjadi utang."
                        error={getFieldError(field.state.meta.errors)}
                      />
                    )}
                  </form.Field>
                )}
                <div
                  {...stylex.props(u.rounded_box, u.border, u.border_warning_40, u.bg_warning_15, u.px_3, u.py_2, u.flex, u.items_center, u.justify_between, u.gap_3)}
                >
                  <span {...stylex.props(u.text_sm, u.font_medium)}>Sisa Jadi Utang</span>
                  <span {...stylex.props(u.text_lg, u.font_bold, u.font_money, u.tabular_nums)}>
                    {formatRupiah(creditRemaining)}
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Detail Tunai */}
        {values.paymentMethod === 'cash' ? (
          <div data-sx="space-y-3">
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
            <div {...stylex.props(u.flex, u.flex_wrap, u.gap_1_5)}>
              {quickCashValues.map((val) => (
                <Button
                  key={val}
                  variant={numericCash === val ? 'primary' : 'outline'}
                  size="xs"
                  onClick={() => form.setFieldValue('cashReceived', val)}
                  className={[
                    u.min_h_9,
                    u.font_money,
                    u.tabular_nums,
                    !(numericCash === val) && u.border_base_300,
                    !(numericCash === val) && u.text_base_content,
                  ]}
                >
                  {val === grandTotal ? `Pas (${formatRupiah(val)})` : formatRupiah(val)}
                </Button>
              ))}
            </div>

            {/* Ringkasan Kembalian */}
            <div
              {...stylex.props(u.rounded_box, u.border, u.px_4, u.py_3, u.flex, u.items_center, u.justify_between, (isCashInsufficient) && u.border_error_40, (isCashInsufficient) && u.bg_error_10, (isCashInsufficient) && u.text_error, !(isCashInsufficient) && u.border_success_40, !(isCashInsufficient) && u.bg_success_10, !(isCashInsufficient) && u.text_base_content)}
            >
              <span {...stylex.props(u.text_sm, u.font_medium)}>
                {creditMode
                  ? 'Sisa Jadi Utang'
                  : isCashInsufficient
                    ? 'Uang Kurang'
                    : 'Kembalian'}
              </span>
              <span
                {...stylex.props(u.text_xl, u.font_bold, u.font_money, u.tabular_nums, (isCashInsufficient) && u.text_error, !(isCashInsufficient) && u.text_success)}
              >
                {formatRupiah(creditMode ? creditRemaining : Math.abs(changeAmount))}
              </span>
            </div>
          </div>
        ) : (
          /* Detail Transfer Bank Manual / QRIS Manual */
          <div data-sx="space-y-3">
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
                      {...stylex.props(u.flex, u.items_start, u.gap_3, u.rounded_box, u.border, u.p_3_5, u.cursor_pointer, Boolean(proofError) && u.border_error, Boolean(proofError) && u.bg_error_5, !proofError && u.border_base_300, !proofError && u.bg_base_200_50)}
                    >
                      <Checkbox
                        className={[u.mt_0_5, u.shrink_0]}
                        checked={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.checked)}
                      />
                      <span {...stylex.props(u.text_sm, u.leading_snug, u.text_base_content)}>
                        Saya sudah memeriksa bukti pembayaran{' '}
                        <strong>
                          {values.paymentMethod === 'qris_manual' ? 'QRIS' : 'transfer bank'}
                        </strong>{' '}
                        dan nominal{' '}
                        <strong {...stylex.props(u.font_money)}>
                          {formatRupiah(creditMode ? numericCash : grandTotal)}
                        </strong>{' '}
                        sudah sesuai.
                      </span>
                    </label>
                    {proofError && (
                      <p {...stylex.props(u.mt_1, u.text_xs, u.text_error)} role="alert">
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
