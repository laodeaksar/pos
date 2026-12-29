import { useEffect, useLayoutEffect, useRef } from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

export interface ViewportBounds {
  width: number;
  height: number;
  offsetTop: number;
  offsetLeft: number;
  layoutHeight: number;
  layoutWidth: number;
}

export interface AnchorGeometrySnapshot {
  top: number;
  bottom: number;
  left: number;
  width: number;
  viewportWidth: number;
  viewportHeight: number;
  viewportOffsetTop: number;
  viewportOffsetLeft: number;
  layoutHeight: number;
  layoutWidth: number;
}

export function readViewportBounds(): ViewportBounds {
  if (typeof window === 'undefined') {
    return {
      width: 1024,
      height: 768,
      offsetTop: 0,
      offsetLeft: 0,
      layoutHeight: 768,
      layoutWidth: 1024,
    };
  }

  const layoutWidth = window.innerWidth;
  const layoutHeight = window.innerHeight;
  const vv = window.visualViewport;
  if (!vv) {
    return {
      width: layoutWidth,
      height: layoutHeight,
      offsetTop: 0,
      offsetLeft: 0,
      layoutHeight,
      layoutWidth,
    };
  }

  return {
    width: vv.width,
    height: vv.height,
    offsetTop: vv.offsetTop,
    offsetLeft: vv.offsetLeft,
    layoutHeight,
    layoutWidth,
  };
}

export function hasAnchorGeometryChanged(
  prev: AnchorGeometrySnapshot | null,
  next: AnchorGeometrySnapshot,
  threshold = 0.5,
): boolean {
  if (!prev) return true;
  return (
    Math.abs(prev.top - next.top) >= threshold ||
    Math.abs(prev.bottom - next.bottom) >= threshold ||
    Math.abs(prev.left - next.left) >= threshold ||
    Math.abs(prev.width - next.width) >= threshold ||
    Math.abs(prev.viewportWidth - next.viewportWidth) >= threshold ||
    Math.abs(prev.viewportHeight - next.viewportHeight) >= threshold ||
    Math.abs(prev.viewportOffsetTop - next.viewportOffsetTop) >= threshold ||
    Math.abs(prev.viewportOffsetLeft - next.viewportOffsetLeft) >= threshold ||
    Math.abs(prev.layoutHeight - next.layoutHeight) >= threshold ||
    Math.abs(prev.layoutWidth - next.layoutWidth) >= threshold
  );
}

/**
 * Menjaga elemen mengambang (menu-list Select, popover Kalender) selalu menempel
 * presisi pada elemen pemicunya secara real-time saat modal digulir, keyboard
 * muncul/menutup, pesan validasi muncul, atau ukuran viewport berubah.
 */
