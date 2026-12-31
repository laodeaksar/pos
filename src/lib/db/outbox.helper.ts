import type { PosDatabase } from './database';
import type { OutboxRecord } from './schema';

const VERSION_SUFFIX_RE = /:v(\d+)(?::|$)/;

/**
 * Mengambil angka versi tertinggi yang sudah pernah diantrekan di `outbox`
 * untuk pasangan `(entity_type, entity_id)` tertentu, agar `nextVersion` selalu
 * bergerak maju melampaui riwayat `outbox` lama (mis. setelah pulih cadangan
 * atau resolusi konflik `use_server`).
 */
export async function resolveNextEntityVersion(
  database: PosDatabase,
  entityType: OutboxRecord['entity_type'],
  entityId: string,
  currentVersion: number,
): Promise<number> {
  const existingRows = await database.outbox.where('entity_id').equals(entityId).toArray();
  let maxVersion = Number.isSafeInteger(currentVersion) && currentVersion > 0 ? currentVersion : 0;

  for (const row of existingRows) {
    if (row.entity_type !== entityType) continue;
    const payloadVersion =
      row.payload && typeof row.payload.version === 'number' ? row.payload.version : 0;
    if (Number.isSafeInteger(payloadVersion) && payloadVersion > maxVersion) {
      maxVersion = payloadVersion;
    }
    const keyMatch = VERSION_SUFFIX_RE.exec(row.idempotency_key);
    if (keyMatch) {
      const parsed = Number(keyMatch[1]);
      if (Number.isSafeInteger(parsed) && parsed > maxVersion) {
        maxVersion = parsed;
      }
    }
  }

  return maxVersion + 1;
}

/**
 * Memastikan `idempotency_key` unik pada indeks `&idempotency_key` di `outbox`.
 * Pada kondisi normal (belum pernah ada), kunci asli dikembalikan tanpa berubah.
 * Jika kunci sudah ada di `outbox`, akhiran unik `:${outboxId}` ditambahkan.
 */
export async function resolveUniqueIdempotencyKey(
  database: PosDatabase,
  preferredKey: string,
  outboxId: string,
): Promise<string> {
  const existing = await database.outbox.where('idempotency_key').equals(preferredKey).first();
  if (!existing) return preferredKey;
  return `${preferredKey}:${outboxId}`;
}
