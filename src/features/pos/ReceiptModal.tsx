import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { CheckCircle2, Printer, RotateCcw } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import { formatRupiah } from '@/lib/format';
import { computeReceiptRefundSummary, effectiveReceiptWidthMm } from './receipt.logic';
import { ReceiptPreview } from './ReceiptPreview';

export interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  detail: CompletedTransactionDetail | null;
  settings?: StoreSettingsRecord;
  isNewCheckout?: boolean;
}

export function ReceiptModal({
  open,
  onClose,
  detail,
  settings,
  isNewCheckout = false,
}: ReceiptModalProps) {
  if (!detail) return null;

  const refundSummary = computeReceiptRefundSummary(detail);

  const widthMm = effectiveReceiptWidthMm(settings);
  const handlePrint = () => {
    delete document.body.dataset.printMode;
    document.body.dataset.receiptWidth = String(widthMm);
    window.print();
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

        <ReceiptPreview detail={detail} settings={settings} />
      </div>
    </Modal>
  );
}
