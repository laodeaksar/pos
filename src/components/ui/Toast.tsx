import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { generateId } from '@/lib/ids';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const alertTypeClass = {
  success: [u.alert_success],
  error: [u.alert_error],
  warning: [u.alert_warning],
  info: [u.alert_info],
};

export function ToastList({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      {...stylex.props(u.toast, u.toast_top, u.toast_end, u.z_60, u.max_w_sm, u.w_calc_100vw_2rem, u.sm_w_auto, u.pointer_events_none, u.combo_toast_w_calc_100vw_2rem_sm_w_auto)}
    >
      {items.map((item) => (
        <div
          key={item.id}
          {...stylex.props(u.alert, alertTypeClass[item.type], u.shadow_md, u.pointer_events_auto, u.text_sm, u.py_3, u.px_4)}
        >
          {item.type === 'success' && <CheckCircle2 {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />}
          {(item.type === 'error' || item.type === 'warning') && (
            <AlertCircle {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />
          )}
          {item.type === 'info' && <Info {...stylex.props(u.w_4, u.h_4, u.shrink_0)} aria-hidden="true" />}
          <span {...stylex.props(u.flex_1, u.leading_snug)}>{item.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(item.id)}
            aria-label="Tutup notifikasi"
            {...stylex.props(u.btn, u.btn_ghost, u.btn_xs, u.btn_square, u.shrink_0, u.combo_btn_btn_ghost)}
          >
            <X {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = generateId();
      setItems((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast],
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <ToastList items={items} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus dipakai di dalam ToastProvider.');
  }
  return ctx;
}
