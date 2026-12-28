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
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type SelectHTMLAttributes,
  type ToggleEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import {
  readViewportBounds,
  supportsCssAnchorPositioning,
  supportsPopoverApi,
  useFloatingAnchor,
  type AnchorRect,
  type ViewportBounds,
} from '@/lib/floating-anchor';
import { useScrollLock } from '@/lib/scroll-lock';
import { u, type SxStyles } from '@/styles/utilities';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectMenuPosition {
  placement: 'bottom' | 'top';
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function computeSelectMenuPosition(params: {
  triggerRect: { top: number; bottom: number; left: number; width: number };
  viewportHeight: number;
  viewportWidth: number;
  optionCount: number;
  viewportOffsetTop?: number;
  viewportOffsetLeft?: number;
  layoutViewportHeight?: number;
  offset?: number;
  viewportPadding?: number;
  preferredMaxHeight?: number;
  minMenuWidth?: number;
}): SelectMenuPosition {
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
    preferredMaxHeight = 256,
    minMenuWidth = 88,
  } = params;

  const visibleTop = viewportOffsetTop;
  const visibleBottom = viewportOffsetTop + viewportHeight;
  const visibleLeft = viewportOffsetLeft;
  const visibleRight = viewportOffsetLeft + viewportWidth;

  const estimatedHeight = Math.min(preferredMaxHeight, Math.max(48, optionCount * 40 + 10));
  const spaceBelow = Math.max(0, visibleBottom - triggerRect.bottom - offset - viewportPadding);
  const spaceAbove = Math.max(0, triggerRect.top - visibleTop - offset - viewportPadding);
  const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

  const desiredWidth = Math.max(triggerRect.width, minMenuWidth);
  const width = Math.min(desiredWidth, Math.max(120, viewportWidth - viewportPadding * 2));
  const left = Math.max(
    visibleLeft + viewportPadding,
    Math.min(triggerRect.left, visibleRight - viewportPadding - width),
  );

  const availableSpace = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(112, Math.min(preferredMaxHeight, availableSpace));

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

function isSameMenuPosition(a: SelectMenuPosition | null, b: SelectMenuPosition): boolean {
  if (!a || a.placement !== b.placement) return false;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.maxHeight - b.maxHeight) < 0.5 &&
    Math.abs((a.top ?? -1) - (b.top ?? -1)) < 0.5 &&
    Math.abs((a.bottom ?? -1) - (b.bottom ?? -1)) < 0.5
  );
}

export type SelectSize = 'xs' | 'sm' | 'md';

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'className'> {
  className?: SxStyles;
  size?: SelectSize;
  fullWidth?: boolean;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  validator?: boolean;
  options: SelectOption[];
  placeholder?: string;
}

interface InternalOption extends SelectOption {
  isPlaceholder?: boolean;
}

