import * as stylex from '@stylexjs/stylex';
import type * as React from 'react';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type ToggleEvent } from 'react';
import { Info } from 'lucide-react';
import { positionPopoverFallback, supportsCssAnchorPositioning } from '@/lib/floating-anchor';
import { guidePopoverStyles as styles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import type { ButtonSize } from './Button';
import { IconButton } from './IconButton';

export interface GuideButtonProps {
  /** Judul popover panduan. */
  title: string;
  /** Deskripsi singkat opsional di bawah judul popover. */
  description?: string;
  /** Daftar poin penjelasan ringkas. */
  items: readonly string[];
  /** Blok catatan/aksi tambahan opsional di dalam badan popover. */
  extraContent?: (close: () => void) => ReactNode;
  /** Label aksesibilitas & tooltip tombol ikon pemicu (bawaan: "Info panduan"). */
  label?: string;
  /** Ukuran tombol ikon pemicu (bawaan: "xs"). */
  size?: ButtonSize;
  /** Perataan horizontal popover terhadap tombol pemicu (bawaan: "end"). */
  align?: 'end' | 'start';
}

/**
 * Tombol ikon ghost reusable berbasis HTML Popover API (`popoverTarget` + `popover="auto"`)
 * untuk menampilkan info panduan ringkas secara kontekstual dengan light-dismiss native.
 */
export function GuideButton({
  title,
  description,
  items,
  extraContent,
  label = 'Info panduan',
  size = 'xs',
  align = 'end',
}: GuideButtonProps) {
  const generatedId = useId();
  const cleanId = generatedId.replace(/[^a-zA-Z0-9]/g, '');
  const popoverId = `guide-popover-${cleanId}`;
  const anchorName = `--guide-${cleanId}`;

  const [cssAnchor, setCssAnchor] = useState(false);
  const [open, setOpen] = useState(false);

  const hostRef = useRef<HTMLSpanElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCssAnchor(supportsCssAnchorPositioning());
  }, []);

  const close = useCallback(() => {
    const el = popoverRef.current;
    if (el && typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
      try {
        el.hidePopover();
      } catch {
        setOpen(false);
      }
      return;
    }
    setOpen(false);
  }, []);

  const handleToggle = useCallback(
    (e: ToggleEvent<HTMLDivElement>) => {
      const nextOpen = e.newState === 'open';
      setOpen(nextOpen);
      if (nextOpen && !cssAnchor && hostRef.current && popoverRef.current) {
        positionPopoverFallback(hostRef.current, popoverRef.current, { align });
      }
    },
    [align, cssAnchor],
  );

  const triggerStyle: React.CSSProperties | undefined = cssAnchor
    ? ({ '--anchor-name': anchorName } as React.CSSProperties)
    : undefined;

  const panelStylex = stylex.props(styles.panel, !cssAnchor && styles.panelFallbackFixed);
  const panelStyle: React.CSSProperties | undefined = cssAnchor
    ? ({ ...panelStylex.style, '--anchor-name': anchorName } as React.CSSProperties)
    : panelStylex.style;

  return (
    <span ref={hostRef} data-popover-host="" {...stylex.props(styles.wrapper)}>
      <IconButton
        type="button"
        variant="ghost"
        size={size}
        label={label}
        icon={<Info {...stylex.props(u.size_4)} aria-hidden="true" />}
        popoverTarget={popoverId}
        popoverTargetAction="toggle"
        data-popover-trigger="ghost"
        data-anchor-trigger={cssAnchor ? '' : undefined}
        style={triggerStyle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popoverId}
      />

      <div
        ref={popoverRef}
        id={popoverId}
        role="dialog"
        aria-label={title}
        popover="auto"
        onToggle={handleToggle}
        data-popover-menu=""
        data-anchor-menu={cssAnchor ? (align === 'end' ? 'align-end' : '') : undefined}
        {...panelStylex}
        style={panelStyle}
      >
        <div {...stylex.props(styles.header)}>
          <p {...stylex.props(styles.title)}>{title}</p>
          {description && <p {...stylex.props(styles.description)}>{description}</p>}
        </div>
        <ul {...stylex.props(styles.list)}>
          {items.map((text, index) => (
            <li key={index} {...stylex.props(styles.listItem)}>
              <span {...stylex.props(styles.bullet)} aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        {extraContent && <div {...stylex.props(styles.noteBox)}>{extraContent(close)}</div>}
      </div>
    </span>
  );
}
