import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const menuStyles = stylex.create({
  menu: {
    "--menu-active-fg": `${colors.neutralContent}`,
    "--menu-active-bg": `${colors.neutral}`,
    flexFlow: "column wrap",
    width: "fit-content",
    paddingTop: ".5rem",
    paddingRight: ".5rem",
    paddingBottom: ".5rem",
    paddingLeft: ".5rem",
    fontSize: ".875rem",
    display: "flex",
  },
});

export const appShellStyles = stylex.create({
  headerInner: {
    paddingLeft: {
      default: "0.75rem",
      "@media (min-width: 40rem)": "1.5rem",
    },
    paddingRight: {
      default: "0.75rem",
      "@media (min-width: 40rem)": "8rem",
    },
  },
  mainContent: {
    paddingInline: {
      default: "0.75rem",
      "@media (min-width: 40rem)": "1.5rem",
    },
    paddingTop: {
      default: "1rem",
      "@media (min-width: 40rem)": "1.25rem",
    },
    paddingBottom: {
      default: "9rem",
      "@media (min-width: 40rem)": "1.5rem",
    },
  },
  desktopMenuBtnOpen: {
    borderTopColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.primary} 14%, ${colors.base100})`,
      ":hover": `color-mix(in oklab, ${colors.primary} 20%, ${colors.base100})`,
    },
    color: {
      default: colors.primary,
      ":hover": colors.primary,
    },
    borderStartStartRadius: "var(--radius-2xl)",
    borderStartEndRadius: "var(--radius-2xl)",
    borderEndEndRadius: "var(--radius-2xl)",
    borderEndStartRadius: "var(--radius-2xl)",
  },
  desktopMenuBtnClosed: {
    borderTopColor: colors.base300,
    borderRightColor: colors.base300,
    borderBottomColor: colors.base300,
    borderLeftColor: colors.base300,
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.base100} 95%, transparent)`,
      ":hover": `color-mix(in oklab, ${colors.base200} 90%, transparent)`,
    },
    color: colors.baseContent,
    borderStartStartRadius: "var(--radius-2xl)",
    borderStartEndRadius: "var(--radius-2xl)",
    borderEndEndRadius: "var(--radius-2xl)",
    borderEndStartRadius: "var(--radius-2xl)",
  },
  navItemActive: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
    color: colors.primary,
    fontWeight: "600",
  },
  navItemInactive: {
    backgroundColor: {
      default: "transparent",
      ":hover": colors.base200,
    },
    color: `color-mix(in oklab, ${colors.baseContent} 85%, transparent)`,
  },
  mobileNavBtnRadius: {
    borderStartStartRadius: "var(--radius-xl)",
    borderStartEndRadius: "var(--radius-xl)",
    borderEndEndRadius: "var(--radius-xl)",
    borderEndStartRadius: "var(--radius-xl)",
  },
  mobileNavBtnActive: {
    borderTopColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.primary} 28%, transparent)`,
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.primary} 14%, transparent)`,
      ":hover": `color-mix(in oklab, ${colors.primary} 20%, transparent)`,
    },
    color: {
      default: colors.primary,
      ":hover": colors.primary,
    },
  },
  mobileNavBtnInactive: {
    borderTopColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: "transparent",
    backgroundColor: {
      default: "transparent",
      ":hover": `color-mix(in oklab, ${colors.base200} 80%, transparent)`,
    },
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
      ":hover": colors.baseContent,
    },
  },
});

export const workspaceShellStyles = stylex.create({
  menuActionBtn: {
    justifyContent: "flex-start",
    borderStartStartRadius: "var(--radius-xl)",
    borderStartEndRadius: "var(--radius-xl)",
    borderEndEndRadius: "var(--radius-xl)",
    borderEndStartRadius: "var(--radius-xl)",
  },
});

