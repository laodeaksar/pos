import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Minus, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  FormModal,
  IconButton,
  MoneyText,
  TextInput,
  useConfirm,
} from '@/components/ui';
import { useLiveQuery } from 'dexie-react-hooks';
import { useAuth } from '@/features/auth/AuthProvider';
import { AdminPinPromptModal } from '@/features/pos/AdminPinPromptModal';
import { allocateSplitRefundByMethod } from '@/features/pos/split-payment.logic';
import { computeRefundCreditAdjustment } from '@/lib/customer-credit';
import { getActiveCreditByTransactionId } from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import {
  computeRefundPreview,
  createOfflineRefund,
  type CreatedRefundResult,
  type RefundPreviewResult,
} from '@/lib/db/refunds.repo';
import type {
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import { formatNumberId, formatPaymentMethodLabel, formatRupiah } from '@/lib/format';
import { computeRefundPointAdjustment } from '@/lib/loyalty';
import { getFieldError } from '@/lib/form';
import { resolveTransactionItemPackDisplay } from '@/lib/pack';
import { normalizeBaseUnit } from '@/lib/unit';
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
  const [pendingRefund, setPendingRefund] = useState<{
    preview: RefundPreviewResult;
    reason: string;
  } | null>(null);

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

      const confirmed = await confirm({
        title: currentPreview.willBeFullRefund
          ? 'Proses Refund Penuh?'
          : 'Proses Refund Sebagian?',
        message: (
          <div {...stylex.props(u.text_sm, u.text_base_content_80)} data-sx="space-y-1.5">
            <p>
              Transaksi <strong {...stylex.props(u.font_money)}>{transaction.receipt_number}</strong> akan
              dicatat refund sebesar{' '}
              <strong {...stylex.props(u.font_money, u.text_error)}>
                {formatRupiah(currentPreview.refundTotal)}
              </strong>{' '}
              ({currentPreview.requestedTotalQty} satuan).
            </p>
            <p>
              Stok barang yang dikembalikan otomatis bertambah kembali dan riwayat transaksi asli
              tetap tersimpan utuh.
            </p>
          </div>
        ),
        confirmLabel: 'Lanjut ke PIN Admin',
        cancelLabel: 'Batal',
        confirmVariant: 'error',
      });

      if (!confirmed) return;

      setPendingRefund({
        preview: currentPreview,
        reason: value.reason.trim(),
      });
    },
  });

  const qtyByItemId = useSelector(form.store, (s) => s.values.qtyByItemId);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  const latestDefaultsRef = useRef(defaultValues);
  latestDefaultsRef.current = defaultValues;
  const lastSessionRef = useRef<{ open: boolean; txId: string | null }>({
    open: false,
    txId: null,
  });

  const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    const txId = transaction?.id ?? null;
    const prev = lastSessionRef.current;
    lastSessionRef.current = { open, txId };
    if (!open || !txId) {
      setPendingRefund(null);
      return;
    }
    if (!prev.open || prev.txId !== txId) {
      setSubmitError(null);
      setPendingRefund(null);
      form.reset(latestDefaultsRef.current);
    }
  }, [open, transaction?.id, form]);

  const itemById = useMemo(() => {
    const map = new Map<string, TransactionItemRecord>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const preview = useMemo(() => {
    if (!transaction) return null;
    return computeRefundPreview(transaction, items, existingRefunds, qtyByItemId);
  }, [transaction, items, existingRefunds, qtyByItemId]);

  const linkedCredit = useLiveQuery(async () => {
    if (!open || !transaction?.credit_customer_id) return null;
    return getActiveCreditByTransactionId(transaction.id, getPosDatabase());
  }, [open, transaction?.id, transaction?.credit_customer_id]);

  const pointAdjustmentPreview =
    transaction?.member_id && preview
      ? computeRefundPointAdjustment({
          grandTotal: transaction.grand_total,
          pointsEarned: transaction.points_earned ?? 0,
          pointsRedeemed: transaction.points_redeemed ?? 0,
          priorRefundTotal: existingRefunds.reduce((sum, r) => sum + r.refund_total, 0),
          priorEarnedReversed: existingRefunds.reduce(
            (sum, r) => sum + (r.points_earned_reversed ?? 0),
            0,
          ),
          priorRedeemedReturned: existingRefunds.reduce(
            (sum, r) => sum + (r.points_redeemed_returned ?? 0),
            0,
          ),
          thisRefundTotal: preview.refundTotal,
          isFullRefund: preview.willBeFullRefund,
        })
      : null;

  const creditAdjustmentPreview =
    linkedCredit && preview
      ? computeRefundCreditAdjustment({
          outstandingBefore: linkedCredit.outstanding_amount,
          refundTotal: preview.refundTotal,
        })
      : null;

  const splitPayments = useLiveQuery(async () => {
    if (!open || !transaction?.is_split_payment) return [];
    return getPosDatabase()
      .transaction_payments.where('transaction_id')
      .equals(transaction.id)
      .toArray();
  }, [open, transaction?.id, transaction?.is_split_payment]);

  const splitRefundPreview = useMemo(() => {
    if (!transaction?.is_split_payment || !splitPayments || splitPayments.length === 0 || !preview) {
      return [];
    }
    const creditCut = creditAdjustmentPreview?.adjustmentAmount ?? 0;
    const cashableRefund = Math.max(0, preview.refundTotal - creditCut);
    return cashableRefund > 0 ? allocateSplitRefundByMethod(splitPayments, cashableRefund) : [];
  }, [transaction?.is_split_payment, splitPayments, preview, creditAdjustmentPreview?.adjustmentAmount]);

  if (!transaction || !preview) return null;

  const handleSetQty = (itemId: string, nextQty: number, maxQty: number) => {
    const safe = Math.round(Math.max(0, Math.min(maxQty, nextQty)) * 1000) / 1000;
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

  const handleAdminPinVerified = async () => {
    if (!pendingRefund || !transaction) return;
    const result = await createOfflineRefund({
      transactionId: transaction.id,
      items: pendingRefund.preview.items
        .filter((i) => i.requestedQty > 0)
        .map((i) => ({
          transactionItemId: i.transactionItemId,
          quantity: i.requestedQty,
        })),
      reason: pendingRefund.reason,
      adminPinVerified: true,
      adminId: user?.id,
      actorRole: user?.role,
    });
    setPendingRefund(null);
    onRefunded(result);
    onClose();
  };

  return (
    <>
      <FormModal
        open={open && !pendingRefund}
        onClose={onClose}
        onSubmit={() => form.handleSubmit()}
        title="Refund / Pembatalan Transaksi"
        description={`Struk ${transaction.receipt_number} · PIN Admin diminta setelah tombol Refund ditekan.`}
        size="md"
        submitLabel="Refund"
        submitVariant="error"
        submitting={submitting}
        submitDisabled={submitting}
      >
      <div data-sx="space-y-4">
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
              <div data-sx="space-y-2">
                <div {...stylex.props(u.flex_between, u.gap_2)}>
                  <span {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                    Pilih Barang yang Dikembalikan
                  </span>
                  <div {...stylex.props(u.flex_center_y, u.gap_1_5)}>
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
                      leftIcon={<RotateCcw {...stylex.props(u.size_3)} aria-hidden="true" />}
                      onClick={handleSelectAllRemaining}
                      disabled={submitting}
                    >
                      Semua Sisa
                    </Button>
                  </div>
                </div>

                <div
                  {...stylex.props(
                    u.border_t,
                    u.pt_2,
                    !!qtyError && u.border_error,
                    !qtyError && u.border_base_300,
                  )}
                  data-sx="divide-y divide-base-300/80"
                >
                  {preview.items.map((item) => {
                    const disabledRow = item.remainingQty <= 0 || submitting;
                    const txItem = itemById.get(item.transactionItemId);
                    const unitPrice = txItem?.unit_price_snapshot ?? 0;
                    const baseUnit = normalizeBaseUnit(txItem?.base_unit_snapshot);
                    const packDisplay = txItem ? resolveTransactionItemPackDisplay(txItem) : null;
                    return (
                      <div
                        key={item.transactionItemId}
                        {...stylex.props(u.list_item_py_3_tight)}
                        data-sx="space-y-2"
                      >
                        <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                          <div {...stylex.props(u.min_w_0)}>
                            <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                              <p
                                {...stylex.props(
                                  u.text_sm,
                                  u.font_semibold,
                                  u.text_base_content,
                                  u.leading_snug,
                                )}
                              >
                                {item.productName}
                              </p>
                              {txItem?.price_type === 'wholesale' && (
                                <Badge variant="info" size="xs">
                                  Grosir
                                </Badge>
                              )}
                              {packDisplay?.isPackSale && (
                                <Badge variant="neutral" size="xs">
                                  {packDisplay.qtySummary}
                                </Badge>
                              )}
                            </div>
                            <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                              <MoneyText amount={unitPrice} />/{baseUnit} × {item.requestedQty}{' '}
                              {baseUnit}
                              {' · '}
                              Terjual {item.soldQty} {baseUnit}
                              {item.alreadyRefundedQty > 0
                                ? ` · Sudah direfund ${item.alreadyRefundedQty} ${baseUnit}`
                                : ''}
                              {` · Sisa ${item.remainingQty} ${baseUnit}`}
                            </p>
                          </div>

                          <div {...stylex.props(u.text_right, u.shrink_0)}>
                            <MoneyText
                              amount={item.refundAmount}
                              className={[
                                u.text_sm,
                                u.font_bold,
                                item.requestedQty > 0 && u.text_error,
                                !(item.requestedQty > 0) && u.text_base_content_45,
                              ]}
                            />
                          </div>
                        </div>

                        <div {...stylex.props(u.flex_between, u.gap_2)}>
                          <div {...stylex.props(u.flex_center_y, u.gap_1)}>
                            <IconButton
                              size="sm"
                              variant="outline"
                              className={[u.border_base_300]}
                              label={`Kurangi refund ${item.productName}`}
                              disabled={disabledRow || item.requestedQty <= 0}
                              onClick={() =>
                                handleSetQty(
                                  item.transactionItemId,
                                  item.requestedQty - (baseUnit === 'kg' || baseUnit === 'liter' ? 0.25 : 1),
                                  item.remainingQty,
                                )
                              }
                              icon={<Minus {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                            />
                            <span
                              {...stylex.props(
                                u.min_w_9,
                                u.text_center,
                                u.text_sm,
                                u.font_bold,
                                u.font_money,
                                u.tabular_nums,
                              )}
                            >
                              {item.requestedQty}
                            </span>
                            <IconButton
                              size="sm"
                              variant="outline"
                              className={[u.border_base_300]}
                              label={`Tambah refund ${item.productName}`}
                              disabled={disabledRow || item.requestedQty >= item.remainingQty}
                              onClick={() =>
                                handleSetQty(
                                  item.transactionItemId,
                                  item.requestedQty + (baseUnit === 'kg' || baseUnit === 'liter' ? 0.25 : 1),
                                  item.remainingQty,
                                )
                              }
                              icon={<Plus {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                            />
                          </div>

                          <IconButton
                            size="sm"
                            variant="ghost"
                            className={[u.text_error, u.hover_bg_error_10]}
                            label={`Nolkan refund ${item.productName}`}
                            disabled={disabledRow || item.requestedQty <= 0}
                            onClick={() =>
                              handleSetQty(item.transactionItemId, 0, item.remainingQty)
                            }
                            icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {qtyError && (
                  <p {...stylex.props(u.text_xs, u.text_error)} role="alert">
                    {qtyError}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        {/* Ringkasan nominal refund */}
        <div
          {...stylex.props(u.pt_3, u.border_t_default, u.text_sm)}
          data-sx="space-y-2"
        >
          <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_base_content_75)}>
            <span>
              {preview.willBeFullRefund ? 'Refund Penuh' : 'Refund Sebagian'} (
              {preview.requestedTotalQty} satuan)
            </span>
            <span {...stylex.props(u.text_xs, u.text_base_content_65, u.shrink_0)}>
              {preview.requestedTotalQty} satuan kembali ke stok
            </span>
          </div>

          <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_base_content_75)}>
            <span>Maksimal dapat direfund</span>
            <MoneyText amount={preview.remainingRefundableTotal} />
          </div>

          {pointAdjustmentPreview &&
            (pointAdjustmentPreview.pointsEarnedReversed > 0 ||
              pointAdjustmentPreview.pointsRedeemedReturned > 0) && (
              <div {...stylex.props(u.text_xs, u.text_base_content_70)} data-sx="space-y-1">
                {pointAdjustmentPreview.pointsEarnedReversed > 0 && (
                  <p>
                    Poin belanja member dikurangi{' '}
                    {formatNumberId(pointAdjustmentPreview.pointsEarnedReversed)} poin.
                  </p>
                )}
                {pointAdjustmentPreview.pointsRedeemedReturned > 0 && (
                  <p>
                    Poin yang ditukar dikembalikan{' '}
                    {formatNumberId(pointAdjustmentPreview.pointsRedeemedReturned)} poin.
                  </p>
                )}
              </div>
            )}

          {linkedCredit && creditAdjustmentPreview && preview.refundTotal > 0 && (
            <div {...stylex.props(u.text_xs, u.text_base_content_70)} data-sx="space-y-1">
              <p>
                Sisa utang {linkedCredit.customer_name_snapshot} berkurang{' '}
                {formatRupiah(creditAdjustmentPreview.adjustmentAmount)} menjadi{' '}
                {formatRupiah(creditAdjustmentPreview.outstandingAfter)}.
              </p>
              {creditAdjustmentPreview.excessAmount > 0 && (
                <p>
                  Kelebihan refund {formatRupiah(creditAdjustmentPreview.excessAmount)}{' '}
                  dikembalikan tunai ke pelanggan dan tercatat jelas.
                </p>
              )}
            </div>
          )}

          {splitRefundPreview.length > 0 && (
            <div {...stylex.props(u.text_xs, u.text_base_content_75)} data-sx="space-y-1">
              <p {...stylex.props(u.font_semibold)}>Rincian pengembalian per metode (proporsional):</p>
              {splitRefundPreview.map((alloc) => (
                <div key={alloc.paymentMethod} {...stylex.props(u.flex_between, u.gap_2)}>
                  <span>{formatPaymentMethodLabel(alloc.paymentMethod)}</span>
                  <MoneyText amount={alloc.amount} />
                </div>
              ))}
            </div>
          )}

          {preview.alreadyRefundedTotal > 0 && (
            <div {...stylex.props(u.flex, u.justify_between, u.gap_2, u.text_base_content_75)}>
              <span>Sudah direfund sebelumnya</span>
              <MoneyText amount={preview.alreadyRefundedTotal} />
            </div>
          )}

          <div
            {...stylex.props(
              u.flex,
              u.items_baseline,
              u.justify_between,
              u.gap_2,
              u.pt_2,
              u.border_t_default,
            )}
          >
            <span {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
              Total Refund
            </span>
            <MoneyText
              amount={preview.refundTotal}
              className={[u.text_2xl, u.font_bold, u.text_error]}
            />
          </div>
        </div>

        {/* Alasan wajib */}
        <form.Field name="reason">
          {(field) => (
            <TextInput
              label="Alasan Refund"
              required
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

        <div {...stylex.props(u.flex_center_y, u.gap_2, u.text_xs, u.text_base_content_65)}>
          <ShieldCheck {...stylex.props(u.size_4, u.text_primary, u.shrink_0)} aria-hidden="true" />
          <span>Setelah konfirmasi refund, Admin cukup mengetik 6 digit PIN untuk langsung memproses.</span>
        </div>
      </div>
    </FormModal>

    <AdminPinPromptModal
      open={Boolean(pendingRefund)}
      title="Verifikasi PIN Admin — Refund"
      description="Masukkan 6 digit PIN Admin. Refund langsung dicatat begitu PIN benar."
      summary={
        pendingRefund ? (
          <div data-sx="space-y-1">
            <p {...stylex.props(u.font_semibold, u.text_base_content)}>
              Struk <span {...stylex.props(u.font_money)}>{transaction.receipt_number}</span> ·{' '}
              <span {...stylex.props(u.font_money, u.text_error)}>
                {formatRupiah(pendingRefund.preview.refundTotal)}
              </span>{' '}
              ({pendingRefund.preview.requestedTotalQty} satuan)
            </p>
            <p>Alasan: {pendingRefund.reason}</p>
          </div>
        ) : null
      }
      onClose={() => setPendingRefund(null)}
      onVerified={handleAdminPinVerified}
    />
    </>
  );
}
