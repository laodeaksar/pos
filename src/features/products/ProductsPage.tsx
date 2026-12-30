import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  ClipboardList,
  FolderCog,
  MoreVertical,
  Package,
  PackageOpen,
  Pencil,
  Percent,
  Printer,
  Plus,
  ScanBarcode,
  Trash2,
} from 'lucide-react';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  DataTable,
  EmptyState,
  IconButton,
  LoadingState,
  MoneyText,
  PageHeader,
  SearchInput,
  StockBadge,
  Tabs,
  useConfirm,
  useToast,
  type ActionMenuItem,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { listBundles } from '@/lib/db/bundles.repo';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { getPosDatabase } from '@/lib/db/database';
import { useLiveQuery } from 'dexie-react-hooks';
import { listProducts, softDeleteProduct } from '@/lib/db/products.repo';
import { matchesProductSearch, searchProductsIndexed } from '@/lib/db/search.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import type { ProductRecord } from '@/lib/db/schema';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { formatNumberId, formatRupiah } from '@/lib/format';
import { resolvePackDiscountedPricing } from '@/lib/pack';
import { evaluateProductWholesaleConfig } from '@/lib/wholesale';
import { productListStyles as styles } from '@/styles/controls/table';
import { CategoryManagerModal } from './CategoryManagerModal';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { BundleManagerModal } from './BundleManagerModal';
import { PriceLabelsModal } from './PriceLabelsModal';
import { ProductBarcodeModal } from './ProductBarcodeModal';
import { ProductDiscountModal } from './ProductDiscountModal';
import { ProductFormModal } from './ProductFormModal';
import { RestockListModal } from './RestockListModal';
import { StockAdjustmentModal } from './StockAdjustmentModal';
import { StockHistoryModal } from './StockHistoryModal';
import { createProductColumns } from './products.columns';
import { buildRestockList } from './restock.logic';

