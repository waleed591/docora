import { describe, expect, it } from "vitest";
import {
  countObjects,
  describeCounts,
  exportable,
  isMeaningfulDraft,
  makeShape,
  newImageObject,
  newTextObject,
  pagesWithObjects,
  pointCount,
  referencedAssetIds,
  removeObject,
  toExport,
  translateObject,
  updateObject,
  type DrawStyle,
  type ShapeDraft,
} from "./objects";
import type { EditObject } from "./types";

const page = { width: 100, height: 200 };
const style: DrawStyle = { color: "#112233", width: 3, filled: false, fillColor: "#ffe08a" };
const a = newTextObject("a", 1, 10, 20);
const b = newTextObject("b", 2, 30, 40, { text: "Second", bold: true });
const asset = { id: "asset-1", width: 400, height: 200 };

function draft(overrides: Partial<ShapeDraft>): ShapeDraft {
  return { kind: "line", page: 1, x1: 0, y1: 0, x2: 0, y2: 0, points: [], ...overrides };
}

describe("newTextObject", () => {
  it("starts with sensible defaults that can be overridden", () => {
    expect(a).toEqual({
      id: "a",
      type: "text",
      page: 1,
      x: 10,
      y: 20,
      text: "Text",
      size: 18,
      color: "#000000",
      bold: false,
      italic: false,
      underline: false,
      align: "left",
    });
    expect(b).toMatchObject({ page: 2, text: "Second", bold: true });
  });
});

describe("newImageObject", () => {
  it("starts upright, uncropped and keeping its shape", () => {
    expect(newImageObject("i", 2, asset, 5, 6, 80, 40)).toEqual({
      id: "i",
      type: "image",
      page: 2,
      assetId: "asset-1",
      x: 5,
      y: 6,
      w: 80,
      h: 40,
      rotation: 0,
      nw: 400,
      nh: 200,
      crop: [0, 0, 0, 0],
      keepRatio: true,
    });
  });
});

describe("updateObject", () => {
  it("changes only the chosen object", () => {
    const next = updateObject([a, b], "a", { size: 30, italic: true });
    expect(next[0]).toMatchObject({ size: 30, italic: true });
    expect(next[1]).toBe(b);
    expect(a.size).toBe(18);
  });
});

describe("removeObject", () => {
  it("removes only the chosen object", () => {
    expect(removeObject([a, b], "a")).toEqual([b]);
  });
});

describe("translateObject", () => {
  it("keeps text on its page", () => {
    expect(translateObject(a, 500, 10, page)).toMatchObject({ x: 98, y: 30 });
  });

  it("keeps a shape's whole outline on the page", () => {
    const shape = makeShape("s", draft({ x1: 10, y1: 10, x2: 30, y2: 20 }), style);
    expect(translateObject(shape, -50, 500, page)).toMatchObject({ x1: 0, y1: 190, x2: 20, y2: 200 });
  });

  it("keeps an image's centre on the page", () => {
    const picture = newImageObject("i", 1, asset, 10, 10, 40, 20);
    expect(translateObject(picture, 500, 500, page)).toMatchObject({ x: 80, y: 190 });
  });
});

describe("makeShape", () => {
  it("makes a line or arrow with the chosen look", () => {
    const shape = makeShape("s", draft({ kind: "arrow", page: 2, x1: 1, y1: 2, x2: 30, y2: 40 }), style);
    expect(shape).toEqual({ id: "s", page: 2, color: "#112233", width: 3, type: "arrow", x1: 1, y1: 2, x2: 30, y2: 40 });
  });

  it("makes a box from any two corners, filled only when the style says so", () => {
    const corners = draft({ kind: "rect", x1: 50, y1: 60, x2: 10, y2: 20 });
    expect(makeShape("s", corners, style)).toMatchObject({ type: "rect", x: 10, y: 20, w: 40, h: 40, fill: null });
    expect(makeShape("s", corners, { ...style, filled: true })).toMatchObject({ fill: "#ffe08a" });
  });

  it("simplifies a stroke, and turns a single tap into a dot", () => {
    const stroke = draft({ kind: "freehand", points: [[0, 0], [5, 0], [10, 0], [10, 10]] });
    expect(makeShape("s", stroke, style)).toMatchObject({ type: "freehand", points: [[0, 0], [10, 0], [10, 10]] });
    expect(makeShape("s", draft({ kind: "freehand", points: [[3, 4]] }), style)).toMatchObject({
      points: [[3, 4], [3, 4]],
    });
  });
});

describe("isMeaningfulDraft", () => {
  it("ignores stray clicks", () => {
    expect(isMeaningfulDraft(draft({ x2: 1 }))).toBe(false);
    expect(isMeaningfulDraft(draft({ x2: 3 }))).toBe(true);
    expect(isMeaningfulDraft(draft({ kind: "rect", x2: 1, y2: 10 }))).toBe(false);
    expect(isMeaningfulDraft(draft({ kind: "rect", x2: 3, y2: 3 }))).toBe(true);
    expect(isMeaningfulDraft(draft({ kind: "freehand", points: [] }))).toBe(false);
    expect(isMeaningfulDraft(draft({ kind: "freehand", points: [[1, 1]] }))).toBe(true);
  });
});

