import { describe, expect, it } from "vitest";
import { clampSize, isHexColor, isLatinText, normalizeText } from "./text-rules";

describe("normalizeText", () => {
  it("makes line endings \\n and tabs four spaces", () => {
    expect(normalizeText("a\r\nb\rc\td")).toBe("a\nb\nc    d");
  });
});

describe("isLatinText", () => {
  it("accepts ordinary and accented text, curly quotes, dashes and the euro sign", () => {
    expect(isLatinText("Hello, café – “quoted” €5\nline two")).toBe(true);
  });

  it("rejects other scripts, emoji and control characters", () => {
    expect(isLatinText("\u673a\u5bc6")).toBe(false);
    expect(isLatinText("smile \u{1F600}")).toBe(false);
    expect(isLatinText("\u0081")).toBe(false);
    expect(isLatinText("bell\u0007")).toBe(false);
  });
});

describe("clampSize", () => {
  it("keeps sizes in range, in half points", () => {
    expect(clampSize(1)).toBe(4);
    expect(clampSize(500)).toBe(200);
    expect(clampSize(12.3)).toBe(12.5);
    expect(clampSize(Number.NaN)).toBe(18);
  });
});

describe("isHexColor", () => {
  it("accepts #rrggbb only", () => {
    expect(isHexColor("#a1B2c3")).toBe(true);
    expect(["red", "#fff", "#12345g", "123456"].some(isHexColor)).toBe(false);
  });
});