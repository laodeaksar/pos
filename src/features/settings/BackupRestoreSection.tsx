import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Info,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { Alert, Badge, Button, PasswordInput, useConfirm, useToast } from '@/components/ui';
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
import { formatDateTimeId } from '@/lib/format';
import {
  formatStorageBytes,
  requestAndInspectStorage,
  type StorageStatusInfo,
} from '@/lib/pwa';
import { APP_VERSION, SW_CACHE_VERSION } from '@/lib/version';
import {
  MAX_BACKUP_FILE_BYTES,
  parseAndValidateBackupJson,
  type BackupPayload,
  type BackupPreviewSummary,
} from './backup.schema';

interface ParsedCandidate {
  filename: string;
  payload: BackupPayload;
  summary: BackupPreviewSummary;
}

export function BackupRestoreSection() {
  const { user } = useAuth();
  const { isOnline, isSyncing, syncNow } = useSync();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<ParsedCandidate | null>(null);
  const [lastRestoreResult, setLastRestoreResult] = useState<BackupRestoreResult | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageStatusInfo | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [backupPasswordConfirm, setBackupPasswordConfirm] = useState('');
  const [encryptedCandidate, setEncryptedCandidate] = useState<{
    filename: string;
    envelope: EncryptedBackupEnvelope;
  } | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [decrypting, setDecrypting] = useState(false);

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

  const handleDownloadBackup = async () => {
    if (backupPassword.length < 8) {
      showToast('Kata sandi cadangan minimal 8 karakter.', 'error');
      return;
    }
    if (backupPassword !== backupPasswordConfirm) {
      showToast('Konfirmasi kata sandi cadangan tidak sama.', 'error');
      return;
    }
    setExporting(true);
    try {
      const exported = await exportLocalBackup({ actorRole: user?.role }, db);
      const encrypted = await encryptBackupJson(exported.jsonString, backupPassword);
      const blob = new Blob([encrypted], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = exported.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setBackupPassword('');
      setBackupPasswordConfirm('');
      showToast(
        `Cadangan terenkripsi berhasil diunduh (${exported.summary.productsCount} produk, ${exported.summary.transactionsCount} transaksi). Simpan kata sandinya terpisah dari file.`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membuat file cadangan lokal.',
        'error',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setParseError(null);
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
        setRestorePassword('');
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

  const handleDecryptCandidate = async () => {
    if (!encryptedCandidate) return;
    setDecrypting(true);
    setParseError(null);
    try {
      const plain = await decryptBackupJson(encryptedCandidate.envelope, restorePassword);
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
      setRestorePassword('');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal membuka cadangan terenkripsi.');
    } finally {
      setDecrypting(false);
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

  return (
    <div data-sx="space-y-5">
      {/* Peringatan keamanan file cadangan */}
      <Alert variant="warning" title="Simpan File Cadangan di Tempat Aman">
        File cadangan kini terenkripsi dengan kata sandi yang Anda buat di bawah, jadi isinya tidak
        terbaca tanpa kata sandi itu. Simpan kata sandinya terpisah dari file (misalnya di pengelola
        kata sandi), karena cadangan tidak dapat dibuka bila kata sandinya hilang. Kata sandi akun,
        token login, dan PIN perangkat tidak pernah disertakan di dalam file cadangan.
      </Alert>

      <div {...stylex.props(u.grid, u.grid_cols_1, u.lg_grid_cols_2, u.gap_4, u.combo_grid_cols_1_lg_grid_cols_2)}>
        {/* Kartu 1: Unduh Cadangan Lokal */}
        <section {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_5, u.flex_col_box, u.justify_between, u.gap_4)}>
          <div data-sx="space-y-3">
            <div {...stylex.props(u.flex_center_y, u.gap_2_5)}>
              <div {...stylex.props(u.size_10, u.rounded_xl, u.bg_primary_10, u.text_primary, u.flex_center, u.shrink_0)}>
                <Download {...stylex.props(u.size_5)} aria-hidden="true" />
              </div>
              <div>
                <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>Unduh Cadangan Lokal</h2>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  Bekerja 100% offline. Disarankan dilakukan rutin di akhir hari.
                </p>
              </div>
            </div>

            <div {...stylex.props(u.grid, u.grid_cols_2, u.sm_grid_cols_3, u.gap_2, u.pt_1, u.combo_grid_cols_2_sm_grid_cols_3)}>
              <div {...stylex.props(u.rounded_lg, u.bg_base_200_70, u.px_3, u.py_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Produk</p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {counts?.productsCount ?? 0}
                </p>
              </div>
              <div {...stylex.props(u.rounded_lg, u.bg_base_200_70, u.px_3, u.py_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Kategori</p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {counts?.categoriesCount ?? 0}
                </p>
              </div>
              <div {...stylex.props(u.rounded_lg, u.bg_base_200_70, u.px_3, u.py_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Transaksi</p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {counts?.transactionsCount ?? 0}
                </p>
              </div>
              <div {...stylex.props(u.rounded_lg, u.bg_base_200_70, u.px_3, u.py_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Riwayat Stok</p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {counts?.stockMovementsCount ?? 0}
                </p>
              </div>
              <div {...stylex.props(u.rounded_lg, u.bg_base_200_70, u.px_3, u.py_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Refund</p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {counts?.refundsCount ?? 0}
                </p>
              </div>
              <div {...stylex.props(u.rounded_lg, u.bg_base_200_70, u.px_3, u.py_2)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Menunggu Sinkron</p>
                <p {...stylex.props(u.text_base, u.font_bold, u.font_money, u.tabular_nums)}>
                  {counts?.unsyncedOutboxCount ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div data-sx="space-y-3">
            <PasswordInput
              label="Kata Sandi Cadangan"
              required
              value={backupPassword}
              onChange={(event) => setBackupPassword(event.target.value)}
              autoComplete="new-password"
              helperText="Minimal 8 karakter. Wajib untuk membuka cadangan ini nanti."
            />
            <PasswordInput
              label="Ulangi Kata Sandi Cadangan"
              required
              value={backupPasswordConfirm}
              onChange={(event) => setBackupPasswordConfirm(event.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div {...stylex.props(u.pt_2, u.border_t_default)}>
            <Button
              variant="primary"
              fullWidth
              loading={exporting}
              leftIcon={<Download {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={handleDownloadBackup}
            >
              Unduh Cadangan Terenkripsi (.json)
            </Button>
          </div>
        </section>

        {/* Kartu 2: Pulihkan dari File Cadangan */}
        <section {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_5, u.flex_col_box, u.justify_between, u.gap_4)}>
          <div data-sx="space-y-3">
            <div {...stylex.props(u.flex_center_y, u.gap_2_5)}>
              <div {...stylex.props(u.size_10, u.rounded_xl, u.bg_warning_15, u.text_warning, u.flex_center, u.shrink_0)}>
                <Upload {...stylex.props(u.size_5)} aria-hidden="true" />
              </div>
              <div>
                <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>Pulihkan dari Cadangan</h2>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  File divalidasi terlebih dahulu dan selalu meminta konfirmasi Admin sebelum menulis.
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
              <div {...stylex.props(u.rounded_xl, u.border, u.border_warning_40, u.bg_warning_5, u.p_3_5)} data-sx="space-y-3">
                <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                  {encryptedCandidate.filename}
                </p>
                <p {...stylex.props(u.text_xs, u.text_base_content_70)}>
                  File ini terenkripsi. Masukkan kata sandi cadangannya untuk memeriksa isi
                  sebelum memulihkan.
                </p>
                <PasswordInput
                  label="Kata Sandi Cadangan"
                  required
                  value={restorePassword}
                  onChange={(event) => setRestorePassword(event.target.value)}
                  autoComplete="current-password"
                />
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.justify_end, u.gap_2)}>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEncryptedCandidate(null);
                      setRestorePassword('');
                      setParseError(null);
                    }}
                    disabled={decrypting}
                  >
                    Batal
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={decrypting}
                    onClick={handleDecryptCandidate}
                  >
                    Buka Cadangan
                  </Button>
                </div>
              </div>
            ) : candidate ? (
              <div {...stylex.props(u.rounded_xl, u.border, u.border_warning_40, u.bg_warning_5, u.p_3_5)} data-sx="space-y-2.5">
                <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.flex_center_y, u.gap_1_5, u.truncate)}>
                      <FileJson {...stylex.props(u.size_4, u.text_warning, u.shrink_0)} aria-hidden="true" />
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
                  <div {...stylex.props(u.rounded_md, u.bg_base_100, u.px_2_5, u.py_1_5, u.border_default)}>
                    <span {...stylex.props(u.text_base_content_60, u.block)}>Produk</span>
                    <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                      {candidate.summary.productsCount}
                    </strong>
                  </div>
                  <div {...stylex.props(u.rounded_md, u.bg_base_100, u.px_2_5, u.py_1_5, u.border_default)}>
                    <span {...stylex.props(u.text_base_content_60, u.block)}>Transaksi</span>
                    <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                      {candidate.summary.transactionsCount}
                    </strong>
                  </div>
                  <div {...stylex.props(u.rounded_md, u.bg_base_100, u.px_2_5, u.py_1_5, u.border_default)}>
                    <span {...stylex.props(u.text_base_content_60, u.block)}>Menunggu Sinkron</span>
                    <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                      {candidate.summary.unsyncedOutboxCount}
                    </strong>
                  </div>
                </div>

                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.justify_end, u.gap_2, u.pt_1)}>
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
              <div {...stylex.props(u.rounded_xl, u.border, u.border_dashed, u.border_base_300, u.bg_base_200_35, u.p_4, u.text_center)} data-sx="space-y-2">
                <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
                  Pilih file <code {...stylex.props(u.text_xs, u.font_mono)}>.json</code> hasil unduhan dari POS
                  Kasir Offline untuk memeriksa isinya terlebih dahulu.
                </p>
              </div>
            )}
          </div>

          <div {...stylex.props(u.pt_2, u.border_t_default)}>
            <Button
              variant="outline"
              fullWidth
              disabled={restoring}
              leftIcon={<Upload {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {candidate ? 'Pilih File Cadangan Lain' : 'Pilih File Cadangan (.json)'}
            </Button>
          </div>
        </section>
      </div>

      {/* Ringkasan Setelah Pemulihan */}
      {lastRestoreResult && (
        <div {...stylex.props(u.rounded_box, u.border, u.border_success_40, u.bg_success_5, u.p_5)} data-sx="space-y-3">
          <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
            <div {...stylex.props(u.flex_center_y, u.gap_2)}>
              <CheckCircle2 {...stylex.props(u.size_5, u.text_success, u.shrink_0)} aria-hidden="true" />
              <h3 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
                Pemulihan Cadangan Berhasil
              </h3>
            </div>
            <Badge
              variant={lastRestoreResult.pendingSyncCount > 0 ? 'warning' : 'success'}
              size="sm"
            >
              {lastRestoreResult.pendingSyncCount > 0
                ? `${lastRestoreResult.pendingSyncCount} Menunggu Sinkronisasi`
                : 'Semua Data Siap Digunakan'}
            </Badge>
          </div>

          <p {...stylex.props(u.text_xs, u.text_base_content_75)}>
            Dipulihkan pada {formatDateTimeId(lastRestoreResult.restoredAt)} untuk toko{' '}
            <strong>{lastRestoreResult.summary.storeName}</strong>. Seluruh tindakan ini telah
            dicatat pada Riwayat Audit.
          </p>

          <div {...stylex.props(u.grid, u.grid_cols_2, u.sm_grid_cols_5, u.gap_2, u.text_xs, u.combo_grid_cols_2_sm_grid_cols_5)}>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Kategori</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {lastRestoreResult.summary.categoriesCount}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Produk</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {lastRestoreResult.summary.productsCount}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Transaksi</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {lastRestoreResult.summary.transactionsCount}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Riwayat Stok</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {lastRestoreResult.summary.stockMovementsCount}
              </strong>
            </div>
            <div {...stylex.props(u.rounded_lg, u.bg_base_100, u.border_default, u.px_3, u.py_2)}>
              <span {...stylex.props(u.text_base_content_60, u.block)}>Refund</span>
              <strong {...stylex.props(u.text_sm, u.font_money, u.tabular_nums)}>
                {lastRestoreResult.summary.refundsCount}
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

      {/* Info Versi Aplikasi & Kapasitas Penyimpanan Perangkat */}
      <section {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_5)} data-sx="space-y-4">
        <div {...stylex.props(u.flex_center_y, u.gap_2_5, u.border_b_default, u.pb_3)}>
          <Info {...stylex.props(u.size_5, u.text_primary, u.shrink_0)} aria-hidden="true" />
          <div>
            <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
              Versi Aplikasi & Penyimpanan Perangkat
            </h2>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Membantu penelusuran cepat jika terjadi kendala di perangkat kasir.
            </p>
          </div>
        </div>

        <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_3, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_3)}>
          <div {...stylex.props(u.rounded_lg, u.border_default, u.bg_base_200_40, u.p_3_5)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Versi Aplikasi</p>
            <p {...stylex.props(u.mt_1, u.text_base, u.font_bold, u.font_mono, u.text_base_content)}>v{APP_VERSION}</p>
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

          <div {...stylex.props(u.rounded_lg, u.border_default, u.bg_base_200_40, u.p_3_5)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65, u.flex_center_y, u.gap_1)}>
              <HardDrive {...stylex.props(u.size_3_5)} aria-hidden="true" />
              Kapasitas Terpakai
            </p>
            <p
              {...stylex.props(u.mt_1, u.text_base, u.font_bold, u.font_money, u.tabular_nums, (storageInfo?.isCritical) && u.text_error, !(storageInfo?.isCritical) && u.text_base_content)}
            >
              {storageInfo
                ? `${formatStorageBytes(storageInfo.usageBytes)} / ${formatStorageBytes(storageInfo.quotaBytes)}`
                : 'Memeriksa...'}
            </p>
            <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60)}>
              {storageInfo?.isCritical
                ? 'Hampir penuh — segera unduh cadangan'
                : 'Kapasitas aman untuk transaksi offline'}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
