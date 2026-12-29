import * as stylex from "@stylexjs/stylex";
import { radii } from "../tokens.stylex";

export const tableStyles = stylex.create({
  table: {
    borderCollapse: "separate",
    "--tw-border-spacing-x": "0px",
    "--tw-border-spacing-y": "0px",
    width: "100%",
    borderSpacing: "var(--tw-border-spacing-x) var(--tw-border-spacing-y)",
    borderRadius: `${radii.box}`,
    textAlign: "left",
    fontSize: ".875rem",
    position: "relative",
    display: "table",
  },
});
