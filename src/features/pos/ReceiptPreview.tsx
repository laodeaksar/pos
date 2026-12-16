import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import {
  formatPaymentMethodLabel,
  formatReceiptDateTimeId,
  formatRupiah,
} from '@/lib/format';

export interface ReceiptPreviewProps {
  detail: CompletedTransactionDetail;
  settings?: StoreSettingsRecord;
  cashierName?: string;
}

export function ReceiptPreview({
  detail,
  settings,
  cashierName = 'Kasir Utama',
}: ReceiptPreviewProps) {
  const { transaction, items } = detail;
  const storeName = settings?.store_name ?? 'Toko Sembako Berkah';
  const storeAddress = settings?.store_address ?? '';
  const storePhone = settings?.store_phone ?? '';
  const receiptFooter =
    settings?.receipt_footer ?? 'Terima kasih sudah berbelanja di toko kami.';

  return (
    <div className="flex justify-center py-1">
      <article
        id="thermal-receipt-print-area"
        aria-label="Pratinjau struk 58 mm"
        className="receipt-paper rounded-lg border border-neutral-300 shadow-sm px-3.5 py-4 text-[11px] leading-relaxed"
      >
        {/* Header Toko */}
        <div className="text-center border-b border-dashed border-neutral-400 pb-2.5">
          <h4 className="text-sm font-bold tracking-tight uppercase">{storeName}</h4>
          {storeAddress && <p className="mt-0.5 text-[10px] leading-snug">{storeAddress}</p>}
          {storePhone && <p className="text-[10px]">Telp: {storePhone}</p>}
        </div>

        {/* Info Transaksi */}
        <div className="py-2 border-b border-dashed border-neutral-400 space-y-0.5 text-[10px]">
          <div className="flex justify-between gap-2">
            <span>No. Struk</span>
            <span className="font-semibold text-right break-all">{transaction.receipt_number}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Waktu</span>
            <span className="text-right">{formatReceiptDateTimeId(transaction.created_at)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Kasir</span>
            <span className="text-right">{cashierName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Bayar</span>
            <span className="text-right">{formatPaymentMethodLabel(transaction.payment_method)}</span>
          </div>
          {transaction.payment_reference && (
            <div className="flex justify-between gap-2">
              <span>Ref</span>
              <span className="text-right break-all">{transaction.payment_reference}</span>
            </div>
          )}
        </div>

        {/* Daftar Item */}
        <div className="py-2 border-b border-dashed border-neutral-400 space-y-2">
          {items.map((item) => (
            <div key={item.id} className="space-y-0.5">
              <p className="font-semibold leading-tight">{item.product_name_snapshot}</p>
              <div className="flex justify-between gap-2 text-[10px]">
                <span className="tabular-nums">
                  {item.quantity} × {formatRupiah(item.unit_price_snapshot)}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatRupiah(item.line_total)}
                </span>
              </div>
              {item.discount_amount > 0 && (
                <div className="flex justify-between gap-2 text-[10px] text-neutral-600">
                  <span>Diskon item</span>
                  <span className="tabular-nums">-{formatRupiah(item.discount_amount)}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Ringkasan Total */}
        <div className="py-2 border-b border-dashed border-neutral-400 space-y-1 text-[11px]">
          <div className="flex justify-between gap-2">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatRupiah(transaction.subtotal)}</span>
          </div>

          {transaction.discount_total > 0 && (
            <div className="flex justify-between gap-2">
              <span>Total Diskon</span>
              <span className="tabular-nums">-{formatRupiah(transaction.discount_total)}</span>
            </div>
          )}

          {transaction.tax_total > 0 && (
            <div className="flex justify-between gap-2">
              <span>Pajak</span>
              <span className="tabular-nums">{formatRupiah(transaction.tax_total)}</span>
            </div>
          )}

          <div className="flex justify-between gap-2 text-xs font-bold pt-1 border-t border-neutral-300">
            <span>TOTAL</span>
            <span className="tabular-nums">{formatRupiah(transaction.grand_total)}</span>
          </div>

          <div className="flex justify-between gap-2 pt-1">
            <span>Diterima</span>
            <span className="tabular-nums">{formatRupiah(transaction.amount_received)}</span>
          </div>

          <div className="flex justify-between gap-2 font-semibold">
            <span>Kembalian</span>
            <span className="tabular-nums">{formatRupiah(transaction.change_amount)}</span>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-2.5 text-center space-y-1 text-[10px]">
          <p className="leading-snug">{receiptFooter}</p>
          <p className="text-[9px] text-neutral-500">
            Status: {transaction.sync_status === 'synced' ? 'Tersinkron' : 'Tersimpan Lokal'}
          </p>
        </div>
      </article>
    </div>
  );
}
