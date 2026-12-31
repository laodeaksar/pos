import { assertRolePermission } from '@/features/auth/auth.logic';
import { generateId, nowUtcIso } from '@/lib/ids';
import { getPosDatabase, type PosDatabase } from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type { CategoryRecord, UserRole } from './schema';

async function resolveCategoryActorRole(
  explicitRole: UserRole | undefined,
  database: PosDatabase,
): Promise<UserRole> {
  if (explicitRole) return explicitRole;
  const session = await database.session_meta.get('current');
  return session?.is_authenticated ? session.last_user_role : 'cashier';
}

export async function listActiveCategories(
  database: PosDatabase = getPosDatabase(),
): Promise<CategoryRecord[]> {
  const all = await database.categories.toArray();
  return all
    .filter((cat) => cat.deleted_at === null)
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function createCategory(
  name: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<CategoryRecord> {
  const effectiveRole = await resolveCategoryActorRole(actorRole, database);
  assertRolePermission(
    effectiveRole,
    'categories:manage',
    'Akses ditolak: hanya Admin yang dapat menambah kategori.',
  );

  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Nama kategori wajib diisi.');
  }

  const now = nowUtcIso();
  const id = generateId();
  const record: CategoryRecord = {
    id,
    name: trimmed,
    is_active: true,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

  await database.transaction('rw', [database.categories, database.outbox, database.sync_state], async () => {
    const existing = await database.categories.toArray();
    const duplicate = existing.find(
      (c) => c.deleted_at === null && c.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      throw new Error(`Kategori "${trimmed}" sudah ada.`);
    }

    await database.categories.add(record);
    const outboxId = generateId();
    const idempotencyKey = await resolveUniqueIdempotencyKey(
      database,
      `category:create:${id}:v1`,
      outboxId,
    );
    await database.outbox.add({
      id: outboxId,
      entity_type: 'category',
      entity_id: id,
      operation: 'create',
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
  });

  return record;
}

export async function updateCategory(
  id: string,
  name: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<CategoryRecord> {
  const effectiveRole = await resolveCategoryActorRole(actorRole, database);
  assertRolePermission(
    effectiveRole,
    'categories:manage',
    'Akses ditolak: hanya Admin yang dapat mengubah kategori.',
  );

  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Nama kategori wajib diisi.');
  }

  const now = nowUtcIso();
  let updated!: CategoryRecord;

  await database.transaction('rw', [database.categories, database.outbox, database.sync_state], async () => {
    const current = await database.categories.get(id);
    if (!current || current.deleted_at !== null) {
      throw new Error('Kategori tidak ditemukan.');
    }

    const existing = await database.categories.toArray();
    const duplicate = existing.find(
      (c) => c.id !== id && c.deleted_at === null && c.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      throw new Error(`Kategori "${trimmed}" sudah ada.`);
    }

    const nextVersion = await resolveNextEntityVersion(
      database,
      'category',
      id,
      current.version,
    );
    updated = {
      ...current,
      name: trimmed,
      version: nextVersion,
      updated_at: now,
    };

    await database.categories.put(updated);
    const outboxId = generateId();
    const idempotencyKey = await resolveUniqueIdempotencyKey(
      database,
      `category:update:${id}:v${updated.version}`,
      outboxId,
    );
    await database.outbox.add({
      id: outboxId,
      entity_type: 'category',
      entity_id: id,
      operation: 'update',
      payload: { ...updated },
      idempotency_key: idempotencyKey,
      attempt_count: 0,
      last_error: null,
      next_retry_at: null,
      created_at: now,
      status: 'pending',
    });

    const pendingCount = await database.outbox.where('status').equals('pending').count();
    await database.sync_state.update('current', { pending_count: pendingCount });
  });

  return updated;
}

export async function softDeleteCategory(
  id: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<void> {
  const effectiveRole = await resolveCategoryActorRole(actorRole, database);
  assertRolePermission(
    effectiveRole,
    'categories:manage',
    'Akses ditolak: hanya Admin yang dapat menghapus kategori.',
  );

  const now = nowUtcIso();

  await database.transaction(
    'rw',
    [database.categories, database.products, database.outbox, database.sync_state],
    async () => {
      const current = await database.categories.get(id);
      if (!current || current.deleted_at !== null) {
        throw new Error('Kategori tidak ditemukan.');
      }

      const nextVersion = await resolveNextEntityVersion(
        database,
        'category',
        id,
        current.version,
      );
      const next: CategoryRecord = {
        ...current,
        is_active: false,
        version: nextVersion,
        updated_at: now,
        deleted_at: now,
      };

      await database.categories.put(next);

      // Lepas referensi kategori pada produk aktif agar tidak merujuk kategori yang dihapus
      const affectedProducts = await database.products.where('category_id').equals(id).toArray();
      for (const product of affectedProducts) {
        if (product.deleted_at === null) {
          await database.products.update(product.id, {
            category_id: null,
            updated_at: now,
          });
        }
      }

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `category:delete:${id}:v${next.version}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'category',
        entity_id: id,
        operation: 'delete',
        payload: { ...next },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );
}
