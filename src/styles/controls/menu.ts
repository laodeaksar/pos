import * as stylex from "@stylexjs/stylex";
import { colors } from "../tokens.stylex";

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
