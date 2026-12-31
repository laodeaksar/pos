import * as stylex from '@stylexjs/stylex';
import { History, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, MoneyText, columnHelperFor } from '@/components/ui';
import type { SupplierPurchaseRecord, SupplierRecord } from '@/lib/db/schema';
import { dueStatusLabel, evaluateDueStatus, formatDueDateId } from '@/lib/due-date';
import { formatDateOnlyId } from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { formatSupplierPurchaseStatusLabel } from '@/lib/supplier-purchases';
import { u } from '@/styles/utilities';

function statusBadgeVariant(status: SupplierPurchaseRecord['status']) {
  if (status === 'settled') return 'success' as const;
  if (status === 'partially_paid') return 'warning' as const;
  return 'error' as const;
}

export interface SupplierRow {
  supplier: SupplierRecord;
  outstandingTotal: number;
  purchaseCount: number;
  totalPurchased: number;
}

export interface SupplierColumnsActions {
  onShowDetail?: (supplier: SupplierRecord) => void;
  onEdit: (supplier: SupplierRecord) => void;
  onDelete: (supplier: SupplierRecord) => void;
}

const supplierHelper = columnHelperFor<SupplierRow>();

export function createSupplierColumns({
  onShowDetail,
  onEdit,
  onDelete,
}: SupplierColumnsActions) {
  return supplierHelper.columns([
    supplierHelper.accessor((row) => row.supplier.name, {
      id: 'name',
      header: 'Supplier',
      sortFn: 'text',
      meta: { maxWidth: 280 },
      cell: ({ row }) => {
        const { supplier } = row.original;
        const contactParts = [formatPhoneDisplay(supplier.phone, 'Tanpa telepon')];
        if (supplier.address) contactParts.push(supplier.address);
        const contactText = contactParts.join(' · ');
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={supplier.name}
              {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}
            >
              {supplier.name}
            </p>
            <p
              title={contactText}
              {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}
            >
              {contactText}
            </p>
          </div>
        );
      },
    }),
    supplierHelper.accessor('outstandingTotal', {
      header: 'Utang Aktif',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const amount = row.original.outstandingTotal;
        return (
          <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
            {amount > 0 ? (
              <MoneyText amount={amount} className={[u.text_sm, u.font_bold, u.text_warning]} />
            ) : (
              <span {...stylex.props(u.text_xs, u.text_base_content_60)}>Tidak ada utang</span>
            )}
          </div>
        );
      },
    }),
    supplierHelper.accessor((row) => (row.supplier.is_active ? 'Aktif' : 'Nonaktif'), {
      id: 'status',
      header: 'Status',
      sortFn: 'text',
      cell: ({ row }) => (
        <Badge variant={row.original.supplier.is_active ? 'success' : 'warning'} size="xs">
          {row.original.supplier.is_active ? 'Aktif' : 'Nonaktif'}
        </Badge>
      ),
    }),
    supplierHelper.display({
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const { supplier } = row.original;
        return (
          <div {...stylex.props(u.inline_flex_center_y, u.justify_end, u.gap_1)}>
            {onShowDetail && (
              <IconButton
                size="sm"
                variant="ghost"
                label={`Detail supplier ${supplier.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onShowDetail(supplier);
                }}
                icon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
              />
            )}
            <IconButton
              size="sm"
              variant="ghost"
              label={`Ubah supplier ${supplier.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(supplier);
              }}
              icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
            />
            <IconButton
              size="sm"
              variant="ghost"
              className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
              label={`Hapus supplier ${supplier.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(supplier);
              }}
              icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
            />
          </div>
        );
      },
    }),
  ]);
}

export interface SupplierPurchaseColumnsActions {
  onShowDetail: (purchase: SupplierPurchaseRecord) => void;
  onStartPayment: (purchase: SupplierPurchaseRecord) => void;
}

const purchaseHelper = columnHelperFor<SupplierPurchaseRecord>();

export function createSupplierPurchaseColumns({
  onShowDetail,
  onStartPayment,
}: SupplierPurchaseColumnsActions) {
  return purchaseHelper.columns([
    purchaseHelper.accessor('purchase_date', {
      header: 'Tanggal',
      sortFn: 'text',
      cell: ({ row }) => (
        <span {...stylex.props(u.text_xs, u.font_money, u.tabular_nums, u.text_base_content_75, u.whitespace_nowrap)}>
          {formatDateOnlyId(row.original.purchase_date)}
        </span>
      ),
    }),
    purchaseHelper.accessor('supplier_name_snapshot', {
      header: 'Supplier',
      sortFn: 'text',
      meta: { maxWidth: 220 },
      cell: ({ row }) => {
        const purchase = row.original;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={purchase.supplier_name_snapshot}
              {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}
            >
              {purchase.supplier_name_snapshot}
            </p>
            {purchase.note && (
              <p
                title={purchase.note}
                {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}
              >
                {purchase.note}
              </p>
            )}
          </div>
        );
      },
    }),
    purchaseHelper.accessor('total_amount', {
      header: 'Total',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          <MoneyText amount={row.original.total_amount} className={[u.text_sm, u.font_medium]} />
        </div>
      ),
    }),
    purchaseHelper.accessor('outstanding_amount', {
      header: 'Sisa Utang',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const amount = row.original.outstanding_amount;
        return (
          <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
            <MoneyText
              amount={amount}
              className={[u.text_sm, u.font_bold, amount > 0 ? u.text_warning : u.text_success]}
            />
          </div>
        );
      },
    }),
    purchaseHelper.accessor('status', {
      header: 'Status',
      sortFn: 'text',
      cell: ({ row }) => {
        const purchase = row.original;
        const due = evaluateDueStatus({
          dueDate: purchase.due_date,
          outstandingAmount: purchase.outstanding_amount,
        });
        return (
          <div {...stylex.props(u.inline_flex_center_y, u.gap_1_5, u.whitespace_nowrap)}>
            <Badge variant={statusBadgeVariant(purchase.status)} size="xs">
              {formatSupplierPurchaseStatusLabel(purchase.status)}
            </Badge>
            {(due.status === 'overdue' || due.status === 'due_soon') && (
              <Badge variant={due.status === 'overdue' ? 'error' : 'warning'} size="xs">
                {dueStatusLabel(due.status, due.days)}
                {purchase.due_date ? ` · ${formatDueDateId(purchase.due_date)}` : ''}
              </Badge>
            )}
            {purchase.sync_status !== 'synced' && (
              <Badge variant="info" size="xs">
                Menunggu Sinkronisasi
              </Badge>
            )}
          </div>
        );
      },
    }),
    purchaseHelper.display({
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const purchase = row.original;
        return (
          <div {...stylex.props(u.inline_flex_center_y, u.justify_end, u.gap_1)}>
            <IconButton
              size="sm"
              variant="ghost"
              label={`Detail pembelian ${purchase.supplier_name_snapshot}`}
              onClick={(e) => {
                e.stopPropagation();
                onShowDetail(purchase);
              }}
              icon={<History {...stylex.props(u.size_4)} aria-hidden="true" />}
            />
            {purchase.outstanding_amount > 0 && (
              <Button
                size="xs"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartPayment(purchase);
                }}
              >
                Bayar
              </Button>
            )}
          </div>
        );
      },
    }),
  ]);
}
