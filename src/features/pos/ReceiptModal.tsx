import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { colors } from '@/styles/tokens.stylex';
import { u } from '@/styles/utilities';
import { Check, CheckCircle2, Copy, MessageCircle, Printer, RotateCcw } from 'lucide-react';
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

const statusEnter = stylex.keyframes({
  '0%': { opacity: 0, transform: 'translateY(-4px)' },
  '100%': { opacity: 1, transform: 'translateY(0)' },
});

const checkPop = stylex.keyframes({
  '0%': { opacity: 0, transform: 'scale(0.65)' },
  '65%': { opacity: 1, transform: 'scale(1.12)' },
  '100%': { opacity: 1, transform: 'scale(1)' },
});

const progressSlide = stylex.keyframes({
  '0%': { transform: 'translateX(-100%)' },
  '100%': { transform: 'translateX(260%)' },
});

const styles = stylex.create({
  shareRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.5rem',
  },
  shareBtnTransition: {
    transitionProperty: {
      default: 'none',
      '@media (prefers-reduced-motion: no-preference)': 'background-color, border-color, color',
    },
    transitionDuration: '200ms',
    transitionTimingFunction: 'ease-out',
  },
  shareBtnSuccess: {
    borderColor: colors.success,
    color: colors.success,
  },
  checkIconAnim: {
    display: 'inline-flex',
    animationName: {
      default: 'none',
      '@media (prefers-reduced-motion: no-preference)': checkPop,
    },
    animationDuration: '320ms',
    animationTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    animationFillMode: 'both',
  },
  statusStrip: {
    overflow: 'hidden',
    animationName: {
      default: 'none',
      '@media (prefers-reduced-motion: no-preference)': statusEnter,
    },
    animationDuration: '220ms',
    animationTimingFunction: 'ease-out',
    animationFillMode: 'both',
  },
  statusStripProcessing: {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colors.base300,
    backgroundColor: colors.base200,
    color: colors.baseContent,
  },
  progressTrack: {
    position: 'relative',
    width: '100%',
    height: '3px',
    marginTop: '0.375rem',
    borderRadius: '9999px',
    overflow: 'hidden',
    backgroundColor: colors.base300,
  },
  progressBar: {
    width: '40%',
    height: '100%',
    borderRadius: '9999px',
    backgroundColor: colors.primary,
    animationName: {
      default: 'none',
      '@media (prefers-reduced-motion: no-preference)': progressSlide,
    },
    animationDuration: '1.1s',
    animationTimingFunction: 'ease-in-out',
    animationIterationCount: 'infinite',
  },
  statusTextRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.375rem',
  },
  statusTextTruncate: {
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
});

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
    document.body.dataset.receiptWidth = String(widthMm);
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

  const handleShareWhatsAppImage = async () => {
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
        showToast('Gambar struk siap dibagikan ke WhatsApp.', 'success');
      } else if (result.outcome === 'copied_and_downloaded') {
        showToast(
          isOnline
            ? `Gambar struk disalin & diunduh (${result.filename}). Tempel atau lampirkan di WhatsApp.`
            : `Offline: gambar struk disalin & diunduh (${result.filename}). Kirim lewat WhatsApp setelah online.`,
          'success',
        );
      } else {
        showToast(
          isOnline
            ? `Gambar struk diunduh (${result.filename}). Lampirkan di WhatsApp.`
            : `Offline: gambar struk diunduh (${result.filename}). Kirim lewat WhatsApp setelah online.`,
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

  const whatsappButtonLabel = isProcessingImage
    ? 'Memproses...'
    : isImageSuccess
      ? imageState.outcome === 'shared'
        ? 'Terkirim'
        : 'Tersimpan'
      : 'WhatsApp';

  const statusStripMessage =
    imageState.phase === 'processing'
      ? 'Menyiapkan gambar struk PNG...'
      : imageState.phase === 'success'
        ? imageState.outcome === 'shared'
          ? 'Gambar struk siap dibagikan ke WhatsApp.'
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
            leftIcon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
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
            u.flex,
            u.flex_wrap,
            u.items_center,
            u.justify_between,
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
                u.inline_flex,
                u.items_center,
                u.gap_1_5,
                u.font_semibold,
                refundSummary.isFullRefund ? u.text_error : u.text_warning,
              )}
            >
              <RotateCcw {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
              <span>
                {refundSummary.isFullRefund ? 'Direfund penuh' : 'Direfund sebagian'} · Total bersih{' '}
                {formatRupiah(refundSummary.netTotal)}
              </span>
            </span>
          ) : (
            <span {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.font_semibold, u.text_success)}>
              <CheckCircle2 {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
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
                    <Check {...stylex.props(u.w_4, u.h_4)} />
                  </span>
                ) : (
                  <Copy {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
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
              title="Bagikan gambar struk PNG ke WhatsApp (atau salin & unduh otomatis)"
              leftIcon={
                isImageSuccess ? (
                  <span {...stylex.props(styles.checkIconAnim)} aria-hidden="true">
                    <Check {...stylex.props(u.w_4, u.h_4)} />
                  </span>
                ) : (
                  <MessageCircle {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                )
              }
              onClick={() => void handleShareWhatsAppImage()}
            >
              {whatsappButtonLabel}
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
                    <CheckCircle2 {...stylex.props(u.w_4, u.h_4)} />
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
              Offline: gambar struk tetap dapat dibuat, disalin, dan diunduh di perangkat untuk dikirim lewat WhatsApp nanti.
            </p>
          )}
        </div>

        <ReceiptPreview detail={detail} settings={settings} />
      </div>
    </Modal>
  );
}
