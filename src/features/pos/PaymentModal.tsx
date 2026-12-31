import * as stylex from '@stylexjs/stylex';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Banknote, ChevronDown, Landmark, Plus, QrCode, Trash2 } from 'lucide-react';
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
  Toggle,
} from '@/components/ui';
import type { CreditCustomerRecord, MemberRecord, PaymentMethod } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { getFieldError, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import { computeCashRounding } from '@/lib/cash-rounding';
import { buildQuickCashSuggestions } from '@/lib/money';
import { formatPhoneDisplay } from '@/lib/phone';
import { paymentMethodStyles as styles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import { createPaymentFormSchema, type PaymentFormValues } from './schemas';
import {
  MAX_SPLIT_PAYMENT_LEGS,
  validateAndNormalizeSplitPayments,
  type SplitPaymentLegInput,
} from './split-payment.logic';

export interface PaymentConfirmPayload {
  paymentMethod: PaymentMethod;
  amountReceived: number;
  paymentProofChecked: boolean;
  paymentReference: string;
  splitPayments?: SplitPaymentLegInput[] | null;
  orderNote?: string;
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
  /** Fitur Pembayaran Campuran aktif: tampilkan toggle bayar multi-metode. */
  splitPaymentEnabled?: boolean;
  /** Fitur Pembulatan Tunai & Catatan Pesanan aktif. */
  cashRoundingNotesEnabled?: boolean;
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

interface SplitLegDraft {
  id: string;
  paymentMethod: PaymentMethod;
  amountApplied: NumberFieldValue;
  cashReceived: NumberFieldValue;
  proofChecked: boolean;
  reference: string;
}

function createDefaultSplitLegs(grandTotal: number): SplitLegDraft[] {
  const half = Math.floor(grandTotal / 2);
  const remainder = Math.max(0, grandTotal - half);
  return [
    {
      id: 'leg-1',
      paymentMethod: 'cash',
      amountApplied: half,
      cashReceived: half,
      proofChecked: true,
      reference: '',
    },
    {
      id: 'leg-2',
      paymentMethod: 'qris_manual',
      amountApplied: remainder,
      cashReceived: remainder,
      proofChecked: false,
      reference: '',
    },
  ];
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

/** Baris ringkas yang bisa dibuka untuk pilihan tambahan modal Pembayaran. */
function CollapsibleSection({
  title,
  summary,
  active,
  children,
}: {
  title: string;
  summary: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details {...stylex.props(u.rounded_box, u.border_default, u.px_3, u.py_2_5)}>
      <summary
        {...stylex.props(
          u.flex_between,
          u.gap_3,
          u.cursor_pointer,
          u.text_sm,
          u.font_semibold,
          u.text_base_content,
        )}
      >
        <span>
          {title}
          <span {...stylex.props(u.font_medium, active ? u.text_primary : u.text_base_content_65)}>
            {' · '}
            {summary}
          </span>
        </span>
        <ChevronDown {...stylex.props(u.size_4, u.shrink_0, u.text_base_content_60)} aria-hidden="true" />
      </summary>
      <div {...stylex.props(u.mt_3)} data-sx="space-y-3">
        {children}
      </div>
    </details>
  );
}

export function PaymentModal({
  open,
  onClose,
  grandTotal,
  itemCount,
  isOnline,
  submitting,
  errorMessage,
  onConfirmPayment,
  splitPaymentEnabled = false,
  cashRoundingNotesEnabled = false,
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
  const cashRounding = useMemo(
    () =>
      computeCashRounding(grandTotal, {
        enabled: cashRoundingNotesEnabled,
        paymentMethod: 'cash',
      }),
    [grandTotal, cashRoundingNotesEnabled],
  );
  const schema = useMemo(
    () => createPaymentFormSchema(grandTotal, cashRounding.payableTotal),
    [grandTotal, cashRounding.payableTotal],
  );
  const [splitLegs, setSplitLegs] = useState<SplitLegDraft[]>(() =>
    createDefaultSplitLegs(grandTotal),
  );
  const [splitError, setSplitError] = useState<string | null>(null);

  const defaultValues = useMemo<PaymentFormValues>(
    () => ({
      paymentMethod: 'cash',
      cashReceived: cashRounding.payableTotal,
      proofChecked: false,
      reference: '',
      splitMode: false,
      creditMode: false,
      creditCustomerId: '',
      newCreditCustomerName: '',
      newCreditCustomerPhone: '',
      orderNote: '',
    }),
    [cashRounding.payableTotal],
  );

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      const creditMode = creditEnabled && value.creditMode;
      const splitMode = splitPaymentEnabled && value.splitMode;

      const creditPayload = creditMode
        ? value.creditCustomerId === '__new'
          ? {
              newCustomer: {
                name: (value.newCreditCustomerName ?? '').trim(),
                phone: (value.newCreditCustomerPhone ?? '').trim() || null,
              },
            }
          : { customerId: value.creditCustomerId ?? '' }
        : null;

      if (splitMode) {
        const legInputs: SplitPaymentLegInput[] = splitLegs.map((leg) => {
          const applied = toIntegerOrDefault(leg.amountApplied, 0);
          const received =
            leg.paymentMethod === 'cash'
              ? toIntegerOrDefault(leg.cashReceived, applied)
              : applied;
          return {
            paymentMethod: leg.paymentMethod,
            amountApplied: applied,
            amountReceived: received,
            proofChecked: leg.paymentMethod === 'cash' ? true : leg.proofChecked,
            paymentReference: leg.reference.trim(),
          };
        });
        try {
          const normalized = validateAndNormalizeSplitPayments(legInputs, grandTotal, {
            allowCreditRemainder: creditMode,
          });
          setSplitError(null);
          await onConfirmPayment({
            paymentMethod: normalized.primaryPaymentMethod,
            amountReceived: normalized.totalReceived,
            paymentProofChecked: true,
            paymentReference: value.reference.trim(),
            splitPayments: legInputs,
            orderNote: (value.orderNote ?? '').trim(),
            credit: creditPayload,
          });
        } catch (err) {
          setSplitError(err instanceof Error ? err.message : 'Rincian pembayaran campuran tidak valid.');
        }
        return;
      }

      const numericCash = toIntegerOrDefault(value.cashReceived, 0);
      await onConfirmPayment({
        paymentMethod: value.paymentMethod,
        amountReceived:
          creditMode || value.paymentMethod === 'cash' ? numericCash : grandTotal,
        paymentProofChecked:
          value.paymentMethod === 'cash' || numericCash === 0 ? true : value.proofChecked,
        paymentReference: value.reference.trim(),
        orderNote: (value.orderNote ?? '').trim(),
        credit: creditPayload,
      });
    },
  });

  const values = useSelector(form.store, (s) => s.values);
  const formSubmitting = useSelector(form.store, (s) => s.isSubmitting);

  const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    form.reset(defaultValues);
    setSplitLegs(createDefaultSplitLegs(grandTotal));
    setSplitError(null);
  }, [open, defaultValues, grandTotal, form]);

  const numericCash = values.cashReceived === '' ? 0 : values.cashReceived;
  const splitMode = splitPaymentEnabled && Boolean(values.splitMode);
  const creditMode = creditEnabled && Boolean(values.creditMode);
  const activeCashPayable =
    cashRoundingNotesEnabled && !splitMode && !creditMode && values.paymentMethod === 'cash'
      ? cashRounding.payableTotal
      : grandTotal;
  const activeCashRoundingAmount =
    cashRoundingNotesEnabled && !splitMode && !creditMode && values.paymentMethod === 'cash'
      ? cashRounding.roundingAmount
      : 0;
  const quickCashValues = useMemo(
    () => buildQuickCashSuggestions(activeCashPayable),
    [activeCashPayable],
  );
  const splitAppliedTotal = useMemo(
    () => splitLegs.reduce((sum, leg) => sum + toIntegerOrDefault(leg.amountApplied, 0), 0),
    [splitLegs],
  );
  const splitDifference = grandTotal - splitAppliedTotal;
  const splitChangeTotal = useMemo(
    () =>
      splitLegs.reduce((sum, leg) => {
        if (leg.paymentMethod !== 'cash') return sum;
        const applied = toIntegerOrDefault(leg.amountApplied, 0);
        const received = toIntegerOrDefault(leg.cashReceived, applied);
        return sum + Math.max(0, received - applied);
      }, 0),
    [splitLegs],
  );
  const creditRemaining = splitMode
    ? Math.max(0, splitDifference)
    : Math.max(0, grandTotal - numericCash);
  const changeAmount = values.paymentMethod === 'cash' ? numericCash - activeCashPayable : 0;
  const isCashInsufficient =
    !splitMode && !creditMode && values.paymentMethod === 'cash' && numericCash < activeCashPayable;
  const isBusy = submitting || formSubmitting;

  const updateSplitLeg = (legId: string, patch: Partial<SplitLegDraft>) => {
    setSplitError(null);
    setSplitLegs((prev) =>
      prev.map((leg) => (leg.id === legId ? { ...leg, ...patch } : leg)),
    );
  };

  const handleAddSplitLeg = () => {
    if (splitLegs.length >= MAX_SPLIT_PAYMENT_LEGS) return;
    const used = new Set(splitLegs.map((l) => l.paymentMethod));
    const availableMethod =
      methodOptions.find((opt) => !used.has(opt.id))?.id ?? 'bank_transfer_manual';
    const remaining = Math.max(0, grandTotal - splitAppliedTotal);
    setSplitError(null);
    setSplitLegs((prev) => [
      ...prev,
      {
        id: `leg-${Date.now()}`,
        paymentMethod: availableMethod,
        amountApplied: remaining,
        cashReceived: remaining,
        proofChecked: availableMethod === 'cash',
        reference: '',
      },
    ]);
  };

  const handleRemoveSplitLeg = (legId: string) => {
    if (splitLegs.length <= 2) return;
    setSplitError(null);
    setSplitLegs((prev) => prev.filter((leg) => leg.id !== legId));
  };

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => form.handleSubmit()}
      title="Pembayaran Transaksi"
      description={`${itemCount} item · ${
        isOnline ? 'Tersimpan di perangkat, siap sinkron' : 'Mode Offline — tersimpan aman di perangkat'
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
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_70, u.px_4, u.py_3, u.flex_between, u.gap_3)}>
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

        {/* Pilihan Metode Pembayaran Tunggal */}
        {!splitMode && (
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
                        {...stylex.props(u.flex_center, u.flex_col, u.text_center, u.rounded_box, u.border, u.p_2_5, u.min_h_76px, u.transition_colors, u.cursor_pointer, u.focus_ring, selected ? styles.methodSelected : styles.methodIdle)}
                      >
                        <Icon {...stylex.props(u.size_5, u.mb_1, u.shrink_0)} aria-hidden="true" />
                        <span {...stylex.props(u.combo_text_xs_sm_text_sm_leading_tight)}>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form.Field>
        )}

        {/* Editor Pembayaran Campuran */}
        {splitMode && (
          <div data-sx="space-y-3">
            {splitError && <Alert variant="error">{splitError}</Alert>}
            {splitLegs.map((leg, index) => {
              const otherSelected = new Set(
                splitLegs.filter((l) => l.id !== leg.id).map((l) => l.paymentMethod),
              );
              const appliedVal = toIntegerOrDefault(leg.amountApplied, 0);
              const receivedVal = toIntegerOrDefault(leg.cashReceived, appliedVal);
              const legChange = leg.paymentMethod === 'cash' ? receivedVal - appliedVal : 0;
              return (
                <div
                  key={leg.id}
                  {...stylex.props(u.rounded_box, u.border_default, u.bg_base_200_50, u.p_3)}
                  data-sx="space-y-2.5"
                >
                  <div {...stylex.props(u.flex_between, u.gap_2)}>
                    <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_75)}>
                      Metode #{index + 1}
                    </p>
                    {splitLegs.length > 2 && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => handleRemoveSplitLeg(leg.id)}
                        aria-label={`Hapus metode #${index + 1}`}
                      >
                        <Trash2 {...stylex.props(u.size_3_5)} aria-hidden="true" />
                      </Button>
                    )}
                  </div>

                  <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_2, u.combo_grid_cols_1_sm_grid_cols_2)}>
                    <Select
                      label="Metode"
                      value={leg.paymentMethod}
                      onChange={(e) => {
                        const nextMethod = e.target.value as PaymentMethod;
                        updateSplitLeg(leg.id, {
                          paymentMethod: nextMethod,
                          proofChecked: nextMethod === 'cash',
                          cashReceived: leg.amountApplied,
                        });
                      }}
                      options={methodOptions.map((opt) => ({
                        value: opt.id,
                        label: opt.label,
                        disabled: otherSelected.has(opt.id),
                      }))}
                    />
                    <NumberInput
                      label="Nominal Dibayar"
                      required
                      prefixText="Rp"
                      value={leg.amountApplied}
                      onValueChange={(val) =>
                        updateSplitLeg(leg.id, {
                          amountApplied: val,
                          ...(leg.paymentMethod === 'cash' ? { cashReceived: val } : {}),
                        })
                      }
                    />
                  </div>

                  {leg.paymentMethod === 'cash' ? (
                    <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_2, u.items_end, u.combo_grid_cols_1_sm_grid_cols_2)}>
                      <NumberInput
                        label="Uang Tunai Diterima"
                        prefixText="Rp"
                        value={leg.cashReceived}
                        onValueChange={(val) => updateSplitLeg(leg.id, { cashReceived: val })}
                        error={
                          legChange < 0
                            ? `Kurang ${formatRupiah(Math.abs(legChange))}`
                            : undefined
                        }
                      />
                      <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.px_3, u.py_2, u.flex_between)}>
                        <span {...stylex.props(u.text_xs, u.text_base_content_65)}>Kembalian</span>
                        <span {...stylex.props(u.text_sm, u.font_bold, u.font_money, u.tabular_nums, legChange < 0 ? u.text_error : u.text_success)}>
                          {formatRupiah(Math.max(0, legChange))}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div data-sx="space-y-2">
                      <TextInput
                        label="Referensi Bukti"
                        placeholder={
                          leg.paymentMethod === 'qris_manual'
                            ? 'Contoh: 4 digit terakhir QRIS'
                            : 'Contoh: BCA a.n. Budi'
                        }
                        value={leg.reference}
                        onChange={(e) => updateSplitLeg(leg.id, { reference: e.target.value })}
                      />
                      <label {...stylex.props(u.flex, u.items_start, u.gap_2_5, u.cursor_pointer)}>
                        <Checkbox
                          className={[u.mt_0_5, u.shrink_0]}
                          checked={leg.proofChecked}
                          onChange={(e) =>
                            updateSplitLeg(leg.id, { proofChecked: e.target.checked })
                          }
                        />
                        <span {...stylex.props(u.text_xs, u.leading_snug, u.text_base_content)}>
                          Bukti {leg.paymentMethod === 'qris_manual' ? 'QRIS' : 'transfer'} sebesar{' '}
                          <strong {...stylex.props(u.font_money)}>{formatRupiah(appliedVal)}</strong>{' '}
                          sudah diperiksa.
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              );
            })}

            {splitLegs.length < MAX_SPLIT_PAYMENT_LEGS && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddSplitLeg}
                leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
              >
                Tambah Metode Pembayaran
              </Button>
            )}

            <div
              {...stylex.props(
                u.rounded_box,
                u.border,
                u.px_4,
                u.py_3,
                u.flex_between,
                u.gap_3,
                splitDifference === 0
                  ? [u.border_success_40, u.bg_success_10]
                  : creditMode && splitDifference > 0
                    ? [u.border_warning_40, u.bg_warning_15]
                    : [u.border_error_40, u.bg_error_10],
              )}
            >
              <div>
                <p {...stylex.props(u.text_xs, u.font_medium)}>
                  {splitDifference === 0
                    ? 'Total Pembayaran Pas'
                    : splitDifference > 0
                      ? creditMode
                        ? 'Sisa Jadi Utang'
                        : 'Masih Kurang'
                      : 'Kelebihan Nominal'}
                </p>
                {splitChangeTotal > 0 && (
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    Kembalian tunai: {formatRupiah(splitChangeTotal)}
                  </p>
                )}
              </div>
              <span
                {...stylex.props(
                  u.text_lg,
                  u.font_bold,
                  u.font_money,
                  u.tabular_nums,
                  splitDifference === 0
                    ? u.text_success
                    : creditMode && splitDifference > 0
                      ? u.text_base_content
                      : u.text_error,
                )}
              >
                {formatRupiah(splitDifference === 0 ? splitAppliedTotal : Math.abs(splitDifference))}
              </span>
            </div>
          </div>
        )}

        {/* Detail Tunai / Non-Tunai Tunggal */}
        {!splitMode && (values.paymentMethod === 'cash' ? (
          <div data-sx="space-y-3">
            <form.Field name="cashReceived">
              {(field) => (
                <NumberInput
                  label="Uang Diterima"
                  required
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
                  {val === activeCashPayable ? `Pas (${formatRupiah(val)})` : formatRupiah(val)}
                </Button>
              ))}
            </div>

            {activeCashRoundingAmount !== 0 && (
              <div
                {...stylex.props(
                  u.rounded_lg,
                  u.border_default,
                  u.bg_base_200_40,
                  u.px_3_5,
                  u.py_2,
                  u.text_xs,
                  u.flex_between,
                )}
              >
                <span {...stylex.props(u.text_base_content_75)}>
                  Pembulatan tunai (kelipatan Rp100)
                </span>
                <span {...stylex.props(u.font_semibold, u.font_money, u.tabular_nums)}>
                  {activeCashRoundingAmount > 0 ? '+' : '-'}
                  {formatRupiah(Math.abs(activeCashRoundingAmount))} · Bayar{' '}
                  {formatRupiah(activeCashPayable)}
                </span>
              </div>
            )}

            {/* Ringkasan Kembalian */}
            <div
              {...stylex.props(u.rounded_box, u.border, u.px_4, u.py_3, u.flex_between, (isCashInsufficient) && u.border_error_40, (isCashInsufficient) && u.bg_error_10, (isCashInsufficient) && u.text_error, !(isCashInsufficient) && u.border_success_40, !(isCashInsufficient) && u.bg_success_10, !(isCashInsufficient) && u.text_base_content)}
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
                  label="Catatan / Referensi Bukti"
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
        ))}

        {loyaltyEnabled && (
          <CollapsibleSection
            title="Member"
            active={Boolean(selectedMember)}
            summary={
              selectedMember
                ? `${selectedMember.name}${pointsDiscountAmount > 0 ? ` · potongan ${formatRupiah(pointsDiscountAmount)}` : ''}`
                : 'Tanpa member'
            }
          >
          <div
            {...stylex.props(u.min_w_0)}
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
          </CollapsibleSection>
        )}

        {splitPaymentEnabled && (
          <CollapsibleSection
            title="Bayar Campuran"
            active={splitMode}
            summary={splitMode ? `Aktif · ${formatRupiah(splitAppliedTotal)} dari ${formatRupiah(grandTotal)}` : 'Tidak dipakai'}
          >
          <div {...stylex.props(u.min_w_0)}>
            <form.Field name="splitMode">
              {(field) => (
                <div {...stylex.props(u.flex_between, u.gap_3)}>
                  <div>
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                      Bayar Campuran
                    </p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      Gabungkan 2–3 metode pembayaran berbeda dalam satu transaksi.
                    </p>
                  </div>
                  <Toggle
                    aria-label="Aktifkan pembayaran campuran"
                    checked={Boolean(field.state.value)}
                    onChange={(e) => {
                      const next = e.target.checked;
                      field.handleChange(next);
                      setSplitError(null);
                      if (next) {
                        setSplitLegs(createDefaultSplitLegs(grandTotal));
                      }
                    }}
                  />
                </div>
              )}
            </form.Field>
          </div>
          </CollapsibleSection>
        )}

        {creditEnabled && (
          <CollapsibleSection
            title="Utang Pelanggan"
            active={creditMode}
            summary={creditMode ? `Aktif · sisa ${formatRupiah(creditRemaining)}` : 'Tidak dipakai'}
          >
          <div
            {...stylex.props(u.min_w_0)}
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
                          label="Telepon"
                          value={field.state.value ?? ''}
                          onBlur={field.handleBlur}
                          onValueChange={field.handleChange}
                          error={getFieldError(field.state.meta.errors)}
                        />
                      )}
                    </form.Field>
                  </>
                )}
                {!splitMode && values.paymentMethod !== 'cash' && (
                  <form.Field name="cashReceived">
                    {(field) => (
                      <NumberInput
                        label="Uang Diterima"
                        required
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
                  {...stylex.props(u.rounded_box, u.border, u.border_warning_40, u.bg_warning_15, u.px_3, u.py_2, u.flex_between, u.gap_3)}
                >
                  <span {...stylex.props(u.text_sm, u.font_medium)}>Sisa Jadi Utang</span>
                  <span {...stylex.props(u.text_lg, u.font_bold, u.font_money, u.tabular_nums)}>
                    {formatRupiah(creditRemaining)}
                  </span>
                </div>
              </>
            )}
          </div>
          </CollapsibleSection>
        )}

        {cashRoundingNotesEnabled && (
          <form.Field name="orderNote">
            {(field) => (
              <TextInput
                label="Catatan Pesanan"
                placeholder="Contoh: Bungkus terpisah, titip ojol, pesan pelanggan"
                value={field.state.value ?? ''}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
        )}
      </div>
    </FormModal>
  );
}
