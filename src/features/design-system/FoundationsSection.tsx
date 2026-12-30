import * as stylex from '@stylexjs/stylex';
import { Copy } from 'lucide-react';
import { Card, IconButton, MoneyText, useToast } from '@/components/ui';
import { designSystemStyles as styles } from '@/styles/controls/misc';
import { u } from '@/styles/utilities';

const COLOR_TOKENS = [
  { name: 'colors.base100', role: 'Permukaan kartu & panel', swatch: styles.swatchBase100 },
  { name: 'colors.base200', role: 'Kanvas latar utama', swatch: styles.swatchBase200 },
  { name: 'colors.base300', role: 'Border rambut 1px & divider', swatch: styles.swatchBase300 },
  { name: 'colors.baseContent', role: 'Teks utama kontras tinggi', swatch: styles.swatchBaseContent },
  { name: 'colors.primary', role: 'Aksi utama & status aktif', swatch: styles.swatchPrimary },
  { name: 'colors.secondary', role: 'Aksi & teks sekunder', swatch: styles.swatchSecondary },
  { name: 'colors.accent', role: 'Sorotan aksen pendukung', swatch: styles.swatchAccent },
  { name: 'colors.neutral', role: 'Permukaan netral pekat', swatch: styles.swatchNeutral },
  { name: 'colors.info', role: 'Informasi & panduan', swatch: styles.swatchInfo },
  { name: 'colors.success', role: 'Berhasil, lunas, stok aman', swatch: styles.swatchSuccess },
  { name: 'colors.warning', role: 'Offline, antrean, stok menipis', swatch: styles.swatchWarning },
  { name: 'colors.error', role: 'Gagal, hapus, stok habis', swatch: styles.swatchError },
] as const;

export interface FoundationsSectionProps {
  visibleIds: Set<string>;
}

export function FoundationsSection({ visibleIds }: FoundationsSectionProps) {
  const { showToast } = useToast();

  const handleCopyToken = (tokenName: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(tokenName).catch(() => {});
    }
    showToast(`Nama token ${tokenName} disalin.`, 'info');
  };

  return (
    <>
      {visibleIds.has('warna') && (
        <div id="warna" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Token Warna"
            subtitle="Didefinisikan lewat StyleX light-dark(oklch) sehingga kontras otomatis terjaga di mode terang dan gelap."
          >
            <div {...stylex.props(styles.swatchGrid)}>
              {COLOR_TOKENS.map((token) => (
                <div
                  key={token.name}
                  {...stylex.props(
                    u.rounded_lg,
                    u.border_default,
                    u.bg_base_100,
                    u.p_3,
                    u.flex_col_box,
                    u.gap_2,
                  )}
                >
                  <div {...stylex.props(styles.swatchBox, token.swatch)} aria-hidden="true" />
                  <div {...stylex.props(u.flex, u.items_start, u.justify_between, u.gap_2)}>
                    <div {...stylex.props(u.min_w_0)}>
                      <p
                        {...stylex.props(
                          u.text_xs,
                          u.font_semibold,
                          u.font_money,
                          u.text_base_content,
                          u.truncate,
                        )}
                      >
                        {token.name}
                      </p>
                      <p {...stylex.props(u.text_xs, u.text_base_content_65, u.mt_0_5)}>
                        {token.role}
                      </p>
                    </div>
                    <IconButton
                      size="xs"
                      variant="ghost"
                      label={`Salin ${token.name}`}
                      icon={<Copy {...stylex.props(u.size_3_5)} aria-hidden="true" />}
                      onClick={() => handleCopyToken(token.name)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {visibleIds.has('tipografi') && (
        <div id="tipografi" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Tipografi & Radius"
            subtitle="Geist untuk antarmuka & judul, Geist Mono dengan tabular-nums untuk nominal uang, SKU, serta metrik."
          >
            <div data-sx="space-y-5">
              <div data-sx="divide-y divide-base-300/80">
                <div {...stylex.props(u.py_3, u.flex, u.flex_wrap, u.items_baseline, u.justify_between, u.gap_2)}>
                  <p {...stylex.props(u.text_2xl, u.font_bold, u.tracking_tight, u.text_base_content)}>
                    Ringkasan Penjualan Harian
                  </p>
                  <span {...stylex.props(u.text_xs, u.font_money, u.text_base_content_65)}>
                    text_2xl · font_bold · tracking_tight
                  </span>
                </div>
                <div {...stylex.props(u.py_3, u.flex, u.flex_wrap, u.items_baseline, u.justify_between, u.gap_2)}>
                  <p {...stylex.props(u.text_lg, u.font_semibold, u.text_base_content)}>
                    Judul Bagian & Kartu Utama
                  </p>
                  <span {...stylex.props(u.text_xs, u.font_money, u.text_base_content_65)}>
                    text_lg · font_semibold
                  </span>
                </div>
                <div {...stylex.props(u.py_3, u.flex, u.flex_wrap, u.items_baseline, u.justify_between, u.gap_2)}>
                  <p {...stylex.props(u.text_sm, u.text_base_content_80, u.leading_relaxed)}>
                    Teks isi operasional 14 px untuk tabel, deskripsi formulir, dan catatan pembukuan.
                  </p>
                  <span {...stylex.props(u.text_xs, u.font_money, u.text_base_content_65)}>
                    text_sm · leading_relaxed
                  </span>
                </div>
                <div {...stylex.props(u.py_3, u.flex_between, u.flex_wrap, u.gap_3)}>
                  <div {...stylex.props(u.flex, u.flex_wrap, u.items_baseline, u.gap_4)}>
                    <MoneyText amount={15000} className={[u.text_sm, u.font_semibold, u.text_base_content]} />
                    <MoneyText amount={1245000} className={[u.text_lg, u.font_bold, u.text_primary]} />
                    <MoneyText amount={-12500} className={[u.text_sm, u.font_semibold, u.text_success]} />
                  </div>
                  <span {...stylex.props(u.text_xs, u.font_money, u.text_base_content_65)}>
                    Geist Mono · tabular_nums
                  </span>
                </div>
              </div>

              <div {...stylex.props(u.pt_2)} data-sx="space-y-2.5">
                <p {...stylex.props(u.text_xs, u.font_semibold, u.text_base_content_70)}>
                  Skala Radius Sudut
                </p>
                <div {...stylex.props(styles.swatchGrid)}>
                  {[
                    { label: 'radii.selector', value: '0.5rem (8px)', style: styles.radiusSelector },
                    { label: 'radii.field', value: '0.5rem (8px)', style: styles.radiusField },
                    { label: 'radii.box', value: '0.75rem (12px)', style: styles.radiusBox },
                    { label: '--radius-2xl', value: '1rem (16px)', style: styles.radius2xl },
                  ].map((item) => (
                    <div key={item.label} data-sx="space-y-1.5">
                      <div {...stylex.props(styles.radiusSample, item.style)}>
                        <span {...stylex.props(u.text_xs, u.font_money, u.text_base_content_70)}>
                          {item.value}
                        </span>
                      </div>
                      <p {...stylex.props(u.text_xs, u.font_money, u.text_base_content_65)}>
                        {item.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
