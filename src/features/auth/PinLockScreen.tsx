import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Lock, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { Alert, Badge, Button, PasswordInput } from '@/components/ui';
import { PIN_LENGTH } from '@/lib/db/pin.repo';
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
  const [verifying, setVerifying] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const autoVerifyingRef = useRef(false);

  useScrollLock(Boolean(user), overlayRef);

  const runUnlock = async (
    candidatePin: string,
    onClearPin: () => void,
    onResetPin: () => void,
  ) => {
    if (autoVerifyingRef.current) return;
    autoVerifyingRef.current = true;
    setVerifying(true);
    setError(null);
    try {
      const result = await unlockWithPin(candidatePin);
      if (!result.valid) {
        setError(result.message ?? 'PIN tidak sesuai.');
        onClearPin();
        requestAnimationFrame(() => {
          pinInputRef.current?.focus();
        });
        return;
      }
      onResetPin();
    } finally {
      autoVerifyingRef.current = false;
      setVerifying(false);
    }
  };

  const form = useForm({
    defaultValues: {
      pin: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: pinUnlockSchema,
    },
    onSubmit: async ({ value, formApi }) => {
      await runUnlock(
        value.pin,
        () => formApi.setFieldValue('pin', ''),
        () => formApi.reset({ pin: '' }),
      );
    },
  });

  const submitting = useSelector(form.store, (s) => s.isSubmitting);
  const isBusy = submitting || verifying;

  useEffect(() => {
    if (!isBusy && error) {
      requestAnimationFrame(() => {
        pinInputRef.current?.focus();
      });
    }
  }, [isBusy, error]);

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
      data-overlay-lock="true"
      data-floating-backdrop=""
      {...stylex.props(u.fixed, u.inset_0, u.z_50, u.flex, u.flex_col, u.items_center, u.overflow_y_auto, u.overscroll_contain, u.bg_base_200, u.text_base_content, u.p_4)}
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
              Masukkan 6 digit PIN untuk langsung membuka kembali aplikasi.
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
                ref={pinInputRef}
                label="PIN Pengguna (6 digit)"
                pin
                required
                monospace
                inputMode="numeric"
                autoComplete="off"
                minLength={PIN_LENGTH}
                maxLength={PIN_LENGTH}
                pattern="[0-9]{6}"
                validatorHint="PIN harus berupa tepat 6 digit angka."
                placeholder="Masukkan 6 digit PIN"
                helperText="Otomatis terbuka saat 6 digit PIN benar dimasukkan."
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
                  field.handleChange(digits);
                  setError(null);
                  if (digits.length === PIN_LENGTH) {
                    void runUnlock(
                      digits,
                      () => field.handleChange(''),
                      () => form.reset({ pin: '' }),
                    );
                  }
                }}
                error={getFieldError(field.state.meta.errors)}
                disabled={isBusy}
                autoFocus
              />
            )}
          </form.Field>

          <Button type="submit" variant="primary" size="lg" fullWidth loading={isBusy}>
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
