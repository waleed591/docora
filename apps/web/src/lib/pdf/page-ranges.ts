/** Turns a set of page numbers into the text the API expects, for example 1-3, 5. */
export function pagesToRanges(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].filter((n) => Number.isInteger(n)).sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    let end = index;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end += 1;
    parts.push(end > index ? `${sorted[index]}-${sorted[end]}` : `${sorted[index]}`);
    index = end + 1;
  }
  return parts.join(", ");
}

/** Reads text like 1-3, 5 into page numbers. Returns null for anything invalid or outside the document. */
export function parsePageList(text: string, total: number): Set<number> | null {
  const result = new Set<number>();
  const trimmed = text.trim();
  if (!trimmed) return result;

  for (const raw of trimmed.split(",")) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(raw.trim());
    if (!match) return null;
    const start = Number(match[1]);
    const end = match[2] === undefined ? start : Number(match[2]);
    if (start < 1 || end < start || end > total) return null;
    for (let page = start; page <= end; page += 1) result.add(page);
  }
  return result;
}