describe("exportable", () => {
  it("drops empty text boxes and degenerate shapes", () => {
    const kept = makeShape("keep", draft({ x2: 50 }), style);
    const objects: EditObject[] = [
      { ...a, text: "  \n" },
      makeShape("zero", draft({ x2: 0 }), style),
      makeShape("thin", draft({ kind: "rect", x2: 0.1, y2: 10 }), style),
      { id: "dot", type: "freehand", page: 1, points: [[1, 1]], color: "#000000", width: 2 },
      kept,
    ];
    expect(exportable(objects)).toEqual([kept]);
  });

  it("drops an image that has shrunk to nothing", () => {
    const real = newImageObject("real", 1, asset, 0, 0, 40, 20);
    const tiny = newImageObject("tiny", 1, asset, 0, 0, 0.5, 20);
    expect(exportable([tiny, real])).toEqual([real]);
  });
});

describe("toExport", () => {
  it("tidies the values sent to the server for text", () => {
    const messy = { ...a, text: "a\r\nb", x: 10.456, size: 500, color: "red", italic: true, underline: true, align: "center" as const };
    expect(toExport([messy])).toEqual([
      {
        type: "text",
        page: 1,
        x: 10.46,
        y: 20,
        text: "a\nb",
        size: 200,
        color: "#000000",
        bold: false,
        italic: true,
        underline: true,
        align: "center",
      },
    ]);
  });

  it("tidies lines, boxes and strokes", () => {
    const arrow: EditObject = { id: "l", type: "arrow", page: 1, x1: 1.234, y1: 2, x2: 3, y2: 4.5678, color: "#ff0000", width: 100 };
    const box: EditObject = { id: "b", type: "ellipse", page: 2, x: 1, y: 2, w: 30, h: 40, color: "#00ff00", width: 2, fill: "#0000ff" };
    const stroke: EditObject = { id: "p", type: "freehand", page: 3, points: [[1.234, 2.346], [3, 4]], color: "#123456", width: 0 };
    expect(toExport([arrow, box, stroke])).toEqual([
      { type: "arrow", page: 1, x1: 1.23, y1: 2, x2: 3, y2: 4.57, color: "#ff0000", width: 40 },
      { type: "ellipse", page: 2, x: 1, y: 2, w: 30, h: 40, color: "#00ff00", width: 2, fill: "#0000ff" },
      { type: "freehand", page: 3, points: [[1.23, 2.35], [3, 4]], color: "#123456", width: 0.5 },
    ]);
  });

  it("names the uploaded file for an image, and tidies its turn and crop", () => {
    const picture: EditObject = {
      ...newImageObject("i", 1, asset, 10.456, 20, 80.004, 40),
      rotation: 450,
      crop: [0.123456, 0, 0.1, 0],
    };
    expect(toExport([picture], (assetId) => `file-for-${assetId}`)).toEqual([
      {
        type: "image",
        page: 1,
        x: 10.46,
        y: 20,
        w: 80,
        h: 40,
        rotation: 90,
        file_id: "file-for-asset-1",
        crop: [0.1235, 0, 0.1, 0],
      },
    ]);
  });
});

describe("counting", () => {
  it("counts text boxes, drawings and images and describes them", () => {
    const shape = makeShape("s", draft({ x2: 50 }), style);
    const picture = newImageObject("i", 1, asset, 0, 0, 40, 20);
    const counts = countObjects(toExport([a, b, shape, picture]));
    expect(counts).toEqual({ text: 2, drawings: 1, images: 1 });
    expect(describeCounts(counts)).toBe("2 text boxes, 1 drawing and 1 image");
    expect(describeCounts({ text: 2, drawings: 1 })).toBe("2 text boxes and 1 drawing");
    expect(describeCounts({ text: 1, drawings: 0 })).toBe("1 text box");
    expect(describeCounts({ text: 0, drawings: 0, images: 3 })).toBe("3 images");
    expect(describeCounts({ text: 0, drawings: 0, images: 0 })).toBe("nothing");
  });
});

describe("pagesWithObjects", () => {
  it("lists each page once, in order", () => {
    expect(pagesWithObjects([b, a, { ...a, id: "c" }])).toEqual([1, 2]);
  });
});

describe("pointCount", () => {
  it("adds up the points of every stroke", () => {
    const strokes: EditObject[] = [
      { id: "p", type: "freehand", page: 1, points: [[0, 0], [1, 1], [2, 2]], color: "#000000", width: 2 },
      { id: "q", type: "freehand", page: 1, points: [[0, 0], [1, 1]], color: "#000000", width: 2 },
      a,
    ];
    expect(pointCount(strokes)).toBe(5);
  });
});

describe("referencedAssetIds", () => {
  it("lists each image once, however many times it is placed", () => {
    const first = newImageObject("i1", 1, asset, 0, 0, 10, 10);
    const second = newImageObject("i2", 2, asset, 0, 0, 10, 10);
    const other = newImageObject("i3", 1, { id: "asset-2", width: 10, height: 10 }, 0, 0, 10, 10);
    expect([...referencedAssetIds([a, first, second, other])].sort()).toEqual(["asset-1", "asset-2"]);
  });
});