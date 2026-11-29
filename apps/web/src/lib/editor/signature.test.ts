import { describe, expect, it } from "vitest";
import { inkBounds, strokesBounds, whiteToTransparent } from "./signature";

describe("strokesBounds", () => {
  it("is null when nothing is drawn", () => {
    expect(strokesBounds([], 2)).toBeNull();
  });

  it("wraps every point with padding", () => {
    expect(strokesBounds([[[10, 20], [30, 50]], [[5, 40]]], 2)).toEqual({ x: 3, y: 18, w: 29, h: 34 });
  });
});

describe("whiteToTransparent", () => {
  it("makes white clear, keeps dark ink, and fades the edge", () => {
    const data = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 215, 215, 215, 255, 0, 0, 0, 100]);
    whiteToTransparent(data, 235);
    expect(Array.from(data)).toEqual([255, 255, 255, 0, 0, 0, 0, 255, 215, 215, 215, 128, 0, 0, 0, 100]);
  });
});

describe("inkBounds", () => {
  function pixels(width: number, height: number, ink: Array<[number, number]>) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (const [x, y] of ink) data[(y * width + x) * 4 + 3] = 255;
    return data;
  }

  it("finds the box around the visible pixels", () => {
    expect(inkBounds(pixels(4, 3, [[2, 1]]), 4, 3)).toEqual({ x: 2, y: 1, w: 1, h: 1 });
    expect(inkBounds(pixels(4, 3, [[1, 0], [3, 2]]), 4, 3)).toEqual({ x: 1, y: 0, w: 3, h: 3 });
  });

  it("is null when everything is clear", () => {
    expect(inkBounds(pixels(4, 3, []), 4, 3)).toBeNull();
  });
});