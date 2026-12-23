import { moveImage, normalizeAngle } from "@/lib/editor/images";
import { MAX_MARKUP_RECTS, NOTE_COLOR, NOTE_SIZE, cleanComment } from "@/lib/editor/markup";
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
  AnnotationObject,
  BoxObject,
  Crop,
  EditObject,
  EditorFont,
  FreehandObject,
  ImageObject,
  LineObject,
  MarkupKind,
  MarkupObject,
  NoteObject,
  PageSize,
  Point,
  Rect4,
  RedactObject,
  ReplaceTextObject,
  ShapeObject,
  TextAlign,
  TextObject,
} from "@/lib/editor/types";

export const MAX_OBJECTS = 500;
export const MAX_TOTAL_POINTS = 50_000;
export const MAX_IMAGE_OBJECTS = 30;
export const MAX_IMAGE_FILES = 20;
export const DEFAULT_COLOR = "#000000";

const MIN_EXPORT_RECT = 1;

export interface DrawStyle {
  color: string;
  width: number;
  filled: boolean;
  fillColor: string;
}

export const DEFAULT_DRAW_STYLE: DrawStyle = { color: "#d11a2a", width: 2, filled: false, fillColor: "#ffe08a" };

export type DrawKind = "line" | "arrow" | "rect" | "ellipse" | "freehand";

export interface ShapeDraft {
  kind: DrawKind;
  page: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  points: Point[];
}

export type ObjectPatch =
  | Partial<TextObject>
  | Partial<ReplaceTextObject>
  | Partial<LineObject>
  | Partial<BoxObject>
  | Partial<FreehandObject>
  | Partial<ImageObject>
  | Partial<MarkupObject>
  | Partial<NoteObject>
  | Partial<RedactObject>;

export function isAnnotation(object: EditObject): object is AnnotationObject {
  return object.type === "markup" || object.type === "note";
}

export function newTextObject(
  id: string,
  page: number,
  x: number,
  y: number,
  overrides: Partial<Pick<TextObject, "text" | "size" | "color" | "bold" | "italic" | "underline" | "align" | "font" | "coverId">> = {},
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

export function newReplaceTextObject(
  id: string,
  page: number,
  rect: Rect4,
  text: string,
): ReplaceTextObject {
  return {
    id,
    type: "replaceText",
    page,
    rect: [rect[0], rect[1], rect[2], rect[3]],
    text,
    color: DEFAULT_COLOR,
    bold: false,
    italic: false,
    underline: false,
    align: "left",
  };
}

export function newImageObject(
  id: string,
  page: number,
  asset: { id: string; width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number,
): ImageObject {
  return {
    id,
    type: "image",
    page,
    assetId: asset.id,
    x,
    y,
    w,
    h,
    rotation: 0,
    nw: asset.width,
    nh: asset.height,
    crop: [0, 0, 0, 0],
    keepRatio: true,
  };
}

export function newMarkupObject(id: string, page: number, kind: MarkupKind, rects: readonly Rect4[], color: string, comment = ""): MarkupObject {
  return { id, type: "markup", page, kind, rects: rects.map((rect): Rect4 => [rect[0], rect[1], rect[2], rect[3]]), color, comment };
}

export function newNoteObject(id: string, page: number, x: number, y: number, color = NOTE_COLOR, text = ""): NoteObject {
  return { id, type: "note", page, x, y, text, color };
}

export function newRedactObject(id: string, page: number, rects: readonly Rect4[]): RedactObject {
  return { id, type: "redact", page, rects: rects.map((rect): Rect4 => [rect[0], rect[1], rect[2], rect[3]]) };
}

export function updateObject(objects: readonly EditObject[], id: string, patch: ObjectPatch): EditObject[] {
  return objects.map((object) => (object.id === id ? ({ ...object, ...patch } as EditObject) : object));
}

export function removeObject(objects: readonly EditObject[], id: string): EditObject[] {
  const target = objects.find((object) => object.id === id);
  const coverId = target && target.type === "text" ? target.coverId : undefined;
  return objects.filter((object) => object.id !== id && object.id !== coverId);
}

export function duplicateObject(object: EditObject, newId: string, page: PageSize): EditObject {
  const dx = 12;
  const dy = 12;
  const shiftRect = (rect: Rect4): Rect4 => [rect[0] + dx, rect[1] + dy, rect[2] + dx, rect[3] + dy];
  switch (object.type) {
    case "text": {
      const pos = clampPosition(object.x + dx, object.y + dy, page);
      return { ...object, id: newId, x: pos.x, y: pos.y, locked: false };
    }
    case "replaceText":
      return {
        ...object,
        id: newId,
        dx: (object.dx ?? 0) + dx,
        dy: (object.dy ?? 0) + dy,
        locked: false,
      };
    case "image": {
      const moved = moveImage({ ...object, id: newId, locked: false }, dx, dy, page);
      return moved;
    }
    case "note":
      return {
        ...object,
        id: newId,
        x: Math.min(Math.max(object.x + dx, 0), Math.max(page.width - NOTE_SIZE, 0)),
        y: Math.min(Math.max(object.y + dy, 0), Math.max(page.height - NOTE_SIZE, 0)),
        locked: false,
      };
    case "line":
    case "arrow":
      return { ...object, id: newId, x1: object.x1 + dx, y1: object.y1 + dy, x2: object.x2 + dx, y2: object.y2 + dy, locked: false };
    case "rect":
    case "ellipse": {
      const pos = clampPosition(object.x + dx, object.y + dy, page);
      return { ...object, id: newId, x: pos.x, y: pos.y, locked: false };
    }
    case "freehand":
      return {
        ...object,
        id: newId,
        points: object.points.map(([x, y]): Point => [x + dx, y + dy]),
        locked: false,
      };
    case "markup":
      return { ...object, id: newId, rects: object.rects.map(shiftRect), locked: false };
    case "redact":
      return { ...object, id: newId, rects: object.rects.map(shiftRect), locked: false };
  }
}

export function bringToFront(objects: readonly EditObject[], id: string): EditObject[] {
  const target = objects.find((object) => object.id === id);
  if (!target) return [...objects];
  return [...objects.filter((object) => object.id !== id), target];
}

export function sendToBack(objects: readonly EditObject[], id: string): EditObject[] {
  const target = objects.find((object) => object.id === id);
  if (!target) return [...objects];
  return [target, ...objects.filter((object) => object.id !== id)];
}

export function toggleLockObject(objects: readonly EditObject[], id: string): EditObject[] {
  return objects.map((object) =>
    object.id === id ? ({ ...object, locked: !object.locked } as EditObject) : object
  );
}

export function clampPosition(x: number, y: number, page: PageSize): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, 0), Math.max(page.width - 2, 0)),
    y: Math.min(Math.max(y, 0), Math.max(page.height - 2, 0)),
  };
}

