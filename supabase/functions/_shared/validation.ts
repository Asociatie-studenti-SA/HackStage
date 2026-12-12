/**
 * Strict runtime validators and shared business rules for Tier 1 Edge Functions.
 */

import {
  EdgeHttpError,
  type AppRole,
  type EngageAction,
  type FeedCursor,
  type FollowAction,
  type Locale,
  type TemplateFilter,
  type ThemeMode,
  type UserSettingsPatch,
} from "./types.ts";

export const DEFAULT_FEED_LIMIT = 10;
export const MAX_FEED_LIMIT = 50;
export const PARENTAL_CONSENT_AGE = 16;
export const ADULT_AGE = 18;

const TEMPLATE_FILTER_SET = new Set<string>(["toate", "prietenie", "dans", "mancare", "noapte"]);
const ENGAGE_ACTION_SET = new Set<string>(["like", "unlike", "save", "unsave", "share", "comment"]);
const FOLLOW_ACTION_SET = new Set<string>(["follow", "unfollow"]);
const LOCALE_SET = new Set<string>(["ro", "en"]);
const THEME_MODE_SET = new Set<string>(["light_plum", "night_oled", "sunlight_hbm"]);
const APP_ROLE_SET = new Set<string>(["attendee", "artist_manager", "wbt_ops", "admin"]);

const ENGAGE_ALLOWED_KEYS = new Set<string>(["action", "comment_text", "video_id"]);
const FOLLOW_ALLOWED_KEYS = new Set<string>(["action", "target_user_id", "user_id"]);
const SETTINGS_ALLOWED_KEYS = new Set<string>([
  "notif_stages_concerts",
  "notif_brand_collabs",
  "notif_food_offers",
  "locale",
  "share_location_on_map",
  "is_public_account",
  "theme_mode",
  "expo_push_token",
]);
const MARK_NOTIF_ALLOWED_KEYS = new Set<string>(["notification_ids", "all"]);
const LINK_TICKET_ALLOWED_KEYS = new Set<string>(["ticket_code", "dob", "parental_consent_token"]);

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const INVALID_CONSENT_TOKENS = new Set<string>(["false", "null", "undefined", "none", "invalid"]);

function assertNoUnknownKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>, code: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new EdgeHttpError(400, code, `Unknown key: ${key}`, { field: key });
    }
  }
}

export function sanitizeAppRole(value: unknown): AppRole {
  return typeof value === "string" && APP_ROLE_SET.has(value) ? (value as AppRole) : "attendee";
}

/**
 * Authoritative server-side derivation of videos.is_public:
 * user_settings.is_public_account && parental_consent_ok (plus READY & not pr_safety_flag).
 */
export function deriveVideoIsPublic(params: {
  isPublicAccount: boolean;
  parentalConsentOk: boolean;
  status?: string;
  prSafetyFlag?: boolean;
}): boolean {
  return Boolean(
    params.isPublicAccount &&
      params.parentalConsentOk &&
      (params.status ?? "READY") === "READY" &&
      !params.prSafetyFlag,
  );
}

