/**
 * Utilitas konversi kunci tanggal lokal perangkat (`YYYY-MM-DD`) menjadi
 * batas rentang ISO 8601 UTC setengah-terbuka `[startUtcIso, endUtcExclusiveIso)`
 * untuk kueri indeks B-tree Dexie pada kolom `created_at`.
 *
 * Karena seluruh timestamp transaksi/refund disimpan dalam UTC ISO 8601
 * berlebar tetap (`toISOString()`), urutan leksikografis identik dengan urutan
 * kronologis, dan rentang setengah-terbuka terhadap tengah malam lokal menjamin
 * hasil 100% sama dengan `getLocalDateKey(iso)` di seluruh zona waktu.
 */

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function parseLocalMidnight(dateKey: string, dayOffset = 0): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year!, month! - 1, day! + dayOffset, 0, 0, 0, 0);
}

/**
 * Mengembalikan batas bawah inklusif (00:00:00.000 lokal `startDateKey`)
 * dan batas atas eksklusif (00:00:00.000 lokal `endDateKey + 1 hari`) dalam UTC ISO.
 */
export function localDateKeyToUtcIsoRange(
  startDateKey: string,
  endDateKey: string,
): { startUtcIso: string; endUtcExclusiveIso: string } {
  const safeStart = isValidDateKey(startDateKey) ? startDateKey : '1970-01-01';
  const safeEnd = isValidDateKey(endDateKey) ? endDateKey : safeStart;
  const orderedStart = safeStart <= safeEnd ? safeStart : safeEnd;
  const orderedEnd = safeStart <= safeEnd ? safeEnd : safeStart;
  return {
    startUtcIso: parseLocalMidnight(orderedStart, 0).toISOString(),
    endUtcExclusiveIso: parseLocalMidnight(orderedEnd, 1).toISOString(),
  };
}

/**
 * Batas awal inklusif (00:00:00.000 lokal `dateKey`) dalam UTC ISO.
 */
export function localDateLowerBoundUtcIso(dateKey: string): string {
  const safe = isValidDateKey(dateKey) ? dateKey : '1970-01-01';
  return parseLocalMidnight(safe, 0).toISOString();
}

/**
 * Batas atas eksklusif (00:00:00.000 lokal hari sesudah `dateKey`) dalam UTC ISO.
 * Cocok dipakai dengan Dexie `.below(upper)` atau `.between(..., upper, true, false)`.
 */
export function localDateUpperBoundUtcIso(dateKey: string): string {
  const safe = isValidDateKey(dateKey) ? dateKey : '9999-12-31';
  return parseLocalMidnight(safe, 1).toISOString();
}
