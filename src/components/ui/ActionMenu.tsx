import * as stylex from '@stylexjs/stylex';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { MoreHorizontal } from 'lucide-react';
import {
  supportsCssAnchorPositioning,
  supportsPopoverApi,
  useFloatingAnchor,
  type AnchorRect,
  type ViewportBounds,
} from '@/lib/floating-anchor';
import { useScrollLock } from '@/lib/scroll-lock';
import { colors, radii } from '../../styles/tokens.stylex';
import { u } from '@/styles/utilities';

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  disabled?: boolean;
  onSelect: () => void;
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  triggerLabel: string;
  menuLabel?: string;
  triggerIcon?: ReactNode;
  menuWidth?: number;
}

export interface ActionMenuPosition {
  top: number;
  left: number;
  width: number;
}

const DEFAULT_MENU_WIDTH = 224;
const MENU_EDGE_MARGIN = 12;

export function computeActionMenuPosition(
  anchorRect: AnchorRect,
  viewport: ViewportBounds,
  preferredWidth: number,
  estimatedHeight: number,
): ActionMenuPosition {
  const width = Math.min(preferredWidth, Math.max(180, viewport.width - MENU_EDGE_MARGIN * 2));
  const preferredLeft = anchorRect.left + anchorRect.width - width;
  const minLeft = viewport.offsetLeft + MENU_EDGE_MARGIN;
  const maxLeft = viewport.offsetLeft + viewport.width - width - MENU_EDGE_MARGIN;
  const left = Math.max(minLeft, Math.min(preferredLeft, maxLeft));

  const spaceBelow = viewport.offsetTop + viewport.height - anchorRect.bottom - MENU_EDGE_MARGIN;
  const openAbove =
    spaceBelow < estimatedHeight && anchorRect.top - viewport.offsetTop > spaceBelow;
  const rawTop = openAbove ? anchorRect.top - estimatedHeight - 6 : anchorRect.bottom + 6;
  const top = Math.max(
    viewport.offsetTop + MENU_EDGE_MARGIN,
    Math.min(rawTop, viewport.offsetTop + viewport.height - estimatedHeight - MENU_EDGE_MARGIN),
  );

  return { top, left, width };
}

const styles = stylex.create({
  wrapper: {
    position: 'relative',
    display: 'inline-flex',
  },
  triggerOpen: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
  },
  menu: {
    maxWidth: 'calc(100vw - 1.5rem)',
    padding: '0.375rem',
    borderRadius: radii.box,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    color: colors.baseContent,
    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.14), 0 4px 10px -4px rgba(0, 0, 0, 0.08)',
    zIndex: 60,
  },
  menuFallbackFixed: {
    position: 'fixed',
  },
  menuList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.125rem',
  },
  menuItem: {
    width: '100%',
    minHeight: '2.5rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    paddingBlock: '0.4375rem',
    paddingInline: '0.625rem',
    borderWidth: '0',
    borderRadius: radii.field,
    backgroundColor: {
      default: 'transparent',
      ':hover': colors.base200,
      ':focus-visible': colors.base200,
    },
    color: colors.baseContent,
    textAlign: 'left',
    cursor: 'pointer',
    outline: 'none',
  },
  menuItemDisabled: {
    opacity: 0.5,
    cursor: 'not-allowed',
  },
  menuItemIcon: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '1rem',
    height: '1rem',
    flexShrink: 0,
    color: colors.primary,
  },
  menuItemLabel: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: '0.8125rem',
    fontWeight: 500,
    lineHeight: 1.3,
    color: colors.baseContent,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  menuItemBadge: {
    flexShrink: 0,
    paddingBlock: '0.125rem',
    paddingInline: '0.4375rem',
    borderRadius: radii.field,
    backgroundColor: colors.base200,
    color: colors.baseContent,
    fontSize: '0.75rem',
    fontWeight: 600,
    lineHeight: 1.25,
    fontVariantNumeric: 'tabular-nums',
  },
});

/**
 * Menu aksi popover ringkas satu baris berbasis HTML Popover API (`popoverTarget` + `popover="auto"`),
 * CSS Anchor Positioning dengan fallback `useFloatingAnchor`, dan `useScrollLock`.
 */
