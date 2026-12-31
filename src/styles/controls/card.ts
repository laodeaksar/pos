import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const cardStyles = stylex.create({
  card: {
    borderRadius: `${radii.box}`,
    flexDirection: "column",
    display: "flex",
    position: "relative",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "outline .2s ease-in-out",
    },
    outlineWidth: "2px",
    outlineStyle: "solid",
    outlineOffset: "2px",
    outlineColor: {
      default: "transparent",
      ":focus-visible": "currentColor",
    },
  },
  card_body: {
    paddingTop: "var(--card-p,1.5rem)",
    paddingRight: "var(--card-p,1.5rem)",
    paddingBottom: "var(--card-p,1.5rem)",
    paddingLeft: "var(--card-p,1.5rem)",
    fontSize: "var(--card-fs,.875rem)",
    flexDirection: "column",
    flex: "auto",
    gap: ".5rem",
    display: "flex",
  },
});

export const loginPageStyles = stylex.create({
  accountSelected: {
    borderColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, transparent)`,
  },
  accountIdle: {
    borderColor: colors.base300,
    backgroundColor: {
      default: colors.base100,
      ":hover": `color-mix(in oklab, ${colors.base200} 60%, transparent)`,
    },
  },
});

export const catalogCardStyles = stylex.create({
  cardSelected: {
    borderColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 5%, transparent)`,
  },
  cardIdle: {
    borderColor: {
      default: colors.base300,
      ":hover": `color-mix(in oklab, ${colors.primary} 50%, transparent)`,
    },
    backgroundColor: colors.base100,
  },
  metaBand: {
    marginTop: "0.5rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    minWidth: 0,
  },
  addBtnIdle: {
    backgroundColor: colors.base200,
    color: `color-mix(in oklab, ${colors.baseContent} 80%, transparent)`,
  },
  addBtnSelected: {
    // Netral: aksen biru cukup dari border kartu + badge jumlah.
    backgroundColor: colors.base200,
    color: `color-mix(in oklab, ${colors.baseContent} 80%, transparent)`,
  },
  addBtnOutOfStock: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 65%, transparent)`,
    color: `color-mix(in oklab, ${colors.baseContent} 35%, transparent)`,
  },
});

export const paymentMethodStyles = stylex.create({
  methodSelected: {
    borderColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
    color: colors.primary,
    fontWeight: "600",
  },
  methodIdle: {
    borderColor: colors.base300,
    backgroundColor: {
      default: colors.base100,
      ":hover": `color-mix(in oklab, ${colors.base200} 60%, transparent)`,
    },
    color: `color-mix(in oklab, ${colors.baseContent} 80%, transparent)`,
  },
});

export const bundleManagerStyles = stylex.create({
  bundleCardActive: {
    borderColor: colors.primary,
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, transparent)`,
  },
});

export const reportToolbarStyles = stylex.create({
  bar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    minWidth: "0",
  },
});

export const accountingAnalysisStyles = stylex.create({
  section: {
    paddingTop: "1.25rem",
    marginTop: "1.25rem",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: "var(--color-base-300)",
  },
  sectionHeading: {
    fontSize: "0.875rem",
    fontWeight: 600,
    color: "var(--color-base-content)",
    margin: 0,
  },
  sectionMeta: {
    fontSize: "0.75rem",
    color: "color-mix(in oklab, var(--color-base-content) 62%, transparent)",
    marginTop: "0.2rem",
  },
  twoColGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(1, minmax(0, 1fr))",
    gap: "1.5rem",
    "@media (min-width: 1024px)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
  },
  subHeading: {
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "color-mix(in oklab, var(--color-base-content) 72%, transparent)",
    marginBottom: "0.5rem",
  },
  row: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "0.75rem",
    paddingBlock: "0.625rem",
  },
  rowLabelWrap: {
    minWidth: 0,
    flex: 1,
  },
  rowHint: {
    display: "block",
    fontSize: "0.7rem",
    color: "color-mix(in oklab, var(--color-base-content) 58%, transparent)",
    marginTop: "0.125rem",
  },
  tabular: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    flexShrink: 0,
  },
  tableWrap: {
    marginTop: "0.75rem",
  },
  diagList: {
    marginTop: "0.75rem",
  },
  diagItem: {
    paddingBlock: "0.75rem",
  },
  diagHeader: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  diagStatusOk: {
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "var(--color-success)",
    whiteSpace: "nowrap",
  },
  diagStatusInfo: {
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "var(--color-info)",
    whiteSpace: "nowrap",
  },
  diagStatusWarning: {
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "var(--color-warning)",
    whiteSpace: "nowrap",
  },
  diagStatusError: {
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "var(--color-error)",
    whiteSpace: "nowrap",
  },
  diagDetail: {
    fontSize: "0.8125rem",
    color: "color-mix(in oklab, var(--color-base-content) 82%, transparent)",
    marginTop: "0.25rem",
    lineHeight: 1.5,
  },
  diagRec: {
    fontSize: "0.75rem",
    color: "color-mix(in oklab, var(--color-base-content) 64%, transparent)",
    marginTop: "0.2rem",
    lineHeight: 1.45,
  },
});

