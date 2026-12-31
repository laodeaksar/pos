import fs from 'node:fs';
import path from 'node:path';
import { FormApi, revalidateLogic } from '@tanstack/react-form';
import { describe, expect, it, vi } from 'vitest';
import { localPinLoginSchema, onlineLoginSchema, pinUnlockSchema } from '@/features/auth/schemas';
import { createAdminPinFormSchema, createPaymentFormSchema } from '@/features/pos/schemas';
import {
  categorySchema,
  createProductFormSchema,
  createStockAdjustmentSchema,
} from '@/features/products/schemas';
import { buildProductFormDefaults } from '@/features/products/ProductFormModal';
import {
  changePinFormSchema,
  createUserFormSchema,
  storeSettingsFormSchema,
} from '@/features/settings/schemas';
import { buildStoreSettingsDefaults } from '@/features/settings/StoreProfileTab';
import { buildUserFormDefaults } from '@/features/settings/UserFormModal';
import { refundFormSchema } from '@/features/transactions/schemas';
import { getFieldError, integerFieldSchema, toIntegerOrDefault } from '@/lib/form';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

describe('TanStack Form helper & revalidateLogic + onDynamic', () => {
  it('mengekstrak pesan error Zod / Standard Schema maupun string dari field.state.meta.errors', () => {
    expect(getFieldError(undefined)).toBeUndefined();
    expect(getFieldError([])).toBeUndefined();
    expect(getFieldError(['   ', 'PIN harus tepat 6 digit'])).toBe('PIN harus tepat 6 digit');
    expect(getFieldError([{ message: 'Nama produk minimal 2 karakter.' }])).toBe(
      'Nama produk minimal 2 karakter.',
    );
  });

  it('memvalidasi integerFieldSchema untuk nilai kosong, negatif, desimal, dan rentang', () => {
    const schema = integerFieldSchema({
      requiredMessage: 'Wajib diisi.',
      min: 1,
      minMessage: 'Minimal 1.',
      max: 100,
      maxMessage: 'Maksimal 100.',
    });

    expect(schema.safeParse('').success).toBe(false);
    expect(schema.safeParse(0).success).toBe(false);
    expect(schema.safeParse(12.5).success).toBe(false);
    expect(schema.safeParse(101).success).toBe(false);
    expect(schema.safeParse(25).success).toBe(true);
    expect(toIntegerOrDefault('', 5)).toBe(5);
    expect(toIntegerOrDefault(42, 5)).toBe(42);
  });

  it('menjalankan revalidateLogic() dengan onDynamic: tidak tampil error sebelum submit, muncul saat submit, lalu hilang saat diubah jadi valid', async () => {
    const onSubmitSpy = vi.fn();
    const form = new FormApi({
      defaultValues: {
        name: '',
      },
      validationLogic: revalidateLogic(),
      validators: {
        onDynamic: categorySchema,
      },
      onSubmit: ({ value }) => {
        onSubmitSpy(value);
      },
    });
    form.mount();

    // Sebelum submit: mengetik nilai pendek tidak langsung menampilkan error
    form.setFieldValue('name', 'A');
    expect(getFieldError(form.getFieldMeta('name')?.errors)).toBeUndefined();

    // Submit pertama dengan nilai tidak valid -> memicu onDynamic Zod schema
    await form.handleSubmit();
    expect(onSubmitSpy).not.toHaveBeenCalled();
    expect(getFieldError(form.getFieldMeta('name')?.errors)).toBe(
      'Nama kategori minimal 2 karakter.',
    );

    // Setelah submit pertama, ubah menjadi valid -> revalidateLogic() otomatis membersihkan error saat change
    form.setFieldValue('name', 'Bumbu Dapur');
    await Promise.resolve();
    expect(getFieldError(form.getFieldMeta('name')?.errors)).toBeUndefined();

    // Submit ulang dengan nilai valid -> onSubmit berjalan
    await form.handleSubmit();
    expect(onSubmitSpy).toHaveBeenCalledTimes(1);
    expect(onSubmitSpy).toHaveBeenCalledWith({ name: 'Bumbu Dapur' });
  });
});

