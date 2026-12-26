import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Keyboard,
  RefreshCw,
  SwitchCamera,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_SCAN_COOLDOWN_MS,
  createOfflineBarcodeDetector,
  loadCameraScannerPrefs,
  pickPreferredCameraDevice,
  playScanFeedback,
  saveCameraScannerPrefs,
  shouldAcceptBarcodeScan,
  type BarcodeScannerAdapter,
  type LastScanRecord,
} from '@/lib/barcode-scanner';
import { colors } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal } from './Modal';
import { TextInput } from './TextInput';
import { Toggle } from './Toggle';

export interface CameraScanOutcome {
  ok: boolean;
  label: string;
}

export interface CameraBarcodeModalProps {
  open: boolean;
  onClose: () => void;
  /** Judul modal opsional (bawaan: "Pindai Barcode Kamera"). */
  title?: string;
  /** Deskripsi sesuai konteks pemakaian (Kasir vs Form Produk). */
  description?: string;
  /** Izinkan mode pindai beruntun tanpa menutup kamera (aktif di Kasir). */
  allowContinuous?: boolean;
  /**
   * Dipanggil saat barcode terbaca dari kamera atau diketik manual.
   * Dapat mengembalikan ringkasan hasil agar tampil di strip umpan balik mode beruntun.
   */
  onDetected: (code: string, meta?: { continuous: boolean }) => CameraScanOutcome | void;
}

type CameraPhase = 'idle' | 'starting' | 'scanning' | 'error';

interface ScanBannerState {
  code: string;
  ok: boolean;
  label: string;
}

const styles = stylex.create({
  viewport: {
    position: 'relative',
    width: '100%',
    aspectRatio: '4 / 3',
    borderRadius: '0.75rem',
    overflow: 'hidden',
    backgroundColor: '#090d14',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colors.base300,
  },
  video: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    position: 'relative',
    width: '76%',
    height: '44%',
    borderRadius: '0.625rem',
    boxShadow: '0 0 0 9999px rgba(9, 13, 20, 0.48)',
    borderWidth: '2px',
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.85)',
    transitionProperty: 'border-color, transform',
    transitionDuration: '160ms',
    transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
  },
  reticleSuccess: {
    borderColor: '#22c55e',
    transform: 'scale(1.02)',
  },
  reticleWarn: {
    borderColor: '#f59e0b',
  },
  guideLine: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    top: '50%',
    height: '2px',
    marginTop: '-1px',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderRadius: '999px',
  },
  guideLineSuccess: {
    backgroundColor: '#22c55e',
  },
  scrimBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: '1.75rem',
    paddingBottom: '0.625rem',
    paddingLeft: '0.875rem',
    paddingRight: '0.875rem',
    backgroundImage:
      'linear-gradient(to top, rgba(9, 13, 20, 0.84) 0%, rgba(9, 13, 20, 0.42) 60%, rgba(9, 13, 20, 0) 100%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    color: '#ffffff',
    fontSize: '0.75rem',
    lineHeight: '1.125rem',
  },
  loadingMask: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '1rem',
    textAlign: 'center',
    color: '#ffffff',
    backgroundColor: 'rgba(9, 13, 20, 0.72)',
    fontSize: '0.8125rem',
  },
  overlayControls: {
    position: 'absolute',
    top: '0.625rem',
    left: '0.625rem',
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
  },
  overlayIconBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '2.25rem',
    height: '2.25rem',
    padding: 0,
    borderRadius: '9999px',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: {
      default: 'rgba(9, 13, 20, 0.58)',
      ':hover': 'rgba(9, 13, 20, 0.78)',
    },
    color: '#ffffff',
    backdropFilter: 'blur(6px)',
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color, color, opacity',
    transitionDuration: '140ms',
    transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
    outlineOffset: '2px',
    ':focus-visible': {
      outlineWidth: '2px',
      outlineStyle: 'solid',
      outlineColor: '#ffffff',
    },
  },
  overlayIconBtnActive: {
    backgroundColor: {
      default: colors.primary,
      ':hover': colors.primary,
    },
    borderColor: colors.primary,
    color: colors.primaryContent,
  },
  overlayIconBtnMuted: {
    opacity: 0.72,
  },
  controlsBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: '0.5rem',
  },
  continuousLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.8125rem',
    fontWeight: 500,
    color: colors.baseContent,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  feedbackStrip: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '0.625rem',
    borderRadius: '0.625rem',
    borderWidth: '1px',
    borderStyle: 'solid',
    padding: '0.625rem 0.75rem',
    fontSize: '0.8125rem',
  },
  feedbackOk: {
    borderColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
    backgroundColor: `color-mix(in oklab, ${colors.success} 10%, transparent)`,
    color: colors.baseContent,
  },
  feedbackWarn: {
    borderColor: `color-mix(in oklab, ${colors.warning} 45%, transparent)`,
    backgroundColor: `color-mix(in oklab, ${colors.warning} 12%, transparent)`,
    color: colors.baseContent,
  },
  manualForm: {
    paddingTop: '0.625rem',
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor: colors.base300,
  },
  tabular: {
    fontVariantNumeric: 'tabular-nums',
  },
});

