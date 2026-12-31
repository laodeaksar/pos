import { assertRolePermission } from '@/features/auth/auth.logic';
import { generateId, nowUtcIso } from '@/lib/ids';
import {
  PHONE_ERROR_MESSAGE,
  formatPhoneNumberId,
  isValidIndonesianPhone,
} from '@/lib/phone';
import {
  getFeatureDefinition,
  normalizeFeatureFlags,
  type FeatureKey,
} from '@/lib/feature-flags';
import {
  DEFAULT_LOCAL_ADMIN_ID,
  getPosDatabase,
  hashPinWithSalt,
  isLegacyPinHash,
  verifyPinHash,
  type PosDatabase,
} from './database';
import { resolveNextEntityVersion, resolveUniqueIdempotencyKey } from './outbox.helper';
import type {
  AuditLogRecord,
  AuthMode,
  SessionMetaRecord,
  StoreSettingsRecord,
  UserCacheRecord,
  UserRole,
} from './schema';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_DURATION_MS = 2 * 60 * 1000; // 2 menit

export interface PinUnlockResult {
  valid: boolean;
  message?: string;
  remainingAttempts?: number;
  lockedUntil?: string | null;
  user?: UserCacheRecord;
}

export interface CompleteLoginInput {
  userId: string;
  name: string;
  email?: string | null;
  role: UserRole;
  authMode: AuthMode;
  refreshOnlineTimestamp: boolean;
  initialPin?: string;
}

export interface CreateLocalUserInput {
  name: string;
  email?: string | null;
  role: UserRole;
  pin: string;
  actorId?: string;
  actorRole?: UserRole;
}

export interface UpdateLocalUserInput {
  userId: string;
  name: string;
  email?: string | null;
  role: UserRole;
  isActive: boolean;
  actorId?: string;
  actorRole?: UserRole;
}

export interface UpdateUserPinInput {
  userId: string;
  newPin: string;
  actorId?: string;
  actorRole?: UserRole;
}

export interface UpdateStoreSettingsInput {
  store_name: string;
  store_address: string;
  store_phone: string;
  receipt_footer: string;
  tax_enabled: boolean;
  tax_rate_percent: number;
  receipt_width_mm?: 58 | 80;
  default_low_stock_threshold: number;
  actorId?: string;
  actorRole?: UserRole;
}

export function validatePinFormat(pin: string): string {
  const clean = pin.trim();
  if (!/^\d{6}$/.test(clean)) {
    throw new Error('PIN harus berupa tepat 6 digit angka.');
  }
  return clean;
}

export async function getActiveSessionMeta(
  database: PosDatabase = getPosDatabase(),
): Promise<SessionMetaRecord | undefined> {
  return database.session_meta.get('current');
}

export async function listCachedUsers(
  database: PosDatabase = getPosDatabase(),
): Promise<UserCacheRecord[]> {
  const rows = await database.users_cache.toArray();
  return rows.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.name.localeCompare(b.name, 'id');
  });
}

async function resolveActorRole(
  explicitRole: UserRole | undefined,
  database: PosDatabase,
): Promise<UserRole> {
  if (explicitRole) return explicitRole;
  const session = await database.session_meta.get('current');
  return session?.is_authenticated ? session.last_user_role : 'cashier';
}

