/**
 * Strict runtime validators for Tier 2 Map & Friends Edge Functions.
 */

import { EdgeHttpError } from "../_shared/types.ts";
import type { FriendAction, FriendshipStatus, LocationHeartbeatInput } from "./types.ts";

const FRIENDSHIP_STATUS_SET = new Set<string>(["pending", "accepted", "blocked"]);
const FRIEND_ACTION_SET = new Set<string>(["accept", "decline", "cancel", "block", "unblock", "remove"]);

const INVITE_ALLOWED_KEYS = new Set<string>(["addressee_id", "target_user_id", "user_id", "handle"]);
const PATCH_FRIEND_ALLOWED_KEYS = new Set<string>(["friendship_id", "id", "target_user_id", "user_id", "action", "status"]);
const HEARTBEAT_ALLOWED_KEYS = new Set<string>([
  "lat",
  "lng",
  "accuracy_m",
  "timestamp_ms",
  "speed_mps",
  "heading_deg",
]);

function assertNoUnknownKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>, code: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new EdgeHttpError(400, code, `Unknown key: ${key}`, { field: key });
    }
  }
}

function readOptionalTrimmedString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", `${field} must be a non-empty string`, { field });
  }
  return value.trim();
}

function readFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", `${field} must be a finite number`, { field });
  }
  return value;
}

export function validateFriendsStatusQuery(url: URL): FriendshipStatus | undefined {
  const raw = url.searchParams.get("status");
  if (raw === null || raw.trim() === "") {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (!FRIENDSHIP_STATUS_SET.has(normalized)) {
    throw new EdgeHttpError(400, "INVALID_STATUS", `Unsupported friendship status filter: ${raw}`);
  }
  return normalized as FriendshipStatus;
}

export function validateFriendInviteBody(body: Record<string, unknown>): {
  addresseeId?: string;
  handle?: string;
} {
  assertNoUnknownKeys(body, INVITE_ALLOWED_KEYS, "INVALID_REQUEST");

  const a = readOptionalTrimmedString(body.addressee_id, "addressee_id");
  const t = readOptionalTrimmedString(body.target_user_id, "target_user_id");
  const u = readOptionalTrimmedString(body.user_id, "user_id");
  const rawHandle = readOptionalTrimmedString(body.handle, "handle");

  const distinctIds = new Set([a, t, u].filter((v): v is string => v !== undefined));
  if (distinctIds.size > 1) {
    throw new EdgeHttpError(400, "TARGET_USER_MISMATCH", "Conflicting target user id fields");
  }
  const addresseeId = [...distinctIds][0];
  const handle = rawHandle ? rawHandle.replace(/^@+/, "").toLowerCase() : undefined;

  if (!addresseeId && !handle) {
    throw new EdgeHttpError(400, "TARGET_USER_REQUIRED", "Provide addressee_id or handle");
  }

  return { addresseeId, handle };
}

export function validateFriendPatchBody(body: Record<string, unknown>): {
  friendshipId?: string;
  targetUserId?: string;
  action: FriendAction;
} {
  assertNoUnknownKeys(body, PATCH_FRIEND_ALLOWED_KEYS, "INVALID_REQUEST");

  const fid = readOptionalTrimmedString(body.friendship_id, "friendship_id");
  const id = readOptionalTrimmedString(body.id, "id");
  if (fid && id && fid !== id) {
    throw new EdgeHttpError(400, "FRIENDSHIP_ID_MISMATCH", "Conflicting friendship_id and id");
  }
  const friendshipId = fid ?? id;

  const tid = readOptionalTrimmedString(body.target_user_id, "target_user_id");
  const uid = readOptionalTrimmedString(body.user_id, "user_id");
  if (tid && uid && tid !== uid) {
    throw new EdgeHttpError(400, "TARGET_USER_MISMATCH", "Conflicting target_user_id and user_id");
  }
  const targetUserId = tid ?? uid;

  if (!friendshipId && !targetUserId) {
    throw new EdgeHttpError(400, "FRIENDSHIP_ID_REQUIRED", "Provide friendship_id or target_user_id");
  }

  let actionRaw = readOptionalTrimmedString(body.action, "action")?.toLowerCase();
  if (!actionRaw && body.status !== undefined) {
    const statusRaw = readOptionalTrimmedString(body.status, "status")?.toLowerCase();
    if (statusRaw === "accepted") actionRaw = "accept";
    else if (statusRaw === "blocked") actionRaw = "block";
    else {
      throw new EdgeHttpError(400, "INVALID_ACTION", "Unsupported status transition");
    }
  }

  if (!actionRaw || !FRIEND_ACTION_SET.has(actionRaw)) {
    throw new EdgeHttpError(400, "INVALID_ACTION", "Action must be accept|decline|cancel|block|unblock|remove");
  }

  return {
    friendshipId,
    targetUserId,
    action: actionRaw as FriendAction,
  };
}

export function validateLocationHeartbeatBody(body: Record<string, unknown>): LocationHeartbeatInput {
  assertNoUnknownKeys(body, HEARTBEAT_ALLOWED_KEYS, "INVALID_LOCATION_PAYLOAD");

  const lat = readFiniteNumber(body.lat, "lat");
  if (lat < -90 || lat > 90) {
    throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", "lat must be between -90 and 90", { field: "lat" });
  }

  const lng = readFiniteNumber(body.lng, "lng");
  if (lng < -180 || lng > 180) {
    throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", "lng must be between -180 and 180", { field: "lng" });
  }

  const accuracy_m = readFiniteNumber(body.accuracy_m, "accuracy_m");
  if (accuracy_m < 0) {
    throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", "accuracy_m must be >= 0", { field: "accuracy_m" });
  }

  let timestamp_ms: number | undefined;
  if (body.timestamp_ms !== undefined) {
    timestamp_ms = readFiniteNumber(body.timestamp_ms, "timestamp_ms");
    if (timestamp_ms < 0) {
      throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", "timestamp_ms must be >= 0", {
        field: "timestamp_ms",
      });
    }
  }

  let speed_mps: number | undefined;
  if (body.speed_mps !== undefined && body.speed_mps !== null) {
    speed_mps = readFiniteNumber(body.speed_mps, "speed_mps");
    if (speed_mps < 0) {
      throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", "speed_mps must be >= 0", { field: "speed_mps" });
    }
  }

  let heading_deg: number | undefined;
  if (body.heading_deg !== undefined && body.heading_deg !== null) {
    heading_deg = readFiniteNumber(body.heading_deg, "heading_deg");
    if (heading_deg < 0 || heading_deg >= 360) {
      throw new EdgeHttpError(400, "INVALID_LOCATION_PAYLOAD", "heading_deg must be in [0, 360)", {
        field: "heading_deg",
      });
    }
  }

  return {
    lat,
    lng,
    accuracy_m,
    timestamp_ms,
    speed_mps,
    heading_deg,
  };
}
