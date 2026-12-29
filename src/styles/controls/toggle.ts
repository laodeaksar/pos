import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const toggleStyles = stylex.create({
  toggle: {
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopColor: "currentColor",
    borderRightColor: "currentColor",
    borderBottomColor: "currentColor",
    borderLeftColor: "currentColor",
    color: "var(--input-color)",
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    appearance: "none",
    verticalAlign: "middle",
    WebkitUserSelect: "none",
    userSelect: "none",
    "--radius-selector-max": `calc(${radii.selector} + ${radii.selector} + ${radii.selector})`,
    borderRadius: `calc(${radii.selector} + min(var(--toggle-p), var(--radius-selector-max)) + min(1px, var(--radius-selector-max)))`,
    paddingTop: "var(--toggle-p)",
    paddingRight: "var(--toggle-p)",
    paddingBottom: "var(--toggle-p)",
    paddingLeft: "var(--toggle-p)",
    flexShrink: "0",
    gridTemplateColumns: {
      default: "0fr 1fr 1fr",
      ":checked": "1fr 1fr 0fr",
      ":indeterminate": ".5fr 1fr .5fr",
    },
    placeContent: "center",
    display: "inline-grid",
    position: "relative",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "color .25s, grid-template-columns .2s",
    },
    "--input-color": {
      default: `color-mix(in oklab, ${colors.baseContent} 45%, transparent)`,
      ":checked": `${colors.baseContent}`,
    },
    "--toggle-p": "calc(var(--size) * .125)",
    "--size": "1.5rem",
    width: "calc((var(--size) * 2) - (1px + var(--toggle-p)) * 2)",
    height: "var(--size)",
    backgroundColor: `${colors.base100}`,
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: {
      default: null,
      ":focus-visible": "2px",
    },
    outlineColor: {
      default: null,
      ":focus-visible": "currentColor",
    },
    outlineOffset: {
      default: null,
      ":focus-visible": "2px",
    },
    opacity: {
      default: null,
      ":disabled": "0.35",
    },
    "::before": {
      borderRadius: `${radii.selector}`,
      position: "relative",
      width: "100%",
      height: "100%",
      aspectRatio: "1",
      content: `""`,
      backgroundColor: "currentColor",
      gridRowStart: "1",
      gridColumnStart: "2",
      insetInlineStart: "0",
      translate: "0",
    },
  },
  toggle_primary: {
    "--input-color": {
      default: `color-mix(in oklab, ${colors.baseContent} 45%, transparent)`,
      ":checked": `${colors.primary}`,
    },
  },
});

export const themeToggleStyles = stylex.create({
  optionActive: {
    backgroundColor: {
      default: colors.base100,
      ":hover": colors.base100,
    },
    color: {
      default: colors.primary,
      ":hover": colors.primary,
    },
    fontWeight: "600",
  },
  optionInactive: {
    backgroundColor: {
      default: "transparent",
      ":hover": `color-mix(in oklab, ${colors.baseContent} 6%, transparent)`,
    },
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 70%, transparent)`,
      ":hover": colors.baseContent,
    },
  },
  labelResponsive: {
    display: {
      default: "none",
      "@media (min-width: 48rem)": "inline",
    },
  },
});
