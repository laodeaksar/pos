import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Trash2, Wallet } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Calendar,
  Card,
  EmptyState,
  GuideButton,
  IconButton,
  Modal,
  MoneyText,
  NumberInput,
  Select,
  StatCard,
  TextInput,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import {
  DAILY_EXPENSE_CATEGORIES,
  recordDailyExpense,
  softDeleteDailyExpense,
  updateDailyExpense,
} from '@/lib/db/expenses.repo';
import type { DailyExpenseRecord, PaymentMethod } from '@/lib/db/schema';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { formatDateOnlyId, formatPaymentMethodLabel, formatRupiah } from '@/lib/format';
import type { NumberFieldValue } from '@/lib/form';
import { u } from '@/styles/utilities';

export interface DailyExpensesTabProps {
  startDate: string;
  endDate: string;
  todayKey: string;
  expenses: DailyExpenseRecord[];
  netSales: number;
  createOpen?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
}

export function DailyExpensesTab({
  startDate,
  endDate,
  todayKey,
  expenses,
  netSales,
  createOpen = false,
  onCreateOpenChange,
}: DailyExpensesTabProps) {
  const { user, can } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();
  const canManage = can('expenses:manage');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DailyExpenseRecord | null>(null);
  const [expenseDate, setExpenseDate] = useState(todayKey);
  const [category, setCategory] = useState<string>(DAILY_EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState<NumberFieldValue>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [linkShiftId, setLinkShiftId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openShiftInfo = useLiveQuery(async () => {
    const settings = await db.settings.get('default');
    const shiftEnabled =
      isFeatureEnabled(settings, 'cashier_shift') &&
      isFeatureEnabled(settings, 'cash_drawer_movements');
    if (!shiftEnabled) return null;
    const shifts = await db.cashier_shifts.where('status').equals('open').toArray();
    return shifts.find((s) => s.cashier_id === user?.id) ?? shifts[0] ?? null;
  }, [user?.id]);

  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const simpleNetProfit = netSales - totalExpenses;

  const closeModal = () => {
    setModalOpen(false);
    onCreateOpenChange?.(false);
  };

  useEffect(() => {
    if (!createOpen) return;
    setEditing(null);
    setExpenseDate(endDate <= todayKey ? endDate : todayKey);
    setCategory(DAILY_EXPENSE_CATEGORIES[0]);
    setAmount('');
    setPaymentMethod('cash');
    setNote('');
    setLinkShiftId('');
    setError(null);
    setModalOpen(true);
  }, [createOpen, endDate, todayKey]);

  const openEdit = (item: DailyExpenseRecord) => {
    setEditing(item);
    setExpenseDate(item.expense_date);
    setCategory(item.category);
    setAmount(item.amount);
    setPaymentMethod(item.payment_method);
    setNote(item.note);
    setLinkShiftId('');
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const numericAmount = typeof amount === 'number' ? amount : Number(amount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      setError('Nominal pengeluaran harus bilangan bulat Rupiah lebih dari 0.');
      return;
    }
    if (note.trim().length < 3) {
      setError('Keterangan pengeluaran wajib diisi minimal 3 karakter.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const actor = { actor_id: user?.id, actor_role: user?.role, actor_name: user?.name };
      if (editing) {
        await updateDailyExpense(
          {
            expenseId: editing.id,
            expenseDate,
            category,
            amount: numericAmount,
            paymentMethod,
            note: note.trim(),
            ...actor,
          },
          db,
        );
        showToast('Pengeluaran diperbarui.', 'success');
      } else {
        await recordDailyExpense(
          {
            expenseDate,
            category,
            amount: numericAmount,
            paymentMethod,
            note: note.trim(),
            linkShiftId: paymentMethod === 'cash' && linkShiftId ? linkShiftId : null,
            ...actor,
          },
          db,
        );
        showToast(`Pengeluaran ${formatRupiah(numericAmount)} tercatat.`, 'success');
      }
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item: DailyExpenseRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Catatan Pengeluaran?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Pengeluaran <strong>{item.note}</strong> sebesar{' '}
          <strong>{formatRupiah(item.amount)}</strong> akan dihapus dari laporan (tetap tersimpan di
          audit log).
        </p>
      ),
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;

    try {
      await softDeleteDailyExpense(
        item.id,
        'Dihapus Admin dari halaman Laporan',
        { actor_id: user?.id, actor_role: user?.role, actor_name: user?.name },
        db,
      );
      showToast('Catatan pengeluaran dihapus.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus pengeluaran.', 'error');
    }
  };

  return (
    <div data-sx="space-y-4">
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_1,
          u.sm_grid_cols_3,
          u.gap_3,
        )}
      >
        <StatCard
          label="Penjualan Bersih Periode"
          value={<MoneyText amount={netSales} />}
        />
        <StatCard
          label="Total Pengeluaran"
          tone={totalExpenses > 0 ? 'warning' : 'default'}
          value={<MoneyText amount={totalExpenses} />}
        />
        <StatCard
          label="Laba Operasional Sederhana"
          tone={simpleNetProfit < 0 ? 'error' : simpleNetProfit > 0 ? 'success' : 'default'}
          value={<MoneyText amount={simpleNetProfit} />}
          action={
            <GuideButton
              label="Info perhitungan laba operasional sederhana"
              title="Laba Operasional Sederhana"
              description={`Periode ${
                startDate === endDate
                  ? formatDateOnlyId(startDate)
                  : `${formatDateOnlyId(startDate)} s.d. ${formatDateOnlyId(endDate)}`
              }`}
              items={[
                'Dihitung dari Penjualan Bersih dikurangi total Pengeluaran Harian pada periode aktif.',
                'Nilai ini belum memperhitungkan harga pokok barang (HPP).',
              ]}
            />
          }
        />
      </div>

      <Card
        title="Daftar Pengeluaran Operasional"
        subtitle={
          canManage
            ? 'Catat biaya rutin seperti listrik, plastik, ongkir, atau upah harian langsung offline.'
            : 'Hanya Admin yang dapat menambah, mengubah, atau menghapus catatan pengeluaran.'
        }
      >
        {expenses.length === 0 ? (
          <EmptyState
            icon={<Wallet {...stylex.props(u.size_6)} aria-hidden="true" />}
            title="Belum ada pengeluaran pada periode ini"
            description="Catatan pengeluaran operasional akan membantu melihat laba bersih harian toko Anda."
          />
        ) : (
          <div data-sx="space-y-2.5">
            {expenses.map((item) => (
              <div key={item.id} {...stylex.props(u.rounded_lg, u.border_default, u.p_3)}>
                <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                      {item.note}
                    </p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      {formatDateOnlyId(item.expense_date)} · {item.category} ·{' '}
                      {formatPaymentMethodLabel(item.payment_method)}
                      {item.drawer_movement_id ? ' · Tertaut kas keluar laci' : ''}
                    </p>
                  </div>
                  <div {...stylex.props(u.flex_center_y, u.gap_2)}>
                    <Badge variant="warning" size="sm">
                      <MoneyText amount={item.amount} />
                    </Badge>
                    {canManage && (
                      <>
                        <IconButton
                          variant="ghost"
                          size="xs"
                          label={`Ubah pengeluaran ${item.note}`}
                          onClick={() => openEdit(item)}
                          icon={<Pencil {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                        />
                        <IconButton
                          variant="ghost"
                          size="xs"
                          label={`Hapus pengeluaran ${item.note}`}
                          className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
                          onClick={() => void handleDelete(item)}
                          icon={<Trash2 {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!submitting) closeModal();
        }}
        title={editing ? 'Ubah Pengeluaran' : 'Catat Pengeluaran Harian'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" disabled={submitting} onClick={closeModal}>
              Batal
            </Button>
            <Button variant="primary" disabled={submitting} onClick={() => void handleSave()}>
              {submitting ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </>
        }
      >
        <div data-sx="space-y-3">
          {error && <Alert variant="error">{error}</Alert>}
          <div>
            <p {...stylex.props(u.mb_1, u.text_xs, u.font_medium, u.text_base_content_75)}>
              Tanggal Pengeluaran
            </p>
            <Calendar
              value={expenseDate}
              onChange={setExpenseDate}
              maxDate={todayKey}
              todayKey={todayKey}
              ariaLabel="Tanggal pengeluaran"
            />
          </div>
          <Select
            label="Kategori"
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={DAILY_EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
          <NumberInput
            label="Nominal"
            required
            prefixText="Rp"
            value={amount}
            onValueChange={setAmount}
            placeholder="0"
          />
          <Select
            label="Metode Pembayaran"
            required
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            options={[
              { value: 'cash', label: 'Tunai' },
              { value: 'bank_transfer_manual', label: 'Transfer Bank Manual' },
              { value: 'qris_manual', label: 'QRIS Manual' },
            ]}
          />
          {!editing && paymentMethod === 'cash' && openShiftInfo && (
            <Select
              label="Sumber Uang Tunai"
              value={linkShiftId}
              onChange={(e) => setLinkShiftId(e.target.value)}
              options={[
                { value: '', label: 'Kas di luar laci shift' },
                {
                  value: openShiftInfo.id,
                  label: `Potong dari laci shift (${openShiftInfo.cashier_name_snapshot})`,
                },
              ]}
            />
          )}
          <TextInput
            label="Keterangan"
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Mis. beli kantong kresek 1 pak"
          />
        </div>
      </Modal>
    </div>
  );
}
