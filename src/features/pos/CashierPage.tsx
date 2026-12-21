import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CreditCard,
  ReceiptText,
  ShoppingBag,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Alert,
  Button,
  EmptyState,
  LoadingState,
  Modal,
  MoneyText,
  SearchInput,
  Tabs,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { clearCartDraft, loadCartDraft, saveCartDraft } from '@/lib/db/cart.repo';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import type { CartDraftItem, ProductRecord } from '@/lib/db/schema';
import {
  completeOfflineTransaction,
  getStoreSettings,
  getTransactionDetail,
  listRecentTransactions,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import type { DiscountType } from '@/lib/money';
import { useOnlineStatus } from '@/lib/pwa';
import { AdminPinModal, type AdminPinModalMode } from './AdminPinModal';
import {
  addProductToCart,
  computeLiveCartTotals,
  evaluateStockViolations,
  removeCartItem,
  updateCartItemQuantity,
} from './cart.logic';
import { CartItemRow } from './CartItemRow';
import { PaymentModal, type PaymentConfirmPayload } from './PaymentModal';
import { ProductCard } from './ProductCard';
import { ReceiptModal } from './ReceiptModal';

const styles = stylex.create({
  discountTriggerBtn: {
    height: 'auto',
    minHeight: '1.75rem',
    paddingLeft: '0.25rem',
    paddingRight: '0.25rem',
    fontWeight: '500',
  },
  mobileCartBarBtn: {
    borderStartStartRadius: 'var(--radius-2xl)',
    borderStartEndRadius: 'var(--radius-2xl)',
    borderEndEndRadius: 'var(--radius-2xl)',
    borderEndStartRadius: 'var(--radius-2xl)',
  },
});

export function CashierPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { user, offlineSession } = useAuth();
  const isOnline = useOnlineStatus();
  const db = getPosDatabase();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const checkoutBlockedBySession = !offlineSession.canCreateTransactions;

  const liveData = useLiveQuery(async () => {
    const [products, categories, settings, latestTransactions] = await Promise.all([
      listProducts({ includeInactive: false }, db),
      listActiveCategories(db),
      getStoreSettings(db),
      listRecentTransactions(1, db),
    ]);
    return {
      products,
      categories,
      settings,
      latestTransaction: latestTransactions[0] ?? null,
    };
  }, []);

  const routeSearch = useSearch({ from: '/_app/kasir' });
  const navigate = useNavigate({ from: '/kasir' });

  const search = typeof routeSearch.q === 'string' ? routeSearch.q : '';
  const selectedCategory = typeof routeSearch.category === 'string' ? routeSearch.category : 'all';

  const setSearch = useCallback(
    (next: string) => {
      const normalized = next.trim().length > 0 ? next : undefined;
      if (normalized === routeSearch.q) return;
      void navigate({
        search: (prev) => ({
          ...prev,
          q: normalized,
        }),
        replace: true,
        resetScroll: false,
      });
    },
    [navigate, routeSearch.q],
  );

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

  const resetFilters = useCallback(() => {
    void navigate({ search: {}, replace: true, resetScroll: false });
  }, [navigate]);

  // Cart state (hydrated from IndexedDB cart_draft)
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartItems, setCartItems] = useState<CartDraftItem[]>([]);
  const [txDiscountType, setTxDiscountType] = useState<DiscountType>('none');
  const [txDiscountValue, setTxDiscountValue] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [discountAuthorized, setDiscountAuthorized] = useState(false);
  const [stockOverrideReason, setStockOverrideReason] = useState<string | null>(null);

  // Modals
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [adminPinMode, setAdminPinMode] = useState<AdminPinModalMode | null>(null);
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);
  const [isNewCheckoutReceipt, setIsNewCheckoutReceipt] = useState(false);

  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Hydrate unfinished cart from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadCartDraft(db)
      .then((draft) => {
        if (!active) return;
        if (draft) {
          setCartItems(draft.items);
          setTxDiscountType(draft.transaction_discount_type);
          setTxDiscountValue(draft.transaction_discount_value);
          setDiscountReason(draft.discount_reason);
          if (
            draft.transaction_discount_value > 0 ||
            draft.items.some((i) => i.discount_value > 0)
          ) {
            setDiscountAuthorized(true);
          }
        }
        setCartHydrated(true);
      })
      .catch(() => {
        if (active) setCartHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [db]);

  // Persist cart draft to IndexedDB whenever cart changes
  useEffect(() => {
    if (!cartHydrated) return;
    void saveCartDraft(
      {
        items: cartItems,
        transaction_discount_type: txDiscountType,
        transaction_discount_value: txDiscountValue,
        discount_reason: discountReason,
      },
      db,
    );
  }, [cartHydrated, cartItems, txDiscountType, txDiscountValue, discountReason, db]);

  const products = liveData?.products ?? [];
  const categories = liveData?.categories ?? [];
  const settings = liveData?.settings;

  const searchSuggestions = useMemo(
    () => products.flatMap((p) => [p.name, p.sku]),
    [products],
  );

  const productMap = useMemo(() => {
    const map = new Map<string, ProductRecord>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const quantityByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) map.set(item.product_id, item.quantity);
    return map;
  }, [cartItems]);

  const categoryTabItems = useMemo(() => {
    const countByCategory = new Map<string, number>();
    for (const p of products) {
      if (p.category_id) {
        countByCategory.set(p.category_id, (countByCategory.get(p.category_id) ?? 0) + 1);
      }
    }
    return [
      { value: 'all', label: 'Semua', count: products.length },
      ...categories.map((cat) => ({
        value: cat.id,
        label: cat.name,
        count: countByCategory.get(cat.id) ?? 0,
      })),
    ];
  }, [products, categories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode !== null && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, search, selectedCategory]);

  const totals = useMemo(
    () =>
      computeLiveCartTotals(cartItems, productMap, {
        transactionDiscountType: txDiscountType,
        transactionDiscountValue: txDiscountValue,
        taxEnabled: settings?.tax_enabled ?? false,
        taxRatePercent: settings?.tax_rate_percent ?? 0,
      }),
    [cartItems, productMap, txDiscountType, txDiscountValue, settings],
  );

  const totalItemUnits = useMemo(
    () => cartItems.reduce((acc, item) => acc + item.quantity, 0),
    [cartItems],
  );

  const stockViolations = useMemo(
    () => evaluateStockViolations(cartItems, productMap),
    [cartItems, productMap],
  );

  const handleAddProduct = (product: ProductRecord) => {
    const hasOverride = stockOverrideReason !== null;
    const result = addProductToCart(cartItems, product, hasOverride);

    if (result.exceededStock) {
      const nextRequested = (quantityByProductId.get(product.id) ?? 0) + 1;
      setAdminPinMode({
        kind: 'stock_override',
        productName: product.name,
        availableStock: product.stock_on_hand,
        requestedQty: nextRequested,
        onApproved: (reason) => {
          setStockOverrideReason(reason);
          setCartItems((prev) => addProductToCart(prev, product, true).items);
          showToast(`Override stok disetujui Admin untuk ${product.name}.`, 'warning');
        },
      });
      return;
    }

    setCartItems(result.items);
  };

  const handleBarcodeOrSearchEnter = (query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return;

    // 1. Cocokkan persis barcode atau SKU (scanner USB/Bluetooth keyboard wedge)
    const exactMatch = products.find(
      (p) =>
        p.sku.toLowerCase() === q || (p.barcode !== null && p.barcode.toLowerCase() === q),
    );
    if (exactMatch) {
      handleAddProduct(exactMatch);
      setSearch('');
      return;
    }

    // 2. Jika hasil filter hanya 1 produk, langsung tambahkan
    if (filteredProducts.length === 1 && filteredProducts[0]) {
      handleAddProduct(filteredProducts[0]);
      setSearch('');
    }
  };

  const handleIncrement = (product: ProductRecord) => {
    handleAddProduct(product);
  };

  const handleDecrement = (product: ProductRecord) => {
    const currentQty = quantityByProductId.get(product.id) ?? 0;
    const result = updateCartItemQuantity(
      cartItems,
      product,
      currentQty - 1,
      stockOverrideReason !== null,
    );
    setCartItems(result.items);
  };

  const handleRemove = (productId: string) => {
    setCartItems((prev) => removeCartItem(prev, productId));
  };

  const handleResetCart = async () => {
    const confirmed = await confirm({
      title: 'Batalkan Transaksi Ini?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Seluruh item di keranjang saat ini akan dihapus dan transaksi belum selesai dibatalkan.
        </p>
      ),
      confirmLabel: 'Ya, Kosongkan',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;

    setCartItems([]);
    setTxDiscountType('none');
    setTxDiscountValue(0);
    setDiscountReason('');
    setDiscountAuthorized(false);
    setStockOverrideReason(null);
    setMobileCartOpen(false);
    await clearCartDraft(db);
    showToast('Keranjang belanja dikosongkan.', 'info');
  };

  const handleOpenTransactionDiscount = () => {
    setAdminPinMode({
      kind: 'transaction_discount',
      currentType: txDiscountType,
      currentValue: txDiscountValue,
      currentReason: discountReason,
      onApproved: (type, value, reason) => {
        setTxDiscountType(type);
        setTxDiscountValue(value);
        setDiscountReason(reason);
        setDiscountAuthorized(type !== 'none' && value > 0);
        showToast(
          value > 0 ? 'Diskon transaksi diterapkan.' : 'Diskon transaksi dihapus.',
          'success',
        );
      },
    });
  };

  const handleOpenItemDiscount = (item: CartDraftItem, product: ProductRecord) => {
    setAdminPinMode({
      kind: 'item_discount',
      productName: product.name,
      currentType: item.discount_type,
      currentValue: item.discount_value,
      onApproved: (type, value, reason) => {
        setCartItems((prev) =>
          prev.map((row) =>
            row.product_id === item.product_id
              ? { ...row, discount_type: type, discount_value: value, discount_reason: reason }
              : row,
          ),
        );
        if (reason) setDiscountReason(reason);
        setDiscountAuthorized(true);
        showToast(
          value > 0 ? `Diskon diterapkan untuk ${product.name}.` : `Diskon ${product.name} dihapus.`,
          'success',
        );
      },
    });
  };

  const handleOpenPayment = () => {
    if (cartItems.length === 0) return;
    if (checkoutBlockedBySession) {
      showToast(
        offlineSession.message ??
          'Sesi offline 7 hari telah berakhir. Masuk ulang saat online sebelum membuat transaksi baru.',
        'error',
      );
      return;
    }

    if (stockViolations.length > 0 && !stockOverrideReason) {
      const first = stockViolations[0]!;
      setAdminPinMode({
        kind: 'stock_override',
        productName: first.productName,
        availableStock: first.available,
        requestedQty: first.requested,
        onApproved: (reason) => {
          setStockOverrideReason(reason);
          setMobileCartOpen(false);
          setCheckoutError(null);
          setPaymentModalOpen(true);
        },
      });
      return;
    }

    setMobileCartOpen(false);
    setCheckoutError(null);
    setPaymentModalOpen(true);
  };

  const handleConfirmPayment = async (payload: PaymentConfirmPayload) => {
    setCheckoutSubmitting(true);
    setCheckoutError(null);

    try {
      const completed = await completeOfflineTransaction(
        {
          items: cartItems.map((item) => ({
            productId: item.product_id,
            quantity: item.quantity,
            discountType: item.discount_type,
            discountValue: item.discount_value,
          })),
          transactionDiscountType: txDiscountType,
          transactionDiscountValue: txDiscountValue,
          discountReason,
          discountAuthorizedByAdmin: discountAuthorized,
          stockOverrideApproved: stockOverrideReason !== null,
          stockOverrideReason: stockOverrideReason ?? undefined,
          paymentMethod: payload.paymentMethod,
          amountReceived: payload.amountReceived,
          paymentProofChecked: payload.paymentProofChecked,
          paymentReference: payload.paymentReference,
          cashierId: user?.id,
        },
        db,
      );

      setCartItems([]);
      setTxDiscountType('none');
      setTxDiscountValue(0);
      setDiscountReason('');
      setDiscountAuthorized(false);
      setStockOverrideReason(null);
      setPaymentModalOpen(false);

      setIsNewCheckoutReceipt(true);
      setReceiptDetail(completed);
      showToast(
        `Transaksi ${completed.transaction.receipt_number} tersimpan lokal (Menunggu Sinkronisasi).`,
        'success',
      );
    } catch (err) {
      setCheckoutError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan transaksi lokal. Coba ulangi atau periksa penyimpanan perangkat.',
      );
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleReopenLatestReceipt = async () => {
    if (!liveData?.latestTransaction) return;
    const detail = await getTransactionDetail(liveData.latestTransaction.id, db);
    if (detail) {
      setIsNewCheckoutReceipt(false);
      setReceiptDetail(detail);
    }
  };

  if (!liveData) {
    return <LoadingState label="Menyiapkan layar kasir dari IndexedDB..." />;
  }

  const cartPanelBody = (
    <div {...stylex.props(u.flex, u.flex_col, u.h_full)}>
      {cartItems.length === 0 ? (
        <div {...stylex.props(u.flex_1, u.flex, u.flex_col, u.items_center, u.justify_center, u.text_center, u.py_10, u.px_4)}>
          <div {...stylex.props(u.h_12, u.w_12, u.rounded_xl, u.bg_base_200, u.flex, u.items_center, u.justify_center, u.text_base_content_50, u.mb_3)}>
            <ShoppingBag {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />
          </div>
          <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>Keranjang masih kosong</p>
          <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_65, u.max_w_220px)}>
            Pilih produk di sebelah kiri atau pindai barcode untuk memulai transaksi.
          </p>
        </div>
      ) : (
        <>
          <div {...stylex.props(u.flex_1, u.overflow_y_auto, u.pr_1)} data-sx="divide-y divide-base-300/80">
            {cartItems.map((item) => {
              const product = productMap.get(item.product_id);
              if (!product) return null;
              return (
                <CartItemRow
                  key={item.product_id}
                  item={item}
                  product={product}
                  onIncrement={() => handleIncrement(product)}
                  onDecrement={() => handleDecrement(product)}
                  onRemove={() => handleRemove(product.id)}
                  onRequestItemDiscount={() => handleOpenItemDiscount(item, product)}
                />
              );
            })}
          </div>

          <div {...stylex.props(u.pt_3, u.mt_3, u.border_t, u.border_base_300, u.text_sm)} data-sx="space-y-2">
            <div {...stylex.props(u.flex, u.justify_between, u.text_base_content_75)}>
              <span>Subtotal ({totalItemUnits} barang)</span>
              <MoneyText amount={totals.grossSubtotal} />
            </div>

            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleOpenTransactionDiscount}
                leftIcon={<Tag {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                className={[u.gap_1_5, u.text_xs, u.text_primary, u.hover_underline, styles.discountTriggerBtn]}
              >
                {totals.discountTotal > 0 ? 'Ubah Diskon (PIN Admin)' : 'Tambah Diskon (PIN Admin)'}
              </Button>
              <MoneyText
                amount={-totals.discountTotal}
                className={[(totals.discountTotal > 0) && u.text_success, (totals.discountTotal > 0) && u.font_semibold, !(totals.discountTotal > 0) && u.text_base_content_50]}
              />
            </div>

            {settings?.tax_enabled && settings.tax_rate_percent > 0 && (
              <div {...stylex.props(u.flex, u.justify_between, u.text_base_content_75)}>
                <span>Pajak ({settings.tax_rate_percent}%)</span>
                <MoneyText amount={totals.taxTotal} />
              </div>
            )}

            <div {...stylex.props(u.flex, u.items_baseline, u.justify_between, u.pt_2, u.border_t, u.border_base_300)}>
              <span {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>Total</span>
              <MoneyText amount={totals.grandTotal} className={[u.text_2xl, u.font_bold, u.text_primary]} />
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

  return (
    <div data-sx="space-y-4">
      {/* Peringatan ramah saat offline (kasir tetap lanjut tanpa hambatan) */}
      {!isOnline && (
        <Alert variant="warning" title="Mode Offline Aktif">
          Internet tidak tersedia. Anda tetap dapat menyelesaikan transaksi seperti biasa; data
          tersimpan di perangkat dengan status Menunggu Sinkronisasi.
        </Alert>
      )}

      <div {...stylex.props(u.grid, u.grid_cols_1, u.lg_grid_cols_1fr_390px, u.xl_grid_cols_1fr_420px, u.gap_5, u.items_start, u.combo_grid_cols_1_lg_grid_cols_1fr_390px_xl_grid_cols_1fr_420px)}>
        {/* Kiri: Pencarian, Kategori, Katalog Produk */}
        <section {...stylex.props(u.min_w_0)} data-sx="space-y-3.5">
          <div {...stylex.props(u.flex, u.flex_col, u.sm_flex_row, u.gap_2_5, u.combo_flex_col_sm_flex_row)}>
            <div {...stylex.props(u.flex_1)}>
              <SearchInput
                ref={searchInputRef}
                value={search}
                onChange={setSearch}
                onSubmitEnter={handleBarcodeOrSearchEnter}
                placeholder="Cari produk, SKU, atau pindai barcode lalu Enter..."
                suggestions={searchSuggestions}
              />
            </div>

            {liveData.latestTransaction && (
              <Button
                variant="outline"
                size="md"
                leftIcon={<ReceiptText {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                onClick={() => void handleReopenLatestReceipt()}
              >
                Struk Terakhir
              </Button>
            )}
          </div>

          {/* Filter Kategori dengan komponen reusable Tabs (daisyUI tabs-box tabs-sm) */}
          <Tabs
            ariaLabel="Filter kategori produk"
            size="sm"
            value={selectedCategory}
            onChange={setSelectedCategory}
            items={categoryTabItems}
          />

          {/* Grid Produk */}
          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={<XCircle {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
              title="Produk tidak ditemukan"
              description="Periksa ejaan nama/SKU atau hapus filter pencarian untuk melihat semua barang."
              action={
                search || selectedCategory !== 'all' ? (
                  <Button variant="outline" onClick={resetFilters}>
                    Tampilkan Semua Produk
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div {...stylex.props(u.grid, u.grid_cols_2, u.sm_grid_cols_3, u.xl_grid_cols_4, u.gap_2_5, u.sm_gap_3, u.combo_grid_cols_2_sm_grid_cols_3_xl_grid_cols_4_gap_2_5_sm_gap_3)}>
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={
                    product.category_id ? categoryNameById.get(product.category_id) : undefined
                  }
                  quantityInCart={quantityByProductId.get(product.id) ?? 0}
                  onAdd={handleAddProduct}
                />
              ))}
            </div>
          )}
        </section>

        {/* Kanan (Desktop): Panel Keranjang Sticky */}
        <aside {...stylex.props(u.hidden, u.lg_flex, u.flex_col, u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.shadow_xs, u.sticky, u.top_4_5rem, u.max_h_calc_100dvh_5_75rem, u.overflow_hidden, u.combo_hidden_lg_flex)}>
          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.border_b, u.border_base_300, u.px_4, u.py_3_5, u.shrink_0)}>
            <div>
              <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>Keranjang Belanja</h2>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                {totalItemUnits > 0
                  ? `${totalItemUnits} barang dipilih`
                  : 'Siap melayani transaksi'}
              </p>
            </div>
            {cartItems.length > 0 && (
              <Button
                size="xs"
                variant="ghost"
                className={[u.text_error, u.hover_bg_error_10]}
                leftIcon={<Trash2 {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                onClick={() => void handleResetCart()}
              >
                Batal
              </Button>
            )}
          </div>

          <div {...stylex.props(u.flex_1, u.min_h_0, u.px_4, u.py_3, u.overflow_y_auto)}>{cartPanelBody}</div>

          <div {...stylex.props(u.shrink_0, u.border_t, u.border_base_300, u.bg_base_100, u.p_4)}>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={cartItems.length === 0 || checkoutBlockedBySession}
              leftIcon={<CreditCard {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />}
              onClick={handleOpenPayment}
            >
              {checkoutBlockedBySession
                ? 'Sesi Offline Berakhir'
                : `Bayar ${cartItems.length > 0 ? `· ${totals.grandTotal.toLocaleString('id-ID')}` : ''}`}
            </Button>
          </div>
        </aside>
      </div>

      {/* Mobile Floating Cart Summary Bar (mengambang tepat di atas menu bar bawah floating) */}
      {cartItems.length > 0 && (
        <div {...stylex.props(u.lg_hidden, u.fixed, u.inset_x_3, u.bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_375rem, u.sm_bottom_4, u.z_20, u.pointer_events_none, u.flex, u.justify_center, u.combo_lg_hidden_flex_bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_37)}>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => setMobileCartOpen(true)}
            leftIcon={
              <span {...stylex.props(u.flex, u.items_center, u.gap_2, u.text_sm, u.font_semibold, u.whitespace_nowrap)}>
                <ShoppingBag {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
                <span>{totalItemUnits} barang</span>
              </span>
            }
            className={[
              u.pointer_events_auto,
              u.max_w_md,
              u.justify_between,
              u.gap_3,
              u.px_4,
              u.py_3,
              u.shadow_lg,
              u.active_scale_0_99,
              u.transition_transform,
              styles.mobileCartBarBtn,
            ]}
          >
            <span {...stylex.props(u.flex, u.items_center, u.gap_2, u.whitespace_nowrap)}>
              <MoneyText amount={totals.grandTotal} className={[u.text_base, u.font_bold]} />
              <span {...stylex.props(u.text_xs, u.font_semibold, u.underline, u.underline_offset_2)}>
                Bayar
              </span>
            </span>
          </Button>
        </div>
      )}

      {/* Mobile Cart Modal (memakai komponen Modal reusable yang sama) */}
      <Modal
        open={mobileCartOpen}
        onClose={() => setMobileCartOpen(false)}
        title={`Keranjang (${totalItemUnits} barang)`}
        description="Periksa item belanja sebelum melanjutkan ke pembayaran."
        size="md"
        footer={
          <>
            <Button
              variant="ghost"
              className={[u.text_error]}
              disabled={cartItems.length === 0}
              onClick={() => void handleResetCart()}
            >
              Kosongkan
            </Button>
            <Button
              variant="primary"
              disabled={cartItems.length === 0 || checkoutBlockedBySession}
              leftIcon={<CreditCard {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={handleOpenPayment}
            >
              {checkoutBlockedBySession ? 'Sesi Berakhir' : 'Lanjut Bayar'}
            </Button>
          </>
        }
      >
        {cartPanelBody}
      </Modal>

      {/* Payment Modal (Tunai, Transfer Manual, QRIS Manual) */}
      <PaymentModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        grandTotal={totals.grandTotal}
        itemCount={totalItemUnits}
        isOnline={isOnline}
        submitting={checkoutSubmitting}
        errorMessage={checkoutError}
        onConfirmPayment={handleConfirmPayment}
      />

      {/* Admin PIN Modal (Diskon & Override Stok) */}
      <AdminPinModal mode={adminPinMode} onClose={() => setAdminPinMode(null)} />

      {/* Receipt 58mm Modal */}
      <ReceiptModal
        open={receiptDetail !== null}
        onClose={() => {
          setReceiptDetail(null);
          searchInputRef.current?.focus();
        }}
        detail={receiptDetail}
        settings={settings}
        isNewCheckout={isNewCheckoutReceipt}
      />
    </div>
  );
}
