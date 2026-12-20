import * as stylex from '@stylexjs/stylex';
import { Printer } from 'lucide-react';
import { Badge, IconButton, MoneyText, columnHelperFor } from '@/components/ui';
import {
  formatPaymentMethodLabel,
  formatSyncStatusLabel,
  formatTimeOnlyId,
  formatTransactionStatusLabel,
} from '@/lib/format';
import { u } from '@/styles/utilities';
import type { DailyReportTransactionRow } from './reports.logic';

export interface ReportColumnsDeps {
  onOpenReceipt: (transactionId: string) => void;
}

const columnHelper = columnHelperFor<DailyReportTransactionRow>();

export function createReportColumns(deps: ReportColumnsDeps) {
  return columnHelper.columns([
    columnHelper.accessor((row) => row.transaction.created_at, {
      id: 'receipt',
      header: 'Nomor Struk',
      sortFn: 'datetime',
      sortDescFirst: false,
      meta: { maxWidth: 280 },
      cell: ({ row }) => {
        const tx = row.original.transaction;
        const timeLine = `${formatTimeOnlyId(tx.created_at)} · ${row.original.itemCount} item`;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={tx.receipt_number}
              {...stylex.props(u.font_semibold, u.font_money, u.text_base_content, u.truncate)}
            >
              {tx.receipt_number}
            </p>
            <p title={timeLine} {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}>
              {timeLine}
            </p>
          </div>
        );
      },
    }),
    columnHelper.accessor((row) => row.transaction.payment_method, {
      id: 'method',
      header: 'Pembayaran',
      enableSorting: false,
      meta: { maxWidth: 200 },
      cell: ({ row }) => (
        <span
          title={formatPaymentMethodLabel(row.original.transaction.payment_method)}
          {...stylex.props(u.block, u.text_sm, u.truncate)}
        >
          {formatPaymentMethodLabel(row.original.transaction.payment_method)}
        </span>
      ),
    }),
    columnHelper.accessor((row) => row.transaction.status, {
      id: 'status',
      header: 'Status',
      enableSorting: false,
      cell: ({ row }) => (
        <div {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.gap_1)}>
          <Badge
            variant={
              row.original.transaction.status === 'completed'
                ? 'success'
                : row.original.transaction.status === 'partially_refunded'
                  ? 'warning'
                  : 'error'
            }
            size="xs"
          >
            {formatTransactionStatusLabel(row.original.transaction.status)}
          </Badge>
          <Badge variant={row.original.transaction.sync_status === 'synced' ? 'success' : 'warning'} size="xs">
            {formatSyncStatusLabel(row.original.transaction.sync_status)}
          </Badge>
        </div>
      ),
    }),
    columnHelper.accessor('netTotal', {
      header: 'Total Bersih',
      sortFn: 'basic',
      sortDescFirst: false,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          <MoneyText amount={row.original.netTotal} className={[u.font_semibold]} />
          {row.original.refundTotal > 0 && (
            <p {...stylex.props(u.text_11px, u.text_error, u.font_money, u.whitespace_nowrap)}>
              Refund -<MoneyText amount={row.original.refundTotal} />
            </p>
          )}
        </div>
      ),
    }),
    columnHelper.display({
      id: 'receipt_btn',
      header: 'Struk',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <IconButton
          size="sm"
          label={`Lihat struk ${row.original.transaction.receipt_number}`}
          onClick={() => deps.onOpenReceipt(row.original.transaction.id)}
          icon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        />
      ),
    }),
  ]);
}
