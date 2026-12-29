import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const buttonStyles = stylex.create({
  btn: {
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    opacity: {
      default: null,
      ":disabled": "0.5",
    },
    backgroundColor: "var(--btn-bg)",
    color: {
      default: "var(--btn-fg)",
      ":hover": "var(--btn-fg)",
    },
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    outlineWidth: {
      default: null,
      ":focus-visible": "2px",
    },
    outlineOffset: "2px",
    outlineColor: `var(--btn-color,${colors.baseContent})`,
    isolation: {
      default: null,
      ":focus-visible": "isolate",
    },
    "--size": "calc(.25rem * 10)",
    "--btn-p": "1rem",
    "--btn-fg": `${colors.baseContent}`,
    "--btn-bg": {
      default: `var(--btn-color,${colors.base200})`,
      ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)`,
    },
    "--btn-border": {
      default: `var(--btn-color,${colors.base200})`,
      ":hover": "var(--btn-bg)",
    },
    textAlign: "center",
    verticalAlign: "middle",
    WebkitUserSelect: "none",
    userSelect: "none",
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopColor: "var(--btn-border)",
    borderRightColor: "var(--btn-border)",
    borderBottomColor: "var(--btn-border)",
    borderLeftColor: "var(--btn-border)",
    touchAction: "manipulation",
    borderStartStartRadius: `var(--join-ss,${radii.field})`,
    borderStartEndRadius: `var(--join-se,${radii.field})`,
    borderEndEndRadius: `var(--join-ee,${radii.field})`,
    borderEndStartRadius: `var(--join-es,${radii.field})`,
    flexWrap: "nowrap",
    flexShrink: "0",
    justifyContent: "center",
    alignItems: "center",
    gap: ".375rem",
    fontWeight: "600",
    transitionProperty: "color,background-color,border-color,box-shadow,opacity,transform",
    transitionDuration: ".18s",
    transitionTimingFunction: "cubic-bezier(0,0,.2,1)",
    display: "inline-flex",
    height: "var(--size)",
    paddingLeft: "var(--btn-p)",
    paddingRight: "var(--btn-p)",
    fontSize: "var(--fontsize,.875rem)",
  },
  btn_accent: {
    "--btn-color": `${colors.accent}`,
    "--btn-fg": `${colors.accentContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_circle: {
    width: "var(--size)",
    height: "var(--size)",
    borderStartStartRadius: "9999px",
    borderStartEndRadius: "9999px",
    borderEndEndRadius: "9999px",
    borderEndStartRadius: "9999px",
    paddingLeft: "0",
    paddingRight: "0",
  },
  btn_error: {
    "--btn-color": `${colors.error}`,
    "--btn-fg": `${colors.errorContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_ghost: {
    color: {
      default: `var(--btn-rest-fg,var(--btn-color,${colors.baseContent}))`,
      ":hover": "var(--btn-fg)",
    },
    "--btn-bg": {
      default: "transparent",
      ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)`,
    },
    "--btn-border": {
      default: "transparent",
      ":hover": "transparent",
    },
  },
  btn_lg: {
    "--fontsize": "1.125rem",
    "--btn-p": "1.25rem",
    "--size": "calc(.25rem * 12)",
  },
  btn_neutral: {
    "--btn-color": `${colors.neutral}`,
    "--btn-fg": `${colors.neutralContent}`,
    "--btn-soft-bg": `${colors.neutralContent} 80%`,
    "--btn-rest-fg": "initial",
  },
  btn_outline: {
    color: {
      default: `var(--btn-rest-fg,var(--btn-color,${colors.baseContent}))`,
      ":hover": "var(--btn-fg)",
    },
    "--btn-bg": {
      default: "transparent",
      ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)`,
    },
    "--btn-border": {
      default: `var(--btn-color,${colors.baseContent})`,
      ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)`,
    },
  },
  btn_primary: {
    "--btn-color": `${colors.primary}`,
    "--btn-fg": `${colors.primaryContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_secondary: {
    "--btn-color": `${colors.secondary}`,
    "--btn-fg": `${colors.secondaryContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_sm: {
    "--fontsize": ".75rem",
    "--btn-p": ".75rem",
    "--size": "calc(.25rem * 8)",
  },
  btn_square: {
    width: "var(--size)",
    height: "var(--size)",
    paddingLeft: "0",
    paddingRight: "0",
  },
  btn_success: {
    "--btn-color": `${colors.success}`,
    "--btn-fg": `${colors.successContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_warning: {
    "--btn-color": `${colors.warning}`,
    "--btn-fg": `${colors.warningContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_xs: {
    "--fontsize": ".6875rem",
    "--btn-p": ".5rem",
    "--size": "calc(.25rem * 6)",
  },
});

export const buttonResponsiveStyles = stylex.create({
  iconOnlyBase: {
    paddingLeft: {
      default: "0",
      "@media (min-width: 40rem)": "var(--btn-p)",
    },
    paddingRight: {
      default: "0",
      "@media (min-width: 40rem)": "var(--btn-p)",
    },
    gap: {
      default: "0",
      "@media (min-width: 40rem)": ".375rem",
    },
  },
  iconOnlyXs: {
    width: {
      default: "2rem",
      "@media (min-width: 40rem)": "auto",
    },
    height: {
      default: "2rem",
      "@media (min-width: 40rem)": "var(--size)",
    },
  },
  iconOnlySm: {
    width: {
      default: "2.5rem",
      "@media (min-width: 40rem)": "auto",
    },
    height: {
      default: "2.5rem",
      "@media (min-width: 40rem)": "var(--size)",
    },
  },
  iconOnlyMd: {
    width: {
      default: "2.75rem",
      "@media (min-width: 40rem)": "auto",
    },
    height: {
      default: "2.75rem",
      "@media (min-width: 40rem)": "var(--size)",
    },
  },
  iconOnlyLg: {
    width: {
      default: "3rem",
      "@media (min-width: 40rem)": "auto",
    },
    height: {
      default: "3rem",
      "@media (min-width: 40rem)": "var(--size)",
    },
  },
});
