import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Eye,
  Printer,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  IconButton,
  LoadingState,
  MoneyText,
  PageHeader,
  SearchInput,
  Tabs,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { getLocalDateKey, shiftLocalDateKey } from '@/features/reports/reports.logic';
import { getPosDatabase } from '@/lib/db/database';
import type {
  PaymentMethod,
  RefundRecord,
  TransactionItemRecord,
  TransactionRecord,
  TransactionStatus,
} from '@/lib/db/schema';
import {
  getStoreSettings,
  getTransactionDetail,
  listLocalHistorySnapshot,
  type CompletedTransactionDetail,
} from '@/lib/db/transactions.repo';
import {
  formatDateOnlyId,
  formatDateTimeId,
  formatNumberId,
  formatPaymentMethodLabel,
  formatSyncStatusLabel,
  formatTimeOnlyId,
  formatTransactionStatusLabel,
} from '@/lib/format';
import { RefundModal } from './RefundModal';
import { TransactionDetailModal } from './TransactionDetailModal';

type DateScope = 'day' | 'all';
type PaymentFilter = 'all' | PaymentMethod;
type StatusFilter = 'all' | TransactionStatus;

interface EnrichedTransactionRow {
  transaction: TransactionRecord;
  items: TransactionItemRecord[];
  refunds: RefundRecord[];
  itemUnits: number;
  refundTotal: number;
  netTotal: number;
}

function getStatusBadgeVariant(status: TransactionStatus) {
  if (status === 'completed') return 'success' as const;
  if (status === 'partially_refunded') return 'warning' as const;
  return 'error' as const;
}

function getSyncBadgeVariant(status: TransactionRecord['sync_status']) {
  if (status === 'synced') return 'success' as const;
  if (status === 'failed') return 'error' as const;
  return 'warning' as const;
}

