import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Alert, FormModal, PasswordInput, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateUserPin } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { UserCacheRecord } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { changePinFormSchema, type ChangePinFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const emptyPinValues: ChangePinFormValues = {
  newPin: '',
  confirmPin: '',
};

export interface UserPinModalProps {
  targetUser: UserCacheRecord | null;
  onClose: () => void;
}

export function UserPinModal({ targetUser, onClose }: UserPinModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [pinError, setPinError] = useState<string | null>(null);
  const open = targetUser !== null;

  // Validasi hanya saat tombol Simpan PIN ditekan agar tidak ada pesan validasi
  // muncul-hilang saat fokus berpindah antara PIN Baru dan Ulangi PIN Baru.
  const pinForm = useForm({
    defaultValues: emptyPinValues,
    validationLogic: revalidateLogic({
      mode: 'submit',
      modeAfterSubmission: 'submit',
    }),
    validators: {
      onDynamic: changePinFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (!targetUser) return;
      setPinError(null);
      try {
        await updateUserPin(
          {
            userId: targetUser.id,
            newPin: value.newPin.trim(),
            actorId: user?.id,
            actorRole: user?.role,
          },
          db,
        );
        showToast(`PIN untuk ${targetUser.name} berhasil diperbarui.`, 'success');
        onClose();
      } catch (err) {
        setPinError(err instanceof Error ? err.message : 'Gagal memperbarui PIN.');
      }
    },
  });

  const pinSaving = useSelector(pinForm.store, (s) => s.isSubmitting);

  const lastSessionRef = useRef<{ open: boolean; targetId: string | null }>({
    open: false,
    targetId: null,
  });
  const targetId = targetUser?.id ?? null;

  useIsomorphicLayoutEffect(() => {
    const prev = lastSessionRef.current;
    lastSessionRef.current = { open, targetId };
    if (!open) return;
    if (!prev.open || prev.targetId !== targetId) {
      setPinError(null);
      pinForm.reset(emptyPinValues);
    }
  }, [open, targetId, pinForm]);

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={() => pinForm.handleSubmit()}
      title={`Atur PIN — ${targetUser?.name ?? ''}`}
      description={
        targetUser?.role === 'admin'
          ? 'PIN ini dipakai untuk membuka layar Admin sekaligus otorisasi diskon, override stok, dan refund.'
          : 'PIN ini dipakai kasir untuk membuka layar perangkat dengan cepat.'
      }
      size="sm"
      submitLabel="Simpan PIN"
      submitting={pinSaving}
    >
      <div data-sx="space-y-3.5">
        {pinError && <Alert variant="error">{pinError}</Alert>}

        <pinForm.Field name="newPin">
          {(field) => (
            <PasswordInput
              label="PIN Baru (4–8 digit angka)"
              pin
              validator={false}
              required
              requiredMark
              monospace
              inputMode="numeric"
              autoComplete="off"
              minLength={4}
              maxLength={8}
              pattern="[0-9]{4,8}"
              placeholder="Masukkan PIN baru"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </pinForm.Field>

        <pinForm.Field name="confirmPin">
          {(field) => (
            <PasswordInput
              label="Ulangi PIN Baru"
              pin
              validator={false}
              required
              requiredMark
              monospace
              inputMode="numeric"
              autoComplete="off"
              minLength={4}
              maxLength={8}
              pattern="[0-9]{4,8}"
              placeholder="Ketik ulang PIN baru"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </pinForm.Field>
      </div>
    </FormModal>
  );
}
