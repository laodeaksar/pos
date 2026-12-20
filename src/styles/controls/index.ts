/*
 * Agregat gaya primitif komponen UI StyleX yang dipecah per komponen.
 * Setiap komponen memiliki berkas tersendiri dan seluruh tokennya tetap
 * digabungkan ke dalam `controls` -> `u.*` untuk kemudahan impor.
 */
import { alertStyles } from "./alert";
import { badgeStyles } from "./badge";
import { buttonStyles } from "./button";
import { calendarStyles } from "./calendar";
import { cardStyles } from "./card";
import { checkboxStyles } from "./checkbox";
import { inputStyles } from "./input";
import { joinStyles } from "./join";
import { loadingStyles } from "./loading";
import { menuStyles } from "./menu";
import { miscControlStyles } from "./misc";
import { modalStyles } from "./modal";
import { selectStyles } from "./select";
import { tableStyles } from "./table";
import { tabsStyles } from "./tabs";
import { toastStyles } from "./toast";
import { toggleStyles } from "./toggle";

export {
  alertStyles,
  badgeStyles,
  buttonStyles,
  calendarStyles,
  cardStyles,
  checkboxStyles,
  inputStyles,
  joinStyles,
  loadingStyles,
  menuStyles,
  miscControlStyles,
  modalStyles,
  selectStyles,
  tableStyles,
  tabsStyles,
  toastStyles,
  toggleStyles,
};

export const controls = {
  ...alertStyles,
  ...badgeStyles,
  ...buttonStyles,
  ...calendarStyles,
  ...cardStyles,
  ...checkboxStyles,
  ...inputStyles,
  ...joinStyles,
  ...loadingStyles,
  ...menuStyles,
  ...modalStyles,
  ...selectStyles,
  ...tableStyles,
  ...tabsStyles,
  ...toastStyles,
  ...toggleStyles,
  ...miscControlStyles,
} as const;
