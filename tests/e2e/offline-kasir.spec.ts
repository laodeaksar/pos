import { expect, test } from '@playwright/test';

const ADMIN = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Admin E2E',
  email: 'admin@toko.id',
  role: 'admin' as const,
};
const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const now = new Date().toISOString();

/**
 * Alur browser sungguhan Fase 7 dengan API server dimock:
 * login online pertama + buat PIN -> produk terunduh -> offline ->
 * muat ulang (PWA/service worker) -> buka PIN -> transaksi tunai ->
 * stok berkurang -> online lagi -> sinkronisasi terkirim sekali.
 */
test('kasir offline: login, PIN, transaksi tunai offline, lalu sinkron', async ({ page, context }) => {
  const pushedEntityTypes: string[] = [];

  let loggedIn = false;
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: loggedIn ? { ok: true, user: ADMIN } : { ok: false, message: 'Belum masuk.' },
    }),
  );
  await page.route('**/api/auth/login', (route) => {
    loggedIn = true;
    return route.fulfill({ json: { ok: true, user: ADMIN } });
  });
  await page.route('**/api/sync/status', (route) =>
    route.fulfill({ json: { ok: true, configured: true, mode: 'supabase' } }),
  );
  await page.route('**/api/sync/push', async (route) => {
    const body = route.request().postDataJSON() as {
      items: Array<{ outbox_id: string; entity_type: string; entity_id: string; idempotency_key: string }>;
    };
    pushedEntityTypes.push(...body.items.map((item) => item.entity_type));
    await route.fulfill({
      json: {
        ok: true,
        server_time: new Date().toISOString(),
        results: body.items.map((item) => ({
          outbox_id: item.outbox_id,
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          idempotency_key: item.idempotency_key,
          status: 'accepted',
        })),
      },
    });
  });
  await page.route('**/api/sync/pull**', (route) =>
    route.fulfill({
      json: {
        ok: true,
        server_time: now,
        next_cursor: now,
        changes: {
          categories: [],
          products: [
            {
              id: PRODUCT_ID,
              sku: 'E2E-001',
              barcode: null,
              name: 'Beras E2E 5 kg',
              category_id: null,
              price: 65000,
              stock_on_hand: 10,
              low_stock_threshold: 5,
              is_active: true,
              version: 1,
              created_at: now,
              updated_at: now,
              deleted_at: null,
            },
          ],
          stock_movements: [],
          settings: null,
        },
      },
    }),
  );

  // Login online pertama + buat PIN perangkat.
  await page.goto('/login');
  await page.getByLabel(/Email Akun/).fill(ADMIN.email);
  await page.getByLabel(/Kata Sandi/).fill('kata-sandi-e2e');
  await page.getByLabel(/PIN Buka Cepat/).fill('246810');
  await page.getByRole('button', { name: 'Masuk Online' }).click();
  await expect(page).toHaveURL(/\/kasir/);

  // Picu sinkronisasi manual, produk hasil unduhan muncul di kasir.
  await page.getByRole('button', { name: /Online/ }).first().click();
  await page.getByRole('button', { name: 'Sinkronkan' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Beras E2E 5 kg').first()).toBeVisible({ timeout: 15_000 });

  // Tunggu service worker aktif, lalu matikan jaringan dan muat ulang.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Tunggu seluruh aset build ter-precache sebelum offline.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const cache = await caches.open('pos-kasir-v10-assets');
          return (await cache.keys()).length;
        }),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(20);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Layar Kasir Terkunci')).toBeVisible({ timeout: 30_000 });
  // PIN tepat 6 digit otomatis membuka layar (dbf1199): jangan klik tombol
  // Buka Layar, tombolnya hilang begitu verifikasi otomatis berhasil.
  await page.getByLabel(/PIN/).first().fill('246810');
  await expect(page.getByText('Layar Kasir Terkunci')).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText('Beras E2E 5 kg').first()).toBeVisible({ timeout: 15_000 });

  // Transaksi tunai saat offline.
  await page.getByText('Beras E2E 5 kg').first().click();
  // Desktop: tombol "Bayar · <total>" di sidebar keranjang. HP: pill
  // keranjang melayang tanpa teks "Bayar" (fcc64cd), nama aksesibelnya
  // "<n> barang <total>" — cocokkan keduanya, bukan /Bayar/ saja.
  await page.getByRole('button', { name: /Bayar|^\d+ barang/ }).first().click();
  // Desktop langsung membuka modal pembayaran; HP membuka modal keranjang
  // dulu. Tunggu salah satunya muncul — memeriksa isVisible() seketika
  // bisa terlewat sebelum modal keranjang selesai digambar (flaky).
  // Label tombol dipendekkan (3ca361a): keranjang "Bayar", submit pembayaran
  // "Bayar", struk "Baru". Bedakan tombol Bayar per konteks dialog.
  const cartDialog = page.getByRole('dialog', { name: /Keranjang/ });
  const paymentDialog = page.getByRole('dialog', { name: /Pembayaran/ });
  const uangDiterima = page.getByLabel(/Uang Diterima/);
  await expect
    .poll(async () => (await cartDialog.isVisible()) || (await uangDiterima.isVisible()), {
      timeout: 15_000,
    })
    .toBe(true);
  if (await cartDialog.isVisible().catch(() => false)) {
    await cartDialog.getByRole('button', { name: 'Bayar', exact: true }).click();
  }
  await expect(uangDiterima).toBeVisible({ timeout: 15_000 });
  await uangDiterima.fill('100000');
  await paymentDialog.getByRole('button', { name: 'Bayar', exact: true }).click();
  await expect(page.getByText(/berhasil|tersimpan/i).first()).toBeVisible({ timeout: 15_000 });

  // Stok berkurang dari 10 menjadi 9.
  await expect(page.getByText(/Stok:?\s*9/).first()).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Baru', exact: true }).click();

  // Online lagi: transaksi terkirim ke server tepat sekali.
  await context.setOffline(false);
  await page.getByRole('button', { name: /Online/ }).first().click();
  await page.getByRole('button', { name: 'Sinkronkan' }).click();
  await page.keyboard.press('Escape');
  await expect
    .poll(() => pushedEntityTypes.filter((type) => type === 'transaction').length, {
      timeout: 20_000,
    })
    .toBe(1);
});
