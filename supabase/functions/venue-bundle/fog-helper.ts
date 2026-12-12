/**
 * Shared Tier 2 domain helpers: initials badge computation, friendship grouping
 * & state transitions, GDPR <10-minute friend-pin filtering, and Fog-of-War
 * anti-cheat evaluation reusing packages/shared/src/map/fogEngine.ts.
 */

import { EdgeHttpError } from "../_shared/types.ts";
import {
  COMPLETION_THRESHOLD,
  MAX_ACCURACY_M,
  MAX_SPEED_MPS,
  SCORING_CELL_COUNT,
  SCORING_GRID_COLS,
  SCORING_GRID_ROWS,
  derivedSpeedMps,
  exploredPercentage,
  scoringCell,
  type Cell,
  type LocationSample,
  type RejectionReason,
} from "../../../packages/shared/src/map/fogEngine.ts";
import type { FriendAction, FriendEntry, FriendsListResponse, FriendshipStatus } from "./types.ts";

/** Stale live locations >= 10 minutes old are hidden from friend pins (SPEC 7.4/7.5). */
export const FRIEND_PIN_MAX_AGE_MS = 10 * 60 * 1000;

export const MAX_FINISHER_RANK = 100;

const CEDILLA_TO_COMMA_BELOW: Readonly<Record<string, string>> = Object.freeze({
  "\u015E": "\u0218",
  "\u015F": "\u0219",
  "\u0162": "\u021A",
  "\u0163": "\u021B",
});

const TURKISH_CEDILLA_RE = /[\u015E\u015F\u0162\u0163]/g;

export function normalizeRomanianText(value: string): string {
  return value.replace(TURKISH_CEDILLA_RE, (ch) => CEDILLA_TO_COMMA_BELOW[ch] ?? ch);
}

/**
 * Computes 2-letter initials (`Andreea Munteanu -> AM`, `Ioana Olteanu -> IO`).
 * Single-token names fall back to the first two characters.
 */
export function computeInitials(displayName: string): string {
  const normalized = normalizeRomanianText(displayName).trim();
  if (!normalized) {
    return "SB";
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toLocaleUpperCase("ro-RO");
  }
  return tokens[0].slice(0, 2).toLocaleUpperCase("ro-RO");
}

export function buildFriendsListResponse(
  mode: "sandbox" | "supabase",
  entries: FriendEntry[],
  statusFilter?: FriendshipStatus,
): FriendsListResponse {
  const filtered = statusFilter ? entries.filter((entry) => entry.status === statusFilter) : entries;
  const pending = filtered.filter((entry) => entry.status === "pending");
  const accepted = filtered.filter((entry) => entry.status === "accepted");
  const blocked = filtered.filter((entry) => entry.status === "blocked");

  return {
    mode,
    items: filtered,
    grouped: { pending, accepted, blocked },
    counts: {
      pending: entries.filter((entry) => entry.status === "pending").length,
      incoming_pending: entries.filter(
        (entry) => entry.status === "pending" && entry.pending_direction === "incoming",
      ).length,
      accepted: entries.filter((entry) => entry.status === "accepted").length,
      blocked: entries.filter((entry) => entry.status === "blocked").length,
    },
  };
}

export interface FriendshipRecordLike {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
}

export interface TransitionDecision {
  outcome: "update" | "delete";
  nextStatus?: FriendshipStatus;
  nextRequesterId?: string;
  nextAddresseeId?: string;
}

/**
 * Validates and computes the next state for a friendship transition.
 */