export async function completeAuthenticatedLogin(
  input: CompleteLoginInput,
  database: PosDatabase = getPosDatabase(),
): Promise<{ session: SessionMetaRecord; user: UserCacheRecord }> {
  const now = nowUtcIso();
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Nama pengguna tidak boleh kosong.');
  }

  let savedUser!: UserCacheRecord;
  let savedSession!: SessionMetaRecord;

  const existingUserBeforeTx = await database.users_cache.get(input.userId);
  if (!input.initialPin && (!existingUserBeforeTx?.pin_hash || existingUserBeforeTx.pin_must_change)) {
    throw new Error('Buat PIN baru 6 digit untuk melindungi sesi offline perangkat ini.');
  }
  const preparedPinSalt = input.initialPin ? generateId() : null;
  const preparedPinHash = input.initialPin
    ? await hashPinWithSalt(validatePinFormat(input.initialPin), preparedPinSalt!)
    : null;

  await database.transaction(
    'rw',
    [database.users_cache, database.session_meta, database.audit_logs],
    async () => {
      const existingUser = await database.users_cache.get(input.userId);
      let pinHash = existingUser?.pin_hash ?? null;
      let pinSalt = existingUser?.pin_salt ?? null;

      if (preparedPinHash && preparedPinSalt) {
        pinSalt = preparedPinSalt;
        pinHash = preparedPinHash;
      }

      savedUser = {
        id: input.userId,
        name: cleanName,
        email: input.email?.trim() || existingUser?.email || null,
        role: input.role,
        is_active: true,
        pin_hash: pinHash,
        pin_salt: pinSalt,
        pin_failed_attempts: 0,
        pin_locked_until: null,
        pin_must_change: false,
        updated_at: now,
      };

      await database.users_cache.put(savedUser);

      const existingSession = await database.session_meta.get('current');
      const nextOnlineAt = input.refreshOnlineTimestamp
        ? now
        : (existingSession?.last_online_login_at ?? now);

      let adminPinHash = existingSession?.admin_pin_hash ?? '';
      let adminPinSalt = existingSession?.admin_pin_salt ?? '';
      if (input.role === 'admin' && pinHash && pinSalt && (!adminPinHash || input.initialPin)) {
        adminPinHash = pinHash;
        adminPinSalt = pinSalt;
      }

      savedSession = {
        id: 'current',
        last_user_id: savedUser.id,
        last_user_name: savedUser.name,
        last_user_role: savedUser.role,
        last_online_login_at: nextOnlineAt,
        offline_session_max_days: existingSession?.offline_session_max_days ?? 7,
        admin_pin_hash: adminPinHash,
        admin_pin_salt: adminPinSalt,
        pin_failed_attempts: 0,
        pin_locked_until: null,
        pin_must_change:
          input.role === 'admin' && pinHash ? false : (existingSession?.pin_must_change ?? false),
        is_authenticated: true,
        auth_mode: input.authMode,
        last_unlocked_at: now,
      };

      await database.session_meta.put(savedSession);

      await database.audit_logs.add({
        id: generateId(),
        action: 'login_success',
        actor_id: savedUser.id,
        entity_type: 'session',
        entity_id: savedUser.id,
        reason:
          input.authMode === 'supabase'
            ? `Login online (${savedUser.role})`
            : `Masuk mode lokal (${savedUser.role})`,
        metadata: {
          role: savedUser.role,
          auth_mode: input.authMode,
        },
        created_at: now,
      });
    },
  );

  return { session: savedSession, user: savedUser };
}

/**
 * Verifikasi PIN pengguna untuk membuka kunci layar saat aplikasi dibuka ulang
 * (atau masuk akun lokal). PIN lokal tidak pernah memperpanjang `last_online_login_at`; hanya autentikasi online yang sah yang memperbaruinya.
 */
