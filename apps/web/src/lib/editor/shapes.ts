import type { BoxObject, FreehandObject, LineObject, Point, PageSize, ShapeObject } from "./types";

// Constants that must match the server (app/engines/edit_pdf.py)
export const MIN_SHAPE_SIZE = 2; // points; a smaller drag is treated as a stray click
export const MAX_PATH_POINTS = 500; // maximum points in a freehand stroke
export const PATH_TOLERANCE = 0.5; // Douglas-Peucker tolerance in points
export const MAX_STROKE = 40; // maximum stroke width in points (matches clampStroke)
export const MIN_STROKE = 0.5; // minimum stroke width in points (matches clampStroke)

/** Arrow head geometry: base point, tip point, left/right wing tips, and whether there's a shaft. */
export interface ArrowGeometry {
  base: Point;
  tip: Point;
  left: Point;
  right: Point;
  hasShaft: boolean;
}

/** The geometry for an arrow head on a line from (x1,y1) to (x2,y2) with the given width.
 *  Returns null if the line has zero length.
 *  The head size is a fixed 8 points (matching the server), capped so the head is never longer than the shaft. */
export function arrowGeometry(x1: number, y1: number, x2: number, y2: number, width: number): ArrowGeometry | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;

  // Head length and half-width in points; keep the head no longer than the shaft
  const headLen = Math.min(8, length);
  const halfW = headLen * 0.4;

  // Unit vector along the shaft
  const ux = dx / length;
  const uy = dy / length;
  // Unit vector perpendicular (left)
  const px = -uy;
  const py = ux;

  const baseX = x2 - ux * headLen;
  const baseY = y2 - uy * headLen;
  const leftX = baseX + px * halfW;
  const leftY = baseY + py * halfW;
  const rightX = baseX - px * halfW;
  const rightY = baseY - py * halfW;

  return {
    base: [baseX, baseY],
    tip: [x2, y2],
    left: [leftX, leftY],
    right: [rightX, rightY],
    hasShaft: headLen < length,
  };
}

/** Normalises a box so x,y is the top-left and w,h are positive, no matter the drag direction. */
export function normalizeBox(x1: number, y1: number, x2: number, y2: number): { x: number; y: number; w: number; h: number } {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

/** Constrains an end point to 45-degree snapping for lines/arrows, or makes boxes square.
 *  For lines/arrows: returns [x2, y2] snapped to the nearest multiple of 45° while preserving length.
 *  For boxes: returns [x2, y2] so the box is square (|x2-x1| === |y2-y1|), preserving the drag quadrant. */
export function constrainEnd(kind: "line" | "arrow" | "rect" | "ellipse", x1: number, y1: number, x2: number, y2: number): [number, number] {
  const dx = x2 - x1;
  const dy = y2 - y1;

  if (kind === "line" || kind === "arrow") {
    const len = Math.hypot(dx, dy);
    if (len === 0) return [x1, y1];
    const angle = Math.atan2(dy, dx);
    // Snap to multiples of 45° (π/4)
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    return [x1 + Math.cos(snapped) * len, y1 + Math.sin(snapped) * len];
  }

  // rect or ellipse: make square
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const side = Math.max(adx, ady);
  return [x1 + (dx >= 0 ? side : -side), y1 + (dy >= 0 ? side : -side)];
}

/** Douglas-Peucker path simplification.
 *  Keeps points that deviate from a straight line by more than tolerance.
 *  Always preserves the first and last point. */
export function simplifyPath(path: Point[], tolerance: number): Point[] {
  if (path.length <= 2) return path;

  // Find the point with the maximum distance from the line between first and last
  let maxDist = 0;
  let maxIndex = 0;
  const [x1, y1] = path[0];
  const [x2, y2] = path[path.length - 1];
  const segLen = Math.hypot(x2 - x1, y2 - y1);

  for (let i = 1; i < path.length - 1; i++) {
    const [x, y] = path[i];
    let dist: number;
    if (segLen === 0) {
      dist = Math.hypot(x - x1, y - y1);
    } else {
      // Distance from point to line segment
      const area = Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1));
      dist = area / segLen;
    }
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }

  if (maxDist > tolerance && maxIndex > 0) {
    const left = simplifyPath(path.slice(0, maxIndex + 1), tolerance);
    const right = simplifyPath(path.slice(maxIndex), tolerance);
    // Avoid duplicating the middle point
    return left.slice(0, -1).concat(right);
  }

  return [path[0], path[path.length - 1]];
}

