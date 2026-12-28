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
  type ToggleEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  readViewportBounds,
  supportsCssAnchorPositioning,
  supportsPopoverApi,
  useFloatingAnchor,
  type AnchorRect,
  type ViewportBounds,
} from '@/lib/floating-anchor';
import { formatShortDateId } from '@/lib/format';
import { useScrollLock } from '@/lib/scroll-lock';
import { u, type SxStyles } from '@/styles/utilities';
import { Button } from './Button';
import { IconButton } from './IconButton';

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

const MONTH_LABELS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export interface ParsedLocalDate {
  year: number;
  month: number; // 0-indexed (0 = Januari, 11 = Desember)
  day: number;
}

export interface CalendarGridCell {
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export interface CalendarPopoverPosition {
  placement: 'bottom' | 'top';
  top?: number;
  bottom?: number;
  left: number;
}

export function getLocalTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateKey(dateKey: string): ParsedLocalDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const check = new Date(year, month, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatLocalDateKey(year: number, month: number, day: number): string {
  const d = new Date(year, month, day);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dayStr = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dayStr}`;
}

export function shiftCalendarDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseLocalDateKey(dateKey);
  if (!parsed) return dateKey;
  return formatLocalDateKey(parsed.year, parsed.month, parsed.day + deltaDays);
}

/**
 * Bangun 42 sel (6 minggu x 7 hari, mulai Senin) untuk tampilan grid bulanan.
 */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
  todayKey: string,
): CalendarGridCell[] {
  const firstOfMonth = new Date(year, month, 1);
  // JS getDay(): 0 = Minggu ... 6 = Sabtu -> konversi agar Senin = 0 ... Minggu = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const cells: CalendarGridCell[] = [];

  for (let i = 0; i < 42; i += 1) {
    const cellDate = new Date(year, month, 1 - startOffset + i);
    const cellYear = cellDate.getFullYear();
    const cellMonth = cellDate.getMonth();
    const cellDay = cellDate.getDate();
    const dateKey = formatLocalDateKey(cellYear, cellMonth, cellDay);
    cells.push({
      dateKey,
      day: cellDay,
      inCurrentMonth: cellYear === year && cellMonth === month,
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

export function computeCalendarPopoverPosition(params: {
  triggerRect: { top: number; bottom: number; left: number; width: number };
  viewportHeight: number;
  viewportWidth: number;
  viewportOffsetTop?: number;
  viewportOffsetLeft?: number;
  layoutViewportHeight?: number;
  popoverWidth?: number;
  popoverHeight?: number;
  offset?: number;
  viewportPadding?: number;
}): CalendarPopoverPosition {
  const {
    triggerRect,
    viewportHeight,
    viewportWidth,
    viewportOffsetTop = 0,
    viewportOffsetLeft = 0,
    layoutViewportHeight = viewportHeight,
    popoverWidth = 288,
    popoverHeight = 340,
    offset = 8,
    viewportPadding = 12,
  } = params;

  const visibleTop = viewportOffsetTop;
  const visibleBottom = viewportOffsetTop + viewportHeight;
  const visibleLeft = viewportOffsetLeft;
  const visibleRight = viewportOffsetLeft + viewportWidth;

  const spaceBelow = Math.max(0, visibleBottom - triggerRect.bottom - offset - viewportPadding);
  const spaceAbove = Math.max(0, triggerRect.top - visibleTop - offset - viewportPadding);
  const openUpward = spaceBelow < popoverHeight && spaceAbove > spaceBelow;

  // Pusatkan popover relatif terhadap pemicu, lalu jepit agar tetap di dalam layar
  const centeredLeft = triggerRect.left + triggerRect.width / 2 - popoverWidth / 2;
  const minLeft = visibleLeft + viewportPadding;
  const maxLeft = Math.max(minLeft, visibleRight - viewportPadding - popoverWidth);
  const left = Math.max(minLeft, Math.min(centeredLeft, maxLeft));

  if (openUpward) {
    const minBottom = Math.max(
      viewportPadding,
      layoutViewportHeight - visibleBottom + viewportPadding,
    );
    return {
      placement: 'top',
      bottom: Math.max(minBottom, layoutViewportHeight - triggerRect.top + offset),
      left,
    };
  }

  return {
    placement: 'bottom',
    top: Math.max(visibleTop + viewportPadding, triggerRect.bottom + offset),
    left,
  };
}

function isSamePopoverPosition(
  a: CalendarPopoverPosition | null,
  b: CalendarPopoverPosition,
): boolean {
  if (!a || a.placement !== b.placement) return false;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs((a.top ?? -1) - (b.top ?? -1)) < 0.5 &&
    Math.abs((a.bottom ?? -1) - (b.bottom ?? -1)) < 0.5
  );
}

export interface CalendarProps {
  /** Tanggal terpilih dalam format YYYY-MM-DD */
  value: string;
  onChange: (nextDateKey: string) => void;
  /** Batas tanggal minimum (YYYY-MM-DD) */
  minDate?: string;
  /** Batas tanggal maksimum (YYYY-MM-DD) */
  maxDate?: string;
  /** Tanggal hari ini untuk penanda & tombol cepat Hari Ini (default: tanggal lokal perangkat) */
  todayKey?: string;
  /** Tampilkan tombol panah geser hari sebelumnya / berikutnya di samping pemicu tanggal */
  showDayNavigation?: boolean;
  /** Nonaktifkan tombol hari sebelumnya */
  disablePrevDay?: boolean;
  /** Nonaktifkan tombol hari berikutnya */
  disableNextDay?: boolean;
  /** Handler kustom saat klik hari sebelumnya (bawaan: value - 1 hari) */
  onPrevDay?: () => void;
  /** Handler kustom saat klik hari berikutnya (bawaan: value + 1 hari) */
  onNextDay?: () => void;
  /** Label aksesibilitas untuk pemicu pemilih tanggal */
  ariaLabel?: string;
  disabled?: boolean;
  className?: SxStyles;
}

export function Calendar({
  value,
  onChange,
  minDate,
  maxDate,
  todayKey: todayKeyProp,
  showDayNavigation = false,
  disablePrevDay,
  disableNextDay,
  onPrevDay,
  onNextDay,
  ariaLabel = 'Pilih tanggal',
  disabled = false,
  className,
}: CalendarProps) {
  const popoverId = useId();
  const anchorName = `--cal-${popoverId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const resolvedTodayKey = todayKeyProp ?? getLocalTodayDateKey();
  const parsedValue = useMemo(
    () => parseLocalDateKey(value) ?? parseLocalDateKey(resolvedTodayKey) ?? { year: 2026, month: 0, day: 1 },
    [value, resolvedTodayKey],
  );

  const [popoverMode, setPopoverMode] = useState(false);
  const [cssAnchor, setCssAnchor] = useState(false);

  useEffect(() => {
    setPopoverMode(supportsPopoverApi());
    setCssAnchor(supportsCssAnchorPositioning());
  }, []);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsedValue.year);
  const [viewMonth, setViewMonth] = useState(parsedValue.month);
  const [popoverPos, setPopoverPos] = useState<CalendarPopoverPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const barRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLElement | null>(null);

  useScrollLock(open, popoverRef);

  // Sinkronkan bulan tampilan saat prop value berubah dari luar (mis. klik panah hari / Hari Ini)
  useEffect(() => {
    setViewYear(parsedValue.year);
    setViewMonth(parsedValue.month);
  }, [parsedValue.year, parsedValue.month]);

  const applyPopoverPosition = useCallback(
    (anchorRect: AnchorRect, viewport: ViewportBounds) => {
      const next = computeCalendarPopoverPosition({
        triggerRect: anchorRect,
        viewportHeight: viewport.height,
        viewportWidth: viewport.width,
        viewportOffsetTop: viewport.offsetTop,
        viewportOffsetLeft: viewport.offsetLeft,
        layoutViewportHeight: viewport.layoutHeight,
      });

      const popoverEl = popoverRef.current;
      if (popoverEl && !cssAnchor) {
        popoverEl.dataset.placement = next.placement;
        popoverEl.style.left = `${next.left}px`;
        if (next.placement === 'top') {
          popoverEl.style.top = 'auto';
          popoverEl.style.bottom = `${next.bottom}px`;
        } else {
          popoverEl.style.bottom = 'auto';
          popoverEl.style.top = `${next.top}px`;
        }
      }

      setPopoverPos((prev) => (isSamePopoverPosition(prev, next) ? prev : next));
    },
    [cssAnchor],
  );

  const updatePopoverPosition = useCallback(() => {
    const anchor = barRef.current ?? triggerRef.current;
    if (!anchor || typeof window === 'undefined' || cssAnchor) return;
    const rect = anchor.getBoundingClientRect();
    applyPopoverPosition(
      {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
      },
      readViewportBounds(),
    );
  }, [applyPopoverPosition, cssAnchor]);

  const closePopover = useCallback(
    (restoreFocus = false) => {
      if (popoverMode) {
        const popoverEl = popoverRef.current;
        if (popoverEl && popoverEl.matches(':popover-open')) {
          try {
            popoverEl.hidePopover();
          } catch {
            setOpen(false);
          }
        } else {
          setOpen(false);
        }
      } else {
        setOpen(false);
      }
      if (restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    },
    [popoverMode],
  );

  const openPopover = useCallback(() => {
    if (disabled) return;
    setViewYear(parsedValue.year);
    setViewMonth(parsedValue.month);

    if (popoverMode) {
      const popoverEl = popoverRef.current;
      if (popoverEl && !popoverEl.matches(':popover-open')) {
        try {
          popoverEl.showPopover();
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
      updatePopoverPosition();
    }
    setOpen(true);
  }, [cssAnchor, disabled, parsedValue.month, parsedValue.year, popoverMode, updatePopoverPosition]);

  const handlePopoverToggle = useCallback(
    (e: ToggleEvent<HTMLElement>) => {
      const nextOpen = e.newState === 'open';
      if (nextOpen) {
        setViewYear(parsedValue.year);
        setViewMonth(parsedValue.month);
        if (!cssAnchor) {
          updatePopoverPosition();
        }
      }
      setOpen(nextOpen);
    },
    [cssAnchor, parsedValue.month, parsedValue.year, updatePopoverPosition],
  );

  // Tutup popover bila Calendar dinonaktifkan saat terbuka
  useEffect(() => {
    if (disabled && open) {
      closePopover(false);
    }
  }, [disabled, open, closePopover]);

  // Fallback penjangkaran JS hanya berjalan bila browser belum mendukung CSS Anchor Positioning
  useFloatingAnchor({
    open: open && !cssAnchor,
    getAnchorEl: () => barRef.current ?? triggerRef.current,
    onUpdate: applyPopoverPosition,
  });

  // Fallback dismiss klik luar & Escape hanya untuk browser tanpa Popover API native
  useEffect(() => {
    if (!open || popoverMode) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      closePopover(false);
    };

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePopover(true);
      }
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, popoverMode, closePopover]);

  const isDateDisabled = useCallback(
    (dateKey: string): boolean => {
      if (minDate && dateKey < minDate) return true;
      if (maxDate && dateKey > maxDate) return true;
      return false;
    },
    [maxDate, minDate],
  );

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth, resolvedTodayKey),
    [viewYear, viewMonth, resolvedTodayKey],
  );