export function encodeFeedCursor(cursor: FeedCursor): string {
  const json = JSON.stringify({ c: cursor.created_at, i: cursor.id });
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeFeedCursor(raw: string): FeedCursor {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new EdgeHttpError(400, "INVALID_CURSOR");
  }
  try {
    const padded = trimmed.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((trimmed.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { c?: unknown; i?: unknown };
    if (
      typeof parsed?.c !== "string" ||
      Number.isNaN(Date.parse(parsed.c)) ||
      typeof parsed?.i !== "string" ||
      parsed.i.trim().length === 0
    ) {
      throw new Error("Invalid cursor shape");
    }
    return { created_at: parsed.c, id: parsed.i };
  } catch {
    throw new EdgeHttpError(400, "INVALID_CURSOR");
  }
}

export function validateFeedQuery(url: URL): { cursor: FeedCursor | null; limit: number } {
  const rawLimit = url.searchParams.get("limit");
  let limit = DEFAULT_FEED_LIMIT;
  if (rawLimit !== null && rawLimit !== "") {
    if (!/^\d+$/.test(rawLimit.trim())) {
      throw new EdgeHttpError(400, "INVALID_LIMIT");
    }
    const parsed = Number.parseInt(rawLimit.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new EdgeHttpError(400, "INVALID_LIMIT");
    }
    limit = Math.min(parsed, MAX_FEED_LIMIT);
  }

  const rawCursor = url.searchParams.get("cursor");
  const cursor = rawCursor !== null && rawCursor !== "" ? decodeFeedCursor(rawCursor) : null;
  return { cursor, limit };
}

export function validateTemplatesCategory(url: URL): TemplateFilter {
  const raw = url.searchParams.get("category");
  if (raw === null || raw.trim() === "") {
    return "toate";
  }
  const normalized = raw.trim().toLowerCase();
  if (!TEMPLATE_FILTER_SET.has(normalized)) {
    throw new EdgeHttpError(400, "INVALID_CATEGORY");
  }
  return normalized as TemplateFilter;
}

export function validateEngageBody(
  body: Record<string, unknown>,
  pathVideoId: string | null,
  queryVideoId: string | null,
): { videoId: string; action: EngageAction; commentText?: string } {
  assertNoUnknownKeys(body, ENGAGE_ALLOWED_KEYS, "INVALID_REQUEST");

  const bodyVideoId =
    body.video_id === undefined
      ? null
      : typeof body.video_id === "string" && body.video_id.trim().length > 0
        ? body.video_id.trim()
        : (() => {
            throw new EdgeHttpError(400, "INVALID_VIDEO_ID");
          })();

  const routeVideoId = pathVideoId ?? queryVideoId;
  if (routeVideoId && bodyVideoId && routeVideoId !== bodyVideoId) {
    throw new EdgeHttpError(400, "VIDEO_ID_MISMATCH");
  }
  const videoId = routeVideoId ?? bodyVideoId;
  if (!videoId) {
    throw new EdgeHttpError(400, "VIDEO_ID_REQUIRED");
  }

  if (typeof body.action !== "string" || !ENGAGE_ACTION_SET.has(body.action)) {
    throw new EdgeHttpError(400, "INVALID_ACTION");
  }
  const action = body.action as EngageAction;

  let commentText: string | undefined;
  if (body.comment_text !== undefined) {
    if (typeof body.comment_text !== "string" || body.comment_text.length > 2000) {
      throw new EdgeHttpError(400, "INVALID_COMMENT_TEXT");
    }
    commentText = body.comment_text.trim();
  }

  if (action === "comment" && (!commentText || commentText.length === 0)) {
    throw new EdgeHttpError(400, "COMMENT_TEXT_REQUIRED");
  }

  return { videoId, action, commentText };
}

export function validateFollowBody(
  body: Record<string, unknown>,
  pathUserId: string | null,
  queryUserId: string | null,
): { targetUserId: string; action: FollowAction } {
  assertNoUnknownKeys(body, FOLLOW_ALLOWED_KEYS, "INVALID_REQUEST");

  const rawBodyTarget = body.target_user_id ?? body.user_id;
  if (body.target_user_id !== undefined && body.user_id !== undefined && body.target_user_id !== body.user_id) {
    throw new EdgeHttpError(400, "TARGET_USER_ID_MISMATCH");
  }

  const bodyUserId =
    rawBodyTarget === undefined
      ? null
      : typeof rawBodyTarget === "string" && rawBodyTarget.trim().length > 0
        ? rawBodyTarget.trim()
        : (() => {
            throw new EdgeHttpError(400, "INVALID_TARGET_USER_ID");
          })();

  const routeUserId = pathUserId ?? queryUserId;
  if (routeUserId && bodyUserId && routeUserId !== bodyUserId) {
    throw new EdgeHttpError(400, "TARGET_USER_ID_MISMATCH");
  }
  const targetUserId = routeUserId ?? bodyUserId;
  if (!targetUserId) {
    throw new EdgeHttpError(400, "TARGET_USER_ID_REQUIRED");
  }

  if (typeof body.action !== "string" || !FOLLOW_ACTION_SET.has(body.action)) {
    throw new EdgeHttpError(400, "INVALID_ACTION");
  }

  return { targetUserId, action: body.action as FollowAction };
}

export function validateUserSettingsPatch(body: Record<string, unknown>): UserSettingsPatch {
  assertNoUnknownKeys(body, SETTINGS_ALLOWED_KEYS, "INVALID_SETTINGS_PATCH");

  const patch: UserSettingsPatch = {};
  const booleanKeys = [
    "notif_stages_concerts",
    "notif_brand_collabs",
    "notif_food_offers",
    "share_location_on_map",
    "is_public_account",
  ] as const;

  for (const key of booleanKeys) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== "boolean") {
        throw new EdgeHttpError(400, "INVALID_SETTINGS_PATCH", `${key} must be boolean`, { field: key });
      }
      patch[key] = body[key];
    }
  }

  if (body.locale !== undefined) {
    if (typeof body.locale !== "string" || !LOCALE_SET.has(body.locale)) {
      throw new EdgeHttpError(400, "INVALID_SETTINGS_PATCH", "Invalid locale", { field: "locale" });
    }
    patch.locale = body.locale as Locale;
  }

  if (body.theme_mode !== undefined) {
    if (typeof body.theme_mode !== "string" || !THEME_MODE_SET.has(body.theme_mode)) {
      throw new EdgeHttpError(400, "INVALID_SETTINGS_PATCH", "Invalid theme_mode", { field: "theme_mode" });
    }
    patch.theme_mode = body.theme_mode as ThemeMode;
  }

  if (body.expo_push_token !== undefined) {
    if (body.expo_push_token === null) {
      patch.expo_push_token = null;
    } else if (typeof body.expo_push_token === "string" && body.expo_push_token.length >= 1) {
      patch.expo_push_token = body.expo_push_token;
    } else {
      throw new EdgeHttpError(400, "INVALID_SETTINGS_PATCH", "Invalid expo_push_token", {
        field: "expo_push_token",
      });
    }
  }

  if (Object.keys(patch).length === 0) {
    throw new EdgeHttpError(400, "EMPTY_SETTINGS_PATCH", "Patch must change at least one setting");
  }

  return patch;
}

