import * as stylex from '@stylexjs/stylex';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Lock,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  GuideButton,
  PasswordInput,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useSync } from '@/features/sync/SyncProvider';
import {
  exportLocalBackup,
  getLocalDatabaseCounts,
  restoreLocalBackup,
  type BackupRestoreResult,
} from '@/lib/db/backup.repo';
import { getPosDatabase } from '@/lib/db/database';
import {
  decryptBackupJson,
  encryptBackupJson,
  parseEncryptedBackupEnvelope,
  type EncryptedBackupEnvelope,
} from '@/lib/backup-crypto';
import { getFieldError } from '@/lib/form';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { MIN_BACKUP_PASSWORD_LENGTH } from '@/lib/password-strength';
import {
  formatStorageBytes,
  requestAndInspectStorage,
  type StorageStatusInfo,
} from '@/lib/pwa';
import { APP_VERSION, SW_CACHE_VERSION } from '@/lib/version';
import { backupRestoreStyles as styles } from '@/styles/controls';
import { u } from '@/styles/utilities';
import {
  MAX_BACKUP_FILE_BYTES,
  parseAndValidateBackupJson,
  type BackupPayload,
  type BackupPreviewSummary,
} from './backup.schema';
import {
  backupDecryptFormSchema,
  backupDownloadFormSchema,
  type BackupDecryptFormValues,
  type BackupDownloadFormValues,
} from './schemas';

interface ParsedCandidate {
  filename: string;
  payload: BackupPayload;
  summary: BackupPreviewSummary;
}

export function computeStorageUsagePercent(info: StorageStatusInfo | null): number {
  if (!info || info.quotaBytes <= 0 || info.usageBytes <= 0) return 0;
  const rawPercent = Math.round(info.usageRatio * 100);
  return Math.min(100, Math.max(1, rawPercent));
}

const emptyDownloadFormValues: BackupDownloadFormValues = {
  password: '',
  confirmPassword: '',
};

const emptyDecryptFormValues: BackupDecryptFormValues = {
  password: '',
};

