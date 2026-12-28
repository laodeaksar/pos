import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { Plus } from 'lucide-react';
import { MoneyText, StockBadge } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { resolvePackDiscountedPricing } from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';

const styles = stylex.create({
  originalPriceStrike: {
    textDecoration: 'line-through',
  },
  cardSelected: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 5%, transparent)`,
  },
  cardIdle: {
    borderTopColor: {
      default: colors.base300,
      ':hover': `color-mix(in oklab, ${colors.primary} 50%, transparent)`,
    },
    borderRightColor: {
      default: colors.base300,
      ':hover': `color-mix(in oklab, ${colors.primary} 50%, transparent)`,
    },
    borderBottomColor: {
      default: colors.base300,
      ':hover': `color-mix(in oklab, ${colors.primary} 50%, transparent)`,
    },
    borderLeftColor: {
      default: colors.base300,
      ':hover': `color-mix(in oklab, ${colors.primary} 50%, transparent)`,
    },
    backgroundColor: colors.base100,
  },
});

export interface ProductCardProps {
  product: ProductRecord;
  categoryName?: string;
  quantityInCart: number;
  wholesaleEnabled?: boolean;
  onAdd: (product: ProductRecord) => void;
}

export function ProductCard({
  product,
  categoryName,
  quantityInCart,
  wholesaleEnabled = false,
  onAdd,
}: ProductCardProps) {
  const isOutOfStock = product.stock_on_hand <= 0;
  const packPricing = resolvePackDiscountedPricing(product);
  const baseUnit = productBaseUnit(product);
  const containerLabel = packContainerLabel(baseUnit);
  const containerLower = containerLabel.toLowerCase();
  const wholesaleEval = wholesaleEnabled ? evaluateProductWholesaleConfig(product) : null;

  return (
    <button
      type="button"
      onClick={() => onAdd(product)}
      {...stylex.props(
        u.relative,
        u.flex,
        u.flex_col,
        u.justify_between,
        u.text_left,
        u.rounded_box,
        u.border,
        u.p_3,
        u.transition_colors,
        u.cursor_pointer,
        u.active_scale_0_99,
        u.focus_visible_outline_2,
        u.focus_visible_outline_offset_2,
        u.focus_visible_outline_primary,
        quantityInCart > 0 ? [styles.cardSelected, u.shadow_xs] : styles.cardIdle,
        isOutOfStock && u.opacity_80,
      )}
      data-sx="group"
    >
      <div data-sx="space-y-1.5">
        <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.h_6)}>
          <span {...stylex.props(u.min_w_0, u.flex_1, u.text_xs, u.text_base_content_50, u.font_money, u.truncate)}>
            {product.sku}
            {categoryName ? ` · ${categoryName}` : ''}
          </span>
          {quantityInCart > 0 && (
            <span {...stylex.props(u.inline_flex, u.items_center, u.justify_center, u.min_w_6, u.h_6, u.px_1_5, u.rounded_md, u.bg_primary, u.text_primary_content, u.text_xs, u.font_bold, u.font_money, u.tabular_nums, u.shrink_0)}>
              {quantityInCart}
            </span>
          )}
        </div>

        <h3 {...stylex.props(u.combo_text_sm_sm_text_15px, u.font_semibold, u.leading_snug, u.text_base_content, u.line_clamp_2)}>
          {product.name}
        </h3>
      </div>

      <div {...stylex.props(u.mt_2, u.pt_2, u.border_t, u.border_base_300_70, u.flex, u.items_end, u.justify_between, u.gap_2)}>
        <div {...stylex.props(u.min_w_0)} data-sx="space-y-1">
          <MoneyText
            amount={product.price}
            className={[u.block, u.text_sm, u.sm_text_base, u.font_bold, u.text_base_content]}
          />
          {packPricing.hasPack && (
            <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
              {packPricing.discountPercent > 0 &&
              packPricing.originalPackPrice != null &&
              packPricing.finalPackPrice != null ? (
                <>
                  {containerLabel} ({packPricing.packSize} {baseUnit}) ·{' '}
                  <MoneyText
                    amount={packPricing.originalPackPrice}
                    className={[u.text_base_content_50, styles.originalPriceStrike]}
                  />{' '}
                  <MoneyText
                    amount={packPricing.finalPackPrice}
                    className={[u.font_semibold, u.text_primary]}
                  />{' '}
                  <span {...stylex.props(u.text_primary, u.font_medium)}>
                    (-{packPricing.discountPercent}%)
                  </span>
                </>
              ) : product.pack_price != null ? (
                <>
                  {containerLabel} ({packPricing.packSize} {baseUnit}) ·{' '}
                  <MoneyText amount={product.pack_price} className={[u.font_medium]} />
                </>
              ) : (
                `1 ${containerLower} = ${packPricing.packSize} ${baseUnit}`
              )}
            </p>
          )}
          {wholesaleEval?.isActive &&
            wholesaleEval.wholesaleMinQty !== null &&
            wholesaleEval.wholesalePrice !== null && (
              <p
                {...stylex.props(u.text_xs, u.text_primary, u.font_medium, u.truncate)}
                title={`Harga grosir otomatis mulai ${wholesaleEval.wholesaleMinQty} ${containerLower}: ${formatRupiah(wholesaleEval.wholesalePrice)}/${containerLower}`}
              >
                Grosir ≥ {wholesaleEval.wholesaleMinQty} {containerLower} ·{' '}
                {formatRupiah(wholesaleEval.wholesalePrice)}
              </p>
            )}
          {wholesaleEval?.blockedByPurchaseCost && (
            <p
              {...stylex.props(u.text_xs, u.text_warning, u.font_medium, u.truncate)}
              title="Harga grosir tidak aktif karena kurang atau sama dengan harga beli kemasan"
            >
              Grosir nonaktif (≤ modal)
            </p>
          )}
          <StockBadge
            stock={product.stock_on_hand}
            unit={baseUnit}
            lowStockThreshold={product.low_stock_threshold}
          />
        </div>

        <span
          aria-hidden="true"
          {...stylex.props(u.flex, u.h_9, u.w_9, u.items_center, u.justify_center, u.rounded_lg, u.bg_base_200, u.text_base_content_80, u.transition_colors, u.shrink_0)}
          data-sx="group-hover:bg-primary group-hover:text-primary-content"
        >
          <Plus {...stylex.props(u.w_4, u.h_4)} />
        </span>
      </div>
    </button>
  );
}