export async function verifyUserPinAndUnlock(
  userId: string,
  pin: string,
  options?: { switchActiveUser?: boolean },
  database: PosDatabase = getPosDatabase(),
): Promise<PinUnlockResult> {
  const cleanPin = pin.trim();
  if (!/^\d{6}$/.test(cleanPin)) {
    return { valid: false, message: 'PIN harus berupa tepat 6 digit angka.' };
  }

  const user = await database.users_cache.get(userId);
  if (!user || !user.is_active) {
    return { valid: false, message: 'Akun pengguna tidak ditemukan atau sudah dinonaktifkan.' };
  }

  if (user.pin_must_change) {
    return {
      valid: false,
      message:
        'PIN lama perangkat ini sudah tidak berlaku. Masuk online dan buat PIN baru untuk melanjutkan.',
    };
  }

  if (!user.pin_hash || !user.pin_salt) {
    return {
      valid: false,
      message: 'PIN pengguna belum diatur. Minta Admin mengatur PIN di halaman Pengaturan.',
    };
  }

  const nowMs = Date.now();
  if (user.pin_locked_until) {
    const lockedMs = new Date(user.pin_locked_until).getTime();
    if (lockedMs > nowMs) {
      const waitSeconds = Math.ceil((lockedMs - nowMs) / 1000);
      return {
        valid: false,
        message: `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${waitSeconds} detik.`,
        lockedUntil: user.pin_locked_until,
      };
    }
  }

  if (await verifyPinHash(cleanPin, user.pin_salt, user.pin_hash)) {
    const now = nowUtcIso();
    // Hitung di luar transaksi Dexie: await kripto di dalam transaksi
    // membuatnya commit prematur.
    const upgradedPinHash =
      user.pin_hash && user.pin_salt && isLegacyPinHash(user.pin_hash)
        ? await hashPinWithSalt(cleanPin, user.pin_salt)
        : null;
    await database.transaction('rw', [database.users_cache, database.session_meta], async () => {
      await database.users_cache.update(user.id, {
        pin_failed_attempts: 0,
        pin_locked_until: null,
        updated_at: now,
        // Naikkan hash lama ke PBKDF2 diam-diam; PIN tidak berubah.
        ...(upgradedPinHash ? { pin_hash: upgradedPinHash } : {}),
      });

      const currentSession = await database.session_meta.get('current');
      if (currentSession) {
        await database.session_meta.update('current', {
          ...(options?.switchActiveUser
            ? {
                last_user_id: user.id,
                last_user_name: user.name,
                last_user_role: user.role,
                is_authenticated: true,
              }
            : {}),
          last_unlocked_at: now,
        });
      }
    });

    return { valid: true, user };
  }

  const nextAttempts = (user.pin_failed_attempts ?? 0) + 1;
  if (nextAttempts >= MAX_PIN_ATTEMPTS) {
    const lockedUntil = new Date(nowMs + PIN_LOCK_DURATION_MS).toISOString();
    await database.users_cache.update(user.id, {
      pin_failed_attempts: 0,
      pin_locked_until: lockedUntil,
    });
    return {
      valid: false,
      message: 'PIN salah 5 kali berturut-turut. Buka layar dikunci sementara selama 2 menit.',
      remainingAttempts: 0,
      lockedUntil,
    };
  }

  await database.users_cache.update(user.id, {
    pin_failed_attempts: nextAttempts,
  });

  const remaining = MAX_PIN_ATTEMPTS - nextAttempts;
  return {
    valid: false,
    message: `PIN tidak sesuai. Sisa percobaan: ${remaining} kali.`,
    remainingAttempts: remaining,
  };
}

export async function logoutSession(database: PosDatabase = getPosDatabase()): Promise<void> {
  const now = nowUtcIso();
  await database.transaction('rw', [database.session_meta, database.audit_logs], async () => {
    const current = await database.session_meta.get('current');
    if (!current) return;

    await database.session_meta.update('current', {
      is_authenticated: false,
      last_unlocked_at: null,
    });

    await database.audit_logs.add({
      id: generateId(),
      action: 'logout',
      actor_id: current.last_user_id,
      entity_type: 'session',
      entity_id: current.last_user_id,
      reason: `Keluar sesi (${current.last_user_name})`,
      metadata: { role: current.last_user_role },
      created_at: now,
    });
  });
}

