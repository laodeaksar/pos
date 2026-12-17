import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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
import type { OutboxRecord } from '@/lib/db/schema';
import { getOutboxOverview } from '@/lib/db/sync.repo';
import {
  getTransactionDetail,
  listRecentTransactions,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { formatDateTimeId, formatPaymentMethodLabel } from '@/lib/format';
import {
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
}: OfflineQueueModalProps) {
  const { showToast } = useToast();
  const { isAdmin } = useAuth();
  const { isSyncing, serverConfigured, hasOnlineToken, failedCount, openConflictCount, syncNow } =
    useSync();
  const db = getPosDatabase();
  const [cachingBusy, setCachingBusy] = useState(false);

  const modalData = useLiveQuery(async () => {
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

  const swMeta = getSwStatusMeta(swStatus);
  const recentTransactions = modalData?.recentTransactions ?? [];
  const unsyncedOutboxItems = (modalData?.outboxOverview.recentItems ?? []).filter(
    (item) => item.status !== 'done',
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Status Offline, Sinkronisasi & PWA"
      description="Pantau koneksi, antrean data menunggu, konflik versi, kesiapan offline, dan transaksi lokal."
      size="md"
      footer={
        <>
          {isOnline && swStatus !== 'unsupported' && (
            <Button
              variant="outline"
              loading={cachingBusy}
              leftIcon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
              onClick={() => void handlePrepareOfflineCache()}
            >
              Cache Offline
            </Button>
          )}
          <Button
            variant="primary"
            loading={isSyncing}
            disabled={!isOnline}
            leftIcon={<CloudUpload className="w-4 h-4" aria-hidden="true" />}
            onClick={() => void syncNow({ retryFailed: failedCount > 0, silent: false })}
          >
            {failedCount > 0 ? 'Coba Sinkron Lagi' : 'Sinkronkan Sekarang'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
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

        {lastSyncError && (
          <Alert variant="error" title="Kendala Sinkronisasi Terakhir">
            {lastSyncError}
          </Alert>
        )}

        {/* Ringkasan Koneksi & Antrean */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-box border border-base-300 bg-base-200/60 p-3">
            <p className="text-xs text-base-content/65">Koneksi</p>
            <p
              className={`mt-1 inline-flex items-center gap-1.5 text-sm font-bold ${
                isOnline ? 'text-success' : 'text-warning'
              }`}
            >
              {isOnline ? (
                <Wifi className="w-4 h-4" aria-hidden="true" />
              ) : (
                <CloudOff className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </p>
          </div>
          <div className="rounded-box border border-base-300 bg-base-200/60 p-3">
            <p className="text-xs text-base-content/65">Menunggu Sinkronisasi</p>
            <p
              className={`mt-1 text-lg font-bold font-money tabular-nums ${
                pendingCount > 0 ? 'text-warning' : 'text-success'
              }`}
            >
              {pendingCount} data
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-box border border-base-300 bg-base-200/60 p-3">
            <p className="text-xs text-base-content/65">Sinkron Terakhir</p>
            <p className="mt-1 text-xs font-semibold text-base-content">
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
            <strong>Login Online</strong> saat terhubung internet agar antrean tersinkron otomatis
            ke server.
          </Alert>
        ) : null}

        {/* Daftar Data Menunggu / Gagal Sinkronisasi */}
        {unsyncedOutboxItems.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-base-content">
                Data Menunggu Sinkronisasi ({unsyncedOutboxItems.length})
              </h4>
              {failedCount > 0 && (
                <Badge variant="error" size="xs">
                  {failedCount} perlu dicoba lagi
                </Badge>
              )}
            </div>
            <div className="divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
              {unsyncedOutboxItems.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-base-content">
                        {formatOutboxEntityLabel(item.entity_type)}
                      </span>
                      <Badge
                        variant={item.status === 'failed' ? 'error' : 'warning'}
                        size="xs"
                      >
                        {item.status === 'failed' ? 'Gagal Kirim' : 'Menunggu Sinkronisasi'}
                      </Badge>
                    </div>
                    <p className="text-base-content/60">
                      Dibuat {formatDateTimeId(item.created_at)}
                      {item.attempt_count > 0 ? ` · Percobaan ke-${item.attempt_count}` : ''}
                    </p>
                    {item.last_error && (
                      <p className="text-error inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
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
        <div className="rounded-box border border-base-300 bg-base-100 divide-y divide-base-300/80 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span className="font-medium">Mode Aplikasi (PWA)</span>
            </div>
            <PWAInstallButton showManualGuideFallback showInstalledBadge />
          </div>

          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-base-content/65 shrink-0" aria-hidden="true" />
              <span className="font-medium">Cache Tampilan Offline</span>
            </div>
            <Badge variant={swMeta.variant} size="sm">
              {swMeta.label}
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-base-content/65 shrink-0" aria-hidden="true" />
              <span className="font-medium">Penyimpanan Lokal</span>
            </div>
            <div className="text-right text-xs">
              <span className="font-money font-semibold text-base-content">
                {storageStatus ? formatStorageBytes(storageStatus.usageBytes) : 'Aktif'}
              </span>
              <span className="text-base-content/60 ml-1.5">
                · {storageStatus?.isPersistent ? 'Permanen' : 'Standar'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs text-base-content/65">
            <span>Versi Aplikasi & Cache</span>
            <span className="font-money">
              v{APP_VERSION} · {SW_CACHE_VERSION}
            </span>
          </div>
        </div>

        {/* Transaksi Lokal Terbaru */}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-base-content">
            Transaksi Tersimpan Lokal Terbaru
          </h4>
          {recentTransactions.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="w-5 h-5" aria-hidden="true" />}
              title="Belum ada transaksi lokal"
              description="Selesaikan transaksi di layar Kasir (online atau offline) untuk melihat bukti penyimpanan di sini."
            />
          ) : (
            <div className="divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
              {recentTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold font-money truncate">
                        {tx.receipt_number}
                      </span>
                      <Badge
                        variant={tx.sync_status === 'synced' ? 'success' : 'warning'}
                        size="xs"
                      >
                        {tx.sync_status === 'synced' ? 'Tersinkron' : 'Menunggu Sinkronisasi'}
                      </Badge>
                    </div>
                    <p className="text-xs text-base-content/65 mt-0.5">
                      {formatDateTimeId(tx.created_at)} · {formatPaymentMethodLabel(tx.payment_method)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <MoneyText amount={tx.grand_total} className="text-sm font-bold" />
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
