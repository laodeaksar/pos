import { useCallback, useEffect, useMemo, useState } from 'react';
import { expandBundle } from '@/lib/db/bundles.repo';
import { clearCartDraft, loadCartDraft, saveCartDraft } from '@/lib/db/cart.repo';
import type { PosDatabase } from '@/lib/db/database';
import type {
  BundleRecord,
  CartBundleItem,
  CartDraftItem,
  MemberRecord,
  ProductRecord,
  StoreSettingsRecord,
} from '@/lib/db/schema';
import { isFeatureEnabled } from '@/lib/feature-flags';
import {
  computePointsDiscountAmount,
  computePointsEarned,
  maxRedeemablePoints,
} from '@/lib/loyalty';
import type { DiscountType } from '@/lib/money';
import {
  computeCartDisplayItemCount,
  computeLiveCartTotals,
  evaluateStockViolations,
  reconcileCartItemsWithSaleModes,
} from './cart.logic';

export interface UseCashierCartDraftOptions {
  db: PosDatabase;
  productMap: Map<string, ProductRecord>;
  bundles: BundleRecord[];
  members: MemberRecord[];
  settings?: StoreSettingsRecord;
  bundleEnabled: boolean;
  wholesaleEnabled: boolean;
  loyaltyEnabled: boolean;
  onSaleModeReconciled?: (productNames: string[]) => void;
}

export function useCashierCartDraft({
  db,
  productMap,
  bundles,
  members,
  settings,
  bundleEnabled,
  wholesaleEnabled,
  loyaltyEnabled,
  onSaleModeReconciled,
}: UseCashierCartDraftOptions) {
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartItems, setCartItems] = useState<CartDraftItem[]>([]);
  const [cartBundles, setCartBundles] = useState<CartBundleItem[]>([]);
  const [txDiscountType, setTxDiscountType] = useState<DiscountType>('none');
  const [txDiscountValue, setTxDiscountValue] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [discountAuthorized, setDiscountAuthorized] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [pointsRedeemedInput, setPointsRedeemedInput] = useState<number | ''>(0);
  // Override stok per produk: productId -> alasan Admin. Persetujuan untuk
  // satu produk tidak membuka produk lain di keranjang yang sama.
  const [stockOverrides, setStockOverrides] = useState<Record<string, string>>({});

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

  // Selaraskan otomatis draf/keranjang aktif bila Admin mengubah mode jual produk.
  useEffect(() => {
    if (!cartHydrated || productMap.size === 0 || cartItems.length === 0) return;
    const result = reconcileCartItemsWithSaleModes(cartItems, productMap);
    if (result.changedProductNames.length > 0) {
      setCartItems(result.items);
      onSaleModeReconciled?.(result.changedProductNames);
    }
  }, [cartHydrated, cartItems, productMap, onSaleModeReconciled]);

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
    () => computeCartDisplayItemCount(cartItems, productMap, bundleExpansions),
    [cartItems, productMap, bundleExpansions],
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

  const stockOverrideReason =
    Object.keys(stockOverrides).length > 0 ? Object.values(stockOverrides).join('; ') : null;

  const clearCartFields = useCallback(() => {
    setCartItems([]);
    setCartBundles([]);
    setTxDiscountType('none');
    setTxDiscountValue(0);
    setDiscountReason('');
    setDiscountAuthorized(false);
    setSelectedMemberId('');
    setPointsRedeemedInput(0);
    setStockOverrides({});
  }, []);

  const clearCartDraftAndFields = useCallback(async () => {
    clearCartFields();
    await clearCartDraft(db);
  }, [clearCartFields, db]);

  return {
    cartItems,
    setCartItems,
    cartBundles,
    setCartBundles,
    txDiscountType,
    setTxDiscountType,
    txDiscountValue,
    setTxDiscountValue,
    discountReason,
    setDiscountReason,
    discountAuthorized,
    setDiscountAuthorized,
    selectedMemberId,
    setSelectedMemberId,
    pointsRedeemedInput,
    setPointsRedeemedInput,
    stockOverrides,
    setStockOverrides,
    stockOverrideReason,
    quantityByProductId,
    quantityByBundleId,
    bundleExpansions,
    totals,
    selectedMember,
    maxRedeemable,
    requestedPoints,
    effectivePointsRedeemed,
    pointsDiscountAmount,
    finalGrandTotal,
    pointsEarnedPreview,
    totalItemUnits,
    hasCartEntries,
    stockViolations,
    clearCartFields,
    clearCartDraftAndFields,
  };
}
