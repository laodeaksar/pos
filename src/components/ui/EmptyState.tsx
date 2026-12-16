import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center rounded-box border border-dashed border-base-300 bg-base-100 px-6 py-10 ${className}`.trim()}
    >
      {icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-base-200 text-base-content/60">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-base-content">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-base-content/65 leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
