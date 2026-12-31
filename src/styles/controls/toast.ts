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

export const toastLayoutStyles = stylex.create({
  container: {
    width: "clamp(16rem, calc(100vw - 2rem), 22rem)",
    // Mobile: di bawah, di atas menu melayang, agar tidak menutupi
    // panel Shift di layar pertama Kasir. Desktop: di bawah header.
    top: { default: "auto", "@media (min-width: 40rem)": "4.5rem" },
    bottom: { default: "5.5rem", "@media (min-width: 40rem)": "auto" },
    maxWidth: "calc(100vw - 2rem)",
    alignItems: "stretch",
  },
  item: {
    width: "100%",
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) auto",
    gridAutoFlow: "row",
    justifyContent: "stretch",
    placeItems: "start",
    alignItems: "start",
    justifyItems: "stretch",
    gap: "0.75rem",
  },
  statusIcon: {
    marginTop: "0.125rem",
  },
  message: {
    minWidth: 0,
    overflowWrap: "anywhere",
    textAlign: "start",
  },
  closeButton: {
    justifySelf: "end",
    alignSelf: "start",
    marginTop: "-0.375rem",
    marginRight: "-0.375rem",
    marginBottom: "-0.375rem",
  },
});
