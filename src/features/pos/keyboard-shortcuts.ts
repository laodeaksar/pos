/**
 * Pemetaan shortcut keyboard layar Kasir untuk perangkat laptop/desktop.
 *
 * Memakai tombol fungsi (F2, F4, F8, F9) agar tidak pernah mengganggu
 * pengetikan normal di kolom pencarian/barcode atau input angka, serta
 * otomatis nonaktif saat modal/dialog terbuka atau layar terkunci.
 */

export type CashierShortcutAction =
  | 'focus_search'
  | 'open_held_carts'
  | 'open_payment'
  | 'reopen_latest_receipt';

export interface CashierShortcutEventInput {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
}

export interface CashierShortcutContext {
  modalOpen: boolean;
  isLocked: boolean;
  hasCartEntries: boolean;
  heldCartsCount: number;
  hasLatestTransaction: boolean;
  checkoutBlockedBySession: boolean;
}

export interface CashierShortcutLegendItem {
  key: string;
  label: string;
}

export const CASHIER_SHORTCUT_LEGEND: readonly CashierShortcutLegendItem[] = [
  { key: 'F2', label: 'Cari' },
  { key: 'F4', label: 'Tahan' },
  { key: 'F8', label: 'Bayar' },
  { key: 'F9', label: 'Struk' },
] as const;

/**
 * Mengembalikan aksi kasir untuk tombol keyboard tertentu, atau `null`
 * bila kombinasi tidak dipakai / sedang tidak boleh dijalankan.
 */
export function resolveCashierShortcut(
  event: CashierShortcutEventInput,
  ctx: CashierShortcutContext,
): CashierShortcutAction | null {
  if (ctx.isLocked || ctx.modalOpen) return null;
  if (event.repeat) return null;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;

  switch (event.key) {
    case 'F2':
      return 'focus_search';
    case 'F4':
      return ctx.hasCartEntries || ctx.heldCartsCount > 0 ? 'open_held_carts' : null;
    case 'F8':
      return ctx.hasCartEntries && !ctx.checkoutBlockedBySession ? 'open_payment' : null;
    case 'F9':
      return ctx.hasLatestTransaction ? 'reopen_latest_receipt' : null;
    default:
      return null;
  }
}
