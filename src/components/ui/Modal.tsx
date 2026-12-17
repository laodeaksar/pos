import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { X } from 'lucide-react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';
export type ModalPlacement = 'responsive' | 'center';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: ModalSize;
  placement?: ModalPlacement;
  preventClose?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  /** Optional wrapper element rendered around body + footer (e.g., <form> in FormModal) */
  renderFormWrapper?: (content: ReactNode) => ReactNode;
}

const responsiveSizeClasses: Record<ModalSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

const centeredSizeClasses: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function getModalDialogClassName(placement: ModalPlacement = 'responsive'): string {
  return placement === 'center' ? 'modal modal-middle' : 'modal modal-bottom sm:modal-middle';
}

export function getModalBoxClassName(
  placement: ModalPlacement = 'responsive',
  size: ModalSize = 'md',
): string {
  if (placement === 'center') {
    return `modal-box w-[calc(100vw-2rem)] sm:w-full ${centeredSizeClasses[size]} flex flex-col max-h-[min(88dvh,760px)] overflow-hidden p-0 bg-base-100 text-base-content border border-base-300 rounded-2xl shadow-xl`;
  }
  return `modal-box w-full ${responsiveSizeClasses[size]} flex flex-col max-h-[calc(100dvh-0.75rem)] sm:max-h-[min(88dvh,760px)] overflow-hidden p-0 bg-base-100 text-base-content border border-base-300 rounded-t-2xl sm:rounded-2xl shadow-xl`;
}

interface ViewportMetrics {
  keyboardInset: number;
  maxBoxHeight: number | null;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  placement = 'responsive',
  preventClose = false,
  children,
  footer,
  renderFormWrapper,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isCentered = placement === 'center';

  const [viewport, setViewport] = useState<ViewportMetrics>({
    keyboardInset: 0,
    maxBoxHeight: null,
  });

  // Sync <dialog> native showModal() / close() with controlled `open` prop + focus management
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (document.activeElement instanceof HTMLElement) {
        openerRef.current = document.activeElement;
      }
      if (!dialog.open) {
        dialog.showModal();
      }
      // Focus first focusable field inside dialog body or modal container
      const timer = window.setTimeout(() => {
        const autoTarget = dialog.querySelector<HTMLElement>(
          '[data-autofocus], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])',
        );
        if (autoTarget) {
          autoTarget.focus({ preventScroll: true });
        } else {
          dialog.focus({ preventScroll: true });
        }
      }, 30);
      return () => window.clearTimeout(timer);
    }

    if (dialog.open) {
      dialog.close();
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && opener.isConnected) {
      opener.focus({ preventScroll: true });
    }
  }, [open]);

  // Fallback window.visualViewport listener for mobile browsers (iOS Safari / older WebViews)
  // that do not resize layout viewport when the virtual keyboard opens
  useEffect(() => {
    if (!open || isCentered || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const updateMetrics = () => {
      const isMobile = window.innerWidth < 640;
      if (!isMobile) {
        setViewport({ keyboardInset: 0, maxBoxHeight: null });
        return;
      }

      const rawInset = window.innerHeight - vv.height - vv.offsetTop;
      const keyboardInset = rawInset > 40 ? Math.round(rawInset) : 0;
      const availableHeight = Math.max(240, Math.floor(vv.height - 12));
      setViewport({
        keyboardInset,
        maxBoxHeight: availableHeight,
      });
    };

    updateMetrics();
    vv.addEventListener('resize', updateMetrics);
    vv.addEventListener('scroll', updateMetrics);
    window.addEventListener('resize', updateMetrics);

    return () => {
      vv.removeEventListener('resize', updateMetrics);
      vv.removeEventListener('scroll', updateMetrics);
      window.removeEventListener('resize', updateMetrics);
      setViewport({ keyboardInset: 0, maxBoxHeight: null });
    };
  }, [open, isCentered]);

  const handleCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!preventClose) {
      onClose();
    }
  };

  const handleBodyFocusCapture = (e: FocusEvent<HTMLDivElement>) => {
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      window.setTimeout(() => {
        target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }, 120);
    }
  };

  const innerContent = (
    <>
      <div
        ref={bodyRef}
        onFocusCapture={handleBodyFocusCapture}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4"
      >
        {children}
      </div>

      {footer && (
        <div
          className={`modal-action shrink-0 m-0 border-t border-base-300 bg-base-100 px-5 ${
            isCentered ? 'py-3.5' : 'pt-3 pb-safe-action'
          } flex flex-wrap items-center justify-end gap-2`}
        >
          {footer}
        </div>
      )}
    </>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      style={
        !isCentered && viewport.keyboardInset > 0
          ? { paddingBottom: `${viewport.keyboardInset}px` }
          : undefined
      }
      className={getModalDialogClassName(placement)}
    >
      <div
        style={
          !isCentered && viewport.maxBoxHeight !== null
            ? { maxHeight: `${viewport.maxBoxHeight}px` }
            : undefined
        }
        className={getModalBoxClassName(placement, size)}
      >
        {/* Mobile grab affordance bar (hanya untuk bottom sheet responsif) */}
        {!isCentered && (
          <div className="sm:hidden flex justify-center pt-2 shrink-0" aria-hidden="true">
            <div className="h-1 w-10 rounded-full bg-base-300" />
          </div>
        )}

        {/* Sticky Modal Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-base-300 px-5 py-3.5">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base sm:text-lg font-semibold leading-snug text-base-content">
              {title}
            </h3>
            {description && (
              <p id={descriptionId} className="mt-0.5 text-xs sm:text-sm text-base-content/70">
                {description}
              </p>
            )}
          </div>
          {!preventClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup dialog"
              className="btn btn-ghost btn-sm btn-square min-h-9 min-w-9 shrink-0 -mr-1.5 -mt-0.5"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {renderFormWrapper ? (
          renderFormWrapper(innerContent)
        ) : (
          <div className="flex flex-col flex-1 min-h-0">{innerContent}</div>
        )}
      </div>

      {/* Backdrop click closes modal unless preventClose is true */}
      <form
        method="dialog"
        className="modal-backdrop bg-neutral/50 backdrop-blur-[1px]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!preventClose) onClose();
        }}
      >
        <button type="submit" tabIndex={-1} aria-label="Tutup dialog">
          tutup
        </button>
      </form>
    </dialog>
  );
}
