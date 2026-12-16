import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Alert, Button, IconButton, Modal, TextInput } from '@/components/ui';
import {
  createCategory,
  softDeleteCategory,
  updateCategory,
} from '@/lib/db/categories.repo';
import type { CategoryRecord } from '@/lib/db/schema';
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
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = categorySchema.safeParse({ name: newName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Nama kategori tidak valid.');
      return;
    }

    setBusy(true);
    try {
      await createCategory(parsed.data.name);
      setNewName('');
      onChanged(`Kategori "${parsed.data.name}" ditambahkan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah kategori.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    setError(null);
    const parsed = categorySchema.safeParse({ name: editingName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Nama kategori tidak valid.');
      return;
    }

    setBusy(true);
    try {
      await updateCategory(id, parsed.data.name);
      setEditingId(null);
      setEditingName('');
      onChanged(`Kategori diperbarui menjadi "${parsed.data.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui kategori.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (cat: CategoryRecord) => {
    setError(null);
    setBusy(true);
    try {
      await softDeleteCategory(cat.id);
      onChanged(`Kategori "${cat.name}" dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
    } finally {
      setBusy(false);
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

        <form onSubmit={handleAdd} className="flex items-end gap-2">
          <div className="flex-1">
            <TextInput
              label="Tambah Kategori Baru"
              placeholder="Contoh: Bumbu Dapur"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={busy}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
          >
            Tambah
          </Button>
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
                    <>
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        aria-label="Ubah nama kategori"
                        className="input input-bordered input-sm flex-1 min-h-10 bg-base-100"
                        autoFocus
                      />
                      <IconButton
                        label="Simpan nama kategori"
                        variant="success"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleSaveEdit(cat.id)}
                        icon={<Check className="w-4 h-4" aria-hidden="true" />}
                      />
                      <IconButton
                        label="Batal ubah"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                        }}
                        icon={<X className="w-4 h-4" aria-hidden="true" />}
                      />
                    </>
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
                            setEditingName(cat.name);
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
