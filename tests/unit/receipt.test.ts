import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildReceiptShareText,
  computeReceiptRefundSummary,
  effectiveReceiptWidthMm,
} from '@/features/pos/receipt.logic';
import type { RefundRecord, TransactionItemRecord, TransactionRecord } from '@/lib/db/schema';

const baseTx: TransactionRecord = {
  id: 'tx-100',
  receipt_number: 'POS-20261220-001',
  cashier_id: 'cashier-1',
  device_id: 'dev-1',
  status: 'completed',
  subtotal: 50_000,
  discount_total: 0,
  tax_total: 0,
  grand_total: 50_000,
  payment_method: 'cash',
  amount_received: 50_000,
  change_amount: 0,
  payment_reference: null,
  sync_status: 'pending',
  created_at: '2026-12-20T01:00:00.000Z',
  synced_at: null,
};

const baseItems: TransactionItemRecord[] = [
  {
    id: 'item-1',
    transaction_id: 'tx-100',
    product_id: 'prod-1',
    product_name_snapshot: 'Beras 5kg',
    sku_snapshot: 'SMB-001',
    unit_price_snapshot: 15_000,
    quantity: 2,
    discount_amount: 0,
    line_total: 30_000,
  },
  {
    id: 'item-2',
    transaction_id: 'tx-100',
    product_id: 'prod-2',
    product_name_snapshot: 'Minyak 1L',
    sku_snapshot: 'SMB-002',
    unit_price_snapshot: 20_000,
    quantity: 1,
    discount_amount: 0,
    line_total: 20_000,
  },
];

