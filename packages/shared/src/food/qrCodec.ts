/**
 * Compact 118-byte Version 7 ECC-M White Island QR Engine (docs/SPEC.md Section 10.2).
 *
 * Binary layout (118 bytes total, exact QR Version 7 45x45 ECC-M ceiling):
 *   - Bytes  0..53  (54 B): header payload
 *       [0]     ver_flags: high nibble = version (7), bit 0 = age_check_required
 *       [1]     lane_id   (0..255 deterministic pickup window partition)
 *       [2]     kid       (signing key id, 0..255)
 *       [3..8]  order_id  (6 B folded digest)
 *       [9..14] vendor_id (6 B folded digest)
 *       [15..20] user_id  (6 B folded digest)
 *       [21..36] items_hash (16 B SHA-256 prefix of canonical cart items)
 *       [37..48] nonce    (12 B anti-replay single-use nonce digest)
 *       [49..52] exp      (4 B uint32 big-endian epoch seconds)
 *       [53]     reserved (0x00)
 *   - Bytes 54..117 (64 B): Ed25519 detached signature over bytes 0..53
 *
 * Encoded as RFC 9285 Base45 for alphanumeric QR Version 7 (45x45 modules, ECC-M).
 * Pure TypeScript RFC 8032 Ed25519 + SHA-256/512 runs 100% offline in Node, Deno,
 * and React Native Hermes with zero native dependencies.
 */

import type { I18nCopy, VatRate } from "./vatAndLegal.ts";

export const QR_VERSION = 7;
export const QR_MODULES_PER_SIDE = 45;
export const QR_ECC_LEVEL = "M" as const;

export const QR_HEADER_BYTES = 54;
export const QR_SIGNATURE_BYTES = 64;
export const QR_PAYLOAD_BYTES = QR_HEADER_BYTES + QR_SIGNATURE_BYTES; // 118 bytes

export const FLAG_AGE_CHECK_REQUIRED = 0x01;

export const WHITE_ISLAND_OPTICAL_SPECS = Object.freeze({
  qrVersion: QR_VERSION,
  modulesPerSide: QR_MODULES_PER_SIDE,
  eccLevel: QR_ECC_LEVEL,
  maxBytes: QR_PAYLOAD_BYTES,
  minQuietZonePt: 24,
  minQuietZoneModules: 4.0,
  moduleSnapPt: 0.5,
  hourBarHeightPt: 10,
  totpRefreshSec: 15,
  kdsScanLockMs: 1200,
  torchButtonPt: 56,
} as const);

export interface QrHeaderFields {
  readonly version: number;
  readonly ageCheckRequired: boolean;
  readonly laneId: number;
  readonly kid: number;
  readonly orderId6: Uint8Array;
  readonly vendorId6: Uint8Array;
  readonly userId6: Uint8Array;
  readonly itemsHash16: Uint8Array;
  readonly nonce12: Uint8Array;
  readonly expEpochSec: number;
}

export interface SignQrInput {
  readonly version?: number;
  readonly ageCheckRequired: boolean;
  readonly laneId: number;
  readonly kid: number;
  readonly orderId: string;
  readonly vendorId: string;
  readonly userId: string;
  readonly itemsHashHex: string;
  readonly nonce: string;
  readonly expEpochSec: number;
}

export interface EncodedSignedQr {
  readonly qrPayloadBase45: string;
  readonly rawBytes: Uint8Array;
  readonly headerBytes: Uint8Array;
  readonly signatureBytes: Uint8Array;
  readonly fields: QrHeaderFields;
}

export type KdsFloodColor = "GREEN" | "AMBER" | "RED";

export type QrOfflineVerifyFailureCode =
  | "INVALID_QR_ENCODING"
  | "INVALID_QR_LENGTH"
  | "UNSUPPORTED_QR_VERSION"
  | "INVALID_SIGNATURE"
  | "QR_EXPIRED"
  | "LANE_MISMATCH"
  | "VENDOR_MISMATCH"
  | "NONCE_ALREADY_REDEEMED";

