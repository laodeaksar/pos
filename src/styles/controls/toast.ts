import * as stylex from "@stylexjs/stylex";

export const toastStyles = stylex.create({
  toast: {
    translate: "var(--toast-x,0) var(--toast-y,0)",
    insetInline: "auto 1rem",
    backgroundColor: "#0000",
    flexDirection: "column",
    gap: ".5rem",
    width: "max-content",
    maxWidth: "calc(100vw - 2rem)",
    display: "flex",
    position: "fixed",
    top: "auto",
    bottom: "1rem",
  },
  toast_end: {
    "--toast-x": "0",
    insetInline: "auto 1rem",
  },
  toast_top: {
    "--toast-y": "0",
    top: "1rem",
    bottom: "auto",
  },
});
