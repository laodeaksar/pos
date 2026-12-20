import * as stylex from '@stylexjs/stylex';
import { ArrowUpDown, History, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, MoneyText, StockBadge, columnHelperFor } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { u } from '@/styles/utilities';

export interface ProductColumnsDeps {
  categoryNameById: Map<string, string>;
  canManageProducts: boolean;
  canAdjustStock: boolean;
  onAdjustStock: (product: ProductRecord) => void;
  onShowHistory: (product: ProductRecord) => void;
  onEdit: (product: ProductRecord) => void;
  onDelete: (product: ProductRecord) => void;
}

const columnHelper = columnHelperFor<ProductRecord>();

export function createProductColumns(deps: ProductColumnsDeps) {
  return columnHelper.columns([
    columnHelper.accessor('name', {
      header: 'Produk',
      sortFn: 'text',
      sortDescFirst: false,
      meta: { maxWidth: 320 },
      cell: ({ row }) => {
        const p = row.original;
        const skuLine = p.barcode ? `${p.sku} · ${p.barcode}` : p.sku;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <div {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.gap_2, u.min_w_0)}>
              <span title={p.name} {...stylex.props(u.font_semibold, u.text_base_content, u.truncate)}>
                {p.name}
              </span>
              {!p.is_active && (
                <Badge variant="ghost" size="xs">
                  Nonaktif
                </Badge>
              )}
            </div>
            <p title={skuLine} {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money, u.truncate)}>
              {skuLine}
            </p>
          </div>
        );
      },
    }),
    columnHelper.accessor(
      (p) => (p.category_id ? deps.categoryNameById.get(p.category_id) ?? '-' : '-'),
      {
        id: 'category',
        header: 'Kategori',
        enableSorting: false,
        meta: { maxWidth: 180 },
        cell: ({ getValue }) => (
          <span title={getValue()} {...stylex.props(u.block, u.text_sm, u.text_base_content_75, u.truncate)}>
            {getValue()}
          </span>
        ),
      },
    ),
    columnHelper.accessor('price', {
      header: 'Harga Jual',
      sortFn: 'basic',
      sortDescFirst: false,
      meta: { align: 'right' },
      cell: ({ row }) => <MoneyText amount={row.original.price} className={[u.font_semibold]} />,
    }),
    columnHelper.accessor('stock_on_hand', {
      header: 'Stok',
      sortFn: 'basic',
      sortDescFirst: false,
      meta: { align: 'center' },
      cell: ({ row }) => (
        <StockBadge stock={row.original.stock_on_hand} lowStockThreshold={row.original.low_stock_threshold} />
      ),
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Aksi',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const p = row.original;
        return (
          <div {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.justify_end, u.gap_1)}>
            {deps.canAdjustStock && (
              <Button
                size="xs"
                variant="outline"
                leftIcon={<ArrowUpDown {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={() => deps.onAdjustStock(p)}
              >
                Stok
              </Button>
            )}
            <IconButton
              size="sm"
              label={`Riwayat stok ${p.name}`}
              onClick={() => deps.onShowHistory(p)}
              icon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            />
            {deps.canManageProducts && (
              <>
                <IconButton
                  size="sm"
                  label={`Ubah produk ${p.name}`}
                  onClick={() => deps.onEdit(p)}
                  icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                />
                <IconButton
                  size="sm"
                  label={`Hapus produk ${p.name}`}
                  className={[u.text_error, u.hover_bg_error_10]}
                  onClick={() => deps.onDelete(p)}
                  icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                />
              </>
            )}
          </div>
        );
      },
    }),
  ]);
}