export function translateObject(object: EditObject, dx: number, dy: number, page: PageSize): EditObject {
  if (object.locked) return object;
  if (object.type === "text") {
    const position = clampPosition(object.x + dx, object.y + dy, page);
    return { ...object, x: position.x, y: position.y };
  }
  if (object.type === "replaceText") {
    const [x0, y0, x1, y1] = object.rect;
    const w = x1 - x0;
    const h = y1 - y0;
    const totalDx = (object.dx ?? 0) + dx;
    const totalDy = (object.dy ?? 0) + dy;
    const newX = Math.min(Math.max(x0 + totalDx, 0), Math.max(page.width - w, 0));
    const newY = Math.min(Math.max(y0 + totalDy, 0), Math.max(page.height - h, 0));
    return { ...object, dx: newX - x0, dy: newY - y0 };
  }
  if (object.type === "image") return moveImage(object, dx, dy, page);
  if (object.type === "markup" || object.type === "redact") return object;
  if (object.type === "note") {
    return {
      ...object,
      x: Math.min(Math.max(object.x + dx, 0), Math.max(page.width - NOTE_SIZE, 0)),
      y: Math.min(Math.max(object.y + dy, 0), Math.max(page.height - NOTE_SIZE, 0)),
    };
  }
  const allowed = clampDelta(boundsOf(object), dx, dy, page);
  return translateShape(object, allowed.dx, allowed.dy);
}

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
      return { ...base, type: "freehand", points: points.length === 1 ? [points[0], points[0]] : points };
    }
  }
}

function usableRects(rects: readonly Rect4[]): Rect4[] {
  return rects
    .filter((rect) => rect[2] - rect[0] >= MIN_EXPORT_RECT && rect[3] - rect[1] >= MIN_EXPORT_RECT)
    .slice(0, MAX_MARKUP_RECTS);
}

