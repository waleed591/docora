export interface PageSize {
  width: number;
  height: number;
}

export type Point = [number, number];
export type TextAlign = "left" | "center" | "right";
/** Left, top, right and bottom, each a fraction of the image (0 to 0.9). */
export type Crop = [number, number, number, number];

/** "place" means an image or signature is waiting to be put on a page with a click. */
export type Tool = "select" | "text" | "line" | "arrow" | "rect" | "ellipse" | "pen" | "eraser" | "place";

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

export type ShapeObject = LineObject | BoxObject | FreehandObject;
/** Everything that is not text: shapes and images, stacked in the order they were made. */
export type DrawnObject = ShapeObject | ImageObject;
export type EditObject = TextObject | DrawnObject;