import { CheckCircle2, Printer } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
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

  const handlePrint = () => {
    delete document.body.dataset.printMode;
    window.print();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isNewCheckout ? 'Transaksi Berhasil Disimpan' : 'Struk Transaksi (58 mm)'}
      description="Struk selalu dicetak dalam tema terang 58 mm melalui dialog cetak browser atau Simpan sebagai PDF."
      size="sm"
      footer={
        <>
          <Button
            variant="outline"
            leftIcon={<Printer className="w-4 h-4" aria-hidden="true" />}
            onClick={handlePrint}
          >
            Cetak / Simpan PDF
          </Button>
          <Button variant="primary" onClick={onClose}>
            {isNewCheckout ? 'Transaksi Baru' : 'Tutup'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-success">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Tersimpan di perangkat & stok berkurang</span>
          </span>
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
