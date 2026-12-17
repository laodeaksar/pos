import { useState } from 'react';
import { CheckCircle2, Download, Smartphone } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import { usePWAInstall } from '@/lib/pwa';

export interface PWAInstallButtonProps {
  /** If true, shows a guide button even when browser install prompt isn't fired yet (for status modal) */
  showManualGuideFallback?: boolean;
  /** If true, shows an "Installed" badge instead of hiding completely */
  showInstalledBadge?: boolean;
  compact?: boolean;
}

export function PWAInstallButton({
  showManualGuideFallback = false,
  showInstalledBadge = false,
  compact = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (!showInstalledBadge) return null;
    return (
      <Badge variant="success" className="gap-1">
        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>Terpasang (PWA)</span>
      </Badge>
    );
  }

  if (isInstallable) {
    return (
      <Button
        size="sm"
        variant="primary"
        leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
        onClick={() => {
          void install();
        }}
      >
        {compact ? 'Pasang' : 'Pasang Aplikasi'}
      </Button>
    );
  }

  if (isIOS || showManualGuideFallback) {
    return (
      <>
        <Button
          size="sm"
          variant="outline"
          leftIcon={<Smartphone className="w-3.5 h-3.5" aria-hidden="true" />}
          onClick={() => setShowGuide(true)}
        >
          {isIOS ? (compact ? 'Pasang iOS' : 'Pasang di iOS') : 'Cara Pasang PWA'}
        </Button>

        <Modal
          open={showGuide}
          onClose={() => setShowGuide(false)}
          title={isIOS ? 'Pasang di iPhone / iPad' : 'Cara Memasang Aplikasi (PWA)'}
          description="Setelah dipasang, POS Kasir Offline dapat dibuka langsung dari layar utama dan dipakai tanpa internet."
          size="sm"
          footer={
            <Button variant="primary" onClick={() => setShowGuide(false)}>
              Mengerti
            </Button>
          }
        >
          {isIOS ? (
            <ol className="list-decimal pl-5 space-y-2 text-sm text-base-content/85">
              <li>
                Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah Safari.
              </li>
              <li>
                Gulir daftar menu lalu pilih <strong>Tambahkan ke Layar Utama</strong>.
              </li>
              <li>
                Ketuk <strong>Tambah</strong> di pojok kanan atas.
              </li>
            </ol>
          ) : (
            <div className="space-y-3 text-sm text-base-content/85">
              <div>
                <p className="font-semibold text-base-content">HP Android (Chrome / Edge):</p>
                <ol className="list-decimal pl-5 mt-1 space-y-1">
                  <li>
                    Ketuk ikon menu <strong>⋮</strong> di pojok kanan atas browser.
                  </li>
                  <li>
                    Pilih <strong>Tambahkan ke layar utama</strong> atau{' '}
                    <strong>Instal aplikasi</strong>.
                  </li>
                </ol>
              </div>
              <div>
                <p className="font-semibold text-base-content">Laptop / PC (Chrome / Edge):</p>
                <ol className="list-decimal pl-5 mt-1 space-y-1">
                  <li>
                    Klik ikon <strong>Pasang / Instal</strong> di sisi kanan bilah alamat browser.
                  </li>
                  <li>
                    Klik <strong>Instal</strong> agar aplikasi berjalan di jendela tersendiri.
                  </li>
                </ol>
              </div>
            </div>
          )}
        </Modal>
      </>
    );
  }

  return null;
}
