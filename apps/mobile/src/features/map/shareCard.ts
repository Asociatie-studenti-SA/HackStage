/**
 * 9:16 Fog Share Map Card builder (Skill Block 2C).
 *
 * Renders a `1080 × 1920` story card with cleared `250 px` top and bottom
 * safe zones, the explored map cropped into the middle band, and the explored
 * stats line (`4.2 km · 6/8 Zone`). Unlocked only once exploration reaches the
 * `>= 95% -> 100%` completion threshold.
 */

import { computeExploredPct, zonesExplored } from "./fogEngine.ts";

export const SHARE_CARD = Object.freeze({
  width: 1080,
  height: 1920,
  /** Cleared Instagram/TikTok story safe zones, top and bottom. */
  topSafeZonePx: 250,
  bottomSafeZonePx: 250,
  /** Map crop opacity so the fog reveal reads as a clean 68% state. */
  mapClarity: 0.68,
});

/** Share Card unlocks only at 100% explored (`>= 95%` rounds up). */
export const SHARE_UNLOCK_PCT = 95;

export interface ShareCardStats {
  readonly distanceKm: number;
  readonly zonesExplored: number;
  readonly totalZones: number;
  readonly exploredPct: number;
}

export interface ShareCardLayout {
  readonly width: number;
  readonly height: number;
  /** y where the map crop starts (below the top safe zone). */
  readonly mapTopPx: number;
  /** y where the map crop ends (above the bottom safe zone). */
  readonly mapBottomPx: number;
  readonly mapClarity: number;
  readonly stats: ShareCardStats;
  readonly statsLine: string;
}

export function canShareFogCard(unlockedCells: number): boolean {
  return computeExploredPct(unlockedCells) >= 100;
}

function formatDistanceKm(distanceM: number, locale: "ro" | "en"): string {
  const km = Math.round((distanceM / 1000) * 10) / 10;
  const text = km.toFixed(1);
  return locale === "ro" ? text.replace(".", ",") : text;
}

/**
 * Builds the share-card layout. Throws if exploration is below the unlock
 * threshold so the UI never offers an empty card.
 */
export function buildShareCard(
  unlockedCells: number,
  distanceM: number,
  locale: "ro" | "en",
  totalZones = 8,
): ShareCardLayout {
  if (!canShareFogCard(unlockedCells)) {
    throw new Error("Fog Share Card is locked until exploration reaches 100%");
  }
  const stats: ShareCardStats = {
    distanceKm: Math.round((distanceM / 1000) * 10) / 10,
    zonesExplored: zonesExplored(unlockedCells, totalZones),
    totalZones,
    exploredPct: computeExploredPct(unlockedCells),
  };
  const zoneWord = locale === "ro" ? "Zone" : "Zones";
  const kmText = formatDistanceKm(distanceM, locale);
  return {
    width: SHARE_CARD.width,
    height: SHARE_CARD.height,
    mapTopPx: SHARE_CARD.topSafeZonePx,
    mapBottomPx: SHARE_CARD.height - SHARE_CARD.bottomSafeZonePx,
    mapClarity: SHARE_CARD.mapClarity,
    stats,
    statsLine: `${kmText} km · ${stats.zonesExplored}/${totalZones} ${zoneWord}`,
  };
}

/** Pixel height of the central map band between the two cleared safe zones. */
export function shareCardMapBandHeight(): number {
  return SHARE_CARD.height - SHARE_CARD.topSafeZonePx - SHARE_CARD.bottomSafeZonePx;
}
