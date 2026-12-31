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
import { ChevronDown, MoreHorizontal } from 'lucide-react';
import {
  supportsCssAnchorPositioning,
  supportsPopoverApi,
  useFloatingAnchor,
  type AnchorRect,
  type ViewportBounds,
} from '@/lib/floating-anchor';
import { useScrollLock } from '@/lib/scroll-lock';
import { actionMenuStyles as styles } from '@/styles/controls/menu';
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
  triggerText?: string;
  menuLabel?: string;
  triggerIcon?: ReactNode;
  menuWidth?: number;
  variant?: 'outline' | 'ghost';
  size?: 'sm' | 'md';
}

export interface ActionMenuPosition {
  top: number;
  left: number;
  width: number;
}

const DEFAULT_MENU_WIDTH = 288;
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

/**
 * Menu aksi popover ringkas satu baris berbasis HTML Popover API (`popoverTarget` + `popover="auto"`),
 * CSS Anchor Positioning dengan fallback `useFloatingAnchor`, dan `useScrollLock`.
 */
export function ActionMenu({
  items,
  triggerLabel,
  triggerText,
  menuLabel,
  triggerIcon,
  menuWidth = DEFAULT_MENU_WIDTH,
  variant = 'outline',
  size = 'md',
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
    ? ({ '--anchor-name': anchorName, width: `${menuWidth}px`, maxWidth: 'calc(100vw - 24px)' } as CSSProperties)
    : fallbackPos
      ? {
          top: `${fallbackPos.top}px`,
          left: `${fallbackPos.left}px`,
          width: `${fallbackPos.width}px`,
        }
      : { width: `${menuWidth}px`, maxWidth: 'calc(100vw - 24px)' };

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
        data-popover-trigger={variant === 'ghost' ? 'ghost' : 'button'}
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
          !triggerText && u.btn_square,
          variant === 'ghost' ? u.btn_ghost : u.btn_outline,
          triggerText
            ? [size === 'sm' && u.btn_sm, u.gap_1_5]
            : size === 'sm'
              ? [u.btn_sm, u.size_10, u.min_h_10]
              : [u.size_11, u.min_h_11],
          u.shrink_0,
          !popoverMode && open && styles.triggerOpen,
        )}
      >
        {triggerText ? (
          <>
            {triggerIcon}
            <span>{triggerText}</span>
            <ChevronDown
              {...stylex.props(size === 'sm' ? u.size_3_5 : u.size_4, u.opacity_70)}
              aria-hidden="true"
            />
          </>
        ) : (
          triggerIcon ?? (
            <MoreHorizontal
              {...stylex.props(size === 'sm' ? u.size_4 : u.size_5)}
              aria-hidden="true"
            />
          )
        )}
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
