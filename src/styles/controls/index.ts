/*
 * Agregat gaya primitif komponen UI StyleX yang dipecah per komponen.
 * Setiap komponen memiliki berkas tersendiri dan seluruh tokennya tetap
 * digabungkan ke dalam `controls` -> `u.*` untuk kemudahan impor.
 */
import { alertLayoutStyles, alertStyles } from "./alert";
import {
  badgeStyles,
  badgeWrapStyles,
  stockBadgeStyles,
  syncStatusBadgeStyles,
} from "./badge";
import { buttonResponsiveStyles, buttonStyles } from "./button";
import { calendarStyles } from "./calendar";
import {
  accountingAnalysisStyles,
  backupRestoreStyles,
  bundleManagerStyles,
  cardStyles,
  catalogCardStyles,
  customerCreditLayoutStyles,
  loginPageStyles,
  paymentMethodStyles,
  reportToolbarStyles,
  supplierPurchaseFormStyles,
  yearEndClosingStyles,
} from "./card";
import { checkboxStyles } from "./checkbox";
import {
  cartQuantityInputStyles,
  inputStyles,
  passwordInputStyles,
  passwordStrengthStyles,
  searchInputStyles,
  textInputStyles,
} from "./input";
import { joinStyles } from "./join";
import { loadingStyles, splashScreenStyles } from "./loading";
import {
  accountingExportMenuStyles,
  actionMenuStyles,
  appShellStyles,
  cashierMobileCartStyles,
  menuStyles,
  workspaceShellStyles,
} from "./menu";
import { designSystemStyles, miscControlStyles } from "./misc";
import {
  cameraBarcodeModalStyles,
  cogsCompletenessModalStyles,
  customerCreditDetailStyles,
  guidePopoverStyles,
  heldCartsModalStyles,
  modalStyles,
  priceLabelsModalStyles,
  receiptModalStyles,
  restockListModalStyles,
} from "./modal";
import { selectStyles, unitPopoverStyles } from "./select";
import { productListStyles, tablePaginationStyles, tableStyles } from "./table";
import { tabsItemStyles, tabsStyles } from "./tabs";
import { toastLayoutStyles, toastStyles } from "./toast";
import { themeToggleStyles, toggleStyles } from "./toggle";

export {
  accountingAnalysisStyles,
  accountingExportMenuStyles,
  actionMenuStyles,
  alertLayoutStyles,
  alertStyles,
  appShellStyles,
  backupRestoreStyles,
  badgeStyles,
  badgeWrapStyles,
  bundleManagerStyles,
  buttonResponsiveStyles,
  buttonStyles,
  calendarStyles,
  cameraBarcodeModalStyles,
  cardStyles,
  cartQuantityInputStyles,
  cashierMobileCartStyles,
  catalogCardStyles,
  checkboxStyles,
  cogsCompletenessModalStyles,
  customerCreditDetailStyles,
  customerCreditLayoutStyles,
  designSystemStyles,
  guidePopoverStyles,
  heldCartsModalStyles,
  inputStyles,
  joinStyles,
  loadingStyles,
  loginPageStyles,
  menuStyles,
  miscControlStyles,
  modalStyles,
  passwordInputStyles,
  passwordStrengthStyles,
  paymentMethodStyles,
  priceLabelsModalStyles,
  productListStyles,
  receiptModalStyles,
  reportToolbarStyles,
  restockListModalStyles,
  searchInputStyles,
  selectStyles,
  splashScreenStyles,
  stockBadgeStyles,
  supplierPurchaseFormStyles,
  syncStatusBadgeStyles,
  tablePaginationStyles,
  tableStyles,
  tabsItemStyles,
  tabsStyles,
  textInputStyles,
  themeToggleStyles,
  toastLayoutStyles,
  toastStyles,
  toggleStyles,
  unitPopoverStyles,
  workspaceShellStyles,
  yearEndClosingStyles,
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
