import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import { Badge, Card, Toggle, useConfirm, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { updateFeatureFlag } from '@/lib/db/auth.repo';
import { getPosDatabase } from '@/lib/db/database';
import type { StoreSettingsRecord } from '@/lib/db/schema';
import {
  FEATURE_REGISTRY,
  isFeatureEnabled,
  type FeatureDefinition,
} from '@/lib/feature-flags';
import { u } from '@/styles/utilities';

const STATUS_LABEL: Record<FeatureDefinition['status'], string> = {
  planned: 'Belum tersedia',
  beta: 'Beta',
  stable: 'Stabil',
};

export function FeaturesTab({ settings }: { settings: StoreSettingsRecord | undefined }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const handleToggle = async (feature: FeatureDefinition, enabled: boolean) => {
    if (feature.status === 'planned') return;
    if (enabled && feature.status === 'beta') {
      const ok = await confirm({
        title: `Aktifkan ${feature.label}?`,
        description:
          'Fitur ini masih Beta. Data yang dibuat fitur ini tidak dihapus bila nanti dinonaktifkan.',
        confirmLabel: 'Aktifkan',
      });
      if (!ok) return;
    }
    setBusyKey(feature.key);
    try {
      await updateFeatureFlag(
        { key: feature.key, enabled, actorId: user?.id, actorRole: user?.role },
        getPosDatabase(),
      );
      showToast(
        `Fitur ${feature.label} ${enabled ? 'diaktifkan' : 'dinonaktifkan'}.`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengubah saklar fitur.',
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Card>
      <div data-sx="space-y-4">
        <div>
          <h2 {...stylex.props(u.text_base, u.font_bold, u.text_base_content)}>
            Fitur Tambahan
          </h2>
          <p {...stylex.props(u.mt_1, u.text_sm, u.text_base_content_70)}>
            Fitur tambahan yang mati secara bawaan. Hanya Admin yang dapat
            mengaktifkannya; selama mati, fitur tidak tampil dan tidak mengubah
            alur kasir maupun data yang sudah ada.
          </p>
        </div>

        <ul data-sx="divide-y divide-base-300">
          {FEATURE_REGISTRY.map((feature) => {
            const enabled = isFeatureEnabled(settings, feature.key);
            const unavailable = feature.status === 'planned';
            return (
              <li
                key={feature.key}
                {...stylex.props(
                  u.flex,
                  u.items_start,
                  u.justify_between,
                  u.gap_3,
                  u.px_1,
                  u.py_3,
                )}
              >
                <div {...stylex.props(u.min_w_0)}>
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_2)}>
                    <span {...stylex.props(u.font_semibold, u.text_sm, u.text_base_content)}>
                      {feature.label}
                    </span>
                    {feature.status !== 'stable' && (
                      <Badge variant={unavailable ? 'ghost' : 'info'} size="xs">
                        {STATUS_LABEL[feature.status]}
                      </Badge>
                    )}
                    {feature.requiresOnline && (
                      <Badge variant="warning" size="xs">
                        Butuh internet
                      </Badge>
                    )}
                  </div>
                  <p {...stylex.props(u.mt_1, u.text_xs, u.text_base_content_65)}>
                    {feature.description}
                  </p>
                </div>
                <label
                  {...stylex.props(u.flex_center, u.min_h_11, u.min_w_11, u.cursor_pointer, u.shrink_0)}
                >
                  <Toggle
                    aria-label={`${feature.label}: ${enabled ? 'aktif' : 'nonaktif'}`}
                    checked={enabled}
                    disabled={unavailable || busyKey === feature.key}
                    onChange={(e) => void handleToggle(feature, e.target.checked)}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
