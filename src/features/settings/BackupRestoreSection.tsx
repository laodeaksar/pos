import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Lock, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, GuideButton } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { getLocalDatabaseCounts, type BackupRestoreResult } from '@/lib/db/backup.repo';
import { getPosDatabase } from '@/lib/db/database';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { requestAndInspectStorage, type StorageStatusInfo } from '@/lib/pwa';
import { backupRestoreStyles as styles } from '@/styles/controls';
import { u } from '@/styles/utilities';
import { BackupDeviceInfoCard, computeStorageUsagePercent } from './BackupDeviceInfoCard';
import { BackupDownloadCard } from './BackupDownloadCard';
import { BackupRestoreCard } from './BackupRestoreCard';
import { readLastBackupAt } from './backup-reminder';

export { computeStorageUsagePercent };

export interface BackupRestoreSectionProps {
  lastBackupAt?: string | null;
  onBackupCompleted?: (iso: string) => void;
}

export function BackupRestoreSection({
  lastBackupAt: controlledLastBackupAt,
  onBackupCompleted,
}: BackupRestoreSectionProps = {}) {
  const { user } = useAuth();
  const { isOnline, isSyncing, syncNow } = useSync();
  const db = getPosDatabase();

  const [lastRestoreResult, setLastRestoreResult] = useState<BackupRestoreResult | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageStatusInfo | null>(null);
  const [localLastBackupAt, setLocalLastBackupAt] = useState<string | null>(() => readLastBackupAt());
  const effectiveLastBackupAt =
    controlledLastBackupAt !== undefined ? controlledLastBackupAt : localLastBackupAt;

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

  const unsyncedCount = counts?.unsyncedOutboxCount ?? 0;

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
              file — PIN perangkat dan kredensial login tidak ikut dicadangkan.{' '}
              <strong>
                {effectiveLastBackupAt
                  ? `Cadangan terakhir: ${formatDateTimeId(effectiveLastBackupAt)}.`
                  : 'Belum pernah mengunduh cadangan di perangkat ini.'}
              </strong>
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
        <BackupDownloadCard
          actorRole={user?.role}
          onBackupCompleted={(iso) => {
            setLocalLastBackupAt(iso);
            onBackupCompleted?.(iso);
          }}
        />
        <BackupRestoreCard
          actorId={user?.id}
          actorRole={user?.role}
          onRestoreComplete={setLastRestoreResult}
          onSelectNewFile={() => setLastRestoreResult(null)}
        />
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
      <BackupDeviceInfoCard dbVersion={db.verno} storageInfo={storageInfo} />
    </div>
  );
}
