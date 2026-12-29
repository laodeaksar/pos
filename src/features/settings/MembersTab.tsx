import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useLiveQuery } from 'dexie-react-hooks';
import { History, Pencil, Trash2 } from 'lucide-react';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  FormModal,
  GuideButton,
  Modal,
  IconButton,
  MoneyText,
  NumberInput,
  PhoneInput,
  SearchInput,
  Tabs,
  TextInput,
  ToggleField,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import {
  createMember,
  listMembers,
  listPointLedgerForMember,
  softDeleteMember,
  updateMember,
} from '@/lib/db/members.repo';
import { matchesMemberSearch, searchMembersIndexed } from '@/lib/db/search.repo';
import type { MemberRecord, PointLedgerReason } from '@/lib/db/schema';
import { formatDateTimeId } from '@/lib/format';
import { getFieldError, integerFieldSchema, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import { POINT_VALUE_RUPIAH } from '@/lib/loyalty';
import {
  PHONE_ERROR_MESSAGE,
  formatPhoneDisplay,
  isValidIndonesianPhone,
} from '@/lib/phone';
import { u } from '@/styles/utilities';

type MemberStatusFilter = 'all' | 'active' | 'inactive';

function createMemberFormSchema(editingOriginalPoints: number | null) {
  return z
    .object({
      name: z.string().trim().min(2, 'Nama member minimal 2 karakter.').max(120),
      phone: z
        .string()
        .trim()
        .max(20)
        .refine((value) => isValidIndonesianPhone(value), {
          message: PHONE_ERROR_MESSAGE,
        }),
      points: integerFieldSchema({
        requiredMessage: 'Poin member wajib diisi.',
        integerMessage: 'Poin member harus bilangan bulat.',
        min: 0,
        minMessage: 'Saldo poin member tidak boleh negatif.',
      }),
      point_adjustment_reason: z.string().trim().max(200),
      is_active: z.boolean(),
    })
    .superRefine((values, ctx) => {
      if (editingOriginalPoints === null) return;
      const nextPoints = toIntegerOrDefault(values.points, 0);
      if (nextPoints !== editingOriginalPoints && values.point_adjustment_reason.length < 3) {
        ctx.addIssue({
          code: 'custom',
          path: ['point_adjustment_reason'],
          message: 'Alasan penyesuaian poin minimal 3 karakter.',
        });
      }
    });
}

interface MemberFormValues {
  name: string;
  phone: string;
  points: NumberFieldValue;
  point_adjustment_reason: string;
  is_active: boolean;
}

const POINT_REASON_LABELS: Record<PointLedgerReason, string> = {
  earn: 'Poin belanja',
  redeem: 'Tukar poin',
  refund_earn_reversal: 'Refund: poin belanja dikurangi',
  refund_redeem_return: 'Refund: poin tukar dikembalikan',
  manual_adjustment: 'Penyesuaian Admin',
};

const MEMBER_POINTS_GUIDE_ITEMS = [
  'Poin bertambah otomatis 1 poin per Rp10.000 total bersih transaksi selesai yang terhubung ke member.',
  'Poin dapat ditukar kasir menjadi potongan transaksi dengan nilai 1 poin = Rp100.',
  'Penukaran poin maksimal sebesar total belanja dan saldo poin member yang tersedia.',
] as const;

const EMPTY_MEMBER_FORM: MemberFormValues = {
  name: '',
  phone: '',
  points: 0,
  point_adjustment_reason: '',
  is_active: true,
};

/**
 * Pengelolaan member khusus Admin (route /member,
 * hanya dirender saat fitur loyalitas aktif).
 * Aturan poin: 1 poin per Rp10.000 total bersih; 1 poin = potongan Rp100.
 */
export function MembersTab({ addMemberSignal = 0 }: { addMemberSignal?: number }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginalPoints, setEditingOriginalPoints] = useState<number | null>(null);
  const [formDefaults, setFormDefaults] = useState<MemberFormValues>(EMPTY_MEMBER_FORM);
  const [historyMemberId, setHistoryMemberId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberStatusFilter>('all');
  const [error, setError] = useState<string | null>(null);

  const members = useLiveQuery(() => listMembers({ includeInactive: true }, db), []);
  const history = useLiveQuery(
    async () => (historyMemberId ? listPointLedgerForMember(historyMemberId, db) : []),
    [historyMemberId],
  );
  const historyMember = members?.find((member) => member.id === historyMemberId);

  const memberFormSchema = useMemo(
    () => createMemberFormSchema(editingOriginalPoints),
    [editingOriginalPoints],
  );

  const summary = useMemo(() => {
    const list = members ?? [];
    let activeCount = 0;
    let inactiveCount = 0;
    let totalPoints = 0;
    for (const member of list) {
      if (member.is_active) activeCount += 1;
      else inactiveCount += 1;
      totalPoints += Math.max(0, member.points);
    }
    return {
      totalCount: list.length,
      activeCount,
      inactiveCount,
      totalPoints,
      estimatedValue: totalPoints * POINT_VALUE_RUPIAH,
    };
  }, [members]);

  const indexedMemberIds = useLiveQuery(async () => {
    const q = searchQuery.trim();
    if (!q) return null;
    const matched = await searchMembersIndexed(q, { includeInactive: true }, db);
    return new Set(matched.map((item) => item.id));
  }, [searchQuery]);

  const filteredMembers = useMemo(() => {
    const list = members ?? [];
    const trimmedQuery = searchQuery.trim();
    return list.filter((member) => {
      if (statusFilter === 'active' && !member.is_active) return false;
      if (statusFilter === 'inactive' && member.is_active) return false;
      if (!trimmedQuery) return true;
      if (indexedMemberIds) return indexedMemberIds.has(member.id);
      return matchesMemberSearch(member, trimmedQuery);
    });
  }, [members, searchQuery, statusFilter, indexedMemberIds]);

  const form = useForm({
    defaultValues: formDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: memberFormSchema },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        const pointsValue = toIntegerOrDefault(value.points, 0);
        const input = {
          name: value.name.trim(),
          phone: value.phone.trim() || null,
          points: pointsValue,
          point_adjustment_reason: value.point_adjustment_reason.trim() || null,
          is_active: value.is_active,
          actor_role: user?.role,
          actor_id: user?.id,
        };
        if (editingId) {
          await updateMember(editingId, input, db);
          showToast(`Member "${input.name}" diperbarui.`, 'success');
        } else {
          await createMember(input, db);
          showToast(`Member "${input.name}" ditambahkan.`, 'success');
        }
        setEditingId(null);
        setEditingOriginalPoints(null);
        setFormDefaults(EMPTY_MEMBER_FORM);
        form.reset(EMPTY_MEMBER_FORM);
        setFormOpen(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan member.');
      }
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);
  const currentPointsValue = useSelector(form.store, (s) => s.values.points);
  const pointsChanged =
    editingId !== null &&
    editingOriginalPoints !== null &&
    currentPointsValue !== '' &&
    toIntegerOrDefault(currentPointsValue, editingOriginalPoints) !== editingOriginalPoints;

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setEditingOriginalPoints(null);
    setFormDefaults(EMPTY_MEMBER_FORM);
    setError(null);
    form.reset(EMPTY_MEMBER_FORM);
  };

  const startEdit = (member: MemberRecord) => {
    const nextDefaults: MemberFormValues = {
      name: member.name,
      phone: member.phone ?? '',
      points: member.points,
      point_adjustment_reason: '',
      is_active: member.is_active,
    };
    setEditingId(member.id);
    setEditingOriginalPoints(member.points);
    setFormDefaults(nextDefaults);
    setError(null);
    form.reset(nextDefaults);
    setFormOpen(true);
  };

  const startCreate = () => {
    resetForm();
    setFormOpen(true);
  };

  // Tombol Tambah Member ada di PageHeader halaman /member.
  const lastAddSignalRef = useRef(addMemberSignal);
  useEffect(() => {
    if (addMemberSignal !== lastAddSignalRef.current) {
      lastAddSignalRef.current = addMemberSignal;
      startCreate();
    }
    // startCreate stabil secara perilaku; cukup picu saat sinyal berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addMemberSignal]);

  const handleDelete = async (member: MemberRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Member?',
      message: `Member "${member.name}" dihapus dari pilihan kasir. Riwayat transaksi dan poin lama tetap utuh.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;
    try {
      await softDeleteMember(member.id, db, user?.role, user?.id);
      if (historyMemberId === member.id) setHistoryMemberId(null);
      if (editingId === member.id) resetForm();
      showToast(`Member "${member.name}" dihapus.`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus member.');
    }
  };

  const memberSuggestions = useMemo(
    () => (members ?? []).slice(0, 50).map((member) => member.name),
    [members],
  );

  return (
    <div data-sx="space-y-4">
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_1,
          u.sm_grid_cols_3,
          u.gap_3,
          u.combo_grid_cols_1_sm_grid_cols_3,
        )}
      >
        <Card bodyClassName={[u.p_4]}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Member Terdaftar</p>
          <p {...stylex.props(u.text_xl, u.font_bold, u.tabular_nums, u.text_base_content)}>
            {summary.activeCount.toLocaleString('id-ID')} aktif
          </p>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            {summary.inactiveCount.toLocaleString('id-ID')} nonaktif · total{' '}
            {summary.totalCount.toLocaleString('id-ID')}
          </p>
        </Card>
        <Card bodyClassName={[u.p_4]}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Total Poin Beredar</p>
          <p {...stylex.props(u.text_xl, u.font_bold, u.tabular_nums, u.text_base_content)}>
            {summary.totalPoints.toLocaleString('id-ID')} poin
          </p>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            Akumulasi seluruh member terdaftar
          </p>
        </Card>
        <Card bodyClassName={[u.p_4]}>
          <div {...stylex.props(u.flex_between, u.gap_2)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Estimasi Nilai Tukar</p>
            <GuideButton
              label="Info aturan poin member"
              title="Aturan Poin Member"
              description="Cara kerja perolehan dan penukaran poin loyalitas pelanggan."
              items={MEMBER_POINTS_GUIDE_ITEMS}
            />
          </div>
          <p {...stylex.props(u.text_xl, u.font_bold, u.text_primary)}>
            <MoneyText amount={summary.estimatedValue} />
          </p>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            Tarif 1 poin = Rp{POINT_VALUE_RUPIAH.toLocaleString('id-ID')}
          </p>
        </Card>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <FormModal
        open={formOpen}
        onClose={resetForm}
        onSubmit={() => form.handleSubmit()}
        title={editingId ? 'Ubah Member' : 'Tambah Member'}
        submitLabel={editingId ? 'Simpan Member' : 'Tambah Member'}
        submitting={submitting}
        size="lg"
      >
        <div data-sx="space-y-3">
        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_1,
            u.sm_grid_cols_3,
            u.gap_3,
            u.combo_grid_cols_1_sm_grid_cols_3,
          )}
        >
          <form.Field name="name">
            {(field) => (
              <TextInput
                label="Nama Member"
                required
                placeholder="Contoh: Ibu Sari"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
          <form.Field name="phone">
            {(field) => (
              <PhoneInput
                label="Telepon"
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
          <form.Field name="points">
            {(field) => (
              <NumberInput
                label={editingId ? 'Saldo Poin' : 'Poin Awal'}
                suffixText="poin"
                helperText={
                  editingId
                    ? 'Tidak boleh negatif. Perubahan saldo wajib disertai alasan.'
                    : 'Isi 0 bila member mulai tanpa poin.'
                }
                value={field.state.value}
                onBlur={field.handleBlur}
                onValueChange={field.handleChange}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
        </div>
        {pointsChanged && (
          <form.Field name="point_adjustment_reason">
            {(field) => (
              <TextInput
                label="Alasan Penyesuaian Poin"
                required
                placeholder="Contoh: Koreksi selisih poin transaksi"
                helperText={`Perubahan saldo dari ${editingOriginalPoints?.toLocaleString('id-ID')} ke ${toIntegerOrDefault(currentPointsValue, editingOriginalPoints ?? 0).toLocaleString('id-ID')} poin tercatat di riwayat dan log audit.`}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </form.Field>
        )}
        <form.Field name="is_active">
          {(field) => (
            <ToggleField
              label="Member Aktif"
              description="Member nonaktif tidak dapat dipilih kasir."
              checked={field.state.value}
              onCheckedChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>        </div>
      </FormModal>
      <Card>
        <div data-sx="space-y-3">
          <div
            {...stylex.props(
              u.flex,
              u.gap_2,
              u.sm_justify_between,
              u.combo_flex_col_sm_flex_row_items_stretch_sm_items_center,
            )}
          >
            <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
              Daftar Member ({filteredMembers.length})
            </h2>
            <Tabs<MemberStatusFilter>
              ariaLabel="Filter status member"
              value={statusFilter}
              onChange={setStatusFilter}
              items={[
                { value: 'all', label: 'Semua', count: summary.totalCount },
                { value: 'active', label: 'Aktif', count: summary.activeCount },
                { value: 'inactive', label: 'Nonaktif', count: summary.inactiveCount },
              ]}
            />
          </div>

          {summary.totalCount > 0 && (
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Cari member"
              ariaLabel="Pencarian member"
              suggestions={memberSuggestions}
            />
          )}

          {summary.totalCount === 0 ? (
            <EmptyState
              title="Belum ada member"
              description="Tekan tombol Tambah Member untuk menambahkan member pertama."
            />
          ) : filteredMembers.length === 0 ? (
            <EmptyState
              title="Member tidak ditemukan"
              description="Ubah kata kunci pencarian atau filter status untuk melihat member lain."
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                >
                  Reset Filter
                </Button>
              }
            />
          ) : (
            filteredMembers.map((member) => (
              <div
                key={member.id}
                {...stylex.props(
                  u.flex_between,
                  u.gap_2,
                  u.rounded_lg,
                  u.border_default,
                  u.px_3,
                  u.py_2,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p
                    {...stylex.props(
                      u.flex_center_y,
                      u.gap_2,
                      u.font_semibold,
                      u.text_sm,
                      u.text_base_content,
                    )}
                  >
                    <span {...stylex.props(u.truncate)}>{member.name}</span>
                    {!member.is_active && (
                      <Badge variant="warning" size="xs">
                        Nonaktif
                      </Badge>
                    )}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    {formatPhoneDisplay(member.phone, 'Tanpa telepon')} · Saldo{' '}
                    {member.points.toLocaleString('id-ID')} poin
                  </p>
                </div>
                <span {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
                  <IconButton
                    size="sm"
                    variant="ghost"
                    label={`Riwayat poin ${member.name}`}
                    onClick={() => setHistoryMemberId(member.id)}
                    icon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    label={`Ubah member ${member.name}`}
                    onClick={() => startEdit(member)}
                    icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="ghost"
                    className={[u.text_error]}
                    label={`Hapus member ${member.name}`}
                    onClick={() => void handleDelete(member)}
                    icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                </span>
              </div>
            ))
          )}
        </div>
      </Card>

      <Modal
        open={historyMember !== undefined}
        onClose={() => setHistoryMemberId(null)}
        title={historyMember ? `Riwayat Poin ${historyMember.name}` : 'Riwayat Poin'}
        size="md"
      >
        <div data-sx="space-y-2">
          {!history || history.length === 0 ? (
            <p {...stylex.props(u.text_sm, u.text_base_content_65)}>
              Belum ada riwayat poin untuk member ini.
            </p>
          ) : (
            history.map((entry) => (
              <div
                key={entry.id}
                {...stylex.props(
                  u.flex_between,
                  u.gap_2,
                  u.text_sm,
                  u.text_base_content,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.font_medium, u.truncate)}>
                    {POINT_REASON_LABELS[entry.reason]}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
                    {formatDateTimeId(entry.created_at)}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </p>
                </div>
                <span {...stylex.props(u.text_right, u.shrink_0)}>
                  <span
                    {...stylex.props(
                      u.font_bold,
                      entry.delta > 0 ? u.text_success : u.text_error,
                    )}
                  >
                    {entry.delta > 0 ? '+' : ''}
                    {entry.delta.toLocaleString('id-ID')} poin
                  </span>
                  <span {...stylex.props(u.block, u.text_xs, u.text_base_content_65)}>
                    Saldo {entry.balance_after.toLocaleString('id-ID')}
                  </span>
                </span>
              </div>
            ))
          )}        </div>
      </Modal>
    </div>
  );
}
