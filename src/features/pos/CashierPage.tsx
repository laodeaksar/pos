import { useEffect, useMemo, useRef, useState } from 'react';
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

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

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
        <p className="text-sm text-base-content/80">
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
    <div className="flex flex-col h-full">
      {cartItems.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
          <div className="h-12 w-12 rounded-xl bg-base-200 flex items-center justify-center text-base-content/50 mb-3">
            <ShoppingBag className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-base-content">Keranjang masih kosong</p>
          <p className="mt-1 text-xs text-base-content/65 max-w-[220px]">
            Pilih produk di sebelah kiri atau pindai barcode untuk memulai transaksi.
          </p>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto divide-y divide-base-300/80 pr-1">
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

          <div className="pt-3 mt-3 border-t border-base-300 space-y-2 text-sm">
            <div className="flex justify-between text-base-content/75">
              <span>Subtotal ({totalItemUnits} barang)</span>
              <MoneyText amount={totals.grossSubtotal} />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleOpenTransactionDiscount}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {totals.discountTotal > 0 ? 'Ubah Diskon (PIN Admin)' : 'Tambah Diskon (PIN Admin)'}
                </span>
              </button>
              <MoneyText
                amount={-totals.discountTotal}
                className={totals.discountTotal > 0 ? 'text-success font-semibold' : 'text-base-content/50'}
              />
            </div>

            {settings?.tax_enabled && settings.tax_rate_percent > 0 && (
              <div className="flex justify-between text-base-content/75">
                <span>Pajak ({settings.tax_rate_percent}%)</span>
                <MoneyText amount={totals.taxTotal} />
              </div>
            )}

            <div className="flex items-baseline justify-between pt-2 border-t border-base-300">
              <span className="text-base font-bold text-base-content">Total</span>
              <MoneyText amount={totals.grandTotal} className="text-2xl font-bold text-primary" />
            </div>

            {stockOverrideReason && (
              <Alert variant="warning" className="py-2 text-xs">
                Override stok Admin aktif: {stockOverrideReason}
              </Alert>
            )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Peringatan ramah saat offline (kasir tetap lanjut tanpa hambatan) */}
      {!isOnline && (
        <Alert variant="warning" title="Mode Offline Aktif">
          Internet tidak tersedia. Anda tetap dapat menyelesaikan transaksi seperti biasa; data
          tersimpan di perangkat dengan status Menunggu Sinkronisasi.
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_390px] xl:grid-cols-[1fr_420px] gap-5 items-start">
        {/* Kiri: Pencarian, Kategori, Katalog Produk */}
        <section className="space-y-3.5 min-w-0">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1">
              <SearchInput
                ref={searchInputRef}
                value={search}
                onChange={setSearch}
                onSubmitEnter={handleBarcodeOrSearchEnter}
                placeholder="Cari produk, SKU, atau pindai barcode lalu Enter..."
              />
            </div>

            {liveData.latestTransaction && (
              <Button
                variant="outline"
                size="md"
                leftIcon={<ReceiptText className="w-4 h-4" aria-hidden="true" />}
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
              icon={<XCircle className="w-6 h-6" aria-hidden="true" />}
              title="Produk tidak ditemukan"
              description="Periksa ejaan nama/SKU atau hapus filter pencarian untuk melihat semua barang."
              action={
                search || selectedCategory !== 'all' ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch('');
                      setSelectedCategory('all');
                    }}
                  >
                    Tampilkan Semua Produk
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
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
        <aside className="hidden lg:flex flex-col rounded-box border border-base-300 bg-base-100 shadow-xs sticky top-[4.5rem] max-h-[calc(100dvh-5.75rem)] overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-base-300 px-4 py-3.5 shrink-0">
            <div>
              <h2 className="text-base font-bold text-base-content">Keranjang Belanja</h2>
              <p className="text-xs text-base-content/65">
                {totalItemUnits > 0
                  ? `${totalItemUnits} barang dipilih`
                  : 'Siap melayani transaksi'}
              </p>
            </div>
            {cartItems.length > 0 && (
              <Button
                size="xs"
                variant="ghost"
                className="text-error hover:bg-error/10"
                leftIcon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => void handleResetCart()}
              >
                Batal
              </Button>
            )}
          </div>

          <div className="flex-1 min-h-0 px-4 py-3 overflow-y-auto">{cartPanelBody}</div>

          <div className="shrink-0 border-t border-base-300 bg-base-100 p-4">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={cartItems.length === 0 || checkoutBlockedBySession}
              leftIcon={<CreditCard className="w-5 h-5" aria-hidden="true" />}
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
        <div className="lg:hidden fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.375rem)] sm:bottom-4 z-20 pointer-events-none flex justify-center">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="pointer-events-auto w-full max-w-md flex items-center justify-between gap-3 rounded-2xl bg-primary text-primary-content px-4 py-3 shadow-lg active:scale-[0.99] transition-transform min-h-12"
          >
            <span className="flex items-center gap-2 text-sm font-semibold whitespace-nowrap">
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{totalItemUnits} barang</span>
            </span>
            <span className="flex items-center gap-2 whitespace-nowrap">
              <MoneyText amount={totals.grandTotal} className="text-base font-bold" />
              <span className="text-xs font-semibold underline underline-offset-2">
                Bayar
              </span>
            </span>
          </button>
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
              className="text-error"
              disabled={cartItems.length === 0}
              onClick={() => void handleResetCart()}
            >
              Kosongkan
            </Button>
            <Button
              variant="primary"
              disabled={cartItems.length === 0 || checkoutBlockedBySession}
              leftIcon={<CreditCard className="w-4 h-4" aria-hidden="true" />}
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
