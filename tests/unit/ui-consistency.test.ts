import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { StatCard } from '@/components/ui';
import {
  createAuditLogColumns,
  formatAuditActionLabel,
} from '@/features/settings/audit-log.columns';
import { createMemberColumns } from '@/features/members/members.columns';
import {
  createSupplierColumns,
  createSupplierPurchaseColumns,
} from '@/features/suppliers/suppliers.columns';
import type { AuditLogRecord } from '@/lib/db/schema';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf-8');
}

describe('Konsistensi tampilan seluruh aplikasi', () => {
  it('menerjemahkan seluruh aksi audit termasuk jurnal akuntansi ke Bahasa Indonesia', () => {
    const allActions: AuditLogRecord['action'][] = [
      'discount_applied',
      'stock_override',
      'manual_stock_adjustment',
      'price_changed',
      'refund',
      'backup_restored',
      'conflict_resolved',
      'settings_updated',
      'user_updated',
      'pin_changed',
      'login_success',
      'logout',
      'credit_recorded',
      'credit_payment',
      'credit_corrected',
      'credit_deleted',
      'supplier_purchase_recorded',
      'supplier_payment',
      'shift_opened',
      'shift_closed',
      'member_created',
      'member_updated',
      'member_deleted',
      'member_points_adjusted',
      'journal_created',
      'journal_reversed',
    ];

    expect(formatAuditActionLabel('journal_created')).toBe('Jurnal Manual Dibuat');
    expect(formatAuditActionLabel('journal_reversed')).toBe('Jurnal Manual Dibatalkan');

    for (const action of allActions) {
      const label = formatAuditActionLabel(action);
      expect(label).not.toBe(action);
      expect(label).not.toContain('_');
    }
  });

  it('menyediakan definisi kolom DataTable untuk Audit, Member, Supplier, dan Pembelian', () => {
    const auditCols = createAuditLogColumns({ userNameById: new Map() });
    expect(auditCols.map((c) => ('accessorKey' in c ? String(c.accessorKey) : c.id))).toEqual([
      'created_at',
      'action',
      'actor',
      'reason',
    ]);

    const memberCols = createMemberColumns({
      onShowHistory: () => undefined,
      onEdit: () => undefined,
      onDelete: () => undefined,
    });
    const memberActions = memberCols.find((c) => c.id === 'actions');
    expect(memberActions?.enableSorting).toBe(false);
    expect(memberActions?.meta?.align).toBe('right');

    const supplierCols = createSupplierColumns({
      onEdit: () => undefined,
      onDelete: () => undefined,
    });
    const supplierActions = supplierCols.find((c) => c.id === 'actions');
    expect(supplierActions?.enableSorting).toBe(false);

    const purchaseCols = createSupplierPurchaseColumns({
      onShowDetail: () => undefined,
      onStartPayment: () => undefined,
    });
    const purchaseActions = purchaseCols.find((c) => c.id === 'actions');
    expect(purchaseActions?.enableSorting).toBe(false);
  });

  it('mengekspor StatCard dari komponen UI dan memakainya pada semua halaman ber-KPI', () => {
    expect(typeof StatCard).toBe('function');

    const kpiPages = [
      'src/features/products/ProductsPage.tsx',
      'src/features/transactions/TransactionsPage.tsx',
      'src/features/reports/ReportsPage.tsx',
      'src/features/reports/AdvancedReportsTab.tsx',
      'src/features/accounting/AccountingTab.tsx',
      'src/features/customer-credit/CustomerCreditTab.tsx',
      'src/features/members/MembersTab.tsx',
      'src/features/suppliers/SuppliersTab.tsx',
      'src/features/settings/SettingsPage.tsx',
    ];

    for (const filePath of kpiPages) {
      expect(readProjectFile(filePath)).toContain('<StatCard');
    }
  });

  it('memperbaiki ikon PIN, badge Nonaktif, Alert utang, dan EmptyState berikon', () => {
    const usersPin = readProjectFile('src/features/settings/UsersPinTab.tsx');
    expect(usersPin).toContain('ShieldAlert');
    expect(usersPin).toContain('variant="warning"');
    expect(usersPin).toContain('<Card');
    expect(usersPin).toContain('<EmptyState');

    const auditLog = readProjectFile('src/features/settings/AuditLogTab.tsx');
    expect(auditLog).toContain('ClipboardList');
    expect(auditLog).toContain('<DataTable');
    expect(auditLog).not.toContain("from 'lucide-react';\nimport { Users }");

    const creditTab = readProjectFile('src/features/customer-credit/CustomerCreditTab.tsx');
    expect(creditTab).toContain('<Alert variant={overdue.length > 0 ? \'error\' : \'warning\'}');
    expect(creditTab).toContain('title="Belum ada utang pelanggan tercatat"');

    const reportsPage = readProjectFile('src/features/reports/ReportsPage.tsx');
    expect(reportsPage).toContain('title="Belum ada penjualan produk"');
  });

  it('menyinkronkan katalog Design System dengan komponen produksi terbaru tanpa jargon antrean', () => {
    const primitives = readProjectFile('src/features/design-system/PrimitivesSection.tsx');
    const forms = readProjectFile('src/features/design-system/FormsSection.tsx');
    const dataOverlay = readProjectFile('src/features/design-system/DataOverlaySection.tsx');

    expect(primitives).toContain('<ActionMenu');
    expect(primitives).toContain('<GuideButton');
    expect(primitives).toContain('<StatCard');
    expect(forms).toContain('<PhoneInput');
    expect(forms).toContain('strengthMeter');
    expect(dataOverlay).not.toContain('Antrean Lokal');
  });
});
