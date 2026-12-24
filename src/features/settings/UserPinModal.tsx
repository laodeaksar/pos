import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import * as stylex from '@stylexjs/stylex';
import { Alert, Badge, FormModal, PasswordInput, useToast } from '@/components/ui';
import { u } from '@/styles/utilities';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateUserPin } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import { PIN_LENGTH } from '@/lib/db/pin.repo';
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

  const pinForm = useForm({
    defaultValues: emptyPinValues,
    validationLogic: revalidateLogic(),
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

        {targetUser && (
          <div
            {...stylex.props(
              u.flex,
              u.flex_wrap,
              u.items_center,
              u.justify_between,
              u.gap_2,
              u.rounded_lg,
              u.border,
              u.border_base_300,
              u.bg_base_200_50,
              u.px_3,
              u.py_2_5,
            )}
          >
            <div {...stylex.props(u.min_w_0)}>
              <p {...stylex.props(u.font_semibold, u.text_sm, u.text_base_content, u.truncate)}>
                {targetUser.name}
              </p>
              {targetUser.email && (
                <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
                  {targetUser.email}
                </p>
              )}
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                {targetUser.pin_hash
                  ? 'Sudah punya PIN — PIN lama langsung tidak berlaku setelah disimpan.'
                  : 'Belum punya PIN di perangkat ini.'}
                {targetUser.pin_must_change ? ' Wajib ganti PIN.' : ''}
              </p>
            </div>
            <Badge variant={targetUser.role === 'admin' ? 'primary' : 'info'} size="xs">
              {targetUser.role === 'admin' ? 'Admin' : 'Kasir'}
            </Badge>
          </div>
        )}

        <pinForm.Field name="newPin">
          {(field) => (
            <PasswordInput
              label="PIN Baru (6 digit angka)"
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
              helperText="Tepat 6 digit angka. PIN lama langsung tidak berlaku setelah disimpan."
              placeholder="Masukkan 6 digit PIN baru"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </pinForm.Field>

        <pinForm.Field name="confirmPin">
          {(field) => (
            <PasswordInput
              label="Ulangi PIN Baru"
              pin
              required
              requiredMark
              monospace
              inputMode="numeric"
              autoComplete="off"
              minLength={PIN_LENGTH}
              maxLength={PIN_LENGTH}
              pattern="[0-9]{6}"
              validatorHint="Ulangi 6 digit PIN baru yang sama."
              placeholder="Ketik ulang 6 digit PIN baru"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </pinForm.Field>
      </div>
    </FormModal>
  );
}
