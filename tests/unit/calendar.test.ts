import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCalendarMonthGrid,
  computeCalendarPopoverPosition,
  parseLocalDateKey,
  shiftCalendarDateKey,
} from '@/components/ui/Calendar';
import { u } from '@/styles/utilities';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Komponen Calendar reusable, pembersihan ikon ganda, dan modularisasi styles/controls', () => {
  it('membangun grid bulanan 42 sel dimulai hari Senin dengan penanda bulan aktif dan hari ini', () => {
    // Desember 2026: 1 Des 2026 jatuh pada Selasa (offset Senin = 1, sehingga sel pertama 30 Nov 2026)
    const cells = buildCalendarMonthGrid(2026, 11, '2026-12-19');
    expect(cells).toHaveLength(42);
    expect(cells[0]).toEqual({
      dateKey: '2026-11-30',
      day: 30,
      inCurrentMonth: false,
      isToday: false,
    });
    expect(cells[1]).toEqual({
      dateKey: '2026-12-01',
      day: 1,
      inCurrentMonth: true,
      isToday: false,
    });

    const todayCell = cells.find((c) => c.dateKey === '2026-12-19');
    expect(todayCell?.isToday).toBe(true);
    expect(todayCell?.inCurrentMonth).toBe(true);

    expect(parseLocalDateKey('2026-02-30')).toBeNull();
    expect(shiftCalendarDateKey('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('memposisikan popover kalender otomatis ke atas atau bawah dan menjepit batas horizontal layar', () => {
    const below = computeCalendarPopoverPosition({
      triggerRect: { top: 100, bottom: 144, left: 200, width: 180 },
      viewportHeight: 800,
      viewportWidth: 1280,
    });
    expect(below.placement).toBe('bottom');
    expect(below.top).toBe(152);

    const above = computeCalendarPopoverPosition({
      triggerRect: { top: 680, bottom: 724, left: 10, width: 140 },
      viewportHeight: 760,
      viewportWidth: 360,
    });
    expect(above.placement).toBe('top');
    expect(above.bottom).toBe(88);
    expect(above.left).toBe(12);
  });

  it('menyembunyikan tombol cancel bawaan input search agar tidak muncul ikon X ganda di SearchInput', () => {
    const css = readProjectFile('src/styles.css');
    expect(css).toContain('::-webkit-search-cancel-button');
    expect(css).toContain('display: none');
  });

  it('menggunakan komponen Calendar reusable pada halaman Laporan dan Riwayat tanpa input date bawaan', () => {
    for (const file of [
      'src/features/reports/ReportsPage.tsx',
      'src/features/transactions/TransactionsPage.tsx',
    ]) {
      const src = readProjectFile(file);
      expect(src, `${file} harus memakai <Calendar`).toContain('<Calendar');
      expect(src, `${file} tidak boleh lagi memakai type="date"`).not.toContain('type="date"');
    }
  });

  it('memindahkan style Select ke controls/select dan memecah controls per komponen sambil tetap digabung ke u', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'src/styles/controls.ts'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'src/styles/controls/index.ts'))).toBe(true);

    const expectedModules = [
      'alert.ts',
      'badge.ts',
      'button.ts',
      'calendar.ts',
      'card.ts',
      'checkbox.ts',
      'input.ts',
      'join.ts',
      'loading.ts',
      'menu.ts',
      'modal.ts',
      'select.ts',
      'table.ts',
      'tabs.ts',
      'toast.ts',
      'toggle.ts',
    ];
    for (const mod of expectedModules) {
      expect(
        fs.existsSync(path.join(ROOT_DIR, 'src/styles/controls', mod)),
        `src/styles/controls/${mod} harus tersedia`,
      ).toBe(true);
    }

    // Select.tsx tidak lagi mendefinisikan stylex.create inline
    const selectSrc = readProjectFile('src/components/ui/Select.tsx');
    expect(selectSrc).not.toContain('stylex.create(');
    expect(selectSrc).toContain('u.select_trigger');
    expect(selectSrc).toContain('u.select_menu');

    // Token kontrol baru tersedia langsung melalui utilitas u
    expect(u.select_trigger).toBeDefined();
    expect(u.select_menu).toBeDefined();
    expect(u.calendar_popover).toBeDefined();
    expect(u.calendar_day_selected).toBeDefined();
  });

  it('mereset inset/margin bawaan [popover] dan mendukung CSS Anchor Positioning deklaratif', () => {
    const css = readProjectFile('src/styles.css');
    expect(css).toContain('[popover][data-popover-menu]');
    expect(css).toContain('inset: auto;');
    expect(css).toContain('position-anchor: var(--anchor-name);');
    expect(css).toContain('position-try-fallbacks: flip-block');
  });
});
