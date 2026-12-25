export const THREE_DIGIT_AREA_CODES = new Set(['021', '022', '024', '031', '061']);

export const MIN_PHONE_DIGITS = 8;
export const MAX_PHONE_DIGITS = 14;

export const PHONE_PLACEHOLDER = 'Contoh: 0812-3456-7890 atau 021-5551-2345';
export const PHONE_ERROR_MESSAGE =
  'Nomor telepon tidak valid. Gunakan format lokal seperti 0812-3456-7890 atau 021-5551-2345.';

const ALLOWED_PHONE_CHARS_RE = /^[0-9+\-\s()]+$/;
const PLUS_62_PREFIX_RE = /^\s*\+\s*62/;

/**
 * Mengambil digit nomor telepon lokal Indonesia dari teks mentah.
 * Awalan `+62` atau `62` (saat diikuti digit lanjutan) diubah menjadi `0`.
 */
function extractPhoneDigits(raw: string): string {
  const hasPlus62 = PLUS_62_PREFIX_RE.test(raw);
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('62') && (hasPlus62 || digits.length >= 3)) {
    digits = `0${digits.slice(2)}`;
  }

  return digits;
}

/**
 * Mengambil digit nomor telepon lokal Indonesia dari teks mentah.
 * Awalan `+62` atau `62` (saat diikuti digit lanjutan) diubah menjadi `0`
 * dan dibatasi maksimal 14 digit untuk kebutuhan pemformatan input.
 */
export function normalizePhoneDigits(raw: string): string {
  return extractPhoneDigits(raw).slice(0, MAX_PHONE_DIGITS);
}

/**
 * Memformat nomor telepon Indonesia ke gaya strip lokal:
 * - HP (`08...`): 4-4-sisa (mis. `0812-3456-7890`, `0812-3456-78901`)
 * - Kode area 3 digit (`021`, `022`, `024`, `031`, `061`): 3-4-sisa (`021-5551-2345`)
 * - Kode area 4 digit lainnya: 4-sisa (<= 10 digit) atau 4-4-sisa (> 10 digit)
 */
export function formatPhoneNumberId(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  if (!digits) return '';

  if (digits.startsWith('08')) {
    if (digits.length <= 4) return digits;
    if (digits.length <= 8) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
  }

  if (digits.length >= 3 && THREE_DIGIT_AREA_CODES.has(digits.slice(0, 3))) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }

  if (digits.startsWith('0')) {
    if (digits.length <= 4) return digits;
    if (digits.length <= 10) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
  }

  return digits;
}

/**
 * Memvalidasi nomor telepon lokal Indonesia.
 * Nilai kosong dianggap sah karena kolom telepon bersifat opsional.
 */
export function isValidIndonesianPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  if (!ALLOWED_PHONE_CHARS_RE.test(trimmed)) return false;

  const digits = extractPhoneDigits(trimmed);
  return (
    digits.startsWith('0') &&
    digits.length >= MIN_PHONE_DIGITS &&
    digits.length <= MAX_PHONE_DIGITS
  );
}

/**
 * Merapikan nomor telepon untuk disimpan ke database.
 * Mengembalikan `null` bila kosong.
 */
export function normalizeStoredPhone(raw: string | null | undefined): string | null {
  if (!raw || raw.trim() === '') return null;
  const formatted = formatPhoneNumberId(raw);
  return formatted || null;
}

/**
 * Memformat nomor telepon untuk tampilan UI/struk/cetak.
 * Tetap menampilkan string asli jika berisi teks legacy tanpa digit.
 */
export function formatPhoneDisplay(raw: string | null | undefined, fallback = ''): string {
  if (!raw || raw.trim() === '') return fallback;
  const formatted = formatPhoneNumberId(raw);
  return formatted || raw.trim();
}

/**
 * Mengonversi nomor telepon Indonesia ke format numerik internasional untuk tautan `wa.me`
 * (contoh: `0812-3456-7890` → `6281234567890`). Mengembalikan `null` jika tidak valid/kosong.
 */
export function toWhatsAppNumberId(raw: string | null | undefined): string | null {
  if (!raw || !isValidIndonesianPhone(raw)) return null;
  const digits = extractPhoneDigits(raw);
  if (!digits || !digits.startsWith('0')) return null;
  return `62${digits.slice(1)}`;
}

/**
 * Menghitung jumlah digit lokal Indonesia sebelum posisi kursor pada teks mentah,
 * memperhitungkan konversi `+62` / `62` menjadi `0`.
 */
export function countNormalizedDigitsBeforeCursor(raw: string, cursorPos: number): number {
  const safeCursor = Math.max(0, Math.min(cursorPos, raw.length));
  const before = raw.slice(0, safeCursor);
  const rawDigitsBefore = before.replace(/\D/g, '').length;
  if (rawDigitsBefore === 0) return 0;

  const hasPlus62 = PLUS_62_PREFIX_RE.test(raw);
  const allRawDigits = raw.replace(/\D/g, '');
  if (allRawDigits.startsWith('62') && (hasPlus62 || allRawDigits.length >= 3)) {
    const prefixEnd = hasPlus62
      ? raw.indexOf('62', raw.indexOf('+')) + 2
      : raw.indexOf('62') + 2;
    if (safeCursor >= prefixEnd) {
      return Math.max(1, rawDigitsBefore - 1);
    }
    return 0;
  }

  return Math.min(rawDigitsBefore, MAX_PHONE_DIGITS);
}

/**
 * Menghitung indeks posisi kursor di dalam string terformat berdasarkan jumlah digit sebelumnya.
 */
export function computeFormattedCursorPosition(
  formatted: string,
  digitCountBeforeCursor: number,
): number {
  if (digitCountBeforeCursor <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const code = formatted.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      seen += 1;
      if (seen === digitCountBeforeCursor) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}