export async function createLocalUser(
  input: CreateLocalUserInput,
  database: PosDatabase = getPosDatabase(),
): Promise<UserCacheRecord> {
  const role = await resolveActorRole(input.actorRole, database);
  assertRolePermission(role, 'users:manage', 'Hanya Admin yang dapat menambahkan pengguna baru.');

  const name = input.name.trim();
  if (name.length < 2) {
    throw new Error('Nama pengguna minimal 2 karakter.');
  }
  const cleanPin = validatePinFormat(input.pin);
  const email = input.email?.trim().toLowerCase() || null;

  const now = nowUtcIso();
  const salt = generateId();
  const pinHash = await hashPinWithSalt(cleanPin, salt);
  const user: UserCacheRecord = {
    id: generateId(),
    name,
    email,
    role: input.role,
    is_active: true,
    pin_hash: pinHash,
    pin_salt: salt,
    pin_failed_attempts: 0,
    pin_locked_until: null,
    pin_must_change: false,
    updated_at: now,
  };

  await database.transaction('rw', [database.users_cache, database.audit_logs], async () => {
    if (email) {
      const existing = await database.users_cache.toArray();
      if (existing.some((u) => (u.email ?? '').toLowerCase() === email)) {
        throw new Error(`Email "${email}" sudah terdaftar pada pengguna lain.`);
      }
    }

    await database.users_cache.add(user);
    await database.audit_logs.add({
      id: generateId(),
      action: 'user_updated',
      actor_id: input.actorId ?? DEFAULT_LOCAL_ADMIN_ID,
      entity_type: 'user',
      entity_id: user.id,
      reason: `Pengguna baru ditambahkan: ${user.name} (${user.role})`,
      metadata: { role: user.role, is_active: true },
      created_at: now,
    });
  });

  return user;
}

export async function updateLocalUser(
  input: UpdateLocalUserInput,
  database: PosDatabase = getPosDatabase(),
): Promise<UserCacheRecord> {
  const actorRole = await resolveActorRole(input.actorRole, database);
  assertRolePermission(actorRole, 'users:manage', 'Hanya Admin yang dapat mengubah data pengguna.');

  const name = input.name.trim();
  if (name.length < 2) {
    throw new Error('Nama pengguna minimal 2 karakter.');
  }
  const email = input.email?.trim().toLowerCase() || null;
  const now = nowUtcIso();

  let updated!: UserCacheRecord;

  await database.transaction(
    'rw',
    [database.users_cache, database.session_meta, database.audit_logs],
    async () => {
      const current = await database.users_cache.get(input.userId);
      if (!current) {
        throw new Error('Pengguna tidak ditemukan.');
      }

      const allUsers = await database.users_cache.toArray();
      const activeAdmins = allUsers.filter((u) => u.role === 'admin' && u.is_active);
      const isRemovingLastActiveAdmin =
        current.role === 'admin' &&
        current.is_active &&
        (input.role !== 'admin' || !input.isActive) &&
        activeAdmins.length <= 1;

      if (isRemovingLastActiveAdmin) {
        throw new Error('Minimal harus ada satu akun Admin yang aktif di toko.');
      }

      if (email && allUsers.some((u) => u.id !== current.id && (u.email ?? '').toLowerCase() === email)) {
        throw new Error(`Email "${email}" sudah dipakai oleh pengguna lain.`);
      }

      updated = {
        ...current,
        name,
        email,
        role: input.role,
        is_active: input.isActive,
        updated_at: now,
      };

      await database.users_cache.put(updated);

      const session = await database.session_meta.get('current');
      if (session && session.last_user_id === updated.id) {
        await database.session_meta.update('current', {
          last_user_name: updated.name,
          last_user_role: updated.role,
        });
      }

      await database.audit_logs.add({
        id: generateId(),
        action: 'user_updated',
        actor_id: input.actorId ?? DEFAULT_LOCAL_ADMIN_ID,
        entity_type: 'user',
        entity_id: updated.id,
        reason: `Perbarui pengguna ${updated.name} (peran: ${updated.role}, aktif: ${updated.is_active ? 'ya' : 'tidak'})`,
        metadata: { role: updated.role, is_active: updated.is_active },
        created_at: now,
      });
    },
  );

  return updated;
}

