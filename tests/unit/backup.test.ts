import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeStorageUsagePercent } from '@/features/settings/BackupRestoreSection';
import {
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  parseAndValidateBackupJson,
  type BackupPayload,
} from '@/features/settings/backup.schema';
import {
  decryptBackupJson,
  encryptBackupJson,
  parseEncryptedBackupEnvelope,
} from '@/lib/backup-crypto';
import { evaluatePasswordStrength } from '@/lib/password-strength';
import { backupDecryptFormSchema, backupDownloadFormSchema } from '@/features/settings/schemas';

function createMinimalValidBackup(): BackupPayload {
  return {
    format: 'pos-kasir-offline-backup',
    schema_version: BACKUP_SCHEMA_VERSION,
    app_version: '1.0.0',
    db_version: 3,
    exported_at: '2026-12-17T10:00:00.000Z',
    store_name: 'Toko Sembako Berkah',
    data: {
      categories: [
        {
          id: 'cat-1',
          name: 'Sembako',
          is_active: true,
          version: 1,
          created_at: '2026-12-17T08:00:00.000Z',
          updated_at: '2026-12-17T08:00:00.000Z',
          deleted_at: null,
        },
      ],
      products: [
        {
          id: 'prod-1',
          sku: 'SMB-001',
          barcode: '8991001000011',
          name: 'Beras 5 kg',
          category_id: 'cat-1',
          price: 72000,
          stock_on_hand: 20,
          low_stock_threshold: 5,
          is_active: true,
          version: 1,
          created_at: '2026-12-17T08:00:00.000Z',
          updated_at: '2026-12-17T08:00:00.000Z',
          deleted_at: null,
        },
      ],
      stock_movements: [
        {
          id: 'move-1',
          product_id: 'prod-1',
          delta: 20,
          balance_after: 20,
          reason: 'initial',
          transaction_id: null,
          actor_id: 'admin-1',
          note: 'Stok awal',
          created_at: '2026-12-17T08:00:00.000Z',
          sync_status: 'synced',
        },
      ],
      transactions: [
        {
          id: 'tx-1',
          receipt_number: 'TRX-20261217-0001',
          cashier_id: 'cashier-1',
          device_id: 'dev-1',
          status: 'completed',
          subtotal: 72000,
          discount_total: 0,
          tax_total: 0,
          grand_total: 72000,
          payment_method: 'cash',
          amount_received: 100000,
          change_amount: 28000,
          payment_reference: null,
          sync_status: 'pending',
          created_at: '2026-12-17T09:00:00.000Z',
          synced_at: null,
        },
      ],
      transaction_items: [
        {
          id: 'item-1',
          transaction_id: 'tx-1',
          product_id: 'prod-1',
          product_name_snapshot: 'Beras 5 kg',
          sku_snapshot: 'SMB-001',
          unit_price_snapshot: 72000,
          quantity: 1,
          discount_amount: 0,
          line_total: 72000,
        },
      ],
      refunds: [],
      settings: {
        id: 'default',
        store_name: 'Toko Sembako Berkah',
        store_address: 'Jl. Pasar Baru No. 18',
        store_phone: '0812-3456-7890',
        receipt_footer: 'Terima kasih',
        tax_enabled: false,
        tax_rate_percent: 0,
        receipt_width_mm: 58,
        default_low_stock_threshold: 5,
        version: 1,
        updated_at: '2026-12-17T08:00:00.000Z',
      },
      outbox: [
        {
          id: 'ob-1',
          entity_type: 'transaction',
          entity_id: 'tx-1',
          operation: 'create',
          payload: {},
          idempotency_key: 'tx-1',
          attempt_count: 0,
          last_error: null,
          next_retry_at: null,
          created_at: '2026-12-17T09:00:00.000Z',
          status: 'pending',
        },
      ],
      audit_logs: [],
    },
  };
}

