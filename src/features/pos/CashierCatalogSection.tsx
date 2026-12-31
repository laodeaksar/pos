import * as stylex from '@stylexjs/stylex';
import type { RefObject } from 'react';
import { Clock, ReceiptText, ScanBarcode, XCircle } from 'lucide-react';
import { Badge, Button, EmptyState, IconButton, SearchInput, Tabs } from '@/components/ui';
import type { BundleRecord, ProductRecord } from '@/lib/db/schema';
import { catalogSectionStyles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import { BundleCard } from './BundleCard';
import { ProductCard } from './ProductCard';

export interface CategoryTabOption {
  value: string;
  label: string;
  count: number;
}

export interface CashierCatalogSectionProps {
  searchInputRef: RefObject<HTMLInputElement | null>;
  search: string;
  onSearchChange: (value: string) => void;
  onSearchSubmitEnter: (query: string) => void;
  searchSuggestions: string[];
  cameraBarcodeEnabled: boolean;
  onOpenCamera: () => void;
  hasLatestTransaction: boolean;
  onReopenLatestReceipt: () => void;
  heldCartsCount: number;
  onOpenHeldCarts: () => void;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  categoryTabItems: CategoryTabOption[];
  bundleEnabled: boolean;
  bundles: BundleRecord[];
  productMap: Map<string, ProductRecord>;
  quantityByBundleId: Map<string, number>;
  onAddBundle: (bundleId: string) => void;
  filteredProducts: ProductRecord[];
  categoryNameById: Map<string, string>;
  quantityByProductId: Map<string, number>;
  wholesaleEnabled?: boolean;
  expiryTrackingEnabled?: boolean;
  onAddProduct: (product: ProductRecord) => void;
  onResetFilters: () => void;
}

export function CashierCatalogSection({
  searchInputRef,
  search,
  onSearchChange,
  onSearchSubmitEnter,
  searchSuggestions,
  cameraBarcodeEnabled,
  onOpenCamera,
  hasLatestTransaction,
  onReopenLatestReceipt,
  heldCartsCount,
  onOpenHeldCarts,
  selectedCategory,
  onSelectCategory,
  categoryTabItems,
  bundleEnabled,
  bundles,
  productMap,
  quantityByBundleId,
  onAddBundle,
  filteredProducts,
  categoryNameById,
  quantityByProductId,
  wholesaleEnabled = false,
  expiryTrackingEnabled = false,
  onAddProduct,
  onResetFilters,
}: CashierCatalogSectionProps) {
  return (
    <section {...stylex.props(u.min_w_0, catalogSectionStyles.section)} data-sx="space-y-3.5">
      <div
        {...stylex.props(u.flex, u.gap_2_5)}
      >
        <div {...stylex.props(u.flex_1, u.min_w_0)}>
          <SearchInput
            ref={searchInputRef}
            value={search}
            onChange={onSearchChange}
            onSubmitEnter={onSearchSubmitEnter}
            placeholder="Cari produk atau SKU"
            suggestions={searchSuggestions}
          />
        </div>

        {cameraBarcodeEnabled && (
          <IconButton
            variant="outline"
            size="md"
            label="Pindai Kamera"
            icon={<ScanBarcode {...stylex.props(u.size_5)} aria-hidden="true" />}
            onClick={onOpenCamera}
          />
        )}

        {heldCartsCount > 0 && (
          <Button
            variant="outline"
            size="md"
            title="Keranjang tertunda (F4)"
            iconOnlyOnMobile
            leftIcon={<Clock {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={onOpenHeldCarts}
          >
            Tertunda
            <Badge variant="primary" size="xs">
              {heldCartsCount}
            </Badge>
          </Button>
        )}

        {hasLatestTransaction && (
          <Button
            variant="outline"
            size="md"
            title="Buka struk terakhir (F9)"
            iconOnlyOnMobile
            leftIcon={<ReceiptText {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={onReopenLatestReceipt}
          >
            Struk Terakhir
          </Button>
        )}
      </div>

      {/* Filter Kategori dengan komponen reusable Tabs */}
      <Tabs
        ariaLabel="Filter kategori produk"
        size="sm"
        value={selectedCategory}
        onChange={onSelectCategory}
        items={categoryTabItems}
      />

      {bundleEnabled && bundles.length > 0 && (
        <div data-sx="space-y-2">
          <h2 {...stylex.props(u.text_sm, u.font_bold, u.text_base_content)}>Paket Promo</h2>
          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_2,
              u.sm_grid_cols_3,
              u.xl_grid_cols_4,
              u.gap_2_5,
              u.sm_gap_3,
              u.combo_grid_cols_2_sm_grid_cols_3_xl_grid_cols_4_gap_2_5_sm_gap_3,
            )}
          >
            {bundles.map((bundle) => (
              <BundleCard
                key={bundle.id}
                bundle={bundle}
                productMap={productMap}
                quantityInCart={quantityByBundleId.get(bundle.id) ?? 0}
                onAdd={onAddBundle}
              />
            ))}
          </div>
        </div>
      )}

      {/* Grid Produk */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<XCircle {...stylex.props(u.size_6)} aria-hidden="true" />}
          title="Produk tidak ditemukan"
          description="Periksa ejaan nama/SKU atau hapus filter pencarian untuk melihat semua barang."
          action={
            search || selectedCategory !== 'all' ? (
              <Button variant="outline" onClick={onResetFilters}>
                Tampilkan Semua Produk
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          {...stylex.props(
            u.grid,
            u.grid_cols_2,
            u.sm_grid_cols_3,
            u.xl_grid_cols_4,
            u.gap_2_5,
            u.sm_gap_3,
            u.combo_grid_cols_2_sm_grid_cols_3_xl_grid_cols_4_gap_2_5_sm_gap_3,
          )}
        >
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              categoryName={
                product.category_id ? categoryNameById.get(product.category_id) : undefined
              }
              quantityInCart={quantityByProductId.get(product.id) ?? 0}
              wholesaleEnabled={wholesaleEnabled}
              expiryTrackingEnabled={expiryTrackingEnabled}
              onAdd={onAddProduct}
            />
          ))}
        </div>
      )}
    </section>
  );
}
