import * as stylex from '@stylexjs/stylex';
import { Badge, MoneyText, columnHelperFor } from '@/components/ui';
import type {
  AdvancedCashierRow,
  AdvancedHourlyRow,
  AdvancedProductRow,
  StockForecastRow,
} from '@/lib/advanced-reports';
import { formatNumberId } from '@/lib/format';
import { u } from '@/styles/utilities';

const decimalFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatDecimalId(value: number): string {
  return decimalFormatter.format(value);
}

function nameCell(name: string, sub: string) {
  return (
    <div {...stylex.props(u.min_w_0)}>
      <p title={name} {...stylex.props(u.font_medium, u.text_base_content, u.truncate)}>
        {name}
      </p>
      <p title={sub} {...stylex.props(u.text_xs, u.text_base_content_60, u.truncate)}>
        {sub}
      </p>
    </div>
  );
}

function moneyCell(amount: number, className?: Parameters<typeof MoneyText>[0]['className']) {
  return (
    <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
      <MoneyText amount={amount} className={className} />
    </div>
  );
}

function unavailableCell() {
  return (
    <span
      title="Harga beli terakhir belum tercatat untuk produk ini"
      {...stylex.props(u.block, u.text_right, u.text_sm, u.text_base_content_60, u.whitespace_nowrap)}
    >
      tidak tersedia
    </span>
  );
}

const productHelper = columnHelperFor<AdvancedProductRow>();

/**
 * Produk terlaris + margin dalam satu tabel: qty dan omzet sudah bersih
 * setelah refund; margin memakai harga beli terakhir bila tersedia.
 */
export function createAdvancedProductColumns() {
  return productHelper.columns([
    productHelper.accessor('productName', {
      header: 'Produk',
      sortFn: 'text',
      meta: { maxWidth: 260 },
      cell: ({ row }) => nameCell(row.original.productName, row.original.sku),
    }),
    productHelper.accessor('quantitySold', {
      header: 'Qty Bersih',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
          <span {...stylex.props(u.font_semibold, u.font_money, u.tabular_nums)}>
            {formatNumberId(row.original.quantitySold)}
          </span>
          {row.original.refundedQuantity > 0 && (
            <p {...stylex.props(u.text_11px, u.text_error, u.font_money, u.whitespace_nowrap)}>
              refund {formatNumberId(row.original.refundedQuantity)}
            </p>
          )}
        </div>
      ),
    }),
    productHelper.accessor('netRevenue', {
      header: 'Omzet Bersih',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.netRevenue, [u.font_semibold]),
    }),
    productHelper.accessor((row) => row.averageUnitPrice ?? -1, {
      id: 'averageUnitPrice',
      header: 'Harga Jual Rata-rata',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.averageUnitPrice === null
          ? unavailableCell()
          : moneyCell(row.original.averageUnitPrice),
    }),
    productHelper.accessor((row) => row.lastPurchaseCost ?? -1, {
      id: 'lastPurchaseCost',
      header: 'Harga Beli Terakhir',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.lastPurchaseCost === null
          ? unavailableCell()
          : moneyCell(row.original.lastPurchaseCost),
    }),
    productHelper.accessor((row) => row.margin ?? Number.NEGATIVE_INFINITY, {
      id: 'margin',
      header: 'Margin',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => {
        const { margin, marginPercent } = row.original;
        if (margin === null) return unavailableCell();
        return (
          <div {...stylex.props(u.text_right, u.whitespace_nowrap)}>
            <MoneyText
              amount={margin}
              className={[u.font_semibold, margin < 0 ? u.text_error : u.text_success]}
            />
            {marginPercent !== null && (
              <p {...stylex.props(u.text_11px, u.text_base_content_60, u.font_money, u.whitespace_nowrap)}>
                {formatDecimalId(marginPercent)}% dari omzet
              </p>
            )}
          </div>
        );
      },
    }),
  ]);
}

const hourlyHelper = columnHelperFor<AdvancedHourlyRow>();

