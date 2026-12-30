import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Scale } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  GuideButton,
  MoneyText,
  useConfirm,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  buildYearEndClosingPreview,
  type AccountingJournalEntry,
  type CogsCompleteness,
} from '@/lib/accounting';
import { getPosDatabase } from '@/lib/db/database';
import { approveYearEndClosing } from '@/lib/db/journal.repo';
import { formatNumberId } from '@/lib/format';
import { yearEndClosingStyles as styles } from '@/styles/controls';
import { u } from '@/styles/utilities';
import { createYearEndClosingColumns } from './accounting.columns';

function ClosingSummaryRow({
  label,
  amount,
  strong = false,
}: {
  label: string;
  amount: number;
  strong?: boolean;
}) {
  return (
    <div {...stylex.props(u.list_item_py_2_5_flush, u.flex_between, u.gap_3)}>
      <span
        {...stylex.props(
          u.text_sm,
          strong ? u.font_semibold : u.font_medium,
          strong ? u.text_base_content : u.text_base_content_80,
        )}
      >
        {label}
      </span>
      <MoneyText
        amount={amount}
        className={[u.text_sm, strong ? u.font_bold : u.font_semibold, u.text_base_content]}
      />
    </div>
  );
}

/**
 * Pratinjau tutup buku tahunan di Akuntansi Lengkap: kartu ringkasan dan
 * tabel snapshot Neraca per 31 Desember serta saldo awal 1 Januari berikutnya.
 * Periode hanya dikunci setelah Admin menyetujui pratinjau ini; saldo awal
 * tidak dijurnal ulang agar tidak dobel dan jurnal lama tidak diubah.
 */
