import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { Button, Checkbox, Modal, MoneyText } from '@/components/ui';
import type { ProductRecord } from '@/lib/db/schema';
import { formatRupiah } from '@/lib/format';
import { hasPackUnit, resolvePackDiscountedPricing, resolveProductSaleMode } from '@/lib/pack';
import { packContainerLabel, productBaseUnit } from '@/lib/unit';
import { priceLabelsModalStyles as styles } from '@/styles/controls/modal';
import { u } from '@/styles/utilities';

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
            leftIcon={<Printer {...stylex.props(u.size_4)} aria-hidden="true" />}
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
              {...stylex.props(u.flex_center_y, u.gap_2, u.text_sm, u.text_base_content)}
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
          {selected.map((product) => {
            const baseUnit = productBaseUnit(product);
            const containerLabel = packContainerLabel(baseUnit);
            const containerLower = containerLabel.toLowerCase();
            const saleMode = resolveProductSaleMode(product);
            const hasPack = hasPackUnit(product.pack_size);
            const isPackOnly = saleMode === 'pack_only' && hasPack;
            const packPricing = resolvePackDiscountedPricing(product);
            const packSalePrice = packPricing.finalPackPrice;
            const hasPackDiscount =
              packPricing.discountPercent > 0 && packPricing.originalPackPrice !== null;
            return (
              <div key={product.id} {...stylex.props(styles.labelCard)}>
                <p {...stylex.props(u.text_sm, u.font_bold, u.leading_tight)}>{product.name}</p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_1)}>
                  <MoneyText
                    amount={isPackOnly && packSalePrice !== null ? packSalePrice : product.price}
                    className={[u.text_lg, u.font_bold]}
                  />
                  <span {...stylex.props(u.text_xs, styles.barcodeText)}>
                    /{isPackOnly ? containerLower : baseUnit}
                  </span>
                </div>
                {isPackOnly && hasPack && (
                  <p {...stylex.props(u.text_10px, styles.barcodeText)}>
                    1 {containerLower} = {product.pack_size} {baseUnit} ({formatRupiah(product.price)}/{baseUnit})
                    {hasPackDiscount && (
                      <>
                        {' · '}
                        <span {...stylex.props(u.line_through)}>
                          {formatRupiah(packPricing.originalPackPrice!)}
                        </span>{' '}
                        -{packPricing.discountPercent}%
                      </>
                    )}
                  </p>
                )}
                {!isPackOnly && saleMode === 'both' && hasPack && packSalePrice !== null && (
                  <p {...stylex.props(u.text_10px, styles.barcodeText)}>
                    1 {containerLower} ({product.pack_size} {baseUnit}): {formatRupiah(packSalePrice)}
                    {hasPackDiscount && (
                      <>
                        {' · '}
                        <span {...stylex.props(u.line_through)}>
                          {formatRupiah(packPricing.originalPackPrice!)}
                        </span>{' '}
                        -{packPricing.discountPercent}%
                      </>
                    )}
                  </p>
                )}
                <p {...stylex.props(u.text_xs, styles.barcodeText)}>
                  {product.barcode ?? product.sku}
                </p>
                {product.barcode && (
                  <p {...stylex.props(u.text_10px, styles.barcodeText)}>SKU {product.sku}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
