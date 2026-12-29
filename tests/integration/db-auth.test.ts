import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MS_PER_DAY } from '@/features/auth/auth.logic';
import {
  completeAuthenticatedLogin,
  createLocalUser,
  listAuditLogs,
  listCachedUsers,
  logoutSession,
  touchOnlineLogin,
  updateLocalUser,
  updateStoreSettings,
  updateUserPin,
  verifyUserPinAndUnlock,
} from '@/lib/db/auth.repo';
import { createCategory } from '@/lib/db/categories.repo';
import {
  DEFAULT_LOCAL_ADMIN_ID,
  DEFAULT_LOCAL_CASHIER_ID,
  createPosDatabase,
  ensureInitialLocalData,
  type PosDatabase,
} from '@/lib/db/database';
import { verifyAdminPin } from '@/lib/db/pin.repo';
import {
  adjustProductStock,
  createProduct,
  listProducts,
  softDeleteProduct,
  updateProduct,
} from '@/lib/db/products.repo';
import { createOfflineRefund } from '@/lib/db/refunds.repo';
import { completeOfflineTransaction } from '@/lib/db/transactions.repo';

const TEST_ADMIN_PIN = '246810';
const TEST_CASHIER_PIN = '135790';

describe('Integrasi Tahap 5: Auth, PIN, Sesi Offline 7 Hari, & RBAC', () => {
  let db: PosDatabase;

  beforeEach(async () => {
    db = createPosDatabase(`test_auth_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    await ensureInitialLocalData(db, { seedDemoData: true, demoAdminPin: '246810', demoCashierPin: '135790' });
  });

  afterEach(async () => {
    await db.delete();
  });

  it('menyimpan PIN dalam bentuk hash+salt dan mengunci setelah 5 kali salah', async () => {
    const users = await listCachedUsers(db);
    const cashier = users.find((u) => u.id === DEFAULT_LOCAL_CASHIER_ID)!;

    expect(cashier.pin_hash).toBeTruthy();
    expect(cashier.pin_salt).toBeTruthy();
    expect(cashier.pin_hash).not.toBe(TEST_CASHIER_PIN);

    // 4 percobaan salah
    for (let i = 1; i <= 4; i++) {
      const fail = await verifyUserPinAndUnlock(cashier.id, '999999', undefined, db);
      expect(fail.valid).toBe(false);
      expect(fail.remainingAttempts).toBe(5 - i);
    }

    // Percobaan ke-5 mengunci sementara
    const locked = await verifyUserPinAndUnlock(cashier.id, '999999', undefined, db);
    expect(locked.valid).toBe(false);
    expect(locked.lockedUntil).toBeTruthy();

    // Meski PIN benar, tetap ditolak selama masa kunci aktif
    const blockedEvenIfRight = await verifyUserPinAndUnlock(
      cashier.id,
      TEST_CASHIER_PIN,
      undefined,
      db,
    );
    expect(blockedEvenIfRight.valid).toBe(false);
    expect(blockedEvenIfRight.message).toContain('Coba lagi');
  });

  it('memblokir transaksi baru jika sesi offline lewat 7 hari sambil menjaga data lama utuh', async () => {
    const products = await listProducts({}, db);
    const product = products.find((p) => p.stock_on_hand >= 5)!;

    // Buat 1 transaksi saat sesi masih valid
    const firstTx = await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: product.price,
      },
      db,
    );
    expect(firstTx.transaction.id).toBeTruthy();

    // Simulasikan sesi online terakhir 8 hari yang lalu
    const expiredIso = new Date(Date.now() - 8 * MS_PER_DAY).toISOString();
    await db.session_meta.update('current', {
      last_online_login_at: expiredIso,
    });

    // Buka PIN saat offline TIDAK boleh memperpanjang last_online_login_at
    const unlock = await verifyUserPinAndUnlock(
      DEFAULT_LOCAL_ADMIN_ID,
      TEST_ADMIN_PIN,
      { switchActiveUser: false },
      db,
    );
    expect(unlock.valid).toBe(true);

    const sessionAfterUnlock = await db.session_meta.get('current');
    expect(sessionAfterUnlock?.last_online_login_at).toBe(expiredIso);

    // Transaksi baru harus ditolak
    await expect(
      completeOfflineTransaction(
        {
          items: [{ productId: product.id, quantity: 1 }],
          paymentMethod: 'cash',
          amountReceived: product.price,
        },
        db,
      ),
    ).rejects.toThrow(/7 hari/i);

    // Data transaksi lama tetap tersimpan utuh
    const savedCount = await db.transactions.count();
    expect(savedCount).toBe(1);

    // Login ulang saat online memperbarui timestamp dan membuka transaksi lagi
    await completeAuthenticatedLogin(
      {
        userId: DEFAULT_LOCAL_ADMIN_ID,
        name: 'Pemilik Toko',
        email: 'admin@toko.local',
        role: 'admin',
        authMode: 'supabase',
        refreshOnlineTimestamp: true,
      },
      db,
    );

    const secondTx = await completeOfflineTransaction(
      {
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: product.price,
      },
      db,
    );
    expect(secondTx.transaction.id).toBeTruthy();
    expect(await db.transactions.count()).toBe(2);
  });

  it('menolak aksi sensitif ketika dijalankan oleh peran Kasir di level repository', async () => {
    const products = await listProducts({}, db);
    const sample = products.find((p) => p.stock_on_hand >= 3)!;

    // Buat transaksi lebih dulu untuk uji blokir refund oleh kasir
    const tx = await completeOfflineTransaction(
      {
        items: [{ productId: sample.id, quantity: 1 }],
        paymentMethod: 'cash',
        amountReceived: sample.price,
      },
      db,
    );

    // Masuk sebagai Kasir
    const loginCashier = await verifyUserPinAndUnlock(
      DEFAULT_LOCAL_CASHIER_ID,
      TEST_CASHIER_PIN,
      { switchActiveUser: true },
      db,
    );
    expect(loginCashier.valid).toBe(true);

    // Kasir TIDAK boleh menambah/mengubah/menghapus produk, kategori, stok manual, refund, atau pengaturan
    await expect(
      createProduct(
        {
          sku: 'TEST-KASIR',
          name: 'Produk Terlarang',
          category_id: null,
          price: 5000,
          initial_stock: 5,
          low_stock_threshold: 2,
        },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/i);

    await expect(
      updateProduct(
        sample.id,
        {
          sku: sample.sku,
          name: sample.name,
          category_id: sample.category_id,
          price: 1000,
          low_stock_threshold: sample.low_stock_threshold,
          is_active: true,
        },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/i);

    await expect(softDeleteProduct(sample.id, db)).rejects.toThrow(/hanya Admin/i);

    await expect(
      adjustProductStock({ product_id: sample.id, delta: 10, note: 'Coba ubah stok' }, db),
    ).rejects.toThrow(/hanya Admin/i);

    await expect(createCategory('Kategori Terlarang', db)).rejects.toThrow(/hanya Admin/i);

    await expect(
      createOfflineRefund(
        {
          transactionId: tx.transaction.id,
          items: [{ transactionItemId: tx.items[0]!.id, quantity: 1 }],
          reason: 'Kasir coba refund',
          adminPinVerified: true,
        },
        db,
      ),
    ).rejects.toThrow(/hanya.*Admin/i);

    await expect(
      updateStoreSettings(
        {
          store_name: 'Toko Bajakan',
          store_address: '',
          store_phone: '',
          receipt_footer: '',
          tax_enabled: true,
          tax_rate_percent: 11,
          default_low_stock_threshold: 5,
        },
        db,
      ),
    ).rejects.toThrow(/hanya Admin/i);
  });

  it('mengizinkan Admin memperbarui pengaturan toko, mengelola pengguna & PIN, dan menjaga minimal 1 Admin aktif', async () => {
    const updatedSettings = await updateStoreSettings(
      {
        store_name: 'Warung Maju Jaya',
        store_address: 'Jl. Melati No. 5',
        store_phone: '0811-2233-4455',
        receipt_footer: 'Terima kasih sudah mampir!',
        tax_enabled: true,
        tax_rate_percent: 10,
        default_low_stock_threshold: 3,
      },
      db,
    );
    expect(updatedSettings.store_name).toBe('Warung Maju Jaya');
    expect(updatedSettings.tax_enabled).toBe(true);
    expect(updatedSettings.tax_rate_percent).toBe(10);

    // Tambah kasir baru
    const newCashier = await createLocalUser(
      {
        name: 'Siti Shift Sore',
        email: 'siti@toko.local',
        role: 'cashier',
        pin: '246810',
      },
      db,
    );
    expect(newCashier.role).toBe('cashier');
    expect(newCashier.pin_hash).not.toBe('246810');

    // Ubah PIN Admin dan verifikasi PIN baru diterima untuk otorisasi Admin
    await updateUserPin(
      {
        userId: DEFAULT_LOCAL_ADMIN_ID,
        newPin: '654321',
      },
      db,
    );
    expect((await verifyAdminPin(TEST_ADMIN_PIN, db)).valid).toBe(false);
    expect((await verifyAdminPin('654321', db)).valid).toBe(true);

    // Tidak boleh menonaktifkan satu-satunya Admin aktif
    await expect(
      updateLocalUser(
        {
          userId: DEFAULT_LOCAL_ADMIN_ID,
          name: 'Pemilik Toko',
          role: 'admin',
          isActive: false,
        },
        db,
      ),
    ).rejects.toThrow(/Minimal harus ada satu akun Admin/i);

    // Logout menjaga seluruh data lokal tetap aman
    await logoutSession(db);
    const sessionAfterLogout = await db.session_meta.get('current');
    expect(sessionAfterLogout?.is_authenticated).toBe(false);
    expect((await listProducts({}, db)).length).toBeGreaterThan(0);

    // Audit log mencatat perubahan tanpa pernah menuliskan PIN plaintext
    const logs = await listAuditLogs(20, db);
    expect(logs.some((l) => l.action === 'settings_updated')).toBe(true);
    expect(logs.some((l) => l.action === 'pin_changed')).toBe(true);
    const serializedLogs = JSON.stringify(logs);
    expect(serializedLogs).not.toContain('654321');
    expect(serializedLogs).not.toContain('246810');
  });

  it('Fase 1: instalasi produksi baru tidak membuat akun, sesi Admin, atau produk contoh', async () => {
    const fresh = createPosDatabase(`test_fresh_${Date.now()}_${Math.random()}`);
    await ensureInitialLocalData(fresh);
    expect(await fresh.users_cache.count()).toBe(0);
    expect(await fresh.session_meta.count()).toBe(0);
    expect(await fresh.products.count()).toBe(0);
    expect(await fresh.categories.count()).toBe(0);
    expect((await fresh.settings.get('default'))?.store_name).toBe('Toko Saya');
    await fresh.delete();
  });

  it('Fase 1: PIN wajib diganti memblokir PIN lokal/Admin sampai login online membuat PIN baru', async () => {
    await db.users_cache.update(DEFAULT_LOCAL_ADMIN_ID, { pin_must_change: true });
    await db.session_meta.update('current', { pin_must_change: true, is_authenticated: false });

    expect((await verifyUserPinAndUnlock(DEFAULT_LOCAL_ADMIN_ID, TEST_ADMIN_PIN, undefined, db)).valid).toBe(false);
    expect((await verifyAdminPin(TEST_ADMIN_PIN, db)).valid).toBe(false);

    await expect(
      completeAuthenticatedLogin(
        {
          userId: DEFAULT_LOCAL_ADMIN_ID,
          name: 'Pemilik Toko',
          email: 'admin@toko.local',
          role: 'admin',
          authMode: 'supabase',
          refreshOnlineTimestamp: true,
        },
        db,
      ),
    ).rejects.toThrow(/Buat PIN baru/i);

    await completeAuthenticatedLogin(
      {
        userId: DEFAULT_LOCAL_ADMIN_ID,
        name: 'Pemilik Toko',
        email: 'admin@toko.local',
        role: 'admin',
        authMode: 'supabase',
        refreshOnlineTimestamp: true,
        initialPin: '864200',
      },
      db,
    );
    expect((await db.users_cache.get(DEFAULT_LOCAL_ADMIN_ID))?.pin_must_change).toBe(false);
    expect((await verifyAdminPin('864200', db)).valid).toBe(true);
  });

  it('Fase 2: login PIN lokal tidak memperpanjang batas 7 hari; sesi online terverifikasi memperbaruinya', async () => {
    const oldIso = new Date(Date.now() - 6 * MS_PER_DAY).toISOString();
    await db.session_meta.update('current', { last_online_login_at: oldIso });

    const pinLogin = await verifyUserPinAndUnlock(
      DEFAULT_LOCAL_CASHIER_ID,
      TEST_CASHIER_PIN,
      { switchActiveUser: true },
      db,
    );
    expect(pinLogin.valid).toBe(true);
    expect((await db.session_meta.get('current'))?.last_online_login_at).toBe(oldIso);

    expect(await touchOnlineLogin('pengguna-lain', db)).toBe(false);
    expect((await db.session_meta.get('current'))?.last_online_login_at).toBe(oldIso);

    expect(await touchOnlineLogin(DEFAULT_LOCAL_CASHIER_ID, db)).toBe(true);
    const updated = (await db.session_meta.get('current'))?.last_online_login_at;
    expect(updated).toBeTruthy();
    expect(updated).not.toBe(oldIso);
  });
  it('hash PIN lama naik ke PBKDF2 saat PIN pengguna dan Admin berhasil dibuka', async () => {
    const legacyHash = async (pin: string, salt: string) => {
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`${salt}:${pin}`),
      );
      return Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
    };
    const cashier = await db.users_cache.get(DEFAULT_LOCAL_CASHIER_ID);
    await db.users_cache.update(DEFAULT_LOCAL_CASHIER_ID, {
      pin_hash: await legacyHash(TEST_CASHIER_PIN, cashier!.pin_salt!),
    });
    const session = await db.session_meta.get('current');
    await db.session_meta.update('current', {
      admin_pin_hash: await legacyHash(TEST_ADMIN_PIN, session!.admin_pin_salt),
    });

    expect(
      (await verifyUserPinAndUnlock(DEFAULT_LOCAL_CASHIER_ID, TEST_CASHIER_PIN, undefined, db)).valid,
    ).toBe(true);
    expect((await db.users_cache.get(DEFAULT_LOCAL_CASHIER_ID))?.pin_hash).toMatch(
      /^pbkdf2\$210000\$/,
    );
    // PIN yang sama tetap bekerja setelah naik kelas.
    expect(
      (await verifyUserPinAndUnlock(DEFAULT_LOCAL_CASHIER_ID, TEST_CASHIER_PIN, undefined, db)).valid,
    ).toBe(true);

    expect((await verifyAdminPin(TEST_ADMIN_PIN, db)).valid).toBe(true);
    expect((await db.session_meta.get('current'))?.admin_pin_hash).toMatch(
      /^pbkdf2\$210000\$/,
    );
    expect((await verifyAdminPin(TEST_ADMIN_PIN, db)).valid).toBe(true);
  });
});