export function createAdvancedHourlyColumns() {
  return hourlyHelper.columns([
    hourlyHelper.accessor('hour', {
      header: 'Jam',
      sortFn: 'basic',
      cell: ({ row }) => {
        const label = `${String(row.original.hour).padStart(2, '0')}.00–${String(row.original.hour).padStart(2, '0')}.59`;
        return (
          <span title={label} {...stylex.props(u.font_money, u.tabular_nums, u.whitespace_nowrap)}>
            {label}
          </span>
        );
      },
    }),
    hourlyHelper.accessor('transactionCount', {
      header: 'Transaksi',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_money, u.tabular_nums)}>
          {formatNumberId(row.original.transactionCount)}
        </span>
      ),
    }),
    hourlyHelper.accessor('grossTotal', {
      header: 'Penjualan Kotor',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.grossTotal),
    }),
    hourlyHelper.accessor('refundTotal', {
      header: 'Refund',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.refundTotal > 0 ? (
          moneyCell(row.original.refundTotal, [u.text_error])
        ) : (
          <span {...stylex.props(u.block, u.text_right, u.text_base_content_60)}>—</span>
        ),
    }),
    hourlyHelper.accessor('netTotal', {
      header: 'Total Bersih',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.netTotal, [u.font_semibold]),
    }),
  ]);
}

const cashierHelper = columnHelperFor<AdvancedCashierRow>();

export function createAdvancedCashierColumns() {
  return cashierHelper.columns([
    cashierHelper.accessor('cashierName', {
      header: 'Kasir',
      sortFn: 'text',
      meta: { maxWidth: 240 },
      cell: ({ row }) => (
        <span title={row.original.cashierName} {...stylex.props(u.block, u.font_medium, u.truncate)}>
          {row.original.cashierName}
        </span>
      ),
    }),
    cashierHelper.accessor('transactionCount', {
      header: 'Transaksi',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_money, u.tabular_nums)}>
          {formatNumberId(row.original.transactionCount)}
        </span>
      ),
    }),
    cashierHelper.accessor('itemsSold', {
      header: 'Item Bersih',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_money, u.tabular_nums)}>
          {formatNumberId(row.original.itemsSold)}
        </span>
      ),
    }),
    cashierHelper.accessor('refundTotal', {
      header: 'Refund',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.refundTotal > 0 ? (
          moneyCell(row.original.refundTotal, [u.text_error])
        ) : (
          <span {...stylex.props(u.block, u.text_right, u.text_base_content_60)}>—</span>
        ),
    }),
    cashierHelper.accessor('netTotal', {
      header: 'Total Bersih',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => moneyCell(row.original.netTotal, [u.font_semibold]),
    }),
  ]);
}

const forecastHelper = columnHelperFor<StockForecastRow>();

const FORECAST_STATUS = {
  no_sales_data: { label: 'Tidak ada data penjualan', variant: 'neutral' },
  out_of_stock: { label: 'Stok habis', variant: 'error' },
  runs_out_soon: { label: 'Habis ≤ 7 hari', variant: 'warning' },
  ok: { label: 'Cukup', variant: 'success' },
} as const;

export function createStockForecastColumns() {
  return forecastHelper.columns([
    forecastHelper.accessor('productName', {
      header: 'Produk',
      sortFn: 'text',
      meta: { maxWidth: 260 },
      cell: ({ row }) => nameCell(row.original.productName, row.original.sku),
    }),
    forecastHelper.accessor('stockOnHand', {
      header: 'Stok Saat Ini',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_semibold, u.font_money, u.tabular_nums)}>
          {formatNumberId(row.original.stockOnHand)}
        </span>
      ),
    }),
    forecastHelper.accessor('quantitySold', {
      header: 'Terjual (Periode)',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_money, u.tabular_nums)}>
          {formatNumberId(row.original.quantitySold)}
        </span>
      ),
    }),
    forecastHelper.accessor('averageDailySales', {
      header: 'Rata-rata / Hari',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_money, u.tabular_nums)}>
          {row.original.status === 'no_sales_data'
            ? '—'
            : formatDecimalId(row.original.averageDailySales)}
        </span>
      ),
    }),
    forecastHelper.accessor((row) => row.estimatedDaysLeft ?? Number.POSITIVE_INFINITY, {
      id: 'estimatedDaysLeft',
      header: 'Perkiraan Habis',
      sortFn: 'basic',
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span {...stylex.props(u.block, u.text_right, u.font_money, u.tabular_nums, u.whitespace_nowrap)}>
          {row.original.estimatedDaysLeft === null
            ? 'tidak ada data'
            : `${formatDecimalId(row.original.estimatedDaysLeft)} hari`}
        </span>
      ),
    }),
    forecastHelper.accessor('status', {
      header: 'Status',
      enableSorting: false,
      cell: ({ row }) => {
        const status = FORECAST_STATUS[row.original.status];
        return (
          <Badge variant={status.variant} size="xs">
            {status.label}
          </Badge>
        );
      },
    }),
  ]);
}
