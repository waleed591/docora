import { describe, expect, it } from "vitest";
import { exportable, moveObjectTo, newTextObject, pagesWithObjects, removeObject, toExport, updateObject } from "./objects";

const a = newTextObject("a", 1, 10, 20);
const b = newTextObject("b", 2, 30, 40, { text: "Second", bold: true });

describe("newTextObject", () => {
  it("starts with sensible defaults that can be overridden", () => {
    expect(a).toEqual({ id: "a", type: "text", page: 1, x: 10, y: 20, text: "Text", size: 18, color: "#000000", bold: false });
    expect(b).toMatchObject({ page: 2, text: "Second", bold: true });
  });
});

describe("updateObject", () => {
  it("changes only the chosen object", () => {
    const next = updateObject([a, b], "a", { size: 30 });
    expect(next[0].size).toBe(30);
    expect(next[1]).toBe(b);
    expect(a.size).toBe(18);
  });
});

describe("removeObject", () => {
  it("removes only the chosen object", () => {
    expect(removeObject([a, b], "a")).toEqual([b]);
  });
});

describe("moveObjectTo", () => {
  it("keeps the object on its page", () => {
    const page = { width: 100, height: 200 };
    expect(moveObjectTo([a], "a", -5, 500, page)[0]).toMatchObject({ x: 0, y: 198 });
    expect(moveObjectTo([a], "a", 150, 10, page)[0]).toMatchObject({ x: 98, y: 10 });
  });
});

describe("exportable", () => {
  it("drops text boxes with nothing in them", () => {
    expect(exportable([{ ...a, text: "  \n" }, b])).toEqual([b]);
  });
});

describe("toExport", () => {
  it("tidies the values that are sent to the server", () => {
    const messy = { ...a, text: "a\r\nb\tc", x: 10.456, size: 500, color: "red" };
    expect(toExport([messy])).toEqual([
      { type: "text", page: 1, x: 10.46, y: 20, text: "a\nb    c", size: 200, color: "#000000", bold: false },
    ]);
  });
});

describe("pagesWithObjects", () => {
  it("lists each page once, in order", () => {
    expect(pagesWithObjects([b, a, { ...a, id: "c" }])).toEqual([1, 2]);
  });
});