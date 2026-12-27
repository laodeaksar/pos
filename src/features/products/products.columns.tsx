import * as stylex from '@stylexjs/stylex';
import { History, Pencil, Percent, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, MoneyText, StockBadge, columnHelperFor } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { calculateProductDiscountedPrice } from '@/lib/money';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';

const styles = stylex.create({
  originalPriceStrike: {
    textDecoration: 'line-through',
  },
  activeDiscountBtn: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    color: colors.primary,
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
      ':hover': `color-mix(in oklab, ${colors.primary} 18%, transparent)`,
    },
  },
});

export interface ProductColumnsDeps {
  categoryNameById: Map<string, string>;
  canManageProducts: boolean;
  canAdjustStock: boolean;
  onAdjustStock: (product: ProductRecord) => void;
  onEditDiscount: (product: ProductRecord) => void;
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
      cell: ({ row }) => {
        const p = row.original;
        const pricing = calculateProductDiscountedPrice(p.price, p.discount_percent);
        if (pricing.discountPercent > 0) {
          return (
            <div {...stylex.props(u.inline_flex, u.flex_nowrap, u.items_baseline, u.justify_end, u.gap_1_5)}>
              <MoneyText
                amount={pricing.originalPrice}
                className={[u.text_xs, u.text_base_content_55, styles.originalPriceStrike]}
              />
              <MoneyText amount={pricing.finalPrice} className={[u.font_semibold, u.text_base_content]} />
            </div>
          );
        }
        return <MoneyText amount={p.price} className={[u.font_semibold]} />;
      },
    }),
    columnHelper.accessor('stock_on_hand', {
      header: 'Stok',
      sortFn: 'basic',
      sortDescFirst: false,
      meta: { align: 'center' },
      cell: ({ row }) => {
        const p = row.original;
        return (
          <StockBadge
            stock={p.stock_on_hand}
            lowStockThreshold={p.low_stock_threshold}
            onClick={deps.canAdjustStock ? () => deps.onAdjustStock(p) : undefined}
            ariaLabel={`Sesuaikan stok ${p.name}`}
          />
        );
      },
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Aksi',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const p = row.original;
        const activeDiscount =
          p.discount_percent != null && p.discount_percent > 0 ? p.discount_percent : 0;
        return (
          <div {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.justify_end, u.gap_1)}>
            {deps.canManageProducts && (
              <Button
                size="xs"
                variant="outline"
                leftIcon={<Percent {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                className={activeDiscount > 0 ? [styles.activeDiscountBtn] : undefined}
                onClick={() => deps.onEditDiscount(p)}
              >
                {activeDiscount > 0 ? `Diskon ${activeDiscount}%` : 'Tambah Diskon'}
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
                  className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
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
