import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { u } from '@/styles/utilities';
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
      <Badge variant="success" className={[u.gap_1]}>
        <CheckCircle2 {...stylex.props(u.w_3, u.h_3, u.shrink_0)} aria-hidden="true" />
        <span>Terpasang (PWA)</span>
      </Badge>
    );
  }

  if (isInstallable) {
    return (
      <Button
        size="sm"
        variant="primary"
        leftIcon={<Download {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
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
          leftIcon={<Smartphone {...stylex.props(u.w_3_5, u.h_3_5)} aria-hidden="true" />}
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
            <ol {...stylex.props(u.list_decimal, u.pl_5, u.text_sm, u.text_base_content_85)} data-sx="space-y-2">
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
            <div {...stylex.props(u.text_sm, u.text_base_content_85)} data-sx="space-y-3">
              <div>
                <p {...stylex.props(u.font_semibold, u.text_base_content)}>HP Android (Chrome / Edge):</p>
                <ol {...stylex.props(u.list_decimal, u.pl_5, u.mt_1)} data-sx="space-y-1">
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
                <p {...stylex.props(u.font_semibold, u.text_base_content)}>Laptop / PC (Chrome / Edge):</p>
                <ol {...stylex.props(u.list_decimal, u.pl_5, u.mt_1)} data-sx="space-y-1">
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
