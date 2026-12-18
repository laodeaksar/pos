import { useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Lock, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { Alert, Badge, Button, PasswordInput } from '@/components/ui';
import { getFieldError } from '@/lib/form';
import { formatUserRoleLabel } from './auth.logic';
import { useAuth } from './AuthProvider';
import { pinUnlockSchema } from './schemas';

export interface PinLockScreenProps {
  onSwitchAccount: () => void;
}

export function PinLockScreen({ onSwitchAccount }: PinLockScreenProps) {
  const { user, offlineSession, unlockWithPin, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);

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
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-lock-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-base-200/95 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-base-300 bg-base-100 p-6 shadow-xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 id="pin-lock-title" className="text-lg font-bold text-base-content">
              Layar Kasir Terkunci
            </h1>
            <p className="text-sm text-base-content/70 mt-0.5">
              Masukkan PIN untuk membuka kembali aplikasi dengan cepat.
            </p>
          </div>
        </div>

        <div className="rounded-box border border-base-300 bg-base-200/50 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-base-100 border border-base-300 flex items-center justify-center text-base-content/70 shrink-0">
              <UserRound className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-base-content truncate">{user.name}</p>
              <p className="text-xs text-base-content/65">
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
          className="space-y-4"
        >
          <form.Field name="pin">
            {(field) => (
              <PasswordInput
                label="PIN Pengguna"
                required
                requiredMark
                monospace
                inputMode="numeric"
                autoComplete="one-time-code"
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

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-base-300 text-xs">
          <span className="inline-flex items-center gap-1.5 text-base-content/65">
            <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            PIN terenkripsi lokal di perangkat
          </span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            leftIcon={<LogOut className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => void handleSwitch()}
          >
            Ganti Akun
          </Button>
        </div>
      </div>
    </div>
  );
}
