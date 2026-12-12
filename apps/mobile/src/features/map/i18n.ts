import type { Locale } from "./sharedBridge.mjs";

export type MapFilterKey = "scene" | "mancare" | "wc" | "info" | "medical";

export interface MapCopy {
  title: string;
  searchPlaceholder: string;
  filters: Record<MapFilterKey, string>;
  traseuPill: string;
  exploredLabel: string;
  stormBanner: string;
  stormToggleOn: string;
  stormToggleOff: string;
  shelterLabel: string;
  exitLabel: string;
  vipToast: string;
  shareCardButton: string;
  shareCardLocked: string;
  simulatorBadge: string;
  simulatorHint: string;
  friendsButton: string;
  zoomIn: string;
  zoomOut: string;
  locationHidden: string;
}

/**
 * Romanian uses comma-below glyphs only (Ș ș Ț ț, ă â î); zero Turkish
 * cedillas, per docs/SPEC.md Section 3.3 and the `check-invariants` gate.
 */
export const MAP_I18N: Record<Locale, MapCopy> = {
  ro: {
    title: "Hartă",
    searchPlaceholder: "Caută scenă, WC, restaurant…",
    filters: {
      scene: "Scene",
      mancare: "Mâncare",
      wc: "WC",
      info: "Info",
      medical: "Medical",
    },
    traseuPill: "Traseu",
    exploredLabel: "{pct}% Explorat · {zones}/{total} Zone",
    stormBanner: "ALERTĂ FURTUNĂ: Mergi spre adăpost!",
    stormToggleOn: "Mod furtună activ",
    stormToggleOff: "Mod furtună oprit",
    shelterLabel: "Adăpost",
    exitLabel: "Ieșire",
    vipToast: "Necesită bilet VIP în această zonă",
    shareCardButton: "Distribuie harta",
    shareCardLocked: "Explorează 100% pentru a distribui",
    simulatorBadge: "Simulator interior activ",
    simulatorHint: "Demo izolat de clasament",
    friendsButton: "Prieteni",
    zoomIn: "Apropie",
    zoomOut: "Depărtează",
    locationHidden: "Locația ascunsă",
  },
  en: {
    title: "Map",
    searchPlaceholder: "Search stage, WC, food…",
    filters: {
      scene: "Stages",
      mancare: "Food",
      wc: "WC",
      info: "Info",
      medical: "Medical",
    },
    traseuPill: "Route",
    exploredLabel: "{pct}% Explored · {zones}/{total} Zones",
    stormBanner: "STORM MODE: Head to shelter",
    stormToggleOn: "Storm mode on",
    stormToggleOff: "Storm mode off",
    shelterLabel: "Shelter",
    exitLabel: "Exit",
    vipToast: "VIP Pass required here",
    shareCardButton: "Share map",
    shareCardLocked: "Explore 100% to share",
    simulatorBadge: "Indoor simulator on",
    simulatorHint: "Demo isolated from scoring",
    friendsButton: "Friends",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    locationHidden: "Location hidden",
  },
};

export function getMapCopy(locale: Locale): MapCopy {
  return MAP_I18N[locale] ?? MAP_I18N.ro;
}

/** Fills the `{pct}/{zones}/{total}` placeholders in the explored label. */
export function formatExploredLabel(
  copy: MapCopy,
  pct: number,
  zones: number,
  total: number,
): string {
  return copy.exploredLabel
    .replace("{pct}", String(pct))
    .replace("{zones}", String(zones))
    .replace("{total}", String(total));
}