export function ActionMenu({
  items,
  triggerLabel,
  menuLabel,
  triggerIcon,
  menuWidth = DEFAULT_MENU_WIDTH,
}: ActionMenuProps) {
  const generatedId = useId();
  const safeId = generatedId.replace(/[^a-zA-Z0-9]/g, '');
  const popoverId = `action-menu-popover-${safeId}`;
  const anchorName = `--action-menu-${safeId}`;

  const [popoverMode, setPopoverMode] = useState(false);
  const [cssAnchor, setCssAnchor] = useState(false);
  const [open, setOpen] = useState(false);
  const [fallbackPos, setFallbackPos] = useState<ActionMenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPopoverMode(supportsPopoverApi());
    setCssAnchor(supportsCssAnchorPositioning());
  }, []);

  useScrollLock(open, menuRef);

  const closeMenu = useCallback(() => {
    const el = menuRef.current;
    if (popoverMode && el && typeof el.hidePopover === 'function') {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch {
        setOpen(false);
      }
      return;
    }
    setOpen(false);
  }, [popoverMode]);

  const applyFallbackPosition = useCallback(
    (anchorRect: AnchorRect, viewport: ViewportBounds) => {
      const estimatedHeight = menuRef.current?.offsetHeight || Math.max(88, items.length * 44 + 16);
      setFallbackPos(computeActionMenuPosition(anchorRect, viewport, menuWidth, estimatedHeight));
    },
    [items.length, menuWidth],
  );

  useFloatingAnchor({
    open: open && !cssAnchor,
    getAnchorEl: () => triggerRef.current,
    onUpdate: applyFallbackPosition,
  });

  // Fallback dismiss (klik luar & Esc) saat browser belum mendukung native Popover API
  useEffect(() => {
    if (!open || popoverMode) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, popoverMode]);

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)',
    );
    if (!buttons || buttons.length === 0) return;
    const list = Array.from(buttons);
    const activeIndex = list.findIndex((btn) => btn === document.activeElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      list[(activeIndex + 1 + list.length) % list.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      list[(activeIndex - 1 + list.length) % list.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      list[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      list[list.length - 1]?.focus();
    }
  };

  if (items.length === 0) {
    return null;
  }

  const triggerStyle: CSSProperties | undefined = cssAnchor
    ? ({ '--anchor-name': anchorName } as CSSProperties)
    : undefined;

  const menuStyle: CSSProperties = cssAnchor
    ? ({ '--anchor-name': anchorName, width: `${menuWidth}px` } as CSSProperties)
    : fallbackPos
      ? {
          top: `${fallbackPos.top}px`,
          left: `${fallbackPos.left}px`,
          width: `${fallbackPos.width}px`,
        }
      : { width: `${menuWidth}px` };

  const menuContent = (
    <div {...stylex.props(styles.menuList)}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          {...stylex.props(styles.menuItem, item.disabled && styles.menuItemDisabled)}
          onClick={() => {
            if (item.disabled) return;
            closeMenu();
            item.onSelect();
          }}
        >
          {item.icon && (
            <span {...stylex.props(styles.menuItemIcon)} aria-hidden="true">
              {item.icon}
            </span>
          )}
          <span {...stylex.props(styles.menuItemLabel)} title={item.label}>
            {item.label}
          </span>
          {item.badge !== undefined && (
            <span {...stylex.props(styles.menuItemBadge)}>{item.badge}</span>
          )}
        </button>
      ))}
    </div>
  );

  return (
    <div data-popover-host="" {...stylex.props(styles.wrapper)}>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverMode ? popoverId : undefined}
        data-popover-trigger="button"
        data-anchor-trigger={cssAnchor ? '' : undefined}
        style={triggerStyle}
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={!popoverMode ? () => setOpen((prev) => !prev) : undefined}
        {...stylex.props(
          u.btn,
          u.btn_square,
          u.btn_outline,
          u.h_11,
          u.w_11,
          u.min_h_11,
          u.shrink_0,
          !popoverMode && open && styles.triggerOpen,
        )}
      >
        {triggerIcon ?? <MoreHorizontal {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />}
      </button>

      {popoverMode ? (
        <div
          ref={menuRef}
          id={popoverId}
          popover="auto"
          data-popover-menu=""
          data-anchor-menu={cssAnchor ? 'align-end' : undefined}
          role="menu"
          aria-label={menuLabel ?? triggerLabel}
          style={menuStyle}
          onToggle={(event) => {
            const nextOpen = (event.nativeEvent as ToggleEvent).newState === 'open';
            setOpen(nextOpen);
          }}
          onKeyDown={handleMenuKeyDown}
          {...stylex.props(styles.menu, !cssAnchor && styles.menuFallbackFixed)}
        >
          {menuContent}
        </div>
      ) : (
        open && (
          <div
            ref={menuRef}
            id={popoverId}
            role="menu"
            aria-label={menuLabel ?? triggerLabel}
            style={menuStyle}
            onKeyDown={handleMenuKeyDown}
            {...stylex.props(styles.menu, styles.menuFallbackFixed)}
          >
            {menuContent}
          </div>
        )
      )}
    </div>
  );
}
