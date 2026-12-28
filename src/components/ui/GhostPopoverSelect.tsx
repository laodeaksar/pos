import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type * as React from 'react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ToggleEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  readViewportBounds,
  supportsCssAnchorPositioning,
  supportsPopoverApi,
  useFloatingAnchor,
  type AnchorRect,
  type ViewportBounds,
} from '@/lib/floating-anchor';
import { useScrollLock } from '@/lib/scroll-lock';
import { colors, radii } from '../../styles/tokens.stylex';
import { u, type SxStyles } from '@/styles/utilities';

export interface GhostPopoverOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface GhostPopoverPosition {
  placement: 'bottom' | 'top';
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function computeGhostPopoverPosition(params: {
  triggerRect: { top: number; bottom: number; left: number; width: number };
  viewportHeight: number;
  viewportWidth: number;
  optionCount: number;
  viewportOffsetTop?: number;
  viewportOffsetLeft?: number;
  layoutViewportHeight?: number;
  offset?: number;
  viewportPadding?: number;
  minMenuWidth?: number;
}): GhostPopoverPosition {
  const {
    triggerRect,
    viewportHeight,
    viewportWidth,
    optionCount,
    viewportOffsetTop = 0,
    viewportOffsetLeft = 0,
    layoutViewportHeight = viewportHeight,
    offset = 6,
    viewportPadding = 12,
    minMenuWidth = 96,
  } = params;

  const visibleTop = viewportOffsetTop;
  const visibleBottom = viewportOffsetTop + viewportHeight;
  const visibleLeft = viewportOffsetLeft;
  const visibleRight = viewportOffsetLeft + viewportWidth;

  const estimatedHeight = Math.min(220, Math.max(48, optionCount * 36 + 10));
  const spaceBelow = Math.max(0, visibleBottom - triggerRect.bottom - offset - viewportPadding);
  const spaceAbove = Math.max(0, triggerRect.top - visibleTop - offset - viewportPadding);
  const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

  const width = Math.min(
    Math.max(triggerRect.width, minMenuWidth),
    Math.max(96, viewportWidth - viewportPadding * 2),
  );
  // Rata kanan terhadap tombol pemicu agar sejajar dengan tepi kanan input
  const alignedLeft = triggerRect.left + triggerRect.width - width;
  const left = Math.max(
    visibleLeft + viewportPadding,
    Math.min(alignedLeft, visibleRight - viewportPadding - width),
  );

  const availableSpace = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(96, Math.min(220, availableSpace));

  if (openUpward) {
    const minBottom = Math.max(
      viewportPadding,
      layoutViewportHeight - visibleBottom + viewportPadding,
    );
    return {
      placement: 'top',
      bottom: Math.max(minBottom, layoutViewportHeight - triggerRect.top + offset),
      left,
      width,
      maxHeight,
    };
  }

  return {
    placement: 'bottom',
    top: Math.max(visibleTop + viewportPadding, triggerRect.bottom + offset),
    left,
    width,
    maxHeight,
  };
}

function isSamePosition(a: GhostPopoverPosition | null, b: GhostPopoverPosition): boolean {
  if (!a || a.placement !== b.placement) return false;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.maxHeight - b.maxHeight) < 0.5 &&
    Math.abs((a.top ?? -1) - (b.top ?? -1)) < 0.5 &&
    Math.abs((a.bottom ?? -1) - (b.bottom ?? -1)) < 0.5
  );
}

