import { Link, useRouter } from '@tanstack/react-router';
import { AlertTriangle, Compass, Package, RefreshCw, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui';

export interface RootErrorProps {
  reset: () => void;
}

/**
 * Tampilan pemulihan kesalahan tingkat root yang ramah kasir.
 * Tidak menampilkan stack trace mentah atau detail internal, serta meyakinkan bahwa data lokal tetap aman.
 */
export function RootError({ reset }: RootErrorProps) {
  const router = useRouter();

  const handleRetry = () => {
    reset();
    void router.invalidate();
  };

  return (
    <main className="min-h-[100dvh] bg-base-200 text-base-content flex items-center justify-center p-4">
      <section
        role="alert"
        aria-live="assertive"
        className="w-full max-w-md rounded-2xl border border-base-300 bg-base-100 p-6 sm:p-7 shadow-sm text-center space-y-5"
      >
        <div className="mx-auto h-14 w-14 rounded-2xl bg-error/10 text-error flex items-center justify-center">
          <AlertTriangle className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-base-content">Terjadi Kendala Sementara</h1>
          <p className="text-sm text-base-content/75 leading-relaxed">
            Halaman mengalami gangguan tak terduga. Data produk, stok, dan transaksi offline Anda
            tetap tersimpan aman di perangkat ini.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
          <Button
            variant="primary"
            onClick={handleRetry}
            leftIcon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
          >
            Coba Lagi
          </Button>
          <Link
            to="/kasir"
            onClick={() => reset()}
            className="btn btn-outline min-h-11 gap-2 whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" aria-hidden="true" />
            <span>Kembali ke Kasir</span>
          </Link>
        </div>
      </section>
    </main>
  );
}

/**
 * Halaman 404 tingkat root yang ramah Bahasa Indonesia dengan pintasan langsung ke Kasir dan Produk & Stok.
 */
export function RootNotFound() {
  return (
    <main className="min-h-[100dvh] bg-base-200 text-base-content flex items-center justify-center p-4">
      <section className="w-full max-w-md rounded-2xl border border-base-300 bg-base-100 p-6 sm:p-7 shadow-sm text-center space-y-5">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
          <Compass className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-mono font-semibold uppercase tracking-widest text-primary">
            Error 404
          </p>
          <h1 className="text-xl font-bold text-base-content">Halaman Tidak Ditemukan</h1>
          <p className="text-sm text-base-content/75 leading-relaxed">
            Alamat halaman yang Anda buka tidak tersedia di POS Kasir Offline. Silakan kembali ke
            layar kasir atau daftar produk.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
          <Link to="/kasir" className="btn btn-primary min-h-11 gap-2 whitespace-nowrap">
            <ShoppingCart className="w-4 h-4" aria-hidden="true" />
            <span>Kembali ke Kasir</span>
          </Link>
          <Link to="/produk" className="btn btn-outline min-h-11 gap-2 whitespace-nowrap">
            <Package className="w-4 h-4" aria-hidden="true" />
            <span>Produk &amp; Stok</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
