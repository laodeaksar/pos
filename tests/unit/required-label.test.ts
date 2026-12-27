import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

function listSourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe('prop required tunggal dan label tanpa kata opsional', () => {
  it('tidak menyisakan prop requiredMark di seluruh src', () => {
    for (const file of listSourceFiles(path.join(ROOT_DIR, 'src'))) {
      const src = fs.readFileSync(file, 'utf-8');
      expect(src, `${path.relative(ROOT_DIR, file)} tidak boleh memakai requiredMark`).not.toContain(
        'requiredMark',
      );
    }
  });

  it('satu prop required memberi tanda bintang dan aria-required di komponen input', () => {
    for (const file of [
      'src/components/ui/TextInput.tsx',
      'src/components/ui/NumberInput.tsx',
      'src/components/ui/PasswordInput.tsx',
      'src/components/ui/Select.tsx',
    ]) {
      const src = readProjectFile(file);
      expect(src, `${file} harus menampilkan bintang dari prop required`).toContain('{required &&');
      expect(src, `${file} harus meneruskan aria-required`).toContain('aria-required');
    }
    for (const file of [
      'src/components/ui/TextInput.tsx',
      'src/components/ui/NumberInput.tsx',
      'src/components/ui/PasswordInput.tsx',
    ]) {
      expect(readProjectFile(file), `${file} harus meneruskan atribut required`).toContain(
        'required={required}',
      );
    }
  });

  it('tidak ada label yang menulis kata (Opsional)/(opsional)', () => {
    for (const file of listSourceFiles(path.join(ROOT_DIR, 'src'))) {
      const src = fs.readFileSync(file, 'utf-8');
      expect(
        /label="[^"]*\([Oo]psional\)"/.test(src),
        `${path.relative(ROOT_DIR, file)} labelnya tidak boleh memuat kata opsional`,
      ).toBe(false);
    }
  });
});
