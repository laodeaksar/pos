import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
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
import { u } from '@/styles/utilities';

/**
 * Pratinjau tutup buku tahunan di Akuntansi Lengkap: snapshot Neraca
 * per 31 Desember dan saldo awal 1 Januari berikutnya, lengkap dengan
 * jumlah jurnal sumber tiap akun. Periode hanya dikunci setelah Admin
 * menyetujui pratinjau ini; saldo awal tidak dijurnal ulang agar tidak
 * dobel dan jurnal lama tidak diubah.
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

  const preview = useMemo(
    () => buildYearEndClosingPreview(entries, year),
    [entries, year],
  );
  const lockedThrough = useLiveQuery(async () => {
    const settings = await db.settings.get('default');
    return settings?.accounting_locked_through ?? null;
  }, []);
  const alreadyLocked = Boolean(
    lockedThrough && lockedThrough >= preview.closingDateKey,
  );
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
      await approveYearEndClosing(
        { year, actor_role: user?.role, actor_id: user?.id },
        db,
      );
      showToast(
        `Tutup buku ${year} disetujui. Periode s.d. 31 Desember ${year} terkunci.`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menyetujui tutup buku.',
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-sx="space-y-4">
      {alreadyLocked && (
        <Alert variant="success" title={`Periode ${year} sudah dikunci`}>
          Tutup buku {year} sudah disetujui. Jurnal manual bertanggal s.d. 31
          Desember {year} ditolak; koreksi dicatat di periode berjalan.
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
          {formatNumberId(cogsCompleteness.periodProductCount)} produk
          terjual/direfund pada {year} tanpa harga beli, jadi periode belum
          dapat dikunci. Lengkapi harga belinya terlebih dahulu, baru setujui
          tutup buku — mengisi harga beli setelah terkunci akan menggeser
          snapshot yang sudah disetujui.
        </Alert>
      )}
      {!preview.balanced && (
        <Alert variant="error" title="Snapshot belum seimbang">
          Total aset dan kewajiban + ekuitas berbeda sebesar{' '}
          <MoneyText amount={Math.abs(preview.balanceSheet.difference)} />.
          Periksa jurnal saldo awal dan data yang belum tersinkron sebelum
          mengunci periode.
        </Alert>
      )}

      <Card
        title={`Snapshot Neraca 31 Desember ${year}`}
        subtitle="Saldo akhir tiap akun beserta jumlah jurnal sumbernya s.d. tanggal tersebut."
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
        <div data-sx="divide-y divide-base-300">
          {visibleRows.map((row) => (
            <div
              key={row.account.code}
              {...stylex.props(
                u.list_item_py_2_5_flush,
                u.flex_between,
                u.flex_wrap,
                u.gap_3,
              )}
            >
              <div {...stylex.props(u.min_w_0)}>
                <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                  {row.account.number} · {row.account.label}
                </p>
                <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
                  Dari {formatNumberId(row.sourceEntryCount)} jurnal sumber
                </p>
              </div>
              <div {...stylex.props(u.text_right)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  Akhir {year}
                </p>
                <MoneyText
                  amount={row.closingBalance}
                  className={[u.text_sm, u.font_semibold]}
                />
              </div>
              <div {...stylex.props(u.text_right)}>
                <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                  Awal {year + 1}
                </p>
                <MoneyText
                  amount={row.openingBalance}
                  className={[u.text_sm, u.font_semibold]}
                />
              </div>
            </div>
          ))}
          <div
            {...stylex.props(
              u.list_item_py_2_5_flush,
              u.flex_between,
              u.flex_wrap,
              u.gap_3,
            )}
          >
            <div {...stylex.props(u.min_w_0)}>
              <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                Laba Ditahan
              </p>
              <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_65)}>
                Laba/rugi kumulatif s.d. 31 Desember {year}
              </p>
            </div>
            <div {...stylex.props(u.text_right)}>
              <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
                Awal {year + 1}
              </p>
              <MoneyText
                amount={preview.retainedEarnings}
                className={[u.text_sm, u.font_semibold]}
              />
            </div>
          </div>
        </div>
        <p {...stylex.props(u.mt_3, u.text_xs, u.text_base_content_65)}>
          Saldo awal {year + 1}: total debit{' '}
          <MoneyText amount={preview.totalOpeningDebit} /> · total kredit{' '}
          <MoneyText amount={preview.totalOpeningCredit} />. Saldo awal
          diteruskan dari saldo kumulatif jurnal lama, tidak dijurnal ulang,
          jadi tidak ada hitung dobel.
        </p>
        {!alreadyLocked &&
          (isAdmin ? (
            <div {...stylex.props(u.mt_4)}>
              <Button
                type="button"
                variant="primary"
                disabled={!preview.balanced || cogsCompleteness.periodIncomplete || submitting}
                loading={submitting}
                onClick={() => void handleApprove()}
              >
                Setujui &amp; Kunci Periode {year}
              </Button>
            </div>
          ) : (
            <p {...stylex.props(u.mt_4, u.text_xs, u.text_base_content_65)}>
              Persetujuan tutup buku hanya oleh Admin.
            </p>
          ))}
      </Card>
    </div>
  );
}
