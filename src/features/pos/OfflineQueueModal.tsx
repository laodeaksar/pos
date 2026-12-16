import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, ReceiptText, Wifi } from 'lucide-react';
import { Alert, Badge, Button, EmptyState, Modal, MoneyText } from '@/components/ui';
import { getPosDatabase } from '@/lib/db/database';
import {
  getTransactionDetail,
  listRecentTransactions,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import { formatDateTimeId, formatPaymentMethodLabel } from '@/lib/format';

export interface OfflineQueueModalProps {
  open: boolean;
  onClose: () => void;
  isOnline: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  onViewReceipt: (detail: CompletedTransactionDetail) => void;
}

export function OfflineQueueModal({
  open,
  onClose,
  isOnline,
  pendingCount,
  lastSyncedAt,
  onViewReceipt,
}: OfflineQueueModalProps) {
  const db = getPosDatabase();

  const recentTransactions = useLiveQuery(
    async () => (open ? listRecentTransactions(15, db) : []),
    [open],
  );

  const handleOpenReceipt = async (transactionId: string) => {
    const detail = await getTransactionDetail(transactionId, db);
    if (detail) {
      onClose();
      onViewReceipt(detail);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Status Penyimpanan Lokal & Sinkronisasi"
      description="Semua transaksi dan perubahan stok langsung disimpan di IndexedDB perangkat."
      size="md"
      footer={
        <Button variant="primary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-box border border-base-300 bg-base-200/60 p-3">
            <p className="text-xs text-base-content/65">Koneksi Perangkat</p>
            <p
              className={`mt-1 inline-flex items-center gap-1.5 text-sm font-bold ${
                isOnline ? 'text-success' : 'text-warning'
              }`}
            >
              {isOnline ? (
                <Wifi className="w-4 h-4" aria-hidden="true" />
              ) : (
                <CloudOff className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </p>
          </div>
          <div className="rounded-box border border-base-300 bg-base-200/60 p-3">
            <p className="text-xs text-base-content/65">Menunggu Sinkronisasi</p>
            <p className="mt-1 text-lg font-bold font-money tabular-nums text-warning">
              {pendingCount} data
            </p>
          </div>
        </div>

        <Alert variant="info">
          Sinkronisasi otomatis ke server Supabase akan diaktifkan pada <strong>Tahap 6</strong>.
          Saat ini seluruh transaksi dan antrean perubahan tersimpan aman di IndexedDB perangkat
          (sinkron terakhir: {lastSyncedAt ? formatDateTimeId(lastSyncedAt) : 'belum pernah'}).
        </Alert>

        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-base-content">
            Transaksi Tersimpan Lokal Terbaru
          </h4>
          {!recentTransactions || recentTransactions.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="w-5 h-5" aria-hidden="true" />}
              title="Belum ada transaksi lokal"
              description="Selesaikan transaksi di layar Kasir untuk melihat data tersimpan di sini."
            />
          ) : (
            <div className="divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
              {recentTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold font-money truncate">
                        {tx.receipt_number}
                      </span>
                      <Badge
                        variant={tx.sync_status === 'synced' ? 'success' : 'warning'}
                        size="xs"
                      >
                        {tx.sync_status === 'synced' ? 'Tersinkron' : 'Menunggu Sinkronisasi'}
                      </Badge>
                    </div>
                    <p className="text-xs text-base-content/65 mt-0.5">
                      {formatDateTimeId(tx.created_at)} · {formatPaymentMethodLabel(tx.payment_method)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <MoneyText amount={tx.grand_total} className="text-sm font-bold" />
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void handleOpenReceipt(tx.id)}
                    >
                      Struk
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
