import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readUiFile(filename: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui', filename), 'utf-8');
}

describe('daisyUI validator & grow pada komponen input reusable', () => {
  it('menerapkan kelas grow pada SearchInput dan PasswordInput dengan ikon serta toggle lihat/sembunyikan', () => {
    const searchSrc = readUiFile('SearchInput.tsx');
    expect(searchSrc).toContain('className={`input');
    expect(searchSrc).toContain('type="search"');
    expect(searchSrc).toContain('className="grow min-w-0"');

    const passwordSrc = readUiFile('PasswordInput.tsx');
    expect(passwordSrc).toContain('KeyRound');
    expect(passwordSrc).toContain('EyeOff');
    expect(passwordSrc).toContain('Eye');
    expect(passwordSrc).toContain('validator');
    expect(passwordSrc).toContain('validator-hint hidden');
    expect(passwordSrc).toContain('grow min-w-0');
    expect(passwordSrc).toContain("type={visible ? 'text' : 'password'}");
  });

  it('menerapkan kelas validator, validator-hint hidden, dan tampilan error Zod eksplisit pada TextInput, NumberInput, PasswordInput, dan Select', () => {
    for (const file of ['TextInput.tsx', 'NumberInput.tsx', 'PasswordInput.tsx', 'Select.tsx']) {
      const src = readUiFile(file);
      expect(src, `${file} harus memakai kelas validator`).toContain('validator');
      expect(src, `${file} harus memakai validator-hint hidden`).toContain('validator-hint hidden');
      expect(src, `${file} harus mengikat aria-invalid untuk error Zod`).toContain('aria-invalid');
      expect(src, `${file} harus menampilkan pesan error Zod eksplisit`).toContain(
        'text-xs text-error',
      );
    }

    const numberSrc = readUiFile('NumberInput.tsx');
    expect(numberSrc).toContain('grow min-w-0');
  });

  it('mengekspor PasswordInput di barrel UI dan memakainya pada AdminPinModal serta RefundModal', () => {
    const barrel = readUiFile('index.ts');
    expect(barrel).toContain('PasswordInput');

    const adminPinSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/AdminPinModal.tsx'),
      'utf-8',
    );
    expect(adminPinSrc).toContain('<PasswordInput');
    expect(adminPinSrc).not.toContain('type="password"');

    const refundSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/transactions/RefundModal.tsx'),
      'utf-8',
    );
    expect(refundSrc).toContain('<PasswordInput');
    expect(refundSrc).not.toContain('type="password"');
  });
});