type StockFilter = 'all' | 'low' | 'out';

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
  const stockFilter: StockFilter = routeSearch.stock ?? 'all';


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
    (next: StockFilter) => {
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
  const [discountingProduct, setDiscountingProduct] = useState<ProductRecord | null>(null);
  const [historyProduct, setHistoryProduct] = useState<ProductRecord | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [bundlesOpen, setBundlesOpen] = useState(false);
  const [restockOpen, setRestockOpen] = useState(false);

  const products = useMemo(() => data?.products ?? [], [data?.products]);
  const categories = useMemo(() => data?.categories ?? [], [data?.categories]);
  const defaultLowStockThreshold = data?.settings?.default_low_stock_threshold ?? 5;
  const wholesaleEnabled = isFeatureEnabled(data?.settings, 'wholesale_price');
  const bundlePromoEnabled = isFeatureEnabled(data?.settings, 'bundle_promo');
  const priceLabelsEnabled = isFeatureEnabled(data?.settings, 'price_labels');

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
      if (stockFilter === 'low' && !(p.stock_on_hand > 0 && p.stock_on_hand <= p.low_stock_threshold)) {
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

  const handleDeleteProduct = async (product: ProductRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Produk?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Produk <strong>{product.name}</strong> akan dihapus dari katalog kasir. Riwayat penjualan
          dan riwayat stok lama tetap tersimpan utuh.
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
  };

  const productColumns = useMemo(
    () =>
      createProductColumns({
        categoryNameById,
        canManageProducts,
        canAdjustStock,
        wholesaleEnabled,
        onAdjustStock: setAdjustingProduct,
        onEditBarcode: setBarcodingProduct,
        onEditDiscount: setDiscountingProduct,
        onShowHistory: setHistoryProduct,
        onEdit: (product) => {
          setEditingProduct(product);
          setProductModalOpen(true);
        },
        onDelete: (product) => void handleDeleteProduct(product),
      }),
    // handleDeleteProduct membaca state terbaru lewat closure; kolom dibuat
    // ulang saat dependensi tampilannya berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categoryNameById, canManageProducts, canAdjustStock, wholesaleEnabled],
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
    return items;
  }, [
    restockItems.length,
    canManageCategories,
    metrics.categoryCount,
    bundlePromoEnabled,
    priceLabelsEnabled,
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
      <div {...stylex.props(u.grid, u.grid_cols_3, u.lg_grid_cols_5, u.gap_3, u.combo_grid_cols_3_lg_grid_cols_5)}>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4, u.combo_col_span_3_lg_col_span_2)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Produk Aktif</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.sm_text_3xl, u.font_bold, u.font_money_large, u.tabular_nums, u.text_base_content, u.combo_text_2xl_sm_text_3xl)}>
            {formatNumberId(metrics.totalActive)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            {metrics.lowCount + metrics.outCount > 0
              ? `${formatNumberId(metrics.lowCount + metrics.outCount)} produk perlu restok`
              : 'Semua stok aman'}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Stok Menipis</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.font_bold, u.font_money, u.tabular_nums, metrics.lowCount > 0 ? u.text_warning : u.text_base_content)}>
            {formatNumberId(metrics.lowCount)}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Stok Habis</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.font_bold, u.font_money, u.tabular_nums, metrics.outCount > 0 ? u.text_error : u.text_base_content)}>
            {formatNumberId(metrics.outCount)}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Kategori</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.font_bold, u.font_money, u.tabular_nums, u.text_base_content)}>
            {formatNumberId(metrics.categoryCount)}
          </p>
        </div>
      </div>

      {/* Pencarian & Filter */}
      <div data-sx="space-y-3">
        <div {...stylex.props(u.flex, u.flex_col, u.gap_3, u.lg_flex_row, u.lg_items_center, u.lg_justify_between, u.combo_flex_col_lg_flex_row)}>
          <div {...stylex.props(u.w_full, u.lg_max_w_md)}>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Cari produk atau SKU"
              suggestions={searchSuggestions}
            />
          </div>

          {/* Filter status stok */}
          <Tabs
            ariaLabel="Filter status stok"
            size="sm"
            value={stockFilter}
            onChange={setStockFilter}
            items={[
              { value: 'all', label: 'Semua Stok' },
              { value: 'low', label: 'Menipis', count: metrics.lowCount },
              { value: 'out', label: 'Habis', count: metrics.outCount },
            ]}
          />
        </div>

        {/* Filter Kategori dengan komponen reusable Tabs (daisyUI tabs-box tabs-sm) */}
        <Tabs
          ariaLabel="Filter kategori produk"
          size="sm"
          value={selectedCategory}
          onChange={setSelectedCategory}
          items={categoryTabItems}
        />
      </div>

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
                    onClick={() => {
                      setEditingProduct(null);
                      setProductModalOpen(true);
                    }}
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
      <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Package {...stylex.props(u.size_6)} aria-hidden="true" />}
            title="Produk tidak ditemukan"
            description="Coba kata kunci lain atau tambah produk baru."
          />
        ) : (
          filteredProducts.map((p) => {
            const packPricing = resolvePackDiscountedPricing(p);
            const wholesaleEval = wholesaleEnabled ? evaluateProductWholesaleConfig(p) : null;
            const containerLabel = packContainerLabel(productBaseUnit(p));
            const containerLower = containerLabel.toLowerCase();
            return (
              <div
                key={p.id}
                {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_3_5)} data-sx="space-y-2.5"
              >
                <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <button
                      type="button"
                      onClick={() => setHistoryProduct(p)}
                      aria-label={`Riwayat stok ${p.name}`}
                      {...stylex.props(styles.titleButton, u.font_semibold, u.leading_snug)}
                    >
                      {p.name}
                    </button>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5, u.font_money)}>
                      {p.sku}
                      {p.barcode ? ` · ${p.barcode}` : ''} ·{' '}
                      {p.category_id ? categoryNameById.get(p.category_id) ?? 'Umum' : 'Umum'}
                    </p>
                  </div>
                  <StockBadge
                    stock={p.stock_on_hand}
                    unit={productBaseUnit(p)}
                    lowStockThreshold={p.low_stock_threshold}
                    onClick={canAdjustStock ? () => setAdjustingProduct(p) : undefined}
                    ariaLabel={`Sesuaikan stok ${p.name}`}
                  />
                </div>

                <div {...stylex.props(u.flex_between, u.gap_2, u.pt_1, u.border_t, u.border_base_300_70)}>
                  <div {...stylex.props(u.flex_col_box, u.min_w_0)}>
                    <MoneyText
                      amount={p.price}
                      className={[u.text_base, u.font_bold, u.text_base_content]}
                    />
                    {packPricing.hasPack &&
                      packPricing.discountPercent > 0 &&
                      packPricing.originalPackPrice != null &&
                      packPricing.finalPackPrice != null && (
                        <div {...stylex.props(u.inline_flex, u.flex_wrap, u.items_baseline, u.gap_1)}>
                          <span {...stylex.props(u.text_xs, u.text_base_content_65)}>
                            {containerLabel} ({packPricing.packSize} {productBaseUnit(p)})
                          </span>
                          <MoneyText
                            amount={packPricing.originalPackPrice}
                            className={[u.text_xs, u.text_base_content_65, u.line_through]}
                          />
                          <MoneyText
                            amount={packPricing.finalPackPrice}
                            className={[u.text_xs, u.font_semibold, u.text_primary]}
                          />
                          <Badge variant="primary" size="xs">
                            -{packPricing.discountPercent}%
                          </Badge>
                        </div>
                      )}
                    {wholesaleEval?.configured && wholesaleEval.blockedByPurchaseCost && (
                      <p
                        title={`Harga grosir ${formatRupiah(wholesaleEval.wholesalePrice!)} ≤ harga beli per ${containerLower} ${formatRupiah(wholesaleEval.packPurchaseCost!)}`}
                        {...stylex.props(u.text_xs, u.font_medium, u.text_warning)}
                      >
                        Grosir nonaktif (≤ modal)
                      </p>
                    )}
                    {wholesaleEval?.isActive &&
                      wholesaleEval.wholesaleMinQty != null &&
                      wholesaleEval.wholesalePrice != null && (
                        <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                          Grosir ≥ {wholesaleEval.wholesaleMinQty} {containerLower} ·{' '}
                          <MoneyText amount={wholesaleEval.wholesalePrice} className={[u.font_medium]} />
                        </p>
                      )}
                  </div>
                  <div {...stylex.props(u.flex_center_y, u.gap_1, u.shrink_0)}>
                    {canManageProducts && (
                      <>
                        <ActionMenu
                          variant="ghost"
                          size="sm"
                          menuWidth={248}
                          triggerLabel={`Menu barcode dan diskon ${p.name}`}
                          menuLabel={`Barcode dan diskon ${p.name}`}
                          triggerIcon={<MoreVertical {...stylex.props(u.size_4)} aria-hidden="true" />}
                          items={[
                            {
                              id: 'barcode',
                              label: 'Atur Barcode',
                              icon: <ScanBarcode {...stylex.props(u.size_4)} aria-hidden="true" />,
                              badge: p.barcode
                                ? p.barcode.length > 14
                                  ? `${p.barcode.slice(0, 12)}…`
                                  : p.barcode
                                : undefined,
                              onSelect: () => setBarcodingProduct(p),
                            },
                            {
                              id: 'discount',
                              label: `Atur Diskon ${containerLabel}`,
                              icon: <Percent {...stylex.props(u.size_4)} aria-hidden="true" />,
                              badge:
                                packPricing.discountPercent > 0
                                  ? `${packPricing.discountPercent}%`
                                  : undefined,
                              disabled: !packPricing.hasPack,
                              onSelect: () => setDiscountingProduct(p),
                            },
                          ]}
                        />
                        <IconButton
                          size="sm"
                          label={`Ubah ${p.name}`}
                          onClick={() => {
                            setEditingProduct(p);
                            setProductModalOpen(true);
                          }}
                          icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                        />
                        <IconButton
                          size="sm"
                          label={`Hapus ${p.name}`}
                          className={[u.text_base_content_65, u.hover_text_error, u.hover_bg_error_10]}
                          onClick={() => void handleDeleteProduct(p)}
                          icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modals (semua memakai satu komponen reusable Modal / FormModal) */}
      <ProductFormModal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        categories={categories}
        editingProduct={editingProduct}
        defaultLowStockThreshold={defaultLowStockThreshold}
        wholesaleEnabled={isFeatureEnabled(data?.settings, 'wholesale_price')}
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

      {isFeatureEnabled(data?.settings, 'price_labels') && (
        <PriceLabelsModal
          open={labelsOpen}
          onClose={() => setLabelsOpen(false)}
          products={filteredProducts}
        />
      )}

      {isFeatureEnabled(data?.settings, 'bundle_promo') && (
        <BundleManagerModal
          open={bundlesOpen}
          onClose={() => setBundlesOpen(false)}
          bundles={data.bundles}
          products={products}
          onChanged={(msg) => showToast(msg, 'success')}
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
    </div>
  );
}
