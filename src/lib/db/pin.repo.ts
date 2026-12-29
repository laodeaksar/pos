import {
  getPosDatabase,
  hashPinWithSalt,
  isLegacyPinHash,
  verifyPinHash,
  type PosDatabase,
} from './database';

export const PIN_LENGTH = 6;
export const PIN_REGEX = /^\d{6}$/;

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 2 * 60 * 1000; // 2 menit

export interface PinVerificationResult {
  valid: boolean;
  message?: string;
  remainingAttempts?: number;
  lockedUntil?: string | null;
}

export async function verifyAdminPin(
  pin: string,
  database: PosDatabase = getPosDatabase(),
): Promise<PinVerificationResult> {
  const cleanPin = pin.trim();
  if (!PIN_REGEX.test(cleanPin)) {
    return { valid: false, message: 'PIN Admin harus berupa tepat 6 digit angka.' };
  }

  const session = await database.session_meta.get('current');
  if (!session || !session.admin_pin_hash || !session.admin_pin_salt) {
    return { valid: false, message: 'Pengaturan PIN Admin belum tersedia di perangkat ini.' };
  }
  if (session.pin_must_change) {
    return {
      valid: false,
      message: 'PIN Admin lama sudah tidak berlaku. Admin harus masuk online dan membuat PIN baru.',
    };
  }

  const nowMs = Date.now();
  if (session.pin_locked_until) {
    const lockedMs = new Date(session.pin_locked_until).getTime();
    if (lockedMs > nowMs) {
      const waitSeconds = Math.ceil((lockedMs - nowMs) / 1000);
      return {
        valid: false,
        message: `Terlalu banyak percobaan salah. Coba lagi dalam ${waitSeconds} detik.`,
        lockedUntil: session.pin_locked_until,
      };
    }
  }

  if (await verifyPinHash(cleanPin, session.admin_pin_salt, session.admin_pin_hash)) {
    await database.session_meta.update('current', {
      pin_failed_attempts: 0,
      pin_locked_until: null,
      // Naikkan hash lama ke PBKDF2 diam-diam; PIN tidak berubah.
      ...(isLegacyPinHash(session.admin_pin_hash)
        ? { admin_pin_hash: await hashPinWithSalt(cleanPin, session.admin_pin_salt) }
        : {}),
    });
    return { valid: true };
  }

  const nextAttempts = (session.pin_failed_attempts ?? 0) + 1;
  if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = new Date(nowMs + LOCK_DURATION_MS).toISOString();
    await database.session_meta.update('current', {
      pin_failed_attempts: 0,
      pin_locked_until: lockedUntil,
    });
    return {
      valid: false,
      message: 'PIN salah 5 kali berturut-turut. Verifikasi PIN dikunci sementara selama 2 menit.',
      remainingAttempts: 0,
      lockedUntil,
    };
  }

  await database.session_meta.update('current', {
    pin_failed_attempts: nextAttempts,
  });

  const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
  return {
    valid: false,
    message: `PIN Admin salah. Sisa percobaan: ${remaining} kali.`,
    remainingAttempts: remaining,
  };
}
