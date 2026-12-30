import * as stylex from '@stylexjs/stylex';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useRef, useState, type ChangeEvent } from 'react';
import { FileJson, ShieldAlert, Upload } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  PasswordInput,
  useConfirm,
  useToast,
} from '@/components/ui';
import {
  decryptBackupJson,
  parseEncryptedBackupEnvelope,
  type EncryptedBackupEnvelope,
} from '@/lib/backup-crypto';
import { restoreLocalBackup, type BackupRestoreResult } from '@/lib/db/backup.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { UserRole } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { formatDateTimeId, formatNumberId } from '@/lib/format';
import { backupRestoreStyles as styles } from '@/styles/controls';
import { u } from '@/styles/utilities';
import {
  MAX_BACKUP_FILE_BYTES,
  parseAndValidateBackupJson,
  type BackupPayload,
  type BackupPreviewSummary,
} from './backup.schema';
import { backupDecryptFormSchema, type BackupDecryptFormValues } from './schemas';

interface ParsedCandidate {
  filename: string;
  payload: BackupPayload;
  summary: BackupPreviewSummary;
}

const emptyDecryptFormValues: BackupDecryptFormValues = {
  password: '',
};

export interface BackupRestoreCardProps {
  actorId?: string;
  actorRole?: UserRole;
  onRestoreComplete: (result: BackupRestoreResult) => void;
  onSelectNewFile: () => void;
}

