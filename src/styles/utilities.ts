import * as stylex from '@stylexjs/stylex';
import { colors, radii } from './tokens.stylex';

// Generated from the computed Tailwind/daisyUI stylesheet of the pre-migration build.
// Values are copied declarations, not approximations. Do not edit by hand lightly.
// StyleXStyles tidak mencakup gaya dengan custom property daisyUI lama
// (--btn-color, --input-color, dst), jadi prop className memakai alias ini.
export type SxStyles =
  | Parameters<typeof stylex.props>[number]
  | readonly (object | false | null | undefined)[]
  | object
  | false
  | null
  | undefined;

export const u = stylex.create({
  neg_mr_1_5: {
    marginRight: "calc(.25rem * -1.5)",
  },
  neg_mt_0_5: {
    marginTop: "calc(.25rem * -.5)",
  },
  neg_right_2_5: {
    right: "calc(.25rem * -2.5)",
  },
  neg_top_2: {
    top: "calc(.25rem * -2)",
  },
  absolute: {
    position: "absolute",
  },
  active_scale_0_99: {
    scale: {
      default: null,
      ":active": ".99",
    },
  },
  alert: {
    "--alert-border-color": `${colors.base200}`,
    borderRadius: `${radii.box}`,
    color: `${colors.baseContent}`,
    backgroundColor: `var(--alert-color,${colors.base200})`,
    textAlign: "start",
    backgroundSize: "auto, calc(0 * 33%)",
    backgroundImage: "none, none",
    boxShadow: `0 3px 0 -2px oklch(100% 0 0 / calc(0 * .08)) inset, 0 1px color-mix(in oklab, color-mix(in oklab, #000 20%, var(--alert-color,${colors.base200})) calc(0 * 20%), #0000), 0 4px 3px -2px oklch(0% 0 0 / calc(0 * .08))`,
    borderStyle: "solid",
    gridTemplateColumns: "auto",
    gridAutoFlow: "column",
    justifyContent: "start",
    placeItems: "center start",
    gap: "1rem",
    paddingBlock: ".75rem",
    paddingInline: "1rem",
    fontSize: ".875rem",
    lineHeight: "1.25rem",
    display: "grid",
    borderWidth: "1px",
    borderColor: `var(--alert-border-color,${colors.base200})`,
  },
  alert_error: {
    color: `${colors.errorContent}`,
    "--alert-border-color": `${colors.error}`,
    "--alert-color": `${colors.error}`,
  },
  alert_info: {
    color: `${colors.infoContent}`,
    "--alert-border-color": `${colors.info}`,
    "--alert-color": `${colors.info}`,
  },
  alert_soft: {
    color: `var(--alert-color,${colors.baseContent})`,
    backgroundColor: `color-mix(in oklab, var(--alert-color,${colors.baseContent}) 8%, ${colors.base100})`,
    "--alert-border-color": `color-mix(in oklab, var(--alert-color,${colors.baseContent}) 10%, ${colors.base100})`,
    boxShadow: "none",
    backgroundImage: "none",
  },
  alert_success: {
    color: `${colors.successContent}`,
    "--alert-border-color": `${colors.success}`,
    "--alert-color": `${colors.success}`,
  },
  alert_warning: {
    color: `${colors.warningContent}`,
    "--alert-border-color": `${colors.warning}`,
    "--alert-color": `${colors.warning}`,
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
  badge: {
    borderRadius: `${radii.selector}`,
    verticalAlign: "middle",
    color: "var(--badge-fg)",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: `var(--badge-color,${colors.base200})`,
    backgroundSize: "auto, calc(0 * 100%)",
    backgroundImage: "none, none",
    backgroundColor: "var(--badge-bg)",
    "--badge-bg": `var(--badge-color,${colors.base100})`,
    "--badge-fg": `${colors.baseContent}`,
    "--size": "calc(.25rem * 6)",
    width: "fit-content",
    height: "var(--size)",
    paddingInline: "calc(var(--size) / 2 - 1px)",
    flexShrink: "0",
    justifyContent: "center",
    alignItems: "center",
    gap: ".5rem",
    fontSize: ".875rem",
    display: "inline-flex",
  },
  badge_error: {
    "--badge-color": `${colors.error}`,
    "--badge-fg": `${colors.errorContent}`,
  },
  badge_ghost: {
    borderColor: `${colors.base200}`,
    backgroundColor: `${colors.base200}`,
    color: `${colors.baseContent}`,
    backgroundImage: "none",
  },
  badge_info: {
    "--badge-color": `${colors.info}`,
    "--badge-fg": `${colors.infoContent}`,
  },
  badge_md: {
    "--size": "calc(.25rem * 6)",
    fontSize: ".875rem",
  },
  badge_neutral: {
    "--badge-color": `${colors.neutral}`,
    "--badge-fg": `${colors.neutralContent}`,
  },
  badge_primary: {
    "--badge-color": `${colors.primary}`,
    "--badge-fg": `${colors.primaryContent}`,
  },
  badge_secondary: {
    "--badge-color": `${colors.secondary}`,
    "--badge-fg": `${colors.secondaryContent}`,
  },
  badge_sm: {
    "--size": "calc(.25rem * 5)",
    fontSize: ".75rem",
  },
  badge_soft: {
    color: `var(--badge-color,${colors.baseContent})`,
    backgroundColor: `color-mix(in oklab, var(--badge-color,${colors.baseContent}) 8%, ${colors.base100})`,
    borderColor: `color-mix(in oklab, var(--badge-color,${colors.baseContent}) 10%, ${colors.base100})`,
    backgroundImage: "none",
  },
  badge_success: {
    "--badge-color": `${colors.success}`,
    "--badge-fg": `${colors.successContent}`,
  },
  badge_warning: {
    "--badge-color": `${colors.warning}`,
    "--badge-fg": `${colors.warningContent}`,
  },
  badge_xs: {
    "--size": "calc(.25rem * 4)",
    fontSize: ".625rem",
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
  bg_base_200_95: {
    backgroundColor: `color-mix(in oklab, ${colors.base200} 95%, transparent)`,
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
  bg_transparent: {
    backgroundColor: "#0000",
  },
  bg_warning: {
    backgroundColor: `${colors.warning}`,
  },
  bg_warning_15: {
    backgroundColor: `color-mix(in oklab, ${colors.warning} 15%, transparent)`,
  },
  bg_warning_5: {
    backgroundColor: `color-mix(in oklab, ${colors.warning} 5%, transparent)`,
  },
  block: {
    display: "block",
  },
  border: {
    borderStyle: "var(--tw-border-style)",
    borderWidth: "1px",
  },
  border_0: {
    borderStyle: "var(--tw-border-style)",
    borderWidth: "0",
  },
  border_b: {
    borderBottomStyle: "var(--tw-border-style)",
    borderBottomWidth: "1px",
  },
  border_base_300: {
    borderColor: `${colors.base300}`,
  },
  border_base_300_70: {
    borderColor: `color-mix(in oklab, ${colors.base300} 70%, transparent)`,
  },
  border_collapse: {
    borderCollapse: "collapse",
  },
  border_dashed: {
    "--tw-border-style": "dashed",
    borderStyle: "dashed",
  },
  border_error_30: {
    borderColor: `color-mix(in oklab, ${colors.error} 30%, transparent)`,
  },
  border_gray_300: {
    borderColor: `var(--color-gray-300)`,
  },
  border_neutral_300: {
    borderColor: `var(--color-neutral-300)`,
  },
  border_neutral_400: {
    borderColor: `var(--color-neutral-400)`,
  },
  border_success_30: {
    borderColor: `color-mix(in oklab, ${colors.success} 30%, transparent)`,
  },
  border_success_40: {
    borderColor: `color-mix(in oklab, ${colors.success} 40%, transparent)`,
  },
  border_t: {
    borderTopStyle: "var(--tw-border-style)",
    borderTopWidth: "1px",
  },
  border_warning_40: {
    borderColor: `color-mix(in oklab, ${colors.warning} 40%, transparent)`,
  },
  border_warning_50: {
    borderColor: `color-mix(in oklab, ${colors.warning} 50%, transparent)`,
  },
  break_all: {
    wordBreak: "break-all",
  },
  btn: {
    cursor: "pointer",
    backgroundColor: "var(--btn-bg)",
    color: {
      default: "var(--btn-fg)",
      ":hover": "var(--btn-fg)",
    },
    "--tw-outline-style": "none",
    outlineStyle: {
      default: "none",
      ":focus-visible": "solid",
    },
    boxShadow: "var(--btn-inset) inset, var(--btn-shadow)",
    "--size": "calc(.25rem * 10)",
    "--btn-p": "1rem",
    "--btn-fg": `${colors.baseContent}`,
    textAlign: "center",
    verticalAlign: "middle",
    outlineOffset: "2px",
    webkitUserSelect: "none",
    WebkitUserSelect: "none",
    userSelect: "none",
    borderWidth: "1px",
    touchAction: "manipulation",
    "--btn-bg": {
      default: `var(--btn-color,${colors.base200})`,
      ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)`,
    },
    "--btn-border": {
      default: `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 calc(0 * 5%))`,
      ":hover": "color-mix(in oklab, var(--btn-bg), #000 calc(0 * 5%))",
    },
    borderStartStartRadius: `var(--join-ss,${radii.field})`,
    borderStartEndRadius: `var(--join-se,${radii.field})`,
    borderEndEndRadius: `var(--join-ee,${radii.field})`,
    borderEndStartRadius: `var(--join-es,${radii.field})`,
    flexWrap: "nowrap",
    flexShrink: "0",
    justifyContent: "center",
    alignItems: "center",
    gap: ".375rem",
    fontWeight: "600",
    transitionProperty: "color,background-color,border-color,box-shadow,transform",
    transitionDuration: ".2s",
    transitionTimingFunction: "cubic-bezier(0,0,.2,1)",
    display: "inline-flex",
    "--btn-soft-bg": "initial",
    "--btn-shadow": {
      default: "0 3px 2px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000), 0 4px 3px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000)",
      ":hover": "0 3px 2px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000), 0 4px 3px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000)",
    },
    "--btn-inset": {
      default: "0 .5px 0 .5px oklch(100% 0 0 / calc(0 * 6%))",
      ":hover": "0 .5px 0 .5px oklch(100% 0 0 / calc(0 * 6%))",
    },
    height: "var(--size)",
    paddingInline: "var(--btn-p)",
    fontSize: "var(--fontsize,.875rem)",
    borderColor: "var(--btn-border)",
    borderStyle: "var(--btn-border-style,solid)",
    outlineColor: `var(--btn-color,${colors.baseContent})`,
    "--tw-prose-links": "var(--btn-fg)",
    backgroundImage: "none, none",
    backgroundSize: "auto, calc(var(--noise,0) * 100%)",
    textShadow: "0 .5px oklch(100% 0 0 / calc(0 * .15))",
    gridTemplateColumns: "minmax(auto,1fr) auto",
    "--btn-border-style": {
      default: null,
      ":hover": "solid",
    },
    isolation: {
      default: null,
      ":focus-visible": "isolate",
    },
    outlineWidth: {
      default: null,
      ":focus-visible": "2px",
    },
  },
  btn_accent: {
    "--btn-color": `${colors.accent}`,
    "--btn-fg": `${colors.accentContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_circle: {
    width: "var(--size)",
    height: "var(--size)",
    borderRadius: "2147483647px",
    paddingInline: "0",
  },
  btn_error: {
    "--btn-color": `${colors.error}`,
    "--btn-fg": `${colors.errorContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_ghost: {
    "--btn-bg": "#0000",
    color: `var(--btn-rest-fg,var(--btn-color,${colors.baseContent}))`,
    "--btn-border": "#0000",
    "--btn-inset": "0 0 0 0 oklch(0% 0 0/0)",
    "--btn-shadow": "0 0 0 0 oklch(0% 0 0/0)",
    backgroundImage: "none",
  },
  btn_lg: {
    "--fontsize": "1.125rem",
    "--btn-p": "1.25rem",
    "--size": "calc(.25rem * 12)",
  },
  btn_neutral: {
    "--btn-color": `${colors.neutral}`,
    "--btn-fg": `${colors.neutralContent}`,
    "--btn-soft-bg": `${colors.neutralContent} 80%`,
    "--btn-rest-fg": "initial",
  },
  btn_outline: {
    "--btn-bg": "#0000",
    color: `var(--btn-rest-fg,var(--btn-color,${colors.baseContent}))`,
    "--btn-border": `var(--btn-color,${colors.baseContent})`,
    "--btn-border-style": "solid",
    "--btn-inset": "0 0 0 0 oklch(0% 0 0/0)",
    "--btn-shadow": "0 0 0 0 oklch(0% 0 0/0)",
    backgroundImage: "none",
  },
  btn_primary: {
    "--btn-color": `${colors.primary}`,
    "--btn-fg": `${colors.primaryContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_secondary: {
    "--btn-color": `${colors.secondary}`,
    "--btn-fg": `${colors.secondaryContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_sm: {
    "--fontsize": ".75rem",
    "--btn-p": ".75rem",
    "--size": "calc(.25rem * 8)",
  },
  btn_square: {
    width: "var(--size)",
    height: "var(--size)",
    paddingInline: "0",
  },
  btn_success: {
    "--btn-color": `${colors.success}`,
    "--btn-fg": `${colors.successContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_warning: {
    "--btn-color": `${colors.warning}`,
    "--btn-fg": `${colors.warningContent}`,
    "--btn-soft-bg": "initial",
  },
  btn_xs: {
    "--fontsize": ".6875rem",
    "--btn-p": ".5rem",
    "--size": "calc(.25rem * 6)",
  },
  card: {
    borderRadius: `${radii.box}`,
    flexDirection: "column",
    display: "flex",
    position: "relative",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "outline .2s ease-in-out",
    },
    outlineOffset: "2px",
    outline: "2px solid #0000",
    outlineColor: {
      default: null,
      ":focus-visible": "currentColor",
    },
  },
  card_body: {
    padding: "var(--card-p,1.5rem)",
    fontSize: "var(--card-fs,.875rem)",
    flexDirection: "column",
    flex: "auto",
    gap: ".5rem",
    display: "flex",
  },
  checkbox: {
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    opacity: {
      default: null,
      ":disabled": ".2",
    },
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: `var(--input-color,color-mix(in oklab, ${colors.baseContent} 20%, #0000))`,
    appearance: "none",
    borderRadius: `${radii.selector}`,
    verticalAlign: "middle",
    color: `${colors.baseContent}`,
    boxShadow: {
      default: "0 1px oklch(0% 0 0 / calc(0 * .1)) inset, 0 0 #0000 inset, 0 0 #0000",
      ":checked": "0 0 #0000 inset, 0 8px 0 -4px oklch(100% 0 0 / calc(0 * .1)) inset, 0 1px oklch(0% 0 0 / calc(0 * .1))",
    },
    flexShrink: "0",
    padding: ".25rem",
    display: {
      default: "inline-block",
    },
    position: "relative",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "background-color .2s,box-shadow .2s",
    },
    "--size": "calc(.25rem * 6)",
    width: {
      default: "var(--size)",
    },
    height: {
      default: "var(--size)",
    },
    backgroundSize: "auto, calc(0 * 100%)",
    backgroundImage: "none, none",
    "--tw-content": {
      default: null,
    },
    content: {
      default: null,
    },
    backgroundColor: {
      default: null,
      ":checked": "var(--input-color,#0000)",
      ":indeterminate": `var(--input-color,color-mix(in oklab, ${colors.baseContent} 20%, #0000))`,
    },
    rotate: {
      default: null,
    },
    clipPath: {
      default: null,
    },
    fontSize: {
      default: null,
    },
    lineHeight: {
      default: null,
    },
    outline: {
      default: null,
      ":focus-visible": "2px solid var(--input-color,currentColor)",
    },
    outlineOffset: {
      default: null,
      ":focus-visible": "2px",
    },
    "::before": {
      opacity: "0",
      boxShadow: "0px 3px 0 0px oklch(100% 0 0 / calc(0 * .1)) inset",
      display: "block",
      width: "100%",
      height: "100%",
      "--tw-content": "\"\"",
      content: "var(--tw-content)",
      backgroundColor: "currentColor",
      rotate: "45deg",
      clipPath: "polygon(20% 100%,20% 80%,50% 80%,50% 80%,70% 80%,70% 100%)",
      fontSize: "1rem",
      lineHeight: ".75",
    },
  },
  checkbox_primary: {
    color: `${colors.primaryContent}`,
    "--input-color": `${colors.primary}`,
  },
  col_span_2: {
    gridColumn: "span 2/span 2",
  },
  cursor_pointer: {
    cursor: "pointer",
  },
  duration_150: {
    "--tw-duration": ".15s",
    transitionDuration: ".15s",
  },
  empty_hidden: {
    display: {
      default: null,
      ":empty": "none",
    },
  },
  filter: {
    flexWrap: "wrap",
    display: "flex",
    filter: "var(--tw-blur, ) var(--tw-brightness, ) var(--tw-contrast, ) var(--tw-grayscale, ) var(--tw-hue-rotate, ) var(--tw-invert, ) var(--tw-saturate, ) var(--tw-sepia, ) var(--tw-drop-shadow, )",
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
    flexWrap: "nowrap!important",
  },
  flex_wrap: {
    flexWrap: "wrap",
  },
  focus_visible_outline_2: {
    outlineStyle: {
      default: null,
      ":focus-visible": "var(--tw-outline-style)",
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
  font_bold: {
    "--tw-font-weight": "var(--font-weight-bold)",
    fontWeight: "var(--font-weight-bold)",
  },
  font_medium: {
    "--tw-font-weight": "var(--font-weight-medium)",
    fontWeight: "var(--font-weight-medium)",
  },
  font_money: {
    fontVariantNumeric: "tabular-nums",
    fontFamily: "Geist Mono,ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace",
  },
  font_mono: {
    fontFamily: "var(--font-mono)",
  },
  font_semibold: {
    "--tw-font-weight": "var(--font-weight-semibold)",
    fontWeight: "var(--font-weight-semibold)",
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
  hover_text_base_content: {
    color: {
      default: null,
      ":hover": `${colors.baseContent}`,
    },
  },
  hover_text_primary: {
    color: {
      default: null,
      ":hover": `${colors.primary}`,
    },
  },
  hover_underline: {
    textDecorationLine: {
      default: null,
      ":hover": "underline",
    },
  },
  inline: {
    display: "inline",
  },
  inline_flex: {
    display: "inline-flex",
  },
  input: {
    appearance: "none",
    backgroundColor: `${colors.base100}`,
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    "--size": "calc(.25rem * var(--in-size-mul,10))",
    "--input-color": {
      default: `color-mix(in oklab, ${colors.baseContent} 20%, #0000)`,
      ":focus": `${colors.baseContent}`,
      ":focus-within": `${colors.baseContent}`,
    },
    flexShrink: "1",
    alignItems: "center",
    gap: ".5rem",
    paddingInline: ".75rem",
    display: "inline-flex",
    position: "relative",
    cursor: "text",
    width: "clamp(3rem,20rem,100%)",
    height: "var(--size)",
    fontSize: "max(var(--font-size,0rem), var(--font-size-min,.875rem))",
    touchAction: "manipulation",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "var(--input-color,#0000)",
    boxShadow: {
      default: "0 1px color-mix(in oklab, var(--input-color) calc(0 * 10%), #0000) inset, 0 -1px oklch(100% 0 0 / calc(0 * .1)) inset",
      ":focus": "0 1px color-mix(in oklab, var(--input-color) calc(0 * 10%), #0000)",
      ":focus-within": "0 1px color-mix(in oklab, var(--input-color) calc(0 * 10%), #0000)",
    },
    borderStartStartRadius: `var(--join-ss,${radii.field})`,
    borderStartEndRadius: `var(--join-se,${radii.field})`,
    borderEndEndRadius: `var(--join-ee,${radii.field})`,
    borderEndStartRadius: `var(--join-es,${radii.field})`,
    marginInlineEnd: {
      default: null,
    },
    insetInlineEnd: {
      default: null,
    },
    outline: {
      default: null,
      ":focus": "2px solid var(--input-color)",
      ":focus-within": "2px solid var(--input-color)",
    },
    outlineOffset: {
      default: null,
      ":focus": "2px",
      ":focus-within": "2px",
    },
    "--font-size": {
      default: null,
    },
  },
  input_sm: {
    "--in-size-mul": "8",
    "--font-size-min": ".75rem",
    "--spin-my": "-2",
    height: "calc(.25rem * 8)",
    fontSize: ".75rem",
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
    borderStyle: "solid",
    borderWidth: "var(--border,1px)",
    borderStartStartRadius: "var(--join-ss)",
    borderStartEndRadius: "var(--join-se)",
    borderEndEndRadius: "var(--join-ee)",
    borderEndStartRadius: "var(--join-es)",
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
  label: {
    whiteSpace: "nowrap",
    color: "color-mix(in oklab, currentcolor 60%, transparent)",
    alignItems: "center",
    gap: ".375rem",
    display: "inline-flex",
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
  leading_none: {
    "--tw-leading": "1",
    lineHeight: "1",
  },
  leading_relaxed: {
    "--tw-leading": "var(--leading-relaxed)",
    lineHeight: "var(--leading-relaxed)",
  },
  leading_snug: {
    "--tw-leading": "var(--leading-snug)",
    lineHeight: "var(--leading-snug)",
  },
  leading_tight: {
    "--tw-leading": "var(--leading-tight)",
    lineHeight: "var(--leading-tight)",
  },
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
  line_clamp_2: {
    WebkitLineClamp: "2",
    WebkitBoxOrient: "vertical",
    display: "-webkit-box",
    overflow: "hidden",
  },
  list_decimal: {
    listStyleType: "decimal",
  },
  loading: {
    pointerEvents: "none",
    aspectRatio: "1",
    verticalAlign: "middle",
    width: "calc(.25rem * 6)",
    backgroundColor: "currentColor",
    flexShrink: "0",
    display: "inline-block",
    WebkitMaskImage: {
      default: "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='8s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
      "@media (prefers-reduced-motion: no-preference)": "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='2s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
    },
    maskImage: {
      default: "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='8s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
      "@media (prefers-reduced-motion: no-preference)": "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='2s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
    },
    WebkitMaskPosition: "50%",
    maskPosition: "50%",
    WebkitMaskSize: "100%",
    maskSize: "100%",
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
  },
  loading_md: {
    width: "calc(.25rem * 6)",
  },
  loading_spinner: {
    WebkitMaskImage: {
      default: "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='8s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
      "@media (prefers-reduced-motion: no-preference)": "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='2s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
    },
    maskImage: {
      default: "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='8s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='6s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
      "@media (prefers-reduced-motion: no-preference)": "url(\"data:image/svg+xml,%3Csvg width='24' height='24' stroke='black' viewBox='0 0 24 24' xmlns='http://www.w3.org/2000/svg'%3E%3Cg transform-origin='center'%3E%3Ccircle cx='12' cy='12' r='9.5' fill='none' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='2s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dasharray' values='0,150;42,150;42,150' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3Canimate attributeName='stroke-dashoffset' values='0;-16;-59' keyTimes='0;0.475;1' dur='1.5s' repeatCount='indefinite'/%3E%3C/circle%3E%3C/g%3E%3C/svg%3E\")",
    },
  },
  loading_xs: {
    width: "calc(.25rem * 4)",
  },
  m_0: {
    margin: "0",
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
  max_w_180px: {
    maxWidth: "180px",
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
  mb_1: {
    marginBottom: ".25rem",
  },
  mb_1_5: {
    marginBottom: "calc(.25rem * 1.5)",
  },
  mb_3: {
    marginBottom: "calc(.25rem * 3)",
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
  menu: {
    "--menu-active-fg": `${colors.neutralContent}`,
    "--menu-active-bg": `${colors.neutral}`,
    flexFlow: "column wrap",
    width: "fit-content",
    padding: ".5rem",
    fontSize: ".875rem",
    display: "flex",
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
  min_w_4: {
    minWidth: "calc(.25rem * 4)",
  },
  min_w_6: {
    minWidth: "calc(.25rem * 6)",
  },
  min_w_8: {
    minWidth: "calc(.25rem * 8)",
  },
  min_w_9: {
    minWidth: "calc(.25rem * 9)",
  },
  ml_0_5: {
    marginLeft: "calc(.25rem * .5)",
  },
  ml_1_5: {
    marginLeft: "calc(.25rem * 1.5)",
  },
  modal: {
    pointerEvents: {
      default: "none",
      ":target": "auto",
    },
    visibility: {
      default: "hidden",
      ":target": "visible",
    },
    opacity: {
      default: null,
      ":target": "1",
    },
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "overlay .3s allow-discrete, visibility .3s allow-discrete, background-color .3s ease-out, opacity .1s ease-out",
    },
    backgroundColor: {
      default: "#0000",
      ":target": "oklch(0% 0 0/.4)",
    },
    translate: {
      default: null,
      ":target": "0",
    },
    scale: {
      default: null,
      ":target": "1",
    },
    "--page-scroll-lock": {
      default: null,
    },
    width: "100%",
    maxWidth: "none",
    height: "100%",
    maxHeight: "none",
    color: "inherit",
    placeItems: "center",
    gridTemplateColumns: "minmax(0, 1fr)",
    margin: "0",
    padding: "0",
    display: {
      default: "grid",
    },
    position: "fixed",
    inset: "0",
    overscrollBehavior: "contain",
    zIndex: "999",
    scrollbarGutter: "auto",
    overflow: "clip",
  },
  modal_action: {
    justifyContent: "flex-end",
    gap: ".5rem",
    marginTop: "1.5rem",
    display: "flex",
  },
  modal_backdrop: {
    color: "#0000",
    zIndex: "-1",
    gridRowStart: "1",
    gridColumnStart: "1",
    placeSelf: "stretch stretch",
    display: "grid",
  },
  modal_bottom: {
    placeItems: "end",
  },
  modal_box: {
    backgroundColor: `${colors.base100}`,
    gridRowStart: "1",
    gridColumnStart: "1",
    width: "91.6667%",
    maxWidth: "32rem",
    maxHeight: "100vh",
    padding: "1.5rem",
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "translate .3s ease-out,scale .3s ease-out,opacity .2s ease-out 50ms,box-shadow .3s ease-out",
    },
    borderTopLeftRadius: `var(--modal-tl,${radii.box})`,
    borderTopRightRadius: `var(--modal-tr,${radii.box})`,
    borderBottomLeftRadius: `var(--modal-bl,${radii.box})`,
    borderBottomRightRadius: `var(--modal-br,${radii.box})`,
    opacity: "0",
    overscrollBehavior: "contain",
    overflowY: "auto",
    scale: ".95",
    boxShadow: "0 25px 50px -12px oklch(0% 0 0/.25)",
  },
  modal_middle: {
    placeItems: "center",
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
    marginInline: "auto",
  },
  opacity_70: {
    opacity: ".7",
  },
  outline: {
    outlineStyle: "var(--tw-outline-style)",
    outlineWidth: "1px",
  },
  outline_none: {
    "--tw-outline-style": "none",
    outlineStyle: "none",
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
  p_0: {
    padding: "0",
  },
  p_0_5: {
    padding: "calc(.25rem * .5)",
  },
  p_1: {
    padding: ".25rem",
  },
  p_1_5: {
    padding: "calc(.25rem * 1.5)",
  },
  p_2_5: {
    padding: "calc(.25rem * 2.5)",
  },
  p_3: {
    padding: "calc(.25rem * 3)",
  },
  p_3_5: {
    padding: "calc(.25rem * 3.5)",
  },
  p_4: {
    padding: "calc(.25rem * 4)",
  },
  p_5: {
    padding: "calc(.25rem * 5)",
  },
  p_6: {
    padding: "calc(.25rem * 6)",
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
  pb_safe: {
    paddingBottom: "max(.75rem, env(safe-area-inset-bottom))",
  },
  pb_safe_action: {
    paddingBottom: "max(.875rem, env(safe-area-inset-bottom))",
  },
  pl_5: {
    paddingLeft: "calc(.25rem * 5)",
  },
  pointer_events_auto: {
    pointerEvents: "auto",
  },
  pointer_events_none: {
    pointerEvents: "none",
  },
  pr_1: {
    paddingRight: ".25rem",
  },
  print_block: {
    display: {
      default: null,
      "@media print": "block",
    },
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
    paddingInline: ".25rem",
  },
  px_1_5: {
    paddingInline: "calc(.25rem * 1.5)",
  },
  px_2: {
    paddingInline: "calc(.25rem * 2)",
  },
  px_2_5: {
    paddingInline: "calc(.25rem * 2.5)",
  },
  px_3: {
    paddingInline: "calc(.25rem * 3)",
  },
  px_3_5: {
    paddingInline: "calc(.25rem * 3.5)",
  },
  px_4: {
    paddingInline: "calc(.25rem * 4)",
  },
  px_5: {
    paddingInline: "calc(.25rem * 5)",
  },
  px_6: {
    paddingInline: "calc(.25rem * 6)",
  },
  py_1: {
    paddingBlock: ".25rem",
  },
  py_1_5: {
    paddingBlock: "calc(.25rem * 1.5)",
  },
  py_10: {
    paddingBlock: "calc(.25rem * 10)",
  },
  py_12: {
    paddingBlock: "calc(.25rem * 12)",
  },
  py_2: {
    paddingBlock: "calc(.25rem * 2)",
  },
  py_2_5: {
    paddingBlock: "calc(.25rem * 2.5)",
  },
  py_3: {
    paddingBlock: "calc(.25rem * 3)",
  },
  py_3_5: {
    paddingBlock: "calc(.25rem * 3.5)",
  },
  py_4: {
    paddingBlock: "calc(.25rem * 4)",
  },
  py_6: {
    paddingBlock: "calc(.25rem * 6)",
  },
  radio: {
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    opacity: {
      default: null,
      ":disabled": ".2",
    },
    appearance: "none",
    verticalAlign: "middle",
    borderWidth: "1px",
    borderStyle: "solid",
    borderRadius: {
      default: "2147483647px",
    },
    flexShrink: "0",
    padding: ".25rem",
    display: {
      default: "inline-block",
    },
    position: "relative",
    boxShadow: "0 1px oklch(0% 0 0 / calc(0 * .1)) inset",
    "--size": "calc(.25rem * 6)",
    width: {
      default: "var(--size)",
    },
    height: {
      default: "var(--size)",
    },
    color: "var(--input-color,currentColor)",
    "--tw-content": {
      default: null,
    },
    content: {
      default: null,
    },
    backgroundSize: {
      default: null,
    },
    backgroundImage: {
      default: null,
    },
    outline: {
      default: null,
      ":focus-visible": "2px solid",
    },
    backgroundColor: {
      default: null,
      ":checked": `${colors.base100}`,
    },
    borderColor: {
      default: "var(--input-color,color-mix(in srgb, currentColor 20%, #0000))",
      ":checked": "currentColor",
    },
    animation: {
      default: null,
    },
    "::before": {
      borderRadius: "2147483647px",
      display: "block",
      width: "100%",
      height: "100%",
      "--tw-content": "\"\"",
      content: "var(--tw-content)",
      backgroundSize: "auto, calc(0 * 100%)",
      backgroundImage: "none, none",
    },
  },
  receipt_paper: {
    color: "#111827",
    backgroundColor: "#fff",
    width: "58mm",
    maxWidth: "100%",
    fontFamily: "Geist Mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
  },
  relative: {
    position: "relative",
  },
  report_print_sheet: {
    color: "#111827",
    backgroundColor: "#fff",
  },
  resize: {
    resize: "both",
  },
  right_3: {
    right: "calc(.25rem * 3)",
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
  select: {
    appearance: "none",
    backgroundColor: `${colors.base100}`,
    verticalAlign: "middle",
    "--size": "calc(.25rem * var(--sl-size-mul,10))",
    "--input-color": {
      default: `color-mix(in oklab, ${colors.baseContent} 20%, #0000)`,
      ":focus-within": `${colors.baseContent}`,
    },
    flexShrink: "1",
    alignItems: "center",
    gap: ".375rem",
    paddingInline: ".75rem 1.75rem",
    display: "inline-flex",
    position: "relative",
    width: "clamp(3rem,20rem,100%)",
    height: "var(--size)",
    fontSize: "max(var(--font-size,0rem), var(--font-size-min,.875rem))",
    touchAction: "manipulation",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "var(--input-color,#0000)",
    boxShadow: {
      default: "0 1px color-mix(in oklab, var(--input-color) calc(0 * 10%), #0000) inset, 0 -1px oklch(100% 0 0 / calc(0 * .1)) inset",
      ":focus-within": "0 1px color-mix(in oklab, var(--input-color) calc(0 * 10%), #0000)",
    },
    backgroundImage: "linear-gradient(45deg,#0000 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,#0000 50%)",
    backgroundPosition: "calc(100% - 20px) calc(1px + 50%),calc(100% - 16.1px) calc(1px + 50%)",
    backgroundRepeat: "no-repeat",
    backgroundSize: "4px 4px,4px 4px",
    borderStartStartRadius: `var(--join-ss,${radii.field})`,
    borderStartEndRadius: `var(--join-se,${radii.field})`,
    borderEndEndRadius: `var(--join-ee,${radii.field})`,
    borderEndStartRadius: `var(--join-es,${radii.field})`,
    overflow: "hidden",
    outline: {
      default: null,
      ":focus-within": "2px solid var(--input-color)",
    },
    outlineOffset: {
      default: null,
      ":focus-within": "2px",
    },
  },
  select_none: {
    WebkitUserSelect: "none",
    userSelect: "none",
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
  shrink_0: {
    flexShrink: "0",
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
    padding: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
  },
  sm_p_7: {
    padding: {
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
    paddingInline: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 5)",
    },
  },
  sm_px_6: {
    paddingInline: {
      default: null,
      "@media (min-width: 40rem)": "calc(.25rem * 6)",
    },
  },
  sm_py_5: {
    paddingBlock: {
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
  sr_only: {
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    borderWidth: "0",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: "0",
    position: "absolute",
    overflow: "hidden",
  },
  status: {
    aspectRatio: "1",
    borderRadius: `${radii.selector}`,
    backgroundColor: `color-mix(in oklab, ${colors.baseContent} 20%, transparent)`,
    display: "inline-block",
    verticalAlign: "middle",
    color: `color-mix(in oklab, var(--color-black) 30%, transparent)`,
    backgroundPosition: "50%",
    backgroundRepeat: "no-repeat",
    "--size": "calc(.25rem * 2)",
    width: "var(--size)",
    height: "var(--size)",
    backgroundImage: "radial-gradient(circle at 35% 30%, oklch(1 0 0 / calc(0 * .5)), #0000)",
    boxShadow: "0 2px 3px -1px color-mix(in oklab, currentColor calc(0 * 100%), #0000)",
  },
  sticky: {
    position: "sticky",
  },
  table: {
    borderCollapse: "separate",
    "--tw-border-spacing-x": "0px",
    "--tw-border-spacing-y": "0px",
    width: "100%",
    borderSpacing: "var(--tw-border-spacing-x) var(--tw-border-spacing-y)",
    borderRadius: `${radii.box}`,
    textAlign: "left",
    fontSize: ".875rem",
    position: "relative",
    display: "table",
  },
  tabs: {
    "--tabs-height": "auto",
    "--tabs-direction": "row",
    "--tab-height": "calc(.25rem * 10)",
    height: "var(--tabs-height)",
    flexWrap: "wrap",
    flexDirection: "var(--tabs-direction)",
    display: "flex",
  },
  tabs_box: {
    backgroundColor: `${colors.base200}`,
    "--tabs-box-radius": `calc(3 * ${radii.field})`,
    borderRadius: `calc(min(var(--tab-height) / 2, ${radii.field}) + min(.25rem, var(--tabs-box-radius)))`,
    boxShadow: "0 -.5px oklch(100% 0 0 / calc(0 * .1)) inset, 0 .5px oklch(0% 0 0 / calc(0 * .05)) inset",
    padding: ".25rem",
  },
  tabs_md: {
    "--tab-height": "calc(.25rem * 10)",
  },
  tabs_sm: {
    "--tab-height": "calc(.25rem * 8)",
  },
  tabs_xs: {
    "--tab-height": "calc(.25rem * 6)",
  },
  tabular_nums: {
    "--tw-numeric-spacing": "tabular-nums",
    fontVariantNumeric: "tabular-nums",
  },
  text_2xl: {
    fontSize: "var(--text-2xl)",
    lineHeight: "var(--tw-leading,var(--text-2xl--line-height))",
  },
  text_10px: {
    fontSize: "10px",
  },
  text_11px: {
    fontSize: "11px",
  },
  text_9px: {
    fontSize: "9px",
  },
  text_balance: {
    textWrap: "balance",
  },
  text_base: {
    fontSize: "var(--text-base)",
    lineHeight: "var(--tw-leading,var(--text-base--line-height))",
  },
  text_base_content: {
    color: `${colors.baseContent}`,
  },
  text_base_content_30: {
    color: `color-mix(in oklab, ${colors.baseContent} 30%, transparent)`,
  },
  text_base_content_50: {
    color: `color-mix(in oklab, ${colors.baseContent} 50%, transparent)`,
  },
  text_base_content_55: {
    color: `color-mix(in oklab, ${colors.baseContent} 55%, transparent)`,
  },
  text_base_content_60: {
    color: `color-mix(in oklab, ${colors.baseContent} 60%, transparent)`,
  },
  text_base_content_65: {
    color: `color-mix(in oklab, ${colors.baseContent} 65%, transparent)`,
  },
  text_base_content_70: {
    color: `color-mix(in oklab, ${colors.baseContent} 70%, transparent)`,
  },
  text_base_content_75: {
    color: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`,
  },
  text_base_content_80: {
    color: `color-mix(in oklab, ${colors.baseContent} 80%, transparent)`,
  },
  text_base_content_85: {
    color: `color-mix(in oklab, ${colors.baseContent} 85%, transparent)`,
  },
  text_center: {
    textAlign: "center",
  },
  text_error: {
    color: `${colors.error}`,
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
    color: `${colors.info}`,
  },
  text_left: {
    textAlign: "left",
  },
  text_lg: {
    fontSize: "var(--text-lg)",
    lineHeight: "var(--tw-leading,var(--text-lg--line-height))",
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
  text_right: {
    textAlign: "right",
  },
  text_sm: {
    fontSize: "var(--text-sm)",
    lineHeight: "var(--tw-leading,var(--text-sm--line-height))",
  },
  text_success: {
    color: `${colors.success}`,
  },
  text_warning: {
    color: `${colors.warning}`,
  },
  text_warning_content: {
    color: `${colors.warningContent}`,
  },
  text_xl: {
    fontSize: "var(--text-xl)",
    lineHeight: "var(--tw-leading,var(--text-xl--line-height))",
  },
  text_xs: {
    fontSize: "var(--text-xs)",
    lineHeight: "var(--tw-leading,var(--text-xs--line-height))",
  },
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
  toggle: {
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "currentColor",
    color: "var(--input-color)",
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    appearance: "none",
    verticalAlign: "middle",
    webkitUserSelect: "none",
    WebkitUserSelect: "none",
    userSelect: "none",
    "--radius-selector-max": `calc(${radii.selector} + ${radii.selector} + ${radii.selector})`,
    borderRadius: {
      default: `calc(${radii.selector} + min(var(--toggle-p), var(--radius-selector-max)) + min(1px, var(--radius-selector-max)))`,
    },
    padding: "var(--toggle-p)",
    flexShrink: "0",
    gridTemplateColumns: {
      default: "0fr 1fr 1fr",
      ":checked": "1fr 1fr 0fr",
      ":indeterminate": ".5fr 1fr .5fr",
    },
    placeContent: "center",
    display: "inline-grid",
    position: {
      default: "relative",
    },
    boxShadow: {
      default: "0 1px color-mix(in oklab, currentColor calc(0 * 10%), #0000) inset",
    },
    transition: {
      default: null,
      "@media (prefers-reduced-motion: no-preference)": "color .3s,grid-template-columns .2s",
    },
    "--input-color": {
      default: `color-mix(in oklab, ${colors.baseContent} 50%, #0000)`,
      ":checked": `${colors.baseContent}`,
    },
    "--toggle-p": "calc(var(--size) * .125)",
    "--size": "calc(.25rem * 6)",
    width: {
      default: "calc((var(--size) * 2) - (1px + var(--toggle-p)) * 2)",
    },
    height: {
      default: "var(--size)",
    },
    aspectRatio: {
      default: null,
    },
    "--tw-content": {
      default: null,
    },
    content: {
      default: null,
    },
    backgroundColor: {
      default: null,
      ":checked": `${colors.base100}`,
    },
    gridRowStart: {
      default: null,
    },
    gridColumnStart: {
      default: null,
    },
    insetInlineStart: {
      default: null,
    },
    translate: {
      default: null,
    },
    backgroundSize: {
      default: null,
    },
    backgroundImage: {
      default: null,
    },
    outlineOffset: {
      default: null,
      ":focus-visible": "2px",
    },
    outline: {
      default: null,
      ":focus-visible": "2px solid",
    },
    opacity: {
      default: null,
      ":disabled": ".3",
    },
    "::before": {
      borderRadius: `${radii.selector}`,
      position: "relative",
      boxShadow: "0 -1px oklch(0% 0 0 / calc(0 * .1)) inset, 0 8px 0 -4px oklch(100% 0 0 / calc(0 * .1)) inset, 0 1px color-mix(in oklab, currentColor calc(0 * 10%), #0000)",
      width: "100%",
      height: "100%",
      aspectRatio: "1",
      "--tw-content": "\"\"",
      content: "var(--tw-content)",
      backgroundColor: "currentColor",
      gridRowStart: "1",
      gridColumnStart: "2",
      insetInlineStart: "0",
      translate: "0",
      backgroundSize: "auto, calc(0 * 100%)",
      backgroundImage: "none, none",
    },
  },
  toggle_primary: {
    "--input-color": {
      default: null,
      ":checked": `${colors.primary}`,
    },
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
  touch_pan_x: {
    "--tw-pan-x": "pan-x",
    touchAction: "var(--tw-pan-x, ) var(--tw-pan-y, ) var(--tw-pinch-zoom, )",
  },
  tracking_tight: {
    "--tw-tracking": "var(--tracking-tight)",
    letterSpacing: "var(--tracking-tight)",
  },
  tracking_widest: {
    "--tw-tracking": "var(--tracking-widest)",
    letterSpacing: "var(--tracking-widest)",
  },
  transition_all: {
    transitionProperty: "all",
    transitionTimingFunction: "var(--tw-ease,cubic-bezier(.4,0,.2,1))",
    transitionDuration: "var(--tw-duration,150ms)",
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
  truncate: {
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    overflow: "hidden",
  },
  underline: {
    textDecorationLine: "underline",
  },
  underline_offset_2: {
    textUnderlineOffset: "2px",
  },
  uppercase: {
    textTransform: "uppercase",
  },
  validator_hint: {
    visibility: "hidden",
    marginTop: ".5rem",
    fontSize: ".75rem",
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
  w_24: {
    width: "calc(.25rem * 24)",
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
  whitespace_nowrap: {
    whiteSpace: "nowrap",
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
  tab: {
    cursor: "pointer",
    appearance: "none",
    textAlign: "center",
    userSelect: "none",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    display: "inline-flex",
    position: "relative",
    height: "var(--tab-height)",
    paddingInline: ".75rem",
    borderColor: "#0000",
    borderRadius: `${radii.field}`,
    borderStyle: "none",
    fontSize: ".875rem",
    color: { default: null, ":hover": `${colors.baseContent}` },
  },
  tab_active: {
    boxShadow: "0 1px 1px -1px color-mix(in oklab, var(--tab-shadow, transparent) 0%, #0000)",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "transparent",
  },
  table_sm: { fontSize: ".75rem" },
  sm_table_md: { fontSize: { default: null, "@media (min-width: 40rem)": ".875rem" } },
  label_text: { fontSize: ".875rem" },
  form_control: { display: "flex", flexDirection: "column" },
  bottom_max_0_75rem_env_safe_area_inset_bottom: { bottom: "max(0.75rem,env(safe-area-inset-bottom))" },
  bottom_calc_100_0_625rem: { bottom: "calc(100% + 0.625rem)" },
  w_min_calc_100vw_1_5rem_20rem: { width: "min(calc(100vw - 1.5rem),20rem)" },
  bottom_calc_max_0_75rem_env_safe_area_inset_bottom_4_375rem: { bottom: "calc(max(0.75rem,env(safe-area-inset-bottom)) + 4.375rem)" },
  border_primary: { borderColor: `${colors.primary}` },
  input_error: { "--input-color": `${colors.error}` },
  hover_bg_base_200_90: { backgroundColor: { default: null, ":hover": `color-mix(in oklab, ${colors.base200} 90%, transparent)` } },
  hover_bg_base_200_80: { backgroundColor: { default: null, ":hover": `color-mix(in oklab, ${colors.base200} 80%, transparent)` } },
  tracking_wider: { letterSpacing: "0.05em" },
  select_error: { "--input-color": `${colors.error}` },
  pr_3_5: { paddingRight: "calc(.25rem * 3.5)" },
  sm_pr_2_5: { paddingRight: { default: null, "@media (min-width: 40rem)": "calc(.25rem * 2.5)" } },
  bg_primary_8: { backgroundColor: `color-mix(in oklab, ${colors.primary} 8%, transparent)` },
  hover_bg_base_200_60: { backgroundColor: { default: null, ":hover": `color-mix(in oklab, ${colors.base200} 60%, transparent)` } },
  bg_primary_5: { backgroundColor: `color-mix(in oklab, ${colors.primary} 5%, transparent)` },
  hover_border_primary_50: { borderColor: { default: null, ":hover": `color-mix(in oklab, ${colors.primary} 50%, transparent)` } },
  hover_bg_base_100: { backgroundColor: { default: null, ":hover": `${colors.base100}` } },
  opacity_80: { opacity: ".8" },
  border_error_40: { borderColor: `color-mix(in oklab, ${colors.error} 40%, transparent)` },
  border_error: { borderColor: `${colors.error}` },
  text_base_content_45: { color: `color-mix(in oklab, ${colors.baseContent} 45%, transparent)` },
  max_h_min_88dvh_760px: { maxHeight: "min(88dvh,760px)" },
  sm_max_h_min_88dvh_760px: { maxHeight: { default: null, "@media (min-width: 40rem)": "min(88dvh,760px)" } },
  // Combo hasil codemod: StyleX props merge membuang nilai dasar bila
  // entri kondisional (sm:/hover:/dll) menimpa properti yang sama, jadi
  // nilai dasar + kondisinya digabung dalam satu entri di sini.
  combo_bg_primary_hover_bg_base_200_80_text_primary_content_text_base_content: {
    backgroundColor: { default: `${colors.primary}`, ":hover": `color-mix(in oklab, ${colors.base200} 80%, transparent)` },
    color: { default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`, ":hover": `${colors.baseContent}` },
  },
  combo_bg_primary_10_hover_bg_base_200: {
    backgroundColor: { default: `color-mix(in oklab, ${colors.primary} 10%, transparent)`, ":hover": `${colors.base200}` },
  },
  combo_sm_hidden_flex: {
    display: { default: "flex", "@media (min-width: 40rem)": "none" },
  },
  combo_px_3_sm_px_6_py_4_sm_py_5_pb_36_sm_pb_6: {
    paddingInline: { default: "calc(.25rem * 3)", "@media (min-width: 40rem)": "calc(.25rem * 6)" },
    paddingBlock: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
    paddingBottom: { default: "calc(.25rem * 36)", "@media (min-width: 40rem)": "calc(.25rem * 6)" },
  },
  combo_bg_primary_bg_base_100_95_hover_bg_base_200_90: {
    backgroundColor: { default: `color-mix(in oklab, ${colors.base100} 95%, transparent)`, ":hover": `color-mix(in oklab, ${colors.base200} 90%, transparent)` },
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
  combo_btn_btn_outline: {
    color: { default: `var(--btn-rest-fg,var(--btn-color,${colors.baseContent}))`, ":hover": "var(--btn-fg)" },
    "--btn-bg": { default: "#0000", ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)` },
    "--btn-border": { default: `var(--btn-color,${colors.baseContent})`, ":hover": "color-mix(in oklab, var(--btn-bg), #000 calc(0 * 5%))" },
    "--btn-shadow": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 3px 2px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000), 0 4px 3px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000)" },
    "--btn-inset": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 .5px 0 .5px oklch(100% 0 0 / calc(0 * 6%))" },
    "--btn-border-style": { default: "solid", ":hover": "solid" },
  },
  combo_flex_col_sm_flex_row_items_stretch_sm_items_center: {
    flexDirection: { default: "column", "@media (min-width: 40rem)": "row" },
    alignItems: { default: "stretch", "@media (min-width: 40rem)": "center" },
  },
  combo_p_6_sm_p_7: {
    padding: { default: "calc(.25rem * 6)", "@media (min-width: 40rem)": "calc(.25rem * 7)" },
  },
  combo_px_3_sm_px_6: {
    paddingInline: { default: "calc(.25rem * 3)", "@media (min-width: 40rem)": "calc(.25rem * 6)" },
  },
  combo_card_body_p_4_sm_p_5: {
    padding: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
  },
  combo_px_4_sm_px_5: {
    paddingInline: { default: "calc(.25rem * 4)", "@media (min-width: 40rem)": "calc(.25rem * 5)" },
  },
  combo_table_table_sm_sm_table_md: {
    fontSize: { default: ".75rem", "@media (min-width: 40rem)": ".875rem" },
  },
  combo_btn_btn_ghost: {
    color: { default: `var(--btn-rest-fg,var(--btn-color,${colors.baseContent}))`, ":hover": "var(--btn-fg)" },
    "--btn-bg": { default: "#0000", ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)` },
    "--btn-border": { default: "#0000", ":hover": "color-mix(in oklab, var(--btn-bg), #000 calc(0 * 5%))" },
    "--btn-shadow": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 3px 2px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000), 0 4px 3px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000)" },
    "--btn-inset": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 .5px 0 .5px oklch(100% 0 0 / calc(0 * 6%))" },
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
  combo_btn_btn_ghost_text_base_content_65_hover_text_base_content: {
    color: { default: `color-mix(in oklab, ${colors.baseContent} 65%, transparent)`, ":hover": `${colors.baseContent}` },
    "--btn-bg": { default: "#0000", ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)` },
    "--btn-border": { default: "#0000", ":hover": "color-mix(in oklab, var(--btn-bg), #000 calc(0 * 5%))" },
    "--btn-shadow": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 3px 2px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000), 0 4px 3px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000)" },
    "--btn-inset": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 .5px 0 .5px oklch(100% 0 0 / calc(0 * 6%))" },
  },
  combo_gap_2_5_sm_gap_2_min_h_10_sm_min_h_9_pr_3_5_sm_pr_2_5: {
    gap: { default: "calc(.25rem * 2.5)", "@media (min-width: 40rem)": "calc(.25rem * 2)" },
    minHeight: { default: "calc(.25rem * 10)", "@media (min-width: 40rem)": "calc(.25rem * 9)" },
    paddingRight: { default: "calc(.25rem * 3.5)", "@media (min-width: 40rem)": "calc(.25rem * 2.5)" },
  },
  combo_gap_2_5_sm_gap_2_bg_base_200_70_hover_bg_base_200_min_h_10_sm_min_h_9_: {
    gap: { default: "calc(.25rem * 2.5)", "@media (min-width: 40rem)": "calc(.25rem * 2)" },
    backgroundColor: { default: `color-mix(in oklab, ${colors.base200} 70%, transparent)`, ":hover": `${colors.base200}` },
    minHeight: { default: "calc(.25rem * 10)", "@media (min-width: 40rem)": "calc(.25rem * 9)" },
    paddingRight: { default: "calc(.25rem * 3.5)", "@media (min-width: 40rem)": "calc(.25rem * 2.5)" },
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
  combo_inline_hidden_md_inline: {
    display: { default: "none", "@media (min-width: 48rem)": "inline" },
  },
  combo_toast_w_calc_100vw_2rem_sm_w_auto: {
    width: { default: "calc(100vw - 2rem)", "@media (min-width: 40rem)": "auto" },
  },
  combo_bg_primary_8_bg_base_100_hover_bg_base_200_60: {
    backgroundColor: { default: `${colors.base100}`, ":hover": `color-mix(in oklab, ${colors.base200} 60%, transparent)` },
  },
  combo_grid_cols_1_sm_grid_cols_2: {
    gridTemplateColumns: { default: "repeat(1,minmax(0,1fr))", "@media (min-width: 40rem)": "repeat(2,minmax(0,1fr))" },
  },
  combo_btn_btn_ghost_text_base_content_75_hover_text_primary: {
    color: { default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`, ":hover": `${colors.primary}` },
    "--btn-bg": { default: "#0000", ":hover": `color-mix(in oklab, var(--btn-color,${colors.base200}), #000 7%)` },
    "--btn-border": { default: "#0000", ":hover": "color-mix(in oklab, var(--btn-bg), #000 calc(0 * 5%))" },
    "--btn-shadow": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 3px 2px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000), 0 4px 3px -2px color-mix(in oklab, var(--btn-bg) calc(0 * 30%), #0000)" },
    "--btn-inset": { default: "0 0 0 0 oklch(0% 0 0/0)", ":hover": "0 .5px 0 .5px oklch(100% 0 0 / calc(0 * 6%))" },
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
  combo_border_primary_border_base_300_hover_border_primary_50_bg_primary_5_bg: {
    borderColor: { default: `${colors.base300}`, ":hover": `color-mix(in oklab, ${colors.primary} 50%, transparent)` },
    backgroundColor: { default: `${colors.base100}`, ":hover": `${colors.base100}` },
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
  combo_toggle_primary: {
    "--input-color": { default: `color-mix(in oklab, ${colors.baseContent} 50%, #0000)`, ":checked": `${colors.primary}` },
  },
  combo_text_base_content_75_hover: {
    color: { default: `color-mix(in oklab, ${colors.baseContent} 75%, transparent)`, ":hover": `${colors.baseContent}` },
  },
  combo_text_base_content_70_hover: {
    color: { default: `color-mix(in oklab, ${colors.baseContent} 70%, transparent)`, ":hover": `${colors.baseContent}` },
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
    borderTopLeftRadius: { default: "var(--radius-2xl)", "@media (min-width: 40rem)": "var(--radius-2xl)" },
    borderTopRightRadius: { default: "var(--radius-2xl)", "@media (min-width: 40rem)": "var(--radius-2xl)" },
    borderBottomLeftRadius: { default: `${radii.box}`, "@media (min-width: 40rem)": "var(--radius-2xl)" },
    borderBottomRightRadius: { default: `${radii.box}`, "@media (min-width: 40rem)": "var(--radius-2xl)" },
  },
});
