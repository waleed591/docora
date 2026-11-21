export type PageRange = readonly [number, number];

/**
 * Turns "cut after" pages into the ranges the API expects. Cuts after pages 3 in a 5-page document give "1-3, 4-5".
 * Cuts outside the document are ignored.
 */
export function cutsToRanges(cuts: ReadonlySet<number>, total: number): string {
  const edges = [...cuts].filter((cut) => Number.isInteger(cut) && cut >= 1 && cut < total).sort((a, b) => a - b);
  const parts: string[] = [];
  let start = 1;
  for (const end of [...edges, total]) {
    parts.push(start === end ? `${start}` : `${start}-${end}`);
    start = end + 1;
  }
  return parts.join(", ");
}

/** Which part a page falls into when the document is cut after the given pages (0 for the first part). */
export function partOfPageByCuts(page: number, cuts: ReadonlySet<number>): number {
  let part = 0;
  for (const cut of cuts) if (cut < page) part += 1;
  return part;
}

/** Reads text like 1-3, 5 as separate ranges, one per output file. Returns null for invalid text. */
export function parseRangeList(text: string, total: number): PageRange[] | null {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const ranges: PageRange[] = [];
  for (const raw of trimmed.split(",")) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(raw.trim());
    if (!match) return null;
    const start = Number(match[1]);
    const end = match[2] === undefined ? start : Number(match[2]);
    if (start < 1 || end < start || end > total) return null;
    ranges.push([start, end]);
  }
  return ranges;
}

/** The first range that contains the page, or null if no range does. */
export function partIndexFor(page: number, ranges: readonly PageRange[]): number | null {
  const index = ranges.findIndex(([start, end]) => page >= start && page <= end);
  return index < 0 ? null : index;
}