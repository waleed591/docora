import {
  MAX_PATH_POINTS,
  MIN_SHAPE_SIZE,
  PATH_TOLERANCE,
  boundsOf,
  clampDelta,
  clampStroke,
  limitPoints,
  normalizeBox,
  translateShape,
} from "@/lib/editor/shapes";
import { clampSize, DEFAULT_SIZE, isHexColor, normalizeText } from "@/lib/editor/text-rules";
import type {
  BoxObject,
  EditObject,
  FreehandObject,
  LineObject,
  PageSize,
  Point,
  ShapeObject,
  TextAlign,
  TextObject,
} from "@/lib/editor/types";

export const MAX_OBJECTS = 500;
export const MAX_TOTAL_POINTS = 50_000;
export const DEFAULT_COLOR = "#000000";

/** The look given to the next shape you draw. */
export interface DrawStyle {
  color: string;
  width: number;
  filled: boolean;
  fillColor: string;
}

export const DEFAULT_DRAW_STYLE: DrawStyle = { color: "#d11a2a", width: 2, filled: false, fillColor: "#ffe08a" };

export type DrawKind = "line" | "arrow" | "rect" | "ellipse" | "freehand";

/** A shape while it is being drawn: where the pointer went down and where it is now. */
export interface ShapeDraft {
  kind: DrawKind;
  page: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  points: Point[];
}

export type ObjectPatch = Partial<TextObject> | Partial<LineObject> | Partial<BoxObject> | Partial<FreehandObject>;

export function newTextObject(
  id: string,
  page: number,
  x: number,
  y: number,
  overrides: Partial<Pick<TextObject, "text" | "size" | "color" | "bold" | "italic" | "underline" | "align">> = {},
): TextObject {
  return {
    id,
    type: "text",
    page,
    x,
    y,
    text: "Text",
    size: DEFAULT_SIZE,
    color: DEFAULT_COLOR,
    bold: false,
    italic: false,
    underline: false,
    align: "left" as TextAlign,
    ...overrides,
  };
}

export function updateObject(objects: readonly EditObject[], id: string, patch: ObjectPatch): EditObject[] {
  // A patch only carries fields that belong to the object it is applied to.
  return objects.map((object) => (object.id === id ? ({ ...object, ...patch } as EditObject) : object));
}

export function removeObject(objects: readonly EditObject[], id: string): EditObject[] {
  return objects.filter((object) => object.id !== id);
}

/** Keeps a position on its page, with a little left inside so text can't be lost off the edge. */
export function clampPosition(x: number, y: number, page: PageSize): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, 0), Math.max(page.width - 2, 0)),
    y: Math.min(Math.max(y, 0), Math.max(page.height - 2, 0)),
  };
}

/** The object moved by (dx, dy), kept on its page. */
export function translateObject(object: EditObject, dx: number, dy: number, page: PageSize): EditObject {
  if (object.type === "text") {
    const position = clampPosition(object.x + dx, object.y + dy, page);
    return { ...object, x: position.x, y: position.y };
  }
  const allowed = clampDelta(boundsOf(object), dx, dy, page);
  return translateShape(object, allowed.dx, allowed.dy);
}

/** True if the draft is big enough to keep. A tiny drag is treated as a stray click. */
export function isMeaningfulDraft(draft: ShapeDraft): boolean {
  switch (draft.kind) {
    case "line":
    case "arrow":
      return Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= MIN_SHAPE_SIZE;
    case "rect":
    case "ellipse":
      return Math.abs(draft.x2 - draft.x1) >= MIN_SHAPE_SIZE && Math.abs(draft.y2 - draft.y1) >= MIN_SHAPE_SIZE;
    case "freehand":
      return draft.points.length >= 1;
  }
}

