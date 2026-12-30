import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const modalStyles = stylex.create({
  modal: {
    pointerEvents: "none",
    visibility: "hidden",
    opacity: "0",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)":
        "overlay 150ms allow-discrete, display 150ms allow-discrete, visibility 150ms allow-discrete, opacity 150ms ease-out",
    },
    backgroundColor: "transparent",
    width: "100vw",
    maxWidth: "none",
    height: "100dvh",
    maxHeight: "none",
    color: "inherit",
    placeItems: "center",
    gridTemplateColumns: "minmax(0, 1fr)",
    gridTemplateRows: "minmax(0, 1fr)",
    marginTop: "0",
    marginRight: "0",
    marginBottom: "0",
    marginLeft: "0",
    paddingTop: "0",
    paddingRight: "0",
    paddingBottom: "0",
    paddingLeft: "0",
    borderTopWidth: "0",
    borderRightWidth: "0",
    borderBottomWidth: "0",
    borderLeftWidth: "0",
    position: "fixed",
    top: "0",
    right: "0",
    bottom: "0",
    left: "0",
    isolation: "isolate",
    overscrollBehavior: "contain",
    zIndex: "999",
    scrollbarGutter: "auto",
    overflow: "clip",
    outlineStyle: "none",
  },
  modal_action: {
    justifyContent: "flex-end",
    gap: ".5rem",
    marginTop: "1.5rem",
    display: "flex",
  },
  modal_backdrop: {
    color: "transparent",
    position: "absolute",
    top: "0",
    right: "0",
    bottom: "0",
    left: "0",
    width: "100%",
    height: "100%",
    zIndex: "0",
    display: "grid",
  },
  modal_bottom: {
    placeItems: "end",
  },
  modal_box: {
    position: "relative",
    zIndex: "1",
    backgroundColor: `${colors.base100}`,
    gridRowStart: "1",
    gridColumnStart: "1",
    width: "91.6667%",
    maxWidth: "32rem",
    maxHeight: "100vh",
    paddingTop: "1.5rem",
    paddingRight: "1.5rem",
    paddingBottom: "1.5rem",
    paddingLeft: "1.5rem",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)":
        "opacity 140ms cubic-bezier(0.16, 1, 0.3, 1)",
    },
    borderTopLeftRadius: `var(--modal-tl,${radii.box})`,
    borderTopRightRadius: `var(--modal-tr,${radii.box})`,
    borderBottomLeftRadius: `var(--modal-bl,${radii.box})`,
    borderBottomRightRadius: `var(--modal-br,${radii.box})`,
    opacity: "0",
    overscrollBehavior: "contain",
    overflowY: "auto",
    boxShadow: "0 25px 50px -12px oklch(0% 0 0/.25)",
  },
  modal_middle: {
    placeItems: "center",
  },
  max_h_min_88dvh_760px: {
    maxHeight: "min(88dvh,760px)",
  },
  sm_max_h_min_88dvh_760px: {
    maxHeight: {
      default: null,
      "@media (min-width: 40rem)": "min(88dvh,760px)",
    },
  },
});

