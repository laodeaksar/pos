import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  acquireScrollLock,
  getActiveScrollLockCount,
  resetScrollLocksForTest,
  shouldPreventScrollEvent,
} from '@/lib/scroll-lock';

class MockElement extends EventTarget {
  dataset: Record<string, string | undefined> = {};
  style: Record<string, string> & {
    setProperty: (prop: string, value: string) => void;
    removeProperty: (prop: string) => void;
  };
  parentElement: MockElement | null = null;
  children: MockElement[] = [];
  clientWidth = 1000;
  clientHeight = 300;
  scrollHeight = 300;
  scrollWidth = 1000;
  scrollTop = 0;
  scrollLeft = 0;
  computedStyle: { overflowY: string; overflowX: string; paddingRight: string } = {
    overflowY: 'visible',
    overflowX: 'visible',
    paddingRight: '0px',
  };

  constructor() {
    super();
    const styleObj: Record<string, string> = {
      overflow: '',
      overscrollBehavior: '',
      paddingRight: '',
    };
    this.style = Object.assign(styleObj, {
      setProperty(prop: string, value: string) {
        styleObj[prop] = value;
      },
      removeProperty(prop: string) {
        delete styleObj[prop];
      },
    });
  }

  appendChild(child: MockElement): MockElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  contains(target: unknown): boolean {
    let cur = target as MockElement | null;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }
}

