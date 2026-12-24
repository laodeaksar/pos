import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { u, type SxStyles } from '@/styles/utilities';
import { Button } from './Button';
import { Select } from './Select';

export interface DataTableColumnMeta {
  align?: 'left' | 'right' | 'center';
  className?: SxStyles;
  /** Lebar maksimum cell (px); teks biasa yang melebihi dipotong tiga titik. */
  maxWidth?: number;
}

/**
 * Satu set fitur TanStack Table v9 untuk semua DataTable: sorting dan
 * pagination client-side atas data lokal (Dexie). Fitur lain (selection,
 * grouping, pinning, resizing, virtualisasi, filter per kolom) sengaja
 * tidak didaftarkan agar tidak ikut ter-bundle.
 */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: metaHelper<DataTableColumnMeta>(),
});

export type DataTableFeatures = typeof dataTableFeatures;

/** Helper kolom bertipe untuk file `*.columns.tsx` di masing-masing fitur. */
export function columnHelperFor<TData extends RowData>() {
  return createColumnHelper<DataTableFeatures, TData>();
}

export type DataTableColumns<TData extends RowData> = ColumnDef<DataTableFeatures, TData>[];

export interface DataTableProps<TData extends RowData> {
  columns: DataTableColumns<TData>;
  rows: TData[];
  rowKey: (row: TData) => string;
  emptyState?: ReactNode;
  caption?: string;
  onRowClick?: (row: TData) => void;
  className?: SxStyles;
  /**
   * Jumlah baris per halaman. Tanpa props ini semua baris ditampilkan dan
   * kaki pagination tidak dirender.
   */
  pageSize?: number;
  /**
   * Kunci filter/pencarian opsional: saat nilainya berubah, halaman tabel
   * kembali ke halaman pertama tanpa membongkar-pasang (remount) DOM tabel.
   */
  resetPageKey?: string | number;
}

const alignClass = {
  left: [u.text_left],
  right: [u.text_right],
  center: [u.text_center],
};

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

export function buildPageSizeOptions(initialPageSize?: number): number[] {
  const sizes = new Set<number>(PAGE_SIZE_OPTIONS);
  if (
    typeof initialPageSize === 'number' &&
    Number.isFinite(initialPageSize) &&
    initialPageSize > 0
  ) {
    sizes.add(Math.floor(initialPageSize));
  }
  return Array.from(sizes).sort((a, b) => a - b);
}

const paginationStyles = stylex.create({
  footer: {
    display: 'flex',
    flexDirection: {
      default: 'column',
      '@media (min-width: 40rem)': 'row',
    },
    alignItems: {
      default: 'stretch',
      '@media (min-width: 40rem)': 'center',
    },
    justifyContent: {
      default: 'flex-start',
      '@media (min-width: 40rem)': 'space-between',
    },
    gap: {
      default: '0.375rem',
      '@media (min-width: 40rem)': '0.75rem',
    },
    paddingTop: {
      default: '0.5rem',
      '@media (min-width: 40rem)': '0.75rem',
    },
    paddingBottom: {
      default: '0.5rem',
      '@media (min-width: 40rem)': '0.75rem',
    },
    paddingLeft: {
      default: '0.75rem',
      '@media (min-width: 40rem)': '1rem',
    },
    paddingRight: {
      default: '0.75rem',
      '@media (min-width: 40rem)': '1rem',
    },
  },
  summaryGroup: {
    display: 'flex',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: {
      default: 'space-between',
      '@media (min-width: 40rem)': 'flex-start',
    },
    gap: {
      default: '0.5rem',
      '@media (min-width: 40rem)': '0.75rem',
    },
    minWidth: 0,
  },
  navGroup: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: {
      default: 'space-between',
      '@media (min-width: 40rem)': 'flex-end',
    },
    gap: '0.5rem',
    minWidth: 0,
  },
  mobileOnlyInline: {
    display: {
      default: 'inline',
      '@media (min-width: 40rem)': 'none',
    },
  },
  desktopOnlyInline: {
    display: {
      default: 'none',
      '@media (min-width: 40rem)': 'inline',
    },
  },
});

