/**
 * Self-contained HTTP helpers, CORS headers, and Deno/Node runtime bridging
 * for the Tier 6 "Colaborări" Edge Functions (docs/SPEC.md Section 11).
 */

export const CORS_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-user-id, x-age-tier, x-ticket-linked",
  "Content-Type": "application/json; charset=utf-8",
});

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
  allowedMethods: readonly ("GET" | "POST" | "PATCH" | "DELETE")[],
): Response | null {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") {
    return corsPreflightResponse();
  }
  if (!allowedMethods.includes(method as "GET" | "POST" | "PATCH" | "DELETE")) {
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
