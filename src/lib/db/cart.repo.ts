import { nowUtcIso } from '@/lib/ids';
import type { DiscountType } from '@/lib/money';
import { getPosDatabase, type PosDatabase } from './database';
import type { CartBundleItem, CartDraftItem, CartDraftRecord } from './schema';

export async function loadCartDraft(
  database: PosDatabase = getPosDatabase(),
): Promise<CartDraftRecord | null> {
  const draft = await database.cart_draft.get('active');
  return draft ?? null;
}

export async function saveCartDraft(
  data: {
    items: CartDraftItem[];
    bundles?: CartBundleItem[];
    member_id?: string | null;
    points_redeemed?: number;
    transaction_discount_type: DiscountType;
    transaction_discount_value: number;
    discount_reason: string;
  },
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  if (data.items.length === 0 && (data.bundles?.length ?? 0) === 0) {
    await database.cart_draft.delete('active');
    return;
  }

  await database.cart_draft.put({
    id: 'active',
    items: data.items,
    bundles: data.bundles ?? [],
    member_id: data.member_id ?? null,
    points_redeemed: data.points_redeemed ?? 0,
    transaction_discount_type: data.transaction_discount_type,
    transaction_discount_value: data.transaction_discount_value,
    discount_reason: data.discount_reason,
    updated_at: nowUtcIso(),
  });
}

export async function clearCartDraft(
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  await database.cart_draft.delete('active');
}
