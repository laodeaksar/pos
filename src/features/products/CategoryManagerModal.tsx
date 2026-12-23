import * as stylex from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
import { useEffect, useState } from 'react';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Alert, Button, IconButton, Modal, TextInput, useConfirm } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  createCategory,
  softDeleteCategory,
  updateCategory,
} from '@/lib/db/categories.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { CategoryRecord } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { categorySchema } from './schemas';

const EMPTY_CATEGORY_EDIT = { name: '' };

export interface CategoryManagerModalProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryRecord[];
  onChanged: (message: string) => void;
}

export function CategoryManagerModal({
  open,
  onClose,
  categories,
  onChanged,
}: CategoryManagerModalProps) {
  const confirm = useConfirm();
  const { user } = useAuth();
  const db = getPosDatabase();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDefaults, setEditDefaults] = useState(EMPTY_CATEGORY_EDIT);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [addFormSession, setAddFormSession] = useState({ prevOpen: open, key: 0 });
  if (open !== addFormSession.prevOpen) {
    setAddFormSession({
      prevOpen: open,
      key: open ? addFormSession.key + 1 : addFormSession.key,
    });
  }

  const addForm = useForm({
    defaultValues: {
      name: '',
    },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: categorySchema,
    },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        const trimmed = value.name.trim();
        await createCategory(trimmed, db, user?.role);
        addForm.reset({ name: '' });
        setAddFormSession((prev) => ({ ...prev, key: prev.key + 1 }));
        onChanged(`Kategori "${trimmed}" ditambahkan.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menambah kategori.');
      }
    },
  });

  const editForm = useForm({
    defaultValues: editDefaults,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: categorySchema,
    },
    onSubmit: async ({ value }) => {
      if (!editingId) return;
      setError(null);
      try {
        const trimmed = value.name.trim();
        await updateCategory(editingId, trimmed, db, user?.role);
        setEditingId(null);
        setEditDefaults(EMPTY_CATEGORY_EDIT);
        editForm.reset(EMPTY_CATEGORY_EDIT);
        onChanged(`Kategori diperbarui menjadi "${trimmed}".`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memperbarui kategori.');
      }
    },
  });

  const adding = useSelector(addForm.store, (s) => s.isSubmitting);
  const savingEdit = useSelector(editForm.store, (s) => s.isSubmitting);
  const busy = adding || savingEdit || deleting;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setEditingId(null);
    setEditDefaults(EMPTY_CATEGORY_EDIT);
    addForm.reset({ name: '' });
    editForm.reset(EMPTY_CATEGORY_EDIT);
  }, [open, addForm, editForm]);

  const handleDelete = async (cat: CategoryRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Kategori?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          Kategori <strong>{cat.name}</strong> akan dihapus. Produk yang sudah ada tetap tersimpan
          dan dapat dipindahkan ke kategori lain.
        </p>
      ),
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;

    setError(null);
    setDeleting(true);
    try {
      await softDeleteCategory(cat.id, db, user?.role);
      if (editingId === cat.id) {
        setEditingId(null);
        setEditDefaults(EMPTY_CATEGORY_EDIT);
        editForm.reset(EMPTY_CATEGORY_EDIT);
      }
      onChanged(`Kategori "${cat.name}" dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kelola Kategori Produk"
      description="Kategori membantu kasir memfilter barang dengan cepat."
      size="md"
      footer={
        <Button variant="primary" onClick={onClose}>
          Selesai
        </Button>
      }
    >
      <div data-sx="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <form
          key={addFormSession.key}
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void addForm.handleSubmit();
          }}
          noValidate
          {...stylex.props(u.flex, u.items_start, u.gap_2)}
        >
          <div {...stylex.props(u.flex_1)}>
            <addForm.Field name="name">
              {(field) => (
                <TextInput
                  label="Tambah Kategori Baru"
                  required
                  minLength={2}
                  validatorHint="Nama kategori minimal 2 karakter."
                  placeholder="Contoh: Bumbu Dapur"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  error={getFieldError(field.state.meta.errors)}
                  disabled={busy}
                />
              )}
            </addForm.Field>
          </div>
          <div {...stylex.props(u.pt_8)}>
            <Button
              type="submit"
              variant="primary"
              loading={adding}
              disabled={busy}
              leftIcon={<Plus {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            >
              Tambah
            </Button>
          </div>
        </form>

        <div {...stylex.props(u.rounded_box, u.border, u.border_base_300, u.bg_base_100)} data-sx="divide-y divide-base-300">
          {categories.length === 0 ? (
            <p {...stylex.props(u.p_4, u.text_center, u.text_sm, u.text_base_content_65)}>
              Belum ada kategori. Tambahkan kategori pertama di atas.
            </p>
          ) : (
            categories.map((cat) => {
              const isEditing = editingId === cat.id;
              return (
                <div
                  key={cat.id}
                  {...stylex.props(u.flex, u.items_center, u.justify_between, u.gap_2, u.px_3_5, u.py_2_5)}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void editForm.handleSubmit();
                      }}
                      noValidate
                      {...stylex.props(u.flex, u.items_start, u.gap_2, u.flex_1)}
                    >
                      <div {...stylex.props(u.flex_1)}>
                        <editForm.Field name="name">
                          {(field) => (
                            <TextInput
                              aria-label="Ubah nama kategori"
                              required
                              minLength={2}
                              validatorHint="Nama kategori minimal 2 karakter."
                              value={field.state.value}
                              onBlur={field.handleBlur}
                              onChange={(e) => field.handleChange(e.target.value)}
                              error={getFieldError(field.state.meta.errors)}
                              disabled={busy}
                              className={[u.input_sm, u.min_h_10]}
                              autoFocus
                            />
                          )}
                        </editForm.Field>
                      </div>
                      <IconButton
                        type="submit"
                        label="Simpan nama kategori"
                        variant="success"
                        size="sm"
                        disabled={busy}
                        icon={<Check {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                      <IconButton
                        label="Batal ubah"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingId(null);
                          setEditDefaults(EMPTY_CATEGORY_EDIT);
                          editForm.reset(EMPTY_CATEGORY_EDIT);
                        }}
                        icon={<X {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                      />
                    </form>
                  ) : (
                    <>
                      <span {...stylex.props(u.text_sm, u.font_medium, u.text_base_content, u.truncate)}>
                        {cat.name}
                      </span>
                      <div {...stylex.props(u.flex, u.items_center, u.gap_1, u.shrink_0)}>
                        <IconButton
                          label={`Ubah kategori ${cat.name}`}
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            const nextDefaults = { name: cat.name };
                            setEditingId(cat.id);
                            setEditDefaults(nextDefaults);
                            editForm.reset(nextDefaults);
                            setError(null);
                          }}
                          icon={<Pencil {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                        />
                        <IconButton
                          label={`Hapus kategori ${cat.name}`}
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          className={[u.text_error, u.hover_bg_error_10]}
                          onClick={() => void handleDelete(cat)}
                          icon={<Trash2 {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
                        />
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
