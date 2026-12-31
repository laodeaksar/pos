import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, MoneyText } from '@/components/ui';
import type { CartDraftItem, ProductRecord, SaleUnit } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { calculateLineTotal } from '@/lib/money';
import {
  canToggleCartSaleUnit,
  formatProductSaleModeLabel,
  formatQuantityAsContainer,
  hasPackUnit,
  resolveProductSaleMode,
} from '@/lib/pack';
import { baseUnitButtonLabel, packContainerLabel, productBaseUnit } from '@/lib/unit';
import { formatQuantity, isDecimalUnit } from '@/lib/quantity';
import { cartQuantityInputStyles } from '@/styles/controls';
import { u } from '@/styles/utilities';
import {
  cartItemEffectivePackPricing,
  cartItemUnitPrice,
  resolveCartItemEffectiveDiscount,
} from './cart.logic';

export interface CartItemRowProps {
  item: CartDraftItem;
  product: ProductRecord;
  onIncrement: () => void;
  onDecrement: () => void;
  onRemove: () => void;
  onSetQuantity?: (quantity: number) => void;
  wholesaleEnabled?: boolean;
  onToggleSaleUnit?: (nextUnit: SaleUnit) => void;
}

export function CartItemRow({
  item,
  product,
  onIncrement,
  onDecrement,
  onRemove,
  onSetQuantity,
  wholesaleEnabled = false,
  onToggleSaleUnit,
}: CartItemRowProps) {
  const unitPrice = cartItemUnitPrice(item, product, wholesaleEnabled);
  const packSize = hasPackUnit(product.pack_size) ? product.pack_size : null;
  const packPricing = cartItemEffectivePackPricing(item, product, wholesaleEnabled);
  const effectiveDiscount = resolveCartItemEffectiveDiscount(item, product, wholesaleEnabled);
  const baseUnit = productBaseUnit(product);
  const saleMode = resolveProductSaleMode(product);
  const isUnitOnly = saleMode === 'unit_only';
  const isPackOnly = saleMode === 'pack_only' && packSize !== null;
  const showLockedModeBadge = packSize !== null && saleMode !== 'both';
  const baseUnitLabel = baseUnitButtonLabel(baseUnit);
  const containerLabel = packContainerLabel(baseUnit);
  const containerLabelLower = containerLabel.toLowerCase();

  const calc = calculateLineTotal({
    unitPrice,
    quantity: item.quantity,
    discountType: effectiveDiscount.discountType,
    discountValue: effectiveDiscount.discountValue,
    packSize: packPricing.packSize,
    packPrice: packPricing.packPrice,
  });

  const isExceedingStock = item.quantity > product.stock_on_hand;
  const formattedQuantity = formatQuantity(item.quantity);
  const [editing, setEditing] = useState(false);
  const [quantityText, setQuantityText] = useState(formattedQuantity);
  const cancelEditRef = useRef(false);
  const currentInputValue = packPricing.isPackSale
    ? String(packPricing.packCount)
    : formattedQuantity;
  const displayQuantityText = editing ? quantityText : currentInputValue;

  const commitQuantityText = () => {
    setEditing(false);
    if (cancelEditRef.current) {
      cancelEditRef.current = false;
      return;
    }
    const parsed = Number(quantityText.trim().replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    if ((packPricing.isPackSale && packPricing.packSize) || (isPackOnly && packSize !== null)) {
      const effectivePackSize = packPricing.packSize ?? packSize!;
      const packCount = Math.max(1, Math.round(parsed));
      onSetQuantity?.(packCount * effectivePackSize);
      return;
    }
    if (isDecimalUnit(baseUnit)) {
      onSetQuantity?.(parsed);
      return;
    }
    onSetQuantity?.(Math.max(1, Math.round(parsed)));
  };

  return (
    <div {...stylex.props(u.list_item_py_3_tight)} data-sx="space-y-2">
      <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
        <div {...stylex.props(u.min_w_0)}>
          <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
            <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.leading_snug)}>
              {product.name}
            </p>
            {showLockedModeBadge && (
              <Badge variant="ghost" size="xs">
                {formatProductSaleModeLabel(saleMode, baseUnit)}
              </Badge>
            )}
          </div>
          <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
            {packPricing.isPackSale && packPricing.packPrice != null ? (
              <>
                <MoneyText amount={packPricing.packPrice} /> × {packPricing.packCount}{' '}
                {containerLabelLower} ({formatQuantity(item.quantity)} {baseUnit})
                {packPricing.isCustomPackPrice ? ` (Harga ${containerLabel})` : ''}
                {packPricing.isWholesale && (
                  <span {...stylex.props(u.text_primary, u.font_medium)}> (Grosir)</span>
                )}
              </>
            ) : (
              <>
                <MoneyText amount={unitPrice} /> × {formatQuantity(item.quantity)} {baseUnit}
                {!isUnitOnly && packSize !== null && item.quantity >= packSize
                  ? ` (${formatQuantityAsContainer(item.quantity, packSize, baseUnit)})`
                  : ''}
              </>
            )}
            {calc.discountAmount > 0 && (
              <span {...stylex.props(u.text_success, u.font_medium, u.ml_1_5)}>
                (Diskon -<MoneyText amount={calc.discountAmount} />)
              </span>
            )}
          </p>
          {packPricing.isPackSale &&
            !packPricing.isWholesale &&
            packPricing.remainingPacksForWholesale > 0 &&
            packPricing.wholesaleMinQty !== null &&
            packPricing.wholesalePrice !== null && (
              <p {...stylex.props(u.text_xs, u.text_base_content_60, u.mt_0_5)}>
                Grosir mulai {packPricing.wholesaleMinQty} {containerLabelLower} (
                {formatRupiah(packPricing.wholesalePrice)}/{containerLabelLower}) — tambah{' '}
                {packPricing.remainingPacksForWholesale} lagi
              </p>
            )}
          {packPricing.wholesaleBlockedByCost && packPricing.packPurchaseCost !== null && (
            <p {...stylex.props(u.text_xs, u.text_warning, u.font_medium, u.mt_0_5)}>
              Harga grosir nonaktif: ≤ harga beli {containerLabelLower} (
              {formatRupiah(packPricing.packPurchaseCost)}). Memakai harga normal.
            </p>
          )}
          {isExceedingStock && (
            <p {...stylex.props(u.text_xs, u.text_warning, u.font_medium, u.mt_0_5)}>
              Melebihi stok tercatat ({formatQuantity(product.stock_on_hand)} {baseUnit}) — override Admin aktif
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

      <div {...stylex.props(u.flex_between, u.gap_2, u.flex_wrap)}>
        <div {...stylex.props(u.flex_center_y, u.gap_1)}>
          <IconButton
            size="sm"
            variant="outline"
            className={[u.border_base_300]}
            label={
              packPricing.isPackSale
                ? `Kurangi 1 ${containerLabelLower} ${product.name}`
                : `Kurangi jumlah ${product.name}`
            }
            onClick={onDecrement}
            icon={<Minus {...stylex.props(u.size_3_5)} aria-hidden="true" />}
          />
          {onSetQuantity ? (
            <span {...stylex.props(cartQuantityInputStyles.wrap)}>
              <span
                aria-hidden="true"
                {...stylex.props(cartQuantityInputStyles.mirror, u.font_money)}
              >
                {displayQuantityText || '0'}
              </span>
              <input
                size={1}
                aria-label={
                  packPricing.isPackSale
                    ? `Jumlah ${product.name} dalam ${containerLabelLower}`
                    : `Jumlah ${product.name} dalam ${baseUnit}`
                }
                title="Klik atau ketuk untuk ketik jumlah"
                inputMode={isDecimalUnit(baseUnit) && !packPricing.isPackSale ? 'decimal' : 'numeric'}
                value={displayQuantityText}
                onFocus={(event) => {
                  cancelEditRef.current = false;
                  setQuantityText(currentInputValue);
                  setEditing(true);
                  event.currentTarget.select();
                }}
                onChange={(event) => setQuantityText(event.target.value)}
                onBlur={commitQuantityText}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.currentTarget.blur();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    cancelEditRef.current = true;
                    setEditing(false);
                    event.currentTarget.blur();
                  }
                }}
                {...stylex.props(cartQuantityInputStyles.input, u.font_money)}
              />
            </span>
          ) : (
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
              {packPricing.isPackSale
                ? `${packPricing.packCount} ${containerLabelLower}`
                : formatQuantity(item.quantity)}
            </span>
          )}
          <IconButton
            size="sm"
            variant="outline"
            className={[u.border_base_300]}
            label={
              packPricing.isPackSale
                ? `Tambah 1 ${containerLabelLower} ${product.name}`
                : `Tambah jumlah ${product.name}`
            }
            onClick={onIncrement}
            icon={<Plus {...stylex.props(u.size_3_5)} aria-hidden="true" />}
          />
        </div>

        <div {...stylex.props(u.flex_center_y, u.gap_1)}>
          {packSize !== null && canToggleCartSaleUnit(product) && onToggleSaleUnit && (
            <Button
              variant={packPricing.isPackSale ? 'primary' : 'outline'}
              size="xs"
              aria-pressed={packPricing.isPackSale}
              aria-label={
                packPricing.isPackSale
                  ? `Ubah ${product.name} ke satuan ${baseUnit}`
                  : `Ubah ${product.name} ke ${containerLabelLower}`
              }
              onClick={() => onToggleSaleUnit(packPricing.isPackSale ? 'pcs' : 'pack')}
              className={[u.min_h_9]}
              title={
                packPricing.isPackSale
                  ? `Ubah ke jual per ${baseUnit} (satuan)`
                  : `Ubah ke jual per ${containerLabelLower} (1 ${containerLabelLower} = ${packSize} ${baseUnit})`
              }
            >
              {packPricing.isPackSale ? containerLabel : baseUnitLabel}
            </Button>
          )}
          <IconButton
            size="sm"
            variant="ghost"
            className={[u.text_base_content_50, u.hover_text_error, u.hover_bg_error_10]}
            label={`Hapus ${product.name} dari keranjang`}
            onClick={onRemove}
            icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
          />
        </div>
      </div>
    </div>
  );
}