export interface VerifyQrOfflineOptions {
  readonly expectedLaneId?: number;
  readonly expectedVendorId?: string;
  readonly nowEpochSec?: number;
  readonly redeemedNonces?: ReadonlySet<string>;
  readonly wristbandVerified18Plus?: boolean;
}

export type QrOfflineVerifyResult =
  | {
      readonly valid: true;
      readonly kdsFlood: "GREEN" | "AMBER";
      readonly requiresManualDismiss: boolean;
      readonly fields: QrHeaderFields;
      readonly nonceHex: string;
      readonly messageI18n: I18nCopy;
    }
  | {
      readonly valid: false;
      readonly kdsFlood: "RED";
      readonly requiresManualDismiss: boolean;
      readonly errorCode: QrOfflineVerifyFailureCode;
      readonly fields: QrHeaderFields | null;
      readonly messageI18n: I18nCopy;
    };

// ---------------------------------------------------------------------------
// Base45 (RFC 9285)
// ---------------------------------------------------------------------------

const BASE45_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

export function base45Encode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 2) {
    const b0 = bytes[i] ?? 0;
    if (i + 1 < bytes.length) {
      const b1 = bytes[i + 1] ?? 0;
      const value = b0 * 256 + b1;
      const c = value % 45;
      const d = Math.floor(value / 45) % 45;
      const e = Math.floor(value / 2025);
      out +=
        (BASE45_ALPHABET[c] ?? "") +
        (BASE45_ALPHABET[d] ?? "") +
        (BASE45_ALPHABET[e] ?? "");
    } else {
      const c = b0 % 45;
      const d = Math.floor(b0 / 45);
      out += (BASE45_ALPHABET[c] ?? "") + (BASE45_ALPHABET[d] ?? "");
    }
  }
  return out;
}

export function base45Decode(text: string): Uint8Array {
  const result: number[] = [];
  const chars = [...text];
  for (let i = 0; i < chars.length; i += 3) {
    const c0 = BASE45_ALPHABET.indexOf(chars[i] ?? "");
    const c1 = BASE45_ALPHABET.indexOf(chars[i + 1] ?? "");
    if (i + 2 < chars.length) {
      const c2 = BASE45_ALPHABET.indexOf(chars[i + 2] ?? "");
      if (c0 < 0 || c1 < 0 || c2 < 0) {
        throw new Error("INVALID_QR_ENCODING");
      }
      const value = c0 + c1 * 45 + c2 * 2025;
      if (value > 65535) {
        throw new Error("INVALID_QR_ENCODING");
      }
      result.push(Math.floor(value / 256), value % 256);
    } else if (i + 1 < chars.length) {
      if (c0 < 0 || c1 < 0) {
        throw new Error("INVALID_QR_ENCODING");
      }
      const value = c0 + c1 * 45;
      if (value > 255) {
        throw new Error("INVALID_QR_ENCODING");
      }
      result.push(value % 256);
    } else {
      throw new Error("INVALID_QR_ENCODING");
    }
  }
  return Uint8Array.from(result);
}

// ---------------------------------------------------------------------------
// 54-byte Header Packing / Unpacking
// ---------------------------------------------------------------------------

function assertByteLength(input: Uint8Array, expected: number, label: string): Uint8Array {
  if (input.length !== expected) {
    throw new RangeError(`${label} must be ${expected} bytes (got ${input.length})`);
  }
  return input;
}

