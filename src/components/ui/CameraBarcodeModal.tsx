import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal } from './Modal';
import { u } from '@/styles/utilities';

interface DetectedBarcode {
  rawValue?: string;
}
interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const styles = stylex.create({
  video: {
    width: '100%',
    aspectRatio: '4 / 3',
    objectFit: 'cover',
    borderRadius: '0.75rem',
    backgroundColor: '#000',
  },
});

export interface CameraBarcodeModalProps {
  open: boolean;
  onClose: () => void;
  /** Dipanggil sekali dengan isi barcode/SKU hasil pindai. */
  onDetected: (code: string) => void;
}

/**
 * Pindai barcode memakai kamera + BarcodeDetector bawaan browser.
 * Bila browser tidak mendukung atau izin kamera ditolak, tampilkan
 * pesan jelas; kasir tetap bisa memakai scanner fisik / pencarian.
 * Stream kamera selalu dimatikan saat modal ditutup.
 */
export function CameraBarcodeModal({ open, onClose, onDetected }: CameraBarcodeModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const detectedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  useEffect(() => {
    if (!open) return;
    detectedRef.current = false;
    setError(null);
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let cancelled = false;

    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const start = async () => {
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
        .BarcodeDetector;
      if (!Detector) {
        setError(
          'Browser ini belum mendukung pindai barcode kamera. Gunakan scanner fisik atau ketik nama/SKU produk.',
        );
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Kamera tidak tersedia di perangkat/browser ini. Gunakan pencarian produk.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
      } catch {
        if (!cancelled) {
          setError(
            'Izin kamera ditolak atau kamera sedang dipakai aplikasi lain. Izinkan kamera di pengaturan browser, atau gunakan pencarian produk.',
          );
        }
        return;
      }
      if (cancelled) {
        stop();
        return;
      }
      const video = videoRef.current;
      if (!video) {
        stop();
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Sebagian browser memulai putar otomatis lewat atribut autoPlay.
      }
      let detector: BarcodeDetectorLike;
      try {
        detector = new Detector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });
      } catch {
        detector = new Detector();
      }
      timer = window.setInterval(() => {
        if (cancelled || detectedRef.current || video.readyState < 2) return;
        void detector
          .detect(video)
          .then((results) => {
            const code = results.find((r) => r.rawValue?.trim())?.rawValue?.trim();
            if (code && !detectedRef.current) {
              detectedRef.current = true;
              stop();
              onDetectedRef.current(code);
            }
          })
          .catch(() => {
            // Frame belum terbaca; coba frame berikutnya.
          });
      }, 250);
    };

    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pindai Barcode Kamera"
      description="Arahkan kamera ke barcode produk. Produk yang cocok langsung masuk keranjang."
      size="sm"
      footer={
        <Button variant="ghost" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div data-sx="space-y-3">
        {error ? (
          <Alert variant="warning">{error}</Alert>
        ) : (
          <>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video ref={videoRef} autoPlay muted playsInline {...stylex.props(styles.video)} />
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Meminta izin kamera… pastikan barcode terlihat jelas dan tidak buram.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
