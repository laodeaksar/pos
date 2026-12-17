import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useNavigate } from '@tanstack/react-router';
import { Cloud, KeyRound, ShieldCheck, Store, WifiOff } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  PasswordInput,
  Tabs,
  TextInput,
  useToast,
} from '@/components/ui';
import { getFieldError } from '@/lib/form';
import { useOnlineStatus } from '@/lib/pwa';
import { getAuthConfigStatusFn } from '@/server/auth.functions';
import { formatUserRoleLabel } from './auth.logic';
import { useAuth } from './AuthProvider';
import { localPinLoginSchema, onlineLoginSchema } from './schemas';

type LoginTab = 'online' | 'local';

export function LoginPage() {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const { users, offlineSession, loginLocalWithPin, completeOnlineLogin } = useAuth();

  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<LoginTab>('online');
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const activeUsers = useMemo(() => users.filter((u) => u.is_active), [users]);

  const onlineForm = useForm({
    defaultValues: {
      email: '',
      password: '',
      initialQuickPin: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: onlineLoginSchema,
    },
    onSubmit: async ({ value }) => {
      setOnlineError(null);

      if (!isOnline) {
        setOnlineError('Koneksi internet diperlukan untuk login online.');
        return;
      }

      try {
        const httpResponse = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: value.email.trim(),
            password: value.password,
          }),
        });
        const response = (await httpResponse.json().catch(() => null)) as {
          ok: boolean;
          message?: string;
          user?: { id: string; name: string; email: string; role: 'admin' | 'cashier' };
        } | null;
        if (!response) {
          setOnlineError('Gagal menghubungi server autentikasi.');
          return;
        }

        if (!response.ok || !response.user) {
          setOnlineError(response.message ?? 'Login online gagal.');
          return;
        }

        await completeOnlineLogin({
          userId: response.user.id,
          name: response.user.name,
          email: response.user.email,
          role: response.user.role,
          initialPin: value.initialQuickPin.trim() || undefined,
        });

        showToast(
          `Berhasil masuk sebagai ${response.user.name} (${formatUserRoleLabel(response.user.role)}).`,
          'success',
        );
        await navigate({ to: '/kasir' });
      } catch (err) {
        setOnlineError(
          err instanceof Error ? err.message : 'Gagal menghubungi server autentikasi.',
        );
      }
    },
  });

  const localForm = useForm({
    defaultValues: {
      selectedUserId: activeUsers[0]?.id ?? '',
      pin: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: localPinLoginSchema,
    },
    onSubmit: async ({ value }) => {
      setLocalError(null);

      const result = await loginLocalWithPin(value.selectedUserId, value.pin);
      if (!result.valid || !result.user) {
        setLocalError(result.message ?? 'PIN tidak sesuai.');
        return;
      }

      showToast(
        `Masuk sebagai ${result.user.name} (${formatUserRoleLabel(result.user.role)}).`,
        'success',
      );
      await navigate({ to: '/kasir' });
    },
  });

  const selectedUserId = useSelector(localForm.store, (s) => s.values.selectedUserId);
  const onlineSubmitting = useSelector(onlineForm.store, (s) => s.isSubmitting);
  const localSubmitting = useSelector(localForm.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (!selectedUserId && activeUsers.length > 0) {
      localForm.setFieldValue('selectedUserId', activeUsers[0]!.id);
    }
  }, [activeUsers, selectedUserId, localForm]);

  useEffect(() => {
    let active = true;
    getAuthConfigStatusFn()
      .then((res) => {
        if (!active) return;
        setSupabaseConfigured(res.supabaseConfigured);
        if (!res.supabaseConfigured && activeUsers.length > 0) {
          setActiveTab('local');
        }
      })
      .catch(() => {
        if (active) setSupabaseConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [activeUsers.length]);

  return (
    <div className="min-h-[calc(100dvh-2rem)] flex items-center justify-center py-6 px-3">
      <div className="w-full max-w-md rounded-2xl border border-base-300 bg-base-100 p-6 shadow-sm space-y-5">
        {/* Header Brand */}
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-base-content">
              Masuk POS Kasir Offline
            </h1>
            <p className="text-sm text-base-content/70 mt-0.5">
              Setelah masuk online sekali, kasir tetap dapat bekerja offline hingga 7 hari.
            </p>
          </div>
        </div>

        {/* Notifikasi Sesi Offline 7 Hari Kedaluwarsa */}
        {offlineSession.status === 'expired' && (
          <Alert variant="warning" title="Sesi Offline 7 Hari Berakhir">
            Data transaksi lama Anda tetap aman di perangkat. Sambungkan internet dan masuk kembali
            untuk membuka transaksi baru.
          </Alert>
        )}

        {!isOnline && (
          <Alert variant="info" title="Sedang Offline">
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Gunakan tab Masuk PIN Lokal untuk mengakses akun yang sudah tersimpan di perangkat ini.
            </span>
          </Alert>
        )}

        {activeUsers.length === 0 && (
          <Alert variant="info" title="Penyiapan Pertama Perangkat">
            Masuk online sebagai Admin, lalu buat PIN perangkat. Akun Kasir dibuat oleh Admin
            setelah penyiapan pertama selesai.
          </Alert>
        )}

        {/* Pilihan Mode Masuk */}
        <Tabs
          ariaLabel="Metode masuk"
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          items={
            activeUsers.length > 0
              ? [
                  { value: 'local', label: 'Masuk PIN Lokal' },
                  { value: 'online', label: 'Login Online' },
                ]
              : [{ value: 'online', label: 'Login Online' }]
          }
        />

        {activeTab === 'online' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void onlineForm.handleSubmit();
            }}
            noValidate
            className="space-y-4"
          >
            {supabaseConfigured === false && (
              <Alert variant="info" title="Login Online Belum Dikonfigurasi">
                Lingkungan ini belum terhubung ke server Supabase Auth, sehingga penyiapan pertama
                belum dapat dilakukan. Lengkapi konfigurasi Supabase terlebih dahulu.
              </Alert>
            )}

            {onlineError && <Alert variant="error">{onlineError}</Alert>}

            <onlineForm.Field name="email">
              {(field) => (
                <TextInput
                  label="Email Akun"
                  type="email"
                  required
                  requiredMark
                  autoComplete="email"
                  placeholder="contoh@toko.id"
                  validatorHint="Masukkan alamat email yang valid."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                    setOnlineError(null);
                  }}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={onlineSubmitting}
                />
              )}
            </onlineForm.Field>

            <onlineForm.Field name="password">
              {(field) => (
                <PasswordInput
                  label="Kata Sandi"
                  required
                  requiredMark
                  minLength={6}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi akun"
                  validatorHint="Kata sandi minimal 6 karakter."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                    setOnlineError(null);
                  }}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={onlineSubmitting}
                />
              )}
            </onlineForm.Field>

            <onlineForm.Field name="initialQuickPin">
              {(field) => (
                <PasswordInput
                  label="PIN Buka Cepat (4–8 digit)"
                  monospace
                  inputMode="numeric"
                  minLength={4}
                  maxLength={8}
                  pattern="[0-9]{4,8}"
                  autoComplete="one-time-code"
                  placeholder="Buat PIN lokal perangkat ini"
                  validatorHint="PIN harus 4 sampai 8 digit angka."
                  helperText="Dipakai untuk membuka layar dengan cepat saat aplikasi dibuka ulang."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8));
                    setOnlineError(null);
                  }}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={onlineSubmitting}
                />
              )}
            </onlineForm.Field>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={onlineSubmitting}
              disabled={!isOnline}
              leftIcon={<Cloud className="w-4 h-4" aria-hidden="true" />}
            >
              Masuk Online
            </Button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void localForm.handleSubmit();
            }}
            noValidate
            className="space-y-4"
          >
            {localError && <Alert variant="error">{localError}</Alert>}

            <localForm.Field name="selectedUserId">
              {(field) => {
                const accountError = getFieldError(field.state.meta.errors);
                return (
                  <div className="space-y-2">
                    <span className="text-sm font-medium text-base-content">
                      Pilih Akun Perangkat
                    </span>
                    <div className="space-y-2">
                      {activeUsers.map((account) => {
                        const selected = account.id === field.state.value;
                        return (
                          <button
                            key={account.id}
                            type="button"
                            onClick={() => {
                              field.handleChange(account.id);
                              setLocalError(null);
                            }}
                            className={`w-full text-left rounded-xl border px-3.5 py-3 transition-colors flex items-center justify-between gap-3 ${
                              selected
                                ? 'border-primary bg-primary/8'
                                : 'border-base-300 bg-base-100 hover:bg-base-200/60'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-base-content truncate">
                                {account.name}
                              </p>
                              {account.email && (
                                <p className="text-xs text-base-content/65 truncate">
                                  {account.email}
                                </p>
                              )}
                            </div>
                            <Badge variant={account.role === 'admin' ? 'primary' : 'info'} size="sm">
                              {formatUserRoleLabel(account.role)}
                            </Badge>
                          </button>
                        );
                      })}
                    </div>
                    {accountError && (
                      <p className="text-xs text-error" role="alert">
                        {accountError}
                      </p>
                    )}
                  </div>
                );
              }}
            </localForm.Field>

            <localForm.Field name="pin">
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
                  helperText="Masukkan PIN lokal yang telah diatur untuk akun ini."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8));
                    setLocalError(null);
                  }}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={localSubmitting}
                />
              )}
            </localForm.Field>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={localSubmitting}
              leftIcon={<KeyRound className="w-4 h-4" aria-hidden="true" />}
            >
              Masuk ke Layar Kasir
            </Button>
          </form>
        )}

        <div className="pt-3 border-t border-base-300 flex items-center gap-2 text-xs text-base-content/65">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>
            Kata sandi tidak pernah disimpan di browser. PIN hanya disimpan dalam bentuk hash aman.
          </span>
        </div>
      </div>
    </div>
  );
}
