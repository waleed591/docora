import { describe, expect, it } from "vitest";
import { makeLineEdit, toEditableLines } from "./edit-existing";
import { newTextObject, removeObject, toExport } from "./objects";
import type { TextItem } from "./search-redact";

const piece = (str: string, x: number, y: number, w: number): TextItem => ({ str, x, y, w, h: 10, size: 11, baseline: y + 8, font: "times" });

describe("toEditableLines", () => {
  it("joins the pieces of a line and reads its size, baseline and font", () => {
    const lines = toEditableLines([piece("world", 45, 100, 30), piece("Hello", 10, 100, 30), piece("Next", 10, 120, 30)]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({ text: "Hello world", rect: [10, 100, 75, 110], baseline: 108, size: 11, font: "times" });
    expect(lines[1].text).toBe("Next");
  });

  it("falls back to the box height when the size is unknown", () => {
    const [line] = toEditableLines([{ str: "Hi", x: 0, y: 0, w: 10, h: 10 }]);
    expect(line).toMatchObject({ size: 8, baseline: 8, font: "helvetica" });
  });
});

describe("makeLineEdit", () => {
  it("covers the line and retypes it with its baseline unchanged", () => {
    const [line] = toEditableLines([piece("Hello", 10, 100, 30)]);
    const { cover, text } = makeLineEdit("c", "t", 2, line, "#f0f0f0");
    expect(cover).toMatchObject({ type: "rect", page: 2, x: 9, y: 99.5, w: 32, h: 11, color: "#f0f0f0", fill: "#f0f0f0" });
    expect(text).toMatchObject({ id: "t", page: 2, x: 10, text: "Hello", size: 11, font: "times", coverId: "c" });
    expect(text.y).toBeCloseTo(108 - 0.947 * 11);
  });
});

describe("a retyped line", () => {
  it("is removed together with its cover", () => {
    const [line] = toEditableLines([piece("Hello", 10, 100, 30)]);
    const { cover, text } = makeLineEdit("c", "t", 1, line, "#ffffff");
    const other = newTextObject("o", 1, 0, 0);
    expect(removeObject([cover, text, other], "t")).toEqual([other]);
  });

  it("sends its font to the server only when it isn't Helvetica", () => {
    const plain = toExport([newTextObject("a", 1, 0, 0)])[0];
    const serif = toExport([newTextObject("b", 1, 0, 0, { font: "times" })])[0];
    expect("font" in plain).toBe(false);
    expect(serif).toMatchObject({ font: "times" });
  });
});