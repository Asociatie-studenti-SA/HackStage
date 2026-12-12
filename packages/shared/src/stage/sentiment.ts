/**
 * Numberless split sentiment bar rules (docs/SPEC.md Section 8.2).
 *
 * The bar shows a left #22C55E (👍) share against a right #EF4444 (👎) share
 * with a mandatory 2 px #FFFFFF center notch. It NEVER renders a number or a
 * `%`: this module returns ratios in [0, 1] for layout only, and offers no
 * numeric or percentage formatter by design.
 *
 * Vote rules enforced here:
 *   * one vote per artist per ticket holder (schema UNIQUE (artist_id, user_id));
 *   * a 5 s toggle cooldown;
 *   * voting is open only while status === "LIVE" (+5 s grace); a vote against an
 *     ENDED set is rejected with HTTP 409 and a ±4 px shake;
 *   * the bar stays hidden behind a warm pulse until quorum (>= 25 votes);
 *   * the visible notch ratio is clamped to 8%..92% so neither side vanishes.
 */

import {
  SPLIT_MAX_RATIO,
  SPLIT_MIN_RATIO,
  VOTE_COOLDOWN_MS,
  VOTE_GRACE_MS,
  VOTE_QUORUM,
  type ArtistStatus,
  type Sentiment,
} from "./catalog.ts";

export interface VoteTally {
  readonly up: number;
  readonly down: number;
}

/** Total votes in a tally. */
export function totalVotes(tally: VoteTally): number {
  return tally.up + tally.down;
}

/** Quorum (>= 25) reached: the bar may leave its warm pulse. */
export function hasQuorum(tally: VoteTally): boolean {
  return totalVotes(tally) >= VOTE_QUORUM;
}

/**
 * Left (👍) share of the bar as a ratio in [SPLIT_MIN_RATIO, SPLIT_MAX_RATIO].
 * Clamped so a landslide never collapses a side to zero width. An empty tally
 * sits dead-center at 0.5. This is layout-only: no number is ever shown.
 */
export function splitRatio(tally: VoteTally): number {
  const total = totalVotes(tally);
  const raw = total === 0 ? 0.5 : tally.up / total;
  return Math.min(SPLIT_MAX_RATIO, Math.max(SPLIT_MIN_RATIO, raw));
}

export type SplitBarState = "WARM_PULSE" | "PUBLIC_BAR" | "PRIVATE_FOH_PULSE" | "HIDDEN";

/**
 * What the bar renders. Below quorum it is a warm pulse; at quorum it becomes
 * a PUBLIC_BAR or stays a PRIVATE_FOH_PULSE depending on visibility; once a set
 * ends the live bar is hidden. leftRatio is for width only.
 */
export function splitBarState(
  tally: VoteTally,
  status: ArtistStatus,
  visibility: "PUBLIC_BAR" | "PRIVATE_FOH_PULSE",
): { readonly state: SplitBarState; readonly leftRatio: number } {
  const leftRatio = splitRatio(tally);
  if (status !== "LIVE") return { state: "HIDDEN", leftRatio };
  if (!hasQuorum(tally)) return { state: "WARM_PULSE", leftRatio };
  return { state: visibility, leftRatio };
}

/** Voting is open while LIVE, plus a short grace after the set ends. */
export function isVotingOpen(status: ArtistStatus, msSinceSetEnded = 0): boolean {
  if (status === "LIVE") return true;
  if (status === "ENDED") return msSinceSetEnded <= VOTE_GRACE_MS;
  return false;
}

export interface VoteAttempt {
  readonly status: ArtistStatus;
  /** ms since the set ended; used only for the ENDED grace window. */
  readonly msSinceSetEnded?: number;
  /** Timestamp of this holder's previous toggle for this artist, if any. */
  readonly lastVoteAtMs?: number;
  readonly nowMs: number;
  /** True when the holder already has a row for this artist (UNIQUE pair). */
  readonly hasExistingVote: boolean;
}

export type VoteRejectionCode = "LIVE_SET_ENDED" | "COOLDOWN_ACTIVE";

export type VoteDecision =
  | { readonly ok: true; readonly action: "INSERT" | "TOGGLE" }
  | {
      readonly ok: false;
      readonly code: VoteRejectionCode;
      readonly httpStatus: number;
      readonly message: string;
      /** UI hint: shake the bar ±4 px on a closed set.  */
      readonly shake: boolean;
    };

/** Message shown (and returned by the stage-vote function) when a set has ended. */
export const LIVE_SET_ENDED_MESSAGE = "Live set ended — voting closed";

/**
 * Decides whether a toggle is accepted. Closed sets return HTTP 409 with the
 * ±4 px shake; a toggle inside the 5 s cooldown returns HTTP 429. An accepted
 * attempt is a TOGGLE when a row already exists (the UNIQUE pair is updated in
 * place), otherwise an INSERT.
 */
export function evaluateVote(attempt: VoteAttempt): VoteDecision {
  if (!isVotingOpen(attempt.status, attempt.msSinceSetEnded ?? 0)) {
    return {
      ok: false,
      code: "LIVE_SET_ENDED",
      httpStatus: 409,
      message: LIVE_SET_ENDED_MESSAGE,
      shake: true,
    };
  }
  if (attempt.lastVoteAtMs !== undefined) {
    const elapsed = attempt.nowMs - attempt.lastVoteAtMs;
    if (elapsed < VOTE_COOLDOWN_MS) {
      return {
        ok: false,
        code: "COOLDOWN_ACTIVE",
        httpStatus: 429,
        message: "Vote cooldown active",
        shake: false,
      };
    }
  }
  return { ok: true, action: attempt.hasExistingVote ? "TOGGLE" : "INSERT" };
}

/** Applies one accepted vote to a running tally, respecting the single-vote rule. */
export function applyVote(
  tally: VoteTally,
  sentiment: Sentiment,
  previous?: Sentiment,
): VoteTally {
  const next = { up: tally.up, down: tally.down };
  if (previous === sentiment) return next;
  if (previous === "UP") next.up -= 1;
  if (previous === "DOWN") next.down -= 1;
  if (sentiment === "UP") next.up += 1;
  else next.down += 1;
  return next;
}
