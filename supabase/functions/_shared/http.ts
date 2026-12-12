/**
 * HTTP request/response helpers, CORS headers, and Deno/Node runtime bridging.
 */

import { EdgeHttpError } from "./types.ts";

export const CORS_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-user-id",
  "Content-Type": "application/json; charset=utf-8",
});

export function corsPreflightResponse(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: CORS_HEADERS,
  });
}

export function errorResponse(status: number, error: string, details?: unknown): Response {
  const payload = details !== undefined ? { error, details } : { error };
  return jsonResponse(status, payload);
}

export function checkMethod(request: Request, allowedMethod: "GET" | "POST" | "PATCH" | "DELETE"): Response | null {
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

export function extractSegmentParam(pathname: string, patterns: readonly RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(pathname);
    if (match?.[1]) {
      try {
        return decodeURIComponent(match[1]).trim() || null;
      } catch {
        throw new EdgeHttpError(400, "INVALID_PATH_PARAM");
      }
    }
  }
  return null;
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
