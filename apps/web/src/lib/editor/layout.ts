import type { PageSize } from "@/lib/editor/types";

/** Browsers draw 96 pixels to the inch and PDF uses 72 points, so at 100% one point is 4/3 of a pixel. */
export const CSS_PX_PER_POINT = 96 / 72;
export const PAGE_GAP = 16;
export const VIEW_PADDING = 24;
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
export const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export interface PageLayout {
  tops: number[];
  widths: number[];
  heights: number[];
  totalHeight: number;
  contentWidth: number;
}

export const scaleFromZoom = (zoom: number) => zoom * CSS_PX_PER_POINT;
export const zoomFromScale = (scale: number) => scale / CSS_PX_PER_POINT;

export function clampScale(scale: number): number {
  return Math.min(MAX_ZOOM * CSS_PX_PER_POINT, Math.max(MIN_ZOOM * CSS_PX_PER_POINT, scale));
}

/** Where every page sits when they are stacked from the top, with a gap between them. Scale is pixels per point. */
export function computeLayout(sizes: readonly PageSize[], scale: number, gap = PAGE_GAP, padding = VIEW_PADDING): PageLayout {
  const tops: number[] = [];
  const widths: number[] = [];
  const heights: number[] = [];
  let y = padding;
  let widest = 0;
  for (const size of sizes) {
    const width = size.width * scale;
    const height = size.height * scale;
    tops.push(y);
    widths.push(width);
    heights.push(height);
    y += height + gap;
    widest = Math.max(widest, width);
  }
  const totalHeight = sizes.length === 0 ? padding * 2 : y - gap + padding;
  return { tops, widths, heights, totalHeight, contentWidth: widest + padding * 2 };
}

/** The page (counting from 1) whose band, from its top to the top of the next page, holds the offset. */
export function pageAtOffset(layout: PageLayout, offset: number): number {
  const count = layout.tops.length;
  if (count === 0) return 1;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (layout.tops[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/** The first and last page that are on screen, plus a margin above and below. */
export function visibleRange(layout: PageLayout, scrollTop: number, viewHeight: number, margin: number): [number, number] {
  return [pageAtOffset(layout, scrollTop - margin), pageAtOffset(layout, scrollTop + viewHeight + margin)];
}

export function fitWidthScale(containerWidth: number, sizes: readonly PageSize[], padding = VIEW_PADDING): number {
  const widest = Math.max(1, ...sizes.map((size) => size.width));
  return clampScale(Math.max(1, containerWidth - padding * 2) / widest);
}

export function fitPageScale(
  containerWidth: number,
  containerHeight: number,
  sizes: readonly PageSize[],
  padding = VIEW_PADDING,
): number {
  const widest = Math.max(1, ...sizes.map((size) => size.width));
  const tallest = Math.max(1, ...sizes.map((size) => size.height));
  return clampScale(
    Math.min(
      Math.max(1, containerWidth - padding * 2) / widest,
      Math.max(1, containerHeight - padding * 2) / tallest,
    ),
  );
}

/** The next preset zoom above or below the current one. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const epsilon = 1e-6;
  if (direction > 0) return ZOOM_PRESETS.find((preset) => preset > zoom + epsilon) ?? MAX_ZOOM;
  return [...ZOOM_PRESETS].reverse().find((preset) => preset < zoom - epsilon) ?? MIN_ZOOM;
}