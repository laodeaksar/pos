import * as stylex from '@stylexjs/stylex';
import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { LogIn, SearchX } from 'lucide-react';
import { Button, EmptyState, PageHeader, SearchInput, ThemeToggle } from '@/components/ui';
import type { ThemePreference } from '@/lib/theme';
import { designSystemStyles as styles } from '@/styles/controls/misc';
import { u } from '@/styles/utilities';
import { DataOverlaySection } from './DataOverlaySection';
import { DESIGN_SYSTEM_GROUPS, DESIGN_SYSTEM_SECTIONS } from './fixtures';
import { FormsSection } from './FormsSection';
import { FoundationsSection } from './FoundationsSection';
import { PosShowcaseSection } from './PosShowcaseSection';
import { PrimitivesSection } from './PrimitivesSection';

export interface DesignSystemPageProps {
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
}

export function DesignSystemPage({ theme, onThemeChange }: DesignSystemPageProps) {
  const [search, setSearch] = useState('');
  const [activeSectionId, setActiveSectionId] = useState(DESIGN_SYSTEM_SECTIONS[0]!.id);

  const searchSuggestions = useMemo(
    () => DESIGN_SYSTEM_SECTIONS.map((section) => section.title),
    [],
  );

  const matchingSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return DESIGN_SYSTEM_SECTIONS;
    return DESIGN_SYSTEM_SECTIONS.filter(
      (section) =>
        section.title.toLowerCase().includes(q) ||
        section.groupLabel.toLowerCase().includes(q) ||
        section.summary.toLowerCase().includes(q) ||
        section.keywords.some((kw) => kw.toLowerCase().includes(q)),
    );
  }, [search]);

  const visibleIds = useMemo(
    () => new Set(matchingSections.map((section) => section.id)),
    [matchingSections],
  );

  const groupedSidebar = useMemo(
    () =>
      DESIGN_SYSTEM_GROUPS.map((group) => ({
        ...group,
        sections: matchingSections.filter((s) => s.group === group.id),
      })).filter((group) => group.sections.length > 0),
    [matchingSections],
  );

  const handleJumpToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div {...stylex.props(u.min_h_100dvh, u.bg_base_200, u.text_base_content)}>
      {/* Top Bar 3 Zona */}
      <header {...stylex.props(styles.header)}>
        <div {...stylex.props(styles.headerInner)}>
          <Link
            to="/design-system"
            {...stylex.props(
              u.text_sm,
              u.sm_text_base,
              u.font_bold,
              u.tracking_tight,
              u.text_base_content,
              u.truncate,
              u.min_w_0,
            )}
          >
            POS Kasir Design System
          </Link>

          <nav aria-label="Navigasi cepat Design System" {...stylex.props(styles.topNav)}>
            <a
              href="#warna"
              onClick={() => setActiveSectionId('warna')}
              {...stylex.props(styles.topNavLink)}
            >
              Fondasi
            </a>
            <a
              href="#tombol"
              onClick={() => setActiveSectionId('tombol')}
              {...stylex.props(styles.topNavLink)}
            >
              Komponen
            </a>
            <a
              href="#input-teks"
              onClick={() => setActiveSectionId('input-teks')}
              {...stylex.props(styles.topNavLink)}
            >
              Formulir
            </a>
            <a
              href="#overlay-feedback"
              onClick={() => setActiveSectionId('overlay-feedback')}
              {...stylex.props(styles.topNavLink)}
            >
              Overlay
            </a>
            <a
              href="#pos-katalog-keranjang"
              onClick={() => setActiveSectionId('pos-katalog-keranjang')}
              {...stylex.props(styles.topNavLink)}
            >
              Komponen POS
            </a>
          </nav>

          <div {...stylex.props(u.flex_center_y, u.gap_2_5, u.shrink_0)}>
            <ThemeToggle value={theme} onChange={onThemeChange} />
            <Link to="/login" {...stylex.props(styles.loginLinkBtn)}>
              <LogIn {...stylex.props(u.size_3_5)} aria-hidden="true" />
              <span>Masuk</span>
            </Link>
          </div>
        </div>
      </header>

      <div {...stylex.props(styles.layoutShell)}>
        {/* Sidebar Dokumentasi (Desktop) */}
        <aside aria-label="Daftar bagian Design System" {...stylex.props(styles.sidebar)}>
          <nav data-sx="space-y-4">
            {groupedSidebar.map((group) => (
              <div key={group.id} data-sx="space-y-1">
                <p
                  {...stylex.props(
                    u.px_2_5,
                    u.text_xs,
                    u.font_semibold,
                    u.text_base_content_60,
                  )}
                >
                  {group.label}
                </p>
                <ul data-sx="space-y-0.5">
                  {group.sections.map((section) => (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        onClick={() => setActiveSectionId(section.id)}
                        {...stylex.props(
                          styles.sidebarLink,
                          activeSectionId === section.id && styles.sidebarLinkActive,
                        )}
                      >
                        {section.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </aside>

        {/* Konten Dokumentasi Utama */}
        <main {...stylex.props(u.min_w_0)} data-sx="space-y-5">
          <PageHeader
            title="Sistem Desain & Katalog Komponen"
            description="Referensi publik komponen produksi POS Kasir Offline berbasis StyleX—dapat diakses langsung tanpa login dan diuji pada mode terang maupun gelap."
          />

          {/* Filter Pencarian + Hitungan Bagian */}
          <div data-sx="space-y-2.5">
            <SearchInput
              value={search}
              onChange={setSearch}
              onSubmitEnter={() => {
                if (matchingSections[0]) {
                  handleJumpToSection(matchingSections[0].id);
                }
              }}
              placeholder="Cari komponen atau token (mis. warna, modal, struk, toggle, productcard)..."
              suggestions={searchSuggestions}
            />
            <p {...stylex.props(u.text_xs, u.text_base_content_60, u.font_money, u.tabular_nums)}>
              Menampilkan {matchingSections.length} dari {DESIGN_SYSTEM_SECTIONS.length} bagian ·
              Akses publik tanpa login · Data contoh terisolasi
            </p>
          </div>

          {/* Navigasi Cepat Horizontal (Mobile & Tablet) */}
          {matchingSections.length > 0 && (
            <nav
              aria-label="Lompat ke bagian komponen"
              {...stylex.props(styles.mobileJumpBar)}
            >
              {matchingSections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  onClick={() => setActiveSectionId(section.id)}
                  {...stylex.props(styles.mobileJumpLink)}
                >
                  {section.title}
                </a>
              ))}
            </nav>
          )}

          {matchingSections.length === 0 ? (
            <EmptyState
              icon={<SearchX {...stylex.props(u.size_6)} aria-hidden="true" />}
              title="Komponen tidak ditemukan"
              description={`Tidak ada bagian Design System yang cocok dengan "${search.trim()}".`}
              action={
                <Button variant="outline" onClick={() => setSearch('')}>
                  Tampilkan Semua Bagian
                </Button>
              }
            />
          ) : (
            <div data-sx="space-y-5">
              <FoundationsSection visibleIds={visibleIds} />
              <PrimitivesSection visibleIds={visibleIds} />
              <FormsSection visibleIds={visibleIds} />
              <DataOverlaySection visibleIds={visibleIds} />
              <PosShowcaseSection visibleIds={visibleIds} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
