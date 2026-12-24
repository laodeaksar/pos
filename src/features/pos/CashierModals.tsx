import { CameraBarcodeModal, type CameraScanOutcome } from '@/components/ui';
import type { CreditCustomerRecord, StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import { AdminPinModal, type AdminPinModalMode } from './AdminPinModal';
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
  creditEnabled: boolean;
  creditCustomers: CreditCustomerRecord[];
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
  creditEnabled,
  creditCustomers,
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
        creditEnabled={creditEnabled}
        creditCustomers={creditCustomers}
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
    </>
  );
}
