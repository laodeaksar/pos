import * as stylex from '@stylexjs/stylex';
import { Badge, Button, MoneyText, columnHelperFor } from '@/components/ui';
import {
  getAccount,
  type AccountBalanceRow,
  type AccountingJournalEntry,
  type AccountingPeriodMetricDelta,
  type TrialBalanceRow,
  type YearEndClosingRow,
} from '@/lib/accounting';
import { formatNumberId, formatShortDateId } from '@/lib/format';
import { u } from '@/styles/utilities';

export interface JournalLineRow {
  id: string;
  entry: AccountingJournalEntry;
  accountCode: string;
  debit: number;
  credit: number;
}

export function flattenJournalLines(entries: AccountingJournalEntry[]): JournalLineRow[] {
  return entries.flatMap((entry) =>
    entry.lines.map((row, index) => ({
      id: `${entry.id}:${index}`,
      entry,
      accountCode: row.account,
      debit: row.debit,
      credit: row.credit,
    })),
  );
}

function moneyCell(amount: number) {
  return (
    <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
      {amount === 0 ? (
        <span {...stylex.props(u.text_base_content_60, u.font_money, u.tabular_nums)}>—</span>
      ) : (
        <MoneyText amount={amount} />
      )}
    </div>
  );
}

const journalHelper = columnHelperFor<JournalLineRow>();

export function createJournalColumns(input: {
  isAdmin: boolean;
  onReverse: (entry: AccountingJournalEntry) => void;
}) {
  return journalHelper.columns([
    journalHelper.accessor((row) => row.entry.dateKey, {
      id: 'dateKey',
      header: 'Tanggal',
      sortFn: 'text',
      cell: ({ row }) => (
        <span {...stylex.props(u.whitespace_nowrap, u.font_money, u.tabular_nums)}>
          {formatShortDateId(row.original.entry.dateKey)}
        </span>
      ),
    }),
    journalHelper.accessor((row) => row.entry.description, {
      id: 'description',
      header: 'Keterangan',
      sortFn: 'text',
      meta: { maxWidth: 320 },
      cell: ({ row }) => {
        const { entry } = row.original;
        return (
          <div {...stylex.props(u.min_w_0)}>
            <p
              title={entry.description}
              {...stylex.props(u.font_medium, u.text_base_content, u.truncate)}
            >
              {entry.description}
            </p>
            <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1, u.mt_0_5)}>
              <Badge variant={entry.source === 'manual' ? 'info' : 'neutral'} size="xs">
                {entry.source === 'manual' ? 'Manual' : 'Otomatis'}
              </Badge>
              <span {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}>
                {entry.sourceLabel}
                {entry.reversedById ? ' · sudah dibatalkan' : ''}
              </span>
            </div>
          </div>
        );
      },
    }),
    journalHelper.accessor((row) => getAccount(row.accountCode)?.label ?? row.accountCode, {
      id: 'account',
      header: 'Akun',
      sortFn: 'text',
      meta: { maxWidth: 220 },
      cell: ({ row }) => {
        const account = getAccount(row.original.accountCode);
        const label = account ? `${account.number} · ${account.label}` : row.original.accountCode;
        return (
          <span title={label} {...stylex.props(u.block, u.truncate)}>
            {label}
          </span>
        );
      },
    }),
    journalHelper.accessor('debit', {
      header: 'Debit',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.debit),
    }),
    journalHelper.accessor('credit', {
      header: 'Kredit',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.credit),
    }),
    journalHelper.display({
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => {
        const { entry } = row.original;
        const canReverse =
          input.isAdmin &&
          entry.source === 'manual' &&
          !entry.reversalOfId &&
          !entry.reversedById &&
          row.original.id === `${entry.id}:0`;
        if (!canReverse) return null;
        return (
          <Button size="xs" variant="outline" onClick={() => input.onReverse(entry)}>
            Batalkan
          </Button>
        );
      },
    }),
  ]);
}

const balanceHelper = columnHelperFor<AccountBalanceRow>();

export function createLedgerColumns() {
  return balanceHelper.columns([
    balanceHelper.accessor((row) => row.account.label, {
      id: 'account',
      header: 'Akun',
      sortFn: 'text',
      meta: { maxWidth: 260 },
      cell: ({ row }) => {
        const label = `${row.original.account.number} · ${row.original.account.label}`;
        return (
          <span title={label} {...stylex.props(u.block, u.font_medium, u.truncate)}>
            {label}
          </span>
        );
      },
    }),
    balanceHelper.accessor('openingBalance', {
      header: 'Saldo Awal',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.openingBalance),
    }),
    balanceHelper.accessor('periodDebit', {
      header: 'Debit Periode',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.periodDebit),
    }),
    balanceHelper.accessor('periodCredit', {
      header: 'Kredit Periode',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.periodCredit),
    }),
    balanceHelper.accessor('closingBalance', {
      header: 'Saldo Akhir',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          <MoneyText amount={row.original.closingBalance} className={[u.font_semibold]} />
        </div>
      ),
    }),
  ]);
}

const trialHelper = columnHelperFor<TrialBalanceRow>();

