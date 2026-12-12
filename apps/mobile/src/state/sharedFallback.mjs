// Temporary token and contract fallback matching docs/SPEC.md Section 3-5
// while S1 (packages/shared) is merging into origin/main.

export const ENABLED_TIERS = Object.freeze([1]);
export const DOCK_DISPLAY_ORDER = Object.freeze([6, 4, 2, 1, 5, 3]);
export const DEFAULT_THEME_MODE = "light_plum";
export const DEFAULT_LOCALE = "ro";

export const THEME_TOKENS = Object.freeze({
  light_plum: Object.freeze({
    bg: Object.freeze({
      canvas: "#FFFFFF",
      feedCanvasStart: "#3B1945",
      feedCanvasEnd: "#260F2E",
      surface: "#FFFFFF",
      sunken: "#F4F3F8",
    }),
    brand: Object.freeze({
      plum: "#4A2552",
      navy: "#252A4A",
      orchidStart: "#9428AA",
      orchidEnd: "#C22DA6",
      dockEnd: "#A82291",
      orchidSoft: "#F4E6F8",
      orchidText: "#8C2398",
    }),
    border: Object.freeze({
      hairline: "#E6E7EE",
      input: "#CBD5E1",
    }),
    text: Object.freeze({
      primary: "#111827",
      secondary: "#525B6B",
      muted: "#636C7C",
    }),
    accent: Object.freeze({
      coral: "#DF2349",
      gold: "#F5C542",
      silver: "#A8B0BC",
      bronze: "#CD853F",
    }),
    status: Object.freeze({
      positive: "#22C55E",
      negative: "#EF4444",
      warning: "#F59E0B",
    }),
  }),
  night_oled: Object.freeze({
    bg: Object.freeze({
      canvas: "#090B0E",
      feedCanvasStart: "#090B0E",
      feedCanvasEnd: "#090B0E",
      surface: "#12161D",
      sunken: "#1A202B",
    }),
    brand: Object.freeze({
      plum: "#2D1438",
      navy: "#171C33",
      orchidStart: "#8C2398",
      orchidEnd: "#B02596",
      dockEnd: "#9E1F86",
      orchidSoft: "#2D1736",
      orchidText: "#E879F9",
    }),
    border: Object.freeze({
      hairline: "rgba(255,255,255,0.08)",
      input: "rgba(255,255,255,0.34)",
    }),
    text: Object.freeze({
      primary: "#F8FAFC",
      secondary: "#A3B1C6",
      muted: "#8A99AF",
    }),
    accent: Object.freeze({
      coral: "#E11D48",
      gold: "#FBBF24",
      silver: "#CBD5E1",
      bronze: "#F59E6C",
    }),
    status: Object.freeze({
      positive: "#22C55E",
      negative: "#EF4444",
      warning: "#F59E0B",
    }),
  }),
  sunlight_hbm: Object.freeze({
    bg: Object.freeze({
      canvas: "#000000",
      feedCanvasStart: "#000000",
      feedCanvasEnd: "#000000",
      surface: "#0D1117",
      sunken: "#1E2633",
    }),
    brand: Object.freeze({
      plum: "#240F2D",
      navy: "#14192E",
      orchidStart: "#8C2398",
      orchidEnd: "#B02596",
      dockEnd: "#9E1F86",
      orchidSoft: "#361C42",
      orchidText: "#F0ABFC",
    }),
    border: Object.freeze({
      hairline: "#64748B",
      input: "#94A3B8",
    }),
    text: Object.freeze({
      primary: "#FFFFFF",
      secondary: "#DCE3EC",
      muted: "#B8C4D4",
    }),
    accent: Object.freeze({
      coral: "#E11D48",
      gold: "#FDE047",
      silver: "#F1F5F9",
      bronze: "#FDBA74",
    }),
    status: Object.freeze({
      positive: "#4ADE80",
      negative: "#F87171",
      warning: "#FBBF24",
    }),
  }),
});

export function getThemeTokens(mode = DEFAULT_THEME_MODE) {
  return THEME_TOKENS[mode] ?? THEME_TOKENS.light_plum;
}

export const COPY_DICTIONARY = Object.freeze({
  ro: Object.freeze({
    tabs: Object.freeze({
      partners: "Colaborări",
      ranks: "Clasament",
      map: "Hartă",
      index: "Acasă",
      food: "Mâncare",
      stage: "Scenă",
    }),
    header: Object.freeze({
      settingsLabel: "Setări",
      notificationsLabel: "Notificări",
      unreadSuffix: "necitite",
    }),
    jitTicket: Object.freeze({
      title: "Asociază biletul acum",
      subtitle:
        "Răsfoiești liber în modul Vizitator. Asociază biletul și data nașterii pentru a publica sau vota.",
      ticketCodeLabel: "Cod bilet",
      ticketCodePlaceholder: "Ex: SB-GA-2026",
      dobLabel: "Data nașterii (AAAA-LL-ZZ)",
      dobPlaceholder: "2004-05-12",
      parentalConsentLabel: "Cod acord parental (obligatoriu sub 16 ani)",
      parentalConsentPlaceholder: "Ex: PARINTI-OK-2026",
      submitCta: "Verifică și continuă",
      submittingCta: "Se verifică...",
      cancelCta: "Înapoi la navigare",
      closeLabel: "Închide fereastra",
      errors: Object.freeze({
        INVALID_INPUT: "Introdu un cod de bilet valid și data nașterii (AAAA-LL-ZZ).",
        PARENTAL_CONSENT_REQUIRED:
          "Participanții sub 16 ani au nevoie de confirmarea acordului parental (Legea 190/2018).",
        TICKET_NOT_FOUND: "Codul biletului nu a fost găsit în sistemul festivalului.",
        TICKET_NOT_VALID: "Acest bilet este anulat, transferat sau are rambursare activă.",
        NETWORK_ERROR: "Conexiune slabă. Încearcă din nou în câteva secunde.",
      }),
    }),
  }),
  en: Object.freeze({
    tabs: Object.freeze({
      partners: "Partners",
      ranks: "Ranks",
      map: "Map",
      index: "Home",
      food: "Food",
      stage: "Stage",
    }),
    header: Object.freeze({
      settingsLabel: "Settings",
      notificationsLabel: "Notifications",
      unreadSuffix: "unread",
    }),
    jitTicket: Object.freeze({
      title: "Link ticket to continue",
      subtitle:
        "Guest browsing stays unlocked. Link your festival ticket and date of birth to publish or vote.",
      ticketCodeLabel: "Ticket code",
      ticketCodePlaceholder: "e.g. SB-GA-2026",
      dobLabel: "Date of birth (YYYY-MM-DD)",
      dobPlaceholder: "2004-05-12",
      parentalConsentLabel: "Parental consent token (required under 16)",
      parentalConsentPlaceholder: "e.g. PARENT-OK-2026",
      submitCta: "Verify and continue",
      submittingCta: "Verifying...",
      cancelCta: "Keep browsing",
      closeLabel: "Close sheet",
      errors: Object.freeze({
        INVALID_INPUT: "Enter a valid ticket code and date of birth (YYYY-MM-DD).",
        PARENTAL_CONSENT_REQUIRED:
          "Attendees under 16 require parental consent confirmation (GDPR Art. 8).",
        TICKET_NOT_FOUND: "Ticket code was not found in the festival registry.",
        TICKET_NOT_VALID: "This ticket is canceled, transferred, or pending refund.",
        NETWORK_ERROR: "Weak signal. Please retry in a few seconds.",
      }),
    }),
  }),
});
