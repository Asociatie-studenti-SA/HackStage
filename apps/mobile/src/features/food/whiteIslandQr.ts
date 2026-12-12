import { FOOD_GEOMETRY, getFoodSemanticPalette, type ThemeMode } from "./tokensAdapter.ts";

/**
 * White Island QR Engine (docs/SPEC.md Section 10.2, Skill 02).
 *
 * - 118-byte compact payload: 54-byte header + 64-byte Ed25519 signature, Base45-encoded.
 * - Real ISO/IEC 18004 Version 7 ECC-M (45x45 modules) QR matrix generator.
 * - Locked pure black on pure white White Island across all themes, >= 24pt and >= 4.0-mod quiet zone.
 * - Cached numeric float brightness -> 1.0 on open, explicit float restore on close/blur.
 */

export const QR_HEADER_BYTES = 54;
export const QR_SIGNATURE_BYTES = 64;
export const QR_TOTAL_BYTES = QR_HEADER_BYTES + QR_SIGNATURE_BYTES;
export const QR_VERSION_7 = 7;
export const QR_MATRIX_SIZE = 45;
export const QR_DATA_CODEWORDS_7M = 124;
export const QR_ECC_PER_BLOCK_7M = 18;
export const QR_BLOCKS_7M = 4;
export const QR_DATA_PER_BLOCK_7M = 31;

const BASE45_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const QR_ALPHANUMERIC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

export interface WhiteIslandGeometry {
  readonly moduleCount: 45;
  readonly quietZoneModules: number;
  readonly islandSizePt: number;
  readonly moduleSizePt: number;
  readonly matrixSizePt: number;
  readonly quietZonePt: number;
  readonly hourColorBarHeightPt: number;
}

/**
 * Computes 0.5pt-snapped White Island optical geometry guaranteeing:
 * - >= 270x270 pt island on 360+ dp viewports (sw - 32 pt)
 * - >= 4.0-module AND >= 24 pt quiet zone around the 45x45 Version 7 matrix.
 */
export function computeWhiteIslandGeometry(screenWidthPt: number): WhiteIslandGeometry {
  const safeWidth = Number.isFinite(screenWidthPt) && screenWidthPt > 0 ? screenWidthPt : 360;
  const islandSizePt = Math.max(270, Math.round(safeWidth - 32));
  const quietZoneModules = FOOD_GEOMETRY.qrMinQuietZoneModules;
  const maxMatrixBudget = Math.max(180, islandSizePt - FOOD_GEOMETRY.qrMinQuietZonePt * 2);
  const rawModulePt = maxMatrixBudget / (QR_MATRIX_SIZE + quietZoneModules * 2);
  const moduleSizePt = Math.max(4, Math.floor((maxMatrixBudget / QR_MATRIX_SIZE) * 2) / 2);
  const adjustedModulePt =
    moduleSizePt * QR_MATRIX_SIZE + Math.max(FOOD_GEOMETRY.qrMinQuietZonePt * 2, moduleSizePt * quietZoneModules * 2) >
    islandSizePt
      ? Math.max(4, Math.floor(rawModulePt * 2) / 2)
      : moduleSizePt;
  const matrixSizePt = adjustedModulePt * QR_MATRIX_SIZE;
  const remainingQuietPt = Math.max(
    FOOD_GEOMETRY.qrMinQuietZonePt,
    adjustedModulePt * quietZoneModules,
    (islandSizePt - matrixSizePt) / 2,
  );

  return {
    moduleCount: QR_MATRIX_SIZE,
    quietZoneModules: Math.max(quietZoneModules, remainingQuietPt / adjustedModulePt),
    islandSizePt: Math.max(islandSizePt, matrixSizePt + remainingQuietPt * 2),
    moduleSizePt: adjustedModulePt,
    matrixSizePt,
    quietZonePt: remainingQuietPt,
    hourColorBarHeightPt: FOOD_GEOMETRY.hourColorBarHeightPt,
  };
}

export interface WhiteIslandColors {
  readonly background: string;
  readonly foreground: string;
  readonly windowBadgeBg: string;
  readonly windowBadgeInk: string;
  readonly hourBarColor: string;
}

/**
 * Returns White Island optical colors. Foreground & background stay strictly
 * pure black on pure white in every ThemeMode (light_plum, night_oled, sunlight_hbm).
 */
export function resolveWhiteIslandColors(
  mode: ThemeMode,
  nowMs: number = Date.now(),
): WhiteIslandColors {
  const palette = getFoodSemanticPalette(mode);
  const hourIndex = new Date(nowMs).getUTCHours() % palette.hourBarSwatches.length;
  return {
    background: palette.whiteIslandBg,
    foreground: palette.whiteIslandInk,
    windowBadgeBg: palette.qrWindowBadgeBg,
    windowBadgeInk: palette.qrWindowBadgeInk,
    hourBarColor: palette.hourBarSwatches[hourIndex] ?? palette.hourBarSwatches[0],
  };
}

