import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { productExpirySchema } from '@/features/products/schemas';
import { ensureInitialLocalData, PosDatabase } from '@/lib/db/database';
import { createProduct, updateProduct, updateProductExpiry } from '@/lib/db/products.repo';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

const openDbs: PosDatabase[] = [];

async function createTestDb(): Promise<PosDatabase> {
  const db = new PosDatabase(`pos-ui-adj-${crypto.randomUUID()}`);
  openDbs.push(db);
  await db.open();
  await ensureInitialLocalData(db);
  return db;
}

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop()!;
    await db.delete();
  }
});

describe('Penyesuaian UI Produk, Laporan, dan Daftar Utang', () => {
  it('validasi skema tanggal kedaluwarsa di modal popover produk', () => {
    expect(productExpirySchema.safeParse({ expiry_date: '' }).success).toBe(true);
    expect(productExpirySchema.safeParse({ expiry_date: '2027-06-15' }).success).toBe(true);
    expect(productExpirySchema.safeParse({ expiry_date: '15-06-2027' }).success).toBe(false);
    expect(productExpirySchema.safeParse({ expiry_date: 'abc' }).success).toBe(false);
  });

  it('updateProductExpiry menyimpan atomik dengan audit log & outbox, dan updateProduct mempertahankan diskon/kedaluwarsa', async () => {
    const db = await createTestDb();
    const created = await createProduct(
      {
        sku: 'EXP-01',
        name: 'Susu UHT',
        category_id: null,
        price: 7000,
        pack_size: 12,
        pack_price: 80000,
        discount_percent: 10,
        initial_stock: 24,
        low_stock_threshold: 5,
        is_active: true,
        actor_role: 'admin',
      },
      db,
    );

    const withExpiry = await updateProductExpiry(
      {
        product_id: created.id,
        expiry_date: '2027-03-20',
        actor_id: 'admin-1',
        actor_role: 'admin',
      },
      db,
    );
    expect(withExpiry.expiry_date).toBe('2027-03-20');
    expect(withExpiry.version).toBe(created.version + 1);

    const auditLogs = await db.audit_logs.where('action').equals('product_expiry_updated').toArray();
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]?.entity_id).toBe(created.id);

    const pendingOutbox = await db.outbox.where('entity_id').equals(created.id).toArray();
    expect(pendingOutbox.some((o) => o.idempotency_key === `product:update:${created.id}:v${withExpiry.version}`)).toBe(true);

    // Edit produk dari form tanpa mengirim discount_percent & expiry_date -> keduanya tetap utuh
    const edited = await updateProduct(
      created.id,
      {
        sku: 'EXP-01',
        name: 'Susu UHT Full Cream',
        category_id: null,
        price: 7500,
        pack_size: 12,
        pack_price: 85000,
        low_stock_threshold: 5,
        is_active: true,
        actor_role: 'admin',
      },
      db,
    );
    expect(edited.discount_percent).toBe(10);
    expect(edited.expiry_date).toBe('2027-03-20');

    // Hapus tanggal kedaluwarsa
    const cleared = await updateProductExpiry(
      {
        product_id: created.id,
        expiry_date: null,
        actor_id: 'admin-1',
        actor_role: 'admin',
      },
      db,
    );
    expect(cleared.expiry_date).toBeNull();
  });

  it('memastikan form produk bersih dari diskon/kedaluwarsa, popover laporan & Tabs xs aktif, serta GuideButton menggantikan Alert info pengeluaran', () => {
    const productFormSrc = readProjectFile('src/features/products/ProductFormModal.tsx');
    expect(productFormSrc).not.toContain('name="discount_percent"');
    expect(productFormSrc).not.toContain('name="expiry_date"');

    const columnsSrc = readProjectFile('src/features/products/products.columns.tsx');
    const mobileCardSrc = readProjectFile('src/features/products/ProductMobileCardList.tsx');
    expect(columnsSrc).toContain("label: 'Atur Kedaluwarsa'");
    expect(mobileCardSrc).toContain("label: 'Atur Kedaluwarsa'");

    const reportsSrc = readProjectFile('src/features/reports/ReportsPage.tsx');
    expect(reportsSrc).toContain('triggerText="Ekspor"');
    expect(reportsSrc).toContain("activeTab === 'pengeluaran' && canManageExpenses");
    expect(reportsSrc).toContain('Catat Pengeluaran');
    expect(reportsSrc).toContain('<Tabs<ReportDatePreset>');
    expect(reportsSrc).toContain('size="xs"');

    const expensesSrc = readProjectFile('src/features/reports/DailyExpensesTab.tsx');
    expect(expensesSrc).toContain('<GuideButton');
    expect(expensesSrc).not.toContain('<Alert variant="info">');
    expect(expensesSrc).not.toContain('Catat Pengeluaran</Button>');
  });
});