export const actionMenuStyles = stylex.create({
  wrapper: {
    position: "relative",
    display: "inline-flex",
  },
  triggerOpen: {
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
    borderBottomColor: colors.primary,
    borderLeftColor: colors.primary,
  },
  menu: {
    maxWidth: "calc(100vw - 1.5rem)",
    padding: "0.375rem",
    borderRadius: radii.box,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    color: colors.baseContent,
    boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.14), 0 4px 10px -4px rgba(0, 0, 0, 0.08)",
    zIndex: 60,
  },
  menuFallbackFixed: {
    position: "fixed",
  },
  menuList: {
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
  },
  menuItem: {
    width: "100%",
    minHeight: "2.5rem",
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    paddingBlock: "0.4375rem",
    paddingInline: "0.625rem",
    borderWidth: "0",
    borderRadius: radii.field,
    backgroundColor: {
      default: "transparent",
      ":hover": colors.base200,
      ":focus-visible": colors.base200,
    },
    color: colors.baseContent,
    textAlign: "left",
    cursor: "pointer",
    outline: "none",
  },
  menuItemDisabled: {
    opacity: 0.5,
    cursor: "not-allowed",
  },
  menuItemIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    color: colors.primary,
  },
  menuItemLabel: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: "0.8125rem",
    fontWeight: 500,
    lineHeight: 1.3,
    color: colors.baseContent,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  menuItemBadge: {
    flexShrink: 0,
    paddingBlock: "0.125rem",
    paddingInline: "0.4375rem",
    borderRadius: radii.field,
    backgroundColor: colors.base200,
    color: colors.baseContent,
    fontSize: "0.75rem",
    fontWeight: 600,
    lineHeight: 1.25,
    fontVariantNumeric: "tabular-nums",
  },
});

export const cashierMobileCartStyles = stylex.create({
  mobileCartBarBtn: {
    borderStartStartRadius: "var(--radius-2xl)",
    borderStartEndRadius: "var(--radius-2xl)",
    borderEndEndRadius: "var(--radius-2xl)",
    borderEndStartRadius: "var(--radius-2xl)",
  },
});

export const accountingExportMenuStyles = stylex.create({
  wrapper: {
    position: "relative",
    display: "inline-flex",
  },
  chevron: {
    width: "1rem",
    height: "1rem",
    transitionProperty: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": "transform",
    },
    transitionDuration: "150ms",
    transitionTimingFunction: "ease-out",
  },
  chevronOpen: {
    transform: "rotate(180deg)",
  },
  menu: {
    width: "248px",
    maxWidth: "calc(100vw - 1.5rem)",
    padding: "0.375rem",
    borderRadius: radii.box,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    color: colors.baseContent,
    boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.14), 0 4px 10px -4px rgba(0, 0, 0, 0.08)",
    zIndex: 60,
  },
  menuFallbackFixed: {
    position: "fixed",
  },
  menuHeader: {
    paddingTop: "0.25rem",
    paddingBottom: "0.375rem",
    paddingInline: "0.625rem",
    fontSize: "0.6875rem",
    fontWeight: 600,
    letterSpacing: "0.02em",
    textTransform: "uppercase",
    color: colors.baseContent,
    opacity: 0.6,
  },
  menuList: {
    display: "flex",
    flexDirection: "column",
    gap: "0.125rem",
  },
  menuItem: {
    width: "100%",
    display: "flex",
    alignItems: "flex-start",
    gap: "0.625rem",
    paddingBlock: "0.5rem",
    paddingInline: "0.625rem",
    borderWidth: "0",
    borderRadius: radii.field,
    backgroundColor: {
      default: "transparent",
      ":hover": colors.base200,
      ":focus-visible": colors.base200,
    },
    color: colors.baseContent,
    textAlign: "left",
    cursor: "pointer",
    outline: "none",
  },
  menuItemIcon: {
    width: "1rem",
    height: "1rem",
    marginTop: "0.125rem",
    flexShrink: 0,
    color: colors.primary,
  },
  menuItemBody: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: "0.0625rem",
  },
  menuItemLabel: {
    fontSize: "0.8125rem",
    fontWeight: 600,
    lineHeight: 1.3,
    color: colors.baseContent,
  },
  menuItemDesc: {
    fontSize: "0.75rem",
    lineHeight: 1.3,
    color: colors.baseContent,
    opacity: 0.65,
  },
});
