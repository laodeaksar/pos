import * as stylex from "@stylexjs/stylex";
import { colors } from "../tokens.stylex";

export const miscControlStyles = stylex.create({
  select_none: {
    WebkitUserSelect: "none",
    userSelect: "none",
  },
  tabular_nums: {
    "--tw-numeric-spacing": "tabular-nums",
    fontVariantNumeric: "tabular-nums",
  },
  bottom_max_0_75rem_env_safe_area_inset_bottom: {
    bottom: "max(0.75rem,env(safe-area-inset-bottom))",
  },
  bottom_calc_100_0_625rem: {
    bottom: "calc(100% + 0.625rem)",
  },
  w_min_calc_100vw_1_5rem_20rem: {
    width: "min(calc(100vw - 1.5rem),20rem)",
  },
  bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_375rem: {
    bottom: "calc(max(0.75rem,env(safe-area-inset-bottom)) + 4.375rem)",
  },
  border_primary: {
    borderColor: `${colors.primary}`,
  },
  hover_bg_base_200_90: {
    backgroundColor: {
      default: null,
      ":hover": `color-mix(in oklab, ${colors.base200} 90%, transparent)`,
    },
  },
  hover_bg_base_200_80: {
    backgroundColor: {
      default: null,
      ":hover": `color-mix(in oklab, ${colors.base200} 80%, transparent)`,
    },
  },
  tracking_wider: {
    letterSpacing: "0.05em",
  },
  pr_3_5: {
    paddingRight: "calc(.25rem * 3.5)",
  },
  sm_pr_2_5: {
    paddingRight: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 2.5)",
    },
  },
  bg_primary_8: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, transparent)`,
  },
  hover_bg_base_200_60: {
    backgroundColor: {
      default: null,
      ":hover": `color-mix(in oklab, ${colors.base200} 60%, transparent)`,
    },
  },
  bg_primary_5: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 5%, transparent)`,
  },
  hover_border_primary_50: {
    borderColor: {
      default: null,
      ":hover": `color-mix(in oklab, ${colors.primary} 50%, transparent)`,
    },
  },
  hover_bg_base_100: {
    backgroundColor: {
      default: null,
      ":hover": `${colors.base100}`,
    },
  },
  opacity_80: {
    opacity: ".8",
  },
  border_error_40: {
    borderColor: `color-mix(in oklab, ${colors.error} 40%, transparent)`,
  },
  border_error: {
    borderColor: `${colors.error}`,
  },
  text_base_content_45: {
    color: `color-mix(in oklab, ${colors.baseContent} 45%, transparent)`,
  },
  combo_bg_primary_hover_bg_base_200_80_text_primary_content_text_base_content: {
    backgroundColor: {
      default: `${colors.primary}`,
      ":hover": `color-mix(in oklab, ${colors.base200} 80%, transparent)`,
    },
    color: {
      default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
      ":hover": `${colors.baseContent}`,
    },
  },
});
