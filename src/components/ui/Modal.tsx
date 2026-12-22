import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { X } from 'lucide-react';
import {
  centerInputInModalBody,
  isCompactOrTouchViewport,
  isKeyboardTextInput,
} from '@/lib/keyboard-focus-scroll';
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

export interface ViewportMetrics {
  keyboardInset: number;
  maxBoxHeight: number | null;
}

const KEYBOARD_CLOSE_DEBOUNCE_MS = 240;

export function computeModalViewportMetrics(params: {
  windowInnerWidth: number;
  windowInnerHeight: number;
  visualViewportHeight: number;
  keyboardThreshold?: number;
  topMargin?: number;
  minBoxHeight?: number;
}): ViewportMetrics {
  const {
    windowInnerWidth,
    windowInnerHeight,
    visualViewportHeight,
    keyboardThreshold = 60,
    topMargin = 12,
    minBoxHeight = 240,
  } = params;

  if (windowInnerWidth >= 640) {
    return { keyboardInset: 0, maxBoxHeight: null };
  }

  const rawInset = Math.round(windowInnerHeight - visualViewportHeight);
  const keyboardInset = rawInset > keyboardThreshold ? rawInset : 0;
  if (keyboardInset === 0) {
    return { keyboardInset: 0, maxBoxHeight: null };
  }

  return {
    keyboardInset,
    maxBoxHeight: Math.max(minBoxHeight, Math.floor(visualViewportHeight - topMargin)),
  };
}

