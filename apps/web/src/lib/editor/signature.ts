import type { Point } from "@/lib/editor/types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box around every point of every stroke, with padding. Null when there is nothing drawn. */
export function strokesBounds(strokes: readonly (readonly Point[])[], pad: number): Rect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    for (const [x, y] of stroke) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

const SOFT_EDGE = 40;

/**
 * Makes light pixels see-through, in place (RGBA data). Pixels at or above the threshold become fully transparent,
 * and those within a short range below it fade in, so the edges of pen strokes stay smooth.
 */
export function whiteToTransparent(data: Uint8ClampedArray, threshold: number): void {
  for (let index = 0; index < data.length; index += 4) {
    const luminance = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    const keep = Math.min(1, Math.max(0, (threshold - luminance) / SOFT_EDGE));
    data[index + 3] = Math.round(data[index + 3] * keep);
  }
}

/** The box around every pixel that is not (nearly) transparent, or null if there are none. */
export function inkBounds(data: Uint8ClampedArray, width: number, height: number, minAlpha = 12): Rect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] >= minAlpha) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}