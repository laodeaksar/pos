import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { toWhatsAppNumberId } from '@/lib/phone';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import type { CompletedTransactionDetail } from '@/lib/db/transactions.repo';
import { buildReceiptShareText, buildWhatsAppShareUrl } from '@/features/pos/receipt.logic';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function makeDetail(overrides?: Partial<CompletedTransactionDetail>): CompletedTransactionDetail {
  return {
    transaction: {
      id: 'tx-1',
      receipt_number: 'POS-20261224-0001',
      cashier_id: 'user-1',
      device_id: 'dev-1',
      status: 'completed',
      subtotal: 30000,
      discount_total: 2000,
      tax_total: 0,
      grand_total: 28000,
      payment_method: 'cash',
      amount_received: 50000,
      change_amount: 22000,
      payment_reference: null,
      sync_status: 'pending',
      created_at: '2026-12-24T10:00:00.000Z',
      synced_at: null,
    },
    items: [
      {
        id: 'item-1',
        transaction_id: 'tx-1',
        product_id: 'prod-1',
        product_name_snapshot: 'Beras Ramos 1 kg',
        sku_snapshot: 'BRS-01',
        unit_price_snapshot: 15000,
        quantity: 2,
        discount_amount: 2000,
        line_total: 28000,
      },
    ],
    refunds: [],
    movements: [],
    ...overrides,
  };
}

const sampleSettings: StoreSettingsRecord = {
  id: 'default',
  store_name: 'Toko Berkah',
  store_address: 'Jl. Pasar Baru No. 1',
  store_phone: '081234567890',
  receipt_footer: 'Terima kasih banyak!',
  tax_enabled: false,
  tax_rate_percent: 0,
  receipt_width_mm: 58,
  default_low_stock_threshold: 5,
  feature_flags: {},
  version: 1,
  updated_at: '2026-12-24T00:00:00.000Z',
};

describe('Salin dan kirim teks struk ke WhatsApp', () => {
  it('mengonversi nomor Indonesia menjadi format wa.me 62...', () => {
    expect(toWhatsAppNumberId('0812-3456-7890')).toBe('6281234567890');
    expect(toWhatsAppNumberId('+62 812 3456 7890')).toBe('6281234567890');
    expect(toWhatsAppNumberId('021-5551-2345')).toBe('622155512345');
    expect(toWhatsAppNumberId('')).toBeNull();
    expect(toWhatsAppNumberId('08123')).toBeNull();
    expect(toWhatsAppNumberId('abc')).toBeNull();
  });

  it('menyusun teks struk lengkap termasuk format telepon toko, diskon, dan footer', () => {
    const text = buildReceiptShareText(makeDetail(), sampleSettings, 'Siti');
    expect(text).toContain('*TOKO BERKAH*');
    expect(text).toContain('Telp: 0812-3456-7890');
    expect(text).toContain('No. Struk: POS-20261224-0001');
    expect(text).toContain('Kasir: Siti');
    expect(text).toContain('Beras Ramos 1 kg');
    expect(text).toContain('Diskon item: -Rp2.000');
    expect(text).toContain('*TOTAL: Rp28.000*');
    expect(text).toContain('Kembalian: Rp22.000');
    expect(text).toContain('Terima kasih banyak!');
  });

  it('menampilkan status refund, Total Awal, potongan Refund, dan TOTAL BERSIH saat direfund sebagian', () => {
    const base = makeDetail();
    const detail = makeDetail({
      transaction: {
        ...base.transaction,
        status: 'partially_refunded',
      },
      refunds: [
        {
          id: 'ref-1',
          transaction_id: 'tx-1',
          admin_id: 'admin-1',
          reason: 'Kemasan rusak',
          refund_total: 14000,
          created_at: '2026-12-24T11:00:00.000Z',
          sync_status: 'pending',
          items: [
            {
              transaction_item_id: 'item-1',
              product_id: 'prod-1',
              product_name_snapshot: 'Beras Ramos 1 kg',
              sku_snapshot: 'BRS-01',
              quantity: 1,
              refund_amount: 14000,
            },
          ],
        },
      ],
    });

    const text = buildReceiptShareText(detail, sampleSettings);
    expect(text).toContain('Status: *REFUND SEBAGIAN*');
    expect(text).toContain('Refund 1 item: -Rp14.000');
    expect(text).toContain('Total Awal: Rp28.000');
    expect(text).toContain('Refund (1 item): -Rp14.000');
    expect(text).toContain('*TOTAL BERSIH: Rp14.000*');
  });

  it('membangun tautan wa.me yang aman dengan atau tanpa nomor tujuan', () => {
    const sampleText = 'Halo & Terima kasih\nTotal: Rp28.000';
    expect(buildWhatsAppShareUrl(sampleText)).toBe(
      `https://wa.me/?text=${encodeURIComponent(sampleText)}`,
    );
    expect(buildWhatsAppShareUrl(sampleText, '0812-3456-7890')).toBe(
      `https://wa.me/6281234567890?text=${encodeURIComponent(sampleText)}`,
    );
    expect(buildWhatsAppShareUrl(sampleText, 'bukan-nomor')).toBe(
      `https://wa.me/?text=${encodeURIComponent(sampleText)}`,
    );
  });

  it('menjaga ReceiptModal memblokir WhatsApp saat offline dan tidak memakai window.open', () => {
    const src = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/pos/ReceiptModal.tsx'),
      'utf-8',
    );
    expect(src).toContain('useOnlineStatus()');
    expect(src).toContain('Salin Struk');
    expect(src).toContain('WhatsApp');
    expect(src).toContain('buildWhatsAppShareUrl');
    expect(src).not.toContain('window.open');
  });
});
