import { useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { useToast } from '@/components/ui';
import type { PosDatabase } from '@/lib/db/database';
import type {
  CartBundleItem,
  CartDraftItem,
  MemberRecord,
  TransactionRecord,
} from '@/lib/db/schema';
import {
  completeOfflineTransaction,
  getTransactionDetail,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import type { DiscountType } from '@/lib/money';
import type { AdminPinModalMode } from './AdminPinModal';
import type { StockViolation } from './cart.logic';
import type { PaymentConfirmPayload } from './PaymentModal';

export interface UseCashierCheckoutFlowOptions {
  db: PosDatabase;
  cashierId?: string;
  hasCartEntries: boolean;
  checkoutBlockedBySession: boolean;
  offlineSessionMessage?: string | null;
  cartItems: CartDraftItem[];
  cartBundles: CartBundleItem[];
  bundleEnabled: boolean;
  creditEnabled: boolean;
  txDiscountType: DiscountType;
  txDiscountValue: number;
  discountReason: string;
  discountAuthorized: boolean;
  selectedMember: MemberRecord | null;
  effectivePointsRedeemed: number;
  stockOverrides: Record<string, string>;
  stockOverrideReason: string | null;
  stockViolations: StockViolation[];
  latestTransaction: TransactionRecord | null;
  searchInputRef: RefObject<HTMLInputElement | null>;
  setStockOverrides: Dispatch<SetStateAction<Record<string, string>>>;
  setMobileCartOpen: Dispatch<SetStateAction<boolean>>;
  setAdminPinMode: Dispatch<SetStateAction<AdminPinModalMode | null>>;
  onClearCartAfterCheckout: () => void;
}

export function useCashierCheckoutFlow({
  db,
  cashierId,
  hasCartEntries,
  checkoutBlockedBySession,
  offlineSessionMessage,
  cartItems,
  cartBundles,
  bundleEnabled,
  creditEnabled,
  txDiscountType,
  txDiscountValue,
  discountReason,
  discountAuthorized,
  selectedMember,
  effectivePointsRedeemed,
  stockOverrides,
  stockOverrideReason,
  stockViolations,
  latestTransaction,
  searchInputRef,
  setStockOverrides,
  setMobileCartOpen,
  setAdminPinMode,
  onClearCartAfterCheckout,
}: UseCashierCheckoutFlowOptions) {
  const { showToast } = useToast();
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);
  const [isNewCheckoutReceipt, setIsNewCheckoutReceipt] = useState(false);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const handleOpenPayment = () => {
    if (!hasCartEntries) return;
    if (checkoutBlockedBySession) {
      showToast(
        offlineSessionMessage ??
          'Sesi offline 7 hari telah berakhir. Masuk ulang saat online sebelum membuat transaksi baru.',
        'error',
      );
      return;
    }

    const uncoveredViolations = stockViolations.filter(
      (violation) => !(violation.productId in stockOverrides),
    );
    if (uncoveredViolations.length > 0) {
      const first = uncoveredViolations[0]!;
      setAdminPinMode({
        kind: 'stock_override',
        productName: first.productName,
        availableStock: first.available,
        requestedQty: first.requested,
        onApproved: (reason) => {
          const nextOverrides = { ...stockOverrides, [first.productId]: reason };
          setStockOverrides(nextOverrides);
          setCheckoutError(null);
          // Produk lain yang juga melewati stok tetap butuh PIN sendiri.
          const remaining = stockViolations.filter(
            (violation) => !(violation.productId in nextOverrides),
          );
          if (remaining.length === 0) {
            setMobileCartOpen(false);
            setPaymentModalOpen(true);
          } else {
            showToast(
              `Override ${first.productName} disetujui. Masih ada ${remaining.length} produk melewati stok yang butuh persetujuan Admin.`,
              'warning',
            );
          }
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
          })),
          bundles: bundleEnabled
            ? cartBundles.map((entry) => ({ bundleId: entry.bundle_id, quantity: entry.quantity }))
            : undefined,
          transactionDiscountType: txDiscountType,
          transactionDiscountValue: txDiscountValue,
          discountReason,
          discountAuthorizedByAdmin: discountAuthorized,
          stockOverrideApproved: Object.keys(stockOverrides).length > 0,
          stockOverrideReason: stockOverrideReason ?? undefined,
          stockOverrideProductIds: Object.keys(stockOverrides),
          paymentMethod: payload.paymentMethod,
          amountReceived: payload.amountReceived,
          paymentProofChecked: payload.paymentProofChecked,
          paymentReference: payload.paymentReference,
          splitPayments: payload.splitPayments ?? null,
          orderNote: payload.orderNote ?? null,
          memberId: selectedMember?.id ?? null,
          pointsRedeemed: effectivePointsRedeemed,
          credit: creditEnabled ? (payload.credit ?? null) : null,
          cashierId,
        },
        db,
      );

      onClearCartAfterCheckout();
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
    if (!latestTransaction) return;
    const detail = await getTransactionDetail(latestTransaction.id, db);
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
    paymentModalOpen,
    setPaymentModalOpen,
    receiptDetail,
    isNewCheckoutReceipt,
    checkoutSubmitting,
    checkoutError,
    handleOpenPayment,
    handleConfirmPayment,
    handleReopenLatestReceipt,
    handleCloseReceipt,
  };
}
