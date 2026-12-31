import * as stylex from '@stylexjs/stylex';
import { revalidateLogic, useForm, useSelector } from '@tanstack/react-form';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button, PasswordInput, useToast } from '@/components/ui';
import { encryptBackupJson } from '@/lib/backup-crypto';
import { exportLocalBackup } from '@/lib/db/backup.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { UserRole } from '@/lib/db/schema';
import { getFieldError } from '@/lib/form';
import { MIN_BACKUP_PASSWORD_LENGTH } from '@/lib/password-strength';
import { u } from '@/styles/utilities';
import { recordBackupCompleted } from './backup-reminder';
import { backupDownloadFormSchema, type BackupDownloadFormValues } from './schemas';

const emptyDownloadFormValues: BackupDownloadFormValues = {
  password: '',
  confirmPassword: '',
};

export interface BackupDownloadCardProps {
  actorRole?: UserRole;
  onBackupCompleted?: (iso: string) => void;
}

export function BackupDownloadCard({ actorRole, onBackupCompleted }: BackupDownloadCardProps) {
  const { showToast } = useToast();
  const db = getPosDatabase();
  const [downloadFormKey, setDownloadFormKey] = useState(0);

  const downloadForm = useForm({
    defaultValues: emptyDownloadFormValues,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: backupDownloadFormSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        const exported = await exportLocalBackup({ actorRole }, db);
        const encrypted = await encryptBackupJson(exported.jsonString, value.password);
        const blob = new Blob([encrypted], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = exported.filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);

        const completedAt = recordBackupCompleted();
        onBackupCompleted?.(completedAt);
        downloadForm.reset(emptyDownloadFormValues);
        setDownloadFormKey((prev) => prev + 1);
        showToast(
          `Cadangan terenkripsi berhasil diunduh (${exported.summary.productsCount} produk, ${exported.summary.transactionsCount} transaksi). Simpan kata sandinya terpisah dari file.`,
          'success',
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal membuat file cadangan lokal.',
          'error',
        );
      }
    },
  });

  const exporting = useSelector(downloadForm.store, (state) => state.isSubmitting);

  return (
    <form
      key={downloadFormKey}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void downloadForm.handleSubmit();
      }}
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
              u.bg_primary_10,
              u.text_primary,
              u.flex_center,
              u.shrink_0,
            )}
          >
            <Download {...stylex.props(u.size_5)} aria-hidden="true" />
          </div>
          <div {...stylex.props(u.min_w_0)}>
            <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
              Unduh Cadangan Lokal
            </h2>
            <p {...stylex.props(u.text_xs, u.text_base_content_65)}>
              Buat kata sandi untuk mengenkripsi file cadangan perangkat ini.
            </p>
          </div>
        </div>

        <div data-sx="space-y-3">
          <downloadForm.Field name="password">
            {(field) => (
              <PasswordInput
                label="Kata Sandi Cadangan"
                required
                strengthMeter
                minLength={MIN_BACKUP_PASSWORD_LENGTH}
                validatorHint={`Kata sandi cadangan minimal ${MIN_BACKUP_PASSWORD_LENGTH} karakter.`}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                helperText="Wajib diingat untuk membuka cadangan ini nanti."
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </downloadForm.Field>

          <downloadForm.Field name="confirmPassword">
            {(field) => (
              <PasswordInput
                label="Ulangi Kata Sandi Cadangan"
                required
                validatorHint="Ulangi kata sandi cadangan yang sama."
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                autoComplete="new-password"
                placeholder="Ketik ulang kata sandi"
                error={getFieldError(field.state.meta.errors)}
              />
            )}
          </downloadForm.Field>
        </div>
      </div>

      <div {...stylex.props(u.pt_3, u.border_t_default)}>
        <Button
          type="submit"
          variant="primary"
          fullWidth
          loading={exporting}
          leftIcon={<Download {...stylex.props(u.size_4)} aria-hidden="true" />}
        >
          Unduh Cadangan Terenkripsi (.json)
        </Button>
      </div>
    </form>
  );
}