const styles = stylex.create({
  wrapper: {
    display: 'inline-flex',
    alignItems: 'center',
  },
  trigger: {
    paddingLeft: '0.5rem',
    paddingRight: '0.5rem',
    fontSize: '0.8125rem',
    fontWeight: 600,
    color: {
      default: colors.baseContent,
      ':hover': colors.primary,
    },
  },
  triggerOpen: {
    backgroundColor: colors.base200,
    color: colors.primary,
  },
  menu: {
    minWidth: '5.75rem',
    maxWidth: 'calc(100vw - 1.5rem)',
    padding: '0.25rem',
    borderRadius: radii.box,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    color: colors.baseContent,
    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.14), 0 4px 10px -4px rgba(0, 0, 0, 0.08)',
    overflowY: 'auto',
    zIndex: 70,
  },
  menuFallbackFixed: {
    position: 'fixed',
  },
  optionList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.125rem',
  },
  optionButton: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: '0.4375rem',
    paddingBottom: '0.4375rem',
    paddingLeft: '0.625rem',
    paddingRight: '0.625rem',
    borderWidth: 0,
    borderRadius: radii.field,
    backgroundColor: {
      default: 'transparent',
      ':hover': colors.base200,
      ':focus-visible': colors.base200,
    },
    color: colors.baseContent,
    fontSize: '0.8125rem',
    fontWeight: 500,
    lineHeight: 1.25,
    textAlign: 'left',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    outline: 'none',
  },
  optionHighlighted: {
    backgroundColor: colors.base200,
  },
  optionSelected: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 12%, transparent)`,
    color: colors.primary,
    fontWeight: 600,
  },
  optionSelectedHighlighted: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 18%, transparent)`,
    color: colors.primary,
    fontWeight: 600,
  },
  optionDisabled: {
    opacity: 0.45,
    cursor: 'not-allowed',
  },
});

export interface GhostPopoverSelectProps {
  value: string;
  options: readonly GhostPopoverOption[];
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  'aria-label': string;
  className?: SxStyles;
}

/**
 * Tombol ghost ringkas berbasis HTML Popover API (`popoverTarget` + `popover="auto"`)
 * yang hanya menampilkan teks pilihan aktif tanpa ikon, dengan daftar opsi singkat
 * tanpa tanda centang.
 */
