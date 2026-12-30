/*
 * Utilitas tata letak StyleX: display, flex, grid, posisi, ukuran, overflow, dan z-index.
 */
import * as stylex from "@stylexjs/stylex";

export const layout = stylex.create({
  absolute: {
    position: "absolute",
  },
  block: {
    display: "block",
  },
  col_span_2: {
    gridColumn: "span 2/span 2",
  },
  empty_hidden: {
    display: {
      default: null,
      ":empty": "none",
    },
  },
  fixed: {
    position: "fixed",
  },
  flex: {
    display: "flex",
  },
  flex_1: {
    flex: "1",
  },
  flex_col: {
    flexDirection: "column",
  },
  flex_nowrap: {
    flexWrap: "nowrap",
  },
  flex_row_reverse: {
    flexDirection: "row-reverse",
  },
  flex_wrap: {
    flexWrap: "wrap",
  },
  grid: {
    display: "grid",
  },
  grid_cols_1: {
    gridTemplateColumns: "repeat(1,minmax(0,1fr))",
  },
  grid_cols_2: {
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
  },
  grid_cols_3: {
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
  },
  grid_cols_4: {
    gridTemplateColumns: "repeat(4,minmax(0,1fr))",
  },
  grow: {
    flexGrow: "1",
  },
  h_1: {
    height: ".25rem",
  },
  h_10: {
    height: "calc(.25rem * 10)",
  },
  h_11: {
    height: "calc(.25rem * 11)",
  },
  h_12: {
    height: "calc(.25rem * 12)",
  },
  h_14: {
    height: "calc(.25rem * 14)",
  },
  h_3: {
    height: "calc(.25rem * 3)",
  },
  h_3_5: {
    height: "calc(.25rem * 3.5)",
  },
  h_4: {
    height: "calc(.25rem * 4)",
  },
  h_5: {
    height: "calc(.25rem * 5)",
  },
  h_6: {
    height: "calc(.25rem * 6)",
  },
  h_7: {
    height: "calc(.25rem * 7)",
  },
  h_8: {
    height: "calc(.25rem * 8)",
  },
  h_9: {
    height: "calc(.25rem * 9)",
  },
  h_full: {
    height: "100%",
  },
  hidden: {
    display: "none",
  },
  inline: {
    display: "inline",
  },
  inline_flex: {
    display: "inline-flex",
  },
  inset_0: {
    inset: "0",
  },
  inset_x_3: {
    insetInline: "calc(.25rem * 3)",
  },
  items_baseline: {
    alignItems: "baseline",
  },
  items_center: {
    alignItems: "center",
  },
  items_end: {
    alignItems: "flex-end",
  },
  items_start: {
    alignItems: "flex-start",
  },
  items_stretch: {
    alignItems: "stretch",
  },
  justify_between: {
    justifyContent: "space-between",
  },
  justify_center: {
    justifyContent: "center",
  },
  justify_end: {
    justifyContent: "flex-end",
  },
  list_decimal: {
    listStyleType: "decimal",
  },
  max_h_calc_100dvh_0_75rem: {
    maxHeight: "calc(100dvh - .75rem)",
  },
  max_h_calc_100dvh_5_75rem: {
    maxHeight: "calc(100dvh - 5.75rem)",
  },
  max_h_calc_100dvh_5rem: {
    maxHeight: "calc(100dvh - 5rem)",
  },
  max_h_calc_100dvh_9rem: {
    maxHeight: "calc(100dvh - 9rem)",
  },
  max_w_2xl: {
    maxWidth: "42rem",
  },
  max_w_4xl: {
    maxWidth: "56rem",
  },
  max_w_1440px: {
    maxWidth: "1440px",
  },
  max_w_220px: {
    maxWidth: "220px",
  },
  max_w_full: {
    maxWidth: "100%",
  },
  max_w_lg: {
    maxWidth: "32rem",
  },
  max_w_md: {
    maxWidth: "var(--container-md)",
  },
  max_w_sm: {
    maxWidth: "24rem",
  },
  min_h_0: {
    minHeight: "0",
  },
  min_h_10: {
    minHeight: "calc(.25rem * 10)",
  },
  min_h_11: {
    minHeight: "calc(.25rem * 11)",
  },
  min_h_12: {
    minHeight: "calc(.25rem * 12)",
  },
  min_h_8: {
    minHeight: "calc(.25rem * 8)",
  },
  min_h_9: {
    minHeight: "calc(.25rem * 9)",
  },
  min_h_100dvh: {
    minHeight: "100dvh",
  },
  min_h_126px: {
    minHeight: "126px",
  },
  min_h_76px: {
    minHeight: "76px",
  },
  min_h_calc_100dvh_2rem: {
    minHeight: "calc(100dvh - 2rem)",
  },
  min_w_0: {
    minWidth: "0",
  },
  min_w_6: {
    minWidth: "calc(.25rem * 6)",
  },
  min_w_9: {
    minWidth: "calc(.25rem * 9)",
  },
  min_w_11: {
    minWidth: "calc(.25rem * 11)",
  },
  overflow_hidden: {
    overflow: "hidden",
  },
  overflow_x_auto: {
    overflowX: "auto",
  },
  overflow_y_auto: {
    overflowY: "auto",
  },
  overscroll_contain: {
    overscrollBehavior: "contain",
  },
  relative: {
    position: "relative",
  },
  right_3: {
    right: "calc(.25rem * 3)",
  },
  shrink_0: {
    flexShrink: "0",
  },
  sr_only: {
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    borderWidth: "0",
    width: "1px",
    height: "1px",
    marginTop: "-1px",
    marginRight: "-1px",
    marginBottom: "-1px",
    marginLeft: "-1px",
    paddingTop: "0",
    paddingRight: "0",
    paddingBottom: "0",
    paddingLeft: "0",
    position: "absolute",
    overflow: "hidden",
  },
  sticky: {
    position: "sticky",
  },
  top_0: {
    top: "0",
  },
  top_2: {
    top: "calc(.25rem * 2)",
  },
  top_3: {
    top: "calc(.25rem * 3)",
  },
  top_4_5rem: {
    top: "4.5rem",
  },
  my_auto: {
    marginTop: "auto",
    marginBottom: "auto",
  },
  touch_none: {
    touchAction: "none",
  },
  touch_pan_x: {
    "--tw-pan-x": "pan-x",
    touchAction: "var(--tw-pan-x, ) var(--tw-pan-y, ) var(--tw-pinch-zoom, )",
  },
  underline: {
    textDecorationLine: "underline",
  },
  w_10: {
    width: "calc(.25rem * 10)",
  },
  w_11: {
    width: "calc(.25rem * 11)",
  },
  w_12: {
    width: "calc(.25rem * 12)",
  },
  w_14: {
    width: "calc(.25rem * 14)",
  },
  w_3: {
    width: "calc(.25rem * 3)",
  },
  w_3_5: {
    width: "calc(.25rem * 3.5)",
  },
  w_4: {
    width: "calc(.25rem * 4)",
  },
  w_5: {
    width: "calc(.25rem * 5)",
  },
  w_6: {
    width: "calc(.25rem * 6)",
  },
  w_7: {
    width: "calc(.25rem * 7)",
  },
  w_8: {
    width: "calc(.25rem * 8)",
  },
  w_80: {
    width: "calc(.25rem * 80)",
  },
  w_9: {
    width: "calc(.25rem * 9)",
  },
  w_calc_100vw_2rem: {
    width: "calc(100vw - 2rem)",
  },
  w_fit: {
    width: "fit-content",
  },
  w_full: {
    width: "100%",
  },
  w_max: {
    width: "max-content",
  },
  z_20: {
    zIndex: "20",
  },
  z_30: {
    zIndex: "30",
  },
  z_40: {
    zIndex: "40",
  },
  z_50: {
    zIndex: "50",
  },
  z_60: {
    zIndex: "60",
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  flex_center: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  inline_flex_center: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  flex_between: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  flex_center_y: {
    display: "flex",
    alignItems: "center",
  },
  inline_flex_center_y: {
    display: "inline-flex",
    alignItems: "center",
  },
  flex_col_box: {
    display: "flex",
    flexDirection: "column",
  },
  size_2_5: {
    width: "calc(.25rem * 2.5)",
    height: "calc(.25rem * 2.5)",
  },
  size_3: {
    width: "calc(.25rem * 3)",
    height: "calc(.25rem * 3)",
  },
  size_3_5: {
    width: "calc(.25rem * 3.5)",
    height: "calc(.25rem * 3.5)",
  },
  size_4: {
    width: "calc(.25rem * 4)",
    height: "calc(.25rem * 4)",
  },
  size_5: {
    width: "calc(.25rem * 5)",
    height: "calc(.25rem * 5)",
  },
  size_6: {
    width: "calc(.25rem * 6)",
    height: "calc(.25rem * 6)",
  },
  size_7: {
    width: "calc(.25rem * 7)",
    height: "calc(.25rem * 7)",
  },
  size_8: {
    width: "calc(.25rem * 8)",
    height: "calc(.25rem * 8)",
  },
  size_9: {
    width: "calc(.25rem * 9)",
    height: "calc(.25rem * 9)",
  },
  size_10: {
    width: "calc(.25rem * 10)",
    height: "calc(.25rem * 10)",
  },
  size_11: {
    width: "calc(.25rem * 11)",
    height: "calc(.25rem * 11)",
  },
  size_12: {
    width: "calc(.25rem * 12)",
    height: "calc(.25rem * 12)",
  },
});
