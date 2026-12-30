import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createConfirmController,
  type ConfirmOptions,
} from '@/components/ui/ConfirmProvider';
import {
  computeBodyScrollAdjustment,
  computeModalViewportMetrics,
  getModalBoxStyles,
  getModalDialogStyles,
} from '@/components/ui/Modal';
import { u } from '@/styles/utilities';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

describe('Modal placement & ConfirmProvider / useConfirm', () => {
  it('merender kelas modal responsif untuk modal umum dan modal-middle untuk dialog terpusat', () => {
    expect(getModalDialogStyles('responsive')).toEqual([
      u.modal,
      u.modal_bottom,
      u.sm_modal_middle,
      u.combo_modal_bottom_middle,
    ]);
    expect(getModalDialogStyles('center')).toEqual([u.modal, u.modal_middle]);
    expect(getModalDialogStyles('center')).not.toContain(u.modal_bottom);

    const centeredBox = getModalBoxStyles('center', 'sm') as unknown[];
    expect(centeredBox).toContain(u.rounded_2xl);
    expect(centeredBox.flat()).toContain(u.max_w_sm);
    expect(centeredBox).toContain(u.w_calc_100vw_2rem);
    expect(centeredBox).not.toContain(u.rounded_t_2xl);
  });

  it('mengembalikan true saat pengguna menyetujui konfirmasi dan false saat batal/backdrop/Esc', async () => {
    const state: { active: ConfirmOptions | null } = { active: null };
    const controller = createConfirmController((next) => {
      state.active = next;
    });

    const p1 = controller.request({
      title: 'Hapus Produk?',
      confirmLabel: 'Hapus Produk',
    });
    expect(state.active?.title).toBe('Hapus Produk?');

    controller.settle(true);
    expect(await p1).toBe(true);
    expect(state.active).toBeNull();

    // Pembatalan (tombol Batal, klik backdrop, atau Esc)
    const p2 = controller.request({
      title: 'Batalkan Transaksi Ini?',
    });
    expect(state.active?.title).toBe('Batalkan Transaksi Ini?');

    controller.settle(false);
    // Pemanggilan settle berulang tidak menyebabkan galat
    controller.settle(true);
    expect(await p2).toBe(false);
    expect(state.active).toBeNull();
  });

  it('mengantrekan permintaan konfirmasi beruntun secara FIFO dan membatalkan sisa saat dispose', async () => {
    const history: Array<string | null> = [];
    const controller = createConfirmController((next) => {
      history.push(next?.title ?? null);
    });

    const first = controller.request({ title: 'Konfirmasi 1' });
    const second = controller.request({ title: 'Konfirmasi 2' });
    const third = controller.request({ title: 'Konfirmasi 3' });

    expect(history).toEqual(['Konfirmasi 1']);

    controller.settle(true);
    expect(await first).toBe(true);
    expect(history).toEqual(['Konfirmasi 1', 'Konfirmasi 2']);

    // Unmount/dispose menyelesaikan sisa antrean dengan false
    controller.dispose();
    expect(await second).toBe(false);
    expect(await third).toBe(false);
    expect(history[history.length - 1]).toBeNull();
  });

  it('mengganti ConfirmModal sepenuhnya dengan ConfirmProvider + useConfirm terpusat', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'src/components/ui/ConfirmModal.tsx'))).toBe(false);

    const barrel = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/index.ts'), 'utf-8');
    expect(barrel).toContain('ConfirmProvider');
    expect(barrel).toContain('useConfirm');
    expect(barrel).not.toContain('ConfirmModal');

    const providerSource = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/ConfirmProvider.tsx'),
      'utf-8',
    );
    expect(providerSource).toContain('placement="center"');
  });

  it('menjaga posisi Modal stabil: tanpa auto-fokus input, tanpa scrollIntoView, dan tinggi adaptif keyboard bebas jitter', () => {
    // Desktop: tidak mengubah paddingBottom / maxHeight
    expect(
      computeModalViewportMetrics({
        windowInnerWidth: 1024,
        windowInnerHeight: 768,
        visualViewportHeight: 768,
      }),
    ).toEqual({ keyboardInset: 0, maxBoxHeight: null });

    // Seluler tanpa keyboard: biarkan CSS bawaan agar modal tidak bergeser saat dibuka
    expect(
      computeModalViewportMetrics({
        windowInnerWidth: 390,
        windowInnerHeight: 844,
        visualViewportHeight: 820,
      }),
    ).toEqual({ keyboardInset: 0, maxBoxHeight: null });

    // Seluler dengan keyboard aktif: hitung inset & maxBoxHeight dengan aman
    expect(
      computeModalViewportMetrics({
        windowInnerWidth: 390,
        windowInnerHeight: 844,
        visualViewportHeight: 520,
      }),
    ).toEqual({ keyboardInset: 324, maxBoxHeight: 508 });

    // Penyesuaian gulir hanya saat input benar-benar terpotong di luar badan modal
    expect(
      computeBodyScrollAdjustment({
        bodyTop: 120,
        bodyBottom: 420,
        targetTop: 180,
        targetBottom: 224,
      }),
    ).toBe(0);
    expect(
      computeBodyScrollAdjustment({
        bodyTop: 120,
        bodyBottom: 420,
        targetTop: 100,
        targetBottom: 144,
      }),
    ).toBe(-32);
    expect(
      computeBodyScrollAdjustment({
        bodyTop: 120,
        bodyBottom: 420,
        targetTop: 400,
        targetBottom: 444,
      }),
    ).toBe(36);

    const modalSource = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/Modal.tsx'),
      'utf-8',
    );
    expect(modalSource).not.toContain('scrollIntoView');
    expect(modalSource).not.toContain("vv.addEventListener('scroll'");
    expect(modalSource).not.toContain('input:not([disabled])');
    expect(modalSource).toContain('tabIndex={-1}');
  });

  it('memastikan seluruh footer Modal 1 baris rata kanan (flex_nowrap) dan maksimal 2 tombol ringkas', () => {
    const modalSource = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/Modal.tsx'),
      'utf-8',
    );
    const footerBlock = modalSource.slice(
      modalSource.indexOf('{footer && ('),
      modalSource.indexOf('{footer && (') + 450,
    );
    expect(footerBlock).toContain('u.flex_nowrap');
    expect(footerBlock).toContain('u.justify_end');
    expect(footerBlock).not.toContain('u.flex_wrap');

    const formModalSource = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/FormModal.tsx'),
      'utf-8',
    );
    expect(formModalSource).not.toContain('extraFooterActions');

    const modalFilesWithFooters: Array<[string, number]> = [
      ['src/components/ui/FormModal.tsx', 2],
      ['src/components/ui/ConfirmProvider.tsx', 2],
      ['src/components/layout/PWAInstallButton.tsx', 2],
      ['src/features/pos/OfflineQueueModal.tsx', 2],
      ['src/features/pos/ReceiptModal.tsx', 2],
      // Keranjang mobile: 3 tombol ringkas (Kosongkan + Tahan + Bayar) atas keputusan owner 2026-12-25.
      ['src/features/pos/CashierMobileCart.tsx', 3],
      ['src/features/sync/ConflictResolutionModal.tsx', 2],
      ['src/features/products/StockHistoryModal.tsx', 2],
      ['src/features/products/CategoryManagerModal.tsx', 2],
      // Modal detail memakai footer bawaan Modal 1 baris dengan tombol Tutup seragam & label ringkas
      // atas keputusan owner 2026-12-30 (tanpa DetailFooter).
      ['src/features/transactions/TransactionDetailModal.tsx', 3],
      ['src/features/customer-credit/CustomerCreditDetailModal.tsx', 3],
      ['src/features/members/MemberDetailModal.tsx', 3],
      ['src/features/suppliers/SupplierDetailModal.tsx', 4],
      ['src/features/suppliers/SupplierPurchaseDetailModal.tsx', 2],
    ];

    for (const [rel, maxButtons] of modalFilesWithFooters) {
      const src = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf-8');
      const footerIdx = src.indexOf('footer={');
      expect(footerIdx, `${rel} harus memiliki footer={`).toBeGreaterThan(-1);
      // Ambil blok hingga penutup prop footer (baris `>` pembuka children Modal)
      const afterFooter = src.slice(footerIdx);
      const endMatch = afterFooter.match(/\n\s*\}\n\s*>/);
      const footerSnippet = endMatch ? afterFooter.slice(0, endMatch.index) : afterFooter.slice(0, 700);
      const buttonCount = footerSnippet.match(/<Button\b/g)?.length ?? 0;
      expect(buttonCount, `${rel} footer maksimal ${maxButtons} tombol`).toBeGreaterThanOrEqual(1);
      expect(buttonCount, `${rel} footer maksimal ${maxButtons} tombol`).toBeLessThanOrEqual(
        maxButtons,
      );
    }

    const txDetailSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/transactions/TransactionDetailModal.tsx'),
      'utf-8',
    );
    const txFooter = txDetailSrc.slice(
      txDetailSrc.indexOf('footer={'),
      txDetailSrc.indexOf('>\n      <div data-sx="space-y-4">'),
    );
    expect(txFooter).toContain('Tutup');
  });
});