/** Turns a draft into a shape with the chosen look. Pass simplify = false while drawing, to keep it cheap. */
export function makeShape(id: string, draft: ShapeDraft, style: DrawStyle, simplify = true): ShapeObject {
  const base = {
    id,
    page: draft.page,
    color: isHexColor(style.color) ? style.color : DEFAULT_COLOR,
    width: clampStroke(style.width),
  };
  switch (draft.kind) {
    case "line":
    case "arrow":
      return { ...base, type: draft.kind, x1: draft.x1, y1: draft.y1, x2: draft.x2, y2: draft.y2 };
    case "rect":
    case "ellipse": {
      const box = normalizeBox(draft.x1, draft.y1, draft.x2, draft.y2);
      return { ...base, type: draft.kind, ...box, fill: style.filled && isHexColor(style.fillColor) ? style.fillColor : null };
    }
    case "freehand": {
      const points = simplify ? limitPoints(draft.points, MAX_PATH_POINTS, PATH_TOLERANCE) : draft.points;
      // A single tap becomes a dot: a stroke of zero length with round ends.
      return { ...base, type: "freehand", points: points.length === 1 ? [points[0], points[0]] : points };
    }
  }
}

function isExportable(object: EditObject): boolean {
  switch (object.type) {
    case "text":
      return normalizeText(object.text).trim() !== "";
    case "line":
    case "arrow":
      return Math.hypot(object.x2 - object.x1, object.y2 - object.y1) >= 0.5;
    case "rect":
    case "ellipse":
      return object.w >= 0.5 && object.h >= 0.5;
    case "freehand":
      return object.points.length >= 2;
  }
}

/** The objects that will be saved: empty text boxes and degenerate shapes add nothing. */
export function exportable(objects: readonly EditObject[]): EditObject[] {
  return objects.filter(isExportable);
}

export type ExportObject =
  | {
      type: "text";
      page: number;
      x: number;
      y: number;
      text: string;
      size: number;
      color: string;
      bold: boolean;
      italic: boolean;
      underline: boolean;
      align: TextAlign;
    }
  | { type: "line" | "arrow"; page: number; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | {
      type: "rect" | "ellipse";
      page: number;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      width: number;
      fill: string | null;
    }
  | { type: "freehand"; page: number; points: Point[]; color: string; width: number };

const round2 = (value: number) => Math.round(value * 100) / 100;
const colorOf = (value: string) => (isHexColor(value) ? value : DEFAULT_COLOR);

function toExportObject(object: EditObject): ExportObject {
  switch (object.type) {
    case "text":
      return {
        type: "text",
        page: object.page,
        x: round2(object.x),
        y: round2(object.y),
        text: normalizeText(object.text),
        size: clampSize(object.size),
        color: colorOf(object.color),
        bold: object.bold,
        italic: object.italic,
        underline: object.underline,
        align: object.align,
      };
    case "line":
    case "arrow":
      return {
        type: object.type,
        page: object.page,
        x1: round2(object.x1),
        y1: round2(object.y1),
        x2: round2(object.x2),
        y2: round2(object.y2),
        color: colorOf(object.color),
        width: clampStroke(object.width),
      };
    case "rect":
    case "ellipse":
      return {
        type: object.type,
        page: object.page,
        x: round2(object.x),
        y: round2(object.y),
        w: round2(object.w),
        h: round2(object.h),
        color: colorOf(object.color),
        width: clampStroke(object.width),
        fill: object.fill !== null && isHexColor(object.fill) ? object.fill : null,
      };
    case "freehand":
      return {
        type: "freehand",
        page: object.page,
        points: object.points.map((point): Point => [round2(point[0]), round2(point[1])]),
        color: colorOf(object.color),
        width: clampStroke(object.width),
      };
  }
}

export function toExport(objects: readonly EditObject[]): ExportObject[] {
  return exportable(objects).map(toExportObject);
}

export function pagesWithObjects(objects: readonly { page: number }[]): number[] {
  return [...new Set(objects.map((object) => object.page))].sort((a, b) => a - b);
}

export function countObjects(objects: readonly { type: string }[]): { text: number; drawings: number } {
  const text = objects.filter((object) => object.type === "text").length;
  return { text, drawings: objects.length - text };
}

export function describeCounts(counts: { text: number; drawings: number }): string {
  const parts: string[] = [];
  if (counts.text > 0) parts.push(`${counts.text} text box${counts.text === 1 ? "" : "es"}`);
  if (counts.drawings > 0) parts.push(`${counts.drawings} drawing${counts.drawings === 1 ? "" : "s"}`);
  return parts.join(" and ") || "nothing";
}

/** How many points the freehand strokes hold in total. */
export function pointCount(objects: readonly EditObject[]): number {
  return objects.reduce((sum, object) => sum + (object.type === "freehand" ? object.points.length : 0), 0);
}