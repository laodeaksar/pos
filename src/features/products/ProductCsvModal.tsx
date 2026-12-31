import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Alert, Badge, Button, Modal, useConfirm } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { getPosDatabase } from '@/lib/db/database';
import { applyProductCsvImport } from '@/lib/db/products-csv.repo';
import type { CategoryRecord, ProductRecord } from '@/lib/db/schema';
import { formatNumberId, formatRupiah } from '@/lib/format';
import { u } from '@/styles/utilities';
import {
  generateProductCatalogCsv,
  generateProductTemplateCsv,
  previewProductCsvImport,
  type ProductCsvPreviewResult,
} from './product-csv.logic';

export interface ProductCsvModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductRecord[];
  categories: CategoryRecord[];
  defaultLowStockThreshold: number;
  onImported: (message: string) => void;
}

function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ProductCsvModal({
  open,
  onClose,
  products,
  categories,
  defaultLowStockThreshold,
  onImported,
}: ProductCsvModalProps) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const db = getPosDatabase();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<ProductCsvPreviewResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetState = () => {
    setPreview(null);
    setFileName(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (submitting) return;
    resetState();
    onClose();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const result = previewProductCsvImport(
        text,
        products,
        categories,
        defaultLowStockThreshold,
      );
      setPreview(result);
      if (result.fileError) {
        setError(result.fileError);
      }
    } catch {
      setError('Gagal membaca file CSV. Pastikan file berformat UTF-8 yang valid.');
      setPreview(null);
    }
  };

  const handleApply = async () => {
    if (!preview || (preview.createCount === 0 && preview.updateCount === 0)) return;
    const confirmed = await confirm({
      title: 'Terapkan Impor Produk CSV?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          <strong>{formatNumberId(preview.createCount)}</strong> produk baru akan ditambahkan dan{' '}
          <strong>{formatNumberId(preview.updateCount)}</strong> produk lama akan diperbarui
          harganya/informasinya. Stok produk lama tidak berubah (gunakan Stok Opname untuk koreksi
          stok fisik).
        </p>
      ),
      confirmLabel: 'Terapkan Impor',
      cancelLabel: 'Batal',
      confirmVariant: 'primary',
    });
    if (!confirmed) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await applyProductCsvImport(
        preview.items,
        { actor_id: user?.id, actor_role: user?.role },
        db,
      );
      onImported(
        `Impor CSV selesai: ${res.createdCount} baru, ${res.updatedCount} diperbarui` +
          (res.skippedErrorCount > 0 ? `, ${res.skippedErrorCount} dilewati.` : '.'),
      );
      resetState();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menerapkan impor CSV.');
    } finally {
      setSubmitting(false);
    }
  };

  const canApply =
    preview !== null &&
    !preview.fileError &&
    (preview.createCount > 0 || preview.updateCount > 0) &&
    !submitting;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Impor & Ekspor CSV"
      description="Kelola banyak produk sekaligus secara offline. Stok produk lama tidak diubah lewat impor CSV."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={handleClose} disabled={submitting}>
            Tutup
          </Button>
          {preview && (preview.createCount > 0 || preview.updateCount > 0) && (
            <Button variant="primary" onClick={() => void handleApply()} disabled={!canApply}>
              {submitting ? 'Menyimpan...' : 'Terapkan Impor'}
            </Button>
          )}
        </>
      }
    >
      <div data-sx="space-y-4">
        <div {...stylex.props(u.flex, u.flex_wrap, u.gap_2)}>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<FileSpreadsheet {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={() => downloadCsvFile('template-produk-pos.csv', generateProductTemplateCsv())}
          >
            Unduh Template CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download {...stylex.props(u.size_4)} aria-hidden="true" />}
            onClick={() =>
              downloadCsvFile(
                `katalog-produk-${new Date().toISOString().slice(0, 10)}.csv`,
                generateProductCatalogCsv(products, categories),
              )
            }
          >
            Ekspor Katalog ({formatNumberId(products.filter((p) => p.deleted_at === null).length)})
          </Button>
        </div>

        <div {...stylex.props(u.rounded_lg, u.border_default, u.p_3)} data-sx="space-y-2">
          <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
            Unggah File CSV Produk
          </p>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
            Kolom wajib: sku, name, price. Kolom tambahan: barcode, category, wholesale_price,
            wholesale_min_qty, base_unit (pcs/kg/butir/liter), pack_size (bilangan bulat &gt; 1),
            pack_price, sale_mode (both/unit_only/pack_only), discount_percent (0-100),
            stock_on_hand, low_stock_threshold, is_active. Maksimal 2 MB / 2.000 baris.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFileChange(e)}
            aria-label="Pilih file CSV produk"
            {...stylex.props(u.hidden)}
          />
          <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Upload {...stylex.props(u.size_4)} aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Pilih File CSV
            </Button>
            {fileName && (
              <span {...stylex.props(u.text_xs, u.text_base_content_75)}>{fileName}</span>
            )}
          </div>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {preview && !preview.fileError && (
          <div data-sx="space-y-3">
            <div {...stylex.props(u.flex, u.flex_wrap, u.gap_2)}>
              <Badge variant="success">Baru: {formatNumberId(preview.createCount)}</Badge>
              <Badge variant="info">Diperbarui: {formatNumberId(preview.updateCount)}</Badge>
              <Badge variant={preview.errorCount > 0 ? 'error' : 'ghost'}>
                Bermasalah: {formatNumberId(preview.errorCount)}
              </Badge>
            </div>

            {preview.errorCount > 0 && (
              <Alert variant="warning">
                Baris bermasalah akan dilewati otomatis. Anda tetap dapat menerapkan baris yang
                valid atau perbaiki file CSV terlebih dahulu.
              </Alert>
            )}

            <div {...stylex.props(u.flex_col, u.gap_2, u.max_h_72, u.overflow_y_auto)}>
              {preview.items.slice(0, 100).map((item) => (
                <div
                  key={`${item.rowNumber}-${item.sku}`}
                  {...stylex.props(u.rounded_lg, u.border_default, u.px_3, u.py_2_5)}
                >
                  <div {...stylex.props(u.flex_between, u.gap_2)}>
                    <p {...stylex.props(u.text_sm, u.font_medium, u.text_base_content, u.truncate)}>
                      #{item.rowNumber} · {item.sku || '(tanpa SKU)'} — {item.name || '(tanpa nama)'}
                    </p>
                    <Badge
                      variant={
                        item.action === 'create'
                          ? 'success'
                          : item.action === 'update'
                            ? 'info'
                            : 'error'
                      }
                      size="sm"
                    >
                      {item.action === 'create'
                        ? 'Baru'
                        : item.action === 'update'
                          ? 'Ubah'
                          : 'Error'}
                    </Badge>
                  </div>
                  <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                    Harga: {formatRupiah(item.price)} · Satuan: {item.baseUnit}
                    {item.action === 'create' ? ` · Stok awal: ${item.stockOnHand}` : ''}
                  </p>
                  {item.errors.length > 0 && (
                    <p {...stylex.props(u.mt_1, u.text_xs, u.text_error)}>
                      {item.errors.join(' ')}
                    </p>
                  )}
                </div>
              ))}
              {preview.items.length > 100 && (
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  Menampilkan 100 dari {formatNumberId(preview.items.length)} baris pratinjau.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
