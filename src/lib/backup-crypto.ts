/**
 * Enkripsi file cadangan dengan kata sandi Admin (AES-GCM 256,
 * kunci diturunkan PBKDF2-SHA256 210.000 iterasi, salt+IV acak).
 * Amplop JSON-nya tidak memuat data toko apa pun dalam bentuk terbaca.
 * Cadangan lama tanpa enkripsi tetap dapat dipulihkan.
 */
export const ENCRYPTED_BACKUP_FORMAT = 'pos-backup-encrypted';
const PBKDF2_ITERATIONS = 210_000;

export interface EncryptedBackupEnvelope {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function assertBackupPassword(password: string): void {
  if (password.length < 8) {
    throw new Error('Kata sandi cadangan minimal 8 karakter.');
  }
}

export async function encryptBackupJson(
  jsonString: string,
  password: string,
): Promise<string> {
  assertBackupPassword(password);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(jsonString),
  );
  const envelope: EncryptedBackupEnvelope = {
    format: ENCRYPTED_BACKUP_FORMAT,
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseEncryptedBackupEnvelope(
  text: string,
): EncryptedBackupEnvelope | null {
  try {
    const parsed = JSON.parse(text) as Partial<EncryptedBackupEnvelope>;
    if (
      parsed.format === ENCRYPTED_BACKUP_FORMAT &&
      parsed.version === 1 &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ciphertext === 'string'
    ) {
      return parsed as EncryptedBackupEnvelope;
    }
    return null;
  } catch {
    return null;
  }
}

export async function decryptBackupJson(
  envelope: EncryptedBackupEnvelope,
  password: string,
): Promise<string> {
  const key = await deriveKey(password, fromBase64(envelope.salt));
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(envelope.iv) as BufferSource },
      key,
      fromBase64(envelope.ciphertext) as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error(
      'Kata sandi cadangan salah atau file rusak. Data lokal tidak berubah.',
    );
  }
}
