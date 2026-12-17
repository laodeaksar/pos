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
import { Alert, Badge, Button, useConfirm, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useSync } from '@/features/sync/SyncProvider';
import {
  exportLocalBackup,
  getLocalDatabaseCounts,
  restoreLocalBackup,
  type BackupRestoreResult,
} from '@/lib/db/backup.repo';
import { getPosDatabase } from '@/lib/db/database';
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
    setExporting(true);
    try {
      const exported = await exportLocalBackup({ actorRole: user?.role }, db);
      const blob = new Blob([exported.jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = exported.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      showToast(
        `Cadangan berhasil diunduh (${exported.summary.productsCount} produk, ${exported.summary.transactionsCount} transaksi).`,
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
    setLastRestoreResult(null);

    if (!file) return;

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setParseError('Ukuran file melebihi batas maksimum 25 MB.');
      event.target.value = '';
      return;
    }

    try {
      const text = await file.text();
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
      message: `Data lokal saat ini (produk, kategori, stok, transaksi, pengaturan, dan antrean sinkronisasi) akan diganti dengan cadangan "${candidate.summary.storeName}" (${candidate.summary.productsCount} produk, ${candidate.summary.transactionsCount} transaksi, dibuat ${formatDateTimeId(candidate.summary.exportedAt)}). Akun dan PIN perangkat tetap aman.`,
      confirmLabel: 'Ya, Pulihkan Data',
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
    <div className="space-y-5">
      {/* Peringatan keamanan file cadangan */}
      <Alert variant="warning" title="Simpan File Cadangan di Tempat Aman">
        File cadangan JSON berisi data usaha toko (produk, harga, riwayat stok, dan transaksi).
        Simpan di penyimpanan aman (misalnya Google Drive pribadi atau flashdisk toko) dan jangan
        bagikan sembarangan. Demi keamanan, kata sandi, token login, dan PIN perangkat tidak pernah
        disertakan di dalam file cadangan.
      </Alert>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Kartu 1: Unduh Cadangan Lokal */}
        <section className="rounded-box border border-base-300 bg-base-100 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-base-content">Unduh Cadangan Lokal</h2>
                <p className="text-xs text-base-content/65">
                  Bekerja 100% offline. Disarankan dilakukan rutin di akhir hari.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              <div className="rounded-lg bg-base-200/70 px-3 py-2">
                <p className="text-[11px] text-base-content/65">Produk</p>
                <p className="text-base font-bold font-money tabular-nums">
                  {counts?.productsCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg bg-base-200/70 px-3 py-2">
                <p className="text-[11px] text-base-content/65">Kategori</p>
                <p className="text-base font-bold font-money tabular-nums">
                  {counts?.categoriesCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg bg-base-200/70 px-3 py-2">
                <p className="text-[11px] text-base-content/65">Transaksi</p>
                <p className="text-base font-bold font-money tabular-nums">
                  {counts?.transactionsCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg bg-base-200/70 px-3 py-2">
                <p className="text-[11px] text-base-content/65">Riwayat Stok</p>
                <p className="text-base font-bold font-money tabular-nums">
                  {counts?.stockMovementsCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg bg-base-200/70 px-3 py-2">
                <p className="text-[11px] text-base-content/65">Refund</p>
                <p className="text-base font-bold font-money tabular-nums">
                  {counts?.refundsCount ?? 0}
                </p>
              </div>
              <div className="rounded-lg bg-base-200/70 px-3 py-2">
                <p className="text-[11px] text-base-content/65">Menunggu Sinkron</p>
                <p className="text-base font-bold font-money tabular-nums">
                  {counts?.unsyncedOutboxCount ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-base-300">
            <Button
              variant="primary"
              fullWidth
              loading={exporting}
              leftIcon={<Download className="w-4 h-4" aria-hidden="true" />}
              onClick={handleDownloadBackup}
            >
              Unduh File Cadangan (.json)
            </Button>
          </div>
        </section>

        {/* Kartu 2: Pulihkan dari File Cadangan */}
        <section className="rounded-box border border-base-300 bg-base-100 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-warning/15 text-warning flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-base-content">Pulihkan dari Cadangan</h2>
                <p className="text-xs text-base-content/65">
                  File divalidasi terlebih dahulu dan selalu meminta konfirmasi Admin sebelum menulis.
                </p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileChange}
              aria-label="Pilih file cadangan JSON"
            />

            {parseError && (
              <Alert variant="error" title="File Cadangan Tidak Valid">
                {parseError}
              </Alert>
            )}

            {candidate ? (
              <div className="rounded-xl border border-warning/40 bg-warning/5 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-base-content flex items-center gap-1.5 truncate">
                      <FileJson className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                      <span className="truncate">{candidate.filename}</span>
                    </p>
                    <p className="text-xs text-base-content/70 mt-0.5">
                      Toko: <strong>{candidate.summary.storeName}</strong> · Dibuat{' '}
                      {formatDateTimeId(candidate.summary.exportedAt)}
                    </p>
                  </div>
                  <Badge variant="info" size="xs">
                    Skema v{candidate.summary.schemaVersion}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-md bg-base-100 px-2.5 py-1.5 border border-base-300">
                    <span className="text-base-content/60 block">Produk</span>
                    <strong className="font-money tabular-nums">
                      {candidate.summary.productsCount}
                    </strong>
                  </div>
                  <div className="rounded-md bg-base-100 px-2.5 py-1.5 border border-base-300">
                    <span className="text-base-content/60 block">Transaksi</span>
                    <strong className="font-money tabular-nums">
                      {candidate.summary.transactionsCount}
                    </strong>
                  </div>
                  <div className="rounded-md bg-base-100 px-2.5 py-1.5 border border-base-300">
                    <span className="text-base-content/60 block">Antrean</span>
                    <strong className="font-money tabular-nums">
                      {candidate.summary.unsyncedOutboxCount}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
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
                    leftIcon={<ShieldAlert className="w-4 h-4" aria-hidden="true" />}
                    onClick={handleConfirmRestore}
                  >
                    Pulihkan Sekarang
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-base-300 bg-base-200/35 p-4 text-center space-y-2">
                <p className="text-sm text-base-content/80">
                  Pilih file <code className="text-xs font-mono">.json</code> hasil unduhan dari POS
                  Kasir Offline untuk memeriksa isinya terlebih dahulu.
                </p>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-base-300">
            <Button
              variant="outline"
              fullWidth
              disabled={restoring}
              leftIcon={<Upload className="w-4 h-4" aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {candidate ? 'Pilih File Cadangan Lain' : 'Pilih File Cadangan (.json)'}
            </Button>
          </div>
        </section>
      </div>

      {/* Ringkasan Setelah Pemulihan */}
      {lastRestoreResult && (
        <div className="rounded-box border border-success/40 bg-success/5 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-success shrink-0" aria-hidden="true" />
              <h3 className="text-base font-bold text-base-content">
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

          <p className="text-xs text-base-content/75">
            Dipulihkan pada {formatDateTimeId(lastRestoreResult.restoredAt)} untuk toko{' '}
            <strong>{lastRestoreResult.summary.storeName}</strong>. Seluruh tindakan ini telah
            dicatat pada Riwayat Audit.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div className="rounded-lg bg-base-100 border border-base-300 px-3 py-2">
              <span className="text-base-content/60 block">Kategori</span>
              <strong className="text-sm font-money tabular-nums">
                {lastRestoreResult.summary.categoriesCount}
              </strong>
            </div>
            <div className="rounded-lg bg-base-100 border border-base-300 px-3 py-2">
              <span className="text-base-content/60 block">Produk</span>
              <strong className="text-sm font-money tabular-nums">
                {lastRestoreResult.summary.productsCount}
              </strong>
            </div>
            <div className="rounded-lg bg-base-100 border border-base-300 px-3 py-2">
              <span className="text-base-content/60 block">Transaksi</span>
              <strong className="text-sm font-money tabular-nums">
                {lastRestoreResult.summary.transactionsCount}
              </strong>
            </div>
            <div className="rounded-lg bg-base-100 border border-base-300 px-3 py-2">
              <span className="text-base-content/60 block">Riwayat Stok</span>
              <strong className="text-sm font-money tabular-nums">
                {lastRestoreResult.summary.stockMovementsCount}
              </strong>
            </div>
            <div className="rounded-lg bg-base-100 border border-base-300 px-3 py-2">
              <span className="text-base-content/60 block">Refund</span>
              <strong className="text-sm font-money tabular-nums">
                {lastRestoreResult.summary.refundsCount}
              </strong>
            </div>
          </div>

          {lastRestoreResult.pendingSyncCount > 0 && isOnline && (
            <div className="pt-1 flex justify-end">
              <Button
                size="sm"
                variant="primary"
                loading={isSyncing}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => void syncNow({ retryFailed: true, silent: false })}
              >
                Sinkronkan Sekarang
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Info Versi Aplikasi & Kapasitas Penyimpanan Perangkat */}
      <section className="rounded-box border border-base-300 bg-base-100 p-5 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-base-300 pb-3">
          <Info className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-base-content">
              Versi Aplikasi & Penyimpanan Perangkat
            </h2>
            <p className="text-xs text-base-content/65">
              Membantu penelusuran cepat jika terjadi kendala di perangkat kasir.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg border border-base-300 bg-base-200/40 p-3.5">
            <p className="text-xs text-base-content/65">Versi Aplikasi</p>
            <p className="mt-1 text-base font-bold font-mono text-base-content">v{APP_VERSION}</p>
            <p className="mt-0.5 text-[11px] text-base-content/60">
              Cache offline: {SW_CACHE_VERSION}
            </p>
          </div>

          <div className="rounded-lg border border-base-300 bg-base-200/40 p-3.5">
            <p className="text-xs text-base-content/65 flex items-center gap-1">
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              Database Lokal
            </p>
            <p className="mt-1 text-base font-bold text-base-content">IndexedDB (Dexie v3)</p>
            <p className="mt-0.5 text-[11px] text-base-content/60">
              {storageInfo?.isPersistent
                ? 'Penyimpanan persisten aktif'
                : 'Penyimpanan standar browser'}
            </p>
          </div>

          <div className="rounded-lg border border-base-300 bg-base-200/40 p-3.5">
            <p className="text-xs text-base-content/65 flex items-center gap-1">
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              Kapasitas Terpakai
            </p>
            <p
              className={`mt-1 text-base font-bold font-money tabular-nums ${
                storageInfo?.isCritical ? 'text-error' : 'text-base-content'
              }`}
            >
              {storageInfo
                ? `${formatStorageBytes(storageInfo.usageBytes)} / ${formatStorageBytes(storageInfo.quotaBytes)}`
                : 'Memeriksa...'}
            </p>
            <p className="mt-0.5 text-[11px] text-base-content/60">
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
