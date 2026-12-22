import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useLiveQuery } from 'dexie-react-hooks';
import { Clock, History } from 'lucide-react';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  MoneyText,
  NumberInput,
  TextInput,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  computeShiftSummary,
  formatShiftStatusLabel,
  snapshotShiftSummary,
} from '@/lib/cashier-shift';
import { getPosDatabase } from '@/lib/db/database';
import type { CashierShiftRecord } from '@/lib/db/schema';
import {
  closeCashierShift,
  listCashierShifts,
  openCashierShift,
} from '@/lib/db/shifts.repo';
import { formatDateTimeId, formatRupiah } from '@/lib/format';
import {
  getFieldError,
  integerFieldSchema,
  toIntegerOrDefault,
  type NumberFieldValue,
} from '@/lib/form';
import { u } from '@/styles/utilities';

const openShiftFormSchema = z.object({
  openingCash: integerFieldSchema({
    requiredMessage: 'Modal awal wajib diisi (0 bila laci kosong).',
    min: 0,
    minMessage: 'Modal awal tidak boleh negatif.',
  }),
});

interface OpenShiftFormValues {
  openingCash: NumberFieldValue;
}

const closeShiftFormSchema = z.object({
  countedCash: integerFieldSchema({
    requiredMessage: 'Kas dihitung wajib diisi.',
    min: 0,
    minMessage: 'Kas dihitung tidak boleh negatif.',
  }),
  note: z.string().trim().max(400, 'Catatan maksimal 400 karakter.'),
});

interface CloseShiftFormValues {
  countedCash: NumberFieldValue;
  note: string;
}

function SummaryRow({ label, amount, strong }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.text_sm)}>
      <span {...stylex.props(u.text_base_content_75)}>{label}</span>
      <MoneyText
        amount={amount}
        className={[strong ? u.font_bold : u.font_medium, u.text_base_content]}
      />
    </div>
  );
}

/**
 * Panel Shift Kasir di halaman Kasir (hanya dirender saat fitur
 * cashier_shift aktif). Kasir membuka/menutup shift miliknya dan
 * melihat riwayatnya; Admin melihat semua shift dan dapat menutup
 * shift kasir bila perlu. Transaksi tetap dapat berjalan tanpa shift
 * terbuka; transaksi hanya dikaitkan ke shift yang sedang terbuka.
 */
