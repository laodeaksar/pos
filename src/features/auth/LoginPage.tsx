import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Cloud, KeyRound, Palette, ShieldCheck, Store, WifiOff } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  PasswordInput,
  Tabs,
  TextInput,
  useToast,
} from '@/components/ui';
import { PIN_LENGTH } from '@/lib/db/pin.repo';
import { getFieldError } from '@/lib/form';
import { useOnlineStatus } from '@/lib/pwa';
import { getAuthConfigStatusFn } from '@/server/auth.functions';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { formatUserRoleLabel } from './auth.logic';
import { useAuth } from './AuthProvider';
import { localPinLoginSchema, onlineLoginSchema } from './schemas';

const styles = stylex.create({
  accountSelected: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, transparent)`,
  },
  accountIdle: {
    borderTopColor: colors.base300,
    borderRightColor: colors.base300,
    borderBottomColor: colors.base300,
    borderLeftColor: colors.base300,
    backgroundColor: {
      default: colors.base100,
      ':hover': `color-mix(in oklab, ${colors.base200} 60%, transparent)`,
    },
  },
});

type LoginTab = 'online' | 'local';

export function LoginPage() {
  const routeSearch = useSearch({ from: '/login' });
  const navigate = useNavigate({ from: '/login' });
  const isOnline = useOnlineStatus();
  const { showToast } = useToast();
  const { users, offlineSession, isAuthenticated, loginLocalWithPin, completeOnlineLogin } = useAuth();

  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean | null>(null);
  const activeTab: LoginTab = routeSearch.tab ?? 'online';
  const setActiveTab = useCallback(
    (next: LoginTab) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          tab: next === 'online' ? undefined : 'local',
        }),
        replace: true,
        resetScroll: false,
      });
    },
    [navigate],
  );

  const navigateAfterLogin = useCallback(async () => {
    if (routeSearch.redirect) {
      await navigate({ href: routeSearch.redirect, replace: true });
      return;
    }
    await navigate({ to: '/kasir', replace: true });
  }, [navigate, routeSearch.redirect]);

  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localVerifying, setLocalVerifying] = useState(false);
  const localPinInputRef = useRef<HTMLInputElement | null>(null);
  const localAutoVerifyingRef = useRef(false);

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
        await navigateAfterLogin();
      } catch (err) {
        setOnlineError(
          err instanceof Error ? err.message : 'Gagal menghubungi server autentikasi.',
        );
      }
    },
  });

  const runLocalPinLogin = useCallback(
    async (userId: string, candidatePin: string, onClearPin: () => void) => {
      if (!userId || localAutoVerifyingRef.current) return;
      localAutoVerifyingRef.current = true;
      setLocalVerifying(true);
      setLocalError(null);
      try {
        const result = await loginLocalWithPin(userId, candidatePin);
        if (!result.valid || !result.user) {
          setLocalError(result.message ?? 'PIN tidak sesuai.');
          onClearPin();
          requestAnimationFrame(() => {
            localPinInputRef.current?.focus();
          });
          return;
        }

        showToast(
          `Masuk sebagai ${result.user.name} (${formatUserRoleLabel(result.user.role)}).`,
          'success',
        );
        await navigateAfterLogin();
      } finally {
        localAutoVerifyingRef.current = false;
        setLocalVerifying(false);
      }
    },
    [loginLocalWithPin, navigateAfterLogin, showToast],
  );

  const localForm = useForm({
    defaultValues: {
      selectedUserId: activeUsers[0]?.id ?? '',
      pin: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: localPinLoginSchema,
    },
    onSubmit: async ({ value, formApi }) => {
      await runLocalPinLogin(value.selectedUserId, value.pin, () => {
        formApi.setFieldValue('pin', '');
      });
    },
  });

  const selectedUserId = useSelector(localForm.store, (s) => s.values.selectedUserId);
  const onlineSubmitting = useSelector(onlineForm.store, (s) => s.isSubmitting);
  const localSubmitting = useSelector(localForm.store, (s) => s.isSubmitting);
  const localBusy = localSubmitting || localVerifying;

  useEffect(() => {
    if (activeTab === 'local' && !localBusy && localError) {
      requestAnimationFrame(() => {
        localPinInputRef.current?.focus();
      });
    }
  }, [activeTab, localBusy, localError]);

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
        if (!res.supabaseConfigured && activeUsers.length > 0 && !isAuthenticated) {
          setActiveTab('local');
        }
      })
      .catch(() => {
        if (active) setSupabaseConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [activeUsers.length, isAuthenticated, setActiveTab]);

  return (
    <div {...stylex.props(u.min_h_calc_100dvh_2rem, u.flex, u.items_center, u.justify_center, u.py_6, u.px_3)}>
      <div {...stylex.props(u.w_full, u.max_w_md, u.rounded_2xl, u.border, u.border_base_300, u.bg_base_100, u.p_6, u.shadow_sm)} data-sx="space-y-5">
        {/* Header Brand */}
        <div {...stylex.props(u.flex, u.items_start, u.gap_3)}>
          <div {...stylex.props(u.h_11, u.w_11, u.rounded_xl, u.bg_primary_10, u.text_primary, u.flex, u.items_center, u.justify_center, u.shrink_0)}>
            <Store {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />
          </div>
          <div {...stylex.props(u.min_w_0)}>
            <h1 {...stylex.props(u.text_xl, u.font_bold, u.tracking_tight, u.text_base_content)}>
              Masuk POS Kasir Offline
            </h1>
            <p {...stylex.props(u.text_sm, u.text_base_content_70, u.mt_0_5)}>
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
            <span {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5)}>
              <WifiOff {...stylex.props(u.w_3_5, u.h_3_5, u.shrink_0)} aria-hidden="true" />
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
            data-sx="space-y-4"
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
                  label="PIN Buka Cepat (6 digit)"
                  pin
                  monospace
                  inputMode="numeric"
                  minLength={PIN_LENGTH}
                  maxLength={PIN_LENGTH}
                  pattern="[0-9]{6}"
                  autoComplete="off"
                  placeholder="Buat 6 digit PIN lokal perangkat ini"
                  validatorHint="PIN harus tepat 6 digit angka."
                  helperText="Dipakai untuk membuka layar dengan cepat saat aplikasi dibuka ulang."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    field.handleChange(e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH));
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
              leftIcon={<Cloud {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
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
            data-sx="space-y-4"
          >
            {localError && <Alert variant="error">{localError}</Alert>}

            <localForm.Field name="selectedUserId">
              {(field) => {
                const accountError = getFieldError(field.state.meta.errors);
                return (
                  <div data-sx="space-y-2">
                    <span {...stylex.props(u.text_sm, u.font_medium, u.text_base_content)}>
                      Pilih Akun Perangkat
                    </span>
                    <div data-sx="space-y-2">
                      {activeUsers.map((account) => {
                        const selected = account.id === field.state.value;
                        return (
                          <button
                            key={account.id}
                            type="button"
                            onClick={() => {
                              field.handleChange(account.id);
                              localForm.setFieldValue('pin', '');
                              setLocalError(null);
                              requestAnimationFrame(() => {
                                localPinInputRef.current?.focus();
                              });
                            }}
                            {...stylex.props(u.w_full, u.text_left, u.rounded_xl, u.border, u.px_3_5, u.py_3, u.transition_colors, u.cursor_pointer, u.flex, u.items_center, u.justify_between, u.gap_3, u.focus_visible_outline_2, u.focus_visible_outline_offset_2, u.focus_visible_outline_primary, selected ? styles.accountSelected : styles.accountIdle)}
                          >
                            <div {...stylex.props(u.min_w_0)}>
                              <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>
                                {account.name}
                              </p>
                              {account.email && (
                                <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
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
                      <p {...stylex.props(u.text_xs, u.text_error)} role="alert">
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
                  ref={localPinInputRef}
                  label="PIN Pengguna (6 digit)"
                  pin
                  required
                  requiredMark
                  monospace
                  inputMode="numeric"
                  autoComplete="off"
                  minLength={PIN_LENGTH}
                  maxLength={PIN_LENGTH}
                  pattern="[0-9]{6}"
                  validatorHint="PIN harus berupa tepat 6 digit angka."
                  placeholder="Masukkan 6 digit PIN"
                  helperText="Otomatis masuk saat 6 digit PIN benar dimasukkan."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
                    field.handleChange(digits);
                    setLocalError(null);
                    if (digits.length === PIN_LENGTH && selectedUserId) {
                      void runLocalPinLogin(selectedUserId, digits, () => {
                        field.handleChange('');
                      });
                    }
                  }}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={localBusy}
                />
              )}
            </localForm.Field>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={localBusy}
              leftIcon={<KeyRound {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            >
              Masuk ke Layar Kasir
            </Button>
          </form>
        )}

        <div {...stylex.props(u.pt_3, u.border_t, u.border_base_300)} data-sx="space-y-2.5">
          <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.text_xs, u.text_base_content_65)}>
            <ShieldCheck {...stylex.props(u.w_4, u.h_4, u.text_primary, u.shrink_0)} aria-hidden="true" />
            <span>
              Kata sandi tidak pernah disimpan di browser. PIN hanya disimpan dalam bentuk hash aman.
            </span>
          </div>

          <div {...stylex.props(u.flex, u.justify_center, u.pt_1)}>
            <Link
              to="/design-system"
              {...stylex.props(
                u.inline_flex,
                u.items_center,
                u.gap_1_5,
                u.text_xs,
                u.font_medium,
                u.text_primary,
                u.hover_underline,
              )}
            >
              <Palette {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />
              <span>Lihat Design System (tanpa login)</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
