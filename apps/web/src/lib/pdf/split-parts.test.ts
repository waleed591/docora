import { describe, expect, it } from "vitest";
import { cutsToRanges, parseRangeList, partIndexFor, partOfPageByCuts } from "./split-parts";

describe("cutsToRanges", () => {
  it("makes one part when there are no cuts", () => {
    expect(cutsToRanges(new Set(), 5)).toBe("1-5");
  });

  it("splits at the cuts", () => {
    expect(cutsToRanges(new Set([3]), 5)).toBe("1-3, 4-5");
  });

  it("writes single-page parts as one number", () => {
    expect(cutsToRanges(new Set([1, 4]), 5)).toBe("1, 2-4, 5");
  });

  it("ignores cuts outside the document", () => {
    expect(cutsToRanges(new Set([5, 9, 0]), 5)).toBe("1-5");
  });
});

describe("partOfPageByCuts", () => {
  it("counts the cuts before a page", () => {
    const cuts = new Set([2, 4]);
    expect([1, 2, 3, 4, 5].map((page) => partOfPageByCuts(page, cuts))).toEqual([0, 0, 1, 1, 2]);
  });
});

describe("parseRangeList", () => {
  it("reads ranges and single pages as separate parts", () => {
    expect(parseRangeList(" 1-3 , 5 ", 10)).toEqual([
      [1, 3],
      [5, 5],
    ]);
  });

  it("treats empty text as no parts", () => {
    expect(parseRangeList("  ", 10)).toEqual([]);
  });

  it("rejects invalid text and pages outside the document", () => {
    for (const bad of ["0", "3-1", "11", "abc", "1,,2", "1-", "-2"]) {
      expect(parseRangeList(bad, 10), bad).toBeNull();
    }
  });
});

describe("partIndexFor", () => {
  it("finds the first range holding the page", () => {
    const ranges = [
      [1, 3],
      [3, 5],
    ] as const;
    expect(partIndexFor(2, ranges)).toBe(0);
    expect(partIndexFor(3, ranges)).toBe(0);
    expect(partIndexFor(5, ranges)).toBe(1);
    expect(partIndexFor(9, ranges)).toBeNull();
  });
});