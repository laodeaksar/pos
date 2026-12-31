import * as stylex from '@stylexjs/stylex';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useConfirm, useToast, type CameraScanOutcome } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { listBundles } from '@/lib/db/bundles.repo';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { listCreditCustomers } from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listMembers } from '@/lib/db/members.repo';
import { listProducts } from '@/lib/db/products.repo';
import type { MemberRecord, ProductRecord, SaleUnit } from '@/lib/db/schema';
import { matchesProductSearch, searchProductsIndexed } from '@/lib/db/search.repo';
import { getStoreSettings, listRecentTransactions } from '@/lib/db/transactions.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { defaultCartSaleUnit, hasPackUnit } from '@/lib/pack';
import { useOnlineStatus } from '@/lib/pwa';
import { u } from '@/styles/utilities';
import type { AdminPinModalMode } from './AdminPinModal';
import {
  addProductToCart,
  decrementProductInCart,
  removeCartItem,
  toggleCartItemSaleUnit,
  updateCartItemQuantity,
} from './cart.logic';
import { useCashierCartDraft } from './useCashierCartDraft';
import { useCashierCheckoutFlow } from './useCashierCheckoutFlow';
import { useCashierHeldCarts } from './useCashierHeldCarts';

export interface UseCashierControllerOptions {
  search: string;
  setSearch: (value: string) => void;
  selectedCategory: string;
}

