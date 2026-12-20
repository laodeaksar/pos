import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Lock, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { Alert, Badge, Button, PasswordInput } from '@/components/ui';
import { getFieldError } from '@/lib/form';
import { useScrollLock } from '@/lib/scroll-lock';
import { formatUserRoleLabel } from './auth.logic';
import { useAuth } from './AuthProvider';
import { pinUnlockSchema } from './schemas';

export interface PinLockScreenProps {
  onSwitchAccount: () => void;
}

export function PinLockScreen({ onSwitchAccount }: PinLockScreenProps) {
  const { user, offlineSession, unlockWithPin, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useScrollLock(Boolean(user), overlayRef);

  const form = useForm({
    defaultValues: {
      pin: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: pinUnlockSchema,
    },
    onSubmit: async ({ value }) => {
      setError(null);
      const result = await unlockWithPin(value.pin);
      if (!result.valid) {
        setError(result.message ?? 'PIN tidak sesuai.');
        return;
      }
      form.reset({ pin: '' });
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  if (!user) return null;

  const handleSwitch = async () => {
    await logout();
    onSwitchAccount();
  };

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-lock-title"
      {...stylex.props(u.fixed, u.inset_0, u.z_50, u.flex, u.flex_col, u.items_center, u.overflow_y_auto, u.overscroll_contain, u.bg_base_200_95, u.backdrop_blur_sm, u.p_4)}
    >
      <div {...stylex.props(u.my_auto, u.w_full, u.max_w_md, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100, u.p_6, u.shadow_xl, u.shrink_0)} data-sx="space-y-5">
        <div {...stylex.props(u.flex, u.items_start, u.gap_3)}>
          <div {...stylex.props(u.h_11, u.w_11, u.rounded_xl, u.bg_primary_10, u.text_primary, u.flex, u.items_center, u.justify_center, u.shrink_0)}>
            <Lock {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />
          </div>
          <div {...stylex.props(u.min_w_0)}>
            <h1 id="pin-lock-title" {...stylex.props(u.text_lg, u.font_bold, u.text_base_content)}>
              Layar Kasir Terkunci
            </h1>
            <p {...stylex.props(u.text_sm, u.text_base_content_70, u.mt_0_5)}>
              Masukkan PIN untuk membuka kembali aplikasi dengan cepat.
            </p>
          </div>
        </div>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_50, u.p_3_5, u.flex, u.items_center, u.justify_between, u.gap_3)}>
          <div {...stylex.props(u.flex, u.items_center, u.gap_2_5, u.min_w_0)}>
            <div {...stylex.props(u.h_9, u.w_9, u.rounded_lg, u.bg_base_100, u.border, u.border_base_300, u.flex, u.items_center, u.justify_center, u.text_base_content_70, u.shrink_0)}>
              <UserRound {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
            </div>
            <div {...stylex.props(u.min_w_0)}>
              <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>{user.name}</p>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                {offlineSession.status === 'expired'
                  ? 'Sesi offline 7 hari berakhir'
                  : `Sesi offline tersisa ${offlineSession.remainingDays} hari`}
              </p>
            </div>
          </div>
          <Badge variant={user.role === 'admin' ? 'primary' : 'info'} size="sm">
            {formatUserRoleLabel(user.role)}
          </Badge>
        </div>

        {offlineSession.status === 'expired' && (
          <Alert variant="warning" title="Sesi Offline Berakhir">
            Anda masih dapat membuka aplikasi untuk melihat riwayat lokal, namun transaksi baru
            memerlukan login ulang saat online.
          </Alert>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void form.handleSubmit();
          }}
          noValidate
          data-sx="space-y-4"
        >
          <form.Field name="pin">
            {(field) => (
              <PasswordInput
                label="PIN Pengguna"
                pin
                required
                requiredMark
                monospace
                inputMode="numeric"
                autoComplete="off"
                minLength={4}
                maxLength={8}
                pattern="[0-9]{4,8}"
                validatorHint="PIN harus berupa 4 sampai 8 digit angka."
                placeholder="Masukkan 4–8 digit PIN"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8));
                  setError(null);
                }}
                error={getFieldError(field.state.meta.errors)}
                disabled={submitting}
                autoFocus
              />
            )}
          </form.Field>

          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            Buka Layar
          </Button>
        </form>

        <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.pt_2, u.border_t, u.border_base_300, u.text_xs)}>
          <span {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.text_base_content_65)}>
            <ShieldCheck {...stylex.props(u.w_3_5, u.h_3_5, u.text_primary, u.shrink_0)} aria-hidden="true" />
            PIN terenkripsi lokal di perangkat
          </span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            leftIcon={<LogOut {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
            onClick={() => void handleSwitch()}
          >
            Ganti Akun
          </Button>
        </div>
      </div>
    </div>
  );
}
