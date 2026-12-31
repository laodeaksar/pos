import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Toast close button & consistent width layout', () => {
  it('menggunakan grid 3 kolom terkunci (auto minmax(0, 1fr) auto) dengan perataan atas dan lebar konsisten', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/Toast.tsx'),
      'utf8',
    );
    const toastStylesSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/styles/controls/toast.ts'),
      'utf8',
    );
    expect(source).toContain('toastLayoutStyles.container');
    expect(source).toContain('toastLayoutStyles.item');
    expect(toastStylesSource).toContain('width: "clamp(16rem, calc(100vw - 2rem), 22rem)"');
    expect(toastStylesSource).toContain('gridTemplateColumns: "auto minmax(0, 1fr) auto"');
    expect(toastStylesSource).toContain('alignItems: "start"');
    expect(toastStylesSource).toContain('justifySelf: "end"');
    expect(toastStylesSource).toContain('alignSelf: "start"');
    expect(source).toContain('label="Tutup notifikasi"');
    expect(source).not.toContain('u.sm_w_auto');
  });

  it('toast mobile naik ke atas pill keranjang saat keranjang terisi', () => {
    const cartSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/pos/CashierMobileCart.tsx'),
      'utf8',
    );
    const globalCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');
    expect(cartSource).toContain('data-mobile-cart-bar="true"');
    expect(globalCss).toContain(
      'body:has([data-mobile-cart-bar="true"]) [data-toast-list="true"]',
    );
    expect(globalCss).toContain(
      'bottom: calc(max(0.75rem, env(safe-area-inset-bottom)) + 8rem);',
    );
  });
});
