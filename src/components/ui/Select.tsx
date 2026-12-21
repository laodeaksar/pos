import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useScrollLock } from '@/lib/scroll-lock';
import { u, type SxStyles } from '@/styles/utilities';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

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
  offset?: number;
  viewportPadding?: number;
  preferredMaxHeight?: number;
}): SelectMenuPosition {
  const {
    triggerRect,
    viewportHeight,
    viewportWidth,
    optionCount,
    offset = 6,
    viewportPadding = 12,
    preferredMaxHeight = 256,
  } = params;

  const estimatedHeight = Math.min(preferredMaxHeight, Math.max(48, optionCount * 40 + 10));
  const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - offset - viewportPadding);
  const spaceAbove = Math.max(0, triggerRect.top - offset - viewportPadding);
  const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

  const width = Math.min(triggerRect.width, Math.max(120, viewportWidth - viewportPadding * 2));
  const left = Math.max(
    viewportPadding,
    Math.min(triggerRect.left, viewportWidth - viewportPadding - width),
  );

  const availableSpace = openUpward ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(112, Math.min(preferredMaxHeight, availableSpace));

  if (openUpward) {
    return {
      placement: 'top',
      bottom: Math.max(viewportPadding, viewportHeight - triggerRect.top + offset),
      left,
      width,
      maxHeight,
    };
  }

  return {
    placement: 'bottom',
    top: Math.max(viewportPadding, triggerRect.bottom + offset),
    left,
    width,
    maxHeight,
  };
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'className'> {
  className?: SxStyles;
  label?: string;
  helperText?: string;
  validatorHint?: string;
  error?: string;
  requiredMark?: boolean;
  validator?: boolean;
  options: SelectOption[];
  placeholder?: string;
}

interface InternalOption extends SelectOption {
  isPlaceholder?: boolean;
}

export function Select({
  label,
  helperText,
  validatorHint,
  error,
  requiredMark,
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
  const labelId = label ? `${selectId}-label` : undefined;
  const hintMessage = error ?? validatorHint ?? 'Pilih salah satu opsi yang valid.';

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

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;
    const rect = trigger.getBoundingClientRect();
    setMenuPos(
      computeSelectMenuPosition({
        triggerRect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          width: rect.width,
        },
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth,
        optionCount: allOptions.length,
      }),
    );
  }, [allOptions.length]);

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
      setOpen(false);
      if (optionsClose?.restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
      if (optionsClose?.notifyBlur) {
        emitBlur();
      }
    },
    [emitBlur],
  );

  const openMenu = useCallback(() => {
    if (disabled || allOptions.length === 0) return;
    const trigger = triggerRef.current;
    if (trigger && typeof document !== 'undefined') {
      const dialogAncestor = trigger.closest('dialog');
      setPortalTarget(dialogAncestor instanceof HTMLElement ? dialogAncestor : document.body);
    }
    const initialIdx =
      selectedIndex >= 0 && !allOptions[selectedIndex]?.disabled
        ? selectedIndex
        : findFirstEnabledIndex(0, 1);
    setHighlightedIndex(initialIdx);
    updateMenuPosition();
    setOpen(true);
  }, [allOptions, disabled, findFirstEnabledIndex, selectedIndex, updateMenuPosition]);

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

  // Perbarui posisi menu saat dibuka, scroll, atau resize viewport
  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const raf = requestAnimationFrame(() => updateMenuPosition());

    const handleReposition = () => updateMenuPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updateMenuPosition]);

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

  // Tutup saat klik di luar pemicu & menu, serta tahan tombol Escape agar tidak menutup Modal induk
  useEffect(() => {
    if (!open) return;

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
  }, [open, closeMenu]);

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
        e.preventDefault();
        e.stopPropagation();
        closeMenu({ restoreFocus: true });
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

  return (
    <div {...stylex.props(u.form_control, u.w_full)}>
      {label && (
        <label id={labelId} htmlFor={selectId} {...stylex.props(u.label, u.py_1)}>
          <span {...stylex.props(u.label_text, u.font_medium, u.text_base_content)}>
            {label}
            {requiredMark && <span {...stylex.props(u.text_error, u.ml_0_5)}>*</span>}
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
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && highlightedIndex >= 0 ? `${listboxId}-opt-${highlightedIndex}` : undefined
        }
        aria-labelledby={labelId}
        aria-label={!label ? ariaLabel : undefined}
        aria-describedby={ariaDescribedBy}
        aria-required={required ? true : undefined}
        aria-invalid={error ? true : undefined}
        data-sx={validator ? 'validator' : undefined}
        onClick={() => {
          if (open) {
            closeMenu();
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        onBlur={handleTriggerBlur}
        {...stylex.props(
          u.select_trigger,
          open && u.select_trigger_open,
          !!error && u.select_trigger_error,
          disabled && u.select_trigger_disabled,
          className as StyleXStyles,
        )}
        data-autofocus={(rest as Record<string, unknown>)['data-autofocus'] as string | undefined}
      >
        <span
          {...stylex.props(
            u.select_trigger_text,
            isShowingPlaceholder && u.select_trigger_placeholder,
          )}
        >
          {displayLabel}
        </span>
        <ChevronDown
          {...stylex.props(u.select_chevron, open && u.select_chevron_open)}
          aria-hidden="true"
        />
      </button>

      {open &&
        menuPos &&
        portalTarget &&
        createPortal(
          <ul
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-labelledby={labelId}
            aria-label={!label ? ariaLabel ?? 'Daftar pilihan' : undefined}
            tabIndex={-1}
            data-placement={menuPos.placement}
            {...menuStylex}
            style={{
              ...menuStylex.style,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              maxHeight: `${menuPos.maxHeight}px`,
              ...(menuPos.placement === 'top'
                ? { bottom: `${menuPos.bottom}px` }
                : { top: `${menuPos.top}px` }),
            }}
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
                  onMouseEnter={() => {
                    if (!opt.disabled) setHighlightedIndex(idx);
                  }}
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
          </ul>,
          portalTarget,
        )}

      {error ? (
        <p {...stylex.props(u.mt_1, u.text_xs, u.text_error)} role="alert">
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
