import * as stylex from '@stylexjs/stylex';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Alert, Button, Modal, PasswordInput } from '@/components/ui';
import { PIN_LENGTH, verifyAdminPin } from '@/lib/db/pin.repo';
import { u } from '@/styles/utilities';

export interface AdminPinPromptModalProps {
  open: boolean;
  title?: string;
  description?: string;
  summary?: ReactNode;
  onClose: () => void;
  onVerified: () => void | Promise<void>;
}

/**
 * Dialog verifikasi PIN Admin terpisah (langkah kedua setelah tombol aksi ditekan).
 * Otomatis memverifikasi dan langsung melanjutkan tindakan begitu tepat 6 digit terisi benar.
 */
export function AdminPinPromptModal({
  open,
  title = 'Verifikasi PIN Admin',
  description = 'Masukkan 6 digit PIN Admin. Persetujuan diproses otomatis setelah 6 digit terisi.',
  summary,
  onClose,
  onVerified,
}: AdminPinPromptModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const verifyingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const focusInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    setPin('');
    setError(null);
    setVerifying(false);
    verifyingRef.current = false;
    focusInput();
  }, [open, focusInput]);

  useEffect(() => {
    if (open && !verifying && error) {
      focusInput();
    }
  }, [open, verifying, error, focusInput]);

  const runVerification = useCallback(
    async (candidatePin: string) => {
      if (verifyingRef.current || candidatePin.length !== PIN_LENGTH) return;
      verifyingRef.current = true;
      setVerifying(true);
      setError(null);

      try {
        const result = await verifyAdminPin(candidatePin);
        if (!mountedRef.current) return;

        if (!result.valid) {
          setError(result.message ?? 'PIN Admin tidak sesuai.');
          setPin('');
          verifyingRef.current = false;
          setVerifying(false);
          focusInput();
          return;
        }

        await onVerified();
        if (!mountedRef.current) return;
        setPin('');
        verifyingRef.current = false;
        setVerifying(false);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err instanceof Error ? err.message : 'Gagal memverifikasi PIN Admin.');
        setPin('');
        verifyingRef.current = false;
        setVerifying(false);
        focusInput();
      }
    },
    [focusInput, onVerified],
  );

  const handlePinChange = (rawValue: string) => {
    if (verifyingRef.current) return;
    const digits = rawValue.replace(/\D/g, '').slice(0, PIN_LENGTH);
    setPin(digits);
    if (error) setError(null);
    if (digits.length === PIN_LENGTH) {
      void runVerification(digits);
    }
  };

  return (
    <Modal
      open={open}
      onClose={verifying ? () => {} : onClose}
      preventClose={verifying}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={verifying}>
            Batal
          </Button>
          {verifying && (
            <Button type="button" variant="primary" loading disabled>
              Memverifikasi...
            </Button>
          )}
        </>
      }
    >
      <div data-sx="space-y-3.5">
        {summary && (
          <div
            {...stylex.props(
              u.rounded_lg,
              u.border,
              u.border_base_300,
              u.bg_base_200_50,
              u.px_3_5,
              u.py_2_5,
              u.text_xs,
              u.text_base_content_80,
            )}
          >
            {summary}
          </div>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        <PasswordInput
          ref={inputRef}
          label="PIN Admin (6 digit)"
          pin
          required
          requiredMark
          monospace
          inputMode="numeric"
          autoComplete="off"
          minLength={PIN_LENGTH}
          maxLength={PIN_LENGTH}
          pattern="[0-9]{6}"
          validator={false}
          placeholder="Masukkan 6 digit PIN Admin"
          value={pin}
          onChange={(e) => handlePinChange(e.target.value)}
          disabled={verifying}
          data-autofocus
        />

        <div
          {...stylex.props(
            u.flex,
            u.items_center,
            u.justify_between,
            u.gap_2,
            u.text_xs,
            u.text_base_content_65,
          )}
        >
          <span {...stylex.props(u.inline_flex, u.items_center, u.gap_1_5)}>
            <ShieldCheck {...stylex.props(u.w_4, u.h_4, u.text_primary, u.shrink_0)} aria-hidden="true" />
            <span>Tercatat otomatis di riwayat audit lokal.</span>
          </span>
          <span {...stylex.props(u.tabular_nums, u.whitespace_nowrap, u.font_medium)}>
            {verifying ? 'Memeriksa...' : `${pin.length} / ${PIN_LENGTH}`}
          </span>
        </div>
      </div>
    </Modal>
  );
}
