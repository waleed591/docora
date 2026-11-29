import { describe, expect, it } from "vitest";
import {
  angleFromPointer,
  clampCrop,
  cornerPoints,
  defaultImageSize,
  imageBounds,
  moveImage,
  normalizeAngle,
  resizeImage,
  rotatePoint,
  setCrop,
  setImageSize,
  snapAngle,
} from "./images";
import type { ImageObject } from "./types";

const page = { width: 600, height: 800 };

function image(overrides: Partial<ImageObject> = {}): ImageObject {
  return {
    id: "i",
    type: "image",
    page: 1,
    assetId: "a",
    x: 10,
    y: 10,
    w: 40,
    h: 20,
    rotation: 0,
    nw: 400,
    nh: 200,
    crop: [0, 0, 0, 0],
    keepRatio: true,
    ...overrides,
  };
}

function close(point: readonly number[], expected: readonly number[]) {
  expect(point[0]).toBeCloseTo(expected[0], 6);
  expect(point[1]).toBeCloseTo(expected[1], 6);
}

describe("normalizeAngle", () => {
  it("keeps angles within -180 (exclusive) to 180", () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(90)).toBe(90);
    expect(normalizeAngle(180)).toBe(180);
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(270)).toBe(-90);
    expect(normalizeAngle(-270)).toBe(90);
    expect(normalizeAngle(450)).toBe(90);
    expect(normalizeAngle(360)).toBe(0);
  });
});

describe("snapAngle", () => {
  it("rounds to the nearest 15 degrees", () => {
    expect(snapAngle(7)).toBe(0);
    expect(snapAngle(8)).toBe(15);
    expect(snapAngle(52)).toBe(45);
    expect(snapAngle(-22)).toBe(-15);
  });
});

describe("rotatePoint", () => {
  it("turns clockwise as seen on screen", () => {
    close(rotatePoint([1, 0], [0, 0], 90), [0, 1]);
    close(rotatePoint([1, 0], [0, 0], 180), [-1, 0]);
    close(rotatePoint([5, 5], [5, 5], 33), [5, 5]);
  });
});

describe("cornerPoints", () => {
  it("are the plain corners when not turned", () => {
    const corners = cornerPoints(image());
    close(corners.nw, [10, 10]);
    close(corners.ne, [50, 10]);
    close(corners.sw, [10, 30]);
    close(corners.se, [50, 30]);
  });

  it("follow a quarter turn about the centre", () => {
    const corners = cornerPoints(image({ rotation: 90 }));
    close(corners.nw, [40, 0]);
    close(corners.ne, [40, 40]);
    close(corners.se, [20, 40]);
    close(corners.sw, [20, 0]);
  });
});

describe("imageBounds", () => {
  it("holds the turned image", () => {
    const bounds = imageBounds(image({ rotation: 90 }));
    expect(bounds.x).toBeCloseTo(20);
    expect(bounds.y).toBeCloseTo(0);
    expect(bounds.w).toBeCloseTo(20);
    expect(bounds.h).toBeCloseTo(40);
  });
});

describe("moveImage", () => {
  it("keeps the centre on the page", () => {
    expect(moveImage(image(), 1000, -1000, page)).toMatchObject({ x: 580, y: -10 });
    expect(moveImage(image(), 5, 5, page)).toMatchObject({ x: 15, y: 15 });
  });
});

describe("angleFromPointer", () => {
  it("points the handle at the pointer", () => {
    expect(angleFromPointer(image(), 30, -30, false)).toBeCloseTo(0);
    expect(angleFromPointer(image(), 80, 20, false)).toBeCloseTo(90);
    expect(angleFromPointer(image(), 30, 80, false)).toBeCloseTo(180);
    expect(angleFromPointer(image(), -20, 20, false)).toBeCloseTo(-90);
  });

  it("snaps to 15 degrees when asked", () => {
    expect(angleFromPointer(image(), 80, 17, true)).toBe(90);
  });
});