export const customerCreditLayoutStyles = stylex.create({
  sectionHeader: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
  },
  filterBar: {
    display: "flex",
    flexDirection: {
      default: "column",
      "@media (min-width: 48rem)": "row",
    },
    alignItems: {
      default: "stretch",
      "@media (min-width: 48rem)": "center",
    },
    justifyContent: {
      default: "flex-start",
      "@media (min-width: 48rem)": "space-between",
    },
    gap: "0.75rem",
  },
  searchBox: {
    width: "100%",
    maxWidth: {
      default: "100%",
      "@media (min-width: 48rem)": "20rem",
    },
  },
  customerRowBtn: {
    width: "100%",
    textAlign: "left",
    backgroundColor: "transparent",
    borderWidth: "0",
    cursor: "pointer",
  },
});

export const supplierPurchaseFormStyles = stylex.create({
  itemCard: {
    borderRadius: "0.75rem",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    padding: "0.75rem",
  },
  itemHeader: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    paddingBottom: "0.5rem",
    marginBottom: "0.625rem",
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: colors.base200,
  },
  productModeGrid: {
    display: "grid",
    gap: "0.625rem",
    alignItems: "start",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@media (min-width: 40rem)": "minmax(0, 1fr) 150px",
    },
  },
  compactAlert: {
    paddingTop: "0.5rem",
    paddingBottom: "0.5rem",
    paddingLeft: "0.75rem",
    paddingRight: "0.75rem",
    fontSize: "0.75rem",
    lineHeight: "1.125rem",
  },
});

export const yearEndClosingStyles = stylex.create({
  kpiGrid: {
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@media (min-width: 64rem)": "repeat(4, minmax(0, 1fr))",
    },
  },
  kpiCard: {
    borderRadius: radii.box,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    backgroundColor: colors.base100,
    paddingBlock: "0.875rem",
    paddingInline: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    minWidth: 0,
  },
  summaryBox: {
    marginTop: "0.75rem",
    paddingTop: "0.25rem",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.base300,
  },
  footerBar: {
    marginTop: "1rem",
    paddingTop: "1rem",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: colors.base300,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
  },
  footerNote: {
    maxWidth: "36rem",
  },
});

export const backupRestoreStyles = stylex.create({
  metricsGrid: {
    display: "grid",
    gap: "0.625rem",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@media (min-width: 40rem)": "repeat(3, minmax(0, 1fr))",
      "@media (min-width: 64rem)": "repeat(6, minmax(0, 1fr))",
    },
  },
  metricTile: {
    borderRadius: "0.5rem",
    backgroundColor: `color-mix(in oklab, ${colors.base200} 75%, transparent)`,
    paddingBlock: "0.625rem",
    paddingInline: "0.75rem",
    minWidth: 0,
  },
  securityNote: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.5rem",
    borderRadius: "0.5rem",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: `color-mix(in oklab, ${colors.warning} 35%, transparent)`,
    backgroundColor: `color-mix(in oklab, ${colors.warning} 8%, transparent)`,
    paddingBlock: "0.5rem",
    paddingInline: "0.75rem",
    fontSize: "0.75rem",
    lineHeight: "1.125rem",
    color: `color-mix(in oklab, ${colors.baseContent} 85%, transparent)`,
  },
  dropzoneBtn: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    gap: "0.5rem",
    borderRadius: "0.75rem",
    borderWidth: "1px",
    borderStyle: "dashed",
    borderColor: {
      default: colors.base300,
      ":hover": colors.primary,
    },
    backgroundColor: {
      default: `color-mix(in oklab, ${colors.base200} 40%, transparent)`,
      ":hover": `color-mix(in oklab, ${colors.primary} 6%, transparent)`,
    },
    paddingBlock: "1.25rem",
    paddingInline: "1rem",
    cursor: "pointer",
    transitionProperty: "border-color, background-color",
    transitionDuration: "150ms",
  },
  stepsGrid: {
    display: "grid",
    gap: "0.5rem",
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      "@media (min-width: 40rem)": "repeat(3, minmax(0, 1fr))",
    },
  },
  stepTile: {
    borderRadius: "0.5rem",
    backgroundColor: `color-mix(in oklab, ${colors.base200} 55%, transparent)`,
    paddingBlock: "0.5rem",
    paddingInline: "0.625rem",
    fontSize: "0.75rem",
    lineHeight: "1.125rem",
  },
  storageProgress: {
    display: "block",
    width: "100%",
    height: "0.5rem",
    backgroundColor: colors.base300,
    borderRadius: "9999px",
    borderWidth: 0,
  },
  storageProgressNormal: {
    color: colors.primary,
  },
  storageProgressWarning: {
    color: colors.warning,
  },
  storageProgressCritical: {
    color: colors.error,
  },
});

export const catalogSectionStyles = stylex.create({
  // Ruang aman bawah di mobile agar pill keranjang + menu melayang
  // tidak menutupi kartu produk terakhir.
  section: {
    paddingBottom: { default: "9.5rem", "@media (min-width: 64rem)": "0" },
  },
});
