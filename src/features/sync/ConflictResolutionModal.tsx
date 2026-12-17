import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, Cloud, Laptop } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Modal, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import type { SyncConflictRecord, SyncConflictResolution } from '@/lib/db/schema';
import { resolveSyncConflict } from '@/lib/db/sync.repo';
import { formatDateTimeId, formatRupiah } from '@/lib/format';
import { useSync } from './SyncProvider';

export interface ConflictResolutionModalProps {
  open: boolean;
  onClose: () => void;
}

function renderVersionDetails(
  conflict: SyncConflictRecord,
  data: Record<string, unknown>,
): Array<{ label: string; value: string }> {
  if (conflict.entity_type === 'product') {
    return [
      { label: 'Nama Produk', value: String(data.name ?? '-') },
      { label: 'Kode SKU', value: String(data.sku ?? '-') },
      {
        label: 'Harga Jual',
        value: typeof data.price === 'number' ? formatRupiah(data.price) : '-',
      },
      {
        label: 'Batas Stok Menipis',
        value: `${String(data.low_stock_threshold ?? 5)} pcs`,
      },
      {
        label: 'Status',
        value: data.deleted_at ? 'Dihapus' : data.is_active ? 'Aktif' : 'Nonaktif',
      },
    ];
  }

  if (conflict.entity_type === 'category') {
    return [
      { label: 'Nama Kategori', value: String(data.name ?? '-') },
      {
        label: 'Status',
        value: data.deleted_at ? 'Dihapus' : data.is_active ? 'Aktif' : 'Nonaktif',
      },
    ];
  }

  return [
    { label: 'Nama Toko', value: String(data.store_name ?? '-') },
    {
      label: 'Pajak',
      value: data.tax_enabled ? `Aktif (${String(data.tax_rate_percent ?? 0)}%)` : 'Nonaktif (0%)',
    },
    {
      label: 'Batas Stok Bawaan',
      value: `${String(data.default_low_stock_threshold ?? 5)} pcs`,
    },
  ];
}

export function ConflictResolutionModal({ open, onClose }: ConflictResolutionModalProps) {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const { isOnline, hasOnlineToken, serverConfigured, syncNow } = useSync();
  const db = getPosDatabase();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openConflicts = useLiveQuery(
    async () => {
      if (!open) return [];
      const rows = await db.sync_conflicts.where('status').equals('open').toArray();
      return rows.sort((a, b) => b.detected_at.localeCompare(a.detected_at));
    },
    [open],
  );

  const handleResolve = async (
    conflict: SyncConflictRecord,
    resolution: SyncConflictResolution,
  ) => {
    setError(null);
    setBusyId(conflict.id);
    try {
      await resolveSyncConflict(
        {
          conflictId: conflict.id,
          resolution,
          actorId: user?.id,
          actorRole: user?.role,
        },
        db,
      );
      showToast(
        resolution === 'use_server'
          ? `Versi server diterapkan untuk ${conflict.entity_label}.`
          : `Versi perangkat dipertahankan untuk ${conflict.entity_label} dan siap dikirim ulang.`,
        'success',
      );

      if (resolution === 'keep_local' && isOnline && serverConfigured && hasOnlineToken) {
        void syncNow({ silent: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan konflik data.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Konflik Data Sinkronisasi"
      description="Data yang sama diubah di dua perangkat berbeda. Pilih versi yang benar agar data tidak tertimpa diam-diam."
      size="lg"
      footer={
        <Button variant="primary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        {!isAdmin && (
          <Alert variant="warning" title="Khusus Admin Toko">
            Hanya akun Admin yang dapat menentukan versi data saat terjadi konflik sinkronisasi.
            Silakan hubungi Admin toko.
          </Alert>
        )}

        <Alert variant="info">
          Perubahan stok dari transaksi berbeda tetap <strong>dijumlahkan otomatis</strong> dari
          riwayat stok, bukan dipilih salah satu. Pilihan di bawah hanya menentukan nama, harga,
          atau detail produk/pengaturan.
        </Alert>

        {!openConflicts || openConflicts.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="w-6 h-6 text-success" aria-hidden="true" />}
            title="Tidak ada konflik terbuka"
            description="Seluruh data produk, kategori, dan pengaturan sudah selaras."
          />
        ) : (
          <div className="space-y-4">
            {openConflicts.map((conflict) => {
              const localFields = renderVersionDetails(conflict, conflict.local_data);
              const serverFields = renderVersionDetails(conflict, conflict.server_data);
              const isRowBusy = busyId === conflict.id;

              return (
                <div
                  key={conflict.id}
                  className="rounded-box border border-warning/50 bg-base-100 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                      <h4 className="font-bold text-sm text-base-content truncate">
                        {conflict.entity_label}
                      </h4>
                    </div>
                    <span className="text-xs text-base-content/60">
                      Terdeteksi {formatDateTimeId(conflict.detected_at)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Versi Lokal Perangkat */}
                    <div className="rounded-xl border border-base-300 bg-base-200/50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-base-content">
                          <Laptop className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                          Versi Perangkat Ini
                        </span>
                        <Badge variant="info" size="xs">
                          v{conflict.local_version}
                        </Badge>
                      </div>

                      <dl className="space-y-1 text-xs">
                        {localFields.map((row) => (
                          <div key={row.label} className="flex justify-between gap-2">
                            <dt className="text-base-content/65">{row.label}</dt>
                            <dd className="font-medium text-base-content text-right">{row.value}</dd>
                          </div>
                        ))}
                      </dl>

                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          fullWidth
                          loading={isRowBusy}
                          disabled={busyId !== null}
                          onClick={() => void handleResolve(conflict, 'keep_local')}
                        >
                          Pakai Versi Perangkat
                        </Button>
                      )}
                    </div>

                    {/* Versi Server */}
                    <div className="rounded-xl border border-base-300 bg-base-200/50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-base-content">
                          <Cloud className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                          Versi Server
                        </span>
                        <Badge variant="success" size="xs">
                          v{conflict.server_version}
                        </Badge>
                      </div>

                      <dl className="space-y-1 text-xs">
                        {serverFields.map((row) => (
                          <div key={row.label} className="flex justify-between gap-2">
                            <dt className="text-base-content/65">{row.label}</dt>
                            <dd className="font-medium text-base-content text-right">{row.value}</dd>
                          </div>
                        ))}
                      </dl>

                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="primary"
                          fullWidth
                          loading={isRowBusy}
                          disabled={busyId !== null}
                          onClick={() => void handleResolve(conflict, 'use_server')}
                        >
                          Pakai Versi Server
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