export function packQrHeader(fields: QrHeaderFields): Uint8Array {
  const header = new Uint8Array(QR_HEADER_BYTES);
  const view = new DataView(header.buffer);
  let offset = 0;

  let verFlags = (fields.version & 0x0f) << 4;
  if (fields.ageCheckRequired) {
    verFlags |= FLAG_AGE_CHECK_REQUIRED;
  }
  header[offset++] = verFlags & 0xff;
  header[offset++] = fields.laneId & 0xff;
  header[offset++] = fields.kid & 0xff;

  header.set(assertByteLength(fields.orderId6, 6, "orderId6"), offset);
  offset += 6;
  header.set(assertByteLength(fields.vendorId6, 6, "vendorId6"), offset);
  offset += 6;
  header.set(assertByteLength(fields.userId6, 6, "userId6"), offset);
  offset += 6;
  header.set(assertByteLength(fields.itemsHash16, 16, "itemsHash16"), offset);
  offset += 16;
  header.set(assertByteLength(fields.nonce12, 12, "nonce12"), offset);
  offset += 12;

  view.setUint32(offset, fields.expEpochSec >>> 0, false);
  return header;
}

export function unpackQrHeader(header: Uint8Array): QrHeaderFields {
  if (header.length < QR_HEADER_BYTES) {
    throw new RangeError(`QR header must be >= ${QR_HEADER_BYTES} bytes`);
  }
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let offset = 0;
  const verFlags = header[offset++] ?? 0;
  const laneId = header[offset++] ?? 0;
  const kid = header[offset++] ?? 0;
  const orderId6 = header.slice(offset, offset + 6);
  offset += 6;
  const vendorId6 = header.slice(offset, offset + 6);
  offset += 6;
  const userId6 = header.slice(offset, offset + 6);
  offset += 6;
  const itemsHash16 = header.slice(offset, offset + 16);
  offset += 16;
  const nonce12 = header.slice(offset, offset + 12);
  offset += 12;
  const expEpochSec = view.getUint32(offset, false);

  return {
    version: (verFlags >> 4) & 0x0f,
    ageCheckRequired: (verFlags & FLAG_AGE_CHECK_REQUIRED) !== 0,
    laneId,
    kid,
    orderId6,
    vendorId6,
    userId6,
    itemsHash16,
    nonce12,
    expEpochSec,
  };
}

// ---------------------------------------------------------------------------
// Byte & Digest Helpers
// ---------------------------------------------------------------------------

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function idToBytes(id: string, size: number): Uint8Array {
  return sha256(utf8(id)).slice(0, size);
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-f]/gi, "");
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) {
    out += b.toString(16).padStart(2, "0");
  }
  return out;
}

