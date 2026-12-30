import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function readProjectFile(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), 'utf8');
}

describe('struktur folder src/features selaras dengan src/routes dan modul pecahan tetap ringkas', () => {
  it('setiap rute di src/routes/_app/* dan login.tsx mengimpor dari folder fitur domain masing-masing (1-ke-1)', () => {
    const expectedRouteFeatureMap: Array<[string, string]> = [
      ['src/routes/_app/kasir.tsx', '@/features/pos/'],
      ['src/routes/_app/produk.tsx', '@/features/products/'],
      ['src/routes/_app/riwayat.tsx', '@/features/transactions/'],
      ['src/routes/_app/laporan.tsx', '@/features/reports/'],
      ['src/routes/_app/utang.tsx', '@/features/customer-credit/'],
      ['src/routes/_app/akuntansi.tsx', '@/features/accounting/'],
      ['src/routes/_app/member.tsx', '@/features/members/'],
      ['src/routes/_app/supplier.tsx', '@/features/suppliers/'],
      ['src/routes/_app/pengaturan.tsx', '@/features/settings/'],
      ['src/routes/design-system.tsx', '@/features/design-system/'],
      ['src/routes/login.tsx', '@/features/auth/'],
    ];

    for (const [routeFile, expectedPrefix] of expectedRouteFeatureMap) {
      const src = readProjectFile(routeFile);
      expect(src, `${routeFile} harus mengimpor dari ${expectedPrefix}`).toContain(expectedPrefix);
    }
  });

  it('FeatureRouteGuard berada di src/components/layout/ dan dipakai oleh seluruh halaman fitur ber-guard', () => {
    expect(existsSync(resolve(process.cwd(), 'src/components/layout/FeatureRouteGuard.tsx'))).toBe(
      true,
    );
    expect(existsSync(resolve(process.cwd(), 'src/features/reports/FeatureRouteGuard.tsx'))).toBe(
      false,
    );

    for (const guardedPage of [
      'src/features/customer-credit/CustomerCreditPage.tsx',
      'src/features/accounting/AccountingPage.tsx',
      'src/features/members/MembersPage.tsx',
      'src/features/suppliers/SuppliersPage.tsx',
    ]) {
      const src = readProjectFile(guardedPage);
      expect(src, `${guardedPage} harus memakai FeatureRouteGuard dari components/layout`).toContain(
        '@/components/layout/FeatureRouteGuard',
      );
    }
  });

  it('seluruh folder fitur di src/features/* tetap datar tanpa sub-folder bersarang', () => {
    const featuresRoot = resolve(process.cwd(), 'src/features');
    const featureDirs = readdirSync(featuresRoot, { withFileTypes: true }).filter((entry) =>
      entry.isDirectory(),
    );

    expect(featureDirs.map((d) => d.name).sort()).toEqual([
      'accounting',
      'auth',
      'customer-credit',
      'design-system',
      'members',
      'pos',
      'products',
      'reports',
      'settings',
      'suppliers',
      'sync',
      'transactions',
    ]);

    for (const dir of featureDirs) {
      const nestedDirs = readdirSync(resolve(featuresRoot, dir.name), {
        withFileTypes: true,
      }).filter((entry) => entry.isDirectory());
      expect(nestedDirs.map((d) => d.name), `src/features/${dir.name} harus datar`).toEqual([]);
    }
  });

  it('keenam file besar yang dipecah berada di bawah batas 600 baris', () => {
    const refactoredFiles = [
      'src/features/suppliers/SuppliersTab.tsx',
      'src/features/settings/BackupRestoreSection.tsx',
      'src/features/pos/useCashierController.tsx',
      'src/features/members/MembersTab.tsx',
      'src/features/accounting/AccountingTab.tsx',
      'src/features/products/ProductsPage.tsx',
    ];

    for (const filePath of refactoredFiles) {
      const lineCount = readProjectFile(filePath).split('\n').length;
      expect(lineCount, `${filePath} (${lineCount} baris) melebihi 600 baris`).toBeLessThan(600);
    }
  });
});
