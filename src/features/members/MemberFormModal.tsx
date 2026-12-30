import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { z } from 'zod';
import {
  Alert,
  FormModal,
  NumberInput,
  PhoneInput,
  TextInput,
  ToggleField,
  useToast,
} from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import { createMember, updateMember } from '@/lib/db/members.repo';
import type { MemberRecord, UserRole } from '@/lib/db/schema';
import { formatNumberId } from '@/lib/format';
import {
  getFieldError,
  integerFieldSchema,
  toIntegerOrDefault,
  type NumberFieldValue,
} from '@/lib/form';
import { PHONE_ERROR_MESSAGE, isValidIndonesianPhone } from '@/lib/phone';
import { u } from '@/styles/utilities';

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

const EMPTY_MEMBER_FORM: MemberFormValues = {
  name: '',
  phone: '',
  points: 0,
  point_adjustment_reason: '',
  is_active: true,
};

export interface MemberFormModalProps {
  open: boolean;
  editingMember: MemberRecord | null;
  onClose: () => void;
  actorRole?: UserRole;
  actorId?: string;
}

export function MemberFormModal({
  open,
  editingMember,
  onClose,
  actorRole,
  actorId,
}: MemberFormModalProps) {
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [modalError, setModalError] = useState<string | null>(null);
  const [formDefaults, setFormDefaults] = useState<MemberFormValues>(EMPTY_MEMBER_FORM);

  const editingOriginalPoints = editingMember ? editingMember.points : null;
  const memberFormSchema = useMemo(
    () => createMemberFormSchema(editingOriginalPoints),
    [editingOriginalPoints],
  );

  const form = useForm({
    defaultValues: formDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: memberFormSchema },
    onSubmit: async ({ value }) => {
      setModalError(null);
      try {
        const pointsValue = toIntegerOrDefault(value.points, 0);
        const input = {
          name: value.name.trim(),
          phone: value.phone.trim() || null,
          points: pointsValue,
          point_adjustment_reason: value.point_adjustment_reason.trim() || null,
          is_active: value.is_active,
          actor_role: actorRole,
          actor_id: actorId,
        };
        if (editingMember) {
          await updateMember(editingMember.id, input, db);
          showToast(`Member "${input.name}" diperbarui.`, 'success');
        } else {
          await createMember(input, db);
          showToast(`Member "${input.name}" ditambahkan.`, 'success');
        }
        setFormDefaults(EMPTY_MEMBER_FORM);
        form.reset(EMPTY_MEMBER_FORM);
        onClose();
      } catch (err) {
        setModalError(err instanceof Error ? err.message : 'Gagal menyimpan member.');
      }
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);
  const currentPointsValue = useSelector(form.store, (s) => s.values.points);
  const pointsChanged =
    editingMember !== null &&
    editingOriginalPoints !== null &&
    currentPointsValue !== '' &&
    toIntegerOrDefault(currentPointsValue, editingOriginalPoints) !== editingOriginalPoints;

  useEffect(() => {
    if (!open) return;
    setModalError(null);
    const nextDefaults: MemberFormValues = editingMember
      ? {
          name: editingMember.name,
          phone: editingMember.phone ?? '',
          points: editingMember.points,
          point_adjustment_reason: '',
          is_active: editingMember.is_active,
        }
      : EMPTY_MEMBER_FORM;
    setFormDefaults(nextDefaults);
    form.reset(nextDefaults);
  }, [open, editingMember, form]);

  const handleClose = () => {
    setModalError(null);
    setFormDefaults(EMPTY_MEMBER_FORM);
    form.reset(EMPTY_MEMBER_FORM);
    onClose();
  };

  return (
    <FormModal
      open={open}
      onClose={handleClose}
      onSubmit={() => form.handleSubmit()}
      title={editingMember ? 'Ubah Member' : 'Tambah Member'}
      submitLabel={editingMember ? 'Simpan Member' : 'Tambah Member'}
      submitting={submitting}
      size="lg"
    >
      <div data-sx="space-y-3">
        {modalError && <Alert variant="error">{modalError}</Alert>}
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
                label={editingMember ? 'Saldo Poin' : 'Poin Awal'}
                suffixText="poin"
                helperText={
                  editingMember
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
                helperText={`Perubahan saldo dari ${formatNumberId(editingOriginalPoints ?? 0)} ke ${formatNumberId(toIntegerOrDefault(currentPointsValue, editingOriginalPoints ?? 0))} poin tercatat di riwayat dan log audit.`}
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
        </form.Field>
      </div>
    </FormModal>
  );
}
