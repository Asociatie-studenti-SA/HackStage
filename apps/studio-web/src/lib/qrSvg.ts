/**
 * Deterministic 25x25 QR-style matrix generator for the Android .apk download
 * placeholder on /demo. Pure TypeScript with zero runtime dependencies.
 */

export const QR_MATRIX_SIZE = 25;

function isFinderZone(row: number, col: number, size: number): boolean {
  const topLeft = row < 8 && col < 8;
  const topRight = row < 8 && col >= size - 8;
  const bottomLeft = row >= size - 8 && col < 8;
  return topLeft || topRight || bottomLeft;
}

function finderPixel(localRow: number, localCol: number): boolean {
  if (localRow < 0 || localRow > 6 || localCol < 0 || localCol > 6) return false;
  if (localRow === 0 || localRow === 6 || localCol === 0 || localCol === 6) return true;
  if (localRow >= 2 && localRow <= 4 && localCol >= 2 && localCol <= 4) return true;
  return false;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildQrMatrix(payload: string): readonly (readonly boolean[])[] {
  const size = QR_MATRIX_SIZE;
  const seed = hashSeed(payload);
  const matrix: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const rowArr = matrix[r];
      if (!rowArr) continue;

      if (r < 7 && c < 7) {
        rowArr[c] = finderPixel(r, c);
      } else if (r < 7 && c >= size - 7) {
        rowArr[c] = finderPixel(r, c - (size - 7));
      } else if (r >= size - 7 && c < 7) {
        rowArr[c] = finderPixel(r - (size - 7), c);
      } else if (isFinderZone(r, c, size)) {
        rowArr[c] = false;
      } else if (r === 6 || c === 6) {
        rowArr[c] = (r + c) % 2 === 0;
      } else if (r >= size - 9 && r <= size - 5 && c >= size - 9 && c <= size - 5) {
        const ar = r - (size - 9);
        const ac = c - (size - 9);
        rowArr[c] =
          ar === 0 || ar === 4 || ac === 0 || ac === 4 || (ar === 2 && ac === 2);
      } else {
        const charVal = payload.charCodeAt((r * size + c) % Math.max(payload.length, 1));
        const bit = ((seed ^ (r * 73856093) ^ (c * 19349663) ^ (charVal * 83492791)) >>> 4) & 1;
        rowArr[c] = bit === 1;
      }
    }
  }

  return matrix;
}

export function buildQrSvgMarkup(payload: string, pixelSize = 180): string {
  const matrix = buildQrMatrix(payload);
  const quiet = 2;
  const viewSize = QR_MATRIX_SIZE + quiet * 2;
  const rects: string[] = [];

  for (let r = 0; r < QR_MATRIX_SIZE; r += 1) {
    const row = matrix[r];
    if (!row) continue;
    for (let c = 0; c < QR_MATRIX_SIZE; c += 1) {
      if (row[c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#000000" />`);
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR">`,
    `<rect width="${viewSize}" height="${viewSize}" fill="#FFFFFF" />`,
    ...rects,
    "</svg>",
  ].join("");
}