describe('Ringkasan Nilai Refund pada Struk 58 mm', () => {
  it('mengembalikan status non-refund untuk transaksi normal tanpa refund', () => {
    const summary = computeReceiptRefundSummary({
      transaction: baseTx,
      items: baseItems,
      refunds: [],
    });

    expect(summary.hasRefund).toBe(false);
    expect(summary.isFullRefund).toBe(false);
    expect(summary.refundStatusLabel).toBeNull();
    expect(summary.refundTotal).toBe(0);
    expect(summary.netTotal).toBe(50_000);
    expect(summary.refundedUnitsTotal).toBe(0);
    expect(summary.itemRefundsById).toEqual({});
  });

  it('mengakumulasi refund sebagian bertahap dan menghitung Total Bersih dengan akurat', () => {
    const refunds: RefundRecord[] = [
      {
        id: 'ref-1',
        transaction_id: 'tx-100',
        admin_id: 'admin-1',
        reason: 'Batal 1 beras',
        refund_total: 15_000,
        items: [
          {
            transaction_item_id: 'item-1',
            product_id: 'prod-1',
            product_name_snapshot: 'Beras 5kg',
            sku_snapshot: 'SMB-001',
            quantity: 1,
            refund_amount: 15_000,
          },
        ],
        created_at: '2026-12-20T01:10:00.000Z',
        sync_status: 'pending',
      },
      {
        id: 'ref-2',
        transaction_id: 'tx-100',
        admin_id: 'admin-1',
        reason: 'Batal 1 beras lagi',
        refund_total: 15_000,
        items: [
          {
            transaction_item_id: 'item-1',
            product_id: 'prod-1',
            product_name_snapshot: 'Beras 5kg',
            sku_snapshot: 'SMB-001',
            quantity: 1,
            refund_amount: 15_000,
          },
        ],
        created_at: '2026-12-20T01:20:00.000Z',
        sync_status: 'pending',
      },
    ];

    const summary = computeReceiptRefundSummary({
      transaction: { ...baseTx, status: 'partially_refunded' },
      items: baseItems,
      refunds,
    });

    expect(summary.hasRefund).toBe(true);
    expect(summary.isFullRefund).toBe(false);
    expect(summary.refundStatusLabel).toBe('REFUND SEBAGIAN');
    expect(summary.refundTotal).toBe(30_000);
    expect(summary.netTotal).toBe(20_000);
    expect(summary.refundedUnitsTotal).toBe(2);
    expect(summary.itemRefundsById['item-1']).toEqual({
      refundedQty: 2,
      refundedAmount: 30_000,
      remainingQty: 0,
    });
    expect(summary.itemRefundsById['item-2']).toBeUndefined();
  });

  it('menandai REFUND PENUH dengan TOTAL BERSIH 0 ketika seluruh transaksi direfund', () => {
    const refunds: RefundRecord[] = [
      {
        id: 'ref-full',
        transaction_id: 'tx-100',
        admin_id: 'admin-1',
        reason: 'Retur penuh',
        refund_total: 50_000,
        items: [
          {
            transaction_item_id: 'item-1',
            product_id: 'prod-1',
            product_name_snapshot: 'Beras 5kg',
            sku_snapshot: 'SMB-001',
            quantity: 2,
            refund_amount: 30_000,
          },
          {
            transaction_item_id: 'item-2',
            product_id: 'prod-2',
            product_name_snapshot: 'Minyak 1L',
            sku_snapshot: 'SMB-002',
            quantity: 1,
            refund_amount: 20_000,
          },
        ],
        created_at: '2026-12-20T01:30:00.000Z',
        sync_status: 'pending',
      },
    ];

    const summary = computeReceiptRefundSummary({
      transaction: { ...baseTx, status: 'refunded' },
      items: baseItems,
      refunds,
    });

    expect(summary.hasRefund).toBe(true);
    expect(summary.isFullRefund).toBe(true);
    expect(summary.refundStatusLabel).toBe('REFUND PENUH');
    expect(summary.refundTotal).toBe(50_000);
    expect(summary.netTotal).toBe(0);
    expect(summary.refundedUnitsTotal).toBe(3);
  });

  it('menghubungkan ReceiptPreview dan ReceiptModal ke computeReceiptRefundSummary', () => {
    const previewSource = readFileSync(
      resolve(process.cwd(), 'src/features/pos/ReceiptPreview.tsx'),
      'utf8',
    );
    const modalSource = readFileSync(
      resolve(process.cwd(), 'src/features/pos/ReceiptModal.tsx'),
      'utf8',
    );

    expect(previewSource).toContain('computeReceiptRefundSummary(detail)');
    expect(previewSource).toContain('Total Awal');
    expect(previewSource).toContain('TOTAL BERSIH');
    expect(previewSource).toContain('Refund {itemRefund.refundedQty} item');

    expect(modalSource).toContain('computeReceiptRefundSummary(detail)');
    expect(modalSource).toContain('Direfund penuh');
    expect(modalSource).toContain('Direfund sebagian');
  });

  it('selalu menormalisasi lebar struk ke 58 mm termasuk untuk data lama 80 mm', () => {
    expect(effectiveReceiptWidthMm(undefined)).toBe(58);
    expect(effectiveReceiptWidthMm({ receipt_width_mm: 80, feature_flags: {} })).toBe(58);
    expect(
      effectiveReceiptWidthMm({ receipt_width_mm: 58, feature_flags: { receipt_80mm: true } }),
    ).toBe(58);
    expect(
      effectiveReceiptWidthMm({ receipt_width_mm: 80, feature_flags: { receipt_80mm: true } }),
    ).toBe(58);
  });

  it('menampilkan informasi pack (jumlah pack, total pcs, dan harga per pack) pada struk 58 mm dan teks bagikan', () => {
    const previewSource = readFileSync(
      resolve(process.cwd(), 'src/features/pos/ReceiptPreview.tsx'),
      'utf8',
    );
    expect(previewSource).toContain('resolveTransactionItemPackDisplay(item)');

    const shareText = buildReceiptShareText({
      transaction: { ...baseTx, subtotal: 80_000, grand_total: 80_000, amount_received: 80_000 },
      items: [
        {
          id: 'item-pack',
          transaction_id: 'tx-100',
          product_id: 'prod-pack',
          product_name_snapshot: 'Mie Instan Goreng',
          sku_snapshot: 'MKN-001',
          unit_price_snapshot: 3_500,
          sale_unit: 'pack',
          pack_size_snapshot: 12,
          pack_price_snapshot: 40_000,
          quantity: 24,
          discount_amount: 0,
          line_total: 80_000,
        },
      ],
      movements: [],
      refunds: [],
    });

    expect(shareText).toContain('Mie Instan Goreng');
    expect(shareText).toContain('2 pack (24 pcs) x Rp40.000 = Rp80.000');
  });
});
