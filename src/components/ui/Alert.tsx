import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

const variantClasses: Record<AlertVariant, string> = {
  info: 'alert-info alert-soft',
  success: 'alert-success alert-soft',
  warning: 'alert-warning alert-soft',
  error: 'alert-error alert-soft',
};

const icons: Record<AlertVariant, ReactNode> = {
  info: <Info className="w-5 h-5 shrink-0" aria-hidden="true" />,
  success: <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />,
  warning: <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />,
  error: <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />,
};

export function Alert({
  variant = 'info',
  title,
  children,
  action,
  className = '',
}: AlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`alert ${variantClasses[variant]} items-start text-sm ${className}`.trim()}
    >
      {icons[variant]}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        <div className={title ? 'mt-0.5 leading-relaxed' : 'leading-relaxed'}>{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
