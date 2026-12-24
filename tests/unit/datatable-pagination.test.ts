import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPageSizeOptions } from '@/components/ui/DataTable';

describe('DataTable compact mobile pagination', () => {
  it('menggabungkan pageSize awal kustom ke opsi ukuran halaman secara unik dan terurut', () => {
    expect(buildPageSizeOptions(5)).toEqual([5, 10, 25, 50]);
    expect(buildPageSizeOptions(15)).toEqual([10, 15, 25, 50]);
    expect(buildPageSizeOptions(10)).toEqual([10, 25, 50]);
    expect(buildPageSizeOptions(undefined)).toEqual([10, 25, 50]);
    expect(buildPageSizeOptions(0)).toEqual([10, 25, 50]);
    expect(buildPageSizeOptions(Number.POSITIVE_INFINITY)).toEqual([10, 25, 50]);
  });

  it('menyediakan tata letak dua baris rapat dan menyembunyikan label teks Baris di mobile', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/DataTable.tsx'),
      'utf8',
    );
    expect(source).toContain('summaryGroup');
    expect(source).toContain('desktopOnlyInline');
    expect(source).toContain('mobileOnlyInline');
    expect(source).toContain('aria-label="Jumlah baris per halaman"');
    expect(source).toContain('Hal. ');
    expect(source).toContain('iconOnlyOnMobile');
  });
});
