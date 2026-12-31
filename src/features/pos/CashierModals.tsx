import { CameraBarcodeModal, type CameraScanOutcome } from '@/components/ui';
import type { CreditCustomerRecord, MemberRecord, StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import { AdminPinModal, type AdminPinModalMode } from './AdminPinModal';
import type { HeldCartEntry } from './held-carts';
import { HeldCartsModal } from './HeldCartsModal';
import { PaymentModal, type PaymentConfirmPayload } from './PaymentModal';
import { ReceiptModal } from './ReceiptModal';

export interface CashierModalsProps {
  paymentModalOpen: boolean;
  onClosePayment: () => void;
  finalGrandTotal: number;
  totalItemUnits: number;
  isOnline: boolean;
  checkoutSubmitting: boolean;
  checkoutError: string | null;
  onConfirmPayment: (payload: PaymentConfirmPayload) => Promise<void>;
  splitPaymentEnabled?: boolean;
  cashRoundingNotesEnabled?: boolean;
  creditEnabled: boolean;
  creditCustomers: CreditCustomerRecord[];
  loyaltyEnabled: boolean;
  members: MemberRecord[];
  selectedMemberId: string;
  selectedMember: MemberRecord | null;
  pointsRedeemedInput: number | '';
  maxRedeemable: number;
  requestedPoints: number;
  effectivePointsRedeemed: number;
  pointsDiscountAmount: number;
  pointsEarnedPreview: number;
  onSelectMember: (memberId: string) => void;
  onChangePointsRedeemed: (value: number | '') => void;
  adminPinMode: AdminPinModalMode | null;
  onCloseAdminPin: () => void;
  cameraBarcodeEnabled: boolean;
  cameraOpen: boolean;
  onCloseCamera: () => void;
  onCameraDetected: (code: string, meta?: { continuous: boolean }) => CameraScanOutcome | void;
  receiptDetail: CompletedTransactionDetail | null;
  onCloseReceipt: () => void;
  settings: StoreSettingsRecord | undefined;
  isNewCheckoutReceipt: boolean;
  heldCartsModalOpen: boolean;
  onCloseHeldCarts: () => void;
  heldCarts: HeldCartEntry[];
  hasActiveCart: boolean;
  onHoldCurrentCart: (label: string) => void;
  onResumeHeldCart: (id: string) => void;
  onDeleteHeldCart: (id: string) => void;
}

export function CashierModals({
  paymentModalOpen,
  onClosePayment,
  finalGrandTotal,
  totalItemUnits,
  isOnline,
  checkoutSubmitting,
  checkoutError,
  onConfirmPayment,
  splitPaymentEnabled = false,
  cashRoundingNotesEnabled = false,
  creditEnabled,
  creditCustomers,
  loyaltyEnabled,
  members,
  selectedMemberId,
  selectedMember,
  pointsRedeemedInput,
  maxRedeemable,
  requestedPoints,
  effectivePointsRedeemed,
  pointsDiscountAmount,
  pointsEarnedPreview,
  onSelectMember,
  onChangePointsRedeemed,
  adminPinMode,
  onCloseAdminPin,
  cameraBarcodeEnabled,
  cameraOpen,
  onCloseCamera,
  onCameraDetected,
  receiptDetail,
  onCloseReceipt,
  settings,
  isNewCheckoutReceipt,
  heldCartsModalOpen,
  onCloseHeldCarts,
  heldCarts,
  hasActiveCart,
  onHoldCurrentCart,
  onResumeHeldCart,
  onDeleteHeldCart,
}: CashierModalsProps) {
  return (
    <>
      {/* Payment Modal (Tunai, Transfer Manual, QRIS Manual, Kasbon) */}
      <PaymentModal
        open={paymentModalOpen}
        onClose={onClosePayment}
        grandTotal={finalGrandTotal}
        itemCount={totalItemUnits}
        isOnline={isOnline}
        submitting={checkoutSubmitting}
        errorMessage={checkoutError}
        onConfirmPayment={onConfirmPayment}
        splitPaymentEnabled={splitPaymentEnabled}
        cashRoundingNotesEnabled={cashRoundingNotesEnabled}
        creditEnabled={creditEnabled}
        creditCustomers={creditCustomers}
        loyaltyEnabled={loyaltyEnabled}
        members={members}
        selectedMemberId={selectedMemberId}
        selectedMember={selectedMember}
        pointsRedeemedInput={pointsRedeemedInput}
        maxRedeemable={maxRedeemable}
        requestedPoints={requestedPoints}
        effectivePointsRedeemed={effectivePointsRedeemed}
        pointsDiscountAmount={pointsDiscountAmount}
        pointsEarnedPreview={pointsEarnedPreview}
        onSelectMember={onSelectMember}
        onChangePointsRedeemed={onChangePointsRedeemed}
      />

      {/* Admin PIN Modal (Diskon & Override Stok) */}
      <AdminPinModal mode={adminPinMode} onClose={onCloseAdminPin} />

      {cameraBarcodeEnabled && (
        <CameraBarcodeModal
          open={cameraOpen}
          onClose={onCloseCamera}
          allowContinuous
          onDetected={onCameraDetected}
        />
      )}

      {/* Receipt 58mm Modal */}
      <ReceiptModal
        open={receiptDetail !== null}
        onClose={onCloseReceipt}
        detail={receiptDetail}
        settings={settings}
        isNewCheckout={isNewCheckoutReceipt}
      />

      {/* Held Carts Modal (Simpan Keranjang Tertunda) */}
      <HeldCartsModal
        open={heldCartsModalOpen}
        onClose={onCloseHeldCarts}
        heldCarts={heldCarts}
        hasActiveCart={hasActiveCart}
        activeItemCount={totalItemUnits}
        activeGrandTotal={finalGrandTotal}
        onHoldCurrentCart={onHoldCurrentCart}
        onResumeCart={onResumeHeldCart}
        onDeleteCart={onDeleteHeldCart}
      />
    </>
  );
}
