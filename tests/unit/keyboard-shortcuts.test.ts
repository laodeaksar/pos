import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CASHIER_SHORTCUT_LEGEND,
  resolveCashierShortcut,
  type CashierShortcutContext,
  type CashierShortcutEventInput,
} from '@/features/pos/keyboard-shortcuts';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function key(
  k: string,
  overrides?: Partial<CashierShortcutEventInput>,
): CashierShortcutEventInput {
  return {
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...overrides,
  };
}

function ctx(overrides?: Partial<CashierShortcutContext>): CashierShortcutContext {
  return {
    modalOpen: false,
    isLocked: false,
    hasCartEntries: true,
    heldCartsCount: 1,
    hasLatestTransaction: true,
    checkoutBlockedBySession: false,
    ...overrides,
  };
}

describe('Shortcut keyboard kasir laptop', () => {
  it('memetakan F2, F4, F8, dan F9 saat kondisi kasir siap', () => {
    expect(resolveCashierShortcut(key('F2'), ctx())).toBe('focus_search');
    expect(resolveCashierShortcut(key('F4'), ctx())).toBe('open_held_carts');
    expect(resolveCashierShortcut(key('F8'), ctx())).toBe('open_payment');
    expect(resolveCashierShortcut(key('F9'), ctx())).toBe('reopen_latest_receipt');
    expect(CASHIER_SHORTCUT_LEGEND.map((item) => item.key)).toEqual(['F2', 'F4', 'F8', 'F9']);
  });

  it('menghormati prasyarat isi keranjang, sesi offline, keranjang tertunda, dan struk terakhir', () => {
    expect(
      resolveCashierShortcut(key('F4'), ctx({ hasCartEntries: false, heldCartsCount: 0 })),
    ).toBeNull();
    expect(
      resolveCashierShortcut(key('F4'), ctx({ hasCartEntries: false, heldCartsCount: 2 })),
    ).toBe('open_held_carts');
    expect(resolveCashierShortcut(key('F8'), ctx({ hasCartEntries: false }))).toBeNull();
    expect(resolveCashierShortcut(key('F8'), ctx({ checkoutBlockedBySession: true }))).toBeNull();
    expect(resolveCashierShortcut(key('F9'), ctx({ hasLatestTransaction: false }))).toBeNull();
  });

  it('memblokir semua shortcut saat modal terbuka, layar terkunci, tombol ditahan, atau ada modifier', () => {
    for (const k of ['F2', 'F4', 'F8', 'F9']) {
      expect(resolveCashierShortcut(key(k), ctx({ modalOpen: true }))).toBeNull();
      expect(resolveCashierShortcut(key(k), ctx({ isLocked: true }))).toBeNull();
      expect(resolveCashierShortcut(key(k, { repeat: true }), ctx())).toBeNull();
      expect(resolveCashierShortcut(key(k, { ctrlKey: true }), ctx())).toBeNull();
      expect(resolveCashierShortcut(key(k, { metaKey: true }), ctx())).toBeNull();
      expect(resolveCashierShortcut(key(k, { altKey: true }), ctx())).toBeNull();
      expect(resolveCashierShortcut(key(k, { shiftKey: true }), ctx())).toBeNull();
    }
    expect(resolveCashierShortcut(key('a'), ctx())).toBeNull();
    expect(resolveCashierShortcut(key('Enter'), ctx())).toBeNull();
  });

  it('terpasang di CashierPage dengan penjaga dialog terbuka dan legenda sidebar desktop', () => {
    const pageSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/features/pos/CashierPage.tsx'), 'utf-8');
    expect(pageSrc).toContain('resolveCashierShortcut');
    expect(pageSrc).toContain("dialog[open]");
    expect(pageSrc).toContain('isLocked');
    expect(pageSrc).toContain('cashier.handleOpenPayment()');

    const sidebarSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/CashierCartSidebar.tsx'),
      'utf-8',
    );
    expect(sidebarSrc).toContain('CASHIER_SHORTCUT_LEGEND');
  });
});
