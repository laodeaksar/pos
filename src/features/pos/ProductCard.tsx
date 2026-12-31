import * as stylex from '@stylexjs/stylex';
import { Plus } from 'lucide-react';
import { Badge, MoneyText, StockBadge } from '@/components/ui';
import { getExpiryStatus } from '@/lib/expiry';
import type { ProductRecord } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import {
  formatPackOnlyCartBadge,
  resolvePackDiscountedPricing,
  resolveProductSaleMode,
} from '@/lib/pack';
import { formatQuantity, isDecimalUnit } from '@/lib/quantity';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';
import { catalogCardStyles as styles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';

export interface ProductCardProps {
  product: ProductRecord;
  categoryName?: string;
  quantityInCart: number;
  wholesaleEnabled?: boolean;
  expiryTrackingEnabled?: boolean;
  onAdd: (product: ProductRecord) => void;
}

export function ProductCard({
  product,
  categoryName,
  quantityInCart,
  wholesaleEnabled = false,
  expiryTrackingEnabled = false,
  onAdd,
}: ProductCardProps) {
  const isOutOfStock = product.stock_on_hand <= 0;
  const expiryStatus = expiryTrackingEnabled ? getExpiryStatus(product.expiry_date) : null;
  const packPricing = resolvePackDiscountedPricing(product);
  const baseUnit = productBaseUnit(product);
  const saleMode = resolveProductSaleMode(product);
  const isUnitOnly = saleMode === 'unit_only';
  const isPackOnly = saleMode === 'pack_only' && packPricing.hasPack;
  const containerLabel = packContainerLabel(baseUnit);
  const containerLower = containerLabel.toLowerCase();
  const primaryPrice = isPackOnly
    ? (packPricing.finalPackPrice ?? packPricing.originalPackPrice ?? product.price)
    : product.price;
  const primaryPriceSuffix = isPackOnly
    ? `/${containerLower}`
    : isDecimalUnit(baseUnit)
      ? `/${baseUnit}`
      : null;
  const wholesaleEval =
    !isUnitOnly && wholesaleEnabled ? evaluateProductWholesaleConfig(product) : null;
  const hasWholesaleActive = Boolean(
    wholesaleEval?.isActive &&
      wholesaleEval.wholesaleMinQty !== null &&
      wholesaleEval.wholesalePrice !== null,
  );
  const showPackMeta = !isUnitOnly && packPricing.hasPack;
  const hasMetaBand =
    showPackMeta || hasWholesaleActive || Boolean(wholesaleEval?.blockedByPurchaseCost);

  const cartQtyBadgeLabel =
    isPackOnly && packPricing.packSize !== null
      ? formatPackOnlyCartBadge(quantityInCart, packPricing.packSize, baseUnit)
      : formatQuantity(quantityInCart);

  const addBtnStyle =
    quantityInCart > 0
      ? styles.addBtnSelected
      : isOutOfStock
        ? styles.addBtnOutOfStock
        : styles.addBtnIdle;

  const cardAriaLabel = [
    `Tambah ${product.name}`,
    primaryPriceSuffix
      ? `${formatRupiah(primaryPrice)}${primaryPriceSuffix}`
      : formatRupiah(primaryPrice),
    `stok ${formatQuantity(product.stock_on_hand)} ${baseUnit}`,
    quantityInCart > 0 ? `${cartQtyBadgeLabel} di keranjang` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <button
      type="button"
      aria-label={cardAriaLabel}
      onClick={() => onAdd(product)}
      {...stylex.props(
        u.relative,
        u.flex_col_box,
        u.justify_between,
        u.text_left,
        u.rounded_box,
        u.border,
        u.p_3,
        u.transition_colors,
        u.cursor_pointer,
        u.active_scale_0_99,
        u.focus_ring,
        quantityInCart > 0 ? [styles.cardSelected, u.shadow_xs] : styles.cardIdle,
        isOutOfStock && u.opacity_80,
      )}
      data-sx="group"
    >
      <div {...stylex.props(u.min_w_0)}>
        {/* Zona atas: meta SKU/kategori + badge qty format Indonesia (tinggi terkunci) */}
        <div data-sx="space-y-1.5">
          <div {...stylex.props(u.flex_between, u.gap_2, u.h_6)}>
            <span {...stylex.props(u.min_w_0, u.flex_1, u.text_xs, u.text_base_content_50, u.font_money, u.truncate)}>
              {product.sku}
              {categoryName ? ` · ${categoryName}` : ''}
            </span>
            {quantityInCart > 0 && (
              <span
                {...stylex.props(
                  u.inline_flex_center,
                  u.min_w_6,
                  u.h_6,
                  u.px_1_5,
                  u.rounded_md,
                  u.bg_primary,
                  u.text_primary_content,
                  u.text_xs,
                  u.font_bold,
                  u.font_money,
                  u.tabular_nums,
                  u.whitespace_nowrap,
                  u.shrink_0,
                )}
              >
                {cartQtyBadgeLabel}
              </span>
            )}
          </div>

          <h3
            title={product.name}
            {...stylex.props(
              u.combo_text_sm_sm_text_15px,
              u.font_semibold,
              u.leading_snug,
              u.text_base_content,
              u.line_clamp_2,
            )}
          >
            {product.name}
          </h3>
        </div>

        {/* Zona tengah lebar penuh: kemasan, diskon pack, & grosir agar tidak terpotong di HP */}
        {hasMetaBand && (
          <div {...stylex.props(styles.metaBand)}>
            {showPackMeta &&
              (isPackOnly ? (
                packPricing.discountPercent > 0 && packPricing.originalPackPrice != null ? (
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1)}>
                    <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      1 {containerLower} = {packPricing.packSize} {baseUnit}
                    </span>
                    <MoneyText
                      amount={packPricing.originalPackPrice}
                      className={[u.text_xs, u.text_base_content_50, u.line_through]}
                    />
                    <Badge variant="primary" size="xs">
                      -{packPricing.discountPercent}%
                    </Badge>
                  </div>
                ) : (
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.leading_snug)}>
                    1 {containerLower} = {packPricing.packSize} {baseUnit}
                  </p>
                )
              ) : packPricing.discountPercent > 0 &&
                packPricing.originalPackPrice != null &&
                packPricing.finalPackPrice != null ? (
                <div data-sx="space-y-0.5">
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1)}>
                    <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      {containerLabel} ({packPricing.packSize} {baseUnit})
                    </span>
                    <Badge variant="primary" size="xs">
                      -{packPricing.discountPercent}%
                    </Badge>
                  </div>
                  <div {...stylex.props(u.flex, u.items_baseline, u.flex_wrap, u.gap_1_5)}>
                    <MoneyText
                      amount={packPricing.originalPackPrice}
                      className={[u.text_xs, u.text_base_content_50, u.line_through]}
                    />
                    <MoneyText
                      amount={packPricing.finalPackPrice}
                      className={[u.text_xs, u.font_semibold, u.text_primary]}
                    />
                  </div>
                </div>
              ) : product.pack_price != null ? (
                <p {...stylex.props(u.text_xs, u.text_base_content_65, u.leading_snug)}>
                  {containerLabel} ({packPricing.packSize} {baseUnit}) ·{' '}
                  <MoneyText
                    amount={product.pack_price}
                    className={[u.font_medium, u.text_base_content_80]}
                  />
                </p>
              ) : (
                <p {...stylex.props(u.text_xs, u.text_base_content_65, u.leading_snug)}>
                  1 {containerLower} = {packPricing.packSize} {baseUnit}
                </p>
              ))}

            {wholesaleEval?.isActive &&
              wholesaleEval.wholesaleMinQty !== null &&
              wholesaleEval.wholesalePrice !== null && (
                <p
                  {...stylex.props(u.text_xs, u.text_primary, u.font_medium, u.leading_snug)}
                  title={`Harga grosir otomatis mulai ${wholesaleEval.wholesaleMinQty} ${containerLower}: ${formatRupiah(wholesaleEval.wholesalePrice)}/${containerLower}`}
                >
                  Grosir ≥ {wholesaleEval.wholesaleMinQty} {containerLower} ·{' '}
                  {formatRupiah(wholesaleEval.wholesalePrice)}
                </p>
              )}

            {wholesaleEval?.blockedByPurchaseCost && (
              <p
                {...stylex.props(u.text_xs, u.text_warning, u.font_medium, u.leading_snug)}
                title="Harga grosir tidak aktif karena kurang atau sama dengan harga beli kemasan"
              >
                Grosir nonaktif (≤ modal)
              </p>
            )}
          </div>
        )}
      </div>

      {/* Zona bawah lega: harga eceran satu baris, badge stok di kiri + tombol + di kanan */}
      <div
        {...stylex.props(u.mt_2, u.pt_2, u.border_t, u.border_base_300_70)}
        data-sx="space-y-1.5"
      >
        <div
          {...stylex.props(
            u.flex,
            u.items_baseline,
            u.flex_nowrap,
            u.whitespace_nowrap,
            u.gap_0_5,
            u.min_w_0,
          )}
        >
          <MoneyText
            amount={primaryPrice}
            className={[
              u.combo_text_sm_sm_text_15px,
              u.font_bold,
              u.text_base_content,
            ]}
          />
          {primaryPriceSuffix && (
            <span
              {...stylex.props(
                u.text_xs,
                u.text_base_content_60,
                u.font_medium,
                u.shrink_0,
              )}
            >
              {primaryPriceSuffix}
            </span>
          )}
        </div>

        <div {...stylex.props(u.flex, u.items_end, u.justify_between, u.gap_2)}>
          <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1, u.min_w_0)}>
            <StockBadge
              stock={product.stock_on_hand}
              unit={baseUnit}
              lowStockThreshold={product.low_stock_threshold}
            />
            {expiryStatus && (expiryStatus.state === 'expired' || expiryStatus.state === 'expiring_soon') && (
              <Badge
                variant={expiryStatus.state === 'expired' ? 'error' : 'warning'}
                size="xs"
              >
                {expiryStatus.label}
              </Badge>
            )}
          </div>

          <span
            aria-hidden="true"
            {...stylex.props(
              u.flex_center,
              u.size_9,
              u.rounded_lg,
              u.transition_colors,
              u.shrink_0,
              addBtnStyle,
            )}
            data-sx={
              quantityInCart === 0 && !isOutOfStock
                ? 'group-hover:bg-primary group-hover:text-primary-content'
                : undefined
            }
          >
            <Plus {...stylex.props(u.size_4)} aria-hidden="true" />
          </span>
        </div>
      </div>
    </button>
  );
}
