import type { MarkupKind, Rect4, Tool } from "@/lib/editor/types";

// Shared with the server (app/engines/annotate.py), so what you see is what is saved.
export const NOTE_SIZE = 20;
export const NOTE_BORDER = "#5a4600";
export const NOTE_COLOR = "#ffd84d";
export const NOTE_PALETTE = ["#ffd84d", "#9be37a", "#7cc4ff", "#ff9ecb"];
export const MARK_COLORS: Record<MarkupKind, string> = { highlight: "#ffe500", underline: "#d11a2a", strikeout: "#d11a2a" };
export const MARKUP_PALETTE: Record<MarkupKind, readonly string[]> = {
  highlight: ["#ffe500", "#7bed9f", "#74c0fc", "#ff9ecb", "#ffb347"],
  underline: ["#d11a2a", "#000000", "#1a56d1", "#14833b"],
  strikeout: ["#d11a2a", "#000000", "#1a56d1", "#14833b"],
};

export const MIN_MARK = 2; // points; a smaller drag is treated as a stray click
export const MAX_ANNOTATIONS = 200;
export const MAX_MARKUP_RECTS = 100;
export const MAX_COMMENT_LENGTH = 2000;
export const TEXT_ASCENT = 0.92; // how far a line of text reaches above its baseline, as a multiple of the font height
export const TEXT_DESCENT = 0.22; // and below it

const LINE_FACTOR = 0.07;
const LINE_MIN = 0.75;
const LINE_MAX = 2;

/** A line (or word) of text on a page, in PDF points from the top-left of the page as displayed. */
export interface TextBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function isMarkupTool(tool: Tool): tool is MarkupKind {
  return tool === "highlight" || tool === "underline" || tool === "strikeout";
}

export function normalizeRect(x0: number, y0: number, x1: number, y1: number): Rect4 {
  return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
}

export function isMeaningfulRect(rect: Rect4, min = MIN_MARK): boolean {
  return rect[2] - rect[0] >= min && rect[3] - rect[1] >= min;
}

/** Thickness of an underline or strikethrough line for a rectangle of this height. */
export function markupLineWidth(rect: Rect4): number {
  return Math.min(LINE_MAX, Math.max(LINE_MIN, (rect[3] - rect[1]) * LINE_FACTOR));
}

export function rectsBounds(rects: readonly Rect4[]): Rect4 {
  return [
    Math.min(...rects.map((rect) => rect[0])),
    Math.min(...rects.map((rect) => rect[1])),
    Math.max(...rects.map((rect) => rect[2])),
    Math.max(...rects.map((rect) => rect[3])),
  ];
}

export function pointInRects(x: number, y: number, rects: readonly Rect4[], pad = 0): boolean {
  return rects.some((rect) => x >= rect[0] - pad && x <= rect[2] + pad && y >= rect[1] - pad && y <= rect[3] + pad);
}

/** Line endings become \n, control characters other than tab and new line are dropped, and the length is capped. */
export function cleanComment(text: string): string {
  let result = "";
  for (const character of text.replace(/\r\n?/g, "\n")) {
    const code = character.codePointAt(0) ?? 0;
    if ((code < 32 && code !== 10 && code !== 9) || code === 127) continue;
    result += character;
  }
  return result.slice(0, MAX_COMMENT_LENGTH);
}

interface Line {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * Follows the lines of text inside a dragged box. Each line gets a rectangle as tall as the line and as wide as the
 * part of the box that covers it. Returns nothing when the box has no text under it.
 */
export function snapRects(boxes: readonly TextBox[], drag: Rect4): Rect4[] {
  const [dragLeft, dragTop, dragRight, dragBottom] = drag;
  const bandTop = dragTop - 1; // a thin drag along a line still counts as touching it
  const bandBottom = dragBottom + 1;

  const touched = boxes.filter((box) => {
    const overlapX = Math.min(dragRight, box.x + box.w) - Math.max(dragLeft, box.x);
    const overlapY = Math.min(bandBottom, box.y + box.h) - Math.max(bandTop, box.y);
    if (overlapX <= 0 || overlapY <= 0) return false;
    return overlapY >= 0.3 * box.h || overlapY >= 0.8 * (bandBottom - bandTop);
  });

  const lines: Line[] = [];
  for (const box of [...touched].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const top = box.y;
    const bottom = box.y + box.h;
    const line = lines.find(
      (candidate) => Math.min(candidate.bottom, bottom) - Math.max(candidate.top, top) >= 0.5 * Math.min(candidate.bottom - candidate.top, bottom - top),
    );
    if (line) {
      line.top = Math.min(line.top, top);
      line.bottom = Math.max(line.bottom, bottom);
      line.left = Math.min(line.left, box.x);
      line.right = Math.max(line.right, box.x + box.w);
    } else {
      lines.push({ top, bottom, left: box.x, right: box.x + box.w });
    }
  }

  const rects: Rect4[] = [];
  for (const line of lines.sort((a, b) => a.top - b.top)) {
    const left = Math.max(dragLeft, line.left);
    const right = Math.min(dragRight, line.right);
    if (right - left >= 1) rects.push([left, line.top, right, line.bottom]);
  }
  return rects;
}