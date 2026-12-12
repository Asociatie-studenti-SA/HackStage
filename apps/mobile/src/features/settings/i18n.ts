import { t, type Locale, type ThemeMode } from "./sharedBridge.mjs";

export interface SettingsNotificationsCopy {
  settingsTitle: string;
  editProfile: string;
  saveProfile: string;
  cancel: string;
  displayNameLabel: string;
  handleLabel: string;
  profileValidationError: string;
  sectionNotifications: string;
  sectionGeneral: string;
  sectionSupport: string;
  languageLabel: string;
  languageNames: Record<Locale, string>;
  themeLabel: string;
  themeNames: Record<ThemeMode, string>;
  themePickerTitle: string;
  languagePickerTitle: string;
  signOut: string;
  signedOutBanner: string;
  versionPrefix: string;
  demoWalkEnabledBadge: string;
  demoWalkDisabledBadge: string;
  helpTitle: string;
  helpBody: string;
  privacyTitle: string;
  privacyBody: string;
  deleteAccountButton: string;
  deleteAccountConfirmTitle: string;
  deleteAccountConfirmBody: string;
  deleteAccountConfirmAction: string;
  accountDeletedStatus: string;
  notificationsTitle: string;
  groupToday: string;
  groupEarlier: string;
  markAllRead: string;
  manageNotifications: string;
  emptyNotificationsTitle: string;
  emptyNotificationsBody: string;
  nowLabel: string;
  yesterdayLabel: string;
  minutesUnit: string;
  hoursUnit: string;
  daysUnit: string;
  syncErrorFallback: string;
}

