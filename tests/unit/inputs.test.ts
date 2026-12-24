import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatThousands } from '@/components/ui/NumberInput';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readUiFile(filename: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui', filename), 'utf-8');
}

describe('StyleX validator & grow pada komponen input reusable', () => {
  it('menerapkan kelas grow pada SearchInput dan PasswordInput dengan ikon serta toggle lihat/sembunyikan', () => {
    const searchSrc = readUiFile('SearchInput.tsx');
    expect(searchSrc).toContain('u.input');
    expect(searchSrc).toContain('<search');
    expect(searchSrc).toContain('<form');
    expect(searchSrc).toContain('role="search"');
    expect(searchSrc).toContain('<label htmlFor={inputId}');
    expect(searchSrc).toContain('type="search"');
    // Daftar saran buatan sendiri, bukan <datalist> native (crash Chrome Android)
    expect(searchSrc).not.toContain('<datalist');
    expect(searchSrc).toContain('visibleSuggestions');
    expect(searchSrc).toContain('selectSuggestion');
    expect(searchSrc).toContain('defaultValue={safeValue}');
    expect(searchSrc).toContain('onCompositionStart');
    expect(searchSrc).toContain('onCompositionEnd');
    expect(searchSrc).toContain('startTransition');
    expect(searchSrc).toContain('u.grow');
    expect(searchSrc).toContain('role="listbox"');
    expect(searchSrc).toContain('role="combobox"');

    const passwordSrc = readUiFile('PasswordInput.tsx');
    expect(passwordSrc).toContain('KeyRound');
    expect(passwordSrc).toContain('EyeOff');
    expect(passwordSrc).toContain('Eye');
    expect(passwordSrc).toContain('validator');
    expect(passwordSrc).toContain('validator-hint');
    expect(passwordSrc).toContain('u.grow');
    expect(passwordSrc).toContain("type={pin || visible ? 'text' : 'password'}");
    // PIN bukan type=password agar browser tidak menawarkan rekomendasi sandi.
    expect(passwordSrc).toContain("autoComplete={pin ? 'off' : autoComplete}");
    expect(passwordSrc).toContain('pin-masked');
  });

  it('menerapkan kelas validator, validator-hint hidden, dan tampilan error Zod eksplisit pada TextInput, NumberInput, PasswordInput, dan Select', () => {
    for (const file of ['TextInput.tsx', 'NumberInput.tsx', 'PasswordInput.tsx', 'Select.tsx']) {
      const src = readUiFile(file);
      expect(src, `${file} harus memakai kelas validator`).toContain('validator');
      expect(src, `${file} harus memakai validator-hint`).toContain('validator-hint');
      expect(src, `${file} harus mengikat aria-invalid untuk error Zod`).toContain('aria-invalid');
      expect(src, `${file} harus menampilkan pesan error Zod eksplisit`).toContain('u.text_error');
    }

    const numberSrc = readUiFile('NumberInput.tsx');
    expect(numberSrc).toContain('u.grow');
    expect(numberSrc).toContain('formatThousands(value)');
  });

  it('memformat ribuan NumberInput dengan titik', () => {
    expect(formatThousands('')).toBe('');
    expect(formatThousands(500)).toBe('500');
    expect(formatThousands(1000)).toBe('1.000');
    expect(formatThousands(10000)).toBe('10.000');
    expect(formatThousands(1500000)).toBe('1.500.000');
    expect(formatThousands(-25000)).toBe('-25.000');
  });

  it('mengekspor PasswordInput di barrel UI dan memakainya pada AdminPinPromptModal (dipakai AdminPinModal & RefundModal)', () => {
    const barrel = readUiFile('index.ts');
    expect(barrel).toContain('PasswordInput');

    const promptSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/AdminPinPromptModal.tsx'),
      'utf-8',
    );
    expect(promptSrc).toContain('<PasswordInput');
    expect(promptSrc).not.toContain('type="password"');

    const adminPinSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/AdminPinModal.tsx'),
      'utf-8',
    );
    expect(adminPinSrc).toContain('<AdminPinPromptModal');
    expect(adminPinSrc).not.toContain('type="password"');

    const refundSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/transactions/RefundModal.tsx'),
      'utf-8',
    );
    expect(refundSrc).toContain('<AdminPinPromptModal');
    expect(refundSrc).not.toContain('type="password"');
  });
});
