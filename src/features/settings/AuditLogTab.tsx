import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useMemo, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Badge, Button, Card, DataTable, EmptyState, SearchInput, Select } from '@/components/ui';
import type { AuditLogRecord, UserCacheRecord } from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { createAuditLogColumns, formatAuditActionLabel } from './audit-log.columns';

export interface AuditLogTabProps {
  auditLogs: AuditLogRecord[];
  users: UserCacheRecord[];
}

const MOBILE_PAGE_SIZE = 20;

export function AuditLogTab({ auditLogs, users }: AuditLogTabProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [mobileLimit, setMobileLimit] = useState(MOBILE_PAGE_SIZE);

  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of users) {
      map.set(account.id, account.name);
    }
    return map;
  }, [users]);

  const actionOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const log of auditLogs) unique.add(log.action);
    const items = [...unique]
      .map((action) => ({ value: action, label: formatAuditActionLabel(action as AuditLogRecord['action']) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    return [{ value: 'all', label: 'Semua Aktivitas' }, ...items];
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (!q) return true;
      const actorName = (userNameById.get(log.actor_id) ?? 'Admin').toLowerCase();
      const actionLabel = formatAuditActionLabel(log.action).toLowerCase();
      return (
        log.reason.toLowerCase().includes(q) ||
        actorName.includes(q) ||
        actionLabel.includes(q) ||
        log.action.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, actionFilter, search, userNameById]);

  const auditColumns = useMemo(
    () => createAuditLogColumns({ userNameById }),
    [userNameById],
  );

  const emptyState = (
    <EmptyState
      icon={<ClipboardList {...stylex.props(u.size_6)} aria-hidden="true" />}
      title={auditLogs.length === 0 ? 'Belum ada catatan audit' : 'Tidak ada catatan yang cocok'}
      description={
        auditLogs.length === 0
          ? 'Tindakan penting seperti diskon, override stok, perubahan harga, refund, dan perubahan pengaturan akan tercatat otomatis di sini.'
          : 'Coba ubah kata kunci pencarian atau pilih aktivitas lain.'
      }
    />
  );

  const visibleMobileLogs = filteredLogs.slice(0, mobileLimit);

  return (
    <Card
      title={`Riwayat Audit (${formatNumberId(filteredLogs.length)}${filteredLogs.length !== auditLogs.length ? ` / ${formatNumberId(auditLogs.length)}` : ''})`}
      subtitle="Catatan aktivitas sensitif di perangkat ini (hingga 200 aktivitas terbaru). Riwayat bersifat hanya baca."
    >
      {auditLogs.length === 0 ? (
        emptyState
      ) : (
        <div data-sx="space-y-4">
          <div {...stylex.props(u.flex, u.flex_col, u.gap_3, u.sm_flex_row, u.sm_items_center, u.combo_flex_col_sm_flex_row_items_stretch_sm_items_center)}>
            <div {...stylex.props(u.flex_1, u.min_w_0)}>
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setMobileLimit(MOBILE_PAGE_SIZE);
                }}
                placeholder="Cari rincian, pelaku, atau aktivitas"
                ariaLabel="Cari riwayat audit"
              />
            </div>
            <div {...stylex.props(u.w_full, u.sm_max_w_sm)}>
              <Select
                aria-label="Filter aktivitas audit"
                value={actionFilter}
                onChange={(event) => {
                  setActionFilter(event.target.value);
                  setMobileLimit(MOBILE_PAGE_SIZE);
                }}
                options={actionOptions}
              />
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            emptyState
          ) : (
            <>
              {/* Tabel Desktop */}
              <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
                <DataTable
                  resetPageKey={`${search}|${actionFilter}`}
                  caption="Riwayat aktivitas audit lokal"
                  rows={filteredLogs}
                  rowKey={(log) => log.id}
                  pageSize={15}
                  emptyState={emptyState}
                  columns={auditColumns}
                />
              </div>

              {/* Kartu Mobile */}
              <div {...stylex.props(u.md_hidden)} data-sx="space-y-3">
                <div
                  {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100)}
                  data-sx="divide-y divide-base-300"
                >
                  {visibleMobileLogs.map((log) => (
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
                {filteredLogs.length > mobileLimit && (
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => setMobileLimit((prev) => prev + MOBILE_PAGE_SIZE)}
                  >
                    Tampilkan lebih banyak ({formatNumberId(filteredLogs.length - mobileLimit)} lagi)
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
