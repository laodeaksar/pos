import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useMemo } from 'react';
import { ClipboardList } from 'lucide-react';
import { Badge, Card, DataTable, EmptyState } from '@/components/ui';
import type { AuditLogRecord, UserCacheRecord } from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { createAuditLogColumns, formatAuditActionLabel } from './audit-log.columns';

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

  const auditColumns = useMemo(
    () => createAuditLogColumns({ userNameById }),
    [userNameById],
  );

  const emptyState = (
    <EmptyState
      icon={<ClipboardList {...stylex.props(u.size_6)} aria-hidden="true" />}
      title="Belum ada catatan audit"
      description="Tindakan penting seperti diskon, override stok, perubahan harga, refund, dan perubahan pengaturan akan tercatat otomatis di sini."
    />
  );

  return (
    <Card
      title={`Riwayat Audit (${formatNumberId(auditLogs.length)})`}
      subtitle="Catatan aktivitas sensitif di perangkat ini. Riwayat bersifat hanya baca."
    >
      {auditLogs.length === 0 ? (
        emptyState
      ) : (
        <>
          {/* Tabel Desktop */}
          <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
            <DataTable
              caption="Riwayat aktivitas audit lokal"
              rows={auditLogs}
              rowKey={(log) => log.id}
              pageSize={15}
              emptyState={emptyState}
              columns={auditColumns}
            />
          </div>

          {/* Kartu Mobile */}
          <div
            {...stylex.props(u.md_hidden, u.rounded_box, u.border_default, u.bg_base_100)}
            data-sx="divide-y divide-base-300"
          >
            {auditLogs.map((log) => (
              <div
                key={log.id}
                {...stylex.props(
                  u.px_3_5,
                  u.py_3,
                  u.flex_col_box,
                  u.gap_1_5,
                )}
              >
                <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2)}>
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                    <Badge variant="neutral" size="xs">
                      {formatAuditActionLabel(log.action)}
                    </Badge>
                    <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      oleh {userNameById.get(log.actor_id) ?? 'Admin'}
                    </span>
                  </div>
                  <span {...stylex.props(u.text_xs, u.font_money, u.tabular_nums, u.text_base_content_60, u.shrink_0)}>
                    {formatDateTimeId(log.created_at)}
                  </span>
                </div>
                <p {...stylex.props(u.text_sm, u.text_base_content)}>{log.reason}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
