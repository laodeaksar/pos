import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const tabsStyles = stylex.create({
  tabs: {
    "--tabs-height": "auto",
    "--tabs-direction": "row",
    "--tab-height": "calc(.25rem * 10)",
    height: "var(--tabs-height)",
    flexWrap: "wrap",
    flexDirection: "var(--tabs-direction)",
    display: "flex",
  },
  tabs_box: {
    backgroundColor: `${colors.base200}`,
    "--tabs-box-radius": `calc(3 * ${radii.field})`,
    borderRadius: `calc(min(var(--tab-height) / 2, ${radii.field}) + min(.25rem, var(--tabs-box-radius)))`,
    boxShadow:
      "0 -.5px oklch(100% 0 0 / calc(0 * .1)) inset, 0 .5px oklch(0% 0 0 / calc(0 * .05)) inset",
    paddingTop: ".25rem",
    paddingRight: ".25rem",
    paddingBottom: ".25rem",
    paddingLeft: ".25rem",
  },
  // Target sentuh tab minimal 44px di semua ukuran (audit antislop 1B).
  tabs_md: {
    "--tab-height": "calc(.25rem * 11)",
  },
  tabs_sm: {
    "--tab-height": "calc(.25rem * 11)",
  },
  tabs_xs: {
    "--tab-height": "calc(.25rem * 11)",
  },
  tab: {
    cursor: "pointer",
    appearance: "none",
    textAlign: "center",
    userSelect: "none",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    display: "inline-flex",
    position: "relative",
    height: "var(--tab-height)",
    paddingLeft: ".75rem",
    paddingRight: ".75rem",
    borderColor: "#0000",
    borderRadius: `${radii.field}`,
    borderStyle: "none",
    fontSize: ".875rem",
    color: { default: null, ":hover": `${colors.baseContent}` },
  },
  tab_active: {
    boxShadow: "0 1px 1px -1px color-mix(in oklab, var(--tab-shadow, transparent) 0%, #0000)",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "transparent",
  },
});

export const tabsItemStyles = stylex.create({
  tabActive: {
    backgroundColor: colors.base100,
    color: {
      default: colors.primary,
      ":hover": colors.primary,
    },
    fontWeight: "600",
  },
  tabInactive: {
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
      ":hover": colors.baseContent,
    },
  },
});
