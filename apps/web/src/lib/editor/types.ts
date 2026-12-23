import type { EditorFont } from "@/lib/editor/fonts";
export type { EditorFont };

export interface PageSize {
  width: number;
  height: number;
}

export type Point = [number, number];
export type TextAlign = "left" | "center" | "right";
export type Crop = [number, number, number, number];
export type Rect4 = [number, number, number, number];
export type MarkupKind = "highlight" | "underline" | "strikeout";

export type Tool =
  | "select"
  | "text"
  | "edittext"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "pen"
  | "eraser"
  | "place"
  | "highlight"
  | "underline"
  | "strikeout"
  | "note"
  | "redact";

interface Base {
  id: string;
  page: number;
  locked?: boolean;
}

export interface TextObject extends Base {
  type: "text";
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
  coverId?: string;
}

export interface ReplaceTextObject extends Base {
  type: "replaceText";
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

export interface LineObject extends Base {
  type: "line" | "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

export interface BoxObject extends Base {
  type: "rect" | "ellipse";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  width: number;
  fill: string | null;
}

export interface FreehandObject extends Base {
  type: "freehand";
  points: Point[];
  color: string;
  width: number;
}

export interface ImageObject extends Base {
  type: "image";
  assetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  nw: number;
  nh: number;
  crop: Crop;
  keepRatio: boolean;
}

export interface MarkupObject extends Base {
  type: "markup";
  kind: MarkupKind;
  rects: Rect4[];
  color: string;
  comment: string;
}

export interface NoteObject extends Base {
  type: "note";
  x: number;
  y: number;
  text: string;
  color: string;
}

export interface RedactObject extends Base {
  type: "redact";
  rects: Rect4[];
}

export type ShapeObject = LineObject | BoxObject | FreehandObject;
export type DrawnObject = ShapeObject | ImageObject;
export type AnnotationObject = MarkupObject | NoteObject;
export type EditObject =
  | TextObject
  | ReplaceTextObject
  | DrawnObject
  | AnnotationObject
  | RedactObject;