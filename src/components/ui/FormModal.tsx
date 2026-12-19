import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, type ButtonVariant } from './Button';
import { Modal, type ModalSize } from './Modal';

export interface FormModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  title: string;
  description?: string;
  size?: ModalSize;
  submitLabel?: string;
  cancelLabel?: string;
  submitVariant?: ButtonVariant;
  submitting?: boolean;
  submitDisabled?: boolean;
  preventClose?: boolean;
  extraFooterActions?: ReactNode;
  children: ReactNode;
}

export function FormModal({
  open,
  onClose,
  onSubmit,
  title,
  description,
  size = 'md',
  submitLabel = 'Simpan',
  cancelLabel = 'Batal',
  submitVariant = 'primary',
  submitting = false,
  submitDisabled = false,
  preventClose = false,
  extraFooterActions,
  children,
}: FormModalProps) {
  // Naikkan kunci sesi <form> secara sinkron saat modal beralih tertutup -> terbuka
  // agar DOM <form> & <input> baru terpasang bersih tanpa status :user-invalid sisa,
  // sementara saat menutup kunci tetap sama supaya animasi pudar 150ms tetap mulus.
  const [formSession, setFormSession] = useState({ prevOpen: open, key: 0 });
  if (open !== formSession.prevOpen) {
    setFormSession({
      prevOpen: open,
      key: open ? formSession.key + 1 : formSession.key,
    });
  }

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void onSubmit(e);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size={size}
      preventClose={preventClose || submitting}
      renderFormWrapper={(content) => (
        <form
          key={formSession.key}
          onSubmit={handleFormSubmit}
          noValidate
          {...stylex.props(u.flex, u.flex_col, u.flex_1, u.min_h_0)}
        >
          {content}
        </form>
      )}
      footer={
        <>
          {extraFooterActions}
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={submitVariant}
            loading={submitting}
            disabled={submitDisabled}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
