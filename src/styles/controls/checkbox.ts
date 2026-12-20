import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const checkboxStyles = stylex.create({
  checkbox: {
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    opacity: {
      default: null,
      ":disabled": "0.35",
    },
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopColor: `var(--input-color,color-mix(in oklab, ${colors.baseContent} 25%, transparent))`,
    borderRightColor: `var(--input-color,color-mix(in oklab, ${colors.baseContent} 25%, transparent))`,
    borderBottomColor: `var(--input-color,color-mix(in oklab, ${colors.baseContent} 25%, transparent))`,
    borderLeftColor: `var(--input-color,color-mix(in oklab, ${colors.baseContent} 25%, transparent))`,
    appearance: "none",
    borderRadius: `${radii.selector}`,
    verticalAlign: "middle",
    color: {
      default: `${colors.baseContent}`,
      ":checked": `${colors.base100}`,
    },
    flexShrink: "0",
    paddingTop: ".25rem",
    paddingRight: ".25rem",
    paddingBottom: ".25rem",
    paddingLeft: ".25rem",
    display: "inline-block",
    position: "relative",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "background-color .2s, border-color .2s",
    },
    "--size": "1.25rem",
    width: "var(--size)",
    height: "var(--size)",
    backgroundColor: {
      default: `${colors.base100}`,
      ":checked": `var(--input-color,${colors.baseContent})`,
      ":indeterminate": `var(--input-color,${colors.baseContent})`,
    },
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
      ":focus-visible": "var(--input-color,currentColor)",
    },
    outlineOffset: {
      default: null,
      ":focus-visible": "2px",
    },
    "::before": {
      opacity: "0",
      display: "block",
      width: "100%",
      height: "100%",
      content: `""`,
      backgroundColor: "currentColor",
      rotate: "45deg",
      clipPath: "polygon(20% 100%,20% 80%,50% 80%,50% 80%,70% 80%,70% 100%)",
    },
  },
  checkbox_primary: {
    "--input-color": `${colors.primary}`,
    color: {
      default: `${colors.baseContent}`,
      ":checked": `${colors.primaryContent}`,
    },
  },
});
