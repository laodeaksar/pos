import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getFeatureDefinition } from '@/lib/feature-flags';
import {
  HELD_CARTS_STORAGE_KEY,
  MAX_HELD_CART_LABEL_LENGTH,
  MAX_HELD_CARTS,
  addHeldCart,
  createHeldCartEntry,
  getHeldCartDisplayLabel,
  holdCartFormSchema,
  loadHeldCarts,
  parseHeldCartsJson,
  persistHeldCarts,
  removeHeldCart,
} from '@/features/pos/held-carts';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

function makeSampleCart(label = 'Ibu Ani', qty = 2) {
  return createHeldCartEntry({
    label,
    items: [
      {
        product_id: 'prod-1',
        quantity: qty,
        discount_type: 'none',
        discount_value: 0,
      },
    ],
    bundles: [],
    member_id: null,
    points_redeemed: 0,
    transaction_discount_type: 'none',
    transaction_discount_value: 0,
    discount_reason: '',
    discount_authorized: false,
    item_count: qty,
    estimated_total: qty * 10000,
  });
}

describe('Keranjang tertunda (Hold Cart)', () => {
  it('menolak menyimpan keranjang kosong dan merapikan label maksimal 60 karakter', () => {
    expect(() =>
      createHeldCartEntry({
        label: 'Kosong',
        items: [],
        bundles: [],
        member_id: null,
        points_redeemed: 0,
        transaction_discount_type: 'none',
        transaction_discount_value: 0,
        discount_reason: '',
        discount_authorized: false,
        item_count: 0,
        estimated_total: 0,
      }),
    ).toThrow(/kosong/i);

    const longLabel = `  ${'A'.repeat(MAX_HELD_CART_LABEL_LENGTH + 15)}  `;
    const entry = makeSampleCart(longLabel, 3);
    expect(entry.label.length).toBe(MAX_HELD_CART_LABEL_LENGTH);
    expect(entry.item_count).toBe(3);
    expect(entry.estimated_total).toBe(30000);
  });

  it('menyimpan antrean terbaru di urutan teratas dan membatasi maksimal 20 antrean', () => {
    let list = [] as ReturnType<typeof makeSampleCart>[];
    for (let i = 0; i < MAX_HELD_CARTS; i++) {
      const res = addHeldCart(list, makeSampleCart(`Pelanggan ${i + 1}`, 1));
      expect(res.ok).toBe(true);
      if (res.ok) list = res.next;
    }

    expect(list.length).toBe(MAX_HELD_CARTS);
    expect(list[0]?.label).toBe(`Pelanggan ${MAX_HELD_CARTS}`);

    const overflow = addHeldCart(list, makeSampleCart('Pelanggan Lebih', 1));
    expect(overflow.ok).toBe(false);

    const afterRemove = removeHeldCart(list, list[0]!.id);
    expect(afterRemove.length).toBe(MAX_HELD_CARTS - 1);
  });

  it('mengabaikan JSON rusak atau entri tidak valid saat membaca dari localStorage', () => {
    expect(parseHeldCartsJson(null)).toEqual([]);
    expect(parseHeldCartsJson('{invalid')).toEqual([]);
    expect(parseHeldCartsJson('"bukan-array"')).toEqual([]);

    const valid = makeSampleCart('Meja 2', 1);
    const mixed = JSON.stringify([valid, { id: 'rusak' }, { ...valid, items: [], bundles: [] }]);
    const parsed = parseHeldCartsJson(mixed);
    expect(parsed.length).toBe(1);
    expect(parsed[0]?.label).toBe('Meja 2');
  });

  it('menyimpan dan memuat ulang dari storage serta membuat label fallback yang rapi', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    const unnamed = makeSampleCart('   ', 2);
    expect(getHeldCartDisplayLabel(unnamed, 0)).toBe('Tertunda #1');

    persistHeldCarts([unnamed], mockStorage);
    expect(store.has(HELD_CARTS_STORAGE_KEY)).toBe(true);

    const loaded = loadHeldCarts(mockStorage);
    expect(loaded.length).toBe(1);
    expect(loaded[0]?.id).toBe(unnamed.id);
  });

  it('memvalidasi form catatan keranjang tertunda lewat skema Zod', () => {
    expect(holdCartFormSchema.safeParse({ label: '' }).success).toBe(true);
    expect(holdCartFormSchema.safeParse({ label: '  Ibu Ani  ' }).success).toBe(true);
    const tooLong = holdCartFormSchema.safeParse({
      label: 'X'.repeat(MAX_HELD_CART_LABEL_LENGTH + 1),
    });
    expect(tooLong.success).toBe(false);
  });

  it('menghubungkan tombol Tahan, Tertunda, dan HeldCartsModal ke seluruh komponen Kasir', () => {
    expect(readProjectFile('src/features/pos/CashierCatalogSection.tsx')).toContain('Tertunda');
    expect(readProjectFile('src/features/pos/CashierCartSidebar.tsx')).toContain('Tahan');
    expect(readProjectFile('src/features/pos/CashierMobileCart.tsx')).toContain('Tahan');
    expect(readProjectFile('src/features/pos/CashierModals.tsx')).toContain('<HeldCartsModal');
    expect(readProjectFile('src/features/pos/useCashierController.tsx')).toContain(
      'setStockOverrideReason(null)',
    );
  });
});

describe('Konsistensi deskripsi fitur Akuntansi dan dokumentasi PIN', () => {
  it('menyebut halaman Akuntansi pada deskripsi fitur full_accounting', () => {
    const def = getFeatureDefinition('full_accounting');
    expect(def?.description).toContain('halaman Akuntansi');
    expect(def?.description).not.toContain('halaman Laporan');
  });

  it('menyebut PIN 6 digit di README.md', () => {
    const readme = readProjectFile('README.md');
    expect(readme).toContain('(6 digit)');
    expect(readme).not.toContain('(4–8 digit)');
  });
});
