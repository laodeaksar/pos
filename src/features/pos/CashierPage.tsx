import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  CreditCard,
  ReceiptText,
  ScanBarcode,
  ShoppingBag,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Alert,
  Button,
  CameraBarcodeModal,
  EmptyState,
  LoadingState,
  Modal,
  MoneyText,
  NumberInput,
  SearchInput,
  Select,
  Tabs,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { expandBundle, listBundles } from '@/lib/db/bundles.repo';
import { clearCartDraft, loadCartDraft, saveCartDraft } from '@/lib/db/cart.repo';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { listCreditCustomers } from '@/lib/db/credits.repo';
import { listMembers } from '@/lib/db/members.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listProducts } from '@/lib/db/products.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import type { CartBundleItem, CartDraftItem, MemberRecord, ProductRecord } from '@/lib/db/schema';
import {
  completeOfflineTransaction,
  getStoreSettings,
  getTransactionDetail,
  listRecentTransactions,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  computePointsDiscountAmount,
  computePointsEarned,
  maxRedeemablePoints,
} from '@/lib/loyalty';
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
import { BundleCard } from './BundleCard';
import { CashierShiftPanel } from './CashierShiftPanel';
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

  const { data: liveData, error: liveDataError } = usePosLiveQueryState(async () => {
    const [products, categories, settings, latestTransactions, bundles, members, creditCustomers] =
      await Promise.all([
        listProducts({ includeInactive: false }, db),
        listActiveCategories(db),
        getStoreSettings(db),
        listRecentTransactions(1, db),
        listBundles({}, db),
        listMembers({}, db),
        listCreditCustomers({}, db),
      ]);
    return {
      products,
      categories,
      settings,
      bundles,
      members,
      creditCustomers,
      latestTransaction: latestTransactions[0] ?? null,
    };
  }, []);

  const routeSearch = useSearch({ from: '/_app/kasir' });
  const navigate = useNavigate({ from: '/kasir' });

  // Teks pencarian state lokal, bukan URL: mengetik/Backspace tidak memicu
  // navigasi router (akar crash SearchInput di Chrome Android).
  const [search, setSearch] = useState('');
  const selectedCategory = typeof routeSearch.category === 'string' ? routeSearch.category : 'all';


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
    setSearch('');
    void navigate({ search: {}, replace: true, resetScroll: false });
  }, [navigate]);

  // Cart state (hydrated from IndexedDB cart_draft)
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartItems, setCartItems] = useState<CartDraftItem[]>([]);
  const [cartBundles, setCartBundles] = useState<CartBundleItem[]>([]);
  const [txDiscountType, setTxDiscountType] = useState<DiscountType>('none');
  const [txDiscountValue, setTxDiscountValue] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [discountAuthorized, setDiscountAuthorized] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [pointsRedeemedInput, setPointsRedeemedInput] = useState<number | ''>(0);
  const [stockOverrideReason, setStockOverrideReason] = useState<string | null>(null);

  // Modals
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [adminPinMode, setAdminPinMode] = useState<AdminPinModalMode | null>(null);
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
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
          setCartBundles(draft.bundles ?? []);
          setTxDiscountType(draft.transaction_discount_type);
          setTxDiscountValue(draft.transaction_discount_value);
          setDiscountReason(draft.discount_reason);
          setSelectedMemberId(draft.member_id ?? '');
          setPointsRedeemedInput(draft.points_redeemed ?? 0);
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
        bundles: cartBundles,
        transaction_discount_type: txDiscountType,
        transaction_discount_value: txDiscountValue,
        discount_reason: discountReason,
        member_id: selectedMemberId || null,
        points_redeemed: pointsRedeemedInput === '' ? 0 : pointsRedeemedInput,
      },
      db,
    );
  }, [
    cartHydrated,
    cartItems,
    cartBundles,
    txDiscountType,
    txDiscountValue,
    discountReason,
    selectedMemberId,
    pointsRedeemedInput,
    db,
  ]);

  const products = useMemo(() => liveData?.products ?? [], [liveData?.products]);
  const bundles = useMemo(() => liveData?.bundles ?? [], [liveData?.bundles]);
  const members: MemberRecord[] = liveData?.members ?? [];
  const categories = useMemo(() => liveData?.categories ?? [], [liveData?.categories]);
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
    if (isFeatureEnabled(settings, 'bundle_promo')) {
      for (const entry of cartBundles) {
        const bundle = bundles.find((b) => b.id === entry.bundle_id);
        if (!bundle) continue;
        for (const component of bundle.items) {
          map.set(
            component.product_id,
            (map.get(component.product_id) ?? 0) + component.quantity * entry.quantity,
          );
        }
      }
    }
    return map;
  }, [cartItems, cartBundles, bundles, settings]);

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

  const bundleEnabled = isFeatureEnabled(settings, 'bundle_promo');
  const bundleExpansions = useMemo(() => {
    if (!bundleEnabled) return [];
    return cartBundles.flatMap((entry) => {
      const bundle = bundles.find((b) => b.id === entry.bundle_id);
      if (!bundle) return [];
      try {
        return [expandBundle(bundle, entry.quantity, productMap)];
      } catch {
        return [];
      }
    });
  }, [bundleEnabled, cartBundles, bundles, productMap]);

  const totals = useMemo(
    () =>
      computeLiveCartTotals(cartItems, productMap, {
        transactionDiscountType: txDiscountType,
        transactionDiscountValue: txDiscountValue,
        taxEnabled: settings?.tax_enabled ?? false,
        taxRatePercent: settings?.tax_rate_percent ?? 0,
        wholesaleEnabled: isFeatureEnabled(settings, 'wholesale_price'),
        bundleLines: bundleExpansions.map((e) => ({
          grossTotal: e.grossTotal,
          packageTotal: e.packageTotal,
        })),
      }),
    [cartItems, productMap, txDiscountType, txDiscountValue, settings, bundleExpansions],
  );

  const loyaltyEnabled = isFeatureEnabled(settings, 'loyalty');
  const selectedMember = loyaltyEnabled
    ? (members.find((member) => member.id === selectedMemberId) ?? null)
    : null;
  const maxRedeemable = selectedMember
    ? maxRedeemablePoints(selectedMember.points, totals.grandTotal)
    : 0;
  const requestedPoints = pointsRedeemedInput === '' ? 0 : pointsRedeemedInput;
  const effectivePointsRedeemed = selectedMember
    ? Math.min(Math.max(0, requestedPoints), maxRedeemable)
    : 0;
  const pointsDiscountAmount = computePointsDiscountAmount(effectivePointsRedeemed);
  const finalGrandTotal = totals.grandTotal - pointsDiscountAmount;
  const pointsEarnedPreview = selectedMember ? computePointsEarned(finalGrandTotal) : 0;

  const totalItemUnits = useMemo(
    () =>
      cartItems.reduce((acc, item) => acc + item.quantity, 0) +
      bundleExpansions.reduce(
        (acc, e) => acc + e.lines.reduce((sum, line) => sum + line.quantity, 0),
        0,
      ),
    [cartItems, bundleExpansions],
  );

  const stockViolations = useMemo(() => {
    const violations = evaluateStockViolations(cartItems, productMap);
    const seen = new Set(violations.map((v) => v.productId));
    for (const [productId, requested] of quantityByProductId.entries()) {
      const product = productMap.get(productId);
      if (product && requested > product.stock_on_hand && !seen.has(productId)) {
        violations.push({
          productId,
          productName: product.name,
          available: product.stock_on_hand,
          requested,
        });
      }
    }
    return violations;
  }, [cartItems, productMap, quantityByProductId]);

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

  const handleAddBundle = (bundleId: string) => {
    setCartBundles((prev) => {
      const existing = prev.find((entry) => entry.bundle_id === bundleId);
      if (existing) {
        return prev.map((entry) =>
          entry.bundle_id === bundleId ? { ...entry, quantity: entry.quantity + 1 } : entry,
        );
      }
      return [...prev, { bundle_id: bundleId, quantity: 1 }];
    });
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

  const handleCameraDetected = (code: string) => {
    setCameraOpen(false);
    const q = code.trim().toLowerCase();
    const exactMatch = products.find(
      (prod) =>
        prod.sku.toLowerCase() === q ||
        (prod.barcode !== null && prod.barcode.toLowerCase() === q),
    );
    if (exactMatch) {
      handleAddProduct(exactMatch);
      showToast(`${exactMatch.name} ditambahkan ke keranjang.`, 'success');
    } else {
      setSearch(code.trim());
      showToast(`Barcode ${code.trim()} tidak ditemukan di katalog.`, 'warning');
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
      confirmLabel: 'Kosongkan',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;

    setCartItems([]);
    setCartBundles([]);
    setTxDiscountType('none');
    setTxDiscountValue(0);
    setDiscountReason('');
    setDiscountAuthorized(false);
    setSelectedMemberId('');
    setPointsRedeemedInput(0);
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
    if (cartItems.length === 0 && cartBundles.length === 0) return;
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
            priceType: isFeatureEnabled(settings, 'wholesale_price')
              ? item.price_type
              : undefined,
          })),
          bundles: bundleEnabled
            ? cartBundles.map((entry) => ({ bundleId: entry.bundle_id, quantity: entry.quantity }))
            : undefined,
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
          memberId: selectedMember?.id ?? null,
          pointsRedeemed: effectivePointsRedeemed,
          credit: isFeatureEnabled(settings, 'customer_credit')
            ? (payload.credit ?? null)
            : null,
          cashierId: user?.id,
        },
        db,
      );

      setCartItems([]);
      setCartBundles([]);
      setTxDiscountType('none');
      setTxDiscountValue(0);
      setDiscountReason('');
      setDiscountAuthorized(false);
      setSelectedMemberId('');
      setPointsRedeemedInput(0);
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

  if (liveDataError && !liveData) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Data Kasir Lokal"
        action={
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Muat Ulang
          </Button>
        }
      >
        {liveDataError.message}
      </Alert>
    );
  }

  if (!liveData) {
    return <LoadingState label="Menyiapkan layar kasir dari IndexedDB..." />;
  }

  const cartPanelBody = (
    <div {...stylex.props(u.flex, u.flex_col, u.h_full)}>
      {cartItems.length === 0 && cartBundles.length === 0 ? (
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
                  wholesaleEnabled={isFeatureEnabled(settings, 'wholesale_price')}
                  onTogglePriceType={() =>
                    setCartItems((prev) =>
                      prev.map((row) =>
                        row.product_id === item.product_id
                          ? {
                              ...row,
                              price_type: row.price_type === 'wholesale' ? 'retail' : 'wholesale',
                            }
                          : row,
                      ),
                    )
                  }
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
                      onClick={() =>
                        setCartBundles((prev) =>
                          prev.flatMap((entry) =>
                            entry.bundle_id === expansion.bundle.id
                              ? entry.quantity > 1
                                ? [{ ...entry, quantity: entry.quantity - 1 }]
                                : []
                              : [entry],
                          ),
                        )
                      }
                    >
                      Kurangi Paket
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => handleAddBundle(expansion.bundle.id)}
                    >
                      Tambah Paket
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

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

            {loyaltyEnabled && (
              <div
                {...stylex.props(u.rounded_lg, u.border, u.border_base_300, u.px_3, u.py_2)}
                data-sx="space-y-2"
              >
                <Select
                  label="Member"
                  value={selectedMemberId}
                  onChange={(e) => {
                    setSelectedMemberId(e.target.value);
                    setPointsRedeemedInput(0);
                  }}
                  options={[
                    { value: '', label: 'Tanpa member' },
                    ...members.map((member) => ({
                      value: member.id,
                      label: `${member.name} · ${member.points.toLocaleString('id-ID')} poin`,
                    })),
                  ]}
                  helperText="1 poin per Rp10.000 total bersih; 1 poin = potongan Rp100."
                />
                {selectedMember && (
                  <>
                    <NumberInput
                      label="Tukar Poin"
                      suffixText="poin"
                      value={pointsRedeemedInput}
                      onValueChange={setPointsRedeemedInput}
                      helperText={`Saldo ${selectedMember.points.toLocaleString('id-ID')} poin · maksimal tukar ${maxRedeemable.toLocaleString('id-ID')} poin untuk transaksi ini.`}
                      error={
                        requestedPoints > maxRedeemable
                          ? `Melebihi batas; yang dipakai ${effectivePointsRedeemed.toLocaleString('id-ID')} poin.`
                          : undefined
                      }
                    />
                    {pointsDiscountAmount > 0 && (
                      <div {...stylex.props(u.flex, u.justify_between, u.text_success, u.font_semibold)}>
                        <span>
                          Potongan poin ({effectivePointsRedeemed.toLocaleString('id-ID')} poin)
                        </span>
                        <MoneyText amount={-pointsDiscountAmount} />
                      </div>
                    )}
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      Poin didapat dari transaksi ini: +{pointsEarnedPreview.toLocaleString('id-ID')}{' '}
                      poin
                    </p>
                  </>
                )}
              </div>
            )}

            <div {...stylex.props(u.flex, u.items_baseline, u.justify_between, u.pt_2, u.border_t, u.border_base_300)}>
              <span {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>Total</span>
              <MoneyText amount={finalGrandTotal} className={[u.text_2xl, u.font_bold, u.text_primary]} />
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

      {isFeatureEnabled(settings, 'cashier_shift') && <CashierShiftPanel />}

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

            {isFeatureEnabled(settings, 'camera_barcode') && (
              <Button
                variant="outline"
                size="md"
                leftIcon={<ScanBarcode {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                onClick={() => setCameraOpen(true)}
              >
                Pindai Kamera
              </Button>
            )}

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

          {bundleEnabled && bundles.length > 0 && (
            <div data-sx="space-y-2">
              <h2 {...stylex.props(u.text_sm, u.font_bold, u.text_base_content)}>
                Paket Promo
              </h2>
              <div
                {...stylex.props(
                  u.grid,
                  u.grid_cols_2,
                  u.sm_grid_cols_3,
                  u.xl_grid_cols_4,
                  u.gap_2_5,
                  u.combo_grid_cols_2_sm_grid_cols_3_xl_grid_cols_4_gap_2_5_sm_gap_3,
                )}
              >
                {bundles.map((bundle) => (
                  <BundleCard
                    key={bundle.id}
                    bundle={bundle}
                    productMap={productMap}
                    onAdd={handleAddBundle}
                  />
                ))}
              </div>
            </div>
          )}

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
            {cartItems.length + cartBundles.length > 0 && (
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
              disabled={cartItems.length === 0 && cartBundles.length === 0 || checkoutBlockedBySession}
              leftIcon={<CreditCard {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />}
              onClick={handleOpenPayment}
            >
              {checkoutBlockedBySession
                ? 'Sesi Offline Berakhir'
                : `Bayar ${cartItems.length + cartBundles.length > 0 ? `· ${finalGrandTotal.toLocaleString('id-ID')}` : ''}`}
            </Button>
          </div>
        </aside>
      </div>

      {/* Mobile Floating Cart Summary Bar (mengambang tepat di atas menu bar bawah floating) */}
      {cartItems.length + cartBundles.length > 0 && (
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
              <MoneyText amount={finalGrandTotal} className={[u.text_base, u.font_bold]} />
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
              disabled={cartItems.length === 0 && cartBundles.length === 0}
              onClick={() => void handleResetCart()}
            >
              Kosongkan
            </Button>
            <Button
              variant="primary"
              disabled={cartItems.length === 0 && cartBundles.length === 0 || checkoutBlockedBySession}
              leftIcon={<CreditCard {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={handleOpenPayment}
            >
              {checkoutBlockedBySession ? 'Sesi Habis' : 'Bayar'}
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
        grandTotal={finalGrandTotal}
        itemCount={totalItemUnits}
        isOnline={isOnline}
        submitting={checkoutSubmitting}
        errorMessage={checkoutError}
        onConfirmPayment={handleConfirmPayment}
        creditEnabled={isFeatureEnabled(settings, 'customer_credit')}
        creditCustomers={liveData.creditCustomers}
      />

      {/* Admin PIN Modal (Diskon & Override Stok) */}
      <AdminPinModal mode={adminPinMode} onClose={() => setAdminPinMode(null)} />

      {isFeatureEnabled(settings, 'camera_barcode') && (
        <CameraBarcodeModal
          open={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onDetected={handleCameraDetected}
        />
      )}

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
