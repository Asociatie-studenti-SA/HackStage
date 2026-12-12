/**
 * Shared Tier 3 backend contract implemented by both the offline sandbox
 * store and the Supabase REST adapter (docs/SPEC.md Section 8.3).
 */

import type {
  LightshowCueResult,
  StageScheduleResponse,
  VoteResult,
} from "./store.ts";
import type { StageWeatherResponse } from "./weather-data.ts";
import type {
  ClockPing,
  RefundRequestRow,
  StageAuthContext,
  VoteDirection,
} from "./types.ts";

export interface StageBackend {
  readonly mode: "sandbox" | "supabase";
  resolveAuth(request: Request, options: { required: boolean }): StageAuthContext | null;
  getSchedule(): StageScheduleResponse | Promise<StageScheduleResponse>;
  castVote(params: {
    auth: StageAuthContext | null;
    artistId: string;
    direction: VoteDirection;
  }): VoteResult | Promise<VoteResult>;
  buildLightshowCue(params: {
    artistId: string;
    pings: ClockPing[];
  }): LightshowCueResult | Promise<LightshowCueResult>;
  requestRefund(params: {
    auth: StageAuthContext | null;
    artistId: string;
  }): RefundRequestRow | Promise<RefundRequestRow>;
  getWeather(): StageWeatherResponse | Promise<StageWeatherResponse>;
}

export interface StageDependencies {
  backend?: StageBackend;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}
