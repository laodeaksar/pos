import { useMemo, useState } from 'react';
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

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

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
        <p className="text-sm text-base-content/80">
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
    <div className="space-y-5">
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
                  leftIcon={<FolderCog className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => setCategoryModalOpen(true)}
                >
                  Kategori ({formatNumberId(metrics.categoryCount)})
                </Button>
              )}
              <Button
                variant="primary"
                leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Produk Aktif</p>
          <p className="mt-1 text-2xl font-bold font-money tabular-nums text-base-content">
            {formatNumberId(metrics.totalActive)}
          </p>
        </div>
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Stok Menipis</p>
          <p className="mt-1 text-2xl font-bold font-money tabular-nums text-warning">
            {formatNumberId(metrics.lowCount)}
          </p>
        </div>
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Stok Habis</p>
          <p className="mt-1 text-2xl font-bold font-money tabular-nums text-error">
            {formatNumberId(metrics.outCount)}
          </p>
        </div>
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Kategori</p>
          <p className="mt-1 text-2xl font-bold font-money tabular-nums text-base-content">
            {formatNumberId(metrics.categoryCount)}
          </p>
        </div>
      </div>

      {/* Pencarian & Filter */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full lg:max-w-md">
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
      <div className="hidden md:block">
        <DataTable
          caption="Daftar produk dan stok lokal"
          rows={filteredProducts}
          rowKey={(row) => row.id}
          emptyState={
            <EmptyState
              icon={<Package className="w-6 h-6" aria-hidden="true" />}
              title="Produk tidak ditemukan"
              description="Ubah kata kunci pencarian atau tambahkan produk baru ke toko Anda."
              action={
                canManageProducts ? (
                  <Button
                    variant="primary"
                    leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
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
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-base-content">{p.name}</span>
                    {!p.is_active && (
                      <Badge variant="ghost" size="xs">
                        Nonaktif
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-base-content/60 font-money">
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
                <span className="text-sm text-base-content/75">
                  {p.category_id ? categoryNameById.get(p.category_id) ?? '-' : '-'}
                </span>
              ),
            },
            {
              key: 'price',
              header: 'Harga Jual',
              align: 'right',
              render: (p) => <MoneyText amount={p.price} className="font-semibold" />,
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
                <div className="flex items-center justify-end gap-1">
                  {canAdjustStock && (
                    <Button
                      size="xs"
                      variant="outline"
                      leftIcon={<ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => setAdjustingProduct(p)}
                    >
                      Stok
                    </Button>
                  )}
                  <IconButton
                    size="sm"
                    label={`Riwayat stok ${p.name}`}
                    onClick={() => setHistoryProduct(p)}
                    icon={<History className="w-4 h-4" aria-hidden="true" />}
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
                        icon={<Pencil className="w-4 h-4" aria-hidden="true" />}
                      />
                      <IconButton
                        size="sm"
                        label={`Hapus produk ${p.name}`}
                        className="text-error hover:bg-error/10"
                        onClick={() => void handleDeleteProduct(p)}
                        icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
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
      <div className="md:hidden space-y-2.5">
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Package className="w-6 h-6" aria-hidden="true" />}
            title="Produk tidak ditemukan"
            description="Coba kata kunci lain atau tambah produk baru."
          />
        ) : (
          filteredProducts.map((p) => (
            <div
              key={p.id}
              className="rounded-box border border-base-300 bg-base-100 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-base-content leading-snug">{p.name}</p>
                  <p className="text-xs text-base-content/65 mt-0.5">
                    {p.sku} · {p.category_id ? categoryNameById.get(p.category_id) ?? 'Umum' : 'Umum'}
                  </p>
                </div>
                <StockBadge stock={p.stock_on_hand} lowStockThreshold={p.low_stock_threshold} />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-base-300/70">
                <MoneyText amount={p.price} className="text-base font-bold text-base-content" />
                <div className="flex items-center gap-1">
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
                    icon={<History className="w-4 h-4" aria-hidden="true" />}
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
                        icon={<Pencil className="w-4 h-4" aria-hidden="true" />}
                      />
                      <IconButton
                        size="sm"
                        label={`Hapus ${p.name}`}
                        className="text-error"
                        onClick={() => void handleDeleteProduct(p)}
                        icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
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
              : `Produk "${saved.name}" berhasil ditambahkan.`,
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
