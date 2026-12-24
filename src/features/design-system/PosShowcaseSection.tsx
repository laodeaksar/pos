import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, Card, Tabs, useToast } from '@/components/ui';
import { BundleCard } from '@/features/pos/BundleCard';
import { CartItemRow } from '@/features/pos/CartItemRow';
import { ProductCard } from '@/features/pos/ProductCard';
import { ReceiptPreview } from '@/features/pos/ReceiptPreview';
import type { CartDraftItem, ProductRecord } from '@/lib/db/schema';
import { u } from '@/styles/utilities';
import {
  INITIAL_SAMPLE_CART,
  SAMPLE_BUNDLES,
  SAMPLE_CATEGORY_MAP,
  SAMPLE_PRODUCTS,
  SAMPLE_PRODUCT_MAP,
  SAMPLE_RECEIPT_DETAIL,
  SAMPLE_RECEIPT_SETTINGS,
} from './fixtures';

const styles = stylex.create({
  sectionAnchor: { scrollMarginTop: '5.5rem' },
  cardsGrid: {
    display: 'grid',
    gridTemplateColumns: {
      default: 'repeat(1, minmax(0, 1fr))',
      '@media (min-width: 36rem)': 'repeat(2, minmax(0, 1fr))',
      '@media (min-width: 72rem)': 'repeat(4, minmax(0, 1fr))',
    },
    gap: '0.75rem',
  },
  bundlesGrid: {
    display: 'grid',
    gridTemplateColumns: {
      default: 'repeat(1, minmax(0, 1fr))',
      '@media (min-width: 36rem)': 'repeat(2, minmax(0, 1fr))',
    },
    gap: '0.75rem',
  },
});

export interface PosShowcaseSectionProps {
  visibleIds: Set<string>;
}

