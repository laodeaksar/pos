import * as stylex from '@stylexjs/stylex';
import { Eye, Printer, RotateCcw } from 'lucide-react';
import { Badge, IconButton, MoneyText, columnHelperFor } from '@/components/ui';
import type { TransactionRecord, TransactionStatus } from '@/lib/db/schema';
import {
  formatDateTimeId,
  formatPaymentMethodLabel,
  formatSyncStatusLabel,
  formatTimeOnlyId,
  formatTransactionStatusLabel,
} from '@/lib/format';
import { u } from '@/styles/utilities';
import type { EnrichedTransactionRow } from './TransactionsPage';

export interface TransactionColumnsDeps {
  dateScope: 'day' | 'all';
  canRefund: boolean;
  onShowDetail: (transactionId: string) => void;
  onOpenReceipt: (transactionId: string) => void;
  onRefund: (transactionId: string) => void;
}

function getStatusBadgeVariant(status: TransactionStatus) {
  if (status === 'completed') return 'success' as const;
  if (status === 'partially_refunded') return 'warning' as const;
  return 'error' as const;
}

function getSyncBadgeVariant(status: TransactionRecord['sync_status']) {
  if (status === 'synced') return 'success' as const;
  if (status === 'failed') return 'error' as const;
  return 'warning' as const;
}

const columnHelper = columnHelperFor<EnrichedTransactionRow>();

export function createTransactionColumns(deps: TransactionColumnsDeps) {
  return columnHelper.columns([
    columnHelper.accessor((row) => row.transaction.created_at, {
      id: 'receipt',
      header: 'Nomor Struk & Waktu',
      sortFn: 'datetime',
      sortDescFirst: false,
      meta: { maxWidth: 280 },
      cell: ({ row }) => {
        const tx = row.original.transaction;
        const timeLine = `${
          deps.dateScope === 'day' ? formatTimeOnlyId(tx.created_at) : formatDateTimeId(tx.created_at)
        } · ${row.original.itemUnits} item`;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={tx.receipt_number}
              {...stylex.props(u.font_semibold, u.font_money, u.text_base_content, u.truncate)}
            >
              {tx.receipt_number}
            </p>
            <p title={timeLine} {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
              {timeLine}
            </p>
          </div>
        );
      },
    }),
    columnHelper.accessor((row) => row.transaction.payment_method, {
      id: 'payment',
      header: 'Pembayaran',
      enableSorting: false,
      meta: { maxWidth: 200 },
      cell: ({ row }) => {
        const tx = row.original.transaction;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <span
              title={formatPaymentMethodLabel(tx.payment_method)}
              {...stylex.props(u.block, u.text_sm, u.text_base_content, u.truncate)}
            >
              {formatPaymentMethodLabel(tx.payment_method)}
            </span>
            {tx.payment_reference && (
              <p
                title={`Ref: ${tx.payment_reference}`}
                {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money, u.truncate)}
              >
                Ref: {tx.payment_reference}
              </p>
            )}
          </div>
        );
      },
    }),
    columnHelper.accessor((row) => row.transaction.status, {
      id: 'status',
      header: 'Status',
      enableSorting: false,
      cell: ({ row }) => (
        <div {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.gap_1_5)}>
          <Badge variant={getStatusBadgeVariant(row.original.transaction.status)} size="xs">
            {formatTransactionStatusLabel(row.original.transaction.status)}
          </Badge>
          <Badge variant={getSyncBadgeVariant(row.original.transaction.sync_status)} size="xs">
            {formatSyncStatusLabel(row.original.transaction.sync_status)}
          </Badge>
        </div>
      ),
    }),
    columnHelper.accessor('netTotal', {
      header: 'Total',
      sortFn: 'basic',
      sortDescFirst: false,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          <MoneyText amount={row.original.netTotal} className={[u.font_bold, u.text_base_content]} />
          {row.original.refundTotal > 0 && (
            <p {...stylex.props(u.text_11px, u.text_error, u.font_money, u.whitespace_nowrap)}>
              Refund -<MoneyText amount={row.original.refundTotal} />
            </p>
          )}
        </div>
      ),
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Aksi',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const tx = row.original.transaction;
        return (
          <div
            {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.justify_end, u.gap_1)}
            onClick={(e) => e.stopPropagation()}
          >
            <IconButton
              size="sm"
              label={`Lihat detail ${tx.receipt_number}`}
              onClick={() => deps.onShowDetail(tx.id)}
              icon={<Eye {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            />
            <IconButton
              size="sm"
              label={`Lihat struk ${tx.receipt_number}`}
              onClick={() => deps.onOpenReceipt(tx.id)}
              icon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            />
            {deps.canRefund && tx.status !== 'refunded' && (
              <IconButton
                size="sm"
                label={`Refund ${tx.receipt_number}`}
                className={[u.text_error, u.hover_bg_error_10]}
                onClick={() => deps.onRefund(tx.id)}
                icon={<RotateCcw {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              />
            )}
          </div>
        );
      },
    }),
  ]);
}