export function validateMarkNotificationsReadBody(
  body: Record<string, unknown>,
): { all: true; notificationIds?: undefined } | { all: false; notificationIds: string[] } {
  assertNoUnknownKeys(body, MARK_NOTIF_ALLOWED_KEYS, "INVALID_REQUEST");

  const hasAll = body.all !== undefined;
  const hasIds = body.notification_ids !== undefined;

  if (hasAll && typeof body.all !== "boolean") {
    throw new EdgeHttpError(400, "INVALID_REQUEST", "all must be boolean");
  }
  if ((body.all === true) === hasIds) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", "Provide either notification_ids or all: true, not both");
  }
  if (hasAll && body.all === false) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", "all must be true when provided");
  }

  if (body.all === true) {
    return { all: true };
  }

  if (!Array.isArray(body.notification_ids) || body.notification_ids.length === 0) {
    throw new EdgeHttpError(400, "INVALID_REQUEST", "notification_ids must be a non-empty array");
  }

  const normalizedIds: string[] = [];
  const seen = new Set<string>();
  for (const entry of body.notification_ids) {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      throw new EdgeHttpError(400, "INVALID_REQUEST", "Each notification id must be a non-empty string");
    }
    const clean = entry.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      normalizedIds.push(clean);
    }
  }

  return { all: false, notificationIds: normalizedIds };
}

export function parseIsoCalendarDate(dobIso: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(dobIso);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function computeAgeYears(dobIso: string, referenceDate: Date): number | null {
  const parsed = parseIsoCalendarDate(dobIso);
  if (!parsed) {
    return null;
  }
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();
  let age = refYear - parsed.year;
  if (refMonth < parsed.month || (refMonth === parsed.month && refDay < parsed.day)) {
    age -= 1;
  }
  if (age < 0 || age > 120) {
    return null;
  }
  return age;
}

export function hasValidParentalConsentToken(token: string | undefined): boolean {
  if (!token) {
    return false;
  }
  const trimmed = token.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return !INVALID_CONSENT_TOKENS.has(trimmed.toLowerCase());
}

export function validateLinkTicketBody(
  body: Record<string, unknown>,
  referenceDate: Date,
): { ticketCode: string; dob: string; age: number; parentalConsentToken?: string } {
  assertNoUnknownKeys(body, LINK_TICKET_ALLOWED_KEYS, "INVALID_REQUEST");

  if (typeof body.ticket_code !== "string") {
    throw new EdgeHttpError(400, "INVALID_TICKET_CODE");
  }
  const ticketCode = body.ticket_code.trim();
  if (ticketCode.length === 0 || ticketCode.length > 128) {
    throw new EdgeHttpError(400, "INVALID_TICKET_CODE");
  }

  if (typeof body.dob !== "string") {
    throw new EdgeHttpError(400, "INVALID_DOB");
  }
  const dob = body.dob.trim();
  const age = computeAgeYears(dob, referenceDate);
  if (age === null) {
    throw new EdgeHttpError(400, "INVALID_DOB");
  }

  let parentalConsentToken: string | undefined;
  if (body.parental_consent_token !== undefined && body.parental_consent_token !== null) {
    if (typeof body.parental_consent_token !== "string") {
      throw new EdgeHttpError(400, "INVALID_PARENTAL_CONSENT_TOKEN");
    }
    const trimmedToken = body.parental_consent_token.trim();
    if (trimmedToken.length > 0) {
      parentalConsentToken = trimmedToken;
    }
  }

  return {
    ticketCode: ticketCode.toUpperCase(),
    dob,
    age,
    parentalConsentToken,
  };
}
