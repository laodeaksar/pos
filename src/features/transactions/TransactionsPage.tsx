import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  Printer,
  ReceiptText,
} from 'lucide-react';
import {
  Alert,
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
  StatCard,
  Tabs,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { ReceiptModal } from '@/features/pos/ReceiptModal';
import { getLocalDateKey, shiftLocalDateKey } from '@/features/reports/reports.logic';
import { useLiveQuery } from 'dexie-react-hooks';
import { getPosDatabase } from '@/lib/db/database';
import {
  matchesTransactionHeaderSearch,
  matchesTransactionItemSearch,
  searchTransactionIdsIndexed,
} from '@/lib/db/search.repo';
import { usePosLiveQueryState } from '@/lib/db/usePosLiveQuery';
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
  listHistorySnapshotByDateRange,
  listHistorySnapshotByTransactionIds,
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
import { createTransactionColumns } from './transactions.columns';

type DateScope = 'day' | 'all';
type PaymentFilter = 'all' | PaymentMethod;
type StatusFilter = 'all' | TransactionStatus;

export interface EnrichedTransactionRow {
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
  // Teks pencarian state lokal, bukan URL: mengetik/Backspace tidak memicu
  // navigasi router (akar crash SearchInput di Chrome Android).
  const [search, setSearch] = useState('');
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
        resetScroll: false,
      });
    },
    [navigate, selectedDate, todayKey],
  );

  const setPaymentFilter = useCallback(
    (next: PaymentFilter) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          payment: next === 'all' ? undefined : next,
        }),
        replace: true,
        resetScroll: false,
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
        resetScroll: false,
      });
    },
    [navigate],
  );

  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [refundTargetId, setRefundTargetId] = useState<string | null>(null);
  const [receiptDetail, setReceiptDetail] = useState<CompletedTransactionDetail | null>(null);

  const trimmedSearch = search.trim();
  const [debouncedAllScopeSearch, setDebouncedAllScopeSearch] = useState('');
  useEffect(() => {
    if (dateScope !== 'all') {
      setDebouncedAllScopeSearch('');
      return;
    }
    if (!trimmedSearch) {
      setDebouncedAllScopeSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedAllScopeSearch(trimmedSearch);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [dateScope, trimmedSearch]);

  const { data, error: dataError } = usePosLiveQueryState(async () => {
    const activePayment = paymentFilter !== 'all' ? paymentFilter : undefined;
    const activeStatus = statusFilter !== 'all' ? statusFilter : undefined;

    const [snapshot, settings] = await Promise.all([
      dateScope === 'day'
        ? listHistorySnapshotByDateRange(
            {
              startDateKey: selectedDate,
              endDateKey: selectedDate,
              paymentMethod: activePayment,
              status: activeStatus,
            },
            db,
          )
        : debouncedAllScopeSearch
          ? searchTransactionIdsIndexed(debouncedAllScopeSearch, db).then((matchedIds) =>
              listHistorySnapshotByTransactionIds(
                matchedIds,
                { paymentMethod: activePayment, status: activeStatus },
                db,
              ),
            )
          : listHistorySnapshotByDateRange(
              { paymentMethod: activePayment, status: activeStatus },
              db,
            ),
      getStoreSettings(db),
    ]);
    return { ...snapshot, settings };
  }, [dateScope, selectedDate, paymentFilter, statusFilter, debouncedAllScopeSearch]);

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

  const searchSuggestions = useMemo(
    () => enrichedRows.map((row) => row.transaction.receipt_number),
    [enrichedRows],
  );

  const selectedTxIsSplit = Boolean(selectedTxId && rowById.get(selectedTxId)?.transaction.is_split_payment);
  const selectedTxPayments = useLiveQuery(
    () => (selectedTxId && selectedTxIsSplit ? db.transaction_payments.where('transaction_id').equals(selectedTxId).toArray() : []),
    [selectedTxId, selectedTxIsSplit],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim();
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
      return (
        matchesTransactionHeaderSearch(tx, q) ||
        row.items.some((item) => matchesTransactionItemSearch(item, q))
      );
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

  const transactionColumns = useMemo(
    () =>
      createTransactionColumns({
        dateScope,
        canRefund,
        onShowDetail: setSelectedTxId,
        onOpenReceipt: (transactionId) => void handleOpenReceipt(transactionId),
        onRefund: setRefundTargetId,
      }),
    // handleOpenReceipt membaca state terbaru lewat closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dateScope, canRefund],
  );

  if (dataError && !data) {
    return (
      <Alert
        variant="error"
        title="Gagal Membaca Riwayat Transaksi Lokal"
        action={
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Muat Ulang
          </Button>
        }
      >
        {dataError.message}
      </Alert>
    );
  }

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
        <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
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
            placeholder="Cari nomor struk atau produk"
            suggestions={searchSuggestions}
          />
        </div>
      </div>

      {/* Ringkasan KPI Ringkas */}
      <div {...stylex.props(u.grid, u.grid_cols_2, u.lg_grid_cols_4, u.gap_3, u.combo_grid_cols_2_lg_grid_cols_4)}>
        <StatCard
          label="Jumlah Transaksi"
          value={formatNumberId(summary.count)}
        />
        <StatCard
          label="Penjualan Bersih"
          tone="primary"
          value={<MoneyText amount={summary.netTotal} />}
        />
        <StatCard
          label="Total Refund"
          tone={summary.refundTotal > 0 ? 'error' : 'default'}
          value={<MoneyText amount={summary.refundTotal} />}
        />
        <StatCard
          label="Menunggu Sinkronisasi"
          tone={summary.pendingSyncCount > 0 ? 'warning' : 'success'}
          value={formatNumberId(summary.pendingSyncCount)}
        />
      </div>

      {/* Filter Metode Pembayaran & Status */}
      <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_3)}>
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
          resetPageKey={`${search}|${dateScope}|${selectedDate}|${paymentFilter}|${statusFilter}`}
          pageSize={25}
          caption="Daftar riwayat transaksi lokal"
          rows={filteredRows}
          rowKey={(row) => row.transaction.id}
          emptyState={
            <EmptyState
              icon={<ReceiptText {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Belum ada transaksi"
              description={
                dateScope === 'day'
                  ? `Belum ada transaksi yang tercatat pada ${formatDateOnlyId(selectedDate)}.`
                  : 'Belum ada transaksi yang sesuai filter pencarian.'
              }
            />
          }
          columns={transactionColumns}
        />
      </div>

      {/* Daftar Kartu Mobile */}
      <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
        {filteredRows.length === 0 ? (
          <EmptyState
            icon={<ReceiptText {...stylex.props(u.size_6)} aria-hidden="true" />}
            title="Belum ada transaksi"
            description="Tidak ada transaksi yang cocok pada tanggal atau filter ini."
          />
        ) : (
          filteredRows.map((row) => (
            <div
              key={row.transaction.id}
              {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_3_5)} data-sx="space-y-2.5"
            >
              <div
                {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2, u.w_full, u.text_left)}
              >
                <div {...stylex.props(u.min_w_0, u.flex_1)}>
                  <p {...stylex.props(u.font_semibold, u.font_money, u.text_sm, u.text_base_content, u.truncate)}>
                    {row.transaction.receipt_number}
                  </p>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                    {dateScope === 'day'
                      ? formatTimeOnlyId(row.transaction.created_at)
                      : formatDateTimeId(row.transaction.created_at)}{' '}
                    · {formatPaymentMethodLabel(row.transaction.payment_method)} ·{' '}
                    {formatNumberId(row.itemUnits)} item
                  </p>
                </div>
                <div {...stylex.props(u.text_right, u.shrink_0)}>
                  <MoneyText amount={row.netTotal} className={[u.text_base, u.font_bold, u.text_base_content]} />
                  {row.refundTotal > 0 && (
                    <p {...stylex.props(u.text_xs, u.text_error, u.font_money)}>
                      -<MoneyText amount={row.refundTotal} />
                    </p>
                  )}
                </div>
              </div>

              <div {...stylex.props(u.flex_between, u.flex_wrap, u.gap_2, u.pt_2, u.border_t, u.border_base_300_70)}>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1_5)}>
                  <Badge variant={getStatusBadgeVariant(row.transaction.status)} size="xs">
                    {formatTransactionStatusLabel(row.transaction.status)}
                  </Badge>
                  <Badge variant={getSyncBadgeVariant(row.transaction.sync_status)} size="xs">
                    {formatSyncStatusLabel(row.transaction.sync_status)}
                  </Badge>
                </div>

                <div {...stylex.props(u.flex_center_y, u.gap_1)}>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setSelectedTxId(row.transaction.id)}
                  >
                    Detail
                  </Button>
                  <IconButton
                    size="sm"
                    variant="ghost"
                    label={`Struk ${row.transaction.receipt_number}`}
                    onClick={() => void handleOpenReceipt(row.transaction.id)}
                    icon={<Printer {...stylex.props(u.size_4)} aria-hidden="true" />}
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
        payments={selectedTxPayments ?? []}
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
