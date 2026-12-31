import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownLeft, ArrowUpRight, Clock, History } from 'lucide-react';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Modal,
  MoneyText,
  NumberInput,
  Select,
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
import type { CashDrawerMovementType, CashierShiftRecord } from '@/lib/db/schema';
import {
  closeCashierShift,
  DRAWER_MOVEMENT_CATEGORIES,
  listCashierShiftWorkspace,
  openCashierShift,
  recordCashDrawerMovement,
} from '@/lib/db/shifts.repo';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { formatDateTimeId, formatNumberId, formatRupiah } from '@/lib/format';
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
    <div {...stylex.props(u.flex_between, u.gap_2, u.text_sm)}>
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
  const [drawerModalOpen, setDrawerModalOpen] = useState(false);
  const [drawerType, setDrawerType] = useState<CashDrawerMovementType>('cash_out');
  const [drawerAmount, setDrawerAmount] = useState<NumberFieldValue>('');
  const [drawerCategory, setDrawerCategory] = useState<string>(
    DRAWER_MOVEMENT_CATEGORIES.cash_out[0],
  );
  const [drawerNote, setDrawerNote] = useState('');
  const [drawerSubmitting, setDrawerSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const actor = useMemo(
    () => ({ actor_role: user?.role, actor_id: user?.id, actor_name: user?.name }),
    [user?.id, user?.name, user?.role],
  );

  const data = useLiveQuery(async () => {
    try {
      const [workspace, settings] = await Promise.all([
        listCashierShiftWorkspace(actor, db),
        db.settings.get('default'),
      ]);
      return {
        ...workspace,
        drawerMovementsEnabled: isFeatureEnabled(settings, 'cash_drawer_movements'),
      };
    } catch {
      return {
        shifts: [],
        transactions: [],
        refunds: [],
        drawerMovements: [],
        splitPayments: [],
        drawerMovementsEnabled: false,
      };
    }
  }, [actor]);

  const drawerMovementsEnabled = data?.drawerMovementsEnabled ?? false;
  const shifts = data?.shifts ?? [];
  const drawerMovements = data?.drawerMovements ?? [];
  const splitPayments = data?.splitPayments ?? [];
  const ownOpenShift =
    shifts.find((shift) => shift.status === 'open' && shift.cashier_id === user?.id) ?? null;
  const ownSummary = ownOpenShift
    ? computeShiftSummary(
        ownOpenShift,
        data?.transactions ?? [],
        data?.refunds ?? [],
        drawerMovements,
        splitPayments,
      )
    : null;
  const closingSummary = closingShift
    ? computeShiftSummary(
        closingShift,
        data?.transactions ?? [],
        data?.refunds ?? [],
        drawerMovements,
        splitPayments,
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

  const openDrawerModal = (nextType: CashDrawerMovementType) => {
    setError(null);
    setDrawerType(nextType);
    setDrawerAmount('');
    setDrawerCategory(DRAWER_MOVEMENT_CATEGORIES[nextType][0]);
    setDrawerNote('');
    setDrawerModalOpen(true);
  };

  const handleSubmitDrawer = async () => {
    if (!ownOpenShift) return;
    const numericAmount = typeof drawerAmount === 'number' ? drawerAmount : Number(drawerAmount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      setError('Nominal kas laci wajib bilangan bulat Rupiah lebih dari 0.');
      return;
    }
    if (drawerNote.trim().length < 3) {
      setError('Catatan kas laci wajib diisi minimal 3 karakter.');
      return;
    }
    setDrawerSubmitting(true);
    setError(null);
    try {
      await recordCashDrawerMovement(
        {
          shiftId: ownOpenShift.id,
          type: drawerType,
          amount: numericAmount,
          category: drawerCategory,
          note: drawerNote.trim(),
          ...actor,
        },
        db,
      );
      setDrawerModalOpen(false);
      showToast(
        `${drawerType === 'cash_in' ? 'Kas masuk' : 'Kas keluar'} ${formatRupiah(numericAmount)} tercatat.`,
        'success',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat kas laci.');
    } finally {
      setDrawerSubmitting(false);
    }
  };

  return (
    <>
      {/* Baris status ringkas: Bayar tetap satu-satunya tombol primary di Kasir. */}
      <div
        {...stylex.props(
          u.flex_between,
          u.gap_3,
          u.rounded_box,
          u.border_default,
          u.bg_base_100,
          u.px_4,
          u.py_3,
        )}
      >
        <div {...stylex.props(u.min_w_0)}>
          <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
            Shift Kasir
            <span {...stylex.props(u.text_base_content_65)}>
              {' · '}
              {ownOpenShift
                ? `terbuka sejak ${formatDateTimeId(ownOpenShift.opened_at)}`
                : 'belum dibuka'}
            </span>
          </p>
          <p
            {...stylex.props(
              u.mt_0_5,
              u.text_xs,
              u.text_base_content_65,
              u.combo_hidden_sm_block,
            )}
          >
            {ownOpenShift && ownSummary
              ? `Tunai ${formatRupiah(ownSummary.cashSalesTotal)} · ${formatNumberId(ownSummary.transactionCount)} transaksi · kas seharusnya ${formatRupiah(ownSummary.expectedCash)}`
              : 'Transaksi tetap dapat berjalan tanpa shift.'}
          </p>
        </div>
        <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2, u.shrink_0)}>
          {ownOpenShift && drawerMovementsEnabled && (
            <>
              <Button
                variant="outline"
                size="sm"
                iconOnlyOnMobile
                leftIcon={<ArrowDownLeft {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={() => openDrawerModal('cash_in')}
              >
                Kas Masuk
              </Button>
              <Button
                variant="outline"
                size="sm"
                iconOnlyOnMobile
                leftIcon={<ArrowUpRight {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={() => openDrawerModal('cash_out')}
              >
                Kas Keluar
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            iconOnlyOnMobile
            leftIcon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={() => setHistoryOpen(true)}
          >
            Riwayat Shift
          </Button>
          {ownOpenShift ? (
            <Button variant="secondary" size="sm" onClick={() => startClose(ownOpenShift)}>
              Tutup Shift
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Clock {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => {
                setError(null);
                setOpenModalOpen(true);
              }}
            >
              Buka Shift
            </Button>
          )}
        </div>
      </div>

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
              {...stylex.props(u.rounded_lg, u.border_default, u.px_3, u.py_2)}
              data-sx="space-y-1.5"
            >
              <SummaryRow label="Modal awal" amount={closingShift.opening_cash} />
              <SummaryRow label="Penjualan tunai" amount={closingSummary.cashSalesTotal} />
              <SummaryRow label="Tunai masuk laci" amount={closingSummary.cashReceivedTotal} />
              <SummaryRow label="Penjualan non-tunai" amount={closingSummary.nonCashSalesTotal} />
              <div {...stylex.props(u.flex_between, u.gap_2, u.text_sm)}>
                <span {...stylex.props(u.text_base_content_75)}>Jumlah transaksi</span>
                <span {...stylex.props(u.font_medium, u.font_money, u.tabular_nums, u.text_base_content)}>
                  {formatNumberId(closingSummary.transactionCount)}
                </span>
              </div>
              <SummaryRow label="Refund selama shift" amount={closingSummary.refundTotal} />
              <SummaryRow label="Refund tunai keluar" amount={-closingSummary.cashRefundTotal} />
              {(closingSummary.cashInTotal > 0 || drawerMovementsEnabled) && (
                <SummaryRow label="Kas masuk laci" amount={closingSummary.cashInTotal} />
              )}
              {(closingSummary.cashOutTotal > 0 || drawerMovementsEnabled) && (
                <SummaryRow label="Kas keluar laci" amount={-closingSummary.cashOutTotal} />
              )}
              <SummaryRow label="Kas seharusnya" amount={closingSummary.expectedCash} strong />
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                Kas seharusnya = modal awal + tunai masuk laci - refund tunai + kas masuk - kas
                keluar. Penjualan non-tunai tidak masuk laci.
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
                label="Catatan"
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
            icon={<Clock {...stylex.props(u.size_6)} aria-hidden="true" />}
            title="Belum ada shift"
            description="Shift yang dibuka akan tercatat di sini beserta ringkasan dan selisih kasnya."
          />
        ) : (
          <div data-sx="space-y-2.5">
            {shifts.map((shift) => {
              const summary =
                shift.status === 'closed'
                  ? snapshotShiftSummary(shift)
                  : computeShiftSummary(
                      shift,
                      data?.transactions ?? [],
                      data?.refunds ?? [],
                      drawerMovements,
                      splitPayments,
                    );
              return (
                <div
                  key={shift.id}
                  {...stylex.props(u.rounded_lg, u.border_default, u.px_3, u.py_2_5)}
                  data-sx="space-y-1.5"
                >
                  <div
                    {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}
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
                    {...stylex.props(u.flex_between, u.gap_2, u.text_sm)}
                  >
                    <span {...stylex.props(u.text_base_content_75)}>
                      Transaksi · refund {formatRupiah(summary.refundTotal)}
                    </span>
                    <span {...stylex.props(u.font_medium, u.font_money, u.tabular_nums, u.text_base_content)}>
                      {formatNumberId(summary.transactionCount)} transaksi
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
                    <div {...stylex.props(u.flex_between, u.gap_2)}>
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

      {drawerMovementsEnabled && (
        <Modal
          open={drawerModalOpen}
          onClose={() => {
            if (!drawerSubmitting) setDrawerModalOpen(false);
          }}
          title={drawerType === 'cash_in' ? 'Catat Kas Masuk Laci' : 'Catat Kas Keluar Laci'}
          description="Pergerakan ini langsung memengaruhi Kas Seharusnya pada shift aktif Anda."
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                disabled={drawerSubmitting}
                onClick={() => setDrawerModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                disabled={drawerSubmitting}
                onClick={() => void handleSubmitDrawer()}
              >
                {drawerSubmitting ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </>
          }
        >
          <div data-sx="space-y-3">
            {error && <Alert variant="error">{error}</Alert>}
            <NumberInput
              label="Nominal"
              required
              prefixText="Rp"
              value={drawerAmount}
              onValueChange={(value) => setDrawerAmount(value)}
              placeholder="0"
            />
            <Select
              label="Kategori"
              required
              value={drawerCategory}
              onChange={(e) => setDrawerCategory(e.target.value)}
              options={DRAWER_MOVEMENT_CATEGORIES[drawerType].map((label) => ({
                value: label,
                label,
              }))}
            />
            <TextInput
              label="Catatan"
              required
              value={drawerNote}
              onChange={(e) => setDrawerNote(e.target.value)}
              placeholder={
                drawerType === 'cash_in'
                  ? 'Mis. tambahan uang receh dari pemilik'
                  : 'Mis. beli kantong plastik / bayar galon'
              }
            />
          </div>
        </Modal>
      )}
    </>
  );
}
