import type { Rect4 } from "@/lib/editor/types";
import type { EditorFont } from "@/lib/editor/fonts";

/** A piece of text on a page, in PDF points from the top-left of the page as displayed. */
export interface TextItem {
  str: string;
    /** The font size, the baseline and a guess at the font family, when they are known. */   
    size?: number;  
    baseline?: number; 
    font?: EditorFont;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PresetId = "email" | "phone" | "number";

export const PRESETS: ReadonlyArray<{ id: PresetId; label: string; hint: string; source: string }> = [
  {
    id: "email",
    label: "Email addresses",
    hint: "Anything shaped like name@site.com",
    source: "[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}",
  },
  {
    id: "phone",
    label: "Phone-like numbers",
    hint: "8 to 14 digits, with spaces, dots or dashes. Approximate: it also catches some dates",
    source: "(?<!\\d)(?:\\+\\d{1,3}[ .\\-]?)?(?:\\(\\d{1,4}\\)[ .\\-]?)?\\d(?:[ .\\-]?\\d){7,13}(?!\\d)",
  },
  {
    id: "number",
    label: "Long numbers (9+ digits)",
    hint: "Account, card and ID numbers, with or without spaces and dashes",
    source: "(?<!\\d)\\d(?:[ \\-]?\\d){8,}(?!\\d)",
  },
];

export type SearchQuery =
  | { mode: "text"; text: string; matchCase: boolean; wholeWord: boolean }
  | { mode: "preset"; preset: PresetId };

export interface FoundMatch {
  rect: Rect4;
  text: string;
}

interface Span {
  start: number;
  end: number;
  item: TextItem;
}

export interface Line {
  text: string;
  spans: Span[];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The regular expression for a query, or null when there is nothing to look for. Free-form patterns are not accepted. */
export function buildRegex(query: SearchQuery): RegExp | null {
  if (query.mode === "preset") {
    const preset = PRESETS.find((entry) => entry.id === query.preset);
    return preset ? new RegExp(preset.source, "gu") : null;
  }
  const text = query.text.trim();
  if (text === "") return null;
  const escaped = escapeRegExp(text);
  const body = query.wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
  return new RegExp(body, query.matchCase ? "gu" : "giu");
}

/** Groups text pieces into lines (top to bottom, left to right) and joins each line into one string. */
export function buildLines(items: readonly TextItem[]): Line[] {
  const usable = items.filter((item) => item.str.trim() !== "" && item.w > 0 && item.h > 0);
  const sorted = [...usable].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x);

  const groups: Array<{ center: number; h: number; items: TextItem[] }> = [];
  for (const item of sorted) {
    const center = item.y + item.h / 2;
    const last = groups[groups.length - 1];
    if (last && Math.abs(center - last.center) <= 0.5 * Math.min(item.h, last.h)) last.items.push(item);
    else groups.push({ center, h: item.h, items: [item] });
  }

  return groups.map((group) => {
    const ordered = [...group.items].sort((a, b) => a.x - b.x);
    let text = "";
    const spans: Span[] = [];
    let previous: TextItem | null = null;
    for (const item of ordered) {
      if (previous) {
        const gap = item.x - (previous.x + previous.w);
        if (gap > 0.2 * item.h && !text.endsWith(" ") && !item.str.startsWith(" ")) text += " ";
      }
      const start = text.length;
      text += item.str;
      spans.push({ start, end: text.length, item });
      previous = item;
    }
    return { text, spans };
  });
}

/**
 * Every place the query matches, as rectangles. A match covers the whole text pieces it touches, which can be wider
 * than the match itself, so no part of a letter is left showing.
 */
export function findInItems(items: readonly TextItem[], query: SearchQuery, limit = Number.POSITIVE_INFINITY): FoundMatch[] {
  const regex = buildRegex(query);
  if (!regex) return [];
  const found: FoundMatch[] = [];
  const seen = new Set<string>();

  for (const line of buildLines(items)) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line.text)) !== null) {
      if (match[0] === "") {
        regex.lastIndex += 1;
        continue;
      }
      const start = match.index;
      const end = start + match[0].length;
      const hit = line.spans.filter((span) => span.start < end && span.end > start);
      if (hit.length === 0) continue;
      const rect: Rect4 = [
        Math.min(...hit.map((span) => span.item.x)),
        Math.min(...hit.map((span) => span.item.y)),
        Math.max(...hit.map((span) => span.item.x + span.item.w)),
        Math.max(...hit.map((span) => span.item.y + span.item.h)),
      ];
      const key = rect.map((value) => value.toFixed(2)).join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ rect, text: match[0] });
      if (found.length >= limit) return found;
    }
  }
  return found;
}