export function useFloatingAnchor(params: {
  open: boolean;
  getAnchorEl: () => HTMLElement | null;
  onUpdate: (anchorRect: AnchorRect, viewport: ViewportBounds) => void;
}): void {
  const { open, getAnchorEl, onUpdate } = params;
  const getAnchorRef = useRef(getAnchorEl);
  const onUpdateRef = useRef(onUpdate);
  getAnchorRef.current = getAnchorEl;
  onUpdateRef.current = onUpdate;

  useIsomorphicLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;

    let lastSnapshot: AnchorGeometrySnapshot | null = null;
    let rafId: number | null = null;
    let disposed = false;

    const sync = (force: boolean) => {
      if (disposed) return;
      const anchor = getAnchorRef.current();
      if (!anchor || !anchor.isConnected) return;

      const rect = anchor.getBoundingClientRect();
      const viewport = readViewportBounds();
      const snapshot: AnchorGeometrySnapshot = {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        viewportOffsetTop: viewport.offsetTop,
        viewportOffsetLeft: viewport.offsetLeft,
        layoutHeight: viewport.layoutHeight,
        layoutWidth: viewport.layoutWidth,
      };

      if (force || hasAnchorGeometryChanged(lastSnapshot, snapshot)) {
        lastSnapshot = snapshot;
        onUpdateRef.current(
          {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            width: rect.width,
          },
          viewport,
        );
      }
    };

    const handleEvent = () => {
      sync(false);
    };

    const tick = () => {
      if (disposed) return;
      sync(false);
      rafId = window.requestAnimationFrame(tick);
    };

    // Sinkronisasi awal segera pada layout effect, lalu pantau tiap frame selama terbuka
    sync(true);
    rafId = window.requestAnimationFrame(tick);

    window.addEventListener('resize', handleEvent);
    window.addEventListener('scroll', handleEvent, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleEvent);
    vv?.addEventListener('scroll', handleEvent);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      const anchor = getAnchorRef.current();
      if (anchor) {
        resizeObserver = new ResizeObserver(handleEvent);
        resizeObserver.observe(anchor);
        const dialog = anchor.closest('dialog');
        if (dialog instanceof HTMLElement) {
          resizeObserver.observe(dialog);
          if (dialog.firstElementChild instanceof HTMLElement) {
            resizeObserver.observe(dialog.firstElementChild);
          }
        }
      }
    }

    return () => {
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleEvent);
      window.removeEventListener('scroll', handleEvent, true);
      vv?.removeEventListener('resize', handleEvent);
      vv?.removeEventListener('scroll', handleEvent);
    };
  }, [open]);
}

/** HTML Popover API tersedia (popoverTarget + popover="auto"): top-layer & light-dismiss native. */
export function supportsPopoverApi(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    typeof HTMLElement.prototype.showPopover === 'function' &&
    typeof HTMLElement.prototype.hidePopover === 'function'
  );
}

/** CSS Anchor Positioning tersedia (Chrome 125+): posisi menu deklaratif tanpa loop rAF. */
export function supportsCssAnchorPositioning(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('position-anchor: --a') &&
    CSS.supports('position-area: bottom')
  );
}

/**
 * Cadangan penempatan posisi popover native pada browser yang belum mendukung
 * CSS Anchor Positioning (`position-anchor` / `position-area`).
 */
export function positionPopoverFallback(
  anchorEl: HTMLElement,
  popoverEl: HTMLElement,
  options?: { align?: 'end' | 'start'; offset?: number; padding?: number },
): void {
  const align = options?.align ?? 'end';
  const offset = options?.offset ?? 6;
  const padding = options?.padding ?? 12;

  const anchorRect = anchorEl.getBoundingClientRect();
  const popRect = popoverEl.getBoundingClientRect();
  const viewport = readViewportBounds();

  const width = Math.min(
    Math.max(popRect.width, anchorRect.width),
    Math.max(96, viewport.width - padding * 2),
  );
  const rawLeft =
    align === 'end' ? anchorRect.left + anchorRect.width - width : anchorRect.left;
  const left = Math.max(
    viewport.offsetLeft + padding,
    Math.min(rawLeft, viewport.offsetLeft + viewport.width - padding - width),
  );

  const visibleTop = viewport.offsetTop;
  const visibleBottom = viewport.offsetTop + viewport.height;
  const spaceBelow = Math.max(0, visibleBottom - anchorRect.bottom - offset - padding);
  const spaceAbove = Math.max(0, anchorRect.top - visibleTop - offset - padding);
  const openUpward = popRect.height > spaceBelow && spaceAbove > spaceBelow;

  popoverEl.dataset.placement = openUpward ? 'top' : 'bottom';
  popoverEl.style.left = `${left}px`;
  if (openUpward) {
    const minBottom = Math.max(padding, viewport.layoutHeight - visibleBottom + padding);
    popoverEl.style.top = 'auto';
    popoverEl.style.bottom = `${Math.max(minBottom, viewport.layoutHeight - anchorRect.top + offset)}px`;
  } else {
    popoverEl.style.bottom = 'auto';
    popoverEl.style.top = `${Math.max(visibleTop + padding, anchorRect.bottom + offset)}px`;
  }
}

