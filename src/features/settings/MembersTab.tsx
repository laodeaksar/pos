import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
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
  IconButton,
  NumberInput,
  PhoneInput,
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
import type { MemberRecord, PointLedgerReason } from '@/lib/db/schema';
import { formatDateTimeId } from '@/lib/format';
import { getFieldError, integerFieldSchema, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import {
  PHONE_ERROR_MESSAGE,
  formatPhoneDisplay,
  isValidIndonesianPhone,
} from '@/lib/phone';
import { u } from '@/styles/utilities';

const memberFormSchema = z.object({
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
  }),
  is_active: z.boolean(),
});

interface MemberFormValues {
  name: string;
  phone: string;
  points: NumberFieldValue;
  is_active: boolean;
}

const POINT_REASON_LABELS: Record<PointLedgerReason, string> = {
  earn: 'Poin belanja',
  redeem: 'Tukar poin',
  refund_earn_reversal: 'Refund: poin belanja dikurangi',
  refund_redeem_return: 'Refund: poin tukar dikembalikan',
  manual_adjustment: 'Penyesuaian Admin',
};

/**
 * Pengelolaan member khusus Admin (tab Pengaturan > Member & Poin,
 * hanya dirender saat fitur loyalitas aktif).
 * Aturan poin: 1 poin per Rp10.000 total bersih; 1 poin = potongan Rp100.
 */
export function MembersTab() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();
  const EMPTY_MEMBER_FORM: MemberFormValues = {
    name: '',
    phone: '',
    points: 0,
    is_active: true,
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDefaults, setFormDefaults] = useState<MemberFormValues>(EMPTY_MEMBER_FORM);
  const [historyMemberId, setHistoryMemberId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const members = useLiveQuery(() => listMembers({ includeInactive: true }, db), []);
  const history = useLiveQuery(
    async () => (historyMemberId ? listPointLedgerForMember(historyMemberId, db) : []),
    [historyMemberId],
  );
  const historyMember = members?.find((member) => member.id === historyMemberId);

  const form = useForm({
    defaultValues: formDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: memberFormSchema },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        const input = {
          name: value.name.trim(),
          phone: value.phone.trim() || null,
          points: toIntegerOrDefault(value.points, 0),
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
        setFormDefaults(EMPTY_MEMBER_FORM);
        form.reset(EMPTY_MEMBER_FORM);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan member.');
      }
    },
  });
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  const startEdit = (member: MemberRecord) => {
    const nextDefaults: MemberFormValues = {
      name: member.name,
      phone: member.phone ?? '',
      points: member.points,
      is_active: member.is_active,
    };
    setEditingId(member.id);
    setFormDefaults(nextDefaults);
    setError(null);
    form.reset(nextDefaults);
  };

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
      await softDeleteMember(member.id, db, user?.role);
      if (historyMemberId === member.id) setHistoryMemberId(null);
      if (editingId === member.id) {
        setEditingId(null);
        setFormDefaults(EMPTY_MEMBER_FORM);
        form.reset(EMPTY_MEMBER_FORM);
      }
      showToast(`Member "${member.name}" dihapus.`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus member.');
    }
  };

  return (
    <div data-sx="space-y-4">
      <Alert variant="info" title="Aturan Poin Member">
        Poin bertambah otomatis 1 poin per Rp10.000 total bersih transaksi selesai. Poin dapat
        ditukar kasir menjadi potongan transaksi: 1 poin = Rp100, maksimal sebesar total belanja
        dan saldo poin member.
      </Alert>

      {error && <Alert variant="error">{error}</Alert>}

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void form.handleSubmit();
          }}
          noValidate
          data-sx="space-y-3"
        >
          <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
            {editingId ? 'Ubah Member' : 'Tambah Member'}
          </h2>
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
                  requiredMark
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
                  label="Telepon (opsional)"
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
                  allowNegative={Boolean(editingId)}
                  helperText={
                    editingId
                      ? 'Perubahan saldo dicatat sebagai penyesuaian Admin.'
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
          </form.Field>
          <div {...stylex.props(u.flex, u.justify_end, u.gap_2)}>
            {editingId && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditingId(null);
                  setFormDefaults(EMPTY_MEMBER_FORM);
                  form.reset(EMPTY_MEMBER_FORM);
                }}
              >
                Batal Ubah
              </Button>
            )}
            <Button type="submit" variant="primary" loading={submitting}>
              {editingId ? 'Simpan Member' : 'Tambah Member'}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <div data-sx="space-y-3">
          <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
            Daftar Member ({members?.length ?? 0})
          </h2>
          {!members || members.length === 0 ? (
            <EmptyState
              title="Belum ada member"
              description="Tambahkan member pertama melalui formulir di atas."
            />
          ) : (
            members.map((member) => (
              <div
                key={member.id}
                {...stylex.props(
                  u.flex,
                  u.items_center,
                  u.justify_between,
                  u.gap_2,
                  u.rounded_lg,
                  u.border,
                  u.border_base_300,
                  u.px_3,
                  u.py_2,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.flex, u.items_center, u.gap_2, u.font_semibold, u.text_sm, u.text_base_content)}>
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
                <span {...stylex.props(u.flex, u.items_center, u.gap_1, u.shrink_0)}>
                  <IconButton
                    size="sm"
                    variant="ghost"
                    label={`Riwayat poin ${member.name}`}
                    onClick={() =>
                      setHistoryMemberId(historyMemberId === member.id ? null : member.id)
                    }
                    icon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    label={`Ubah member ${member.name}`}
                    onClick={() => startEdit(member)}
                    icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="ghost"
                    className={[u.text_error]}
                    label={`Hapus member ${member.name}`}
                    onClick={() => void handleDelete(member)}
                    icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                </span>
              </div>
            ))
          )}
        </div>
      </Card>

      {historyMember && (
        <Card>
          <div data-sx="space-y-2">
            <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
              Riwayat Poin {historyMember.name}
            </h2>
            {!history || history.length === 0 ? (
              <p {...stylex.props(u.text_sm, u.text_base_content_65)}>
                Belum ada riwayat poin untuk member ini.
              </p>
            ) : (
              history.map((entry) => (
                <div
                  key={entry.id}
                  {...stylex.props(
                    u.flex,
                    u.items_center,
                    u.justify_between,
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
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
