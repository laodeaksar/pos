import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useConfirm, useToast, type CameraScanOutcome } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { expandBundle, listBundles } from '@/lib/db/bundles.repo';
import { clearCartDraft, loadCartDraft, saveCartDraft } from '@/lib/db/cart.repo';
import { listActiveCategories } from '@/lib/db/categories.repo';
import { listCreditCustomers } from '@/lib/db/credits.repo';
import { getPosDatabase } from '@/lib/db/database';
import { listMembers } from '@/lib/db/members.repo';
import { listProducts } from '@/lib/db/products.repo';
import type {
  CartBundleItem,
  CartDraftItem,
  MemberRecord,
  ProductRecord,
  SaleUnit,
} from '@/lib/db/schema';
import {
  completeOfflineTransaction,
  getStoreSettings,
  getTransactionDetail,
  listRecentTransactions,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  computePointsDiscountAmount,
  computePointsEarned,
  maxRedeemablePoints,
} from '@/lib/loyalty';
import type { DiscountType } from '@/lib/money';
import { hasPackUnit } from '@/lib/pack';
import { useOnlineStatus } from '@/lib/pwa';
import { u } from '@/styles/utilities';
import type { AdminPinModalMode } from './AdminPinModal';
import {
  addProductToCart,
  computeLiveCartTotals,
  decrementProductInCart,
  evaluateStockViolations,
  removeCartItem,
  toggleCartItemSaleUnit,
} from './cart.logic';
import {
  addHeldCart,
  createHeldCartEntry,
  loadHeldCarts,
  persistHeldCarts,
  removeHeldCart,
  type HeldCartEntry,
} from './held-carts';
import type { PaymentConfirmPayload } from './PaymentModal';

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
  const [heldCarts, setHeldCarts] = useState<HeldCartEntry[]>([]);
  const [heldCartsModalOpen, setHeldCartsModalOpen] = useState(false);

  // Hydrate held carts safely on client mount (avoids SSR mismatch)
  useEffect(() => {
    setHeldCarts(loadHeldCarts());
  }, []);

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

  const quantityByBundleId = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of cartBundles) {
      map.set(entry.bundle_id, entry.quantity);
    }
    return map;
  }, [cartBundles]);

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
  const wholesaleEnabled = isFeatureEnabled(settings, 'wholesale_price');
  const cameraBarcodeEnabled = isFeatureEnabled(settings, 'camera_barcode');
  const cashierShiftEnabled = isFeatureEnabled(settings, 'cashier_shift');
  const loyaltyEnabled = isFeatureEnabled(settings, 'loyalty');
  const creditEnabled = isFeatureEnabled(settings, 'customer_credit');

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
        wholesaleEnabled,
        bundleLines: bundleExpansions.map((e) => ({
          grossTotal: e.grossTotal,
          packageTotal: e.packageTotal,
        })),
      }),
    [
      cartItems,
      productMap,
      txDiscountType,
      txDiscountValue,
      settings,
      wholesaleEnabled,
      bundleExpansions,
    ],
  );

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

  const hasCartEntries = cartItems.length > 0 || cartBundles.length > 0;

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
      const existing = cartItems.find((i) => i.product_id === product.id);
      const step =
        existing?.sale_unit === 'pack' && hasPackUnit(product.pack_size) ? product.pack_size : 1;
      const nextRequested = (quantityByProductId.get(product.id) ?? 0) + step;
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

  const handleDecrementBundle = (bundleId: string) => {
    setCartBundles((prev) =>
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
      const check = addProductToCart(cartItems, exactMatch, stockOverrideReason !== null);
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
    const result = decrementProductInCart(cartItems, product, stockOverrideReason !== null);
    setCartItems(result.items);
  };

  const handleRemove = (productId: string) => {
    setCartItems((prev) => removeCartItem(prev, productId));
  };

  const handleToggleSaleUnit = (product: ProductRecord, nextUnit: SaleUnit) => {
    const hasOverride = stockOverrideReason !== null;
    const result = toggleCartItemSaleUnit(cartItems, product, nextUnit, hasOverride);

    if (result.exceededStock && hasPackUnit(product.pack_size)) {
      const existingQty = cartItems.find((i) => i.product_id === product.id)?.quantity ?? 1;
      const targetPacks = Math.max(1, Math.ceil(existingQty / product.pack_size));
      const targetQty = targetPacks * product.pack_size;
      setAdminPinMode({
        kind: 'stock_override',
        productName: product.name,
        availableStock: product.stock_on_hand,
        requestedQty: targetQty,
        onApproved: (reason) => {
          setStockOverrideReason(reason);
          setCartItems((prev) => toggleCartItemSaleUnit(prev, product, nextUnit, true).items);
          showToast(`Override stok disetujui Admin untuk ${product.name}.`, 'warning');
        },
      });
      return;
    }

    setCartItems(result.items);
  };

  const handleTogglePriceType = (productId: string) => {
    setCartItems((prev) =>
      prev.map((row) =>
        row.product_id === productId
          ? {
              ...row,
              price_type: row.price_type === 'wholesale' ? 'retail' : 'wholesale',
            }
          : row,
      ),
    );
  };

  const handleSelectMember = (memberId: string) => {
    setSelectedMemberId(memberId);
    setPointsRedeemedInput(0);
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

  const resetCartStateOnly = async () => {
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
  };

  const handleHoldCurrentCart = (label: string) => {
    if (!hasCartEntries) return;
    try {
      const entry = createHeldCartEntry({
        label,
        items: cartItems,
        bundles: cartBundles,
        member_id: selectedMemberId || null,
        points_redeemed: effectivePointsRedeemed,
        transaction_discount_type: txDiscountType,
        transaction_discount_value: txDiscountValue,
        discount_reason: discountReason,
        discount_authorized: discountAuthorized,
        item_count: totalItemUnits,
        estimated_total: finalGrandTotal,
      });
      const result = addHeldCart(heldCarts, entry);
      if (!result.ok) {
        showToast(result.message, 'warning');
        return;
      }
      setHeldCarts(result.next);
      persistHeldCarts(result.next);
      void resetCartStateOnly();
      setHeldCartsModalOpen(false);
      showToast(
        entry.label
          ? `Keranjang "${entry.label}" disimpan sementara.`
          : 'Keranjang disimpan sementara.',
        'success',
      );
      searchInputRef.current?.focus();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyimpan keranjang tertunda.',
        'error',
      );
    }
  };

  const handleResumeHeldCart = async (id: string) => {
    const entry = heldCarts.find((item) => item.id === id);
    if (!entry) return;

    if (hasCartEntries) {
      const ok = await confirm({
        title: 'Ganti keranjang aktif?',
        description:
          'Keranjang saat ini sudah berisi barang. Lanjutkan mengganti dengan keranjang tertunda?',
        confirmLabel: 'Ganti Keranjang',
        cancelLabel: 'Batal',
        confirmVariant: 'warning',
      });
      if (!ok) return;
    }

    const availableItems = entry.items.filter((item) => productMap.has(item.product_id));
    const skippedCount = entry.items.length - availableItems.length;
    const availableBundles = bundleEnabled
      ? entry.bundles.filter((b) => bundles.some((rec) => rec.id === b.bundle_id))
      : [];

    setCartItems(availableItems);
    setCartBundles(availableBundles);
    setTxDiscountType(entry.transaction_discount_type);
    setTxDiscountValue(entry.transaction_discount_value);
    setDiscountReason(entry.discount_reason);
    setDiscountAuthorized(entry.discount_authorized);
    setSelectedMemberId(entry.member_id ?? '');
    setPointsRedeemedInput(entry.points_redeemed ?? 0);
    // Wajib evaluasi ulang override stok bila stok berubah saat keranjang ditahan.
    setStockOverrideReason(null);

    const nextHeld = removeHeldCart(heldCarts, id);
    setHeldCarts(nextHeld);
    persistHeldCarts(nextHeld);
    setHeldCartsModalOpen(false);

    if (skippedCount > 0) {
      showToast(
        `Keranjang dilanjutkan (${skippedCount} produk tidak lagi tersedia dan dilewati).`,
        'warning',
      );
    } else {
      showToast(
        entry.label ? `Keranjang "${entry.label}" dilanjutkan.` : 'Keranjang dilanjutkan.',
        'success',
      );
    }
    searchInputRef.current?.focus();
  };

  const handleDeleteHeldCart = async (id: string) => {
    const entry = heldCarts.find((item) => item.id === id);
    if (!entry) return;
    const ok = await confirm({
      title: 'Hapus keranjang tertunda?',
      description: entry.label
        ? `Antrean "${entry.label}" akan dihapus dari perangkat ini.`
        : 'Antrean keranjang tertunda ini akan dihapus dari perangkat ini.',
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!ok) return;
    const nextHeld = removeHeldCart(heldCarts, id);
    setHeldCarts(nextHeld);
    persistHeldCarts(nextHeld);
    showToast('Keranjang tertunda dihapus.', 'info');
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
    if (!hasCartEntries) return;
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
            saleUnit: item.sale_unit,
            discountType: item.discount_type,
            discountValue: item.discount_value,
            priceType: wholesaleEnabled ? item.price_type : undefined,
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
          credit: creditEnabled ? (payload.credit ?? null) : null,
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

  const handleCloseReceipt = () => {
    setReceiptDetail(null);
    searchInputRef.current?.focus();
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
    quantityByProductId,
    quantityByBundleId,
    categoryTabItems,
    filteredProducts,
    bundleEnabled,
    wholesaleEnabled,
    cameraBarcodeEnabled,
    cashierShiftEnabled,
    loyaltyEnabled,
    creditEnabled,
    cartItems,
    bundleExpansions,
    totals,
    selectedMemberId,
    selectedMember,
    pointsRedeemedInput,
    setPointsRedeemedInput,
    maxRedeemable,
    requestedPoints,
    effectivePointsRedeemed,
    pointsDiscountAmount,
    finalGrandTotal,
    pointsEarnedPreview,
    totalItemUnits,
    hasCartEntries,
    stockOverrideReason,
    mobileCartOpen,
    setMobileCartOpen,
    paymentModalOpen,
    setPaymentModalOpen,
    adminPinMode,
    setAdminPinMode,
    receiptDetail,
    cameraOpen,
    setCameraOpen,
    heldCarts,
    heldCartsModalOpen,
    setHeldCartsModalOpen,
    isNewCheckoutReceipt,
    checkoutSubmitting,
    checkoutError,
    handleAddProduct,
    handleAddBundle,
    handleDecrementBundle,
    handleBarcodeOrSearchEnter,
    handleCameraDetected,
    handleIncrement,
    handleDecrement,
    handleRemove,
    handleToggleSaleUnit,
    handleTogglePriceType,
    handleSelectMember,
    handleResetCart,
    handleHoldCurrentCart,
    handleResumeHeldCart,
    handleDeleteHeldCart,
    handleOpenTransactionDiscount,
    handleOpenItemDiscount,
    handleOpenPayment,
    handleConfirmPayment,
    handleReopenLatestReceipt,
    handleCloseReceipt,
  };
}
