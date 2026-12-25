import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { u } from '@/styles/utilities';
import { Check, CheckCircle2, Copy, MessageCircle, Printer, RotateCcw } from 'lucide-react';
import { Badge, Button, Modal, useToast } from '@/components/ui';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import { formatRupiah } from '@/lib/format';
import { useOnlineStatus } from '@/lib/pwa';
import {
  buildReceiptShareText,
  buildWhatsAppShareUrl,
  computeReceiptRefundSummary,
  effectiveReceiptWidthMm,
} from './receipt.logic';
import { ReceiptPreview } from './ReceiptPreview';

export interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  detail: CompletedTransactionDetail | null;
  settings?: StoreSettingsRecord;
  isNewCheckout?: boolean;
}

const styles = stylex.create({
  shareRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.5rem',
  },
  shareLink: {
    width: '100%',
    textDecorationLine: 'none',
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

  useEffect(() => {
    if (!open) setCopied(false);
  }, [open, detail?.transaction.id]);

  if (!detail) return null;

  const refundSummary = computeReceiptRefundSummary(detail);
  const widthMm = effectiveReceiptWidthMm(settings);
  const shareText = buildReceiptShareText(detail, settings);
  const whatsappUrl = buildWhatsAppShareUrl(shareText);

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
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      showToast('Gagal menyalin teks struk. Periksa izin clipboard browser.', 'error');
    }
  };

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
              leftIcon={
                copied ? (
                  <Check {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                ) : (
                  <Copy {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />
                )
              }
              onClick={() => void handleCopyText()}
            >
              {copied ? 'Disalin' : 'Salin Struk'}
            </Button>

            {isOnline ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                {...stylex.props(
                  u.btn,
                  u.btn_outline,
                  u.btn_sm,
                  u.min_h_10,
                  u.whitespace_nowrap,
                  styles.shareLink,
                )}
              >
                <MessageCircle {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
                <span>WhatsApp</span>
              </a>
            ) : (
              <Button
                size="sm"
                variant="outline"
                fullWidth
                disabled
                title="Perlu koneksi internet untuk membuka WhatsApp"
                leftIcon={<MessageCircle {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              >
                WhatsApp
              </Button>
            )}
          </div>
          {!isOnline && (
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Offline: WhatsApp memerlukan internet. Gunakan tombol Salin Struk untuk menyimpan teks struk sementara.
            </p>
          )}
        </div>

        <ReceiptPreview detail={detail} settings={settings} />
      </div>
    </Modal>
  );
}
