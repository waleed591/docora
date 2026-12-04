import { describe, expect, it } from "vitest";
import {
  countAnnotations,
  countObjects,
  describeCounts,
  exportable,
  newMarkupObject,
  newNoteObject,
  newTextObject,
  toExport,
  translateObject,
} from "./objects";

const page = { width: 100, height: 200 };
const highlight = newMarkupObject("m", 1, "highlight", [[10, 20, 60, 32]], "#ffe500", "note");
const note = newNoteObject("n", 2, 5, 6, "#ffd84d", "Check this");

describe("newMarkupObject and newNoteObject", () => {
  it("start with the values they were given", () => {
    expect(highlight).toEqual({ id: "m", type: "markup", page: 1, kind: "highlight", rects: [[10, 20, 60, 32]], color: "#ffe500", comment: "note" });
    expect(newNoteObject("n", 2, 5, 6)).toEqual({ id: "n", type: "note", page: 2, x: 5, y: 6, text: "", color: "#ffd84d" });
  });
});

describe("translateObject", () => {
  it("keeps a note's icon on the page and leaves a markup where it was made", () => {
    expect(translateObject(note, 500, 500, page)).toMatchObject({ x: 80, y: 180 });
    expect(translateObject(highlight, 50, 50, page)).toBe(highlight);
  });
});

describe("exportable", () => {
  it("drops empty notes and markups with no area", () => {
    const empty = newNoteObject("e", 1, 0, 0, "#ffd84d", "  ");
    const thin = newMarkupObject("t", 1, "underline", [[10, 20, 60, 20.2]], "#d11a2a");
    expect(exportable([empty, thin, note, highlight])).toEqual([note, highlight]);
  });
});

describe("toExport", () => {
  it("tidies markups and notes", () => {
    const messy = newMarkupObject("m", 1, "strikeout", [[10.456, 20, 60, 32.789]], "#d11a2a", "a\r\nb\u0007");
    const written = newNoteObject("n", 2, 5.123, 6, "#ffd84d", "Hello\u0001 there");
    expect(toExport([messy, written])).toEqual([
      { type: "strikeout", page: 1, color: "#d11a2a", rects: [[10.46, 20, 60, 32.79]], comment: "a\nb" },
      { type: "note", page: 2, x: 5.12, y: 6, text: "Hello there", color: "#ffd84d" },
    ]);
  });
});

describe("counting", () => {
  it("keeps annotations out of the other counts and describes them", () => {
    const exported = toExport([newTextObject("t", 1, 0, 0), highlight, note]);
    expect(countObjects(exported)).toEqual({ text: 1, drawings: 0, images: 0 });
    expect(countAnnotations(exported)).toBe(2);
    expect(countAnnotations([highlight, note, newTextObject("x", 1, 0, 0)])).toBe(2);
    expect(describeCounts({ text: 1, drawings: 0, images: 0, annotations: 2 })).toBe("1 text box and 2 annotations");
    expect(describeCounts({ text: 0, drawings: 0, annotations: 1 })).toBe("1 annotation");
  });
});