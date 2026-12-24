import { assertRolePermission } from '@/features/auth/auth.logic';
import { isFeatureEnabled } from '@/lib/feature-flags';
import { generateId, nowUtcIso } from '@/lib/ids';
import {
  PHONE_ERROR_MESSAGE,
  isValidIndonesianPhone,
  normalizeStoredPhone,
} from '@/lib/phone';
import { getPosDatabase, type PosDatabase } from './database';
import type { MemberRecord, PointLedgerRecord, UserRole } from './schema';

export interface MemberInput {
  name: string;
  phone?: string | null;
  points?: number;
  is_active?: boolean;
  actor_role?: UserRole;
  actor_id?: string;
}

async function resolveActor(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ role: UserRole; actorId: string }> {
  const session = await database.session_meta.get('current');
  return {
    role: input.actor_role ?? (session?.is_authenticated ? session.last_user_role : 'cashier'),
    actorId: input.actor_id ?? session?.last_user_id ?? 'admin',
  };
}

/**
 * CRUD member khusus Admin dan hanya saat fitur Member & Poin aktif.
 * Selama saklar mati logika poin ditolak di repository (bukan hanya UI
 * disembunyikan); data member lama tidak dihapus.
 */
async function assertLoyaltyManageable(
  input: { actor_role?: UserRole; actor_id?: string },
  database: PosDatabase,
): Promise<{ actorId: string }> {
  const { role, actorId } = await resolveActor(input, database);
  assertRolePermission(role, 'members:manage', 'Hanya Admin yang dapat mengelola member.');
  const settings = await database.settings.get('default');
  if (!isFeatureEnabled(settings, 'loyalty')) {
    throw new Error('Fitur Member & Poin belum aktif di Pengaturan > Fitur.');
  }
  return { actorId };
}

export async function listMembers(
  options?: { includeInactive?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<MemberRecord[]> {
  const all = await database.members.toArray();
  return all
    .filter((m) => m.deleted_at === null && (options?.includeInactive ? true : m.is_active))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function listPointLedgerForMember(
  memberId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<PointLedgerRecord[]> {
  const rows = await database.point_ledger.where('member_id').equals(memberId).toArray();
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function validateMemberInput(input: MemberInput): { name: string; phone: string | null; points: number } {
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Nama member minimal 2 karakter.');
  if (name.length > 120) throw new Error('Nama member maksimal 120 karakter.');
  const rawPhone = input.phone?.trim() ?? '';
  if (rawPhone && !isValidIndonesianPhone(rawPhone)) {
    throw new Error(PHONE_ERROR_MESSAGE);
  }
  const phone = normalizeStoredPhone(rawPhone);
  const points = input.points ?? 0;
  if (!Number.isSafeInteger(points)) {
    throw new Error('Poin member harus bilangan bulat.');
  }
  return { name, phone, points };
}

async function enqueueMemberOutbox(
  database: PosDatabase,
  record: MemberRecord,
  operation: 'create' | 'update' | 'delete',
  now: string,
): Promise<void> {
  await database.outbox.add({
    id: generateId(),
    entity_type: 'member',
    entity_id: record.id,
    operation,
    payload: { ...record },
    idempotency_key: `member:${operation}:${record.id}:v${record.version}`,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
}

async function enqueueManualAdjustment(
  database: PosDatabase,
  entry: PointLedgerRecord,
  now: string,
): Promise<void> {
  await database.point_ledger.add(entry);
  await database.outbox.add({
    id: generateId(),
    entity_type: 'point_ledger',
    entity_id: entry.id,
    operation: 'create',
    payload: { ...entry },
    idempotency_key: entry.id,
    attempt_count: 0,
    last_error: null,
    next_retry_at: null,
    created_at: now,
    status: 'pending',
  });
}

async function refreshPendingCount(database: PosDatabase): Promise<void> {
  const pendingCount = await database.outbox.where('status').equals('pending').count();
  await database.sync_state.update('current', { pending_count: pendingCount });
}

export async function createMember(
  input: MemberInput,
  database: PosDatabase = getPosDatabase(),
): Promise<MemberRecord> {
  const { actorId } = await assertLoyaltyManageable(input, database);
  const { name, phone, points } = validateMemberInput(input);
  if (points < 0) throw new Error('Poin awal member tidak boleh negatif.');
  const now = nowUtcIso();
  const record: MemberRecord = {
    id: generateId(),
    name,
    phone,
    points,
    is_active: input.is_active ?? true,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  await database.transaction(
    'rw',
    [database.members, database.point_ledger, database.outbox, database.sync_state],
    async () => {
      await database.members.add(record);
      // Saldo server hanya berubah lewat riwayat poin: record member
      // dibuat dengan poin 0 dan poin awal masuk sebagai entri ledger,
      // agar edit member tidak pernah menimpa saldo hasil transaksi
      // yang belum tersinkron.
      await enqueueMemberOutbox(database, { ...record, points: 0 }, 'create', now);
      if (points !== 0) {
        await enqueueManualAdjustment(
          database,
          {
            id: generateId(),
            member_id: record.id,
            delta: points,
            balance_after: points,
            reason: 'manual_adjustment',
            transaction_id: null,
            refund_id: null,
            actor_id: actorId,
            note: 'Poin awal member',
            created_at: now,
            sync_status: 'pending',
          },
          now,
        );
      }
      await refreshPendingCount(database);
    },
  );
  return record;
}

export async function updateMember(
  id: string,
  input: MemberInput,
  database: PosDatabase = getPosDatabase(),
): Promise<MemberRecord> {
  const { actorId } = await assertLoyaltyManageable(input, database);
  const { name, phone, points } = validateMemberInput(input);
  const now = nowUtcIso();
  let updated!: MemberRecord;
  await database.transaction(
    'rw',
    [database.members, database.point_ledger, database.outbox, database.sync_state],
    async () => {
      const current = await database.members.get(id);
      if (!current || current.deleted_at !== null) throw new Error('Member tidak ditemukan.');
      updated = {
        ...current,
        name,
        phone,
        points,
        is_active: input.is_active ?? current.is_active,
        version: current.version + 1,
        updated_at: now,
      };
      await database.members.put(updated);
      await enqueueMemberOutbox(database, updated, 'update', now);
      const delta = points - current.points;
      if (delta !== 0) {
        await enqueueManualAdjustment(
          database,
          {
            id: generateId(),
            member_id: id,
            delta,
            balance_after: points,
            reason: 'manual_adjustment',
            transaction_id: null,
            refund_id: null,
            actor_id: actorId,
            note: 'Penyesuaian poin oleh Admin',
            created_at: now,
            sync_status: 'pending',
          },
          now,
        );
      }
      await refreshPendingCount(database);
    },
  );
  return updated;
}

export async function softDeleteMember(
  id: string,
  database: PosDatabase = getPosDatabase(),
  actorRole?: UserRole,
): Promise<void> {
  await assertLoyaltyManageable({ actor_role: actorRole }, database);
  const now = nowUtcIso();
  await database.transaction(
    'rw',
    [database.members, database.outbox, database.sync_state],
    async () => {
      const current = await database.members.get(id);
      if (!current || current.deleted_at !== null) throw new Error('Member tidak ditemukan.');
      const next: MemberRecord = {
        ...current,
        is_active: false,
        version: current.version + 1,
        updated_at: now,
        deleted_at: now,
      };
      await database.members.put(next);
      await enqueueMemberOutbox(database, next, 'delete', now);
      await refreshPendingCount(database);
    },
  );
}