export function resolveFriendshipTransition(
  row: FriendshipRecordLike,
  viewerId: string,
  action: FriendAction,
): TransitionDecision {
  const isRequester = row.requester_id === viewerId;
  const isAddressee = row.addressee_id === viewerId;
  if (!isRequester && !isAddressee) {
    throw new EdgeHttpError(404, "FRIENDSHIP_NOT_FOUND");
  }
  const otherId = isRequester ? row.addressee_id : row.requester_id;

  switch (action) {
    case "accept": {
      if (row.status !== "pending") {
        throw new EdgeHttpError(409, "INVALID_FRIENDSHIP_TRANSITION", "Only pending requests can be accepted");
      }
      if (!isAddressee) {
        throw new EdgeHttpError(403, "FORBIDDEN_TRANSITION", "Only the addressee can accept an incoming invite");
      }
      return { outcome: "update", nextStatus: "accepted" };
    }
    case "decline": {
      if (row.status !== "pending") {
        throw new EdgeHttpError(409, "INVALID_FRIENDSHIP_TRANSITION", "Only pending requests can be declined");
      }
      if (!isAddressee) {
        throw new EdgeHttpError(403, "FORBIDDEN_TRANSITION", "Only the addressee can decline an incoming invite");
      }
      return { outcome: "delete" };
    }
    case "cancel": {
      if (row.status !== "pending") {
        throw new EdgeHttpError(409, "INVALID_FRIENDSHIP_TRANSITION", "Only pending requests can be canceled");
      }
      if (!isRequester) {
        throw new EdgeHttpError(403, "FORBIDDEN_TRANSITION", "Only the requester can cancel an outgoing invite");
      }
      return { outcome: "delete" };
    }
    case "block": {
      if (row.status === "blocked") {
        if (isRequester) {
          throw new EdgeHttpError(409, "ALREADY_BLOCKED", "User is already blocked");
        }
        throw new EdgeHttpError(403, "FRIENDSHIP_BLOCKED", "Friendship is blocked by the other user");
      }
      return {
        outcome: "update",
        nextStatus: "blocked",
        nextRequesterId: viewerId,
        nextAddresseeId: otherId,
      };
    }
    case "unblock": {
      if (row.status !== "blocked") {
        throw new EdgeHttpError(409, "INVALID_FRIENDSHIP_TRANSITION", "Only blocked friendships can be unblocked");
      }
      if (!isRequester) {
        throw new EdgeHttpError(403, "FORBIDDEN_TRANSITION", "Only the user who blocked can unblock");
      }
      return { outcome: "delete" };
    }
    case "remove": {
      if (row.status !== "accepted") {
        throw new EdgeHttpError(409, "INVALID_FRIENDSHIP_TRANSITION", "Only accepted friends can be removed");
      }
      return { outcome: "delete" };
    }
  }
}

export function isFreshFriendPin(updatedAtIso: string, nowMs: number): boolean {
  const updatedMs = Date.parse(updatedAtIso);
  if (!Number.isFinite(updatedMs)) {
    return false;
  }
  const ageMs = nowMs - updatedMs;
  return ageMs >= 0 && ageMs < FRIEND_PIN_MAX_AGE_MS;
}

export interface FogEvaluationResult {
  accepted: boolean;
  reason: RejectionReason | null;
  cell: Cell;
  unlockedCells: Cell[];
  unlockedCellsAdded: number;
  totalUnlockedCount: number;
  exploredPct: number;
  isComplete: boolean;
}

/**
 * Evaluates a single heartbeat against existing unlocked 15m scoring cells and
 * the previous accepted sample, matching packages/shared/src/map/fogEngine.ts.
 */
export function evaluateFogSample(params: {
  sample: LocationSample;
  unlockedCellKeys: ReadonlySet<string>;
  previousSample: LocationSample | null;
}): FogEvaluationResult {
  const { sample, unlockedCellKeys, previousSample } = params;
  const cell = scoringCell(sample);
  const currentExploredPct = exploredPercentage(unlockedCellKeys.size);
  const currentComplete = unlockedCellKeys.size / SCORING_CELL_COUNT >= COMPLETION_THRESHOLD;

  const reject = (reason: RejectionReason): FogEvaluationResult => ({
    accepted: false,
    reason,
    cell,
    unlockedCells: [],
    unlockedCellsAdded: 0,
    totalUnlockedCount: unlockedCellKeys.size,
    exploredPct: currentExploredPct,
    isComplete: currentComplete,
  });

  if (sample.accuracyM > MAX_ACCURACY_M) {
    return reject("LOW_ACCURACY");
  }

  if (cell.x < 0 || cell.x >= SCORING_GRID_COLS || cell.y < 0 || cell.y >= SCORING_GRID_ROWS) {
    return reject("OUT_OF_BOUNDS");
  }

  if (sample.speedMps !== undefined && sample.speedMps > MAX_SPEED_MPS) {
    return reject("REJECTED_TELEPORT");
  }

  if (previousSample !== null) {
    const derived = derivedSpeedMps(previousSample, sample);
    if (derived > MAX_SPEED_MPS) {
      return reject("REJECTED_TELEPORT");
    }
    const prevCell = scoringCell(previousSample);
    const key = `${cell.x},${cell.y}`;
    const chebyshev = Math.max(Math.abs(prevCell.x - cell.x), Math.abs(prevCell.y - cell.y));
    if (!unlockedCellKeys.has(key) && chebyshev > 1) {
      return reject("REJECTED_TELEPORT");
    }
  }

  const key = `${cell.x},${cell.y}`;
  const isNew = !unlockedCellKeys.has(key);
  const nextCount = isNew ? unlockedCellKeys.size + 1 : unlockedCellKeys.size;

  return {
    accepted: true,
    reason: null,
    cell,
    unlockedCells: isNew ? [cell] : [],
    unlockedCellsAdded: isNew ? 1 : 0,
    totalUnlockedCount: nextCount,
    exploredPct: exploredPercentage(nextCount),
    isComplete: nextCount / SCORING_CELL_COUNT >= COMPLETION_THRESHOLD,
  };
}
