import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "../tokens.stylex";

export const inputStyles = stylex.create({
  input: {
    appearance: "none",
    backgroundColor: `${colors.base100}`,
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    "--size": "calc(.25rem * var(--in-size-mul,10))",
    "--input-color": {
      default: `color-mix(in oklab, ${colors.baseContent} 20%, transparent)`,
      ":focus": `${colors.baseContent}`,
      ":focus-within": `${colors.baseContent}`,
    },
    flexShrink: "1",
    alignItems: "center",
    gap: ".5rem",
    paddingLeft: ".75rem",
    paddingRight: ".75rem",
    display: "inline-flex",
    position: "relative",
    cursor: "text",
    width: "clamp(3rem,20rem,100%)",
    height: "var(--size)",
    fontSize: "max(var(--font-size,0rem), var(--font-size-min,.875rem))",
    touchAction: "manipulation",
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopColor: "var(--input-color,transparent)",
    borderRightColor: "var(--input-color,transparent)",
    borderBottomColor: "var(--input-color,transparent)",
    borderLeftColor: "var(--input-color,transparent)",
    borderStartStartRadius: `var(--join-ss,${radii.field})`,
    borderStartEndRadius: `var(--join-se,${radii.field})`,
    borderEndEndRadius: `var(--join-ee,${radii.field})`,
    borderEndStartRadius: `var(--join-es,${radii.field})`,
    outlineStyle: {
      default: "none",
      ":focus": "solid",
      ":focus-within": "solid",
    },
    outlineWidth: {
      default: null,
      ":focus": "2px",
      ":focus-within": "2px",
    },
    outlineColor: {
      default: null,
      ":focus": "var(--input-color)",
      ":focus-within": "var(--input-color)",
    },
    outlineOffset: {
      default: null,
      ":focus": "2px",
      ":focus-within": "2px",
    },
  },
  input_sm: {
    "--in-size-mul": "8",
    "--font-size-min": ".75rem",
    "--spin-my": "-2",
    height: "calc(.25rem * 8)",
    fontSize: ".75rem",
  },
  input_error: {
    "--input-color": `${colors.error}`,
  },
  label: {
    whiteSpace: "nowrap",
    color: "color-mix(in oklab, currentcolor 60%, transparent)",
    alignItems: "center",
    gap: ".375rem",
    display: "inline-flex",
  },
  label_text: {
    fontSize: ".875rem",
  },
  form_control: {
    display: "flex",
    flexDirection: "column",
  },
});

export const passwordInputStyles = stylex.create({
  eyeBtn: {
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 65%, transparent)`,
      ":hover": colors.baseContent,
    },
  },
});

export const searchInputStyles = stylex.create({
  wrapper: {
    display: "block",
    position: "relative",
    width: "100%",
  },
  form: {
    margin: 0,
    width: "100%",
  },
  suggestionMenu: {
    position: "absolute",
    top: "calc(100% + 0.375rem)",
    left: 0,
    right: 0,
    zIndex: 70,
    margin: 0,
    padding: "0.25rem",
    listStyleType: "none",
    maxHeight: "16rem",
    overflowY: "auto",
    overscrollBehavior: "contain",
    backgroundColor: colors.base100,
    color: colors.baseContent,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: colors.base300,
    borderRadius: "0.75rem",
    boxShadow: "0 10px 25px rgb(0 0 0 / 0.15)",
  },
  suggestionItem: {
    display: "block",
    width: "100%",
    minHeight: "2.375rem",
    paddingBlock: "0.45rem",
    paddingInline: "0.625rem",
    borderRadius: "0.5rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    textAlign: "left",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    cursor: "pointer",
    backgroundColor: { default: "transparent", ":hover": colors.base200 },
    borderWidth: 0,
    color: "inherit",
  },
  suggestionHighlighted: {
    backgroundColor: colors.base200,
  },
});

export const textInputStyles = stylex.create({
  trailingWrap: {
    position: "relative",
    width: "100%",
  },
  trailingInput: {
    paddingRight: "7.5rem",
  },
  trailingAction: {
    position: "absolute",
    right: "0.375rem",
    top: "50%",
    transform: "translateY(-50%)",
    display: "flex",
    alignItems: "center",
  },
});
