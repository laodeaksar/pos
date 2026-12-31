import * as stylex from '@stylexjs/stylex';
import {
  Boxes,
  CalendarClock,
  MoreVertical,
  Package,
  Pencil,
  Percent,
  ScanBarcode,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  ActionMenu,
  Badge,
  EmptyState,
  IconButton,
  MoneyText,
  StockBadge,
} from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { getExpiryStatus } from '@/lib/expiry';
import { formatDateOnlyId, formatRupiah } from '@/lib/format';
import {
  formatProductSaleModeLabel,
  resolvePackDiscountedPricing,
  resolveProductSaleMode,
} from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';
import { productListStyles as styles } from '@/styles/controls/table';
import { u } from '@/styles/utilities';

export interface ProductMobileCardListProps {
  products: ProductRecord[];
  categoryNameById: Map<string, string>;
  canManageProducts: boolean;
  canAdjustStock: boolean;
  wholesaleEnabled: boolean;
  expiryTrackingEnabled?: boolean;
  onShowHistory: (product: ProductRecord) => void;
  onAdjustStock: (product: ProductRecord) => void;
  onEditBarcode: (product: ProductRecord) => void;
  onEditUnitSale: (product: ProductRecord) => void;
  onEditDiscount: (product: ProductRecord) => void;
  onEditWholesale: (product: ProductRecord) => void;
  onEditExpiry: (product: ProductRecord) => void;
  onEdit: (product: ProductRecord) => void;
  onDelete: (product: ProductRecord) => void;
}

