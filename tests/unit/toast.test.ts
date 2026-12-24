import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Toast close button & consistent width layout', () => {
  it('menggunakan grid 3 kolom terkunci (auto minmax(0, 1fr) auto) dengan perataan atas dan lebar konsisten', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/Toast.tsx'),
      'utf8',
    );
    expect(source).toContain("width: 'min(calc(100vw - 2rem), 24rem)'");
    expect(source).toContain("gridTemplateColumns: 'auto minmax(0, 1fr) auto'");
    expect(source).toContain("alignItems: 'start'");
    expect(source).toContain("justifySelf: 'end'");
    expect(source).toContain("alignSelf: 'start'");
    expect(source).toContain('label="Tutup notifikasi"');
    expect(source).not.toContain('u.sm_w_auto');
  });
});