describe('Scroll Lock Manager (stack-based & scroll-chaining guard)', () => {
  let htmlEl: MockElement;
  let bodyEl: MockElement;
  let listeners: Map<string, Set<EventListenerOrEventListenerObject>>;
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalHTMLElement = globalThis.HTMLElement;
  const originalNode = globalThis.Node;

  beforeEach(() => {
    htmlEl = new MockElement();
    htmlEl.clientWidth = 985; // Simulasikan scrollbar 15px (1000 - 985)
    bodyEl = new MockElement();
    bodyEl.computedStyle.paddingRight = '4px';
    listeners = new Map();

    const mockWindow = {
      innerWidth: 1000,
      getComputedStyle: (el: MockElement) => el.computedStyle,
    };

    const mockDocument = {
      documentElement: htmlEl,
      body: bodyEl,
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
      },
      removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
        listeners.get(type)?.delete(listener);
      },
    };

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: mockDocument, configurable: true });
    Object.defineProperty(globalThis, 'HTMLElement', { value: MockElement, configurable: true });
    Object.defineProperty(globalThis, 'Node', { value: MockElement, configurable: true });
  });

  afterEach(() => {
    resetScrollLocksForTest();
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true });
    Object.defineProperty(globalThis, 'HTMLElement', {
      value: originalHTMLElement,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'Node', { value: originalNode, configurable: true });
  });

  it('mengunci html & body beserta kompensasi scrollbar, lalu memulihkan penuh saat seluruh tumpukan dilepas', () => {
    htmlEl.style.overflow = 'auto';
    bodyEl.style.paddingRight = '4px';

    const releaseModal = acquireScrollLock();
    expect(getActiveScrollLockCount()).toBe(1);
    expect(htmlEl.dataset.scrollLocked).toBe('true');
    expect(bodyEl.dataset.scrollLocked).toBe('true');
    expect(htmlEl.style.overflow).toBe('hidden');
    expect(bodyEl.style.overflow).toBe('hidden');
    expect(bodyEl.style.paddingRight).toBe('19px'); // 4px + 15px scrollbar
    expect(htmlEl.style['--scroll-lock-compensation']).toBe('15px');
    expect(listeners.get('wheel')?.size).toBe(1);
    expect(listeners.get('touchmove')?.size).toBe(1);

    // Tambah overlay bertumpuk (misal Select di dalam Modal)
    const releaseSelect = acquireScrollLock();
    expect(getActiveScrollLockCount()).toBe(2);

    // Lepas Select lebih dulu -> dokumen HARUS tetap terkunci untuk Modal
    releaseSelect();
    // Panggilan ganda harus idempoten
    releaseSelect();
    expect(getActiveScrollLockCount()).toBe(1);
    expect(htmlEl.dataset.scrollLocked).toBe('true');
    expect(bodyEl.style.overflow).toBe('hidden');

    // Lepas Modal -> dokumen pulih ke kondisi semula
    releaseModal();
    expect(getActiveScrollLockCount()).toBe(0);
    expect(htmlEl.dataset.scrollLocked).toBeUndefined();
    expect(bodyEl.dataset.scrollLocked).toBeUndefined();
    expect(htmlEl.style.overflow).toBe('auto');
    expect(bodyEl.style.paddingRight).toBe('4px');
    expect(htmlEl.style['--scroll-lock-compensation']).toBeUndefined();
    expect(listeners.get('wheel')?.size ?? 0).toBe(0);
    expect(listeners.get('touchmove')?.size ?? 0).toBe(0);
  });

  it('mencegah scroll di luar kontainer overlay dan di batas mentok, namun tetap mengizinkan scroll internal yang valid', () => {
    const outsideEl = new MockElement();
    const modalBox = new MockElement();
    const modalHeader = new MockElement();
    const modalBody = new MockElement();
    modalBody.computedStyle.overflowY = 'auto';
    modalBody.clientHeight = 200;
    modalBody.scrollHeight = 500;
    modalBody.scrollTop = 0;

    const innerContent = new MockElement();
    modalBody.appendChild(innerContent);
    modalBox.appendChild(modalHeader);
    modalBox.appendChild(modalBody);

    // Di luar kontainer overlay (mis. backdrop / halaman belakang) -> selalu dicegah
    expect(shouldPreventScrollEvent(outsideEl, modalBox as unknown as HTMLElement, 0, 40)).toBe(true);
    expect(shouldPreventScrollEvent(outsideEl, modalBox as unknown as HTMLElement, 0, -40)).toBe(true);

    // Di header modal yang tidak bisa digulir -> dicegah
    expect(shouldPreventScrollEvent(modalHeader, modalBox as unknown as HTMLElement, 0, 40)).toBe(true);

    // Di dalam body modal yang masih di paling atas (scrollTop = 0):
    // - gulir ke bawah (deltaY > 0) DIIZINKAN
    expect(shouldPreventScrollEvent(innerContent, modalBox as unknown as HTMLElement, 0, 40)).toBe(false);
    // - gulir ke atas (deltaY < 0) DICEGAH agar tidak bocor ke belakang
    expect(shouldPreventScrollEvent(innerContent, modalBox as unknown as HTMLElement, 0, -40)).toBe(true);

    // Di tengah body modal (scrollTop = 100) -> kedua arah diizinkan
    modalBody.scrollTop = 100;
    expect(shouldPreventScrollEvent(innerContent, modalBox as unknown as HTMLElement, 0, 40)).toBe(false);
    expect(shouldPreventScrollEvent(innerContent, modalBox as unknown as HTMLElement, 0, -40)).toBe(false);

    // Di ujung bawah body modal (scrollTop = 300, clientHeight = 200, scrollHeight = 500):
    // - gulir ke bawah DICEGAH
    // - gulir ke atas DIIZINKAN
    modalBody.scrollTop = 300;
    expect(shouldPreventScrollEvent(innerContent, modalBox as unknown as HTMLElement, 0, 40)).toBe(true);
    expect(shouldPreventScrollEvent(innerContent, modalBox as unknown as HTMLElement, 0, -40)).toBe(false);
  });

  it('terpasang pada PinLockScreen, AppShell Menu (desktop & mobile), Modal, Select, Calendar, dan styles.css', () => {
    const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

    const pinLockSource = read('src/features/auth/PinLockScreen.tsx');
    const appShellSource = read('src/components/layout/AppShell.tsx');
    const modalSource = read('src/components/ui/Modal.tsx');
    const selectSource = read('src/components/ui/Select.tsx');
    const calendarSource = read('src/components/ui/Calendar.tsx');
    const stylesCss = read('src/styles.css');

    expect(pinLockSource).toContain('useScrollLock(');
    expect(pinLockSource).toContain('u.overscroll_contain');

    expect(appShellSource).toContain('useScrollLock(desktopMenuOpen, desktopMenuRef)');
    expect(appShellSource).toContain('useScrollLock(mobileMenuOpen, mobileMenuRef)');
    expect(appShellSource).toContain('u.touch_none');

    expect(modalSource).toContain('useScrollLock(open, boxRef)');
    expect(modalSource).toContain('u.touch_none');

    expect(selectSource).toContain('useScrollLock(open, menuRef)');
    expect(calendarSource).toContain('useScrollLock(open, popoverRef)');

    expect(stylesCss).toContain('html[data-scroll-locked="true"]');
    expect(stylesCss).toContain('body[data-scroll-locked="true"]');
    expect(stylesCss).toContain('overscroll-behavior: contain');
  });
});
