import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const badgeStyles = stylex.create({
  badge: {
    borderRadius: `${radii.selector}`,
    verticalAlign: "middle",
    color: "var(--badge-fg)",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: `var(--badge-color,${colors.base200})`,
    backgroundSize: "auto, calc(0 * 100%)",
    backgroundImage: "none, none",
    backgroundColor: "var(--badge-bg)",
    "--badge-bg": `var(--badge-color,${colors.base100})`,
    "--badge-fg": `${colors.baseContent}`,
    "--size": "calc(.25rem * 6)",
    width: "fit-content",
    height: "var(--size)",
    paddingLeft: "calc(var(--size) / 2 - 1px)",
    paddingRight: "calc(var(--size) / 2 - 1px)",
    flexShrink: "0",
    justifyContent: "center",
    alignItems: "center",
    gap: ".5rem",
    fontSize: ".875rem",
    display: "inline-flex",
  },
  badge_error: {
    "--badge-color": `${colors.error}`,
    "--badge-fg": `${colors.errorContent}`,
  },
  badge_ghost: {
    borderColor: `${colors.base200}`,
    backgroundColor: `${colors.base200}`,
    color: `${colors.baseContent}`,
    backgroundImage: "none",
  },
  badge_info: {
    "--badge-color": `${colors.info}`,
    "--badge-fg": `${colors.infoContent}`,
  },
  badge_md: {
    "--size": "calc(.25rem * 6)",
    fontSize: ".875rem",
  },
  badge_neutral: {
    "--badge-color": `${colors.neutral}`,
    "--badge-fg": `${colors.neutralContent}`,
  },
  badge_primary: {
    "--badge-color": `${colors.primary}`,
    "--badge-fg": `${colors.primaryContent}`,
  },
  badge_secondary: {
    "--badge-color": `${colors.secondary}`,
    "--badge-fg": `${colors.secondaryContent}`,
  },
  badge_sm: {
    "--size": "calc(.25rem * 5)",
    fontSize: ".75rem",
  },
  badge_soft: {
    color: `var(--badge-color,${colors.baseContent})`,
    backgroundColor: `color-mix(in oklab, var(--badge-color,${colors.baseContent}) 8%, ${colors.base100})`,
    borderColor: `color-mix(in oklab, var(--badge-color,${colors.baseContent}) 10%, ${colors.base100})`,
    backgroundImage: "none",
  },
  badge_success: {
    "--badge-color": `${colors.success}`,
    "--badge-fg": `${colors.successContent}`,
  },
  badge_warning: {
    "--badge-color": `${colors.warning}`,
    "--badge-fg": `${colors.warningContent}`,
  },
  badge_xs: {
    "--size": "calc(.25rem * 4)",
    fontSize: ".625rem",
  },
});
