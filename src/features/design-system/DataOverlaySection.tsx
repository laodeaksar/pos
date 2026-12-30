import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { Bell, Inbox, Layers, MessageSquareWarning, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  DataTable,
  DetailFooter,
  DetailSection,
  DetailSummaryGrid,
  DetailSummaryItem,
  EmptyState,
  FormModal,
  LoadingState,
  Modal,
  MoneyText,
  StockBadge,
  Tabs,
  TextInput,
  columnHelperFor,
  useConfirm,
  useToast,
  type ModalSize,
} from '@/components/ui';
import { designSystemStyles as styles } from '@/styles/controls/misc';
import { u } from '@/styles/utilities';
import { SAMPLE_TABLE_ROWS, type SampleCatalogRow } from './fixtures';

const rowHelper = columnHelperFor<SampleCatalogRow>();

export interface DataOverlaySectionProps {
  visibleIds: Set<string>;
}

export function DataOverlaySection({ visibleIds }: DataOverlaySectionProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState('semua');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalSize, setModalSize] = useState<ModalSize>('md');
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [draftError, setDraftError] = useState<string | undefined>(undefined);

  const filteredRows = useMemo(() => {
    if (activeTab === 'semua') return SAMPLE_TABLE_ROWS;
    if (activeTab === 'menipis') {
      return SAMPLE_TABLE_ROWS.filter((r) => r.stock <= r.lowStockThreshold);
    }
    return SAMPLE_TABLE_ROWS.filter((r) => r.syncStatus === 'pending');
  }, [activeTab]);

  const columns = useMemo(
    () =>
      rowHelper.columns([
        rowHelper.accessor('sku', {
          header: 'SKU',
          cell: (info) => (
            <span {...stylex.props(u.font_money, u.text_xs, u.text_base_content_70)}>
              {info.getValue()}
            </span>
          ),
        }),
        rowHelper.accessor('name', {
          header: 'Produk',
          cell: (info) => (
            <div>
              <p {...stylex.props(u.font_medium, u.text_base_content)}>{info.getValue()}</p>
              <p {...stylex.props(u.text_xs, u.text_base_content_60)}>
                {info.row.original.category}
              </p>
            </div>
          ),
        }),
        rowHelper.accessor('price', {
          header: 'Harga',
          meta: { align: 'right' },
          cell: (info) => (
            <MoneyText amount={info.getValue()} className={[u.font_semibold, u.text_base_content]} />
          ),
        }),
        rowHelper.accessor('stock', {
          header: 'Stok',
          cell: (info) => (
            <StockBadge
              stock={info.getValue()}
              lowStockThreshold={info.row.original.lowStockThreshold}
            />
          ),
        }),
        rowHelper.accessor('syncStatus', {
          header: 'Status',
          cell: (info) =>
            info.getValue() === 'synced' ? (
              <Badge variant="success">Tersinkron</Badge>
            ) : (
              <Badge variant="warning">Menunggu Sinkronisasi</Badge>
            ),
        }),
      ]),
    [],
  );

  const handleOpenConfirm = async (destructive: boolean) => {
    const ok = await confirm({
      title: destructive ? 'Hapus Data Contoh?' : 'Terapkan Perubahan?',
      message: (
        <p {...stylex.props(u.text_sm, u.text_base_content_80)}>
          {destructive
            ? 'Ini hanya simulasi dialog konfirmasi destruktif. Tidak ada data toko yang diubah.'
            : 'Dialog konfirmasi standar dapat dipanggil dari mana saja menggunakan hook useConfirm.'}
        </p>
      ),
      confirmLabel: destructive ? 'Ya, Hapus' : 'Lanjutkan',
      cancelLabel: 'Batal',
      confirmVariant: destructive ? 'error' : 'primary',
    });
    showToast(ok ? 'Pengguna memilih konfirmasi.' : 'Dialog dibatalkan.', ok ? 'success' : 'info');
  };

  const handleSubmitFormModal = () => {
    if (draftNote.trim().length < 3) {
      setDraftError('Catatan contoh minimal 3 karakter.');
      return;
    }
    setDraftError(undefined);
    setFormModalOpen(false);
    showToast(`FormModal dikirim: "${draftNote.trim()}"`, 'success');
    setDraftNote('');
  };

  return (
    <>
      {visibleIds.has('tabs-datatable') && (
        <div id="tabs-datatable" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Tabs, MoneyText & DataTable"
            subtitle="Filter tab terhubung langsung ke DataTable (TanStack Table v9) dengan sortir kolom, paginasi, serta kondisi kosong & memuat."
            className={[u.min_w_0, u.max_w_full]}
            bodyClassName={[u.min_w_0]}
          >
            <div data-sx="space-y-4">
              <Tabs
                ariaLabel="Filter contoh tabel"
                size="sm"
                value={activeTab}
                onChange={setActiveTab}
                items={[
                  { value: 'semua', label: 'Semua Produk', count: SAMPLE_TABLE_ROWS.length },
                  {
                    value: 'menipis',
                    label: 'Stok Menipis / Habis',
                    count: SAMPLE_TABLE_ROWS.filter((r) => r.stock <= r.lowStockThreshold).length,
                  },
                  {
                    value: 'pending',
                    label: 'Menunggu Sinkron',
                    count: SAMPLE_TABLE_ROWS.filter((r) => r.syncStatus === 'pending').length,
                  },
                ]}
              />

              <div {...stylex.props(u.min_w_0, u.max_w_full, u.overflow_x_auto)}>
                <DataTable
                  columns={columns}
                  rows={filteredRows}
                  rowKey={(row) => row.id}
                  pageSize={4}
                  resetPageKey={activeTab}
                  onRowClick={(row) => showToast(`Baris dipilih: ${row.name}`, 'info')}
                />
              </div>

              <div {...stylex.props(styles.twoColGrid)}>
                <EmptyState
                  icon={<Inbox {...stylex.props(u.size_6)} aria-hidden="true" />}
                  title="Belum ada transaksi hari ini"
                  description="Contoh EmptyState dengan ikon netral, penjelasan singkat, dan tombol aksi pemulihan."
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => showToast('Aksi EmptyState ditekan.', 'info')}
                    >
                      Muat Contoh
                    </Button>
                  }
                />
                <div
                  {...stylex.props(
                    u.rounded_box,
                    u.border_default,
                    u.bg_base_100,
                    u.flex_center,
                    u.p_4,
                  )}
                >
                  <LoadingState label="Menyiapkan data lokal perangkat..." />
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {visibleIds.has('overlay-feedback') && (
        <div id="overlay-feedback" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Modal, FormModal, Toast & Konfirmasi"
            subtitle="Semua pemicu di bawah membuka overlay produksi asli dengan kunci scroll dokumen dan penutupan Escape."
          >
            <div data-sx="space-y-5">
              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Modal & FormModal
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <Button
                    variant="outline"
                    leftIcon={<Layers {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={() => {
                      setModalSize('sm');
                      setModalOpen(true);
                    }}
                  >
                    Modal Kecil (sm)
                  </Button>
                  <Button
                    variant="outline"
                    leftIcon={<Layers {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={() => {
                      setModalSize('md');
                      setModalOpen(true);
                    }}
                  >
                    Modal Sedang (md)
                  </Button>
                  <Button
                    variant="outline"
                    leftIcon={<Layers {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={() => setDetailModalOpen(true)}
                  >
                    Modal Detail Standar
                  </Button>
                  <Button
                    variant="primary"
                    leftIcon={<Plus {...stylex.props(u.size_4)} aria-hidden="true" />}
                    onClick={() => {
                      setDraftError(undefined);
                      setFormModalOpen(true);
                    }}
                  >
                    Buka FormModal
                  </Button>
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Notifikasi Toast
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <Button
                    size="sm"
                    variant="success"
                    leftIcon={<Bell {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    onClick={() => showToast('Transaksi tersimpan lokal dengan aman.', 'success')}
                  >
                    Toast Sukses
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => showToast('Filter katalog berhasil diperbarui.', 'info')}
                  >
                    Toast Info
                  </Button>
                  <Button
                    size="sm"
                    variant="warning"
                    onClick={() => showToast('Stok tersisa 4 sak, segera lakukan restok.', 'warning')}
                  >
                    Toast Peringatan
                  </Button>
                  <Button
                    size="sm"
                    variant="error"
                    onClick={() => showToast('PIN tidak cocok. Sisa 2 percobaan.', 'error')}
                  >
                    Toast Galat
                  </Button>
                </div>
              </div>

              <div data-sx="space-y-2">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Dialog Konfirmasi (useConfirm)
                </p>
                <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleOpenConfirm(false)}
                  >
                    Konfirmasi Standar
                  </Button>
                  <Button
                    size="sm"
                    variant="error"
                    leftIcon={<MessageSquareWarning {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                    onClick={() => void handleOpenConfirm(true)}
                  >
                    Konfirmasi Destruktif
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title={`Contoh Modal (${modalSize})`}
            description="Menggunakan elemen <dialog> native dengan backdrop halus dan maksimal 2 tombol aksi di footer."
            size={modalSize}
            footer={
              <>
                <Button variant="ghost" onClick={() => setModalOpen(false)}>
                  Tutup
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setModalOpen(false);
                    showToast('Aksi utama modal dijalankan.', 'success');
                  }}
                >
                  Simpan Contoh
                </Button>
              </>
            }
          >
            <p {...stylex.props(u.text_sm, u.text_base_content_80, u.leading_relaxed)}>
              Modal ini secara otomatis mengunci guliran latar belakang halaman dan mengembalikan
              fokus saat ditutup melalui tombol silang, klik backdrop, atau tombol Escape.
            </p>
          </Modal>

          <FormModal
            open={formModalOpen}
            onClose={() => setFormModalOpen(false)}
            onSubmit={handleSubmitFormModal}
            title="Contoh FormModal"
            description="Membungkus isi modal dalam <form> otomatis dengan tombol Batal dan Simpan."
            submitLabel="Simpan Catatan"
          >
            <TextInput
              label="Catatan Demo"
              required
              placeholder="Mis. Stok masuk dari supplier pagi ini"
              value={draftNote}
              onChange={(e) => {
                setDraftNote(e.target.value);
                setDraftError(undefined);
              }}
              error={draftError}
            />
          </FormModal>

          <Modal
            open={detailModalOpen}
            onClose={() => setDetailModalOpen(false)}
            title="Contoh Modal Detail"
            description="Anatomi standar: pita ringkasan atas, daftar bersekat rapi, dan aksi bawah."
            size="lg"
            footer={
              <DetailFooter
                left={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => showToast('Aksi sekunder dijalankan.', 'info')}
                  >
                    Ubah
                  </Button>
                }
                right={
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setDetailModalOpen(false);
                        showToast('Aksi utama detail dijalankan.', 'success');
                      }}
                    >
                      Aksi Utama
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDetailModalOpen(false)}>
                      Tutup
                    </Button>
                  </>
                }
              />
            }
          >
            <div data-sx="space-y-4">
              <DetailSummaryGrid columns={3}>
                <DetailSummaryItem
                  label="Total"
                  value={<MoneyText amount={250000} />}
                  sublabel="2 item"
                />
                <DetailSummaryItem
                  label="Sudah Dibayar"
                  tone="success"
                  value={<MoneyText amount={150000} />}
                />
                <DetailSummaryItem
                  label="Sisa"
                  tone="warning"
                  fullSpanOnMobile
                  badge={
                    <Badge variant="warning" size="xs">
                      Sebagian
                    </Badge>
                  }
                  value={<MoneyText amount={100000} />}
                />
              </DetailSummaryGrid>

              <DetailSection title="Daftar Contoh Item" count={2}>
                <div {...stylex.props(u.flex_between, u.gap_3, u.px_3_5, u.py_2_5, u.text_sm)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <p {...stylex.props(u.font_medium, u.text_base_content)}>Beras Ramos 5 kg</p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                      BRS-05 · 2 × <MoneyText amount={75000} />
                    </p>
                  </div>
                  <MoneyText amount={150000} className={[u.font_semibold, u.shrink_0]} />
                </div>
                <div {...stylex.props(u.flex_between, u.gap_3, u.px_3_5, u.py_2_5, u.text_sm)}>
                  <div {...stylex.props(u.min_w_0)}>
                    <p {...stylex.props(u.font_medium, u.text_base_content)}>Minyak Goreng 2 L</p>
                    <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                      MYK-02 · 3 × <MoneyText amount={33333} />
                    </p>
                  </div>
                  <MoneyText amount={100000} className={[u.font_semibold, u.shrink_0]} />
                </div>
              </DetailSection>
            </div>
          </Modal>
        </div>
      )}
    </>
  );
}
