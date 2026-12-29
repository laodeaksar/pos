import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { alertLayoutStyles } from '@/styles/controls/alert';
import { u, type SxStyles } from '@/styles/utilities';
import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: SxStyles;
}

const variantClasses = {
  info: [u.alert_info, u.alert_soft],
  success: [u.alert_success, u.alert_soft],
  warning: [u.alert_warning, u.alert_soft],
  error: [u.alert_error, u.alert_soft],
};

const icons: Record<AlertVariant, ReactNode> = {
  info: <Info {...stylex.props(u.size_5, u.shrink_0, u.text_info)} aria-hidden="true" />,
  success: <CheckCircle2 {...stylex.props(u.size_5, u.shrink_0, u.text_success)} aria-hidden="true" />,
  warning: <AlertTriangle {...stylex.props(u.size_5, u.shrink_0, u.text_warning)} aria-hidden="true" />,
  error: <AlertCircle {...stylex.props(u.size_5, u.shrink_0, u.text_error)} aria-hidden="true" />,
};

export function Alert({
  variant = 'info',
  title,
  children,
  action,
  className,
}: AlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      {...stylex.props(u.alert, variantClasses[variant], u.text_sm, className as StyleXStyles)}
    >
      <div {...stylex.props(alertLayoutStyles.contentGroup)}>
        <span {...stylex.props(alertLayoutStyles.iconWrap)}>{icons[variant]}</span>
        <div {...stylex.props(u.min_w_0, u.flex_1)}>
          {title && <p {...stylex.props(u.font_semibold, u.leading_snug)}>{title}</p>}
          <div {...stylex.props(Boolean(title) && u.mt_0_5, u.leading_relaxed)}>{children}</div>
        </div>
      </div>
      {action && <div {...stylex.props(alertLayoutStyles.actions)}>{action}</div>}
    </div>
  );
}
