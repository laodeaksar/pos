import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  CloudUpload,
  HardDrive,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { PWAInstallButton } from '@/components/layout/PWAInstallButton';
import { Alert, Badge, Button, EmptyState, Modal, MoneyText, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { getPosDatabase } from '@/lib/db/database';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import type { OutboxRecord } from '@/lib/db/schema';
import { getOutboxOverview } from '@/lib/db/sync.repo';
import {
  getTransactionDetail,
  listRecentTransactions,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { formatDateTimeId, formatPaymentMethodLabel } from '@/lib/format';
import {
  checkForServiceWorkerUpdate,
  formatStorageBytes,
  precacheActiveAppShell,
  requestAndInspectStorage,
  type ServiceWorkerReadiness,
  type StorageStatusInfo,
} from '@/lib/pwa';
import { APP_VERSION, SW_CACHE_VERSION } from '@/lib/version';

export interface OfflineQueueModalProps {
  open: boolean;
  onClose: () => void;
  isOnline: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  swStatus: ServiceWorkerReadiness;
  storageStatus: StorageStatusInfo | null;
  onStorageStatusUpdated: (next: StorageStatusInfo) => void;
  onViewReceipt: (detail: CompletedTransactionDetail) => void;
  onOpenConflicts: () => void;
  applySwUpdate?: (() => void) | null;
  swUpdating?: boolean;
  hasActiveCart?: boolean;
}

function getSwStatusMeta(status: ServiceWorkerReadiness): {
  label: string;
  variant: 'success' | 'warning' | 'info' | 'error';
} {
  switch (status) {
    case 'ready':
      return { label: 'Siap Offline', variant: 'success' };
    case 'checking':
    case 'registering':
      return { label: 'Menyiapkan...', variant: 'info' };
    case 'unsupported':
      return { label: 'Tidak Didukung', variant: 'warning' };
    case 'error':
      return { label: 'Perlu Muat Ulang', variant: 'error' };
  }
}

function formatOutboxEntityLabel(entityType: OutboxRecord['entity_type']): string {
  switch (entityType) {
    case 'transaction':
      return 'Transaksi';
    case 'product':
      return 'Produk';
    case 'category':
      return 'Kategori';
    case 'stock_movement':
      return 'Perubahan Stok';
    case 'refund':
      return 'Refund';
    case 'settings':
      return 'Pengaturan Toko';
    case 'bundle':
      return 'Paket Promo';
    case 'member':
      return 'Member';
    case 'point_ledger':
      return 'Riwayat Poin';
    case 'credit_customer':
      return 'Pelanggan Utang';
    case 'customer_credit':
      return 'Utang Pelanggan';
    case 'credit_payment':
      return 'Pembayaran Utang';
    case 'supplier':
      return 'Supplier';
    case 'supplier_purchase':
      return 'Pembelian Supplier';
    case 'supplier_payment':
      return 'Pembayaran Utang Supplier';
    case 'cashier_shift':
      return 'Shift Kasir';
    case 'journal_entry':
      return 'Jurnal Akuntansi';
  }
}

export function OfflineQueueModal({
  open,
  onClose,
  isOnline,
  pendingCount,
  lastSyncedAt,
  lastSyncError,
  swStatus,
  storageStatus,
  onStorageStatusUpdated,
  onViewReceipt,
  onOpenConflicts,
  applySwUpdate = null,
  swUpdating = false,
  hasActiveCart = false,
}: OfflineQueueModalProps) {
  const { showToast } = useToast();
  const { isAdmin } = useAuth();
  const { isSyncing, serverConfigured, hasOnlineToken, failedCount, openConflictCount, syncNow } =
    useSync();
  const db = getPosDatabase();
  const [cachingBusy, setCachingBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const { data: modalData } = usePosLiveQueryState(async () => {
    if (!open) return null;
    const [recentTransactions, outboxOverview] = await Promise.all([
      listRecentTransactions(12, db),
      getOutboxOverview(12, db),
    ]);
    return { recentTransactions, outboxOverview };
  }, [open]);

  const handleOpenReceipt = async (transactionId: string) => {
    const detail = await getTransactionDetail(transactionId, db);
    if (detail) {
      onClose();
      onViewReceipt(detail);
    }
  };

  const handlePrepareOfflineCache = async () => {
    setCachingBusy(true);
    try {
      const [cacheResult, nextStorage] = await Promise.all([
        precacheActiveAppShell(),
        requestAndInspectStorage(),
      ]);
      onStorageStatusUpdated(nextStorage);

      if (cacheResult.ok) {
        showToast(
          `Siap offline: ${cacheResult.cachedCount} berkas tampilan disimpan (${cacheResult.cacheVersion}).`,
          'success',
        );
      } else {
        showToast(
          'Service worker belum aktif di tab ini. Muat ulang halaman sekali saat online lalu coba lagi.',
          'warning',
        );
      }
    } finally {
      setCachingBusy(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const result = await checkForServiceWorkerUpdate();
      if (result === 'update_found') {
        showToast('Pembaruan aplikasi ditemukan dan sedang disiapkan.', 'info');
      } else if (result === 'up_to_date') {
        showToast('Aplikasi sudah menggunakan versi terbaru.', 'success');
      } else if (result === 'unsupported') {
        showToast(
          'Service worker belum aktif di tab ini. Muat ulang halaman sekali saat online.',
          'warning',
        );
      } else {
        showToast(
          'Gagal memeriksa pembaruan. Pastikan koneksi internet stabil lalu coba lagi.',
          'error',
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const swMeta = getSwStatusMeta(swStatus);
  const recentTransactions = modalData?.recentTransactions ?? [];
  const unsyncedOutboxItems = (modalData?.outboxOverview.recentItems ?? []).filter(
    (item) => item.status !== 'done',
  );
  const showCacheButton = isOnline && swStatus !== 'unsupported';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Status Offline, Sinkronisasi & PWA"
      description="Pantau koneksi, data menunggu sinkronisasi, konflik versi, kesiapan offline, dan transaksi lokal."
      size="md"
      footer={
        <>
          {showCacheButton && (
            <Button
              variant="outline"
              loading={cachingBusy}
              leftIcon={<RefreshCw {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />}
              onClick={() => void handlePrepareOfflineCache()}
            >
              Cache Offline
            </Button>
          )}
          <Button
            variant="primary"
            loading={isSyncing}
            disabled={!isOnline}
            leftIcon={<CloudUpload {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />}
            onClick={() => void syncNow({ retryFailed: failedCount > 0, silent: false })}
          >
            {failedCount > 0 ? 'Coba Lagi' : 'Sinkronkan'}
          </Button>
        </>
      }
    >
      <div data-sx="space-y-4">
        {applySwUpdate && (
          <Alert
            variant="info"
            title="Versi baru tersedia"
            action={
              <Button
                size="xs"
                variant="primary"
                loading={swUpdating}
                disabled={hasActiveCart || swUpdating}
                leftIcon={<RefreshCw {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={applySwUpdate}
              >
                {swUpdating ? 'Memperbarui...' : 'Perbarui Sekarang'}
              </Button>
            }
          >
            {swUpdating
              ? 'Menerapkan pembaruan aplikasi dan memuat ulang halaman…'
              : hasActiveCart
                ? 'Ada transaksi yang sedang berjalan di keranjang. Selesaikan atau kosongkan keranjang terlebih dahulu sebelum memperbarui aplikasi.'
                : 'Pembaruan siap diterapkan tanpa menghapus data transaksi lokal Anda.'}
          </Alert>
        )}

        {storageStatus?.isCritical && (
          <Alert variant="error" title="Penyimpanan Perangkat Hampir Penuh">
            Ruang penyimpanan browser sudah terpakai lebih dari 90%. Segera kosongkan ruang
            perangkat atau buat cadangan data sebelum melanjutkan transaksi.
          </Alert>
        )}

        {openConflictCount > 0 && (
          <Alert
            variant="warning"
            title={`${openConflictCount} Konflik Data Menunggu Pilihan Admin`}
            action={
              isAdmin ? (
                <Button
                  size="xs"
                  variant="primary"
                  onClick={() => {
                    onClose();
                    onOpenConflicts();
                  }}
                >
                  Pilih Versi
                </Button>
              ) : undefined
            }
          >
            Ada data produk atau pengaturan yang berubah di dua perangkat berbeda. Data tidak
            ditimpa diam-diam.
          </Alert>
        )}

        {pendingCount + failedCount > 0 && (
          <Alert variant="warning" title="Ada Data Belum Tersinkron">
            Sinkronkan dulu sebelum menghapus cache browser atau ganti perangkat. Data yang
            sudah tersinkron akan kembali setelah login online, termasuk riwayat dan laporan.
          </Alert>
        )}

        {lastSyncError && (
          <Alert variant="error" title="Kendala Sinkronisasi Terakhir">
            {lastSyncError}
          </Alert>
        )}

        {/* Ringkasan Koneksi & Status Sinkronisasi */}
        <div {...stylex.props(u.grid, u.grid_cols_2, u.sm_grid_cols_3, u.gap_3, u.combo_grid_cols_2_sm_grid_cols_3)}>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_60, u.p_3)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Koneksi</p>
            <p
              {...stylex.props(u.mt_1, u.inline_flex, u.items_center, u.gap_1_5, u.text_sm, u.font_bold, (isOnline) && u.text_success, !(isOnline) && u.text_warning)}
            >
              {isOnline ? (
                <Wifi {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
              ) : (
                <CloudOff {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
              )}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </p>
          </div>
          <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_200_60, u.p_3)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Menunggu Sinkronisasi</p>
            <p
              {...stylex.props(u.mt_1, u.text_lg, u.font_bold, u.font_money, u.tabular_nums, (pendingCount > 0) && u.text_warning, !(pendingCount > 0) && u.text_success)}
            >
              {pendingCount} data
            </p>
          </div>
          <div {...stylex.props(u.col_span_2, u.sm_col_span_1, u.rounded_box, u.border, u.border_base_300, u.bg_base_200_60, u.p_3, u.combo_col_span_2_sm_col_span_1)}>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Sinkron Terakhir</p>
            <p {...stylex.props(u.mt_1, u.text_xs, u.font_semibold, u.text_base_content)}>
              {lastSyncedAt ? formatDateTimeId(lastSyncedAt) : 'Belum pernah'}
            </p>
          </div>
        </div>

        {/* Status Kesiapan Sinkronisasi Online */}
        {!serverConfigured ? (
          <Alert variant="info" title="Mode Penyimpanan Lokal">
            Server sinkronisasi Supabase belum dihubungkan pada lingkungan ini. Semua transaksi dan
            stok tetap tersimpan aman di perangkat dan siap dikirim saat server diaktifkan.
          </Alert>
        ) : !hasOnlineToken ? (
          <Alert variant="info" title="Perlu Login Online untuk Sinkron">
            Saat ini Anda masuk menggunakan PIN lokal. Masuk melalui tab{' '}
            <strong>Login Online</strong> saat terhubung internet agar data menunggu sinkronisasi
            terkirim otomatis ke server.
          </Alert>
        ) : null}

        {/* Daftar Data Menunggu / Gagal Sinkronisasi */}
        {unsyncedOutboxItems.length > 0 && (
          <div data-sx="space-y-2">
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
              <h4 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                Data Menunggu Sinkronisasi ({unsyncedOutboxItems.length})
              </h4>
              {failedCount > 0 && (
                <Badge variant="error" size="xs">
                  {failedCount} perlu dicoba lagi
                </Badge>
              )}
            </div>
            <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100)} data-sx="divide-y divide-base-300">
              {unsyncedOutboxItems.map((item) => (
                <div
                  key={item.id}
                  {...stylex.props(u.px_3_5, u.py_2_5, u.flex, u.items_start, u.justify_between, u.gap_3, u.text_xs)}
                >
                  <div {...stylex.props(u.min_w_0)} data-sx="space-y-0.5">
                    <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1_5)}>
                      <span {...stylex.props(u.font_semibold, u.text_base_content)}>
                        {formatOutboxEntityLabel(item.entity_type)}
                      </span>
                      <Badge
                        variant={item.status === 'failed' ? 'error' : 'warning'}
                        size="xs"
                      >
                        {item.status === 'failed' ? 'Gagal Kirim' : 'Menunggu Sinkronisasi'}
                      </Badge>
                    </div>
                    <p {...stylex.props(u.text_base_content_60)}>
                      Dibuat {formatDateTimeId(item.created_at)}
                      {item.attempt_count > 0 ? ` · Percobaan ke-${item.attempt_count}` : ''}
                    </p>
                    {item.last_error && (
                      <p {...stylex.props(u.text_error, u.inline_flex, u.items_center, u.gap_1)}>
                        <AlertTriangle {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
                        <span>{item.last_error}</span>
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Status Kesiapan PWA & Penyimpanan */}
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.text_sm)} data-sx="divide-y divide-base-300/80">
          <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_2, u.px_3_5, u.py_2_5)}>
            <div {...stylex.props(u.flex, u.items_center, u.gap_2)}>
              <ShieldCheck {...stylex.props(u.w_4, u.h_4, u.text_primary, u.shrink_0)} aria-hidden="true" />
              <span {...stylex.props(u.font_medium)}>Mode Aplikasi (PWA)</span>
            </div>
            <PWAInstallButton showManualGuideFallback showInstalledBadge />
          </div>

          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.px_3_5, u.py_2_5)}>
            <div {...stylex.props(u.flex, u.items_center, u.gap_2)}>
              <CheckCircle2 {...stylex.props(u.w_4, u.h_4, u.text_base_content_65, u.shrink_0)} aria-hidden="true" />
              <span {...stylex.props(u.font_medium)}>Cache Tampilan Offline</span>
            </div>
            <Badge variant={swMeta.variant} size="sm">
              {swMeta.label}
            </Badge>
          </div>

          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.px_3_5, u.py_2_5)}>
            <div {...stylex.props(u.flex, u.items_center, u.gap_2)}>
              <HardDrive {...stylex.props(u.w_4, u.h_4, u.text_base_content_65, u.shrink_0)} aria-hidden="true" />
              <span {...stylex.props(u.font_medium)}>Penyimpanan Lokal</span>
            </div>
            <div {...stylex.props(u.text_right, u.text_xs)}>
              <span {...stylex.props(u.font_money, u.font_semibold, u.text_base_content)}>
                {storageStatus ? formatStorageBytes(storageStatus.usageBytes) : 'Aktif'}
              </span>
              <span {...stylex.props(u.text_base_content_60, u.ml_1_5)}>
                · {storageStatus?.isPersistent ? 'Permanen' : 'Standar'}
              </span>
            </div>
          </div>

          <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_2, u.px_3_5, u.py_2_5, u.text_xs, u.text_base_content_65)}>
            <div>
              <span>Versi Aplikasi &amp; Cache</span>
              <p {...stylex.props(u.font_money, u.font_semibold, u.text_base_content, u.mt_0_5)}>
                v{APP_VERSION} · {SW_CACHE_VERSION}
              </p>
            </div>
            {showCacheButton && (
              <Button
                size="xs"
                variant="outline"
                loading={checkingUpdate}
                leftIcon={<RefreshCw {...stylex.props(u.w_3_5, u.h_3_5, u.shrink_0)} aria-hidden="true" />}
                onClick={() => void handleCheckUpdate()}
              >
                Cek Pembaruan
              </Button>
            )}
          </div>
        </div>

        {/* Transaksi Lokal Terbaru */}
        <div data-sx="space-y-2">
          <h4 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
            Transaksi Tersimpan Lokal Terbaru
          </h4>
          {recentTransactions.length === 0 ? (
            <EmptyState
              icon={<ReceiptText {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />}
              title="Belum ada transaksi lokal"
              description="Selesaikan transaksi di layar Kasir (online atau offline) untuk melihat bukti penyimpanan di sini."
            />
          ) : (
            <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100)} data-sx="divide-y divide-base-300">
              {recentTransactions.map((tx) => (
                <div
                  key={tx.id}
                  {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_3, u.px_3_5, u.py_2_5)}
                >
                  <div {...stylex.props(u.min_w_0)}>
                    <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1_5)}>
                      <span {...stylex.props(u.text_xs, u.font_bold, u.font_money, u.truncate)}>
                        {tx.receipt_number}
                      </span>
                      <Badge
                        variant={tx.sync_status === 'synced' ? 'success' : 'warning'}
                        size="xs"
                      >
                        {tx.sync_status === 'synced' ? 'Tersinkron' : 'Menunggu Sinkronisasi'}
                      </Badge>
                    </div>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                      {formatDateTimeId(tx.created_at)} · {formatPaymentMethodLabel(tx.payment_method)}
                    </p>
                  </div>
                  <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.shrink_0)}>
                    <MoneyText amount={tx.grand_total} className={[u.text_sm, u.font_bold]} />
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void handleOpenReceipt(tx.id)}
                    >
                      Struk
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
