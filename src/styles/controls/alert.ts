import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const alertStyles = stylex.create({
  alert: {
    "--alert-border-color": `${colors.base200}`,
    borderRadius: `${radii.box}`,
    color: `${colors.baseContent}`,
    backgroundColor: `var(--alert-color,${colors.base200})`,
    textAlign: "start",
    backgroundSize: "auto, calc(0 * 33%)",
    backgroundImage: "none, none",
    boxShadow: `0 3px 0 -2px oklch(100% 0 0 / calc(0 * .08)) inset, 0 1px color-mix(in oklab, color-mix(in oklab, #000 20%, var(--alert-color,${colors.base200})) calc(0 * 20%), #0000), 0 4px 3px -2px oklch(0% 0 0 / calc(0 * .08))`,
    borderStyle: "solid",
    display: "flex",
    width: "100%",
    flexDirection: {
      default: "column",
      "@media (min-width: 40rem)": "row",
    },
    alignItems: {
      default: "stretch",
      "@media (min-width: 40rem)": "center",
    },
    justifyContent: "space-between",
    gap: "0.75rem",
    paddingTop: ".75rem",
    paddingBottom: ".75rem",
    paddingLeft: "1rem",
    paddingRight: "1rem",
    fontSize: ".875rem",
    lineHeight: "1.25rem",
    borderWidth: "1px",
    borderColor: `var(--alert-border-color,${colors.base200})`,
  },
  alert_error: {
    color: `${colors.errorContent}`,
    "--alert-border-color": `${colors.error}`,
    "--alert-color": `${colors.error}`,
  },
  alert_info: {
    color: `${colors.infoContent}`,
    "--alert-border-color": `${colors.info}`,
    "--alert-color": `${colors.info}`,
  },
  alert_soft: {
    // Teks alert warna utama; warna semantik hanya pada ikon dan latar lembut.
    color: `${colors.baseContent}`,
    backgroundColor: `color-mix(in oklab, var(--alert-color,${colors.baseContent}) 8%, ${colors.base100})`,
    "--alert-border-color": `color-mix(in oklab, var(--alert-color,${colors.baseContent}) 10%, ${colors.base100})`,
    boxShadow: "none",
    backgroundImage: "none",
  },
  alert_success: {
    color: `${colors.successContent}`,
    "--alert-border-color": `${colors.success}`,
    "--alert-color": `${colors.success}`,
  },
  alert_warning: {
    color: `${colors.warningContent}`,
    "--alert-border-color": `${colors.warning}`,
    "--alert-color": `${colors.warning}`,
  },
});

export const alertLayoutStyles = stylex.create({
  contentGroup: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.75rem",
    flex: "1 1 0%",
    minWidth: 0,
  },
  iconWrap: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    marginTop: "0.0625rem",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    flexShrink: 0,
    justifyContent: {
      default: "flex-start",
      "@media (min-width: 40rem)": "flex-end",
    },
    paddingLeft: {
      default: "2rem",
      "@media (min-width: 40rem)": "0",
    },
  },
});
