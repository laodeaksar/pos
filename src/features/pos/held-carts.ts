import { z } from 'zod';
import { generateId, nowUtcIso } from '@/lib/ids';
import type { DiscountType } from '@/lib/money';
import type { CartBundleItem, CartDraftItem } from '@/lib/db/schema';

export const HELD_CARTS_STORAGE_KEY = 'pos-kasir-held-carts-v1';
export const MAX_HELD_CARTS = 20;
export const MAX_HELD_CART_LABEL_LENGTH = 60;

export const holdCartFormSchema = z.object({
  label: z
    .string()
    .trim()
    .max(
      MAX_HELD_CART_LABEL_LENGTH,
      `Catatan maksimal ${MAX_HELD_CART_LABEL_LENGTH} karakter.`,
    ),
});

export type HoldCartFormValues = z.infer<typeof holdCartFormSchema>;

export interface HeldCartEntry {
  id: string;
  label: string;
  created_at: string;
  items: CartDraftItem[];
  bundles: CartBundleItem[];
  member_id: string | null;
  points_redeemed: number;
  transaction_discount_type: DiscountType;
  transaction_discount_value: number;
  discount_reason: string;
  discount_authorized: boolean;
  item_count: number;
  estimated_total: number;
}

export interface CreateHeldCartInput {
  label?: string;
  items: CartDraftItem[];
  bundles: CartBundleItem[];
  member_id: string | null;
  points_redeemed: number;
  transaction_discount_type: DiscountType;
  transaction_discount_value: number;
  discount_reason: string;
  discount_authorized: boolean;
  item_count: number;
  estimated_total: number;
}

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

function isValidDiscountType(value: unknown): value is DiscountType {
  return value === 'none' || value === 'percent' || value === 'nominal';
}

function isValidCartEntry(value: unknown): value is HeldCartEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  if (typeof entry.id !== 'string' || !entry.id) return false;
  if (typeof entry.label !== 'string') return false;
  if (typeof entry.created_at !== 'string' || !entry.created_at) return false;
  if (!Array.isArray(entry.items) || !Array.isArray(entry.bundles)) return false;
  if (entry.items.length === 0 && entry.bundles.length === 0) return false;
  if (!isValidDiscountType(entry.transaction_discount_type)) return false;
  if (typeof entry.transaction_discount_value !== 'number') return false;
  if (typeof entry.item_count !== 'number' || !Number.isFinite(entry.item_count)) return false;
  if (typeof entry.estimated_total !== 'number' || !Number.isFinite(entry.estimated_total)) {
    return false;
  }
  return true;
}

export function parseHeldCartsJson(raw: string | null): HeldCartEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidCartEntry).slice(0, MAX_HELD_CARTS);
  } catch {
    return [];
  }
}

export function loadHeldCarts(storage?: StorageReader): HeldCartEntry[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return [];
  try {
    return parseHeldCartsJson(target.getItem(HELD_CARTS_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function persistHeldCarts(entries: HeldCartEntry[], storage?: StorageWriter): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(HELD_CARTS_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_HELD_CARTS)));
  } catch {
    // Abaikan bila ruang localStorage penuh atau diblokir mode privasi
  }
}

export function createHeldCartEntry(input: CreateHeldCartInput): HeldCartEntry {
  if (input.items.length === 0 && input.bundles.length === 0) {
    throw new Error('Keranjang masih kosong dan belum dapat disimpan.');
  }

  const label = (input.label ?? '').trim().slice(0, MAX_HELD_CART_LABEL_LENGTH);
  return {
    id: generateId(),
    label,
    created_at: nowUtcIso(),
    items: input.items.map((item) => ({ ...item })),
    bundles: input.bundles.map((bundle) => ({ ...bundle })),
    member_id: input.member_id || null,
    points_redeemed: Number.isSafeInteger(input.points_redeemed)
      ? Math.max(0, input.points_redeemed)
      : 0,
    transaction_discount_type: input.transaction_discount_type,
    transaction_discount_value: Math.max(0, Math.trunc(input.transaction_discount_value)),
    discount_reason: input.discount_reason,
    discount_authorized: Boolean(input.discount_authorized),
    item_count: Math.max(0, Math.trunc(input.item_count)),
    estimated_total: Math.max(0, Math.trunc(input.estimated_total)),
  };
}

export function addHeldCart(
  existing: HeldCartEntry[],
  entry: HeldCartEntry,
): { ok: true; next: HeldCartEntry[] } | { ok: false; message: string } {
  if (existing.length >= MAX_HELD_CARTS) {
    return {
      ok: false,
      message: `Maksimal ${MAX_HELD_CARTS} keranjang tertunda. Lanjutkan atau hapus salah satu keranjang tertunda terlebih dahulu.`,
    };
  }
  return { ok: true, next: [entry, ...existing] };
}

export function removeHeldCart(existing: HeldCartEntry[], id: string): HeldCartEntry[] {
  return existing.filter((entry) => entry.id !== id);
}

export function getHeldCartDisplayLabel(entry: HeldCartEntry, index: number): string {
  return entry.label.trim() ? entry.label.trim() : `Tertunda #${index + 1}`;
}
