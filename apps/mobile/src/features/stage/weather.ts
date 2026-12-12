import type { StageStatus, StageWeather } from "./contracts.ts";

/**
 * SET ANULAT Fan Relief banner + Costinești weather mapping (docs/SPEC.md 8.2).
 */

/** A DELAYED set only triggers the relief banner past this threshold (minutes). */
export const RELIEF_DELAY_THRESHOLD_MIN = 90;

export type ReliefCtaKind = "refund" | "water";

export interface ReliefCta {
  readonly kind: ReliefCtaKind;
  readonly labelRo: string;
  readonly labelEn: string;
  readonly deepLink: string;
}

export interface FanReliefBanner {
  readonly visible: boolean;
  readonly reason: "CANCELED" | "DELAYED" | null;
  readonly titleRo: string;
  readonly titleEn: string;
  readonly ctas: readonly ReliefCta[];
}

const REFUND_CTA: ReliefCta = {
  kind: "refund",
  labelRo: "Revendică ramburs",
  labelEn: "Claim refund",
  deepLink: "stagebuddy://tickets/refund"
};

const WATER_CTA: ReliefCta = {
  kind: "water",
  labelRo: "Mergi la apă pe Hartă",
  labelEn: "Go to water on Map",
  deepLink: "stagebuddy://map?category=water"
};

const HIDDEN_BANNER: FanReliefBanner = {
  visible: false,
  reason: null,
  titleRo: "",
  titleEn: "",
  ctas: []
};

export interface ReliefInput {
  readonly status: StageStatus;
  readonly delayMinutes: number;
}

/**
 * The Fan Relief banner surfaces only for canceled sets or long delays and
 * never blocks a ticketless fan: both CTAs stay actionable regardless of wallet.
 */
export function buildFanReliefBanner(input: ReliefInput): FanReliefBanner {
  if (input.status === "CANCELED") {
    return {
      visible: true,
      reason: "CANCELED",
      titleRo: "SET ANULAT — alege mai jos",
      titleEn: "SET CANCELED — choose below",
      ctas: [REFUND_CTA, WATER_CTA]
    };
  }
  if (input.status === "DELAYED" && input.delayMinutes > RELIEF_DELAY_THRESHOLD_MIN) {
    return {
      visible: true,
      reason: "DELAYED",
      titleRo: "Set întârziat — pauză de răcorire",
      titleEn: "Set delayed — cool-down break",
      ctas: [WATER_CTA, REFUND_CTA]
    };
  }
  return HIDDEN_BANNER;
}

export interface CachedForecast {
  readonly conditionCode: string;
  readonly temperatureC: number;
  readonly fetchedAtMs: number;
}

const CONDITION_COPY: Readonly<Record<string, { ro: string; en: string }>> = {
  clear: { ro: "Senin", en: "Clear" },
  cloudy: { ro: "Noros", en: "Cloudy" },
  rain: { ro: "Ploaie", en: "Rain" },
  storm: { ro: "Furtună", en: "Storm" },
  wind: { ro: "Vânt", en: "Wind" }
};

/** Map a cached Costinești forecast onto an artist card weather chip. */
export function mapForecastToWeather(
  forecast: CachedForecast,
  nowMs: number,
  liveMaxAgeMs = 15 * 60 * 1000
): StageWeather {
  const copy = CONDITION_COPY[forecast.conditionCode] ?? CONDITION_COPY.clear;
  return {
    conditionRo: copy.ro,
    conditionEn: copy.en,
    temperatureC: Math.round(forecast.temperatureC),
    fromCache: nowMs - forecast.fetchedAtMs > liveMaxAgeMs
  };
}
