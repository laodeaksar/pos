import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const tableStyles = stylex.create({
  table: {
    borderCollapse: "separate",
    "--tw-border-spacing-x": "0px",
    "--tw-border-spacing-y": "0px",
    width: "100%",
    borderSpacing: "var(--tw-border-spacing-x) var(--tw-border-spacing-y)",
    borderRadius: `${radii.box}`,
    textAlign: "left",
    fontSize: ".875rem",
    position: "relative",
    display: "table",
  },
});

export const tablePaginationStyles = stylex.create({
  footer: {
    display: "flex",
    flexDirection: {
      default: "column",
      "@media (min-width: 40rem)": "row",
    },
    alignItems: {
      default: "stretch",
      "@media (min-width: 40rem)": "center",
    },
    justifyContent: {
      default: "flex-start",
      "@media (min-width: 40rem)": "space-between",
    },
    gap: {
      default: "0.375rem",
      "@media (min-width: 40rem)": "0.75rem",
    },
    paddingBlock: {
      default: "0.5rem",
      "@media (min-width: 40rem)": "0.75rem",
    },
    paddingInline: {
      default: "0.75rem",
      "@media (min-width: 40rem)": "1rem",
    },
  },
  summaryGroup: {
    display: "flex",
    flexWrap: "nowrap",
    alignItems: "center",
    justifyContent: {
      default: "space-between",
      "@media (min-width: 40rem)": "flex-start",
    },
    gap: {
      default: "0.5rem",
      "@media (min-width: 40rem)": "0.75rem",
    },
    minWidth: 0,
  },
  navGroup: {
    display: "flex",
    alignItems: "center",
    justifyContent: {
      default: "space-between",
      "@media (min-width: 40rem)": "flex-end",
    },
    gap: "0.5rem",
    minWidth: 0,
  },
  mobileOnlyInline: {
    display: {
      default: "inline",
      "@media (min-width: 40rem)": "none",
    },
  },
  desktopOnlyInline: {
    display: {
      default: "none",
      "@media (min-width: 40rem)": "inline",
    },
  },
});

export const productListStyles = stylex.create({
  titleButton: {
    appearance: "none",
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    margin: 0,
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
    maxWidth: "100%",
    color: {
      default: colors.baseContent,
      ":hover": colors.primary,
    },
    textDecoration: {
      default: "none",
      ":hover": "underline",
    },
    textUnderlineOffset: "2px",
  },
  activeDiscountBtn: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
    color: colors.primary,
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
      ":hover": `color-mix(in oklab, ${colors.primary} 18%, transparent)`,
    },
  },
});