export function GhostPopoverSelect({
  value,
  options,
  onChange,
  onBlur,
  disabled = false,
  'aria-label': ariaLabel,
  className,
}: GhostPopoverSelectProps) {
  const generatedId = useId();
  const cleanId = generatedId.replace(/[^a-zA-Z0-9]/g, '');
  const popoverId = `ghost-popover-${cleanId}`;
  const anchorName = `--gp-${cleanId}`;

  const [popoverMode, setPopoverMode] = useState(false);
  const [cssAnchor, setCssAnchor] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState<GhostPopoverPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const pendingBlurOnCloseRef = useRef(false);

  useEffect(() => {
    setPopoverMode(supportsPopoverApi());
    setCssAnchor(supportsCssAnchorPositioning());
  }, []);

  useScrollLock(open, menuRef);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;

  const findFirstEnabledIndex = useCallback(
    (startIndex: number, step: 1 | -1): number => {
      if (options.length === 0) return -1;
      let idx = startIndex;
      for (let i = 0; i < options.length; i += 1) {
        const candidate = options[idx];
        if (candidate && !candidate.disabled) {
          return idx;
        }
        idx = (idx + step + options.length) % options.length;
      }
      return -1;
    },
    [options],
  );

  const applyMenuPosition = useCallback(
    (anchorRect: AnchorRect, viewport: ViewportBounds) => {
      const next = computeGhostPopoverPosition({
        triggerRect: anchorRect,
        viewportHeight: viewport.height,
        viewportWidth: viewport.width,
        viewportOffsetTop: viewport.offsetTop,
        viewportOffsetLeft: viewport.offsetLeft,
        layoutViewportHeight: viewport.layoutHeight,
        optionCount: options.length,
      });

      const menuEl = menuRef.current;
      if (menuEl && !cssAnchor) {
        menuEl.dataset.placement = next.placement;
        menuEl.style.left = `${next.left}px`;
        menuEl.style.width = `${next.width}px`;
        menuEl.style.maxHeight = `${next.maxHeight}px`;
        if (next.placement === 'top') {
          menuEl.style.top = 'auto';
          menuEl.style.bottom = `${next.bottom}px`;
        } else {
          menuEl.style.bottom = 'auto';
          menuEl.style.top = `${next.top}px`;
        }
      }

      setMenuPos((prev) => (isSamePosition(prev, next) ? prev : next));
    },
    [options.length, cssAnchor],
  );

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined' || cssAnchor) return;
    const rect = trigger.getBoundingClientRect();
    applyMenuPosition(
      {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
      },
      readViewportBounds(),
    );
  }, [applyMenuPosition, cssAnchor]);

  const closeMenu = useCallback(
    (opts?: { restoreFocus?: boolean; notifyBlur?: boolean }) => {
      if (popoverMode) {
        pendingBlurOnCloseRef.current = Boolean(opts?.notifyBlur);
        const menuEl = menuRef.current;
        if (menuEl && menuEl.matches(':popover-open')) {
          try {
            menuEl.hidePopover();
          } catch {
            setOpen(false);
          }
        } else {
          setOpen(false);
        }
        if (opts?.restoreFocus) {
          triggerRef.current?.focus({ preventScroll: true });
        }
        return;
      }

      setOpen(false);
      if (opts?.restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
      if (opts?.notifyBlur) {
        onBlur?.();
      }
    },
    [onBlur, popoverMode],
  );

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    const initialIdx =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : findFirstEnabledIndex(0, 1);
    setHighlightedIndex(initialIdx);

    if (popoverMode) {
      const menuEl = menuRef.current;
      if (menuEl && !menuEl.matches(':popover-open')) {
        try {
          menuEl.showPopover();
        } catch {
          setOpen(true);
        }
      }
      return;
    }

    const trigger = triggerRef.current;
    if (trigger && typeof document !== 'undefined') {
      const dialogAncestor = trigger.closest('dialog');
      setPortalTarget(dialogAncestor instanceof HTMLElement ? dialogAncestor : document.body);
    }
    if (!cssAnchor) {
      updateMenuPosition();
    }
    setOpen(true);
  }, [cssAnchor, disabled, findFirstEnabledIndex, options, popoverMode, selectedIndex, updateMenuPosition]);

  const handlePopoverToggle = useCallback(
    (e: ToggleEvent<HTMLDivElement>) => {
      const nextOpen = e.newState === 'open';
      if (nextOpen) {
        pendingBlurOnCloseRef.current = false;
        const initialIdx =
          selectedIndex >= 0 && !options[selectedIndex]?.disabled
            ? selectedIndex
            : findFirstEnabledIndex(0, 1);
        setHighlightedIndex(initialIdx);
        if (!cssAnchor) {
          updateMenuPosition();
        }
        setOpen(true);
      } else {
        setOpen(false);
        const shouldNotifyBlur =
          pendingBlurOnCloseRef.current ||
          (typeof document !== 'undefined' && document.activeElement !== triggerRef.current);
        pendingBlurOnCloseRef.current = false;
        if (shouldNotifyBlur) {
          onBlur?.();
        }
      }
    },
    [cssAnchor, findFirstEnabledIndex, onBlur, options, selectedIndex, updateMenuPosition],
  );

  const handleSelect = useCallback(
    (opt: GhostPopoverOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeMenu({ restoreFocus: true });
    },
    [closeMenu, onChange],
  );

  useEffect(() => {
    if (disabled && open) {
      closeMenu();
    }
  }, [disabled, open, closeMenu]);

  useFloatingAnchor({
    open: open && !cssAnchor,
    getAnchorEl: () => triggerRef.current,
    onUpdate: applyMenuPosition,
  });

  // Fallback dismiss klik luar & Escape hanya untuk browser tanpa Popover API native
  useEffect(() => {
    if (!open || popoverMode) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu({ notifyBlur: true });
    };

    const handleCaptureKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu({ restoreFocus: true });
      }
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    document.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      document.removeEventListener('keydown', handleCaptureKeyDown, true);
    };
  }, [open, popoverMode, closeMenu]);

  const handleTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const nextIdx =
          highlightedIndex < 0
            ? findFirstEnabledIndex(0, 1)
            : findFirstEnabledIndex((highlightedIndex + 1) % options.length, 1);
        setHighlightedIndex(nextIdx);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prevIdx =
          highlightedIndex < 0
            ? findFirstEnabledIndex(options.length - 1, -1)
            : findFirstEnabledIndex((highlightedIndex - 1 + options.length) % options.length, -1);
        setHighlightedIndex(prevIdx);
        break;
      }
      case 'Home': {
        e.preventDefault();
        setHighlightedIndex(findFirstEnabledIndex(0, 1));
        break;
      }
      case 'End': {
        e.preventDefault();
        setHighlightedIndex(findFirstEnabledIndex(options.length - 1, -1));
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        const activeOpt = options[highlightedIndex];
        if (activeOpt && !activeOpt.disabled) {
          handleSelect(activeOpt);
        }
        break;
      }
      case 'Tab': {
        closeMenu({ notifyBlur: true });
        break;
      }
      case 'Escape': {
        if (!popoverMode) {
          e.preventDefault();
          e.stopPropagation();
          closeMenu({ restoreFocus: true });
        }
        break;
      }
      default:
        break;
    }
  };

  const canInvokePopover = popoverMode && options.length > 0;
  const triggerStylex = stylex.props(
    u.btn,
    u.btn_ghost,
    u.btn_xs,
    u.min_h_8,
    u.whitespace_nowrap,
    u.shrink_0,
    styles.trigger,
    !popoverMode && open && styles.triggerOpen,
    className as StyleXStyles,
  );
  const triggerInlineStyle: React.CSSProperties | undefined = cssAnchor
    ? ({
        ...triggerStylex.style,
        '--anchor-name': anchorName,
      } as React.CSSProperties)
    : triggerStylex.style;
  const menuStylex = stylex.props(styles.menu, !cssAnchor && styles.menuFallbackFixed);

  const menuInlineStyle: React.CSSProperties | undefined = cssAnchor
    ? ({
        ...menuStylex.style,
        '--anchor-name': anchorName,
      } as React.CSSProperties)
    : menuPos
      ? {
          ...menuStylex.style,
          left: `${menuPos.left}px`,
          width: `${menuPos.width}px`,
          maxHeight: `${menuPos.maxHeight}px`,
          ...(menuPos.placement === 'top'
            ? { top: 'auto', bottom: `${menuPos.bottom}px` }
            : { top: `${menuPos.top}px`, bottom: 'auto' }),
        }
      : menuStylex.style;

  const menuElement = (
    <div
      ref={menuRef}
      id={popoverId}
      role="listbox"
      popover={popoverMode ? 'auto' : undefined}
      onToggle={popoverMode ? handlePopoverToggle : undefined}
      aria-label={ariaLabel}
      tabIndex={-1}
      data-popover-menu={popoverMode ? '' : undefined}
      data-placement={!cssAnchor && menuPos ? menuPos.placement : undefined}
      data-anchor-menu={cssAnchor ? 'align-end' : undefined}
      onClick={(e) => {
        // Cegah klik dalam popover mengaktifkan pembungkus <label> milik NumberInput
        e.stopPropagation();
      }}
      {...menuStylex}
      style={menuInlineStyle}
    >
      <div {...stylex.props(styles.optionList)}>
        {options.map((opt, idx) => {
          const isSelected = opt.value === value;
          const isHighlighted = idx === highlightedIndex;
          return (
            <button
              key={opt.value}
              id={`${popoverId}-opt-${idx}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              disabled={opt.disabled}
              onMouseDown={(e) => {
                // Cegah blur pemicu sebelum klik opsi diproses
                e.preventDefault();
              }}
              onClick={(e) => {
                e.stopPropagation();
                handleSelect(opt);
              }}
              {...stylex.props(
                styles.optionButton,
                isSelected && isHighlighted
                  ? styles.optionSelectedHighlighted
                  : isSelected
                    ? styles.optionSelected
                    : isHighlighted
                      ? styles.optionHighlighted
                      : null,
                opt.disabled && styles.optionDisabled,
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <span data-popover-host="" {...stylex.props(styles.wrapper)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        popoverTarget={canInvokePopover ? popoverId : undefined}
        popoverTargetAction={canInvokePopover ? 'toggle' : undefined}
        data-popover-trigger="ghost"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open || popoverMode ? popoverId : undefined}
        aria-activedescendant={
          open && highlightedIndex >= 0 ? `${popoverId}-opt-${highlightedIndex}` : undefined
        }
        aria-label={ariaLabel}
        data-anchor-trigger={cssAnchor ? '' : undefined}
        onClick={
          popoverMode
            ? (e) => {
                e.stopPropagation();
              }
            : (e) => {
                e.stopPropagation();
                if (open) {
                  closeMenu();
                } else {
                  openMenu();
                }
              }
        }
        onKeyDown={handleTriggerKeyDown}
        onBlur={(e) => {
          const nextFocused = e.relatedTarget as Node | null;
          if (nextFocused && menuRef.current?.contains(nextFocused)) {
            return;
          }
          if (!open) {
            onBlur?.();
          }
        }}
        {...triggerStylex}
        style={triggerInlineStyle}
      >
        {selectedOption?.label ?? value}
      </button>

      {popoverMode
        ? menuElement
        : open && (cssAnchor || menuPos) && portalTarget && createPortal(menuElement, portalTarget)}
    </span>
  );
}
