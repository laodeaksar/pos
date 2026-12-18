import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button, type ButtonVariant } from './Button';
import { Modal } from './Modal';

export interface ConfirmOptions {
  title: string;
  description?: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: ButtonVariant;
}

export type ConfirmFunction = (options: ConfirmOptions) => Promise<boolean>;

interface ConfirmQueueEntry {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

/**
 * Pure controller untuk mengelola antrean permintaan konfirmasi `Promise<boolean>`.
 * Memastikan permintaan beruntun tidak saling menimpa dan tidak ada promise yang menggantung.
 */
export function createConfirmController(
  onActiveChange: (active: ConfirmOptions | null) => void,
) {
  let active: ConfirmQueueEntry | null = null;
  const queue: ConfirmQueueEntry[] = [];

  const request: ConfirmFunction = (options) =>
    new Promise<boolean>((resolve) => {
      const entry: ConfirmQueueEntry = { options, resolve };
      if (!active) {
        active = entry;
        onActiveChange(entry.options);
      } else {
        queue.push(entry);
      }
    });

  const settle = (confirmed: boolean) => {
    const current = active;
    if (!current) return;

    const next = queue.shift() ?? null;
    active = next;
    onActiveChange(next ? next.options : null);
    current.resolve(confirmed);
  };

  const dispose = () => {
    const pending: ConfirmQueueEntry[] = [];
    if (active) {
      pending.push(active);
      active = null;
    }
    while (queue.length > 0) {
      const item = queue.shift();
      if (item) pending.push(item);
    }
    onActiveChange(null);
    for (const item of pending) {
      item.resolve(false);
    }
  };

  return { request, settle, dispose };
}

const ConfirmContext = createContext<ConfirmFunction | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [activeOptions, setActiveOptions] = useState<ConfirmOptions | null>(null);
  const [renderedOptions, setRenderedOptions] = useState<ConfirmOptions | null>(null);

  const controllerRef = useRef<ReturnType<typeof createConfirmController> | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createConfirmController((next) => {
      setActiveOptions(next);
      if (next) {
        setRenderedOptions(next);
      }
    });
  }

  useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller?.dispose();
    };
  }, []);

  const confirm = useCallback<ConfirmFunction>((options) => {
    return controllerRef.current!.request(options);
  }, []);

  const handleCancel = useCallback(() => {
    controllerRef.current?.settle(false);
  }, []);

  const handleConfirm = useCallback(() => {
    controllerRef.current?.settle(true);
  }, []);

  const display = activeOptions ?? renderedOptions;
  const confirmVariant = display?.confirmVariant ?? 'error';
  const isDestructive = confirmVariant === 'error';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={activeOptions !== null}
        onClose={handleCancel}
        title={display?.title ?? 'Konfirmasi'}
        description={display?.description}
        size="sm"
        placement="center"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={handleCancel}
              data-autofocus={isDestructive ? '' : undefined}
            >
              {display?.cancelLabel ?? 'Batal'}
            </Button>
            <Button
              variant={confirmVariant}
              onClick={handleConfirm}
              data-autofocus={!isDestructive ? '' : undefined}
            >
              {display?.confirmLabel ?? 'Ya, Lanjutkan'}
            </Button>
          </>
        }
      >
        {display?.message ?? (
          <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
            Pastikan tindakan ini sudah sesuai sebelum melanjutkan.
          </p>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFunction {
  const confirm = useContext(ConfirmContext);
  if (!confirm) {
    throw new Error('useConfirm harus dipakai di dalam ConfirmProvider.');
  }
  return confirm;
}
