import type { BoxObject, LineObject, PageSize, Point, ShapeObject } from "@/lib/editor/types";

export const MIN_STROKE = 0.5;
export const MAX_STROKE = 40;
export const DEFAULT_STROKE = 2;
export const MIN_SHAPE_SIZE = 2; // a shape smaller than this many points is treated as a stray click
export const MAX_PATH_POINTS = 2000;
export const PATH_TOLERANCE = 0.6;

// These match the server (app/engines/edit_pdf.py).
export const ARROW_MIN_HEAD = 8;
export const ARROW_HEAD_FACTOR = 4;
export const ARROW_HALF_WIDTH = 0.4;

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type HandleId = "start" | "end" | "nw" | "ne" | "sw" | "se";

export function clampStroke(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_STROKE;
  return Math.min(MAX_STROKE, Math.max(MIN_STROKE, Math.round(value * 2) / 2));
}

export function clampPoint(x: number, y: number, page: PageSize): Point {
  return [Math.min(Math.max(x, 0), page.width), Math.min(Math.max(y, 0), page.height)];
}

/** The corners of an arrow head. Returns null for an arrow with no length. The head is never longer than the arrow. */
export function arrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
): { base: Point; tip: Point; left: Point; right: Point; hasShaft: boolean } | null {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length < 1e-6) return null;
  const ux = (x2 - x1) / length;
  const uy = (y2 - y1) / length;
  const head = Math.min(Math.max(ARROW_MIN_HEAD, width * ARROW_HEAD_FACTOR), length);
  const base: Point = [x2 - ux * head, y2 - uy * head];
  const half = head * ARROW_HALF_WIDTH;
  return {
    base,
    tip: [x2, y2],
    left: [base[0] - uy * half, base[1] + ux * half],
    right: [base[0] + uy * half, base[1] - ux * half],
    hasShaft: Math.hypot(base[0] - x1, base[1] - y1) > 1e-6,
  };
}

/** A box from two opposite corners, whichever way they were dragged. */
export function normalizeBox(x1: number, y1: number, x2: number, y2: number): Bounds {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

/** Holding Shift: lines snap to multiples of 45 degrees, and boxes become squares (or circles). */
export function constrainEnd(
  kind: "line" | "arrow" | "rect" | "ellipse",
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Point {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (kind === "rect" || kind === "ellipse") {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return [x1 + (Math.sign(dx) || 1) * side, y1 + (Math.sign(dy) || 1) * side];
  }
  const length = Math.hypot(dx, dy);
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return [x1 + Math.cos(angle) * length, y1 + Math.sin(angle) * length];
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point[0] - start[0], point[1] - start[1]);
  const t = Math.min(1, Math.max(0, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared));
  return Math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy));
}

/** Drops points that lie within the tolerance of the straight line between their neighbours (Ramer-Douglas-Peucker). */
export function simplifyPath(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points.map((point) => [point[0], point[1]]);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number];
    let farthest = 0;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const distance = distanceToSegment(points[i], points[start], points[end]);
      if (distance > farthest) {
        farthest = distance;
        index = i;
      }
    }
    if (index !== -1 && farthest > tolerance) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, index) => keep[index] === 1).map((point) => [point[0], point[1]]);
}

/** Simplifies a path so it has at most max points. Very long paths are thinned evenly first, to keep this fast. */
export function limitPoints(points: readonly Point[], max: number, tolerance: number): Point[] {
  // Thin an extremely dense path before simplifying. Keeping every Nth point keeps the shape, and the ends are restored below.
  const cap = max * 8;
  let source: readonly Point[] = points;
  if (points.length > cap) {
    const step = (points.length - 1) / (cap - 1);
    source = Array.from({ length: cap }, (_, index) => points[Math.round(index * step)]);
  }

  let current = tolerance;
  let result = simplifyPath(source, current);
  for (let guard = 0; result.length > max && guard < 12; guard += 1) {
    current *= 2.5;
    result = simplifyPath(source, current);
  }
  if (result.length > max) {
    const step = (result.length - 1) / (max - 1);
    const thinned = result;
    result = Array.from({ length: max }, (_, index) => thinned[Math.round(index * step)]);
  }
  return result.map((point): Point => [point[0], point[1]]);
}

export function boundsOf(object: ShapeObject): Bounds {
  switch (object.type) {
    case "line":
    case "arrow":
      return normalizeBox(object.x1, object.y1, object.x2, object.y2);
    case "rect":
    case "ellipse":
      return { x: object.x, y: object.y, w: object.w, h: object.h };
    case "freehand": {
      const xs = object.points.map((point) => point[0]);
      const ys = object.points.map((point) => point[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
  }
}

function clampAxis(delta: number, start: number, extent: number, limit: number): number {
  const lowest = -start;
  const highest = limit - (start + extent);
  if (highest < lowest) return 0; // larger than the page, so it stays where it is on this axis
  return Math.min(Math.max(delta, lowest), highest);
}

/** The largest move toward (dx, dy) that keeps the bounds on the page. */
export function clampDelta(bounds: Bounds, dx: number, dy: number, page: PageSize): { dx: number; dy: number } {
  return { dx: clampAxis(dx, bounds.x, bounds.w, page.width), dy: clampAxis(dy, bounds.y, bounds.h, page.height) };
}

export function translateShape(object: ShapeObject, dx: number, dy: number): ShapeObject {
  switch (object.type) {
    case "line":
    case "arrow":
      return { ...object, x1: object.x1 + dx, y1: object.y1 + dy, x2: object.x2 + dx, y2: object.y2 + dy };
    case "rect":
    case "ellipse":
      return { ...object, x: object.x + dx, y: object.y + dy };
    case "freehand":
      return { ...object, points: object.points.map((point): Point => [point[0] + dx, point[1] + dy]) };
  }
}

/** The grab points of a shape: both ends of a line, or the four corners of a box. A freehand stroke has none. */
export function handlesOf(object: ShapeObject): Array<{ id: HandleId; x: number; y: number }> {
  switch (object.type) {
    case "line":
    case "arrow":
      return [
        { id: "start", x: object.x1, y: object.y1 },
        { id: "end", x: object.x2, y: object.y2 },
      ];
    case "rect":
    case "ellipse":
      return [
        { id: "nw", x: object.x, y: object.y },
        { id: "ne", x: object.x + object.w, y: object.y },
        { id: "sw", x: object.x, y: object.y + object.h },
        { id: "se", x: object.x + object.w, y: object.y + object.h },
      ];
    case "freehand":
      return [];
  }
}

/** Drags one grab point to (px, py). A box keeps its opposite corner fixed, and can be flipped over it. */
export function moveHandle<T extends LineObject | BoxObject>(
  object: T,
  handle: HandleId,
  px: number,
  py: number,
  page: PageSize,
): T {
  const [x, y] = clampPoint(px, py, page);
  if (object.type === "line" || object.type === "arrow") {
    return handle === "start" ? { ...object, x1: x, y1: y } : { ...object, x2: x, y2: y };
  }
  const box = object as BoxObject;
  const left = box.x;
  const top = box.y;
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  const fixed: Point =
    handle === "nw" ? [right, bottom] : handle === "ne" ? [left, bottom] : handle === "sw" ? [right, top] : [left, top];
  const next = normalizeBox(fixed[0], fixed[1], x, y);
  return { ...box, x: next.x, y: next.y, w: Math.max(next.w, 1), h: Math.max(next.h, 1) } as T;
}