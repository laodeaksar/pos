import * as stylex from '@stylexjs/stylex';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FolderCog,
  Package,
  PackageOpen,
  Plus,
  Printer,
} from 'lucide-react';
import {
  ActionMenu,
  Alert,
  Button,
  DataTable,
  EmptyState,
  LoadingState,
  PageHeader,
  StatCard,
  useConfirm,
  useToast,
  type ActionMenuItem,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { listBundles } from '@/lib/db/bundles.repo';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts, softDeleteProduct } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { matchesProductSearch, searchProductsIndexed } from '@/lib/db/search.repo';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { formatNumberId } from '@/lib/format';
import { formatProductSaleModeLabel, resolveProductSaleMode } from '@/lib/pack';
import { productBaseUnit } from '@/lib/unit';
import { u } from '@/styles/utilities';
import { CategoryManagerModal } from './CategoryManagerModal';
import { ProductBarcodeModal } from './ProductBarcodeModal';
import { ProductDiscountModal } from './ProductDiscountModal';
import { ProductFilterBar, type ProductStockFilter } from './ProductFilterBar';
import { ProductFormModal } from './ProductFormModal';
import { ProductMobileCardList } from './ProductMobileCardList';
import { ProductsFeatureModals } from './ProductsFeatureModals';
import { ProductUnitSaleModal } from './ProductUnitSaleModal';
import { ProductWholesaleModal } from './ProductWholesaleModal';
import { createProductColumns } from './products.columns';
import { buildRestockList } from './restock.logic';
import { RestockListModal } from './RestockListModal';
import { StockAdjustmentModal } from './StockAdjustmentModal';
import { StockHistoryModal } from './StockHistoryModal';

