import * as stylex from '@stylexjs/stylex';
import { ShoppingBag } from 'lucide-react';
import { Alert, Button, MoneyText } from '@/components/ui';
import type { BundleExpansion } from '@/lib/db/bundles.repo';
import type {
  CartDraftItem,
  ProductRecord,
  SaleUnit,
  StoreSettingsRecord,
} from '@/lib/db/schema';
import type { CartTotalsResult } from '@/lib/money';
import { u } from '@/styles/utilities';
import { CartItemRow } from './CartItemRow';

export interface CashierCartPanelProps {
  cartItems: CartDraftItem[];
  productMap: Map<string, ProductRecord>;
  bundleExpansions: BundleExpansion[];
  hasCartEntries: boolean;
  totalItemUnits: number;
  totals: CartTotalsResult;
  settings: StoreSettingsRecord | undefined;
  wholesaleEnabled: boolean;
  finalGrandTotal: number;
  stockOverrideReason: string | null;
  onIncrementItem: (product: ProductRecord) => void;
  onDecrementItem: (product: ProductRecord) => void;
  onRemoveItem: (productId: string) => void;
  onRequestItemDiscount: (item: CartDraftItem, product: ProductRecord) => void;
  onTogglePriceType: (productId: string) => void;
  onToggleSaleUnit: (product: ProductRecord, nextUnit: SaleUnit) => void;
  onAddBundle: (bundleId: string) => void;
  onDecrementBundle: (bundleId: string) => void;
  onOpenTransactionDiscount: () => void;
}

export function CashierCartPanel({
  cartItems,
  productMap,
  bundleExpansions,
  hasCartEntries,
  totalItemUnits,
  totals,
  settings,
  wholesaleEnabled,
  finalGrandTotal,
  stockOverrideReason,
  onIncrementItem,
  onDecrementItem,
  onRemoveItem,
  onRequestItemDiscount: _onRequestItemDiscount,
  onTogglePriceType,
  onToggleSaleUnit,
  onAddBundle,
  onDecrementBundle,
  onOpenTransactionDiscount: _onOpenTransactionDiscount,
}: CashierCartPanelProps) {
  return (
    <div {...stylex.props(u.flex, u.flex_col, u.h_full)}>
      {!hasCartEntries ? (
        <div
          {...stylex.props(
            u.flex_1,
            u.flex,
            u.flex_col,
            u.items_center,
            u.justify_center,
            u.text_center,
            u.py_10,
            u.px_4,
          )}
        >
          <div
            {...stylex.props(
              u.h_12,
              u.w_12,
              u.rounded_xl,
              u.bg_base_200,
              u.flex,
              u.items_center,
              u.justify_center,
              u.text_base_content_50,
              u.mb_3,
            )}
          >
            <ShoppingBag {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />
          </div>
          <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
            Keranjang masih kosong
          </p>
          <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_65, u.max_w_220px)}>
            Pilih produk di sebelah kiri atau pindai barcode untuk memulai transaksi.
          </p>
        </div>
      ) : (
        <>
          <div
            {...stylex.props(u.flex_1, u.overflow_y_auto, u.pr_1)}
            data-sx="divide-y divide-base-300/80"
          >
            {cartItems.map((item) => {
              const product = productMap.get(item.product_id);
              if (!product) return null;
              return (
                <CartItemRow
                  key={item.product_id}
                  item={item}
                  product={product}
                  onIncrement={() => onIncrementItem(product)}
                  onDecrement={() => onDecrementItem(product)}
                  onRemove={() => onRemoveItem(product.id)}
                  onRequestItemDiscount={() => _onRequestItemDiscount(item, product)}
                  wholesaleEnabled={wholesaleEnabled}
                  onTogglePriceType={() => onTogglePriceType(item.product_id)}
                  onToggleSaleUnit={(nextUnit) => onToggleSaleUnit(product, nextUnit)}
                />
              );
            })}
          </div>

          {bundleExpansions.length > 0 && (
            <div data-sx="space-y-2">
              {bundleExpansions.map((expansion) => (
                <div
                  key={expansion.bundle.id}
                  {...stylex.props(u.rounded_lg, u.border, u.border_base_300, u.px_3, u.py_2)}
                >
                  <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                    <div {...stylex.props(u.min_w_0)}>
                      <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                        {expansion.bundle.name} × {expansion.quantity}
                      </p>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                        {expansion.lines
                          .map((line) => `${line.product.name} ×${line.quantity}`)
                          .join(', ')}
                      </p>
                      {expansion.discountTotal > 0 && (
                        <p {...stylex.props(u.text_xs, u.text_success, u.font_medium)}>
                          Diskon paket -Rp{expansion.discountTotal.toLocaleString('id-ID')}
                        </p>
                      )}
                    </div>
                    <MoneyText
                      amount={expansion.packageTotal}
                      className={[u.text_sm, u.font_bold, u.text_base_content]}
                    />
                  </div>
                  <div {...stylex.props(u.flex, u.justify_end, u.gap_1, u.mt_1)}>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => onDecrementBundle(expansion.bundle.id)}
                    >
                      Kurangi Paket
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => onAddBundle(expansion.bundle.id)}
                    >
                      Tambah Paket
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div
            {...stylex.props(u.pt_3, u.mt_3, u.border_t_dashed, u.border_base_300, u.text_sm)}
            data-sx="space-y-2"
          >
            <div {...stylex.props(u.flex, u.justify_between, u.text_base_content_75)}>
              <span>Subtotal ({totalItemUnits} barang)</span>
              <MoneyText amount={totals.grossSubtotal} />
            </div>

            {totals.discountTotal > 0 && (
              <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
                <span {...stylex.props(u.text_success, u.font_semibold)}>Diskon</span>
                <MoneyText
                  amount={-totals.discountTotal}
                  className={[u.text_success, u.font_semibold]}
                />
              </div>
            )}

            {settings?.tax_enabled && settings.tax_rate_percent > 0 && (
              <div {...stylex.props(u.flex, u.justify_between, u.text_base_content_75)}>
                <span>Pajak ({settings.tax_rate_percent}%)</span>
                <MoneyText amount={totals.taxTotal} />
              </div>
            )}

            <div
              {...stylex.props(
                u.flex,
                u.items_baseline,
                u.justify_between,
                u.pt_2,
                u.border_t_dashed,
                u.border_base_300,
              )}
            >
              <span {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>Total</span>
              <MoneyText
                variant="large"
                amount={finalGrandTotal}
                className={[u.text_2xl, u.font_bold, u.text_base_content]}
              />
            </div>

            {stockOverrideReason && (
              <Alert variant="warning" className={[u.py_2, u.text_xs]}>
                Override stok Admin aktif: {stockOverrideReason}
              </Alert>
            )}
          </div>
        </>
      )}
    </div>
  );
}