export function ProductMobileCardList({
  products,
  categoryNameById,
  canManageProducts,
  canAdjustStock,
  wholesaleEnabled,
  expiryTrackingEnabled = false,
  onShowHistory,
  onAdjustStock,
  onEditBarcode,
  onEditUnitSale,
  onEditDiscount,
  onEditWholesale,
  onEditExpiry,
  onEdit,
  onDelete,
}: ProductMobileCardListProps) {
  return (
    <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
      {products.length === 0 ? (
        <EmptyState
          icon={<Package {...stylex.props(u.size_6)} aria-hidden="true" />}
          title="Produk tidak ditemukan"
          description="Coba kata kunci lain atau tambah produk baru."
        />
      ) : (
        products.map((p) => {
          const baseUnit = productBaseUnit(p);
          const packPricing = resolvePackDiscountedPricing(p);
          const saleMode = resolveProductSaleMode(p);
          const isUnitOnly = saleMode === 'unit_only';
          const showModeBadge = packPricing.hasPack && saleMode !== 'both';
          const wholesaleEval =
            !isUnitOnly && wholesaleEnabled ? evaluateProductWholesaleConfig(p) : null;
          const expiry = expiryTrackingEnabled ? getExpiryStatus(p.expiry_date) : null;
          const containerLabel = packContainerLabel(baseUnit);
          const containerLower = containerLabel.toLowerCase();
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
            <div
              key={p.id}
              {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_3_5)}
              data-sx="space-y-2.5"
            >
              <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                <div {...stylex.props(u.min_w_0)}>
                  <button
                    type="button"
                    onClick={() => onShowHistory(p)}
                    aria-label={`Riwayat stok ${p.name}`}
                    {...stylex.props(styles.titleButton, u.font_semibold, u.leading_snug)}
                  >
                    {p.name}
                  </button>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5, u.font_money)}>
                    {p.sku}
                    {p.barcode ? ` · ${p.barcode}` : ''} ·{' '}
                    {p.category_id ? (categoryNameById.get(p.category_id) ?? 'Umum') : 'Umum'}
                  </p>
                  {expiry && (expiry.state === 'expired' || expiry.state === 'expiring_soon') && (
                    <div {...stylex.props(u.mt_1)}>
                      <Badge variant={expiry.state === 'expired' ? 'error' : 'warning'} size="xs">
                        {expiry.label}
                      </Badge>
                    </div>
                  )}
                </div>
                <StockBadge
                  stock={p.stock_on_hand}
                  unit={productBaseUnit(p)}
                  lowStockThreshold={p.low_stock_threshold}
                  onClick={canAdjustStock ? () => onAdjustStock(p) : undefined}
                  ariaLabel={`Sesuaikan stok ${p.name}`}
                />
              </div>

              <div
                {...stylex.props(
                  u.flex_between,
                  u.gap_2,
                  u.pt_1,
                  u.border_t,
                  u.border_base_300_70,
                )}
              >
                <div {...stylex.props(u.flex_col_box, u.min_w_0)}>
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                    <MoneyText
                      amount={p.price}
                      className={[u.text_base, u.font_bold, u.text_base_content]}
                    />
                    {showModeBadge && (
                      <Badge variant="ghost" size="xs">
                        {formatProductSaleModeLabel(saleMode, baseUnit)}
                      </Badge>
                    )}
                  </div>
                  {!isUnitOnly &&
                    packPricing.hasPack &&
                    packPricing.discountPercent > 0 &&
                    packPricing.originalPackPrice != null &&
                    packPricing.finalPackPrice != null && (
                      <div {...stylex.props(u.inline_flex, u.flex_wrap, u.items_baseline, u.gap_1)}>
                        <span {...stylex.props(u.text_xs, u.text_base_content_60)}>
                          {containerLabel} ({packPricing.packSize} {productBaseUnit(p)})
                        </span>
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
                    <p
                      title={`Harga grosir ${formatRupiah(wholesaleEval.wholesalePrice!)} ≤ harga beli per ${containerLower} ${formatRupiah(wholesaleEval.packPurchaseCost!)}`}
                      {...stylex.props(u.text_xs, u.font_medium, u.text_warning)}
                    >
                      Grosir nonaktif (≤ modal)
                    </p>
                  )}
                  {wholesaleEval?.isActive &&
                    wholesaleEval.wholesaleMinQty != null &&
                    wholesaleEval.wholesalePrice != null && (
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        Grosir ≥ {wholesaleEval.wholesaleMinQty} {containerLower} ·{' '}
                        <MoneyText
                          amount={wholesaleEval.wholesalePrice}
                          className={[u.font_medium]}
                        />
                      </p>
                    )}
                </div>
                <div {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
                  {canManageProducts && (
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
                            badge: p.barcode
                              ? p.barcode.length > 14
                                ? `${p.barcode.slice(0, 12)}…`
                                : p.barcode
                              : undefined,
                            onSelect: () => onEditBarcode(p),
                          },
                          {
                            id: 'unit-sale',
                            label: 'Penjualan Unit / Satuan',
                            icon: <Boxes {...stylex.props(u.size_4)} aria-hidden="true" />,
                            badge: unitSaleBadge,
                            onSelect: () => onEditUnitSale(p),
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
                            onSelect: () => onEditDiscount(p),
                          },
                          ...(wholesaleEnabled
                            ? [
                                {
                                  id: 'wholesale',
                                  label: 'Atur Harga Grosir',
                                  icon: <Tag {...stylex.props(u.size_4)} aria-hidden="true" />,
                                  badge: wholesaleBadge,
                                  disabled: !packPricing.hasPack,
                                  onSelect: () => onEditWholesale(p),
                                },
                              ]
                            : []),
                          ...(expiryTrackingEnabled
                            ? [
                                {
                                  id: 'expiry',
                                  label: 'Atur Kedaluwarsa',
                                  icon: (
                                    <CalendarClock
                                      {...stylex.props(u.size_4)}
                                      aria-hidden="true"
                                    />
                                  ),
                                  badge: p.expiry_date
                                    ? formatDateOnlyId(p.expiry_date)
                                    : undefined,
                                  onSelect: () => onEditExpiry(p),
                                },
                              ]
                            : []),
                        ]}
                      />
                      <IconButton
                        size="sm"
                        label={`Ubah ${p.name}`}
                        onClick={() => onEdit(p)}
                        icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                      />
                      <IconButton
                        size="sm"
                        label={`Hapus ${p.name}`}
                        className={[
                          u.text_base_content_60,
                          u.hover_text_error,
                          u.hover_bg_error_10,
                        ]}
                        onClick={() => onDelete(p)}
                        icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                      />
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