export function BackupRestoreSection() {
  const { user } = useAuth();
  const { isOnline, isSyncing, syncNow } = useSync();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [restoring, setRestoring] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<ParsedCandidate | null>(null);
  const [lastRestoreResult, setLastRestoreResult] = useState<BackupRestoreResult | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageStatusInfo | null>(null);
  const [downloadFormKey, setDownloadFormKey] = useState(0);
  const [decryptFormKey, setDecryptFormKey] = useState(0);
  const [encryptedCandidate, setEncryptedCandidate] = useState<{
    filename: string;
    envelope: EncryptedBackupEnvelope;
  } | null>(null);

  const counts = useLiveQuery(async () => getLocalDatabaseCounts(db), []);

  useEffect(() => {
    let active = true;
    void requestAndInspectStorage().then((info) => {
      if (active) setStorageInfo(info);
    });
    return () => {
      active = false;
    };
  }, [lastRestoreResult]);

  const downloadForm = useForm({
    defaultValues: emptyDownloadFormValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: backupDownloadFormSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        const exported = await exportLocalBackup({ actorRole: user?.role }, db);
        const encrypted = await encryptBackupJson(exported.jsonString, value.password);
        const blob = new Blob([encrypted], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = exported.filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);

        downloadForm.reset(emptyDownloadFormValues);
        setDownloadFormKey((prev) => prev + 1);
        showToast(
          `Cadangan terenkripsi berhasil diunduh (${exported.summary.productsCount} produk, ${exported.summary.transactionsCount} transaksi). Simpan kata sandinya terpisah dari file.`,
          'success',
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal membuat file cadangan lokal.',
          'error',
        );
      }
    },
  });

  const decryptForm = useForm({
    defaultValues: emptyDecryptFormValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: backupDecryptFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (!encryptedCandidate) return;
      setDecryptError(null);
      setParseError(null);
      try {
        const plain = await decryptBackupJson(encryptedCandidate.envelope, value.password);
        const validated = parseAndValidateBackupJson(plain);
        if (!validated.ok) {
          setParseError(validated.message);
          return;
        }
        setCandidate({
          filename: encryptedCandidate.filename,
          payload: validated.payload,
          summary: validated.summary,
        });
        setEncryptedCandidate(null);
        decryptForm.reset(emptyDecryptFormValues);
        setDecryptFormKey((prev) => prev + 1);
      } catch (err) {
        setDecryptError(
          err instanceof Error ? err.message : 'Gagal membuka cadangan terenkripsi.',
        );
      }
    },
  });

  const exporting = useSelector(downloadForm.store, (state) => state.isSubmitting);
  const decrypting = useSelector(decryptForm.store, (state) => state.isSubmitting);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setParseError(null);
    setDecryptError(null);
    setCandidate(null);
    setEncryptedCandidate(null);
    setLastRestoreResult(null);

    if (!file) return;

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setParseError('Ukuran file melebihi batas maksimum 25 MB.');
      event.target.value = '';
      return;
    }

    try {
      const text = await file.text();
      const envelope = parseEncryptedBackupEnvelope(text);
      if (envelope) {
        setEncryptedCandidate({ filename: file.name, envelope });
        decryptForm.reset(emptyDecryptFormValues);
        setDecryptFormKey((prev) => prev + 1);
        return;
      }
      const validated = parseAndValidateBackupJson(text);
      if (!validated.ok) {
        setParseError(validated.message);
        event.target.value = '';
        return;
      }

      setCandidate({
        filename: file.name,
        payload: validated.payload,
        summary: validated.summary,
      });
    } catch {
      setParseError('File cadangan gagal dibaca. Pastikan file JSON tidak rusak.');
    } finally {
      event.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!candidate) return;

    const accepted = await confirm({
      title: 'Pulihkan Data dari File Cadangan?',
      message: `Data lokal saat ini (produk, kategori, stok, transaksi, pengaturan, dan data menunggu sinkronisasi) akan diganti dengan cadangan "${candidate.summary.storeName}" (${candidate.summary.productsCount} produk, ${candidate.summary.transactionsCount} transaksi, dibuat ${formatDateTimeId(candidate.summary.exportedAt)}). Akun dan PIN perangkat tetap aman.`,
      confirmLabel: 'Pulihkan',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });

    if (!accepted) return;

    setRestoring(true);
    try {
      const result = await restoreLocalBackup(
        {
          payload: candidate.payload,
          actorId: user?.id,
          actorRole: user?.role,
          sourceFilename: candidate.filename,
        },
        db,
      );
      setLastRestoreResult(result);
      setCandidate(null);
      setParseError(null);
      showToast('Data toko berhasil dipulihkan dari file cadangan.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Pemulihan gagal. Data lama tetap aman.',
        'error',
      );
    } finally {
      setRestoring(false);
    }
  };

  const unsyncedCount = counts?.unsyncedOutboxCount ?? 0;
  const usagePercent = computeStorageUsagePercent(storageInfo);
  const storageProgressTone = storageInfo?.isCritical
    ? styles.storageProgressCritical
    : (storageInfo?.usageRatio ?? 0) >= 0.65
      ? styles.storageProgressWarning
      : styles.storageProgressNormal;

  const localMetrics = [
    { label: 'Produk', value: counts?.productsCount ?? 0 },
    { label: 'Kategori', value: counts?.categoriesCount ?? 0 },
    { label: 'Transaksi', value: counts?.transactionsCount ?? 0 },
    { label: 'Riwayat Stok', value: counts?.stockMovementsCount ?? 0 },
    { label: 'Refund', value: counts?.refundsCount ?? 0 },
    { label: 'Menunggu Sinkron', value: unsyncedCount },
  ];

  return (
    <div data-sx="space-y-5">
      {/* Bagian 1: Ringkasan Data Lokal + Catatan Keamanan Ringkas */}
      <Card
        title="Ringkasan Data Lokal"
        subtitle="Seluruh data di perangkat ini siap dicadangkan dan dipulihkan 100% offline."
        actions={
          <div {...stylex.props(u.flex_center_y, u.gap_2)}>
            <GuideButton
              size="xs"
              title="Panduan Keamanan Cadangan"
              description="Cara kerja enkripsi dan penyimpanan file cadangan POS Kasir Offline."
              items={[
                'Setiap file cadangan dienkripsi dengan kata sandi yang Anda buat saat mengunduh, sehingga isinya tidak terbaca tanpa kata sandi tersebut.',
                'Simpan kata sandi terpisah dari file (misalnya di pengelola kata sandi), karena file tidak dapat dibuka bila kata sandinya hilang.',
                'Kata sandi akun, token login, dan PIN perangkat tidak pernah disertakan di dalam file cadangan.',
                'Disarankan mengunduh cadangan rutin di akhir hari atau sebelum mengganti perangkat kasir.',
              ]}
            />
            <Badge variant={unsyncedCount > 0 ? 'warning' : 'success'} size="sm">
              {unsyncedCount > 0
                ? `${formatNumberId(unsyncedCount)} Menunggu Sinkron`
                : 'Siap Dicadangkan'}
            </Badge>
          </div>
        }
      >
        <div data-sx="space-y-3">
          <div {...stylex.props(styles.metricsGrid)}>
            {localMetrics.map((metric) => (
              <div key={metric.label} {...stylex.props(styles.metricTile)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
                  {metric.label}
                </p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {formatNumberId(metric.value)}
                </p>
              </div>
            ))}
          </div>

          <div {...stylex.props(styles.securityNote)}>
            <Lock
              {...stylex.props(u.size_4, u.text_warning, u.shrink_0, u.mt_0_5)}
              aria-hidden="true"
            />
            <p>
              File cadangan terenkripsi dengan kata sandi Anda. Simpan kata sandinya terpisah dari
              file — PIN perangkat dan kredensial login tidak ikut dicadangkan.
            </p>
          </div>
        </div>
      </Card>

      {/* Bagian 2: Kartu Unduh & Pulihkan Sejajar Seimbang */}
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_1,
          u.lg_grid_cols_2,
          u.gap_4,
          u.combo_grid_cols_1_lg_grid_cols_2,
        )}
      >
        {/* Kartu Kiri: Unduh Cadangan Lokal */}
        <form
          key={downloadFormKey}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void downloadForm.handleSubmit();
          }}
          {...stylex.props(
            u.rounded_box,
            u.border_default,
            u.bg_base_100,
            u.p_5,
            u.flex_col_box,
            u.justify_between,
            u.gap_4,
          )}
        >
          <div data-sx="space-y-4">
            <div {...stylex.props(u.flex_center_y, u.gap_2_5)}>
              <div
                {...stylex.props(
                  u.size_10,
                  u.rounded_xl,
                  u.bg_primary_10,
                  u.text_primary,
                  u.flex_center,
                  u.shrink_0,
                )}
              >
                <Download {...stylex.props(u.size_5)} aria-hidden="true" />
              </div>
              <div {...stylex.props(u.min_w_0)}>
                <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
                  Unduh Cadangan Lokal
                </h2>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  Buat kata sandi untuk mengenkripsi file cadangan perangkat ini.
                </p>
              </div>
            </div>

            <div data-sx="space-y-3">
              <downloadForm.Field name="password">
                {(field) => (
                  <PasswordInput
                    label="Kata Sandi Cadangan"
                    required
                    strengthMeter
                    minLength={MIN_BACKUP_PASSWORD_LENGTH}
                    validatorHint={`Kata sandi cadangan minimal ${MIN_BACKUP_PASSWORD_LENGTH} karakter.`}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter"
                    helperText="Wajib diingat untuk membuka cadangan ini nanti."
                    error={getFieldError(field.state.meta.errors)}
                  />
                )}
              </downloadForm.Field>

              <downloadForm.Field name="confirmPassword">
                {(field) => (
                  <PasswordInput
                    label="Ulangi Kata Sandi Cadangan"
                    required
                    validatorHint="Ulangi kata sandi cadangan yang sama."
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    autoComplete="new-password"
                    placeholder="Ketik ulang kata sandi"
                    error={getFieldError(field.state.meta.errors)}
                  />
                )}
              </downloadForm.Field>
            </div>
          </div>

          <div {...stylex.props(u.pt_3, u.border_t_default)}>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              loading={exporting}
              leftIcon={<Download {...stylex.props(u.size_4)} aria-hidden="true" />}
            >
              Unduh Cadangan Terenkripsi (.json)
            </Button>
          </div>
        </form>

        {/* Kartu Kanan: Pulihkan dari File Cadangan */}
        <section
          {...stylex.props(
            u.rounded_box,
            u.border_default,
            u.bg_base_100,
            u.p_5,
            u.flex_col_box,
            u.justify_between,
            u.gap_4,
          )}
        >
          <div data-sx="space-y-4">
            <div {...stylex.props(u.flex_center_y, u.gap_2_5)}>
              <div
                {...stylex.props(
                  u.size_10,
                  u.rounded_xl,
                  u.bg_warning_15,
                  u.text_warning,
                  u.flex_center,
                  u.shrink_0,
                )}
              >
                <Upload {...stylex.props(u.size_5)} aria-hidden="true" />
              </div>
              <div {...stylex.props(u.min_w_0)}>
                <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
                  Pulihkan dari Cadangan
                </h2>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  File divalidasi lebih dulu dan selalu meminta konfirmasi Admin sebelum menulis.
                </p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              {...stylex.props(u.hidden)}
              onChange={handleFileChange}
              aria-label="Pilih file cadangan JSON"
            />

            {parseError && (
              <Alert variant="error" title="File Cadangan Tidak Valid">
                {parseError}
              </Alert>
            )}

            {encryptedCandidate ? (
              <form
                key={decryptFormKey}
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void decryptForm.handleSubmit();
                }}
                {...stylex.props(
                  u.rounded_xl,
                  u.border,
                  u.border_warning_40,
                  u.bg_warning_5,
                  u.p_3_5,
                )}
                data-sx="space-y-3"
              >
                <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>
                  {encryptedCandidate.filename}
                </p>
                <p {...stylex.props(u.text_xs, u.text_base_content_70)}>
                  File ini terenkripsi. Masukkan kata sandi cadangannya untuk memeriksa isi sebelum
                  memulihkan.
                </p>
                <decryptForm.Field name="password">
                  {(field) => (
                    <PasswordInput
                      label="Kata Sandi Cadangan"
                      required
                      validatorHint="Masukkan kata sandi cadangan untuk membuka file."
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        if (decryptError) setDecryptError(null);
                        field.handleChange(event.target.value);
                      }}
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi cadangan"
                      error={getFieldError(field.state.meta.errors) ?? decryptError ?? undefined}
                    />
                  )}
                </decryptForm.Field>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.justify_end, u.gap_2)}>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEncryptedCandidate(null);
                      setDecryptError(null);
                      setParseError(null);
                      decryptForm.reset(emptyDecryptFormValues);
                      setDecryptFormKey((prev) => prev + 1);
                    }}
                    disabled={decrypting}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" variant="primary" loading={decrypting}>
                    Buka Cadangan
                  </Button>
                </div>
              </form>
            ) : candidate ? (
              <div
                {...stylex.props(
                  u.rounded_xl,
                  u.border,
                  u.border_warning_40,
                  u.bg_warning_5,
                  u.p_3_5,
                )}
                data-sx="space-y-2.5"
              >
                <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <p
                      {...stylex.props(
                        u.text_sm,
                        u.font_semibold,
                        u.text_base_content,
                        u.flex_center_y,
                        u.gap_1_5,
                        u.truncate,
                      )}
                    >
                      <FileJson
                        {...stylex.props(u.size_4, u.text_warning, u.shrink_0)}
                        aria-hidden="true"
                      />
                      <span {...stylex.props(u.truncate)}>{candidate.filename}</span>
                    </p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_70, u.mt_0_5)}>
                      Toko: <strong>{candidate.summary.storeName}</strong> · Dibuat{' '}
                      {formatDateTimeId(candidate.summary.exportedAt)}
                    </p>
                  </div>
                  <Badge variant="info" size="xs">
                    Skema v{candidate.summary.schemaVersion}
                  </Badge>
                </div>

                <div {...stylex.props(u.grid, u.grid_cols_3, u.gap_2, u.text_xs)}>
                  <div
                    {...stylex.props(
                      u.rounded_md,
                      u.bg_base_100,
                      u.px_2_5,
                      u.py_1_5,
                      u.border_default,
                    )}
                  >
                    <span {...stylex.props(u.text_base_content_60, u.block)}>Produk</span>
                    <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                      {formatNumberId(candidate.summary.productsCount)}
                    </strong>
                  </div>
                  <div
                    {...stylex.props(
                      u.rounded_md,
                      u.bg_base_100,
                      u.px_2_5,
                      u.py_1_5,
                      u.border_default,
                    )}
                  >
                    <span {...stylex.props(u.text_base_content_60, u.block)}>Transaksi</span>
                    <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                      {formatNumberId(candidate.summary.transactionsCount)}
                    </strong>
                  </div>
                  <div
                    {...stylex.props(
                      u.rounded_md,
                      u.bg_base_100,
                      u.px_2_5,
                      u.py_1_5,
                      u.border_default,
                    )}
                  >
                    <span {...stylex.props(u.text_base_content_60, u.block)}>Menunggu Sinkron</span>
                    <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                      {formatNumberId(candidate.summary.unsyncedOutboxCount)}
                    </strong>
                  </div>
                </div>

                <div
                  {...stylex.props(u.flex_center_y, u.flex_wrap, u.justify_end, u.gap_2, u.pt_1)}
                >
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setCandidate(null);
                      setParseError(null);
                    }}
                    disabled={restoring}
                  >
                    Batal
                  </Button>
                  <Button
                    size="sm"
                    variant="error"
                    loading={restoring}
                    leftIcon={<ShieldAlert {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={handleConfirmRestore}
                  >
                    Pulihkan Sekarang
                  </Button>
                </div>
              </div>
            ) : (
              <div data-sx="space-y-3">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => fileInputRef.current?.click()}
                  {...stylex.props(styles.dropzoneBtn, u.focus_ring)}
                >
                  <div
                    {...stylex.props(
                      u.size_10,
                      u.rounded_xl,
                      u.bg_base_100,
                      u.border_default,
                      u.text_base_content_70,
                      u.flex_center,
                    )}
                  >
                    <FileJson {...stylex.props(u.size_5)} aria-hidden="true" />
                  </div>
                  <div>
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                      Pilih file cadangan <code {...stylex.props(u.text_xs, u.font_mono)}>.json</code>
                    </p>
                    <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60)}>
                      Mendukung file terenkripsi maupun format lama · Maksimal 25 MB
                    </p>
                  </div>
                </button>

                <div {...stylex.props(styles.stepsGrid)}>
                  <div {...stylex.props(styles.stepTile)}>
                    <p {...stylex.props(u.font_semibold, u.text_base_content)}>1. Pilih File</p>
                    <p {...stylex.props(u.text_base_content_65)}>Ambil berkas .json hasil unduhan.</p>
                  </div>
                  <div {...stylex.props(styles.stepTile)}>
                    <p {...stylex.props(u.font_semibold, u.text_base_content)}>2. Buka Sandi</p>
                    <p {...stylex.props(u.text_base_content_65)}>Periksa isi sebelum menulis.</p>
                  </div>
                  <div {...stylex.props(styles.stepTile)}>
                    <p {...stylex.props(u.font_semibold, u.text_base_content)}>3. Konfirmasi</p>
                    <p {...stylex.props(u.text_base_content_65)}>Akun &amp; PIN tetap aman.</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div {...stylex.props(u.pt_3, u.border_t_default)}>
            <Button
              variant="outline"
              fullWidth
              disabled={restoring}
              leftIcon={<Upload {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {candidate || encryptedCandidate
                ? 'Pilih File Cadangan Lain'
                : 'Pilih File Cadangan (.json)'}
            </Button>
          </div>
        </section>
      </div>

      {/* Bagian 3: Ringkasan Setelah Pemulihan */}
      {lastRestoreResult && (
        <div
          {...stylex.props(u.rounded_box, u.border, u.border_success_40, u.bg_success_5, u.p_5)}
          data-sx="space-y-3"
        >
          <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
            <div {...stylex.props(u.flex_center_y, u.gap_2)}>
              <CheckCircle2
                {...stylex.props(u.size_5, u.text_success, u.shrink_0)}
                aria-hidden="true"
              />
              <h3 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
                Pemulihan Cadangan Berhasil
              </h3>
            </div>
            <Badge
              variant={lastRestoreResult.pendingSyncCount > 0 ? 'warning' : 'success'}
              size="sm"
            >
              {lastRestoreResult.pendingSyncCount > 0
                ? `${formatNumberId(lastRestoreResult.pendingSyncCount)} Menunggu Sinkronisasi`
                : 'Semua Data Siap Digunakan'}
            </Badge>
          </div>

          <p {...stylex.props(u.text_xs, u.text_base_content_75)}>
            Dipulihkan pada {formatDateTimeId(lastRestoreResult.restoredAt)} untuk toko{' '}
            <strong>{lastRestoreResult.summary.storeName}</strong>. Seluruh tindakan ini telah
            dicatat pada Riwayat Audit.
          </p>

          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_2,
              u.sm_grid_cols_5,
              u.gap_2,
              u.text_xs,
              u.combo_grid_cols_2_sm_grid_cols_5,
            )}
          >
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Kategori</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {formatNumberId(lastRestoreResult.summary.categoriesCount)}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Produk</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {formatNumberId(lastRestoreResult.summary.productsCount)}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Transaksi</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {formatNumberId(lastRestoreResult.summary.transactionsCount)}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Riwayat Stok</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {formatNumberId(lastRestoreResult.summary.stockMovementsCount)}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Refund</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {formatNumberId(lastRestoreResult.summary.refundsCount)}
              </strong>
            </div>
          </div>

          {lastRestoreResult.pendingSyncCount > 0 && isOnline && (
            <div {...stylex.props(u.pt_1, u.flex, u.justify_end)}>
              <Button
                size="sm"
                variant="primary"
                loading={isSyncing}
                leftIcon={<RefreshCw {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                onClick={() => void syncNow({ retryFailed: true, silent: false })}
              >
                Sinkronkan Sekarang
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Bagian 4: Info Versi Aplikasi & Kapasitas Penyimpanan Perangkat */}
      <Card
        title="Versi Aplikasi & Penyimpanan Perangkat"
        subtitle="Membantu penelusuran cepat jika terjadi kendala di perangkat kasir."
        actions={
          <Badge variant={storageInfo?.isPersistent ? 'success' : 'neutral'} size="sm">
            {storageInfo?.isPersistent ? 'Penyimpanan Persisten' : 'Penyimpanan Standar'}
          </Badge>
        }
      >
        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_1,
            u.sm_grid_cols_3,
            u.gap_3,
            u.combo_grid_cols_1_sm_grid_cols_3,
          )}
        >
          <div {...stylex.props(u.rounded_lg, u.border_default, u.bg_base_200_40, u.p_3_5)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Versi Aplikasi</p>
            <p
              {...stylex.props(
                u.mt_1,
                u.text_base,
                u.font_bold,
                u.font_mono,
                u.text_base_content,
              )}
            >
              v{APP_VERSION}
            </p>
            <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60)}>
              Cache offline: {SW_CACHE_VERSION}
            </p>
          </div>

          <div {...stylex.props(u.rounded_lg, u.border_default, u.bg_base_200_40, u.p_3_5)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65, u.flex_center_y, u.gap_1)}>
              <Database {...stylex.props(u.size_3_5)} aria-hidden="true" />
              Database Lokal
            </p>
            <p {...stylex.props(u.mt_1, u.text_base, u.font_bold, u.text_base_content)}>
              IndexedDB (Dexie v{db.verno})
            </p>
            <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60)}>
              {storageInfo?.isPersistent
                ? 'Penyimpanan persisten aktif'
                : 'Penyimpanan standar browser'}
            </p>
          </div>

          <div
            {...stylex.props(u.rounded_lg, u.border_default, u.bg_base_200_40, u.p_3_5)}
            data-sx="space-y-2"
          >
            <div {...stylex.props(u.flex_between, u.gap_2)}>
              <p {...stylex.props(u.text_xs, u.text_base_content_65, u.flex_center_y, u.gap_1)}>
                <HardDrive {...stylex.props(u.size_3_5)} aria-hidden="true" />
                Kapasitas Terpakai
              </p>
              {storageInfo && (
                <span
                  {...stylex.props(
                    u.text_xs,
                    u.font_semibold,
                    u.font_money,
                    u.tabular_nums,
                    storageInfo.isCritical ? u.text_error : u.text_base_content_70,
                  )}
                >
                  {usagePercent}%
                </span>
              )}
            </div>

            <p
              {...stylex.props(
                u.text_base,
                u.font_bold,
                u.font_money,
                u.tabular_nums,
                storageInfo?.isCritical ? u.text_error : u.text_base_content,
              )}
            >
              {storageInfo
                ? `${formatStorageBytes(storageInfo.usageBytes)} / ${formatStorageBytes(storageInfo.quotaBytes)}`
                : 'Memeriksa...'}
            </p>

            <progress
              data-storage-progress=""
              value={usagePercent}
              max={100}
              aria-label="Persentase kapasitas penyimpanan terpakai"
              {...stylex.props(styles.storageProgress, storageProgressTone)}
            />

            <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
              {storageInfo?.isCritical
                ? 'Hampir penuh — segera unduh cadangan'
                : 'Kapasitas aman untuk transaksi offline'}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
