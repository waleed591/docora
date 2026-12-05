import { describe, expect, it } from "vitest";
import { newRedactObject } from "./objects";
import { chunkRects, describePages, redactionTotals } from "./redact";
import type { Rect4 } from "./types";

const rect = (index: number): Rect4 => [index, 0, index + 10, 10];

describe("chunkRects", () => {
  it("splits many areas into groups of at most 100 and drops none", () => {
    const groups = chunkRects(Array.from({ length: 250 }, (_, index) => rect(index)));
    expect(groups.map((group) => group.length)).toEqual([100, 100, 50]);
    expect(groups[2][49]).toEqual(rect(249));
  });

  it("returns nothing for nothing", () => {
    expect(chunkRects([])).toEqual([]);
  });
});

describe("redactionTotals", () => {
  it("lists each page once, in order, and counts every area", () => {
    const objects = [
      newRedactObject("a", 3, [rect(0), rect(20)]),
      newRedactObject("b", 1, [rect(0)]),
      newRedactObject("c", 3, [rect(40)]),
    ];
    expect(redactionTotals(objects)).toEqual({ pages: [1, 3], rects: 4 });
  });

  it("ignores areas that are too small to be saved", () => {
    expect(redactionTotals([newRedactObject("a", 2, [[0, 0, 0.4, 10]])])).toEqual({ pages: [], rects: 0 });
  });
});

describe("describePages", () => {
  it("lists a few pages and summarises many", () => {
    expect(describePages([1, 3])).toBe("1, 3");
    expect(describePages(Array.from({ length: 12 }, (_, index) => index + 1))).toBe("1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 2 more");
  });
});