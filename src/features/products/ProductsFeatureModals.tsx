import type { BundleRecord, CategoryRecord, ProductRecord } from '@/lib/db/schema';
import { formatDateOnlyId } from '@/lib/format';
import { BundleManagerModal } from './BundleManagerModal';
import { PriceLabelsModal } from './PriceLabelsModal';
import { ProductCsvModal } from './ProductCsvModal';
import { ProductExpiryModal } from './ProductExpiryModal';
import { StockOpnameModal } from './StockOpnameModal';

export interface ProductsFeatureModalsProps {
  products: ProductRecord[];
  filteredProducts: ProductRecord[];
  categories: CategoryRecord[];
  bundles: BundleRecord[];
  defaultLowStockThreshold: number;
  priceLabelsEnabled: boolean;
  labelsOpen: boolean;
  onCloseLabels: () => void;
  bundlePromoEnabled: boolean;
  bundlesOpen: boolean;
  onCloseBundles: () => void;
  csvImportExportEnabled: boolean;
  canManageProducts: boolean;
  csvOpen: boolean;
  onCloseCsv: () => void;
  stockOpnameEnabled: boolean;
  canAdjustStock: boolean;
  opnameOpen: boolean;
  onCloseOpname: () => void;
  expiryTrackingEnabled: boolean;
  expiringProduct: ProductRecord | null;
  onCloseExpiring: () => void;
  onNotify: (message: string) => void;
}

/** Kumpulan modal fitur opsional pada halaman Produk & Stok agar ProductsPage tetap ringkas. */
export function ProductsFeatureModals({
  products,
  filteredProducts,
  categories,
  bundles,
  defaultLowStockThreshold,
  priceLabelsEnabled,
  labelsOpen,
  onCloseLabels,
  bundlePromoEnabled,
  bundlesOpen,
  onCloseBundles,
  csvImportExportEnabled,
  canManageProducts,
  csvOpen,
  onCloseCsv,
  stockOpnameEnabled,
  canAdjustStock,
  opnameOpen,
  onCloseOpname,
  expiryTrackingEnabled,
  expiringProduct,
  onCloseExpiring,
  onNotify,
}: ProductsFeatureModalsProps) {
  return (
    <>
      {priceLabelsEnabled && (
        <PriceLabelsModal open={labelsOpen} onClose={onCloseLabels} products={filteredProducts} />
      )}
      {bundlePromoEnabled && (
        <BundleManagerModal
          open={bundlesOpen}
          onClose={onCloseBundles}
          bundles={bundles}
          products={products}
          onChanged={onNotify}
        />
      )}
      {csvImportExportEnabled && canManageProducts && (
        <ProductCsvModal
          open={csvOpen}
          onClose={onCloseCsv}
          products={products}
          categories={categories}
          defaultLowStockThreshold={defaultLowStockThreshold}
          onImported={onNotify}
        />
      )}
      {stockOpnameEnabled && canAdjustStock && (
        <StockOpnameModal
          open={opnameOpen}
          onClose={onCloseOpname}
          products={products}
          categories={categories}
          onCompleted={onNotify}
        />
      )}
      {expiryTrackingEnabled && (
        <ProductExpiryModal
          open={expiringProduct !== null}
          onClose={onCloseExpiring}
          product={expiringProduct}
          onSaved={(updated) => {
            onNotify(
              updated.expiry_date
                ? `Kedaluwarsa "${updated.name}" diatur ke ${formatDateOnlyId(updated.expiry_date)}.`
                : `Tanggal kedaluwarsa "${updated.name}" dihapus.`,
            );
          }}
        />
      )}
    </>
  );
}
