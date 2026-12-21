import { useEffect } from 'react';
import { readViewportBounds } from '@/lib/floating-anchor';

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'hidden',
  'checkbox',
  'radio',
  'file',
  'range',
  'button',
  'submit',
  'reset',
  'image',
  'color',
]);

const DEFAULT_SCROLL_DURATION_MS = 180;
const BLUR_PAD_HYSTERESIS_MS = 140;
const KEYBOARD_SETTLE_RECHECK_MS = 260;

export function isKeyboardTextInput(
  target: EventTarget | null,
): target is HTMLInputElement | HTMLTextAreaElement {
  if (target instanceof HTMLTextAreaElement) {
    return !target.disabled && !target.readOnly;
  }
  if (target instanceof HTMLInputElement) {
    if (target.disabled || target.readOnly) return false;
    const type = (target.type || 'text').toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * Menghitung pergeseran gulir vertikal (px) untuk memposisikan elemen input
 * tepat di tengah area pandang tersisa (antara batas atas bebas header dan
 * batas bawah bebas keyboard/footer).
 */
export function computeCenteredScrollDelta(params: {
  visibleTop: number;
  visibleBottom: number;
  targetTop: number;
  targetBottom: number;
  centerAlways: boolean;
  safePadding?: number;
  deadzone?: number;
}): number {
  const {
    visibleTop,
    visibleBottom,
    targetTop,
    targetBottom,
    centerAlways,
    safePadding = 12,
    deadzone = 8,
  } = params;

  const usableHeight = visibleBottom - visibleTop;
  if (usableHeight <= 0) return 0;

  const safeTop = visibleTop + safePadding;
  const safeBottom = visibleBottom - safePadding;
  const isClipped = targetTop < safeTop || targetBottom > safeBottom;

  if (!centerAlways && !isClipped) {
    return 0;
  }

  const targetHeight = targetBottom - targetTop;
  // Jika elemen (mis. textarea tinggi) lebih tinggi dari ruang tersisa, sejajarkan tepi atasnya
  if (targetHeight > usableHeight - safePadding * 2) {
    const alignTopDelta = targetTop - safeTop;
    return Math.abs(alignTopDelta) < deadzone ? 0 : Math.round(alignTopDelta);
  }

  const visibleCenter = (visibleTop + visibleBottom) / 2;
  const targetCenter = (targetTop + targetBottom) / 2;
  const delta = targetCenter - visibleCenter;

  if (!isClipped && Math.abs(delta) < deadzone) {
    return 0;
  }

  return Math.round(delta);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isCompactOrTouchViewport(keyboardInset = 0): boolean {
  if (typeof window === 'undefined') return false;
  if (keyboardInset > 60) return true;
  if (window.innerWidth < 640) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return false;
}

/**
 * Menganimasikan scrollTop pada elemen atau window secara halus dan cepat
 * dengan kurva ease-out. Mengembalikan fungsi pembatalan instan.
 */
export function animateScrollTop(
  container: HTMLElement | Window,
  targetScrollTop: number,
  durationMs = DEFAULT_SCROLL_DURATION_MS,
): () => void {
  const isWin = container === window;
  const start = isWin ? window.scrollY : (container as HTMLElement).scrollTop;
  const maxScroll = isWin
    ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    : Math.max(0, (container as HTMLElement).scrollHeight - (container as HTMLElement).clientHeight);
  const clampedTarget = Math.max(0, Math.min(maxScroll, targetScrollTop));
  const change = clampedTarget - start;

  if (Math.abs(change) < 2) {
    return () => {};
  }

  const applyPos = (value: number) => {
    if (isWin) {
      window.scrollTo({ top: value, left: window.scrollX, behavior: 'instant' });
    } else {
      (container as HTMLElement).scrollTop = value;
    }
  };

  if (durationMs <= 0 || prefersReducedMotion() || typeof window.requestAnimationFrame !== 'function') {
    applyPos(clampedTarget);
    return () => {};
  }

  let rafId: number | null = null;
  let cancelled = false;
  const startTime = performance.now();

  const step = (now: number) => {
    if (cancelled) return;
    const progress = Math.min(1, (now - startTime) / durationMs);
    // Cubic ease-out: respons cepat di awal, berhenti lembut tanpa overshoot
    const eased = 1 - (1 - progress) ** 3;
    applyPos(start + change * eased);

    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      rafId = null;
    }
  };

  rafId = window.requestAnimationFrame(step);

  return () => {
    cancelled = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}

function findNearestVerticalScrollContainer(el: HTMLElement): HTMLElement | Window {
  let current = el.parentElement;
  while (current && current !== document.body && current !== document.documentElement) {
    const cs = window.getComputedStyle(current);
    const overflowY = cs.overflowY;
    const isScrollableStyle = overflowY === 'auto' || overflowY === 'scroll';
    if (isScrollableStyle && current.scrollHeight > current.clientHeight + 2) {
      return current;
    }
    current = current.parentElement;
  }
  return window;
}

function readStickyHeaderBottom(visibleTop: number, viewportHeight: number): number {
  const header = document.querySelector('header');
  if (!(header instanceof HTMLElement)) return visibleTop;
  const cs = window.getComputedStyle(header);
  if (cs.position !== 'sticky' && cs.position !== 'fixed') return visibleTop;
  const rect = header.getBoundingClientRect();
  if (
    rect.height > 0 &&
    rect.height < viewportHeight * 0.35 &&
    rect.top <= visibleTop + 4 &&
    rect.bottom > visibleTop
  ) {
    return rect.bottom;
  }
  return visibleTop;
}

/**
 * Menggeser gulir internal badan Modal agar input yang disorot berada
 * nyaman di tengah ruang tersisa tanpa menyentuh posisi <dialog> atau window.
 */
export function centerInputInModalBody(params: {
  body: HTMLElement;
  target: HTMLElement;
  centerAlways: boolean;
  durationMs?: number;
}): () => void {
  const { body, target, centerAlways, durationMs = DEFAULT_SCROLL_DURATION_MS } = params;
  const bodyRect = body.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();

  const delta = computeCenteredScrollDelta({
    visibleTop: bodyRect.top,
    visibleBottom: bodyRect.bottom,
    targetTop: targetRect.top,
    targetBottom: targetRect.bottom,
    centerAlways,
  });

  if (delta === 0) return () => {};
  return animateScrollTop(body, body.scrollTop + delta, durationMs);
}

/**
 * Pengendali global pada root aplikasi untuk memposisikan setiap input halaman
 * (di luar Modal) secara halus ke tengah area layar tersisa di atas keyboard.
 * Input di dalam <dialog> ditangani secara terisolasi oleh komponen Modal.
 */
export function useKeyboardFocusScroll(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let activeInput: HTMLInputElement | HTMLTextAreaElement | null = null;
    let cancelAnimation: (() => void) | null = null;
    let focusRafId: number | null = null;
    let settleTimerId: number | null = null;
    let blurPadTimerId: number | null = null;
    let userInterrupted = false;

    const stopAnimation = () => {
      if (cancelAnimation) {
        cancelAnimation();
        cancelAnimation = null;
      }
    };

    const clearTimers = () => {
      if (focusRafId !== null) {
        window.cancelAnimationFrame(focusRafId);
        focusRafId = null;
      }
      if (settleTimerId !== null) {
        window.clearTimeout(settleTimerId);
        settleTimerId = null;
      }
    };

    const setBottomBreathingPad = (px: number) => {
      const root = document.documentElement;
      if (px > 0) {
        root.style.setProperty('--keyboard-scroll-pad', `${px}px`);
      } else {
        root.style.removeProperty('--keyboard-scroll-pad');
      }
    };

    const clearBlurPadTimer = () => {
      if (blurPadTimerId !== null) {
        window.clearTimeout(blurPadTimerId);
        blurPadTimerId = null;
      }
    };

    const recenterActiveInput = (allowBreathingPad: boolean) => {
      if (userInterrupted) return;
      const target = activeInput;
      if (!target || !target.isConnected || document.activeElement !== target) return;
      if (target.closest('dialog')) return;

      const viewport = readViewportBounds();
      const keyboardInset = Math.max(0, Math.round(viewport.layoutHeight - viewport.height));
      const centerAlways = isCompactOrTouchViewport(keyboardInset);

      if (allowBreathingPad && centerAlways) {
        // Sediakan ruang napas gulir di dasar halaman agar input paling bawah
        // tetap dapat naik ke tengah area layar yang tersisa di atas keyboard
        const breathingPad = Math.max(120, Math.round(viewport.height * 0.45));
        setBottomBreathingPad(breathingPad);
      }

      const scrollContainer = findNearestVerticalScrollContainer(target);
      const targetRect = target.getBoundingClientRect();

      let visibleTop = viewport.offsetTop;
      let visibleBottom = viewport.offsetTop + viewport.height;

      if (scrollContainer instanceof HTMLElement) {
        const containerRect = scrollContainer.getBoundingClientRect();
        visibleTop = Math.max(visibleTop, containerRect.top);
        visibleBottom = Math.min(visibleBottom, containerRect.bottom);
      } else {
        visibleTop = readStickyHeaderBottom(visibleTop, viewport.height);
      }

      const delta = computeCenteredScrollDelta({
        visibleTop,
        visibleBottom,
        targetTop: targetRect.top,
        targetBottom: targetRect.bottom,
        centerAlways,
      });

      if (delta === 0) return;

      stopAnimation();
      const currentScroll =
        scrollContainer instanceof HTMLElement ? scrollContainer.scrollTop : window.scrollY;
      cancelAnimation = animateScrollTop(
        scrollContainer,
        currentScroll + delta,
        DEFAULT_SCROLL_DURATION_MS,
      );
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!isKeyboardTextInput(target)) return;
      // Input di dalam Modal ditangani khusus pada badan Modal agar dialog tetap diam
      if (target.closest('dialog')) return;

      activeInput = target;
      userInterrupted = false;
      clearBlurPadTimer();
      clearTimers();
      stopAnimation();

      focusRafId = window.requestAnimationFrame(() => {
        focusRafId = null;
        recenterActiveInput(true);
      });

      // Penyesuaian ulang singkat setelah keyboard virtual selesai naik pada perangkat seluler
      settleTimerId = window.setTimeout(() => {
        settleTimerId = null;
        recenterActiveInput(true);
      }, KEYBOARD_SETTLE_RECHECK_MS);
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (e.target !== activeInput) return;
      clearTimers();
      clearBlurPadTimer();
      blurPadTimerId = window.setTimeout(() => {
        blurPadTimerId = null;
        const nextActive = document.activeElement;
        if (isKeyboardTextInput(nextActive) && !nextActive.closest('dialog')) {
          return;
        }
        activeInput = null;
        setBottomBreathingPad(0);
      }, BLUR_PAD_HYSTERESIS_MS);
    };

    const handleViewportResize = () => {
      if (!activeInput || userInterrupted) return;
      if (focusRafId !== null) {
        window.cancelAnimationFrame(focusRafId);
      }
      focusRafId = window.requestAnimationFrame(() => {
        focusRafId = null;
        recenterActiveInput(true);
      });
    };

    const handleUserManualScroll = () => {
      if (cancelAnimation) {
        userInterrupted = true;
        stopAnimation();
      }
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('wheel', handleUserManualScroll, { passive: true });
    window.addEventListener('touchmove', handleUserManualScroll, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleViewportResize);

    return () => {
      clearTimers();
      clearBlurPadTimer();
      stopAnimation();
      setBottomBreathingPad(0);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('wheel', handleUserManualScroll);
      window.removeEventListener('touchmove', handleUserManualScroll);
      vv?.removeEventListener('resize', handleViewportResize);
    };
  }, []);
}