export function hexPrefixBytes(hex: string, bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/** Canonical SHA-256 digest of order lines echoed into the 16-byte QR items_hash field. */
export function computeCanonicalItemsHashHex(
  items: readonly {
    readonly menuItemId: string;
    readonly quantity: number;
    readonly unitPriceBani: number;
    readonly vatRate: VatRate;
  }[],
): string {
  const canonical = items
    .map((i) => `${i.menuItemId}x${i.quantity}@${i.unitPriceBani}:${i.vatRate}`)
    .sort()
    .join("|");
  return bytesToHex(sha256(utf8(canonical)));
}

/** Deterministic 15-second TOTP ring step + remaining seconds for White Island QR UI. */
export function computeTotpRingStep(nowMs: number, stepSec = WHITE_ISLAND_OPTICAL_SPECS.totpRefreshSec): {
  readonly step: number;
  readonly secondsRemaining: number;
} {
  const epochSec = Math.floor(nowMs / 1000);
  const step = Math.floor(epochSec / stepSec);
  const secondsRemaining = stepSec - (epochSec % stepSec);
  return { step, secondsRemaining };
}

// ---------------------------------------------------------------------------
// SHA-256 & SHA-512 (pure TS)
// ---------------------------------------------------------------------------

const K256 = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

function padMessage(message: Uint8Array, blockBytes: number): Uint8Array {
  const lenBits = BigInt(message.length) * 8n;
  const lengthFieldBytes = blockBytes === 64 ? 8 : 16;
  const total = message.length + 1 + lengthFieldBytes;
  const padLen = (blockBytes - (total % blockBytes)) % blockBytes;
  const out = new Uint8Array(message.length + 1 + padLen + lengthFieldBytes);
  out.set(message, 0);
  out[message.length] = 0x80;
  const view = new DataView(out.buffer);
  view.setBigUint64(out.length - 8, lenBits, false);
  return out;
}

export function sha256(message: Uint8Array): Uint8Array {
  const h = Uint32Array.from([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const padded = padMessage(message, 64);
  const w = new Uint32Array(64);
  const view = new DataView(padded.buffer);

  for (let chunk = 0; chunk < padded.length; chunk += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(chunk + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15] ?? 0;
      const w2 = w[i - 2] ?? 0;
      const w16 = w[i - 16] ?? 0;
      const w7 = w[i - 7] ?? 0;
      const s0 = rotr32(w15, 7) ^ rotr32(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr32(w2, 17) ^ rotr32(w2, 19) ^ (w2 >>> 10);
      w[i] = (w16 + s0 + w7 + s1) >>> 0;
    }
    let a = h[0] ?? 0;
    let b = h[1] ?? 0;
    let c = h[2] ?? 0;
    let d = h[3] ?? 0;
    let e = h[4] ?? 0;
    let f = h[5] ?? 0;
    let g = h[6] ?? 0;
    let hh = h[7] ?? 0;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + (K256[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = ((h[0] ?? 0) + a) >>> 0;
    h[1] = ((h[1] ?? 0) + b) >>> 0;
    h[2] = ((h[2] ?? 0) + c) >>> 0;
    h[3] = ((h[3] ?? 0) + d) >>> 0;
    h[4] = ((h[4] ?? 0) + e) >>> 0;
    h[5] = ((h[5] ?? 0) + f) >>> 0;
    h[6] = ((h[6] ?? 0) + g) >>> 0;
    h[7] = ((h[7] ?? 0) + hh) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outView.setUint32(i * 4, h[i] ?? 0, false);
  }
  return out;
}

const SHA512_K: readonly bigint[] = [
  0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
  0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
  0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
  0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
  0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
  0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
  0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
  0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
  0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
  0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
  0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
  0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
  0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
  0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
  0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
  0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
  0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
  0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
  0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
  0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n,
];

function rotr64(x: bigint, n: bigint): bigint {
  const mask = (1n << 64n) - 1n;
  return ((x >> n) | (x << (64n - n))) & mask;
}

function sha512(message: Uint8Array): Uint8Array {
  const h: bigint[] = [
    0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
    0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
  ];
  const padded = padMessage(message, 128);
  const view = new DataView(padded.buffer);
  const w = new Array<bigint>(80).fill(0n);
  const mask = (1n << 64n) - 1n;

  for (let chunk = 0; chunk < padded.length; chunk += 128) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getBigUint64(chunk + i * 8, false);
    }
    for (let i = 16; i < 80; i++) {
      const w15 = w[i - 15] ?? 0n;
      const w2 = w[i - 2] ?? 0n;
      const w16 = w[i - 16] ?? 0n;
      const w7 = w[i - 7] ?? 0n;
      const s0 = rotr64(w15, 1n) ^ rotr64(w15, 8n) ^ (w15 >> 7n);
      const s1 = rotr64(w2, 19n) ^ rotr64(w2, 61n) ^ (w2 >> 6n);
      w[i] = (w16 + s0 + w7 + s1) & mask;
    }
    let a = h[0] ?? 0n;
    let b = h[1] ?? 0n;
    let c = h[2] ?? 0n;
    let d = h[3] ?? 0n;
    let e = h[4] ?? 0n;
    let f = h[5] ?? 0n;
    let g = h[6] ?? 0n;
    let hh = h[7] ?? 0n;
    for (let i = 0; i < 80; i++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ (~e & mask & g);
      const t1 = (hh + S1 + ch + (SHA512_K[i] ?? 0n) + (w[i] ?? 0n)) & mask;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) & mask;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) & mask;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) & mask;
    }
    h[0] = ((h[0] ?? 0n) + a) & mask;
    h[1] = ((h[1] ?? 0n) + b) & mask;
    h[2] = ((h[2] ?? 0n) + c) & mask;
    h[3] = ((h[3] ?? 0n) + d) & mask;
    h[4] = ((h[4] ?? 0n) + e) & mask;
    h[5] = ((h[5] ?? 0n) + f) & mask;
    h[6] = ((h[6] ?? 0n) + g) & mask;
    h[7] = ((h[7] ?? 0n) + hh) & mask;
  }

  const out = new Uint8Array(64);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outView.setBigUint64(i * 8, h[i] ?? 0n, false);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ed25519 (RFC 8032)
// ---------------------------------------------------------------------------

const P = (1n << 255n) - 19n;
const L = (1n << 252n) + 27742317777372353535851937790883648493n;
const D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;

interface ExtPoint {
  readonly x: bigint;
  readonly y: bigint;
  readonly z: bigint;
  readonly t: bigint;
}

function mod(a: bigint, m = P): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function invert(a: bigint, m = P): bigint {
  let oldR = mod(a, m);
  let r = m;
  let oldS = 1n;
  let s = 0n;
  while (r !== 0n) {
    const q = oldR / r;
    const nextR = oldR - q * r;
    oldR = r;
    r = nextR;
    const nextS = oldS - q * s;
    oldS = s;
    s = nextS;
  }
  return mod(oldS, m);
}

function powMod(base: bigint, exp: bigint, m = P): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = mod(result * b, m);
    b = mod(b * b, m);
    e >>= 1n;
  }
  return result;
}

