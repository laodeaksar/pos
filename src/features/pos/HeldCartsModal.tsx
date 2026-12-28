import * as stylex from '@stylexjs/stylex';
import { useEffect } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Clock, PauseCircle, Play, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  Modal,
  MoneyText,
  TextInput,
} from '@/components/ui';
import { getFieldError } from '@/lib/form';
import { formatDateTimeId } from '@/lib/format';
import { colors } from '@/styles/tokens.stylex';
import { u } from '@/styles/utilities';
import {
  MAX_HELD_CART_LABEL_LENGTH,
  MAX_HELD_CARTS,
  getHeldCartDisplayLabel,
  holdCartFormSchema,
  type HeldCartEntry,
} from './held-carts';

const styles = stylex.create({
  holdCard: {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: `color-mix(in oklab, ${colors.primary} 30%, ${colors.base300})`,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 6%, ${colors.base100})`,
    borderRadius: 'var(--radius-box)',
    padding: '0.875rem',
  },
  rowCard: {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    borderRadius: 'var(--radius-box)',
    padding: '0.75rem 0.875rem',
    display: 'flex',
    flexDirection: {
      default: 'column',
      '@media (min-width: 40rem)': 'row',
    },
    alignItems: {
      default: 'stretch',
      '@media (min-width: 40rem)': 'center',
    },
    justifyContent: 'space-between',
    gap: '0.75rem',
  },
  rowActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flexShrink: 0,
    justifyContent: {
      default: 'flex-end',
      '@media (min-width: 40rem)': 'flex-end',
    },
  },
});

export interface HeldCartsModalProps {
  open: boolean;
  onClose: () => void;
  heldCarts: HeldCartEntry[];
  hasActiveCart: boolean;
  activeItemCount: number;
  activeGrandTotal: number;
  onHoldCurrentCart: (label: string) => void;
  onResumeCart: (id: string) => void;
  onDeleteCart: (id: string) => void;
}

export function HeldCartsModal({
  open,
  onClose,
  heldCarts,
  hasActiveCart,
  activeItemCount,
  activeGrandTotal,
  onHoldCurrentCart,
  onResumeCart,
  onDeleteCart,
}: HeldCartsModalProps) {
  const form = useForm({
    defaultValues: { label: '' },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: holdCartFormSchema,
    },
    onSubmit: ({ value }) => {
      if (!hasActiveCart) return;
      onHoldCurrentCart(value.label.trim());
      form.reset({ label: '' });
    },
  });
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  useEffect(() => {
    if (open) {
      form.reset({ label: '' });
    }
  }, [open, form]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keranjang Tertunda"
      description="Simpan sementara keranjang aktif untuk melayani pelanggan lain, lalu lanjutkan kapan saja (tersimpan lokal di perangkat)."
      size="md"
      footer={
        <Button variant="ghost" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div data-sx="space-y-4">
        {hasActiveCart && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void form.handleSubmit();
            }}
            noValidate
            {...stylex.props(styles.holdCard)}
            data-sx="space-y-3"
          >
            <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
              <div {...stylex.props(u.min_w_0)}>
                <p {...stylex.props(u.text_sm, u.font_bold, u.text_base_content)}>
                  Simpan Keranjang Saat Ini
                </p>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  {activeItemCount} barang · Total sementara{' '}
                  <MoneyText amount={activeGrandTotal} className={[u.font_semibold]} />
                </p>
              </div>
              <Badge variant="info" size="xs">
                {heldCarts.length}/{MAX_HELD_CARTS}
              </Badge>
            </div>

            <form.Field name="label">
              {(field) => (
                <TextInput
                  label="Nama Pelanggan / Catatan"
                  placeholder="Contoh: Ibu Ani, Meja 2"
                  maxLength={MAX_HELD_CART_LABEL_LENGTH}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={submitting}
                />
              )}
            </form.Field>

            <div {...stylex.props(u.flex, u.justify_end)}>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={submitting}
                disabled={submitting || heldCarts.length >= MAX_HELD_CARTS}
                leftIcon={<PauseCircle {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              >
                Simpan Keranjang
              </Button>
            </div>
          </form>
        )}

        <div data-sx="space-y-2.5">
          <div {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2)}>
            <h4 {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
              Daftar Keranjang Tertunda ({heldCarts.length})
            </h4>
          </div>

          {heldCarts.length === 0 ? (
            <EmptyState
              icon={<Clock {...stylex.props(u.w_5, u.h_5)} aria-hidden="true" />}
              title="Belum ada keranjang tertunda"
              description="Saat ada pembeli yang menunggu atau mengambil barang tambahan, simpan keranjangnya di sini agar pelayanan kasir tetap lancar."
            />
          ) : (
            <div data-sx="space-y-2">
              {heldCarts.map((entry, idx) => {
                const displayLabel = getHeldCartDisplayLabel(entry, idx);
                return (
                  <div key={entry.id} {...stylex.props(styles.rowCard)}>
                    <div {...stylex.props(u.min_w_0, u.flex_1)}>
                      <div {...stylex.props(u.flex, u.flex_wrap, u.items_center, u.gap_2)}>
                        <span {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>
                          {displayLabel}
                        </span>
                        <Badge variant="neutral" size="xs">
                          {entry.item_count} barang
                        </Badge>
                      </div>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                        {formatDateTimeId(entry.created_at)} ·{' '}
                        <MoneyText
                          amount={entry.estimated_total}
                          className={[u.font_semibold, u.text_base_content]}
                        />
                      </p>
                    </div>
                    <div {...stylex.props(styles.rowActions)}>
                      <Button
                        size="xs"
                        variant="primary"
                        leftIcon={<Play {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
                        onClick={() => onResumeCart(entry.id)}
                      >
                        Lanjutkan
                      </Button>
                      <IconButton
                        size="xs"
                        variant="ghost"
                        label={`Hapus ${displayLabel}`}
                        className={[u.text_base_content_50, u.hover_text_error, u.hover_bg_error_10]}
                        icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                        onClick={() => onDeleteCart(entry.id)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
