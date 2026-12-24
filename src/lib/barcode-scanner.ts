/**
 * Mesin pindai barcode kamera offline-first untuk POS Kasir Offline.
 *
 * Strategi hibrida:
 * 1. Memakai BarcodeDetector bawaan browser bila mendukung format retail 1D (EAN-13 & Code 128).
 * 2. Otomatis beralih ke ponyfill `barcode-detector` + `zxing-wasm` dengan berkas `.wasm`
 *    dibundel lokal oleh Vite (`?url`) sehingga berjalan 100% offline di iOS Safari, Firefox,
 *    Android Chrome, maupun desktop tanpa panggilan CDN eksternal.
 */

export const RETAIL_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'qr_code',
] as const;

export type BarcodeDetectorEngine = 'native' | 'wasm';

interface RawDetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<RawDetectedBarcode[]>;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: readonly string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

export interface BarcodeScannerAdapter {
  engine: BarcodeDetectorEngine;
  detect: (source: CanvasImageSource) => Promise<string | null>;
}

export interface LastScanRecord {
  code: string;
  at: number;
}

export interface CameraScannerPrefs {
  soundEnabled: boolean;
  continuousMode: boolean;
  preferredDeviceId: string | null;
}

const PREFS_STORAGE_KEY = 'pos_kasir_camera_scanner_prefs_v1';
export const DEFAULT_SCAN_COOLDOWN_MS = 1500;

let wasmPrepared = false;
let sharedAudioContext: AudioContext | null = null;

function extractFirstCode(results: RawDetectedBarcode[]): string | null {
  for (const item of results) {
    const clean = item.rawValue?.trim();
    if (clean) return clean;
  }
  return null;
}

async function tryCreateNativeDetector(): Promise<BarcodeScannerAdapter | null> {
  if (typeof window === 'undefined') return null;
  const NativeDetector = (
    window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
  ).BarcodeDetector;
  if (!NativeDetector) return null;

  try {
    if (typeof NativeDetector.getSupportedFormats === 'function') {
      const supported = await NativeDetector.getSupportedFormats();
      const supportsRetail1D = supported.includes('ean_13') && supported.includes('code_128');
      if (!supportsRetail1D) return null;
    }

    let detector: BarcodeDetectorLike;
    try {
      detector = new NativeDetector({ formats: RETAIL_BARCODE_FORMATS });
    } catch {
      detector = new NativeDetector();
    }

    return {
      engine: 'native',
      detect: async (source) => extractFirstCode(await detector.detect(source)),
    };
  } catch {
    return null;
  }
}

async function createLocalWasmDetector(): Promise<BarcodeScannerAdapter> {
  const [{ BarcodeDetector: PonyfillDetector, prepareZXingModule }, wasmAsset] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);

  if (!wasmPrepared) {
    const localWasmUrl = wasmAsset.default;
    prepareZXingModule({
      overrides: {
        locateFile: (filePath: string, prefix: string) => {
          if (filePath.endsWith('.wasm')) {
            return localWasmUrl;
          }
          return prefix + filePath;
        },
      },
    });
    wasmPrepared = true;
  }

  const detector = new PonyfillDetector({
    formats: [...RETAIL_BARCODE_FORMATS],
  });

  return {
    engine: 'wasm',
    detect: async (source) => {
      const results = await detector.detect(source);
      return extractFirstCode(results);
    },
  };
}

/**
 * Menginisialisasi detektor barcode siap pakai:
 * utamakan BarcodeDetector native yang mendukung barcode 1D retail,
 * lalu jatuh otomatis ke mesin WASM lokal (offline).
 */
export async function createOfflineBarcodeDetector(): Promise<BarcodeScannerAdapter> {
  const nativeAdapter = await tryCreateNativeDetector();
  if (nativeAdapter) return nativeAdapter;
  return createLocalWasmDetector();
}

/**
 * Menahan duplikasi pindai kode identik selama jeda cooldown pada mode beruntun.
 * Kode yang berbeda langsung diterima tanpa menunggu cooldown.
 */
export function shouldAcceptBarcodeScan(
  lastScan: LastScanRecord | null,
  nextCode: string,
  nowMs: number,
  cooldownMs: number = DEFAULT_SCAN_COOLDOWN_MS,
): boolean {
  const clean = nextCode.trim();
  if (!clean) return false;
  if (!lastScan) return true;
  if (lastScan.code !== clean) return true;
  return nowMs - lastScan.at >= cooldownMs;
}

/**
 * Memilih kamera terbaik: utamakan perangkat tersimpan bila masih tersedia,
 * kemudian prioritaskan kamera belakang (back/rear/environment).
 */
export function pickPreferredCameraDevice(
  devices: readonly Pick<MediaDeviceInfo, 'deviceId' | 'label' | 'kind'>[],
  preferredDeviceId?: string | null,
): string | undefined {
  const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
  if (videoInputs.length === 0) return undefined;

  if (preferredDeviceId && videoInputs.some((d) => d.deviceId === preferredDeviceId)) {
    return preferredDeviceId;
  }

  const rearCamera = videoInputs.find((d) =>
    /(back|rear|environment|belakang)/i.test(d.label || ''),
  );
  return rearCamera?.deviceId ?? videoInputs[0]?.deviceId;
}

/**
 * Umpan balik suara beep lokal (Web Audio API, tanpa berkas eksternal)
 * dan getar singkat saat barcode berhasil/gagal dicocokkan.
 */
export function playScanFeedback(options: { soundEnabled: boolean; success: boolean }): void {
  if (typeof window === 'undefined') return;

  if (options.soundEnabled) {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
          sharedAudioContext = new AudioCtor();
        }
        const ctx = sharedAudioContext;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = options.success ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(options.success ? 1760 : 340, now);
        if (!options.success) {
          osc.frequency.setValueAtTime(260, now + 0.06);
        }
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.16, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (options.success ? 0.085 : 0.14));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + (options.success ? 0.095 : 0.15));
      }
    } catch {
      // Abaikan jika browser memblokir Web Audio sebelum interaksi
    }
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(options.success ? 45 : [40, 45, 40]);
    }
  } catch {
    // Abaikan jika perangkat tidak mendukung getar
  }
}

const DEFAULT_PREFS: CameraScannerPrefs = {
  soundEnabled: true,
  continuousMode: false,
  preferredDeviceId: null,
};

export function loadCameraScannerPrefs(): CameraScannerPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<CameraScannerPrefs>;
    return {
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      continuousMode: typeof parsed.continuousMode === 'boolean' ? parsed.continuousMode : false,
      preferredDeviceId:
        typeof parsed.preferredDeviceId === 'string' && parsed.preferredDeviceId.trim()
          ? parsed.preferredDeviceId
          : null,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveCameraScannerPrefs(patch: Partial<CameraScannerPrefs>): CameraScannerPrefs {
  const next: CameraScannerPrefs = {
    ...loadCameraScannerPrefs(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Abaikan jika storage penuh / mode privat
    }
  }
  return next;
}
