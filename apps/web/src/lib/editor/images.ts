import type { Crop, ImageObject, PageSize, Point } from "@/lib/editor/types";

export const MIN_IMAGE_SIZE = 8; // points
export const MAX_IMAGE_SIZE = 5000;
export const MAX_CROP_SUM = 0.9;
export const SIGNATURE_WIDTH = 160;
export const ROTATE_HANDLE_PX = 26; // how far above the top edge the rotate handle sits, in screen pixels

export type ImageCorner = "nw" | "ne" | "sw" | "se";
export type ImageHandle = ImageCorner | "rotate";

const OPPOSITE: Record<ImageCorner, ImageCorner> = { nw: "se", ne: "sw", sw: "ne", se: "nw" };
const SIGN: Record<ImageCorner, [number, number]> = { nw: [-1, -1], ne: [1, -1], sw: [-1, 1], se: [1, 1] };

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An angle in degrees, brought into the range -180 (exclusive) to 180 (inclusive). */
export function normalizeAngle(degrees: number): number {
  const wrapped = ((degrees % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function snapAngle(degrees: number, step = 15): number {
  return Math.round(degrees / step) * step;
}

/** Turns a point clockwise (as it looks on screen, where y grows downwards) about a centre. */
export function rotatePoint(point: Point, centre: Point, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point[0] - centre[0];
  const dy = point[1] - centre[1];
  return [centre[0] + dx * cos - dy * sin, centre[1] + dx * sin + dy * cos];
}

export function centreOf(box: Box): Point {
  return [box.x + box.w / 2, box.y + box.h / 2];
}

/** The four corners of an image as they appear on the page, after it has been turned. */
export function cornerPoints(image: ImageObject): Record<ImageCorner, Point> {
  const centre = centreOf(image);
  const turn = (x: number, y: number) => rotatePoint([x, y], centre, image.rotation);
  return {
    nw: turn(image.x, image.y),
    ne: turn(image.x + image.w, image.y),
    sw: turn(image.x, image.y + image.h),
    se: turn(image.x + image.w, image.y + image.h),
  };
}

/** Where the rotate handle sits: straight out from the middle of the top edge, `offset` points away. */
export function rotateHandlePoint(image: ImageObject, offset: number): Point {
  return rotatePoint([image.x + image.w / 2, image.y - offset], centreOf(image), image.rotation);
}

/** The smallest upright box that holds the turned image. */
export function imageBounds(image: ImageObject): Box {
  const points = Object.values(cornerPoints(image));
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Moves an image, keeping its centre on the page so it can't be lost off the edge. */
export function moveImage(image: ImageObject, dx: number, dy: number, page: PageSize): ImageObject {
  const [cx, cy] = centreOf(image);
  const nx = Math.min(Math.max(cx + dx, 0), page.width);
  const ny = Math.min(Math.max(cy + dy, 0), page.height);
  return { ...image, x: nx - image.w / 2, y: ny - image.h / 2 };
}

/** The rotation that points the rotate handle at the pointer. Snaps to 15 degree steps when asked. */
export function angleFromPointer(image: ImageObject, px: number, py: number, snap: boolean): number {
  const [cx, cy] = centreOf(image);
  const degrees = normalizeAngle((Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90);
  return snap ? normalizeAngle(snapAngle(degrees)) : degrees;
}

/**
 * Drags one corner to (px, py) while the opposite corner stays where it is on the page, whatever the rotation.
 * With keepRatio the image keeps its shape.
 */
export function resizeImage(image: ImageObject, corner: ImageCorner, px: number, py: number, keepRatio: boolean): ImageObject {
  const fixed = cornerPoints(image)[OPPOSITE[corner]];
  const radians = (image.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = px - fixed[0];
  const dy = py - fixed[1];
  // The pointer, measured from the fixed corner along the image's own (turned) directions.
  const along = dx * cos + dy * sin;
  const down = -dx * sin + dy * cos;
  const [sx, sy] = SIGN[corner];

  let w = Math.max(MIN_IMAGE_SIZE, sx * along);
  let h = Math.max(MIN_IMAGE_SIZE, sy * down);
  if (keepRatio) {
    let scale = Math.max(w / image.w, h / image.h);
    scale = Math.max(scale, MIN_IMAGE_SIZE / Math.min(image.w, image.h));
    scale = Math.min(scale, MAX_IMAGE_SIZE / Math.max(image.w, image.h));
    w = image.w * scale;
    h = image.h * scale;
  } else {
    w = Math.min(w, MAX_IMAGE_SIZE);
    h = Math.min(h, MAX_IMAGE_SIZE);
  }

  const centre = rotatePoint([fixed[0] + (sx * w) / 2, fixed[1] + (sy * h) / 2], fixed, image.rotation);
  return { ...image, x: centre[0] - w / 2, y: centre[1] - h / 2, w, h };
}

/** Sets the width or height (the other follows when the shape is kept). The centre stays put. */
export function setImageSize(image: ImageObject, size: { w?: number; h?: number }): ImageObject {
  const ratio = image.w / image.h;
  let w = size.w ?? image.w;
  let h = size.h ?? image.h;
  if (image.keepRatio) {
    if (size.w !== undefined) h = w / ratio;
    else if (size.h !== undefined) w = h * ratio;
  }
  w = Math.min(MAX_IMAGE_SIZE, Math.max(MIN_IMAGE_SIZE, w));
  h = Math.min(MAX_IMAGE_SIZE, Math.max(MIN_IMAGE_SIZE, h));
  const [cx, cy] = centreOf(image);
  return { ...image, w, h, x: cx - w / 2, y: cy - h / 2 };
}

/** Each side between 0 and 90%, and no more than 90% removed along either direction. */
export function clampCrop(crop: Crop): Crop {
  const limit = (value: number) => (Number.isFinite(value) ? Math.min(MAX_CROP_SUM, Math.max(0, value)) : 0);
  const [left, top, right, bottom] = crop.map(limit) as Crop;
  return [left, top, Math.min(right, MAX_CROP_SUM - left), Math.min(bottom, MAX_CROP_SUM - top)];
}

/**
 * Crops by fractions of each edge. What stays visible stays exactly where it was on the page, at the same scale,
 * so the box shrinks on the side that was cropped.
 */
export function setCrop(image: ImageObject, crop: Crop): ImageObject {
  const next = clampCrop(crop);
  const [left0, top0, right0, bottom0] = image.crop;
  const [left, top, right, bottom] = next;
  const scaleX = image.w / (image.nw * (1 - left0 - right0));
  const scaleY = image.h / (image.nh * (1 - top0 - bottom0));
  const w = image.nw * (1 - left - right) * scaleX;
  const h = image.nh * (1 - top - bottom) * scaleY;
  const boxLeft = image.x + (left - left0) * image.nw * scaleX;
  const boxTop = image.y + (top - top0) * image.nh * scaleY;
  const centre = rotatePoint([boxLeft + w / 2, boxTop + h / 2], centreOf(image), image.rotation);
  return { ...image, crop: next, w, h, x: centre[0] - w / 2, y: centre[1] - h / 2 };
}

/** A sensible size for a newly placed image: a signature is small, a picture is at most 40% of the page width. */
export function defaultImageSize(
  naturalWidth: number,
  naturalHeight: number,
  page: PageSize,
  kind: "image" | "signature",
): { w: number; h: number } {
  const ratio = naturalWidth / naturalHeight;
  let w = kind === "signature" ? Math.min(SIGNATURE_WIDTH, page.width * 0.4) : Math.min(page.width * 0.4, naturalWidth * 0.75);
  w = Math.max(w, 24);
  let h = w / ratio;
  const tallest = page.height * 0.6;
  if (h > tallest) {
    h = tallest;
    w = h * ratio;
  }
  return { w, h };
}