export interface TotpRingState {
  readonly periodSeconds: number;
  readonly remainingSeconds: number;
  readonly progressFraction: number;
  readonly windowStep: number;
  readonly offlineCode: string;
}

/** Computes the 15s offline TOTP ring state deterministically from nonce + epoch ms. */
export function computeTotpRingState(
  nonce: string,
  nowMs: number,
  periodSeconds: number = FOOD_GEOMETRY.totpPeriodSeconds,
): TotpRingState {
  const safePeriod = Math.max(1, Math.trunc(periodSeconds));
  const totalSec = Math.floor(nowMs / 1000);
  const elapsedInWindow = ((totalSec % safePeriod) + safePeriod) % safePeriod;
  const remainingSeconds = safePeriod - elapsedInWindow;
  const windowStep = Math.floor(totalSec / safePeriod);

  let hash = 2166136261;
  const seed = `${nonce}:${windowStep}`;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const offlineCode = String(hash % 1_000_000).padStart(6, "0");

  return {
    periodSeconds: safePeriod,
    remainingSeconds,
    progressFraction: remainingSeconds / safePeriod,
    windowStep,
    offlineCode,
  };
}

export interface BrightnessController {
  getBrightness(): Promise<number>;
  setBrightness(value: number): Promise<void>;
}

/**
 * Caches numeric brightness float before setting 1.0 on White Island open, and
 * restores the exact cached float on close/blur (never relying on Android's
 * restoreSystemBrightnessAsync).
 */
export class WhiteIslandBrightnessGuard {
  private cachedFloat: number | null = null;
  private active = false;
  private readonly controller: BrightnessController;

  constructor(controller: BrightnessController) {
    this.controller = controller;
  }

  getCachedBrightness(): number | null {
    return this.cachedFloat;
  }

  isActive(): boolean {
    return this.active;
  }

  async enter(): Promise<number | null> {
    if (this.active) {
      return this.cachedFloat;
    }
    const current = await this.controller.getBrightness();
    const numericFloat = Number.isFinite(current) ? Math.max(0, Math.min(1, current)) : 0.5;
    this.cachedFloat = numericFloat;
    this.active = true;
    await this.controller.setBrightness(1.0);
    return this.cachedFloat;
  }

  async exit(): Promise<number | null> {
    if (!this.active) {
      return null;
    }
    const restoreValue = this.cachedFloat;
    this.active = false;
    this.cachedFloat = null;
    if (restoreValue !== null && Number.isFinite(restoreValue)) {
      await this.controller.setBrightness(restoreValue);
    }
    return restoreValue;
  }
}

// ---------------------------------------------------------------------------
// Base45 & compact 118-byte Ed25519 QR payload generator (sandbox offline)
// ---------------------------------------------------------------------------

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
      const c = BASE45_ALPHABET.indexOf(chars[i]);
      const d = BASE45_ALPHABET.indexOf(chars[i + 1]);
      const e = BASE45_ALPHABET.indexOf(chars[i + 2]);
      if (c < 0 || d < 0 || e < 0) {
        throw new Error("Invalid Base45 character");
      }
      const value = c + d * 45 + e * 2025;
      result.push(Math.floor(value / 256), value % 256);
    } else if (i + 1 < chars.length) {
      const c = BASE45_ALPHABET.indexOf(chars[i]);
      const d = BASE45_ALPHABET.indexOf(chars[i + 1]);
      if (c < 0 || d < 0) {
        throw new Error("Invalid Base45 character");
      }
      const value = c + d * 45;
      result.push(value % 256);
    } else {
      throw new Error("Dangling Base45 character");
    }
  }
  return Uint8Array.from(result);
}

