import { useEffect, type RefObject } from 'react';

interface ScrollLockEntry {
  id: number;
  getContainer: () => HTMLElement | null;
}

interface SavedDocumentStyles {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPaddingRight: string;
}

let nextLockId = 1;
const lockStack: ScrollLockEntry[] = [];
let savedStyles: SavedDocumentStyles | null = null;
let lastTouchPoint: { x: number; y: number } | null = null;

function isScrollableOverflow(value: string): boolean {
  return value === 'auto' || value === 'scroll' || value === 'overlay';
}

/**
 * Periksa apakah elemen DOM tertentu masih memiliki ruang gulir ke arah delta yang diberikan.
 */
export function canElementScrollInDirection(
  el: HTMLElement,
  deltaX: number,
  deltaY: number,
): boolean {
  if (typeof window === 'undefined') return false;
  const style = window.getComputedStyle(el);
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);

  if (absY >= absX && deltaY !== 0) {
    if (isScrollableOverflow(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY > 0) {
        return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      }
      return el.scrollTop > 1;
    }
  }

  if (absX > absY && deltaX !== 0) {
    if (isScrollableOverflow(style.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      if (deltaX > 0) {
        return el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      }
      return el.scrollLeft > 1;
    }
  }

  return false;
}

/**
 * Tentukan apakah event wheel / touchmove harus dicegah agar guliran tidak bocor ke halaman belakang.
 * - Mengembalikan `true` jika target berada di luar kontainer overlay teratas.
 * - Mengembalikan `true` jika tidak ada elemen scrollable di dalam kontainer yang dapat menerima arah guliran.
 */
export function shouldPreventScrollEvent(
  target: EventTarget | null,
  allowedContainer: HTMLElement | null,
  deltaX: number,
  deltaY: number,
): boolean {
  if (deltaX === 0 && deltaY === 0) return false;
  if (!allowedContainer || !target) return true;

  const startEl =
    target instanceof HTMLElement
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  if (!startEl || !allowedContainer.contains(startEl)) {
    return true;
  }

  let current: HTMLElement | null = startEl;
  while (current) {
    if (canElementScrollInDirection(current, deltaX, deltaY)) {
      return false;
    }
    if (current === allowedContainer) {
      break;
    }
    current = current.parentElement;
  }

  return true;
}

function getTopmostContainer(): HTMLElement | null {
  const top = lockStack[lockStack.length - 1];
  return top ? top.getContainer() : null;
}

function handleWheel(event: WheelEvent) {
  if (event.ctrlKey) return;
  if (shouldPreventScrollEvent(event.target, getTopmostContainer(), event.deltaX, event.deltaY)) {
    if (event.cancelable) {
      event.preventDefault();
    }
  }
}

function handleTouchStart(event: TouchEvent) {
  if (event.touches.length === 1) {
    const touch = event.touches[0];
    if (touch) {
      lastTouchPoint = { x: touch.clientX, y: touch.clientY };
      return;
    }
  }
  lastTouchPoint = null;
}

function handleTouchMove(event: TouchEvent) {
  if (event.touches.length !== 1 || !lastTouchPoint) return;
  const touch = event.touches[0];
  if (!touch) return;

  // Geser jari ke atas (clientY mengecil) = gulir konten ke bawah (deltaY positif)
  const deltaX = lastTouchPoint.x - touch.clientX;
  const deltaY = lastTouchPoint.y - touch.clientY;
  lastTouchPoint = { x: touch.clientX, y: touch.clientY };

  if (shouldPreventScrollEvent(event.target, getTopmostContainer(), deltaX, deltaY)) {
    if (event.cancelable) {
      event.preventDefault();
    }
  }
}

function handleTouchEnd() {
  lastTouchPoint = null;
}

function applyDocumentScrollLock() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const html = document.documentElement;
  const body = document.body;
  if (!html || !body) return;

  const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);

  savedStyles = {
    htmlOverflow: html.style.overflow,
    htmlOverscrollBehavior: html.style.overscrollBehavior,
    bodyOverflow: body.style.overflow,
    bodyOverscrollBehavior: body.style.overscrollBehavior,
    bodyPaddingRight: body.style.paddingRight,
  };

  html.dataset.scrollLocked = 'true';
  body.dataset.scrollLocked = 'true';

  html.style.overflow = 'hidden';
  html.style.overscrollBehavior = 'none';
  body.style.overflow = 'hidden';
  body.style.overscrollBehavior = 'none';

  if (scrollbarWidth > 0) {
    const computedPaddingRight = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
    body.style.paddingRight = `${computedPaddingRight + scrollbarWidth}px`;
    html.style.setProperty('--scroll-lock-compensation', `${scrollbarWidth}px`);
  }

  document.addEventListener('wheel', handleWheel, { passive: false, capture: true });
  document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
  document.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });
  document.addEventListener('touchend', handleTouchEnd, { passive: true, capture: true });
  document.addEventListener('touchcancel', handleTouchEnd, { passive: true, capture: true });
}

function removeDocumentScrollLock() {
  if (typeof document === 'undefined') return;

  document.removeEventListener('wheel', handleWheel, true);
  document.removeEventListener('touchstart', handleTouchStart, true);
  document.removeEventListener('touchmove', handleTouchMove, true);
  document.removeEventListener('touchend', handleTouchEnd, true);
  document.removeEventListener('touchcancel', handleTouchEnd, true);
  lastTouchPoint = null;

  const html = document.documentElement;
  const body = document.body;
  if (!html || !body) return;

  delete html.dataset.scrollLocked;
  delete body.dataset.scrollLocked;
  html.style.removeProperty('--scroll-lock-compensation');

  if (savedStyles) {
    html.style.overflow = savedStyles.htmlOverflow;
    html.style.overscrollBehavior = savedStyles.htmlOverscrollBehavior;
    body.style.overflow = savedStyles.bodyOverflow;
    body.style.overscrollBehavior = savedStyles.bodyOverscrollBehavior;
    body.style.paddingRight = savedStyles.bodyPaddingRight;
    savedStyles = null;
  }
}

/**
 * Mengunci scroll halaman belakang berbasis tumpukan (reference-counted).
 * Mengembalikan fungsi pelepas yang idempoten.
 */
export function acquireScrollLock(getContainer: () => HTMLElement | null = () => null): () => void {
  const id = nextLockId++;
  const wasEmpty = lockStack.length === 0;
  lockStack.push({ id, getContainer });

  if (wasEmpty) {
    applyDocumentScrollLock();
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;

    const index = lockStack.findIndex((entry) => entry.id === id);
    if (index !== -1) {
      lockStack.splice(index, 1);
    }

    if (lockStack.length === 0) {
      removeDocumentScrollLock();
    }
  };
}

/**
 * Mengembalikan jumlah kunci scroll yang sedang aktif saat ini.
 */
export function getActiveScrollLockCount(): number {
  return lockStack.length;
}

/**
 * Membersihkan seluruh kunci scroll aktif (khusus kebutuhan pengujian unit).
 */
export function resetScrollLocksForTest(): void {
  lockStack.length = 0;
  removeDocumentScrollLock();
}

/**
 * Hook React untuk mengunci scroll dokumen utama selama overlay aktif.
 * Hanya kontainer yang ditunjuk `containerRef` (pada tumpukan paling atas) yang tetap bisa digulir.
 */
export function useScrollLock(
  active: boolean,
  containerRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!active) return;
    return acquireScrollLock(() => containerRef?.current ?? null);
  }, [active, containerRef]);
}