export function createTrialBalanceColumns() {
  return trialHelper.columns([
    trialHelper.accessor((row) => row.account.label, {
      id: 'account',
      header: 'Akun',
      sortFn: 'text',
      meta: { maxWidth: 260 },
      cell: ({ row }) => {
        const label = `${row.original.account.number} · ${row.original.account.label}`;
        return (
          <span title={label} {...stylex.props(u.block, u.font_medium, u.truncate)}>
            {label}
          </span>
        );
      },
    }),
    trialHelper.accessor('debit', {
      header: 'Debit',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.debit),
    }),
    trialHelper.accessor('credit', {
      header: 'Kredit',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.credit),
    }),
  ]);
}

const comparisonHelper = columnHelperFor<AccountingPeriodMetricDelta>();

const BOLD_COMPARISON_KEYS = new Set<AccountingPeriodMetricDelta['key']>([
  'netSales',
  'grossProfit',
  'operatingProfit',
  'netProfit',
]);

export function formatAccountingDeltaSummary(row: AccountingPeriodMetricDelta): {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
} {
  if (row.delta === 0) {
    return { text: 'Tetap (0%)', tone: 'neutral' };
  }
  const directionLabel = row.delta > 0 ? 'Naik' : 'Turun';
  const pctPart =
    row.deltaPct === null
      ? ''
      : ` (${row.deltaPct > 0 ? '+' : ''}${row.deltaPct.toLocaleString('id-ID', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}%)`;
  const isFavorable =
    (row.favorableDirection === 'up' && row.delta > 0) ||
    (row.favorableDirection === 'down' && row.delta < 0);
  return {
    text: `${directionLabel}${pctPart}`,
    tone: isFavorable ? 'positive' : 'negative',
  };
}

export function createAccountingComparisonColumns() {
  return comparisonHelper.columns([
    comparisonHelper.accessor('label', {
      header: 'Pos Laba Rugi',
      enableSorting: false,
      meta: { maxWidth: 260 },
      cell: ({ row }) => {
        const isBold = BOLD_COMPARISON_KEYS.has(row.original.key);
        return (
          <span
            title={row.original.label}
            {...stylex.props(u.block, u.truncate, isBold ? u.font_semibold : u.font_medium)}
          >
            {row.original.label}
          </span>
        );
      },
    }),
    comparisonHelper.accessor('current', {
      header: 'Periode Berjalan',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const isBold = BOLD_COMPARISON_KEYS.has(row.original.key);
        return (
          <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
            <MoneyText
              amount={row.original.current}
              className={[isBold ? u.font_semibold : u.font_medium]}
            />
          </div>
        );
      },
    }),
    comparisonHelper.accessor('previous', {
      header: 'Periode Sebelumnya',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap, u.text_base_content_65)}>
          <MoneyText amount={row.original.previous} />
        </div>
      ),
    }),
    comparisonHelper.accessor('delta', {
      header: 'Selisih',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const summary = formatAccountingDeltaSummary(row.original);
        const toneClass =
          summary.tone === 'positive'
            ? u.text_success
            : summary.tone === 'negative'
              ? u.text_error
              : u.text_base_content_65;
        return (
          <div
            {...stylex.props(
              u.text_right,
              u.whitespace_nowrap,
              u.font_money,
              u.tabular_nums,
              summary.tone === 'neutral' ? u.font_medium : u.font_semibold,
              toneClass,
            )}
          >
            {row.original.delta > 0 ? '+' : ''}
            <MoneyText amount={row.original.delta} />
          </div>
        );
      },
    }),
    comparisonHelper.display({
      id: 'direction',
      header: 'Arah & Perubahan',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const summary = formatAccountingDeltaSummary(row.original);
        const toneClass =
          summary.tone === 'positive'
            ? u.text_success
            : summary.tone === 'negative'
              ? u.text_error
              : u.text_base_content_65;
        return (
          <span
            title={summary.text}
            {...stylex.props(
              u.block,
              u.text_right,
              u.whitespace_nowrap,
              summary.tone === 'neutral' ? u.font_medium : u.font_semibold,
              toneClass,
            )}
          >
            {summary.text}
          </span>
        );
      },
    }),
  ]);
}

const yearEndHelper = columnHelperFor<YearEndClosingRow>();

export function createYearEndClosingColumns(year: number) {
  return yearEndHelper.columns([
    yearEndHelper.accessor((row) => `${row.account.number} ${row.account.label}`, {
      id: 'account',
      header: 'Akun',
      sortFn: 'text',
      meta: { maxWidth: 280 },
      cell: ({ row }) => {
        const label = `${row.original.account.number} · ${row.original.account.label}`;
        return (
          <span title={label} {...stylex.props(u.block, u.font_medium, u.truncate)}>
            {label}
          </span>
        );
      },
    }),
    yearEndHelper.accessor('sourceEntryCount', {
      header: 'Jurnal',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div
          {...stylex.props(
            u.text_right,
            u.whitespace_nowrap,
            u.text_base_content_65,
            u.font_money,
            u.tabular_nums,
          )}
        >
          {formatNumberId(row.original.sourceEntryCount)} jurnal
        </div>
      ),
    }),
    yearEndHelper.accessor('closingBalance', {
      header: `Akhir ${year}`,
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.closingBalance),
    }),
    yearEndHelper.accessor('openingBalance', {
      header: `Awal ${year + 1}`,
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          {row.original.openingBalance === 0 ? (
            <span {...stylex.props(u.text_base_content_60, u.font_money, u.tabular_nums)}>—</span>
          ) : (
            <MoneyText amount={row.original.openingBalance} className={[u.font_semibold]} />
          )}
        </div>
      ),
    }),
  ]);
}
