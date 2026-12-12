/**
 * Compact White Island QR engine (docs/SPEC.md Section 10.2).
 *
 * Builds the 118-byte payload: a 54-byte binary header
 * (ver_flags incl. age_check_required & lane_id, kid, order_id, vendor_id,
 * user_id, items_hash, nonce, exp) plus a 64-byte Ed25519 signature, encoded
 * as Base45 for the 45x45 Version 7 ECC-M module.
 *
 * Ed25519 is a self-contained pure-TS RFC 8032 implementation so the engine
 * runs identically under Node (tests) and the Deno edge runtime with zero
 * external dependencies and no network access.
 */

import { EdgeHttpError } from "./http.ts";

/** Fixed binary payload size before the signature (docs: 54 B). */
export const QR_HEADER_BYTES = 54;
/** Ed25519 detached signature size (docs: 64 B). */
export const QR_SIGNATURE_BYTES = 64;
/** Total compact payload size (docs: 118 B). */
export const QR_PAYLOAD_BYTES = QR_HEADER_BYTES + QR_SIGNATURE_BYTES;

/** Bit flags packed into the first ver_flags byte of the header. */
export const FLAG_AGE_CHECK_REQUIRED = 0x01;

export interface QrFields {
  /** Protocol version nibble (0-15). */
  version: number;
  ageCheckRequired: boolean;
  /** Pickup lane byte (0-255). */
  laneId: number;
  /** Signing key id byte (0-255). */
  kid: number;
  /** 6-byte order id (hex, 12 chars). */
  orderId6: Uint8Array;
  /** 6-byte vendor id. */
  vendorId6: Uint8Array;
  /** 6-byte user id. */
  userId6: Uint8Array;
  /** 16-byte items hash prefix. */
  itemsHash16: Uint8Array;
  /** 12-byte nonce. */
  nonce12: Uint8Array;
  /** Expiry epoch seconds (4 bytes, unsigned). */
  expEpochSec: number;
}

// ---------------------------------------------------------------------------
// Base45 (RFC 9285) — the White Island QR alphabet.
// ---------------------------------------------------------------------------

const BASE45_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

export function base45Encode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const value = bytes[i] * 256 + bytes[i + 1];
      const c = value % 45;
      const d = Math.floor(value / 45) % 45;
      const e = Math.floor(value / 2025);
      out += BASE45_ALPHABET[c] + BASE45_ALPHABET[d] + BASE45_ALPHABET[e];
    } else {
      const value = bytes[i];
      const c = value % 45;
      const d = Math.floor(value / 45);
      out += BASE45_ALPHABET[c] + BASE45_ALPHABET[d];
    }
  }
  return out;
}

export function base45Decode(text: string): Uint8Array {
  const result: number[] = [];
  const chars = [...text];
  for (let i = 0; i < chars.length; i += 3) {
    if (i + 2 < chars.length) {
      const value =
        BASE45_ALPHABET.indexOf(chars[i]) +
        BASE45_ALPHABET.indexOf(chars[i + 1]) * 45 +
        BASE45_ALPHABET.indexOf(chars[i + 2]) * 2025;
      result.push(Math.floor(value / 256), value % 256);
    } else if (i + 1 < chars.length) {
      const value = BASE45_ALPHABET.indexOf(chars[i]) + BASE45_ALPHABET.indexOf(chars[i + 1]) * 45;
      result.push(value % 256);
    } else {
      throw new EdgeHttpError(400, "INVALID_QR_ENCODING", "Dangling Base45 character");
    }
  }
  return Uint8Array.from(result);
}

// ---------------------------------------------------------------------------
// Header packing.
// ---------------------------------------------------------------------------

export function packHeader(fields: QrFields): Uint8Array {
  const header = new Uint8Array(QR_HEADER_BYTES);
  const view = new DataView(header.buffer);
  let offset = 0;

  // ver_flags: high nibble = version, low byte flags include age_check_required.
  let verFlags = (fields.version & 0x0f) << 4;
  if (fields.ageCheckRequired) {
    verFlags |= FLAG_AGE_CHECK_REQUIRED;
  }
  header[offset++] = verFlags & 0xff;
  header[offset++] = fields.laneId & 0xff;
  header[offset++] = fields.kid & 0xff;

  header.set(fixedBytes(fields.orderId6, 6, "order"), offset);
  offset += 6;
  header.set(fixedBytes(fields.vendorId6, 6, "vendor"), offset);
  offset += 6;
  header.set(fixedBytes(fields.userId6, 6, "user"), offset);
  offset += 6;
  header.set(fixedBytes(fields.itemsHash16, 16, "items_hash"), offset);
  offset += 16;
  header.set(fixedBytes(fields.nonce12, 12, "nonce"), offset);
  offset += 12;

  view.setUint32(offset, fields.expEpochSec >>> 0, false);
  offset += 4;

  // offset == 53; byte 53 is a reserved zero padding byte to reach 54 B.
  return header;
}

