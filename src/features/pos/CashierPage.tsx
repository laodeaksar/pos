import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Alert, Button, LoadingState } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { u } from '@/styles/utilities';
import { CashierCartPanel } from './CashierCartPanel';
import { CashierCartSidebar } from './CashierCartSidebar';
import { CashierCatalogSection } from './CashierCatalogSection';
import { CashierMobileCart } from './CashierMobileCart';
import { CashierModals } from './CashierModals';
import { CashierShiftPanel } from './CashierShiftPanel';
import { resolveCashierShortcut } from './keyboard-shortcuts';
import { useCashierController } from './useCashierController';

export function CashierPage() {
  const { isLocked } = useAuth();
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

  const cashier = useCashierController({
    search,
    setSearch,
    selectedCategory,
  });

  const shortcutHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcutHandlerRef.current = (event: KeyboardEvent) => {
    const anyDialogOpen =
      cashier.paymentModalOpen ||
      cashier.adminPinMode !== null ||
      cashier.cameraOpen ||
      cashier.receiptDetail !== null ||
      cashier.heldCartsModalOpen ||
      (typeof document !== 'undefined' && document.querySelector('dialog[open]') !== null);

    const action = resolveCashierShortcut(event, {
      modalOpen: anyDialogOpen,
      isLocked,
      hasCartEntries: cashier.hasCartEntries,
      heldCartsCount: cashier.heldCarts.length,
      hasLatestTransaction: cashier.liveData?.latestTransaction !== null && cashier.liveData !== undefined,
      checkoutBlockedBySession: cashier.checkoutBlockedBySession,
    });
    if (!action) return;

    event.preventDefault();
    if (action === 'focus_search') {
      cashier.searchInputRef.current?.focus();
      cashier.searchInputRef.current?.select();
    } else if (action === 'open_held_carts') {
      cashier.setHeldCartsModalOpen(true);
    } else if (action === 'open_payment') {
      cashier.handleOpenPayment();
    } else if (action === 'reopen_latest_receipt') {
      void cashier.handleReopenLatestReceipt();
    }
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => shortcutHandlerRef.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  if (cashier.liveDataError && !cashier.liveData) {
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
        {cashier.liveDataError.message}
      </Alert>
    );
  }

  if (!cashier.liveData) {
    return <LoadingState label="Menyiapkan layar kasir dari IndexedDB..." />;
  }

  const cartPanel = (
    <CashierCartPanel
      cartItems={cashier.cartItems}
      productMap={cashier.productMap}
      bundleExpansions={cashier.bundleExpansions}
      hasCartEntries={cashier.hasCartEntries}
      totalItemUnits={cashier.totalItemUnits}
      totals={cashier.totals}
      settings={cashier.settings}
      wholesaleEnabled={cashier.wholesaleEnabled}
      finalGrandTotal={cashier.finalGrandTotal}
      stockOverrideReason={cashier.stockOverrideReason}
      onIncrementItem={cashier.handleIncrement}
      onDecrementItem={cashier.handleDecrement}
      onSetItemQuantity={cashier.handleSetQuantity}
      onRemoveItem={cashier.handleRemove}
      onToggleSaleUnit={cashier.handleToggleSaleUnit}
      onAddBundle={cashier.handleAddBundle}
      onDecrementBundle={cashier.handleDecrementBundle}
    />
  );

  return (
    <div data-sx="space-y-4">
      {/* Peringatan ramah saat offline (kasir tetap lanjut tanpa hambatan) */}
      {!cashier.isOnline && (
        <Alert variant="warning" title="Mode Offline Aktif">
          Internet tidak tersedia. Anda tetap dapat menyelesaikan transaksi seperti biasa; data
          tersimpan di perangkat dengan status Menunggu Sinkronisasi.
        </Alert>
      )}

      {cashier.cashierShiftEnabled && <CashierShiftPanel />}

      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_1,
          u.lg_grid_cols_1fr_390px,
          u.xl_grid_cols_1fr_420px,
          u.gap_5,
          u.items_start,
          u.combo_grid_cols_1_lg_grid_cols_1fr_390px_xl_grid_cols_1fr_420px,
        )}
      >
        <CashierCatalogSection
          searchInputRef={cashier.searchInputRef}
          search={search}
          onSearchChange={setSearch}
          onSearchSubmitEnter={cashier.handleBarcodeOrSearchEnter}
          searchSuggestions={cashier.searchSuggestions}
          cameraBarcodeEnabled={cashier.cameraBarcodeEnabled}
          onOpenCamera={() => cashier.setCameraOpen(true)}
          hasLatestTransaction={cashier.liveData.latestTransaction !== null}
          onReopenLatestReceipt={() => void cashier.handleReopenLatestReceipt()}
          heldCartsCount={cashier.heldCarts.length}
          onOpenHeldCarts={() => cashier.setHeldCartsModalOpen(true)}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          categoryTabItems={cashier.categoryTabItems}
          bundleEnabled={cashier.bundleEnabled}
          bundles={cashier.bundles}
          productMap={cashier.productMap}
          quantityByBundleId={cashier.quantityByBundleId}
          onAddBundle={cashier.handleAddBundle}
          filteredProducts={cashier.filteredProducts}
          categoryNameById={cashier.categoryNameById}
          quantityByProductId={cashier.quantityByProductId}
          wholesaleEnabled={cashier.wholesaleEnabled}
          expiryTrackingEnabled={cashier.expiryTrackingEnabled}
          onAddProduct={cashier.handleAddProduct}
          onResetFilters={resetFilters}
        />

        <CashierCartSidebar
          totalItemUnits={cashier.totalItemUnits}
          hasCartEntries={cashier.hasCartEntries}
          finalGrandTotal={cashier.finalGrandTotal}
          checkoutBlockedBySession={cashier.checkoutBlockedBySession}
          onResetCart={() => void cashier.handleResetCart()}
          onOpenHeldCarts={() => cashier.setHeldCartsModalOpen(true)}
          onOpenPayment={cashier.handleOpenPayment}
        >
          {cartPanel}
        </CashierCartSidebar>
      </div>

      <CashierMobileCart
        open={cashier.mobileCartOpen}
        onOpen={() => cashier.setMobileCartOpen(true)}
        onClose={() => cashier.setMobileCartOpen(false)}
        totalItemUnits={cashier.totalItemUnits}
        hasCartEntries={cashier.hasCartEntries}
        finalGrandTotal={cashier.finalGrandTotal}
        checkoutBlockedBySession={cashier.checkoutBlockedBySession}
        onResetCart={() => void cashier.handleResetCart()}
        onOpenHeldCarts={() => cashier.setHeldCartsModalOpen(true)}
        onOpenPayment={cashier.handleOpenPayment}
      >
        {cartPanel}
      </CashierMobileCart>

      <CashierModals
        paymentModalOpen={cashier.paymentModalOpen}
        onClosePayment={() => cashier.setPaymentModalOpen(false)}
        finalGrandTotal={cashier.finalGrandTotal}
        totalItemUnits={cashier.totalItemUnits}
        isOnline={cashier.isOnline}
        checkoutSubmitting={cashier.checkoutSubmitting}
        checkoutError={cashier.checkoutError}
        onConfirmPayment={cashier.handleConfirmPayment}
        splitPaymentEnabled={cashier.splitPaymentEnabled}
        cashRoundingNotesEnabled={cashier.cashRoundingNotesEnabled}
        creditEnabled={cashier.creditEnabled}
        creditCustomers={cashier.liveData.creditCustomers}
        loyaltyEnabled={cashier.loyaltyEnabled}
        members={cashier.members}
        selectedMemberId={cashier.selectedMemberId}
        selectedMember={cashier.selectedMember}
        pointsRedeemedInput={cashier.pointsRedeemedInput}
        maxRedeemable={cashier.maxRedeemable}
        requestedPoints={cashier.requestedPoints}
        effectivePointsRedeemed={cashier.effectivePointsRedeemed}
        pointsDiscountAmount={cashier.pointsDiscountAmount}
        pointsEarnedPreview={cashier.pointsEarnedPreview}
        onSelectMember={cashier.handleSelectMember}
        onChangePointsRedeemed={cashier.setPointsRedeemedInput}
        adminPinMode={cashier.adminPinMode}
        onCloseAdminPin={() => cashier.setAdminPinMode(null)}
        cameraBarcodeEnabled={cashier.cameraBarcodeEnabled}
        cameraOpen={cashier.cameraOpen}
        onCloseCamera={() => cashier.setCameraOpen(false)}
        onCameraDetected={cashier.handleCameraDetected}
        receiptDetail={cashier.receiptDetail}
        onCloseReceipt={cashier.handleCloseReceipt}
        settings={cashier.settings}
        isNewCheckoutReceipt={cashier.isNewCheckoutReceipt}
        heldCartsModalOpen={cashier.heldCartsModalOpen}
        onCloseHeldCarts={() => cashier.setHeldCartsModalOpen(false)}
        heldCarts={cashier.heldCarts}
        hasActiveCart={cashier.hasCartEntries}
        onHoldCurrentCart={cashier.handleHoldCurrentCart}
        onResumeHeldCart={(id) => void cashier.handleResumeHeldCart(id)}
        onDeleteHeldCart={(id) => void cashier.handleDeleteHeldCart(id)}
      />
    </div>
  );
}
