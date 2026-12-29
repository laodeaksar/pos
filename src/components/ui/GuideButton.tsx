import * as stylex from '@stylexjs/stylex';
import { useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { guideModalStyles as styles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';
import { Button, type ButtonSize, type ButtonVariant } from './Button';
import { Modal } from './Modal';

export interface GuideButtonProps {
  /** Judul modal panduan. */
  title: string;
  /** Deskripsi singkat opsional di bawah judul modal. */
  description?: string;
  /** Daftar poin penjelasan ringkas. */
  items: readonly string[];
  /** Blok catatan/aksi tambahan opsional di dalam badan modal. */
  extraContent?: (close: () => void) => ReactNode;
  /** Label tombol pemicu (bawaan: "Panduan"). */
  label?: string;
  /** Ukuran tombol pemicu. */
  size?: ButtonSize;
  /** Varian tombol pemicu. */
  variant?: ButtonVariant;
  /** Tampilkan hanya ikon di layar HP agar header tetap lega. */
  iconOnlyOnMobile?: boolean;
}

/**
 * Tombol reusable untuk memindahkan Alert info panduan statis ke modal
 * panduan yang rapi, konsisten, dan tetap mudah diakses kapan saja.
 */
export function GuideButton({
  title,
  description,
  items,
  extraContent,
  label = 'Panduan',
  size = 'md',
  variant = 'outline',
  iconOnlyOnMobile = true,
}: GuideButtonProps) {
  const [open, setOpen] = useState(false);

  const close = () => setOpen(false);

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        iconOnlyOnMobile={iconOnlyOnMobile}
        title={label}
        aria-label={label}
        leftIcon={<Info {...stylex.props(u.size_4)} aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>

      <Modal
        open={open}
        onClose={close}
        size="md"
        title={title}
        description={description}
        footer={
          <Button type="button" variant="primary" size="sm" onClick={close}>
            Mengerti
          </Button>
        }
      >
        <ul {...stylex.props(styles.list)}>
          {items.map((text, index) => (
            <li key={index} {...stylex.props(styles.listItem)}>
              <span {...stylex.props(styles.bullet)} aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        {extraContent && <div {...stylex.props(styles.noteBox)}>{extraContent(close)}</div>}
      </Modal>
    </>
  );
}
