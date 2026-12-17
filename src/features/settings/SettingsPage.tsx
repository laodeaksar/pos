import { useEffect, useMemo, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  KeyRound,
  Lock,
  Pencil,
  Save,
  ShieldAlert,
  ShieldCheck,
  Store,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  FormModal,
  LoadingState,
  NumberInput,
  PageHeader,
  PasswordInput,
  Select,
  Tabs,
  TextInput,
  useToast,
} from '@/components/ui';
import { formatUserRoleLabel } from '@/features/auth/auth.logic';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  createLocalUser,
  listAuditLogs,
  listCachedUsers,
  updateLocalUser,
  updateStoreSettings,
  updateUserPin,
} from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { AuditLogRecord, UserCacheRecord, UserRole } from '@/lib/db/schema';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { formatDateTimeId } from '@/lib/format';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import {
  changePinFormSchema,
  createUserFormSchema,
  storeSettingsFormSchema,
  type ChangePinFormValues,
  type StoreSettingsFormValues,
  type UserFormValues,
} from './schemas';
import { BackupRestoreSection } from './BackupRestoreSection';

type SettingsTab = 'store' | 'users' | 'backup' | 'audit';

function formatAuditActionLabel(action: AuditLogRecord['action']): string {
  switch (action) {
    case 'discount_applied':
      return 'Diskon Diterapkan';
    case 'stock_override':
      return 'Override Stok';
    case 'manual_stock_adjustment':
      return 'Penyesuaian Stok';
    case 'price_changed':
      return 'Perubahan Harga';
    case 'refund':
      return 'Refund Transaksi';
    case 'backup_restored':
      return 'Pemulihan Cadangan';
    case 'conflict_resolved':
      return 'Resolusi Konflik';
    case 'settings_updated':
      return 'Pengaturan Toko';
    case 'user_updated':
      return 'Data Pengguna';
    case 'pin_changed':
      return 'Perubahan PIN';
    case 'login_success':
      return 'Masuk Sesi';
    case 'logout':
      return 'Keluar Sesi';
    default:
      return action;
  }
}

const emptyStoreValues: StoreSettingsFormValues = {
  store_name: '',
  store_address: '',
  store_phone: '',
  receipt_footer: '',
  tax_enabled: false,
  tax_rate_percent: 0,
  default_low_stock_threshold: 5,
};

const emptyUserValues: UserFormValues = {
  name: '',
  email: '',
  role: 'cashier',
  is_active: true,
  pin: '',
};

const emptyPinValues: ChangePinFormValues = {
  newPin: '',
  confirmPin: '',
};

