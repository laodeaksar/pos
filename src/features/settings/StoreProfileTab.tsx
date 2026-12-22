import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Save, Store } from 'lucide-react';
import { Alert, Button, NumberInput, Select, TextInput, ToggleField, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateStoreSettings } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { getFieldError, toIntegerOrDefault } from '@/lib/form';
import { storeSettingsFormSchema, type StoreSettingsFormValues } from './schemas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function buildStoreSettingsDefaults(
  settings?: StoreSettingsRecord | null,
): StoreSettingsFormValues {
  return {
    store_name: settings?.store_name ?? '',
    store_address: settings?.store_address ?? '',
    store_phone: settings?.store_phone ?? '',
    receipt_footer: settings?.receipt_footer ?? '',
    tax_enabled: settings?.tax_enabled ?? false,
    receipt_width_mm: settings?.receipt_width_mm === 80 ? 80 : 58,
    tax_rate_percent: settings?.tax_rate_percent ?? 0,
    default_low_stock_threshold: settings?.default_low_stock_threshold ?? 5,
  };
}

export interface StoreProfileTabProps {
  settings: StoreSettingsRecord | undefined;
}

export function StoreProfileTab({ settings }: StoreProfileTabProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [storeError, setStoreError] = useState<string | null>(null);

  const defaultValues = useMemo<StoreSettingsFormValues>(
    () => buildStoreSettingsDefaults(settings),
    [settings],
  );

  const storeForm = useForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: storeSettingsFormSchema,
    },
    onSubmit: async ({ value }) => {
      setStoreError(null);
      try {
        const numericTax = value.tax_enabled ? toIntegerOrDefault(value.tax_rate_percent, 0) : 0;
        const numericLowStock = toIntegerOrDefault(value.default_low_stock_threshold, 5);
        const nextValues = {
          store_name: value.store_name.trim(),
          store_address: value.store_address.trim(),
          store_phone: value.store_phone.trim(),
          receipt_footer: value.receipt_footer.trim(),
          tax_enabled: value.tax_enabled,
          receipt_width_mm: value.receipt_width_mm,
          tax_rate_percent: numericTax,
          default_low_stock_threshold: numericLowStock,
        };
        await updateStoreSettings(
          {
            ...nextValues,
            actorId: user?.id,
            actorRole: user?.role,
          },
          db,
        );
        storeForm.reset(nextValues);
        showToast('Pengaturan toko berhasil disimpan lokal.', 'success');
      } catch (err) {
        setStoreError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan toko.');
      }
    },
  });

  const taxEnabled = useSelector(storeForm.store, (s) => s.values.tax_enabled);
  const taxRatePercent = useSelector(storeForm.store, (s) => s.values.tax_rate_percent);
  const storeSaving = useSelector(storeForm.store, (s) => s.isSubmitting);

  const latestDefaultsRef = useRef(defaultValues);
  latestDefaultsRef.current = defaultValues;
  const settingsSyncKey = settings
    ? `${settings.version}:${settings.updated_at}:${settings.store_name}:${settings.store_address}:${settings.store_phone}:${settings.receipt_footer}:${settings.tax_enabled}:${settings.tax_rate_percent}:${settings.receipt_width_mm}:${settings.default_low_stock_threshold}`
    : '__empty__';
  const lastSyncedKeyRef = useRef<string>(settingsSyncKey);

  useIsomorphicLayoutEffect(() => {
    if (lastSyncedKeyRef.current === settingsSyncKey) return;
    lastSyncedKeyRef.current = settingsSyncKey;
    if (!storeForm.state.isDirty) {
      storeForm.reset(latestDefaultsRef.current);
    }
  }, [settingsSyncKey, storeForm]);

  const unsetProfileFields = useMemo(() => {
    const missing: string[] = [];
    if (!settings?.store_name?.trim()) missing.push('Nama Toko');
    if (!settings?.store_address?.trim()) missing.push('Alamat Toko');
    if (!settings?.store_phone?.trim()) missing.push('Nomor Telepon');
    if (!settings?.receipt_footer?.trim()) missing.push('Pesan Footer Struk');
    return missing;
  }, [settings]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void storeForm.handleSubmit();
      }}
      noValidate
      {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_5, u.max_w_2xl)}
      data-sx="space-y-5"
    >
      <div {...stylex.props(u.flex, u.items_center, u.gap_2_5, u.border_b, u.border_base_300, u.pb_3)}>
        <Store {...stylex.props(u.w_5, u.h_5, u.text_primary, u.shrink_0)} aria-hidden="true" />
        <div>
          <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
            Identitas Toko & Struk {isFeatureEnabled(settings, 'receipt_80mm') ? '58/80 mm' : '58 mm'}
          </h2>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            Informasi ini otomatis tampil di struk belanja dan lembar laporan harian.
          </p>
        </div>
      </div>

      {storeError && <Alert variant="error">{storeError}</Alert>}

      {unsetProfileFields.length > 0 && (
        <Alert variant="info">
          Sebagian profil toko belum diatur ({unsetProfileFields.join(', ')}). Lengkapi bagian
          yang kosong bila ingin ditampilkan pada struk belanja.
        </Alert>
      )}

      <div data-sx="space-y-4">
        <storeForm.Field name="store_name">
          {(field) => (
            <TextInput
              label="Nama Toko"
              required
              requiredMark
              minLength={2}
              validatorHint="Nama toko wajib diisi minimal 2 karakter."
              placeholder="Contoh: Toko Sembako Berkah"
              helperText={
                field.state.value.trim() === ''
                  ? 'Belum diatur — wajib diisi untuk judul struk toko.'
                  : undefined
              }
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
              helperText={
                field.state.value.trim() === ''
                  ? 'Belum diatur — opsional, akan dicetak di bawah nama toko pada struk.'
                  : undefined
              }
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
              helperText={
                field.state.value.trim() === ''
                  ? 'Belum diatur — opsional untuk kontak pelanggan di struk.'
                  : undefined
              }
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
              helperText={
                field.state.value.trim() === ''
                  ? 'Belum diatur — opsional untuk catatan penutup struk.'
                  : undefined
              }
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={getFieldError(field.state.meta.errors)}
            />
          )}
        </storeForm.Field>

        {isFeatureEnabled(settings, 'receipt_80mm') && (
          <storeForm.Field name="receipt_width_mm">
            {(field) => (
              <Select
                label="Lebar Struk"
                value={String(field.state.value)}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value === '80' ? 80 : 58)}
                error={getFieldError(field.state.meta.errors)}
                options={[
                  { value: '58', label: '58 mm (standar)' },
                  { value: '80', label: '80 mm (printer besar)' },
                ]}
              />
            )}
          </storeForm.Field>
        )}

        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_1,
            u.sm_grid_cols_2,
            u.gap_4,
            u.pt_2,
            u.border_t,
            u.border_base_300,
            u.combo_grid_cols_1_sm_grid_cols_2,
          )}
        >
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

          <div data-sx="space-y-2">
            <storeForm.Field name="tax_enabled">
              {(field) => (
                <ToggleField
                  label="Aktifkan Pajak"
                  description={
                    field.state.value
                      ? `Pajak aktif (${taxRatePercent === '' ? 0 : taxRatePercent}%)`
                      : 'Belum diaktifkan (bawaan 0%)'
                  }
                  checked={field.state.value}
                  onBlur={field.handleBlur}
                  onCheckedChange={(next) => {
                    field.handleChange(next);
                    if (!next) {
                      storeForm.setFieldValue('tax_rate_percent', 0);
                    }
                  }}
                />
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

      <div {...stylex.props(u.flex, u.justify_end, u.pt_2, u.border_t, u.border_base_300)}>
        <Button
          type="submit"
          variant="primary"
          loading={storeSaving}
          leftIcon={<Save {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        >
          Simpan Pengaturan
        </Button>
      </div>
    </form>
  );
}