describe('Validasi Skema File Cadangan JSON (Tahap 7)', () => {
  it('menerima file cadangan valid dan menghitung ringkasan pratinjau dengan tepat', () => {
    const raw = JSON.stringify(createMinimalValidBackup());
    const result = parseAndValidateBackupJson(raw);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.summary.schemaVersion).toBe(1);
      expect(result.summary.productsCount).toBe(1);
      expect(result.summary.transactionsCount).toBe(1);
      expect(result.summary.unsyncedOutboxCount).toBe(1);
      expect(result.summary.storeName).toBe('Toko Sembako Berkah');
    }
  });

  it('menolak file kosong dan JSON rusak dengan pesan Bahasa Indonesia ramah', () => {
    expect(parseAndValidateBackupJson('').ok).toBe(false);
    const badJson = parseAndValidateBackupJson('{bukan-json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.message).toContain('JSON');
    }
  });

  it('menolak versi skema cadangan masa depan yang belum didukung', () => {
    const future = createMinimalValidBackup();
    future.schema_version = 99;
    const res = parseAndValidateBackupJson(JSON.stringify(future));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain('v99');
    }
  });

  it('menolak harga non-bulat atau negatif serta item transaksi yatim', () => {
    const decimalPrice = createMinimalValidBackup();
    decimalPrice.data.products[0]!.price = 12500.5;
    expect(parseAndValidateBackupJson(JSON.stringify(decimalPrice)).ok).toBe(false);

    const negativePrice = createMinimalValidBackup();
    negativePrice.data.products[0]!.price = -1000;
    expect(parseAndValidateBackupJson(JSON.stringify(negativePrice)).ok).toBe(false);

    const orphanItem = createMinimalValidBackup();
    orphanItem.data.transaction_items[0]!.transaction_id = 'tx-tidak-ada';
    const orphanRes = parseAndValidateBackupJson(JSON.stringify(orphanItem));
    expect(orphanRes.ok).toBe(false);
    if (!orphanRes.ok) {
      expect(orphanRes.message).toContain('transaksi induk');
    }
  });

  it('menolak ID ganda di dalam file cadangan dan membersihkan kunci __proto__', () => {
    const dup = createMinimalValidBackup();
    dup.data.categories.push({ ...dup.data.categories[0]! });
    const dupRes = parseAndValidateBackupJson(JSON.stringify(dup));
    expect(dupRes.ok).toBe(false);

    const withProto = JSON.stringify(createMinimalValidBackup()).replace(
      '"format":',
      '"__proto__":{"polluted":true},"format":',
    );
    const parsed = parseAndValidateBackupJson(withProto);
    expect(parsed.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('membuat nama file cadangan yang aman dan rapi', () => {
    const name = buildBackupFilename('Toko Sembako & Berkah #1!', '2026-12-17T10:30:00.000Z');
    expect(name).toMatch(/^cadangan-pos-toko-sembako-berkah-1-\d{8}-\d{4}\.json$/);
  });
});

describe('enkripsi cadangan dengan kata sandi', () => {
  it('amplop tidak memuat data terbaca dan hanya terbuka dengan kata sandi benar', async () => {
    const plain = JSON.stringify({ store_name: 'Toko Sembako Berkah', total: 123456 });
    const encrypted = await encryptBackupJson(plain, 'kata-sandi-kuat');
    expect(encrypted).not.toContain('Toko Sembako Berkah');
    const envelope = parseEncryptedBackupEnvelope(encrypted);
    expect(envelope).not.toBeNull();
    expect(await decryptBackupJson(envelope!, 'kata-sandi-kuat')).toBe(plain);
    await expect(decryptBackupJson(envelope!, 'kata-sandi-salah')).rejects.toThrow(
      /Kata sandi cadangan salah/,
    );
  });

  it('menolak kata sandi pendek dan mengenali cadangan lama tanpa enkripsi', async () => {
    await expect(encryptBackupJson('{}', 'pendek')).rejects.toThrow(/minimal 8 karakter/);
    expect(parseEncryptedBackupEnvelope('{"format":"pos-kasir-offline-backup"}')).toBeNull();
  });

  it('menghitung persentase kapasitas penyimpanan dan menata ulang Cadangan & Sistem dengan ringkasan atas, GuideButton, serta bar kapasitas', () => {
    expect(computeStorageUsagePercent(null)).toBe(0);
    expect(
      computeStorageUsagePercent({
        usageBytes: 0,
        quotaBytes: 1000,
        usageRatio: 0,
        isPersistent: true,
        isCritical: false,
      }),
    ).toBe(0);
    expect(
      computeStorageUsagePercent({
        usageBytes: 128,
        quotaBytes: 1_000_000,
        usageRatio: 0.000128,
        isPersistent: true,
        isCritical: false,
      }),
    ).toBe(1);
    expect(
      computeStorageUsagePercent({
        usageBytes: 750,
        quotaBytes: 1000,
        usageRatio: 0.75,
        isPersistent: false,
        isCritical: false,
      }),
    ).toBe(75);
    expect(
      computeStorageUsagePercent({
        usageBytes: 1200,
        quotaBytes: 1000,
        usageRatio: 1.2,
        isPersistent: false,
        isCritical: true,
      }),
    ).toBe(100);

    const backupSrc = [
      'src/features/settings/BackupRestoreSection.tsx',
      'src/features/settings/BackupDownloadCard.tsx',
      'src/features/settings/BackupRestoreCard.tsx',
      'src/features/settings/BackupDeviceInfoCard.tsx',
    ]
      .map((relPath) => fs.readFileSync(path.join(process.cwd(), relPath), 'utf8'))
      .join('\n');
    expect(backupSrc).toContain('title="Ringkasan Data Lokal"');
    expect(backupSrc).toContain('title="Panduan Keamanan Cadangan"');
    expect(backupSrc).toContain('<GuideButton');
    expect(backupSrc).toContain('styles.metricsGrid');
    expect(backupSrc).toContain('styles.securityNote');
    expect(backupSrc).toContain('styles.dropzoneBtn');
    expect(backupSrc).toContain('styles.stepsGrid');
    expect(backupSrc).toContain('title="Versi Aplikasi & Penyimpanan Perangkat"');
    expect(backupSrc).toContain('data-storage-progress=""');
    expect(backupSrc).not.toContain('title="Simpan File Cadangan di Tempat Aman"');
    expect(backupSrc).toContain('strengthMeter');
    expect(backupSrc).toContain('error={getFieldError(field.state.meta.errors)}');
    expect(backupSrc).not.toContain("showToast('Kata sandi cadangan minimal 8 karakter.'");
    expect(backupSrc).not.toContain("showToast('Konfirmasi kata sandi cadangan tidak sama.'");

    const passwordInputSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/PasswordInput.tsx'),
      'utf8',
    );
    expect(passwordInputSrc).toContain('data-password-requirements-popover="true"');
    expect(passwordInputSrc).toContain('data-floating-panel="up"');
    expect(passwordInputSrc).toContain('data-password-meter="true"');
  });

  it('mengevaluasi kekuatan sandi 4 tingkat dan memvalidasi skema form kata sandi cadangan', () => {
    const empty = evaluatePasswordStrength('');
    expect(empty.level).toBe('empty');
    expect(empty.score).toBe(0);
    expect(empty.meetsRequired).toBe(false);

    const short = evaluatePasswordStrength('Ab1!');
    expect(short.level).toBe('weak');
    expect(short.score).toBe(1);
    expect(short.meetsRequired).toBe(false);

    const weakLong = evaluatePasswordStrength('abcdefgh');
    expect(weakLong.level).toBe('weak');
    expect(weakLong.score).toBe(1);
    expect(weakLong.meetsRequired).toBe(true);

    const fair = evaluatePasswordStrength('Abcdefgh');
    expect(fair.level).toBe('fair');
    expect(fair.score).toBe(2);

    const good = evaluatePasswordStrength('Abcdef12');
    expect(good.level).toBe('good');
    expect(good.score).toBe(3);

    const strong = evaluatePasswordStrength('TokoSembako#2026');
    expect(strong.level).toBe('strong');
    expect(strong.score).toBe(4);
    expect(strong.rules.every((r) => r.met)).toBe(true);

    expect(backupDownloadFormSchema.safeParse({ password: '', confirmPassword: '' }).success).toBe(
      false,
    );
    expect(
      backupDownloadFormSchema.safeParse({ password: 'pendek', confirmPassword: 'pendek' }).success,
    ).toBe(false);
    const mismatch = backupDownloadFormSchema.safeParse({
      password: 'kata-sandi-kuat',
      confirmPassword: 'beda-sandi',
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.issues[0]?.path).toEqual(['confirmPassword']);
    }
    expect(
      backupDownloadFormSchema.safeParse({
        password: 'kata-sandi-kuat',
        confirmPassword: 'kata-sandi-kuat',
      }).success,
    ).toBe(true);

    expect(backupDecryptFormSchema.safeParse({ password: '' }).success).toBe(false);
    expect(backupDecryptFormSchema.safeParse({ password: 'rahasia' }).success).toBe(true);
  });
});