export function SettingsPage() {
  const { user, isAdmin, offlineSession, session, lockScreen } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();

  const [activeTab, setActiveTab] = useState<SettingsTab>('store');
  const [storeError, setStoreError] = useState<string | null>(null);
  const [storeFormHydrated, setStoreFormHydrated] = useState(false);

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserCacheRecord | null>(null);
  const [userError, setUserError] = useState<string | null>(null);

  const [pinTargetUser, setPinTargetUser] = useState<UserCacheRecord | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const liveData = useLiveQuery(async () => {
    const [settings, users, auditLogs] = await Promise.all([
      getStoreSettings(db),
      listCachedUsers(db),
      listAuditLogs(50, db),
    ]);
    return { settings, users, auditLogs };
  }, []);

  const userSchema = useMemo(() => createUserFormSchema(editingUser !== null), [editingUser]);

  // Form 1: Pengaturan Toko & Pajak
  const storeForm = useForm({
    defaultValues: emptyStoreValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: storeSettingsFormSchema,
    },
    onSubmit: async ({ value }) => {
      setStoreError(null);
      try {
        const numericTax = value.tax_enabled ? toIntegerOrDefault(value.tax_rate_percent, 0) : 0;
        const numericLowStock = toIntegerOrDefault(value.default_low_stock_threshold, 5);
        await updateStoreSettings(
          {
            store_name: value.store_name.trim(),
            store_address: value.store_address.trim(),
            store_phone: value.store_phone.trim(),
            receipt_footer: value.receipt_footer.trim(),
            tax_enabled: value.tax_enabled,
            tax_rate_percent: numericTax,
            default_low_stock_threshold: numericLowStock,
            actorId: user?.id,
            actorRole: user?.role,
          },
          db,
        );
        showToast('Pengaturan toko berhasil disimpan lokal.', 'success');
      } catch (err) {
        setStoreError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan toko.');
      }
    },
  });

  // Form 2: Modal Tambah / Ubah Pengguna
  const userForm = useForm({
    defaultValues: emptyUserValues,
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
        setUserModalOpen(false);
      } catch (err) {
        setUserError(err instanceof Error ? err.message : 'Gagal menyimpan data pengguna.');
      }
    },
  });

  // Form 3: Modal Ubah PIN Pengguna
  const pinForm = useForm({
    defaultValues: emptyPinValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: changePinFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (!pinTargetUser) return;
      setPinError(null);
      try {
        await updateUserPin(
          {
            userId: pinTargetUser.id,
            newPin: value.newPin.trim(),
            actorId: user?.id,
            actorRole: user?.role,
          },
          db,
        );
        showToast(`PIN untuk ${pinTargetUser.name} berhasil diperbarui.`, 'success');
        setPinTargetUser(null);
      } catch (err) {
        setPinError(err instanceof Error ? err.message : 'Gagal memperbarui PIN.');
      }
    },
  });

  const taxEnabled = useSelector(storeForm.store, (s) => s.values.tax_enabled);
  const storeSaving = useSelector(storeForm.store, (s) => s.isSubmitting);
  const userSaving = useSelector(userForm.store, (s) => s.isSubmitting);
  const pinSaving = useSelector(pinForm.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (!liveData?.settings || storeFormHydrated) return;
    const s = liveData.settings;
    storeForm.reset({
      store_name: s.store_name,
      store_address: s.store_address,
      store_phone: s.store_phone,
      receipt_footer: s.receipt_footer,
      tax_enabled: s.tax_enabled,
      tax_rate_percent: s.tax_rate_percent,
      default_low_stock_threshold: s.default_low_stock_threshold,
    });
    setStoreFormHydrated(true);
  }, [liveData?.settings, storeFormHydrated, storeForm]);

  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of liveData?.users ?? []) {
      map.set(u.id, u.name);
    }
    return map;
  }, [liveData?.users]);

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <div className="rounded-2xl border border-base-300 bg-base-100 p-6 text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-xl bg-error/10 text-error flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-base-content">
              Halaman Pengaturan Khusus Admin
            </h1>
            <p className="text-sm text-base-content/70">
              Akun Kasir tidak memiliki izin untuk mengubah profil toko, pajak, akun pengguna, atau
              PIN. Hubungi Admin toko jika diperlukan perubahan.
            </p>
          </div>
          <Link to="/kasir" className="btn btn-primary min-h-11">
            Kembali ke Layar Kasir
          </Link>
        </div>
      </div>
    );
  }

  if (!liveData) {
    return <LoadingState label="Memuat pengaturan toko dan daftar pengguna..." />;
  }

  const openAddUserModal = () => {
    setEditingUser(null);
    setUserError(null);
    userForm.reset(emptyUserValues);
    setUserModalOpen(true);
  };

  const openEditUserModal = (target: UserCacheRecord) => {
    setEditingUser(target);
    setUserError(null);
    userForm.reset({
      name: target.name,
      email: target.email ?? '',
      role: target.role,
      is_active: target.is_active,
      pin: '',
    });
    setUserModalOpen(true);
  };

  const openPinModal = (target: UserCacheRecord) => {
    setPinTargetUser(target);
    setPinError(null);
    pinForm.reset(emptyPinValues);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pengaturan Toko"
        description="Atur identitas struk 58 mm, pajak opsional, akun Admin/Kasir, PIN perangkat, dan lihat riwayat aktivitas sensitif."
        actions={
          <Button
            variant="outline"
            leftIcon={<Lock className="w-4 h-4" aria-hidden="true" />}
            onClick={lockScreen}
          >
            Kunci Layar
          </Button>
        }
      />

      {/* Ringkasan Sesi & Keamanan Perangkat */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Pengguna Aktif</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-base font-bold text-base-content truncate">{user?.name}</span>
            <Badge variant="primary" size="xs">
              Admin
            </Badge>
          </div>
          <p className="mt-1 text-xs text-base-content/60">
            Mode:{' '}
            {session?.auth_mode === 'supabase' ? 'Login Online (Supabase)' : 'PIN Lokal Perangkat'}
          </p>
        </div>

        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Sesi Offline (Maks. 7 Hari)</p>
          <p
            className={`mt-1 text-base font-bold ${
              offlineSession.status === 'expired'
                ? 'text-error'
                : offlineSession.status === 'expiring_soon'
                  ? 'text-warning'
                  : 'text-success'
            }`}
          >
            {offlineSession.status === 'expired'
              ? 'Berakhir — Perlu Login Online'
              : `Aktif · Sisa ${offlineSession.remainingDays} hari`}
          </p>
          <p className="mt-1 text-xs text-base-content/60">
            Login terakhir:{' '}
            {session?.last_online_login_at
              ? formatDateTimeId(session.last_online_login_at)
              : '-'}
          </p>
        </div>

        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Akun Perangkat</p>
          <p className="mt-1 text-base font-bold font-money tabular-nums text-base-content">
            {liveData.users.filter((u) => u.is_active).length} aktif / {liveData.users.length} total
          </p>
          <p className="mt-1 text-xs text-base-content/60">
            PIN disimpan dalam hash aman + salt per pengguna
          </p>
        </div>
      </div>

      {/* Navigasi Tab Pengaturan */}
      <Tabs
        ariaLabel="Kategori pengaturan"
        size="sm"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { value: 'store', label: 'Profil Toko & Pajak' },
          { value: 'users', label: 'Pengguna & PIN', count: liveData.users.length },
          { value: 'backup', label: 'Cadangan & Sistem' },
          { value: 'audit', label: 'Riwayat Audit', count: liveData.auditLogs.length },
        ]}
      />

      {/* Tab 1: Profil Toko & Pajak */}
      {activeTab === 'store' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void storeForm.handleSubmit();
          }}
          noValidate
          className="rounded-box border border-base-300 bg-base-100 p-5 space-y-5 max-w-2xl"
        >
          <div className="flex items-center gap-2.5 border-b border-base-300 pb-3">
            <Store className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-base-content">Identitas Toko & Struk 58 mm</h2>
              <p className="text-xs text-base-content/65">
                Informasi ini otomatis tampil di struk belanja 58 mm dan lembar laporan harian.
              </p>
            </div>
          </div>

          {storeError && <Alert variant="error">{storeError}</Alert>}

          <div className="space-y-4">
            <storeForm.Field name="store_name">
              {(field) => (
                <TextInput
                  label="Nama Toko"
                  required
                  requiredMark
                  minLength={2}
                  validatorHint="Nama toko wajib diisi minimal 2 karakter."
                  placeholder="Contoh: Toko Sembako Berkah"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </storeForm.Field>

            <storeForm.Field name="store_address">
              {(field) => (
                <TextInput
                  label="Alamat Toko"
                  placeholder="Contoh: Jl. Pasar Baru No. 18"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </storeForm.Field>

            <storeForm.Field name="store_phone">
              {(field) => (
                <TextInput
                  label="Nomor Telepon / WhatsApp"
                  placeholder="Contoh: 0812-3456-7890"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </storeForm.Field>

            <storeForm.Field name="receipt_footer">
              {(field) => (
                <TextInput
                  label="Pesan Footer Struk"
                  placeholder="Contoh: Terima kasih sudah berbelanja."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </storeForm.Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-base-300">
              <storeForm.Field name="default_low_stock_threshold">
                {(field) => (
                  <NumberInput
                    label="Batas Stok Menipis Bawaan"
                    required
                    requiredMark
                    suffixText="pcs"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                    error={getFieldError(field.state.meta.errors)}
                    validatorHint="Masukkan angka 0 atau lebih."
                    helperText="Dipakai sebagai nilai awal saat menambah produk baru."
                  />
                )}
              </storeForm.Field>

              <div className="space-y-2">
                <storeForm.Field name="tax_enabled">
                  {(field) => (
                    <label className="flex items-center justify-between gap-3 rounded-lg border border-base-300 bg-base-200/40 px-3.5 py-2.5 cursor-pointer">
                      <div>
                        <p className="text-sm font-medium text-base-content">Aktifkan Pajak</p>
                        <p className="text-xs text-base-content/65">Bawaan nonaktif (0%)</p>
                      </div>
                      <input
                        type="checkbox"
                        className="toggle toggle-primary"
                        checked={field.state.value}
                        onChange={(e) => {
                          const next = e.target.checked;
                          field.handleChange(next);
                          if (!next) {
                            storeForm.setFieldValue('tax_rate_percent', 0);
                          }
                        }}
                      />
                    </label>
                  )}
                </storeForm.Field>

                {taxEnabled && (
                  <storeForm.Field name="tax_rate_percent">
                    {(field) => (
                      <NumberInput
                        label="Tarif Pajak"
                        required
                        suffixText="%"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onValueChange={field.handleChange}
                        error={getFieldError(field.state.meta.errors)}
                        validatorHint="Masukkan tarif pajak antara 0 sampai 100%."
                        placeholder="Contoh: 11"
                      />
                    )}
                  </storeForm.Field>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-base-300">
            <Button
              type="submit"
              variant="primary"
              loading={storeSaving}
              leftIcon={<Save className="w-4 h-4" aria-hidden="true" />}
            >
              Simpan Pengaturan
            </Button>
          </div>
        </form>
      )}

      {/* Tab 2: Pengguna & PIN */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-base-content">Daftar Pengguna & PIN</h2>
              <p className="text-xs text-base-content/65">
                Kasir dapat melakukan transaksi dan melihat stok, sedangkan Admin memiliki kendali
                penuh atas harga, stok manual, refund, dan pengaturan.
              </p>
            </div>
            <Button
              variant="primary"
              leftIcon={<UserPlus className="w-4 h-4" aria-hidden="true" />}
              onClick={openAddUserModal}
            >
              Tambah Pengguna
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {liveData.users.map((account) => (
              <div
                key={account.id}
                className="rounded-box border border-base-300 bg-base-100 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-base-content truncate">{account.name}</p>
                      <Badge variant={account.role === 'admin' ? 'primary' : 'info'} size="xs">
                        {formatUserRoleLabel(account.role)}
                      </Badge>
                      {!account.is_active && (
                        <Badge variant="ghost" size="xs">
                          Nonaktif
                        </Badge>
                      )}
                    </div>
                    {account.email && (
                      <p className="text-xs text-base-content/65 mt-0.5 truncate">
                        {account.email}
                      </p>
                    )}
                    <p className="text-xs text-base-content/60 mt-1 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" aria-hidden="true" />
                      {account.pin_hash ? 'PIN perangkat aktif' : 'PIN belum diatur'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-base-300/70">
                  <Button
                    size="xs"
                    variant="outline"
                    leftIcon={<KeyRound className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => openPinModal(account)}
                  >
                    Atur PIN
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    leftIcon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => openEditUserModal(account)}
                  >
                    Ubah
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Cadangan & Sistem */}
      {activeTab === 'backup' && <BackupRestoreSection />}

      {/* Tab 4: Riwayat Audit */}
      {activeTab === 'audit' && (
        <div className="space-y-3">
          {liveData.auditLogs.length === 0 ? (
            <EmptyState
              icon={<Users className="w-6 h-6" aria-hidden="true" />}
              title="Belum ada catatan audit"
              description="Tindakan penting seperti diskon, override stok, perubahan harga, refund, dan perubahan pengaturan akan tercatat otomatis di sini."
            />
          ) : (
            <div className="divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
              {liveData.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral" size="xs">
                        {formatAuditActionLabel(log.action)}
                      </Badge>
                      <span className="text-xs text-base-content/65">
                        oleh {userNameById.get(log.actor_id) ?? 'Admin'}
                      </span>
                    </div>
                    <p className="text-sm text-base-content">{log.reason}</p>
                  </div>
                  <span className="text-xs font-money text-base-content/60 shrink-0">
                    {formatDateTimeId(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Tambah / Ubah Pengguna */}
      <FormModal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        onSubmit={() => userForm.handleSubmit()}
        title={editingUser ? 'Ubah Data Pengguna' : 'Tambah Pengguna Baru'}
        description={
          editingUser
            ? 'Perbarui nama, peran, atau status aktif akun di perangkat ini.'
            : 'Pengguna baru dapat langsung masuk menggunakan PIN lokal.'
        }
        size="sm"
        submitLabel={editingUser ? 'Simpan Perubahan' : 'Tambah Pengguna'}
        submitting={userSaving}
      >
        <div className="space-y-3.5">
          {userError && <Alert variant="error">{userError}</Alert>}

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
                data-autofocus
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

          {!editingUser && (
            <userForm.Field name="pin">
              {(field) => (
                <PasswordInput
                  label="PIN Awal (4–8 digit)"
                  required
                  requiredMark
                  monospace
                  inputMode="numeric"
                  autoComplete="new-password"
                  minLength={4}
                  maxLength={8}
                  pattern="[0-9]{4,8}"
                  validatorHint="PIN harus 4 sampai 8 digit angka."
                  placeholder="Contoh: 222222"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </userForm.Field>
          )}

          {editingUser && (
            <userForm.Field name="is_active">
              {(field) => (
                <label className="flex items-center justify-between gap-3 rounded-lg border border-base-300 bg-base-200/40 px-3.5 py-2.5 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-base-content">Akun Aktif</p>
                    <p className="text-xs text-base-content/65">
                      Nonaktifkan jika kasir tidak lagi bertugas di perangkat ini.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    className="toggle toggle-primary"
                    checked={field.state.value}
                    onChange={(e) => field.handleChange(e.target.checked)}
                  />
                </label>
              )}
            </userForm.Field>
          )}
        </div>
      </FormModal>

      {/* Modal Ubah PIN Pengguna */}
      <FormModal
        open={pinTargetUser !== null}
        onClose={() => setPinTargetUser(null)}
        onSubmit={() => pinForm.handleSubmit()}
        title={`Atur PIN — ${pinTargetUser?.name ?? ''}`}
        description={
          pinTargetUser?.role === 'admin'
            ? 'PIN ini dipakai untuk membuka layar Admin sekaligus otorisasi diskon, override stok, dan refund.'
            : 'PIN ini dipakai kasir untuk membuka layar perangkat dengan cepat.'
        }
        size="sm"
        submitLabel="Simpan PIN Baru"
        submitting={pinSaving}
      >
        <div className="space-y-3.5">
          {pinError && <Alert variant="error">{pinError}</Alert>}

          <pinForm.Field name="newPin">
            {(field) => (
              <PasswordInput
                label="PIN Baru (4–8 digit angka)"
                required
                requiredMark
                monospace
                inputMode="numeric"
                autoComplete="new-password"
                minLength={4}
                maxLength={8}
                pattern="[0-9]{4,8}"
                validatorHint="PIN harus 4 sampai 8 digit angka."
                placeholder="Masukkan PIN baru"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
                error={getFieldError(field.state.meta.errors)}
                data-autofocus
              />
            )}
          </pinForm.Field>

          <pinForm.Field name="confirmPin">
            {(field) => (
              <PasswordInput
                label="Ulangi PIN Baru"
                required
                requiredMark
                monospace
                inputMode="numeric"
                autoComplete="new-password"
                minLength={4}
                maxLength={8}
                pattern="[0-9]{4,8}"
                validatorHint="Ulangi 4 sampai 8 digit PIN baru yang sama."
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
    </div>
  );
}