export function Select({
  size = 'md',
  fullWidth = true,
  label,
  helperText,
  validatorHint,
  error,
  validator = true,
  options,
  placeholder,
  id,
  name,
  value,
  defaultValue,
  disabled,
  required,
  onChange,
  onBlur,
  className,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const listboxId = `${selectId}-listbox`;
  const anchorName = `--sel-${generatedId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const labelId = label ? `${selectId}-label` : undefined;
  const hintMessage = error ?? validatorHint ?? 'Pilih salah satu opsi yang valid.';

  const [popoverMode, setPopoverMode] = useState(false);
  const [cssAnchor, setCssAnchor] = useState(false);

  useEffect(() => {
    setPopoverMode(supportsPopoverApi());
    setCssAnchor(supportsCssAnchorPositioning());
  }, []);

  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(() =>
    defaultValue !== undefined ? String(defaultValue) : '',
  );
  const currentValue = isControlled ? String(value ?? '') : uncontrolledValue;

  const allOptions = useMemo<InternalOption[]>(() => {
    if (!placeholder) return options;
    return [{ value: '', label: placeholder, disabled: false, isPlaceholder: true }, ...options];
  }, [options, placeholder]);

  const selectedIndex = useMemo(
    () => allOptions.findIndex((opt) => opt.value === currentValue),
    [allOptions, currentValue],
  );
  const selectedOption = selectedIndex >= 0 ? allOptions[selectedIndex] : null;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<SelectMenuPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);
  const pendingBlurOnCloseRef = useRef(false);

  useScrollLock(open, menuRef);

  const findFirstEnabledIndex = useCallback(
    (startIndex: number, step: 1 | -1): number => {
      if (allOptions.length === 0) return -1;
      let idx = startIndex;
      for (let i = 0; i < allOptions.length; i += 1) {
        const candidate = allOptions[idx];
        if (candidate && !candidate.disabled) {
          return idx;
        }
        idx = (idx + step + allOptions.length) % allOptions.length;
      }
      return -1;
    },
    [allOptions],
  );

  const applyMenuPosition = useCallback(
    (anchorRect: AnchorRect, viewport: ViewportBounds) => {
      const next = computeSelectMenuPosition({
        triggerRect: anchorRect,
        viewportHeight: viewport.height,
        viewportWidth: viewport.width,
        viewportOffsetTop: viewport.offsetTop,
        viewportOffsetLeft: viewport.offsetLeft,
        layoutViewportHeight: viewport.layoutHeight,
        optionCount: allOptions.length,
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

      setMenuPos((prev) => (isSameMenuPosition(prev, next) ? prev : next));
    },
    [allOptions.length, cssAnchor],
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

  const emitBlur = useCallback(() => {
    if (!onBlur) return;
    const syntheticEvent = {
      target: { value: currentValue, name: name ?? '' },
      currentTarget: { value: currentValue, name: name ?? '' },
    } as unknown as FocusEvent<HTMLSelectElement>;
    onBlur(syntheticEvent);
  }, [currentValue, name, onBlur]);

  const closeMenu = useCallback(
    (optionsClose?: { restoreFocus?: boolean; notifyBlur?: boolean }) => {
      if (popoverMode) {
        pendingBlurOnCloseRef.current = Boolean(optionsClose?.notifyBlur);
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
        if (optionsClose?.restoreFocus) {
          triggerRef.current?.focus({ preventScroll: true });
        }
        return;
      }

      setOpen(false);
      if (optionsClose?.restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
      if (optionsClose?.notifyBlur) {
        emitBlur();
      }
    },
    [emitBlur, popoverMode],
  );

  const openMenu = useCallback(() => {
    if (disabled || allOptions.length === 0) return;
    const initialIdx =
      selectedIndex >= 0 && !allOptions[selectedIndex]?.disabled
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
  }, [allOptions, cssAnchor, disabled, findFirstEnabledIndex, popoverMode, selectedIndex, updateMenuPosition]);

  const handlePopoverToggle = useCallback(
    (e: ToggleEvent<HTMLUListElement>) => {
      const nextOpen = e.newState === 'open';
      if (nextOpen) {
        pendingBlurOnCloseRef.current = false;
        const initialIdx =
          selectedIndex >= 0 && !allOptions[selectedIndex]?.disabled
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
          emitBlur();
        }
      }
    },
    [allOptions, cssAnchor, emitBlur, findFirstEnabledIndex, selectedIndex, updateMenuPosition],
  );

  const handleSelectOption = useCallback(
    (opt: InternalOption) => {
      if (opt.disabled) return;
      if (!isControlled) {
        setUncontrolledValue(opt.value);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: opt.value, name: name ?? '' },
          currentTarget: { value: opt.value, name: name ?? '' },
        } as unknown as ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      closeMenu({ restoreFocus: true });
    },
    [closeMenu, isControlled, name, onChange],
  );

  // Tutup popover bila Select dinonaktifkan saat terbuka
  useEffect(() => {
    if (disabled && open) {
      closeMenu();
    }
  }, [disabled, open, closeMenu]);

  // Fallback penjangkaran JS hanya berjalan bila browser belum mendukung CSS Anchor Positioning
  useFloatingAnchor({
    open: open && !cssAnchor,
    getAnchorEl: () => triggerRef.current,
    onUpdate: applyMenuPosition,
  });

  // Pastikan opsi tersorot terlihat saat berpindah dengan keyboard
  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const menu = menuRef.current;
    const optionEl = menu?.querySelector<HTMLElement>(
      `[data-option-index="${highlightedIndex}"]`,
    );
    if (menu && optionEl) {
      // Gulir wadah menu saja; scrollIntoView ikut menggeser halaman
      // sehingga daftar terlempar menjauhi pemicu saat pindah fokus.
      const menuRect = menu.getBoundingClientRect();
      const optRect = optionEl.getBoundingClientRect();
      if (optRect.top < menuRect.top) menu.scrollTop -= menuRect.top - optRect.top;
      else if (optRect.bottom > menuRect.bottom) menu.scrollTop += optRect.bottom - menuRect.bottom;
    }
  }, [open, highlightedIndex]);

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
            : findFirstEnabledIndex((highlightedIndex + 1) % allOptions.length, 1);
        setHighlightedIndex(nextIdx);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prevIdx =
          highlightedIndex < 0
            ? findFirstEnabledIndex(allOptions.length - 1, -1)
            : findFirstEnabledIndex(
                (highlightedIndex - 1 + allOptions.length) % allOptions.length,
                -1,
              );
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
        setHighlightedIndex(findFirstEnabledIndex(allOptions.length - 1, -1));
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        const activeOpt = allOptions[highlightedIndex];
        if (activeOpt && !activeOpt.disabled) {
          handleSelectOption(activeOpt);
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

  const handleTriggerBlur = (e: FocusEvent<HTMLButtonElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && menuRef.current?.contains(nextFocused)) {
      return;
    }
    if (!open) {
      emitBlur();
    }
  };

  const displayLabel = selectedOption ? selectedOption.label : placeholder ?? 'Pilih opsi...';
  const isShowingPlaceholder = !selectedOption || Boolean(selectedOption.isPlaceholder);

  const menuStylex = stylex.props(u.select_menu);
  const canInvokePopover = popoverMode && allOptions.length > 0;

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
    <ul
      ref={menuRef}
      id={listboxId}
      role="listbox"
      popover={popoverMode ? 'auto' : undefined}
      onToggle={popoverMode ? handlePopoverToggle : undefined}
      aria-labelledby={labelId}
      aria-label={!label ? ariaLabel ?? 'Daftar pilihan' : undefined}
      tabIndex={-1}
      data-popover-menu={popoverMode ? '' : undefined}
      data-placement={!cssAnchor && menuPos ? menuPos.placement : undefined}
      data-anchor-menu={cssAnchor ? 'match-width' : undefined}
      {...menuStylex}
      style={menuInlineStyle}
    >
      {allOptions.map((opt, idx) => {
        const isSelected = opt.value === currentValue;
        const isHighlighted = idx === highlightedIndex;
        return (
          <li
            key={`${opt.value}-${idx}`}
            id={`${listboxId}-opt-${idx}`}
            role="option"
            aria-selected={isSelected}
            aria-disabled={opt.disabled ? true : undefined}
            data-option-index={idx}
            onMouseDown={(e) => {
              // Cegah blur pemicu sebelum klik opsi diproses
              e.preventDefault();
            }}
            onClick={() => handleSelectOption(opt)}
            {...stylex.props(
              u.select_option,
              isSelected && isHighlighted
                ? u.select_option_selected_highlighted
                : isSelected
                  ? u.select_option_selected
                  : isHighlighted
                    ? u.select_option_highlighted
                    : null,
              opt.disabled && u.select_option_disabled,
            )}
          >
            {isSelected ? (
              <Check {...stylex.props(u.select_check_icon)} aria-hidden="true" />
            ) : (
              <span {...stylex.props(u.select_check_icon)} aria-hidden="true" />
            )}
            <span {...stylex.props(u.select_option_label)}>{opt.label}</span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div
      data-field-control=""
      data-popover-host=""
      {...stylex.props(u.form_control, fullWidth ? u.w_full : u.select_wrapper_auto)}
    >
      {label && (
        <label id={labelId} htmlFor={selectId} {...stylex.props(u.label, u.py_1)}>
          <span data-field-label="" {...stylex.props(u.label_text, u.font_medium, u.text_base_content)}>
            {label}
            {required && <span {...stylex.props(u.text_error, u.ml_0_5)}>*</span>}
          </span>
        </label>
      )}

      {name && <input type="hidden" name={name} value={currentValue} disabled={disabled} />}

      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        disabled={disabled}
        popoverTarget={canInvokePopover ? listboxId : undefined}
        popoverTargetAction={canInvokePopover ? 'toggle' : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open || popoverMode ? listboxId : undefined}
        aria-activedescendant={
          open && highlightedIndex >= 0 ? `${listboxId}-opt-${highlightedIndex}` : undefined
        }
        aria-labelledby={labelId}
        aria-label={!label ? ariaLabel : undefined}
        aria-describedby={ariaDescribedBy}
        aria-required={required ? true : undefined}
        aria-invalid={error ? true : undefined}
        data-field-input=""
        data-popover-trigger="field"
        data-sx={validator ? 'validator' : undefined}
        data-anchor-trigger={cssAnchor ? true : undefined}
        style={cssAnchor ? ({ '--anchor-name': anchorName } as React.CSSProperties) : undefined}
        onClick={
          popoverMode
            ? undefined
            : () => {
                if (open) {
                  closeMenu();
                } else {
                  openMenu();
                }
              }
        }
        onKeyDown={handleTriggerKeyDown}
        onBlur={handleTriggerBlur}
        {...stylex.props(
          u.select_trigger,
          !fullWidth && u.select_trigger_auto,
          size === 'xs' && u.select_trigger_xs,
          size === 'sm' && u.select_trigger_sm,
          !popoverMode && open && u.select_trigger_open,
          disabled && u.select_trigger_disabled,
          className as StyleXStyles,
        )}
        data-autofocus={(rest as Record<string, unknown>)['data-autofocus'] as string | undefined}
      >
        <span
          {...stylex.props(
            u.select_trigger_text,
            !fullWidth && u.select_trigger_text_auto,
            isShowingPlaceholder && u.select_trigger_placeholder,
          )}
        >
          {displayLabel}
        </span>
        <ChevronDown
          data-popover-chevron=""
          {...stylex.props(
            u.select_chevron,
            size === 'xs' && u.select_chevron_xs,
            !popoverMode && open && u.select_chevron_open,
          )}
          aria-hidden="true"
        />
      </button>

      {popoverMode
        ? menuElement
        : open && (cssAnchor || menuPos) && portalTarget && createPortal(menuElement, portalTarget)}

      {error ? (
        <p data-field-error="" {...stylex.props(u.mt_1, u.text_xs, u.text_error)} role="alert">
          {error}
        </p>
      ) : validator ? (
        <p {...stylex.props(u.hidden, u.mt_1, u.text_xs)} data-sx="validator-hint" role="alert">
          {hintMessage}
        </p>
      ) : null}
      {helperText && <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_65)}>{helperText}</p>}
    </div>
  );
}
