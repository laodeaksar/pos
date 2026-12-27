# Panduan Konfigurasi Cloudflare WAF Gratis — POS Kasir Offline

Panduan ini disusun 100% untuk **Cloudflare Free Plan** tanpa fitur berbayar, digunakan bersama domain produksi sendiri yang diproksikan lewat Cloudflare (*orange cloud*) serta lapisan WAF ringan bawaan di Worker (`src/server/waf.ts`).

---

## 1. Prasyarat Domain & Proxy

1. Pasang domain sendiri pada Worker produksi melalui **Workers & Pages → pos-kasir-offline → Settings → Domains & Routes → Custom Domain** (mis. `kasir.tokoanda.com`).
2. Pastikan status DNS di Cloudflare berwarna **oranye (Proxied)** agar seluruh permintaan melewati Cloudflare WAF sebelum menyentuh Worker.
3. Nonaktifkan rute bawaan `*.workers.dev` di produksi (**Settings → Domains & Routes → workers.dev → Disable**) supaya penyerang tidak dapat melewati WAF dengan menembak URL `workers.dev` langsung.
4. Di menu **SSL/TLS → Overview**, pilih mode **Full (strict)** dan aktifkan **Always Use HTTPS** di **SSL/TLS → Edge Certificates**.

> Catatan: Aplikasi ini bersifat *offline-first*. Pengaturan WAF hanya memengaruhi lalu lintas online (buka aplikasi pertama kali, pembaruan PWA, login, dan sinkronisasi `/api/*`). Transaksi kasir lokal di IndexedDB tidak pernah terganggu oleh WAF.

---

## 2. Kuota Gratis Cloudflare WAF yang Dipakai

Cloudflare Free Plan menyediakan:
- **5 Custom Rules** (panduan ini memakai 3 aturan, tersisa 2 slot cadangan)
- **1 Rate Limiting Rule** (jendela 10 detik)
- **Bot Fight Mode** (gratis)
- **Cloudflare Free Managed Ruleset** (aktif otomatis)
- **Browser Integrity Check** (gratis)

---

## 3. Custom Rules (Security → WAF → Custom rules)

Buat 3 aturan berikut dengan mengeklik **Create rule → Edit expression**:

### Aturan 1 — Blokir Pemindaian Jalur Berbahaya
- **Nama**: `POS - Blokir Jalur Pemindaian`
- **Action**: `Block`
- **Ekspresi**:
```text
(starts_with(lower(http.request.uri.path), "/.env")) or
(starts_with(lower(http.request.uri.path), "/.git")) or
(starts_with(lower(http.request.uri.path), "/wp-admin")) or
(starts_with(lower(http.request.uri.path), "/wp-login")) or
(starts_with(lower(http.request.uri.path), "/wp-content")) or
(starts_with(lower(http.request.uri.path), "/xmlrpc")) or
(starts_with(lower(http.request.uri.path), "/phpmyadmin")) or
(starts_with(lower(http.request.uri.path), "/cgi-bin")) or
(ends_with(lower(http.request.uri.path), ".php")) or
(ends_with(lower(http.request.uri.path), ".sql")) or
(ends_with(lower(http.request.uri.path), ".bak")) or
(http.request.uri.path contains "..")
```

### Aturan 2 — Blokir Bot Pemindai & Permintaan API Tanpa User-Agent
- **Nama**: `POS - Blokir Scanner & UA Kosong API`
- **Action**: `Block`
- **Ekspresi**:
```text
(starts_with(http.request.uri.path, "/api/") and http.user_agent eq "") or
(lower(http.user_agent) contains "sqlmap") or
(lower(http.user_agent) contains "nikto") or
(lower(http.user_agent) contains "wpscan") or
(lower(http.user_agent) contains "nuclei") or
(lower(http.user_agent) contains "masscan") or
(lower(http.user_agent) contains "zgrab") or
(lower(http.user_agent) contains "gobuster") or
(lower(http.user_agent) contains "dirbuster") or
(lower(http.user_agent) contains "acunetix") or
(lower(http.user_agent) contains "nessus")
```

### Aturan 3 — Tantangan untuk Akses Mencurigakan ke Login & Sinkronisasi
- **Nama**: `POS - Challenge Trafik Mencurigakan API`
- **Action**: `Managed Challenge`
- **Ekspresi**:
```text
(http.request.uri.path eq "/api/auth/login" or starts_with(http.request.uri.path, "/api/sync/")) and
(cf.threat_score gt 10 or not http.request.method in {"GET" "POST" "OPTIONS"})
```

---

## 4. Rate Limiting Rule (Security → WAF → Rate limiting rules)

Gunakan 1 slot Rate Limiting Rule gratis untuk melindungi login dan sinkronisasi:

- **Nama**: `POS - Batas Laju Login & Sinkronisasi`
- **Ekspresi**:
```text
(http.request.uri.path eq "/api/auth/login" or starts_with(http.request.uri.path, "/api/sync/"))
```
- **With the same characteristics**: `IP`
- **When rate exceeds**: `15` requests per `10 seconds`
- **Then take action**: `Block` selama `10 seconds`

> Kenapa 15 permintaan / 10 detik? Satu permintaan `POST /api/sync/push` sudah membawa hingga 50 item outbox sekaligus, sehingga pemakaian kasir normal jauh di bawah batas ini, sementara serangan brute-force atau spam API langsung ditahan di edge Cloudflare. Selain itu, server tetap menerapkan pembatasan gagal login berbasis database Supabase (`0014_login_rate_limit.sql`) dan pembatas laju sinkronisasi di Worker (`src/server/waf.ts`).

---

## 5. Pengaturan Keamanan Gratis Tambahan

1. **Security → Bots**: aktifkan **Bot Fight Mode**.
2. **Security → Settings**:
   - **Security Level**: `Medium` (jangan `I'm Under Attack` permanen agar sinkronisasi otomatis di latar belakang tidak terganggu tantangan captcha).
   - **Browser Integrity Check**: `On`.
3. **Pengecualian PWA & Sinkronisasi**:
   - Jangan memasang *Cache Everything* pada `/api/*` atau `/sw.js`.
   - Biarkan `/sw.js`, `/manifest.webmanifest`, dan `/assets/*` dapat diakses bebas tanpa tantangan agar aplikasi tetap bisa dipasang dan diperbarui sebagai PWA.

---

## 6. Cara Memverifikasi WAF Setelah Aktif

Jalankan uji cepat dari terminal (ganti `kasir.tokoanda.com` dengan domain Anda):

```bash
# 1. Jalur pemindaian harus diblokir (403)
curl -i https://kasir.tokoanda.com/.env
curl -i https://kasir.tokoanda.com/wp-login.php

# 2. User-Agent scanner harus diblokir (403)
curl -i -A "sqlmap/1.7" https://kasir.tokoanda.com/api/health

# 3. Permintaan API tanpa User-Agent harus diblokir (403)
curl -i -A "" https://kasir.tokoanda.com/api/health

# 4. Permintaan normal browser harus tetap 200 OK
curl -i -A "Mozilla/5.0" https://kasir.tokoanda.com/api/health
```

Setelah pengujian, buka **Security → Events** di dashboard Cloudflare untuk memastikan peristiwa blokir tercatat dengan benar dan tidak ada *false positive* pada IP kasir atau perangkat toko Anda.
