import type { SentimentSnapshot, StageStatus, VotingVisibility } from "./contracts.ts";

/**
 * Numberless split sentiment bar logic (docs/SPEC.md Section 8.2).
 *
 * The bar NEVER renders numbers or percentages. Everything here is internal:
 * callers get a clamped fill fraction and a boolean phase, nothing numeric is
 * ever surfaced to the UI as text.
 */

/** Minimum votes before the real split bar replaces the warm pulse placeholder. */
export const SENTIMENT_QUORUM = 25;

/** The fill is clamped to this band so a landslide never fully hides either side. */
export const SENTIMENT_MIN_FILL = 0.08;
export const SENTIMENT_MAX_FILL = 0.92;

/** Center notch thickness (device-independent px) mandated for Deuteranopia safety. */
export const SENTIMENT_NOTCH_WIDTH = 2;

/** One vote per artist; re-toggling is rate limited to this cooldown (ms). */
export const SENTIMENT_TOGGLE_COOLDOWN_MS = 5000;

/** Grace window after a set flips to ENDED during which a late vote still lands (ms). */
export const SENTIMENT_END_GRACE_MS = 5000;

export type SentimentPhase = "PRE_QUORUM" | "PUBLIC_BAR" | "PRIVATE_FOH_PULSE" | "FROZEN";

export interface SentimentBarModel {
  readonly phase: SentimentPhase;
  /** Fraction of the bar painted positive (left, 👍), clamped 8%..92%. */
  readonly positiveFraction: number;
  /** Total votes, kept internal for phase decisions; the UI must not display it. */
  readonly totalVotes: number;
  readonly frozen: boolean;
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/** True while voting is open: strictly LIVE, plus a short grace after the set ends. */
export function isVotingOpen(
  status: StageStatus,
  msSinceStatusChange = 0
): boolean {
  if (status === "LIVE") return true;
  if (status === "ENDED") return msSinceStatusChange <= SENTIMENT_END_GRACE_MS;
  return false;
}

/** Resolve the raw positive fraction from internal counts, before clamping. */
function rawPositiveFraction(upvotes: number, downvotes: number): number {
  const total = upvotes + downvotes;
  if (total <= 0) return 0.5;
  return upvotes / total;
}

export function buildSentimentBarModel(snapshot: SentimentSnapshot): SentimentBarModel {
  const totalVotes = snapshot.upvotes + snapshot.downvotes;
  const frozen = snapshot.status === "ENDED";
  const positiveFraction = clamp(
    rawPositiveFraction(snapshot.upvotes, snapshot.downvotes),
    SENTIMENT_MIN_FILL,
    SENTIMENT_MAX_FILL
  );

  if (snapshot.status === "ENDED") {
    return { phase: "FROZEN", positiveFraction, totalVotes, frozen: true };
  }
  if (totalVotes < SENTIMENT_QUORUM) {
    return { phase: "PRE_QUORUM", positiveFraction, totalVotes, frozen };
  }
  const phase: SentimentPhase =
    snapshot.visibility === "PRIVATE_FOH_PULSE" ? "PRIVATE_FOH_PULSE" : "PUBLIC_BAR";
  return { phase, positiveFraction, totalVotes, frozen };
}

export type VoteRejection =
  | { readonly ok: false; readonly reason: "NOT_LINKED" }
  | { readonly ok: false; readonly reason: "SET_ENDED"; readonly httpStatus: 409 }
  | { readonly ok: false; readonly reason: "COOLDOWN"; readonly retryAfterMs: number };

export type VoteDecision =
  | { readonly ok: true }
  | VoteRejection;

export interface VoteAttempt {
  readonly ticketLinked: boolean;
  readonly status: StageStatus;
  readonly msSinceStatusChange: number;
  readonly msSinceLastVote: number;
}

/**
 * Decide whether a vote toggle is accepted. Ended sets reject with HTTP 409 and
 * the UI answers with a ±4px shake, never a silent no-op (YouTube anti-pattern).
 */
export function evaluateVoteAttempt(attempt: VoteAttempt): VoteDecision {
  if (!attempt.ticketLinked) {
    return { ok: false, reason: "NOT_LINKED" };
  }
  if (!isVotingOpen(attempt.status, attempt.msSinceStatusChange)) {
    return { ok: false, reason: "SET_ENDED", httpStatus: 409 };
  }
  if (attempt.msSinceLastVote < SENTIMENT_TOGGLE_COOLDOWN_MS) {
    return {
      ok: false,
      reason: "COOLDOWN",
      retryAfterMs: SENTIMENT_TOGGLE_COOLDOWN_MS - attempt.msSinceLastVote
    };
  }
  return { ok: true };
}

/** Apply an accepted toggle to internal counts, enforcing one vote per artist. */
export function applyVoteToggle(
  snapshot: SentimentSnapshot,
  choice: "up" | "down"
): SentimentSnapshot {
  let { upvotes, downvotes, viewerVote } = snapshot;

  if (viewerVote === "up") upvotes = Math.max(0, upvotes - 1);
  if (viewerVote === "down") downvotes = Math.max(0, downvotes - 1);

  const nextVote: "up" | "down" | null = viewerVote === choice ? null : choice;
  if (nextVote === "up") upvotes += 1;
  if (nextVote === "down") downvotes += 1;

  return { ...snapshot, upvotes, downvotes, viewerVote: nextVote };
}

export interface SentimentVisibilityToggle {
  readonly visibility: VotingVisibility;
}

/** Private FOH mode always presents an encouraging hype reading, never a split. */
export function isPrivateHypeMode(toggle: SentimentVisibilityToggle): boolean {
  return toggle.visibility === "PRIVATE_FOH_PULSE";
}
