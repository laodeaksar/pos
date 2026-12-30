/*
 * Utilitas tipografi StyleX: ukuran teks, ketebalan, font angka/mono, perataan, dan pemotongan teks.
 */
import * as stylex from "@stylexjs/stylex";
import { colors } from "./tokens.stylex";

export const typography = stylex.create({
  break_all: {
    wordBreak: "break-all",
  },
  // Polish unslop: bobot terberat UI 600 agar hierarki dari ukuran/warna, bukan 700.
  font_bold: {
    "--tw-font-weight": "var(--font-weight-semibold)",
    fontWeight: "var(--font-weight-semibold)",
  },
  font_medium: {
    "--tw-font-weight": "var(--font-weight-medium)",
    fontWeight: "var(--font-weight-medium)",
  },
  font_money: {
    fontVariantNumeric: "tabular-nums",
    // Antislop tahap 3: angka uang mengikuti total keranjang yang sudah rapat
    // (Geist tabular), bukan Geist Mono yang celah titik ribuannya renggang
    // (Rp68 .500) di kartu, tabel, dan stat.
    fontFamily: "Geist,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
    letterSpacing: "-0.01em",
  },
  font_money_large: {
    fontVariantNumeric: "tabular-nums",
    fontFamily: "Geist,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
    letterSpacing: "-0.01em",
  },
  font_mono: {
    fontFamily: "var(--font-mono)",
  },
  font_semibold: {
    "--tw-font-weight": "var(--font-weight-semibold)",
    fontWeight: "var(--font-weight-semibold)",
  },
  leading_none: {
    "--tw-leading": "1",
    lineHeight: "1",
  },
  leading_relaxed: {
    "--tw-leading": "var(--leading-relaxed)",
    lineHeight: "var(--leading-relaxed)",
  },
  leading_snug: {
    "--tw-leading": "var(--leading-snug)",
    lineHeight: "var(--leading-snug)",
  },
  leading_tight: {
    "--tw-leading": "var(--leading-tight)",
    lineHeight: "var(--leading-tight)",
  },
  line_clamp_2: {
    WebkitLineClamp: "2",
    WebkitBoxOrient: "vertical",
    display: "-webkit-box",
    overflow: "hidden",
  },
  text_2xl: {
    fontSize: "var(--text-2xl)",
    lineHeight: "var(--tw-leading,var(--text-2xl--line-height))",
  },
  text_10px: {
    fontSize: "10px",
  },
  text_11px: {
    fontSize: "11px",
  },
  text_9px: {
    fontSize: "9px",
  },
  text_base: {
    fontSize: "var(--text-base)",
    lineHeight: "var(--tw-leading,var(--text-base--line-height))",
  },
  text_base_content: {
    color: `${colors.baseContent}`,
  },
  text_base_content_50: {
    color: `color-mix(in oklab, ${colors.baseContent} 50%, transparent)`,
  },
  text_base_content_55: {
    color: `color-mix(in oklab, ${colors.baseContent} 55%, transparent)`,
  },
  text_base_content_60: {
    color: `color-mix(in oklab, ${colors.baseContent} 60%, transparent)`,
  },
  text_base_content_65: {
    color: `color-mix(in oklab, ${colors.baseContent} 65%, transparent)`,
  },
  text_base_content_70: {
    color: `color-mix(in oklab, ${colors.baseContent} 70%, transparent)`,
  },
  text_base_content_75: {
    color: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
  },
  text_base_content_80: {
    color: `color-mix(in oklab, ${colors.baseContent} 80%, transparent)`,
  },
  text_base_content_85: {
    color: `color-mix(in oklab, ${colors.baseContent} 85%, transparent)`,
  },
  text_center: {
    textAlign: "center",
  },
  text_left: {
    textAlign: "left",
  },
  text_lg: {
    fontSize: "var(--text-lg)",
    lineHeight: "var(--tw-leading,var(--text-lg--line-height))",
  },
  text_right: {
    textAlign: "right",
  },
  text_sm: {
    fontSize: "var(--text-sm)",
    lineHeight: "var(--tw-leading,var(--text-sm--line-height))",
  },
  text_xl: {
    fontSize: "var(--text-xl)",
    lineHeight: "var(--tw-leading,var(--text-xl--line-height))",
  },
  text_xs: {
    fontSize: "var(--text-xs)",
    lineHeight: "var(--tw-leading,var(--text-xs--line-height))",
  },
  tracking_tight: {
    "--tw-tracking": "var(--tracking-tight)",
    letterSpacing: "var(--tracking-tight)",
  },
  tracking_widest: {
    "--tw-tracking": "var(--tracking-widest)",
    letterSpacing: "var(--tracking-widest)",
  },
  truncate: {
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    overflow: "hidden",
  },
  uppercase: {
    textTransform: "uppercase",
  },
  whitespace_nowrap: {
    whiteSpace: "nowrap",
  },
  line_through: {
    textDecoration: "line-through",
  },
});