export function computeBodyScrollAdjustment(params: {
  bodyTop: number;
  bodyBottom: number;
  targetTop: number;
  targetBottom: number;
  padding?: number;
}): number {
  const { bodyTop, bodyBottom, targetTop, targetBottom, padding = 12 } = params;
  if (targetTop < bodyTop + padding) {
    return targetTop - (bodyTop + padding);
  }
  if (targetBottom > bodyBottom - padding) {
    return targetBottom - (bodyBottom - padding);
  }
  return 0;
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
  const viewportRef = useRef<ViewportMetrics>({ keyboardInset: 0, maxBoxHeight: null });
  const keyboardCloseTimerRef = useRef<number | null>(null);
  const focusScrollRafRef = useRef<number | null>(null);
  const focusSettleTimerRef = useRef<number | null>(null);
  const bodySlackBlurTimerRef = useRef<number | null>(null);
  const focusedControlRef = useRef<HTMLElement | null>(null);
  const lockedMinHeightRef = useRef<number | null>(null);
  const cancelBodyScrollAnimRef = useRef<(() => void) | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isCentered = placement === 'center';

  useScrollLock(open, boxRef);

  const [viewport, setViewport] = useState<ViewportMetrics>({
    keyboardInset: 0,
    maxBoxHeight: null,
  });

  // Sync <dialog> native showModal() / close() without auto-focusing form inputs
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
      // Jangan fokus ke kolom input/select/textarea agar keyboard seluler tidak
      // langsung terbuka dan membuat modal bergeser saat baru ditampilkan.
      const confirmButton = isCentered
        ? dialog.querySelector<HTMLButtonElement>(
            'button[data-autofocus]:not([disabled]):not([role="combobox"])',
          )
        : null;
      if (confirmButton) {
        confirmButton.focus({ preventScroll: true });
      } else {
        dialog.focus({ preventScroll: true });
      }
      return;
    }

    if (dialog.open) {
      dialog.close();
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && opener.isConnected) {
      opener.focus({ preventScroll: true });
    }
  }, [open, isCentered]);

  // Penyesuaian tinggi modal saat keyboard seluler muncul tanpa loncat saat pindah input
  useEffect(() => {
    if (!open || isCentered || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    let rafId: number | null = null;

    const clearCloseTimer = () => {
      if (keyboardCloseTimerRef.current !== null) {
        window.clearTimeout(keyboardCloseTimerRef.current);
        keyboardCloseTimerRef.current = null;
      }
    };

    const commitMetrics = (next: ViewportMetrics) => {
      const prev = viewportRef.current;
      const insetDiff = Math.abs(next.keyboardInset - prev.keyboardInset);
      const heightChanged =
        (next.maxBoxHeight === null) !== (prev.maxBoxHeight === null) ||
        (next.maxBoxHeight !== null &&
          prev.maxBoxHeight !== null &&
          Math.abs(next.maxBoxHeight - prev.maxBoxHeight) >= 2);
      if (insetDiff < 2 && !heightChanged) {
        return;
      }
      viewportRef.current = next;
      setViewport(next);
    };

    const measureAndApply = () => {
      rafId = null;
      const next = computeModalViewportMetrics({
        windowInnerWidth: window.innerWidth,
        windowInnerHeight: window.innerHeight,
        visualViewportHeight: vv.height,
      });

      const current = viewportRef.current;
      if (next.keyboardInset >= current.keyboardInset) {
        // Keyboard baru terbuka atau tetap terbuka: terapkan langsung agar input tidak tertutup
        clearCloseTimer();
        commitMetrics(next);
        return;
      }

      // Keyboard tampak mengecil/menutup: tahan sebentar (histeresis) supaya perpindahan
      // fokus cepat dari satu input ke input lain tidak memicu modal turun-naik
      clearCloseTimer();
      keyboardCloseTimerRef.current = window.setTimeout(() => {
        keyboardCloseTimerRef.current = null;
        const settled = computeModalViewportMetrics({
          windowInnerWidth: window.innerWidth,
          windowInnerHeight: window.innerHeight,
          visualViewportHeight: vv.height,
        });
        commitMetrics(settled);
      }, KEYBOARD_CLOSE_DEBOUNCE_MS);
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measureAndApply);
    };

    measureAndApply();
    vv.addEventListener('resize', scheduleMeasure);
    window.addEventListener('resize', scheduleMeasure);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      clearCloseTimer();
      vv.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
      viewportRef.current = { keyboardInset: 0, maxBoxHeight: null };
      setViewport({ keyboardInset: 0, maxBoxHeight: null });
    };
  }, [open, isCentered]);

  const stopBodyScrollAnimation = useCallback(() => {
    if (cancelBodyScrollAnimRef.current) {
      cancelBodyScrollAnimRef.current();
      cancelBodyScrollAnimRef.current = null;
    }
  }, []);

  const alignFocusedInputInBody = useCallback(
    (target: HTMLElement) => {
      const body = bodyRef.current;
      if (!body || !target.isConnected || document.activeElement !== target) return;

      const centerAlways = isCompactOrTouchViewport(viewportRef.current.keyboardInset);
      // Tambahkan ruang gulir bawah sementara HANYA jika badan modal sudah melampaui tinggi
      // maksimumnya (scrollable), sehingga tinggi kotak modal tidak pernah berubah/loncat.
      if (centerAlways && body.scrollHeight > body.clientHeight + 2) {
        const slackPx = Math.max(88, Math.round(body.clientHeight * 0.42));
        body.style.paddingBottom = `${slackPx}px`;
      }

      stopBodyScrollAnimation();
      cancelBodyScrollAnimRef.current = centerInputInModalBody({
        body,
        target,
        centerAlways,
      });
    },
    [stopBodyScrollAnimation],
  );

  const syncLockedBoxHeight = useCallback(() => {
    const box = boxRef.current;
    if (!box || lockedMinHeightRef.current === null) return;
    const maxBoxHeight = viewportRef.current.maxBoxHeight;
    const clampedHeight =
      maxBoxHeight !== null
        ? Math.min(lockedMinHeightRef.current, maxBoxHeight)
        : lockedMinHeightRef.current;
    box.style.minHeight = `${clampedHeight}px`;
  }, []);

  // Saat tinggi modal selesai menyesuaikan keyboard, pusatkan ulang input yang masih aktif
  useEffect(() => {
    if (!open) {
      focusedControlRef.current = null;
      lockedMinHeightRef.current = null;
      stopBodyScrollAnimation();
      if (bodyRef.current) {
        bodyRef.current.style.removeProperty('padding-bottom');
      }
      if (boxRef.current) {
        boxRef.current.style.removeProperty('min-height');
      }
      return;
    }

    syncLockedBoxHeight();

    const activeTarget = focusedControlRef.current;
    if (!activeTarget || document.activeElement !== activeTarget) return;

    const rafId = window.requestAnimationFrame(() => {
      alignFocusedInputInBody(activeTarget);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    open,
    viewport.keyboardInset,
    viewport.maxBoxHeight,
    alignFocusedInputInBody,
    stopBodyScrollAnimation,
    syncLockedBoxHeight,
  ]);

  useEffect(() => {
    return () => {
      if (focusScrollRafRef.current !== null) {
        window.cancelAnimationFrame(focusScrollRafRef.current);
      }
      if (focusSettleTimerRef.current !== null) {
        window.clearTimeout(focusSettleTimerRef.current);
      }
      if (bodySlackBlurTimerRef.current !== null) {
        window.clearTimeout(bodySlackBlurTimerRef.current);
      }
      if (keyboardCloseTimerRef.current !== null) {
        window.clearTimeout(keyboardCloseTimerRef.current);
      }
      stopBodyScrollAnimation();
    };
  }, [stopBodyScrollAnimation]);

  const handleCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!preventClose) {
      onClose();
    }
  };

  const handleBodyFocusCapture = (e: FocusEvent<HTMLDivElement>) => {
    const target = e.target;
    if (!isKeyboardTextInput(target)) {
      return;
    }

    // Batalkan penundaan penutupan keyboard & pelepasan ruang gulir saat pindah ke input lain
    if (keyboardCloseTimerRef.current !== null) {
      window.clearTimeout(keyboardCloseTimerRef.current);
      keyboardCloseTimerRef.current = null;
    }
    if (bodySlackBlurTimerRef.current !== null) {
      window.clearTimeout(bodySlackBlurTimerRef.current);
      bodySlackBlurTimerRef.current = null;
    }
    if (focusScrollRafRef.current !== null) {
      window.cancelAnimationFrame(focusScrollRafRef.current);
      focusScrollRafRef.current = null;
    }
    if (focusSettleTimerRef.current !== null) {
      window.clearTimeout(focusSettleTimerRef.current);
      focusSettleTimerRef.current = null;
    }

    focusedControlRef.current = target;

    // Kunci tinggi minimum kotak modal selama sesi perpindahan antar input agar modal
    // tidak menyusut/goyang saat fokus berpindah dari satu input ke input berikutnya.
    const box = boxRef.current;
    if (box) {
      const measuredHeight = Math.round(box.getBoundingClientRect().height);
      if (measuredHeight > 0) {
        lockedMinHeightRef.current =
          lockedMinHeightRef.current === null
            ? measuredHeight
            : Math.max(lockedMinHeightRef.current, measuredHeight);
        syncLockedBoxHeight();
      }
    }

    // Gulir halus HANYA kontainer body modal ke tengah area tersisa;
    // jangan pernah menggulir <dialog> atau viewport halaman.
    focusScrollRafRef.current = window.requestAnimationFrame(() => {
      focusScrollRafRef.current = null;
      alignFocusedInputInBody(target);
    });

    // Penyesuaian ulang singkat setelah keyboard virtual selesai naik
    focusSettleTimerRef.current = window.setTimeout(() => {
      focusSettleTimerRef.current = null;
      alignFocusedInputInBody(target);
    }, 260);
  };

  const handleBodyBlurCapture = () => {
    if (bodySlackBlurTimerRef.current !== null) {
      window.clearTimeout(bodySlackBlurTimerRef.current);
    }
    bodySlackBlurTimerRef.current = window.setTimeout(() => {
      bodySlackBlurTimerRef.current = null;
      const body = bodyRef.current;
      const nextActive = document.activeElement;
      if (body && nextActive instanceof HTMLElement && body.contains(nextActive) && isKeyboardTextInput(nextActive)) {
        return;
      }
      focusedControlRef.current = null;
      lockedMinHeightRef.current = null;
      if (body) {
        body.style.removeProperty('padding-bottom');
      }
      if (boxRef.current) {
        boxRef.current.style.removeProperty('min-height');
      }
    }, KEYBOARD_CLOSE_DEBOUNCE_MS);
  };

  const innerContent = (
    <>
      <div
        ref={bodyRef}
        onFocusCapture={handleBodyFocusCapture}
        onBlurCapture={handleBodyBlurCapture}
        onWheel={stopBodyScrollAnimation}
        onTouchMove={stopBodyScrollAnimation}
        {...stylex.props(u.flex_1, u.min_h_0, u.overflow_y_auto, u.overscroll_contain, u.px_5, u.py_4)}
      >
        {children}
      </div>

      {footer && (
        <div
          {...stylex.props(u.modal_action, u.shrink_0, u.m_0, u.border_t, u.border_base_300, u.bg_base_100, u.px_5, (isCentered) && u.py_3_5, !(isCentered) && u.pt_3, !(isCentered) && u.pb_safe_action, u.flex, u.flex_nowrap, u.items_center, u.justify_end, u.gap_2)}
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
      tabIndex={-1}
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
