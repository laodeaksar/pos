import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Eye,
  Printer,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import {
  Badge,
  Button,
  Calendar,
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

  const routeSearch = useSearch({ from: '/_app/riwayat' });
  const navigate = useNavigate({ from: '/riwayat' });

  const dateScope: DateScope = routeSearch.scope ?? 'day';
  const selectedDate =
    routeSearch.date && routeSearch.date <= todayKey ? routeSearch.date : todayKey;
  const search = routeSearch.q ?? '';
  const paymentFilter: PaymentFilter = routeSearch.payment ?? 'all';
  const statusFilter: StatusFilter = routeSearch.status ?? 'all';

  const setDateAndScope = useCallback(
    (nextScope: DateScope, nextDate?: string) => {
      void navigate({
        search: (prev) => {
          if (nextScope === 'all') {
            return { ...prev, scope: 'all', date: undefined };
          }
          const rawDate = nextDate ?? selectedDate;
          const clampedDate = rawDate > todayKey ? todayKey : rawDate;
          return {
            ...prev,
            scope: undefined,
            date: clampedDate === todayKey ? undefined : clampedDate,
          };
        },
        replace: true,
      });
    },
    [navigate, selectedDate, todayKey],
  );

  const setSearch = useCallback(
    (next: string) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          q: next.trim().length > 0 ? next : undefined,
        }),
        replace: true,
      });
    },
    [navigate],
  );

  const setPaymentFilter = useCallback(
    (next: PaymentFilter) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          payment: next === 'all' ? undefined : next,
        }),
        replace: true,
      });
    },
    [navigate],
  );

  const setStatusFilter = useCallback(
    (next: StatusFilter) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          status: next === 'all' ? undefined : next,
        }),
        replace: true,
      });
    },
    [navigate],
  );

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
    <div data-sx="space-y-5">
      <PageHeader
        title="Riwayat Transaksi"
        description={
          dateScope === 'all'
            ? 'Menampilkan seluruh transaksi yang tersimpan di perangkat.'
            : `Transaksi lokal untuk ${formatDateOnlyId(selectedDate)}.`
        }
      />

      {/* Pemilih Tanggal & Pintasan Hari */}
      <div {...stylex.props(u.flex, u.flex_col, u.gap_3, u.lg_flex_row, u.lg_items_center, u.lg_justify_between, u.combo_flex_col_lg_flex_row)}>
        <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2)}>
          <Tabs
            ariaLabel="Rentang tanggal riwayat"
            size="sm"
            value={activeDateQuickTab === 'custom' ? 'today' : activeDateQuickTab}
            onChange={(val) => {
              if (val === 'all') {
                setDateAndScope('all');
              } else if (val === 'yesterday') {
                setDateAndScope('day', yesterdayKey);
              } else {
                setDateAndScope('day', todayKey);
              }
            }}
            items={[
              { value: 'today', label: 'Hari Ini' },
              { value: 'yesterday', label: 'Kemarin' },
              { value: 'all', label: 'Semua Hari' },
            ]}
          />

          <Calendar
            value={selectedDate}
            onChange={(nextDate) => {
              setDateAndScope('day', nextDate);
            }}
            maxDate={todayKey}
            todayKey={todayKey}
            showDayNavigation
            disableNextDay={dateScope === 'day' && selectedDate >= todayKey}
            ariaLabel="Pilih tanggal transaksi"
          />
        </div>

        <div {...stylex.props(u.w_full, u.lg_max_w_sm)}>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Cari nomor struk, produk, atau referensi..."
          />
        </div>
      </div>

      {/* Ringkasan KPI Ringkas */}
      <div {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Jumlah Transaksi</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, u.text_base_content)}>
            {formatNumberId(summary.count)}
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Penjualan Bersih</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.sm_text_2xl, u.font_bold, u.text_primary, u.truncate, u.combo_text_xl_sm_text_2xl)}>
            <MoneyText amount={summary.netTotal} />
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total Refund</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.sm_text_2xl, u.font_bold, u.text_error, u.truncate, u.combo_text_xl_sm_text_2xl)}>
            <MoneyText amount={summary.refundTotal} />
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Menunggu Sinkronisasi</p>
          <p
            {...stylex.props(u.mt_1, u.text_2xl, u.font_bold, u.font_money, u.tabular_nums, (summary.pendingSyncCount > 0) && u.text_warning, !(summary.pendingSyncCount > 0) && u.text_success)}
          >
            {formatNumberId(summary.pendingSyncCount)}
          </p>
        </div>
      </div>

      {/* Filter Metode Pembayaran & Status */}
      <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_3)}>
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
      <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
        <DataTable
          caption="Daftar riwayat transaksi lokal"
          rows={filteredRows}
          rowKey={(row) => row.transaction.id}
          onRowClick={(row) => setSelectedTxId(row.transaction.id)}
          emptyState={
            <EmptyState
              icon={<ReceiptText {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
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
                <div {...stylex.props(u.min_w_0)}>
                  <p {...stylex.props(u.font_semibold, u.font_money, u.text_base_content)}>
                    {row.transaction.receipt_number}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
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
                  <span {...stylex.props(u.text_sm, u.text_base_content)}>
                    {formatPaymentMethodLabel(row.transaction.payment_method)}
                  </span>
                  {row.transaction.payment_reference && (
                    <p {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money, u.truncate, u.max_w_180px)}>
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
                <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1_5)}>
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
                <div {...stylex.props(u.text_right)}>
                  <MoneyText amount={row.netTotal} className={[u.font_bold, u.text_base_content]} />
                  {row.refundTotal > 0 && (
                    <p {...stylex.props(u.text_11px, u.text_error, u.font_money)}>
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
                  {...stylex.props(u.flex, u.items_center, u.justify_end, u.gap_1)}
                  onClick={(e) => e.stopPropagation()}
                >
                  <IconButton
                    size="sm"
                    label={`Lihat detail ${row.transaction.receipt_number}`}
                    onClick={() => setSelectedTxId(row.transaction.id)}
                    icon={<Eye {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    label={`Lihat struk ${row.transaction.receipt_number}`}
                    onClick={() => void handleOpenReceipt(row.transaction.id)}
                    icon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  {canRefund && row.transaction.status !== 'refunded' && (
                    <IconButton
                      size="sm"
                      label={`Refund ${row.transaction.receipt_number}`}
                      className={[u.text_error, u.hover_bg_error_10]}
                      onClick={() => setRefundTargetId(row.transaction.id)}
                      icon={<RotateCcw {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                    />
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Daftar Kartu Mobile */}
      <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
        {filteredRows.length === 0 ? (
          <EmptyState
            icon={<ReceiptText {...stylex.props(u.w_6, u.h_6)} aria-hidden="true" />}
            title="Belum ada transaksi"
            description="Tidak ada transaksi yang cocok pada tanggal atau filter ini."
          />
        ) : (
          filteredRows.map((row) => (
            <div
              key={row.transaction.id}
              {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100, u.p_3_5)} data-sx="space-y-2.5"
            >
              <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                <button
                  type="button"
                  onClick={() => setSelectedTxId(row.transaction.id)}
                  {...stylex.props(u.min_w_0, u.text_left, u.flex_1)}
                >
                  <p {...stylex.props(u.font_semibold, u.font_money, u.text_sm, u.text_base_content, u.truncate)}>
                    {row.transaction.receipt_number}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                    {dateScope === 'day'
                      ? formatTimeOnlyId(row.transaction.created_at)
                      : formatDateTimeId(row.transaction.created_at)}{' '}
                    · {formatPaymentMethodLabel(row.transaction.payment_method)} · {row.itemUnits}{' '}
                    item
                  </p>
                </button>
                <div {...stylex.props(u.text_right, u.shrink_0)}>
                  <MoneyText amount={row.netTotal} className={[u.text_base, u.font_bold, u.text_base_content]} />
                  {row.refundTotal > 0 && (
                    <p {...stylex.props(u.text_11px, u.text_error, u.font_money)}>
                      -<MoneyText amount={row.refundTotal} />
                    </p>
                  )}
                </div>
              </div>

              <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.justify_between, u.gap_2, u.pt_2, u.border_t, u.border_base_300_70)}>
                <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1_5)}>
                  <Badge variant={getStatusBadgeVariant(row.transaction.status)} size="xs">
                    {formatTransactionStatusLabel(row.transaction.status)}
                  </Badge>
                  <Badge variant={getSyncBadgeVariant(row.transaction.sync_status)} size="xs">
                    {formatSyncStatusLabel(row.transaction.sync_status)}
                  </Badge>
                </div>

                <div {...stylex.props(u.flex, u.items_center, u.gap_1)}>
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
                    icon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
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