function recoverX(y: bigint, sign: bigint): bigint {
  const y2 = mod(y * y);
  const u = mod(y2 - 1n);
  const v = mod(D * y2 + 1n);
  const x = mod(u * invert(v));
  let xc = powMod(x, (P + 3n) / 8n);
  if (mod(xc * xc - x) !== 0n) {
    xc = mod(xc * powMod(2n, (P - 1n) / 4n));
  }
  if ((xc & 1n) !== sign) {
    xc = mod(-xc);
  }
  return xc;
}

const BASE: ExtPoint = (() => {
  const y = mod(4n * invert(5n));
  const x = recoverX(y, 0n);
  return { x, y, z: 1n, t: mod(x * y) };
})();

function edAdd(a: ExtPoint, b: ExtPoint): ExtPoint {
  const A = mod((a.y - a.x) * (b.y - b.x));
  const B = mod((a.y + a.x) * (b.y + b.x));
  const C = mod(2n * a.t * b.t * D);
  const Dd = mod(2n * a.z * b.z);
  const E = B - A;
  const F = Dd - C;
  const G = Dd + C;
  const H = B + A;
  return { x: mod(E * F), y: mod(G * H), z: mod(F * G), t: mod(E * H) };
}

function scalarMul(point: ExtPoint, scalar: bigint): ExtPoint {
  let result: ExtPoint = { x: 0n, y: 1n, z: 1n, t: 0n };
  let addend = point;
  let s = scalar;
  while (s > 0n) {
    if (s & 1n) result = edAdd(result, addend);
    addend = edAdd(addend, addend);
    s >>= 1n;
  }
  return result;
}