export function PosShowcaseSection({ visibleIds }: PosShowcaseSectionProps) {
  const { showToast } = useToast();

  const [sampleCart, setSampleCart] = useState<CartDraftItem[]>(INITIAL_SAMPLE_CART);
  const [bundleQtyMap, setBundleQtyMap] = useState<Record<string, number>>({ 'ds-bun-1': 1 });
  const [receiptWidth, setReceiptWidth] = useState<'58' | '80'>('58');

  const quantityByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of sampleCart) {
      map.set(item.product_id, item.quantity);
    }
    return map;
  }, [sampleCart]);

  const handleAddSampleProduct = (product: ProductRecord) => {
    setSampleCart((prev) => {
      const existing = prev.find((item) => item.product_id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product_id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...prev,
        {
          product_id: product.id,
          quantity: 1,
          discount_type: 'none',
          discount_value: 0,
          price_type: 'retail',
        },
      ];
    });
  };

  const handleDecrementSampleProduct = (productId: string) => {
    setSampleCart((prev) =>
      prev.flatMap((item) => {
        if (item.product_id !== productId) return [item];
        return item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : [];
      }),
    );
  };

  const handleRemoveSampleProduct = (productId: string) => {
    setSampleCart((prev) => prev.filter((item) => item.product_id !== productId));
  };

  const handleToggleSamplePriceType = (productId: string) => {
    setSampleCart((prev) =>
      prev.map((item) =>
        item.product_id === productId
          ? { ...item, price_type: item.price_type === 'wholesale' ? 'retail' : 'wholesale' }
          : item,
      ),
    );
  };

  const handleAddSampleBundle = (bundleId: string) => {
    setBundleQtyMap((prev) => ({
      ...prev,
      [bundleId]: (prev[bundleId] ?? 0) + 1,
    }));
  };

  const handleResetSandbox = () => {
    setSampleCart(INITIAL_SAMPLE_CART);
    setBundleQtyMap({ 'ds-bun-1': 1 });
    showToast('Sandbox keranjang POS direset ke contoh awal.', 'info');
  };

  const receiptSettings = useMemo(
    () => ({
      ...SAMPLE_RECEIPT_SETTINGS,
      receipt_width_mm: receiptWidth === '80' ? (80 as const) : (58 as const),
    }),
    [receiptWidth],
  );

  return (
    <>
      {visibleIds.has('pos-katalog-keranjang') && (
        <div id="pos-katalog-keranjang" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="ProductCard, BundleCard & CartItemRow"
            subtitle="Ketuk kartu produk atau paket promo untuk menguji badge jumlah tanpa pergeseran judul, lalu atur jumlah langsung di baris keranjang."
            actions={
              <Button
                size="xs"
                variant="outline"
                leftIcon={<RotateCcw {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={handleResetSandbox}
              >
                Reset Contoh
              </Button>
            }
          >
            <div data-sx="space-y-5">
              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  ProductCard (baris atas terkunci h-6 agar nama produk diam saat dipilih)
                </p>
                <div {...stylex.props(styles.cardsGrid)}>
                  {SAMPLE_PRODUCTS.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      categoryName={
                        product.category_id
                          ? SAMPLE_CATEGORY_MAP.get(product.category_id)
                          : undefined
                      }
                      quantityInCart={quantityByProductId.get(product.id) ?? 0}
                      onAdd={handleAddSampleProduct}
                    />
                  ))}
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  BundleCard (selaras dengan ProductCard: hover, status aktif, badge jumlah)
                </p>
                <div {...stylex.props(styles.bundlesGrid)}>
                  {SAMPLE_BUNDLES.map((bundle) => (
                    <BundleCard
                      key={bundle.id}
                      bundle={bundle}
                      productMap={SAMPLE_PRODUCT_MAP}
                      quantityInCart={bundleQtyMap[bundle.id] ?? 0}
                      onAdd={handleAddSampleBundle}
                    />
                  ))}
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  CartItemRow (terhubung langsung ke ProductCard di atas)
                </p>
                <div
                  {...stylex.props(u.rounded_lg, u.border, u.border_base_300, u.bg_base_100, u.px_4)}
                  data-sx="divide-y divide-base-300/80"
                >
                  {sampleCart.length === 0 ? (
                    <p {...stylex.props(u.py_6, u.text_center, u.text_xs, u.text_base_content_60)}>
                      Keranjang contoh kosong. Ketuk salah satu ProductCard di atas untuk menambahkan.
                    </p>
                  ) : (
                    sampleCart.map((item) => {
                      const product = SAMPLE_PRODUCT_MAP.get(item.product_id);
                      if (!product) return null;
                      return (
                        <CartItemRow
                          key={item.product_id}
                          item={item}
                          product={product}
                          onIncrement={() => handleAddSampleProduct(product)}
                          onDecrement={() => handleDecrementSampleProduct(product.id)}
                          onRemove={() => handleRemoveSampleProduct(product.id)}
                          onRequestItemDiscount={() =>
                            showToast(`Demo tombol diskon item untuk ${product.name}.`, 'info')
                          }
                          wholesaleEnabled={true}
                          onTogglePriceType={() => handleToggleSamplePriceType(product.id)}
                        />
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {visibleIds.has('pos-struk') && (
        <div id="pos-struk" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Pratinjau Struk Termal (58 mm / 80 mm)"
            subtitle="Komponen ReceiptPreview dengan kertas termal monospasi dan pemformatan nominal Rupiah."
            actions={
              <Tabs
                ariaLabel="Ukuran kertas struk"
                size="sm"
                value={receiptWidth}
                onChange={(val) => setReceiptWidth(val === '80' ? '80' : '58')}
                items={[
                  { value: '58', label: '58 mm' },
                  { value: '80', label: '80 mm' },
                ]}
              />
            }
          >
            <div
              {...stylex.props(
                u.rounded_lg,
                u.border,
                u.border_base_300,
                u.bg_base_200_40,
                u.p_4,
                u.overflow_x_auto,
              )}
            >
              <ReceiptPreview
                detail={SAMPLE_RECEIPT_DETAIL}
                settings={receiptSettings}
                cashierName="Kasir Contoh"
              />
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