export function BackupRestoreCard({
  actorId,
  actorRole,
  onRestoreComplete,
  onSelectNewFile,
}: BackupRestoreCardProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const db = getPosDatabase();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [restoring, setRestoring] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<ParsedCandidate | null>(null);
  const [decryptFormKey, setDecryptFormKey] = useState(0);
  const [encryptedCandidate, setEncryptedCandidate] = useState<{
    filename: string;
    envelope: EncryptedBackupEnvelope;
  } | null>(null);

  const decryptForm = useForm({
    defaultValues: emptyDecryptFormValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: backupDecryptFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (!encryptedCandidate) return;
      setDecryptError(null);
      setParseError(null);
      try {
        const plain = await decryptBackupJson(encryptedCandidate.envelope, value.password);
        const validated = parseAndValidateBackupJson(plain);
        if (!validated.ok) {
          setParseError(validated.message);
          return;
        }
        setCandidate({
          filename: encryptedCandidate.filename,
          payload: validated.payload,
          summary: validated.summary,
        });
        setEncryptedCandidate(null);
        decryptForm.reset(emptyDecryptFormValues);
        setDecryptFormKey((prev) => prev + 1);
      } catch (err) {
        setDecryptError(
          err instanceof Error ? err.message : 'Gagal membuka cadangan terenkripsi.',
        );
      }
    },
  });

  const decrypting = useSelector(decryptForm.store, (state) => state.isSubmitting);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setParseError(null);
    setDecryptError(null);
    setCandidate(null);
    setEncryptedCandidate(null);
    onSelectNewFile();

    if (!file) return;

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setParseError('Ukuran file melebihi batas maksimum 25 MB.');
      event.target.value = '';
      return;
    }

    try {
      const text = await file.text();
      const envelope = parseEncryptedBackupEnvelope(text);
      if (envelope) {
        setEncryptedCandidate({ filename: file.name, envelope });
        decryptForm.reset(emptyDecryptFormValues);
        setDecryptFormKey((prev) => prev + 1);
        return;
      }
      const validated = parseAndValidateBackupJson(text);
      if (!validated.ok) {
        setParseError(validated.message);
        event.target.value = '';
        return;
      }

      setCandidate({
        filename: file.name,
        payload: validated.payload,
        summary: validated.summary,
      });
    } catch {
      setParseError('File cadangan gagal dibaca. Pastikan file JSON tidak rusak.');
    } finally {
      event.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!candidate) return;

    const accepted = await confirm({
      title: 'Pulihkan Data dari File Cadangan?',
      message: `Data lokal saat ini (produk, kategori, stok, transaksi, pengaturan, dan data menunggu sinkronisasi) akan diganti dengan cadangan "${candidate.summary.storeName}" (${candidate.summary.productsCount} produk, ${candidate.summary.transactionsCount} transaksi, dibuat ${formatDateTimeId(candidate.summary.exportedAt)}). Akun dan PIN perangkat tetap aman.`,
      confirmLabel: 'Pulihkan',
      cancelLabel: 'Batal',
      confirmVariant: 'error',
    });

    if (!accepted) return;

    setRestoring(true);
    try {
      const result = await restoreLocalBackup(
        {
          payload: candidate.payload,
          actorId,
          actorRole,
          sourceFilename: candidate.filename,
        },
        db,
      );
      onRestoreComplete(result);
      setCandidate(null);
      setParseError(null);
      showToast('Data toko berhasil dipulihkan dari file cadangan.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Pemulihan gagal. Data lama tetap aman.',
        'error',
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <section
      {...stylex.props(
        u.rounded_box,
        u.border_default,
        u.bg_base_100,
        u.p_5,
        u.flex_col_box,
        u.justify_between,
        u.gap_4,
      )}
    >
      <div data-sx="space-y-4">
        <div {...stylex.props(u.flex_center_y, u.gap_2_5)}>
          <div
            {...stylex.props(
              u.size_10,
              u.rounded_xl,
              u.bg_warning_15,
              u.text_warning,
              u.flex_center,
              u.shrink_0,
            )}
          >
            <Upload {...stylex.props(u.size_5)} aria-hidden="true" />
          </div>
          <div {...stylex.props(u.min_w_0)}>
            <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
              Pulihkan dari Cadangan
            </h2>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              File divalidasi lebih dulu dan selalu meminta konfirmasi Admin sebelum menulis.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          {...stylex.props(u.hidden)}
          onChange={handleFileChange}
          aria-label="Pilih file cadangan JSON"
        />

        {parseError && (
          <Alert variant="error" title="File Cadangan Tidak Valid">
            {parseError}
          </Alert>
        )}

        {encryptedCandidate ? (
          <form
            key={decryptFormKey}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void decryptForm.handleSubmit();
            }}
            {...stylex.props(
              u.rounded_xl,
              u.border,
              u.border_warning_40,
              u.bg_warning_5,
              u.p_3_5,
            )}
            data-sx="space-y-3"
          >
            <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content, u.truncate)}>
              {encryptedCandidate.filename}
            </p>
            <p {...stylex.props(u.text_xs, u.text_base_content_70)}>
              File ini terenkripsi. Masukkan kata sandi cadangannya untuk memeriksa isi sebelum
              memulihkan.
            </p>
            <decryptForm.Field name="password">
              {(field) => (
                <PasswordInput
                  label="Kata Sandi Cadangan"
                  required
                  validatorHint="Masukkan kata sandi cadangan untuk membuka file."
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    if (decryptError) setDecryptError(null);
                    field.handleChange(event.target.value);
                  }}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi cadangan"
                  error={getFieldError(field.state.meta.errors) ?? decryptError ?? undefined}
                />
              )}
            </decryptForm.Field>
            <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.justify_end, u.gap_2)}>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEncryptedCandidate(null);
                  setDecryptError(null);
                  setParseError(null);
                  decryptForm.reset(emptyDecryptFormValues);
                  setDecryptFormKey((prev) => prev + 1);
                }}
                disabled={decrypting}
              >
                Batal
              </Button>
              <Button type="submit" size="sm" variant="primary" loading={decrypting}>
                Buka Cadangan
              </Button>
            </div>
          </form>
        ) : candidate ? (
          <div
            {...stylex.props(
              u.rounded_xl,
              u.border,
              u.border_warning_40,
              u.bg_warning_5,
              u.p_3_5,
            )}
            data-sx="space-y-2.5"
          >
            <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
              <div {...stylex.props(u.min_w_0)}>
                <p
                  {...stylex.props(
                    u.text_sm,
                    u.font_semibold,
                    u.text_base_content,
                    u.flex_center_y,
                    u.gap_1_5,
                    u.truncate,
                  )}
                >
                  <FileJson
                    {...stylex.props(u.size_4, u.text_warning, u.shrink_0)}
                    aria-hidden="true"
                  />
                  <span {...stylex.props(u.truncate)}>{candidate.filename}</span>
                </p>
                <p {...stylex.props(u.text_xs, u.text_base_content_70, u.mt_0_5)}>
                  Toko: <strong>{candidate.summary.storeName}</strong> · Dibuat{' '}
                  {formatDateTimeId(candidate.summary.exportedAt)}
                </p>
              </div>
              <Badge variant="info" size="xs">
                Skema v{candidate.summary.schemaVersion}
              </Badge>
            </div>

            <div {...stylex.props(u.grid, u.grid_cols_3, u.gap_2, u.text_xs)}>
              <div
                {...stylex.props(
                  u.rounded_md,
                  u.bg_base_100,
                  u.px_2_5,
                  u.py_1_5,
                  u.border_default,
                )}
              >
                <span {...stylex.props(u.text_base_content_60, u.block)}>Produk</span>
                <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                  {formatNumberId(candidate.summary.productsCount)}
                </strong>
              </div>
              <div
                {...stylex.props(
                  u.rounded_md,
                  u.bg_base_100,
                  u.px_2_5,
                  u.py_1_5,
                  u.border_default,
                )}
              >
                <span {...stylex.props(u.text_base_content_60, u.block)}>Transaksi</span>
                <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                  {formatNumberId(candidate.summary.transactionsCount)}
                </strong>
              </div>
              <div
                {...stylex.props(
                  u.rounded_md,
                  u.bg_base_100,
                  u.px_2_5,
                  u.py_1_5,
                  u.border_default,
                )}
              >
                <span {...stylex.props(u.text_base_content_60, u.block)}>Menunggu Sinkron</span>
                <strong {...stylex.props(u.font_money, u.tabular_nums)}>
                  {formatNumberId(candidate.summary.unsyncedOutboxCount)}
                </strong>
              </div>
            </div>

            <div
              {...stylex.props(u.flex_center_y, u.flex_wrap, u.justify_end, u.gap_2, u.pt_1)}
            >
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCandidate(null);
                  setParseError(null);
                }}
                disabled={restoring}
              >
                Batal
              </Button>
              <Button
                size="sm"
                variant="error"
                loading={restoring}
                leftIcon={<ShieldAlert {...stylex.props(u.size_4)} aria-hidden="true" />}
                onClick={handleConfirmRestore}
              >
                Pulihkan Sekarang
              </Button>
            </div>
          </div>
        ) : (
          <div data-sx="space-y-3">
            <button
              type="button"
              disabled={restoring}
              onClick={() => fileInputRef.current?.click()}
              {...stylex.props(styles.dropzoneBtn, u.focus_ring)}
            >
              <div
                {...stylex.props(
                  u.size_10,
                  u.rounded_xl,
                  u.bg_base_100,
                  u.border_default,
                  u.text_base_content_70,
                  u.flex_center,
                )}
              >
                <FileJson {...stylex.props(u.size_5)} aria-hidden="true" />
              </div>
              <div>
                <p {...stylex.props(u.text_sm, u.font_semibold, u.text_base_content)}>
                  Pilih file cadangan <code {...stylex.props(u.text_xs, u.font_mono)}>.json</code>
                </p>
                <p {...stylex.props(u.mt_0_5, u.text_xs, u.text_base_content_60)}>
                  Mendukung file terenkripsi maupun format lama · Maksimal 25 MB
                </p>
              </div>
            </button>

            <div {...stylex.props(styles.stepsGrid)}>
              <div {...stylex.props(styles.stepTile)}>
                <p {...stylex.props(u.font_semibold, u.text_base_content)}>1. Pilih File</p>
                <p {...stylex.props(u.text_base_content_65)}>Ambil berkas .json hasil unduhan.</p>
              </div>
              <div {...stylex.props(styles.stepTile)}>
                <p {...stylex.props(u.font_semibold, u.text_base_content)}>2. Buka Sandi</p>
                <p {...stylex.props(u.text_base_content_65)}>Periksa isi sebelum menulis.</p>
              </div>
              <div {...stylex.props(styles.stepTile)}>
                <p {...stylex.props(u.font_semibold, u.text_base_content)}>3. Konfirmasi</p>
                <p {...stylex.props(u.text_base_content_65)}>Akun &amp; PIN tetap aman.</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div {...stylex.props(u.pt_3, u.border_t_default)}>
        <Button
          variant="outline"
          fullWidth
          disabled={restoring}
          leftIcon={<Upload {...stylex.props(u.size_4)} aria-hidden="true" />}
          onClick={() => fileInputRef.current?.click()}
        >
          {candidate || encryptedCandidate
            ? 'Pilih File Cadangan Lain'
            : 'Pilih File Cadangan (.json)'}
        </Button>
      </div>
    </section>
  );
}
