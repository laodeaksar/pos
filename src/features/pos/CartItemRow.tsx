import * as stylex from '@stylexjs/stylex';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton, MoneyText } from '@/components/ui';
import type { CartDraftItem, ProductRecord, SaleUnit } from '@/lib/db/schema';
import { calculateLineTotal } from '@/lib/money';
import { formatPcsAsPack, hasPackUnit } from '@/lib/pack';
import { productBaseUnit } from '@/lib/unit';
import { u } from '@/styles/utilities';
import { cartItemEffectivePackPricing, cartItemUnitPrice } from './cart.logic';

export interface CartItemRowProps {
  item: CartDraftItem;
  product: ProductRecord;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemove: () => void;
  onRequestItemDiscount: () => void;
  wholesaleEnabled?: boolean;
  onTogglePriceType?: () => void;
  onToggleSaleUnit?: (nextUnit: SaleUnit) => void;
}

export function CartItemRow({
  item,
  product,
  onIncrement,
  onDecrement,
  onRemove,
  onRequestItemDiscount: _onRequestItemDiscount,
  wholesaleEnabled = false,
  onTogglePriceType,
  onToggleSaleUnit,
}: CartItemRowProps) {
  const unitPrice = cartItemUnitPrice(item, product, wholesaleEnabled);
  const isWholesale =
    wholesaleEnabled && item.price_type === 'wholesale' && product.wholesale_price != null;
  const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
  const packPricing = cartItemEffectivePackPricing(item, product, wholesaleEnabled);
  const baseUnit = productBaseUnit(product);

  const calc = calculateLineTotal({
    unitPrice,
    quantity: item.quantity,
    discountType: item.discount_type,
    discountValue: item.discount_value,
    packSize: packPricing.packSize,
    packPrice: packPricing.packPrice,
  });

  const isExceedingStock = item.quantity > product.stock_on_hand;

  return (
    <div {...stylex.props(u.list_item_py_3_tight)} data-sx="space-y-2">
      <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
        <div {...stylex.props(u.min_w_0)}>
          <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.leading_snug)}>
            {product.name}
          </p>
          <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
            {packPricing.isPackSale && packPricing.packPrice != null ? (
              <>
                <MoneyText amount={packPricing.packPrice} /> × {packPricing.packCount} pack (
                {item.quantity} {baseUnit})
                {packPricing.isCustomPackPrice ? ' (Harga Pack)' : ''}
                {isWholesale ? ' (Grosir)' : ''}
              </>
            ) : (
              <>
                <MoneyText amount={unitPrice} /> × {item.quantity} {baseUnit}
                {packSize !== null && item.quantity >= packSize
                  ?  ` (${formatPcsAsPack(item.quantity, packSize, baseUnit)})`
                  : ''}
                {isWholesale ? ' (Grosir)' : ''}
              </>
            )}
            {calc.discountAmount > 0 && (
              <span {...stylex.props(u.text_success, u.font_medium, u.ml_1_5)}>
                (Diskon -<MoneyText amount={calc.discountAmount} />)
              </span>
            )}
          </p>
          {isExceedingStock && (
            <p {...stylex.props(u.text_xs, u.text_warning, u.font_medium, u.mt_0_5)}>
              Melebihi stok tercatat ({product.stock_on_hand} {baseUnit}) — override Admin aktif
            </p>
          )}
        </div>

        <div {...stylex.props(u.text_right, u.shrink_0)}>
          <MoneyText
            amount={calc.lineTotal}
            className={[u.text_sm, u.font_bold, u.text_base_content]}
          />
        </div>
      </div>

      <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.flex_wrap)}>
        <div {...stylex.props(u.flex, u.items_center, u.gap_1)}>
          <IconButton
            size="sm"
            variant="outline"
            className={[u.border_base_300]}
            label={
              packPricing.isPackSale
                ? `Kurangi 1 pack ${product.name}`
                : `Kurangi jumlah ${product.name}`
            }
            onClick={onDecrement}
            icon={<Minus {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
          <span
            {...stylex.props(
              u.min_w_9,
              u.px_1,
              u.text_center,
              u.text_sm,
              u.font_bold,
              u.font_money,
              u.tabular_nums,
            )}
          >
            {packPricing.isPackSale ? `${packPricing.packCount} pack` : item.quantity}
          </span>
          <IconButton
            size="sm"
            variant="outline"
            className={[u.border_base_300]}
            label={
              packPricing.isPackSale
                ? `Tambah 1 pack ${product.name}`
                : `Tambah jumlah ${product.name}`
            }
            onClick={onIncrement}
            icon={<Plus {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
        </div>

        <div {...stylex.props(u.flex, u.items_center, u.gap_1)}>
          {packSize !== null && onToggleSaleUnit && (
            <div
              role="group"
              aria-label={`Pilih satuan jual ${product.name}`}
              {...stylex.props(u.inline_flex, u.items_center, u.gap_1)}
            >
              <Button
                variant={!packPricing.isPackSale ? 'primary' : 'outline'}
                size="xs"
                aria-pressed={!packPricing.isPackSale}
                onClick={() => {
                  if (packPricing.isPackSale) onToggleSaleUnit('pcs');
                }}
                className={[u.min_h_9]}
                title={`Jual per ${baseUnit} (satuan)`}
              >
                {baseUnit === 'pcs' ? 'Pcs' : baseUnit}
              </Button>
              <Button
                variant={packPricing.isPackSale ? 'primary' : 'outline'}
                size="xs"
                aria-pressed={packPricing.isPackSale}
                onClick={() => {
                  if (!packPricing.isPackSale) onToggleSaleUnit('pack');
                }}
                className={[u.min_h_9]}
                title={`Jual per pack (1 pack = ${packSize} ${baseUnit})`}
              >
                Pack
              </Button>
            </div>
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
          <IconButton
            size="sm"
            variant="ghost"
            className={[u.text_base_content_50, u.hover_text_error, u.hover_bg_error_10]}
            label={`Hapus ${product.name} dari keranjang`}
            onClick={onRemove}
            icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
          />
        </div>
      </div>
    </div>
  );
}
