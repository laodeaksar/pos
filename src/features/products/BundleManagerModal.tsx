import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useRef, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  IconButton,
  Modal,
  MoneyText,
  NumberInput,
  Select,
  TextInput,
  useConfirm,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  createBundle,
  softDeleteBundle,
  updateBundle,
} from '@/lib/db/bundles.repo';
import { formatBundleComponents } from '@/lib/bundle-components';
import { getPosDatabase } from '@/lib/db/database';
import type { BundleItemRecord, BundleRecord, ProductRecord } from '@/lib/db/schema';
import { getFieldError, integerFieldSchema, toIntegerOrDefault, type NumberFieldValue } from '@/lib/form';
import { normalizeBaseUnit } from '@/lib/unit';
import { colors } from '@/styles/tokens.stylex';
import { u } from '@/styles/utilities';

const styles = stylex.create({
  bundleCardActive: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, transparent)`,
  },
});

const bundleFormSchema = z.object({
  name: z.string().trim().min(2, 'Nama paket minimal 2 karakter.').max(120),
  package_price: integerFieldSchema({
    requiredMessage: 'Harga paket wajib diisi.',
    integerMessage: 'Harga paket harus bilangan bulat Rupiah.',
    min: 0,
    minMessage: 'Harga paket tidak boleh negatif.',
  }),
});

interface BundleFormValues {
  name: string;
  package_price: NumberFieldValue;
}

const EMPTY_BUNDLE_FORM: BundleFormValues = {
  name: '',
  package_price: '',
};

export interface BundleManagerModalProps {
  open: boolean;
  onClose: () => void;
  bundles: BundleRecord[];
  products: ProductRecord[];
  onChanged: (message: string) => void;
}

export function BundleManagerModal({
  open,
  onClose,
  bundles,
  products,
  onChanged,
}: BundleManagerModalProps) {
  const confirm = useConfirm();
  const { user } = useAuth();
  const db = getPosDatabase();
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDefaults, setFormDefaults] = useState<BundleFormValues>(EMPTY_BUNDLE_FORM);
  const [components, setComponents] = useState<BundleItemRecord[]>([]);
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerQty, setPickerQty] = useState<NumberFieldValue>(1);
  const [error, setError] = useState<string | null>(null);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const activeProducts = useMemo(
    () => products.filter((p) => p.is_active && p.deleted_at === null),
    [products],
  );
  const pickerBaseUnit = normalizeBaseUnit(
    pickerProductId ? productMap.get(pickerProductId)?.base_unit : undefined,
  );

  const form = useForm({
    defaultValues: formDefaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: bundleFormSchema },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        const input = {
          name: value.name.trim(),
          items: components,
          package_price: toIntegerOrDefault(value.package_price, 0),
          actor_role: user?.role,
        };
        if (editingId) {
          await updateBundle(editingId, input, db);
          onChanged(`Paket "${input.name}" diperbarui.`);
        } else {
          await createBundle(input, db);
          onChanged(`Paket "${input.name}" ditambahkan.`);
        }
        setEditingId(null);
        setFormDefaults(EMPTY_BUNDLE_FORM);
        setComponents([]);
        setPickerProductId('');
        setPickerQty(1);
        form.reset(EMPTY_BUNDLE_FORM);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan paket.');
      }
    },
  });
  const submitting = useSelector(form.store, (s) => s.isSubmitting);

  const resetToCreateMode = () => {
    setError(null);
    setEditingId(null);
    setFormDefaults(EMPTY_BUNDLE_FORM);
    setComponents([]);
    setPickerProductId('');
    setPickerQty(1);
    form.reset(EMPTY_BUNDLE_FORM);
  };

  useEffect(() => {
    if (!open) return;
    resetToCreateMode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const grossTotal = components.reduce((sum, item) => {
    const product = productMap.get(item.product_id);
    return sum + (product ? product.price * item.quantity : 0);
  }, 0);

  const addComponent = () => {
    const qty = toIntegerOrDefault(pickerQty, 0);
    if (!pickerProductId || qty <= 0) {
      setError('Pilih produk dan jumlah komponen minimal 1.');
      return;
    }
    setError(null);
    setComponents((prev) => {
      const existing = prev.find((item) => item.product_id === pickerProductId);
      if (existing) {
        return prev.map((item) =>
          item.product_id === pickerProductId
            ? { ...item, quantity: item.quantity + qty }
            : item,
        );
      }
      return [...prev, { product_id: pickerProductId, quantity: qty }];
    });
  };

  const startEdit = (bundle: BundleRecord) => {
    const nextDefaults: BundleFormValues = {
      name: bundle.name,
      package_price: bundle.package_price,
    };
    setError(null);
    setEditingId(bundle.id);
    setFormDefaults(nextDefaults);
    setComponents(bundle.items.map((item) => ({ ...item })));
    setPickerProductId('');
    setPickerQty(1);
    form.reset(nextDefaults);
    requestAnimationFrame(() => {
      nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      nameInputRef.current?.focus();
    });
  };

  const handleDelete = async (bundle: BundleRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Paket?',
      message: `Paket "${bundle.name}" dihapus dari kasir. Riwayat transaksi lama tetap utuh.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;
    try {
      await softDeleteBundle(bundle.id, db, user?.role);
      if (editingId === bundle.id) {
        resetToCreateMode();
      }
      onChanged(`Paket "${bundle.name}" dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus paket.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Paket Promo Bundle"
      description="Paket resmi yang didefinisikan Admin. Kasir dapat menambah paket ke keranjang; selisih harga tercatat sebagai diskon paket."
      size="lg"
      footer={
        <Button variant="ghost" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <div data-sx="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void form.handleSubmit();
          }}
          noValidate
          data-sx="space-y-3"
        >
          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_1,
              u.sm_grid_cols_2,
              u.gap_3,
              u.combo_grid_cols_1_sm_grid_cols_2,
            )}
          >
            <form.Field name="name">
              {(field) => (
                <TextInput
                  ref={nameInputRef}
                  label="Nama Paket"
                  required
                  placeholder="Contoh: Paket Sembako Hemat"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                />
              )}
            </form.Field>
            <form.Field name="package_price">
              {(field) => (
                <NumberInput
                  label="Harga Paket"
                  required
                  prefixText="Rp"
                  placeholder="0"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onValueChange={field.handleChange}
                  error={getFieldError(field.state.meta.errors)}
                  helperText={`Total harga eceran komponen: Rp${grossTotal.toLocaleString('id-ID')}`}
                />
              )}
            </form.Field>
          </div>

          <div
            {...stylex.props(
              u.grid,
              u.grid_cols_1,
              u.sm_grid_cols_3,
              u.gap_3,
              u.items_end,
              u.combo_grid_cols_1_sm_grid_cols_3,
            )}
          >
            <Select
              label="Komponen Produk"
              value={pickerProductId}
              onChange={(e) => setPickerProductId(e.target.value)}
              placeholder="Pilih produk"
              options={activeProducts.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.sku}) — Rp${p.price.toLocaleString('id-ID')}/${normalizeBaseUnit(p.base_unit)}`,
              }))}
            />
            <NumberInput
              label="Jumlah"
              suffixText={pickerBaseUnit}
              value={pickerQty}
              onValueChange={setPickerQty}
            />
            <Button
              type="button"
              variant="outline"
              leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
              onClick={addComponent}
            >
              Tambah Komponen
            </Button>
          </div>

          {components.length > 0 && (
            <ul data-sx="space-y-1">
              {components.map((item) => {
                const product = productMap.get(item.product_id);
                const unit = normalizeBaseUnit(product?.base_unit);
                return (
                  <li
                    key={item.product_id}
                    {...stylex.props(
                      u.flex,
                      u.items_center,
                      u.justify_between,
                      u.gap_2,
                      u.text_sm,
                      u.text_base_content,
                    )}
                  >
                    <span {...stylex.props(u.min_w_0, u.truncate)}>
                      {product?.name ?? item.product_id} × {item.quantity} {unit}
                      {product ? ` @ Rp${product.price.toLocaleString('id-ID')}` : ''}
                    </span>
                    <span {...stylex.props(u.flex, u.items_center, u.gap_2)}>
                      {product && <MoneyText amount={product.price * item.quantity} />}
                      <IconButton
                        size="sm"
                        variant="ghost"
                        className={[u.text_error]}
                        label={`Hapus komponen ${product?.name ?? ''}`}
                        onClick={() =>
                          setComponents((prev) =>
                            prev.filter((row) => row.product_id !== item.product_id),
                          )
                        }
                        icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <div {...stylex.props(u.flex, u.justify_end, u.gap_2)}>
            {editingId && (
              <Button
                type="button"
                variant="ghost"
                onClick={resetToCreateMode}
              >
                Batal Ubah
              </Button>
            )}
            <Button type="submit" variant="primary" loading={submitting}>
              {editingId ? 'Simpan Paket' : 'Tambah Paket'}
            </Button>
          </div>
        </form>

        <div data-sx="space-y-2">
          <h3 {...stylex.props(u.text_sm, u.font_bold, u.text_base_content)}>
            Paket Tersimpan ({bundles.length})
          </h3>
          {bundles.length === 0 ? (
            <p {...stylex.props(u.text_sm, u.text_base_content_65)}>
              Belum ada paket. Buat paket pertama di atas.
            </p>
          ) : (
            bundles.map((bundle) => {
              const isEditing = editingId === bundle.id;
              return (
                <div
                  key={bundle.id}
                  data-editing={isEditing ? 'true' : undefined}
                  {...stylex.props(
                    u.flex,
                    u.items_center,
                    u.justify_between,
                    u.gap_2,
                    u.rounded_lg,
                    u.border,
                    isEditing ? styles.bundleCardActive : u.border_base_300,
                    u.px_3,
                    u.py_2,
                  )}
                >
                  <div {...stylex.props(u.min_w_0)}>
                    <div {...stylex.props(u.flex, u.items_center, u.gap_2, u.min_w_0)}>
                      <p {...stylex.props(u.font_semibold, u.text_sm, u.text_base_content, u.truncate)}>
                        {bundle.name}
                      </p>
                      {isEditing && (
                        <Badge variant="primary" size="xs">
                          Sedang diubah
                        </Badge>
                      )}
                    </div>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.truncate)}>
                      {formatBundleComponents(bundle.items, productMap)}
                    </p>
                  </div>
                <span {...stylex.props(u.flex, u.items_center, u.gap_1, u.shrink_0)}>
                  <MoneyText
                    amount={bundle.package_price}
                    className={[u.font_bold, u.text_sm]}
                  />
                  <IconButton
                    size="sm"
                    label={`Ubah paket ${bundle.name}`}
                    onClick={() => startEdit(bundle)}
                    icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="ghost"
                    className={[u.text_error]}
                    label={`Hapus paket ${bundle.name}`}
                    onClick={() => void handleDelete(bundle)}
                    icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                  />
                </span>
              </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
