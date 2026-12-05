import type { EditObject, Rect4 } from "@/lib/editor/types";

// These match the server (app/api/edit_tools.py).
export const MAX_REDACT_PAGES = 50;
export const MAX_REDACT_RECTS = 1000;
export const MAX_RECTS_PER_OBJECT = 100;

const MIN_RECT = 1; // points; smaller areas are left out of the saved request

/** Splits areas into groups the server accepts for one redaction object. Nothing is dropped. */
export function chunkRects(rects: readonly Rect4[], size = MAX_RECTS_PER_OBJECT): Rect4[][] {
  const groups: Rect4[][] = [];
  for (let start = 0; start < rects.length; start += size) {
    groups.push(rects.slice(start, start + size).map((rect): Rect4 => [rect[0], rect[1], rect[2], rect[3]]));
  }
  return groups;
}

/** The pages that hold redactions, and how many areas there are in all. Areas too small to be saved aren't counted. */
export function redactionTotals(objects: readonly EditObject[]): { pages: number[]; rects: number } {
  const pages = new Set<number>();
  let rects = 0;
  for (const object of objects) {
    if (object.type !== "redact") continue;
    const usable = object.rects.filter((rect) => rect[2] - rect[0] >= MIN_RECT && rect[3] - rect[1] >= MIN_RECT).length;
    if (usable > 0) {
      pages.add(object.page);
      rects += usable;
    }
  }
  return { pages: [...pages].sort((a, b) => a - b), rects };
}

/** "1, 3, 7", or the first few and a count when there are many. */
export function describePages(pages: readonly number[], max = 10): string {
  if (pages.length <= max) return pages.join(", ");
  return `${pages.slice(0, max).join(", ")} and ${pages.length - max} more`;
}