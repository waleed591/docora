import { describe, expect, it } from "vitest";
import {
  CSS_PX_PER_POINT,
  computeLayout,
  fitPageScale,
  fitWidthScale,
  pageAtOffset,
  scaleFromZoom,
  stepZoom,
  visibleRange,
  zoomFromScale,
} from "./layout";

const sizes = [
  { width: 100, height: 200 },
  { width: 100, height: 100 },
];

describe("computeLayout", () => {
  it("stacks pages with a gap and padding", () => {
    const layout = computeLayout(sizes, 2, 10, 5);
    expect(layout.tops).toEqual([5, 415]);
    expect(layout.heights).toEqual([400, 200]);
    expect(layout.totalHeight).toBe(620);
    expect(layout.contentWidth).toBe(210);
  });
});

describe("pageAtOffset", () => {
  it("finds the page holding an offset and clamps at both ends", () => {
    const layout = computeLayout(sizes, 2, 10, 5);
    expect(pageAtOffset(layout, -50)).toBe(1);
    expect(pageAtOffset(layout, 0)).toBe(1);
    expect(pageAtOffset(layout, 414)).toBe(1);
    expect(pageAtOffset(layout, 415)).toBe(2);
    expect(pageAtOffset(layout, 10000)).toBe(2);
  });
});

describe("visibleRange", () => {
  it("lists the pages on screen, widened by a margin", () => {
    const layout = computeLayout([100, 100, 100].map((width) => ({ width, height: 100 })), 1, 10, 0);
    expect(visibleRange(layout, 105, 20, 0)).toEqual([1, 2]);
    expect(visibleRange(layout, 105, 20, 100)).toEqual([1, 3]);
  });
});

describe("fitWidthScale", () => {
  it("fits the widest page, within the zoom limits", () => {
    expect(fitWidthScale(500, [{ width: 100, height: 100 }, { width: 200, height: 50 }], 0)).toBeCloseTo(2.5);
    expect(fitWidthScale(100000, [{ width: 100, height: 100 }], 0)).toBeCloseTo(4 * CSS_PX_PER_POINT);
  });
});

describe("fitPageScale", () => {
  it("fits whichever of width and height is tighter", () => {
    const page = [{ width: 200, height: 100 }];
    expect(fitPageScale(500, 300, page, 0)).toBeCloseTo(2.5);
    expect(fitPageScale(500, 200, page, 0)).toBeCloseTo(2);
  });
});

describe("stepZoom", () => {
  it("moves to the next preset and stops at the limits", () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(1.1, 1)).toBe(1.25);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(4, 1)).toBe(4);
    expect(stepZoom(0.25, -1)).toBe(0.25);
  });
});

describe("zoom and scale", () => {
  it("convert both ways", () => {
    expect(scaleFromZoom(1)).toBeCloseTo(96 / 72);
    expect(zoomFromScale(scaleFromZoom(1.5))).toBeCloseTo(1.5);
  });
});