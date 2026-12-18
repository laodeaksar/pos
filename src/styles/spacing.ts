/*
 * Utilitas spasi StyleX: padding, margin, dan gap dengan properti longhand konsisten.
 */
import * as stylex from "@stylexjs/stylex";

export const spacing = stylex.create({
  neg_mr_1_5: {
    marginRight: "calc(.25rem * -1.5)",
  },
  neg_mt_0_5: {
    marginTop: "calc(.25rem * -.5)",
  },
  first_pt_0: {
    paddingTop: {
      default: null,
      ":first-child": "0",
    },
  },
  first_pt_1: {
    paddingTop: {
      default: null,
      ":first-child": ".25rem",
    },
  },
  gap_0_5: {
    gap: "calc(.25rem * .5)",
  },
  gap_1: {
    gap: ".25rem",
  },
  gap_1_5: {
    gap: "calc(.25rem * 1.5)",
  },
  gap_2: {
    gap: "calc(.25rem * 2)",
  },
  gap_2_5: {
    gap: "calc(.25rem * 2.5)",
  },
  gap_3: {
    gap: "calc(.25rem * 3)",
  },
  gap_4: {
    gap: "calc(.25rem * 4)",
  },
  gap_5: {
    gap: "calc(.25rem * 5)",
  },
  last_pb_0: {
    paddingBottom: {
      default: null,
      ":last-child": "0",
    },
  },
  last_pb_1: {
    paddingBottom: {
      default: null,
      ":last-child": ".25rem",
    },
  },
  m_0: {
    marginTop: "0",
    marginRight: "0",
    marginBottom: "0",
    marginLeft: "0",
  },
  mb_1: {
    marginBottom: ".25rem",
  },
  mb_1_5: {
    marginBottom: "calc(.25rem * 1.5)",
  },
  mb_3: {
    marginBottom: "calc(.25rem * 3)",
  },
  ml_0_5: {
    marginLeft: "calc(.25rem * .5)",
  },
  ml_1_5: {
    marginLeft: "calc(.25rem * 1.5)",
  },
  mt_0_5: {
    marginTop: "calc(.25rem * .5)",
  },
  mt_1: {
    marginTop: ".25rem",
  },
  mt_1_5: {
    marginTop: "calc(.25rem * 1.5)",
  },
  mt_2: {
    marginTop: "calc(.25rem * 2)",
  },
  mt_3: {
    marginTop: "calc(.25rem * 3)",
  },
  mt_4: {
    marginTop: "calc(.25rem * 4)",
  },
  mx_auto: {
    marginLeft: "auto",
    marginRight: "auto",
  },
  p_0: {
    paddingTop: "0",
    paddingRight: "0",
    paddingBottom: "0",
    paddingLeft: "0",
  },
  p_0_5: {
    paddingTop: "calc(.25rem * .5)",
    paddingRight: "calc(.25rem * .5)",
    paddingBottom: "calc(.25rem * .5)",
    paddingLeft: "calc(.25rem * .5)",
  },
  p_1: {
    paddingTop: ".25rem",
    paddingRight: ".25rem",
    paddingBottom: ".25rem",
    paddingLeft: ".25rem",
  },
  p_1_5: {
    paddingTop: "calc(.25rem * 1.5)",
    paddingRight: "calc(.25rem * 1.5)",
    paddingBottom: "calc(.25rem * 1.5)",
    paddingLeft: "calc(.25rem * 1.5)",
  },
  p_2_5: {
    paddingTop: "calc(.25rem * 2.5)",
    paddingRight: "calc(.25rem * 2.5)",
    paddingBottom: "calc(.25rem * 2.5)",
    paddingLeft: "calc(.25rem * 2.5)",
  },
  p_3: {
    paddingTop: "calc(.25rem * 3)",
    paddingRight: "calc(.25rem * 3)",
    paddingBottom: "calc(.25rem * 3)",
    paddingLeft: "calc(.25rem * 3)",
  },
  p_3_5: {
    paddingTop: "calc(.25rem * 3.5)",
    paddingRight: "calc(.25rem * 3.5)",
    paddingBottom: "calc(.25rem * 3.5)",
    paddingLeft: "calc(.25rem * 3.5)",
  },
  p_4: {
    paddingTop: "calc(.25rem * 4)",
    paddingRight: "calc(.25rem * 4)",
    paddingBottom: "calc(.25rem * 4)",
    paddingLeft: "calc(.25rem * 4)",
  },
  p_5: {
    paddingTop: "calc(.25rem * 5)",
    paddingRight: "calc(.25rem * 5)",
    paddingBottom: "calc(.25rem * 5)",
    paddingLeft: "calc(.25rem * 5)",
  },
  p_6: {
    paddingTop: "calc(.25rem * 6)",
    paddingRight: "calc(.25rem * 6)",
    paddingBottom: "calc(.25rem * 6)",
    paddingLeft: "calc(.25rem * 6)",
  },
  pb_0_5: {
    paddingBottom: "calc(.25rem * .5)",
  },
  pb_2_5: {
    paddingBottom: "calc(.25rem * 2.5)",
  },
  pb_3: {
    paddingBottom: "calc(.25rem * 3)",
  },
  pb_36: {
    paddingBottom: "calc(.25rem * 36)",
  },
  pb_safe_action: {
    paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
  },
  pl_5: {
    paddingLeft: "calc(.25rem * 5)",
  },
  pr_1: {
    paddingRight: ".25rem",
  },
  pt_0_5: {
    paddingTop: "calc(.25rem * .5)",
  },
  pt_1: {
    paddingTop: ".25rem",
  },
  pt_1_5: {
    paddingTop: "calc(.25rem * 1.5)",
  },
  pt_12: {
    paddingTop: "calc(.25rem * 12)",
  },
  pt_2: {
    paddingTop: "calc(.25rem * 2)",
  },
  pt_2_5: {
    paddingTop: "calc(.25rem * 2.5)",
  },
  pt_3: {
    paddingTop: "calc(.25rem * 3)",
  },
  pt_8: {
    paddingTop: "calc(.25rem * 8)",
  },
  px_1: {
    paddingLeft: ".25rem",
    paddingRight: ".25rem",
  },
  px_1_5: {
    paddingLeft: "calc(.25rem * 1.5)",
    paddingRight: "calc(.25rem * 1.5)",
  },
  px_2: {
    paddingLeft: "calc(.25rem * 2)",
    paddingRight: "calc(.25rem * 2)",
  },
  px_2_5: {
    paddingLeft: "calc(.25rem * 2.5)",
    paddingRight: "calc(.25rem * 2.5)",
  },
  px_3: {
    paddingLeft: "calc(.25rem * 3)",
    paddingRight: "calc(.25rem * 3)",
  },
  px_3_5: {
    paddingLeft: "calc(.25rem * 3.5)",
    paddingRight: "calc(.25rem * 3.5)",
  },
  px_4: {
    paddingLeft: "calc(.25rem * 4)",
    paddingRight: "calc(.25rem * 4)",
  },
  px_5: {
    paddingLeft: "calc(.25rem * 5)",
    paddingRight: "calc(.25rem * 5)",
  },
  px_6: {
    paddingLeft: "calc(.25rem * 6)",
    paddingRight: "calc(.25rem * 6)",
  },
  py_1: {
    paddingTop: ".25rem",
    paddingBottom: ".25rem",
  },
  py_1_5: {
    paddingTop: "calc(.25rem * 1.5)",
    paddingBottom: "calc(.25rem * 1.5)",
  },
  py_10: {
    paddingTop: "calc(.25rem * 10)",
    paddingBottom: "calc(.25rem * 10)",
  },
  py_12: {
    paddingTop: "calc(.25rem * 12)",
    paddingBottom: "calc(.25rem * 12)",
  },
  py_2: {
    paddingTop: "calc(.25rem * 2)",
    paddingBottom: "calc(.25rem * 2)",
  },
  py_2_5: {
    paddingTop: "calc(.25rem * 2.5)",
    paddingBottom: "calc(.25rem * 2.5)",
  },
  py_3: {
    paddingTop: "calc(.25rem * 3)",
    paddingBottom: "calc(.25rem * 3)",
  },
  py_3_5: {
    paddingTop: "calc(.25rem * 3.5)",
    paddingBottom: "calc(.25rem * 3.5)",
  },
  py_4: {
    paddingTop: "calc(.25rem * 4)",
    paddingBottom: "calc(.25rem * 4)",
  },
  py_6: {
    paddingTop: "calc(.25rem * 6)",
    paddingBottom: "calc(.25rem * 6)",
  },
  list_item_py_3_flush: {
    paddingTop: {
      default: "0.75rem",
      ":first-child": "0",
    },
    paddingBottom: {
      default: "0.75rem",
      ":last-child": "0",
    },
  },
  list_item_py_2_5_flush: {
    paddingTop: {
      default: "0.625rem",
      ":first-child": "0",
    },
    paddingBottom: {
      default: "0.625rem",
      ":last-child": "0",
    },
  },
  list_item_py_3_tight: {
    paddingTop: {
      default: "0.75rem",
      ":first-child": "0.25rem",
    },
    paddingBottom: {
      default: "0.75rem",
      ":last-child": "0.25rem",
    },
  },
});