export async function updateUserPin(
  input: UpdateUserPinInput,
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  const actorRole = await resolveActorRole(input.actorRole, database);
  assertRolePermission(actorRole, 'users:manage', 'Hanya Admin yang dapat mengubah PIN pengguna.');

  const cleanPin = validatePinFormat(input.newPin);
  const now = nowUtcIso();
  const salt = generateId();
  const pinHash = await hashPinWithSalt(cleanPin, salt);

  await database.transaction(
    'rw',
    [database.users_cache, database.session_meta, database.audit_logs],
    async () => {
      const user = await database.users_cache.get(input.userId);
      if (!user) {
        throw new Error('Pengguna tidak ditemukan.');
      }

      await database.users_cache.update(user.id, {
        pin_hash: pinHash,
        pin_salt: salt,
        pin_failed_attempts: 0,
        pin_locked_until: null,
        pin_must_change: false,
        updated_at: now,
      });

      // Jika pengguna berstatus Admin, perbarui juga PIN otorisasi Admin pada perangkat
      if (user.role === 'admin') {
        await database.session_meta.update('current', {
          admin_pin_hash: pinHash,
          admin_pin_salt: salt,
          pin_failed_attempts: 0,
          pin_locked_until: null,
          pin_must_change: false,
        });
      }

      await database.audit_logs.add({
        id: generateId(),
        action: 'pin_changed',
        actor_id: input.actorId ?? DEFAULT_LOCAL_ADMIN_ID,
        entity_type: 'user',
        entity_id: user.id,
        reason: `PIN pengguna ${user.name} diperbarui`,
        metadata: { target_role: user.role },
        created_at: now,
      });
    },
  );
}

export async function updateStoreSettings(
  input: UpdateStoreSettingsInput,
  database: PosDatabase = getPosDatabase(),
): Promise<StoreSettingsRecord> {
  const actorRole = await resolveActorRole(input.actorRole, database);
  assertRolePermission(
    actorRole,
    'settings:manage',
    'Hanya Admin yang dapat mengubah pengaturan toko.',
  );

  const storeName = input.store_name.trim();
  if (storeName.length < 2) {
    throw new Error('Nama toko wajib diisi minimal 2 karakter.');
  }

  const taxRate = Number(input.tax_rate_percent);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new Error('Persentase pajak harus antara 0% sampai 100%.');
  }

  const lowStock = Math.trunc(Number(input.default_low_stock_threshold));
  if (!Number.isSafeInteger(lowStock) || lowStock < 0) {
    throw new Error('Batas stok menipis bawaan harus 0 atau lebih.');
  }

  const rawStorePhone = input.store_phone.trim();
  if (rawStorePhone && !isValidIndonesianPhone(rawStorePhone)) {
    throw new Error(PHONE_ERROR_MESSAGE);
  }
  const storePhone = rawStorePhone ? formatPhoneNumberId(rawStorePhone) : '';

  const now = nowUtcIso();
  let updated!: StoreSettingsRecord;

  await database.transaction(
    'rw',
    [database.settings, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      const current = await database.settings.get('default');
      const nextVersion = await resolveNextEntityVersion(
        database,
        'settings',
        'default',
        current?.version ?? 0,
      );

      updated = {
        id: 'default',
        store_name: storeName,
        store_address: input.store_address.trim(),
        store_phone: storePhone,
        receipt_footer: input.receipt_footer.trim(),
        tax_enabled: Boolean(input.tax_enabled),
        tax_rate_percent: input.tax_enabled ? Math.round(taxRate * 100) / 100 : 0,
        receipt_width_mm: 58,
        default_low_stock_threshold: lowStock,
        feature_flags: normalizeFeatureFlags(current?.feature_flags),
        accounting_locked_through: current?.accounting_locked_through ?? null,
        version: nextVersion,
        updated_at: now,
      };

      await database.settings.put(updated);

      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `settings:update:default:v${nextVersion}`,
        outboxId,
      );

      await database.outbox.add({
        id: outboxId,
        entity_type: 'settings',
        entity_id: 'default',
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });

      await database.audit_logs.add({
        id: generateId(),
        action: 'settings_updated',
        actor_id: input.actorId ?? DEFAULT_LOCAL_ADMIN_ID,
        entity_type: 'settings',
        entity_id: 'default',
        reason: `Pengaturan toko "${updated.store_name}" diperbarui`,
        metadata: {
          tax_enabled: updated.tax_enabled,
          tax_rate_percent: updated.tax_rate_percent,
          default_low_stock_threshold: updated.default_low_stock_threshold,
        },
        created_at: now,
      });

      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}

