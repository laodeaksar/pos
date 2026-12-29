import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rootDir = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

describe('Konvensi penulisan properti StyleX (global longhand vs lokal ringkas)', () => {
  it('utilitas warna bingkai global di surfaces.ts dan controls/misc.ts seragam memakai longhand 4 sisi', () => {
    const miscSrc = readSrc('src/styles/controls/misc.ts');
    const surfacesSrc = readSrc('src/styles/surfaces.ts');

    expect(miscSrc).not.toMatch(/\bborderColor\s*:/);
    expect(surfacesSrc).not.toMatch(/\bborderColor\s*:/);
    expect(miscSrc).toContain('borderTopColor: `${colors.error}`');
    expect(miscSrc).toContain('borderLeftColor: `${colors.error}`');
  });

  it('override lokal di atas kontrol ber-longhand (Button/Alert) tetap menjaga longhand agar menang spesifisitas', () => {
    const actionMenuSrc = readSrc('src/components/ui/ActionMenu.tsx');
    const ghostSelectSrc = readSrc('src/components/ui/GhostPopoverSelect.tsx');
    const suppliersTabSrc = readSrc('src/features/settings/SuppliersTab.tsx');
    const appShellSrc = readSrc('src/components/layout/AppShell.tsx');

    // ActionMenu triggerOpen menimpa u.btn yang memakai borderTopColor..borderLeftColor
    expect(actionMenuSrc).toMatch(/triggerOpen:\s*\{\s*borderTopColor:\s*colors\.primary/);
    // GhostPopoverSelect trigger menimpa u.btn yang memakai paddingLeft/paddingRight
    expect(ghostSelectSrc).toMatch(/trigger:\s*\{\s*paddingLeft:\s*'0\.5rem',\s*paddingRight:\s*'0\.5rem'/);
    // SuppliersTab compactAlert menimpa u.alert yang memakai paddingTop..paddingLeft
    expect(suppliersTabSrc).toMatch(/compactAlert:\s*\{\s*paddingTop:\s*'0\.5rem'/);
    // AppShell desktopMenuBtnOpen menimpa Button (border*Color & border*Radius)
    expect(appShellSrc).toMatch(/desktopMenuBtnOpen:\s*\{\s*borderTopColor:\s*colors\.primary/);
  });

  it('gaya lokal berdiri sendiri memakai bentuk ringkas borderColor dan paddingBlock/paddingInline/marginInline', () => {
    const productCardSrc = readSrc('src/features/pos/ProductCard.tsx');
    const bundleCardSrc = readSrc('src/features/pos/BundleCard.tsx');
    const loginPageSrc = readSrc('src/features/auth/LoginPage.tsx');
    const paymentModalSrc = readSrc('src/features/pos/PaymentModal.tsx');
    const bundleManagerSrc = readSrc('src/features/products/BundleManagerModal.tsx');
    const dataTableSrc = readSrc('src/components/ui/DataTable.tsx');
    const designSystemSrc = readSrc('src/features/design-system/DesignSystemPage.tsx');

    for (const src of [
      productCardSrc,
      bundleCardSrc,
      loginPageSrc,
      paymentModalSrc,
      bundleManagerSrc,
    ]) {
      expect(src).toContain('borderColor:');
      expect(src).not.toContain('borderTopColor:');
    }

    expect(dataTableSrc).toContain('paddingBlock:');
    expect(dataTableSrc).toContain('paddingInline:');
    expect(designSystemSrc).toContain("marginInline: 'auto'");
    expect(designSystemSrc).toContain("paddingInline: '1rem'");
  });
});