export function useCashierController({
  search,
  setSearch,
  selectedCategory,
}: UseCashierControllerOptions) {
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

  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [adminPinMode, setAdminPinMode] = useState<AdminPinModalMode | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const products = useMemo(() => liveData?.products ?? [], [liveData?.products]);
  const bundles = useMemo(() => liveData?.bundles ?? [], [liveData?.bundles]);
  const members: MemberRecord[] = liveData?.members ?? [];
  const categories = useMemo(() => liveData?.categories ?? [], [liveData?.categories]);
  const settings = liveData?.settings;

  const bundleEnabled = isFeatureEnabled(settings, 'bundle_promo');
  const wholesaleEnabled = isFeatureEnabled(settings, 'wholesale_price');
  const cameraBarcodeEnabled = isFeatureEnabled(settings, 'camera_barcode');
  const cashierShiftEnabled = isFeatureEnabled(settings, 'cashier_shift');
  const loyaltyEnabled = isFeatureEnabled(settings, 'loyalty');
  const creditEnabled = isFeatureEnabled(settings, 'customer_credit');
  const splitPaymentEnabled = isFeatureEnabled(settings, 'split_payment');
  const cashRoundingNotesEnabled = isFeatureEnabled(settings, 'cash_rounding_notes');
  const expiryTrackingEnabled = isFeatureEnabled(settings, 'expiry_tracking');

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

  const indexedProductIds = useLiveQuery(async () => {
    const q = search.trim();
    if (!q) return null;
    const matched = await searchProductsIndexed(q, { includeInactive: false }, db);
    return new Set(matched.map((item) => item.id));
  }, [search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (!q) return true;
      if (indexedProductIds) return indexedProductIds.has(p.id);
      return matchesProductSearch(p, q);
    });
  }, [products, search, selectedCategory, indexedProductIds]);

  const handleSaleModeReconciled = useCallback(
    (productNames: string[]) => {
      const uniqueNames = Array.from(new Set(productNames));
      const preview =
        uniqueNames.length === 1
          ? uniqueNames[0]
          : `${uniqueNames.slice(0, 2).join(', ')}${uniqueNames.length > 2 ? ` +${uniqueNames.length - 2} lainnya` : ''}`;
      showToast(
        `Item keranjang disesuaikan ke mode penjualan terbaru: ${preview}.`,
        'warning',
      );
    },
    [showToast],
  );

  const cart = useCashierCartDraft({
    db,
    productMap,
    bundles,
    members,
    settings,
    bundleEnabled,
    wholesaleEnabled,
    loyaltyEnabled,
    onSaleModeReconciled: handleSaleModeReconciled,
  });

  const held = useCashierHeldCarts({
    hasCartEntries: cart.hasCartEntries,
    cartItems: cart.cartItems,
    cartBundles: cart.cartBundles,
    selectedMemberId: cart.selectedMemberId,
    effectivePointsRedeemed: cart.effectivePointsRedeemed,
    txDiscountType: cart.txDiscountType,
    txDiscountValue: cart.txDiscountValue,
    discountReason: cart.discountReason,
    discountAuthorized: cart.discountAuthorized,
    totalItemUnits: cart.totalItemUnits,
    finalGrandTotal: cart.finalGrandTotal,
    productMap,
    bundleEnabled,
    bundles,
    searchInputRef,
    onResetActiveCart: async () => {
      setMobileCartOpen(false);
      await cart.clearCartDraftAndFields();
    },
    onApplyResumedCart: (resumed) => {
      cart.setCartItems(resumed.items);
      cart.setCartBundles(resumed.bundles);
      cart.setTxDiscountType(resumed.transaction_discount_type);
      cart.setTxDiscountValue(resumed.transaction_discount_value);
      cart.setDiscountReason(resumed.discount_reason);
      cart.setDiscountAuthorized(resumed.discount_authorized);
      cart.setSelectedMemberId(resumed.member_id);
      cart.setPointsRedeemedInput(resumed.points_redeemed);
      // Wajib evaluasi ulang override stok bila stok berubah saat keranjang ditahan.
      cart.setStockOverrides({});
    },
  });

  const checkout = useCashierCheckoutFlow({
    db,
    cashierId: user?.id,
    hasCartEntries: cart.hasCartEntries,
    checkoutBlockedBySession,
    offlineSessionMessage: offlineSession.message,
    cartItems: cart.cartItems,
    cartBundles: cart.cartBundles,
    bundleEnabled,
    creditEnabled,
    txDiscountType: cart.txDiscountType,
    txDiscountValue: cart.txDiscountValue,
    discountReason: cart.discountReason,
    discountAuthorized: cart.discountAuthorized,
    selectedMember: cart.selectedMember,
    effectivePointsRedeemed: cart.effectivePointsRedeemed,
    stockOverrides: cart.stockOverrides,
    stockOverrideReason: cart.stockOverrideReason,
    stockViolations: cart.stockViolations,
    latestTransaction: liveData?.latestTransaction ?? null,
    searchInputRef,
    setStockOverrides: cart.setStockOverrides,
    setMobileCartOpen,
    setAdminPinMode,
    onClearCartAfterCheckout: cart.clearCartFields,
  });

  const handleAddProduct = (product: ProductRecord) => {
    const hasOverride = product.id in cart.stockOverrides;
    const result = addProductToCart(cart.cartItems, product, hasOverride);

    if (result.exceededStock) {
      const existing = cart.cartItems.find((i) => i.product_id === product.id);
      const effectiveUnit = existing?.sale_unit ?? defaultCartSaleUnit(product);
      const step =
        effectiveUnit === 'pack' && hasPackUnit(product.pack_size) ? product.pack_size : 1;
      const nextRequested = (cart.quantityByProductId.get(product.id) ?? 0) + step;
      setAdminPinMode({
        kind: 'stock_override',
        productName: product.name,
        availableStock: product.stock_on_hand,
        requestedQty: nextRequested,
        onApproved: (reason) => {
          cart.setStockOverrides((prev) => ({ ...prev, [product.id]: reason }));
          cart.setCartItems((prev) => addProductToCart(prev, product, true).items);
          showToast(`Override stok disetujui Admin untuk ${product.name}.`, 'warning');
        },
      });
      return;
    }

    cart.setCartItems(result.items);
  };

  const handleAddBundle = (bundleId: string) => {
    cart.setCartBundles((prev) => {
      const existing = prev.find((entry) => entry.bundle_id === bundleId);
      if (existing) {
        return prev.map((entry) =>
          entry.bundle_id === bundleId ? { ...entry, quantity: entry.quantity + 1 } : entry,
        );
      }
      return [...prev, { bundle_id: bundleId, quantity: 1 }];
    });
  };

  const handleDecrementBundle = (bundleId: string) => {
    cart.setCartBundles((prev) =>
      prev.flatMap((entry) =>
        entry.bundle_id === bundleId
          ? entry.quantity > 1
            ? [{ ...entry, quantity: entry.quantity - 1 }]
            : []
          : [entry],
      ),
    );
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

  const handleCameraDetected = (
    code: string,
    meta?: { continuous: boolean },
  ): CameraScanOutcome => {
    const continuous = Boolean(meta?.continuous);
    const cleanCode = code.trim();
    const q = cleanCode.toLowerCase();
    const exactMatch = products.find(
      (prod) =>
        prod.sku.toLowerCase() === q ||
        (prod.barcode !== null && prod.barcode.toLowerCase() === q),
    );

    if (exactMatch) {
      const check = addProductToCart(
        cart.cartItems,
        exactMatch,
        exactMatch.id in cart.stockOverrides,
      );
      if (check.exceededStock) {
        setCameraOpen(false);
        handleAddProduct(exactMatch);
        return {
          ok: false,
          label: `Stok ${exactMatch.name} habis — butuh persetujuan Admin.`,
        };
      }
      handleAddProduct(exactMatch);
      if (!continuous) {
        setCameraOpen(false);
        showToast(`${exactMatch.name} ditambahkan ke keranjang.`, 'success');
      }
      return {
        ok: true,
        label: `${exactMatch.name} ditambahkan ke keranjang.`,
      };
    }

    if (!continuous) {
      setCameraOpen(false);
      setSearch(cleanCode);
      showToast(`Barcode ${cleanCode} tidak ditemukan di katalog.`, 'warning');
    }
    return {
      ok: false,
      label: `Barcode ${cleanCode} tidak ditemukan di katalog.`,
    };
  };

  const handleIncrement = (product: ProductRecord) => {
    handleAddProduct(product);
  };

  const handleDecrement = (product: ProductRecord) => {
    const result = decrementProductInCart(
      cart.cartItems,
      product,
      product.id in cart.stockOverrides,
    );
    cart.setCartItems(result.items);
  };

  const handleSetQuantity = (product: ProductRecord, quantity: number) => {
    const result = updateCartItemQuantity(
      cart.cartItems,
      product,
      quantity,
      product.id in cart.stockOverrides,
    );
    if (result.exceededStock) {
      showToast(
        `Stok ${product.name} hanya ${result.availableStock}. Minta override Admin bila tetap dijual.`,
        'warning',
      );
      return;
    }
    cart.setCartItems(result.items);
  };

  const handleRemove = (productId: string) => {
    cart.setCartItems((prev) => removeCartItem(prev, productId));
  };

  const handleToggleSaleUnit = (product: ProductRecord, nextUnit: SaleUnit) => {
    const hasOverride = product.id in cart.stockOverrides;
    const result = toggleCartItemSaleUnit(cart.cartItems, product, nextUnit, hasOverride);

    if (result.exceededStock && hasPackUnit(product.pack_size)) {
      const existingQty = cart.cartItems.find((i) => i.product_id === product.id)?.quantity ?? 1;
      const targetPacks = Math.max(1, Math.ceil(existingQty / product.pack_size));
      const targetQty = targetPacks * product.pack_size;
      setAdminPinMode({
        kind: 'stock_override',
        productName: product.name,
        availableStock: product.stock_on_hand,
        requestedQty: targetQty,
        onApproved: (reason) => {
          cart.setStockOverrides((prev) => ({ ...prev, [product.id]: reason }));
          cart.setCartItems((prev) => toggleCartItemSaleUnit(prev, product, nextUnit, true).items);
          showToast(`Override stok disetujui Admin untuk ${product.name}.`, 'warning');
        },
      });
      return;
    }

    cart.setCartItems(result.items);
  };

  const handleSelectMember = (memberId: string) => {
    cart.setSelectedMemberId(memberId);
    cart.setPointsRedeemedInput(0);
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

    setMobileCartOpen(false);
    await cart.clearCartDraftAndFields();
    showToast('Keranjang belanja dikosongkan.', 'info');
  };

  return {
    liveData,
    liveDataError,
    isOnline,
    searchInputRef,
    checkoutBlockedBySession,
    settings,
    bundles,
    members,
    searchSuggestions,
    productMap,
    categoryNameById,
    quantityByProductId: cart.quantityByProductId,
    quantityByBundleId: cart.quantityByBundleId,
    categoryTabItems,
    filteredProducts,
    bundleEnabled,
    wholesaleEnabled,
    cameraBarcodeEnabled,
    cashierShiftEnabled,
    loyaltyEnabled,
    creditEnabled,
    splitPaymentEnabled,
    cashRoundingNotesEnabled,
    expiryTrackingEnabled,
    cartItems: cart.cartItems,
    bundleExpansions: cart.bundleExpansions,
    totals: cart.totals,
    selectedMemberId: cart.selectedMemberId,
    selectedMember: cart.selectedMember,
    pointsRedeemedInput: cart.pointsRedeemedInput,
    setPointsRedeemedInput: cart.setPointsRedeemedInput,
    maxRedeemable: cart.maxRedeemable,
    requestedPoints: cart.requestedPoints,
    effectivePointsRedeemed: cart.effectivePointsRedeemed,
    pointsDiscountAmount: cart.pointsDiscountAmount,
    finalGrandTotal: cart.finalGrandTotal,
    pointsEarnedPreview: cart.pointsEarnedPreview,
    totalItemUnits: cart.totalItemUnits,
    hasCartEntries: cart.hasCartEntries,
    stockOverrideReason: cart.stockOverrideReason,
    mobileCartOpen,
    setMobileCartOpen,
    paymentModalOpen: checkout.paymentModalOpen,
    setPaymentModalOpen: checkout.setPaymentModalOpen,
    adminPinMode,
    setAdminPinMode,
    receiptDetail: checkout.receiptDetail,
    cameraOpen,
    setCameraOpen,
    heldCarts: held.heldCarts,
    heldCartsModalOpen: held.heldCartsModalOpen,
    setHeldCartsModalOpen: held.setHeldCartsModalOpen,
    isNewCheckoutReceipt: checkout.isNewCheckoutReceipt,
    checkoutSubmitting: checkout.checkoutSubmitting,
    checkoutError: checkout.checkoutError,
    handleAddProduct,
    handleAddBundle,
    handleDecrementBundle,
    handleBarcodeOrSearchEnter,
    handleCameraDetected,
    handleIncrement,
    handleDecrement,
    handleSetQuantity,
    handleRemove,
    handleToggleSaleUnit,
    handleSelectMember,
    handleResetCart,
    handleHoldCurrentCart: held.handleHoldCurrentCart,
    handleResumeHeldCart: held.handleResumeHeldCart,
    handleDeleteHeldCart: held.handleDeleteHeldCart,
    handleOpenPayment: checkout.handleOpenPayment,
    handleConfirmPayment: checkout.handleConfirmPayment,
    handleReopenLatestReceipt: checkout.handleReopenLatestReceipt,
    handleCloseReceipt: checkout.handleCloseReceipt,
  };
}
