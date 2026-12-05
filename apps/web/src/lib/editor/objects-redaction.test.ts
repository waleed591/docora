import { describe, expect, it } from "vitest";
import {
  countAnnotations,
  countObjects,
  countRedactions,
  describeCounts,
  exportable,
  newRedactObject,
  newTextObject,
  toExport,
  translateObject,
} from "./objects";

const page = { width: 100, height: 200 };
const redaction = newRedactObject("r", 2, [[1, 2, 30, 40]]);

describe("newRedactObject", () => {
  it("holds the page and the areas", () => {
    expect(redaction).toEqual({ id: "r", type: "redact", page: 2, rects: [[1, 2, 30, 40]] });
  });
});

describe("translateObject", () => {
  it("leaves a redaction where it was made", () => {
    expect(translateObject(redaction, 50, 50, page)).toBe(redaction);
  });
});

describe("exportable", () => {
  it("drops a redaction whose areas are all too small", () => {
    const tiny = newRedactObject("t", 1, [[0, 0, 0.5, 10]]);
    expect(exportable([tiny, redaction])).toEqual([redaction]);
  });
});

describe("toExport", () => {
  it("tidies the areas sent to the server", () => {
    const messy = newRedactObject("m", 1, [[10.456, 20, 60, 32.789], [0, 0, 0.2, 5]]);
    expect(toExport([messy])).toEqual([{ type: "redact", page: 1, rects: [[10.46, 20, 60, 32.79]] }]);
  });
});

describe("counting", () => {
  it("keeps redactions out of the other counts and describes them", () => {
    const exported = toExport([newTextObject("t", 1, 0, 0), redaction, newRedactObject("s", 2, [[5, 5, 20, 20]])]);
    expect(countObjects(exported)).toEqual({ text: 1, drawings: 0, images: 0 });
    expect(countRedactions(exported)).toBe(2);
    expect(countAnnotations(exported)).toBe(0);
    expect(describeCounts({ text: 1, drawings: 0, images: 0, annotations: 0, redactions: 2 })).toBe("1 text box and 2 redactions");
    expect(describeCounts({ text: 0, drawings: 0, redactions: 1 })).toBe("1 redaction");
  });
});