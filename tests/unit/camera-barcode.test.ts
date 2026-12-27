import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCAN_COOLDOWN_MS,
  RETAIL_BARCODE_FORMATS,
  pickPreferredCameraDevice,
  shouldAcceptBarcodeScan,
} from '@/lib/barcode-scanner';
import { FEATURE_REGISTRY } from '@/lib/feature-flags';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

describe('Barcode Kamera Stabil & Offline-First', () => {
  it('mendaftarkan format barcode retail utama termasuk 1D & QR', () => {
    expect(RETAIL_BARCODE_FORMATS).toContain('ean_13');
    expect(RETAIL_BARCODE_FORMATS).toContain('ean_8');
    expect(RETAIL_BARCODE_FORMATS).toContain('upc_a');
    expect(RETAIL_BARCODE_FORMATS).toContain('code_128');
    expect(RETAIL_BARCODE_FORMATS).toContain('qr_code');
  });

  it('menahan pindai ganda selama jeda cooldown namun langsung menerima kode berbeda', () => {
    const first = { code: '8991001000011', at: 10_000 };

    // Kode kosong ditolak
    expect(shouldAcceptBarcodeScan(null, '   ', 10_000)).toBe(false);
    // Pindai pertama diterima
    expect(shouldAcceptBarcodeScan(null, '8991001000011', 10_000)).toBe(true);
    // Kode identik dalam masa cooldown ditolak
    expect(shouldAcceptBarcodeScan(first, '8991001000011', 10_500)).toBe(false);
    expect(
      shouldAcceptBarcodeScan(first, '8991001000011', 10_000 + DEFAULT_SCAN_COOLDOWN_MS - 1),
    ).toBe(false);
    // Kode berbeda langsung diterima tanpa menunggu cooldown
    expect(shouldAcceptBarcodeScan(first, '8991001000028', 10_200)).toBe(true);
    // Kode identik diterima lagi setelah cooldown lewat
    expect(
      shouldAcceptBarcodeScan(first, '8991001000011', 10_000 + DEFAULT_SCAN_COOLDOWN_MS),
    ).toBe(true);
  });

  it('memilih kamera tersimpan bila masih ada, atau memprioritaskan kamera belakang', () => {
    const devices = [
      { deviceId: 'cam-front', label: 'Front Facing Camera', kind: 'videoinput' as const },
      { deviceId: 'cam-rear', label: 'Back Dual Camera', kind: 'videoinput' as const },
      { deviceId: 'mic-1', label: 'Microphone', kind: 'audioinput' as const },
    ];

    expect(pickPreferredCameraDevice(devices, 'cam-front')).toBe('cam-front');
    expect(pickPreferredCameraDevice(devices, 'tidak-ada')).toBe('cam-rear');
    expect(pickPreferredCameraDevice(devices)).toBe('cam-rear');
    expect(pickPreferredCameraDevice([], null)).toBeUndefined();
  });

  it('mempromosikan camera_barcode menjadi stable dan menyertakan aset .wasm di precache offline', () => {
    const cameraFeature = FEATURE_REGISTRY.find((f) => f.key === 'camera_barcode');
    expect(cameraFeature?.status).toBe('stable');
    expect(cameraFeature?.requiresOnline).toBe(false);

    const scannerSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/lib/barcode-scanner.ts'),
      'utf-8',
    );
    expect(scannerSrc).toContain('barcode-detector/ponyfill');
    expect(scannerSrc).toContain('zxing-wasm/reader/zxing_reader.wasm?url');
    expect(scannerSrc).toContain('prepareZXingModule');

    const modalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/CameraBarcodeModal.tsx'),
      'utf-8',
    );
    expect(modalSrc).toContain('createOfflineBarcodeDetector');
    expect(modalSrc).toContain('playScanFeedback');
    expect(modalSrc).toContain('allowContinuous');
    expect(modalSrc).toContain('Atau ketik barcode manual');
    expect(modalSrc).toContain('Ganti Kamera');
    expect(modalSrc).toContain('Flash');
    expect(modalSrc).toContain('styles.overlayControls');
    expect(modalSrc).toContain('aria-pressed={torchOn}');
    expect(modalSrc).toContain('aria-pressed={soundEnabled}');
    expect(modalSrc.indexOf('styles.overlayControls')).toBeGreaterThan(
      modalSrc.indexOf('styles.viewport'),
    );
    expect(modalSrc.indexOf('styles.overlayControls')).toBeLessThan(
      modalSrc.indexOf('{allowContinuous && ('),
    );

    const viteConfigSrc = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf-8');
    expect(viteConfigSrc).toContain('wasm');

    const swSrc = fs.readFileSync(path.join(ROOT_DIR, 'public/sw.js'), 'utf-8');
    expect(swSrc).toContain('wasm');

    const featuresTabSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/settings/FeaturesTab.tsx'),
      'utf-8',
    );
    // Polish unslop: fitur stabil tidak lagi memakai pill "Stabil".
    expect(featuresTabSrc).toContain("feature.status !== 'stable'");
  });
});
