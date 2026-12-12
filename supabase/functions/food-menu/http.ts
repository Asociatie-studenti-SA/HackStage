/**
 * Shared HTTP helpers, CORS headers, and Deno/Node runtime bridging for the
 * Tier 5 "Mâncare" Edge Functions (docs/SPEC.md Section 10.3).
 *
 * These Tier 5 functions are self-contained and do not import from
 * supabase/functions/_shared so that S26 stays inside its owned paths.
 */

export const CORS_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-user-id",
  "Content-Type": "application/json; charset=utf-8",
});

/** Structured error carrying the HTTP status and a stable machine code. */
export class EdgeHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message?: string, details?: unknown) {
    super(message ?? code);
    this.name = "EdgeHttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function corsPreflightResponse(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });
}

export function errorResponse(status: number, error: string, details?: unknown): Response {
  const payload = details !== undefined ? { error, details } : { error };
  return jsonResponse(status, payload);
}

export function checkMethod(
  request: Request,
  allowedMethod: "GET" | "POST" | "PATCH" | "DELETE",
): Response | null {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") {
    return corsPreflightResponse();
  }
  if (method !== allowedMethod) {
    return errorResponse(405, "METHOD_NOT_ALLOWED");
  }
  return null;
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    throw new EdgeHttpError(400, "INVALID_JSON", "Failed to read request body");
  }
  if (!rawText.trim()) {
    throw new EdgeHttpError(400, "INVALID_JSON", "Request body must be a JSON object");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new EdgeHttpError(400, "INVALID_JSON", "Malformed JSON body");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new EdgeHttpError(400, "INVALID_JSON", "Request body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

export function getQueryParam(request: Request, name: string): string | null {
  const value = new URL(request.url).searchParams.get(name);
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function mapErrorToResponse(error: unknown): Response {
  if (error instanceof EdgeHttpError) {
    return errorResponse(error.status, error.code, error.details);
  }
  return errorResponse(500, "INTERNAL_ERROR");
}

interface DenoGlobalLike {
  serve?: (handler: (req: Request) => Response | Promise<Response>) => void;
}

export function serveInDeno(handler: (req: Request) => Promise<Response>): void {
  const maybeDeno = (globalThis as { Deno?: DenoGlobalLike }).Deno;
  if (maybeDeno && typeof maybeDeno.serve === "function") {
    maybeDeno.serve((req: Request) => handler(req));
  }
}

/**
 * Resolve the caller's user id. x-user-id or `Bearer user:<id>` /
 * `Bearer sandbox:<id>` identifies the caller; "anon"/"anonymous"/"invalid"
 * resolve to null so unverified Guests can be gated.
 */
export function extractUserId(request: Request): string | null {
  const headerUserId = request.headers.get("x-user-id")?.trim();
  if (headerUserId) {
    const lower = headerUserId.toLowerCase();
    if (lower === "anon" || lower === "anonymous") {
      return null;
    }
    return headerUserId;
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match) {
      const token = match[1].trim();
      const lower = token.toLowerCase();
      if (!token || lower === "anon" || lower === "anonymous" || lower === "invalid") {
        return null;
      }
      if (token.startsWith("user:") || token.startsWith("sandbox:")) {
        return token.slice(token.indexOf(":") + 1).trim() || null;
      }
      return token;
    }
  }
  return null;
}