export function CashierShiftPanel() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [openModalOpen, setOpenModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [closingShift, setClosingShift] = useState<CashierShiftRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actor = useMemo(
    () => ({ actor_role: user?.role, actor_id: user?.id, actor_name: user?.name }),
    [user?.id, user?.name, user?.role],
  );

  const data = useLiveQuery(async () => {
    try {
      const [shifts, transactions, refunds] = await Promise.all([
        listCashierShifts(actor, db),
        db.transactions.toArray(),
        db.refunds.toArray(),
      ]);
      return { shifts, transactions, refunds };
    } catch {
      return { shifts: [], transactions: [], refunds: [] };
    }
  }, [actor]);

  const shifts = data?.shifts ?? [];
  const ownOpenShift =
    shifts.find((shift) => shift.status === 'open' && shift.cashier_id === user?.id) ?? null;
  const ownSummary = ownOpenShift
    ? computeShiftSummary(ownOpenShift, data?.transactions ?? [], data?.refunds ?? [])
    : null;
  const closingSummary = closingShift
    ? computeShiftSummary(
        closingShift,
        data?.transactions ?? [],
        data?.refunds ?? [],
      )
    : null;

  const openForm = useForm({
    defaultValues: { openingCash: 0 } as OpenShiftFormValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: openShiftFormSchema },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        await openCashierShift(
          { openingCash: toIntegerOrDefault(value.openingCash, 0), ...actor },
          db,
        );
        setOpenModalOpen(false);
        openForm.reset({ openingCash: 0 });
        showToast('Shift dibuka. Transaksi berikutnya tercatat pada shift ini.', 'success');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal membuka shift.');
      }
    },
  });
  const openSubmitting = useSelector(openForm.store, (s) => s.isSubmitting);

  const closeForm = useForm({
    defaultValues: { countedCash: 0, note: '' } as CloseShiftFormValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: closeShiftFormSchema },
    onSubmit: async ({ value }) => {
      if (!closingShift) return;
      setError(null);
      try {
        const result = await closeCashierShift(
          {
            shiftId: closingShift.id,
            countedCash: toIntegerOrDefault(value.countedCash, 0),
            note: value.note.trim() || null,
            ...actor,
          },
          db,
        );
        setClosingShift(null);
        setHistoryOpen(false);
        closeForm.reset({ countedCash: 0, note: '' });
        const difference = result.shift.difference_amount ?? 0;
        showToast(
          difference === 0
            ? 'Shift ditutup. Kas sesuai, tidak ada selisih.'
            : `Shift ditutup. Selisih kas ${formatRupiah(difference)}.`,
          difference === 0 ? 'success' : 'warning',
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menutup shift.');
      }
    },
  });
  const closeSubmitting = useSelector(closeForm.store, (s) => s.isSubmitting);
  const countedCashValue = useSelector(closeForm.store, (s) => s.values.countedCash);
  const differencePreview =
    closingSummary !== null
      ? toIntegerOrDefault(countedCashValue, 0) - closingSummary.expectedCash
      : 0;

  const startClose = (shift: CashierShiftRecord) => {
    setError(null);
    setHistoryOpen(false);
    closeForm.reset({ countedCash: 0, note: '' });
    setClosingShift(shift);
  };

  return (
    <>
      <Card
        title="Shift Kasir"
        subtitle={
          ownOpenShift
            ? `Shift Anda terbuka sejak ${formatDateTimeId(ownOpenShift.opened_at)} · modal awal ${formatRupiah(ownOpenShift.opening_cash)}`
            : 'Belum ada shift terbuka. Transaksi tetap dapat berjalan; buka shift agar kas tercatat per kasir.'
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={() => setHistoryOpen(true)}
            >
              Riwayat Shift
            </Button>
            {ownOpenShift ? (
              <Button variant="primary" size="sm" onClick={() => startClose(ownOpenShift)}>
                Tutup Shift
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Clock {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                onClick={() => {
                  setError(null);
                  setOpenModalOpen(true);
                }}
              >
                Buka Shift
              </Button>
            )}
          </>
        }
      >
        {ownOpenShift && ownSummary ? (
          <div
            {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}
          >
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Penjualan Tunai</p>
              <MoneyText
                amount={ownSummary.cashSalesTotal}
                className={[u.text_base, u.font_bold, u.text_base_content]}
              />
            </div>
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Penjualan Non-Tunai</p>
              <MoneyText
                amount={ownSummary.nonCashSalesTotal}
                className={[u.text_base, u.font_bold, u.text_base_content]}
              />
            </div>
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Transaksi</p>
              <p {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
                {ownSummary.transactionCount.toLocaleString('id-ID')}
              </p>
            </div>
            <div>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Kas Seharusnya</p>
              <MoneyText
                amount={ownSummary.expectedCash}
                className={[u.text_base, u.font_bold, u.text_primary]}
              />
            </div>
          </div>
        ) : (
          <p {...stylex.props(u.text_sm, u.text_base_content_75)}>
            {user?.role === 'admin'
              ? 'Sebagai Admin Anda melihat riwayat shift semua kasir dan dapat menutup shift kasir bila perlu dari Riwayat Shift.'
              : 'Anda hanya melihat dan mengelola shift milik Anda sendiri.'}
          </p>
        )}
      </Card>

      <Modal
        open={openModalOpen}
        onClose={() => setOpenModalOpen(false)}
        title="Buka Shift"
        description="Isi modal awal uang tunai di laci. Satu shift terbuka per kasir."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpenModalOpen(false)}>
              Batal
            </Button>
            <Button
              variant="primary"
              disabled={openSubmitting}
              onClick={() => void openForm.handleSubmit()}
            >
              Buka Shift
            </Button>
          </>
        }
      >
        <div data-sx="space-y-3">
          {error && <Alert variant="error">{error}</Alert>}
          <openForm.Field name="openingCash">
            {(field) => (
              <NumberInput
                label="Modal Awal"
                prefixText="Rp"
                value={field.state.value}
                onValueChange={(value) => field.handleChange(value)}
                onBlur={field.handleBlur}
                error={getFieldError(field.state.meta.errors)}
                helperText="Uang tunai di laci sebelum transaksi pertama shift ini."
              />
            )}
          </openForm.Field>
        </div>
      </Modal>

      <Modal
        open={closingShift !== null}
        onClose={() => setClosingShift(null)}
        title="Tutup Shift"
        description={
          closingShift
            ? `Shift ${closingShift.cashier_name_snapshot} dibuka ${formatDateTimeId(closingShift.opened_at)}. Hitung kas fisik di laci lalu isi hasilnya.`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClosingShift(null)}>
              Batal
            </Button>
            <Button
              variant="primary"
              disabled={closeSubmitting}
              onClick={() => void closeForm.handleSubmit()}
            >
              Tutup Shift
            </Button>
          </>
        }
      >
        <div data-sx="space-y-3">
          {error && <Alert variant="error">{error}</Alert>}
          {closingShift && closingSummary && (
            <div
              {...stylex.props(u.rounded_lg, u.border, u.border_base_300, u.px_3, u.py_2)}
              data-sx="space-y-1.5"
            >
              <SummaryRow label="Modal awal" amount={closingShift.opening_cash} />
              <SummaryRow label="Penjualan tunai" amount={closingSummary.cashSalesTotal} />
              <SummaryRow label="Tunai masuk laci" amount={closingSummary.cashReceivedTotal} />
              <SummaryRow label="Penjualan non-tunai" amount={closingSummary.nonCashSalesTotal} />
              <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.text_sm)}>
                <span {...stylex.props(u.text_base_content_75)}>Jumlah transaksi</span>
                <span {...stylex.props(u.font_medium, u.text_base_content)}>
                  {closingSummary.transactionCount.toLocaleString('id-ID')}
                </span>
              </div>
              <SummaryRow label="Refund selama shift" amount={closingSummary.refundTotal} />
              <SummaryRow label="Refund tunai keluar" amount={-closingSummary.cashRefundTotal} />
              <SummaryRow label="Kas seharusnya" amount={closingSummary.expectedCash} strong />
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                Kas seharusnya = modal awal + tunai masuk laci - refund tunai. Penjualan
                non-tunai tidak masuk laci.
              </p>
            </div>
          )}
          <closeForm.Field name="countedCash">
            {(field) => (
              <NumberInput
                label="Kas Dihitung"
                prefixText="Rp"
                value={field.state.value}
                onValueChange={(value) => field.handleChange(value)}
                onBlur={field.handleBlur}
                error={getFieldError(field.state.meta.errors)}
                helperText={`Selisih terhadap kas seharusnya: ${formatRupiah(differencePreview)}`}
              />
            )}
          </closeForm.Field>
          <closeForm.Field name="note">
            {(field) => (
              <TextInput
                label="Catatan (opsional)"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                error={getFieldError(field.state.meta.errors)}
                placeholder="Mis. penjelasan selisih kas"
              />
            )}
          </closeForm.Field>
        </div>
      </Modal>

      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Riwayat Shift"
        description={
          user?.role === 'admin'
            ? 'Semua shift kasir. Admin dapat menutup shift kasir yang masih terbuka bila perlu.'
            : 'Shift milik Anda sendiri.'
        }
        size="lg"
        footer={
          <Button variant="primary" onClick={() => setHistoryOpen(false)}>
            Tutup
          </Button>
        }
      >
        {shifts.length === 0 ? (
          <EmptyState
            title="Belum ada shift"
            description="Shift yang dibuka akan tercatat di sini beserta ringkasan dan selisih kasnya."
          />
        ) : (
          <div data-sx="space-y-2.5">
            {shifts.map((shift) => {
              const summary =
                shift.status === 'closed'
                  ? snapshotShiftSummary(shift)
                  : computeShiftSummary(shift, data?.transactions ?? [], data?.refunds ?? []);
              return (
                <div
                  key={shift.id}
                  {...stylex.props(u.rounded_lg, u.border, u.border_base_300, u.px_3, u.py_2_5)}
                  data-sx="space-y-1.5"
                >
                  <div
                    {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_2)}
                  >
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                      {shift.cashier_name_snapshot} · {formatDateTimeId(shift.opened_at)}
                      {shift.closed_at ? ` s.d. ${formatDateTimeId(shift.closed_at)}` : ''}
                    </p>
                    <Badge variant={shift.status === 'open' ? 'warning' : 'success'}>
                      {formatShiftStatusLabel(shift.status)}
                    </Badge>
                  </div>
                  <SummaryRow label="Modal awal" amount={shift.opening_cash} />
                  <SummaryRow label="Penjualan tunai" amount={summary.cashSalesTotal} />
                  <SummaryRow label="Penjualan non-tunai" amount={summary.nonCashSalesTotal} />
                  <div
                    {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.text_sm)}
                  >
                    <span {...stylex.props(u.text_base_content_75)}>
                      Transaksi · refund {formatRupiah(summary.refundTotal)}
                    </span>
                    <span {...stylex.props(u.font_medium, u.text_base_content)}>
                      {summary.transactionCount.toLocaleString('id-ID')} transaksi
                    </span>
                  </div>
                  {shift.status === 'closed' ? (
                    <>
                      <SummaryRow label="Kas seharusnya" amount={summary.expectedCash} />
                      <SummaryRow label="Kas dihitung" amount={shift.counted_cash ?? 0} />
                      <SummaryRow label="Selisih kas" amount={shift.difference_amount ?? 0} strong />
                      {shift.note && (
                        <p {...stylex.props(u.text_xs, u.text_base_content_65)}>{shift.note}</p>
                      )}
                    </>
                  ) : (
                    <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        Kas seharusnya saat ini {formatRupiah(summary.expectedCash)}
                      </p>
                      {(user?.role === 'admin' || shift.cashier_id === user?.id) && (
                        <Button variant="outline" size="xs" onClick={() => startClose(shift)}>
                          Tutup Shift
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}
