import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Tata letak Alert responsif dan alur kartu pembaruan aplikasi', () => {
  it('menggunakan flex responsif pada alertStyles dan Alert agar tombol rapi di mobile & desktop', () => {
    const alertStyleSrc = readProjectFile('src/styles/controls/alert.ts');
    expect(alertStyleSrc).not.toContain('gridAutoFlow: "column"');
    expect(alertStyleSrc).toContain('display: "flex"');
    expect(alertStyleSrc).toContain('justifyContent: "space-between"');
    expect(alertStyleSrc).toContain('default: "column"');
    expect(alertStyleSrc).toContain('"@media (min-width: 40rem)": "row"');

    expect(alertStyleSrc).toContain('flexWrap: "wrap"');

    const alertSrc = readProjectFile('src/components/ui/Alert.tsx');
    expect(alertSrc).not.toContain('u.items_start');
    expect(alertSrc).toContain('alertLayoutStyles.contentGroup');
    expect(alertSrc).toContain('alertLayoutStyles.actions');
  });

  it('menyediakan state swUpdating, swUpdateDismissed, dan dismissSwUpdate dengan penjaga klik ganda di AppRuntimeProvider', () => {
    const providerSrc = readProjectFile('src/components/layout/AppRuntimeProvider.tsx');
    expect(providerSrc).toContain('swUpdating: boolean;');
    expect(providerSrc).toContain('swUpdateDismissed: boolean;');
    expect(providerSrc).toContain('dismissSwUpdate: () => void;');
    expect(providerSrc).toContain('swUpdatingRef.current = false;');
    expect(providerSrc).toContain('if (swUpdatingRef.current) return;');
    expect(providerSrc).toContain('setSwUpdateDismissed(false);');
    expect(providerSrc).toContain('setSwUpdateDismissed(true);');
  });

  it('menyembunyikan banner atas saat Nanti Saja ditekan dan tetap menampilkan tombol loading di banner maupun modal Status Offline', () => {
    const shellSrc = readProjectFile('src/components/layout/WorkspaceShell.tsx');
    expect(shellSrc).toContain('if (applySwUpdate && !swUpdateDismissed)');
    expect(shellSrc).toContain('Nanti Saja');
    expect(shellSrc).toContain('dismissSwUpdate');
    expect(shellSrc).toContain('loading={swUpdating}');
    expect(shellSrc).toContain("swUpdating ? 'Memperbarui...' : 'Perbarui Sekarang'");
    expect(shellSrc).toContain('swUpdating={swUpdating}');

    const modalSrc = readProjectFile('src/features/pos/OfflineQueueModal.tsx');
    expect(modalSrc).toContain('swUpdating?: boolean;');
    expect(modalSrc).toContain('{applySwUpdate && (');
    expect(modalSrc).toContain('loading={swUpdating}');
    expect(modalSrc).toContain("swUpdating ? 'Memperbarui...' : 'Perbarui Sekarang'");
  });
});
