import { describe, expect, it } from "vitest";
import { alignOffset, underlineBars } from "./text-layout";
import { underlineThickness } from "./text-rules";

describe("alignOffset", () => {
  it("starts each line at the left, middle or right of the box", () => {
    expect(alignOffset("left", 100, 40)).toBe(0);
    expect(alignOffset("center", 100, 40)).toBe(30);
    expect(alignOffset("right", 100, 40)).toBe(60);
  });
});

describe("underlineBars", () => {
  it("places a bar under each non-blank line, aligned to the widest", () => {
    const bars = underlineBars(
      [
        { text: "Hello", width: 50 },
        { text: "", width: 0 },
        { text: "Hi", width: 20 },
      ],
      20,
      "center",
    );
    expect(bars).toHaveLength(2);
    expect(bars[0].left).toBe(0);
    expect(bars[0].top).toBeCloseTo(21.34);
    expect(bars[0].width).toBe(50);
    expect(bars[1].left).toBe(15);
    expect(bars[1].top).toBeCloseTo(69.34);
  });
});

describe("underlineThickness", () => {
  it("scales with the size but is never hairline thin", () => {
    expect(underlineThickness(4)).toBe(0.5);
    expect(underlineThickness(20)).toBeCloseTo(1.4);
  });
});