export function unpackHeader(header: Uint8Array): QrFields {
  if (header.length < QR_HEADER_BYTES) {
    throw new EdgeHttpError(400, "INVALID_QR_HEADER", "Header too short");
  }
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let offset = 0;
  const verFlags = header[offset++];
  const laneId = header[offset++];
  const kid = header[offset++];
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

function fixedBytes(input: Uint8Array, size: number, label: string): Uint8Array {
  if (input.length !== size) {
    throw new EdgeHttpError(500, "QR_FIELD_SIZE", `${label} must be ${size} bytes`);
  }
  return input;
}

/** Derive a fixed-length byte field from an identifier string, SHA-256 folded. */
export function idToBytes(id: string, size: number): Uint8Array {
  const digest = sha256(utf8(id));
  return digest.slice(0, size);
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

// ---------------------------------------------------------------------------
// SHA-256 and SHA-512 (pure TS, used for items_hash and Ed25519).
// ---------------------------------------------------------------------------

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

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

export function sha256(message: Uint8Array): Uint8Array {
  const h = Uint32Array.from([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const padded = padMessage(message, 64, false);
  const w = new Uint32Array(64);
  const view = new DataView(padded.buffer);
  for (let chunk = 0; chunk < padded.length; chunk += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(chunk + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + w[i]) >>> 0;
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
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outView.setUint32(i * 4, h[i], false);
  }
  return out;
}

function rotr32(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

function padMessage(message: Uint8Array, blockBytes: number, littleEndianLength: boolean): Uint8Array {
  const lenBits = BigInt(message.length) * 8n;
  const lengthFieldBytes = blockBytes === 64 ? 8 : 16;
  const total = message.length + 1 + lengthFieldBytes;
  const padLen = (blockBytes - (total % blockBytes)) % blockBytes;
  const out = new Uint8Array(message.length + 1 + padLen + lengthFieldBytes);
  out.set(message, 0);
  out[message.length] = 0x80;
  const view = new DataView(out.buffer);
  const lenOffset = out.length - lengthFieldBytes;
  if (littleEndianLength) {
    view.setBigUint64(lenOffset, lenBits, true);
  } else {
    view.setBigUint64(out.length - 8, lenBits, false);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ed25519 (RFC 8032) — pure TS over BigInt field arithmetic.
// ---------------------------------------------------------------------------

const P = (1n << 255n) - 19n;
const L = (1n << 252n) + 27742317777372353535851937790883648493n;
const D =
  37095705934669439343138083508754565189542113879843219016388785533085940283555n;

function mod(a: bigint, m = P): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function invert(a: bigint, m = P): bigint {
  let [old_r, r] = [mod(a, m), m];
  let [old_s, s] = [1n, 0n];
  while (r !== 0n) {
    const q = old_r / r;
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  return mod(old_s, m);
}

interface ExtPoint {
  x: bigint;
  y: bigint;
  z: bigint;
  t: bigint;
}

const BASE: ExtPoint = buildBase();

function buildBase(): ExtPoint {
  const y = mod(4n * invert(5n));
  const x = recoverX(y, 0n);
  return { x, y, z: 1n, t: mod(x * y) };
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

function powMod(base: bigint, exp: bigint, m = P): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) {
      result = mod(result * b, m);
    }
    b = mod(b * b, m);
    e >>= 1n;
  }
  return result;
}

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
    if (s & 1n) {
      result = edAdd(result, addend);
    }
    addend = edAdd(addend, addend);
    s >>= 1n;
  }
  return result;
}

function pointCompress(point: ExtPoint): Uint8Array {
  const zInv = invert(point.z);
  const x = mod(point.x * zInv);
  const y = mod(point.y * zInv);
  const bytes = numberToLeBytes(y, 32);
  bytes[31] |= Number(x & 1n) << 7;
  return bytes;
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
    v = (v << 8n) | BigInt(bytes[i]);
  }
  return v;
}

function sha512(message: Uint8Array): Uint8Array {
  const h = [
    0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
    0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
  ];
  const k = SHA512_K;
  const padded = padMessage(message, 128, false);
  const view = new DataView(padded.buffer);
  const w = new Array<bigint>(80);
  const MASK = (1n << 64n) - 1n;
  for (let chunk = 0; chunk < padded.length; chunk += 128) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getBigUint64(chunk + i * 8, false);
    }
    for (let i = 16; i < 80; i++) {
      const s0 = rotr64(w[i - 15], 1n) ^ rotr64(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotr64(w[i - 2], 19n) ^ rotr64(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & MASK;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 80; i++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ (~e & MASK & g);
      const t1 = (hh + S1 + ch + k[i] + w[i]) & MASK;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) & MASK;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) & MASK;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) & MASK;
    }
    h[0] = (h[0] + a) & MASK;
    h[1] = (h[1] + b) & MASK;
    h[2] = (h[2] + c) & MASK;
    h[3] = (h[3] + d) & MASK;
    h[4] = (h[4] + e) & MASK;
    h[5] = (h[5] + f) & MASK;
    h[6] = (h[6] + g) & MASK;
    h[7] = (h[7] + hh) & MASK;
  }
  const out = new Uint8Array(64);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outView.setBigUint64(i * 8, h[i], false);
  }
  return out;
}