  const handleShiftMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handleSelectDate = (dateKey: string) => {
    if (isDateDisabled(dateKey)) return;
    onChange(dateKey);
    closePopover(true);
  };

  const prevDayKey = shiftCalendarDateKey(value, -1);
  const nextDayKey = shiftCalendarDateKey(value, 1);
  const isPrevDisabled = disabled || (disablePrevDay ?? (minDate ? prevDayKey < minDate : false));
  const isNextDisabled = disabled || (disableNextDay ?? (maxDate ? nextDayKey > maxDate : false));
  const isTodayOutOfRange = isDateDisabled(resolvedTodayKey);

  const popoverStylex = stylex.props(u.calendar_popover);

  const popoverInlineStyle: React.CSSProperties | undefined = cssAnchor
    ? ({
        ...popoverStylex.style,
        '--anchor-name': anchorName,
      } as React.CSSProperties)
    : popoverPos
      ? {
          ...popoverStylex.style,
          left: `${popoverPos.left}px`,
          ...(popoverPos.placement === 'top'
            ? { top: 'auto', bottom: `${popoverPos.bottom}px` }
            : { top: `${popoverPos.top}px`, bottom: 'auto' }),
        }
      : popoverStylex.style;

  const popoverElement = (
    <section
      ref={popoverRef}
      id={popoverId}
      role="dialog"
      popover={popoverMode ? 'auto' : undefined}
      onToggle={popoverMode ? handlePopoverToggle : undefined}
      aria-modal="false"
      aria-label={ariaLabel}
      data-popover-menu={popoverMode ? '' : undefined}
      data-placement={!cssAnchor && popoverPos ? popoverPos.placement : undefined}
      data-anchor-menu={cssAnchor ? true : undefined}
      {...popoverStylex}
      style={popoverInlineStyle}
    >
      <div {...stylex.props(u.calendar_header)}>
        <IconButton
          size="xs"
          variant="ghost"
          label="Bulan sebelumnya"
          onClick={() => handleShiftMonth(-1)}
          icon={<ChevronLeft {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        />
        <span {...stylex.props(u.calendar_month_label)}>
          {MONTH_LABELS[viewMonth]} {viewYear}
        </span>
        <IconButton
          size="xs"
          variant="ghost"
          label="Bulan berikutnya"
          onClick={() => handleShiftMonth(1)}
          icon={<ChevronRight {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        />
      </div>

      <div {...stylex.props(u.calendar_weekdays)} aria-hidden="true">
        {WEEKDAY_LABELS.map((dayLabel) => (
          <span key={dayLabel} {...stylex.props(u.calendar_weekday)}>
            {dayLabel}
          </span>
        ))}
      </div>

      <div {...stylex.props(u.calendar_grid)} role="grid" aria-label={`${MONTH_LABELS[viewMonth]} ${viewYear}`}>
        {cells.map((cell) => {
          const isSelected = cell.dateKey === value;
          const cellDisabled = isDateDisabled(cell.dateKey);
          return (
            <button
              key={cell.dateKey}
              type="button"
              disabled={cellDisabled}
              aria-label={formatShortDateId(cell.dateKey)}
              aria-pressed={isSelected}
              aria-current={cell.isToday ? 'date' : undefined}
              onClick={() => handleSelectDate(cell.dateKey)}
              {...stylex.props(
                u.calendar_day,
                !cell.inCurrentMonth && u.calendar_day_outside,
                cell.isToday && !isSelected && u.calendar_day_today,
                isSelected && u.calendar_day_selected,
                cellDisabled && u.calendar_day_disabled,
              )}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <div {...stylex.props(u.calendar_footer)}>
        <span {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money)}>
          {formatShortDateId(value)}
        </span>
        <Button
          size="xs"
          variant="ghost"
          disabled={isTodayOutOfRange || value === resolvedTodayKey}
          onClick={() => handleSelectDate(resolvedTodayKey)}
          className={[u.text_primary]}
        >
          Hari Ini
        </Button>
      </div>
    </section>
  );

  return (
    <div
      ref={barRef}
      data-popover-host=""
      data-anchor-trigger={cssAnchor ? true : undefined}
      style={cssAnchor ? ({ '--anchor-name': anchorName } as React.CSSProperties) : undefined}
      {...stylex.props(u.calendar_bar, className as StyleXStyles)}
    >
      {showDayNavigation && (
        <IconButton
          size="sm"
          label="Hari sebelumnya"
          disabled={isPrevDisabled}
          onClick={() => {
            if (onPrevDay) {
              onPrevDay();
            } else {
              onChange(prevDayKey);
            }
          }}
          icon={<ChevronLeft {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        />
      )}

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        popoverTarget={popoverMode ? popoverId : undefined}
        popoverTargetAction={popoverMode ? 'toggle' : undefined}
        data-popover-trigger="field"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open || popoverMode ? popoverId : undefined}
        onClick={
          popoverMode
            ? undefined
            : () => {
                if (open) {
                  closePopover(false);
                } else {
                  openPopover();
                }
              }
        }
        {...stylex.props(
          u.calendar_trigger,
          !popoverMode && open && u.calendar_trigger_open,
          disabled && u.calendar_trigger_disabled,
        )}
      >
        <CalendarIcon
          {...stylex.props(u.w_3_5, u.h_3_5, u.text_base_content_60, u.shrink_0)}
          aria-hidden="true"
        />
        <span>{formatShortDateId(value)}</span>
      </button>

      {showDayNavigation && (
        <IconButton
          size="sm"
          label="Hari berikutnya"
          disabled={isNextDisabled}
          onClick={() => {
            if (onNextDay) {
              onNextDay();
            } else {
              onChange(nextDayKey);
            }
          }}
          icon={<ChevronRight {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
        />
      )}

      {popoverMode
        ? popoverElement
        : open && (cssAnchor || popoverPos) && portalTarget && createPortal(popoverElement, portalTarget)}
    </div>
  );
}
