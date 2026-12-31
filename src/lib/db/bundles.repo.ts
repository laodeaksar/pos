import { assertRolePermission } from '@/features/auth/auth.logic';
import { generateId, nowUtcIso } from '@/lib/ids';
import { assertNonNegativeRupiah } from '@/lib/money';
import { getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type { BundleItemRecord, BundleRecord, ProductRecord, UserRole } from './schema';

export interface BundleInput {
  name: string;
  items: BundleItemRecord[];
  package_price: number;
  is_active?: boolean;
  actor_role?: UserRole;
}

async function resolveActorRole(
  explicitRole: UserRole | undefined,
  database: PosDatabase,
): Promise<UserRole> {
  if (explicitRole) return explicitRole;
  const session = await database.session_meta.get('current');
  return session?.is_authenticated ? session.last_user_role : 'cashier';
}

export async function listBundles(
  options?: { includeInactive?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<BundleRecord[]> {
  const all = await database.bundles.toArray();
  return all
    .filter((b) => b.deleted_at === null && (options?.includeInactive ? true : b.is_active))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

function validateBundleInput(input: BundleInput): { name: string; items: BundleItemRecord[] } {
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Nama paket minimal 2 karakter.');
  assertNonNegativeRupiah(input.package_price, 'Harga paket');
  const merged = new Map<string, number>();
  for (const item of input.items) {
    if (!item.product_id) throw new Error('Komponen paket wajib memilih produk.');
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('Jumlah komponen paket harus bilangan bulat minimal 1.');
    }
    merged.set(item.product_id, (merged.get(item.product_id) ?? 0) + item.quantity);
  }
  if (merged.size === 0) throw new Error('Paket wajib punya minimal satu komponen produk.');
  return {
    name,
    items: Array.from(merged.entries()).map(([product_id, quantity]) => ({
      product_id,
      quantity,
    })),
  };
}

async function assertComponentsExist(
  items: BundleItemRecord[],
  database: PosDatabase,
): Promise<void> {
  for (const item of items) {
    const product = await database.products.get(item.product_id);
    if (!product || product.deleted_at !== null) {
      throw new Error('Ada komponen paket yang produknya tidak ditemukan.');
    }
  }
}

async function enqueueBundleOutbox(
  database: PosDatabase,
  record: BundleRecord,
  operation: 'create' | 'update' | 'delete',
  now: string,
): Promise<void> {
  const outboxId = generateId();
  const idempotencyKey = await resolveUniqueIdempotencyKey(
    database,
    `bundle:${operation}:${record.id}:v${record.version}`,
    outboxId,
  );
  await database.outbox.add({
    id: outboxId,
    entity_type: 'bundle',
    entity_id: record.id,
    operation,
    payload: { ...record },
    idempotency_key: idempotencyKey,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

export async function createBundle(
  input: BundleInput,
  database: PosDatabase = getPosDatabase(),
): Promise<BundleRecord> {
  const role = await resolveActorRole(input.actor_role, database);
  assertRolePermission(role, 'products:manage', 'Hanya Admin yang dapat membuat paket promo.');
  const { name, items } = validateBundleInput(input);
  await assertComponentsExist(items, database);
  const now = nowUtcIso();
  const record: BundleRecord = {
    id: generateId(),
    name,
    items,
    package_price: input.package_price,
    is_active: input.is_active ?? true,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  await database.transaction(
    'rw',
    [database.bundles, database.outbox, database.sync_state],
    async () => {
      await database.bundles.add(record);
      await enqueueBundleOutbox(database, record, 'create', now);
    },
  );
  return record;
}

export async function updateBundle(
  id: string,
  input: BundleInput,
  database: PosDatabase = getPosDatabase(),
): Promise<BundleRecord> {
  const role = await resolveActorRole(input.actor_role, database);
  assertRolePermission(role, 'products:manage', 'Hanya Admin yang dapat mengubah paket promo.');
  const { name, items } = validateBundleInput(input);
  await assertComponentsExist(items, database);
  const now = nowUtcIso();
  let updated!: BundleRecord;
  await database.transaction(
    'rw',
    [database.bundles, database.outbox, database.sync_state],
    async () => {
      const current = await database.bundles.get(id);
      if (!current || current.deleted_at !== null) throw new Error('Paket tidak ditemukan.');
      const nextVersion = await resolveNextEntityVersion(
        database,
        'bundle',
        id,
        current.version,
      );
      updated = {
        ...current,
        name,
        items,
        package_price: input.package_price,
        is_active: input.is_active ?? current.is_active,
        version: nextVersion,
        updated_at: now,
      };
      await database.bundles.put(updated);
      await enqueueBundleOutbox(database, updated, 'update', now);
    },
  );
  return updated;
}

export async function softDeleteBundle(
  id: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<void> {
  const role = await resolveActorRole(actorRole, database);
  assertRolePermission(role, 'products:manage', 'Hanya Admin yang dapat menghapus paket promo.');
  const now = nowUtcIso();
  await database.transaction(
    'rw',
    [database.bundles, database.outbox, database.sync_state],
    async () => {
      const current = await database.bundles.get(id);
      if (!current || current.deleted_at !== null) throw new Error('Paket tidak ditemukan.');
      const nextVersion = await resolveNextEntityVersion(
        database,
        'bundle',
        id,
        current.version,
      );
      const next: BundleRecord = {
        ...current,
        is_active: false,
        version: nextVersion,
        updated_at: now,
        deleted_at: now,
      };
      await database.bundles.put(next);
      await enqueueBundleOutbox(database, next, 'delete', now);
    },
  );
}

export interface BundleExpansionLine {
  product: ProductRecord;
  quantity: number;
  grossTotal: number;
  discountAmount: number;
  lineTotal: number;
}

export interface BundleExpansion {
  bundle: BundleRecord;
  quantity: number;
  grossTotal: number;
  packageTotal: number;
  discountTotal: number;
  lines: BundleExpansionLine[];
}

/**
 * Menguraikan paket menjadi item komponen dengan harga eceran resmi.
 * Selisih harga paket dicatat sebagai diskon paket yang dialokasikan
 * proporsional ke komponen (sisa pembulatan ke komponen terbesar),
 * sehingga jumlah line_total selalu sama dengan harga paket.
 */
export function expandBundle(
  bundle: BundleRecord,
  quantity: number,
  productMap: Map<string, ProductRecord>,
): BundleExpansion {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('Jumlah paket harus bilangan bulat minimal 1.');
  }
  const rawLines = bundle.items.map((item) => {
    const product = productMap.get(item.product_id);
    if (!product) throw new Error(`Komponen paket ${bundle.name} tidak ditemukan.`);
    const qty = item.quantity * quantity;
    return { product, quantity: qty, grossTotal: product.price * qty };
  });
  const grossTotal = rawLines.reduce((sum, line) => sum + line.grossTotal, 0);
  const packageTotal = Math.min(grossTotal, bundle.package_price * quantity);
  const discountTotal = grossTotal - packageTotal;

  const discounts = rawLines.map((line) =>
    grossTotal > 0 ? Math.floor((discountTotal * line.grossTotal) / grossTotal) : 0,
  );
  let remainder = discountTotal - discounts.reduce((sum, d) => sum + d, 0);
  const order = rawLines
    .map((line, idx) => ({ idx, gross: line.grossTotal }))
    .sort((a, b) => b.gross - a.gross);
  for (const entry of order) {
    if (remainder <= 0) break;
    const room = rawLines[entry.idx]!.grossTotal - discounts[entry.idx]!;
    const add = Math.min(room, remainder);
    discounts[entry.idx]! += add;
    remainder -= add;
  }

  return {
    bundle,
    quantity,
    grossTotal,
    packageTotal,
    discountTotal,
    lines: rawLines.map((line, idx) => ({
      ...line,
      discountAmount: discounts[idx]!,
      lineTotal: line.grossTotal - discounts[idx]!,
    })),
  };
}
