import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { usePWAInstall } from '@/lib/pwa';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        size="sm"
        variant="outline"
        leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
        onClick={() => {
          void install();
        }}
      >
        Pasang Aplikasi
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          size="sm"
          variant="outline"
          leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
          onClick={() => setShowIOSGuide(true)}
        >
          Pasang di iOS
        </Button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Pasang di iPhone / iPad"
          description="Ikuti langkah berikut agar POS Kasir Offline dapat dibuka seperti aplikasi."
          size="sm"
          footer={
            <Button variant="primary" onClick={() => setShowIOSGuide(false)}>
              Mengerti
            </Button>
          }
        >
          <ol className="list-decimal pl-5 space-y-2 text-sm text-base-content/85">
            <li>
              Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah bawah Safari.
            </li>
            <li>
              Gulir daftar menu lalu pilih <strong>Tambahkan ke Layar Utama</strong>.
            </li>
            <li>
              Ketuk <strong>Tambah</strong> di pojok kanan atas.
            </li>
          </ol>
        </Modal>
      </>
    );
  }

  return null;
}
