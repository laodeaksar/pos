import * as stylex from '@stylexjs/stylex';
import { Badge, columnHelperFor } from '@/components/ui';
import type { AuditLogRecord } from '@/lib/db/schema';
import { formatDateTimeId } from '@/lib/format';
import { u } from '@/styles/utilities';

export function formatAuditActionLabel(action: AuditLogRecord['action']): string {
  switch (action) {
    case 'discount_applied':
      return 'Diskon Diterapkan';
    case 'stock_override':
      return 'Override Stok';
    case 'manual_stock_adjustment':
      return 'Penyesuaian Stok';
    case 'price_changed':
      return 'Perubahan Harga';
    case 'refund':
      return 'Refund Transaksi';
    case 'backup_restored':
      return 'Pemulihan Cadangan';
    case 'conflict_resolved':
      return 'Resolusi Konflik';
    case 'settings_updated':
      return 'Pengaturan Toko';
    case 'user_updated':
      return 'Data Pengguna';
    case 'pin_changed':
      return 'Perubahan PIN';
    case 'login_success':
      return 'Masuk Sesi';
    case 'logout':
      return 'Keluar Sesi';
    case 'credit_recorded':
      return 'Utang Dicatat';
    case 'credit_payment':
      return 'Cicilan Utang';
    case 'credit_corrected':
      return 'Koreksi Utang';
    case 'credit_deleted':
      return 'Utang Dihapus';
    case 'supplier_purchase_recorded':
      return 'Pembelian Supplier';
    case 'supplier_payment':
      return 'Pembayaran Utang Supplier';
    case 'shift_opened':
      return 'Shift Dibuka';
    case 'shift_closed':
      return 'Shift Ditutup';
    case 'member_created':
      return 'Member Ditambahkan';
    case 'member_updated':
      return 'Data Member Diubah';
    case 'member_deleted':
      return 'Member Dihapus';
    case 'member_points_adjusted':
      return 'Penyesuaian Poin Member';
    case 'journal_created':
      return 'Jurnal Manual Dibuat';
    case 'journal_reversed':
      return 'Jurnal Manual Dibatalkan';
    case 'product_csv_imported':
      return 'Impor Produk CSV';
    case 'stock_opname_completed':
      return 'Stok Opname Selesai';
    case 'stock_opname_cancelled':
      return 'Stok Opname Dibatalkan';
    case 'cash_drawer_movement_recorded':
      return 'Kas Masuk/Keluar Laci';
    case 'expense_recorded':
      return 'Pengeluaran Dicatat';
    case 'expense_updated':
      return 'Pengeluaran Diubah';
    case 'expense_deleted':
      return 'Pengeluaran Dihapus';
    case 'supplier_return_recorded':
      return 'Retur Barang Supplier';
    case 'product_expiry_updated':
      return 'Tanggal Kedaluwarsa';
    case 'product_wholesale_updated':
      return 'Harga Grosir Diubah';
    case 'product_sale_mode_updated':
      return 'Mode Penjualan Diubah';
    default:
      return action;
  }
}

export interface AuditLogColumnOptions {
  userNameById: Map<string, string>;
}

const auditHelper = columnHelperFor<AuditLogRecord>();

export function createAuditLogColumns({ userNameById }: AuditLogColumnOptions) {
  return auditHelper.columns([
    auditHelper.accessor('created_at', {
      header: 'Waktu',
      sortFn: 'datetime',
      cell: ({ row }) => (
        <span {...stylex.props(u.text_xs, u.font_money, u.tabular_nums, u.text_base_content_70, u.whitespace_nowrap)}>
          {formatDateTimeId(row.original.created_at)}
        </span>
      ),
    }),
    auditHelper.accessor((log) => formatAuditActionLabel(log.action), {
      id: 'action',
      header: 'Aktivitas',
      sortFn: 'text',
      cell: ({ row }) => (
        <Badge variant="neutral" size="xs">
          {formatAuditActionLabel(row.original.action)}
        </Badge>
      ),
    }),
    auditHelper.accessor((log) => userNameById.get(log.actor_id) ?? 'Admin', {
      id: 'actor',
      header: 'Pelaku',
      sortFn: 'text',
      meta: { maxWidth: 180 },
      cell: ({ row }) => {
        const actorName = userNameById.get(row.original.actor_id) ?? 'Admin';
        return (
          <span
            title={actorName}
            {...stylex.props(u.block, u.text_sm, u.font_medium, u.text_base_content, u.truncate)}
          >
            {actorName}
          </span>
        );
      },
    }),
    auditHelper.accessor('reason', {
      header: 'Rincian',
      sortFn: 'text',
      meta: { maxWidth: 380 },
      cell: ({ row }) => (
        <span
          title={row.original.reason}
          {...stylex.props(u.block, u.text_sm, u.text_base_content, u.truncate)}
        >
          {row.original.reason}
        </span>
      ),
    }),
  ]);
}
