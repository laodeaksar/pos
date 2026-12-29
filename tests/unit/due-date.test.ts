import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppReminderUrl,
  defaultCreditDueDate,
  dueStatusLabel,
  evaluateDueStatus,
} from '@/lib/due-date';

const now = new Date(2026, 11, 30); // 30 Des 2026 lokal

describe('jatuh tempo utang', () => {
  it('status lewat tempo, segera tempo, terjadwal, lunas, tanpa tempo', () => {
    expect(
      evaluateDueStatus({ dueDate: '2026-12-28', outstandingAmount: 50000, now }),
    ).toEqual({ status: 'overdue', days: -2 });
    expect(
      evaluateDueStatus({ dueDate: '2026-12-30', outstandingAmount: 50000, now }).status,
    ).toBe('due_soon');
    expect(
      evaluateDueStatus({ dueDate: '2027-01-02', outstandingAmount: 50000, now }).status,
    ).toBe('due_soon');
    expect(
      evaluateDueStatus({ dueDate: '2027-01-10', outstandingAmount: 50000, now }).status,
    ).toBe('scheduled');
    expect(
      evaluateDueStatus({ dueDate: '2026-12-01', outstandingAmount: 0, now }).status,
    ).toBe('settled');
    expect(evaluateDueStatus({ dueDate: null, outstandingAmount: 50000, now }).status).toBe(
      'none',
    );
    expect(dueStatusLabel('overdue', -2)).toBe('Lewat tempo 2 hari');
    expect(dueStatusLabel('due_soon', 0)).toBe('Jatuh tempo hari ini');
  });

  it('bawaan jatuh tempo utang transaksi 7 hari', () => {
    expect(defaultCreditDueDate(now)).toBe('2027-01-06');
  });

  it('tautan WhatsApp memakai nomor internasional dan nominal sisa', () => {
    const url = buildWhatsAppReminderUrl({
      phone: '0812-3456-7890',
      customerName: 'Ibu Sari',
      outstandingAmount: 75000,
      dueDate: '2026-12-28',
    });
    expect(url).toContain('https://wa.me/6281234567890?text=');
    expect(decodeURIComponent(url ?? '')).toContain('Ibu Sari');
    expect(decodeURIComponent(url ?? '')).toContain('Rp75.000');
    expect(
      buildWhatsAppReminderUrl({
        phone: null,
        customerName: 'Ibu Sari',
        outstandingAmount: 75000,
        dueDate: null,
      }),
    ).toBeNull();
  });
});
