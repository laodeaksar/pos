import type { ReactNode } from 'react';

export interface CardProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = '',
  bodyClassName = '',
}: CardProps) {
  return (
    <section
      className={`card bg-base-100 text-base-content border border-base-300 shadow-xs ${className}`.trim()}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-300 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-base-content truncate">{title}</h2>}
            {subtitle && <p className="text-xs text-base-content/65 mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={`card-body p-4 sm:p-5 ${bodyClassName}`.trim()}>{children}</div>
    </section>
  );
}
