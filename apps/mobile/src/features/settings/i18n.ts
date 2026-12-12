import type { Locale, ThemeMode } from "./types";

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
    settingsTitle: "Setări",
    editProfile: "Editează",
    saveProfile: "Salvează",
    cancel: "Renunță",
    displayNameLabel: "Nume afișat",
    handleLabel: "Identificator (@tag)",
    profileValidationError: "Completează un nume valid și un tag cu 2–30 caractere.",
    sectionNotifications: "NOTIFICĂRI",
    sectionGeneral: "GENERAL",
    sectionSupport: "SUPORT",
    languageLabel: "Limbă",
    languageNames: {
      ro: "Română",
      en: "English",
    },
    themeLabel: "Temă",
    themeNames: {
      light_plum: "Plum Editorial",
      night_oled: "Mod Nocturn",
      sunlight_hbm: "Mod Soare",
    },
    themePickerTitle: "Alege tema",
    languagePickerTitle: "Alege limba",
    signOut: "Deconectare",
    signedOutBanner: "Ai ieșit din cont. Poți continua în modul vizitator.",
    versionPrefix: "Versiunea",
    demoWalkEnabledBadge: "Simulator Indoor HALO activ",
    demoWalkDisabledBadge: "Simulator Indoor HALO oprit",
    helpTitle: "Ajutor și suport",
    helpBody:
      "Pentru asistență rapidă la festival, mergi la punctul Info din incintă sau scrie la suport@stagebuddy.ro. Clipurile salvate offline se sincronizează automat când revine semnalul.",
    privacyTitle: "Termeni și confidențialitate",
    privacyBody:
      "Respectăm GDPR Art. 25 (confidențialitate implicită): locația pe hartă și profilul public sunt dezactivate implicit până la acordul tău explicit. Datele brute video și GPS expiră automat după 30 de zile.",
    deleteAccountButton: "Șterge contul și datele mele",
    deleteAccountConfirmTitle: "Confirmă ștergerea contului",
    deleteAccountConfirmBody:
      "Această acțiune șterge definitiv profilul, preferințele și notificările tale conform GDPR Art. 17.",
    deleteAccountConfirmAction: "Șterge definitiv",
    accountDeletedStatus: "Contul și datele tale au fost șterse conform GDPR Art. 17.",
    notificationsTitle: "Notificări",
    groupToday: "AZI",
    groupEarlier: "MAI DEVREME",
    markAllRead: "Marchează citite",
    manageNotifications: "Gestionează notificările",
    emptyNotificationsTitle: "Ești la zi cu tot",
    emptyNotificationsBody: "Nu există notificări noi pentru categoriile active.",
    nowLabel: "acum",
    yesterdayLabel: "Ieri",
    minutesUnit: "min",
    hoursUnit: "h",
    daysUnit: "zile",
    syncErrorFallback: "Semnal slab — salvat local.",
  },
  en: {
    settingsTitle: "Settings",
    editProfile: "Edit",
    saveProfile: "Save",
    cancel: "Cancel",
    displayNameLabel: "Display name",
    handleLabel: "Handle (@tag)",
    profileValidationError: "Enter a valid display name and a 2–30 character handle.",
    sectionNotifications: "NOTIFICATIONS",
    sectionGeneral: "GENERAL",
    sectionSupport: "SUPPORT",
    languageLabel: "Language",
    languageNames: {
      ro: "Română",
      en: "English",
    },
    themeLabel: "Theme",
    themeNames: {
      light_plum: "Plum Editorial",
      night_oled: "Night OLED",
      sunlight_hbm: "Sunlight HBM",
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
    notificationsTitle: "Notifications",
    groupToday: "TODAY",
    groupEarlier: "EARLIER",
    markAllRead: "Mark all read",
    manageNotifications: "Manage notifications",
    emptyNotificationsTitle: "You are all caught up",
    emptyNotificationsBody: "No notifications match the active tiers and filter.",
    nowLabel: "now",
    yesterdayLabel: "Yesterday",
    minutesUnit: "min",
    hoursUnit: "h",
    daysUnit: "d",
    syncErrorFallback: "Weak signal — saved offline.",
  },
};

export function getCopy(locale: Locale = "ro"): SettingsNotificationsCopy {
  return SETTINGS_NOTIFICATIONS_I18N[locale] ?? SETTINGS_NOTIFICATIONS_I18N.ro;
}
