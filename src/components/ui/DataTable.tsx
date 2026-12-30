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
import { tablePaginationStyles as paginationStyles } from '@/styles/controls/table';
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

export function normalizePageSize(pageSize?: number): number {
  if (typeof pageSize === 'number' && Number.isFinite(pageSize) && pageSize > 0) {
    return Math.floor(pageSize);
  }
  return Number.POSITIVE_INFINITY;
}

export function buildPageSizeOptions(initialPageSize?: number): number[] {
  const sizes = new Set<number>(PAGE_SIZE_OPTIONS);
  const normalized = normalizePageSize(initialPageSize);
  if (Number.isFinite(normalized)) {
    sizes.add(normalized);
  }
  return Array.from(sizes).sort((a, b) => a - b);
}

export function computePaginationRange(params: {
  totalRows: number;
  pageIndex: number;
  pageSize: number;
  pageRowCount: number;
}): { firstShown: number; lastShown: number } {
  const totalRows = Number.isFinite(params.totalRows) ? Math.max(0, Math.floor(params.totalRows)) : 0;
  const pageRowCount = Number.isFinite(params.pageRowCount)
    ? Math.max(0, Math.floor(params.pageRowCount))
    : 0;

  if (totalRows === 0 || pageRowCount === 0) {
    return { firstShown: 0, lastShown: 0 };
  }

  const safePageSize = normalizePageSize(params.pageSize);
  if (!Number.isFinite(safePageSize)) {
    return { firstShown: 1, lastShown: Math.min(totalRows, pageRowCount) };
  }

  const maxPageIndex = Math.max(0, Math.ceil(totalRows / safePageSize) - 1);
  const safePageIndex = Number.isFinite(params.pageIndex)
    ? Math.min(maxPageIndex, Math.max(0, Math.floor(params.pageIndex)))
    : 0;
  const start = safePageIndex * safePageSize;

  return {
    firstShown: start + 1,
    lastShown: Math.min(totalRows, start + pageRowCount),
  };
}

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
  const normalizedPropPageSize = normalizePageSize(pageSize);
  const showPagination = Number.isFinite(normalizedPropPageSize);

  const [sorting, setSorting] = useState<SortingState>([]);
  const [syncedPropPageSize, setSyncedPropPageSize] = useState<number>(normalizedPropPageSize);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: normalizedPropPageSize,
  });

  // Sinkronkan pagination saat props pageSize berubah (mis. antar mode terpaginasi vs tanpa paginasi).
  if (syncedPropPageSize !== normalizedPropPageSize) {
    setSyncedPropPageSize(normalizedPropPageSize);
    setPagination({ pageIndex: 0, pageSize: normalizedPropPageSize });
  }

  const effectivePagination: PaginationState =
    syncedPropPageSize !== normalizedPropPageSize
      ? { pageIndex: 0, pageSize: normalizedPropPageSize }
      : {
          pageIndex:
            Number.isFinite(pagination.pageIndex) && pagination.pageIndex >= 0
              ? Math.floor(pagination.pageIndex)
              : 0,
          pageSize: showPagination
            ? Number.isFinite(pagination.pageSize) && pagination.pageSize > 0
              ? Math.floor(pagination.pageSize)
              : normalizedPropPageSize
            : Number.POSITIVE_INFINITY,
        };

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
    state: { sorting, pagination: effectivePagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    // Klik header: naik, turun, lalu kembali ke urutan awal.
    enableSortingRemoval: true,
    autoResetPageIndex: false,
  });

  const pageCount = table.getPageCount();
  const { pageIndex } = effectivePagination;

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
  const pageSizeOptions = buildPageSizeOptions(pageSize);
  const { firstShown, lastShown } = computePaginationRange({
    totalRows: rows.length,
    pageIndex,
    pageSize: effectivePagination.pageSize,
    pageRowCount: pageRows.length,
  });

  return (
    <div
      {...stylex.props(
        u.rounded_box,
        u.border_default,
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
                            u.inline_flex_center_y,
                            u.gap_1,
                            u.cursor_pointer,
                            u.whitespace_nowrap,
                            meta?.align === 'right' && u.flex_row_reverse,
                          )}
                        >
                          <table.FlexRender header={header} />
                          {sorted === 'asc' ? (
                            <ArrowUp {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown {...stylex.props(u.size_3_5, u.shrink_0)} aria-hidden="true" />
                          ) : (
                            <ArrowUpDown
                              {...stylex.props(u.size_3_5, u.shrink_0, u.opacity_70)}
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
            u.border_t_default,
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
              {...stylex.props(u.inline_flex_center_y, u.gap_1_5, u.shrink_0)}
            >
              <span {...stylex.props(paginationStyles.desktopOnlyInline)}>Baris:</span>
              <Select
                size="xs"
                fullWidth={false}
                className={u.tabular_nums}
                aria-label="Jumlah baris per halaman"
                value={String(effectivePagination.pageSize)}
                onChange={(event) => {
                  const nextSize = normalizePageSize(Number(event.target.value));
                  if (Number.isFinite(nextSize)) {
                    setPagination({ pageIndex: 0, pageSize: nextSize });
                  }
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
                {pageCount === 0 ? 0 : Math.min(pageIndex + 1, pageCount)}
              </strong>{' '}
              / {pageCount}
            </span>
            <div {...stylex.props(u.flex_center_y, u.gap_1_5)}>
              <Button
                variant="outline"
                size="xs"
                iconOnlyOnMobile
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
                aria-label="Halaman sebelumnya"
                leftIcon={<ChevronLeft {...stylex.props(u.size_4)} aria-hidden="true" />}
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
                rightIcon={<ChevronRight {...stylex.props(u.size_4)} aria-hidden="true" />}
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