describe('Skema Zod seluruh form aplikasi', () => {
  it('memvalidasi form autentikasi (online login, PIN lokal, dan layar kunci)', () => {
    expect(
      onlineLoginSchema.safeParse({
        email: 'tidak-valid',
        password: '123',
        initialQuickPin: '12',
      }).success,
    ).toBe(false);

    expect(
      onlineLoginSchema.safeParse({
        email: 'admin@toko.id',
        password: 'rahasia123',
        initialQuickPin: '',
      }).success,
    ).toBe(false);

    expect(localPinLoginSchema.safeParse({ selectedUserId: '', pin: '123' }).success).toBe(false);
    expect(localPinLoginSchema.safeParse({ selectedUserId: 'u-1', pin: '1234' }).success).toBe(
      false,
    );
    expect(localPinLoginSchema.safeParse({ selectedUserId: 'u-1', pin: '123456' }).success).toBe(
      true,
    );
    expect(pinUnlockSchema.safeParse({ pin: '1234' }).success).toBe(false);
    expect(pinUnlockSchema.safeParse({ pin: '123456' }).success).toBe(true);
    expect(pinUnlockSchema.safeParse({ pin: 'abcd' }).success).toBe(false);
  });

  it('memvalidasi form produk, stok keluar melebihi stok, pembayaran, diskon, refund, dan pengaturan', () => {
    const productCreateSchema = createProductFormSchema(false);
    expect(
      productCreateSchema.safeParse({
        name: 'Beras 5 kg',
        sku: 'SMB-01',
        category_id: '',
        price: 72000,
        wholesale_price: '',
        wholesale_min_qty: '',
        base_unit: 'kg',
        pack_size: 25,
        pack_price: 350000,
        discount_percent: '',
        initial_stock: 10,
        low_stock_threshold: 5,
        expiry_date: '',
        is_active: true,
      }).success,
    ).toBe(true);
    expect(
      productCreateSchema.safeParse({
        name: 'Mie Instan',
        sku: 'MKN-01',
        category_id: '',
        price: 3500,
        wholesale_price: 38000,
        wholesale_min_qty: 3,
        base_unit: 'pcs',
        pack_size: 12,
        pack_price: 40000,
        discount_percent: '',
        initial_stock: 24,
        low_stock_threshold: 5,
        expiry_date: '',
        is_active: true,
      }).success,
    ).toBe(true);
    // Harga grosir diisi tanpa batas minimum -> ditolak
    expect(
      productCreateSchema.safeParse({
        name: 'Mie Instan',
        sku: 'MKN-01',
        category_id: '',
        price: 3500,
        wholesale_price: 38000,
        wholesale_min_qty: '',
        base_unit: 'pcs',
        pack_size: 12,
        pack_price: 40000,
        discount_percent: '',
        initial_stock: 24,
        low_stock_threshold: 5,
        expiry_date: '',
        is_active: true,
      }).success,
    ).toBe(false);
    // Harga beli per satuan = 3.000 × 12 = 36.000 per pack -> grosir <= 36.000 ditolak, 36.001 diterima
    const productEditWithCostSchema = createProductFormSchema(true, 3000);
    expect(
      productEditWithCostSchema.safeParse({
        name: 'Mie Instan',
        sku: 'MKN-01',
        category_id: '',
        price: 3500,
        wholesale_price: 36000,
        wholesale_min_qty: 3,
        base_unit: 'pcs',
        pack_size: 12,
        pack_price: 40000,
        discount_percent: '',
        initial_stock: 24,
        low_stock_threshold: 5,
        expiry_date: '',
        is_active: true,
      }).success,
    ).toBe(false);
    expect(
      productEditWithCostSchema.safeParse({
        name: 'Mie Instan',
        sku: 'MKN-01',
        category_id: '',
        price: 3500,
        wholesale_price: 36001,
        wholesale_min_qty: 3,
        base_unit: 'pcs',
        pack_size: 12,
        pack_price: 40000,
        discount_percent: '',
        initial_stock: 24,
        low_stock_threshold: 5,
        expiry_date: '',
        is_active: true,
      }).success,
    ).toBe(true);
    expect(
      productCreateSchema.safeParse({
        name: 'A',
        sku: 'X',
        category_id: '',
        price: '',
        wholesale_price: '',
        wholesale_min_qty: '',
        base_unit: 'dus',
        pack_size: '',
        pack_price: -100,
        discount_percent: '',
        initial_stock: '',
        low_stock_threshold: '',
        expiry_date: '',
        is_active: true,
      }).success,
    ).toBe(false);

    const stockSchema = createStockAdjustmentSchema(5);
    expect(stockSchema.safeParse({ direction: 'out', quantity: 6, note: 'Rusak parah' }).success).toBe(
      false,
    );
    expect(stockSchema.safeParse({ direction: 'out', quantity: 3, note: 'Rusak parah' }).success).toBe(
      true,
    );

    const paymentSchema = createPaymentFormSchema(50000);
    expect(
      paymentSchema.safeParse({
        paymentMethod: 'cash',
        cashReceived: 40000,
        proofChecked: false,
        reference: '',
      }).success,
    ).toBe(false);
    expect(
      paymentSchema.safeParse({
        paymentMethod: 'qris_manual',
        cashReceived: '',
        proofChecked: false,
        reference: '',
      }).success,
    ).toBe(false);
    expect(
      paymentSchema.safeParse({
        paymentMethod: 'qris_manual',
        cashReceived: '',
        proofChecked: true,
        reference: 'QR-9912',
      }).success,
    ).toBe(true);

    const discountPinSchema = createAdminPinFormSchema('transaction_discount');
    expect(
      discountPinSchema.safeParse({
        discountType: 'percent',
        discountValue: 120,
        reason: 'Promo',
      }).success,
    ).toBe(false);
    expect(
      discountPinSchema.safeParse({
        discountType: 'percent',
        discountValue: 10,
        reason: 'Pelanggan tetap',
      }).success,
    ).toBe(true);

    expect(
      refundFormSchema.safeParse({
        qtyByItemId: { 'item-1': 0 },
        reason: 'Salah beli',
      }).success,
    ).toBe(false);
    expect(
      refundFormSchema.safeParse({
        qtyByItemId: { 'item-1': 2 },
        reason: 'Salah beli',
      }).success,
    ).toBe(true);

    expect(
      storeSettingsFormSchema.safeParse({
        store_name: 'Toko Berkah',
        store_address: '',
        store_phone: '',
        receipt_footer: '',
        tax_enabled: true,
        tax_rate_percent: 150,
        default_low_stock_threshold: 5,
      }).success,
    ).toBe(false);

    expect(
      createUserFormSchema(false).safeParse({
        name: 'Siti',
        email: 'siti@toko.id',
        role: 'cashier',
        is_active: true,
        pin: '222222',
      }).success,
    ).toBe(true);

    expect(
      changePinFormSchema.safeParse({
        newPin: '123456',
        confirmPin: '654321',
      }).success,
    ).toBe(false);
    expect(
      changePinFormSchema.safeParse({
        newPin: '123456',
        confirmPin: '123456',
      }).success,
    ).toBe(true);
  });

  it('memastikan seluruh komponen form memakai @tanstack/react-form dengan revalidateLogic() dan onDynamic', () => {
    const formFiles = [
      'src/features/auth/LoginPage.tsx',
      'src/features/auth/PinLockScreen.tsx',
      'src/features/products/ProductFormModal.tsx',
      'src/features/products/ProductBarcodeModal.tsx',
      'src/features/products/ProductDiscountModal.tsx',
      'src/features/products/StockAdjustmentModal.tsx',
      'src/features/products/CategoryManagerModal.tsx',
      'src/features/pos/PaymentModal.tsx',
      'src/features/pos/AdminPinModal.tsx',
      'src/features/transactions/RefundModal.tsx',
      'src/features/settings/StoreProfileTab.tsx',
      'src/features/settings/BackupDownloadCard.tsx',
      'src/features/settings/BackupRestoreCard.tsx',
      'src/features/settings/UserFormModal.tsx',
      'src/features/settings/UserPinModal.tsx',
      'src/features/members/MemberFormModal.tsx',
      'src/features/suppliers/SupplierFormModal.tsx',
      'src/features/suppliers/SupplierPurchaseFormModal.tsx',
      'src/features/suppliers/SupplierPaymentModal.tsx',
    ];

    for (const relPath of formFiles) {
      const content = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf-8');
      expect(content, `${relPath} harus memakai @tanstack/react-form`).toContain(
        '@tanstack/react-form',
      );
      expect(content, `${relPath} harus memakai revalidateLogic()`).toContain(
        'validationLogic: revalidateLogic()',
      );
      expect(content, `${relPath} harus memakai validators onDynamic`).toContain('onDynamic:');
    }
  });

  it('memulai Stok Awal produk baru dalam keadaan kosong (tidak diam-diam 0) dan menyegarkan sesi DOM <form> saat modal dibuka ulang', () => {
    const newDefaults = buildProductFormDefaults(null, [{ id: 'cat-1' }], 5);
    expect(newDefaults.initial_stock).toBe('');
    expect(newDefaults.price).toBe('');
    expect(newDefaults.pack_price).toBe('');
    expect(newDefaults.low_stock_threshold).toBe(5);
    expect(newDefaults.category_id).toBe('cat-1');
    expect('barcode' in newDefaults).toBe(false);

    const editDefaults = buildProductFormDefaults(
      {
        id: 'prod-1',
        sku: 'SKU-1',
        barcode: null,
        name: 'Kopi',
        category_id: 'cat-1',
        price: 12000,
        stock_on_hand: 24,
        low_stock_threshold: 5,
        is_active: true,
        version: 1,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        deleted_at: null,
      },
      [{ id: 'cat-1' }],
      5,
    );
    expect(editDefaults.initial_stock).toBe(24);

    // FormModal dan CategoryManagerModal wajib menggunakan key sesi pada <form>
    // agar status :user-invalid browser tidak terbawa saat modal dibuka kembali.
    const formModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/FormModal.tsx'),
      'utf-8',
    );
    expect(formModalSrc).toContain('key={formSession.key}');

    const categoryModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/products/CategoryManagerModal.tsx'),
      'utf-8',
    );
    expect(categoryModalSrc).toContain('key={addFormSession.key}');

    // ProductFormModal tidak boleh bergantung pada defaultValues/categories dalam efek resetnya
    const productModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/products/ProductFormModal.tsx'),
      'utf-8',
    );
    expect(productModalSrc).toContain('[open, targetKey, form]');
    expect(productModalSrc).not.toContain('[open, defaultValues, form]');
  });

  it('memecah Pengaturan per tab/modal, mengisi data tersimpan pada Profil Toko & Ubah Pengguna, dan menstabilkan modal Atur PIN', () => {
    const storeDefaults = buildStoreSettingsDefaults({
      id: 'default',
      store_name: 'Toko Sembako Jaya',
      store_address: 'Jl. Merdeka 10',
      store_phone: '08123456789',
      receipt_footer: 'Terima kasih',
      tax_enabled: true,
      tax_rate_percent: 11,
      receipt_width_mm: 58,
      default_low_stock_threshold: 8,
      version: 2,
      updated_at: '2026-12-21T00:00:00.000Z',
    });
    expect(storeDefaults).toEqual({
      store_name: 'Toko Sembako Jaya',
      store_address: 'Jl. Merdeka 10',
      store_phone: '08123456789',
      receipt_footer: 'Terima kasih',
      tax_enabled: true,
      receipt_width_mm: 58,
      tax_rate_percent: 11,
      default_low_stock_threshold: 8,
    });

    const editUserDefaults = buildUserFormDefaults({
      id: 'user-2',
      name: 'Siti Rahma',
      email: 'siti@toko.id',
      role: 'cashier',
      is_active: false,
      pin_hash: 'hash',
      pin_salt: 'salt',
      updated_at: '2026-12-21T00:00:00.000Z',
    });
    expect(editUserDefaults).toEqual({
      name: 'Siti Rahma',
      email: 'siti@toko.id',
      role: 'cashier',
      is_active: false,
      pin: '',
    });

    const newUserDefaults = buildUserFormDefaults(null);
    expect(newUserDefaults).toEqual({
      name: '',
      email: '',
      role: 'cashier',
      is_active: true,
      pin: '',
    });

    // Pastikan defaultValues pada StoreProfileTab & UserFormModal diturunkan langsung dari data tersimpan
    // (bukan objek kosong statis yang menimpa form.reset saat re-render)
    const storeTabSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/settings/StoreProfileTab.tsx'),
      'utf-8',
    );
    expect(storeTabSrc).toContain('buildStoreSettingsDefaults(settings)');
    expect(storeTabSrc).toContain('Belum diatur');

    const userModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/settings/UserFormModal.tsx'),
      'utf-8',
    );
    expect(userModalSrc).toContain('buildUserFormDefaults(editingUser)');
    expect(userModalSrc).not.toContain('data-autofocus');

    // Modal Atur PIN memakai pola validasi standar revalidateLogic() tanpa autofokus
    const pinModalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/settings/UserPinModal.tsx'),
      'utf-8',
    );
    expect(pinModalSrc).toContain('validationLogic: revalidateLogic()');
    expect(pinModalSrc).not.toContain('data-autofocus');

    // Modal inti tidak mengunci min-height inline saat fokus input
    const modalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/ui/Modal.tsx'),
      'utf-8',
    );
    expect(modalSrc).not.toContain('lockedMinHeightRef');
  });

  it('menyinkronkan defaultValues form ubah (Bundle, Kategori, Member, Supplier) agar input tidak kembali kosong setelah form.reset', () => {
    const bundleSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/products/BundleManagerModal.tsx'),
      'utf-8',
    );
    expect(bundleSrc).toContain('defaultValues: formDefaults');
    expect(bundleSrc).toContain('setFormDefaults(nextDefaults)');
    expect(bundleSrc).toContain('Sedang diubah');
    expect(bundleSrc).toContain('nameInputRef.current?.focus()');

    const categorySrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/products/CategoryManagerModal.tsx'),
      'utf-8',
    );
    expect(categorySrc).toContain('defaultValues: editDefaults');
    expect(categorySrc).toContain('setEditDefaults(nextDefaults)');

    const membersSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/members/MemberFormModal.tsx'),
      'utf-8',
    );
    expect(membersSrc).toContain('defaultValues: formDefaults');
    expect(membersSrc).toContain('setFormDefaults(nextDefaults)');

    const supplierFormSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/suppliers/SupplierFormModal.tsx'),
      'utf-8',
    );
    expect(supplierFormSrc).toContain('defaultValues: supplierDefaults');
    expect(supplierFormSrc).toContain('setSupplierDefaults(nextDefaults)');

    const paymentFormSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/features/suppliers/SupplierPaymentModal.tsx'),
      'utf-8',
    );
    expect(paymentFormSrc).toContain('defaultValues: paymentDefaults');
    expect(paymentFormSrc).toContain('setPaymentDefaults(nextDefaults)');
  });
});


