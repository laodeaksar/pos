import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import {
  Check,
  ClipboardList,
  Download,
  Edit3,
  FolderCog,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  Card,
  GuideButton,
  IconButton,
  MoneyText,
  PageHeader,
  StatCard,
  StockBadge,
  SyncStatusBadge,
  useToast,
} from '@/components/ui';
import { designSystemStyles as styles } from '@/styles/controls/misc';
import { u } from '@/styles/utilities';

export interface PrimitivesSectionProps {
  visibleIds: Set<string>;
}

export function PrimitivesSection({ visibleIds }: PrimitivesSectionProps) {
  const { showToast } = useToast();
  const [simulatingLoad, setSimulatingLoad] = useState(false);

  const handleTriggerLoading = () => {
    setSimulatingLoad(true);
    window.setTimeout(() => {
      setSimulatingLoad(false);
      showToast('Simulasi proses tombol selesai.', 'success');
    }, 900);
  };

  return (
    <>
      {visibleIds.has('tombol') && (
        <div id="tombol" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Button, IconButton, ActionMenu & GuideButton"
            subtitle="Seluruh tombol aksi, menu aksi mengambang, dan tombol panduan memakai komponen standar dengan fokus keyboard jelas."
          >
            <div data-sx="space-y-5">
              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Varian Warna
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <Button variant="primary">Primary</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="accent">Accent</Button>
                  <Button variant="neutral">Neutral</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="success">Success</Button>
                  <Button variant="warning">Warning</Button>
                  <Button variant="error">Error</Button>
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Ukuran, Ikon & Status
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <Button size="xs" variant="outline">
                    Extra Small
                  </Button>
                  <Button size="sm" variant="outline">
                    Small
                  </Button>
                  <Button size="md" variant="primary" leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}>
                    Medium + Ikon
                  </Button>
                  <Button size="lg" variant="primary" rightIcon={<Download {...stylex.props(u.size_4)} aria-hidden="true" />}>
                    Large CTA
                  </Button>
                  <Button
                    variant="outline"
                    loading={simulatingLoad}
                    onClick={handleTriggerLoading}
                  >
                    {simulatingLoad ? 'Memproses...' : 'Uji Loading'}
                  </Button>
                  <Button variant="primary" disabled>
                    Nonaktif
                  </Button>
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  IconButton (Persegi & Lingkaran)
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    label="Edit item"
                    icon={<Edit3 {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="outline"
                    label="Segarkan data"
                    icon={<RefreshCw {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="md"
                    variant="primary"
                    label="Tambah baru"
                    icon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="ghost"
                    shape="circle"
                    label="Tutup panel"
                    icon={<X {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="error"
                    shape="circle"
                    label="Hapus item"
                    icon={<Trash2 {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                  <IconButton
                    size="sm"
                    variant="success"
                    shape="circle"
                    label="Konfirmasi"
                    icon={<Check {...stylex.props(u.size_4)} aria-hidden="true" />}
                  />
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  ActionMenu & GuideButton
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2_5)}>
                  <ActionMenu
                    triggerLabel="Contoh menu aksi"
                    menuLabel="Daftar aksi contoh"
                    items={[
                      {
                        id: 'restock',
                        label: 'Daftar Restok',
                        icon: <ClipboardList {...stylex.props(u.size_4)} aria-hidden="true" />,
                        badge: '4',
                        onSelect: () => showToast('Aksi Daftar Restok dipilih.', 'info'),
                      },
                      {
                        id: 'categories',
                        label: 'Kelola Kategori',
                        icon: <FolderCog {...stylex.props(u.size_4)} aria-hidden="true" />,
                        badge: '6',
                        onSelect: () => showToast('Aksi Kelola Kategori dipilih.', 'info'),
                      },
                      {
                        id: 'labels',
                        label: 'Cetak Label Harga',
                        icon: <Printer {...stylex.props(u.size_4)} aria-hidden="true" />,
                        onSelect: () => showToast('Aksi Cetak Label Harga dipilih.', 'info'),
                      },
                    ]}
                  />
                  <GuideButton
                    label="Contoh tombol panduan"
                    title="Panduan Singkat Komponen"
                    description="GuideButton membuka modal penjelasan ringkas tanpa memenuhi ruang layar utama."
                    items={[
                      'Cocok untuk catatan rumus laporan, aturan poin member, atau informasi pembukuan.',
                      'Otomatis mengunci scroll halaman belakang dan mendukung penutupan dengan tombol Esc.',
                    ]}
                  />
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {visibleIds.has('status-badge') && (
        <div id="status-badge" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Badge, Stok & Sinkronisasi"
            subtitle="Setiap warna status dipasangkan dengan teks eksplisit agar tetap terbaca jelas tanpa bergantung pada warna saja."
          >
            <div data-sx="space-y-5">
              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Badge Soft & Solid
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <Badge variant="neutral">Netral</Badge>
                  <Badge variant="primary">Utama</Badge>
                  <Badge variant="secondary">Sekunder</Badge>
                  <Badge variant="info">Info</Badge>
                  <Badge variant="success">Selesai</Badge>
                  <Badge variant="warning">Menunggu</Badge>
                  <Badge variant="error">Dibatalkan</Badge>
                  <Badge variant="primary" soft={false}>
                    Solid Primary
                  </Badge>
                  <Badge variant="success" soft={false}>
                    Solid Success
                  </Badge>
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  StockBadge (Aman, Menipis, Habis)
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <StockBadge stock={28} lowStockThreshold={5} />
                  <StockBadge stock={4} lowStockThreshold={5} />
                  <StockBadge stock={0} lowStockThreshold={5} />
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  SyncStatusBadge (Online & Offline)
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_3)}>
                  <SyncStatusBadge
                    isOnline={true}
                    pendingCount={0}
                    lastSyncedAt="2026-12-24T08:15:00.000Z"
                  />
                  <SyncStatusBadge
                    isOnline={false}
                    pendingCount={3}
                    lastSyncedAt="2026-12-24T07:45:00.000Z"
                    onClick={() =>
                      showToast('Contoh klik SyncStatusBadge: 3 transaksi menunggu sinkronisasi.', 'warning')
                    }
                  />
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {visibleIds.has('alert-card') && (
        <div id="alert-card" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Alert, Card, StatCard & PageHeader"
            subtitle="Pola kepala halaman standar, kartu ringkasan KPI terpadu, dan banner umpan balik untuk status offline, peringatan stok, dan galat."
          >
            <div data-sx="space-y-4">
              <div {...stylex.props(u.rounded_lg, u.border_default, u.bg_base_200_40, u.p_4)}>
                <PageHeader
                  title="Contoh Kepala Halaman"
                  description="Menampilkan judul utama dengan text-balance, deskripsi ringkas, dan maksimal 1–2 aksi di kanan."
                  actions={
                    <>
                      <Button size="sm" variant="outline">
                        Ekspor CSV
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                      >
                        Tambah Produk
                      </Button>
                    </>
                  }
                />
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  StatCard (Ringkasan KPI Terpadu)
                </p>
                <div
                  {...stylex.props(
                    u.grid,
                    u.grid_cols_2,
                    u.lg_grid_cols_4,
                    u.gap_3,
                    u.combo_grid_cols_2_lg_grid_cols_4,
                  )}
                >
                  <StatCard
                    label="Penjualan Bersih"
                    size="hero"
                    value={<MoneyText variant="large" amount={1485000} />}
                    sublabel="Kotor: Rp1.520.000"
                  />
                  <StatCard
                    label="Estimasi Nilai Tukar"
                    tone="primary"
                    value={<MoneyText amount={245000} />}
                    sublabel="Tarif 1 poin = Rp100"
                    action={
                      <GuideButton
                        label="Info contoh StatCard"
                        title="Slot Aksi pada StatCard"
                        description="StatCard menyediakan slot aksi sudut kanan atas untuk GuideButton atau informasi tambahan."
                        items={['Seluruh angka memakai font tabular agar kolom sejajar rapi.']}
                      />
                    }
                  />
                  <StatCard
                    label="Stok Menipis"
                    tone="warning"
                    value="4 produk"
                    sublabel="Perlu segera restok"
                  />
                  <StatCard
                    label="Transaksi Tersinkron"
                    tone="success"
                    value="128"
                    sublabel="0 menunggu sinkronisasi"
                  />
                </div>
              </div>

              <div data-sx="space-y-2.5">
                <Alert variant="info" title="Informasi Sinkronisasi">
                  Perubahan katalog disimpan langsung di perangkat dan akan tersinkronisasi otomatis.
                </Alert>
                <Alert variant="success" title="Pembukuan Seimbang">
                  Total aset sama dengan total kewajiban dan ekuitas pada periode berjalan.
                </Alert>
                <Alert
                  variant="warning"
                  title="Mode Offline Aktif"
                  action={
                    <Button size="xs" variant="outline" onClick={() => showToast('Mencoba cek koneksi...', 'info')}>
                      Cek Ulang
                    </Button>
                  }
                >
                  Kasir tetap dapat melayani transaksi secara normal tanpa koneksi internet.
                </Alert>
                <Alert variant="error" title="Gagal Memuat Data">
                  Periksa ruang penyimpanan browser lalu muat ulang halaman jika masalah berlanjut.
                </Alert>
              </div>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
