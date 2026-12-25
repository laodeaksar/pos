import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useMemo } from 'react';
import { Users } from 'lucide-react';
import { Badge, EmptyState } from '@/components/ui';
import type { AuditLogRecord, UserCacheRecord } from '@/lib/db/schema';
import { formatDateTimeId } from '@/lib/format';

function formatAuditActionLabel(action: AuditLogRecord['action']): string {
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
    default:
      return action;
  }
}

export interface AuditLogTabProps {
  auditLogs: AuditLogRecord[];
  users: UserCacheRecord[];
}

export function AuditLogTab({ auditLogs, users }: AuditLogTabProps) {
  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of users) {
      map.set(account.id, account.name);
    }
    return map;
  }, [users]);

  return (
    <div data-sx="space-y-3">
      {auditLogs.length === 0 ? (
        <EmptyState
          icon={<Users {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
          title="Belum ada catatan audit"
          description="Tindakan penting seperti diskon, override stok, perubahan harga, refund, dan perubahan pengaturan akan tercatat otomatis di sini."
        />
      ) : (
        <div
          {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100)}
          data-sx="divide-y divide-base-300"
        >
          {auditLogs.map((log) => (
            <div
              key={log.id}
              {...stylex.props(
                u.px_4,
                u.py_3,
                u.flex,
                u.flex_col,
                u.sm_flex_row,
                u.sm_items_center,
                u.sm_justify_between,
                u.gap_1_5,
                u.combo_flex_col_sm_flex_row,
              )}
            >
              <div {...stylex.props(u.min_w_0)} data-sx="space-y-0.5">
                <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2)}>
                  <Badge variant="neutral" size="xs">
                    {formatAuditActionLabel(log.action)}
                  </Badge>
                  <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    oleh {userNameById.get(log.actor_id) ?? 'Admin'}
                  </span>
                </div>
                <p {...stylex.props(u.text_sm, u.text_base_content)}>{log.reason}</p>
              </div>
              <span {...stylex.props(u.text_xs, u.font_money, u.text_base_content_60, u.shrink_0)}>
                {formatDateTimeId(log.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
