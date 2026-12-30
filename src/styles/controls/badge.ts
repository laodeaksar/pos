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
    "--badge-text": `${colors.errorText}`,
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
    "--badge-text": `${colors.infoText}`,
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
    "--badge-text": `${colors.primary}`,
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
    color: `var(--badge-text,var(--badge-color,${colors.baseContent}))`,
    backgroundColor: `color-mix(in oklab, var(--badge-color,${colors.baseContent}) 8%, ${colors.base100})`,
    borderColor: `color-mix(in oklab, var(--badge-color,${colors.baseContent}) 10%, ${colors.base100})`,
    backgroundImage: "none",
  },
  badge_success: {
    "--badge-color": `${colors.success}`,
    "--badge-fg": `${colors.successContent}`,
    "--badge-text": `${colors.successText}`,
  },
  badge_warning: {
    "--badge-color": `${colors.warning}`,
    "--badge-fg": `${colors.warningContent}`,
    "--badge-text": `${colors.warningText}`,
  },
  badge_xs: {
    "--size": "calc(.25rem * 5)",
    fontSize: ".75rem",
  },
});

export const badgeWrapStyles = stylex.create({
  wrap: {
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    flexShrink: "1",
    minWidth: "0",
    maxWidth: "100%",
    height: "auto",
    minHeight: "var(--size)",
    paddingBlock: "0.1875rem",
    lineHeight: "1.35",
    textAlign: "left",
  },
});

export const stockBadgeStyles = stylex.create({
  interactiveButton: {
    display: "inline-flex",
    alignItems: "center",
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    borderRadius: "var(--radius-field)",
    cursor: "pointer",
    transitionProperty: "transform, filter",
    transitionDuration: "120ms",
    transitionTimingFunction: "ease-out",
    filter: {
      default: "none",
      ":hover": "brightness(0.94)",
    },
    transform: {
      default: "none",
      ":active": "scale(0.97)",
    },
    outlineWidth: {
      default: 0,
      ":focus-visible": "2px",
    },
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineColor: {
      default: "transparent",
      ":focus-visible": colors.primary,
    },
    outlineOffset: "2px",
  },
});

export const syncStatusBadgeStyles = stylex.create({
  pill: {
    minHeight: "2.75rem",
    paddingBlock: "0.375rem",
    paddingInline: "0.625rem",
    gap: "0.375rem",
  },
  pillInteractiveBg: {
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.base200} 70%, transparent)`,
      ":hover": colors.base200,
    },
  },
  pillStaticBg: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 70%, transparent)`,
  },
  dot: {
    width: "0.5rem",
    height: "0.5rem",
    borderRadius: "9999px",
    flexShrink: 0,
  },
  dotOnline: { backgroundColor: colors.success },
  dotOffline: { backgroundColor: colors.warning },
});
