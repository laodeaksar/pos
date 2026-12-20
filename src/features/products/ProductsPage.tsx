import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowUpDown,
  FolderCog,
  History,
  Package,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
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
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts, softDeleteProduct } from '@/lib/db/products.repo';
import type { ProductRecord } from '@/lib/db/schema';
import { getStoreSettings } from '@/lib/db/transactions.repo';
import { formatNumberId } from '@/lib/format';
import { CategoryManagerModal } from './CategoryManagerModal';
import { ProductFormModal } from './ProductFormModal';
import { StockAdjustmentModal } from './StockAdjustmentModal';
import { StockHistoryModal } from './StockHistoryModal';

type StockFilter = 'all' | 'low' | 'out';

export function ProductsPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { user, can } = useAuth();
  const canManageProducts = can('products:manage');
  const canAdjustStock = can('stock:adjust');
  const canManageCategories = can('categories:manage');
  const db = getPosDatabase();

  const data = useLiveQuery(async () => {
    const [products, categories, settings] = await Promise.all([
      listProducts({ includeInactive: true }, db),
      listActiveCategories(db),
      getStoreSettings(db),
    ]);
    return { products, categories, settings };
  }, []);

  const routeSearch = useSearch({ from: '/_app/produk' });
  const navigate = useNavigate({ from: '/produk' });

  const search = routeSearch.q ?? '';
  const selectedCategory = routeSearch.category ?? 'all';
  const stockFilter: StockFilter = routeSearch.stock ?? 'all';

  const setSearch = useCallback(
    (next: string) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          q: next.trim().length > 0 ? next : undefined,
        }),
        replace: true,
      });
    },
    [navigate],
  );

  const setSelectedCategory = useCallback(
    (next: string) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          category: next === 'all' ? undefined : next,
        }),
        replace: true,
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
      });
    },
    [navigate],
  );

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [adjustingProduct, setAdjustingProduct] = useState<ProductRecord | null>(null);
  const [historyProduct, setHistoryProduct] = useState<ProductRecord | null>(null);

  const products = data?.products ?? [];
  const categories = data?.categories ?? [];
  const defaultLowStockThreshold = data?.settings?.default_low_stock_threshold ?? 5;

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

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (stockFilter === 'low' && !(p.stock_on_hand > 0 && p.stock_on_hand <= p.low_stock_threshold)) {
        return false;
      }
      if (stockFilter === 'out' && p.stock_on_hand > 0) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode !== null && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, search, selectedCategory, stockFilter]);

  const handleDeleteProduct = async (product: ProductRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Produk?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Produk <strong>{product.name}</strong> akan dihapus dari katalog kasir. Riwayat penjualan
          dan riwayat stok lama tetap tersimpan utuh.
        </p>
      ),
      confirmLabel: 'Hapus Produk',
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
              {canManageCategories && (
                <Button
                  variant="outline"
                  leftIcon={<FolderCog {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  onClick={() => setCategoryModalOpen(true)}
                >
                  Kategori ({formatNumberId(metrics.categoryCount)})
                </Button>
              )}
              <Button
                variant="primary"
                leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                onClick={() => {
                  setEditingProduct(null);
                  setProductModalOpen(true);
                }}
              >
                Tambah Produk
              </Button>
            </>
          ) : undefined
        }
      />

      {!canManageProducts && (
        <Alert variant="info" title="Mode Kasir (Hanya Lihat)">
          Anda dapat memeriksa harga dan ketersediaan stok barang. Penambahan produk, perubahan
          harga, dan penyesuaian stok manual hanya dapat dilakukan oleh akun Admin.
        </Alert>
      )}

      {/* Ringkasan stok */}
      <div {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Produk Aktif</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_base_content)}>
            {formatNumberId(metrics.totalActive)}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Stok Menipis</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_warning)}>
            {formatNumberId(metrics.lowCount)}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Stok Habis</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_error)}>
            {formatNumberId(metrics.outCount)}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Kategori</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_base_content)}>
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
              placeholder="Cari nama produk, SKU, atau barcode..."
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
          caption="Daftar produk dan stok lokal"
          rows={filteredProducts}
          rowKey={(row) => row.id}
          emptyState={
            <EmptyState
              icon={<Package {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
              title="Produk tidak ditemukan"
              description="Ubah kata kunci pencarian atau tambahkan produk baru ke toko Anda."
              action={
                canManageProducts ? (
                  <Button
                    variant="primary"
                    leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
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
          columns={[
            {
              key: 'name',
              header: 'Produk',
              render: (p) => (
                <div {...stylex.props(u.min_w_0)}>
                  <div {...stylex.props(u.flex, u.items_center, u.gap_2)}>
                    <span {...stylex.props(u.font_semibold, u.text_base_content)}>{p.name}</span>
                    {!p.is_active && (
                      <Badge variant="ghost" size="xs">
                        Nonaktif
                      </Badge>
                    )}
                  </div>
                  <p {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money)}>
                    {p.sku}
                    {p.barcode ? ` · ${p.barcode}` : ''}
                  </p>
                </div>
              ),
            },
            {
              key: 'category',
              header: 'Kategori',
              render: (p) => (
                <span {...stylex.props(u.text_sm, u.text_base_content_75)}>
                  {p.category_id ? categoryNameById.get(p.category_id) ?? '-' : '-'}
                </span>
              ),
            },
            {
              key: 'price',
              header: 'Harga Jual',
              align: 'right',
              render: (p) => <MoneyText amount={p.price} className={[u.font_semibold]} />,
            },
            {
              key: 'stock',
              header: 'Stok',
              align: 'center',
              render: (p) => (
                <StockBadge stock={p.stock_on_hand} lowStockThreshold={p.low_stock_threshold} />
              ),
            },
            {
              key: 'actions',
              header: 'Aksi',
              align: 'right',
              render: (p) => (
                <div {...stylex.props(u.flex, u.items_center, u.justify_end, u.gap_1)}>
                  {canAdjustStock && (
                    <Button
                      size="xs"
                      variant="outline"
                      leftIcon={<ArrowUpDown {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                      onClick={() => setAdjustingProduct(p)}
                    >
                      Stok
                    </Button>
                  )}
                  <IconButton
                    size="sm"
                    label={`Riwayat stok ${p.name}`}
                    onClick={() => setHistoryProduct(p)}
                    icon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  {canManageProducts && (
                    <>
                      <IconButton
                        size="sm"
                        label={`Ubah produk ${p.name}`}
                        onClick={() => {
                          setEditingProduct(p);
                          setProductModalOpen(true);
                        }}
                        icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                      <IconButton
                        size="sm"
                        label={`Hapus produk ${p.name}`}
                        className={[u.text_error, u.hover_bg_error_10]}
                        onClick={() => void handleDeleteProduct(p)}
                        icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Mobile Cards */}
      <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Package {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
            title="Produk tidak ditemukan"
            description="Coba kata kunci lain atau tambah produk baru."
          />
        ) : (
          filteredProducts.map((p) => (
            <div
              key={p.id}
              {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_3_5)} data-sx="space-y-2.5"
            >
              <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.font_semibold, u.text_base_content, u.leading_snug)}>{p.name}</p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                    {p.sku} · {p.category_id ? categoryNameById.get(p.category_id) ?? 'Umum' : 'Umum'}
                  </p>
                </div>
                <StockBadge stock={p.stock_on_hand} lowStockThreshold={p.low_stock_threshold} />
              </div>

              <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.pt_1, u.border_t, u.border_base_300_70)}>
                <MoneyText amount={p.price} className={[u.text_base, u.font_bold, u.text_base_content]} />
                <div {...stylex.props(u.flex, u.items_center, u.gap_1)}>
                  {canAdjustStock && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setAdjustingProduct(p)}
                    >
                      Stok
                    </Button>
                  )}
                  <IconButton
                    size="sm"
                    label={`Riwayat stok ${p.name}`}
                    onClick={() => setHistoryProduct(p)}
                    icon={<History {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  {canManageProducts && (
                    <>
                      <IconButton
                        size="sm"
                        label={`Ubah ${p.name}`}
                        onClick={() => {
                          setEditingProduct(p);
                          setProductModalOpen(true);
                        }}
                        icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                      <IconButton
                        size="sm"
                        label={`Hapus ${p.name}`}
                        className={[u.text_error]}
                        onClick={() => void handleDeleteProduct(p)}
                        icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                    </>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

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
              : `Produk "${saved.name}" berhasil ditambahkan (stok awal: ${formatNumberId(saved.stock_on_hand)} pcs).`,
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

      <StockHistoryModal
        open={historyProduct !== null}
        onClose={() => setHistoryProduct(null)}
        product={historyProduct}
      />
    </div>
  );
}