// ---------------------------------------------------------------------------
// ISO/IEC 18004 Version 7 ECC-M (45x45) QR Matrix Encoder
// ---------------------------------------------------------------------------

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen: number): Uint8Array {
  let poly: Uint8Array = Uint8Array.from([1]);
  for (let i = 0; i < ecLen; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

const RS_GEN_18 = rsGeneratorPoly(QR_ECC_PER_BLOCK_7M);

function rsEncodeBlock(data: Uint8Array): Uint8Array {
  const ec = new Uint8Array(QR_ECC_PER_BLOCK_7M);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ ec[0];
    ec.copyWithin(0, 1);
    ec[ec.length - 1] = 0;
    for (let j = 0; j < QR_ECC_PER_BLOCK_7M; j++) {
      ec[j] ^= gfMul(RS_GEN_18[j + 1], factor);
    }
  }
  return ec;
}

function encodeDataCodewords7M(payload: string): Uint8Array {
  const bits: number[] = [];
  const pushBits = (value: number, count: number): void => {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  const isAlphanumeric = [...payload].every((ch) => QR_ALPHANUMERIC.includes(ch));
  if (isAlphanumeric && payload.length <= 178) {
    // Mode 0010 (Alphanumeric), 9-bit character count for Version 1..9
    pushBits(0b0010, 4);
    pushBits(payload.length, 9);
    for (let i = 0; i < payload.length; i += 2) {
      if (i + 1 < payload.length) {
        const a = QR_ALPHANUMERIC.indexOf(payload[i]);
        const b = QR_ALPHANUMERIC.indexOf(payload[i + 1]);
        pushBits(a * 45 + b, 11);
      } else {
        const a = QR_ALPHANUMERIC.indexOf(payload[i]);
        pushBits(a, 6);
      }
    }
  } else {
    // Byte mode fallback (up to 122 bytes in Version 7-M)
    const raw = new TextEncoder().encode(payload).slice(0, 122);
    pushBits(0b0100, 4);
    pushBits(raw.length, 8);
    for (const byte of raw) {
      pushBits(byte, 8);
    }
  }

  const maxBits = QR_DATA_CODEWORDS_7M * 8;
  const terminatorLen = Math.min(4, maxBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const bytes = new Uint8Array(QR_DATA_CODEWORDS_7M);
  let idx = 0;
  for (let i = 0; i < bits.length && idx < QR_DATA_CODEWORDS_7M; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | (bits[i + b] ?? 0);
    }
    bytes[idx++] = val;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (idx < QR_DATA_CODEWORDS_7M) {
    bytes[idx++] = padBytes[padIdx % 2];
    padIdx++;
  }

  // 4 interleaved blocks of 31 data + 18 ECC codewords = 196 codewords
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  for (let b = 0; b < QR_BLOCKS_7M; b++) {
    const start = b * QR_DATA_PER_BLOCK_7M;
    const block = bytes.slice(start, start + QR_DATA_PER_BLOCK_7M);
    dataBlocks.push(block);
    eccBlocks.push(rsEncodeBlock(block));
  }

  const interleaved = new Uint8Array(QR_DATA_CODEWORDS_7M + QR_BLOCKS_7M * QR_ECC_PER_BLOCK_7M);
  let outIdx = 0;
  for (let i = 0; i < QR_DATA_PER_BLOCK_7M; i++) {
    for (let b = 0; b < QR_BLOCKS_7M; b++) {
      interleaved[outIdx++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < QR_ECC_PER_BLOCK_7M; i++) {
    for (let b = 0; b < QR_BLOCKS_7M; b++) {
      interleaved[outIdx++] = eccBlocks[b][i];
    }
  }
  return interleaved;
}

function createEmptyGrid(): { modules: boolean[][]; isFunction: boolean[][] } {
  const modules = Array.from({ length: QR_MATRIX_SIZE }, () =>
    Array<boolean>(QR_MATRIX_SIZE).fill(false),
  );
  const isFunction = Array.from({ length: QR_MATRIX_SIZE }, () =>
    Array<boolean>(QR_MATRIX_SIZE).fill(false),
  );
  return { modules, isFunction };
}

function setFunctionModule(
  grid: { modules: boolean[][]; isFunction: boolean[][] },
  row: number,
  col: number,
  dark: boolean,
): void {
  if (row < 0 || row >= QR_MATRIX_SIZE || col < 0 || col >= QR_MATRIX_SIZE) return;
  grid.modules[row][col] = dark;
  grid.isFunction[row][col] = true;
}

function drawFinderPattern(
  grid: { modules: boolean[][]; isFunction: boolean[][] },
  centerRow: number,
  centerCol: number,
): void {
  for (let dr = -4; dr <= 4; dr++) {
    for (let dc = -4; dc <= 4; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      if (r < 0 || r >= QR_MATRIX_SIZE || c < 0 || c >= QR_MATRIX_SIZE) continue;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      const dark = dist !== 2 && dist !== 4;
      setFunctionModule(grid, r, c, dark);
    }
  }
}

function drawAlignmentPattern(
  grid: { modules: boolean[][]; isFunction: boolean[][] },
  centerRow: number,
  centerCol: number,
): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(grid, centerRow + dr, centerCol + dc, dist !== 1);
    }
  }
}

function drawFunctionPatterns(grid: { modules: boolean[][]; isFunction: boolean[][] }): void {
  // Timing patterns
  for (let i = 0; i < QR_MATRIX_SIZE; i++) {
    setFunctionModule(grid, 6, i, i % 2 === 0);
    setFunctionModule(grid, i, 6, i % 2 === 0);
  }

  // 3 Finder patterns + separators
  drawFinderPattern(grid, 3, 3);
  drawFinderPattern(grid, 3, QR_MATRIX_SIZE - 4);
  drawFinderPattern(grid, QR_MATRIX_SIZE - 4, 3);

  // Dark module (4 * 7 + 9, 8) = (37, 8)
  setFunctionModule(grid, 37, 8, true);

  // Version 7 alignment centers: [6, 22, 38] excluding finder corners
  const centers = [6, 22, 38];
  for (const r of centers) {
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === 38) || (r === 38 && c === 6)) {
        continue;
      }
      drawAlignmentPattern(grid, r, c);
    }
  }

  // Reserve format info strips
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunctionModule(grid, 8, i, false);
      setFunctionModule(grid, i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunctionModule(grid, 8, QR_MATRIX_SIZE - 1 - i, false);
    setFunctionModule(grid, QR_MATRIX_SIZE - 1 - i, 8, false);
  }

  // Version 7 BCH(18, 6) version info = 0x07C94
  const versionInfo = 0x07c94;
  for (let i = 0; i < 18; i++) {
    const bit = ((versionInfo >>> i) & 1) === 1;
    const a = QR_MATRIX_SIZE - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFunctionModule(grid, a, b, bit);
    setFunctionModule(grid, b, a, bit);
  }
}