export function YearEndClosingCard({
  entries,
  year,
  cogsCompleteness,
  onOpenCogsModal,
}: {
  entries: AccountingJournalEntry[];
  year: number;
  cogsCompleteness: CogsCompleteness;
  onOpenCogsModal?: () => void;
}) {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => buildYearEndClosingPreview(entries, year), [entries, year]);
  const closingColumns = useMemo(() => createYearEndClosingColumns(year), [year]);
  const lockedThrough = useLiveQuery(async () => {
    const settings = await db.settings.get('default');
    return settings?.accounting_locked_through ?? null;
  }, []);
  const alreadyLocked = Boolean(lockedThrough && lockedThrough >= preview.closingDateKey);
  const visibleRows = preview.rows.filter(
    (row) => row.closingBalance !== 0 || row.openingBalance !== 0,
  );

  const handleApprove = async () => {
    const ok = await confirm({
      title: `Kunci periode ${year}?`,
      message: `Snapshot Neraca per 31 Desember ${year} dan saldo awal ${year + 1} di pratinjau ini akan disetujui. Setelah dikunci, jurnal manual bertanggal s.d. 31 Desember ${year} tidak dapat dicatat lagi; koreksi dicatat di periode berjalan. Jurnal lama tidak diubah.`,
      confirmLabel: 'Setujui & Kunci Periode',
      cancelLabel: 'Kembali',
    });
    if (!ok) return;
    setSubmitting(true);
    try {
      await approveYearEndClosing({ year, actor_role: user?.role, actor_id: user?.id }, db);
      showToast(
        `Tutup buku ${year} disetujui. Periode s.d. 31 Desember ${year} terkunci.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyetujui tutup buku.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-sx="space-y-4">
      {alreadyLocked && (
        <Alert variant="success" title={`Periode ${year} sudah dikunci`}>
          Tutup buku {year} sudah disetujui. Jurnal manual bertanggal s.d. 31 Desember {year}{' '}
          ditolak; koreksi dicatat di periode berjalan.
        </Alert>
      )}
      {!alreadyLocked && cogsCompleteness.periodIncomplete && (
        <Alert
          variant="warning"
          title={`HPP ${year} belum lengkap`}
          action={
            onOpenCogsModal ? (
              <Button type="button" size="xs" variant="primary" onClick={onOpenCogsModal}>
                {isAdmin
                  ? `Lengkapi HPP ${year} (${formatNumberId(cogsCompleteness.periodProductCount)})`
                  : `Lihat Daftar (${formatNumberId(cogsCompleteness.periodProductCount)})`}
              </Button>
            ) : undefined
          }
        >
          {formatNumberId(cogsCompleteness.periodUnavailableQuantity)} item dari{' '}
          {formatNumberId(cogsCompleteness.periodProductCount)} produk terjual/direfund pada {year}{' '}
          tanpa harga beli, jadi periode belum dapat dikunci. Lengkapi harga belinya terlebih
          dahulu, baru setujui tutup buku — mengisi harga beli setelah terkunci akan menggeser
          snapshot yang sudah disetujui.
        </Alert>
      )}
      {!preview.balanced && (
        <Alert variant="error" title="Snapshot belum seimbang">
          Total aset dan kewajiban + ekuitas berbeda sebesar{' '}
          <MoneyText amount={Math.abs(preview.balanceSheet.difference)} />. Periksa jurnal saldo
          awal dan data yang belum tersinkron sebelum mengunci periode.
        </Alert>
      )}

      {/* Strip 4 kartu ringkasan Tutup Buku */}
      <div {...stylex.props(styles.kpiGrid)}>
        <div {...stylex.props(styles.kpiCard)}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Status Periode {year}</p>
          <div {...stylex.props(u.mt_0_5)}>
            <Badge variant={alreadyLocked ? 'success' : 'warning'} size="sm">
              {alreadyLocked ? 'Terkunci' : 'Belum Dikunci'}
            </Badge>
          </div>
          <p {...stylex.props(u.text_xs, u.text_base_content_60)}>s.d. 31 Des {year}</p>
        </div>

        <div {...stylex.props(styles.kpiCard)}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Laba Ditahan</p>
          <MoneyText
            amount={preview.retainedEarnings}
            className={[u.text_base, u.font_bold, u.text_base_content]}
          />
          <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Kumulatif s.d. 31 Des {year}</p>
        </div>

        <div {...stylex.props(styles.kpiCard)}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Total Debit Awal {year + 1}</p>
          <MoneyText
            amount={preview.totalOpeningDebit}
            className={[u.text_base, u.font_bold, u.text_base_content]}
          />
          <p {...stylex.props(u.text_xs, u.text_base_content_60)}>Saldo pembuka 1 Jan {year + 1}</p>
        </div>

        <div {...stylex.props(styles.kpiCard)}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65)}>Total Kredit Awal {year + 1}</p>
          <MoneyText
            amount={preview.totalOpeningCredit}
            className={[u.text_base, u.font_bold, u.text_base_content]}
          />
          <p
            {...stylex.props(
              u.text_xs,
              preview.balanced ? u.text_success : u.text_error,
              u.font_medium,
            )}
          >
            {preview.balanced ? 'Seimbang dengan debit' : 'Belum seimbang'}
          </p>
        </div>
      </div>

      <Card
        title={`Snapshot Neraca 31 Desember ${year}`}
        subtitle="Saldo akhir tiap akun dan saldo awal penerusan 1 Januari tahun berikutnya."
        actions={
          <div {...stylex.props(u.flex_center_y, u.gap_2)}>
            <GuideButton
              size="xs"
              title={`Panduan Tutup Buku ${year}`}
              description={`Ringkasan cara kerja pratinjau tutup buku ${year} dan saldo awal ${year + 1}.`}
              items={[
                `Periksa snapshot Neraca per 31 Desember ${year} dan saldo awal 1 Januari ${year + 1} sebelum menyetujui.`,
                'Periode belum dikunci dan saldo awal belum ditetapkan sampai Admin menekan tombol Setujui & Kunci Periode.',
                'Akun pendapatan dan beban mulai lagi dari 0 pada tahun berikutnya, sedangkan laba/rugi kumulatif menjadi laba ditahan.',
                'Saldo awal diteruskan dari saldo kumulatif jurnal lama (tidak dijurnal ulang), sehingga tidak ada pencatatan ganda.',
              ]}
            />
            <Badge variant={preview.balanced ? 'success' : 'error'} size="sm">
              {preview.balanced ? 'Seimbang' : 'Tidak seimbang'}
            </Badge>
          </div>
        }
      >
        <DataTable
          caption={`Snapshot neraca tutup buku tahun ${year}`}
          rows={visibleRows}
          rowKey={(row) => row.account.code}
          columns={closingColumns}
          emptyState={
            <EmptyState
              icon={<Scale {...stylex.props(u.size_6)} aria-hidden="true" />}
              title={`Belum ada saldo akun pada ${year}`}
              description="Saldo akun akan tampil otomatis setelah ada transaksi, pembelian, atau jurnal manual pada tahun ini."
            />
          }
        />

        <div {...stylex.props(styles.summaryBox)} data-sx="divide-y divide-base-300">
          <ClosingSummaryRow
            label={`Laba Ditahan (Awal ${year + 1})`}
            amount={preview.retainedEarnings}
          />
          <ClosingSummaryRow
            label={`Total Debit Awal ${year + 1}`}
            amount={preview.totalOpeningDebit}
            strong
          />
          <ClosingSummaryRow
            label={`Total Kredit Awal ${year + 1}`}
            amount={preview.totalOpeningCredit}
            strong
          />
        </div>

        <div {...stylex.props(styles.footerBar)}>
          <p {...stylex.props(u.text_xs, u.text_base_content_65, styles.footerNote)}>
            Saldo awal {year + 1} diteruskan dari saldo kumulatif jurnal lama tanpa dijurnal ulang,
            sehingga tidak ada pencatatan ganda.
          </p>

          {alreadyLocked ? (
            <Badge variant="success" size="sm">
              Periode {year} Terkunci
            </Badge>
          ) : isAdmin ? (
            <Button
              type="button"
              variant="primary"
              disabled={!preview.balanced || cogsCompleteness.periodIncomplete || submitting}
              loading={submitting}
              onClick={() => void handleApprove()}
            >
              Setujui &amp; Kunci Periode {year}
            </Button>
          ) : (
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Persetujuan tutup buku hanya oleh Admin.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
