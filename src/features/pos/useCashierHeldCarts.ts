import { useEffect, useState, type RefObject } from 'react';
import { useConfirm, useToast } from '@/components/ui';
import type {
  BundleRecord,
  CartBundleItem,
  CartDraftItem,
  ProductRecord,
} from '@/lib/db/schema';
import type { DiscountType } from '@/lib/money';
import { reconcileCartItemsWithSaleModes } from './cart.logic';
import {
  addHeldCart,
  createHeldCartEntry,
  loadHeldCarts,
  persistHeldCarts,
  removeHeldCart,
  type HeldCartEntry,
} from './held-carts';

export interface UseCashierHeldCartsOptions {
  hasCartEntries: boolean;
  cartItems: CartDraftItem[];
  cartBundles: CartBundleItem[];
  selectedMemberId: string;
  effectivePointsRedeemed: number;
  txDiscountType: DiscountType;
  txDiscountValue: number;
  discountReason: string;
  discountAuthorized: boolean;
  totalItemUnits: number;
  finalGrandTotal: number;
  productMap: Map<string, ProductRecord>;
  bundleEnabled: boolean;
  bundles: BundleRecord[];
  searchInputRef: RefObject<HTMLInputElement | null>;
  onResetActiveCart: () => Promise<void>;
  onApplyResumedCart: (payload: {
    items: CartDraftItem[];
    bundles: CartBundleItem[];
    transaction_discount_type: DiscountType;
    transaction_discount_value: number;
    discount_reason: string;
    discount_authorized: boolean;
    member_id: string;
    points_redeemed: number;
  }) => void;
}

export function useCashierHeldCarts({
  hasCartEntries,
  cartItems,
  cartBundles,
  selectedMemberId,
  effectivePointsRedeemed,
  txDiscountType,
  txDiscountValue,
  discountReason,
  discountAuthorized,
  totalItemUnits,
  finalGrandTotal,
  productMap,
  bundleEnabled,
  bundles,
  searchInputRef,
  onResetActiveCart,
  onApplyResumedCart,
}: UseCashierHeldCartsOptions) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [heldCarts, setHeldCarts] = useState<HeldCartEntry[]>([]);
  const [heldCartsModalOpen, setHeldCartsModalOpen] = useState(false);

  // Hydrate held carts safely on client mount (avoids SSR mismatch)
  useEffect(() => {
    setHeldCarts(loadHeldCarts());
  }, []);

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
      void onResetActiveCart();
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
    const reconciled = reconcileCartItemsWithSaleModes(availableItems, productMap);
    const availableBundles = bundleEnabled
      ? entry.bundles.filter((b) => bundles.some((rec) => rec.id === b.bundle_id))
      : [];

    onApplyResumedCart({
      items: reconciled.items,
      bundles: availableBundles,
      transaction_discount_type: entry.transaction_discount_type,
      transaction_discount_value: entry.transaction_discount_value,
      discount_reason: entry.discount_reason,
      discount_authorized: entry.discount_authorized,
      member_id: entry.member_id ?? '',
      points_redeemed: entry.points_redeemed ?? 0,
    });

    const nextHeld = removeHeldCart(heldCarts, id);
    setHeldCarts(nextHeld);
    persistHeldCarts(nextHeld);
    setHeldCartsModalOpen(false);

    const adjustedCount = reconciled.changedProductNames.length;
    if (skippedCount > 0 || adjustedCount > 0) {
      const notes: string[] = [];
      if (skippedCount > 0) {
        notes.push(`${skippedCount} produk tidak lagi tersedia dan dilewati`);
      }
      if (adjustedCount > 0) {
        notes.push(`${adjustedCount} produk disesuaikan ke mode penjualan terbaru`);
      }
      showToast(`Keranjang dilanjutkan (${notes.join(', ')}).`, 'warning');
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
        ? `Keranjang tertunda "${entry.label}" akan dihapus dari perangkat ini.`
        : 'Keranjang tertunda ini akan dihapus dari perangkat ini.',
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

  return {
    heldCarts,
    heldCartsModalOpen,
    setHeldCartsModalOpen,
    handleHoldCurrentCart,
    handleResumeHeldCart,
    handleDeleteHeldCart,
  };
}