function isExportable(object: EditObject): boolean {
  switch (object.type) {
    case "text":
      return normalizeText(object.text).trim() !== "";
    case "replaceText":
      return normalizeText(object.text).trim() !== "" && usableRects([object.rect]).length > 0;
    case "line":
    case "arrow":
      return Math.hypot(object.x2 - object.x1, object.y2 - object.y1) >= 0.5;
    case "rect":
    case "ellipse":
      return object.w >= 0.5 && object.h >= 0.5;
    case "freehand":
      return object.points.length >= 2;
    case "image":
      return object.w >= 1 && object.h >= 1;
    case "markup":
    case "redact":
      return usableRects(object.rects).length > 0;
    case "note":
      return cleanComment(object.text).trim() !== "";
  }
}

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
      font?: EditorFont;
    }
  | {
      type: "replaceText";
      page: number;
      rect: Rect4;
      text: string;
      dx?: number;
      dy?: number;
      size?: number;
      color?: string;
      font?: EditorFont;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      align?: TextAlign;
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
  | { type: "freehand"; page: number; points: Point[]; color: string; width: number }
  | {
      type: "image";
      page: number;
      x: number;
      y: number;
      w: number;
      h: number;
      rotation: number;
      file_id: string;
      crop: Crop;
    }
  | { type: MarkupKind; page: number; color: string; rects: Rect4[]; comment: string }
  | { type: "note"; page: number; x: number; y: number; text: string; color: string }
  | { type: "redact"; page: number; rects: Rect4[] };

const round2 = (value: number) => Math.round(value * 100) / 100;
const round4 = (value: number) => Math.round(value * 10000) / 10000;
const colorOf = (value: string) => (isHexColor(value) ? value : DEFAULT_COLOR);
const roundedRects = (rects: readonly Rect4[]): Rect4[] =>
  usableRects(rects).map((rect): Rect4 => [round2(rect[0]), round2(rect[1]), round2(rect[2]), round2(rect[3])]);

function toExportObject(object: EditObject, fileIdFor: (assetId: string) => string): ExportObject {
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
        ...(object.font && object.font !== "helvetica" ? { font: object.font } : {}),
      };
    case "replaceText":
      return {
        type: "replaceText",
        page: object.page,
        rect: [round2(object.rect[0]), round2(object.rect[1]), round2(object.rect[2]), round2(object.rect[3])],
        text: normalizeText(object.text),
        ...(object.dx ? { dx: round2(object.dx) } : {}),
        ...(object.dy ? { dy: round2(object.dy) } : {}),
        ...(object.size !== undefined ? { size: clampSize(object.size) } : {}),
        ...(object.color ? { color: colorOf(object.color) } : {}),
        ...(object.font ? { font: object.font } : {}),
        ...(object.bold ? { bold: true } : {}),
        ...(object.italic ? { italic: true } : {}),
        ...(object.underline ? { underline: true } : {}),
        ...(object.align && object.align !== "left" ? { align: object.align } : {}),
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
    case "image":
      return {
        type: "image",
        page: object.page,
        x: round2(object.x),
        y: round2(object.y),
        w: round2(object.w),
        h: round2(object.h),
        rotation: round2(normalizeAngle(object.rotation)),
        file_id: fileIdFor(object.assetId),
        crop: [round4(object.crop[0]), round4(object.crop[1]), round4(object.crop[2]), round4(object.crop[3])],
      };
    case "markup":
      return {
        type: object.kind,
        page: object.page,
        color: colorOf(object.color),
        rects: roundedRects(object.rects),
        comment: cleanComment(object.comment),
      };
    case "note":
      return {
        type: "note",
        page: object.page,
        x: round2(object.x),
        y: round2(object.y),
        text: cleanComment(object.text),
        color: colorOf(object.color),
      };
    case "redact":
      return { type: "redact", page: object.page, rects: roundedRects(object.rects) };
  }
}

export function toExport(
  objects: readonly EditObject[],
  fileIdFor: (assetId: string) => string = (assetId) => assetId,
): ExportObject[] {
  return exportable(objects).map((object) => toExportObject(object, fileIdFor));
}

export function pagesWithObjects(objects: readonly { page: number }[]): number[] {
  return [...new Set(objects.map((object) => object.page))].sort((a, b) => a - b);
}

const ANNOTATION_TYPES = new Set(["markup", "note", "highlight", "underline", "strikeout"]);

export function countAnnotations(objects: readonly { type: string }[]): number {
  return objects.filter((object) => ANNOTATION_TYPES.has(object.type)).length;
}

export function countRedactions(objects: readonly { type: string }[]): number {
  return objects.filter((object) => object.type === "redact").length;
}

export function countObjects(objects: readonly { type: string }[]): { text: number; drawings: number; images: number } {
  let text = 0;
  let images = 0;
  for (const object of objects) {
    if (object.type === "text" || object.type === "replaceText") text += 1;
    else if (object.type === "image") images += 1;
  }
  return { text, images, drawings: objects.length - text - images - countAnnotations(objects) - countRedactions(objects) };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function describeCounts(counts: {
  text: number;
  drawings: number;
  images?: number;
  annotations?: number;
  redactions?: number;
}): string {
  const parts: string[] = [];
  if (counts.text > 0) parts.push(plural(counts.text, "text box", "text boxes"));
  if (counts.drawings > 0) parts.push(plural(counts.drawings, "drawing", "drawings"));
  const images = counts.images ?? 0;
  if (images > 0) parts.push(plural(images, "image", "images"));
  const annotations = counts.annotations ?? 0;
  if (annotations > 0) parts.push(plural(annotations, "annotation", "annotations"));
  const redactions = counts.redactions ?? 0;
  if (redactions > 0) parts.push(plural(redactions, "redaction", "redactions"));
  if (parts.length === 0) return "nothing";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function pointCount(objects: readonly EditObject[]): number {
  return objects.reduce((sum, object) => sum + (object.type === "freehand" ? object.points.length : 0), 0);
}

export function referencedAssetIds(objects: readonly EditObject[]): Set<string> {
  const ids = new Set<string>();
  for (const object of objects) if (object.type === "image") ids.add(object.assetId);
  return ids;
}