/*
 * Titik ekspor tunggal utilitas StyleX modular untuk seluruh aplikasi.
 * Setiap kategori dikompilasi secara statis oleh @stylexjs/unplugin lalu
 * digabungkan di sini agar impor komponen tetap ringkas (`u.*`).
 */
import type { StyleXStyles } from "@stylexjs/stylex";
import { controls } from "./controls";
import { layout } from "./layout";
import { responsive } from "./responsive";
import { spacing } from "./spacing";
import { surfaces } from "./surfaces";
import { typography } from "./typography";

export type SxStyles =
  | StyleXStyles
  | readonly (StyleXStyles | false | null | undefined)[]
  | false
  | null
  | undefined;

export const u = {
  ...layout,
  ...spacing,
  ...typography,
  ...surfaces,
  ...controls,
  ...responsive,
} as const;
