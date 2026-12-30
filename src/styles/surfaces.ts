/*
 * Utilitas warna, permukaan, batas, bayangan, transisi, fokus keyboard, dan kertas cetak StyleX.
 */
import * as stylex from "@stylexjs/stylex";
import { colors, radii } from "./tokens.stylex";

export const surfaces = stylex.create({
  active_scale_0_99: {
    scale: {
      default: null,
      ":active": ".99",
    },
  },
  backdrop_blur_1px: {
    "--tw-backdrop-blur": "blur(1px)",
    WebkitBackdropFilter: "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )",
    backdropFilter: "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )",
  },
  backdrop_blur_md: {
    "--tw-backdrop-blur": "blur(var(--blur-md))",
    WebkitBackdropFilter: "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )",
    backdropFilter: "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )",
  },
  backdrop_blur_sm: {
    "--tw-backdrop-blur": "blur(var(--blur-sm))",
    WebkitBackdropFilter: "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )",
    backdropFilter: "var(--tw-backdrop-blur, ) var(--tw-backdrop-brightness, ) var(--tw-backdrop-contrast, ) var(--tw-backdrop-grayscale, ) var(--tw-backdrop-hue-rotate, ) var(--tw-backdrop-invert, ) var(--tw-backdrop-opacity, ) var(--tw-backdrop-saturate, ) var(--tw-backdrop-sepia, )",
  },
  bg_base_100: {
    backgroundColor: `${colors.base100}`,
  },
  bg_base_100_95: {
    backgroundColor: `color-mix(in oklab, ${colors.base100} 95%, transparent)`,
  },
  bg_base_200: {
    backgroundColor: `${colors.base200}`,
  },
  bg_base_200_35: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 35%, transparent)`,
  },
  bg_base_200_40: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 40%, transparent)`,
  },
  bg_base_200_50: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 50%, transparent)`,
  },
  bg_base_200_60: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 60%, transparent)`,
  },
  bg_base_200_70: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 70%, transparent)`,
  },
  bg_base_200_80: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 80%, transparent)`,
  },
  bg_base_300: {
    backgroundColor: `${colors.base300}`,
  },
  bg_base_content_15: {
    backgroundColor: `color-mix(in oklab, ${colors.baseContent} 15%, transparent)`,
  },
  bg_base_content_20: {
    backgroundColor: `color-mix(in oklab, ${colors.baseContent} 20%, transparent)`,
  },
  bg_error_10: {
    backgroundColor: `color-mix(in oklab, ${colors.error} 10%, transparent)`,
  },
  bg_error_5: {
    backgroundColor: `color-mix(in oklab, ${colors.error} 5%, transparent)`,
  },
  bg_gray_100: {
    backgroundColor: `var(--color-gray-100)`,
  },
  bg_neutral_50: {
    backgroundColor: `color-mix(in oklab, ${colors.neutral} 50%, transparent)`,
  },
  bg_primary: {
    backgroundColor: `${colors.primary}`,
  },
  bg_primary_10: {
    backgroundColor: `color-mix(in oklab, ${colors.primary} 10%, transparent)`,
  },
  bg_success_10: {
    backgroundColor: `color-mix(in oklab, ${colors.success} 10%, transparent)`,
  },
  bg_success_5: {
    backgroundColor: `color-mix(in oklab, ${colors.success} 5%, transparent)`,
  },
  bg_warning_15: {
    backgroundColor: `color-mix(in oklab, ${colors.warning} 15%, transparent)`,
  },
  bg_warning_5: {
    backgroundColor: `color-mix(in oklab, ${colors.warning} 5%, transparent)`,
  },
  border: {
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
  },
  border_0: {
    borderTopWidth: "0px",
    borderRightWidth: "0px",
    borderBottomWidth: "0px",
    borderLeftWidth: "0px",
    borderTopStyle: "none",
    borderRightStyle: "none",
    borderBottomStyle: "none",
    borderLeftStyle: "none",
  },
  border_b: {
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
  },
  border_base_300: {
    borderTopColor: `${colors.base300}`,
    borderRightColor: `${colors.base300}`,
    borderBottomColor: `${colors.base300}`,
    borderLeftColor: `${colors.base300}`,
  },
  border_base_300_70: {
    borderTopColor: `color-mix(in oklab, ${colors.base300} 70%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.base300} 70%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.base300} 70%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.base300} 70%, transparent)`,
  },
  border_collapse: {
    borderCollapse: "collapse",
  },
  border_dashed: {
    borderTopStyle: "dashed",
    borderRightStyle: "dashed",
    borderBottomStyle: "dashed",
    borderLeftStyle: "dashed",
  },
  border_error_30: {
    borderTopColor: `color-mix(in oklab, ${colors.error} 30%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.error} 30%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.error} 30%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.error} 30%, transparent)`,
  },
  border_gray_300: {
    borderTopColor: `var(--color-gray-300)`,
    borderRightColor: `var(--color-gray-300)`,
    borderBottomColor: `var(--color-gray-300)`,
    borderLeftColor: `var(--color-gray-300)`,
  },
  border_neutral_300: {
    borderTopColor: `var(--color-neutral-300)`,
    borderRightColor: `var(--color-neutral-300)`,
    borderBottomColor: `var(--color-neutral-300)`,
    borderLeftColor: `var(--color-neutral-300)`,
  },
  border_neutral_400: {
    borderTopColor: `var(--color-neutral-400)`,
    borderRightColor: `var(--color-neutral-400)`,
    borderBottomColor: `var(--color-neutral-400)`,
    borderLeftColor: `var(--color-neutral-400)`,
  },
  border_success_30: {
    borderTopColor: `color-mix(in oklab, ${colors.success} 30%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.success} 30%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.success} 30%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.success} 30%, transparent)`,
  },
  border_success_40: {
    borderTopColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
  },
  border_t: {
    borderTopWidth: "1px",
    borderTopStyle: "solid",
  },
  border_warning_40: {
    borderTopColor: `color-mix(in oklab, ${colors.warning} 40%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.warning} 40%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.warning} 40%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.warning} 40%, transparent)`,
  },
  border_warning_50: {
    borderTopColor: `color-mix(in oklab, ${colors.warning} 50%, transparent)`,
    borderRightColor: `color-mix(in oklab, ${colors.warning} 50%, transparent)`,
    borderBottomColor: `color-mix(in oklab, ${colors.warning} 50%, transparent)`,
    borderLeftColor: `color-mix(in oklab, ${colors.warning} 50%, transparent)`,
  },
  cursor_pointer: {
    cursor: "pointer",
  },
  focus_visible_outline_2: {
    outlineStyle: {
      default: null,
      ":focus-visible": "solid",
    },
    outlineWidth: {
      default: null,
      ":focus-visible": "2px",
    },
  },
  focus_visible_outline_offset_2: {
    outlineOffset: {
      default: null,
      ":focus-visible": "2px",
    },
  },
  focus_visible_outline_primary: {
    outlineColor: {
      default: null,
      ":focus-visible": `${colors.primary}`,
    },
  },
  hover_bg_base_200: {
    backgroundColor: {
      default: null,
      ":hover": `${colors.base200}`,
    },
  },
  hover_bg_base_200_45: {
    backgroundColor: {
      default: null,
      ":hover": `color-mix(in oklab, ${colors.base200} 45%, transparent)`,
    },
  },
  hover_bg_error_10: {
    backgroundColor: {
      default: null,
      ":hover": `color-mix(in oklab, ${colors.error} 10%, transparent)`,
    },
  },
  hover_text_error: {
    color: {
      default: null,
      ":hover": `${colors.error}`,
    },
  },
  opacity_70: {
    opacity: ".7",
  },
  pointer_events_auto: {
    pointerEvents: "auto",
  },
  pointer_events_none: {
    pointerEvents: "none",
  },
  receipt_paper: {
    color: "#111827",
    backgroundColor: "#fff",
    width: "58mm",
    maxWidth: "100%",
    fontFamily: "Geist Mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
  },
  report_print_sheet: {
    color: "#111827",
    backgroundColor: "#fff",
  },
  rounded: {
    borderRadius: ".25rem",
  },
  rounded_2xl: {
    borderRadius: `var(--radius-2xl)`,
  },
  rounded_box: {
    borderRadius: `${radii.box}`,
  },
  rounded_full: {
    borderRadius: "2147483647px",
  },
  rounded_lg: {
    borderRadius: `var(--radius-lg)`,
  },
  rounded_md: {
    borderRadius: `var(--radius-md)`,
  },
  rounded_t_2xl: {
    borderTopLeftRadius: `var(--radius-2xl)`,
    borderTopRightRadius: `var(--radius-2xl)`,
  },
  rounded_xl: {
    borderRadius: `var(--radius-xl)`,
  },
  shadow_lg: {
    "--tw-shadow": "0 10px 15px -3px var(--tw-shadow-color,#0000001a), 0 4px 6px -4px var(--tw-shadow-color,#0000001a)",
    boxShadow: "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)",
  },
  shadow_md: {
    "--tw-shadow": "0 4px 6px -1px var(--tw-shadow-color,#0000001a), 0 2px 4px -2px var(--tw-shadow-color,#0000001a)",
    boxShadow: "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)",
  },
  shadow_sm: {
    "--tw-shadow": "0 1px 3px 0 var(--tw-shadow-color,#0000001a), 0 1px 2px -1px var(--tw-shadow-color,#0000001a)",
    boxShadow: "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)",
  },
  shadow_xl: {
    "--tw-shadow": "0 20px 25px -5px var(--tw-shadow-color,#0000001a), 0 8px 10px -6px var(--tw-shadow-color,#0000001a)",
    boxShadow: "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)",
  },
  shadow_xs: {
    "--tw-shadow": "0 1px 2px 0 var(--tw-shadow-color,#0000000d)",
    boxShadow: "var(--tw-inset-shadow), var(--tw-inset-ring-shadow), var(--tw-ring-offset-shadow), var(--tw-ring-shadow), var(--tw-shadow)",
  },
  text_balance: {
    textWrap: "balance",
  },
  text_error: {
    color: `${colors.errorText}`,
  },
  text_gray_500: {
    color: `var(--color-gray-500)`,
  },
  text_gray_600: {
    color: `var(--color-gray-600)`,
  },
  text_gray_700: {
    color: `var(--color-gray-700)`,
  },
  text_gray_900: {
    color: `var(--color-gray-900)`,
  },
  text_info: {
    color: `${colors.infoText}`,
  },
  text_neutral_500: {
    color: `var(--color-neutral-500)`,
  },
  text_neutral_600: {
    color: `var(--color-neutral-600)`,
  },
  text_primary: {
    color: `${colors.primary}`,
  },
  text_primary_content: {
    color: `${colors.primaryContent}`,
  },
  text_success: {
    color: `${colors.successText}`,
  },
  text_warning: {
    color: `${colors.warningText}`,
  },
  transition_colors: {
    transitionProperty: "color,background-color,border-color,outline-color,text-decoration-color,fill,stroke,--tw-gradient-from,--tw-gradient-via,--tw-gradient-to",
    transitionTimingFunction: "var(--tw-ease,cubic-bezier(.4,0,.2,1))",
    transitionDuration: "var(--tw-duration,150ms)",
  },
  transition_transform: {
    transitionProperty: "transform,translate,scale,rotate",
    transitionTimingFunction: "var(--tw-ease,cubic-bezier(.4,0,.2,1))",
    transitionDuration: "var(--tw-duration,150ms)",
  },
  border_t_dashed: {
    borderTopWidth: "1px",
    borderTopStyle: "dashed",
  },
  border_b_dashed: {
    borderBottomWidth: "1px",
    borderBottomStyle: "dashed",
  },
  focus_ring: {
    outlineStyle: {
      default: null,
      ":focus-visible": "solid",
    },
    outlineWidth: {
      default: null,
      ":focus-visible": "2px",
    },
    outlineOffset: {
      default: null,
      ":focus-visible": "2px",
    },
    outlineColor: {
      default: null,
      ":focus-visible": `${colors.primary}`,
    },
  },
  border_default: {
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopColor: `${colors.base300}`,
    borderRightColor: `${colors.base300}`,
    borderBottomColor: `${colors.base300}`,
    borderLeftColor: `${colors.base300}`,
  },
  border_t_default: {
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: `${colors.base300}`,
  },
  border_b_default: {
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: `${colors.base300}`,
  },
});
