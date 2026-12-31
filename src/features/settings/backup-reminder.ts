export const POS_LAST_BACKUP_AT_KEY = 'pos_last_backup_at';
export const BACKUP_REMINDER_DAYS = 7;

export type BackupReminderState = 'never' | 'ok' | 'overdue';

export interface BackupReminderStatus {
  status: BackupReminderState;
  daysSince: number | null;
  lastBackupAt: string | null;
}

export function readLastBackupAt(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(POS_LAST_BACKUP_AT_KEY);
    if (!raw || Number.isNaN(Date.parse(raw))) return null;
    return raw;
  } catch {
    return null;
  }
}

export function recordBackupCompleted(iso: string = new Date().toISOString()): string {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(POS_LAST_BACKUP_AT_KEY, iso);
    } catch {
      // Abaikan bila penyimpanan browser diblokir.
    }
  }
  return iso;
}

export function getBackupReminderStatus(
  lastBackupAt: string | null,
  nowMs: number = Date.now(),
  thresholdDays: number = BACKUP_REMINDER_DAYS,
): BackupReminderStatus {
  if (!lastBackupAt) {
    return { status: 'never', daysSince: null, lastBackupAt: null };
  }
  const parsed = Date.parse(lastBackupAt);
  if (Number.isNaN(parsed)) {
    return { status: 'never', daysSince: null, lastBackupAt: null };
  }
  const diffMs = Math.max(0, nowMs - parsed);
  const daysSince = Math.floor(diffMs / 86_400_000);
  return {
    status: daysSince >= thresholdDays ? 'overdue' : 'ok',
    daysSince,
    lastBackupAt,
  };
}
