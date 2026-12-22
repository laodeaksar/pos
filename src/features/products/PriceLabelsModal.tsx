import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button, Checkbox, Modal, MoneyText } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { u } from '@/styles/utilities';

const styles = stylex.create({
  labelGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
    gap: '0.5rem',
  },
  labelCard: {
    borderWidth: '1px',
    borderStyle: 'dashed',
    borderColor: '#9ca3af',
    borderRadius: '0.375rem',
    padding: '0.5rem',
    color: '#111827',
    backgroundColor: '#fff',
  },
  picker: { maxHeight: '10rem', overflowY: 'auto' },
  barcodeText: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    letterSpacing: '0.08em',
  },
});

export interface PriceLabelsModalProps {
  open: boolean;
  onClose: () => void;
  /** Produk yang sedang tampil/terfilter di halaman Produk. */
  products: ProductRecord[];
}

/**
 * Cetak label harga produk yang terfilter. Area cetak label terpisah
 * dari struk (data-print-mode="labels"); pilihan produk bisa dikurangi
 * lewat centang sebelum mencetak.
 */
export function PriceLabelsModal({ open, onClose, products }: PriceLabelsModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) setSelectedIds(new Set(products.map((p) => p.id)));
    // Hanya reset pilihan saat modal dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const selected = useMemo(
    () => products.filter((p) => selectedIds.has(p.id)),
    [products, selectedIds],
  );

  const toggle = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handlePrint = () => {
    document.body.dataset.printMode = 'labels';
    const cleanup = () => {
      if (document.body.dataset.printMode === 'labels') {
        delete document.body.dataset.printMode;
      }
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cetak Label Harga"
      description={`${selected.length} dari ${products.length} produk terfilter akan dicetak. Hilangkan centang untuk melewati produk.`}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Tutup
          </Button>
          <Button
            variant="primary"
            disabled={selected.length === 0}
            leftIcon={<Printer {...stylex.props(u.w_4, u.h_4)} aria-hidden="true" />}
            onClick={handlePrint}
          >
            Cetak Label
          </Button>
        </>
      }
    >
      <div data-sx="space-y-3">
        <div {...stylex.props(styles.picker)} data-sx="space-y-1">
          {products.map((product) => (
            <label
              key={product.id}
              {...stylex.props(u.flex, u.items_center, u.gap_2, u.text_sm, u.text_base_content)}
            >
              <Checkbox
                checked={selectedIds.has(product.id)}
                onChange={(e) => toggle(product.id, e.target.checked)}
              />
              <span {...stylex.props(u.min_w_0, u.truncate)}>
                {product.name} · {product.sku}
              </span>
            </label>
          ))}
          {products.length === 0 && (
            <p {...stylex.props(u.text_sm, u.text_base_content_65)}>
              Tidak ada produk yang terfilter.
            </p>
          )}
        </div>

        <div id="price-labels-print-area" {...stylex.props(styles.labelGrid)}>
          {selected.map((product) => (
            <div key={product.id} {...stylex.props(styles.labelCard)}>
              <p {...stylex.props(u.text_sm, u.font_bold, u.leading_tight)}>{product.name}</p>
              <MoneyText
                amount={product.price}
                className={[u.text_lg, u.font_bold]}
              />
              <p {...stylex.props(u.text_xs, styles.barcodeText)}>
                {product.barcode ?? product.sku}
              </p>
              {product.barcode && (
                <p {...stylex.props(u.text_10px, styles.barcodeText)}>SKU {product.sku}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
