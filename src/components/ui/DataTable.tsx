import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u, type SxStyles } from '@/styles/utilities';
import type { ReactNode } from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  className?: SxStyles;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyState?: ReactNode;
  caption?: string;
  onRowClick?: (row: T) => void;
  className?: SxStyles;
}

const alignClass = {
  left: [u.text_left],
  right: [u.text_right],
  center: [u.text_center],
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyState,
  caption,
  onRowClick,
  className,
}: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div
      {...stylex.props(u.overflow_x_auto, u.rounded_box, u.border, u.border_base_300, u.bg_base_100, className as StyleXStyles)}
    >
      <table {...stylex.props(u.table, u.table_sm, u.sm_table_md, u.w_full, u.combo_table_table_sm_sm_table_md)}>
        {caption && <caption {...stylex.props(u.sr_only)}>{caption}</caption>}
        <thead {...stylex.props(u.bg_base_200_80, u.text_base_content_75)}>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                {...stylex.props(u.font_semibold, u.text_xs, alignClass[col.align ?? 'left'], col.className as StyleXStyles)}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody {...stylex.props()} data-sx="divide-y divide-base-300/70">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              {...stylex.props(u.hover_bg_base_200_45, u.transition_colors, (onRowClick) && u.cursor_pointer)}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  {...stylex.props(alignClass[col.align ?? 'left'], col.className as StyleXStyles)}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