function formatCameraError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser, atau ketik barcode manual di bawah.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Kamera tidak ditemukan pada perangkat ini. Gunakan scanner fisik atau ketik barcode manual di bawah.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu tekan Coba Lagi, atau ketik barcode manual.';
  }
  if (name === 'SecurityError') {
    return 'Kamera membutuhkan koneksi aman (HTTPS/localhost). Ketik barcode manual di bawah untuk melanjutkan.';
  }
  return 'Kamera tidak dapat dimulai. Periksa izin kamera lalu tekan Coba Lagi, atau ketik barcode manual di bawah.';
}

/**
 * Pindai barcode memakai kamera secara offline lintas browser (native BarcodeDetector
 * dengan fallback otomatis ke mesin WASM lokal). Mendukung bingkai bidik, pilih kamera,
 * lampu flash, bunyi beep + getar, mode pindai beruntun, serta input manual cepat.
 */
export function CameraBarcodeModal({
  open,
  onClose,
  title = 'Pindai Barcode Kamera',
  description,
  allowContinuous = false,
  onDetected,
}: CameraBarcodeModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const lastScanRef = useRef<LastScanRecord | null>(null);
  const singleDoneRef = useRef(false);
  const flashTimerRef = useRef<number | undefined>(undefined);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  const [phase, setPhase] = useState<CameraPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | undefined>(undefined);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => loadCameraScannerPrefs().soundEnabled);
  const [continuousMode, setContinuousMode] = useState(
    () => allowContinuous && loadCameraScannerPrefs().continuousMode,
  );
  const [scanCount, setScanCount] = useState(0);
  const [lastBanner, setLastBanner] = useState<ScanBannerState | null>(null);
  const [reticleFlash, setReticleFlash] = useState<'idle' | 'success' | 'warn'>('idle');
  const [manualCode, setManualCode] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  const effectiveContinuous = allowContinuous && continuousMode;
  const effectiveContinuousRef = useRef(effectiveContinuous);
  effectiveContinuousRef.current = effectiveContinuous;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Reset sesi setiap kali modal dibuka ulang
  useEffect(() => {
    if (!open) {
      setPhase('idle');
      setTorchSupported(false);
      setTorchOn(false);
      return;
    }
    const prefs = loadCameraScannerPrefs();
    setSoundEnabled(prefs.soundEnabled);
    setContinuousMode(allowContinuous && prefs.continuousMode);
    setActiveDeviceId(prefs.preferredDeviceId ?? undefined);
    setScanCount(0);
    setLastBanner(null);
    setReticleFlash('idle');
    setManualCode('');
    setError(null);
    lastScanRef.current = null;
    singleDoneRef.current = false;
  }, [open, allowContinuous]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== undefined) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const triggerReticleFlash = useCallback((kind: 'success' | 'warn') => {
    setReticleFlash(kind);
    if (flashTimerRef.current !== undefined) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setReticleFlash('idle');
    }, 320);
  }, []);

  const processDetectedCode = useCallback(
    (rawCode: string, source: 'camera' | 'manual') => {
      const code = rawCode.trim();
      if (!code) return;

      const isContinuous = effectiveContinuousRef.current;
      const now = Date.now();

      if (source === 'camera') {
        if (!isContinuous && singleDoneRef.current) return;
        if (
          isContinuous &&
          !shouldAcceptBarcodeScan(lastScanRef.current, code, now, DEFAULT_SCAN_COOLDOWN_MS)
        ) {
          return;
        }
      }

      lastScanRef.current = { code, at: now };
      if (!isContinuous) {
        singleDoneRef.current = true;
      }

      const outcome = onDetectedRef.current(code, { continuous: isContinuous });
      const isOk = outcome ? outcome.ok : true;
      const label = outcome?.label ?? `Barcode ${code} terbaca.`;

      playScanFeedback({ soundEnabled: soundEnabledRef.current, success: isOk });
      triggerReticleFlash(isOk ? 'success' : 'warn');

      if (isContinuous) {
        if (isOk) {
          setScanCount((prev) => prev + 1);
        }
        setLastBanner({ code, ok: isOk, label });
      }
    },
    [triggerReticleFlash],
  );

  // Siklus hidup stream kamera & loop deteksi offline
  useEffect(() => {
    if (!open) return;

    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let cancelled = false;
    let inFlight = false;
    let detector: BarcodeScannerAdapter | null = null;

    setPhase('starting');
    setError(null);
    setTorchSupported(false);
    setTorchOn(false);

    const stopMedia = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
      if (trackRef.current) {
        try {
          trackRef.current.stop();
        } catch {
          // Abaikan bila track sudah berhenti
        }
        trackRef.current = null;
      }
      stream?.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Abaikan
        }
      });
      stream = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setPhase('error');
        setError(
          'Kamera tidak tersedia di perangkat atau browser ini. Ketik barcode manual di bawah untuk melanjutkan.',
        );
        return;
      }

      const detectorPromise = createOfflineBarcodeDetector();
      const videoConstraints: MediaTrackConstraints = activeDeviceId
        ? {
            deviceId: { exact: activeDeviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          }
        : {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          };

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        } catch (primaryErr) {
          // Jika deviceId tersimpan tidak lagi ada, coba ulang dengan kamera belakang default
          if (activeDeviceId) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: 'environment' } },
              audio: false,
            });
          } else {
            throw primaryErr;
          }
        }
      } catch (err) {
        if (!cancelled) {
          setPhase('error');
          setError(formatCameraError(err));
        }
        return;
      }

      if (cancelled) {
        stopMedia();
        return;
      }

      try {
        detector = await detectorPromise;
      } catch {
        stopMedia();
        if (!cancelled) {
          setPhase('error');
          setError(
            'Mesin pindai barcode tidak dapat dimuat. Muat ulang halaman atau ketik barcode manual di bawah.',
          );
        }
        return;
      }

      if (cancelled) {
        stopMedia();
        return;
      }

      const video = videoRef.current;
      if (!video) {
        stopMedia();
        return;
      }

      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Sebagian browser memulai putar otomatis lewat atribut autoPlay.
      }

      const [videoTrack] = stream.getVideoTracks();
      trackRef.current = videoTrack ?? null;

      // Deteksi kemampuan lampu flash (torch) secara aman
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        try {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(caps.torch));
        } catch {
          setTorchSupported(false);
        }
      }

      // Ambil daftar kamera untuk tombol Ganti Kamera
      if (navigator.mediaDevices?.enumerateDevices) {
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
            setCameras(videoInputs);
            const currentTrackDeviceId = videoTrack?.getSettings?.().deviceId;
            if (!activeDeviceId && currentTrackDeviceId) {
              setActiveDeviceId(currentTrackDeviceId);
            } else if (!activeDeviceId) {
              const preferred = pickPreferredCameraDevice(videoInputs);
              if (preferred) setActiveDeviceId(preferred);
            }
          }
        } catch {
          // Abaikan jika browser membatasi enumerateDevices
        }
      }

      if (!cancelled) {
        setPhase('scanning');
      }

      timer = window.setInterval(() => {
        if (cancelled || inFlight || !detector || video.readyState < 2) return;
        if (!effectiveContinuousRef.current && singleDoneRef.current) return;

        inFlight = true;
        void detector
          .detect(video)
          .then((code) => {
            if (cancelled || !code) return;
            processDetectedCode(code, 'camera');
            if (!effectiveContinuousRef.current && singleDoneRef.current) {
              stopMedia();
            }
          })
          .catch(() => {
            // Frame belum terbaca; coba frame berikutnya.
          })
          .finally(() => {
            inFlight = false;
          });
      }, 180);
    };

    void start();
    return () => {
      cancelled = true;
      stopMedia();
    };
  }, [open, activeDeviceId, retryToken, processDetectedCode]);

  const handleToggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const handleSwitchCamera = () => {
    if (cameras.length < 2) return;
    const currentIdx = cameras.findIndex((c) => c.deviceId === activeDeviceId);
    const nextCamera = cameras[(currentIdx + 1) % cameras.length];
    if (!nextCamera) return;
    setActiveDeviceId(nextCamera.deviceId);
    saveCameraScannerPrefs({ preferredDeviceId: nextCamera.deviceId });
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    saveCameraScannerPrefs({ soundEnabled: next });
  };

  const handleToggleContinuous = (checked: boolean) => {
    setContinuousMode(checked);
    saveCameraScannerPrefs({ continuousMode: checked });
    lastScanRef.current = null;
    if (!checked) {
      setLastBanner(null);
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    processDetectedCode(clean, 'manual');
    setManualCode('');
  };

  const resolvedDescription =
    description ??
    (allowContinuous
      ? 'Arahkan kamera ke barcode produk untuk langsung menambahkannya ke keranjang.'
      : 'Arahkan kamera ke barcode produk untuk mengisi kolom barcode secara otomatis.');

  const closeLabel = effectiveContinuous
    ? scanCount > 0
      ? `Selesai (${scanCount})`
      : 'Selesai'
    : 'Tutup';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={resolvedDescription}
      size="sm"
      footer={
        <Button variant={effectiveContinuous ? 'primary' : 'ghost'} onClick={onClose}>
          {closeLabel}
        </Button>
      }
    >
      <div data-sx="space-y-3">
        {error ? (
          <div data-sx="space-y-2.5">
            <Alert variant="warning">{error}</Alert>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={() => setRetryToken((t) => t + 1)}
            >
              Coba Lagi Kamera
            </Button>
          </div>
        ) : (
          <div {...stylex.props(styles.viewport)}>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video ref={videoRef} autoPlay muted playsInline {...stylex.props(styles.video)} />

            {phase === 'scanning' && (
              <div {...stylex.props(styles.overlay)} aria-hidden="true">
                <div
                  {...stylex.props(
                    styles.reticle,
                    reticleFlash === 'success' && styles.reticleSuccess,
                    reticleFlash === 'warn' && styles.reticleWarn,
                  )}
                >
                  <div
                    {...stylex.props(
                      styles.guideLine,
                      reticleFlash === 'success' && styles.guideLineSuccess,
                    )}
                  />
                </div>
              </div>
            )}

            {phase === 'starting' && (
              <div {...stylex.props(styles.loadingMask)}>
                Menyiapkan kamera dan mesin pindai lokal…
              </div>
            )}

            {phase === 'scanning' && (
              <div {...stylex.props(styles.scrimBottom)}>
                <span>Arahkan barcode ke dalam bingkai</span>
                {effectiveContinuous && (
                  <span {...stylex.props(styles.tabular, u.font_semibold, u.whitespace_nowrap)}>
                    Terpindai: {scanCount}
                  </span>
                )}
              </div>
            )}

            {/* 3 ikon kontrol ringkas di pojok kiri atas di dalam kartu kamera */}
            <div {...stylex.props(styles.overlayControls)}>
              {cameras.length > 1 && (
                <button
                  type="button"
                  title="Ganti Kamera"
                  aria-label="Ganti kamera"
                  onClick={handleSwitchCamera}
                  {...stylex.props(styles.overlayIconBtn)}
                >
                  <SwitchCamera {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                </button>
              )}

              {torchSupported && (
                <button
                  type="button"
                  title={torchOn ? 'Matikan Flash' : 'Flash'}
                  aria-label={torchOn ? 'Matikan flash' : 'Nyalakan flash'}
                  aria-pressed={torchOn}
                  onClick={() => void handleToggleTorch()}
                  {...stylex.props(
                    styles.overlayIconBtn,
                    torchOn && styles.overlayIconBtnActive,
                  )}
                >
                  {torchOn ? (
                    <FlashlightOff {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                  ) : (
                    <Flashlight {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                  )}
                </button>
              )}

              <button
                type="button"
                title={soundEnabled ? 'Suara Aktif' : 'Suara Bisu'}
                aria-label={soundEnabled ? 'Bisukan suara pindai' : 'Aktifkan suara pindai'}
                aria-pressed={soundEnabled}
                onClick={handleToggleSound}
                {...stylex.props(
                  styles.overlayIconBtn,
                  !soundEnabled && styles.overlayIconBtnMuted,
                )}
              >
                {soundEnabled ? (
                  <Volume2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                ) : (
                  <VolumeX {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Saklar Pindai Beruntun tetap tampil bila mode beruntun diizinkan (termasuk saat kamera error) */}
        {allowContinuous && (
          <div {...stylex.props(styles.controlsBar)}>
            <label {...stylex.props(styles.continuousLabel)}>
              <Toggle
                checked={continuousMode}
                onChange={(e) => handleToggleContinuous(e.target.checked)}
                aria-label="Mode pindai beruntun"
              />
              <span>Pindai Beruntun</span>
            </label>
          </div>
        )}

        {/* Ringkasan hasil pindai terakhir pada mode beruntun */}
        {effectiveContinuous && lastBanner && (
          <div
            role="status"
            aria-live="polite"
            {...stylex.props(
              styles.feedbackStrip,
              lastBanner.ok ? styles.feedbackOk : styles.feedbackWarn,
            )}
          >
            <div {...stylex.props(u.flex, u.items_start, u.gap_2, u.min_w_0)}>
              {lastBanner.ok ? (
                <CheckCircle2
                  {...stylex.props(u.w_4, u.h_4, u.text_success, u.shrink_0, u.mt_0_5)}
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  {...stylex.props(u.w_4, u.h_4, u.text_warning, u.shrink_0, u.mt_0_5)}
                  aria-hidden="true"
                />
              )}
              <div {...stylex.props(u.min_w_0)}>
                <p {...stylex.props(u.font_medium, u.text_base_content)}>{lastBanner.label}</p>
                <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                  Kode: {lastBanner.code}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Fallback input barcode manual cepat */}
        <form onSubmit={handleManualSubmit} {...stylex.props(styles.manualForm)} noValidate>
          <TextInput
            label="Atau ketik barcode manual"
            className={u.font_money}
            validator={false}
            autoComplete="off"
            placeholder="Masukkan nomor barcode / SKU..."
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            trailingAction={
              <Button
                type="submit"
                variant="ghost"
                size="xs"
                disabled={!manualCode.trim()}
                aria-label="Pakai barcode manual"
                leftIcon={<Keyboard {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              >
                Pakai
              </Button>
            }
          />
        </form>
      </div>
    </Modal>
  );
}
