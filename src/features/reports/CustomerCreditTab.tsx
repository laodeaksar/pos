import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { HandCoins, History, Pencil, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  IconButton,
  LoadingState,
  MoneyText,
  SearchInput,
  Tabs,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { buildCreditReportSummary } from '@/lib/customer-credit';
import {
  listAllCreditPayments,
  listCreditCustomers,
  listCustomerCredits,
} from '@/lib/db/credits.repo';
import { searchCustomerCreditsIndexed } from '@/lib/db/search.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { CustomerCreditRecord } from '@/lib/db/schema';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { evaluateDueStatus, isDueUrgent } from '@/lib/due-date';
import { customerCreditLayoutStyles as layoutStyles } from '@/styles/controls/card';
import { u } from '@/styles/utilities';
import { CreditCorrectionModal } from './CreditCorrectionModal';
import { createCustomerCreditColumns } from './customer-credit.columns';
import {
  CREDIT_STATUS_BADGE_VARIANT,
  CREDIT_STATUS_LABELS,
  filterCustomerCredits,
  type CreditStatusFilter,
} from './customer-credit.schemas';
import { CustomerCreditDetailModal } from './CustomerCreditDetailModal';
import { DeleteCreditModal } from './DeleteCreditModal';
import { ManualCreditModal } from './ManualCreditModal';

export interface CustomerCreditTabProps {
  manualModalOpen?: boolean;
  onManualModalOpenChange?: (open: boolean) => void;
}

/**
 * Laporan + daftar Utang Pelanggan (tab Laporan > Utang Pelanggan, hanya
 * dirender saat saklar fitur aktif). Terpisah dari laporan penjualan:
 * total sisa, per pelanggan, lunas/belum, dan riwayat pembayaran cicilan.
 * Kasir boleh mencatat cicilan; utang manual/koreksi/hapus khusus Admin.
 */
export function CustomerCreditTab({
  manualModalOpen: controlledManualModalOpen,
  onManualModalOpenChange,
}: CustomerCreditTabProps = {}) {
  const { isAdmin } = useAuth();
  const db = getPosDatabase();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CreditStatusFilter>('all');

  const [internalManualModalOpen, setInternalManualModalOpen] = useState(false);
  const manualModalOpen = controlledManualModalOpen ?? internalManualModalOpen;
  const setManualModalOpen = (open: boolean) => {
    setInternalManualModalOpen(open);
    onManualModalOpenChange?.(open);
  };
  const [detailCreditId, setDetailCreditId] = useState<string | null>(null);
  const [correctCreditId, setCorrectCreditId] = useState<string | null>(null);
  const [deleteCreditId, setDeleteCreditId] = useState<string | null>(null);

  const data = useLiveQuery(async () => {
    const [credits, customers, payments] = await Promise.all([
      listCustomerCredits({}, db),
      listCreditCustomers({ includeInactive: true }, db),
      listAllCreditPayments(db),
    ]);
    return { credits, customers, payments };
  }, []);

  const summary = useMemo(
    () => (data ? buildCreditReportSummary(data.credits) : null),
    [data],
  );

  const indexedCreditIds = useLiveQuery(async () => {
    const q = search.trim();
    if (!q) return null;
    const matched = await searchCustomerCreditsIndexed(q, db);
    return new Set(matched.map((item) => item.id));
  }, [search]);

  const filteredCredits = useMemo(() => {
    if (!data) return [];
    const q = search.trim();
    if (q && indexedCreditIds) {
      return data.credits.filter((credit) => {
        if (statusFilter !== 'all' && credit.status !== statusFilter) return false;
        return indexedCreditIds.has(credit.id);
      });
    }
    return filterCustomerCredits(data.credits, { search, status: statusFilter });
  }, [data, search, statusFilter, indexedCreditIds]);

  const customerSuggestions = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.credits.map((credit) => credit.customer_name_snapshot)));
  }, [data]);

  const detailCredit = useMemo(
    () => data?.credits.find((credit) => credit.id === detailCreditId) ?? null,
    [data, detailCreditId],
  );
  const detailPayments = useMemo(
    () =>
      detailCredit
        ? (data?.payments.filter((payment) => payment.credit_id === detailCredit.id) ?? [])
        : [],
    [data, detailCredit],
  );
  const correctCredit = useMemo(
    () => data?.credits.find((credit) => credit.id === correctCreditId) ?? null,
    [data, correctCreditId],
  );
  const deleteCredit = useMemo(
    () => data?.credits.find((credit) => credit.id === deleteCreditId) ?? null,
    [data, deleteCreditId],
  );

  const columns = useMemo(
    () =>
      createCustomerCreditColumns({
        isAdmin,
        phoneByCustomerId: new Map(
          (data?.customers ?? []).map((customer) => [customer.id, customer.phone]),
        ),
        onOpenDetail: (credit: CustomerCreditRecord) => setDetailCreditId(credit.id),
        onOpenCorrect: (credit: CustomerCreditRecord) => setCorrectCreditId(credit.id),
        onOpenDelete: (credit: CustomerCreditRecord) => setDeleteCreditId(credit.id),
      }),
    [isAdmin, data?.customers],
  );

  if (!data || !summary) {
    return <LoadingState label="Memuat data utang pelanggan dari database lokal..." />;
  }

  const hasActiveFilter = search.trim().length > 0 || statusFilter !== 'all';

  return (
    <div data-sx="space-y-4">
      {/* KPI Ringkasan Utang */}
      <div
        {...stylex.props(
          u.grid,
          u.grid_cols_3,
          u.lg_grid_cols_5,
          u.gap_3,
          u.combo_grid_cols_3_lg_grid_cols_5,
        )}
      >
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4, u.combo_col_span_3_lg_col_span_2)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Total Sisa Utang</p>
          <p {...stylex.props(u.mt_1, u.text_2xl, u.sm_text_3xl, u.font_bold, u.text_base_content, u.truncate, u.combo_text_2xl_sm_text_3xl)}>
            <MoneyText variant="large" amount={summary.totalOutstanding} />
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
            dari pokok <MoneyText amount={summary.totalPrincipal} />
          </p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Belum Lunas</p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.font_bold, u.font_money, u.tabular_nums)}>
            {formatNumberId(summary.unsettledCount)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>catatan utang</p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>Sudah Lunas</p>
          <p
            {...stylex.props(
              u.mt_1,
              u.text_xl,
              u.font_bold,
              u.font_money,
              u.tabular_nums,
              summary.settledCount > 0 ? u.text_success : u.text_base_content,
            )}
          >
            {formatNumberId(summary.settledCount)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>catatan utang</p>
        </div>
        <div {...stylex.props(u.rounded_box, u.border_default, u.bg_base_100, u.p_4)}>
          <p {...stylex.props(u.text_xs, u.font_medium, u.text_base_content_65)}>
            Pelanggan Berutang
          </p>
          <p {...stylex.props(u.mt_1, u.text_xl, u.font_bold, u.font_money, u.tabular_nums)}>
            {formatNumberId(summary.perCustomer.filter((row) => row.outstandingTotal > 0).length)}
          </p>
          <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>masih punya sisa</p>
        </div>
      </div>

      {(() => {
        const overdue = data.credits.filter(
          (credit) =>
            evaluateDueStatus({
              dueDate: credit.due_date,
              outstandingAmount: credit.outstanding_amount,
            }).status === 'overdue',
        );
        const dueSoon = data.credits.filter(
          (credit) =>
            evaluateDueStatus({
              dueDate: credit.due_date,
              outstandingAmount: credit.outstanding_amount,
            }).status === 'due_soon',
        );
        if (overdue.length === 0 && dueSoon.length === 0) return null;
        return (
          <div
            {...stylex.props(
              u.rounded_box,
              u.border,
              overdue.length > 0 ? u.border_error_40 : u.border_warning_40,
              overdue.length > 0 ? u.bg_error_5 : u.bg_warning_5,
              u.p_4,
            )}
          >
            <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
              {overdue.length > 0
                ? `${overdue.length} utang lewat jatuh tempo`
                : `${dueSoon.length} utang jatuh tempo dalam 3 hari`}
              {overdue.length > 0 && dueSoon.length > 0
                ? ` · ${dueSoon.length} jatuh tempo dalam 3 hari`
                : ''}
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
              Gunakan tombol WhatsApp pada baris utang untuk mengirim pengingat ke pelanggan.
            </p>
          </div>
        );
      })()}

      {/* Ringkasan per Pelanggan */}
      <Card
        title="Sisa Utang per Pelanggan"
        subtitle="Ketuk nama pelanggan untuk menyaring daftar utang di bawah."
      >
        {summary.perCustomer.length === 0 ? (
          <p {...stylex.props(u.text_sm, u.text_base_content_65, u.py_4, u.text_center)}>
            Belum ada utang pelanggan tercatat.
          </p>
        ) : (
          <div data-sx="divide-y divide-base-300">
            {summary.perCustomer.map((row) => {
              const isSelected = search.trim().toLowerCase() === row.customerName.toLowerCase();
              return (
                <button
                  key={row.customerId}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSearch(isSelected ? '' : row.customerName)}
                  {...stylex.props(
                    layoutStyles.customerRowBtn,
                    u.list_item_py_3_flush,
                    u.flex_between,
                    u.gap_3,
                    u.hover_bg_base_200_45,
                    u.transition_colors,
                  )}
                >
                  <div {...stylex.props(u.min_w_0)}>
                    <p
                      {...stylex.props(
                        u.text_sm,
                        u.font_semibold,
                        isSelected ? u.text_primary : u.text_base_content,
                        u.truncate,
                      )}
                    >
                      {row.customerName}
                    </p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                      {row.unsettledCount} belum lunas · {row.settledCount} lunas
                    </p>
                  </div>
                  <MoneyText
                    amount={row.outstandingTotal}
                    className={[
                      u.text_base,
                      u.font_bold,
                      u.shrink_0,
                      row.outstandingTotal > 0 ? u.text_base_content : u.text_success,
                    ]}
                  />
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Daftar Utang: Toolbar, DataTable Desktop & Kartu Mobile */}
      <div data-sx="space-y-3">
        <div {...stylex.props(layoutStyles.sectionHeader)}>
          <div {...stylex.props(u.min_w_0)}>
            <h2 {...stylex.props(u.text_base, u.font_semibold, u.text_base_content)}>
              Daftar Utang ({formatNumberId(filteredCredits.length)})
            </h2>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Pilih baris atau tekan tombol riwayat untuk melihat cicilan dan mencatat pembayaran.
            </p>
          </div>
        </div>

        {/* Pencarian & Filter Status */}
        <div {...stylex.props(layoutStyles.filterBar)}>
          <div {...stylex.props(layoutStyles.searchBox)}>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Cari pelanggan"
              ariaLabel="Cari utang pelanggan"
              suggestions={customerSuggestions}
            />
          </div>
          <Tabs
            ariaLabel="Filter status utang"
            size="sm"
            value={statusFilter}
            onChange={setStatusFilter}
            items={[
              { value: 'all', label: 'Semua' },
              { value: 'unpaid', label: 'Belum Dibayar' },
              { value: 'partially_paid', label: 'Sebagian' },
              { value: 'settled', label: 'Lunas' },
            ]}
          />
        </div>

        {/* Tabel Desktop (>= 768px) */}
        <div {...stylex.props(u.hidden, u.md_block, u.combo_hidden_md_block)}>
          <DataTable
            caption="Daftar utang pelanggan"
            rows={filteredCredits}
            rowKey={(credit) => credit.id}
            pageSize={10}
            resetPageKey={`${search}|${statusFilter}`}
            onRowClick={(credit) => setDetailCreditId(credit.id)}
            emptyState={
              <EmptyState
                icon={<HandCoins {...stylex.props(u.size_6)} aria-hidden="true" />}
                title={
                  hasActiveFilter
                    ? 'Tidak ada utang yang cocok'
                    : 'Belum ada utang pelanggan'
                }
                description={
                  hasActiveFilter
                    ? 'Ubah kata kunci pencarian atau pilih filter status lain.'
                    : 'Utang muncul dari transaksi bayar sebagian di Kasir atau catatan manual Admin.'
                }
                action={
                  hasActiveFilter ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearch('');
                        setStatusFilter('all');
                      }}
                    >
                      Reset Filter
                    </Button>
                  ) : undefined
                }
              />
            }
            columns={columns}
          />
        </div>

        {/* Daftar Kartu Mobile (< 768px) */}
        <div {...stylex.props(u.md_hidden)} data-sx="space-y-2.5">
          {filteredCredits.length === 0 ? (
            <EmptyState
              icon={<HandCoins {...stylex.props(u.size_6)} aria-hidden="true" />}
              title={
                hasActiveFilter
                  ? 'Tidak ada utang yang cocok'
                  : 'Belum ada utang pelanggan'
              }
              description={
                hasActiveFilter
                  ? 'Ubah kata kunci pencarian atau pilih filter status lain.'
                  : 'Utang muncul dari transaksi bayar sebagian di Kasir atau catatan manual Admin.'
              }
              action={
                hasActiveFilter ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setStatusFilter('all');
                    }}
                  >
                    Reset Filter
                  </Button>
                ) : undefined
              }
            />
          ) : (
            filteredCredits.map((credit) => (
              <div
                key={credit.id}
                {...stylex.props(
                  u.rounded_box,
                  u.border_default,
                  u.bg_base_100,
                  u.p_3_5,
                )}
                data-sx="space-y-2.5"
              >
                {/* Header Kartu */}
                <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                  <div {...stylex.props(u.min_w_0, u.flex_1)}>
                    <p
                      {...stylex.props(
                        u.text_sm,
                        u.font_semibold,
                        u.text_base_content,
                        u.truncate,
                      )}
                    >
                      {credit.customer_name_snapshot}
                    </p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                      {credit.source === 'transaction' ? 'Dari transaksi' : 'Manual Admin'} ·{' '}
                      {formatDateTimeId(credit.created_at)}
                    </p>
                  </div>
                  <Badge variant={CREDIT_STATUS_BADGE_VARIANT[credit.status]} size="sm">
                    {CREDIT_STATUS_LABELS[credit.status]}
                  </Badge>
                </div>

                {/* Ringkasan Pokok & Sisa */}
                <div
                  {...stylex.props(
                    u.grid,
                    u.grid_cols_2,
                    u.gap_2,
                    u.rounded_box,
                    u.bg_base_200_40,
                    u.p_2_5,
                  )}
                >
                  <div {...stylex.props(u.min_w_0)}>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Pokok Utang</p>
                    <MoneyText
                      amount={credit.principal_amount}
                      className={[u.text_sm, u.font_semibold, u.text_base_content]}
                    />
                  </div>
                  <div {...stylex.props(u.min_w_0, u.text_right)}>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Sisa Utang</p>
                    <MoneyText
                      amount={credit.outstanding_amount}
                      className={[
                        u.text_sm,
                        u.font_bold,
                        credit.outstanding_amount <= 0
                          ? u.text_success
                          : isDueUrgent(
                                evaluateDueStatus({
                                  dueDate: credit.due_date,
                                  outstandingAmount: credit.outstanding_amount,
                                }).status,
                              )
                            ? u.text_warning
                            : u.text_base_content,
                      ]}
                    />
                  </div>
                </div>

                {credit.note && (
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
                    Catatan: {credit.note}
                  </p>
                )}

                {/* Aksi Kartu */}
                <div
                  {...stylex.props(
                    u.border_t_default,
                    u.pt_2_5,
                    u.flex_between,
                    u.gap_2,
                  )}
                >
                  <Button
                    variant={credit.outstanding_amount > 0 ? 'primary' : 'outline'}
                    size="xs"
                    leftIcon={<History {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    onClick={() => setDetailCreditId(credit.id)}
                  >
                    {credit.outstanding_amount > 0 ? 'Bayar & Riwayat' : 'Lihat Riwayat'}
                  </Button>
                  {isAdmin && (
                    <div {...stylex.props(u.flex_center_y, u.gap_1)}>
                      <IconButton
                        size="xs"
                        variant="ghost"
                        label={`Koreksi utang ${credit.customer_name_snapshot}`}
                        icon={<Pencil {...stylex.props(u.size_4)} aria-hidden="true" />}
                        onClick={() => setCorrectCreditId(credit.id)}
                      />
                      <IconButton
                        size="xs"
                        variant="ghost"
                        label={`Hapus utang ${credit.customer_name_snapshot}`}
                        icon={
                          <Trash2
                            {...stylex.props(u.size_4, u.text_error)}
                            aria-hidden="true"
                          />
                        }
                        onClick={() => setDeleteCreditId(credit.id)}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modal 1: Detail Riwayat & Bayar Cicilan */}
      <CustomerCreditDetailModal
        open={detailCredit !== null}
        onClose={() => setDetailCreditId(null)}
        credit={detailCredit}
        payments={detailPayments}
        isAdmin={isAdmin}
        onRequestCorrect={(credit) => {
          setDetailCreditId(null);
          setCorrectCreditId(credit.id);
        }}
        onRequestDelete={(credit) => {
          setDetailCreditId(null);
          setDeleteCreditId(credit.id);
        }}
      />

      {/* Modal 2: Catat Utang Manual (Admin) */}
      {isAdmin && (
        <ManualCreditModal
          open={manualModalOpen}
          onClose={() => setManualModalOpen(false)}
          customers={data.customers}
        />
      )}

      {/* Modal 3: Koreksi Pokok Utang (Admin) */}
      {isAdmin && (
        <CreditCorrectionModal
          open={correctCredit !== null}
          onClose={() => setCorrectCreditId(null)}
          credit={correctCredit}
        />
      )}

      {/* Modal 4: Hapus Utang dengan Alasan (Admin) */}
      {isAdmin && (
        <DeleteCreditModal
          open={deleteCredit !== null}
          onClose={() => setDeleteCreditId(null)}
          credit={deleteCredit}
          onDeleted={(deletedId) => {
            if (detailCreditId === deletedId) setDetailCreditId(null);
          }}
        />
      )}
    </div>
  );
}