function writeFormatInfo(
  modules: boolean[][],
  mask: number,
): void {
  // EC Level M = 0b00
  const data = mask & 0x07;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) {
    const dark = ((bits >>> i) & 1) === 1;
    modules[8][i] = dark;
  }
  modules[8][7] = ((bits >>> 6) & 1) === 1;
  modules[8][8] = ((bits >>> 7) & 1) === 1;
  modules[7][8] = ((bits >>> 8) & 1) === 1;
  for (let i = 9; i < 15; i++) {
    modules[14 - i][8] = ((bits >>> i) & 1) === 1;
  }

  for (let i = 0; i < 8; i++) {
    modules[8][QR_MATRIX_SIZE - 1 - i] = ((bits >>> i) & 1) === 1;
  }
  for (let i = 8; i < 15; i++) {
    modules[QR_MATRIX_SIZE - 15 + i][8] = ((bits >>> i) & 1) === 1;
  }
  modules[37][8] = true;
}

function shouldFlipMask(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(modules: boolean[][]): number {
  let score = 0;
  for (let r = 0; r < QR_MATRIX_SIZE; r++) {
    let run = 1;
    for (let c = 1; c < QR_MATRIX_SIZE; c++) {
      if (modules[r][c] === modules[r][c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let c = 0; c < QR_MATRIX_SIZE; c++) {
    let run = 1;
    for (let r = 1; r < QR_MATRIX_SIZE; r++) {
      if (modules[r][c] === modules[r - 1][c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let r = 0; r < QR_MATRIX_SIZE - 1; r++) {
    for (let c = 0; c < QR_MATRIX_SIZE - 1; c++) {
      const color = modules[r][c];
      if (
        modules[r][c + 1] === color &&
        modules[r + 1][c] === color &&
        modules[r + 1][c + 1] === color
      ) {
        score += 3;
      }
    }
  }
  return score;
}

/**
 * Encodes a 118-byte Base45 White Island payload (or shorter test string) into
 * an exact 45x45 Version 7 ECC-M boolean module matrix (`true` = black module).
 */
export function encodeWhiteIslandQrMatrix(payload: string): readonly (readonly boolean[])[] {
  const codewords = encodeDataCodewords7M(payload);
  const baseGrid = createEmptyGrid();
  drawFunctionPatterns(baseGrid);

  // Place interleaved codeword bits in zigzag columns
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  for (let right = QR_MATRIX_SIZE - 1; right >= 1; right -= 2) {
    const colBase = right === 6 ? 5 : right;
    if (right === 6) {
      // Skip timing column 6 cleanly
      right = 5;
    }
    for (let vert = 0; vert < QR_MATRIX_SIZE; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = colBase - j;
        const upward = ((colBase + 1) & 2) === 0;
        const row = upward ? QR_MATRIX_SIZE - 1 - vert : vert;
        if (!baseGrid.isFunction[row][col] && bitIndex < totalBits) {
          const byte = codewords[bitIndex >>> 3];
          const bit = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1;
          baseGrid.modules[row][col] = bit;
          bitIndex++;
        }
      }
    }
  }

  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = baseGrid.modules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseGrid.modules.map((row, r) =>
      row.map((val, c) =>
        baseGrid.isFunction[r][c] ? val : shouldFlipMask(mask, r, c) ? !val : val,
      ),
    );
    writeFormatInfo(candidate, mask);
    const p = penaltyScore(candidate);
    if (p < bestPenalty) {
      bestPenalty = p;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  writeFormatInfo(bestModules, bestMask);
  return bestModules;
}