export const cameraBarcodeModalStyles = stylex.create({
  viewport: {
    position: "relative",
    width: "100%",
    aspectRatio: "4 / 3",
    borderRadius: "0.75rem",
    overflow: "hidden",
    backgroundColor: "#090d14",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
  },
  video: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  overlay: {
    position: "absolute",
    inset: 0,
    pointerEvents: "none",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  reticle: {
    position: "relative",
    width: "76%",
    height: "44%",
    borderRadius: "0.625rem",
    boxShadow: "0 0 0 9999px rgba(9, 13, 20, 0.48)",
    borderWidth: "2px",
    borderStyle: "solid",
    borderColor: "rgba(255, 255, 255, 0.85)",
    transitionProperty: "border-color, transform",
    transitionDuration: "160ms",
    transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
  },
  reticleSuccess: {
    borderColor: "#22c55e",
    transform: "scale(1.02)",
  },
  reticleWarn: {
    borderColor: "#f59e0b",
  },
  guideLine: {
    position: "absolute",
    left: "8%",
    right: "8%",
    top: "50%",
    height: "2px",
    marginTop: "-1px",
    backgroundColor: "rgba(255, 255, 255, 0.72)",
    borderRadius: "999px",
  },
  guideLineSuccess: {
    backgroundColor: "#22c55e",
  },
  scrimBottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: "1.75rem",
    paddingBottom: "0.625rem",
    paddingInline: "0.875rem",
    backgroundImage:
      "linear-gradient(to top, rgba(9, 13, 20, 0.84) 0%, rgba(9, 13, 20, 0.42) 60%, rgba(9, 13, 20, 0) 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    color: "#ffffff",
    fontSize: "0.75rem",
    lineHeight: "1.125rem",
  },
  loadingMask: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "1rem",
    textAlign: "center",
    color: "#ffffff",
    backgroundColor: "rgba(9, 13, 20, 0.72)",
    fontSize: "0.8125rem",
  },
  overlayControls: {
    position: "absolute",
    top: "0.625rem",
    left: "0.625rem",
    zIndex: 2,
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
  },
  overlayIconBtn: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "2.25rem",
    height: "2.25rem",
    padding: 0,
    borderRadius: "9999px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "rgba(255, 255, 255, 0.24)",
    backgroundColor: {
      default: "rgba(9, 13, 20, 0.58)",
      ":hover": "rgba(9, 13, 20, 0.78)",
    },
    color: "#ffffff",
    backdropFilter: "blur(6px)",
    cursor: "pointer",
    transitionProperty: "background-color, border-color, color, opacity",
    transitionDuration: "140ms",
    transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
    outlineOffset: "2px",
    ":focus-visible": {
      outlineWidth: "2px",
      outlineStyle: "solid",
      outlineColor: "#ffffff",
    },
  },
  overlayIconBtnActive: {
    backgroundColor: {
      default: colors.primary,
      ":hover": colors.primary,
    },
    borderColor: colors.primary,
    color: colors.primaryContent,
  },
  overlayIconBtnMuted: {
    opacity: 0.72,
  },
  controlsBar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: "0.5rem",
  },
  continuousLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "0.8125rem",
    fontWeight: 500,
    color: colors.baseContent,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  feedbackStrip: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: "0.625rem",
    borderRadius: "0.625rem",
    borderWidth: "1px",
    borderStyle: "solid",
    padding: "0.625rem 0.75rem",
    fontSize: "0.8125rem",
  },
  feedbackOk: {
    borderColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
    backgroundColor: `color-mix(in oklab, ${colors.success} 10%, transparent)`,
    color: colors.baseContent,
  },
  feedbackWarn: {
    borderColor: `color-mix(in oklab, ${colors.warning} 45%, transparent)`,
    backgroundColor: `color-mix(in oklab, ${colors.warning} 12%, transparent)`,
    color: colors.baseContent,
  },
  manualForm: {
    paddingTop: "0.625rem",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.base300,
  },
  tabular: {
    fontVariantNumeric: "tabular-nums",
  },
});

const modalStatusEnter = stylex.keyframes({
  "0%": { opacity: 0, transform: "translateY(-4px)" },
  "100%": { opacity: 1, transform: "translateY(0)" },
});

const modalCheckPop = stylex.keyframes({
  "0%": { opacity: 0, transform: "scale(0.65)" },
  "65%": { opacity: 1, transform: "scale(1.12)" },
  "100%": { opacity: 1, transform: "scale(1)" },
});

const modalProgressSlide = stylex.keyframes({
  "0%": { transform: "translateX(-100%)" },
  "100%": { transform: "translateX(260%)" },
});

