import { describe, expect, it } from "vitest";
import {
  cleanComment,
  isMarkupTool,
  isMeaningfulRect,
  markupLineWidth,
  normalizeRect,
  pointInRects,
  rectsBounds,
  snapRects,
  type TextBox,
} from "./markup";

const boxes: TextBox[] = [
  { x: 50, y: 100, w: 40, h: 12 }, // first line, first word
  { x: 95, y: 100, w: 40, h: 12 }, // first line, second word
  { x: 50, y: 116, w: 100, h: 12 }, // second line
  { x: 50, y: 300, w: 80, h: 12 }, // far away
];

describe("normalizeRect", () => {
  it("gives the same rectangle whichever way it was dragged", () => {
    expect(normalizeRect(50, 60, 10, 20)).toEqual([10, 20, 50, 60]);
  });
});

describe("isMeaningfulRect", () => {
  it("ignores stray clicks", () => {
    expect(isMeaningfulRect([0, 0, 1, 10])).toBe(false);
    expect(isMeaningfulRect([0, 0, 10, 1])).toBe(false);
    expect(isMeaningfulRect([0, 0, 10, 10])).toBe(true);
  });
});

describe("markupLineWidth", () => {
  it("scales with the height but stays between 0.75 and 2 points", () => {
    expect(markupLineWidth([0, 0, 10, 20])).toBeCloseTo(1.4);
    expect(markupLineWidth([0, 0, 10, 5])).toBe(0.75);
    expect(markupLineWidth([0, 0, 10, 100])).toBe(2);
  });
});

describe("snapRects", () => {
  it("follows a line, clipped to where you dragged", () => {
    expect(snapRects(boxes, [60, 102, 120, 110])).toEqual([[60, 100, 120, 112]]);
  });

  it("treats a thin drag along a line as touching it", () => {
    expect(snapRects(boxes, [60, 106, 120, 106])).toEqual([[60, 100, 120, 112]]);
  });

  it("makes one rectangle per line when the box covers several", () => {
    expect(snapRects(boxes, [40, 98, 200, 130])).toEqual([
      [50, 100, 135, 112],
      [50, 116, 150, 128],
    ]);
  });

  it("returns nothing when there is no text under the box", () => {
    expect(snapRects(boxes, [200, 200, 260, 230])).toEqual([]);
  });

  it("ignores a line the box barely touches", () => {
    expect(snapRects(boxes, [50, 100, 100, 118])).toEqual([[50, 100, 100, 112]]);
  });
});

describe("rectsBounds and pointInRects", () => {
  it("find the box around several rectangles and test points against them", () => {
    expect(rectsBounds([[10, 20, 30, 40], [5, 25, 50, 35]])).toEqual([5, 20, 50, 40]);
    expect(pointInRects(20, 30, [[10, 20, 30, 40]])).toBe(true);
    expect(pointInRects(31, 30, [[10, 20, 30, 40]])).toBe(false);
    expect(pointInRects(31, 30, [[10, 20, 30, 40]], 2)).toBe(true);
  });
});

describe("cleanComment", () => {
  it("normalises line endings, drops control characters and caps the length", () => {
    expect(cleanComment("a\r\nb\u0007c\td")).toBe("a\nbc\td");
    expect(cleanComment("x".repeat(2500))).toHaveLength(2000);
  });
});

describe("isMarkupTool", () => {
  it("recognises the three markup tools only", () => {
    expect(isMarkupTool("highlight")).toBe(true);
    expect(isMarkupTool("strikeout")).toBe(true);
    expect(isMarkupTool("note")).toBe(false);
    expect(isMarkupTool("select")).toBe(false);
  });
});