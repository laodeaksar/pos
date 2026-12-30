import * as stylex from '@stylexjs/stylex';
import { Database, HardDrive } from 'lucide-react';
import { Badge, Card } from '@/components/ui';
import { formatStorageBytes, type StorageStatusInfo } from '@/lib/pwa';
import { APP_VERSION, SW_CACHE_VERSION } from '@/lib/version';
import { backupRestoreStyles as styles } from '@/styles/controls';
import { u } from '@/styles/utilities';

export function computeStorageUsagePercent(info: StorageStatusInfo | null): number {
  if (!info || info.quotaBytes <= 0 || info.usageBytes <= 0) return 0;
  const rawPercent = Math.round(info.usageRatio * 100);
  return Math.min(100, Math.max(1, rawPercent));
}

export interface BackupDeviceInfoCardProps {
  dbVersion: number;
  storageInfo: StorageStatusInfo | null;
}

export function BackupDeviceInfoCard({ dbVersion, storageInfo }: BackupDeviceInfoCardProps) {
  const usagePercent = computeStorageUsagePercent(storageInfo);
  const storageProgressTone = storageInfo?.isCritical
    ? styles.storageProgressCritical
    : (storageInfo?.usageRatio ?? 0) >= 0.65
      ? styles.storageProgressWarning
      : styles.storageProgressNormal;

  return (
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
            IndexedDB (Dexie v{dbVersion})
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
  );
}
