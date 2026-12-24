import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import {
  Alert,
  FormModal,
  PasswordInput,
  Select,
  TextInput,
  ToggleField,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { createLocalUser, updateLocalUser } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import { PIN_LENGTH } from '@/lib/db/pin.repo';
import type { UserCacheRecord, UserRole } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { createUserFormSchema, type UserFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function buildUserFormDefaults(editingUser: UserCacheRecord | null): UserFormValues {
  if (editingUser) {
    return {
      name: editingUser.name,
      email: editingUser.email ?? '',
      role: editingUser.role,
      is_active: editingUser.is_active,
      pin: '',
    };
  }
  return {
    name: '',
    email: '',
    role: 'cashier',
    is_active: true,
    pin: '',
  };
}

export interface UserFormModalProps {
  open: boolean;
  editingUser: UserCacheRecord | null;
  onClose: () => void;
}

export function UserFormModal({ open, editingUser, onClose }: UserFormModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const isEdit = editingUser !== null;
  const [userError, setUserError] = useState<string | null>(null);

  const userSchema = useMemo(() => createUserFormSchema(isEdit), [isEdit]);
  const defaultValues = useMemo<UserFormValues>(
    () => buildUserFormDefaults(editingUser),
    [editingUser],
  );

  const userForm = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: userSchema,
    },
    onSubmit: async ({ value }) => {
      setUserError(null);
      try {
        if (editingUser) {
          await updateLocalUser(
            {
              userId: editingUser.id,
              name: value.name.trim(),
              email: value.email.trim(),
              role: value.role,
              isActive: value.is_active,
              actorId: user?.id,
              actorRole: user?.role,
            },
            db,
          );
          showToast(`Data pengguna "${value.name.trim()}" diperbarui.`, 'success');
        } else {
          await createLocalUser(
            {
              name: value.name.trim(),
              email: value.email.trim(),
              role: value.role,
              pin: value.pin.trim(),
              actorId: user?.id,
              actorRole: user?.role,
            },
            db,
          );
          showToast(`Pengguna "${value.name.trim()}" berhasil ditambahkan.`, 'success');
        }
        onClose();
      } catch (err) {
        setUserError(err instanceof Error ? err.message : 'Gagal menyimpan data pengguna.');
      }
    },
  });

  const userSaving = useSelector(userForm.store, (s) => s.isSubmitting);

  const latestDefaultsRef = useRef(defaultValues);
  latestDefaultsRef.current = defaultValues;
  const lastSessionRef = useRef<{ open: boolean; targetKey: string }>({
    open: false,
    targetKey: '__new__',
  });
  const targetKey = editingUser?.id ?? '__new__';

  useIsomorphicLayoutEffect(() => {
    const prev = lastSessionRef.current;
    lastSessionRef.current = { open, targetKey };
    if (!open) return;
    if (!prev.open || prev.targetKey !== targetKey) {
      setUserError(null);
      userForm.reset(latestDefaultsRef.current);
    }
  }, [open, targetKey, userForm]);

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => userForm.handleSubmit()}
      title={isEdit ? 'Ubah Data Pengguna' : 'Tambah Pengguna Baru'}
      description={
        isEdit
          ? 'Perbarui nama, peran, atau status aktif akun di perangkat ini.'
          : 'Pengguna baru dapat langsung masuk menggunakan PIN lokal.'
      }
      size="sm"
      submitLabel={isEdit ? 'Simpan' : 'Tambah'}
      submitting={userSaving}
    >
      <div data-sx="space-y-3.5">
        {userError && <Alert variant="error">{userError}</Alert>}

        {isEdit && !editingUser.pin_hash && (
          <Alert variant="info">
            PIN perangkat untuk pengguna ini belum diatur. Gunakan tombol Atur PIN pada kartu akun.
          </Alert>
        )}

        <userForm.Field name="name">
          {(field) => (
            <TextInput
              label="Nama Pengguna"
              required
              requiredMark
              minLength={2}
              validatorHint="Nama pengguna minimal 2 karakter."
              placeholder="Contoh: Siti (Kasir Shift Sore)"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </userForm.Field>

        <userForm.Field name="email">
          {(field) => (
            <TextInput
              label="Email (Opsional)"
              type="email"
              placeholder="Contoh: siti@toko.id"
              validatorHint="Masukkan alamat email yang valid."
              helperText={
                isEdit && field.state.value.trim() === ''
                  ? 'Belum diatur — opsional untuk akun lokal perangkat.'
                  : undefined
              }
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </userForm.Field>

        <userForm.Field name="role">
          {(field) => (
            <Select
              label="Peran Akses"
              required
              requiredMark
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value as UserRole)}
              error={getFieldError(field.state.meta.errors)}
              options={[
                { value: 'cashier', label: 'Kasir (Transaksi & Lihat Stok)' },
                { value: 'admin', label: 'Admin (Akses Penuh)' },
              ]}
            />
          )}
        </userForm.Field>

        {!isEdit && (
          <userForm.Field name="pin">
            {(field) => (
              <PasswordInput
                label="PIN Awal (6 digit)"
                pin
                required
                requiredMark
                monospace
                inputMode="numeric"
                autoComplete="off"
                minLength={PIN_LENGTH}
                maxLength={PIN_LENGTH}
                pattern="[0-9]{6}"
                validatorHint="PIN harus tepat 6 digit angka."
                placeholder="Contoh: 222222"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))}
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </userForm.Field>
        )}

        {isEdit && (
          <userForm.Field name="is_active">
            {(field) => (
              <ToggleField
                label="Akun Aktif"
                description="Nonaktifkan jika kasir tidak lagi bertugas di perangkat ini."
                checked={field.state.value}
                onBlur={field.handleBlur}
                onCheckedChange={field.handleChange}
              />
            )}
          </userForm.Field>
        )}
      </div>
    </FormModal>
  );
}
