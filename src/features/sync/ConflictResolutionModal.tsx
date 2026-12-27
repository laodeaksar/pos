import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, Cloud, Laptop } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Modal, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import type { SyncConflictRecord, SyncConflictResolution } from '@/lib/db/schema';
import { resolveSyncConflict } from '@/lib/db/sync.repo';
import { formatDateTimeId, formatRupiah } from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { normalizeBaseUnit } from '@/lib/unit';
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
      { label: 'Satuan Dasar', value: normalizeBaseUnit(data.base_unit) },
      {
        label: 'Batas Stok Menipis',
        value: `${String(data.low_stock_threshold ?? 5)} ${normalizeBaseUnit(data.base_unit)}`,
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

  if (conflict.entity_type === 'member') {
    return [
      { label: 'Nama Member', value: String(data.name ?? '-') },
      { label: 'Telepon', value: formatPhoneDisplay(data.phone as string | null, '-') },
      { label: 'Poin', value: `${String(data.points ?? 0)} poin` },
      {
        label: 'Status',
        value: data.deleted_at ? 'Dihapus' : data.is_active ? 'Aktif' : 'Nonaktif',
      },
    ];
  }

  if (conflict.entity_type === 'credit_customer') {
    return [
      { label: 'Nama Pelanggan', value: String(data.name ?? '-') },
      { label: 'Telepon', value: formatPhoneDisplay(data.phone as string | null, '-') },
      {
        label: 'Status',
        value: data.deleted_at ? 'Dihapus' : data.is_active ? 'Aktif' : 'Nonaktif',
      },
    ];
  }

  if (conflict.entity_type === 'customer_credit') {
    return [
      { label: 'Pelanggan', value: String(data.customer_name_snapshot ?? '-') },
      {
        label: 'Pokok Utang',
        value:
          typeof data.principal_amount === 'number'
            ? formatRupiah(data.principal_amount)
            : '-',
      },
      {
        label: 'Sisa Utang',
        value:
          typeof data.outstanding_amount === 'number'
            ? formatRupiah(data.outstanding_amount)
            : '-',
      },
      { label: 'Status', value: data.deleted_at ? 'Dihapus' : String(data.status ?? '-') },
    ];
  }

  if (conflict.entity_type === 'supplier') {
    return [
      { label: 'Nama Supplier', value: String(data.name ?? '-') },
      { label: 'Telepon', value: formatPhoneDisplay(data.phone as string | null, '-') },
      { label: 'Alamat', value: String(data.address ?? '-') },
      {
        label: 'Status',
        value: data.deleted_at ? 'Dihapus' : data.is_active ? 'Aktif' : 'Nonaktif',
      },
    ];
  }

  if (conflict.entity_type === 'cashier_shift') {
    return [
      { label: 'Kasir', value: String(data.cashier_name_snapshot ?? '-') },
      {
        label: 'Status',
        value: data.status === 'open' ? 'Terbuka' : 'Ditutup',
      },
      {
        label: 'Modal Awal',
        value: typeof data.opening_cash === 'number' ? formatRupiah(data.opening_cash) : '-',
      },
      {
        label: 'Kas Dihitung',
        value: typeof data.counted_cash === 'number' ? formatRupiah(data.counted_cash) : '-',
      },
      {
        label: 'Selisih Kas',
        value:
          typeof data.difference_amount === 'number'
            ? formatRupiah(data.difference_amount)
            : '-',
      },
    ];
  }

  if (conflict.entity_type === 'bundle') {
    return [
      { label: 'Nama Paket', value: String(data.name ?? '-') },
      {
        label: 'Harga Paket',
        value: typeof data.package_price === 'number' ? formatRupiah(data.package_price) : '-',
      },
      {
        label: 'Status',
        value: data.deleted_at ? 'Dihapus' : data.is_active ? 'Aktif' : 'Nonaktif',
      },
    ];
  }

  return [
    { label: 'Nama Toko', value: String(data.store_name ?? '-') },
    { label: 'Telepon', value: formatPhoneDisplay(data.store_phone as string | null, '-') },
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
      <div data-sx="space-y-4">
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
            icon={<CheckCircle2 {...stylex.props(u.w_6, u.h_6, u.text_success)} aria-hidden="true" />}
            title="Tidak ada konflik terbuka"
            description="Seluruh data produk, kategori, dan pengaturan sudah selaras."
          />
        ) : (
          <div data-sx="space-y-4">
            {openConflicts.map((conflict) => {
              const localFields = renderVersionDetails(conflict, conflict.local_data);
              const serverFields = renderVersionDetails(conflict, conflict.server_data);
              const isRowBusy = busyId === conflict.id;

              return (
                <div
                  key={conflict.id}
                  {...stylex.props(u.rounded_box, u.border, u.border_warning_50, u.bg_base_100, u.p_4)} data-sx="space-y-3"
                >
                  <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_2)}>
                    <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.min_w_0)}>
                      <AlertTriangle {...stylex.props(u.w_4, u.h_4, u.text_warning, u.shrink_0)} aria-hidden="true" />
                      <h4 {...stylex.props(u.font_bold, u.text_sm, u.text_base_content, u.truncate)}>
                        {conflict.entity_label}
                      </h4>
                    </div>
                    <span {...stylex.props(u.text_xs, u.text_base_content_60)}>
                      Terdeteksi {formatDateTimeId(conflict.detected_at)}
                    </span>
                  </div>

                  <div {...stylex.props(u.grid, u.grid_cols_1, u.sm_grid_cols_2, u.gap_3, u.combo_grid_cols_1_sm_grid_cols_2)}>
                    {/* Versi Lokal Perangkat */}
                    <div {...stylex.props(u.rounded_xl, u.border, u.border_base_300, u.bg_base_200_50, u.p_3)} data-sx="space-y-2">
                      <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
                        <span {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.text_xs, u.font_semibold, u.text_base_content)}>
                          <Laptop {...stylex.props(u.w_3_5, u.h_3_5, u.text_primary)} aria-hidden="true" />
                          Versi Perangkat Ini
                        </span>
                        <Badge variant="info" size="xs">
                          v{conflict.local_version}
                        </Badge>
                      </div>

                      <dl {...stylex.props(u.text_xs)} data-sx="space-y-1">
                        {localFields.map((row) => (
                          <div key={row.label} {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
                            <dt {...stylex.props(u.text_base_content_65)}>{row.label}</dt>
                            <dd {...stylex.props(u.font_medium, u.text_base_content, u.text_right)}>{row.value}</dd>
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
                    <div {...stylex.props(u.rounded_xl, u.border, u.border_base_300, u.bg_base_200_50, u.p_3)} data-sx="space-y-2">
                      <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
                        <span {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.text_xs, u.font_semibold, u.text_base_content)}>
                          <Cloud {...stylex.props(u.w_3_5, u.h_3_5, u.text_success)} aria-hidden="true" />
                          Versi Server
                        </span>
                        <Badge variant="success" size="xs">
                          v{conflict.server_version}
                        </Badge>
                      </div>

                      <dl {...stylex.props(u.text_xs)} data-sx="space-y-1">
                        {serverFields.map((row) => (
                          <div key={row.label} {...stylex.props(u.flex, u.justify_between, u.gap_2)}>
                            <dt {...stylex.props(u.text_base_content_65)}>{row.label}</dt>
                            <dd {...stylex.props(u.font_medium, u.text_base_content, u.text_right)}>{row.value}</dd>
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
