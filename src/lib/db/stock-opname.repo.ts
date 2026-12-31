import Dexie from 'dexie';
import { assertRolePermission } from '@/features/auth/auth.logic';
import {
  computeOpnameVariance,
  validateOpnamePhysicalStock,
} from '@/features/products/stock-opname.logic';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import { normalizeQuantity } from '@/lib/quantity';
import { productBaseUnit } from '@/lib/unit';
import { DEFAULT_LOCAL_ADMIN_ID, getPosDatabase, type PosDatabase } from './database';
import type {
  StockMovementRecord,
  StockOpnameItemRecord,
  StockOpnameSessionRecord,
  UserRole,
} from './schema';

export interface OpnameActorInput {
  actor_id?: string;
  actor_role?: UserRole;
  actor_name?: string;
}

export interface SaveOpnameDraftInput extends OpnameActorInput {
  sessionId?: string | null;
  categoryId?: string | null;
  note?: string | null;
  items: Array<{
    product_id: string;
    physical_stock: number;
    note?: string | null;
  }>;
}

export interface CompleteOpnameInput extends OpnameActorInput {
  sessionId: string;
  reason: string;
}

async function assertOpnameAccess(
  input: OpnameActorInput,
  database: PosDatabase,
): Promise<{ actorId: string; actorName: string; role: UserRole }> {
  const session = await database.session_meta.get('current');
  const role: UserRole =
    input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier');
  assertRolePermission(
    role,
    'opname:manage',
    'Akses ditolak: Stock Opname hanya dapat dikelola oleh Admin.',
  );
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'stock_opname')) {
    throw new Error('Fitur Stock Opname Massal belum aktif di Pengaturan > Fitur.');
  }
  const actorId = input.actor_id ?? session?.last_user_id ?? DEFAULT_LOCAL_ADMIN_ID;
  const actorName = input.actor_name?.trim() || session?.last_user_name || 'Admin';
  return { actorId, actorName, role };
}

