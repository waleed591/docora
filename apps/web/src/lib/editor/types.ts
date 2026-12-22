import type { EditorFont } from "@/lib/editor/fonts";
export type { EditorFont };

export interface PageSize {
  width: number;
  height: number;
}

export type Point = [number, number];
export type TextAlign = "left" | "center" | "right";
/** Left, top, right and bottom, each a fraction of the image (0 to 0.9). */
export type Crop = [number, number, number, number];
/** A rectangle as x0, y0, x1, y1, in PDF points from the top-left of the page as displayed. */
export type Rect4 = [number, number, number, number];
export type MarkupKind = "highlight" | "underline" | "strikeout";

/** "place" means an image or signature is waiting to be put on a page with a click. */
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
}

/** Text placed on a page. x and y are PDF points from the top-left of the page as a reader sees it. */
export interface TextObject extends Base {
  type: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  color: string; // #rrggbb
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
  /** Helvetica when missing. */
  font?: EditorFont;
  /** Legacy: used when an older text box covered an existing line. */
  coverId?: string;
}

/**
 * An existing line of text in the PDF that will be replaced in place when the
 * file is saved. The backend removes the original text inside `rect` and
 * inserts `text` at the same position using the original font, size and colour.
 */
export interface ReplaceTextObject extends Base {
  type: "replaceText";
  rect: Rect4;
  text: string;
}

/** A line, or an arrow with its head at (x2, y2). */
export interface LineObject extends Base {
  type: "line" | "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

/** A rectangle or ellipse inside the box whose top-left corner is (x, y). */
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

/** An image or signature. The box (x, y, w, h) is turned clockwise about its centre by rotation degrees. */
export interface ImageObject extends Base {
  type: "image";
  assetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  /** Natural pixel size of the source image, used to scale a crop. */
  nw: number;
  nh: number;
  crop: Crop;
  keepRatio: boolean;
}

/** A highlight, underline or strikethrough over one or more rectangles. Saved as a real PDF annotation. */
export interface MarkupObject extends Base {
  type: "markup";
  kind: MarkupKind;
  rects: Rect4[];
  color: string;
  comment: string;
}

/** A sticky note whose icon has its top-left corner at (x, y). Saved as a real PDF annotation. */
export interface NoteObject extends Base {
  type: "note";
  x: number;
  y: number;
  text: string;
  color: string;
}

/** Areas to black out permanently. The page they are on is rebuilt as a picture when the file is saved. */
export interface RedactObject extends Base {
  type: "redact";
  rects: Rect4[];
}

export type ShapeObject = LineObject | BoxObject | FreehandObject;
/** Everything that is drawn onto the page itself: shapes and images, stacked in the order they were made. */
export type DrawnObject = ShapeObject | ImageObject;
/** Everything that is saved as a real PDF annotation. */
export type AnnotationObject = MarkupObject | NoteObject;
export type EditObject =
  | TextObject
  | ReplaceTextObject
  | DrawnObject
  | AnnotationObject
  | RedactObject;