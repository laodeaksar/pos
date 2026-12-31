import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { receiptModalStyles as styles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import { Check, CheckCircle2, Copy, Printer, RotateCcw, Share2 } from 'lucide-react';
import { Badge, Button, Modal, useToast } from '@/components/ui';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import { formatRupiah } from '@/lib/format';
import { useOnlineStatus } from '@/lib/pwa';
import {
  buildReceiptShareText,
  computeReceiptRefundSummary,
  effectiveReceiptWidthMm,
} from './receipt.logic';
import {
  shareOrDownloadReceiptImage,
  type ReceiptImageShareOutcome,
} from './receipt-image';
import { ReceiptPreview } from './ReceiptPreview';

export interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  detail: CompletedTransactionDetail | null;
  settings?: StoreSettingsRecord;
  isNewCheckout?: boolean;
}

type ImageShareState =
  | { phase: 'idle' }
  | { phase: 'processing' }
  | {
      phase: 'success';
      outcome: Exclude<ReceiptImageShareOutcome, 'cancelled'>;
      filename: string;
    };

async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea bila izin clipboard ditolak
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ReceiptModal({
  open,
  onClose,
  detail,
  settings,
  isNewCheckout = false,
}: ReceiptModalProps) {
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const [copied, setCopied] = useState(false);
  const [imageState, setImageState] = useState<ImageShareState>({ phase: 'idle' });
  const resetTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      clearTimers();
      setCopied(false);
      setImageState({ phase: 'idle' });
    }
    return () => {
      clearTimers();
    };
  }, [open, detail?.transaction.id]);

  if (!detail) return null;

  const refundSummary = computeReceiptRefundSummary(detail);
  const widthMm = effectiveReceiptWidthMm(settings);
  const shareText = buildReceiptShareText(detail, settings);
  const isProcessingImage = imageState.phase === 'processing';
  const isImageSuccess = imageState.phase === 'success';

  const handlePrint = () => {
    delete document.body.dataset.printMode;
    delete document.body.dataset.receiptWidth;
    window.print();
  };

  const handleCopyText = async () => {
    const ok = await copyTextSafely(shareText);
    if (ok) {
      setCopied(true);
      showToast('Teks struk berhasil disalin.', 'success');
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } else {
      showToast('Gagal menyalin teks struk. Periksa izin clipboard browser.', 'error');
    }
  };

  const handleShareReceiptImage = async () => {
    if (isProcessingImage) return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setImageState({ phase: 'processing' });
    try {
      const result = await shareOrDownloadReceiptImage(detail, settings, { isOnline });
      if (result.outcome === 'cancelled') {
        setImageState({ phase: 'idle' });
        return;
      }

      setImageState({
        phase: 'success',
        outcome: result.outcome,
        filename: result.filename,
      });

      if (result.outcome === 'shared') {
        showToast('Gambar struk siap dibagikan.', 'success');
      } else if (result.outcome === 'copied_and_downloaded') {
        showToast(
          isOnline
            ? `Gambar struk disalin & diunduh (${result.filename}). Tempel atau lampirkan di aplikasi pesan.`
            : `Offline: gambar struk disalin & diunduh (${result.filename}). Bagikan setelah perangkat online.`,
          'success',
        );
      } else {
        showToast(
          isOnline
            ? `Gambar struk diunduh (${result.filename}). Lampirkan file gambar untuk membagikan.`
            : `Offline: gambar struk diunduh (${result.filename}). Bagikan setelah perangkat online.`,
          'success',
        );
      }

      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        setImageState({ phase: 'idle' });
      }, 2800);
    } catch (err) {
      setImageState({ phase: 'idle' });
      showToast(err instanceof Error ? err.message : 'Gagal membuat gambar struk.', 'error');
    }
  };

  const shareButtonLabel = isProcessingImage
    ? 'Memproses...'
    : isImageSuccess
      ? imageState.outcome === 'shared'
        ? 'Dibagikan'
        : 'Tersimpan'
      : 'Bagikan';

  const statusStripMessage =
    imageState.phase === 'processing'
      ? 'Menyiapkan gambar struk PNG...'
      : imageState.phase === 'success'
        ? imageState.outcome === 'shared'
          ? 'Gambar struk siap dibagikan.'
          : imageState.outcome === 'copied_and_downloaded'
            ? `Disalin & diunduh: ${imageState.filename}`
            : `Berhasil diunduh: ${imageState.filename}`
        : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isNewCheckout ? 'Transaksi Berhasil Disimpan' : `Struk Transaksi (${widthMm} mm)`}
      description={`Struk selalu dicetak dalam tema terang ${widthMm} mm melalui dialog cetak browser atau Simpan sebagai PDF.`}
      size="sm"
      footer={
        <>
          <Button
            variant="outline"
            leftIcon={<Printer {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={handlePrint}
          >
            Cetak
          </Button>
          <Button variant="primary" onClick={onClose}>
            {isNewCheckout ? 'Baru' : 'Tutup'}
          </Button>
        </>
      }
    >
      <div data-sx="space-y-3">
        <div
          {...stylex.props(
            u.flex_between,
            u.flex_wrap,
            u.gap_2,
            u.rounded_lg,
            u.border,
            u.px_3,
            u.py_2,
            u.text_xs,
            refundSummary.isFullRefund
              ? [u.border_error_30, u.bg_error_10]
              : refundSummary.hasRefund
                ? [u.border_warning_40, u.bg_warning_15]
                : [u.border_success_30, u.bg_success_10],
          )}
        >
          {refundSummary.hasRefund ? (
            <span
              {...stylex.props(
                u.inline_flex_center_y,
                u.gap_1_5,
                u.font_semibold,
                refundSummary.isFullRefund ? u.text_error : u.text_warning,
              )}
            >
              <RotateCcw {...stylex.props(u.size_4, u.shrink_0)} aria-hidden="true" />
              <span>
                {refundSummary.isFullRefund ? 'Direfund penuh' : 'Direfund sebagian'} · Total bersih{' '}
                {formatRupiah(refundSummary.netTotal)}
              </span>
            </span>
          ) : (
            <span {...stylex.props(u.inline_flex_center_y, u.gap_1_5, u.font_semibold, u.text_success)}>
              <CheckCircle2 {...stylex.props(u.size_4, u.shrink_0)} aria-hidden="true" />
              <span>Tersimpan di perangkat & stok berkurang</span>
            </span>
          )}
          <Badge
            variant={detail.transaction.sync_status === 'synced' ? 'success' : 'warning'}
            size="xs"
          >
            {detail.transaction.sync_status === 'synced' ? 'Tersinkron' : 'Menunggu Sinkronisasi'}
          </Badge>
        </div>

        <div data-sx="space-y-1.5">
          <div {...stylex.props(styles.shareRow)}>
            <Button
              size="sm"
              variant="outline"
              fullWidth
              className={[styles.shareBtnTransition, copied && styles.shareBtnSuccess]}
              leftIcon={
                copied ? (
                  <span {...stylex.props(styles.checkIconAnim)} aria-hidden="true">
                    <Check {...stylex.props(u.size_4)} aria-hidden="true" />
                  </span>
                ) : (
                  <Copy {...stylex.props(u.size_4)} aria-hidden="true" />
                )
              }
              onClick={() => void handleCopyText()}
            >
              {copied ? 'Disalin' : 'Salin Struk'}
            </Button>

            <Button
              size="sm"
              variant="outline"
              fullWidth
              loading={isProcessingImage}
              className={[styles.shareBtnTransition, isImageSuccess && styles.shareBtnSuccess]}
              title="Bagikan gambar struk PNG (atau salin & unduh otomatis)"
              leftIcon={
                isImageSuccess ? (
                  <span {...stylex.props(styles.checkIconAnim)} aria-hidden="true">
                    <Check {...stylex.props(u.size_4)} aria-hidden="true" />
                  </span>
                ) : (
                  <Share2 {...stylex.props(u.size_4)} aria-hidden="true" />
                )
              }
              onClick={() => void handleShareReceiptImage()}
            >
              {shareButtonLabel}
            </Button>
          </div>

          {statusStripMessage && (
            <div
              role="status"
              aria-live="polite"
              {...stylex.props(
                u.rounded_lg,
                u.px_3,
                u.py_2,
                u.text_xs,
                styles.statusStrip,
                isImageSuccess
                  ? [u.border, u.border_success_30, u.bg_success_10, u.text_success, u.font_medium]
                  : styles.statusStripProcessing,
              )}
            >
              <div {...stylex.props(styles.statusTextRow)}>
                {isImageSuccess && (
                  <span {...stylex.props(styles.checkIconAnim, u.shrink_0)} aria-hidden="true">
                    <CheckCircle2 {...stylex.props(u.size_4)} />
                  </span>
                )}
                <span {...stylex.props(styles.statusTextTruncate)}>{statusStripMessage}</span>
              </div>
              {isProcessingImage && (
                <div {...stylex.props(styles.progressTrack)} aria-hidden="true">
                  <div {...stylex.props(styles.progressBar)} />
                </div>
              )}
            </div>
          )}

          {!isOnline && (
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Offline: gambar struk tetap dapat dibuat, disalin, dan diunduh di perangkat untuk dibagikan nanti.
            </p>
          )}
        </div>

        <ReceiptPreview detail={detail} settings={settings} />
      </div>
    </Modal>
  );
}