function numberToLeBytes(value: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let v = value;
  for (let i = 0; i < length; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function leBytesToNumber(bytes: Uint8Array): bigint {
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) {
    v = (v << 8n) | BigInt(bytes[i] ?? 0);
  }
  return v;
}

function pointCompress(point: ExtPoint): Uint8Array {
  const zInv = invert(point.z);
  const x = mod(point.x * zInv);
  const y = mod(point.y * zInv);
  const bytes = numberToLeBytes(y, 32);
  bytes[31] = (bytes[31] ?? 0) | (Number(x & 1n) << 7);
  return bytes;
}

function pointDecompress(bytes: Uint8Array): ExtPoint {
  const normalized = bytes.slice();
  const last = normalized[31] ?? 0;
  const sign = BigInt(last >> 7);
  normalized[31] = last & 0x7f;
  const y = leBytesToNumber(normalized);
  if (y >= P) {
    throw new RangeError("Invalid Ed25519 point encoding");
  }
  const x = recoverX(y, sign);
  return { x, y, z: 1n, t: mod(x * y) };
}

function pointsEqual(a: ExtPoint, b: ExtPoint): boolean {
  return mod(a.x * b.z) === mod(b.x * a.z) && mod(a.y * b.z) === mod(b.y * a.z);
}

function clampScalar(bytes32: Uint8Array): bigint {
  const b = bytes32.slice();
  b[0] = (b[0] ?? 0) & 248;
  b[31] = ((b[31] ?? 0) & 127) | 64;
  return leBytesToNumber(b);
}

/** Derive 32-byte Ed25519 public key from 32-byte seed. */
export function ed25519PublicKey(seed32: Uint8Array): Uint8Array {
  assertByteLength(seed32, 32, "seed32");
  const a = clampScalar(sha512(seed32).slice(0, 32));
  return pointCompress(scalarMul(BASE, a));
}

/** Produce a deterministic 64-byte RFC 8032 Ed25519 signature over `message`. */
export function ed25519Sign(message: Uint8Array, seed32: Uint8Array): Uint8Array {
  assertByteLength(seed32, 32, "seed32");
  const hash = sha512(seed32);
  const a = clampScalar(hash.slice(0, 32));
  const prefix = hash.slice(32, 64);
  const publicKey = pointCompress(scalarMul(BASE, a));

  const r = mod(leBytesToNumber(sha512(concatBytes(prefix, message))), L);
  const Rc = pointCompress(scalarMul(BASE, r));
  const k = mod(leBytesToNumber(sha512(concatBytes(Rc, publicKey, message))), L);
  const s = mod(r + k * a, L);
  return concatBytes(Rc, numberToLeBytes(s, 32));
}

/** Verify a 64-byte detached Ed25519 signature using a cached 32-byte public key. */
export function ed25519Verify(message: Uint8Array, signature64: Uint8Array, publicKey32: Uint8Array): boolean {
  if (signature64.length !== QR_SIGNATURE_BYTES || publicKey32.length !== 32) {
    return false;
  }
  try {
    const Rc = signature64.slice(0, 32);
    const s = leBytesToNumber(signature64.slice(32, 64));
    if (s >= L) return false;
    const A = pointDecompress(publicKey32);
    const R = pointDecompress(Rc);
    const k = mod(leBytesToNumber(sha512(concatBytes(Rc, publicKey32, message))), L);
    return pointsEqual(scalarMul(BASE, s), edAdd(R, scalarMul(A, k)));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// High-Level 118B White Island QR Encode & Offline Verify
// ---------------------------------------------------------------------------

/** Packs the 54-byte header, signs with 64-byte Ed25519 signature (118B), and encodes Base45. */
export function encodeSignedQr(input: SignQrInput, seed32: Uint8Array): EncodedSignedQr {
  const fields: QrHeaderFields = {
    version: input.version ?? QR_VERSION,
    ageCheckRequired: input.ageCheckRequired,
    laneId: input.laneId,
    kid: input.kid,
    orderId6: idToBytes(input.orderId, 6),
    vendorId6: idToBytes(input.vendorId, 6),
    userId6: idToBytes(input.userId, 6),
    itemsHash16: hexPrefixBytes(input.itemsHashHex, 16),
    nonce12: idToBytes(input.nonce, 12),
    expEpochSec: input.expEpochSec,
  };
  const headerBytes = packQrHeader(fields);
  const signatureBytes = ed25519Sign(headerBytes, seed32);
  const rawBytes = concatBytes(headerBytes, signatureBytes);
  return {
    qrPayloadBase45: base45Encode(rawBytes),
    rawBytes,
    headerBytes,
    signatureBytes,
    fields,
  };
}

/**
 * Offline KDS verification using only the vendor tablet's 32-byte Ed25519 public key,
 * deterministic lane_id partition, expiry clock, and local SQLite `redeemed_nonces` set.
 */
export function verifyQrOffline(
  qrPayloadBase45: string,
  publicKey32: Uint8Array,
  options: VerifyQrOfflineOptions = {},
): QrOfflineVerifyResult {
  let rawBytes: Uint8Array;
  try {
    rawBytes = base45Decode(qrPayloadBase45.trim());
  } catch {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "INVALID_QR_ENCODING",
      fields: null,
      messageI18n: { ro: "Cod QR invalid", en: "Invalid QR encoding" },
    };
  }

  if (rawBytes.length !== QR_PAYLOAD_BYTES) {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "INVALID_QR_LENGTH",
      fields: null,
      messageI18n: { ro: "Structură QR coruptă", en: "Corrupted QR payload length" },
    };
  }

  const headerBytes = rawBytes.slice(0, QR_HEADER_BYTES);
  const signatureBytes = rawBytes.slice(QR_HEADER_BYTES, QR_PAYLOAD_BYTES);
  const fields = unpackQrHeader(headerBytes);

  if (fields.version !== QR_VERSION) {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "UNSUPPORTED_QR_VERSION",
      fields,
      messageI18n: { ro: "Versiune QR nesuportată", en: "Unsupported QR version" },
    };
  }

  if (!ed25519Verify(headerBytes, signatureBytes, publicKey32)) {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "INVALID_SIGNATURE",
      fields,
      messageI18n: { ro: "Semnătură invalidă", en: "Invalid Ed25519 signature" },
    };
  }

  if (options.nowEpochSec !== undefined && fields.expEpochSec < options.nowEpochSec) {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "QR_EXPIRED",
      fields,
      messageI18n: { ro: "Cod QR expirat", en: "QR code expired" },
    };
  }

  if (options.expectedLaneId !== undefined && fields.laneId !== options.expectedLaneId) {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "LANE_MISMATCH",
      fields,
      messageI18n: {
        ro: `Mergi la Ghișeul ${fields.laneId}`,
        en: `Please pick up at Window ${fields.laneId}`,
      },
    };
  }

  if (options.expectedVendorId !== undefined) {
    const expectedVendorBytes = idToBytes(options.expectedVendorId, 6);
    if (!bytesEqual(fields.vendorId6, expectedVendorBytes)) {
      return {
        valid: false,
        kdsFlood: "RED",
        requiresManualDismiss: false,
        errorCode: "VENDOR_MISMATCH",
        fields,
        messageI18n: { ro: "Comandă pentru alt stand", en: "Order belongs to another vendor" },
      };
    }
  }

  const nonceHex = bytesToHex(fields.nonce12);
  if (options.redeemedNonces?.has(nonceHex)) {
    return {
      valid: false,
      kdsFlood: "RED",
      requiresManualDismiss: false,
      errorCode: "NONCE_ALREADY_REDEEMED",
      fields,
      messageI18n: { ro: "RIDICAT DEJA", en: "ALREADY PICKED UP" },
    };
  }

  if (fields.ageCheckRequired && !options.wristbandVerified18Plus) {
    return {
      valid: true,
      kdsFlood: "AMBER",
      requiresManualDismiss: true,
      fields,
      nonceHex,
      messageI18n: {
        ro: "VERIFICĂ BRĂȚARA 18+",
        en: "CHECK 18+ WRISTBAND",
      },
    };
  }

  return {
    valid: true,
    kdsFlood: "GREEN",
    requiresManualDismiss: false,
    fields,
    nonceHex,
    messageI18n: {
      ro: "Comandă ridicată",
      en: "Order picked up",
    },
  };
}
