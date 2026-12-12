import {
  CONTENT_LIMITS,
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  EN_COPY,
  HOME_ROUTE,
  RO_COPY,
  TAB_DEFINITIONS,
  THEMES,
  filterByRequiredTier,
  getDockTabs,
  getRouteGuardRedirect,
  getRouteTier,
  getTabHref,
  getThemeTokens,
  isRequiredTierVisible,
  isThemeMode,
  isTierEnabled as sharedIsTierEnabled,
  normalizeRoutePath,
  resolveCampaignId,
  resolveI18nText,
  t,
} from "../../../../packages/shared/src/index.ts";

export {
  CONTENT_LIMITS,
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  DOCK_DISPLAY_ORDER,
  ENABLED_TIERS,
  EN_COPY,
  HOME_ROUTE,
  RO_COPY,
  TAB_DEFINITIONS,
  THEMES as THEME_TOKENS,
  filterByRequiredTier,
  getDockTabs,
  getRouteGuardRedirect,
  getRouteTier,
  getTabHref,
  getThemeTokens,
  isRequiredTierVisible,
  isThemeMode,
  normalizeRoutePath,
  resolveCampaignId,
  resolveI18nText,
  sharedIsTierEnabled,
  t,
};

function buildLocaleBundle(locale) {
  return Object.freeze({
    tabs: Object.freeze({
      partners: t(locale, "dock.partners"),
      ranks: t(locale, "dock.ranks"),
      map: t(locale, "dock.map"),
      index: t(locale, "dock.home"),
      food: t(locale, "dock.food"),
      stage: t(locale, "dock.stage"),
    }),
    header: Object.freeze({
      settingsLabel: t(locale, "header.settings"),
      notificationsLabel: t(locale, "header.notifications"),
      unreadSuffix: locale === "en" ? "unread" : "necitite",
    }),
    jitTicket: Object.freeze({
      title: t(locale, "ticket.linkNow"),
      subtitle:
        locale === "en"
          ? "Guest browsing stays unlocked. Link your festival ticket and date of birth to publish or vote."
          : "Răsfoiești liber în modul Vizitator. Asociază biletul și data nașterii pentru a publica sau vota.",
      ticketCodeLabel: locale === "en" ? "Ticket code" : "Cod bilet",
      ticketCodePlaceholder: locale === "en" ? "e.g. SB-GA-2026" : "Ex: SB-GA-2026",
      dobLabel: locale === "en" ? "Date of birth (YYYY-MM-DD)" : "Data nașterii (AAAA-LL-ZZ)",
      dobPlaceholder: "2004-05-12",
      parentalConsentLabel:
        locale === "en"
          ? "Parental consent token (required under 16)"
          : "Cod acord parental (obligatoriu sub 16 ani)",
      parentalConsentPlaceholder: locale === "en" ? "e.g. PARENT-OK-2026" : "Ex: PARINTI-OK-2026",
      submitCta: locale === "en" ? "Verify and continue" : "Verifică și continuă",
      submittingCta: locale === "en" ? "Verifying..." : "Se verifică...",
      cancelCta: locale === "en" ? "Keep browsing" : "Înapoi la navigare",
      closeLabel: t(locale, "header.close"),
      errors: Object.freeze({
        INVALID_INPUT:
          locale === "en"
            ? "Enter a valid ticket code and date of birth (YYYY-MM-DD)."
            : "Introdu un cod de bilet valid și data nașterii (AAAA-LL-ZZ).",
        PARENTAL_CONSENT_REQUIRED: t(locale, "ticket.parentalConsentRequired"),
        TICKET_NOT_FOUND: t(locale, "ticket.notFound"),
        TICKET_NOT_VALID: t(locale, "ticket.notValid"),
        NETWORK_ERROR: t(locale, "state.offline"),
      }),
    }),
  });
}

export const COPY_DICTIONARY = Object.freeze({
  ro: buildLocaleBundle("ro"),
  en: buildLocaleBundle("en"),
});
