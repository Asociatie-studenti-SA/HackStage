/**
 * Strict request-body validators for the Tier 3 "Pe scenă" Edge Functions.
 */

import { EdgeHttpError } from "./http.ts";
import type { ClockPing, VoteDirection } from "./types.ts";

const UUID_LIKE = /^[a-z0-9-]{8,64}$/i;

function assertNoUnknownKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new EdgeHttpError(400, "UNKNOWN_FIELD", `Unknown key: ${key}`, { field: key });
    }
  }
}

function requireArtistId(value: unknown): string {
  if (typeof value !== "string" || !UUID_LIKE.test(value)) {
    throw new EdgeHttpError(400, "INVALID_ARTIST_ID");
  }
  return value;
}

const VOTE_KEYS = new Set(["artist_id", "direction"]);

export function validateVoteBody(body: Record<string, unknown>): {
  artistId: string;
  direction: VoteDirection;
} {
  assertNoUnknownKeys(body, VOTE_KEYS);
  const artistId = requireArtistId(body.artist_id);
  if (body.direction !== "up" && body.direction !== "down") {
    throw new EdgeHttpError(400, "INVALID_DIRECTION", "direction must be 'up' or 'down'");
  }
  return { artistId, direction: body.direction };
}

const CUE_KEYS = new Set(["artist_id", "pings"]);

export function validateLightshowBody(body: Record<string, unknown>): {
  artistId: string;
  pings: ClockPing[];
} {
  assertNoUnknownKeys(body, CUE_KEYS);
  const artistId = requireArtistId(body.artist_id);
  if (!Array.isArray(body.pings) || body.pings.length < 3) {
    throw new EdgeHttpError(400, "INSUFFICIENT_PINGS", "At least 3 clock pings are required");
  }
  const pings = body.pings.map((raw, index) => parsePing(raw, index));
  return { artistId, pings };
}

function parsePing(raw: unknown, index: number): ClockPing {
  if (typeof raw !== "object" || raw === null) {
    throw new EdgeHttpError(400, "INVALID_PING", `Ping ${index} must be an object`);
  }
  const ping = raw as Record<string, unknown>;
  const clientSent = ping.client_sent_ms;
  const serverRecv = ping.server_recv_ms;
  const clientRecv = ping.client_recv_ms;
  if (
    typeof clientSent !== "number" ||
    typeof serverRecv !== "number" ||
    typeof clientRecv !== "number" ||
    !Number.isFinite(clientSent) ||
    !Number.isFinite(serverRecv) ||
    !Number.isFinite(clientRecv)
  ) {
    throw new EdgeHttpError(400, "INVALID_PING", `Ping ${index} requires numeric timestamps`);
  }
  return { client_sent_ms: clientSent, server_recv_ms: serverRecv, client_recv_ms: clientRecv };
}

const REFUND_KEYS = new Set(["artist_id"]);

export function validateRefundBody(body: Record<string, unknown>): { artistId: string } {
  assertNoUnknownKeys(body, REFUND_KEYS);
  return { artistId: requireArtistId(body.artist_id) };
}