/** Reduces a path to at most maxPoints using simplified resampling, keeping both ends. */
export function limitPoints(path: Point[], maxPoints: number, tolerance: number): Point[] {
  // Always simplify first to remove redundant points
  const simple = simplifyPath(path, tolerance);
  if (simple.length <= maxPoints) return simple;

  // Still too many: uniformly resample
  const result: Point[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const t = (simple.length - 1) * i / (maxPoints - 1);
    const i0 = Math.floor(t);
    const i1 = Math.min(i0 + 1, simple.length - 1);
    const f = t - i0;
    const [x0, y0] = simple[i0];
    const [x1, y1] = simple[i1];
    result.push([x0 + (x1 - x0) * f, y0 + (y1 - y0) * f]);
  }
  return result;
}

/** Bounding box of a shape object. */
export function boundsOf(shape: ShapeObject): { x: number; y: number; w: number; h: number } {
  switch (shape.type) {
    case "line":
    case "arrow":
      return {
        x: Math.min(shape.x1, shape.x2),
        y: Math.min(shape.y1, shape.y2),
        w: Math.abs(shape.x2 - shape.x1),
        h: Math.abs(shape.y2 - shape.y1),
      };
    case "rect":
    case "ellipse":
      return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
    case "freehand": {
      if (shape.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
      let minX = shape.points[0][0];
      let minY = shape.points[0][1];
      let maxX = minX;
      let maxY = minY;
      for (const [x, y] of shape.points) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
  }
}

/** Clamps a translation so the shape's bounds stay on the page.
 *  Returns the allowed {dx, dy}. If the shape is wider than the page, dx/dy for that axis is 0. */
export function clampDelta(
  bounds: { x: number; y: number; w: number; h: number },
  dx: number,
  dy: number,
  page: PageSize,
): { dx: number; dy: number } {
  const minX = bounds.x;
  const maxX = bounds.x + bounds.w;
  const minY = bounds.y;
  const maxY = bounds.y + bounds.h;

  // If the shape is wider than the page, it can't move horizontally
  let allowedDx = dx;
  if (bounds.w > page.width) {
    allowedDx = 0;
  } else {
    const newMinX = minX + dx;
    const newMaxX = maxX + dx;
    if (newMinX < 0) allowedDx = -minX;
    else if (newMaxX > page.width) allowedDx = page.width - maxX;
  }

  let allowedDy = dy;
  if (bounds.h > page.height) {
    allowedDy = 0;
  } else {
    const newMinY = minY + dy;
    const newMaxY = maxY + dy;
    if (newMinY < 0) allowedDy = -minY;
    else if (newMaxY > page.height) allowedDy = page.height - maxY;
  }

  return { dx: allowedDx, dy: allowedDy };
}

/** Translates a shape by (dx, dy). */
export function translateShape(shape: ShapeObject, dx: number, dy: number): ShapeObject {
  switch (shape.type) {
    case "line":
    case "arrow":
      return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy };
    case "rect":
    case "ellipse":
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case "freehand":
      return {
        ...shape,
        points: shape.points.map(([x, y]) => [x + dx, y + dy] as Point),
      };
  }
}

/** Moves a handle of a shape, keeping the opposite side fixed where appropriate. */
export function moveHandle(
  shape: ShapeObject,
  handleId: string,
  x: number,
  y: number,
  page: PageSize,
): ShapeObject {
  switch (shape.type) {
    case "line":
    case "arrow":
      if (handleId === "start") {
        // Move only the start point, clamp it to the page
        const clamped = clampPoint(x, y, page);
        const newX1 = clamped[0];
        const newY1 = clamped[1];
        // Ensure the shape still fits on the page
        const bounds = boundsOf({ ...shape, x1: newX1, y1: newY1 });
        const allowed = clampDelta(bounds, 0, 0, page);
        return { ...shape, x1: newX1 + allowed.dx, y1: newY1 + allowed.dy };
      } else if (handleId === "end") {
        // Move only the end point, clamp it to the page
        const clamped = clampPoint(x, y, page);
        const newX2 = clamped[0];
        const newY2 = clamped[1];
        // Ensure the shape still fits on the page
        const bounds = boundsOf({ ...shape, x2: newX2, y2: newY2 });
        const allowed = clampDelta(bounds, 0, 0, page);
        return { ...shape, x2: newX2 + allowed.dx, y2: newY2 + allowed.dy };
      }
      return shape;

    case "rect":
    case "ellipse": {
      // Figure out which corner is the opposite one
      let fixedX: number, fixedY: number;
      switch (handleId) {
        case "nw":
          fixedX = shape.x + shape.w;
          fixedY = shape.y + shape.h;
          break;
        case "ne":
          fixedX = shape.x;
          fixedY = shape.y + shape.h;
          break;
        case "sw":
          fixedX = shape.x + shape.w;
          fixedY = shape.y;
          break;
        case "se":
          fixedX = shape.x;
          fixedY = shape.y;
          break;
        default:
          return shape;
      }

      // New width/height from fixed corner to new point
      let w = x - fixedX;
      let h = y - fixedY;

      // Minimum size 1
      if (Math.abs(w) < 1) w = w >= 0 ? 1 : -1;
      if (Math.abs(h) < 1) h = h >= 0 ? 1 : -1;

      // New top-left
      let newX = fixedX;
      let newY = fixedY;
      if (w < 0) newX = fixedX + w;
      if (h < 0) newY = fixedY + h;

      // Clamp to page
      const newBounds = { x: newX, y: newY, w: Math.abs(w), h: Math.abs(h) };
      const clamped = clampDelta(newBounds, 0, 0, page);

      return {
        ...shape,
        x: newX + clamped.dx,
        y: newY + clamped.dy,
        w: Math.abs(w),
        h: Math.abs(h),
      };
    }

    case "freehand":
      // Freehand has no handles
      return shape;
  }
}

/** Returns the drag handles for a shape. */
export function handlesOf(shape: ShapeObject): { id: string; x: number; y: number }[] {
  switch (shape.type) {
    case "line":
    case "arrow":
      return [
        { id: "start", x: shape.x1, y: shape.y1 },
        { id: "end", x: shape.x2, y: shape.y2 },
      ];
    case "rect":
    case "ellipse":
      return [
        { id: "nw", x: shape.x, y: shape.y },
        { id: "ne", x: shape.x + shape.w, y: shape.y },
        { id: "sw", x: shape.x, y: shape.y + shape.h },
        { id: "se", x: shape.x + shape.w, y: shape.y + shape.h },
      ];
    case "freehand":
      return [];
  }
}

/** Clamps a stroke width to the allowed range [0.5, 40] in half-point steps. */
export function clampStroke(width: number): number {
  if (!Number.isFinite(width)) return 2;
  const clamped = Math.max(0.5, Math.min(40, width));
  return Math.round(clamped * 2) / 2;
}

/** Clamps a point to the page bounds. */
export function clampPoint(x: number, y: number, page: PageSize): Point {
  return [
    Math.max(0, Math.min(page.width, x)),
    Math.max(0, Math.min(page.height, y)),
  ];
}