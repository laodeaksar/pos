import * as stylex from "@stylexjs/stylex";

export const joinStyles = stylex.create({
  join: {
    "--join-ss": "0",
    "--join-se": "0",
    "--join-es": "0",
    "--join-ee": "0",
    "--join-ml": "0",
    "--join-mt": "0",
    "--join-last": "0",
    "--join-v": "0",
    "--join-h": "1",
    alignItems: "stretch",
    display: "inline-flex",
  },
  join_item: {
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopWidth: "var(--border,1px)",
    borderRightWidth: "var(--border,1px)",
    borderBottomWidth: "var(--border,1px)",
    borderLeftWidth: "var(--border,1px)",
    borderStartStartRadius: "var(--join-ss)",
    borderStartEndRadius: "var(--join-se)",
    borderEndEndRadius: "var(--join-ee)",
    borderEndStartRadius: "var(--join-es)",
  },
});
