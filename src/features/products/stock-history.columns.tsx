import * as stylex from '@stylexjs/stylex';
import { Badge, columnHelperFor } from '@/components/ui';
import type { StockMovementRecord } from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId, formatStockReasonLabel } from '@/lib/format';
import { u } from '@/styles/utilities';

const columnHelper = columnHelperFor<StockMovementRecord>();

export const stockHistoryColumns = columnHelper.columns([
  columnHelper.accessor('created_at', {
    header: 'Waktu',
    sortFn: 'datetime',
      sortDescFirst: false,
    cell: ({ row }) => (
      <span {...stylex.props(u.text_xs, u.whitespace_nowrap)}>{formatDateTimeId(row.original.created_at)}</span>
    ),
  }),
  columnHelper.accessor('reason', {
    header: 'Jenis',
    enableSorting: false,
    meta: { maxWidth: 180 },
    cell: ({ row }) => (
      <span
        title={formatStockReasonLabel(row.original.reason)}
        {...stylex.props(u.block, u.text_xs, u.font_medium, u.truncate)}
      >
        {formatStockReasonLabel(row.original.reason)}
      </span>
    ),
  }),
  columnHelper.accessor('delta', {
    header: 'Perubahan',
    enableSorting: false,
    meta: { align: 'right' },
    cell: ({ row }) => (
      <span
        {...stylex.props(
          u.font_money,
          u.tabular_nums,
          u.font_semibold,
          u.whitespace_nowrap,
          row.original.delta >= 0 && u.text_success,
          !(row.original.delta >= 0) && u.text_error,
        )}
      >
        {row.original.delta > 0 ? `+${formatNumberId(row.original.delta)}` : formatNumberId(row.original.delta)}
      </span>
    ),
  }),
  columnHelper.accessor('balance_after', {
    header: 'Stok Akhir',
    enableSorting: false,
    meta: { align: 'right' },
    cell: ({ row }) => (
      <span {...stylex.props(u.font_money, u.tabular_nums, u.font_semibold, u.whitespace_nowrap)}>
        {formatNumberId(row.original.balance_after)}
      </span>
    ),
  }),
  columnHelper.accessor('note', {
    header: 'Catatan',
    enableSorting: false,
    meta: { maxWidth: 240 },
    cell: ({ row }) => (
      <span
        title={row.original.note ?? '-'}
        {...stylex.props(u.block, u.text_xs, u.text_base_content_75, u.truncate)}
      >
        {row.original.note ?? '-'}
      </span>
    ),
  }),
  columnHelper.accessor('sync_status', {
    header: 'Sinkron',
    enableSorting: false,
    meta: { align: 'center' },
    cell: ({ row }) => (
      <Badge variant={row.original.sync_status === 'synced' ? 'success' : 'warning'} size="xs">
        {row.original.sync_status === 'synced' ? 'Tersinkron' : 'Menunggu'}
      </Badge>
    ),
  }),
]);