export interface UpdateFeatureFlagInput {
  key: FeatureKey;
  enabled: boolean;
  actorId?: string;
  actorRole?: UserRole;
}

/**
 * Mengaktifkan/menonaktifkan satu fitur masa depan. Hanya Admin.
 * Fitur berstatus planned belum punya kode dan tidak boleh menyala.
 * Perubahan dicatat ke audit log dan antrean sinkronisasi pengaturan.
 */
export async function updateFeatureFlag(
  input: UpdateFeatureFlagInput,
  database: PosDatabase = getPosDatabase(),
): Promise<StoreSettingsRecord> {
  const actorRole = await resolveActorRole(input.actorRole, database);
  assertRolePermission(
    actorRole,
    'settings:manage',
    'Hanya Admin yang dapat mengubah saklar fitur.',
  );

  const definition = getFeatureDefinition(input.key);
  if (!definition) {
    throw new Error('Fitur tidak dikenal.');
  }
  if (input.enabled && definition.status === 'planned') {
    throw new Error(`Fitur ${definition.label} belum tersedia.`);
  }

  const now = nowUtcIso();
  let updated!: StoreSettingsRecord;

  await database.transaction(
    'rw',
    [database.settings, database.outbox, database.audit_logs, database.sync_state],
    async () => {
      const current = await database.settings.get('default');
      if (!current) {
        throw new Error('Pengaturan toko belum tersedia.');
      }
      const flags = normalizeFeatureFlags(current.feature_flags);
      if (input.enabled) {
        flags[input.key] = true;
      } else {
        delete flags[input.key];
      }
      const nextVersion = await resolveNextEntityVersion(
        database,
        'settings',
        'default',
        current.version,
      );
      updated = {
        ...current,
        feature_flags: flags,
        version: nextVersion,
        updated_at: now,
      };

      await database.settings.put(updated);
      const outboxId = generateId();
      const idempotencyKey = await resolveUniqueIdempotencyKey(
        database,
        `settings:update:default:v${nextVersion}`,
        outboxId,
      );
      await database.outbox.add({
        id: outboxId,
        entity_type: 'settings',
        entity_id: 'default',
        operation: 'update',
        payload: { ...updated },
        idempotency_key: idempotencyKey,
        attempt_count: 0,
        last_error: null,
        next_retry_at: null,
        created_at: now,
        status: 'pending',
      });
      await database.audit_logs.add({
        id: generateId(),
        action: 'settings_updated',
        actor_id: input.actorId ?? DEFAULT_LOCAL_ADMIN_ID,
        entity_type: 'settings',
        entity_id: 'default',
        reason: `Fitur ${definition.label} ${input.enabled ? 'diaktifkan' : 'dinonaktifkan'}`,
        metadata: { feature_key: input.key, feature_enabled: input.enabled },
        created_at: now,
      });
      const pendingCount = await database.outbox.where('status').equals('pending').count();
      await database.sync_state.update('current', { pending_count: pendingCount });
    },
  );

  return updated;
}


export async function listAuditLogs(
  limit = 60,
  database: PosDatabase = getPosDatabase(),
): Promise<AuditLogRecord[]> {
  return database.audit_logs.orderBy('created_at').reverse().limit(limit).toArray();
}

/**
 * Memperbarui batas sesi offline setelah server membuktikan sesi online masih sah
 * (mis. cookie sesi terverifikasi saat aplikasi dimuat ulang). Hanya untuk pengguna
 * yang sama dengan sesi lokal aktif.
 */
export async function touchOnlineLogin(
  userId: string,
  database: PosDatabase = getPosDatabase(),
): Promise<boolean> {
  const session = await database.session_meta.get('current');
  if (!session || session.is_authenticated === false || session.last_user_id !== userId) {
    return false;
  }
  await database.session_meta.update('current', { last_online_login_at: nowUtcIso() });
  return true;
}

export async function touchSessionUnlockedAt(
  database: PosDatabase = getPosDatabase(),
): Promise<void> {
  await database.session_meta.update('current', {
    last_unlocked_at: nowUtcIso(),
  });
}
