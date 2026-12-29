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
  tracking_wider: {
    letterSpacing: "0.05em",
  },
  opacity_80: {
    opacity: ".8",
  },
  border_error_40: {
    borderTopColor: `color-mix(in oklab, ${colors.error} 40%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.error} 40%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.error} 40%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.error} 40%, transparent)`,
  },
  border_error: {
    borderTopColor: `${colors.error}`,
    borderRightColor: `${colors.error}`,
    borderBottomColor: `${colors.error}`,
    borderLeftColor: `${colors.error}`,
  },
  text_base_content_45: {
    color: `color-mix(in oklab, ${colors.baseContent} 45%, transparent)`,
  },
});
