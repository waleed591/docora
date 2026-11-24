import { describe, expect, it } from "vitest";
import { joinPageTexts } from "./page-text";

describe("joinPageTexts", () => {
  it("puts each page under its own heading, in page order", () => {
    expect(joinPageTexts({ 2: "second", 1: "first" }, 2)).toBe("--- Page 1 ---\nfirst\n\n--- Page 2 ---\nsecond");
  });

  it("skips pages that have not loaded yet", () => {
    expect(joinPageTexts({ 1: "first", 3: "third" }, 3)).toBe("--- Page 1 ---\nfirst\n\n--- Page 3 ---\nthird");
  });

  it("keeps a blank page as an empty section", () => {
    expect(joinPageTexts({ 1: "  \n" }, 1)).toBe("--- Page 1 ---\n");
  });
});