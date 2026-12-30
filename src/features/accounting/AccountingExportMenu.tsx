import * as stylex from '@stylexjs/stylex';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { ChevronDown, Download } from 'lucide-react';
import {
  supportsCssAnchorPositioning,
  supportsPopoverApi,
  useFloatingAnchor,
  type AnchorRect,
  type ViewportBounds,
} from '@/lib/floating-anchor';
import { useScrollLock } from '@/lib/scroll-lock';
import { accountingExportMenuStyles as styles } from '@/styles/controls/menu';
import { u } from '@/styles/utilities';

export interface AccountingExportMenuProps {
  onExportJournal: () => void;
  onExportProfitLoss: () => void;
  onExportBalanceSheet: () => void;
  onExportAnalysis: () => void;
}

interface ExportMenuOption {
  id: 'journal' | 'profit-loss' | 'balance-sheet' | 'analysis';
  label: string;
  description: string;
  onSelect: () => void;
}

interface FallbackMenuPosition {
  top: number;
  left: number;
  width: number;
}

const MENU_WIDTH = 248;
const MENU_EDGE_MARGIN = 12;

/**
 * Menu popover Ekspor CSV Akuntansi berbasis HTML Popover API (`popoverTarget` + `popover="auto"`),
 * CSS Anchor Positioning dengan fallback `useFloatingAnchor`, dan `useScrollLock`.
 */
export function AccountingExportMenu({
  onExportJournal,
  onExportProfitLoss,
  onExportBalanceSheet,
  onExportAnalysis,
}: AccountingExportMenuProps) {
  const generatedId = useId();
  const popoverId = `acct-export-popover-${generatedId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const anchorName = `--acct-exp-${generatedId.replace(/[^a-zA-Z0-9]/g, '')}`;

  const [popoverMode, setPopoverMode] = useState(false);
  const [cssAnchor, setCssAnchor] = useState(false);
  const [open, setOpen] = useState(false);
  const [fallbackPos, setFallbackPos] = useState<FallbackMenuPosition | null>(null);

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
      const width = Math.min(MENU_WIDTH, Math.max(180, viewport.width - MENU_EDGE_MARGIN * 2));
      const estimatedHeight = menuRef.current?.offsetHeight || 240;
      const preferredLeft = anchorRect.left + anchorRect.width - width;
      const minLeft = viewport.offsetLeft + MENU_EDGE_MARGIN;
      const maxLeft = viewport.offsetLeft + viewport.width - width - MENU_EDGE_MARGIN;
      const left = Math.max(minLeft, Math.min(preferredLeft, maxLeft));

      const spaceBelow = viewport.offsetTop + viewport.height - anchorRect.bottom - MENU_EDGE_MARGIN;
      const openAbove = spaceBelow < estimatedHeight && anchorRect.top - viewport.offsetTop > spaceBelow;
      const rawTop = openAbove
        ? anchorRect.top - estimatedHeight - 6
        : anchorRect.bottom + 6;
      const top = Math.max(
        viewport.offsetTop + MENU_EDGE_MARGIN,
        Math.min(rawTop, viewport.offsetTop + viewport.height - estimatedHeight - MENU_EDGE_MARGIN),
      );

      setFallbackPos({ top, left, width });
    },
    [],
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

  const options = useMemo<ExportMenuOption[]>(
    () => [
      {
        id: 'journal',
        label: 'Jurnal Umum',
        description: 'Baris debit & kredit periode terpilih',
        onSelect: onExportJournal,
      },
      {
        id: 'profit-loss',
        label: 'Laba Rugi',
        description: 'Ringkasan pendapatan, HPP & beban',
        onSelect: onExportProfitLoss,
      },
      {
        id: 'balance-sheet',
        label: 'Neraca Sederhana',
        description: 'Posisi aset, kewajiban & ekuitas',
        onSelect: onExportBalanceSheet,
      },
      {
        id: 'analysis',
        label: 'Analisa Keuangan',
        description: 'Rasio, arus kas & diagnosis',
        onSelect: onExportAnalysis,
      },
    ],
    [onExportJournal, onExportProfitLoss, onExportBalanceSheet, onExportAnalysis],
  );

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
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

  const triggerStyle: CSSProperties | undefined = cssAnchor
    ? ({ '--anchor-name': anchorName } as CSSProperties)
    : undefined;

  const menuStyle: CSSProperties | undefined = cssAnchor
    ? ({ '--anchor-name': anchorName } as CSSProperties)
    : fallbackPos
      ? { top: `${fallbackPos.top}px`, left: `${fallbackPos.left}px`, width: `${fallbackPos.width}px` }
      : undefined;

  const menuContent = (
    <>
      <div {...stylex.props(styles.menuHeader)}>Ekspor Laporan CSV</div>
      <div {...stylex.props(styles.menuList)}>
        {options.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            {...stylex.props(styles.menuItem)}
            onClick={() => {
              closeMenu();
              item.onSelect();
            }}
          >
            <Download {...stylex.props(styles.menuItemIcon)} aria-hidden="true" />
            <span {...stylex.props(styles.menuItemBody)}>
              <span {...stylex.props(styles.menuItemLabel)}>{item.label}</span>
              <span {...stylex.props(styles.menuItemDesc)}>{item.description}</span>
            </span>
          </button>
        ))}
      </div>
    </>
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
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={!popoverMode ? () => setOpen((prev) => !prev) : undefined}
        {...stylex.props(u.btn, u.btn_outline, u.min_h_11, u.whitespace_nowrap, u.shrink_0)}
      >
        <Download {...stylex.props(u.size_4)} aria-hidden="true" />
        <span>Ekspor CSV</span>
        <ChevronDown
          data-popover-chevron=""
          {...stylex.props(styles.chevron, !popoverMode && open && styles.chevronOpen)}
          aria-hidden="true"
        />
      </button>

      {popoverMode ? (
        <div
          ref={menuRef}
          id={popoverId}
          popover="auto"
          data-popover-menu=""
          data-anchor-menu={cssAnchor ? 'align-end' : undefined}
          role="menu"
          aria-label="Pilih laporan akuntansi CSV"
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
            aria-label="Pilih laporan akuntansi CSV"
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
