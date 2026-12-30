import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCustomerCreditColumns } from '@/features/customer-credit/customer-credit.columns';
import {
  correctionCreditSchema,
  deleteCreditSchema,
  filterCustomerCredits,
  installmentSchema,
  manualCreditSchema,
} from '@/features/customer-credit/customer-credit.schemas';
import type { CustomerCreditRecord } from '@/lib/db/schema';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

const sampleCredits: CustomerCreditRecord[] = [
  {
    id: 'cr-1',
    customer_id: 'cust-1',
    customer_name_snapshot: 'Ibu Sari',
    source: 'transaction',
    transaction_id: 'tx-1',
    principal_amount: 50000,
    outstanding_amount: 50000,
    status: 'unpaid',
    note: 'Belanja beras',
    created_by: 'user-admin-1',
    version: 1,
    created_at: '2026-12-20T08:00:00.000Z',
    updated_at: '2026-12-20T08:00:00.000Z',
    deleted_at: null,
  },
  {
    id: 'cr-2',
    customer_id: 'cust-2',
    customer_name_snapshot: 'Pak Budi',
    source: 'manual',
    transaction_id: null,
    principal_amount: 100000,
    outstanding_amount: 40000,
    status: 'partially_paid',
    note: 'Saldo lama warung',
    created_by: 'user-admin-1',
    version: 1,
    created_at: '2026-12-21T09:00:00.000Z',
    updated_at: '2026-12-21T09:00:00.000Z',
    deleted_at: null,
  },
  {
    id: 'cr-3',
    customer_id: 'cust-3',
    customer_name_snapshot: 'Bu Dewi',
    source: 'transaction',
    transaction_id: 'tx-2',
    principal_amount: 25000,
    outstanding_amount: 0,
    status: 'settled',
    note: null,
    created_by: 'user-admin-1',
    version: 1,
    created_at: '2026-12-22T10:00:00.000Z',
    updated_at: '2026-12-22T10:00:00.000Z',
    deleted_at: null,
  },
];

describe('CustomerCreditTab UI, filter, schemas & modals', () => {
  it('menyaring daftar utang berdasarkan nama pelanggan, catatan, dan status', () => {
    expect(filterCustomerCredits(sampleCredits, { search: '', status: 'all' })).toHaveLength(3);
    expect(
      filterCustomerCredits(sampleCredits, { search: 'sari', status: 'all' }).map((c) => c.id),
    ).toEqual(['cr-1']);
    expect(
      filterCustomerCredits(sampleCredits, { search: 'warung', status: 'all' }).map((c) => c.id),
    ).toEqual(['cr-2']);
    expect(
      filterCustomerCredits(sampleCredits, { search: '', status: 'settled' }).map((c) => c.id),
    ).toEqual(['cr-3']);
    expect(
      filterCustomerCredits(sampleCredits, { search: 'budi', status: 'unpaid' }),
    ).toHaveLength(0);
  });

  it('memvalidasi skema cicilan, utang manual, koreksi, dan hapus utang', () => {
    expect(installmentSchema.safeParse({ amount: 0, paymentMethod: 'cash', note: '' }).success).toBe(
      false,
    );
    expect(
      installmentSchema.safeParse({ amount: 25000, paymentMethod: 'cash', note: 'Cicil 1' }).success,
    ).toBe(true);

    expect(
      manualCreditSchema.safeParse({
        customerId: '__new',
        newName: 'A',
        newPhone: '',
        amount: 10000,
        dueDate: '2027-01-06',
        note: '',
      }).success,
    ).toBe(false);
    expect(
      manualCreditSchema.safeParse({
        customerId: '__new',
        newName: 'Ibu Rina',
        newPhone: '08123456789',
        amount: 15000,
        dueDate: '2027-01-06',
        note: 'Utang awal',
      }).success,
    ).toBe(true);

    expect(
      correctionCreditSchema.safeParse({ principalAmount: 50000, reason: 'ok' }).success,
    ).toBe(false);
    expect(
      correctionCreditSchema.safeParse({ principalAmount: 50000, reason: 'Salah input awal' })
        .success,
    ).toBe(true);

    expect(deleteCreditSchema.safeParse({ reason: 'ab' }).success).toBe(false);
    expect(deleteCreditSchema.safeParse({ reason: 'Duplikat catatan' }).success).toBe(true);
  });

  it('menyediakan kolom DataTable sortable untuk data utang dan kolom aksi non-sortable', () => {
    const columns = createCustomerCreditColumns({
      isAdmin: true,
      onOpenDetail: () => undefined,
      onOpenCorrect: () => undefined,
      onOpenDelete: () => undefined,
    });
    const byId = new Map(
      columns.map((col) => [('accessorKey' in col ? String(col.accessorKey) : col.id) ?? col.header, col]),
    );
    expect(byId.get('customer_name_snapshot')?.enableSorting).not.toBe(false);
    expect(byId.get('created_at')?.enableSorting).not.toBe(false);
    expect(byId.get('principal_amount')?.enableSorting).not.toBe(false);
    expect(byId.get('outstanding_amount')?.enableSorting).not.toBe(false);
    expect(byId.get('status')?.enableSorting).not.toBe(false);
    expect(byId.get('actions')?.enableSorting).toBe(false);
  });

  it('menggunakan DataTable desktop, kartu mobile, filter/pencarian, dan 4 modal aksi terpisah', () => {
    const pageSrc = readProjectFile('src/features/customer-credit/CustomerCreditPage.tsx');
    expect(pageSrc).toContain('<PageHeader');
    expect(pageSrc).toContain('actions={');
    expect(pageSrc).toContain('isAdmin ?');
    expect(pageSrc).toContain('Catat Utang Manual');
    expect(pageSrc).toContain('manualModalOpen={manualModalOpen}');
    expect(pageSrc).toContain('onManualModalOpenChange={setManualModalOpen}');

    const tabSrc = readProjectFile('src/features/customer-credit/CustomerCreditTab.tsx');
    expect(tabSrc).not.toContain('setManualModalOpen(true)');
    expect(tabSrc).toContain('Reset Filter');
    expect(tabSrc).toContain('<DataTable');
    expect(tabSrc).toContain('<SearchInput');
    expect(tabSrc).toContain('<Tabs');
    expect(tabSrc).toContain('<CustomerCreditDetailModal');
    expect(tabSrc).toContain('<ManualCreditModal');
    expect(tabSrc).toContain('<CreditCorrectionModal');
    expect(tabSrc).toContain('<DeleteCreditModal');
    expect(tabSrc).toContain('u.combo_hidden_md_block');
    expect(tabSrc).toContain('u.md_hidden');

    const detailSrc = readProjectFile('src/features/customer-credit/CustomerCreditDetailModal.tsx');
    expect(detailSrc).toContain('<Modal');
    expect(detailSrc).toContain('Lunasi Penuh');

    const deleteSrc = readProjectFile('src/features/customer-credit/DeleteCreditModal.tsx');
    expect(deleteSrc).toContain('<FormModal');
    expect(deleteSrc).toContain('submitVariant="error"');
  });
});
