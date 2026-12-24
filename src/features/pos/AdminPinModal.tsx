import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { ShieldCheck } from 'lucide-react';
import { Alert, FormModal, NumberInput, Select, TextInput } from '@/components/ui';
import { formatRupiah } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import type { DiscountType } from '@/lib/money';
import { AdminPinPromptModal } from './AdminPinPromptModal';
import { createAdminPinFormSchema, type AdminPinFormValues } from './schemas';

export type AdminPinModalMode =
  | {
      kind: 'stock_override';
      productName: string;
      availableStock: number;
      requestedQty: number;
      onApproved: (reason: string) => void;
    }
  | {
      kind: 'transaction_discount';
      currentType: DiscountType;
      currentValue: number;
      currentReason: string;
      onApproved: (type: DiscountType, value: number, reason: string) => void;
    }
  | {
      kind: 'item_discount';
      productName: string;
      currentType: DiscountType;
      currentValue: number;
      onApproved: (type: DiscountType, value: number, reason: string) => void;
    };

type PendingApprovalPayload =
  | { kind: 'stock_override'; reason: string }
  | { kind: 'discount'; type: DiscountType; value: number; reason: string };

export interface AdminPinModalProps {
  mode: AdminPinModalMode | null;
  onClose: () => void;
}

export function AdminPinModal({ mode, onClose }: AdminPinModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalPayload | null>(null);

  const kind = mode?.kind ?? 'stock_override';
  const schema = useMemo(() => createAdminPinFormSchema(kind), [kind]);

  const defaultValues = useMemo<AdminPinFormValues>(() => {
    if (!mode || mode.kind === 'stock_override') {
      return {
        discountType: 'none',
        discountValue: '',
        reason: '',
      };
    }
    if (mode.kind === 'transaction_discount') {
      return {
        discountType: mode.currentType === 'none' ? 'nominal' : mode.currentType,
        discountValue: mode.currentValue > 0 ? mode.currentValue : '',
        reason: mode.currentReason,
      };
    }
    return {
      discountType: mode.currentType === 'none' ? 'nominal' : mode.currentType,
      discountValue: mode.currentValue > 0 ? mode.currentValue : '',
      reason: '',
    };
  }, [mode]);

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: schema,
    },
    onSubmit: async ({ value }) => {
      if (!mode) return;
      setSubmitError(null);

      if (mode.kind === 'stock_override') {
        setPendingApproval({
          kind: 'stock_override',
          reason: value.reason.trim(),
        });
        return;
      }

      const finalValue =
        value.discountType === 'none' ? 0 : toIntegerOrDefault(value.discountValue, 0);
      const finalType: DiscountType = finalValue === 0 ? 'none' : value.discountType;
      setPendingApproval({
        kind: 'discount',
        type: finalType,
        value: finalValue,
        reason: value.reason.trim(),
      });
    },
  });

  const discountType = useSelector(form.store, (s) => s.values.discountType);
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  useIsomorphicLayoutEffect(() => {
    if (!mode) {
      setPendingApproval(null);
      return;
    }
    setSubmitError(null);
    setPendingApproval(null);
    form.reset(defaultValues);
  }, [mode, defaultValues, form]);

  if (!mode) return null;

  const isDiscount = mode.kind === 'transaction_discount' || mode.kind === 'item_discount';

  const title =
    mode.kind === 'stock_override'
      ? 'Otorisasi Override Stok'
      : mode.kind === 'item_discount'
        ? `Diskon Item — ${mode.productName}`
        : 'Diskon Transaksi';

  const description =
    mode.kind === 'stock_override'
      ? `Stok tercatat ${mode.productName} hanya ${mode.availableStock}, diminta ${mode.requestedQty}. PIN Admin akan diminta setelah tombol Setujui ditekan.`
      : 'Atur potongan harga terlebih dahulu. PIN Admin 6 digit akan diminta setelah tombol Setujui ditekan.';

  const handlePinVerified = () => {
    if (!pendingApproval) return;
    if (mode.kind === 'stock_override' && pendingApproval.kind === 'stock_override') {
      mode.onApproved(pendingApproval.reason);
    } else if (mode.kind !== 'stock_override' && pendingApproval.kind === 'discount') {
      mode.onApproved(pendingApproval.type, pendingApproval.value, pendingApproval.reason);
    }
    setPendingApproval(null);
    onClose();
  };

  const renderPromptSummary = () => {
    if (!pendingApproval) return null;
    if (mode.kind === 'stock_override' && pendingApproval.kind === 'stock_override') {
      return (
        <div data-sx="space-y-1">
          <p {...stylex.props(u.font_semibold, u.text_base_content)}>
            Override Stok · {mode.productName} ({mode.availableStock} → {mode.requestedQty})
          </p>
          <p>Alasan: {pendingApproval.reason}</p>
        </div>
      );
    }
    if (pendingApproval.kind === 'discount') {
      const targetLabel =
        mode.kind === 'item_discount' ? `Diskon Item · ${mode.productName}` : 'Diskon Transaksi';
      const valueLabel =
        pendingApproval.type === 'none'
          ? 'Hapus diskon'
          : pendingApproval.type === 'percent'
            ? `${pendingApproval.value}%`
            : formatRupiah(pendingApproval.value);
      return (
        <div data-sx="space-y-1">
          <p {...stylex.props(u.font_semibold, u.text_base_content)}>
            {targetLabel} · <span {...stylex.props(u.tabular_nums)}>{valueLabel}</span>
          </p>
          {pendingApproval.reason && <p>Alasan: {pendingApproval.reason}</p>}
        </div>
      );
    }
    return null;
  };

  return (
    <>
      <FormModal
        open={Boolean(mode) && !pendingApproval}
        onClose={onClose}
        onSubmit={() => form.handleSubmit()}
        title={title}
        description={description}
        size="sm"
        submitLabel="Setujui"
        submitting={submitting}
      >
        <div data-sx="space-y-3.5">
          {submitError && <Alert variant="error">{submitError}</Alert>}

          {isDiscount && (
            <div
              {...stylex.props(
                u.grid,
                u.grid_cols_1,
                u.sm_grid_cols_2,
                u.gap_3,
                u.combo_grid_cols_1_sm_grid_cols_2,
              )}
            >
              <form.Field name="discountType">
                {(field) => (
                  <Select
                    label="Jenis Diskon"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value as DiscountType)}
                    error={getFieldError(field.state.meta.errors)}
                    options={[
                      { value: 'nominal', label: 'Nominal (Rp)' },
                      { value: 'percent', label: 'Persen (%)' },
                      { value: 'none', label: 'Hapus Diskon' },
                    ]}
                  />
                )}
              </form.Field>

              {discountType !== 'none' && (
                <form.Field name="discountValue">
                  {(field) => (
                    <NumberInput
                      label="Nilai Diskon"
                      required
                      prefixText={discountType === 'nominal' ? 'Rp' : undefined}
                      suffixText={discountType === 'percent' ? '%' : undefined}
                      placeholder="0"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onValueChange={field.handleChange}
                      error={getFieldError(field.state.meta.errors)}
                      validatorHint={
                        discountType === 'percent'
                          ? 'Masukkan persentase diskon (0–100%).'
                          : 'Masukkan nominal diskon dalam Rupiah.'
                      }
                      data-autofocus
                    />
                  )}
                </form.Field>
              )}
            </div>
          )}

          <form.Field name="reason">
            {(field) => (
              <TextInput
                label={mode.kind === 'stock_override' ? 'Alasan Override Stok' : 'Alasan Diskon'}
                required={mode.kind === 'stock_override' || discountType !== 'none'}
                requiredMark={mode.kind === 'stock_override' || discountType !== 'none'}
                minLength={3}
                validatorHint="Alasan wajib diisi minimal 3 karakter."
                placeholder={
                  mode.kind === 'stock_override'
                    ? 'Contoh: Barang fisik baru datang belum sempat input stok'
                    : 'Contoh: Pembelian grosir / pelanggan tetap'
                }
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
                data-autofocus={mode.kind === 'stock_override' || discountType === 'none' ? '' : undefined}
              />
            )}
          </form.Field>

          <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.text_xs, u.text_base_content_65)}>
            <ShieldCheck {...stylex.props(u.w_4, u.h_4, u.text_primary, u.shrink_0)} aria-hidden="true" />
            <span>Setelah menekan Setujui, Admin cukup mengetik 6 digit PIN untuk langsung menerapkan.</span>
          </div>
        </div>
      </FormModal>

      <AdminPinPromptModal
        open={Boolean(pendingApproval)}
        title="Konfirmasi PIN Admin"
        description="Masukkan 6 digit PIN Admin. Tindakan langsung disetujui begitu PIN benar."
        summary={renderPromptSummary()}
        onClose={() => setPendingApproval(null)}
        onVerified={handlePinVerified}
      />
    </>
  );
}