describe("resizeImage", () => {
  it("stretches freely, keeping the opposite corner fixed", () => {
    expect(resizeImage(image({ keepRatio: false }), "se", 110, 50, false)).toMatchObject({ x: 10, y: 10, w: 100, h: 40 });
    expect(resizeImage(image(), "nw", 0, 0, false)).toMatchObject({ x: 0, y: 0, w: 50, h: 30 });
  });

  it("keeps the shape when asked", () => {
    expect(resizeImage(image(), "se", 110, 20, true)).toMatchObject({ x: 10, y: 10, w: 100, h: 50 });
  });

  it("keeps the opposite corner fixed on the page when the image is turned", () => {
    const result = resizeImage(image({ x: 0, y: 0, rotation: 90, keepRatio: false }), "se", 10, 70, false);
    expect(result.w).toBeCloseTo(80);
    expect(result.h).toBeCloseTo(20);
    expect(result.x).toBeCloseTo(-20);
    expect(result.y).toBeCloseTo(20);
    close(cornerPoints(result).nw, [30, -10]); // the corner that did not move
  });

  it("never gets smaller than the minimum size", () => {
    expect(resizeImage(image({ keepRatio: false }), "se", 10, 10, false)).toMatchObject({ w: 8, h: 8 });
    const kept = resizeImage(image(), "se", 10, 10, true);
    expect(kept.w).toBeCloseTo(16);
    expect(kept.h).toBeCloseTo(8);
  });
});

describe("setImageSize", () => {
  it("keeps the shape and the centre", () => {
    expect(setImageSize(image(), { w: 80 })).toMatchObject({ w: 80, h: 40, x: -10, y: 0 });
    expect(setImageSize(image(), { h: 40 })).toMatchObject({ w: 80, h: 40 });
  });

  it("changes one side only when the shape is not kept", () => {
    expect(setImageSize(image({ keepRatio: false }), { h: 40 })).toMatchObject({ w: 40, h: 40, x: 10, y: 0 });
  });
});

describe("clampCrop", () => {
  it("keeps each side in range and the total below 90%", () => {
    expect(clampCrop([0.5, 0, 0.6, 2])).toEqual([0.5, 0, 0.4, 0.9]);
    expect(clampCrop([-1, Number.NaN, 0.1, 0.1])).toEqual([0, 0, 0.1, 0.1]);
  });
});

describe("setCrop", () => {
  it("keeps what is still visible in place and at the same scale", () => {
    const cropped = setCrop(image(), [0.25, 0, 0, 0]);
    expect(cropped).toMatchObject({ x: 20, y: 10, w: 30, h: 20, crop: [0.25, 0, 0, 0] });
  });

  it("is symmetric when every edge is cropped by the same amount", () => {
    const cropped = setCrop(image(), [0.1, 0.1, 0.1, 0.1]);
    expect(cropped.w).toBeCloseTo(32);
    expect(cropped.h).toBeCloseTo(16);
    expect(cropped.x).toBeCloseTo(14);
    expect(cropped.y).toBeCloseTo(12);
  });

  it("can be undone by clearing the crop", () => {
    const restored = setCrop(setCrop(image(), [0.25, 0.1, 0, 0.2]), [0, 0, 0, 0]);
    expect(restored.x).toBeCloseTo(10);
    expect(restored.y).toBeCloseTo(10);
    expect(restored.w).toBeCloseTo(40);
    expect(restored.h).toBeCloseTo(20);
  });
});

describe("defaultImageSize", () => {
  it("gives a picture at most 40% of the page width", () => {
    expect(defaultImageSize(1000, 500, page, "image")).toEqual({ w: 240, h: 120 });
  });

  it("gives a signature a small, fixed width", () => {
    expect(defaultImageSize(1000, 500, page, "signature")).toEqual({ w: 160, h: 80 });
  });

  it("keeps a tall picture within the page", () => {
    const size = defaultImageSize(100, 1000, page, "image");
    expect(size.h).toBeCloseTo(480);
    expect(size.w).toBeCloseTo(48);
  });
});