import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function readFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Adaptive System Splash Screen & PWA Boot Metadata', () => {
  it('AppSplashScreen memakai token semantik StyleX, mematuhi reduced-motion, dan tidak mengunci warna hex statis', () => {
    const code = readFile('src/components/ui/AppSplashScreen.tsx');
    const loadingStyles = readFile('src/styles/controls/loading.ts');
    const splashStyles = loadingStyles.split('const splashProgressSlide')[1] ?? '';

    expect(code).toContain('splashScreenStyles');
    expect(loadingStyles).toContain('from "../tokens.stylex"');
    expect(splashStyles).toContain('colors.base200');
    expect(splashStyles).toContain('colors.base300');
    expect(splashStyles).toContain('colors.baseContent');
    expect(splashStyles).toContain('colors.primary');
    expect(splashStyles).toContain('colors.primaryContent');
    expect(splashStyles).toContain('colors.success');
    expect(code).toContain("appName = 'POS Kasir Offline'");
    expect(code).toContain('role="status"');
    expect(code).toContain('aria-live="polite"');
    expect(code).toContain('u.sr_only');
    expect(splashStyles).toContain('@media (prefers-reduced-motion: no-preference)');
    expect(splashStyles).toContain('safe-area-inset-top');
    expect(splashStyles).toContain('safe-area-inset-bottom');

    // Tidak ada warna hex hardcoded di komponen maupun gaya splash
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(splashStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // Tidak memakai shorthand border di StyleX
    expect(code).not.toMatch(/\bborder\s*:/);
    expect(splashStyles).not.toMatch(/\bborder\s*:/);

    const uiBarrel = readFile('src/components/ui/index.ts');
    expect(uiBarrel).toContain("export { AppSplashScreen, type AppSplashScreenProps } from './AppSplashScreen'");
  });

  it('seluruh titik boot layar penuh memakai AppSplashScreen secara seragam', () => {
    const rootRoute = readFile('src/routes/__root.tsx');
    const workspaceShell = readFile('src/components/layout/WorkspaceShell.tsx');
    const loginRoute = readFile('src/routes/login.tsx');

    expect(rootRoute).toContain('<AppSplashScreen');
    expect(workspaceShell).toContain('<AppSplashScreen');
    expect(loginRoute).toContain('<AppSplashScreen');
  });

  it('head dokumen menyertakan color-scheme adaptif, theme-color terang/gelap, dan iOS apple-touch-startup-image', () => {
    const rootRoute = readFile('src/routes/__root.tsx');

    expect(rootRoute).toContain("name: 'color-scheme'");
    expect(rootRoute).toContain("content: 'light dark'");
    expect(rootRoute).toContain("media: '(prefers-color-scheme: light)'");
    expect(rootRoute).toContain("content: '#f9fafb'");
    expect(rootRoute).toContain("media: '(prefers-color-scheme: dark)'");
    expect(rootRoute).toContain("content: '#0f131a'");
    expect(rootRoute).toContain("name: 'apple-mobile-web-app-status-bar-style'");
    expect(rootRoute).toContain("content: 'black-translucent'");
    expect(rootRoute).toContain("rel: 'apple-touch-startup-image'");
    expect(rootRoute).toContain("href: '/icons/splash-light.png'");
    expect(rootRoute).toContain("href: '/icons/splash-dark.png'");
  });

  it('aset PNG splash terang & gelap valid, manifest selaras, dan service worker meng-precache aset splash', () => {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    for (const filename of ['splash-light.png', 'splash-dark.png']) {
      const filePath = path.join(PUBLIC_DIR, 'icons', filename);
      expect(fs.existsSync(filePath)).toBe(true);
      const buf = fs.readFileSync(filePath);
      expect(buf.length).toBeGreaterThan(1000);
      expect(buf.subarray(0, 8).equals(pngSignature)).toBe(true);
    }

    const manifest = JSON.parse(
      fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf-8'),
    ) as {
      background_color: string;
      theme_color: string;
    };

    expect(manifest.background_color).toBe('#f9fafb');
    expect(manifest.theme_color).toBe('#f9fafb');

    const swCode = readFile('public/sw.js');
    expect(swCode).toContain("'/icons/splash-light.png'");
    expect(swCode).toContain("'/icons/splash-dark.png'");
    expect(swCode).toContain('<meta name="color-scheme" content="light dark">');
  });

  it('komponen AppSplashScreen tetap murni presentasional tanpa akses DB/Supabase langsung', () => {
    const code = fs.readFileSync(
      path.join(SRC_DIR, 'components/ui/AppSplashScreen.tsx'),
      'utf-8',
    );
    expect(code).not.toContain('@/lib/db');
    expect(code).not.toContain('supabase');
    expect(code).not.toContain('useLiveQuery');
  });
});
