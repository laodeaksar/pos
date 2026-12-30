import * as stylex from '@stylexjs/stylex';
export const colors = stylex.defineVars({
  base100: 'light-dark(oklch(100% 0 0), oklch(22% 0.015 257))',
  base200: 'light-dark(oklch(98.5% 0.002 247), oklch(17% 0.015 257))',
  base300: 'light-dark(oklch(93% 0.006 250), oklch(29% 0.02 257))',
  baseContent: 'light-dark(oklch(27% 0.03 257), oklch(92% 0.01 257))',
  primary: 'light-dark(oklch(54% 0.21 262), oklch(68% 0.19 262))',
  // Teks di atas primary gelap (#5492FF) gelap agar lolos AA 5,45:1.
  primaryContent: 'light-dark(oklch(98% 0.01 262), #0B1F3A)',
  secondary: 'light-dark(oklch(55% 0.03 257), oklch(70% 0.03 257))',
  secondaryContent: 'oklch(98% 0.005 257)',
  accent: 'light-dark(oklch(62% 0.17 255), oklch(74% 0.16 255))',
  accentContent: 'light-dark(oklch(98% 0.01 255), oklch(15% 0.04 255))',
  neutral: 'light-dark(oklch(37% 0.03 257), oklch(45% 0.03 257))',
  neutralContent: 'light-dark(oklch(98% 0.005 257), oklch(95% 0.005 257))',
  info: 'light-dark(oklch(62% 0.19 245), oklch(72% 0.16 245))',
  infoContent: 'light-dark(oklch(98% 0.01 245), oklch(18% 0.03 245))',
  success: 'light-dark(oklch(64% 0.17 155), oklch(72% 0.16 155))',
  successContent: 'light-dark(oklch(98% 0.02 155), oklch(18% 0.04 155))',
  warning: 'light-dark(oklch(80% 0.16 80), oklch(82% 0.16 80))',
  warningContent: 'light-dark(oklch(28% 0.07 80), oklch(22% 0.07 80))',
  error: 'light-dark(oklch(60% 0.22 25), oklch(70% 0.2 25))',
  errorContent: 'oklch(98% 0.01 25)',
  // Varian teks semantik (antislop tahap 2 cara A): hanya warna teks kecil
  // yang digelapkan agar lolos WCAG AA di tema terang; latar pill, ikon
  // latar, dan token semantik di atas tidak berubah. Tema gelap memakai
  // nilai semantik gelap yang sudah lolos.
  warningText: 'light-dark(#B45309, oklch(82% 0.16 80))',
  successText: 'light-dark(#047857, oklch(72% 0.16 155))',
  errorText: 'light-dark(#B91C1C, oklch(70% 0.2 25))',
  infoText: 'light-dark(#0369A1, oklch(72% 0.16 245))',
});
export const radii = stylex.defineVars({ selector: '0.5rem', field: '0.5rem', box: '0.75rem' });
