import * as stylex from '@stylexjs/stylex';
import { Minus, Plus, Tag, Trash2 } from 'lucide-react';
import { Button, IconButton, MoneyText } from '@/components/ui';
import type { CartDraftItem, ProductRecord } from '@/lib/db/schema';
import { calculateLineTotal } from '@/lib/money';
import { cartItemUnitPrice } from './cart.logic';
import { formatPcsAsPack } from '@/lib/pack';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';

const styles = stylex.create({
  discountBtn: {
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
      ':hover': colors.primary,
    },
  },
});

export interface CartItemRowProps {
  item: CartDraftItem;
  product: ProductRecord;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemove: () => void;
  onRequestItemDiscount: () => void;
  wholesaleEnabled?: boolean;
  onTogglePriceType?: () => void;
  onAddPack?: () => void;
}

export function CartItemRow({
  item,
  product,
  onIncrement,
  onDecrement,
  onRemove,
  onRequestItemDiscount,
  wholesaleEnabled = false,
  onTogglePriceType,
  onAddPack,
}: CartItemRowProps) {
  const unitPrice = cartItemUnitPrice(item, product, wholesaleEnabled);
  const isWholesale = wholesaleEnabled && item.price_type === 'wholesale' && product.wholesale_price != null;
  const calc = calculateLineTotal({
    unitPrice,
    quantity: item.quantity,
    discountType: item.discount_type,
    discountValue: item.discount_value,
  });

  const isExceedingStock = item.quantity > product.stock_on_hand;

  return (
    <div {...stylex.props(u.list_item_py_3_tight)} data-sx="space-y-2">
      <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
        <div {...stylex.props(u.min_w_0)}>
          <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.leading_snug)}>{product.name}</p>
          <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
            <MoneyText amount={unitPrice} /> × {item.quantity} pcs{product.pack_size && product.pack_size > 1 ? ` (${formatPcsAsPack(item.quantity, product.pack_size)})` : ''}{isWholesale ? ' (Grosir)' : ''}
            {calc.discountAmount > 0 && (
              <span {...stylex.props(u.text_success, u.font_medium, u.ml_1_5)}>
                (Diskon -<MoneyText amount={calc.discountAmount} />)
              </span>
            )}
          </p>
          {isExceedingStock && (
            <p {...stylex.props(u.text_xs, u.text_warning, u.font_medium, u.mt_0_5)}>
              Melebihi stok tercatat ({product.stock_on_hand}) — override Admin aktif
            </p>
          )}
        </div>

        <div {...stylex.props(u.text_right, u.shrink_0)}>
          <MoneyText amount={calc.lineTotal} className={[u.text_sm, u.font_bold, u.text_base_content]} />
        </div>
      </div>

      <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
        <div {...stylex.props(u.flex, u.items_center, u.gap_1)}>
          <IconButton
            size="sm"
            variant="outline"
            className={[u.border_base_300]}
            label={`Kurangi jumlah ${product.name}`}
            onClick={onDecrement}
            icon={<Minus {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
          <span {...stylex.props(u.min_w_9, u.text_center, u.text_sm, u.font_bold, u.font_money, u.tabular_nums)}>
            {item.quantity}
          </span>
          <IconButton
            size="sm"
            variant="outline"
            className={[u.border_base_300]}
            label={`Tambah jumlah ${product.name}`}
            onClick={onIncrement}
            icon={<Plus {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
        </div>

        <div {...stylex.props(u.flex, u.items_center, u.gap_1)}>
          {product.pack_size != null && product.pack_size > 1 && onAddPack && (
            <Button
              variant="outline"
              size="xs"
              onClick={onAddPack}
              className={[u.min_h_9]}
              title={`Tambah 1 pack (${product.pack_size} pcs)`}
            >
              +1 Pack
            </Button>
          )}
          {wholesaleEnabled && product.wholesale_price != null && onTogglePriceType && (
            <Button
              variant={isWholesale ? 'primary' : 'outline'}
              size="xs"
              onClick={onTogglePriceType}
              className={[u.min_h_9]}
              title="Pilih harga grosir atau eceran untuk item ini"
            >
              {isWholesale ? 'Grosir' : 'Eceran'}
            </Button>
          )}
          <Button
            variant="ghost"
            size="xs"
            onClick={onRequestItemDiscount}
            leftIcon={<Tag {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
            className={[u.min_h_9, u.gap_1, styles.discountBtn]}
            title="Berikan diskon item (memerlukan PIN Admin)"
          >
            Diskon
          </Button>
          <IconButton
            size="sm"
            variant="ghost"
            className={[u.text_error, u.hover_bg_error_10]}
            label={`Hapus ${product.name} dari keranjang`}
            onClick={onRemove}
            icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          />
        </div>
      </div>
    </div>
  );
}