function rotr64(x: bigint, n: bigint): bigint {
  const MASK = (1n << 64n) - 1n;
  return ((x >> n) | (x << (64n - n))) & MASK;
}

const SHA512_K: bigint[] = [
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

/** Derive a 32-byte Ed25519 public key from a 32-byte secret seed. */
export function ed25519PublicKey(seed: Uint8Array): Uint8Array {
  const a = clampScalar(sha512(seed).slice(0, 32));
  return pointCompress(scalarMul(BASE, a));
}

/** Produce a 64-byte detached Ed25519 signature over `message`. */
export function ed25519Sign(message: Uint8Array, seed: Uint8Array): Uint8Array {
  const hash = sha512(seed);
  const a = clampScalar(hash.slice(0, 32));
  const prefix = hash.slice(32, 64);
  const publicKey = pointCompress(scalarMul(BASE, a));

  const r = mod(leBytesToNumber(sha512(concat(prefix, message))), L);
  const R = scalarMul(BASE, r);
  const Rc = pointCompress(R);
  const k = mod(leBytesToNumber(sha512(concat(Rc, publicKey, message))), L);
  const s = mod(r + k * a, L);
  return concat(Rc, numberToLeBytes(s, 32));
}

/** Verify a 64-byte detached Ed25519 signature. */
export function ed25519Verify(message: Uint8Array, signature: Uint8Array, publicKey: Uint8Array): boolean {
  if (signature.length !== 64 || publicKey.length !== 32) {
    return false;
  }
  try {
    const Rc = signature.slice(0, 32);
    const s = leBytesToNumber(signature.slice(32, 64));
    if (s >= L) {
      return false;
    }
    const A = pointDecompress(publicKey);
    const R = pointDecompress(Rc);
    const k = mod(leBytesToNumber(sha512(concat(Rc, publicKey, message))), L);
    const left = scalarMul(BASE, s);
    const right = edAdd(R, scalarMul(A, k));
    return pointsEqual(left, right);
  } catch {
    return false;
  }
}

function pointsEqual(a: ExtPoint, b: ExtPoint): boolean {
  const x1 = mod(a.x * b.z);
  const x2 = mod(b.x * a.z);
  const y1 = mod(a.y * b.z);
  const y2 = mod(b.y * a.z);
  return x1 === x2 && y1 === y2;
}

function pointDecompress(bytes: Uint8Array): ExtPoint {
  const normalized = bytes.slice();
  const sign = BigInt(normalized[31] >> 7);
  normalized[31] &= 0x7f;
  const y = leBytesToNumber(normalized);
  const x = recoverX(y, sign);
  return { x, y, z: 1n, t: mod(x * y) };
}

function clampScalar(bytes32: Uint8Array): bigint {
  const b = bytes32.slice();
  b[0] &= 248;
  b[31] &= 127;
  b[31] |= 64;
  return leBytesToNumber(b);
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
