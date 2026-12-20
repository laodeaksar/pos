import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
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
import { useScrollLock } from '@/lib/scroll-lock';
import { IconButton } from './IconButton';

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

const responsiveSizeClasses = {
  sm: [u.sm_max_w_sm],
  md: [u.sm_max_w_lg],
  lg: [u.sm_max_w_2xl],
  xl: [u.sm_max_w_4xl],
};

const centeredSizeClasses = {
  sm: [u.max_w_sm],
  md: [u.max_w_lg],
  lg: [u.max_w_2xl],
  xl: [u.max_w_4xl],
};

export function getModalDialogStyles(placement: ModalPlacement = 'responsive') {
  return placement === 'center'
    ? [u.modal, u.modal_middle]
    : [u.modal, u.modal_bottom, u.sm_modal_middle, u.combo_modal_bottom_middle];
}

export function getModalBoxStyles(
  placement: ModalPlacement = 'responsive',
  size: ModalSize = 'md',
) {
  if (placement === 'center') {
    return [
      u.modal_box, u.w_calc_100vw_2rem, u.sm_w_full, centeredSizeClasses[size],
      u.flex, u.flex_col, u.max_h_min_88dvh_760px, u.overflow_hidden, u.p_0,
      u.bg_base_100, u.text_base_content, u.border, u.border_base_300, u.rounded_2xl, u.shadow_xl, u.combo_modal_box_width_center,
    ];
  }
  return [
    u.modal_box, u.w_full, responsiveSizeClasses[size],
    u.flex, u.flex_col, u.max_h_calc_100dvh_0_75rem, u.sm_max_h_min_88dvh_760px,
    u.overflow_hidden, u.p_0, u.bg_base_100, u.text_base_content, u.border,
    u.border_base_300, u.rounded_t_2xl, u.sm_rounded_2xl, u.shadow_xl,
      u.combo_modal_box_max_h, u.combo_modal_box_rounded,
  ];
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
  const boxRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isCentered = placement === 'center';

  useScrollLock(open, boxRef);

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
        {...stylex.props(u.flex_1, u.min_h_0, u.overflow_y_auto, u.overscroll_contain, u.px_5, u.py_4)}
      >
        {children}
      </div>

      {footer && (
        <div
          {...stylex.props(u.modal_action, u.shrink_0, u.m_0, u.border_t, u.border_base_300, u.bg_base_100, u.px_5, (isCentered) && u.py_3_5, !(isCentered) && u.pt_3, !(isCentered) && u.pb_safe_action, u.flex, u.flex_wrap, u.items_center, u.justify_end, u.gap_2)}
        >
          {footer}
        </div>
      )}
    </>
  );

  const dialogStylex = stylex.props(getModalDialogStyles(placement));
  const boxStylex = stylex.props(getModalBoxStyles(placement, size));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      {...dialogStylex}
      style={{
        ...dialogStylex.style,
        ...(!isCentered && viewport.keyboardInset > 0
          ? { paddingBottom: `${viewport.keyboardInset}px` }
          : undefined),
      }}
    >
      <div
        ref={boxRef}
        {...boxStylex}
        style={{
          ...boxStylex.style,
          ...(!isCentered && viewport.maxBoxHeight !== null
            ? { maxHeight: `${viewport.maxBoxHeight}px` }
            : undefined),
        }}
      >
        {/* Mobile grab affordance bar (hanya untuk bottom sheet responsif) */}
        {!isCentered && (
          <div {...stylex.props(u.combo_sm_hidden_flex, u.justify_center, u.pt_2, u.shrink_0)} aria-hidden="true">
            <div {...stylex.props(u.h_1, u.w_10, u.rounded_full, u.bg_base_300)} />
          </div>
        )}

        {/* Sticky Modal Header */}
        <div {...stylex.props(u.shrink_0, u.flex, u.items_start, u.justify_between, u.gap_3, u.border_b, u.border_base_300, u.px_5, u.py_3_5)}>
          <div {...stylex.props(u.min_w_0)}>
            <h3 id={titleId} {...stylex.props(u.font_semibold, u.text_base_content, u.combo_text_base_sm_text_lg_leading_snug)}>
              {title}
            </h3>
            {description && (
              <p id={descriptionId} {...stylex.props(u.mt_0_5, u.text_base_content_70, u.combo_text_xs_sm_text_sm)}>
                {description}
              </p>
            )}
          </div>
          {!preventClose && (
            <IconButton
              shape="circle"
              variant="ghost"
              size="sm"
              label="Tutup dialog"
              onClick={onClose}
              className={[u.h_9, u.w_9, u.min_h_9, u.min_w_9, u.neg_mr_1_5, u.neg_mt_0_5]}
              icon={<X {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            />
          )}
        </div>

        {renderFormWrapper ? (
          renderFormWrapper(innerContent)
        ) : (
          <div {...stylex.props(u.flex, u.flex_col, u.flex_1, u.min_h_0)}>{innerContent}</div>
        )}
      </div>

      {/* Backdrop tunggal penutup modal saat area luar diklik */}
      <form
        method="dialog"
        {...stylex.props(u.modal_backdrop, u.bg_neutral_50, u.backdrop_blur_1px, u.touch_none)}
        onSubmit={(e) => {
          e.preventDefault();
          if (!preventClose) onClose();
        }}
      >
        <button
          type="submit"
          tabIndex={-1}
          aria-label="Tutup dialog"
          {...stylex.props(u.w_full, u.h_full)}
        >
          <span {...stylex.props(u.sr_only)}>Tutup dialog</span>
        </button>
      </form>
    </dialog>
  );
}
