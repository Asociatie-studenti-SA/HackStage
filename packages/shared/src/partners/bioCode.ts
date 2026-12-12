/**
 * Tier 6 YouTube Bio-Code challenge (docs/SPEC.md Section 11.1, Skill 06 Block 2).
 *
 * The creator pastes a short `SB-XXXX` code into their YouTube channel bio. A server-side
 * Edge Function (`POST /functions/v1/youtube-verify`) then resolves the handle via
 * `channels.list?forHandle` (1 quota unit, `< 500 ms` target) and confirms the code is present.
 * No YouTube API key is ever shipped to the client, so this module only models the code
 * lifecycle; it never performs the network call itself.
 */

/** Prefix for every StageBuddy bio challenge code. */
export const BIO_CODE_PREFIX = "SB-";

/** Alphabet for the random suffix: unambiguous uppercase letters + digits (no O/0, I/1). */
export const BIO_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Length of the random suffix after the `SB-` prefix. */
export const BIO_CODE_SUFFIX_LENGTH = 4;

/** `< 500 ms` soft target and `2.5 s` hard retry ceiling for the Edge Function (Skill 06 State 3). */
export const BIO_CODE_TIMING_MS = Object.freeze({
  softTargetMs: 500,
  firstAttemptMs: 300,
  retryCeilingMs: 2_500,
} as const);

/** Default lifetime of a pending bio code before it must be regenerated. */
export const BIO_CODE_TTL_MS = 15 * 60 * 1000;

const BIO_CODE_PATTERN = new RegExp(`^${BIO_CODE_PREFIX}[${BIO_CODE_ALPHABET}]{${BIO_CODE_SUFFIX_LENGTH}}$`);

export type BioCodeRandom = () => number;

/**
 * Generates a `SB-XXXX` bio code. Pass a seeded `random` for deterministic tests;
 * defaults to `Math.random`.
 */
export function generateBioCode(random: BioCodeRandom = Math.random): string {
  let suffix = "";
  for (let index = 0; index < BIO_CODE_SUFFIX_LENGTH; index += 1) {
    const draw = random();
    if (!Number.isFinite(draw) || draw < 0 || draw >= 1) {
      throw new RangeError("random() must return a value in [0, 1)");
    }
    const position = Math.floor(draw * BIO_CODE_ALPHABET.length);
    suffix += BIO_CODE_ALPHABET.charAt(position);
  }
  return `${BIO_CODE_PREFIX}${suffix}`;
}

/** True when `code` matches the exact `SB-XXXX` shape over the approved alphabet. */
export function isValidBioCode(code: string): boolean {
  return BIO_CODE_PATTERN.test(code);
}

/**
 * Normalizes a raw YouTube handle to the canonical `@handle` form used for
 * `channels.list?forHandle`. Strips a leading `@`, URL prefixes, and surrounding whitespace.
 */
export function normalizeYouTubeHandle(raw: string): string {
  let handle = raw.trim();
  const urlMatch = handle.match(/youtube\.com\/@?([A-Za-z0-9._-]+)/i);
  if (urlMatch?.[1]) {
    handle = urlMatch[1];
  }
  handle = handle.replace(/^@+/, "");
  if (handle.length === 0) {
    throw new RangeError("YouTube handle must not be empty");
  }
  return `@${handle}`;
}

export interface BioCodeVerificationInput {
  /** The code StageBuddy issued and expects to find in the bio. */
  readonly expectedCode: string;
  /** The channel description/bio text returned server-side by the Edge Function. */
  readonly channelBio: string;
  /** Elapsed Edge Function latency in milliseconds (used only for the timing flag). */
  readonly elapsedMs: number;
}

export interface BioCodeVerificationResult {
  readonly verified: boolean;
  /** True when the Edge Function responded within the `< 500 ms` soft target. */
  readonly withinSoftTarget: boolean;
  readonly elapsedMs: number;
}

/**
 * Confirms the expected `SB-XXXX` code appears in the fetched channel bio (case-insensitive).
 * Pure: the caller performs the quota-bound lookup server-side and passes the bio text here.
 */
export function verifyBioCodePresence(input: BioCodeVerificationInput): BioCodeVerificationResult {
  if (!isValidBioCode(input.expectedCode)) {
    throw new RangeError(`expectedCode is not a valid bio code: ${input.expectedCode}`);
  }
  if (!Number.isFinite(input.elapsedMs) || input.elapsedMs < 0) {
    throw new RangeError("elapsedMs must be a finite non-negative number");
  }
  const verified = input.channelBio.toUpperCase().includes(input.expectedCode.toUpperCase());
  return {
    verified,
    withinSoftTarget: input.elapsedMs <= BIO_CODE_TIMING_MS.softTargetMs,
    elapsedMs: input.elapsedMs,
  };
}
