import { clampSize, DEFAULT_SIZE, isHexColor, normalizeText } from "@/lib/editor/text-rules";
import type { EditObject, PageSize, TextObject } from "@/lib/editor/types";

export const MAX_OBJECTS = 500;
export const DEFAULT_COLOR = "#000000";

export type ObjectPatch = Partial<Pick<TextObject, "text" | "size" | "color" | "bold" | "x" | "y">>;

export function newTextObject(
  id: string,
  page: number,
  x: number,
  y: number,
  overrides: Partial<Pick<TextObject, "text" | "size" | "color" | "bold">> = {},
): TextObject {
  return { id, type: "text", page, x, y, text: "Text", size: DEFAULT_SIZE, color: DEFAULT_COLOR, bold: false, ...overrides };
}

export function updateObject(objects: readonly EditObject[], id: string, patch: ObjectPatch): EditObject[] {
  return objects.map((object) => (object.id === id ? { ...object, ...patch } : object));
}

export function removeObject(objects: readonly EditObject[], id: string): EditObject[] {
  return objects.filter((object) => object.id !== id);
}

/** Keeps a position on its page, with a little left inside so the text can't be lost off the edge. */
export function clampPosition(x: number, y: number, page: PageSize): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, 0), Math.max(page.width - 2, 0)),
    y: Math.min(Math.max(y, 0), Math.max(page.height - 2, 0)),
  };
}

export function moveObjectTo(objects: readonly EditObject[], id: string, x: number, y: number, page: PageSize): EditObject[] {
  return updateObject(objects, id, clampPosition(x, y, page));
}

/** The objects that will be saved: text boxes with nothing in them add nothing. */
export function exportable(objects: readonly EditObject[]): EditObject[] {
  return objects.filter((object) => normalizeText(object.text).trim() !== "");
}

export interface ExportObject {
  type: "text";
  page: number;
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
  bold: boolean;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function toExport(objects: readonly EditObject[]): ExportObject[] {
  return exportable(objects).map((object) => ({
    type: "text",
    page: object.page,
    x: round2(object.x),
    y: round2(object.y),
    text: normalizeText(object.text),
    size: clampSize(object.size),
    color: isHexColor(object.color) ? object.color : DEFAULT_COLOR,
    bold: object.bold,
  }));
}

export function pagesWithObjects(objects: readonly EditObject[]): number[] {
  return [...new Set(objects.map((object) => object.page))].sort((a, b) => a - b);
}