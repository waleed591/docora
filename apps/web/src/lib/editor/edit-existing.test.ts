import { describe, expect, it } from "vitest";
import { makeLineEdit, toEditableLines } from "./edit-existing";
import { removeObject, toExport } from "./objects";
import type { TextItem } from "./search-redact";

const piece = (
  str: string,
  x: number,
  y: number,
  w: number,
): TextItem => ({
  str,
  x,
  y,
  w,
  h: 10,
  size: 11,
  baseline: y + 8,
  font: "times",
});

describe("toEditableLines", () => {
  it("joins the pieces of a line and reads its size, baseline and font", () => {
    const lines = toEditableLines([
      piece("world", 45, 100, 30),
      piece("Hello", 10, 100, 30),
      piece("Next", 10, 120, 30),
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      text: "Hello world",
      rect: [10, 100, 75, 110],
      baseline: 108,
      size: 11,
      font: "times",
    });
    expect(lines[1].text).toBe("Next");
  });

  it("falls back to the box height when the size is unknown", () => {
    const [line] = toEditableLines([{ str: "Hi", x: 0, y: 0, w: 10, h: 10 }]);
    expect(line).toMatchObject({ size: 8, baseline: 8, font: "helvetica" });
  });
});

describe("makeLineEdit", () => {
  it("returns a replaceText object with the line's rect and text", () => {
    const line = {
      text: "Hello world",
      rect: [10, 100, 75, 110] as [number, number, number, number],
      baseline: 108,
      size: 11,
      font: "times" as const,
    };
    const made = makeLineEdit("replace-1", 2, line);
    expect(made).toEqual({
      id: "replace-1",
      type: "replaceText",
      page: 2,
      rect: [10, 100, 75, 110],
      text: "Hello world",
    });
  });

  it("exports as a replaceText request object with no cover box", () => {
    const line = {
      text: "Hello world",
      rect: [10, 100, 75, 110] as [number, number, number, number],
      baseline: 108,
      size: 11,
      font: "times" as const,
    };
    const made = makeLineEdit("replace-1", 2, line);
    const exported = toExport([made]);
    expect(exported).toEqual([
      {
        type: "replaceText",
        page: 2,
        rect: [10, 100, 75, 110],
        text: "Hello world",
      },
    ]);
  });

  it("removes the replacement with one Delete action", () => {
    const line = {
      text: "Hello",
      rect: [0, 0, 40, 10] as [number, number, number, number],
      baseline: 8,
      size: 11,
      font: "helvetica" as const,
    };
    const made = makeLineEdit("replace-1", 1, line);
    expect(removeObject([made], "replace-1")).toEqual([]);
  });
});