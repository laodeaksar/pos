import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { generateId } from '@/lib/ids';
import { IconButton } from './IconButton';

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

// Toast netral: permukaan biasa, warna hanya pada ikon status.
const iconTypeClass = {
  success: u.text_success,
  error: u.text_error,
  warning: u.text_warning,
  info: u.text_info,
};

const toastLayoutStyles = stylex.create({
  container: {
    width: 'min(calc(100vw - 2rem), 22rem)',
    top: '4.5rem',
    maxWidth: 'calc(100vw - 2rem)',
    alignItems: 'stretch',
  },
  item: {
    width: '100%',
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    gridAutoFlow: 'row',
    justifyContent: 'stretch',
    placeItems: 'start',
    alignItems: 'start',
    justifyItems: 'stretch',
    gap: '0.75rem',
  },
  statusIcon: {
    marginTop: '0.125rem',
  },
  message: {
    minWidth: 0,
    overflowWrap: 'anywhere',
    textAlign: 'start',
  },
  closeButton: {
    justifySelf: 'end',
    alignSelf: 'start',
    marginTop: '-0.375rem',
    marginRight: '-0.375rem',
    marginBottom: '-0.375rem',
  },
});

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
      data-toast-list="true"
      {...stylex.props(
        u.toast,
        u.toast_top,
        u.toast_end,
        u.z_60,
        u.pointer_events_none,
        toastLayoutStyles.container,
      )}
    >
      {items.map((item) => (
        <div
          key={item.id}
          data-toast-item="true"
          {...stylex.props(
            u.alert,
            u.bg_base_100,
            u.text_base_content,
            u.border,
            u.border_base_300,
            u.shadow_md,
            u.pointer_events_auto,
            u.text_sm,
            u.py_3,
            u.px_4,
            toastLayoutStyles.item,
          )}
        >
          {item.type === 'success' && (
            <CheckCircle2
              {...stylex.props(u.w_4, u.h_4, u.shrink_0, iconTypeClass[item.type], toastLayoutStyles.statusIcon)}
              aria-hidden="true"
            />
          )}
          {(item.type === 'error' || item.type === 'warning') && (
            <AlertCircle
              {...stylex.props(u.w_4, u.h_4, u.shrink_0, iconTypeClass[item.type], toastLayoutStyles.statusIcon)}
              aria-hidden="true"
            />
          )}
          {item.type === 'info' && (
            <Info
              {...stylex.props(u.w_4, u.h_4, u.shrink_0, iconTypeClass[item.type], toastLayoutStyles.statusIcon)}
              aria-hidden="true"
            />
          )}
          <span {...stylex.props(u.leading_snug, toastLayoutStyles.message)}>{item.message}</span>
          <IconButton
            shape="circle"
            variant="ghost"
            size="xs"
            label="Tutup notifikasi"
            className={toastLayoutStyles.closeButton}
            onClick={() => onDismiss(item.id)}
            icon={<X {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
          />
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
