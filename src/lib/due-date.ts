import { formatRupiah } from './format';

/**
 * Jatuh tempo utang pelanggan dan utang supplier (`due_date` YYYY-MM-DD).
 * Status dihitung dari tanggal lokal perangkat; utang lunas tidak
 * pernah dianggap lewat tempo.
 */
export type DueStatus = 'none' | 'scheduled' | 'due_soon' | 'overdue' | 'settled';

export const DUE_SOON_DAYS = 3;
export const DEFAULT_CREDIT_DUE_DAYS = 7;

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysDateKey(from: Date, days: number): string {
  const copy = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  copy.setDate(copy.getDate() + days);
  return toLocalDateKey(copy);
}

export function defaultCreditDueDate(now = new Date()): string {
  return addDaysDateKey(now, DEFAULT_CREDIT_DUE_DAYS);
}

/** Selisih hari kalender dari hari ini ke jatuh tempo (negatif = lewat). */
export function daysUntilDue(dueDate: string, now = new Date()): number {
  const [y, m, d] = dueDate.split('-').map(Number);
  const due = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export function evaluateDueStatus(input: {
  dueDate: string | null | undefined;
  outstandingAmount: number;
  now?: Date;
}): { status: DueStatus; days: number | null } {
  if (input.outstandingAmount <= 0) return { status: 'settled', days: null };
  if (!input.dueDate) return { status: 'none', days: null };
  const days = daysUntilDue(input.dueDate, input.now);
  if (days < 0) return { status: 'overdue', days };
  if (days <= DUE_SOON_DAYS) return { status: 'due_soon', days };
  return { status: 'scheduled', days };
}

export function isDueUrgent(status: DueStatus): boolean {
  return status === 'overdue' || status === 'due_soon';
}

export function dueStatusLabel(status: DueStatus, days: number | null): string {
  switch (status) {
    case 'overdue':
      return `Lewat tempo ${Math.abs(days ?? 0)} hari`;
    case 'due_soon':
      return days === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo ${days} hari lagi`;
    case 'scheduled':
      return `Jatuh tempo ${days} hari lagi`;
    case 'settled':
      return 'Lunas';
    default:
      return 'Tanpa jatuh tempo';
  }
}

export function formatDueDateId(dueDate: string): string {
  const [y, m, d] = dueDate.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Tautan WhatsApp pengingat utang; null bila nomor tidak valid. */
export function buildWhatsAppReminderUrl(input: {
  phone: string | null | undefined;
  customerName: string;
  outstandingAmount: number;
  dueDate: string | null | undefined;
  storeName?: string;
}): string | null {
  const digits = (input.phone ?? '').replace(/\D/g, '');
  if (digits.length < 9) return null;
  const international = digits.startsWith('62')
    ? digits
    : digits.startsWith('0')
      ? `62${digits.slice(1)}`
      : `62${digits}`;
  const dueText = input.dueDate
    ? ` yang jatuh tempo ${formatDueDateId(input.dueDate)}`
    : '';
  const storeText = input.storeName ? ` di ${input.storeName}` : '';
  const message =
    `Halo ${input.customerName}, mengingatkan sisa utang sebesar ` +
    `${formatRupiah(input.outstandingAmount)}${dueText}${storeText}. ` +
    `Terima kasih.`;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}
