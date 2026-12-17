import type { ReactNode } from 'react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyState?: ReactNode;
  caption?: string;
  onRowClick?: (row: T) => void;
  className?: string;
}

const alignClass = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyState,
  caption,
  onRowClick,
  className = '',
}: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div
      className={`overflow-x-auto rounded-box border border-base-300 bg-base-100 ${className}`.trim()}
    >
      <table className="table table-sm sm:table-md w-full">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-base-200/80 text-base-content/75">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`font-semibold text-xs ${alignClass[col.align ?? 'left']} ${col.className ?? ''}`.trim()}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-base-300/70">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`hover:bg-base-200/45 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`.trim()}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`${alignClass[col.align ?? 'left']} ${col.className ?? ''}`.trim()}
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
