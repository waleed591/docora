import { describe, expect, it } from "vitest";
import { pagesToRanges, parsePageList } from "./page-ranges";

describe("pagesToRanges", () => {
  it("returns nothing for an empty selection", () => {
    expect(pagesToRanges([])).toBe("");
  });

  it("writes a single page", () => {
    expect(pagesToRanges([4])).toBe("4");
  });

  it("joins consecutive pages into a range", () => {
    expect(pagesToRanges([1, 2, 3])).toBe("1-3");
  });

  it("mixes ranges and single pages", () => {
    expect(pagesToRanges([1, 2, 3, 5, 8, 9])).toBe("1-3, 5, 8-9");
  });

  it("sorts and removes duplicates", () => {
    expect(pagesToRanges([3, 1, 2, 2, 1])).toBe("1-3");
  });

  it("ignores values that are not whole numbers", () => {
    expect(pagesToRanges([1, 2.5, 3])).toBe("1, 3");
  });
});

describe("parsePageList", () => {
  it("reads ranges and single pages", () => {
    expect([...(parsePageList(" 1-3 , 5 ", 10) ?? [])]).toEqual([1, 2, 3, 5]);
  });

  it("treats empty text as no pages", () => {
    expect(parsePageList("  ", 10)?.size).toBe(0);
  });

  it("rejects invalid input and pages outside the document", () => {
    for (const bad of ["0", "3-1", "11", "abc", "1,,2", "1-", "-2", "1-2-3"]) {
      expect(parsePageList(bad, 10), bad).toBeNull();
    }
  });

  it("round-trips with pagesToRanges", () => {
    const original = new Set([2, 3, 4, 7]);
    const parsed = parsePageList(pagesToRanges(original), 10);
    expect([...(parsed ?? [])].sort((a, b) => a - b)).toEqual([2, 3, 4, 7]);
  });
});