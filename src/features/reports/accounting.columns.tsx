import * as stylex from '@stylexjs/stylex';
import { Badge, Button, MoneyText, columnHelperFor } from '@/components/ui';
import {
  getAccount,
  type AccountBalanceRow,
  type AccountingJournalEntry,
  type TrialBalanceRow,
} from '@/lib/accounting';
import { formatShortDateId } from '@/lib/format';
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
            <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_1, u.mt_0_5)}>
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