export function DataTable<TData extends RowData>({
  columns,
  rows,
  rowKey,
  emptyState,
  caption,
  onRowClick,
  className,
  pageSize,
  resetPageKey,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: pageSize ?? Number.POSITIVE_INFINITY,
  });

  // Reset halaman aktif ke awal saat filter/pencarian berubah tanpa remount DOM tabel.
  useEffect(() => {
    if (resetPageKey === undefined) return;
    setPagination((old) => (old.pageIndex === 0 ? old : { ...old, pageIndex: 0 }));
  }, [resetPageKey]);

  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: rows,
    getRowId: (row) => rowKey(row),
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    // Klik header: naik, turun, lalu kembali ke urutan awal.
    enableSortingRemoval: true,
    autoResetPageIndex: false,
  });

  const pageCount = table.getPageCount();
  const { pageIndex } = pagination;

  // Data menyusut (filter/pencarian/sinkronisasi): halaman aktif dijaga valid.
  useEffect(() => {
    if (pageCount > 0 && pageIndex > pageCount - 1) {
      setPagination((old) => ({ ...old, pageIndex: pageCount - 1 }));
    }
  }, [pageCount, pageIndex]);

  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  const pageRows = table.getRowModel().rows;
  const showPagination = pageSize !== undefined;
  const pageSizeOptions = buildPageSizeOptions(pageSize);
  const firstShown = rows.length === 0 ? 0 : pageIndex * pagination.pageSize + 1;
  const lastShown = pageIndex * pagination.pageSize + pageRows.length;

  return (
    <div
      {...stylex.props(
        u.rounded_box,
        u.border,
        u.border_base_300,
        u.bg_base_100,
        u.overflow_hidden,
        className as StyleXStyles,
      )}
    >
      <div {...stylex.props(u.overflow_x_auto)}>
        <table data-sx="data-table" {...stylex.props(u.table, u.w_full, u.combo_table_table_sm_sm_table_md)}>
          {caption && <caption {...stylex.props(u.sr_only)}>{caption}</caption>}
          <thead {...stylex.props(u.bg_base_200_80, u.text_base_content_75)}>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  const sorted = header.column.getIsSorted();
                  const canSort = header.column.getCanSort();
                  return (
                    <th
                      key={header.id}
                      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                      style={meta?.maxWidth ? { maxWidth: meta.maxWidth } : undefined}
                      {...stylex.props(
                        u.font_semibold,
                        u.text_xs,
                        u.whitespace_nowrap,
                        alignClass[meta?.align ?? 'left'],
                        meta?.className as StyleXStyles,
                      )}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          {...stylex.props(
                            u.inline_flex,
                            u.items_center,
                            u.gap_1,
                            u.cursor_pointer,
                            u.whitespace_nowrap,
                            meta?.align === 'right' && u.flex_row_reverse,
                          )}
                        >
                          <table.FlexRender header={header} />
                          {sorted === 'asc' ? (
                            <ArrowUp {...stylex.props(u.w_3_5, u.h_3_5, u.shrink_0)} aria-hidden="true" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown {...stylex.props(u.w_3_5, u.h_3_5, u.shrink_0)} aria-hidden="true" />
                          ) : (
                            <ArrowUpDown
                              {...stylex.props(u.w_3_5, u.h_3_5, u.shrink_0, u.opacity_70)}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody data-sx="divide-y divide-base-300/70">
            {pageRows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                {...stylex.props(u.hover_bg_base_200_45, u.transition_colors, onRowClick && u.cursor_pointer)}
              >
                {row.getAllCells().map((cell) => {
                  const meta = cell.column.columnDef.meta;
                  return (
                    <td
                      key={cell.id}
                      style={meta?.maxWidth ? { maxWidth: meta.maxWidth } : undefined}
                      {...stylex.props(alignClass[meta?.align ?? 'left'], meta?.className as StyleXStyles)}
                    >
                      {meta?.maxWidth ? (
                        <div style={{ maxWidth: meta.maxWidth }} {...stylex.props(u.min_w_0)}>
                          <table.FlexRender cell={cell} />
                        </div>
                      ) : (
                        <table.FlexRender cell={cell} />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showPagination && (
        <div
          data-pagination-footer="true"
          {...stylex.props(
            paginationStyles.footer,
            u.border_t,
            u.border_base_300,
            u.bg_base_200_40,
            u.text_xs,
            u.text_base_content_75,
          )}
        >
          <div {...stylex.props(paginationStyles.summaryGroup)}>
            <span {...stylex.props(u.tabular_nums, u.whitespace_nowrap)}>
              <span {...stylex.props(paginationStyles.desktopOnlyInline)}>Menampilkan </span>
              <strong {...stylex.props(u.text_base_content)}>{firstShown}</strong>–
              <strong {...stylex.props(u.text_base_content)}>{lastShown}</strong>
              <span {...stylex.props(paginationStyles.desktopOnlyInline)}> dari </span>
              <span {...stylex.props(paginationStyles.mobileOnlyInline)}> / </span>
              <strong {...stylex.props(u.text_base_content)}>{rows.length}</strong> data
            </span>

            <label
              title="Baris per halaman"
              {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5, u.shrink_0)}
            >
              <span {...stylex.props(paginationStyles.desktopOnlyInline)}>Baris:</span>
              <Select
                size="xs"
                fullWidth={false}
                className={u.tabular_nums}
                aria-label="Jumlah baris per halaman"
                value={String(pagination.pageSize)}
                onChange={(event) => {
                  table.setPageSize(Number(event.target.value));
                  table.setPageIndex(0);
                }}
                options={pageSizeOptions.map((size) => ({
                  value: String(size),
                  label: String(size),
                }))}
              />
            </label>
          </div>

          <div {...stylex.props(paginationStyles.navGroup)}>
            <span {...stylex.props(u.tabular_nums, u.whitespace_nowrap)}>
              <span {...stylex.props(paginationStyles.desktopOnlyInline)}>Halaman </span>
              <span {...stylex.props(paginationStyles.mobileOnlyInline)}>Hal. </span>
              <strong {...stylex.props(u.text_base_content)}>
                {pageCount === 0 ? 0 : pageIndex + 1}
              </strong>{' '}
              / {pageCount}
            </span>
            <div {...stylex.props(u.flex, u.items_center, u.gap_1_5)}>
              <Button
                variant="outline"
                size="xs"
                iconOnlyOnMobile
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
                aria-label="Halaman sebelumnya"
                leftIcon={<ChevronLeft {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="xs"
                iconOnlyOnMobile
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
                aria-label="Halaman berikutnya"
                rightIcon={<ChevronRight {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
