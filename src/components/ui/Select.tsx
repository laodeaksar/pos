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
import { colors, radii } from '../../styles/tokens.stylex';
import { u, type SxStyles } from '@/styles/utilities';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const styles = stylex.create({
  trigger: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    width: '100%',
    minHeight: '2.75rem',
    paddingLeft: '0.75rem',
    paddingRight: '0.75rem',
    backgroundColor: colors.base100,
    color: colors.baseContent,
    fontSize: '0.875rem',
    lineHeight: '1.25rem',
    textAlign: 'left',
    cursor: 'pointer',
    touchAction: 'manipulation',
    borderTopWidth: '1px',
    borderRightWidth: '1px',
    borderBottomWidth: '1px',
    borderLeftWidth: '1px',
    borderTopStyle: 'solid',
    borderRightStyle: 'solid',
    borderBottomStyle: 'solid',
    borderLeftStyle: 'solid',
    borderTopColor: 'var(--input-color)',
    borderRightColor: 'var(--input-color)',
    borderBottomColor: 'var(--input-color)',
    borderLeftColor: 'var(--input-color)',
    borderStartStartRadius: radii.field,
    borderStartEndRadius: radii.field,
    borderEndEndRadius: radii.field,
    borderEndStartRadius: radii.field,
    '--input-color': {
      default: `color-mix(in oklab, ${colors.baseContent} 20%, transparent)`,
      ':hover': `color-mix(in oklab, ${colors.baseContent} 32%, transparent)`,
      ':focus-visible': colors.baseContent,
    },
    outlineStyle: {
      default: 'none',
      ':focus-visible': 'solid',
    },
    outlineWidth: {
      default: null,
      ':focus-visible': '2px',
    },
    outlineColor: {
      default: null,
      ':focus-visible': 'var(--input-color)',
    },
    outlineOffset: {
      default: null,
      ':focus-visible': '2px',
    },
    transitionProperty: 'border-color, background-color, color, box-shadow',
    transitionDuration: '150ms',
  },
  triggerOpen: {
    '--input-color': colors.primary,
    outlineStyle: 'solid',
    outlineWidth: '2px',
    outlineColor: `color-mix(in oklab, ${colors.primary} 30%, transparent)`,
    outlineOffset: '1px',
  },
  triggerError: {
    '--input-color': colors.error,
  },
  triggerDisabled: {
    cursor: 'not-allowed',
    opacity: '0.6',
    backgroundColor: `color-mix(in oklab, ${colors.base200} 70%, transparent)`,
  },
  triggerText: {
    minWidth: '0',
    flex: '1 1 0%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  triggerPlaceholder: {
    color: `color-mix(in oklab, ${colors.baseContent} 50%, transparent)`,
  },
  chevron: {
    width: '1rem',
    height: '1rem',
    flexShrink: '0',
    color: `color-mix(in oklab, ${colors.baseContent} 55%, transparent)`,
    transitionProperty: 'transform, color',
    transitionDuration: '150ms',
  },
  chevronOpen: {
    transform: 'rotate(180deg)',
    color: colors.primary,
  },
  menu: {
    position: 'fixed',
    zIndex: '70',
    margin: '0',
    padding: '0.25rem',
    listStyleType: 'none',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    backgroundColor: colors.base100,
    color: colors.baseContent,
    borderTopWidth: '1px',
    borderRightWidth: '1px',
    borderBottomWidth: '1px',
    borderLeftWidth: '1px',
    borderTopStyle: 'solid',
    borderRightStyle: 'solid',
    borderBottomStyle: 'solid',
    borderLeftStyle: 'solid',
    borderTopColor: colors.base300,
    borderRightColor: colors.base300,
    borderBottomColor: colors.base300,
    borderLeftColor: colors.base300,
    borderStartStartRadius: 'var(--radius-xl)',
    borderStartEndRadius: 'var(--radius-xl)',
    borderEndEndRadius: 'var(--radius-xl)',
    borderEndStartRadius: 'var(--radius-xl)',
    boxShadow:
      '0 12px 28px -6px color-mix(in oklab, #000000 18%, transparent), 0 4px 10px -2px color-mix(in oklab, #000000 10%, transparent)',
  },
  option: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    width: '100%',
    minHeight: '2.375rem',
    paddingTop: '0.45rem',
    paddingBottom: '0.45rem',
    paddingLeft: '0.625rem',
    paddingRight: '0.625rem',
    borderStartStartRadius: 'var(--radius-lg)',
    borderStartEndRadius: 'var(--radius-lg)',
    borderEndEndRadius: 'var(--radius-lg)',
    borderEndStartRadius: 'var(--radius-lg)',
    fontSize: '0.875rem',
    lineHeight: '1.25rem',
    color: colors.baseContent,
    cursor: 'pointer',
    userSelect: 'none',
    transitionProperty: 'background-color, color',
    transitionDuration: '120ms',
  },
  optionHighlighted: {
    backgroundColor: colors.base200,
  },
  optionSelected: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 12%, transparent)`,
    color: colors.primary,
    fontWeight: '600',
  },
  optionSelectedHighlighted: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 18%, transparent)`,
    color: colors.primary,
    fontWeight: '600',
  },
  optionDisabled: {
    opacity: '0.45',
    cursor: 'not-allowed',
  },
  optionLabel: {
    minWidth: '0',
    flex: '1 1 0%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  checkIcon: {
    width: '1rem',
    height: '1rem',
    flexShrink: '0',
    color: colors.primary,
  },
});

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

    const handleReposition = () => updateMenuPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updateMenuPosition]);

  // Pastikan opsi tersorot terlihat saat berpindah dengan keyboard
  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const optionEl = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${highlightedIndex}"]`,
    );
    optionEl?.scrollIntoView({ block: 'nearest' });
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

  const menuStylex = stylex.props(styles.menu);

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
          styles.trigger,
          open && styles.triggerOpen,
          !!error && styles.triggerError,
          disabled && styles.triggerDisabled,
          className as StyleXStyles,
        )}
        data-autofocus={(rest as Record<string, unknown>)['data-autofocus'] as string | undefined}
      >
        <span
          {...stylex.props(
            styles.triggerText,
            isShowingPlaceholder && styles.triggerPlaceholder,
          )}
        >
          {displayLabel}
        </span>
        <ChevronDown
          {...stylex.props(styles.chevron, open && styles.chevronOpen)}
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
                    styles.option,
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
                  <span {...stylex.props(styles.optionLabel)}>{opt.label}</span>
                  {isSelected && <Check {...stylex.props(styles.checkIcon)} aria-hidden="true" />}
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
