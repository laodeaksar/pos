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
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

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
        onChanged(`Kategori "${trimmed}" ditambahkan.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menambah kategori.');
      }
    },
  });

  const editForm = useForm({
    defaultValues: {
      name: '',
    },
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
        editForm.reset({ name: '' });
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
    addForm.reset({ name: '' });
    editForm.reset({ name: '' });
  }, [open, addForm, editForm]);

  const handleDelete = async (cat: CategoryRecord) => {
    const confirmed = await confirm({
      title: 'Hapus Kategori?',
      message: (
        <p className="text-sm text-base-content/80">
          Kategori <strong>{cat.name}</strong> akan dihapus. Produk yang sudah ada tetap tersimpan
          dan dapat dipindahkan ke kategori lain.
        </p>
      ),
      confirmLabel: 'Hapus Kategori',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });
    if (!confirmed) return;

    setError(null);
    setDeleting(true);
    try {
      await softDeleteCategory(cat.id, db, user?.role);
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
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void addForm.handleSubmit();
          }}
          noValidate
          className="flex items-start gap-2"
        >
          <div className="flex-1">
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
          <div className="pt-8">
            <Button
              type="submit"
              variant="primary"
              loading={adding}
              disabled={busy}
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            >
              Tambah
            </Button>
          </div>
        </form>

        <div className="divide-y divide-base-300 rounded-box border border-base-300 bg-base-100">
          {categories.length === 0 ? (
            <p className="p-4 text-center text-sm text-base-content/65">
              Belum ada kategori. Tambahkan kategori pertama di atas.
            </p>
          ) : (
            categories.map((cat) => {
              const isEditing = editingId === cat.id;
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void editForm.handleSubmit();
                      }}
                      noValidate
                      className="flex items-start gap-2 flex-1"
                    >
                      <div className="flex-1">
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
                              className="input-sm min-h-10"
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
                        icon={<Check className="w-4 h-4" aria-hidden="true" />}
                      />
                      <IconButton
                        label="Batal ubah"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingId(null);
                          editForm.reset({ name: '' });
                        }}
                        icon={<X className="w-4 h-4" aria-hidden="true" />}
                      />
                    </form>
                  ) : (
                    <>
                      <span className="text-sm font-medium text-base-content truncate">
                        {cat.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <IconButton
                          label={`Ubah kategori ${cat.name}`}
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(cat.id);
                            editForm.reset({ name: cat.name });
                            setError(null);
                          }}
                          icon={<Pencil className="w-4 h-4" aria-hidden="true" />}
                        />
                        <IconButton
                          label={`Hapus kategori ${cat.name}`}
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          className="text-error hover:bg-error/10"
                          onClick={() => void handleDelete(cat)}
                          icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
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
