export const MIN_BACKUP_PASSWORD_LENGTH = 8;

export type PasswordStrengthLevel = 'empty' | 'weak' | 'fair' | 'good' | 'strong';

export type PasswordRequirementId = 'minLength' | 'mixedCase' | 'number' | 'symbolOrLong';

export interface PasswordRequirementRule {
  id: PasswordRequirementId;
  label: string;
  required: boolean;
  met: boolean;
}

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  rules: PasswordRequirementRule[];
  meetsRequired: boolean;
}

/**
 * Mengevaluasi kekuatan dan daftar syarat kata sandi secara murni (tanpa UI).
 * Syarat wajib mengikuti standar enkripsi cadangan (minimal 8 karakter),
 * sedangkan variasi huruf, angka, dan simbol/panjang >= 12 menaikkan skor meter.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= MIN_BACKUP_PASSWORD_LENGTH;
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbolOrLong = /[^A-Za-z0-9]/.test(password) || password.length >= 12;

  const rules: PasswordRequirementRule[] = [
    {
      id: 'minLength',
      label: `Minimal ${MIN_BACKUP_PASSWORD_LENGTH} karakter`,
      required: true,
      met: hasMinLength,
    },
    {
      id: 'mixedCase',
      label: 'Kombinasi huruf besar & kecil (A–Z, a–z)',
      required: false,
      met: hasMixedCase,
    },
    {
      id: 'number',
      label: 'Mengandung angka (0–9)',
      required: false,
      met: hasNumber,
    },
    {
      id: 'symbolOrLong',
      label: 'Mengandung simbol atau minimal 12 karakter',
      required: false,
      met: hasSymbolOrLong,
    },
  ];

  if (password.length === 0) {
    return {
      level: 'empty',
      score: 0,
      label: 'Belum diisi',
      rules,
      meetsRequired: false,
    };
  }

  if (!hasMinLength) {
    return {
      level: 'weak',
      score: 1,
      label: 'Lemah',
      rules,
      meetsRequired: false,
    };
  }

  const extraMetCount = Number(hasMixedCase) + Number(hasNumber) + Number(hasSymbolOrLong);
  const score = (1 + extraMetCount) as 1 | 2 | 3 | 4;

  switch (score) {
    case 1:
      return { level: 'weak', score: 1, label: 'Lemah', rules, meetsRequired: true };
    case 2:
      return { level: 'fair', score: 2, label: 'Cukup', rules, meetsRequired: true };
    case 3:
      return { level: 'good', score: 3, label: 'Baik', rules, meetsRequired: true };
    case 4:
      return { level: 'strong', score: 4, label: 'Kuat', rules, meetsRequired: true };
  }
}
