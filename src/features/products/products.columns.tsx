import * as stylex from '@stylexjs/stylex';
import { Pencil, Percent, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, MoneyText, StockBadge, columnHelperFor } from '@/components/ui';
import { formatRupiah } from '@/lib/format';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import type { ProductRecord } from '@/lib/db/schema';
import { resolvePackDiscountedPricing } from '@/lib/pack';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';

const styles = stylex.create({
  titleButton: {
    appearance: 'none',
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
    margin: 0,
    font: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
    maxWidth: '100%',
    color: {
      default: colors.baseContent,
      ':hover': colors.primary,
    },
    textDecoration: {
      default: 'none',
      ':hover': 'underline',
    },
    textUnderlineOffset: '2px',
  },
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
  wholesaleEnabled?: boolean;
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
              <button
                type="button"
                onClick={() => deps.onShowHistory(p)}
                aria-label={`Riwayat stok ${p.name}`}
                title={`${p.name} — klik untuk lihat riwayat stok`}
                {...stylex.props(styles.titleButton, u.font_semibold, u.truncate)}
              >
                {p.name}
              </button>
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
        const packPricing = resolvePackDiscountedPricing(p);
        const wholesaleEval = deps.wholesaleEnabled ? evaluateProductWholesaleConfig(p) : null;
        const containerLabel = packContainerLabel(productBaseUnit(p));
        const containerLower = containerLabel.toLowerCase();
        const hasDiscountLine =
          packPricing.hasPack &&
          packPricing.discountPercent > 0 &&
          packPricing.originalPackPrice != null &&
          packPricing.finalPackPrice != null;
        const hasWholesaleLine = Boolean(wholesaleEval?.configured);
        if (hasDiscountLine || hasWholesaleLine) {
          return (
            <div {...stylex.props(u.flex, u.flex_col, u.items_end)}>
              <MoneyText amount={p.price} className={[u.font_semibold, u.text_base_content]} />
              {hasDiscountLine &&
                packPricing.originalPackPrice != null &&
                packPricing.finalPackPrice != null && (
                  <div {...stylex.props(u.inline_flex, u.flex_nowrap, u.items_baseline, u.justify_end, u.gap_1)}>
                    <span {...stylex.props(u.text_xs, u.text_base_content_60)}>{containerLabel}</span>
                    <MoneyText
                      amount={packPricing.originalPackPrice}
                      className={[u.text_xs, u.text_base_content_55, styles.originalPriceStrike]}
                    />
                    <MoneyText
                      amount={packPricing.finalPackPrice}
                      className={[u.text_xs, u.font_semibold, u.text_primary]}
                    />
                  </div>
                )}
              {wholesaleEval?.configured && wholesaleEval.blockedByPurchaseCost && (
                <span
                  title={`Harga grosir ${formatRupiah(wholesaleEval.wholesalePrice!)} ≤ harga beli per ${containerLower} ${formatRupiah(wholesaleEval.packPurchaseCost!)}`}
                  {...stylex.props(u.text_xs, u.font_medium, u.text_warning, u.whitespace_nowrap)}
                >
                  Grosir nonaktif (≤ modal)
                </span>
              )}
              {wholesaleEval?.isActive &&
                wholesaleEval.wholesaleMinQty != null &&
                wholesaleEval.wholesalePrice != null && (
                  <span
                    title={`Grosir otomatis mulai ${wholesaleEval.wholesaleMinQty} ${containerLower}: ${formatRupiah(wholesaleEval.wholesalePrice)}/${containerLower}`}
                    {...stylex.props(u.text_xs, u.text_base_content_65, u.whitespace_nowrap)}
                  >
                    Grosir ≥ {wholesaleEval.wholesaleMinQty} {containerLower} ·{' '}
                    <MoneyText amount={wholesaleEval.wholesalePrice} className={[u.font_medium]} />
                  </span>
                )}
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
            unit={productBaseUnit(p)}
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
        const packPricing = resolvePackDiscountedPricing(p);
        const containerLabel = packContainerLabel(productBaseUnit(p));
        const containerLabelLower = containerLabel.toLowerCase();
        return (
          <div {...stylex.props(u.flex, u.flex_nowrap, u.items_center, u.justify_end, u.gap_1)}>
            {deps.canManageProducts && (
              <>
                {packPricing.discountPercent > 0 ? (
                  <Button
                    size="xs"
                    variant="outline"
                    className={[styles.activeDiscountBtn]}
                    onClick={() => deps.onEditDiscount(p)}
                    aria-label={`Ubah diskon ${containerLabelLower} ${p.name} (${packPricing.discountPercent}%)`}
                    title={`Diskon ${containerLabelLower} ${packPricing.discountPercent}% — klik untuk ubah`}
                  >
                    {packPricing.discountPercent}%
                  </Button>
                ) : (
                  <IconButton
                    size="sm"
                    label={
                      packPricing.hasPack
                        ? `Atur diskon ${containerLabelLower} ${p.name}`
                        : `Atur Isi per ${containerLabel} (> 1) untuk memberi diskon ${containerLabelLower} pada ${p.name}`
                    }
                    disabled={!packPricing.hasPack}
                    onClick={() => deps.onEditDiscount(p)}
                    icon={<Percent {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                )}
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