export function ProductsPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { user, can } = useAuth();
  const canManageProducts = can('products:manage');
  const canAdjustStock = can('stock:adjust');
  const canManageCategories = can('categories:manage');
  const db = getPosDatabase();

  const { data, error: dataError } = usePosLiveQueryState(async () => {
    const [products, categories, settings, bundles] = await Promise.all([
      listProducts({ includeInactive: true }, db),
      listActiveCategories(db),
      getStoreSettings(db),
      listBundles({ includeInactive: true }, db),
    ]);
    return { products, categories, settings, bundles };
  }, []);

  const routeSearch = useSearch({ from: '/_app/produk' });
  const navigate = useNavigate({ from: '/produk' });

  // Teks pencarian state lokal, bukan URL: mengetik/Backspace tidak memicu
  // navigasi router (akar crash SearchInput di Chrome Android).
  const [search, setSearch] = useState('');
  const selectedCategory = typeof routeSearch.category === 'string' ? routeSearch.category : 'all';
  const stockFilter: ProductStockFilter = routeSearch.stock ?? 'all';

  const setSelectedCategory = useCallback(
    (next: string) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          category: next === 'all' ? undefined : next,
        }),
        replace: true,
        resetScroll: false,
      });
    },
    [navigate],
  );

  const setStockFilter = useCallback(
    (next: ProductStockFilter) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          stock: next === 'all' ? undefined : next,
        }),
        replace: true,
        resetScroll: false,
      });
    },
    [navigate],
  );

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [adjustingProduct, setAdjustingProduct] = useState<ProductRecord | null>(null);
  const [barcodingProduct, setBarcodingProduct] = useState<ProductRecord | null>(null);
  const [unitSaleProduct, setUnitSaleProduct] = useState<ProductRecord | null>(null);
  const [discountingProduct, setDiscountingProduct] = useState<ProductRecord | null>(null);
  const [wholesaleProduct, setWholesaleProduct] = useState<ProductRecord | null>(null);
  const [expiringProduct, setExpiringProduct] = useState<ProductRecord | null>(null);
  const [historyProduct, setHistoryProduct] = useState<ProductRecord | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [bundlesOpen, setBundlesOpen] = useState(false);
  const [restockOpen, setRestockOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [opnameOpen, setOpnameOpen] = useState(false);

  const products = useMemo(() => data?.products ?? [], [data?.products]);
  const categories = useMemo(() => data?.categories ?? [], [data?.categories]);
  const defaultLowStockThreshold = data?.settings?.default_low_stock_threshold ?? 5;
  const wholesaleEnabled = isFeatureEnabled(data?.settings, 'wholesale_price');
  const bundlePromoEnabled = isFeatureEnabled(data?.settings, 'bundle_promo');
  const priceLabelsEnabled = isFeatureEnabled(data?.settings, 'price_labels');
  const csvImportExportEnabled = isFeatureEnabled(data?.settings, 'product_csv_import_export');
  const stockOpnameEnabled = isFeatureEnabled(data?.settings, 'stock_opname');
  const expiryTrackingEnabled = isFeatureEnabled(data?.settings, 'expiry_tracking');

  const searchSuggestions = useMemo(
    () => products.flatMap((p) => [p.name, p.sku]),
    [products],
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const categoryTabItems = useMemo(() => {
    const countByCategory = new Map<string, number>();
    for (const p of products) {
      if (p.category_id) {
        countByCategory.set(p.category_id, (countByCategory.get(p.category_id) ?? 0) + 1);
      }
    }
    return [
      { value: 'all', label: 'Semua Kategori', count: products.length },
      ...categories.map((cat) => ({
        value: cat.id,
        label: cat.name,
        count: countByCategory.get(cat.id) ?? 0,
      })),
    ];
  }, [products, categories]);

  const metrics = useMemo(() => {
    const active = products.filter((p) => p.is_active);
    const lowStock = active.filter(
      (p) => p.stock_on_hand > 0 && p.stock_on_hand <= p.low_stock_threshold,
    );
    const outOfStock = active.filter((p) => p.stock_on_hand <= 0);
    return {
      totalActive: active.length,
      lowCount: lowStock.length,
      outCount: outOfStock.length,
      categoryCount: categories.length,
    };
  }, [products, categories]);

  const indexedProductIds = useLiveQuery(async () => {
    const q = search.trim();
    if (!q) return null;
    const matched = await searchProductsIndexed(q, { includeInactive: true }, db);
    return new Set(matched.map((item) => item.id));
  }, [search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (
        stockFilter === 'low' &&
        !(p.stock_on_hand > 0 && p.stock_on_hand <= p.low_stock_threshold)
      ) {
        return false;
      }
      if (stockFilter === 'out' && p.stock_on_hand > 0) {
        return false;
      }
      if (!q) return true;
      if (indexedProductIds) return indexedProductIds.has(p.id);
      return matchesProductSearch(p, q);
    });
  }, [products, search, selectedCategory, stockFilter, indexedProductIds]);

  const restockItems = useMemo(
    () => buildRestockList(filteredProducts, categoryNameById),
    [filteredProducts, categoryNameById],
  );

  const restockFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedCategory !== 'all') {
      parts.push(`Kategori: ${categoryNameById.get(selectedCategory) ?? 'Dipilih'}`);
    } else {
      parts.push('Semua kategori');
    }
    if (stockFilter === 'low') parts.push('Status: Menipis');
    else if (stockFilter === 'out') parts.push('Status: Habis');
    else parts.push('Status: Semua stok');
    const q = search.trim();
    if (q) parts.push(`Pencarian: "${q}"`);
    return parts.join(' · ');
  }, [selectedCategory, categoryNameById, stockFilter, search]);

  const handleDeleteProduct = useCallback(
    async (product: ProductRecord) => {
      const confirmed = await confirm({
        title: 'Hapus Produk?',
        message: (
          <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
            Produk <strong>{product.name}</strong> akan dihapus dari katalog kasir. Riwayat
            penjualan dan riwayat stok lama tetap tersimpan utuh.
          </p>
        ),
        confirmLabel: 'Hapus',
        cancelLabel: 'Batal',
        confirmVariant: 'error',
      });
      if (!confirmed) return;

      try {
        await softDeleteProduct(product.id, db, user?.role);
        showToast(`Produk "${product.name}" dihapus dari daftar aktif.`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus produk.', 'error');
      }
    },
    [confirm, db, showToast, user?.role],
  );

  const handleEditProduct = useCallback((product: ProductRecord) => {
    setEditingProduct(product);
    setProductModalOpen(true);
  }, []);

  const productColumns = useMemo(
    () =>
      createProductColumns({
        categoryNameById,
        canManageProducts,
        canAdjustStock,
        wholesaleEnabled,
        expiryTrackingEnabled,
        onAdjustStock: setAdjustingProduct,
        onEditBarcode: setBarcodingProduct,
        onEditUnitSale: setUnitSaleProduct,
        onEditDiscount: setDiscountingProduct,
        onEditWholesale: setWholesaleProduct,
        onEditExpiry: setExpiringProduct,
        onShowHistory: setHistoryProduct,
        onEdit: handleEditProduct,
        onDelete: (product) => void handleDeleteProduct(product),
      }),
    [
      categoryNameById,
      canManageProducts,
      canAdjustStock,
      wholesaleEnabled,
      expiryTrackingEnabled,
      handleEditProduct,
      handleDeleteProduct,
    ],
  );

  const headerMenuItems = useMemo<ActionMenuItem[]>(() => {
    const items: ActionMenuItem[] = [
      {
        id: 'restock',
        label: 'Daftar Restok',
        icon: <ClipboardList {...stylex.props(u.size_4)} aria-hidden="true" />,
        badge: formatNumberId(restockItems.length),
        onSelect: () => setRestockOpen(true),
      },
    ];
    if (canManageCategories) {
      items.push({
        id: 'categories',
        label: 'Kategori',
        icon: <FolderCog {...stylex.props(u.size_4)} aria-hidden="true" />,
        badge: formatNumberId(metrics.categoryCount),
        onSelect: () => setCategoryModalOpen(true),
      });
    }
    if (bundlePromoEnabled) {
      items.push({
        id: 'bundles',
        label: 'Paket Promo',
        icon: <PackageOpen {...stylex.props(u.size_4)} aria-hidden="true" />,
        onSelect: () => setBundlesOpen(true),
      });
    }
    if (priceLabelsEnabled) {
      items.push({
        id: 'price-labels',
        label: 'Cetak Label',
        icon: <Printer {...stylex.props(u.size_4)} aria-hidden="true" />,
        onSelect: () => setLabelsOpen(true),
      });
    }
    if (csvImportExportEnabled && canManageProducts) {
      items.push({
        id: 'csv-import-export',
        label: 'Impor / Ekspor CSV',
        icon: <FileSpreadsheet {...stylex.props(u.size_4)} aria-hidden="true" />,
        onSelect: () => setCsvOpen(true),
      });
    }
    if (stockOpnameEnabled && canAdjustStock) {
      items.push({
        id: 'stock-opname',
        label: 'Stok Opname',
        icon: <ClipboardCheck {...stylex.props(u.size_4)} aria-hidden="true" />,
        onSelect: () => setOpnameOpen(true),
      });
    }
    return items;
  }, [
    restockItems.length,
    canManageCategories,
    canManageProducts,
    canAdjustStock,
    metrics.categoryCount,
    bundlePromoEnabled,
    priceLabelsEnabled,
    csvImportExportEnabled,
    stockOpnameEnabled,
  ]);

  if (dataError && !data) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Data Produk Lokal"
        action={
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Muat Ulang
          </Button>
        }
      >
        {dataError.message}
      </Alert>
    );
  }

  if (!data) {
    return <LoadingState label="Memuat daftar produk & stok dari penyimpanan lokal..." />;
  }

  return (
    <div data-sx="space-y-5">
      <PageHeader
        title="Produk & Stok"
        description={
          canManageProducts
            ? 'Kelola katalog barang, kategori, harga jual, dan riwayat pergerakan stok langsung dari perangkat.'
            : 'Lihat daftar produk, harga jual, ketersediaan stok, dan riwayat pergerakan barang.'
        }
        actions={
          canManageProducts ? (
            <>
              <Button
                variant="primary"
                leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={() => {
                  setEditingProduct(null);
                  setProductModalOpen(true);
                }}
              >
                Tambah Produk
              </Button>
              <ActionMenu
                triggerLabel="Menu aksi produk"
                menuLabel="Aksi lain halaman Produk & Stok"
                items={headerMenuItems}
              />
            </>
          ) : (
            <Button
              variant="outline"
              leftIcon={<ClipboardList {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => setRestockOpen(true)}
            >
              Daftar Restok ({formatNumberId(restockItems.length)})
            </Button>
          )
        }
      />

      {!canManageProducts && (
        <Alert variant="info" title="Mode Kasir (Hanya Lihat)">
          Anda dapat memeriksa harga dan ketersediaan stok barang. Penambahan produk, perubahan
          harga, dan penyesuaian stok manual hanya dapat dilakukan oleh akun Admin.
        </Alert>
      )}

      {/* Ringkasan stok */}
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_2,
          u.lg_grid_cols_4,
          u.gap_3,
          u.combo_grid_cols_2_lg_grid_cols_4,
        )}
      >
        <StatCard label="Produk Aktif" size="hero" value={formatNumberId(metrics.totalActive)} />
        <StatCard
          label="Stok Menipis"
          tone={metrics.lowCount > 0 ? 'warning' : 'default'}
          value={formatNumberId(metrics.lowCount)}
        />
        <StatCard
          label="Stok Habis"
          tone={metrics.outCount > 0 ? 'error' : 'default'}
          value={formatNumberId(metrics.outCount)}
        />
        <StatCard label="Kategori" value={formatNumberId(metrics.categoryCount)} />
      </div>

      {/* Pencarian & Filter */}
      <ProductFilterBar
        search={search}
        onSearchChange={setSearch}
        searchSuggestions={searchSuggestions}
        stockFilter={stockFilter}
        onStockFilterChange={setStockFilter}
        lowCount={metrics.lowCount}
        outCount={metrics.outCount}
        selectedCategory={selectedCategory}
        onSelectedCategoryChange={setSelectedCategory}
        categoryTabItems={categoryTabItems}
      />

      {/* Desktop Table */}
      <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
        <DataTable
          resetPageKey={`${search}|${selectedCategory}|${stockFilter}`}
          pageSize={25}
          caption="Daftar produk dan stok lokal"
          rows={filteredProducts}
          rowKey={(row) => row.id}
          emptyState={
            <EmptyState
              icon={<Package {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Produk tidak ditemukan"
              description="Ubah kata kunci pencarian atau tambahkan produk baru ke toko Anda."
              action={
                canManageProducts ? (
                  <Button
                    variant="primary"
                    leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={() => { setEditingProduct(null); setProductModalOpen(true); }}
                  >
                    Tambah Produk
                  </Button>
                ) : undefined
              }
            />
          }
          columns={productColumns}
        />
      </div>

      {/* Mobile Cards */}
      <ProductMobileCardList
        products={filteredProducts}
        categoryNameById={categoryNameById}
        canManageProducts={canManageProducts}
        canAdjustStock={canAdjustStock}
        wholesaleEnabled={wholesaleEnabled}
        expiryTrackingEnabled={expiryTrackingEnabled}
        onShowHistory={setHistoryProduct}
        onAdjustStock={setAdjustingProduct}
        onEditBarcode={setBarcodingProduct}
        onEditUnitSale={setUnitSaleProduct}
        onEditDiscount={setDiscountingProduct}
        onEditWholesale={setWholesaleProduct}
        onEditExpiry={setExpiringProduct}
        onEdit={handleEditProduct}
        onDelete={(product) => void handleDeleteProduct(product)}
      />

      {/* Modals (semua memakai satu komponen reusable Modal / FormModal) */}
      <ProductFormModal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        categories={categories}
        editingProduct={editingProduct}
        defaultLowStockThreshold={defaultLowStockThreshold}
        onSaved={(saved, isEdit) => {
          showToast(
            isEdit
              ? `Produk "${saved.name}" diperbarui.`
              : `Produk "${saved.name}" berhasil ditambahkan (stok awal: ${formatNumberId(saved.stock_on_hand)} ${productBaseUnit(saved)}).`,
            'success',
          );
        }}
      />

      <CategoryManagerModal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        categories={categories}
        onChanged={(msg) => showToast(msg, 'success')}
      />

      <StockAdjustmentModal
        open={adjustingProduct !== null}
        onClose={() => setAdjustingProduct(null)}
        product={adjustingProduct}
        onAdjusted={(prod, delta) => {
          showToast(
            `Stok ${prod.name} ${delta > 0 ? `bertambah ${delta}` : `berkurang ${Math.abs(delta)}`} (sisa ${prod.stock_on_hand}).`,
            'success',
          );
        }}
      />

      <ProductBarcodeModal
        open={barcodingProduct !== null}
        onClose={() => setBarcodingProduct(null)}
        product={barcodingProduct}
        cameraBarcodeEnabled={isFeatureEnabled(data?.settings, 'camera_barcode')}
        onSaved={(updated) => {
          showToast(
            updated.barcode
              ? `Barcode "${updated.name}" disimpan (${updated.barcode}).`
              : `Barcode "${updated.name}" dihapus.`,
            'success',
          );
        }}
      />

      <ProductDiscountModal
        open={discountingProduct !== null}
        onClose={() => setDiscountingProduct(null)}
        product={discountingProduct}
        onSaved={(updated) => {
          showToast(
            updated.discount_percent && updated.discount_percent > 0
              ? `Diskon kemasan "${updated.name}" diatur menjadi ${updated.discount_percent}%.`
              : `Diskon kemasan "${updated.name}" dihapus.`,
            'success',
          );
        }}
      />

      <ProductUnitSaleModal
        open={unitSaleProduct !== null}
        onClose={() => setUnitSaleProduct(null)}
        product={unitSaleProduct}
        onSaved={(updated) => {
          const modeLabel = formatProductSaleModeLabel(
            resolveProductSaleMode(updated),
            productBaseUnit(updated),
          );
          showToast(`Penjualan "${updated.name}" diatur ke ${modeLabel}.`, 'success');
        }}
      />

      {wholesaleEnabled && (
        <ProductWholesaleModal
          open={wholesaleProduct !== null}
          onClose={() => setWholesaleProduct(null)}
          product={wholesaleProduct}
          onSaved={(updated) => {
            showToast(
              updated.wholesale_price != null && updated.wholesale_min_qty != null
                ? `Harga grosir "${updated.name}" disimpan.`
                : `Harga grosir "${updated.name}" dihapus.`,
              'success',
            );
          }}
        />
      )}

      <StockHistoryModal
        open={historyProduct !== null}
        onClose={() => setHistoryProduct(null)}
        product={historyProduct}
      />

      <RestockListModal
        open={restockOpen}
        onClose={() => setRestockOpen(false)}
        items={restockItems}
        storeName={data.settings?.store_name}
        filterSummary={restockFilterSummary}
        canAdjustStock={canAdjustStock}
        onAdjustStock={(product) => {
          setRestockOpen(false);
          setAdjustingProduct(product);
        }}
      />

      <ProductsFeatureModals
        products={products}
        filteredProducts={filteredProducts}
        categories={categories}
        bundles={data.bundles}
        defaultLowStockThreshold={defaultLowStockThreshold}
        priceLabelsEnabled={priceLabelsEnabled}
        labelsOpen={labelsOpen}
        onCloseLabels={() => setLabelsOpen(false)}
        bundlePromoEnabled={bundlePromoEnabled}
        bundlesOpen={bundlesOpen}
        onCloseBundles={() => setBundlesOpen(false)}
        csvImportExportEnabled={csvImportExportEnabled}
        canManageProducts={canManageProducts}
        csvOpen={csvOpen}
        onCloseCsv={() => setCsvOpen(false)}
        stockOpnameEnabled={stockOpnameEnabled}
        canAdjustStock={canAdjustStock}
        opnameOpen={opnameOpen}
        onCloseOpname={() => setOpnameOpen(false)}
        expiryTrackingEnabled={expiryTrackingEnabled}
        expiringProduct={expiringProduct}
        onCloseExpiring={() => setExpiringProduct(null)}
        onNotify={(msg) => showToast(msg, 'success')}
      />
    </div>
  );
}
