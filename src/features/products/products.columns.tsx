import * as stylex from '@stylexjs/stylex';
import {
  Boxes,
  CalendarClock,
  MoreVertical,
  Pencil,
  Percent,
  ScanBarcode,
  Tag,
  Trash2,
} from 'lucide-react';
import { ActionMenu, Badge, IconButton, MoneyText, StockBadge, columnHelperFor } from '@/components/ui';
import { getExpiryStatus } from '@/lib/expiry';
import { formatDateOnlyId, formatRupiah } from '@/lib/format';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import type { ProductRecord } from '@/lib/db/schema';
import {
  formatProductSaleModeLabel,
  resolvePackDiscountedPricing,
  resolveProductSaleMode,
} from '@/lib/pack';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';
import { productListStyles as styles } from '@/styles/controls/table';
import { u } from '@/styles/utilities';

export interface ProductColumnsDeps {
  categoryNameById: Map<string, string>;
  canManageProducts: boolean;
  canAdjustStock: boolean;
  wholesaleEnabled?: boolean;
  expiryTrackingEnabled?: boolean;
  onAdjustStock: (product: ProductRecord) => void;
  onEditBarcode: (product: ProductRecord) => void;
  onEditUnitSale: (product: ProductRecord) => void;
  onEditDiscount: (product: ProductRecord) => void;
  onEditWholesale: (product: ProductRecord) => void;
  onEditExpiry: (product: ProductRecord) => void;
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
        const expiry = deps.expiryTrackingEnabled ? getExpiryStatus(p.expiry_date) : null;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <div {...stylex.props(u.flex_center_y, u.flex_nowrap, u.gap_2, u.min_w_0)}>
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
              {expiry && (expiry.state === 'expired' || expiry.state === 'expiring_soon') && (
                <Badge variant={expiry.state === 'expired' ? 'error' : 'warning'} size="xs">
                  {expiry.label}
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
        const baseUnit = productBaseUnit(p);
        const packPricing = resolvePackDiscountedPricing(p);
        const saleMode = resolveProductSaleMode(p);
        const isUnitOnly = saleMode === 'unit_only';
        const showModeBadge = packPricing.hasPack && saleMode !== 'both';
        const wholesaleEval =
          !isUnitOnly && deps.wholesaleEnabled ? evaluateProductWholesaleConfig(p) : null;
        const containerLabel = packContainerLabel(baseUnit);
        const containerLower = containerLabel.toLowerCase();
        const hasDiscountLine =
          !isUnitOnly &&
          packPricing.hasPack &&
          packPricing.discountPercent > 0 &&
          packPricing.originalPackPrice != null &&
          packPricing.finalPackPrice != null;
        const hasWholesaleLine = Boolean(wholesaleEval?.configured);
        if (hasDiscountLine || hasWholesaleLine || showModeBadge) {
          return (
            <div {...stylex.props(u.flex_col_box, u.items_end)}>
              <div {...stylex.props(u.inline_flex, u.flex_nowrap, u.items_center, u.gap_1_5)}>
                {showModeBadge && (
                  <Badge variant="ghost" size="xs">
                    {formatProductSaleModeLabel(saleMode, baseUnit)}
                  </Badge>
                )}
                <MoneyText amount={p.price} className={[u.font_semibold, u.text_base_content]} />
              </div>
              {hasDiscountLine &&
                packPricing.originalPackPrice != null &&
                packPricing.finalPackPrice != null && (
                  <div {...stylex.props(u.inline_flex, u.flex_nowrap, u.items_baseline, u.justify_end, u.gap_1)}>
                    <span {...stylex.props(u.text_xs, u.text_base_content_60)}>{containerLabel}</span>
                    <MoneyText
                      amount={packPricing.originalPackPrice}
                      className={[u.text_xs, u.text_base_content_55, u.line_through]}
                    />
                    <MoneyText
                      amount={packPricing.finalPackPrice}
                      className={[u.text_xs, u.font_semibold, u.text_primary]}
                    />
                    <Badge variant="primary" size="xs">
                      -{packPricing.discountPercent}%
                    </Badge>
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
        const baseUnit = productBaseUnit(p);
        const packPricing = resolvePackDiscountedPricing(p);
        const saleMode = resolveProductSaleMode(p);
        const wholesaleEval = deps.wholesaleEnabled ? evaluateProductWholesaleConfig(p) : null;
        const containerLabel = packContainerLabel(baseUnit);
        const barcodeBadge = p.barcode
          ? p.barcode.length > 14
            ? `${p.barcode.slice(0, 12)}…`
            : p.barcode
          : undefined;
        const unitSaleBadge = !packPricing.hasPack
          ? undefined
          : saleMode === 'both'
            ? `1 ${containerLabel} = ${packPricing.packSize}`
            : formatProductSaleModeLabel(saleMode, baseUnit);
        const wholesaleBadge =
          wholesaleEval?.configured &&
          wholesaleEval.wholesaleMinQty != null &&
          wholesaleEval.wholesalePrice != null
            ? `≥${wholesaleEval.wholesaleMinQty} · ${formatRupiah(wholesaleEval.wholesalePrice)}`
            : undefined;
        return (
          <div {...stylex.props(u.flex_center_y, u.flex_nowrap, u.justify_end, u.gap_1)}>
            {deps.canManageProducts && (
              <>
                <ActionMenu
                  variant="ghost"
                  size="sm"
                  menuWidth={288}
                  triggerLabel={`Menu aksi cepat ${p.name}`}
                  menuLabel={`Aksi cepat ${p.name}`}
                  triggerIcon={<MoreVertical {...stylex.props(u.size_4)} aria-hidden="true" />}
                  items={[
                    {
                      id: 'barcode',
                      label: 'Atur Barcode',
                      icon: <ScanBarcode {...stylex.props(u.size_4)} aria-hidden="true" />,
                      badge: barcodeBadge,
                      onSelect: () => deps.onEditBarcode(p),
                    },
                    {
                      id: 'unit-sale',
                      label: 'Penjualan Unit / Satuan',
                      icon: <Boxes {...stylex.props(u.size_4)} aria-hidden="true" />,
                      badge: unitSaleBadge,
                      onSelect: () => deps.onEditUnitSale(p),
                    },
                    {
                      id: 'discount',
                      label: `Atur Diskon ${containerLabel}`,
                      icon: <Percent {...stylex.props(u.size_4)} aria-hidden="true" />,
                      badge:
                        packPricing.discountPercent > 0
                          ? `${packPricing.discountPercent}%`
                          : undefined,
                      disabled: !packPricing.hasPack,
                      onSelect: () => deps.onEditDiscount(p),
                    },
                    ...(deps.wholesaleEnabled
                      ? [
                          {
                            id: 'wholesale',
                            label: 'Atur Harga Grosir',
                            icon: <Tag {...stylex.props(u.size_4)} aria-hidden="true" />,
                            badge: wholesaleBadge,
                            disabled: !packPricing.hasPack,
                            onSelect: () => deps.onEditWholesale(p),
                          },
                        ]
                      : []),
                    ...(deps.expiryTrackingEnabled
                      ? [
                          {
                            id: 'expiry',
                            label: 'Atur Kedaluwarsa',
                            icon: <CalendarClock {...stylex.props(u.size_4)} aria-hidden="true" />,
                            badge: p.expiry_date ? formatDateOnlyId(p.expiry_date) : undefined,
                            onSelect: () => deps.onEditExpiry(p),
                          },
                        ]
                      : []),
                  ]}
                />
                <IconButton
                  size="sm"
                  label={`Ubah produk ${p.name}`}
                  onClick={() => deps.onEdit(p)}
                  icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                />
                <IconButton
                  size="sm"
                  label={`Hapus produk ${p.name}`}
                  className={[u.text_base_content_60, u.hover_text_error, u.hover_bg_error_10]}
                  onClick={() => deps.onDelete(p)}
                  icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                />
              </>
            )}
          </div>
        );
      },
    }),
  ]);
}