export const heldCartsModalStyles = stylex.create({
  holdCard: {
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: `color-mix(in oklab, ${colors.primary} 30%, ${colors.base300})`,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 6%, ${colors.base100})`,
    borderRadius: "var(--radius-box)",
    padding: "0.875rem",
  },
  rowCard: {
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    borderRadius: "var(--radius-box)",
    padding: "0.75rem 0.875rem",
    display: "flex",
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
  },
  rowActions: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    flexShrink: 0,
    justifyContent: {
      default: "flex-end",
      "@media (min-width: 40rem)": "flex-end",
    },
  },
});

export const receiptModalStyles = stylex.create({
  shareRow: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "0.5rem",
  },
  shareBtnTransition: {
    transitionProperty: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": "background-color, border-color, color",
    },
    transitionDuration: "200ms",
    transitionTimingFunction: "ease-out",
  },
  shareBtnSuccess: {
    borderColor: colors.success,
    color: colors.success,
  },
  checkIconAnim: {
    display: "inline-flex",
    animationName: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": modalCheckPop,
    },
    animationDuration: "320ms",
    animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    animationFillMode: "both",
  },
  statusStrip: {
    overflow: "hidden",
    animationName: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": modalStatusEnter,
    },
    animationDuration: "220ms",
    animationTimingFunction: "ease-out",
    animationFillMode: "both",
  },
  statusStripProcessing: {
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base200,
    color: colors.baseContent,
  },
  progressTrack: {
    position: "relative",
    width: "100%",
    height: "3px",
    marginTop: "0.375rem",
    borderRadius: "9999px",
    overflow: "hidden",
    backgroundColor: colors.base300,
  },
  progressBar: {
    width: "40%",
    height: "100%",
    borderRadius: "9999px",
    backgroundColor: colors.primary,
    animationName: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": modalProgressSlide,
    },
    animationDuration: "1.1s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  statusTextRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.375rem",
  },
  statusTextTruncate: {
    minWidth: 0,
    overflowWrap: "anywhere",
  },
});

export const restockListModalStyles = stylex.create({
  listContainer: {
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
  },
  footerRow: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      "@media (min-width: 640px)": "repeat(3, auto)",
    },
    justifyContent: {
      default: "stretch",
      "@media (min-width: 640px)": "end",
    },
    alignItems: "center",
    gap: "0.5rem",
    width: "100%",
  },
  copyBtnTransition: {
    transitionProperty: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": "background-color, border-color, color",
    },
    transitionDuration: "200ms",
    transitionTimingFunction: "ease-out",
  },
  copyBtnSuccess: {
    borderColor: colors.success,
    color: colors.success,
  },
  checkIconAnim: {
    display: "inline-flex",
    animationName: {
      default: "none",
      "@media (prefers-reduced-motion: no-preference)": modalCheckPop,
    },
    animationDuration: "320ms",
    animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
    animationFillMode: "both",
  },
});

export const priceLabelsModalStyles = stylex.create({
  labelGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
    gap: "0.5rem",
  },
  labelCard: {
    borderWidth: "1px",
    borderStyle: "dashed",
    borderColor: "#9ca3af",
    borderRadius: "0.375rem",
    padding: "0.5rem",
    color: "#111827",
    backgroundColor: "#fff",
  },
  picker: { maxHeight: "10rem", overflowY: "auto" },
  barcodeText: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    letterSpacing: "0.08em",
  },
});

export const detailModalStyles = stylex.create({
  summaryGrid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@media (min-width: 40rem)": "repeat(3, minmax(0, 1fr))",
    },
    gap: "0.625rem",
  },
  summaryGridTwoCol: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "0.625rem",
  },
  fullSpanOnMobile: {
    gridColumn: {
      default: "1 / -1",
      "@media (min-width: 40rem)": "auto",
    },
  },
  footerRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    width: "100%",
  },
  footerGroup: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
  },
  footerRight: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    marginInlineStart: "auto",
  },
  cardTapArea: {
    display: "block",
    width: "100%",
    textAlign: "left",
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    color: "inherit",
  },
  interactiveRowBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    width: "100%",
    textAlign: "left",
    backgroundColor: {
      default: "transparent",
      ":hover": colors.base200,
    },
    borderWidth: 0,
    paddingBlock: "0.625rem",
    paddingInline: "0.875rem",
    cursor: "pointer",
    color: "inherit",
    transitionProperty: "background-color",
    transitionDuration: "150ms",
  },
});

export const customerCreditDetailStyles = detailModalStyles;

export const guidePopoverStyles = stylex.create({
  wrapper: {
    display: "inline-flex",
    alignItems: "center",
    position: "relative",
  },
  panel: {
    width: "min(calc(100vw - 1.5rem), 22rem)",
    maxHeight: "min(24rem, calc(100dvh - 2rem))",
    overflowY: "auto",
    overscrollBehavior: "contain",
    paddingBlock: "0.875rem",
    paddingInline: "1rem",
    borderRadius: radii.box,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    color: colors.baseContent,
    boxShadow:
      "0 12px 28px -6px color-mix(in oklab, #000000 18%, transparent), 0 4px 10px -2px color-mix(in oklab, #000000 10%, transparent)",
    zIndex: 70,
    textAlign: "left",
  },
  panelFallbackFixed: {
    position: "fixed",
  },
  header: {
    marginBottom: "0.625rem",
  },
  title: {
    margin: 0,
    fontSize: "0.875rem",
    fontWeight: 700,
    lineHeight: 1.35,
    color: colors.baseContent,
  },
  description: {
    marginTop: "0.25rem",
    marginBottom: 0,
    fontSize: "0.75rem",
    lineHeight: 1.45,
    color: `color-mix(in oklab, ${colors.baseContent} 65%, transparent)`,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
    listStyleType: "none",
    padding: 0,
    margin: 0,
  },
  listItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.5rem",
    fontSize: "0.8125rem",
    lineHeight: 1.5,
    color: colors.baseContent,
  },
  bullet: {
    width: "0.3125rem",
    height: "0.3125rem",
    borderRadius: "9999px",
    backgroundColor: colors.primary,
    marginTop: "0.45rem",
    flexShrink: 0,
  },
  noteBox: {
    marginTop: "0.75rem",
    paddingBlock: "0.625rem",
    paddingInline: "0.75rem",
    borderRadius: radii.field,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: `color-mix(in oklab, ${colors.base200} 65%, transparent)`,
    fontSize: "0.75rem",
    lineHeight: 1.45,
    color: colors.baseContent,
  },
});

export const cogsCompletenessModalStyles = stylex.create({
  row: {
    display: "flex",
    flexDirection: {
      default: "column",
      "@media (min-width: 40rem)": "row",
    },
    alignItems: {
      default: "stretch",
      "@media (min-width: 40rem)": "flex-start",
    },
    justifyContent: "space-between",
    gap: "0.75rem",
    paddingBlock: "0.75rem",
  },
  inputWrap: {
    width: {
      default: "100%",
      "@media (min-width: 40rem)": "11.5rem",
    },
    flexShrink: 0,
  },
  footerRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    width: "100%",
  },
  footerActions: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    marginLeft: "auto",
  },
});