export function TransactionsPage() {
  const { showToast } = useToast();
  const { can } = useAuth();
  const canRefund = can('transactions:refund');
  const db = getPosDatabase();

  const todayKey = getLocalDateKey(new Date());
  const yesterdayKey = shiftLocalDateKey(todayKey, -1);

  const [dateScope, setDateScope] = useState<DateScope>('day');
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [refundTargetId, setRefundTargetId] = useState<string | null>(null);
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);

  const data = useLiveQuery(async () => {
    const [snapshot, settings] = await Promise.all([
      listLocalHistorySnapshot(db),
      getStoreSettings(db),
    ]);
    return { ...snapshot, settings };
  }, []);

  const enrichedRows = useMemo<EnrichedTransactionRow[]>(() => {
    if (!data) return [];
    const itemsByTx = new Map<string, TransactionItemRecord[]>();
    for (const item of data.items) {
      const list = itemsByTx.get(item.transaction_id) ?? [];
      list.push(item);
      itemsByTx.set(item.transaction_id, list);
    }

    const refundsByTx = new Map<string, RefundRecord[]>();
    for (const refund of data.refunds) {
      const list = refundsByTx.get(refund.transaction_id) ?? [];
      list.push(refund);
      refundsByTx.set(refund.transaction_id, list);
    }

    return data.transactions.map((tx) => {
      const items = itemsByTx.get(tx.id) ?? [];
      const refunds = refundsByTx.get(tx.id) ?? [];
      const refundTotal = refunds.reduce(
        (sum, r) => sum + Math.max(0, Math.trunc(r.refund_total)),
        0,
      );
      return {
        transaction: tx,
        items,
        refunds,
        itemUnits: items.reduce((sum, i) => sum + i.quantity, 0),
        refundTotal,
        netTotal: Math.max(0, tx.grand_total - refundTotal),
      };
    });
  }, [data]);

  const rowById = useMemo(() => {
    const map = new Map<string, EnrichedTransactionRow>();
    for (const row of enrichedRows) {
      map.set(row.transaction.id, row);
    }
    return map;
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRows.filter((row) => {
      const tx = row.transaction;
      if (dateScope === 'day' && getLocalDateKey(tx.created_at) !== selectedDate) {
        return false;
      }
      if (paymentFilter !== 'all' && tx.payment_method !== paymentFilter) {
        return false;
      }
      if (statusFilter !== 'all' && tx.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const matchesReceipt = tx.receipt_number.toLowerCase().includes(q);
      const matchesRef = (tx.payment_reference ?? '').toLowerCase().includes(q);
      const matchesProduct = row.items.some(
        (i) =>
          i.product_name_snapshot.toLowerCase().includes(q) ||
          i.sku_snapshot.toLowerCase().includes(q),
      );
      return matchesReceipt || matchesRef || matchesProduct;
    });
  }, [enrichedRows, dateScope, selectedDate, paymentFilter, statusFilter, search]);

  const summary = useMemo(() => {
    let grossTotal = 0;
    let refundTotal = 0;
    let pendingSyncCount = 0;

    for (const row of filteredRows) {
      grossTotal += row.transaction.grand_total;
      refundTotal += row.refundTotal;
      if (row.transaction.sync_status !== 'synced') {
        pendingSyncCount += 1;
      }
    }

    return {
      count: filteredRows.length,
      grossTotal,
      refundTotal,
      netTotal: Math.max(0, grossTotal - refundTotal),
      pendingSyncCount,
    };
  }, [filteredRows]);

  const activeDateQuickTab =
    dateScope === 'all'
      ? 'all'
      : selectedDate === todayKey
        ? 'today'
        : selectedDate === yesterdayKey
          ? 'yesterday'
          : 'custom';

  const handleOpenReceipt = async (transactionId: string) => {
    const detail = await getTransactionDetail(transactionId, db);
    if (detail) {
      setReceiptDetail(detail);
    } else {
      showToast('Data struk tidak ditemukan di perangkat.', 'error');
    }
  };

  if (!data) {
    return <LoadingState label="Memuat riwayat transaksi dari penyimpanan lokal..." />;
  }

  const selectedRow = selectedTxId ? rowById.get(selectedTxId) ?? null : null;
  const refundTargetRow = refundTargetId ? rowById.get(refundTargetId) ?? null : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Riwayat Transaksi"
        description={
          dateScope === 'all'
            ? 'Menampilkan seluruh transaksi yang tersimpan di perangkat.'
            : `Transaksi lokal untuk ${formatDateOnlyId(selectedDate)}.`
        }
      />

      {/* Pemilih Tanggal & Pintasan Hari */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            ariaLabel="Rentang tanggal riwayat"
            size="sm"
            value={activeDateQuickTab === 'custom' ? 'today' : activeDateQuickTab}
            onChange={(val) => {
              if (val === 'all') {
                setDateScope('all');
              } else if (val === 'yesterday') {
                setDateScope('day');
                setSelectedDate(yesterdayKey);
              } else {
                setDateScope('day');
                setSelectedDate(todayKey);
              }
            }}
            items={[
              { value: 'today', label: 'Hari Ini' },
              { value: 'yesterday', label: 'Kemarin' },
              { value: 'all', label: 'Semua Hari' },
            ]}
          />

          <div className="inline-flex items-center gap-1 rounded-box border border-base-300 bg-base-100 p-1">
            <IconButton
              size="sm"
              label="Hari sebelumnya"
              onClick={() => {
                setDateScope('day');
                setSelectedDate((prev) => shiftLocalDateKey(prev, -1));
              }}
              icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
            />
            <label className="inline-flex items-center gap-1.5 px-2 text-xs sm:text-sm font-medium text-base-content">
              <Calendar className="w-3.5 h-3.5 text-base-content/60 shrink-0" aria-hidden="true" />
              <input
                type="date"
                aria-label="Pilih tanggal transaksi"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setDateScope('day');
                    setSelectedDate(e.target.value);
                  }
                }}
                className="bg-transparent outline-none text-xs sm:text-sm font-money cursor-pointer"
              />
            </label>
            <IconButton
              size="sm"
              label="Hari berikutnya"
              disabled={dateScope === 'day' && selectedDate >= todayKey}
              onClick={() => {
                setDateScope('day');
                setSelectedDate((prev) => shiftLocalDateKey(prev, 1));
              }}
              icon={<ChevronRight className="w-4 h-4" aria-hidden="true" />}
            />
          </div>
        </div>

        <div className="w-full lg:max-w-sm">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Cari nomor struk, produk, atau referensi..."
          />
        </div>
      </div>

      {/* Ringkasan KPI Ringkas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Jumlah Transaksi</p>
          <p className="mt-1 text-2xl font-bold font-money tabular-nums text-base-content">
            {formatNumberId(summary.count)}
          </p>
        </div>
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Penjualan Bersih</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-primary truncate">
            <MoneyText amount={summary.netTotal} />
          </p>
        </div>
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Total Refund</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-error truncate">
            <MoneyText amount={summary.refundTotal} />
          </p>
        </div>
        <div className="rounded-box border border-base-300 bg-base-100 p-4">
          <p className="text-xs font-medium text-base-content/65">Menunggu Sinkronisasi</p>
          <p
            className={`mt-1 text-2xl font-bold font-money tabular-nums ${
              summary.pendingSyncCount > 0 ? 'text-warning' : 'text-success'
            }`}
          >
            {formatNumberId(summary.pendingSyncCount)}
          </p>
        </div>
      </div>

      {/* Filter Metode Pembayaran & Status */}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          ariaLabel="Filter metode pembayaran"
          size="sm"
          value={paymentFilter}
          onChange={setPaymentFilter}
          items={[
            { value: 'all', label: 'Semua Bayar' },
            { value: 'cash', label: 'Tunai' },
            { value: 'bank_transfer_manual', label: 'Transfer' },
            { value: 'qris_manual', label: 'QRIS' },
          ]}
        />
        <Tabs
          ariaLabel="Filter status transaksi"
          size="sm"
          value={statusFilter}
          onChange={setStatusFilter}
          items={[
            { value: 'all', label: 'Semua Status' },
            { value: 'completed', label: 'Selesai' },
            { value: 'partially_refunded', label: 'Refund Sebagian' },
            { value: 'refunded', label: 'Refund Penuh' },
          ]}
        />
      </div>

      {/* Tabel Desktop */}
      <div className="hidden md:block">
        <DataTable
          caption="Daftar riwayat transaksi lokal"
          rows={filteredRows}
          rowKey={(row) => row.transaction.id}
          onRowClick={(row) => setSelectedTxId(row.transaction.id)}
          emptyState={
            <EmptyState
              icon={<ReceiptText className="w-6 h-6" aria-hidden="true" />}
              title="Belum ada transaksi"
              description={
                dateScope === 'day'
                  ? `Belum ada transaksi yang tercatat pada ${formatDateOnlyId(selectedDate)}.`
                  : 'Belum ada transaksi yang sesuai filter pencarian.'
              }
            />
          }
          columns={[
            {
              key: 'receipt',
              header: 'Nomor Struk & Waktu',
              render: (row) => (
                <div className="min-w-0">
                  <p className="font-semibold font-money text-base-content">
                    {row.transaction.receipt_number}
                  </p>
                  <p className="text-xs text-base-content/65">
                    {dateScope === 'day'
                      ? formatTimeOnlyId(row.transaction.created_at)
                      : formatDateTimeId(row.transaction.created_at)}{' '}
                    · {row.itemUnits} item
                  </p>
                </div>
              ),
            },
            {
              key: 'payment',
              header: 'Pembayaran',
              render: (row) => (
                <div>
                  <span className="text-sm text-base-content">
                    {formatPaymentMethodLabel(row.transaction.payment_method)}
                  </span>
                  {row.transaction.payment_reference && (
                    <p className="text-xs text-base-content/60 font-money truncate max-w-[180px]">
                      Ref: {row.transaction.payment_reference}
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={getStatusBadgeVariant(row.transaction.status)} size="xs">
                    {formatTransactionStatusLabel(row.transaction.status)}
                  </Badge>
                  <Badge variant={getSyncBadgeVariant(row.transaction.sync_status)} size="xs">
                    {formatSyncStatusLabel(row.transaction.sync_status)}
                  </Badge>
                </div>
              ),
            },
            {
              key: 'total',
              header: 'Total',
              align: 'right',
              render: (row) => (
                <div className="text-right">
                  <MoneyText amount={row.netTotal} className="font-bold text-base-content" />
                  {row.refundTotal > 0 && (
                    <p className="text-[11px] text-error font-money">
                      Refund -<MoneyText amount={row.refundTotal} />
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Aksi',
              align: 'right',
              render: (row) => (
                <div
                  className="flex items-center justify-end gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <IconButton
                    size="sm"
                    label={`Lihat detail ${row.transaction.receipt_number}`}
                    onClick={() => setSelectedTxId(row.transaction.id)}
                    icon={<Eye className="w-4 h-4" aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    label={`Lihat struk ${row.transaction.receipt_number}`}
                    onClick={() => void handleOpenReceipt(row.transaction.id)}
                    icon={<Printer className="w-4 h-4" aria-hidden="true" />}
                  />
                  {canRefund && row.transaction.status !== 'refunded' && (
                    <IconButton
                      size="sm"
                      label={`Refund ${row.transaction.receipt_number}`}
                      className="text-error hover:bg-error/10"
                      onClick={() => setRefundTargetId(row.transaction.id)}
                      icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
                    />
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Daftar Kartu Mobile */}
      <div className="md:hidden space-y-2.5">
        {filteredRows.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="w-6 h-6" aria-hidden="true" />}
            title="Belum ada transaksi"
            description="Tidak ada transaksi yang cocok pada tanggal atau filter ini."
          />
        ) : (
          filteredRows.map((row) => (
            <div
              key={row.transaction.id}
              className="rounded-box border border-base-300 bg-base-100 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTxId(row.transaction.id)}
                  className="min-w-0 text-left flex-1"
                >
                  <p className="font-semibold font-money text-sm text-base-content truncate">
                    {row.transaction.receipt_number}
                  </p>
                  <p className="text-xs text-base-content/65 mt-0.5">
                    {dateScope === 'day'
                      ? formatTimeOnlyId(row.transaction.created_at)
                      : formatDateTimeId(row.transaction.created_at)}{' '}
                    · {formatPaymentMethodLabel(row.transaction.payment_method)} · {row.itemUnits}{' '}
                    item
                  </p>
                </button>
                <div className="text-right shrink-0">
                  <MoneyText amount={row.netTotal} className="text-base font-bold text-base-content" />
                  {row.refundTotal > 0 && (
                    <p className="text-[11px] text-error font-money">
                      -<MoneyText amount={row.refundTotal} />
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-base-300/70">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={getStatusBadgeVariant(row.transaction.status)} size="xs">
                    {formatTransactionStatusLabel(row.transaction.status)}
                  </Badge>
                  <Badge variant={getSyncBadgeVariant(row.transaction.sync_status)} size="xs">
                    {formatSyncStatusLabel(row.transaction.sync_status)}
                  </Badge>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setSelectedTxId(row.transaction.id)}
                  >
                    Detail
                  </Button>
                  <IconButton
                    size="sm"
                    label={`Struk ${row.transaction.receipt_number}`}
                    onClick={() => void handleOpenReceipt(row.transaction.id)}
                    icon={<Printer className="w-4 h-4" aria-hidden="true" />}
                  />
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modals */}
      <TransactionDetailModal
        open={selectedRow !== null}
        onClose={() => setSelectedTxId(null)}
        transaction={selectedRow?.transaction ?? null}
        items={selectedRow?.items ?? []}
        refunds={selectedRow?.refunds ?? []}
        canRefund={canRefund}
        onOpenReceipt={(txId) => void handleOpenReceipt(txId)}
        onOpenRefund={(tx) => {
          setSelectedTxId(null);
          setRefundTargetId(tx.id);
        }}
      />

      <RefundModal
        open={refundTargetRow !== null}
        onClose={() => setRefundTargetId(null)}
        transaction={refundTargetRow?.transaction ?? null}
        items={refundTargetRow?.items ?? []}
        existingRefunds={refundTargetRow?.refunds ?? []}
        onRefunded={(result) => {
          showToast(
            `Refund ${result.updatedTransaction.receipt_number} berhasil dicatat dan stok dikembalikan.`,
            'success',
          );
        }}
      />

      <ReceiptModal
        open={receiptDetail !== null}
        onClose={() => setReceiptDetail(null)}
        detail={receiptDetail}
        settings={data.settings}
        isNewCheckout={false}
      />
    </div>
  );
}
