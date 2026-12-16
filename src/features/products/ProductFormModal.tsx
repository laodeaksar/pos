import { useEffect, useState } from 'react';
import { Alert, FormModal, NumberInput, Select, TextInput } from '@/components/ui';
import { createProduct, updateProduct } from '@/lib/db/products.repo';
import type { CategoryRecord, ProductRecord } from '@/lib/db/schema';
import { productFormSchema } from './schemas';

export interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryRecord[];
  editingProduct: ProductRecord | null;
  defaultLowStockThreshold?: number;
  onSaved: (product: ProductRecord, isEdit: boolean) => void;
}

export function ProductFormModal({
  open,
  onClose,
  categories,
  editingProduct,
  defaultLowStockThreshold = 5,
  onSaved,
}: ProductFormModalProps) {
  const isEdit = editingProduct !== null;

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState<number | ''>('');
  const [initialStock, setInitialStock] = useState<number | ''>(0);
  const [lowStockThreshold, setLowStockThreshold] = useState<number | ''>(defaultLowStockThreshold);
  const [isActive, setIsActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setSubmitError(null);
    if (editingProduct) {
      setName(editingProduct.name);
      setSku(editingProduct.sku);
      setBarcode(editingProduct.barcode ?? '');
      setCategoryId(editingProduct.category_id ?? '');
      setPrice(editingProduct.price);
      setInitialStock(editingProduct.stock_on_hand);
      setLowStockThreshold(editingProduct.low_stock_threshold);
      setIsActive(editingProduct.is_active);
    } else {
      setName('');
      setSku('');
      setBarcode('');
      setCategoryId(categories[0]?.id ?? '');
      setPrice('');
      setInitialStock(0);
      setLowStockThreshold(defaultLowStockThreshold);
      setIsActive(true);
    }
  }, [open, editingProduct, categories, defaultLowStockThreshold]);

  const handleSubmit = async () => {
    setFieldErrors({});
    setSubmitError(null);

    const parsed = productFormSchema.safeParse({
      name,
      sku,
      barcode,
      category_id: categoryId || null,
      price: price === '' ? undefined : price,
      initial_stock: isEdit ? editingProduct.stock_on_hand : initialStock === '' ? 0 : initialStock,
      low_stock_threshold: lowStockThreshold === '' ? defaultLowStockThreshold : lowStockThreshold,
      is_active: isActive,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const saved = isEdit
        ? await updateProduct(editingProduct.id, {
            sku: parsed.data.sku,
            barcode: parsed.data.barcode || null,
            name: parsed.data.name,
            category_id: parsed.data.category_id,
            price: parsed.data.price,
            low_stock_threshold: parsed.data.low_stock_threshold,
            is_active: parsed.data.is_active,
          })
        : await createProduct({
            sku: parsed.data.sku,
            barcode: parsed.data.barcode || null,
            name: parsed.data.name,
            category_id: parsed.data.category_id,
            price: parsed.data.price,
            initial_stock: parsed.data.initial_stock,
            low_stock_threshold: parsed.data.low_stock_threshold,
            is_active: parsed.data.is_active,
          });

      onSaved(saved, isEdit);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Gagal menyimpan produk ke penyimpanan lokal.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormModal
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={isEdit ? 'Ubah Produk' : 'Tambah Produk Baru'}
      description={
        isEdit
          ? 'Perubahan langsung tersimpan lokal di perangkat. Untuk mengubah stok, gunakan tombol Sesuaikan Stok.'
          : 'Produk baru langsung tersimpan di perangkat dan siap dijual meski tanpa internet.'
      }
      submitLabel={isEdit ? 'Simpan Perubahan' : 'Simpan Produk'}
      submitting={submitting}
    >
      <div className="space-y-3.5">
        {submitError && <Alert variant="error">{submitError}</Alert>}

        <TextInput
          label="Nama Produk"
          requiredMark
          placeholder="Contoh: Beras Pandan Wangi 5 kg"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
          data-autofocus
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextInput
            label="Kode SKU"
            requiredMark
            placeholder="Contoh: SMB-006"
            value={sku}
            onChange={(e) => setSku(e.target.value.toUpperCase())}
            error={fieldErrors.sku}
          />
          <TextInput
            label="Barcode (Opsional)"
            placeholder="Pindai atau ketik barcode"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            error={fieldErrors.barcode}
          />
        </div>

        <Select
          label="Kategori"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          placeholder="Tanpa kategori"
          options={categories.map((cat) => ({ value: cat.id, label: cat.name }))}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NumberInput
            label="Harga Jual"
            requiredMark
            prefixText="Rp"
            placeholder="0"
            value={price}
            onValueChange={setPrice}
            error={fieldErrors.price}
            helperText="Masukkan angka bulat Rupiah tanpa desimal."
          />

          <NumberInput
            label="Batas Stok Menipis"
            requiredMark
            suffixText="pcs"
            placeholder="5"
            value={lowStockThreshold}
            onValueChange={setLowStockThreshold}
            error={fieldErrors.low_stock_threshold}
            helperText="Bawaan toko: 5 satuan."
          />
        </div>

        {!isEdit && (
          <NumberInput
            label="Stok Awal"
            requiredMark
            suffixText="pcs"
            placeholder="0"
            value={initialStock}
            onValueChange={setInitialStock}
            error={fieldErrors.initial_stock}
            helperText="Otomatis dicatat sebagai riwayat stok awal."
          />
        )}

        <label className="flex items-center justify-between gap-3 rounded-lg border border-base-300 bg-base-200/50 px-3.5 py-2.5 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-base-content">Produk Aktif di Kasir</p>
            <p className="text-xs text-base-content/65">
              Jika nonaktif, produk disembunyikan dari layar kasir tanpa menghapus riwayat.
            </p>
          </div>
          <input
            type="checkbox"
            className="toggle toggle-primary"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
        </label>
      </div>
    </FormModal>
  );
}