async function refreshPendingCount(database: PosDatabase): Promise<void> {
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

export async function listStockOpnameSessions(
  database: PosDatabase = getPosDatabase(),
): Promise<StockOpnameSessionRecord[]> {
  return database.stock_opname_sessions.orderBy('created_at').reverse().toArray();
}

export async function getStockOpnameDetail(
  sessionId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<{ session: StockOpnameSessionRecord; items: StockOpnameItemRecord[] } | null> {
  const session = await database.stock_opname_sessions.get(sessionId);
  if (!session) return null;
  const items = await database.stock_opname_items
    .where('[session_id+product_id]')
    .between([sessionId, Dexie.minKey], [sessionId, Dexie.maxKey])
    .toArray();
  return { session, items };
}

/**
 * Menyimpan atau memperbarui draf stock opname secara offline.
 * Draf belum mengubah stok produk atau membuat `stock_movements`.
 */
export async function saveStockOpnameDraft(
  input: SaveOpnameDraftInput,
  database: PosDatabase = getPosDatabase(),
): Promise<{ session: StockOpnameSessionRecord; items: StockOpnameItemRecord[] }> {
  const actor = await assertOpnameAccess(input, database);
  if (input.items.length === 0) {
    throw new Error('Pilih minimal satu produk untuk sesi stock opname.');
  }

  const now = nowUtcIso();
  const sessionId = input.sessionId ?? generateId();
  let savedSession!: StockOpnameSessionRecord;
  let savedItems: StockOpnameItemRecord[] = [];

  await database.transaction(
    'rw',
    [database.stock_opname_sessions, database.stock_opname_items, database.products],
    async () => {
      const existing = await database.stock_opname_sessions.get(sessionId);
      if (existing && existing.status !== 'draft') {
        throw new Error('Sesi stock opname ini sudah selesai atau dibatalkan dan tidak dapat diubah.');
      }

      const productIds = Array.from(new Set(input.items.map((i) => i.product_id)));
      const products = await database.products.bulkGet(productIds);
      const productById = new Map(
        products.filter((p): p is NonNullable<typeof p> => Boolean(p)).map((p) => [p.id, p]),
      );

      let discrepancyCount = 0;
      const itemsToSave: StockOpnameItemRecord[] = [];
      for (const entry of input.items) {
        const product = productById.get(entry.product_id);
        if (!product || product.deleted_at !== null) {
          throw new Error('Salah satu produk pada daftar opname tidak ditemukan.');
        }
        const baseUnit = productBaseUnit(product);
        const validated = validateOpnamePhysicalStock(entry.physical_stock, baseUnit);
        if (!validated.ok) {
          throw new Error(`${product.name}: ${validated.message}`);
        }
        const variance = computeOpnameVariance(product.stock_on_hand, validated.value, baseUnit);
        if (variance !== 0) discrepancyCount++;
        itemsToSave.push({
          id: generateId(),
          session_id: sessionId,
          product_id: product.id,
          product_name_snapshot: product.name,
          sku_snapshot: product.sku,
          base_unit_snapshot: baseUnit,
          system_stock: product.stock_on_hand,
          physical_stock: validated.value,
          variance,
          note: entry.note?.trim() ? entry.note.trim().slice(0, 200) : null,
        });
      }

      savedSession = {
        id: sessionId,
        status: 'draft',
        note: input.note?.trim() ? input.note.trim().slice(0, 400) : null,
        category_id: input.categoryId ?? null,
        item_count: itemsToSave.length,
        discrepancy_count: discrepancyCount,
        created_by: existing?.created_by ?? actor.actorId,
        created_by_name_snapshot: existing?.created_by_name_snapshot ?? actor.actorName,
        completed_by: null,
        completed_at: null,
        created_at: existing?.created_at ?? now,
        updated_at: now,
        sync_status: 'pending',
      };

      const oldItemIds = await database.stock_opname_items
        .where('[session_id+product_id]')
        .between([sessionId, Dexie.minKey], [sessionId, Dexie.maxKey])
        .primaryKeys();
      if (oldItemIds.length > 0) {
        await database.stock_opname_items.bulkDelete(oldItemIds);
      }
      await database.stock_opname_sessions.put(savedSession);
      await database.stock_opname_items.bulkAdd(itemsToSave);
      savedItems = itemsToSave;
    },
  );

  return { session: savedSession, items: savedItems };
}

/**
 * Menyelesaikan sesi stock opname secara atomik:
 * - Menghitung ulang selisih terhadap stok terkini di perangkat.
 * - Hanya membuat `stock_movements` (alasan `adjustment`) untuk item yang berselisih.
 * - Memperbarui stok produk, menulis outbox, dan mencatat audit log.
 */
export async function completeStockOpname(
  input: CompleteOpnameInput,
  database: PosDatabase = getPosDatabase(),
): Promise<{
  session: StockOpnameSessionRecord;
  adjustedCount: number;
}> {
  const actor = await assertOpnameAccess(input, database);
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error('Alasan penyelesaian stock opname wajib diisi minimal 3 karakter.');
  }

  const now = nowUtcIso();
  let completedSession!: StockOpnameSessionRecord;
  let adjustedCount = 0;

  await database.transaction(
    'rw',
    [
      database.stock_opname_sessions,
      database.stock_opname_items,
      database.products,
      database.stock_movements,
      database.outbox,
      database.audit_logs,
      database.sync_state,
    ],
    async () => {
      const session = await database.stock_opname_sessions.get(input.sessionId);
      if (!session) throw new Error('Sesi stock opname tidak ditemukan.');
      if (session.status !== 'draft') {
        throw new Error('Sesi stock opname ini sudah selesai atau dibatalkan.');
      }

      const items = await database.stock_opname_items
        .where('[session_id+product_id]')
        .between([session.id, Dexie.minKey], [session.id, Dexie.maxKey])
        .toArray();
      if (items.length === 0) {
        throw new Error('Tidak ada item produk pada sesi stock opname ini.');
      }

      const products = await database.products.bulkGet(items.map((i) => i.product_id));
      const productById = new Map(
        products.filter((p): p is NonNullable<typeof p> => Boolean(p)).map((p) => [p.id, p]),
      );

      const updatedItems: StockOpnameItemRecord[] = [];
      for (const item of items) {
        const product = productById.get(item.product_id);
        if (!product || product.deleted_at !== null) continue;
        const baseUnit = productBaseUnit(product);
        const variance = computeOpnameVariance(product.stock_on_hand, item.physical_stock, baseUnit);
        const updatedItem: StockOpnameItemRecord = {
          ...item,
          system_stock: product.stock_on_hand,
          variance,
        };
        updatedItems.push(updatedItem);

        if (variance === 0) continue;

        const nextStock = normalizeQuantity(item.physical_stock, baseUnit);
        const updatedProduct = {
          ...product,
          stock_on_hand: nextStock,
          version: product.version + 1,
          updated_at: now,
        };
        await database.products.put(updatedProduct);

        const movementId = generateId();
        const movement: StockMovementRecord = {
          id: movementId,
          product_id: product.id,
          delta: variance,
          balance_after: nextStock,
          reason: 'adjustment',
          transaction_id: null,
          actor_id: actor.actorId,
          note: `Stock opname (${session.id.slice(0, 8)}): ${reason}${item.note ? ` · ${item.note}` : ''}`,
          created_at: now,
          sync_status: 'pending',
        };
        await database.stock_movements.add(movement);
        await database.outbox.add({
          id: generateId(),
          entity_type: 'stock_movement',
          entity_id: movementId,
          operation: 'create',
          payload: { ...movement },
          idempotency_key: movementId,
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: now,
          status: 'pending',
        });
        adjustedCount++;
      }

      if (updatedItems.length > 0) {
        await database.stock_opname_items.bulkPut(updatedItems);
      }

      completedSession = {
        ...session,
        status: 'completed',
        note: reason,
        item_count: updatedItems.length,
        discrepancy_count: adjustedCount,
        completed_by: actor.actorId,
        completed_at: now,
        updated_at: now,
        sync_status: 'pending',
      };
      await database.stock_opname_sessions.put(completedSession);
      await database.outbox.add({
        id: generateId(),
        entity_type: 'stock_opname_session',
        entity_id: completedSession.id,
        operation: 'create',
        payload: {
          session: completedSession,
          items: updatedItems,
        },
        idempotency_key: `stock_opname:complete:${completedSession.id}`,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      await database.audit_logs.add({
        id: generateId(),
        action: 'stock_opname_completed',
        actor_id: actor.actorId,
        entity_type: 'stock_opname_session',
        entity_id: completedSession.id,
        reason: `Stock opname selesai: ${adjustedCount} dari ${updatedItems.length} produk disesuaikan (${reason})`,
        metadata: {
          item_count: updatedItems.length,
          adjusted_count: adjustedCount,
        },
        created_at: now,
      });

      await refreshPendingCount(database);
    },
  );

  return { session: completedSession, adjustedCount };
}

export async function cancelStockOpnameDraft(
  sessionId: string,
  input: OpnameActorInput = {},
  database: PosDatabase = getPosDatabase(),
): Promise<StockOpnameSessionRecord> {
  const actor = await assertOpnameAccess(input, database);
  const now = nowUtcIso();
  let cancelled!: StockOpnameSessionRecord;

  await database.transaction(
    'rw',
    [database.stock_opname_sessions, database.audit_logs],
    async () => {
      const session = await database.stock_opname_sessions.get(sessionId);
      if (!session) throw new Error('Sesi stock opname tidak ditemukan.');
      if (session.status !== 'draft') {
        throw new Error('Hanya draf stock opname yang dapat dibatalkan.');
      }
      cancelled = {
        ...session,
        status: 'cancelled',
        updated_at: now,
      };
      await database.stock_opname_sessions.put(cancelled);
      await database.audit_logs.add({
        id: generateId(),
        action: 'stock_opname_cancelled',
        actor_id: actor.actorId,
        entity_type: 'stock_opname_session',
        entity_id: sessionId,
        reason: 'Draf stock opname dibatalkan Admin',
        metadata: {},
        created_at: now,
      });
    },
  );
  return cancelled;
}
