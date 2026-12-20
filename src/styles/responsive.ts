/*
 * Utilitas responsif & media-query StyleX (breakpoint sm/md/lg/xl dan mode cetak).
 */
import * as stylex from "@stylexjs/stylex";

export const responsive = stylex.create({
  lg_col_span_5: {
    gridColumn: {
      default: null,
      "@media (min-width: 64rem)": "span 5/span 5",
    },
  },
  lg_col_span_7: {
    gridColumn: {
      default: null,
      "@media (min-width: 64rem)": "span 7/span 7",
    },
  },
  lg_flex: {
    display: {
      default: null,
      "@media (min-width: 64rem)": "flex",
    },
  },
  lg_flex_row: {
    flexDirection: {
      default: null,
      "@media (min-width: 64rem)": "row",
    },
  },
  lg_grid_cols_12: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 64rem)": "repeat(12,minmax(0,1fr))",
    },
  },
  lg_grid_cols_2: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 64rem)": "repeat(2,minmax(0,1fr))",
    },
  },
  lg_grid_cols_4: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 64rem)": "repeat(4,minmax(0,1fr))",
    },
  },
  lg_grid_cols_1fr_390px: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 64rem)": "1fr 390px",
    },
  },
  lg_hidden: {
    display: {
      default: null,
      "@media (min-width: 64rem)": "none",
    },
  },
  lg_inline: {
    display: {
      default: null,
      "@media (min-width: 64rem)": "inline",
    },
  },
  lg_items_center: {
    alignItems: {
      default: null,
      "@media (min-width: 64rem)": "center",
    },
  },
  lg_justify_between: {
    justifyContent: {
      default: null,
      "@media (min-width: 64rem)": "space-between",
    },
  },
  lg_max_w_md: {
    maxWidth: {
      default: null,
      "@media (min-width: 64rem)": "var(--container-md)",
    },
  },
  lg_max_w_sm: {
    maxWidth: {
      default: null,
      "@media (min-width: 64rem)": "24rem",
    },
  },
  md_block: {
    display: {
      default: null,
      "@media (min-width: 48rem)": "block",
    },
  },
  md_grid_cols_2: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 48rem)": "repeat(2,minmax(0,1fr))",
    },
  },
  md_grid_cols_3: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 48rem)": "repeat(3,minmax(0,1fr))",
    },
  },
  md_hidden: {
    display: {
      default: null,
      "@media (min-width: 48rem)": "none",
    },
  },
  md_inline: {
    display: {
      default: null,
      "@media (min-width: 48rem)": "inline",
    },
  },
  print_block: {
    display: {
      default: null,
      "@media print": "block",
    },
  },
  sm_block: {
    display: {
      default: null,
      "@media (min-width: 40rem)": "block",
    },
  },
  sm_bottom_4: {
    bottom: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 4)",
    },
  },
  sm_col_span_1: {
    gridColumn: {
      default: null,
      "@media (min-width: 40rem)": "span 1/span 1",
    },
  },
  sm_flex: {
    display: {
      default: null,
      "@media (min-width: 40rem)": "flex",
    },
  },
  sm_flex_row: {
    flexDirection: {
      default: null,
      "@media (min-width: 40rem)": "row",
    },
  },
  sm_gap_2: {
    gap: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 2)",
    },
  },
  sm_gap_3: {
    gap: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 3)",
    },
  },
  sm_grid_cols_2: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 40rem)": "repeat(2,minmax(0,1fr))",
    },
  },
  sm_grid_cols_3: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 40rem)": "repeat(3,minmax(0,1fr))",
    },
  },
  sm_grid_cols_5: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 40rem)": "repeat(5,minmax(0,1fr))",
    },
  },
  sm_h_3: {
    height: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 3)",
    },
  },
  sm_h_3_5: {
    height: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 3.5)",
    },
  },
  sm_hidden: {
    display: {
      default: null,
      "@media (min-width: 40rem)": "none",
    },
  },
  sm_inline: {
    display: {
      default: null,
      "@media (min-width: 40rem)": "inline",
    },
  },
  sm_items_center: {
    alignItems: {
      default: null,
      "@media (min-width: 40rem)": "center",
    },
  },
  sm_justify_between: {
    justifyContent: {
      default: null,
      "@media (min-width: 40rem)": "space-between",
    },
  },
  sm_max_w_2xl: {
    maxWidth: {
      default: null,
      "@media (min-width: 40rem)": "42rem",
    },
  },
  sm_max_w_4xl: {
    maxWidth: {
      default: null,
      "@media (min-width: 40rem)": "56rem",
    },
  },
  sm_max_w_lg: {
    maxWidth: {
      default: null,
      "@media (min-width: 40rem)": "32rem",
    },
  },
  sm_max_w_none: {
    maxWidth: {
      default: null,
      "@media (min-width: 40rem)": "none",
    },
  },
  sm_max_w_sm: {
    maxWidth: {
      default: null,
      "@media (min-width: 40rem)": "24rem",
    },
  },
  sm_min_h_9: {
    minHeight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 9)",
    },
  },
  sm_modal_middle: {
    placeItems: {
      "@media (min-width: 40rem)": "center",
    },
  },
  sm_p_5: {
    paddingTop: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
    paddingRight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
    paddingBottom: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
    paddingLeft: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
  },
  sm_p_7: {
    paddingTop: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 7)",
    },
    paddingRight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 7)",
    },
    paddingBottom: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 7)",
    },
    paddingLeft: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 7)",
    },
  },
  sm_pb_6: {
    paddingBottom: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 6)",
    },
  },
  sm_pl_6: {
    paddingLeft: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 6)",
    },
  },
  sm_pr_32: {
    paddingRight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 32)",
    },
  },
  sm_px_5: {
    paddingLeft: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
    paddingRight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
  },
  sm_px_6: {
    paddingLeft: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 6)",
    },
    paddingRight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 6)",
    },
  },
  sm_py_5: {
    paddingTop: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
    paddingBottom: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
  },
  sm_right_6: {
    right: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 6)",
    },
  },
  sm_rounded_2xl: {
    borderRadius: {
      default: null,
      "@media (min-width: 40rem)": `var(--radius-2xl)`,
    },
  },
  sm_text_2xl: {
    fontSize: {
      default: null,
      "@media (min-width: 40rem)": "var(--text-2xl)",
    },
    lineHeight: {
      default: null,
      "@media (min-width: 40rem)": "var(--tw-leading,var(--text-2xl--line-height))",
    },
  },
  sm_text_3xl: {
    fontSize: {
      default: null,
      "@media (min-width: 40rem)": "var(--text-3xl)",
    },
    lineHeight: {
      default: null,
      "@media (min-width: 40rem)": "var(--tw-leading,var(--text-3xl--line-height))",
    },
  },
  sm_text_15px: {
    fontSize: {
      default: null,
      "@media (min-width: 40rem)": "15px",
    },
  },
  sm_text_base: {
    fontSize: {
      default: null,
      "@media (min-width: 40rem)": "var(--text-base)",
    },
    lineHeight: {
      default: null,
      "@media (min-width: 40rem)": "var(--tw-leading,var(--text-base--line-height))",
    },
  },
  sm_text_lg: {
    fontSize: {
      default: null,
      "@media (min-width: 40rem)": "var(--text-lg)",
    },
    lineHeight: {
      default: null,
      "@media (min-width: 40rem)": "var(--tw-leading,var(--text-lg--line-height))",
    },
  },
  sm_text_sm: {
    fontSize: {
      default: null,
      "@media (min-width: 40rem)": "var(--text-sm)",
    },
    lineHeight: {
      default: null,
      "@media (min-width: 40rem)": "var(--tw-leading,var(--text-sm--line-height))",
    },
  },
  sm_w_3: {
    width: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 3)",
    },
  },
  sm_w_3_5: {
    width: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 3.5)",
    },
  },
  sm_w_auto: {
    width: {
      default: null,
      "@media (min-width: 40rem)": "auto",
    },
  },
  sm_w_full: {
    width: {
      default: null,
      "@media (min-width: 40rem)": "100%",
    },
  },
  xl_grid_cols_4: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 80rem)": "repeat(4,minmax(0,1fr))",
    },
  },
  xl_grid_cols_1fr_420px: {
    gridTemplateColumns: {
      default: null,
      "@media (min-width: 80rem)": "1fr 420px",
    },
  },
  combo_sm_hidden_flex: {
    display: { default: "flex", "@media (min-width: 40rem)": "none" },
  },
  combo_hidden_sm_flex_right_3_sm_right_6: {
    display: { default: "none", "@media (min-width: 40rem)": "flex" },
    right: { default: "calc(.25rem * 3)", "@media (min-width: 40rem)": "calc(.25rem * 6)" },
  },
  combo_hidden_sm_block: {
    display: { default: "none", "@media (min-width: 40rem)": "block" },
  },
  combo_text_base_sm_text_lg_max_w_180px_sm_max_w_none: {
    fontSize: { default: "var(--text-base)", "@media (min-width: 40rem)": "var(--text-lg)" },
    lineHeight: { default: "var(--tw-leading,var(--text-base--line-height))", "@media (min-width: 40rem)": "var(--tw-leading,var(--text-lg--line-height))" },
    maxWidth: { default: "180px", "@media (min-width: 40rem)": "none" },
  },
  combo_flex_col_sm_flex_row_items_stretch_sm_items_center: {
    flexDirection: { default: "column", "@media (min-width: 40rem)": "row" },
    alignItems: { default: "stretch", "@media (min-width: 40rem)": "center" },
  },
  combo_flex_col_sm_flex_row_items_start_sm_items_center: {
    flexDirection: { default: "column", "@media (min-width: 40rem)": "row" },
    alignItems: { default: "flex-start", "@media (min-width: 40rem)": "center" },
  },
  combo_gap_1_sm_gap_3: {
    gap: { default: "calc(.25rem * 1)", "@media (min-width: 40rem)": "calc(.25rem * 3)" },
  },
  combo_p_6_sm_p_7: {
    paddingTop: { default: "calc(.25rem * 6)", "@media (min-width: 40rem)": "calc(.25rem * 7)" },
    paddingRight: { default: "calc(.25rem * 6)", "@media (min-width: 40rem)": "calc(.25rem * 7)" },
    paddingBottom: { default: "calc(.25rem * 6)", "@media (min-width: 40rem)": "calc(.25rem * 7)" },
    paddingLeft: { default: "calc(.25rem * 6)", "@media (min-width: 40rem)": "calc(.25rem * 7)" },
  },
  combo_px_3_sm_px_6: {
    paddingLeft: { default: "calc(.25rem * 3)", "@media (min-width: 40rem)": "calc(.25rem * 6)" },
    paddingRight: { default: "calc(.25rem * 3)", "@media (min-width: 40rem)": "calc(.25rem * 6)" },
  },
  combo_card_body_p_4_sm_p_5: {
    paddingTop: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
    paddingRight: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
    paddingBottom: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
    paddingLeft: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
  },
  combo_px_4_sm_px_5: {
    paddingLeft: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
    paddingRight: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
  },
  combo_table_table_sm_sm_table_md: {
    fontSize: { default: ".75rem", "@media (min-width: 40rem)": ".875rem" },
  },
  combo_text_xs_sm_text_sm: {
    fontSize: { default: "var(--text-xs)", "@media (min-width: 40rem)": "var(--text-sm)" },
    lineHeight: { default: "var(--tw-leading,var(--text-xs--line-height))", "@media (min-width: 40rem)": "var(--tw-leading,var(--text-sm--line-height))" },
  },
  combo_text_base_sm_text_lg_leading_snug: {
    fontSize: { default: "var(--text-base)", "@media (min-width: 40rem)": "var(--text-lg)" },
    lineHeight: { default: "var(--leading-snug)", "@media (min-width: 40rem)": "var(--tw-leading,var(--text-lg--line-height))" },
  },
  combo_text_xl_sm_text_2xl: {
    fontSize: { default: "var(--text-xl)", "@media (min-width: 40rem)": "var(--text-2xl)" },
    lineHeight: { default: "var(--tw-leading,var(--text-xl--line-height))", "@media (min-width: 40rem)": "var(--tw-leading,var(--text-2xl--line-height))" },
  },
  combo_flex_col_sm_flex_row: {
    flexDirection: { default: "column", "@media (min-width: 40rem)": "row" },
  },
  combo_hidden_lg_inline: {
    display: { default: "none", "@media (min-width: 64rem)": "inline" },
  },
  combo_hidden_sm_inline: {
    display: { default: "none", "@media (min-width: 40rem)": "inline" },
  },
  combo_sm_hidden_inline_flex: {
    display: { default: "inline-flex", "@media (min-width: 40rem)": "none" },
  },
  combo_w_4_sm_w_3_h_4_sm_h_3: {
    width: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 3)" },
    height: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 3)" },
  },
  combo_w_4_sm_w_3_5_h_4_sm_h_3_5: {
    width: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 3.5)" },
    height: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 3.5)" },
  },
  combo_toast_w_calc_100vw_2rem_sm_w_auto: {
    width: { default: "calc(100vw - 2rem)", "@media (min-width: 40rem)": "auto" },
  },
  combo_grid_cols_1_sm_grid_cols_2: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 40rem)": "repeat(2,minmax(0,1fr))" },
  },
  combo_lg_hidden_flex_bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_37: {
    display: { default: "flex", "@media (min-width: 64rem)": "none" },
    bottom: { default: "calc(max(0.75rem,env(safe-area-inset-bottom)) + 4.375rem)", "@media (min-width: 40rem)": "calc(.25rem * 4)" },
  },
  combo_hidden_lg_flex: {
    display: { default: "none", "@media (min-width: 64rem)": "flex" },
  },
  combo_grid_cols_2_sm_grid_cols_3_xl_grid_cols_4_gap_2_5_sm_gap_3: {
    gridTemplateColumns: { default: "repeat(2,minmax(0,1fr))", "@media (min-width: 40rem)": "repeat(3,minmax(0,1fr))", "@media (min-width: 80rem)": "repeat(4,minmax(0,1fr))" },
    gap: { default: "calc(.25rem * 2.5)", "@media (min-width: 40rem)": "calc(.25rem * 3)" },
  },
  combo_grid_cols_1_lg_grid_cols_1fr_390px_xl_grid_cols_1fr_420px: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 64rem)": "1fr 390px", "@media (min-width: 80rem)": "1fr 420px" },
  },
  combo_col_span_2_sm_col_span_1: {
    gridColumn: { default: "span 2/span 2", "@media (min-width: 40rem)": "span 1/span 1" },
  },
  combo_grid_cols_2_sm_grid_cols_3: {
    gridTemplateColumns: { default: "repeat(2,minmax(0,1fr))", "@media (min-width: 40rem)": "repeat(3,minmax(0,1fr))" },
  },
  combo_text_xs_sm_text_sm_leading_tight: {
    fontSize: { default: "var(--text-xs)", "@media (min-width: 40rem)": "var(--text-sm)" },
    lineHeight: { default: "var(--leading-tight)", "@media (min-width: 40rem)": "var(--tw-leading,var(--text-sm--line-height))" },
  },
  combo_text_2xl_sm_text_3xl: {
    fontSize: { default: "var(--text-2xl)", "@media (min-width: 40rem)": "var(--text-3xl)" },
    lineHeight: { default: "var(--tw-leading,var(--text-2xl--line-height))", "@media (min-width: 40rem)": "var(--tw-leading,var(--text-3xl--line-height))" },
  },
  combo_text_sm_sm_text_15px: {
    fontSize: { default: "var(--text-sm)", "@media (min-width: 40rem)": "15px" },
  },
  combo_hidden_md_block: {
    display: { default: "none", "@media (min-width: 48rem)": "block" },
  },
  combo_flex_col_lg_flex_row: {
    flexDirection: { default: "column", "@media (min-width: 64rem)": "row" },
  },
  combo_grid_cols_2_lg_grid_cols_4: {
    gridTemplateColumns: { default: "repeat(2,minmax(0,1fr))", "@media (min-width: 64rem)": "repeat(4,minmax(0,1fr))" },
  },
  combo_hidden_print_block: {
    display: { default: "none", "@media print": "block" },
  },
  combo_grid_cols_1_lg_grid_cols_12: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 64rem)": "repeat(12,minmax(0,1fr))" },
  },
  combo_grid_cols_1_sm_grid_cols_3: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 40rem)": "repeat(3,minmax(0,1fr))" },
  },
  combo_grid_cols_2_sm_grid_cols_5: {
    gridTemplateColumns: { default: "repeat(2,minmax(0,1fr))", "@media (min-width: 40rem)": "repeat(5,minmax(0,1fr))" },
  },
  combo_grid_cols_1_lg_grid_cols_2: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 64rem)": "repeat(2,minmax(0,1fr))" },
  },
  combo_grid_cols_1_md_grid_cols_2: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 48rem)": "repeat(2,minmax(0,1fr))" },
  },
  combo_grid_cols_1_md_grid_cols_3: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 48rem)": "repeat(3,minmax(0,1fr))" },
  },
  combo_modal_bottom_middle: {
    placeItems: { default: "end", "@media (min-width: 40rem)": "center" },
  },
  combo_modal_box_width_center: {
    width: { default: "calc(100vw - 2rem)", "@media (min-width: 40rem)": "100%" },
  },
  combo_modal_box_max_h: {
    maxHeight: { default: "calc(100dvh - 0.75rem)", "@media (min-width: 40rem)": "min(88dvh,760px)" },
  },
  combo_modal_box_rounded: {
    borderTopLeftRadius: {
      default: "var(--radius-2xl)",
      "@media (min-width: 40rem)": "var(--radius-2xl)",
    },
    borderTopRightRadius: {
      default: "var(--radius-2xl)",
      "@media (min-width: 40rem)": "var(--radius-2xl)",
    },
    borderBottomLeftRadius: {
      default: "0",
      "@media (min-width: 40rem)": "var(--radius-2xl)",
    },
    borderBottomRightRadius: {
      default: "0",
      "@media (min-width: 40rem)": "var(--radius-2xl)",
    },
  },
});
