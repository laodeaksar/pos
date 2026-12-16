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

const alertTypeClass: Record<ToastType, string> = {
  success: 'alert-success',
  error: 'alert-error',
  warning: 'alert-warning',
  info: 'alert-info',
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
      className="toast toast-top toast-end z-[60] max-w-sm w-[calc(100vw-2rem)] sm:w-auto pointer-events-none"
    >
      {items.map((item) => (
        <div
          key={item.id}
          className={`alert ${alertTypeClass[item.type]} shadow-md pointer-events-auto text-sm py-3 px-4`}
        >
          {item.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
          {(item.type === 'error' || item.type === 'warning') && (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          {item.type === 'info' && <Info className="w-4 h-4 shrink-0" aria-hidden="true" />}
          <span className="flex-1 leading-snug">{item.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(item.id)}
            aria-label="Tutup notifikasi"
            className="btn btn-ghost btn-xs btn-square shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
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