export const SETTINGS_NOTIFICATIONS_I18N: Record<Locale, SettingsNotificationsCopy> = {
  ro: {
    settingsTitle: t("ro", "header.settings"),
    editProfile: t("ro", "settings.editProfile"),
    saveProfile: "Salvează",
    cancel: "Renunță",
    displayNameLabel: "Nume afișat",
    handleLabel: "Identificator (@tag)",
    profileValidationError: "Completează un nume valid și un tag cu 2–30 caractere.",
    sectionNotifications: t("ro", "settings.section.notifications"),
    sectionGeneral: t("ro", "settings.section.general"),
    sectionSupport: t("ro", "settings.section.support"),
    languageLabel: t("ro", "settings.language"),
    languageNames: {
      ro: t("ro", "locale.ro"),
      en: t("ro", "locale.en"),
    },
    themeLabel: t("ro", "settings.theme"),
    themeNames: {
      light_plum: "Plum Editorial",
      night_oled: t("ro", "theme.night_oled"),
      sunlight_hbm: t("ro", "theme.sunlight_hbm"),
    },
    themePickerTitle: "Alege tema",
    languagePickerTitle: "Alege limba",
    signOut: t("ro", "settings.signOut"),
    signedOutBanner: "Ai ieșit din cont. Poți continua în modul vizitator.",
    versionPrefix: "Versiunea",
    demoWalkEnabledBadge: "Simulator Indoor HALO activ",
    demoWalkDisabledBadge: "Simulator Indoor HALO oprit",
    helpTitle: t("ro", "settings.help"),
    helpBody:
      "Pentru asistență rapidă la festival, mergi la punctul Info din incintă sau scrie la suport@stagebuddy.ro. Clipurile salvate offline se sincronizează automat când revine semnalul.",
    privacyTitle: t("ro", "settings.terms"),
    privacyBody:
      "Respectăm GDPR Art. 25 (confidențialitate implicită): locația pe hartă și profilul public sunt dezactivate implicit până la acordul tău explicit. Datele brute video și GPS expiră automat după 30 de zile.",
    deleteAccountButton: "Șterge contul și datele mele",
    deleteAccountConfirmTitle: "Confirmă ștergerea contului",
    deleteAccountConfirmBody:
      "Această acțiune șterge definitiv profilul, preferințele și notificările tale conform GDPR Art. 17.",
    deleteAccountConfirmAction: "Șterge definitiv",
    accountDeletedStatus: "Contul și datele tale au fost șterse conform GDPR Art. 17.",
    notificationsTitle: t("ro", "header.notifications"),
    groupToday: t("ro", "notifications.today"),
    groupEarlier: t("ro", "notifications.earlier"),
    markAllRead: t("ro", "notifications.markAllRead"),
    manageNotifications: t("ro", "notifications.manage"),
    emptyNotificationsTitle: "Ești la zi cu tot",
    emptyNotificationsBody: "Nu există notificări noi pentru categoriile active.",
    nowLabel: t("ro", "notifications.now"),
    yesterdayLabel: t("ro", "notifications.yesterday"),
    minutesUnit: "min",
    hoursUnit: "h",
    daysUnit: "zile",
    syncErrorFallback: t("ro", "state.offline"),
  },
  en: {
    settingsTitle: t("en", "header.settings"),
    editProfile: t("en", "settings.editProfile"),
    saveProfile: "Save",
    cancel: "Cancel",
    displayNameLabel: "Display name",
    handleLabel: "Handle (@tag)",
    profileValidationError: "Enter a valid display name and a 2–30 character handle.",
    sectionNotifications: t("en", "settings.section.notifications"),
    sectionGeneral: t("en", "settings.section.general"),
    sectionSupport: t("en", "settings.section.support"),
    languageLabel: t("en", "settings.language"),
    languageNames: {
      ro: t("en", "locale.ro"),
      en: t("en", "locale.en"),
    },
    themeLabel: t("en", "settings.theme"),
    themeNames: {
      light_plum: "Plum Editorial",
      night_oled: t("en", "theme.night_oled"),
      sunlight_hbm: t("en", "theme.sunlight_hbm"),
    },
    themePickerTitle: "Choose theme",
    languagePickerTitle: "Choose language",
    signOut: "Log out",
    signedOutBanner: "Signed out. You can continue browsing in guest mode.",
    versionPrefix: "Version",
    demoWalkEnabledBadge: "Indoor HALO Walk Simulator active",
    demoWalkDisabledBadge: "Indoor HALO Walk Simulator off",
    helpTitle: "Help & support",
    helpBody:
      "For quick on-site help, visit any Info booth or reach support@stagebuddy.ro. Offline drafts sync automatically once signal returns.",
    privacyTitle: "Terms & privacy",
    privacyBody:
      "GDPR Art. 25 Privacy by Default: map location sharing and public account status remain OFF until you explicitly opt in. Raw clips and GPS breadcrumbs purge after 30 days.",
    deleteAccountButton: "Delete account & my data",
    deleteAccountConfirmTitle: "Confirm account deletion",
    deleteAccountConfirmBody:
      "This permanently deletes your profile, preferences, and notifications under GDPR Art. 17.",
    deleteAccountConfirmAction: "Delete permanently",
    accountDeletedStatus: "Your account and personal data were deleted under GDPR Art. 17.",
    notificationsTitle: t("en", "header.notifications"),
    groupToday: t("en", "notifications.today"),
    groupEarlier: t("en", "notifications.earlier"),
    markAllRead: "Mark all read",
    manageNotifications: t("en", "notifications.manage"),
    emptyNotificationsTitle: "You are all caught up",
    emptyNotificationsBody: "No notifications match the active tiers and filter.",
    nowLabel: t("en", "notifications.now"),
    yesterdayLabel: t("en", "notifications.yesterday"),
    minutesUnit: "min",
    hoursUnit: "h",
    daysUnit: "d",
    syncErrorFallback: t("en", "state.offline"),
  },
};

export function getCopy(locale: Locale = "ro"): SettingsNotificationsCopy {
  return SETTINGS_NOTIFICATIONS_I18N[locale] ?? SETTINGS_NOTIFICATIONS_I18N.ro;
}
