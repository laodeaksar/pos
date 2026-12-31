export const EXPIRY_WARNING_DAYS = 30;

export type ExpiryState = 'none' | 'ok' | 'expiring_soon' | 'expired';

export interface ExpiryStatus {
  state: ExpiryState;
  daysRemaining: number | null;
  label: string | null;
}

function parseDateKeyUtcMs(dateKey: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const ms = Date.UTC(y!, m! - 1, d!);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m! - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

export function getTodayLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getExpiryStatus(
  expiryDate: string | null | undefined,
  todayKey: string = getTodayLocalDateKey(),
  warningDays: number = EXPIRY_WARNING_DAYS,
): ExpiryStatus {
  if (!expiryDate) return { state: 'none', daysRemaining: null, label: null };
  const expMs = parseDateKeyUtcMs(expiryDate);
  const todayMs = parseDateKeyUtcMs(todayKey);
  if (expMs === null || todayMs === null) {
    return { state: 'none', daysRemaining: null, label: null };
  }
  const daysRemaining = Math.round((expMs - todayMs) / 86_400_000);
  if (daysRemaining < 0) {
    return {
      state: 'expired',
      daysRemaining,
      label: `Kedaluwarsa ${Math.abs(daysRemaining)} hari`,
    };
  }
  if (daysRemaining === 0) {
    return { state: 'expired', daysRemaining: 0, label: 'Kedaluwarsa hari ini' };
  }
  if (daysRemaining <= warningDays) {
    return {
      state: 'expiring_soon',
      daysRemaining,
      label: `Exp ${daysRemaining} hari`,
    };
  }
  return { state: 'ok', daysRemaining, label: null };
}
