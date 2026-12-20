import * as stylex from "@stylexjs/stylex";
import { radii } from "../tokens.stylex";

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
